import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../config/db";
import { GradingService, GradeBand } from "../services/grading.service";
import { bulkCreateGradingRulesSchema } from "../validations/grading.validation";

const SCHOOL_ID = "11111111-1111-4111-8111-111111111111";
const CLASS_A = "22222222-2222-4222-8222-222222222222";
const CLASS_B = "33333333-3333-4333-8333-333333333333";

// A WAEC-style scale with more than six bands
const waec: GradeBand[] = [
  { grade: "A1", minScore: 75, maxScore: 100, remark: "Excellent" },
  { grade: "B2", minScore: 70, maxScore: 74, remark: "Very Good" },
  { grade: "B3", minScore: 65, maxScore: 69, remark: "Good" },
  { grade: "C4", minScore: 60, maxScore: 64, remark: "Credit" },
  { grade: "C5", minScore: 55, maxScore: 59, remark: "Credit" },
  { grade: "C6", minScore: 50, maxScore: 54, remark: "Credit" },
  { grade: "D7", minScore: 45, maxScore: 49, remark: "Pass" },
  { grade: "E8", minScore: 40, maxScore: 44, remark: "Pass" },
  { grade: "F9", minScore: 0, maxScore: 39, remark: "Fail" },
];

test("grades a total against custom bands, rounding to whole numbers", () => {
  assert.equal(GradingService.gradeFor(waec, 75), "A1");
  assert.equal(GradingService.gradeFor(waec, 74.4), "B2");
  assert.equal(GradingService.gradeFor(waec, 74.5), "A1");
  assert.equal(GradingService.gradeFor(waec, 0), "F9");
  assert.equal(GradingService.remarkFor(waec, 62), "Credit");
  assert.equal(GradingService.gradeFor(GradingService.DefaultRules, 70), "A");
  assert.equal(GradingService.gradeFor(GradingService.DefaultRules, 69), "B");
});

test("accepts custom labels, more than six bands, and an optional class", () => {
  assert.equal(bulkCreateGradingRulesSchema.safeParse({ rules: waec }).success, true);
  assert.equal(bulkCreateGradingRulesSchema.safeParse({ classId: CLASS_A, rules: waec }).success, true);
  assert.equal(bulkCreateGradingRulesSchema.safeParse({ classId: null, rules: waec }).success, true);
  assert.equal(
    bulkCreateGradingRulesSchema.safeParse({ rules: [{ grade: "A+", minScore: 0, maxScore: 100 }] }).success,
    true
  );
});

test("rejects gaps, overlaps, duplicate labels, decimals and bad labels", () => {
  const parse = (rules: any[]) => bulkCreateGradingRulesSchema.safeParse({ rules }).success;
  assert.equal(parse([{ grade: "A", minScore: 70, maxScore: 100 }, { grade: "F", minScore: 0, maxScore: 68 }]), false); // gap at 69
  assert.equal(parse([{ grade: "A", minScore: 70, maxScore: 100 }, { grade: "F", minScore: 0, maxScore: 70 }]), false); // overlap at 70
  assert.equal(parse([{ grade: "A", minScore: 50, maxScore: 100 }, { grade: "a", minScore: 0, maxScore: 49 }]), false); // same label
  assert.equal(parse([{ grade: "A", minScore: 69.5, maxScore: 100 }, { grade: "F", minScore: 0, maxScore: 69 }]), false); // whole numbers only
  assert.equal(parse([{ grade: "A <b>", minScore: 0, maxScore: 100 }]), false);
  assert.equal(parse([{ grade: "", minScore: 0, maxScore: 100 }]), false);
  assert.equal(bulkCreateGradingRulesSchema.safeParse({ classId: "not-a-uuid", rules: waec }).success, false);
});

function withRules(rows: any[], fn: () => Promise<void>) {
  const original = (prisma.gradingRule as any).findMany;
  (prisma.gradingRule as any).findMany = async (args: any) => {
    const allowed = (args.where.OR || []).map((c: any) => c.classId);
    return rows.filter((r) => r.schoolId === args.where.schoolId && allowed.includes(r.classId));
  };
  return fn().finally(() => {
    (prisma.gradingRule as any).findMany = original;
  });
}

test("a class uses its own scale, otherwise the school-wide one, otherwise the defaults", async () => {
  const school = { schoolId: SCHOOL_ID, classId: null, grade: "A", minScore: 80, maxScore: 100, remark: "" };
  const schoolF = { schoolId: SCHOOL_ID, classId: null, grade: "F", minScore: 0, maxScore: 79, remark: "" };
  const classOwn = { schoolId: SCHOOL_ID, classId: CLASS_A, grade: "P", minScore: 0, maxScore: 100, remark: "Pass" };

  await withRules([school, schoolF, classOwn], async () => {
    const forClassA = await GradingService.resolveRules(SCHOOL_ID, CLASS_A);
    assert.equal(forClassA.source, "class");
    assert.deepEqual(forClassA.rules.map((r) => r.grade), ["P"]);

    const forClassB = await GradingService.resolveRules(SCHOOL_ID, CLASS_B);
    assert.equal(forClassB.source, "school");
    assert.equal(GradingService.gradeFor(forClassB.rules, 75), "F");
  });

  await withRules([], async () => {
    const fallback = await GradingService.resolveRules(SCHOOL_ID, CLASS_B);
    assert.equal(fallback.source, "default");
    assert.equal(GradingService.gradeFor(fallback.rules, 70), "A");
  });
});

test("changing the school-wide scale regrades only unlocked scores in classes without their own scale", async () => {
  const originals = {
    ruleFindMany: (prisma.gradingRule as any).findMany,
    scoreFindMany: (prisma.score as any).findMany,
    scoreUpdateMany: (prisma.score as any).updateMany,
  };
  let scoreQuery: any;
  const updates: any[] = [];
  try {
    (prisma.gradingRule as any).findMany = async (args: any) => {
      if (args.distinct) return [{ classId: CLASS_A }]; // CLASS_A has its own scale
      return [
        { schoolId: SCHOOL_ID, classId: null, grade: "A", minScore: 80, maxScore: 100, remark: "" },
        { schoolId: SCHOOL_ID, classId: null, grade: "F", minScore: 0, maxScore: 79, remark: "" },
      ];
    };
    (prisma.score as any).findMany = async (args: any) => {
      scoreQuery = args;
      return [
        { id: "s1", classId: CLASS_B, total: 75, grade: "A" }, // was A under 70+, now F
        { id: "s2", classId: CLASS_B, total: 90, grade: "A" }, // unchanged
      ];
    };
    (prisma.score as any).updateMany = async (args: any) => {
      updates.push(args);
      return { count: args.where.id.in.length };
    };

    const changed = await GradingService.regradeOpenScores(SCHOOL_ID, null);

    assert.equal(changed, 1);
    assert.equal(scoreQuery.where.isLocked, false);
    assert.deepEqual(scoreQuery.where.classId, { notIn: [CLASS_A] });
    assert.deepEqual(updates, [{ where: { id: { in: ["s1"] } }, data: { grade: "F" } }]);
  } finally {
    (prisma.gradingRule as any).findMany = originals.ruleFindMany;
    (prisma.score as any).findMany = originals.scoreFindMany;
    (prisma.score as any).updateMany = originals.scoreUpdateMany;
  }
});

test("the set-up-grading banner shows until the school skips it or sets up both scale and breakdown", async () => {
  const p = prisma as any;
  const originals = { school: p.school.findUnique, rules: p.gradingRule.count, parts: p.assessmentComponent.count };
  const show = async (dismissedAt: Date | null, rules: number, parts: number) => {
    p.school.findUnique = async () => ({ gradingGuideDismissedAt: dismissedAt });
    p.gradingRule.count = async () => rules;
    p.assessmentComponent.count = async () => parts;
    return (await GradingService.getGuide(SCHOOL_ID)).data?.show;
  };
  try {
    assert.equal(await show(null, 0, 0), true);
    assert.equal(await show(null, 6, 0), true); // breakdown still to do
    assert.equal(await show(null, 0, 3), true); // scale still to do
    assert.equal(await show(null, 6, 3), false);
    assert.equal(await show(new Date(), 0, 0), false); // skipped by an admin at the school
  } finally {
    p.school.findUnique = originals.school;
    p.gradingRule.count = originals.rules;
    p.assessmentComponent.count = originals.parts;
  }
});
