import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../config/db";
import { WhatsNewService } from "../services/whats-new.service";

/** Fakes one user's dismissed banners. */
async function withUser(dismissed: string[], fn: (state: { dismissed: string[]; updates: number }) => Promise<void>) {
  const p = prisma as any;
  const state = { dismissed: [...dismissed], updates: 0 };
  const original = { findUnique: p.user.findUnique, update: p.user.update };
  p.user.findUnique = async () => ({ dismissedIntros: [...state.dismissed] });
  p.user.update = async (args: any) => {
    state.updates++;
    state.dismissed.push(args.data.dismissedIntros.push);
    return {};
  };
  try {
    await fn(state);
  } finally {
    p.user.findUnique = original.findUnique;
    p.user.update = original.update;
  }
}

test("a new banner is pending until the person skips or tries it", async () => {
  await withUser([], async (state) => {
    assert.deepEqual((await WhatsNewService.pending("u1")).data, { pending: ["messaging"] });
    assert.equal((await WhatsNewService.dismiss("u1", "messaging")).success, true);
    assert.deepEqual((await WhatsNewService.pending("u1")).data, { pending: [] });
    // Dismissing twice doesn't store it twice
    await WhatsNewService.dismiss("u1", "messaging");
    assert.equal(state.updates, 1);
  });
});

test("unknown banners can't be dismissed", async () => {
  await withUser([], async (state) => {
    assert.equal((await WhatsNewService.dismiss("u1", "nonsense")).success, false);
    assert.equal(state.updates, 0);
  });
});
