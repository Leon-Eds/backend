import { Response, NextFunction } from "express";
import { AuthenticatedRequest } from "../types";
import { StaffAttendanceService } from "../services/staff-attendance.service";
import { StaffCardService } from "../services/staff-card.service";

const dateParam = (value: unknown) =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;

export class StaffAttendanceController {
  static async scan(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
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

  private static sendCard(res: Response, result: any) {
    if (!result.success || !result.data) {
      return res.status(400).json(result);
    }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename=staff_id_card_${result.data.staffNumber}.pdf`);
    return res.send(result.data.pdfBuffer);
  }

  static async downloadIdCardPdf(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await StaffCardService.generateUserStaffIdCardPdf(req.schoolId!, String(req.params.userId));
      return StaffAttendanceController.sendCard(res, result);
    } catch (error) {
      next(error);
    }
  }

  static async downloadMyIdCardPdf(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await StaffCardService.generateUserStaffIdCardPdf(req.schoolId!, req.user?.id!);
      return StaffAttendanceController.sendCard(res, result);
    } catch (error) {
      next(error);
    }
  }
}
