import { Response, NextFunction } from "express";
import { z } from "zod";
import { AuthenticatedRequest } from "../types";
import { AssessmentService } from "../services/assessment.service";
import { failResponse } from "../utils/response";

const isUuid = (value: unknown): value is string => typeof value === "string" && z.string().uuid().safeParse(value).success;

export class AssessmentController {
  static async getConfig(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const classId = req.query.classId || null;
      if (classId && !isUuid(classId)) {
        return res.status(400).json(failResponse("Invalid class ID."));
      }
      const result = await AssessmentService.getConfig(req.schoolId!, classId as string | null);
      return res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async setConfig(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await AssessmentService.setConfig(req.schoolId!, req.body);
      if (result.success) {
        return res.status(200).json(result);
      }
      return res.status(400).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async getClassOverrides(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await AssessmentService.getClassOverrides(req.schoolId!);
      return res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async clearClassConfig(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      if (!isUuid(req.params.classId)) {
        return res.status(400).json(failResponse("Invalid class ID."));
      }
      const result = await AssessmentService.clearClassConfig(req.schoolId!, req.params.classId);
      if (result.success) {
        return res.status(200).json(result);
      }
      return res.status(404).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async getLayout(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { classId, termId } = req.query;
      if (!isUuid(classId) || !isUuid(termId)) {
        return res.status(400).json(failResponse("A valid classId and termId are required."));
      }
      const result = await AssessmentService.getLayout(req.schoolId!, classId, termId);
      if (result.success) {
        return res.status(200).json(result);
      }
      return res.status(404).json(result);
    } catch (error) {
      next(error);
    }
  }
}
