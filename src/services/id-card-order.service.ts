import crypto from "crypto";
import { IdCardOrderType, IdCardPrintStatus } from "@prisma/client";
import { prisma } from "../config/db";
import { successResponse, failResponse } from "../utils/response";
import { paystack } from "../utils/paystack";
import { emailService } from "../utils/email";
import { IdCardService, HolderRef } from "./id-card.service";
import { IdCardAdminService } from "./id-card-admin.service";

// Every ID card payment reference starts with this, so the webhook can tell them apart
export const ORDER_REFERENCE_PREFIX = "IDC-";

type Category = "admins" | "staff" | "students";
const CATEGORY: Record<HolderRef["type"], Category> = { Admin: "admins", Staff: "staff", Student: "students" };

function frontendUrl() {
  return (process.env.FRONTEND_URL || "http://localhost:3000").split(",")[0].trim().replace(/\/$/, "");
}

function mapOrder(o: any) {
  return {
    id: o.id,
    sessionName: o.academicSession?.name,
    schoolId: o.schoolId,
    schoolName: o.school?.name,
    type: o.type,
    status: o.status,
    printStatus: o.printStatus,
    adminCount: o.adminCount,
    staffCount: o.staffCount,
    studentCount: o.studentCount,
    unitPrice: o.unitPrice,
    totalAmount: o.totalAmount,
    reference: o.reference,
    createdAt: o.createdAt,
    paidAt: o.paidAt,
    seenAt: o.seenAt,
  };
}

/** School admins paying for their ID cards, and the super admin following those payments. */
export class IdCardOrderService {
  /** The current session and who in it is not paid for yet. */
  private static async unpaidHolders(schoolId: string) {
    const session = await prisma.academicSession.findFirst({ where: { schoolId, isCurrent: true }, select: { id: true, name: true } });
    if (!session) return null;

    const [holders, paidRows] = await Promise.all([
      IdCardService.listHolders(schoolId),
      prisma.paidIdCard.findMany({ where: { academicSessionId: session.id }, select: { holderType: true, holderId: true } }),
    ]);
    const paidKeys = new Set(paidRows.map((p) => `${p.holderType}:${p.holderId}`));

    const counts = { admins: { total: 0, paid: 0 }, staff: { total: 0, paid: 0 }, students: { total: 0, paid: 0 } };
    const unpaid: HolderRef[] = [];
    for (const h of holders) {
      const c = counts[CATEGORY[h.type]];
      c.total++;
      if (paidKeys.has(`${h.type}:${h.id}`)) c.paid++;
      else unpaid.push({ type: h.type, id: h.id });
    }
    return { session, counts, unpaid };
  }

  /** What the school would pay now: everyone not yet paid for this session, at each price. */
  static async getQuote(schoolId: string) {
    const [state, settings, school, orders] = await Promise.all([
      this.unpaidHolders(schoolId),
      IdCardAdminService.settings(),
      prisma.school.findUnique({ where: { id: schoolId }, select: { idCardDownloadOverride: true } }),
      prisma.idCardOrder.findMany({
        where: { schoolId, status: { not: "Pending" } },
        orderBy: { createdAt: "desc" },
        take: 20,
        include: { academicSession: { select: { name: true } } },
      }),
    ]);

    const prices = { virtual: settings.virtualCardPrice, physical: settings.physicalCardPrice };
    const unpaidCount = state ? state.unpaid.length : 0;
    return successResponse(
      {
        session: state?.session ?? null,
        prices,
        counts: state?.counts ?? null,
        unpaidCount,
        totals: { virtual: unpaidCount * prices.virtual, physical: unpaidCount * prices.physical },
        access: school?.idCardDownloadOverride === true ? "on" : school?.idCardDownloadOverride === false ? "off" : "payments",
        orders: orders.map(mapOrder),
      },
      "ID card payment details retrieved."
    );
  }

  /** Create an order for the chosen groups' unpaid cards and start the Paystack payment. */
  static async createOrder(schoolId: string, user: { id: string; email: string }, type: IdCardOrderType, groups: HolderRef["type"][]) {
    const state = await this.unpaidHolders(schoolId);
    if (!state) return failResponse("Set a current academic session before paying for ID cards.");
    const unpaid = state.unpaid.filter((h) => groups.includes(h.type));
    if (unpaid.length === 0) return failResponse("Every ID card in the groups you chose is already paid for this session.");

    const settings = await IdCardAdminService.settings();
    const unitPrice = type === "Physical" ? settings.physicalCardPrice : settings.virtualCardPrice;
    const totalAmount = unitPrice * unpaid.length;
    if (totalAmount <= 0) return failResponse("ID card prices have not been set yet. Contact LeonEd.");

    const count = (t: HolderRef["type"]) => unpaid.filter((h) => h.type === t).length;
    const reference = `${ORDER_REFERENCE_PREFIX}${Date.now().toString(36)}-${crypto.randomBytes(6).toString("hex")}`;
    const order = await prisma.idCardOrder.create({
      data: {
        schoolId,
        academicSessionId: state.session.id,
        type,
        adminCount: count("Admin"),
        staffCount: count("Staff"),
        studentCount: count("Student"),
        unitPrice,
        totalAmount,
        reference,
        holders: unpaid as any,
        createdById: user.id,
      },
    });

    try {
      const charge = await paystack.initializeCharge(user.email, totalAmount, reference, `${frontendUrl()}/dashboard/id-cards`, {
        kind: "id_card_order",
        orderId: order.id,
        schoolId,
      });
      return successResponse({ orderId: order.id, reference, authorizationUrl: charge.data.authorization_url }, "Payment started.");
    } catch (err) {
      await prisma.idCardOrder.update({ where: { id: order.id }, data: { status: "Failed" } });
      throw err;
    }
  }

  /** Called when Paystack sends the school admin back: check the payment and unlock cards if it went through. */
  static async verifyOrder(schoolId: string, reference: string) {
    const order = await prisma.idCardOrder.findFirst({ where: { schoolId, reference } });
    if (!order) return failResponse("Payment not found.");

    if (order.status === "Pending") {
      const tx = await paystack.verifyTransaction(reference);
      if (tx.data.status === "success") {
        await this.fulfil(reference, tx.data.amount, tx.data.currency);
      } else if (tx.data.status === "failed" || tx.data.status === "reversed") {
        await prisma.idCardOrder.updateMany({ where: { id: order.id, status: "Pending" }, data: { status: "Failed" } });
      }
    }

    const fresh = await prisma.idCardOrder.findUnique({ where: { id: order.id }, include: { academicSession: { select: { name: true } } } });
    return successResponse(mapOrder(fresh), "Payment status retrieved.");
  }

  /**
   * Mark an order paid and unlock its cards. Safe to call more than once for the same payment:
   * only the first call changes anything or notifies the super admin.
   */
  static async fulfil(reference: string, amountKobo: number, currency: string) {
    const order = await prisma.idCardOrder.findUnique({ where: { reference } });
    if (!order) {
      console.warn(`[IdCardOrderService] Payment for unknown ID card order ${reference}`);
      return false;
    }
    if (currency !== "NGN" || Number(amountKobo) !== order.totalAmount * 100) {
      console.error(`[IdCardOrderService] Amount mismatch on ${reference}: got ${amountKobo} ${currency}, expected ${order.totalAmount * 100} NGN`);
      return false;
    }

    const holders = (order.holders as unknown as HolderRef[]) || [];
    const claimed = await prisma.$transaction(async (tx) => {
      const { count } = await tx.idCardOrder.updateMany({
        where: { id: order.id, status: { not: "Paid" } },
        data: { status: "Paid", paidAt: new Date(), printStatus: order.type === "Physical" ? "ToPrint" : "NotRequired" },
      });
      if (count === 0) return false;
      await tx.paidIdCard.createMany({
        data: holders.map((h) => ({
          schoolId: order.schoolId,
          academicSessionId: order.academicSessionId,
          holderType: h.type,
          holderId: h.id,
          orderId: order.id,
        })),
        skipDuplicates: true,
      });
      return true;
    });

    if (claimed) {
      await this.notifySuperAdmins(order.id).catch((err) => console.error("[IdCardOrderService] Error notifying super admins:", err));
    }
    return claimed;
  }

  private static async notifySuperAdmins(orderId: string) {
    const [order, superAdmins] = await Promise.all([
      prisma.idCardOrder.findUnique({
        where: { id: orderId },
        include: { school: { select: { name: true } }, academicSession: { select: { name: true } } },
      }),
      prisma.user.findMany({ where: { role: "SuperAdmin", isActive: true }, select: { email: true, name: true } }),
    ]);
    if (!order) return;

    const link = `${frontendUrl()}/super-admin/id-cards?school=${order.schoolId}`;
    for (const admin of superAdmins) {
      await emailService
        .sendIdCardOrderPaidEmail(admin.email, admin.name, {
          schoolName: order.school.name,
          sessionName: order.academicSession.name,
          type: order.type,
          adminCount: order.adminCount,
          staffCount: order.staffCount,
          studentCount: order.studentCount,
          unitPrice: order.unitPrice,
          totalAmount: order.totalAmount,
          reference: order.reference || "",
          link,
        })
        .catch((err) => console.error(`[IdCardOrderService] Could not email ${admin.email}:`, err));
    }
  }

  /** Paid orders from every school, newest first, with how many the super admin hasn't seen. */
  static async listPaidOrders() {
    const [orders, unseen] = await Promise.all([
      prisma.idCardOrder.findMany({
        where: { status: "Paid" },
        orderBy: { paidAt: "desc" },
        take: 50,
        include: { school: { select: { name: true } }, academicSession: { select: { name: true } } },
      }),
      prisma.idCardOrder.count({ where: { status: "Paid", seenAt: null } }),
    ]);
    return successResponse({ unseen, orders: orders.map(mapOrder) }, "ID card payments retrieved.");
  }

  static async markAllSeen() {
    const { count } = await prisma.idCardOrder.updateMany({ where: { status: "Paid", seenAt: null }, data: { seenAt: new Date() } });
    return successResponse({ marked: count }, "ID card payments marked as seen.");
  }

  /** Track printing for physical orders. */
  static async setPrintStatus(orderId: string, printStatus: Exclude<IdCardPrintStatus, "NotRequired">) {
    const order = await prisma.idCardOrder.findUnique({ where: { id: orderId }, select: { type: true, status: true } });
    if (!order) return failResponse("Order not found.");
    if (order.type !== "Physical" || order.status !== "Paid") return failResponse("Only paid physical orders are printed.");
    await prisma.idCardOrder.update({ where: { id: orderId }, data: { printStatus } });
    return successResponse({ printStatus }, "Print status updated.");
  }
}
