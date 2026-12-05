import { z } from "zod";

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format");

export const scanStaffAttendanceSchema = z.object({
  staffNumber: z.string().trim().min(1, "Staff number is required").max(50),
  date: dateString,
  // Explicit check-in or check-out (scanner buttons); omitted = automatic
  mode: z.enum(["checkIn", "checkOut"]).optional(),
  // Raw text the camera read from the card's QR code; absent when the number was typed in
  qr: z.string().max(500).optional(),
});

export const markStaffAttendanceSchema = z.object({
  date: dateString,
  records: z.array(
    z.object({
      userId: z.string().uuid("Invalid staff ID"),
      status: z.enum(["Present", "Late", "Absent", "Excused"]),
      remarks: z.string().max(200).optional().default(""),
    })
  ).min(1, "At least one attendance record is required").max(500),
});

export const clearStaffAttendanceSchema = z.object({
  userId: z.string().uuid("Invalid staff ID"),
  date: dateString,
});

export const addDayOffSchema = z.object({
  date: dateString,
  reason: z.string().trim().max(150).optional().default(""),
});
