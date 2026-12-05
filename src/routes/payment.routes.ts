import { Router } from "express";
import { PaymentController } from "../controllers/payment.controller";
import { authMiddleware } from "../middlewares/auth.middleware";

const router = Router();

/**
 * @swagger
 * tags:
 *   name: Payments
 *   description: Paystack webhook and retiring the old school subscriptions
 */

/**
 * @swagger
 * /api/payment/webhook:
 *   post:
 *     summary: Paystack Webhook handler (Public)
 *     tags: [Payments]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *     responses:
 *       200:
 *         description: Webhook received and acknowledged
 */
router.post("/webhook", PaymentController.webhook);

/**
 * @swagger
 * /api/payment/subscriptions/live:
 *   get:
 *     summary: Schools whose old Paystack subscription is still live (SuperAdmin only)
 *     tags: [Payments]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: "{ count, schools: [{ id, name }] }"
 */
router.get("/subscriptions/live", authMiddleware(["SuperAdmin"]), PaymentController.liveSubscriptions);

/**
 * @swagger
 * /api/payment/subscriptions/retire:
 *   post:
 *     summary: Cancel every remaining Paystack subscription (SuperAdmin only)
 *     tags: [Payments]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: "{ cancelled, failed: [{ schoolId, name, error }] }"
 */
router.post("/subscriptions/retire", authMiddleware(["SuperAdmin"]), PaymentController.retireSubscriptions);

/**
 * @swagger
 * /api/payment/cron:
 *   post:
 *     summary: Scheduled job that cancels any Paystack subscription a school still has
 *     tags: [Payments]
 *     parameters:
 *       - in: header
 *         name: x-cron-secret
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: "{ cancelled, failed }"
 *       403:
 *         description: Forbidden - invalid secret
 */
router.post("/cron", PaymentController.cron);

export default router;
