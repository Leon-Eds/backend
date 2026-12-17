import { Router } from "express";
import { AnalyticsController } from "../controllers/analytics.controller";
import { authMiddleware } from "../middlewares/auth.middleware";
import { createRateLimiter } from "../middlewares/security.middleware";
import { validateBody } from "../middlewares/validation.middleware";
import { pageViewSchema } from "../validations/analytics.validation";

const router = Router();
const pageViewLimit = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  keyPrefix: "page-view",
});

/**
 * @swagger
 * tags:
 *   name: Analytics
 *   description: Cookieless visitor counts for the public website
 */

/**
 * @swagger
 * /api/analytics/pageview:
 *   post:
 *     summary: Count one page view on the public website
 *     description: No cookies are set and the IP is not stored. Bots are ignored. Always answers 204.
 *     tags: [Analytics]
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [path]
 *             properties:
 *               path:
 *                 type: string
 *                 example: /features
 *               referrer:
 *                 type: string
 *                 description: document.referrer of the first page the visitor landed on
 *               utmSource:
 *                 type: string
 *     responses:
 *       204:
 *         description: Received
 *       429:
 *         description: Too many requests
 */
router.post("/pageview", pageViewLimit, validateBody(pageViewSchema), AnalyticsController.pageView);

/**
 * @swagger
 * /api/analytics/visitors:
 *   get:
 *     summary: Website visitor stats for the super admin
 *     tags: [Analytics]
 *     parameters:
 *       - in: query
 *         name: range
 *         schema:
 *           type: string
 *           enum: [today, 7d, 30d, 90d]
 *           default: 7d
 *     responses:
 *       200:
 *         description: Totals, the previous period's totals, visitors in the last 5 minutes, a day-by-day (or hour-by-hour for today) series, and top pages, sources, countries, devices, browsers and operating systems
 */
router.get("/visitors", authMiddleware(["SuperAdmin"]), AnalyticsController.stats);

export default router;
