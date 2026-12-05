import { Router } from "express";
import { StaffAttendanceController } from "../controllers/staff-attendance.controller";
import { authMiddleware } from "../middlewares/auth.middleware";
import { requireSchoolId } from "../middlewares/tenant.middleware";
import { validateBody } from "../middlewares/validation.middleware";
import {
  scanStaffAttendanceSchema,
  markStaffAttendanceSchema,
  clearStaffAttendanceSchema,
  addDayOffSchema,
} from "../validations/staff-attendance.validation";
import { createRateLimiter } from "../middlewares/security.middleware";

import { IdCardController } from "../controllers/id-card.controller";
const router = Router();
const scanLimit = createRateLimiter({ windowMs: 60 * 1000, max: 120, keyPrefix: "staff-attendance-scan" });
const pdfLimit = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 30, keyPrefix: "staff-attendance-id-pdf" });
const previewLimit = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 120, keyPrefix: "staff-id-preview" });
const admins = authMiddleware(["SuperAdmin", "SchoolAdmin"]);
const staff = authMiddleware(["Teacher", "Bursar", "AttendanceOfficer"]);

/**
 * @swagger
 * /api/staff-attendance/scan:
 *   post:
 *     summary: Scan a staff ID card to check a teacher, bursar or attendance officer in or out
 *     description: |
 *       Follows the school's check-out setting like student scans. When the school enforces a
 *       late time, check-ins after it are marked Late.
 *     tags: [Staff Attendance]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [staffNumber, date]
 *             properties:
 *               staffNumber:
 *                 type: string
 *                 example: STF-0001
 *               date:
 *                 type: string
 *                 example: "2026-11-27"
 *               mode:
 *                 type: string
 *                 enum: [checkIn, checkOut]
 *     responses:
 *       200:
 *         description: Scan recorded; data.event is CheckIn, CheckOut, AlreadyCheckedIn, AlreadyCheckedOut or NotCheckedIn
 */
router.post(
  "/scan",
  scanLimit,
  authMiddleware(["SchoolAdmin", "AttendanceOfficer"]),
  requireSchoolId,
  validateBody(scanStaffAttendanceSchema),
  StaffAttendanceController.scan
);

/**
 * @swagger
 * /api/staff-attendance/me:
 *   get:
 *     summary: The signed-in staff member's own attendance, day by day with totals
 *     tags: [Staff Attendance]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: from
 *         schema: { type: string }
 *       - in: query
 *         name: to
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Attendance history retrieved
 */
router.get("/me", staff, requireSchoolId, StaffAttendanceController.getMyHistory);

/**
 * @swagger
 * /api/staff-attendance/me/idcard/pdf:
 *   get:
 *     summary: No longer available; staff preview their card at /api/id-cards/me/preview
 *     tags: [Staff Attendance]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: PDF file
 */
router.get("/me/idcard/pdf", staff, requireSchoolId, IdCardController.myPdfBlocked);

/**
 * @swagger
 * /api/staff-attendance:
 *   get:
 *     summary: The day's staff register with each staff member's status and times
 *     tags: [Staff Attendance]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: date
 *         schema: { type: string }
 *         description: YYYY-MM-DD, defaults to today in the school's time zone
 *     responses:
 *       200:
 *         description: Staff register retrieved
 */
router.get("/", admins, requireSchoolId, StaffAttendanceController.getDailyRegister);

/**
 * @swagger
 * /api/staff-attendance/mark:
 *   post:
 *     summary: Mark or correct staff statuses for a day (Present, Late, Absent, Excused)
 *     tags: [Staff Attendance]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Staff attendance saved
 */
router.post("/mark", admins, requireSchoolId, validateBody(markStaffAttendanceSchema), StaffAttendanceController.mark);

/**
 * @swagger
 * /api/staff-attendance/clear:
 *   post:
 *     summary: Remove a staff member's record for a day
 *     tags: [Staff Attendance]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Staff attendance cleared
 */
router.post("/clear", admins, requireSchoolId, validateBody(clearStaffAttendanceSchema), StaffAttendanceController.clear);

/**
 * @swagger
 * /api/staff-attendance/days-off:
 *   get:
 *     summary: Dates staff are not expected in (holidays, breaks)
 *     tags: [Staff Attendance]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Days off retrieved
 *   post:
 *     summary: Add a day off
 *     tags: [Staff Attendance]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Day off added
 */
router.get("/days-off", admins, requireSchoolId, StaffAttendanceController.listDaysOff);
router.post("/days-off", admins, requireSchoolId, validateBody(addDayOffSchema), StaffAttendanceController.addDayOff);

/**
 * @swagger
 * /api/staff-attendance/days-off/{id}:
 *   delete:
 *     summary: Remove a day off
 *     tags: [Staff Attendance]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Day off removed
 */
router.delete("/days-off/:id", admins, requireSchoolId, StaffAttendanceController.removeDayOff);

/**
 * @swagger
 * /api/staff-attendance/staff/{userId}/history:
 *   get:
 *     summary: One staff member's attendance, day by day with totals
 *     tags: [Staff Attendance]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Attendance history retrieved
 */
router.get("/staff/:userId/history", admins, requireSchoolId, StaffAttendanceController.getStaffHistory);

/**
 * @swagger
 * /api/staff-attendance/staff/{userId}/idcard/pdf:
 *   get:
 *     summary: Download a staff member's or school admin's ID card once it is paid for
 *     tags: [Staff Attendance]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: PDF file
 */
router.get("/staff/:userId/idcard/pdf", pdfLimit, admins, requireSchoolId, IdCardController.staffPdf);

/**
 * @swagger
 * /api/staff-attendance/staff/{userId}/idcard/preview:
 *   get:
 *     summary: Watermarked preview of a staff member's or school admin's ID card
 *     tags: [Staff Attendance]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: PNG image of the card with a watermark and a QR code that doesn't scan
 */
router.get("/staff/:userId/idcard/preview", previewLimit, admins, requireSchoolId, IdCardController.staffPreview);

export default router;
