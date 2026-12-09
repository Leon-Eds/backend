import { Router, Response, NextFunction } from "express";
import { authMiddleware } from "../middlewares/auth.middleware";
import { AuthenticatedRequest } from "../types";
import { WhatsNewService } from "../services/whats-new.service";

const router = Router();
const member = authMiddleware(["SchoolAdmin", "Teacher", "Bursar", "AttendanceOfficer", "Student"]);

/**
 * @swagger
 * tags:
 *   name: What's New
 *   description: Banners introducing new features, each shown until the person skips or tries it
 */

/**
 * @swagger
 * /api/whats-new:
 *   get:
 *     summary: Banners the signed-in user hasn't skipped or tried yet
 *     tags: [What's New]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: "{ pending: string[] }, e.g. [\"messaging\"]"
 */
router.get("/", member, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const result = await WhatsNewService.pending(req.user!.id);
    return res.status(result.success ? 200 : 404).json(result);
  } catch (error) {
    next(error);
  }
});

/**
 * @swagger
 * /api/whats-new/{key}/dismiss:
 *   post:
 *     summary: Stop showing a banner to the signed-in user
 *     tags: [What's New]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: key
 *         required: true
 *         schema: { type: string, example: messaging }
 *     responses:
 *       200:
 *         description: Dismissed
 *       400:
 *         description: Unknown banner
 */
router.post("/:key/dismiss", member, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const result = await WhatsNewService.dismiss(req.user!.id, req.params.key);
    return res.status(result.success ? 200 : 400).json(result);
  } catch (error) {
    next(error);
  }
});

export default router;
