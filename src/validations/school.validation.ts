import { z } from "zod";
import { isValidTimeZone } from "../services/staff-attendance.service";

export const updateSchoolSchema = z.object({
  name: z.string().max(200).optional(),
  address: z.string().max(500).optional(),
  contactEmail: z.string().email("Invalid email address").optional(),
  contactPhone: z.string().trim().min(1, "School contact phone is required").max(30).optional(),
  logoUrl: z.string().max(500).optional(),
  schoolType: z.string().max(100).optional(),
  city: z.string().max(100).optional(),
  state: z.string().max(100).optional(),
  country: z.string().max(100).optional(),
  schoolTheme: z.object({
    primaryColor: z.string().max(30).optional(),
    secondaryColor: z.string().max(30).optional(),
    accentColor: z.string().max(30).optional(),
    font: z.string().max(100).optional(),
  }).optional(),
  bankAccountName: z.string().max(200).optional(),
  bankName: z.string().max(150).optional(),
  bankAccountNumber: z.string().max(50).optional(),
  motto: z.string().max(250).optional(),
  website: z.string().max(250).optional(),
  principalName: z.string().max(200).optional(),
  principalSignatureUrl: z.string().max(500).optional(),
  schoolStampUrl: z.string().max(500).optional(),
  attendanceCheckOutEnabled: z.boolean().optional(),
  staffLateEnabled: z.boolean().optional(),
  staffLateAfter: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Late time must be HH:MM (24-hour)").optional(),
  staffWorkDays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  timeZone: z.string().max(64).refine(isValidTimeZone, "Unknown time zone").optional(),
  notificationSettings: z.object({
    attendance: z.object({
      enabled: z.boolean(),
      notifyOn: z.array(z.enum(["Present", "Absent", "Late"])).max(3),
    }),
  }).optional(),
});

export const updateSchoolPlanSchema = z.object({
  planId: z.string().uuid("Invalid plan ID format"),
});
