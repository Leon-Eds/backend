import { z } from "zod";

export const pageViewSchema = z.object({
  path: z.string().trim().min(1).max(500).startsWith("/"),
  referrer: z.string().trim().max(1000).optional(),
  utmSource: z.string().trim().max(100).optional(),
});

export type PageViewInput = z.infer<typeof pageViewSchema>;
