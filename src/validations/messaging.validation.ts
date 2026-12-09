import { z } from "zod";
import { MESSAGE_MAX_LENGTH } from "../services/messaging.service";

const body = z
  .string()
  .trim()
  .min(1, "Write a message first")
  .max(MESSAGE_MAX_LENGTH, `Messages can be at most ${MESSAGE_MAX_LENGTH} characters`);

export const startConversationSchema = z.object({
  recipientId: z.string().uuid("Choose who to message"),
  body,
});

export const sendMessageSchema = z.object({ body });

export const updateMessagingSettingsSchema = z
  .object({ studentRepliesToAdmin: z.boolean().optional(), parentEmails: z.boolean().optional() })
  .refine((d) => d.studentRepliesToAdmin !== undefined || d.parentEmails !== undefined, "Provide at least one setting");
