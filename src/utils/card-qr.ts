import crypto from "crypto";

export type CardKind = "student" | "staff";

/**
 * ID card QR codes carry a signature so the scanner only accepts cards issued through LeonEd.
 * CARD_QR_SECRET should be set before cards are printed: changing it (or JWT_KEY, which it
 * falls back to) makes every printed card fail to scan.
 */
function secret(): string {
  if (process.env.CARD_QR_SECRET) return process.env.CARD_QR_SECRET;
  return crypto.createHmac("sha256", process.env.JWT_KEY || "").update("leoned-card-qr").digest("hex");
}

const normalise = (number: string) => number.trim().toUpperCase();

function signature(schoolId: string, kind: CardKind, number: string): string {
  return crypto
    .createHmac("sha256", secret())
    .update(`v2|${schoolId}|${kind}|${normalise(number)}`)
    .digest("base64url")
    .slice(0, 22);
}

/** The text encoded in a card's QR code. Keeps the field names older scanners read. */
export function signedCardQr(schoolId: string, kind: CardKind, number: string): string {
  const sig = signature(schoolId, kind, number);
  return JSON.stringify(
    kind === "staff"
      ? { v: 2, type: "staff", staffNumber: number, sig }
      : { v: 2, type: "student", admissionNumber: number, sig }
  );
}

/** Random text for preview cards, so a preview's QR code never scans as a real card. */
export function previewCardQr(): string {
  return `LEONED-PREVIEW-${crypto.randomBytes(12).toString("hex")}`;
}

export type ScanCheck = { ok: true } | { ok: false; message: string };

export const NOT_ISSUED_MESSAGE = "This card was not issued through LeonEd. Ask the school admin for an official ID card.";

/**
 * Check a scanned QR code before recording attendance. `qr` is the raw text the camera read;
 * it's absent when the number was typed in by hand. Unsigned codes from cards printed before
 * signed codes scan until the school's cut-off.
 */
export function checkScannedQr(
  school: { id: string; legacyQrAcceptedUntil: Date | null },
  kind: CardKind,
  number: string,
  qr: string | undefined,
  now = new Date()
): ScanCheck {
  if (qr === undefined) return { ok: true };

  let data: any = null;
  try {
    data = JSON.parse(qr);
  } catch {
    // Older cards hold the number as plain text
  }

  if (data && data.v === 2) {
    const cardKind: CardKind = data.type === "staff" ? "staff" : "student";
    const cardNumber = String((cardKind === "staff" ? data.staffNumber : data.admissionNumber) ?? "");
    const expected = Buffer.from(signature(school.id, cardKind, cardNumber));
    const provided = Buffer.from(String(data.sig ?? ""));
    const valid = expected.length === provided.length && crypto.timingSafeEqual(expected, provided);
    if (!valid) return { ok: false, message: NOT_ISSUED_MESSAGE };
    if (cardKind !== kind || normalise(cardNumber) !== normalise(number)) {
      return { ok: false, message: "The scanned card doesn't match this request." };
    }
    return { ok: true };
  }

  if (school.legacyQrAcceptedUntil && now < school.legacyQrAcceptedUntil) return { ok: true };
  return { ok: false, message: NOT_ISSUED_MESSAGE };
}
