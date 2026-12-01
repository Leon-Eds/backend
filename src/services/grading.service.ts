import { prisma } from "../config/db";
import { successResponse, failResponse } from "../utils/response";

export interface GradeBand {
  grade: string;
  minScore: number;
  maxScore: number;
  remark: string;
}

export type GradingSource = "class" | "school" | "default";

export class GradingService {
  static readonly DefaultRules: GradeBand[] = [
    { grade: "A", minScore: 70, maxScore: 100, remark: "Excellent" },
    { grade: "B", minScore: 60, maxScore: 69, remark: "Very Good" },
    { grade: "C", minScore: 50, maxScore: 59, remark: "Good" },
    { grade: "D", minScore: 45, maxScore: 49, remark: "Fair" },
    { grade: "E", minScore: 40, maxScore: 44, remark: "Pass" },
    { grade: "F", minScore: 0, maxScore: 39, remark: "Fail" },
  ];

  /**
   * The scale that applies to a class: its own rules if it has any, otherwise the
   * school-wide rules, otherwise the built-in defaults. Sorted highest band first.
   */
  static async resolveRules(schoolId: string, classId?: string | null): Promise<{ rules: GradeBand[]; source: GradingSource }> {
    const rows = await prisma.gradingRule.findMany({
      where: { schoolId, OR: classId ? [{ classId }, { classId: null }] : [{ classId: null }] },
      orderBy: { maxScore: "desc" },
    });

    const toBand = (r: any): GradeBand => ({ grade: r.grade, minScore: r.minScore, maxScore: r.maxScore, remark: r.remark });
    const classRules = classId ? rows.filter((r) => r.classId === classId) : [];
    const schoolRules = rows.filter((r) => r.classId === null);
    if (classRules.length > 0) return { rules: classRules.map(toBand), source: "class" };
    if (schoolRules.length > 0) return { rules: schoolRules.map(toBand), source: "school" };
    return { rules: [...this.DefaultRules], source: "default" };
  }

  /** Band for a total. Boundaries are whole numbers, so the total is rounded first. */
  static bandFor(rules: GradeBand[], score: number): GradeBand | undefined {
    const intScore = Math.round(score);
    return rules.find((r) => intScore >= r.minScore && intScore <= r.maxScore);
  }

  static gradeFor(rules: GradeBand[], score: number): string {
    const band = this.bandFor(rules, score);
    if (band) return band.grade;
    // Rules always cover 0-100, so this only happens for out-of-range totals: use the lowest band
    const lowest = [...rules].sort((a, b) => a.minScore - b.minScore)[0];
    return lowest?.grade || "F";
  }

  static remarkFor(rules: GradeBand[], score: number): string {
    return this.bandFor(rules, score)?.remark || "";
  }

  static async setGradingRules(schoolId: string, request: any) {
    const school = await prisma.school.findUnique({
      where: { id: schoolId },
    });

    if (!school) {
      return failResponse("School not found.");
    }

    const classId: string | null = request.classId || null;
    if (classId) {
      const classEntity = await prisma.class.findFirst({ where: { id: classId, schoolId } });
      if (!classEntity) {
        return failResponse("Class not found.");
      }
    }

    // Replace the rules for this scope (the school-wide scale or one class's scale)
    await prisma.$transaction([
      prisma.gradingRule.deleteMany({
        where: { schoolId, classId },
      }),
      prisma.gradingRule.createMany({
        data: request.rules.map((r: any) => ({
          schoolId,
          classId,
          grade: r.grade.trim(),
          minScore: r.minScore,
          maxScore: r.maxScore,
          remark: r.remark || "",
        })),
      }),
    ]);

    const regraded = await this.regradeOpenScores(schoolId, classId);

    const newRules = await prisma.gradingRule.findMany({
      where: { schoolId, classId },
      orderBy: { maxScore: "desc" },
    });

    const response = newRules.map((r) => ({
      id: r.id,
      classId: r.classId,
      grade: r.grade,
      minScore: r.minScore,
      maxScore: r.maxScore,
      remark: r.remark,
    }));

    return successResponse(response, `Grading rules updated successfully. ${regraded} unsubmitted scores were regraded.`);
  }

  /** Remove a class's own scale so it goes back to the school-wide one. */
  static async clearClassRules(schoolId: string, classId: string) {
    const classEntity = await prisma.class.findFirst({ where: { id: classId, schoolId } });
    if (!classEntity) {
      return failResponse("Class not found.");
    }

    await prisma.gradingRule.deleteMany({ where: { schoolId, classId } });
    const regraded = await this.regradeOpenScores(schoolId, classId);

    return successResponse(true, `Class now uses the school-wide grading rules. ${regraded} unsubmitted scores were regraded.`);
  }

  static async getGradingRules(schoolId: string, classId?: string | null) {
    const { rules, source } = await this.resolveRules(schoolId, classId);

    const message =
      source === "class" ? "Class grading rules retrieved."
      : source === "school" ? "Grading rules retrieved."
      : "Default grading rules (no custom rules configured).";

    return successResponse(
      rules.map((r) => ({ ...r, classId: source === "class" ? classId : null, source })),
      message
    );
  }

  /** Classes that have their own scale instead of the school-wide one. */
  static async getClassOverrides(schoolId: string) {
    const rows = await prisma.gradingRule.groupBy({
      by: ["classId"],
      where: { schoolId, classId: { not: null } },
      _count: { _all: true },
    });
    return successResponse(
      rows.map((r) => ({ classId: r.classId as string, ruleCount: r._count._all })),
      "Classes with custom grading rules retrieved."
    );
  }

  /**
   * Whether to show admins the "set up grading" banner: until someone at the school skips it,
   * or the school has set up both its own grading scale and its own score breakdown.
   */
  static async getGuide(schoolId: string) {
    const [school, ruleCount, partCount] = await Promise.all([
      prisma.school.findUnique({ where: { id: schoolId }, select: { gradingGuideDismissedAt: true } }),
      prisma.gradingRule.count({ where: { schoolId } }),
      prisma.assessmentComponent.count({ where: { schoolId, termId: null } }),
    ]);
    const hasGradingScale = ruleCount > 0;
    const hasScoreBreakdown = partCount > 0;
    const dismissed = !!school?.gradingGuideDismissedAt;
    return successResponse(
      { show: !dismissed && !(hasGradingScale && hasScoreBreakdown), dismissed, hasGradingScale, hasScoreBreakdown },
      "Grading guide status retrieved."
    );
  }

  /** Skip the banner for every admin at the school. */
  static async dismissGuide(schoolId: string) {
    await prisma.school.update({ where: { id: schoolId }, data: { gradingGuideDismissedAt: new Date() } });
    return successResponse(true, "Grading guide dismissed.");
  }

  /**
   * Recompute grades for scores that have not been submitted yet (submitting results locks
   * their scores). With a classId only that class is regraded; without one, every class
   * that follows the school-wide scale is.
   */
  static async regradeOpenScores(schoolId: string, classId: string | null): Promise<number> {
    let classFilter: any;
    if (classId) {
      classFilter = classId;
    } else {
      const overridden = await prisma.gradingRule.findMany({
        where: { schoolId, classId: { not: null } },
        select: { classId: true },
        distinct: ["classId"],
      });
      classFilter = { notIn: overridden.map((r) => r.classId as string) };
    }

    const scores = await prisma.score.findMany({
      where: { schoolId, isLocked: false, classId: classFilter },
      select: { id: true, classId: true, total: true, grade: true },
    });
    if (scores.length === 0) return 0;

    // Resolve each class's scale once, then batch updates by new grade
    const rulesByClass = new Map<string, GradeBand[]>();
    const idsByGrade = new Map<string, string[]>();
    for (const s of scores) {
      let rules = rulesByClass.get(s.classId);
      if (!rules) {
        rules = (await this.resolveRules(schoolId, s.classId)).rules;
        rulesByClass.set(s.classId, rules);
      }
      const grade = this.gradeFor(rules, Number(s.total));
      if (grade === s.grade) continue;
      const ids = idsByGrade.get(grade) || [];
      ids.push(s.id);
      idsByGrade.set(grade, ids);
    }

    let changed = 0;
    for (const [grade, ids] of idsByGrade) {
      const result = await prisma.score.updateMany({ where: { id: { in: ids } }, data: { grade } });
      changed += result.count;
    }
    return changed;
  }

  static async getGrade(schoolId: string, score: number, classId?: string | null): Promise<string> {
    const { rules } = await this.resolveRules(schoolId, classId);
    return this.gradeFor(rules, score);
  }

  static async getRemark(schoolId: string, score: number, classId?: string | null): Promise<string> {
    const { rules } = await this.resolveRules(schoolId, classId);
    return this.remarkFor(rules, score) || "Fail";
  }
}
