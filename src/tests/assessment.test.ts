import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../config/db";
import { AssessmentService, AssessmentPart } from "../services/assessment.service";
import { ReportCardService } from "../services/report-card.service";
import { ResultService } from "../services/result.service";
import { PdfGenerator } from "../utils/pdf-generator";
import { setAssessmentComponentsSchema } from "../validations/assessment.validation";
import { bulkEnterScoresSchema } from "../validations/score.validation";

const SCHOOL_ID = "11111111-1111-4111-8111-111111111111";
const CLASS_ID = "22222222-2222-4222-8222-222222222222";
const TERM_ID = "33333333-3333-4333-8333-333333333333";

const custom: AssessmentPart[] = [
  { key: "p_test", name: "Test", maxScore: 15 },
  { key: "p_project", name: "Project", maxScore: 15 },
  { key: "p_exam", name: "Exam", maxScore: 70 },
];

test("builds totals from custom parts and leaves blanks out of the total", () => {
  const built = AssessmentService.buildEntry(custom, { componentScores: { p_test: 12, p_project: null, p_exam: 55.5 } });
  assert.equal(built.ok, true);
  if (!built.ok) return;
  assert.equal(built.values.total, 67.5);
  assert.deepEqual(built.values.componentScores, { p_test: 12, p_project: null, p_exam: 55.5 });
  assert.equal(built.values.firstCA, 0); // old columns stay 0 for custom layouts
});

test("rejects marks above a part's maximum and parts the class doesn't have", () => {
  const over = AssessmentService.buildEntry(custom, { componentScores: { p_test: 16 } });
  assert.equal(over.ok, false);
  if (!over.ok) assert.match(over.message, /Test must be between 0 and 15/);

  const stale = AssessmentService.buildEntry(custom, { componentScores: { firstCA: 10 } });
  assert.equal(stale.ok, false);
  if (!stale.ok) assert.match(stale.message, /Reload the score sheet/);
});

test("old firstCA/secondCA/exam requests still work on the default layout, and only there", () => {
  const legacy = AssessmentService.buildEntry(AssessmentService.DefaultParts, { firstCA: 15, secondCA: 18, exam: 50 });
  assert.equal(legacy.ok, true);
  if (legacy.ok) {
    assert.equal(legacy.values.total, 83);
    assert.equal(legacy.values.exam, 50);
    assert.deepEqual(legacy.values.componentScores, { firstCA: 15, secondCA: 18, exam: 50 });
  }
  assert.equal(AssessmentService.buildEntry(custom, { firstCA: 15, secondCA: 18, exam: 50 }).ok, false);
});

test("reads pre-breakdown scores from the old columns", () => {
  const old = { firstCA: 10, secondCA: 12, exam: 40, componentScores: null };
  assert.deepEqual(AssessmentService.valuesOf(old, AssessmentService.DefaultParts), { firstCA: 10, secondCA: 12, exam: 40 });
  assert.equal(AssessmentService.breakdownText(old, AssessmentService.DefaultParts), "CA1 10, CA2 12, Exam 40");
});

test("breakdowns must be whole numbers adding up to exactly 100, with unique names", () => {
  const parse = (components: any[]) => setAssessmentComponentsSchema.safeParse({ components }).success;
  assert.equal(parse([{ name: "Test", maxScore: 30 }, { name: "Exam", maxScore: 70 }]), true);
  assert.equal(parse([{ name: "Test", maxScore: 30 }, { name: "Exam", maxScore: 60 }]), false); // 90
  assert.equal(parse([{ name: "Test", maxScore: 40 }, { name: "Exam", maxScore: 70 }]), false); // 110
  assert.equal(parse([{ name: "Test", maxScore: 30.5 }, { name: "Exam", maxScore: 69.5 }]), false);
  assert.equal(parse([{ name: "Exam", maxScore: 30 }, { name: "exam", maxScore: 70 }]), false);
  assert.equal(parse([{ name: "Exam", maxScore: 100 }]), true);
  assert.equal(parse(Array.from({ length: 11 }, (_, i) => ({ name: `P${i}`, maxScore: i === 0 ? 90 : 1 }))), false);
});

test("score requests accept componentScores or the old fields, but need one of them", () => {
  const base = { subjectId: SCHOOL_ID, classId: CLASS_ID, termId: TERM_ID, academicSessionId: TERM_ID };
  const ok = (scores: any[]) => bulkEnterScoresSchema.safeParse({ ...base, scores }).success;
  assert.equal(ok([{ studentId: SCHOOL_ID, componentScores: { p_test: 10, p_exam: null } }]), true);
  assert.equal(ok([{ studentId: SCHOOL_ID, firstCA: 10, secondCA: 10, exam: 50 }]), true);
  assert.equal(ok([{ studentId: SCHOOL_ID }]), false);
});

function withPrisma(mocks: { frozen?: any[]; scoreCount?: number; config?: any[] }, fn: () => Promise<void>) {
  const originals = {
    findMany: (prisma.assessmentComponent as any).findMany,
    count: (prisma.score as any).count,
  };
  (prisma.assessmentComponent as any).findMany = async (args: any) =>
    args.where.termId ? mocks.frozen || [] : mocks.config || [];
  (prisma.score as any).count = async () => mocks.scoreCount || 0;
  return fn().finally(() => {
    (prisma.assessmentComponent as any).findMany = originals.findMany;
    (prisma.score as any).count = originals.count;
  });
}

test("a term's breakdown is frozen once the class has scores; otherwise the current setup applies", async () => {
  const row = (key: string, name: string, maxScore: number, order: number, classId: string | null = null) => ({ key, name, maxScore, order, classId });

  // Frozen copy exists
  await withPrisma({ frozen: [row("p_exam", "Exam", 70, 1, CLASS_ID), row("p_test", "Test", 30, 0, CLASS_ID)] }, async () => {
    const layout = await AssessmentService.layoutFor(SCHOOL_ID, CLASS_ID, TERM_ID);
    assert.equal(layout.frozen, true);
    assert.deepEqual(layout.parts.map((p) => p.name), ["Test", "Exam"]); // in order
  });

  // Scores from before breakdowns: frozen on CA1/CA2/Exam even though the school set something else
  await withPrisma({ scoreCount: 4, config: [row("p_exam", "Exam", 100, 0)] }, async () => {
    const layout = await AssessmentService.layoutFor(SCHOOL_ID, CLASS_ID, TERM_ID);
    assert.equal(layout.frozen, true);
    assert.deepEqual(layout.parts.map((p) => p.key), ["firstCA", "secondCA", "exam"]);
  });

  // No scores yet: the class's own breakdown beats the school-wide one
  await withPrisma({ config: [row("p_exam", "Exam", 100, 0), row("c_a", "Practical", 40, 0, CLASS_ID), row("c_b", "Exam", 60, 1, CLASS_ID)] }, async () => {
    const layout = await AssessmentService.layoutFor(SCHOOL_ID, CLASS_ID, TERM_ID);
    assert.equal(layout.frozen, false);
    assert.equal(layout.source, "class");
    assert.deepEqual(layout.parts.map((p) => p.name), ["Practical", "Exam"]);
  });

  // Nothing set up: the default
  await withPrisma({}, async () => {
    const layout = await AssessmentService.layoutFor(SCHOOL_ID, CLASS_ID, TERM_ID);
    assert.equal(layout.source, "default");
    assert.deepEqual(layout.parts.map((p) => p.maxScore), [20, 20, 60]);
  });
});

test("report card PDF columns follow the class's breakdown", async () => {
  const originals = { getStudentResult: ResultService.getStudentResult, render: PdfGenerator.renderTemplateToPdf };
  let templateData: any;
  try {
    (ResultService as any).getStudentResult = async () => ({
      success: true,
      data: {
        studentName: "Ada", termName: "First", schoolInfo: { name: "Greenfield" },
        assessmentComponents: custom,
        subjectScores: [{
          subjectName: "Maths", total: 80, grade: "A",
          breakdown: [
            { key: "p_test", name: "Test", maxScore: 15, score: 12 },
            { key: "p_project", name: "Project", maxScore: 15, score: null },
            { key: "p_exam", name: "Exam", maxScore: 70, score: 68 },
          ],
        }],
      },
    });
    (PdfGenerator as any).renderTemplateToPdf = async (_name: string, data: any) => {
      templateData = data;
      return Buffer.from("pdf");
    };

    await ReportCardService.generateReportCardPdf("school", "student", "term");
    assert.deepEqual(templateData.assessmentColumns, [
      { name: "Test", maxScore: 15 },
      { name: "Project", maxScore: 15 },
      { name: "Exam", maxScore: 70 },
    ]);
    assert.deepEqual(templateData.grades[0].marks, [12, "-", 68]);
  } finally {
    (ResultService as any).getStudentResult = originals.getStudentResult;
    (PdfGenerator as any).renderTemplateToPdf = originals.render;
  }
});
