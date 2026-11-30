import { randomUUID } from "crypto";
import { prisma } from "../config/db";
import { successResponse, failResponse } from "../utils/response";

export interface AssessmentPart {
  key: string;
  name: string;
  maxScore: number;
}

export type AssessmentSource = "frozen" | "class" | "school" | "default";

export interface ScoreValues {
  componentScores: Record<string, number | null>;
  total: number;
  // Kept filled for the CA1/CA2/Exam layout so older readers of these columns still work
  firstCA: number;
  secondCA: number;
  exam: number;
}

export class AssessmentService {
  /** The original layout. Its keys match the Score columns, so pre-breakdown scores read straight from them. */
  static readonly DefaultParts: AssessmentPart[] = [
    { key: "firstCA", name: "CA1", maxScore: 20 },
    { key: "secondCA", name: "CA2", maxScore: 20 },
    { key: "exam", name: "Exam", maxScore: 60 },
  ];

  private static readonly LegacyKeys = ["firstCA", "secondCA", "exam"] as const;

  private static toParts(rows: { key: string; name: string; maxScore: number; order: number }[]): AssessmentPart[] {
    return [...rows].sort((a, b) => a.order - b.order).map((r) => ({ key: r.key, name: r.name, maxScore: r.maxScore }));
  }

  /** The breakdown a class is set up with: its own, else the school-wide one, else the default. */
  static async resolveConfig(schoolId: string, classId?: string | null): Promise<{ parts: AssessmentPart[]; source: AssessmentSource }> {
    const rows = await prisma.assessmentComponent.findMany({
      where: { schoolId, termId: null, OR: classId ? [{ classId }, { classId: null }] : [{ classId: null }] },
    });
    const classRows = classId ? rows.filter((r) => r.classId === classId) : [];
    const schoolRows = rows.filter((r) => r.classId === null);
    if (classRows.length > 0) return { parts: this.toParts(classRows), source: "class" };
    if (schoolRows.length > 0) return { parts: this.toParts(schoolRows), source: "school" };
    return { parts: [...this.DefaultParts], source: "default" };
  }

  /**
   * The breakdown scores for a class and term are entered against. Once a class has scores for a
   * term its breakdown is frozen, so later setting changes only affect terms without scores.
   */
  static async layoutFor(schoolId: string, classId: string, termId: string): Promise<{ parts: AssessmentPart[]; frozen: boolean; source: AssessmentSource }> {
    const frozenRows = await prisma.assessmentComponent.findMany({ where: { schoolId, classId, termId } });
    if (frozenRows.length > 0) return { parts: this.toParts(frozenRows), frozen: true, source: "frozen" };

    // Scores entered before breakdowns existed have no frozen copy; they were entered on the default layout
    const existing = await prisma.score.count({ where: { schoolId, classId, termId } });
    if (existing > 0) return { parts: [...this.DefaultParts], frozen: true, source: "default" };

    const { parts, source } = await this.resolveConfig(schoolId, classId);
    return { parts, frozen: false, source };
  }

  /** Freeze a breakdown for a class and term; call before saving its first score. */
  static async freezeLayout(schoolId: string, classId: string, termId: string, parts: AssessmentPart[]) {
    await prisma.assessmentComponent.createMany({
      data: parts.map((p, order) => ({ schoolId, classId, termId, key: p.key, name: p.name, maxScore: p.maxScore, order })),
      skipDuplicates: true, // two teachers saving the first scores at once
    });
  }

  /** Marks per part for a stored score, falling back to the old columns for pre-breakdown scores. */
  static valuesOf(score: any, parts: AssessmentPart[]): Record<string, number | null> {
    const stored = score.componentScores && typeof score.componentScores === "object" ? score.componentScores : null;
    const values: Record<string, number | null> = {};
    for (const p of parts) {
      if (stored) {
        const v = stored[p.key];
        values[p.key] = v === null || v === undefined ? null : Number(v);
      } else {
        values[p.key] = (this.LegacyKeys as readonly string[]).includes(p.key) ? Number(score[p.key] ?? 0) : null;
      }
    }
    return values;
  }

  /** Parts with their marks, in order, for result sheets and report cards. */
  static breakdownOf(score: any, parts: AssessmentPart[]) {
    const values = this.valuesOf(score, parts);
    return parts.map((p) => ({ key: p.key, name: p.name, maxScore: p.maxScore, score: values[p.key] }));
  }

  /** "CA1 15, Project 8, Exam 50" for exports that mix classes with different breakdowns. */
  static breakdownText(score: any, parts: AssessmentPart[]): string {
    return this.breakdownOf(score, parts).map((b) => `${b.name} ${b.score ?? "-"}`).join(", ");
  }

  /**
   * Turn an entry into stored values. Accepts componentScores keyed by part, or the old
   * firstCA/secondCA/exam fields when the class uses the default layout.
   */
  static buildEntry(parts: AssessmentPart[], entry: any): { ok: true; values: ScoreValues } | { ok: false; message: string } {
    let input: Record<string, unknown>;
    if (entry.componentScores && typeof entry.componentScores === "object") {
      input = entry.componentScores;
      const unknown = Object.keys(input).filter((k) => !parts.some((p) => p.key === k));
      if (unknown.length > 0) {
        return { ok: false, message: "The score breakdown for this class has changed. Reload the score sheet and try again." };
      }
    } else {
      const isDefaultLayout = parts.length === 3 && parts.every((p) => (this.LegacyKeys as readonly string[]).includes(p.key));
      if (!isDefaultLayout) {
        return { ok: false, message: "This class uses a custom score breakdown. Reload the score sheet and try again." };
      }
      input = { firstCA: entry.firstCA ?? null, secondCA: entry.secondCA ?? null, exam: entry.exam ?? null };
    }

    const componentScores: Record<string, number | null> = {};
    let total = 0;
    for (const p of parts) {
      const raw = input[p.key];
      if (raw === null || raw === undefined) {
        componentScores[p.key] = null;
        continue;
      }
      const value = Number(raw);
      if (!Number.isFinite(value) || value < 0 || value > p.maxScore) {
        return { ok: false, message: `${p.name} must be between 0 and ${p.maxScore}.` };
      }
      componentScores[p.key] = value;
      total += value;
    }

    const legacy = (key: string) => Number(componentScores[key] ?? 0);
    return {
      ok: true,
      values: {
        componentScores,
        total: Math.round(total * 100) / 100,
        firstCA: legacy("firstCA"),
        secondCA: legacy("secondCA"),
        exam: legacy("exam"),
      },
    };
  }

  // ---- Admin settings ----

  static async getConfig(schoolId: string, classId?: string | null) {
    const { parts, source } = await this.resolveConfig(schoolId, classId);
    return successResponse({ parts, source }, "Score breakdown retrieved.");
  }

  static async setConfig(schoolId: string, request: any) {
    const classId: string | null = request.classId || null;
    if (classId) {
      const classEntity = await prisma.class.findFirst({ where: { id: classId, schoolId } });
      if (!classEntity) {
        return failResponse("Class not found.");
      }
    }

    // Keys identify parts inside stored scores: existing parts keep theirs, new parts get a new one
    const rows = request.components.map((c: any, order: number) => ({
      schoolId,
      classId,
      termId: null,
      key: c.key || `p_${randomUUID().slice(0, 8)}`,
      name: c.name.trim(),
      maxScore: c.maxScore,
      order,
    }));

    await prisma.$transaction([
      prisma.assessmentComponent.deleteMany({ where: { schoolId, classId, termId: null } }),
      prisma.assessmentComponent.createMany({ data: rows }),
    ]);

    return successResponse(
      { parts: this.toParts(rows), source: classId ? "class" : "school" },
      "Score breakdown saved. It applies to terms where the class has no scores yet."
    );
  }

  static async clearClassConfig(schoolId: string, classId: string) {
    const classEntity = await prisma.class.findFirst({ where: { id: classId, schoolId } });
    if (!classEntity) {
      return failResponse("Class not found.");
    }
    await prisma.assessmentComponent.deleteMany({ where: { schoolId, classId, termId: null } });
    return successResponse(true, "Class now uses the school-wide score breakdown.");
  }

  static async getClassOverrides(schoolId: string) {
    const rows = await prisma.assessmentComponent.groupBy({
      by: ["classId"],
      where: { schoolId, classId: { not: null }, termId: null },
      _count: { _all: true },
    });
    return successResponse(
      rows.map((r) => ({ classId: r.classId as string, partCount: r._count._all })),
      "Classes with their own score breakdown retrieved."
    );
  }

  /** The breakdown in force for a class and term, for score sheets and the settings page. */
  static async getLayout(schoolId: string, classId: string, termId: string) {
    const [classEntity, term] = await Promise.all([
      prisma.class.findFirst({ where: { id: classId, schoolId } }),
      prisma.term.findFirst({ where: { id: termId, academicSession: { schoolId } } }),
    ]);
    if (!classEntity || !term) {
      return failResponse("Class or term not found.");
    }
    const layout = await this.layoutFor(schoolId, classId, termId);
    return successResponse(layout, "Score breakdown for this term retrieved.");
  }
}
