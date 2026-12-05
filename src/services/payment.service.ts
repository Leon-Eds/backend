import { prisma } from "../config/db";
import { successResponse } from "../utils/response";
import { paystack } from "../utils/paystack";
import { SubscriptionLogService } from "./subscriptionLog.service";
import { IdCardOrderService, ORDER_REFERENCE_PREFIX } from "./id-card-order.service";

/**
 * Subscriptions are retired: every school has every feature, and revenue comes from ID cards.
 * The webhook unlocks paid ID card orders. The rest cancels the Paystack subscriptions schools still have and records any
 * renewal Paystack charges before that happens, so it can be refunded.
 */
export class PaymentService {
  static async handleWebhook(event: string, data: any) {
    console.log(`[PaymentService] Processing webhook event: ${event}`);

    if (event === "charge.success" && String(data.reference || "").startsWith(ORDER_REFERENCE_PREFIX)) {
      await IdCardOrderService.fulfil(data.reference, data.amount, data.currency);
      return;
    }

    if (event === "charge.success" && data.plan?.plan_code) {
      await this.recordLateRenewal(data);
      return;
    }

    console.log(`[PaymentService] Ignoring webhook event: ${event}`);
  }

  /** A subscription renewed before it was cancelled: keep it in the payment history and cancel it. */
  private static async recordLateRenewal(data: any) {
    const subscriptionCode = data.subscription?.subscription_code;
    const customerCode = data.customer?.customer_code;
    const customerEmail = String(data.customer?.email || "").trim().toLowerCase();

    let school = subscriptionCode ? await prisma.school.findFirst({ where: { paystackSubscriptionCode: subscriptionCode } }) : null;
    if (!school && customerCode) school = await prisma.school.findFirst({ where: { paystackCustomerCode: customerCode } });
    if (!school && customerEmail) school = await prisma.school.findFirst({ where: { contactEmail: customerEmail } });
    const plan = await prisma.paymentPlan.findFirst({ where: { paystackPlanCode: data.plan.plan_code } });

    console.warn(`[PaymentService] Subscription renewal charged after retirement: school ${school?.id ?? "unknown"}, reference ${data.reference}`);
    if (!school || !plan) return;

    await SubscriptionLogService.logPayment({
      schoolId: school.id,
      planId: plan.id,
      amount: Number(data.amount) / 100,
      source: "Paystack",
      reference: data.reference || undefined,
      durationDays: 0,
    }).catch((err) => console.error("[PaymentService] Error logging late renewal:", err));

    if (school.paystackSubscriptionCode) await this.retireSchoolSubscription(school);
  }

  /** Schools whose Paystack subscription is still live and could be charged again. */
  static async getLiveSubscriptions() {
    const schools = await prisma.school.findMany({
      where: { paystackSubscriptionCode: { not: null } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
    return successResponse({ count: schools.length, schools }, "Live subscriptions retrieved.");
  }

  /** Cancel every Paystack subscription a school still has. Safe to run more than once. */
  static async retireSubscriptions() {
    const schools = await prisma.school.findMany({ where: { paystackSubscriptionCode: { not: null } } });

    const failed: { schoolId: string; name: string; error: string }[] = [];
    let cancelled = 0;
    for (const school of schools) {
      try {
        await this.retireSchoolSubscription(school);
        cancelled++;
      } catch (err: any) {
        failed.push({ schoolId: school.id, name: school.name, error: err?.message || String(err) });
      }
    }

    const message = failed.length
      ? `Cancelled ${cancelled} subscriptions; ${failed.length} could not be cancelled.`
      : `Cancelled ${cancelled} subscriptions.`;
    return successResponse({ cancelled, failed }, message);
  }

  private static async retireSchoolSubscription(school: { id: string; paystackSubscriptionCode: string | null; paystackEmailToken: string | null }) {
    await paystack.disableSubscription(school.paystackSubscriptionCode!, school.paystackEmailToken || "");
    await prisma.school.update({
      where: { id: school.id },
      data: {
        paystackSubscriptionCode: null,
        paystackEmailToken: null,
        subscriptionEndedAt: null,
        subscriptionStatus: "Active",
      },
    });
  }
}
