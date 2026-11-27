import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../config/db";
import { StaffAttendanceService, checkInStatus, clockTimeIn, todayIn } from "../services/staff-attendance.service";

const SCHOOL_ID = "00000000-0000-0000-0000-000000000001";
const SCANNER_ID = "00000000-0000-0000-0000-0000000000ff";
const TEACHER_USER_ID = "00000000-0000-0000-0000-00000000000a";
const BURSAR_USER_ID = "00000000-0000-0000-0000-00000000000b";

const JOINED = new Date("2026-01-05T08:00:00.000Z");
const teacher = { id: "t1", userId: TEACHER_USER_ID, fullName: "Mrs Okafor", staffNumber: "STF-0001", profilePictureUrl: "", createdAt: JOINED };
const bursar = { id: BURSAR_USER_ID, name: "Mr Bello", role: "Bursar", staffNumber: "STF-0002", profilePictureUrl: "", createdAt: JOINED };

/**
 * Stub the Prisma delegates the staff attendance service uses, with an in-memory
 * attendance table keyed by user and date. Restores everything after the callback runs.
 */
async function withStaffStubs(
  options: {
    records?: Array<{ userId: string; date: string; status: string; checkInAt?: Date; checkOutAt?: Date }>;
    daysOff?: Array<{ date: string; reason: string }>;
    checkOutEnabled?: boolean;
    lateEnabled?: boolean;
    lateAfter?: string;
    workDays?: number[];
    teacherCreatedAt?: Date;
  },
  run: (records: Map<string, any>) => Promise<void>
) {
  const originals = {
    schoolFindUnique: (prisma.school as any).findUnique,
    teacherFindMany: (prisma.teacher as any).findMany,
    teacherFindFirst: (prisma.teacher as any).findFirst,
    userFindMany: (prisma.user as any).findMany,
    userFindFirst: (prisma.user as any).findFirst,
    staffFindUnique: (prisma.staffAttendance as any).findUnique,
    staffFindMany: (prisma.staffAttendance as any).findMany,
    staffUpsert: (prisma.staffAttendance as any).upsert,
    staffUpdate: (prisma.staffAttendance as any).update,
    staffAggregate: (prisma.staffAttendance as any).aggregate,
    dayOffFindMany: (prisma.schoolDayOff as any).findMany,
  };
  const key = (userId: string, date: Date | string) => `${userId}|${typeof date === "string" ? date : date.toISOString().split("T")[0]}`;
  const records = new Map<string, any>();
  for (const r of options.records || []) {
    records.set(key(r.userId, r.date), { ...r, date: new Date(`${r.date}T00:00:00.000Z`) });
  }

  try {
    (prisma.school as any).findUnique = async () => ({
      staffLateEnabled: options.lateEnabled ?? false,
      staffLateAfter: options.lateAfter ?? "08:00",
      staffWorkDays: options.workDays ?? [1, 2, 3, 4, 5],
      timeZone: "Africa/Lagos",
      attendanceCheckOutEnabled: options.checkOutEnabled ?? false,
    });
    (prisma.teacher as any).findMany = async () => [{ ...teacher, createdAt: options.teacherCreatedAt ?? teacher.createdAt }];
    (prisma.teacher as any).findFirst = async (args: any) =>
      args.where.staffNumber.equals.toUpperCase() === teacher.staffNumber ? teacher : null;
    (prisma.user as any).findMany = async () => [{ ...bursar }];
    (prisma.user as any).findFirst = async (args: any) =>
      args.where.staffNumber.equals.toUpperCase() === bursar.staffNumber ? bursar : null;
    (prisma.staffAttendance as any).findUnique = async (args: any) => {
      const { userId, date } = args.where.schoolId_userId_date;
      return records.get(key(userId, date)) || null;
    };
    (prisma.staffAttendance as any).findMany = async (args: any) =>
      [...records.values()].filter((r) => !args.where.userId || r.userId === args.where.userId);
    (prisma.staffAttendance as any).upsert = async (args: any) => {
      const { userId, date } = args.where.schoolId_userId_date;
      const existing = records.get(key(userId, date));
      const record = existing ? { ...existing, ...args.update } : args.create;
      records.set(key(userId, date), record);
      return record;
    };
    (prisma.staffAttendance as any).update = async (args: any) => {
      const { userId, date } = args.where.schoolId_userId_date;
      const record = { ...records.get(key(userId, date)), ...args.data };
      records.set(key(userId, date), record);
      return record;
    };
    // First date the school took staff attendance
    (prisma.staffAttendance as any).aggregate = async () => {
      const dates = [...records.values()].map((r) => r.date.getTime());
      return { _min: { date: dates.length ? new Date(Math.min(...dates)) : null } };
    };
    (prisma.schoolDayOff as any).findMany = async () =>
      (options.daysOff || []).map((d) => ({ ...d, date: new Date(`${d.date}T00:00:00.000Z`) }));

    await run(records);
  } finally {
    (prisma.school as any).findUnique = originals.schoolFindUnique;
    (prisma.teacher as any).findMany = originals.teacherFindMany;
    (prisma.teacher as any).findFirst = originals.teacherFindFirst;
    (prisma.user as any).findMany = originals.userFindMany;
    (prisma.user as any).findFirst = originals.userFindFirst;
    (prisma.staffAttendance as any).findUnique = originals.staffFindUnique;
    (prisma.staffAttendance as any).findMany = originals.staffFindMany;
    (prisma.staffAttendance as any).upsert = originals.staffUpsert;
    (prisma.staffAttendance as any).update = originals.staffUpdate;
    (prisma.staffAttendance as any).aggregate = originals.staffAggregate;
    (prisma.schoolDayOff as any).findMany = originals.dayOffFindMany;
  }
}

test("check-in times are read in the school's time zone", () => {
  // 07:30 UTC is 08:30 in Lagos
  const at = new Date("2026-11-27T07:30:00.000Z");
  assert.equal(clockTimeIn("Africa/Lagos", at), "08:30");
  assert.equal(todayIn("Africa/Lagos", new Date("2026-11-27T23:30:00.000Z")), "2026-11-28");
});

test("the late rule is off by default and only applies after the late time when on", () => {
  const at = new Date("2026-11-27T07:30:00.000Z"); // 08:30 in Lagos
  assert.equal(checkInStatus({ staffLateEnabled: false, staffLateAfter: "08:00", timeZone: "Africa/Lagos" }, at), "Present");
  assert.equal(checkInStatus({ staffLateEnabled: true, staffLateAfter: "08:00", timeZone: "Africa/Lagos" }, at), "Late");
  assert.equal(checkInStatus({ staffLateEnabled: true, staffLateAfter: "08:30", timeZone: "Africa/Lagos" }, at), "Present");
});

test("scanning a bursar's staff card checks them in", async () => {
  await withStaffStubs({}, async (records) => {
    const result: any = await StaffAttendanceService.recordScan(SCHOOL_ID, SCANNER_ID, { staffNumber: "stf-0002", date: "2026-11-27" });

    assert.equal(result.success, true);
    assert.equal(result.data.event, "CheckIn");
    assert.equal(result.data.role, "Bursar");
    const record = records.get(`${BURSAR_USER_ID}|2026-11-27`);
    assert.equal(record.status, "Present");
    assert.ok(record.checkInAt instanceof Date);
    assert.equal(record.recordedByUserId, SCANNER_ID);
  });
});

test("an unknown staff number is rejected", async () => {
  await withStaffStubs({}, async () => {
    const result = await StaffAttendanceService.recordScan(SCHOOL_ID, SCANNER_ID, { staffNumber: "STF-9999", date: "2026-11-27" });
    assert.equal(result.success, false);
  });
});

test("with check-out off, a second scan never checks a teacher out", async () => {
  const checkInAt = new Date(Date.now() - 60 * 60 * 1000);
  await withStaffStubs({
    records: [{ userId: TEACHER_USER_ID, date: "2026-11-27", status: "Present", checkInAt }],
  }, async (records) => {
    const result: any = await StaffAttendanceService.recordScan(SCHOOL_ID, SCANNER_ID, { staffNumber: "STF-0001", date: "2026-11-27" });

    assert.equal(result.data.event, "AlreadyCheckedIn");
    assert.equal(records.get(`${TEACHER_USER_ID}|2026-11-27`).checkOutAt, undefined);
  });
});

test("with check-out on, the next scan checks out, but not a duplicate read seconds later", async () => {
  await withStaffStubs({
    checkOutEnabled: true,
    records: [{ userId: TEACHER_USER_ID, date: "2026-11-27", status: "Present", checkInAt: new Date(Date.now() - 10 * 1000) }],
  }, async () => {
    const result: any = await StaffAttendanceService.recordScan(SCHOOL_ID, SCANNER_ID, { staffNumber: "STF-0001", date: "2026-11-27" });
    assert.equal(result.data.event, "AlreadyCheckedIn");
  });

  await withStaffStubs({
    checkOutEnabled: true,
    records: [{ userId: TEACHER_USER_ID, date: "2026-11-27", status: "Late", checkInAt: new Date(Date.now() - 60 * 60 * 1000) }],
  }, async (records) => {
    const result: any = await StaffAttendanceService.recordScan(SCHOOL_ID, SCANNER_ID, { staffNumber: "STF-0001", date: "2026-11-27" });
    assert.equal(result.data.event, "CheckOut");
    const record = records.get(`${TEACHER_USER_ID}|2026-11-27`);
    assert.ok(record.checkOutAt instanceof Date);
    // Checking out keeps the status from check-in
    assert.equal(record.status, "Late");
  });
});

test("an explicit check-out before check-in is refused", async () => {
  await withStaffStubs({}, async (records) => {
    const result: any = await StaffAttendanceService.recordScan(SCHOOL_ID, SCANNER_ID, { staffNumber: "STF-0001", date: "2026-11-27", mode: "checkOut" });
    assert.equal(result.data.event, "NotCheckedIn");
    assert.equal(records.size, 0);
  });
});

test("scanning in over a manual Absent replaces it with a check-in", async () => {
  await withStaffStubs({
    records: [{ userId: TEACHER_USER_ID, date: "2026-11-27", status: "Absent" }],
  }, async (records) => {
    const result: any = await StaffAttendanceService.recordScan(SCHOOL_ID, SCANNER_ID, { staffNumber: "STF-0001", date: "2026-11-27" });
    assert.equal(result.data.event, "CheckIn");
    assert.equal(records.get(`${TEACHER_USER_ID}|2026-11-27`).status, "Present");
  });
});

test("history counts only working days, and unrecorded past working days as absent", async () => {
  // Mon 16 Nov to Sun 22 Nov 2026, with Wednesday a holiday
  await withStaffStubs({
    daysOff: [{ date: "2026-11-18", reason: "Public holiday" }],
    records: [
      { userId: TEACHER_USER_ID, date: "2026-11-16", status: "Present" },
      { userId: TEACHER_USER_ID, date: "2026-11-17", status: "Late" },
      { userId: TEACHER_USER_ID, date: "2026-11-19", status: "Excused" },
      // Scanned in on a Saturday: kept, but not counted
      { userId: TEACHER_USER_ID, date: "2026-11-21", status: "Present" },
    ],
  }, async () => {
    const result: any = await StaffAttendanceService.getStaffHistory(SCHOOL_ID, TEACHER_USER_ID, "2026-11-16", "2026-11-22");

    assert.equal(result.success, true);
    // Mon, Tue, Thu, Fri; Wednesday is a day off and the weekend is not a working day
    assert.deepEqual(result.data.totals, { workingDays: 4, present: 1, late: 1, absent: 1, excused: 1, attendanceRate: 67 });
    const byDate = Object.fromEntries(result.data.days.map((d: any) => [d.date, d]));
    assert.equal(byDate["2026-11-18"].status, "DayOff");
    assert.equal(byDate["2026-11-18"].dayOffReason, "Public holiday");
    assert.equal(byDate["2026-11-20"].status, "Absent");
    assert.equal(byDate["2026-11-21"].status, "Present");
    assert.equal(byDate["2026-11-22"].status, "DayOff");
  });
});

test("days before a staff member joined, or before the school took staff attendance, are not counted as absent", async () => {
  // The school's first staff record is Wed 18 Nov; the teacher joined on Thu 19 Nov
  await withStaffStubs({
    teacherCreatedAt: new Date("2026-11-19T09:00:00.000Z"),
    records: [
      { userId: BURSAR_USER_ID, date: "2026-11-18", status: "Present" },
      { userId: TEACHER_USER_ID, date: "2026-11-19", status: "Present" },
    ],
  }, async () => {
    const result: any = await StaffAttendanceService.getStaffHistory(SCHOOL_ID, TEACHER_USER_ID, "2026-11-16", "2026-11-20");
    const byDate = Object.fromEntries(result.data.days.map((d: any) => [d.date, d.status]));

    assert.equal(byDate["2026-11-16"], "NoRecord");
    assert.equal(byDate["2026-11-18"], "NoRecord");
    assert.equal(byDate["2026-11-19"], "Present");
    assert.equal(byDate["2026-11-20"], "Absent");
    assert.deepEqual(result.data.totals, { workingDays: 2, present: 1, late: 0, absent: 1, excused: 0, attendanceRate: 50 });
  });
});

test("before the school takes any staff attendance, no past day counts as absent", async () => {
  await withStaffStubs({}, async () => {
    const result: any = await StaffAttendanceService.getStaffHistory(SCHOOL_ID, TEACHER_USER_ID, "2026-11-16", "2026-11-20");
    assert.ok(result.data.days.every((d: any) => d.status === "NoRecord"));
    assert.equal(result.data.totals.absent, 0);
    assert.equal(result.data.totals.attendanceRate, null);
  });
});
