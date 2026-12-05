import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../config/db";
import { checkScannedQr, previewCardQr, signedCardQr, NOT_ISSUED_MESSAGE } from "../utils/card-qr";
import { IdCardService } from "../services/id-card.service";
import { renderIdCardBatchSchema, setIdCardAccessSchema, updateIdCardSettingsSchema } from "../validations/id-card.validation";

const SCHOOL = { id: "11111111-1111-4111-8111-111111111111", legacyQrAcceptedUntil: null as Date | null };
const OTHER_SCHOOL_ID = "22222222-2222-4222-8222-222222222222";
const STUDENT_ID = "33333333-3333-4333-8333-333333333333";

test("signed card QR codes scan for their own school and number only", () => {
  const qr = signedCardQr(SCHOOL.id, "student", "ADM/2026/001");
  assert.deepEqual(checkScannedQr(SCHOOL, "student", "ADM/2026/001", qr), { ok: true });
  assert.deepEqual(checkScannedQr(SCHOOL, "student", "adm/2026/001", qr), { ok: true }); // case doesn't matter

  // Another school's card, or a different number than the one sent, fails
  assert.equal(checkScannedQr({ ...SCHOOL, id: OTHER_SCHOOL_ID }, "student", "ADM/2026/001", qr).ok, false);
  assert.equal(checkScannedQr(SCHOOL, "student", "ADM/2026/002", qr).ok, false);
  // A student card isn't a staff card
  assert.equal(checkScannedQr(SCHOOL, "staff", "ADM/2026/001", qr).ok, false);

  // Editing the number inside the code breaks the signature
  const forged = qr.replace("ADM/2026/001", "ADM/2026/002");
  assert.deepEqual(checkScannedQr(SCHOOL, "student", "ADM/2026/002", forged), { ok: false, message: NOT_ISSUED_MESSAGE });

  const staffQr = signedCardQr(SCHOOL.id, "staff", "STF-0007");
  assert.equal(JSON.parse(staffQr).staffNumber, "STF-0007"); // older scanners still read the number
  assert.deepEqual(checkScannedQr(SCHOOL, "staff", "STF-0007", staffQr), { ok: true });
});

test("unsigned codes from older cards scan only until the school's cut-off; typed numbers always work", () => {
  const now = new Date("2027-03-01T00:00:00Z");
  const transition = { ...SCHOOL, legacyQrAcceptedUntil: new Date("2027-08-01T00:00:00Z") };
  const legacyJson = JSON.stringify({ schoolName: "Greenfield", studentName: "Ada", admissionNumber: "A1" });

  assert.deepEqual(checkScannedQr(transition, "student", "A1", legacyJson, now), { ok: true });
  assert.deepEqual(checkScannedQr(transition, "student", "A1", "A1", now), { ok: true });
  assert.equal(checkScannedQr(transition, "student", "A1", "A1", new Date("2027-08-02T00:00:00Z")).ok, false);
  assert.equal(checkScannedQr(SCHOOL, "student", "A1", legacyJson, now).ok, false); // new schools: no cut-off

  assert.deepEqual(checkScannedQr(SCHOOL, "student", "A1", undefined, now), { ok: true });
  assert.equal(checkScannedQr(transition, "student", "A1", previewCardQr(), new Date("2028-01-01")).ok, false);
});

function withPrisma(mocks: { override?: boolean | null; session?: { id: string } | null; paid?: boolean }, fn: () => Promise<void>) {
  const p = prisma as any;
  const originals = { school: p.school.findUnique, session: p.academicSession.findFirst, paid: p.paidIdCard.findUnique };
  p.school.findUnique = async () => ({ idCardDownloadOverride: mocks.override ?? null });
  p.academicSession.findFirst = async () => (mocks.session === undefined ? { id: "session" } : mocks.session);
  p.paidIdCard.findUnique = async () => (mocks.paid ? { id: "paid" } : null);
  return fn().finally(() => {
    p.school.findUnique = originals.school;
    p.academicSession.findFirst = originals.session;
    p.paidIdCard.findUnique = originals.paid;
  });
}

test("school admins download a card only once it's paid for this session, unless the super admin overrides", async () => {
  const ref = { type: "Student" as const, id: STUDENT_ID };
  await withPrisma({ paid: true }, async () => assert.equal(await IdCardService.canDownload(SCHOOL.id, ref), true));
  await withPrisma({ paid: false }, async () => assert.equal(await IdCardService.canDownload(SCHOOL.id, ref), false));
  await withPrisma({ session: null, paid: true }, async () => assert.equal(await IdCardService.canDownload(SCHOOL.id, ref), false));
  await withPrisma({ override: true }, async () => assert.equal(await IdCardService.canDownload(SCHOOL.id, ref), true));
  await withPrisma({ override: false, paid: true }, async () => assert.equal(await IdCardService.canDownload(SCHOOL.id, ref), false));
});

test("prices are whole naira, access overrides accept on/off/payments, batches stay small", () => {
  assert.equal(updateIdCardSettingsSchema.safeParse({ virtualCardPrice: 1500, physicalCardPrice: 2000 }).success, true);
  assert.equal(updateIdCardSettingsSchema.safeParse({ virtualCardPrice: 1500.5 }).success, false);
  assert.equal(updateIdCardSettingsSchema.safeParse({}).success, false);

  for (const override of [true, false, null]) assert.equal(setIdCardAccessSchema.safeParse({ override }).success, true);
  assert.equal(setIdCardAccessSchema.safeParse({}).success, false);

  const holder = { type: "Student", id: STUDENT_ID };
  assert.equal(renderIdCardBatchSchema.safeParse({ holders: [holder] }).success, true);
  assert.equal(renderIdCardBatchSchema.safeParse({ holders: Array(9).fill(holder) }).success, false);
  assert.equal(renderIdCardBatchSchema.safeParse({ holders: [{ type: "Parent", id: STUDENT_ID }] }).success, false);
});
