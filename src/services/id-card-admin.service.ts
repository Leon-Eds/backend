import { prisma } from "../config/db";
import { successResponse, failResponse } from "../utils/response";
import { IdCardService } from "./id-card.service";

/** The super admin's side of ID cards: prices, each school's cards, and download access. */
export class IdCardAdminService {
  static async settings() {
    return prisma.platformSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
  }

  static async getSettings() {
    const s = await this.settings();
    return successResponse({ virtualCardPrice: s.virtualCardPrice, physicalCardPrice: s.physicalCardPrice }, "ID card prices retrieved.");
  }

  static async updateSettings(data: { virtualCardPrice?: number; physicalCardPrice?: number }) {
    const s = await prisma.platformSettings.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } });
    return successResponse({ virtualCardPrice: s.virtualCardPrice, physicalCardPrice: s.physicalCardPrice }, "ID card prices updated.");
  }

  /** Counts per category, how many are paid for this session, access state and orders. */
  static async getSchoolSummary(schoolId: string) {
    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, name: true, idCardDownloadOverride: true },
    });
    if (!school) return failResponse("School not found.");

    const [holders, session] = await Promise.all([
      IdCardService.listHolders(schoolId),
      prisma.academicSession.findFirst({ where: { schoolId, isCurrent: true }, select: { id: true, name: true } }),
    ]);

    const counts = { admins: 0, staff: 0, students: 0 };
    for (const h of holders) {
      if (h.type === "Admin") counts.admins++;
      else if (h.type === "Staff") counts.staff++;
      else counts.students++;
    }

    const paid = { admins: 0, staff: 0, students: 0 };
    let orders: any[] = [];
    if (session) {
      const [paidRows, orderRows] = await Promise.all([
        prisma.paidIdCard.groupBy({ by: ["holderType"], where: { academicSessionId: session.id }, _count: { _all: true } }),
        prisma.idCardOrder.findMany({
          where: { schoolId },
          orderBy: { createdAt: "desc" },
          take: 50,
          include: { academicSession: { select: { name: true } } },
        }),
      ]);
      for (const r of paidRows) {
        if (r.holderType === "Admin") paid.admins = r._count._all;
        else if (r.holderType === "Staff") paid.staff = r._count._all;
        else paid.students = r._count._all;
      }
      orders = orderRows.map((o) => ({
        id: o.id,
        sessionName: o.academicSession.name,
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
      }));
    }

    const access = school.idCardDownloadOverride === true ? "on" : school.idCardDownloadOverride === false ? "off" : "payments";
    return successResponse(
      { school: { id: school.id, name: school.name }, session, counts, paid, access, orders },
      "School ID card summary retrieved."
    );
  }

  /** true always allows downloads, false always blocks them, null goes back to following payments. */
  static async setAccess(schoolId: string, override: boolean | null) {
    const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true } });
    if (!school) return failResponse("School not found.");
    await prisma.school.update({ where: { id: schoolId }, data: { idCardDownloadOverride: override } });
    return successResponse({ access: override === true ? "on" : override === false ? "off" : "payments" }, "ID card download access updated.");
  }

  static async getHolders(schoolId: string) {
    const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, name: true } });
    if (!school) return failResponse("School not found.");
    const [holders, session] = await Promise.all([
      IdCardService.listHolders(schoolId),
      prisma.academicSession.findFirst({ where: { schoolId, isCurrent: true }, select: { id: true } }),
    ]);
    const paidRows = session
      ? await prisma.paidIdCard.findMany({ where: { academicSessionId: session.id }, select: { holderType: true, holderId: true } })
      : [];
    const paidKeys = new Set(paidRows.map((p) => `${p.holderType}:${p.holderId}`));
    return successResponse(
      { school, holders: holders.map((h) => ({ ...h, paid: paidKeys.has(`${h.type}:${h.id}`) })) },
      "ID card holders retrieved."
    );
  }
}
