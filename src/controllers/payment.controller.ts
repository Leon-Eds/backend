import { Response, NextFunction } from "express";
import crypto from "crypto";
import { AuthenticatedRequest } from "../types";
import { PaymentService } from "../services/payment.service";

function constantTimeMatch(expected: string, provided: unknown): boolean {
  if (typeof provided !== "string") return false;
  const expectedBuffer = Buffer.from(expected, "utf8");
  const providedBuffer = Buffer.from(provided, "utf8");
  return expectedBuffer.length === providedBuffer.length && crypto.timingSafeEqual(expectedBuffer, providedBuffer);
}

export class PaymentController {
  /**
   * Paystack webhook handler
   */
  static async webhook(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const paystackSignature = req.headers["x-paystack-signature"] as string;
      const secret = process.env.PAYSTACK_SECRET_KEY;

      if (!secret) {
        console.error("[PaymentController] PAYSTACK_SECRET_KEY is not configured.");
        return res.status(503).json({ success: false, message: "Payment webhook is unavailable." });
      }
      if (!paystackSignature || !req.rawBody) {
        return res.status(401).json({ success: false, message: "Missing Paystack signature or raw payload." });
      }

      const hash = crypto.createHmac("sha512", secret).update(req.rawBody).digest("hex");
      if (!constantTimeMatch(hash, paystackSignature)) {
        console.warn("[PaymentController] Signature validation failed.");
        return res.status(401).json({ success: false, message: "Invalid signature" });
      }

      const { event, data } = req.body;
      if (!event || !data) {
        return res.status(400).json({ success: false, message: "Invalid payload body." });
      }

      await PaymentService.handleWebhook(event, data);
      return res.status(200).json({ success: true, message: "Webhook received" });
    } catch (error) {
      next(error);
    }
  }

  /**
   * SuperAdmin: schools whose Paystack subscription is still live
   */
  static async liveSubscriptions(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await PaymentService.getLiveSubscriptions();
      return res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * SuperAdmin: cancel every remaining Paystack subscription
   */
  static async retireSubscriptions(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await PaymentService.retireSubscriptions();
      return res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Scheduled job: cancels any Paystack subscription a school still has
   */
  static async cron(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const cronSecret = process.env.CRON_SECRET;
      const clientSecret = req.headers["x-cron-secret"];

      if (!cronSecret) {
        console.error("[PaymentController] CRON_SECRET is not configured.");
        return res.status(503).json({ success: false, message: "Scheduled task is unavailable." });
      }
      if (!constantTimeMatch(cronSecret, clientSecret)) {
        return res.status(403).json({ success: false, message: "Forbidden - Invalid cron secret" });
      }

      const result = await PaymentService.retireSubscriptions();
      return res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }
}
