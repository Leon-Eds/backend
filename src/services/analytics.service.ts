import crypto from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../config/db";
import { successResponse } from "../utils/response";
import type { PageViewInput } from "../validations/analytics.validation";

const DAY_MS = 24 * 60 * 60 * 1000;
const RETENTION_DAYS = 395;
/** Days and hours on the stats page follow Nigerian time (WAT, UTC+1 all year round). */
const TZ_OFFSET_MS = 60 * 60 * 1000;
const LIVE_WINDOW_MS = 5 * 60 * 1000;

const BOT_UA = /bot|crawl|spider|slurp|preview|headless|lighthouse|pagespeed|pingdom|uptime|monitor|curl|wget|python|axios|node-fetch|go-http|java\/|facebookexternalhit|whatsapp|telegram/i;

export const isBot = (ua: string) => !ua || BOT_UA.test(ua);

export function parseUserAgent(ua: string): { device: string; browser: string; os: string } {
  const device = /iPad|Tablet|Android(?!.*Mobile)/i.test(ua) ? "tablet" : /Mobi|iPhone|iPod|Android/i.test(ua) ? "mobile" : "desktop";
  const browser = /Edg\//.test(ua) ? "Edge"
    : /OPR\/|Opera/.test(ua) ? "Opera"
    : /SamsungBrowser/.test(ua) ? "Samsung Internet"
    : /Firefox\/|FxiOS/.test(ua) ? "Firefox"
    : /Chrome\/|CriOS/.test(ua) ? "Chrome"
    : /Safari\//.test(ua) ? "Safari"
    : "Other";
  const os = /Android/.test(ua) ? "Android"
    : /iPhone|iPad|iPod/.test(ua) ? "iOS"
    : /Windows/.test(ua) ? "Windows"
    : /CrOS/.test(ua) ? "ChromeOS"
    : /Mac OS X|Macintosh/.test(ua) ? "macOS"
    : /Linux/.test(ua) ? "Linux"
    : "Other";
  return { device, browser, os };
}

/**
 * The same visitor gets the same id all day and a new one the next day. The salt is derived from
 * the server secret and the date, so ids can't be linked across days or reversed to an IP.
 */
export function visitorId(ip: string, ua: string, now = new Date()): string {
  const day = now.toISOString().slice(0, 10);
  const salt = crypto.createHmac("sha256", process.env.JWT_KEY || "leoned").update(`page-views:${day}`).digest();
  return crypto.createHmac("sha256", salt).update(`${ip}|${ua}`).digest("hex").slice(0, 16);
}

/** "https://www.google.com/search?q=x" -> "google.com". Links from our own site don't count as a source. */
export function referrerHost(referrer: string | undefined, ownHosts: string[]): string | null {
  if (!referrer) return null;
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
    if (!host || ownHosts.includes(host)) return null;
    return host.slice(0, 200);
  } catch {
    return null;
  }
}

function ownHosts(): string[] {
  const urls = [process.env.FRONTEND_URL, ...(process.env.CORS_ORIGINS || "").split(",")];
  return urls.flatMap((u) => {
    try {
      return u ? [new URL(u.trim()).hostname.toLowerCase().replace(/^www\./, "")] : [];
    } catch {
      return [];
    }
  });
}

/** Keeps just the path: no query string (it can carry tokens or emails) and no trailing slash. */
export function cleanPath(path: string): string {
  const bare = path.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  return bare.slice(0, 300);
}

export type StatsRange = "today" | "7d" | "30d" | "90d";
export const STATS_RANGES: StatsRange[] = ["today", "7d", "30d", "90d"];

/** Start and end of the range, and of the same-length period before it, in UTC. */
export function rangeBounds(range: StatsRange, now = new Date()) {
  const days = { today: 1, "7d": 7, "30d": 30, "90d": 90 }[range];
  const localMidnight = Math.floor((now.getTime() + TZ_OFFSET_MS) / DAY_MS) * DAY_MS - TZ_OFFSET_MS;
  const start = new Date(localMidnight - (days - 1) * DAY_MS);
  const length = now.getTime() - start.getTime();
  return { start, end: now, prevStart: new Date(start.getTime() - length), prevEnd: start, days };
}

/** createdAt is UTC wall time; pass bounds the same way so the database's own timezone never shifts them. */
const utc = (d: Date) => Prisma.sql`${d.toISOString()}::timestamp`;

type Row = { key: string | null; views: number; visitors: number };

const BREAKDOWNS = {
  pages: Prisma.raw(`"path"`),
  sources: Prisma.raw(`"referrer"`),
  countries: Prisma.raw(`"country"`),
  devices: Prisma.raw(`"device"`),
  browsers: Prisma.raw(`"browser"`),
  os: Prisma.raw(`"os"`),
};

export class AnalyticsService {
  static async record(input: PageViewInput, meta: { ip: string; userAgent: string; country?: string }) {
    if (isBot(meta.userAgent)) return;
    const source = input.utmSource?.trim().toLowerCase().slice(0, 60) || referrerHost(input.referrer, ownHosts());
    const country = meta.country && /^[A-Za-z]{2}$/.test(meta.country) && meta.country.toUpperCase() !== "XX" ? meta.country.toUpperCase() : null;

    await prisma.pageView.create({
      data: {
        path: cleanPath(input.path),
        referrer: source,
        visitorId: visitorId(meta.ip, meta.userAgent),
        country,
        ...parseUserAgent(meta.userAgent),
      },
    });

    if (Math.random() < 0.002) {
      prisma.pageView.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - RETENTION_DAYS * DAY_MS) } } }).catch(() => {});
    }
  }

  static async stats(range: StatsRange) {
    const { start, end, prevStart, prevEnd, days } = rangeBounds(range);
    const offset = Prisma.raw(`interval '${TZ_OFFSET_MS / 1000} seconds'`);
    const unit = range === "today" ? "hour" : "day";

    const totals = (from: Date, to: Date) => prisma.$queryRaw<Array<{ views: number; visitors: number }>>`
      SELECT COUNT(*)::int AS views, COUNT(DISTINCT "visitorId")::int AS visitors
      FROM "PageView" WHERE "createdAt" >= ${utc(from)} AND "createdAt" < ${utc(to)}`;

    const breakdown = (column: Prisma.Sql, limit: number) => prisma.$queryRaw<Row[]>`
      SELECT ${column} AS key, COUNT(*)::int AS views, COUNT(DISTINCT "visitorId")::int AS visitors
      FROM "PageView" WHERE "createdAt" >= ${utc(start)} AND "createdAt" < ${utc(end)}
      GROUP BY 1 ORDER BY visitors DESC, views DESC LIMIT ${limit}`;

    const [current, previous, live, series, ...lists] = await Promise.all([
      totals(start, end),
      totals(prevStart, prevEnd),
      prisma.$queryRaw<Array<{ visitors: number }>>`
        SELECT COUNT(DISTINCT "visitorId")::int AS visitors FROM "PageView"
        WHERE "createdAt" >= ${utc(new Date(Date.now() - LIVE_WINDOW_MS))}`,
      prisma.$queryRaw<Array<{ bucket: string; views: number; visitors: number }>>`
        SELECT to_char(date_trunc(${unit}, "createdAt" + ${offset}), 'YYYY-MM-DD"T"HH24') AS bucket,
               COUNT(*)::int AS views, COUNT(DISTINCT "visitorId")::int AS visitors
        FROM "PageView" WHERE "createdAt" >= ${utc(start)} AND "createdAt" < ${utc(end)}
        GROUP BY 1 ORDER BY 1`,
      breakdown(BREAKDOWNS.pages, 10),
      breakdown(BREAKDOWNS.sources, 10),
      breakdown(BREAKDOWNS.countries, 10),
      breakdown(BREAKDOWNS.devices, 5),
      breakdown(BREAKDOWNS.browsers, 8),
      breakdown(BREAKDOWNS.os, 8),
    ]);

    // Fill gaps so the chart shows days or hours with no visits as zero
    const found = new Map(series.map((r) => [r.bucket, r]));
    const step = unit === "hour" ? 60 * 60 * 1000 : DAY_MS;
    // Today: the hours so far. Otherwise one bar per day, today included.
    const buckets = unit === "hour" ? Math.floor((end.getTime() - start.getTime()) / step) + 1 : days;
    const filled = Array.from({ length: buckets }, (_, i) => {
      const local = new Date(start.getTime() + TZ_OFFSET_MS + i * step).toISOString().slice(0, 13);
      const row = found.get(local);
      return { bucket: local, views: row?.views ?? 0, visitors: row?.visitors ?? 0 };
    });

    const [pages, sources, countries, devices, browsers, os] = lists;
    return successResponse({
      range,
      unit,
      totals: current[0],
      previous: previous[0],
      liveVisitors: live[0].visitors,
      series: filled,
      pages, sources, countries, devices, browsers, os,
    }, "Visitor stats retrieved.");
  }
}
