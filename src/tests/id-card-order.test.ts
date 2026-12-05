import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../config/db";
import { IdCardOrderService } from "../services/id-card-order.service";
import { PaymentService } from "../services/payment.service";
import { createIdCardOrderSchema, setIdCardPrintStatusSchema } from "../validations/id-card.validation";

const ORDER = {
  id: "44444444-4444-4444-8444-444444444444",
  schoolId: "11111111-1111-4111-8111-111111111111",
  academicSessionId: "55555555-5555-4555-8555-555555555555",
  type: "Physical",
  totalAmount: 6000,
  reference: "IDC-test-1",
  holders: [
    { type: "Admin", id: "66666666-6666-4666-8666-666666666666" },
    { type: "Student", id: "77777777-7777-4777-8777-777777777777" },
  ],
};

/** Fakes the order table: the first payment claims the order, later ones find it already paid. */
function withOrderDb(fn: (calls: { paidCards: any[][]; updates: any[]; notified: number }) => Promise<void>) {
  const p = prisma as any;
  const calls = { paidCards: [] as any[][], updates: [] as any[], notified: 0 };
  let status = "Pending";
  const originals = {
    findUnique: p.idCardOrder.findUnique,
    transaction: p.$transaction,
    users: p.user.findMany,
  };
  p.idCardOrder.findUnique = async () => ({ ...ORDER, status, school: { name: "Greenfield" }, academicSession: { name: "2026/2027" } });
  p.user.findMany = async () => {
    calls.notified++;
    return [];
  };
  p.$transaction = async (cb: any) =>
    cb({
      idCardOrder: {
        updateMany: async (args: any) => {
          if (status === "Paid") return { count: 0 };
          status = "Paid";
          calls.updates.push(args.data);
          return { count: 1 };
        },
      },
      paidIdCard: {
        createMany: async (args: any) => {
          calls.paidCards.push(args.data);
          return { count: args.data.length };
        },
      },
    });
  return fn(calls).finally(() => {
    p.idCardOrder.findUnique = originals.findUnique;
    p.$transaction = originals.transaction;
    p.user.findMany = originals.users;
  });
}

test("a successful payment unlocks the order's cards once, however many times Paystack reports it", async () => {
  await withOrderDb(async (calls) => {
    assert.equal(await IdCardOrderService.fulfil(ORDER.reference, 600000, "NGN"), true);
    assert.equal(await IdCardOrderService.fulfil(ORDER.reference, 600000, "NGN"), false);

    assert.equal(calls.updates.length, 1);
    assert.equal(calls.updates[0].status, "Paid");
    assert.equal(calls.updates[0].printStatus, "ToPrint"); // physical cards go to the print queue
    assert.equal(calls.paidCards.length, 1);
    assert.deepEqual(
      calls.paidCards[0].map((c: any) => [c.holderType, c.holderId, c.academicSessionId, c.orderId]),
      ORDER.holders.map((h) => [h.type, h.id, ORDER.academicSessionId, ORDER.id])
    );
    assert.equal(calls.notified, 1); // the super admin hears about it once
  });
});

test("a payment for the wrong amount or currency unlocks nothing", async () => {
  await withOrderDb(async (calls) => {
    assert.equal(await IdCardOrderService.fulfil(ORDER.reference, 100, "NGN"), false);
    assert.equal(await IdCardOrderService.fulfil(ORDER.reference, 6000, "USD"), false);
    assert.equal(calls.updates.length, 0);
    assert.equal(calls.paidCards.length, 0);
  });
});

test("the webhook sends ID card payments to the order service", async () => {
  await withOrderDb(async (calls) => {
    await PaymentService.handleWebhook("charge.success", { reference: ORDER.reference, amount: 600000, currency: "NGN" });
    assert.equal(calls.updates.length, 1);
    // Other events for the same reference change nothing
    await PaymentService.handleWebhook("charge.failed", { reference: ORDER.reference, amount: 600000, currency: "NGN" });
    assert.equal(calls.updates.length, 1);
  });
});

test("order and print-status requests are validated", () => {
  assert.equal(createIdCardOrderSchema.safeParse({ type: "Virtual", groups: ["Student"] }).success, true);
  assert.deepEqual(createIdCardOrderSchema.parse({ type: "Physical", groups: ["Staff", "Staff", "Admin"] }).groups, ["Staff", "Admin"]);
  assert.equal(createIdCardOrderSchema.safeParse({ type: "Virtual", groups: [] }).success, false); // must pick a group
  assert.equal(createIdCardOrderSchema.safeParse({ type: "Virtual" }).success, false);
  assert.equal(createIdCardOrderSchema.safeParse({ type: "Virtual", groups: ["Parent"] }).success, false);
  assert.equal(createIdCardOrderSchema.safeParse({ type: "Free", groups: ["Student"] }).success, false);
  assert.equal(setIdCardPrintStatusSchema.safeParse({ printStatus: "Delivered" }).success, true);
  assert.equal(setIdCardPrintStatusSchema.safeParse({ printStatus: "NotRequired" }).success, false);
});
