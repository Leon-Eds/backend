import { prisma } from "../config/db";
import { successResponse, failResponse } from "../utils/response";
import { nextStaffNumber } from "./teacher.service";

type StaffAttendanceStatusValue = "Present" | "Late" | "Absent" | "Excused";
/**
 * How a staff member's day reads when there is no record: still expected (NotIn), absent once a
 * working day has passed, not a working day (DayOff), or before attendance was taken for them
 * (NoRecord: before they joined, or before the school started taking staff attendance).
 */
type DayState = StaffAttendanceStatusValue | "NotIn" | "DayOff" | "NoRecord";

/** Scans this soon after check-in are treated as duplicate reads, not check-outs. */
const CHECK_OUT_MIN_GAP_MS = 2 * 60 * 1000;
/** Longest date range the history endpoints return. */
const MAX_RANGE_DAYS = 366;
const SUPPORT_STAFF_ROLES = ["Bursar", "AttendanceOfficer"] as const;

export interface StaffMember {
  userId: string;
  fullName: string;
  role: string;
  staffNumber: string;
  profilePictureUrl: string;
  /** Date the staff account was created, in the school's time zone (YYYY-MM-DD) */
  joinedOn: string;
}

interface StaffAttendanceSettings {
  staffLateEnabled: boolean;
  staffLateAfter: string;
  staffWorkDays: number[];
  timeZone: string;
  attendanceCheckOutEnabled: boolean;
}

const toDate = (dateStr: string) => new Date(`${dateStr}T00:00:00.000Z`);
const toDateStr = (date: Date) => date.toISOString().split("T")[0];

/** Today's date (YYYY-MM-DD) in a time zone. */
export function todayIn(timeZone: string, now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Wall-clock time (HH:MM, 24h) of an instant in a time zone. */
export function clockTimeIn(timeZone: string, at: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const part = (type: string) => parts.find((p) => p.type === type)?.value || "00";
  return `${part("hour")}:${part("minute")}`;
}

export function isValidTimeZone(timeZone: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Present, or Late when the school enforces a late time and the check-in is after it. */
export function checkInStatus(settings: Pick<StaffAttendanceSettings, "staffLateEnabled" | "staffLateAfter" | "timeZone">, at: Date): StaffAttendanceStatusValue {
  if (!settings.staffLateEnabled) return "Present";
  return clockTimeIn(settings.timeZone, at) > settings.staffLateAfter ? "Late" : "Present";
}

/** Every date from `from` to `to` inclusive, as YYYY-MM-DD. */
function eachDate(from: string, to: string) {
  const dates: string[] = [];
  for (let d = toDate(from); d <= toDate(to); d = new Date(d.getTime() + 24 * 60 * 60 * 1000)) {
    dates.push(toDateStr(d));
  }
  return dates;
}

export class StaffAttendanceService {
  private static async getSettings(schoolId: string): Promise<StaffAttendanceSettings | null> {
    return prisma.school.findUnique({
      where: { id: schoolId },
      select: { staffLateEnabled: true, staffLateAfter: true, staffWorkDays: true, timeZone: true, attendanceCheckOutEnabled: true },
    });
  }

  /** Days off between two dates, keyed by date. */
  private static async getDaysOff(schoolId: string, from: string, to: string) {
    const daysOff = await prisma.schoolDayOff.findMany({
      where: { schoolId, date: { gte: toDate(from), lte: toDate(to) } },
    });
    return new Map(daysOff.map((d) => [toDateStr(d.date), d.reason]));
  }

  private static isWorkingDay(settings: StaffAttendanceSettings, daysOff: Map<string, string>, dateStr: string) {
    return settings.staffWorkDays.includes(toDate(dateStr).getUTCDay()) && !daysOff.has(dateStr);
  }

  /** First date the school took staff attendance, or null if it never has. */
  private static async getTrackingStart(schoolId: string) {
    const first = await prisma.staffAttendance.aggregate({ where: { schoolId }, _min: { date: true } });
    return first._min.date ? toDateStr(first._min.date) : null;
  }

  /** The first date a missed working day counts as absent for this staff member. */
  private static countsFrom(member: StaffMember, trackingStart: string | null) {
    if (!trackingStart) return null;
    return member.joinedOn > trackingStart ? member.joinedOn : trackingStart;
  }

  /** What an unrecorded day means for a staff member. */
  private static unrecordedState(isWorkingDay: boolean, dateStr: string, today: string, countsFrom: string | null): DayState {
    if (!isWorkingDay) return "DayOff";
    if (dateStr >= today) return "NotIn";
    return countsFrom && dateStr >= countsFrom ? "Absent" : "NoRecord";
  }

  /**
   * Everyone whose attendance is taken: active teachers, bursars and attendance officers.
   * Staff created before staff numbers existed are given one here so their card can be scanned.
   */
  static async listStaff(schoolId: string, timeZone = "Africa/Lagos"): Promise<StaffMember[]> {
    const [teachers, supportStaff] = await Promise.all([
      prisma.teacher.findMany({
        where: { schoolId, isActive: true, user: { isActive: true } },
        select: { id: true, userId: true, fullName: true, staffNumber: true, profilePictureUrl: true, createdAt: true },
      }),
      prisma.user.findMany({
        where: { schoolId, isActive: true, role: { in: [...SUPPORT_STAFF_ROLES] } },
        select: { id: true, name: true, role: true, staffNumber: true, profilePictureUrl: true, createdAt: true },
      }),
    ]);

    // Numbered one at a time so each takes the next free number
    for (const teacher of teachers.filter((t) => !t.staffNumber)) {
      teacher.staffNumber = (await prisma.teacher.update({
        where: { id: teacher.id },
        data: { staffNumber: await nextStaffNumber(schoolId) },
      })).staffNumber;
    }
    for (const user of supportStaff.filter((u) => !u.staffNumber)) {
      user.staffNumber = (await prisma.user.update({
        where: { id: user.id },
        data: { staffNumber: await nextStaffNumber(schoolId) },
      })).staffNumber;
    }

    const staff: StaffMember[] = [
      ...teachers.map((t) => ({
        userId: t.userId,
        fullName: t.fullName,
        role: "Teacher",
        staffNumber: t.staffNumber || "",
        profilePictureUrl: t.profilePictureUrl || "",
        joinedOn: todayIn(timeZone, t.createdAt),
      })),
      ...supportStaff.map((u) => ({
        userId: u.id,
        fullName: u.name,
        role: u.role,
        staffNumber: u.staffNumber || "",
        profilePictureUrl: u.profilePictureUrl || "",
        joinedOn: todayIn(timeZone, u.createdAt),
      })),
    ];
    return staff.sort((a, b) => a.fullName.localeCompare(b.fullName));
  }

  /** The active staff member holding a staff number, from the teacher or support staff accounts. */
  private static async findByStaffNumber(schoolId: string, staffNumber: string): Promise<Omit<StaffMember, "joinedOn"> | null> {
    const number = { equals: staffNumber.trim(), mode: "insensitive" as const };
    const teacher = await prisma.teacher.findFirst({
      where: { schoolId, staffNumber: number, isActive: true, user: { isActive: true } },
      select: { userId: true, fullName: true, staffNumber: true, profilePictureUrl: true },
    });
    if (teacher) {
      return { userId: teacher.userId, fullName: teacher.fullName, role: "Teacher", staffNumber: teacher.staffNumber || "", profilePictureUrl: teacher.profilePictureUrl || "" };
    }

    const user = await prisma.user.findFirst({
      where: { schoolId, staffNumber: number, isActive: true, role: { in: [...SUPPORT_STAFF_ROLES] } },
      select: { id: true, name: true, role: true, staffNumber: true, profilePictureUrl: true },
    });
    if (user) {
      return { userId: user.id, fullName: user.name, role: user.role, staffNumber: user.staffNumber || "", profilePictureUrl: user.profilePictureUrl || "" };
    }
    return null;
  }

  /**
   * Record a staff ID card scan. Follows the same rules as student scans: with check-out
   * enabled the next scan after check-in checks the staff member out, and `mode` makes the
   * scan do exactly a check-in or a check-out. Check-ins after the school's late time are
   * marked Late when the school enforces it.
   */
  static async recordScan(schoolId: string, scannedByUserId: string, request: any) {
    const settings = await this.getSettings(schoolId);
    if (!settings) return failResponse("School not found.");

    const member = await this.findByStaffNumber(schoolId, request.staffNumber);
    if (!member) return failResponse("No active staff member has this staff number.");

    const parsedDate = toDate(request.date);
    const recordKey = { schoolId_userId_date: { schoolId, userId: member.userId, date: parsedDate } };
    const now = new Date();
    const mode: "checkIn" | "checkOut" | undefined = request.mode;
    const person = { staffName: member.fullName, role: member.role, staffNumber: member.staffNumber };

    const existing = await prisma.staffAttendance.findUnique({
      where: recordKey,
      select: { status: true, checkInAt: true, checkOutAt: true },
    });

    // Check-out: requested explicitly, or the next scan after check-in when the school uses check-out
    if (mode === "checkOut" || (!mode && settings.attendanceCheckOutEnabled && existing?.checkInAt)) {
      if (!existing?.checkInAt) {
        return successResponse({ event: "NotCheckedIn", ...person }, `${member.fullName} hasn't checked in today.`);
      }
      // In automatic mode a card held to the camera is read again within seconds; that is not a check-out
      if (!mode && !existing.checkOutAt && now.getTime() - existing.checkInAt.getTime() < CHECK_OUT_MIN_GAP_MS) {
        return successResponse({ event: "AlreadyCheckedIn", ...person, status: existing.status, checkInAt: existing.checkInAt }, `${member.fullName} is already checked in.`);
      }
      if (existing.checkOutAt) {
        return successResponse({
          event: "AlreadyCheckedOut",
          ...person,
          status: existing.status,
          checkInAt: existing.checkInAt,
          checkOutAt: existing.checkOutAt,
        }, `${member.fullName} has already checked out today.`);
      }

      await prisma.staffAttendance.update({ where: recordKey, data: { checkOutAt: now } });
      return successResponse({ event: "CheckOut", ...person, status: existing.status, time: now }, `${member.fullName} checked out.`);
    }

    // A second check-in keeps the first check-in time and status
    if (existing?.checkInAt) {
      return successResponse({ event: "AlreadyCheckedIn", ...person, status: existing.status, checkInAt: existing.checkInAt }, `${member.fullName} is already checked in.`);
    }

    // First check-in of the day, including over an earlier manual Absent or Excused
    const status = checkInStatus(settings, now);
    const data = { status, checkInAt: now, remarks: "Scanned staff ID card", recordedByUserId: scannedByUserId };
    await prisma.staffAttendance.upsert({
      where: recordKey,
      create: { schoolId, userId: member.userId, date: parsedDate, ...data },
      update: data,
    });

    return successResponse(
      { event: "CheckIn", ...person, status, time: now },
      status === "Late" ? `${member.fullName} checked in late.` : `${member.fullName} checked in.`
    );
  }

  /** The day's register: every staff member with their status and times, plus totals. */
  static async getDailyRegister(schoolId: string, dateStr?: string) {
    const settings = await this.getSettings(schoolId);
    if (!settings) return failResponse("School not found.");

    const today = todayIn(settings.timeZone);
    const date = dateStr || today;
    const [allStaff, records, daysOff, trackingStart] = await Promise.all([
      this.listStaff(schoolId, settings.timeZone),
      prisma.staffAttendance.findMany({ where: { schoolId, date: toDate(date) } }),
      this.getDaysOff(schoolId, date, date),
      this.getTrackingStart(schoolId),
    ]);
    const isWorkingDay = this.isWorkingDay(settings, daysOff, date);
    const recordByUser = new Map(records.map((r) => [r.userId, r]));
    // Staff who joined after this date were not expected that day
    const staff = allStaff.filter((member) => member.joinedOn <= date || recordByUser.has(member.userId));

    const summary = { total: staff.length, present: 0, late: 0, absent: 0, excused: 0, notIn: 0 };
    const rows = staff.map((member) => {
      const record = recordByUser.get(member.userId);
      const state: DayState = record ? record.status : this.unrecordedState(isWorkingDay, date, today, this.countsFrom(member, trackingStart));
      if (state === "Present") summary.present++;
      else if (state === "Late") summary.late++;
      else if (state === "Absent") summary.absent++;
      else if (state === "Excused") summary.excused++;
      else if (state === "NotIn") summary.notIn++;
      return {
        ...member,
        status: state,
        checkInAt: record?.checkInAt ?? null,
        checkOutAt: record?.checkOutAt ?? null,
        remarks: record?.remarks ?? "",
      };
    });

    return successResponse({
      date,
      today,
      isWorkingDay,
      dayOffReason: daysOff.get(date) ?? null,
      checkOutEnabled: settings.attendanceCheckOutEnabled,
      lateEnabled: settings.staffLateEnabled,
      lateAfter: settings.staffLateAfter,
      summary,
      staff: rows,
    }, "Staff attendance retrieved.");
  }

  /** Admin marks or corrects staff statuses for a day. Scanned check-in and check-out times are kept. */
  static async markAttendance(schoolId: string, recordedByUserId: string, request: any) {
    const staff = await this.listStaff(schoolId);
    const staffIds = new Set(staff.map((s) => s.userId));
    const unknown = request.records.find((r: any) => !staffIds.has(r.userId));
    if (unknown) return failResponse("One or more staff members were not found in this school.");

    const date = toDate(request.date);
    await prisma.$transaction(request.records.map((r: any) => {
      const data = { status: r.status, remarks: r.remarks || "", recordedByUserId };
      return prisma.staffAttendance.upsert({
        where: { schoolId_userId_date: { schoolId, userId: r.userId, date } },
        create: { schoolId, userId: r.userId, date, ...data },
        update: data,
      });
    }));

    return successResponse({ date: request.date, updated: request.records.length }, "Staff attendance saved.");
  }

  /** Clear a staff member's record for a day, so it goes back to unrecorded. */
  static async clearAttendance(schoolId: string, userId: string, dateStr: string) {
    await prisma.staffAttendance.deleteMany({ where: { schoolId, userId, date: toDate(dateStr) } });
    return successResponse(true, "Staff attendance cleared.");
  }

  /**
   * One staff member's attendance over a date range, day by day, with totals.
   * Only working days count; past working days with no record count as absent.
   */
  static async getStaffHistory(schoolId: string, userId: string, from?: string, to?: string) {
    const settings = await this.getSettings(schoolId);
    if (!settings) return failResponse("School not found.");

    const member = (await this.listStaff(schoolId, settings.timeZone)).find((s) => s.userId === userId);
    if (!member) return failResponse("Staff member not found.");

    const today = todayIn(settings.timeZone);
    const end = to || today;
    const start = from || toDateStr(new Date(toDate(end).getTime() - 29 * 24 * 60 * 60 * 1000));
    if (start > end) return failResponse("The start date must be on or before the end date.");
    if (eachDate(start, end).length > MAX_RANGE_DAYS) return failResponse(`Choose a range of at most ${MAX_RANGE_DAYS} days.`);

    const [records, daysOff, trackingStart] = await Promise.all([
      prisma.staffAttendance.findMany({
        where: { schoolId, userId, date: { gte: toDate(start), lte: toDate(end) } },
      }),
      this.getDaysOff(schoolId, start, end),
      this.getTrackingStart(schoolId),
    ]);
    const recordByDate = new Map(records.map((r) => [toDateStr(r.date), r]));
    const countsFrom = this.countsFrom(member, trackingStart);

    const totals = { workingDays: 0, present: 0, late: 0, absent: 0, excused: 0 };
    const days = eachDate(start, end).reverse().map((date) => {
      const record = recordByDate.get(date);
      const isWorkingDay = this.isWorkingDay(settings, daysOff, date);
      const state: DayState = record ? record.status : this.unrecordedState(isWorkingDay, date, today, countsFrom);
      // Days still ahead, today before check-in, and days before attendance was taken are not counted
      if (isWorkingDay && state !== "NotIn" && state !== "NoRecord") {
        totals.workingDays++;
        if (state === "Present") totals.present++;
        else if (state === "Late") totals.late++;
        else if (state === "Absent") totals.absent++;
        else if (state === "Excused") totals.excused++;
      }
      return {
        date,
        isWorkingDay,
        dayOffReason: daysOff.get(date) ?? null,
        status: state,
        checkInAt: record?.checkInAt ?? null,
        checkOutAt: record?.checkOutAt ?? null,
        remarks: record?.remarks ?? "",
      };
    });

    const attended = totals.present + totals.late;
    const expected = totals.workingDays - totals.excused;
    return successResponse({
      staff: member,
      from: start,
      to: end,
      totals: { ...totals, attendanceRate: expected > 0 ? Math.round((attended / expected) * 100) : null },
      days,
    }, "Staff attendance history retrieved.");
  }

  static async listDaysOff(schoolId: string, from?: string, to?: string) {
    const daysOff = await prisma.schoolDayOff.findMany({
      where: {
        schoolId,
        ...(from || to ? { date: { ...(from ? { gte: toDate(from) } : {}), ...(to ? { lte: toDate(to) } : {}) } } : {}),
      },
      orderBy: { date: "asc" },
    });
    return successResponse(daysOff.map((d) => ({ id: d.id, date: toDateStr(d.date), reason: d.reason })), "Days off retrieved.");
  }

  static async addDayOff(schoolId: string, request: any) {
    const date = toDate(request.date);
    const existing = await prisma.schoolDayOff.findUnique({ where: { schoolId_date: { schoolId, date } } });
    if (existing) return failResponse("That date is already a day off.");

    const dayOff = await prisma.schoolDayOff.create({
      data: { schoolId, date, reason: request.reason || "" },
    });
    return successResponse({ id: dayOff.id, date: toDateStr(dayOff.date), reason: dayOff.reason }, "Day off added.");
  }

  static async removeDayOff(schoolId: string, id: string) {
    const dayOff = await prisma.schoolDayOff.findFirst({ where: { id, schoolId } });
    if (!dayOff) return failResponse("Day off not found.");

    await prisma.schoolDayOff.delete({ where: { id } });
    return successResponse(true, "Day off removed.");
  }
}
