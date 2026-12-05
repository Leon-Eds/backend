import { Response, NextFunction } from "express";
import { z } from "zod";
import { prisma } from "../config/db";
import { AuthenticatedRequest } from "../types";
import { IdCardService, HolderRef, STAFF_ROLES } from "../services/id-card.service";
import { IdCardAdminService } from "../services/id-card-admin.service";
import { IdCardOrderService } from "../services/id-card-order.service";
import { failResponse } from "../utils/response";

const LOCKED_MESSAGE = "ID card downloads are locked for this card. Pay for this session's ID cards to download it; you can still preview it.";
const SELF_DOWNLOAD_MESSAGE = "ID cards are downloaded by your school admin. You can preview your card here.";

const isUuid = (value: unknown) => z.string().uuid().safeParse(value).success;

/** A staff member's or admin's card from their user ID. */
async function refForUserId(schoolId: string, userId: string): Promise<HolderRef | null> {
  const user = await prisma.user.findFirst({ where: { id: userId, schoolId }, select: { id: true, role: true } });
  if (!user) return null;
  if (user.role === "SchoolAdmin") return { type: "Admin", id: user.id };
  if ((STAFF_ROLES as readonly string[]).includes(user.role)) return { type: "Staff", id: user.id };
  return null;
}

async function refForTeacherId(schoolId: string, teacherId: string): Promise<HolderRef | null> {
  const teacher = await prisma.teacher.findFirst({ where: { id: teacherId, schoolId }, select: { userId: true } });
  return teacher ? { type: "Staff", id: teacher.userId } : null;
}

async function sendPreview(res: Response, schoolId: string, ref: HolderRef | null) {
  if (!ref) return res.status(404).json(failResponse("ID card holder not found."));
  const result = await IdCardService.renderPreview(schoolId, ref);
  if (!result.success || !result.data) return res.status(404).json(result);
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "private, no-store");
  return res.send(result.data);
}

async function sendPdf(req: AuthenticatedRequest, res: Response, schoolId: string, ref: HolderRef | null) {
  if (!ref) return res.status(404).json(failResponse("ID card holder not found."));
  if (req.user?.role !== "SuperAdmin" && !(await IdCardService.canDownload(schoolId, ref))) {
    return res.status(403).json(failResponse(LOCKED_MESSAGE));
  }
  const result = await IdCardService.renderPdf(schoolId, ref);
  if (!result.success || !result.data) return res.status(404).json(result);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename=${result.data.fileName}`);
  return res.send(result.data.pdf);
}

export class IdCardController {
  /** The signed-in user's own card, watermarked */
  static async myPreview(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const ref = await IdCardService.refForUser(req.schoolId!, { id: req.user!.id, role: req.user!.role });
      return await sendPreview(res, req.schoolId!, ref);
    } catch (error) {
      next(error);
    }
  }

  /** Students and staff no longer download their own cards */
  static async myPdfBlocked(_req: AuthenticatedRequest, res: Response) {
    return res.status(403).json(failResponse(SELF_DOWNLOAD_MESSAGE));
  }

  static async studentPreview(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      if (!isUuid(req.params.id)) return res.status(400).json(failResponse("Invalid student ID."));
      return await sendPreview(res, req.schoolId!, { type: "Student", id: req.params.id });
    } catch (error) {
      next(error);
    }
  }

  static async studentPdf(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      if (!isUuid(req.params.id)) return res.status(400).json(failResponse("Invalid student ID."));
      return await sendPdf(req, res, req.schoolId!, { type: "Student", id: req.params.id });
    } catch (error) {
      next(error);
    }
  }

  static async staffPreview(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      if (!isUuid(req.params.userId)) return res.status(400).json(failResponse("Invalid staff ID."));
      return await sendPreview(res, req.schoolId!, await refForUserId(req.schoolId!, req.params.userId));
    } catch (error) {
      next(error);
    }
  }

  static async staffPdf(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      if (!isUuid(req.params.userId)) return res.status(400).json(failResponse("Invalid staff ID."));
      return await sendPdf(req, res, req.schoolId!, await refForUserId(req.schoolId!, req.params.userId));
    } catch (error) {
      next(error);
    }
  }

  static async teacherPreview(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      if (!isUuid(req.params.id)) return res.status(400).json(failResponse("Invalid teacher ID."));
      return await sendPreview(res, req.schoolId!, await refForTeacherId(req.schoolId!, req.params.id));
    } catch (error) {
      next(error);
    }
  }

  static async teacherPdf(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      if (!isUuid(req.params.id)) return res.status(400).json(failResponse("Invalid teacher ID."));
      return await sendPdf(req, res, req.schoolId!, await refForTeacherId(req.schoolId!, req.params.id));
    } catch (error) {
      next(error);
    }
  }

  // ---- Super admin ----

  static async getSettings(_req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      return res.status(200).json(await IdCardAdminService.getSettings());
    } catch (error) {
      next(error);
    }
  }

  static async updateSettings(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      return res.status(200).json(await IdCardAdminService.updateSettings(req.body));
    } catch (error) {
      next(error);
    }
  }

  static async schoolSummary(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      if (!isUuid(req.params.schoolId)) return res.status(400).json(failResponse("Invalid school ID."));
      const result = await IdCardAdminService.getSchoolSummary(req.params.schoolId);
      return res.status(result.success ? 200 : 404).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async setAccess(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      if (!isUuid(req.params.schoolId)) return res.status(400).json(failResponse("Invalid school ID."));
      const result = await IdCardAdminService.setAccess(req.params.schoolId, req.body.override);
      return res.status(result.success ? 200 : 404).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async schoolHolders(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      if (!isUuid(req.params.schoolId)) return res.status(400).json(failResponse("Invalid school ID."));
      const result = await IdCardAdminService.getHolders(req.params.schoolId);
      return res.status(result.success ? 200 : 404).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async renderBatch(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      if (!isUuid(req.params.schoolId)) return res.status(400).json(failResponse("Invalid school ID."));
      const result = await IdCardService.renderBatch(req.params.schoolId, req.body.holders);
      return res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  /** School admin: counts, prices and what paying now would cost */
  static async schoolQuote(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      return res.status(200).json(await IdCardOrderService.getQuote(req.schoolId!));
    } catch (error) {
      next(error);
    }
  }

  /** School admin: start paying for every card not yet paid for this session */
  static async createOrder(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const user = await prisma.user.findUnique({ where: { id: req.user!.id }, select: { id: true, email: true } });
      if (!user) return res.status(404).json(failResponse("User not found."));
      const result = await IdCardOrderService.createOrder(req.schoolId!, user, req.body.type, req.body.groups);
      return res.status(result.success ? 201 : 400).json(result);
    } catch (error) {
      next(error);
    }
  }

  /** School admin: check a payment after Paystack redirects back */
  static async verifyOrder(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const reference = String(req.params.reference || "");
      if (!reference || reference.length > 100) return res.status(400).json(failResponse("Invalid payment reference."));
      const result = await IdCardOrderService.verifyOrder(req.schoolId!, reference);
      return res.status(result.success ? 200 : 404).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async paidOrders(_req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      return res.status(200).json(await IdCardOrderService.listPaidOrders());
    } catch (error) {
      next(error);
    }
  }

  static async markOrdersSeen(_req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      return res.status(200).json(await IdCardOrderService.markAllSeen());
    } catch (error) {
      next(error);
    }
  }

  static async setPrintStatus(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      if (!isUuid(req.params.orderId)) return res.status(400).json(failResponse("Invalid order ID."));
      const result = await IdCardOrderService.setPrintStatus(req.params.orderId, req.body.printStatus);
      return res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      next(error);
    }
  }
}
