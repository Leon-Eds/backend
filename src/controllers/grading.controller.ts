import { Response, NextFunction } from "express";
import { AuthenticatedRequest } from "../types";
import { z } from "zod";
import { GradingService } from "../services/grading.service";
import { failResponse } from "../utils/response";

export class GradingController {
  static async setGradingRules(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const schoolId = req.schoolId!;
      const result = await GradingService.setGradingRules(schoolId, req.body);
      if (result.success) {
        return res.status(200).json(result);
      }
      return res.status(400).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async getGradingRules(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const schoolId = req.schoolId!;
      const classId = typeof req.query.classId === "string" && req.query.classId ? req.query.classId : null;
      if (classId && !z.string().uuid().safeParse(classId).success) {
        return res.status(400).json(failResponse("Invalid class ID."));
      }
      const result = await GradingService.getGradingRules(schoolId, classId);
      return res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async getClassOverrides(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await GradingService.getClassOverrides(req.schoolId!);
      return res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async clearClassRules(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const classId = req.params.classId;
      if (!z.string().uuid().safeParse(classId).success) {
        return res.status(400).json(failResponse("Invalid class ID."));
      }
      const result = await GradingService.clearClassRules(req.schoolId!, classId);
      if (result.success) {
        return res.status(200).json(result);
      }
      return res.status(404).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async getGuide(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await GradingService.getGuide(req.schoolId!);
      return res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async dismissGuide(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await GradingService.dismissGuide(req.schoolId!);
      return res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }
}
