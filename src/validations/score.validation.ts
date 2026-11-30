import { z } from "zod";

// Marks keyed by assessment part (null = not entered yet). Each part's own maximum is checked
// against the class's breakdown when the score is saved.
const componentScoresSchema = z.record(z.string().max(40), z.number().min(0).max(100).nullable());

// Older clients send firstCA/secondCA/exam; those only fit the default CA1 20 / CA2 20 / Exam 60 layout
const markFields = {
  firstCA: z.number().min(0).max(20).optional(),
  secondCA: z.number().min(0).max(20).optional(),
  exam: z.number().min(0).max(60).optional(),
  componentScores: componentScoresSchema.optional(),
};

const hasMarks = (entry: { componentScores?: unknown; firstCA?: unknown; secondCA?: unknown; exam?: unknown }) =>
  entry.componentScores !== undefined || entry.firstCA !== undefined || entry.secondCA !== undefined || entry.exam !== undefined;

export const enterScoreSchema = z.object({
  studentId: z.string().uuid("Invalid student ID"),
  subjectId: z.string().uuid("Invalid subject ID"),
  classId: z.string().uuid("Invalid class ID"),
  termId: z.string().uuid("Invalid term ID"),
  academicSessionId: z.string().uuid("Invalid academic session ID"),
  ...markFields,
  remark: z.string().max(200).optional().default(""),
}).refine(hasMarks, { message: "Provide componentScores or firstCA/secondCA/exam.", path: ["componentScores"] });

export const bulkScoreEntrySchema = z.object({
  studentId: z.string().uuid("Invalid student ID"),
  ...markFields,
  remark: z.string().max(200).optional().default(""),
}).refine(hasMarks, { message: "Provide componentScores or firstCA/secondCA/exam.", path: ["componentScores"] });

export const bulkEnterScoresSchema = z.object({
  subjectId: z.string().uuid("Invalid subject ID"),
  classId: z.string().uuid("Invalid class ID"),
  termId: z.string().uuid("Invalid term ID"),
  academicSessionId: z.string().uuid("Invalid academic session ID"),
  scores: z.array(bulkScoreEntrySchema),
});
