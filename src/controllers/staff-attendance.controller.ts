import { Response, NextFunction } from "express";
import { AuthenticatedRequest } from "../types";
import { StaffAttendanceService } from "../services/staff-attendance.service";
import { IdCardService } from "../services/id-card.service";

const dateParam = (value: unknown) =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;

export class StaffAttendanceController {
  static async scan(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const card = await IdCardService.checkScan(req.schoolId!, "staff", req.body.staffNumber, req.body.qr);
      if (!card.ok) {
        return res.status(400).json({ success: false, message: card.message });
      }

      const result = await StaffAttendanceService.recordScan(req.schoolId!, req.user?.id!, req.body);
      return res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async getDailyRegister(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await StaffAttendanceService.getDailyRegister(req.schoolId!, dateParam(req.query.date));
      return res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async mark(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await StaffAttendanceService.markAttendance(req.schoolId!, req.user?.id!, req.body);
      return res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async clear(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await StaffAttendanceService.clearAttendance(req.schoolId!, req.body.userId, req.body.date);
      return res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async getStaffHistory(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await StaffAttendanceService.getStaffHistory(
        req.schoolId!,
        String(req.params.userId),
        dateParam(req.query.from),
        dateParam(req.query.to)
      );
      return res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async getMyHistory(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await StaffAttendanceService.getStaffHistory(
        req.schoolId!,
        req.user?.id!,
        dateParam(req.query.from),
        dateParam(req.query.to)
      );
      return res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async listDaysOff(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await StaffAttendanceService.listDaysOff(req.schoolId!, dateParam(req.query.from), dateParam(req.query.to));
      return res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async addDayOff(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await StaffAttendanceService.addDayOff(req.schoolId!, req.body);
      return res.status(result.success ? 201 : 400).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async removeDayOff(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await StaffAttendanceService.removeDayOff(req.schoolId!, String(req.params.id));
      return res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      next(error);
    }
  }
}
