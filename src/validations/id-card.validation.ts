import { z } from "zod";

const price = z.number().int("Prices must be whole naira amounts").min(0).max(1_000_000);

export const updateIdCardSettingsSchema = z
  .object({ virtualCardPrice: price.optional(), physicalCardPrice: price.optional() })
  .refine((d) => d.virtualCardPrice !== undefined || d.physicalCardPrice !== undefined, "Provide at least one price");

export const setIdCardAccessSchema = z.object({
  // true: always allow downloads, false: always block, null: follow payments
  override: z.boolean().nullable(),
});

// Kept small so a batch of PDFs stays under the hosting response-size limit
export const MAX_CARD_BATCH = 8;

export const renderIdCardBatchSchema = z.object({
  holders: z
    .array(z.object({ type: z.enum(["Admin", "Staff", "Student"]), id: z.string().uuid() }))
    .min(1)
    .max(MAX_CARD_BATCH),
});

export const createIdCardOrderSchema = z.object({
  type: z.enum(["Virtual", "Physical"]),
  // Which groups to pay for; at least one
  groups: z
    .array(z.enum(["Admin", "Staff", "Student"]))
    .min(1, "Choose at least one group to pay for")
    .max(3)
    .transform((g) => [...new Set(g)]),
});

export const setIdCardPrintStatusSchema = z.object({
  printStatus: z.enum(["ToPrint", "Delivered"]),
});
