import { Response, NextFunction } from "express";
import { z } from "zod";
import { AuthenticatedRequest } from "../types";
import { MessagingService } from "../services/messaging.service";
import { hitRateLimit } from "../middlewares/security.middleware";
import { failResponse } from "../utils/response";

const isUuid = (value: unknown) => z.string().uuid().safeParse(value).success;

// Per person, not per IP: a whole school often shares one connection
const SEND_WINDOW_MS = 60 * 1000;
const SEND_MAX = 20;

async function sendLimited(req: AuthenticatedRequest, res: Response) {
  const entry = await hitRateLimit(`messages-send:${req.user!.id}`, SEND_WINDOW_MS);
  if (entry.count > SEND_MAX) {
    res.setHeader("Retry-After", String(Math.ceil((entry.resetAt - Date.now()) / 1000)));
    res.status(429).json(failResponse("You're sending messages too quickly. Wait a moment and try again."));
    return true;
  }
  return false;
}

/** Turn a service result into a response: missing conversations are 404, blocked sends 403. */
function reply(res: Response, result: any) {
  if (result.success) return res.json(result);
  if (result.reason) return res.status(403).json(result);
  if (result.message === "Conversation not found.") return res.status(404).json(result);
  return res.status(400).json(result);
}

export class MessagingController {
  static async conversations(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      return reply(res, await MessagingService.listConversations(req.schoolId!, req.user!.id));
    } catch (error) {
      next(error);
    }
  }

  static async unreadCount(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      return reply(res, await MessagingService.unreadCount(req.schoolId!, req.user!.id));
    } catch (error) {
      next(error);
    }
  }

  static async contacts(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const q = typeof req.query.q === "string" ? req.query.q.slice(0, 100) : "";
      return reply(res, await MessagingService.contacts(req.schoolId!, req.user!.id, q));
    } catch (error) {
      next(error);
    }
  }

  static async conversation(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      if (!isUuid(req.params.id)) return res.status(404).json(failResponse("Conversation not found."));
      let before: Date | undefined;
      if (typeof req.query.before === "string") {
        before = new Date(req.query.before);
        if (Number.isNaN(before.getTime())) return res.status(400).json(failResponse("Invalid date."));
      }
      return reply(res, await MessagingService.getConversation(req.schoolId!, req.user!.id, req.params.id, before));
    } catch (error) {
      next(error);
    }
  }

  static async start(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      if (await sendLimited(req, res)) return;
      return reply(res, await MessagingService.sendToUser(req.schoolId!, req.user!.id, req.body.recipientId, req.body.body));
    } catch (error) {
      next(error);
    }
  }

  static async send(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      if (!isUuid(req.params.id)) return res.status(404).json(failResponse("Conversation not found."));
      if (await sendLimited(req, res)) return;
      return reply(res, await MessagingService.sendInConversation(req.schoolId!, req.user!.id, req.params.id, req.body.body));
    } catch (error) {
      next(error);
    }
  }

  static async markRead(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      if (!isUuid(req.params.id)) return res.status(404).json(failResponse("Conversation not found."));
      return reply(res, await MessagingService.markRead(req.schoolId!, req.user!.id, req.params.id));
    } catch (error) {
      next(error);
    }
  }

  static async getSettings(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      return reply(res, await MessagingService.getSettings(req.schoolId!));
    } catch (error) {
      next(error);
    }
  }

  static async updateSettings(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      return reply(res, await MessagingService.updateSettings(req.schoolId!, req.body));
    } catch (error) {
      next(error);
    }
  }
}
