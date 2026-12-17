import { NextFunction, Request, Response } from "express";
import { AnalyticsService, STATS_RANGES, StatsRange } from "../services/analytics.service";

const header = (req: Request, name: string) => {
  const value = req.headers[name];
  return (Array.isArray(value) ? value[0] : value) || undefined;
};

export class AnalyticsController {
  static async pageView(req: Request, res: Response) {
    try {
      await AnalyticsService.record(req.body, {
        ip: req.ip || "",
        userAgent: header(req, "user-agent") || "",
        // Set by Vercel (or Cloudflare) from the visitor's IP
        country: header(req, "x-vercel-ip-country") || header(req, "cf-ipcountry"),
      });
    } catch (error) {
      // Counting a visit must never break the page that sent it
      console.error("[Analytics] Could not record page view:", error);
    }
    return res.status(204).end();
  }

  static async stats(req: Request, res: Response, next: NextFunction) {
    try {
      const range = STATS_RANGES.includes(req.query.range as StatsRange) ? (req.query.range as StatsRange) : "7d";
      return res.status(200).json(await AnalyticsService.stats(range));
    } catch (error) {
      next(error);
    }
  }
}
