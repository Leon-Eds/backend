import { prisma } from "../config/db";
import { successResponse, failResponse } from "../utils/response";

/** "What's new" banners that exist. A banner is shown until its person skips or tries it. */
export const INTRO_KEYS = ["messaging"] as const;
export type IntroKey = (typeof INTRO_KEYS)[number];

export const isIntroKey = (key: string): key is IntroKey => (INTRO_KEYS as readonly string[]).includes(key);

export class WhatsNewService {
  /** The banners this person hasn't skipped or tried yet. */
  static async pending(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { dismissedIntros: true } });
    if (!user) return failResponse("User not found.");
    const dismissed = new Set(user.dismissedIntros);
    return successResponse({ pending: INTRO_KEYS.filter((k) => !dismissed.has(k)) }, "What's new retrieved.");
  }

  /** Stop showing a banner to this person, on every device. */
  static async dismiss(userId: string, key: string) {
    if (!isIntroKey(key)) return failResponse("Unknown banner.");
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { dismissedIntros: true } });
    if (!user) return failResponse("User not found.");
    if (!user.dismissedIntros.includes(key)) {
      await prisma.user.update({ where: { id: userId }, data: { dismissedIntros: { push: key } } });
    }
    return successResponse({ dismissed: key }, "Banner dismissed.");
  }
}
