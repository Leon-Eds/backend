import { z } from "zod";

export const assessmentComponentSchema = z.object({
  key: z.string().regex(/^[A-Za-z0-9_]{1,40}$/, "Invalid part key").optional(),
  name: z.string().trim().min(1, "Each part needs a name").max(40),
  maxScore: z.number().int("Marks must be whole numbers").min(1).max(100),
});

export const setAssessmentComponentsSchema = z.object({
  // Omitted or null: the school-wide breakdown. A class id: that class's own breakdown.
  classId: z.string().uuid("Invalid class ID").nullable().optional(),
  components: z.array(assessmentComponentSchema).min(1).max(10),
}).superRefine(({ components }, context) => {
  const total = components.reduce((sum, c) => sum + c.maxScore, 0);
  if (total !== 100) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["components"], message: `The parts must add up to exactly 100 (currently ${total}).` });
  }
  const names = components.map((c) => c.name.trim().toLowerCase());
  if (new Set(names).size !== names.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["components"], message: "Each part name may only appear once." });
  }
  const keys = components.map((c) => c.key).filter(Boolean);
  if (new Set(keys).size !== keys.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["components"], message: "Duplicate part keys." });
  }
});
