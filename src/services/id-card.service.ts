import QRCode from "qrcode";
import { prisma } from "../config/db";
import { successResponse, failResponse } from "../utils/response";
import { PdfGenerator } from "../utils/pdf-generator";
import { CardKind, checkScannedQr, previewCardQr, signedCardQr } from "../utils/card-qr";
import { nextStaffNumber } from "./teacher.service";

export type HolderType = "Admin" | "Staff" | "Student";

/** Whose card: students by student ID, staff (teachers, bursars, attendance officers) and admins by user ID. */
export interface HolderRef {
  type: HolderType;
  id: string;
}

export const STAFF_ROLES = ["Teacher", "Bursar", "AttendanceOfficer"] as const;
const ROLE_LABELS: Record<string, string> = {
  Teacher: "Teacher",
  Bursar: "Bursar",
  AttendanceOfficer: "Attendance Officer",
  SchoolAdmin: "School Admin",
};

interface CardHolder {
  ref: HolderRef;
  fullName: string;
  number: string;
  photo: string | null;
  detailLabel: string;
  detailValue: string;
  issuedAt: Date;
}

// A card is 3.375in × 5.375in (324 × 516 CSS px); the template lays front and back side by side with 20px padding
const CARD_VIEWPORT = { width: 712, height: 556 };
const PREVIEW_MARKS = Array.from({ length: 80 });

const formatDate = (d: Date) => new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
const safeName = (s: string) => s.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "") || "card";

export class IdCardService {
  /** Load whoever the card is for, giving staff a staff number the first time a card is made. */
  static async resolveHolder(schoolId: string, ref: HolderRef): Promise<CardHolder | null> {
    if (ref.type === "Student") {
      const student = await prisma.student.findFirst({ where: { id: ref.id, schoolId }, include: { class: true } });
      if (!student) return null;
      return {
        ref,
        fullName: student.fullName,
        number: student.admissionNumber,
        photo: student.profilePictureUrl || null,
        detailLabel: "CLASS",
        detailValue: student.class ? `${student.class.name} ${student.arm || ""}`.trim() : "N/A",
        issuedAt: student.enrolledAt || new Date(),
      };
    }

    const user = await prisma.user.findFirst({ where: { id: ref.id, schoolId } });
    if (!user) return null;
    const isAdmin = user.role === "SchoolAdmin";
    if (ref.type === "Admin" ? !isAdmin : !(STAFF_ROLES as readonly string[]).includes(user.role)) return null;

    // Teachers keep their staff number and photo on the teacher record
    if (user.role === "Teacher") {
      let teacher = await prisma.teacher.findFirst({ where: { userId: user.id, schoolId } });
      if (!teacher) return null;
      if (!teacher.staffNumber) {
        teacher = await prisma.teacher.update({ where: { id: teacher.id }, data: { staffNumber: await nextStaffNumber(schoolId) } });
      }
      return {
        ref,
        fullName: teacher.fullName,
        number: teacher.staffNumber!,
        photo: teacher.profilePictureUrl || null,
        detailLabel: "ROLE",
        detailValue: ROLE_LABELS.Teacher,
        issuedAt: teacher.createdAt,
      };
    }

    const staffNumber = user.staffNumber || (await prisma.user.update({
      where: { id: user.id },
      data: { staffNumber: await nextStaffNumber(schoolId) },
    })).staffNumber!;
    return {
      ref,
      fullName: user.name,
      number: staffNumber,
      photo: user.profilePictureUrl || null,
      detailLabel: "ROLE",
      detailValue: ROLE_LABELS[user.role] || user.role,
      issuedAt: user.createdAt,
    };
  }

  /** The card a signed-in user previews as their own. */
  static async refForUser(schoolId: string, user: { id: string; role: string }): Promise<HolderRef | null> {
    if (user.role === "Student") {
      const student = await prisma.student.findFirst({ where: { userId: user.id, schoolId }, select: { id: true } });
      return student ? { type: "Student", id: student.id } : null;
    }
    if (user.role === "SchoolAdmin") return { type: "Admin", id: user.id };
    if ((STAFF_ROLES as readonly string[]).includes(user.role)) return { type: "Staff", id: user.id };
    return null;
  }

  private static async templateData(schoolId: string, holder: CardHolder, preview: boolean) {
    const school = await prisma.school.findUnique({ where: { id: schoolId } });
    if (!school) return null;

    const kind = holder.ref.type === "Student" ? "student" : "staff";
    let qrCodeImage: string | null = null;
    try {
      qrCodeImage = await QRCode.toDataURL(preview ? previewCardQr() : signedCardQr(schoolId, kind, holder.number), {
        margin: 1,
        width: 200,
        color: { dark: "#1e293b", light: "#ffffff" },
      });
    } catch (err) {
      console.error("[IdCardService] QR code generation failed:", err);
    }

    const theme = (school.schoolTheme as any) || {};
    const cardLabel = holder.ref.type === "Student" ? "STUDENT" : holder.ref.type === "Admin" ? "ADMIN" : "STAFF";
    return {
      schoolName: school.name,
      schoolLogo: school.logoUrl || null,
      schoolWebsite: school.website || "www.leoned.ng",
      schoolInitial: school.name ? school.name.charAt(0).toUpperCase() : "S",
      themeColor: theme.primaryColor || "#053d26",
      accentColor: theme.accentColor || "#b45309",
      holderName: holder.fullName,
      holderPhoto: holder.photo,
      cardLabel,
      idLabel: holder.ref.type === "Student" ? "STUDENT ID" : "STAFF ID",
      idNumber: holder.number,
      detailLabel: holder.detailLabel,
      detailValue: holder.detailValue,
      issueDate: formatDate(holder.issuedAt),
      returnContactName: school.name,
      returnContactPhone: school.contactPhone || "N/A",
      returnContactRelation: "School Admin",
      qrCodeImage,
      preview,
      previewMarks: preview ? PREVIEW_MARKS : [],
    };
  }

  static fileNameFor(holder: CardHolder): string {
    return holder.ref.type === "Student"
      ? `id_card_${safeName(holder.number)}.pdf`
      : `staff_id_card_${safeName(holder.number)}.pdf`;
  }

  /** The printable card. Callers check download access first. */
  static async renderPdf(schoolId: string, ref: HolderRef) {
    const holder = await this.resolveHolder(schoolId, ref);
    if (!holder) return failResponse("ID card holder not found.");
    const data = await this.templateData(schoolId, holder, false);
    if (!data) return failResponse("School not found.");
    const pdf = await PdfGenerator.renderTemplateToPdf("id_card", data, { printBackground: true });
    return successResponse({ pdf, fileName: this.fileNameFor(holder), holder }, "ID card generated.");
  }

  /** A watermarked image of the card with a QR code that doesn't scan. */
  static async renderPreview(schoolId: string, ref: HolderRef) {
    const holder = await this.resolveHolder(schoolId, ref);
    if (!holder) return failResponse("ID card holder not found.");
    const data = await this.templateData(schoolId, holder, true);
    if (!data) return failResponse("School not found.");
    const image = await PdfGenerator.renderTemplateToImage("id_card", data, CARD_VIEWPORT);
    return successResponse(image, "ID card preview generated.");
  }

  /**
   * Whether a school admin may download this card: the super admin's override if set,
   * otherwise only cards paid for in the school's current session.
   */
  static async canDownload(schoolId: string, ref: HolderRef): Promise<boolean> {
    const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { idCardDownloadOverride: true } });
    if (!school) return false;
    if (school.idCardDownloadOverride !== null) return school.idCardDownloadOverride;

    const session = await prisma.academicSession.findFirst({ where: { schoolId, isCurrent: true }, select: { id: true } });
    if (!session) return false;
    const paid = await prisma.paidIdCard.findUnique({
      where: { academicSessionId_holderType_holderId: { academicSessionId: session.id, holderType: ref.type, holderId: ref.id } },
      select: { id: true },
    });
    return !!paid;
  }

  /** Everyone at the school who gets a card: active admins, staff and students, grouped for the ZIP. */
  static async listHolders(schoolId: string) {
    const [admins, staffUsers, students] = await Promise.all([
      prisma.user.findMany({ where: { schoolId, role: "SchoolAdmin", isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      prisma.user.findMany({
        where: { schoolId, role: { in: [...STAFF_ROLES] }, isActive: true },
        // Teachers keep their name on the teacher record
        select: { id: true, name: true, role: true, teachers: { select: { fullName: true }, take: 1 } },
      }),
      prisma.student.findMany({
        where: { schoolId, status: "Active" },
        select: { id: true, fullName: true, admissionNumber: true, arm: true, class: { select: { name: true } } },
        orderBy: [{ fullName: "asc" }],
      }),
    ]);

    return [
      ...admins.map((u) => ({ type: "Admin" as const, id: u.id, name: u.name, folder: "Admins" })),
      ...staffUsers
        .map((u) => ({ type: "Staff" as const, id: u.id, name: u.teachers[0]?.fullName || u.name, role: ROLE_LABELS[u.role] || u.role, folder: "Staff" }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      ...students.map((s) => {
        const className = s.class ? `${s.class.name} ${s.arm || ""}`.trim() : "No class";
        return { type: "Student" as const, id: s.id, name: s.fullName, number: s.admissionNumber, className, folder: `Students/${className}` };
      }),
    ];
  }

  /** Several cards at once for the super admin's ZIP download, as base64 PDFs. */
  static async renderBatch(schoolId: string, refs: HolderRef[]) {
    const cards: { type: HolderType; id: string; fileName: string; pdf: string }[] = [];
    const missing: HolderRef[] = [];
    for (const ref of refs) {
      const result = await this.renderPdf(schoolId, ref);
      if (!result.success || !result.data) {
        missing.push(ref);
        continue;
      }
      const name = `${safeName(result.data.holder.fullName)}_${result.data.fileName}`;
      cards.push({ type: ref.type, id: ref.id, fileName: name, pdf: result.data.pdf.toString("base64") });
    }
    return successResponse({ cards, missing }, "ID cards generated.");
  }

  /** Reject a scanned QR code that wasn't issued through LeonEd (see checkScannedQr). */
  static async checkScan(schoolId: string, kind: CardKind, number: string, qr: string | undefined) {
    if (qr === undefined) return { ok: true as const };
    const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, legacyQrAcceptedUntil: true } });
    if (!school) return { ok: false as const, message: "School not found." };
    return checkScannedQr(school, kind, number, qr);
  }
}
