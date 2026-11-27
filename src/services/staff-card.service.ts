import QRCode from "qrcode";
import { prisma } from "../config/db";
import { successResponse, failResponse } from "../utils/response";
import { PdfGenerator } from "../utils/pdf-generator";
import { nextStaffNumber } from "./teacher.service";

const SUPPORT_STAFF_ROLES = ["Bursar", "AttendanceOfficer"] as const;
const ROLE_LABELS: Record<string, string> = { Teacher: "Teacher", Bursar: "Bursar", AttendanceOfficer: "Attendance Officer" };

interface CardHolder {
  fullName: string;
  staffNumber: string;
  profilePictureUrl: string;
  role: string;
  createdAt: Date;
}

export class StaffCardService {
  /**
   * Generates a staff ID card PDF for a teacher using the shared ID card template.
   * The back carries the same "if found, return to the school" contact as student cards.
   */
  static async generateStaffIdCardPdf(schoolId: string, teacherId: string): Promise<any> {
    let teacher = await prisma.teacher.findFirst({ where: { id: teacherId, schoolId } });
    if (!teacher) return failResponse("Teacher not found.");

    // Teachers created before staff numbers existed get one the first time a card is made
    if (!teacher.staffNumber) {
      teacher = await prisma.teacher.update({
        where: { id: teacher.id },
        data: { staffNumber: await nextStaffNumber(schoolId) },
      });
    }

    return this.renderCard(schoolId, {
      fullName: teacher.fullName,
      staffNumber: teacher.staffNumber!,
      profilePictureUrl: teacher.profilePictureUrl,
      role: "Teacher",
      createdAt: teacher.createdAt,
    });
  }

  /**
   * Staff ID card for any staff login: teachers get their teacher card, bursars and
   * attendance officers get the same card with a staff number kept on their user account.
   */
  static async generateUserStaffIdCardPdf(schoolId: string, userId: string): Promise<any> {
    const user = await prisma.user.findFirst({ where: { id: userId, schoolId } });
    if (!user) return failResponse("Staff member not found.");

    if (user.role === "Teacher") {
      const teacher = await prisma.teacher.findFirst({ where: { userId, schoolId }, select: { id: true } });
      if (!teacher) return failResponse("Teacher profile not found.");
      return this.generateStaffIdCardPdf(schoolId, teacher.id);
    }
    if (!(SUPPORT_STAFF_ROLES as readonly string[]).includes(user.role)) {
      return failResponse("Only staff members have staff ID cards.");
    }

    const staffNumber = user.staffNumber || (await prisma.user.update({
      where: { id: user.id },
      data: { staffNumber: await nextStaffNumber(schoolId) },
    })).staffNumber!;

    return this.renderCard(schoolId, {
      fullName: user.name,
      staffNumber,
      profilePictureUrl: user.profilePictureUrl,
      role: user.role,
      createdAt: user.createdAt,
    });
  }

  private static async renderCard(schoolId: string, holder: CardHolder): Promise<any> {
    const school = await prisma.school.findUnique({ where: { id: schoolId } });
    if (!school) return failResponse("School not found.");

    const issueDate = new Date(holder.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

    let qrCodeImage: string | null = null;
    try {
      qrCodeImage = await QRCode.toDataURL(JSON.stringify({
        type: "staff",
        schoolName: school.name,
        staffName: holder.fullName,
        staffNumber: holder.staffNumber,
      }), { margin: 1, width: 200, color: { dark: "#1e293b", light: "#ffffff" } });
    } catch (err) {
      console.error("[StaffCardService] QR Code generation failed:", err);
    }

    const theme = (school.schoolTheme as any) || {};
    const templateData = {
      schoolName: school.name,
      schoolLogo: school.logoUrl || null,
      schoolWebsite: school.website || "www.leoned.ng",
      schoolInitial: school.name ? school.name.charAt(0).toUpperCase() : "S",
      themeColor: theme.primaryColor || "#053d26",
      accentColor: theme.accentColor || "#b45309",
      holderName: holder.fullName,
      holderPhoto: holder.profilePictureUrl || null,
      cardLabel: "STAFF",
      idLabel: "STAFF ID",
      idNumber: holder.staffNumber,
      detailLabel: "ROLE",
      detailValue: ROLE_LABELS[holder.role] || holder.role,
      issueDate,
      returnContactName: school.name,
      returnContactPhone: school.contactPhone || "N/A",
      returnContactRelation: "School Admin",
      qrCodeImage,
    };

    const pdfBuffer = await PdfGenerator.renderTemplateToPdf("id_card", templateData, { printBackground: true });
    return successResponse({ pdfBuffer, staffNumber: holder.staffNumber }, "Staff ID card PDF generated successfully.");
  }
}
