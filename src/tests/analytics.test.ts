import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../config/db";
import { AnalyticsService, cleanPath, isBot, parseUserAgent, rangeBounds, referrerHost, visitorId } from "../services/analytics.service";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const ANDROID_CHROME = "Mozilla/5.0 (Linux; Android 14; SM-A146B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";
const WINDOWS_EDGE = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0";
const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

/** Captures what record() would store. */
async function withCapturedViews(fn: (rows: any[]) => Promise<void>) {
  const p = prisma as any;
  const rows: any[] = [];
  const original = p.pageView.create;
  p.pageView.create = async (args: any) => {
    rows.push(args.data);
    return args.data;
  };
  try {
    await fn(rows);
  } finally {
    p.pageView.create = original;
  }
}

test("reads device, browser and system from the user agent", () => {
  assert.deepEqual(parseUserAgent(IPHONE), { device: "mobile", browser: "Safari", os: "iOS" });
  assert.deepEqual(parseUserAgent(ANDROID_CHROME), { device: "mobile", browser: "Chrome", os: "Android" });
  assert.deepEqual(parseUserAgent(WINDOWS_EDGE), { device: "desktop", browser: "Edge", os: "Windows" });
});

test("crawlers and empty user agents are not counted", () => {
  assert.equal(isBot(GOOGLEBOT), true);
  assert.equal(isBot(""), true);
  assert.equal(isBot(IPHONE), false);
});

test("a visitor keeps one id for the day and gets a new one the next day", () => {
  const morning = new Date("2026-12-17T08:00:00Z");
  const evening = new Date("2026-12-17T20:00:00Z");
  const tomorrow = new Date("2026-12-18T08:00:00Z");
  const id = visitorId("102.89.1.1", IPHONE, morning);
  assert.equal(id.length, 16);
  assert.equal(visitorId("102.89.1.1", IPHONE, evening), id);
  assert.notEqual(visitorId("102.89.1.1", IPHONE, tomorrow), id);
  assert.notEqual(visitorId("102.89.1.2", IPHONE, morning), id);
  assert.ok(!id.includes("102"));
});

test("sources are the referring site, not our own pages", () => {
  assert.equal(referrerHost("https://www.google.com/search?q=leoned", ["leoned.ng"]), "google.com");
  assert.equal(referrerHost("https://leoned.ng/features", ["leoned.ng"]), null);
  assert.equal(referrerHost("not a url", []), null);
  assert.equal(referrerHost(undefined, []), null);
});

test("paths drop query strings and trailing slashes", () => {
  assert.equal(cleanPath("/reset-password?token=secret"), "/reset-password");
  assert.equal(cleanPath("/features/"), "/features");
  assert.equal(cleanPath("/"), "/");
});

test("ranges start at midnight Nigerian time", () => {
  // 00:30 WAT on 17 Dec is 23:30 UTC on 16 Dec
  const now = new Date("2026-12-16T23:30:00Z");
  assert.equal(rangeBounds("today", now).start.toISOString(), "2026-12-16T23:00:00.000Z");
  const week = rangeBounds("7d", now);
  assert.equal(week.start.toISOString(), "2026-12-10T23:00:00.000Z");
  assert.equal(week.prevEnd.toISOString(), week.start.toISOString());
});

test("a page view is stored without the IP, and bots are skipped", async () => {
  await withCapturedViews(async (rows) => {
    await AnalyticsService.record(
      { path: "/contact?email=a@b.c", referrer: "https://www.facebook.com/", utmSource: undefined },
      { ip: "102.89.1.1", userAgent: ANDROID_CHROME, country: "ng" }
    );
    await AnalyticsService.record({ path: "/" }, { ip: "66.249.1.1", userAgent: GOOGLEBOT });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].path, "/contact");
    assert.equal(rows[0].referrer, "facebook.com");
    assert.equal(rows[0].country, "NG");
    assert.equal(rows[0].device, "mobile");
    assert.ok(!JSON.stringify(rows[0]).includes("102.89"));
  });
});

test("a campaign tag wins over the referring site", async () => {
  await withCapturedViews(async (rows) => {
    await AnalyticsService.record(
      { path: "/", referrer: "https://www.google.com/", utmSource: "WhatsApp-Status" },
      { ip: "1.1.1.1", userAgent: IPHONE }
    );
    assert.equal(rows[0].referrer, "whatsapp-status");
  });
});
