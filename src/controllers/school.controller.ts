import { Response, NextFunction } from "express";
import { AuthenticatedRequest } from "../types";
import { SchoolService } from "../services/school.service";

export class SchoolController {
  static async getAll(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await SchoolService.getAllSchools(req.query);
      return res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  /** Public: a school's name, crest, motto and colour for its own login page */
  static async getPublic(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { slug } = req.params;
      if (!/^[a-z0-9-]{1,200}$/i.test(slug)) {
        return res.status(404).json({ success: false, message: "School not found." });
      }
      const result = await SchoolService.getPublicProfile(slug);
      if (!result.success) return res.status(404).json(result);
      res.set("Cache-Control", "public, max-age=300");
      return res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async getById(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      if (req.user?.role !== "SuperAdmin" && req.user?.schoolId !== id) {
        return res.status(403).json({ success: false, message: "Forbidden" });
      }
      const result = await SchoolService.getSchoolById(id);
      if (result.success) {
        return res.status(200).json(result);
      }
      return res.status(404).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async update(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      if (req.user?.role !== "SuperAdmin" && req.user?.schoolId !== id) {
        return res.status(403).json({ success: false, message: "Forbidden" });
      }
      const result = await SchoolService.updateSchool(id, req.body);
      if (result.success) {
        return res.status(200).json(result);
      }
      return res.status(400).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async updateStatus(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const isActive = req.query.isActive !== undefined ? req.query.isActive === "true" : undefined;
      const result = await SchoolService.updateSchoolStatus(id, isActive);
      if (result.success) {
        return res.status(200).json(result);
      }
      return res.status(400).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async resetAdminPassword(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const { newPassword } = req.body;
      if (!newPassword || newPassword.trim().length < 6) {
        return res.status(400).json({ success: false, message: "New password must be at least 6 characters." });
      }
      const result = await SchoolService.resetSchoolAdminPassword(id, newPassword.trim());
      return res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      next(error);
    }
  }
}
