import { prisma } from "../config/db";
import { successResponse, failResponse, createPagedResult } from "../utils/response";
import { resolveAttendanceNotificationSettings } from "./attendance.service";

export class SchoolService {
  private static mapToResponse(school: any) {
    const currentTeacherCount = school.teachers ? school.teachers.filter((t: any) => t.isActive).length : 0;
    const currentStudentCount = school.students ? school.students.filter((s: any) => s.status === "Active").length : 0;

    return {
      id: school.id,
      name: school.name,
      address: school.address,
      contactEmail: school.contactEmail,
      contactPhone: school.contactPhone,
      logoUrl: school.logoUrl,
      schoolType: school.schoolType || "",
      city: school.city || "",
      state: school.state || "",
      country: school.country || "",
      schoolTheme: school.schoolTheme,
      slug: school.slug,
      subscriptionPlan: school.plan?.name || "Free",
      subscriptionStatus: school.subscriptionStatus,
      subscriptionEndedAt: school.subscriptionEndedAt,
      isActive: school.isActive,
      maxTeachers: school.plan?.maxTeachers ?? 20,
      maxStudents: school.plan?.maxStudents ?? 100,
      currentTeacherCount,
      currentStudentCount,
      createdAt: school.createdAt,
      bankAccountName: school.bankAccountName || "",
      bankName: school.bankName || "",
      bankAccountNumber: school.bankAccountNumber || "",
      motto: school.motto || "",
      website: school.website || "",
      principalName: school.principalName || "",
      principalSignatureUrl: school.principalSignatureUrl || "",
      schoolStampUrl: school.schoolStampUrl || "",
      attendanceCheckOutEnabled: school.attendanceCheckOutEnabled ?? false,
      staffLateEnabled: school.staffLateEnabled ?? false,
      staffLateAfter: school.staffLateAfter || "08:00",
      staffWorkDays: school.staffWorkDays ?? [1, 2, 3, 4, 5],
      timeZone: school.timeZone || "Africa/Lagos",
      notificationSettings: {
        attendance: resolveAttendanceNotificationSettings(school.notificationSettings),
      },
    };
  }

  static async getAllSchools(params: any) {
    const pageNumber = parseInt(params.pageNumber || "1", 10);
    const pageSize = parseInt(params.pageSize || "20", 10);
    const search = params.search ? params.search.toLowerCase() : "";

    const where: any = {};
    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { contactEmail: { contains: search, mode: "insensitive" } },
      ];
    }

    const totalCount = await prisma.school.count({ where });

    const schools = await prisma.school.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (pageNumber - 1) * pageSize,
      take: pageSize,
      include: {
        teachers: { select: { isActive: true } },
        students: { select: { status: true } },
        plan: true,
      },
    });

    const items = schools.map((s) => this.mapToResponse(s));
    const pagedResult = createPagedResult(items, totalCount, pageNumber, pageSize);

    return successResponse(pagedResult);
  }

  static async getSchoolById(id: string) {
    const school = await prisma.school.findUnique({
      where: { id },
      include: {
        teachers: { select: { isActive: true } },
        students: { select: { status: true } },
        plan: true,
      },
    });

    if (!school) {
      return failResponse("School not found.");
    }

    return successResponse(this.mapToResponse(school));
  }

  static async updateSchool(id: string, request: any) {
    const school = await prisma.school.findUnique({
      where: { id },
      include: {
        teachers: { select: { isActive: true } },
        students: { select: { status: true } },
      },
    });

    if (!school) {
      return failResponse("School not found.");
    }

    const updatedSchool = await prisma.school.update({
      where: { id },
      data: {
        name: request.name !== undefined ? request.name : undefined,
        address: request.address !== undefined ? request.address : undefined,
        contactEmail: request.contactEmail !== undefined ? request.contactEmail : undefined,
        contactPhone: request.contactPhone !== undefined ? request.contactPhone : undefined,
        logoUrl: request.logoUrl !== undefined ? request.logoUrl : undefined,
        schoolType: request.schoolType !== undefined ? request.schoolType : undefined,
        city: request.city !== undefined ? request.city : undefined,
        state: request.state !== undefined ? request.state : undefined,
        country: request.country !== undefined ? request.country : undefined,
        schoolTheme: request.schoolTheme !== undefined ? request.schoolTheme : undefined,
        bankAccountName: request.bankAccountName !== undefined ? request.bankAccountName : undefined,
        bankName: request.bankName !== undefined ? request.bankName : undefined,
        bankAccountNumber: request.bankAccountNumber !== undefined ? request.bankAccountNumber : undefined,
        motto: request.motto !== undefined ? request.motto : undefined,
        website: request.website !== undefined ? request.website : undefined,
        principalName: request.principalName !== undefined ? request.principalName : undefined,
        principalSignatureUrl: request.principalSignatureUrl !== undefined ? request.principalSignatureUrl : undefined,
        schoolStampUrl: request.schoolStampUrl !== undefined ? request.schoolStampUrl : undefined,
        notificationSettings: request.notificationSettings !== undefined ? request.notificationSettings : undefined,
        attendanceCheckOutEnabled: request.attendanceCheckOutEnabled !== undefined ? request.attendanceCheckOutEnabled : undefined,
        staffLateEnabled: request.staffLateEnabled !== undefined ? request.staffLateEnabled : undefined,
        staffLateAfter: request.staffLateAfter !== undefined ? request.staffLateAfter : undefined,
        staffWorkDays: request.staffWorkDays !== undefined ? [...new Set<number>(request.staffWorkDays)].sort() : undefined,
        timeZone: request.timeZone !== undefined ? request.timeZone : undefined,
      },
      include: {
        teachers: { select: { isActive: true } },
        students: { select: { status: true } },
        plan: true,
      },
    });

    return successResponse(this.mapToResponse(updatedSchool), "School updated successfully.");
  }

  static async updateSchoolPlan(schoolId: string, planId: string) {
    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      include: {
        teachers: { select: { isActive: true } },
        students: { select: { status: true } },
        plan: true,
      },
    });

    if (!school) {
      return failResponse("School not found.");
    }

    const updatedSchool = await prisma.school.update({
      where: { id: schoolId },
      data: { planId },
      include: {
        teachers: { select: { isActive: true } },
        students: { select: { status: true } },
        plan: true,
      },
    });

    return successResponse(this.mapToResponse(updatedSchool), "Subscription plan updated successfully.");
  }

  static async updateSchoolStatus(schoolId: string, isActive?: boolean) {
    const school = await prisma.school.findUnique({
      where: { id: schoolId },
    });

    if (!school) {
      return failResponse("School not found.");
    }

    const newActiveState = isActive !== undefined ? isActive : !school.isActive;

    await prisma.school.update({
      where: { id: schoolId },
      data: {
        isActive: newActiveState,
        subscriptionStatus: newActiveState ? "Active" : "Suspended",
      },
    });

    const message = newActiveState ? "School activated successfully." : "School suspended successfully.";
    return successResponse(true, message);
  }

  static async getSubscriptionPlans() {
    const plans = await prisma.paymentPlan.findMany({
      where: { isActive: true },
    });

    return plans.map((p) => ({
      id: p.id,
      name: p.name,
      amount: p.amount,
      maxTeachers: p.maxTeachers,
      maxStudents: p.maxStudents,
      description: `${p.name} plan supporting up to ${
        p.maxTeachers >= 999999 ? "unlimited" : p.maxTeachers
      } teachers and ${p.maxStudents >= 999999 ? "unlimited" : p.maxStudents} students.`,
    }));
  }

  static async resetSchoolAdminPassword(schoolId: string, newPassword: string) {
    const school = await prisma.school.findUnique({
      where: { id: schoolId },
    });

    if (!school) {
      return failResponse("School not found.");
    }

    const admin = await prisma.user.findFirst({
      where: { schoolId, role: "SchoolAdmin" },
    });

    if (!admin) {
      return failResponse("No SchoolAdmin found for this school.");
    }

    const { hashPassword } = await import("../utils/bcrypt");
    const hashedPassword = await hashPassword(newPassword);

    await prisma.user.update({
      where: { id: admin.id },
      data: { passwordHash: hashedPassword },
    });

    return successResponse({
      schoolId,
      schoolName: school.name,
      adminEmail: admin.email,
      adminName: admin.name,
    }, "School admin password has been reset successfully.");
  }
}
