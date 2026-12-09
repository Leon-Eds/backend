import test from "node:test";
import assert from "node:assert/strict";
import { decideSend, describe, plainTag, Person } from "../services/messaging.service";
import { startConversationSchema, updateMessagingSettingsSchema } from "../validations/messaging.validation";

const JSS2A = "c1111111-1111-4111-8111-111111111111";
const JSS3B = "c2222222-2222-4222-8222-222222222222";

const admin: Person = { id: "u-admin", name: "Mrs Admin", role: "SchoolAdmin", avatarUrl: "", active: true };
const admin2: Person = { ...admin, id: "u-admin2" };
const bursar: Person = { id: "u-bursar", name: "Bursar", role: "Bursar", avatarUrl: "", active: true };
const officer: Person = { id: "u-officer", name: "Gate", role: "AttendanceOfficer", avatarUrl: "", active: true };
// Teaches English to JSS 2A and is its form teacher
const formTeacher: Person = {
  id: "u-ft",
  name: "Mr Okafor",
  role: "Teacher",
  avatarUrl: "",
  active: true,
  teacher: { id: "t-ft", assignments: [{ classId: JSS2A, subject: "English" }, { classId: JSS3B, subject: "Literature" }], formClasses: [{ id: JSS2A, label: "JSS 2A" }] },
};
// Teaches Maths to JSS 2A only
const mathsTeacher: Person = {
  id: "u-maths",
  name: "Mrs Bello",
  role: "Teacher",
  avatarUrl: "",
  active: true,
  teacher: { id: "t-maths", assignments: [{ classId: JSS2A, subject: "Mathematics" }], formClasses: [] },
};
// Teaches JSS 3B only
const otherTeacher: Person = {
  id: "u-other",
  name: "Mr Musa",
  role: "Teacher",
  avatarUrl: "",
  active: true,
  teacher: { id: "t-other", assignments: [{ classId: JSS3B, subject: "Physics" }], formClasses: [] },
};
const student: Person = {
  id: "u-student",
  name: "Ada",
  role: "Student",
  avatarUrl: "",
  active: true,
  student: { classId: JSS2A, classLabel: "JSS 2A", formTeacherId: "t-ft" },
};
const student2: Person = { ...student, id: "u-student2" };

const start = { otherHasWritten: false, studentRepliesToAdmin: false };
const reply = { otherHasWritten: true, studentRepliesToAdmin: false };
const ok = (d: ReturnType<typeof decideSend>) => d.ok;
const reason = (d: ReturnType<typeof decideSend>) => (d.ok ? "ok" : d.reason);

test("school admins can start a conversation with anyone in the school", () => {
  for (const p of [admin2, bursar, officer, formTeacher, mathsTeacher, student]) assert.ok(ok(decideSend(admin, p, start)), p.name);
});

test("teachers start conversations only with students they teach, and only reply to admins", () => {
  assert.ok(ok(decideSend(formTeacher, student, start))); // form teacher
  assert.ok(ok(decideSend(mathsTeacher, student, start))); // subject teacher
  assert.equal(reason(decideSend(otherTeacher, student, start)), "not_allowed"); // no connection
  assert.equal(reason(decideSend(formTeacher, admin, start)), "not_allowed");
  assert.ok(ok(decideSend(formTeacher, admin, reply)));
  assert.equal(reason(decideSend(formTeacher, mathsTeacher, start)), "not_allowed");
  assert.equal(reason(decideSend(formTeacher, mathsTeacher, reply)), "not_allowed");
  assert.equal(reason(decideSend(formTeacher, bursar, reply)), "not_allowed");
});

test("a teacher who stops teaching a student can no longer write in their conversation", () => {
  const moved: Person = { ...student, student: { classId: JSS3B, classLabel: "JSS 3B", formTeacherId: null } };
  assert.equal(reason(decideSend(mathsTeacher, moved, reply)), "link_ended");
  assert.equal(reason(decideSend(moved, mathsTeacher, reply)), "link_ended");
});

test("bursars can message any student and only reply to admins", () => {
  assert.ok(ok(decideSend(bursar, student, start)));
  assert.equal(reason(decideSend(bursar, admin, start)), "not_allowed");
  assert.ok(ok(decideSend(bursar, admin, reply)));
  assert.equal(reason(decideSend(bursar, formTeacher, reply)), "not_allowed");
});

test("attendance officers only reply to admins", () => {
  assert.equal(reason(decideSend(officer, admin, start)), "not_allowed");
  assert.ok(ok(decideSend(officer, admin, reply)));
  assert.equal(reason(decideSend(officer, student, start)), "not_allowed");
});

test("students start only with their form teacher and reply to those who wrote first", () => {
  assert.ok(ok(decideSend(student, formTeacher, start)));
  assert.equal(reason(decideSend(student, mathsTeacher, start)), "not_allowed");
  assert.ok(ok(decideSend(student, mathsTeacher, reply)));
  assert.equal(reason(decideSend(student, otherTeacher, reply)), "link_ended");
  assert.equal(reason(decideSend(student, bursar, start)), "not_allowed");
  assert.ok(ok(decideSend(student, bursar, reply)));
  assert.equal(reason(decideSend(student, officer, reply)), "not_allowed");
  assert.equal(reason(decideSend(student, student2, reply)), "not_allowed");
});

test("students reply to admins only when the school allows it", () => {
  assert.equal(reason(decideSend(student, admin, start)), "not_allowed");
  assert.equal(reason(decideSend(student, admin, reply)), "replies_off");
  assert.ok(ok(decideSend(student, admin, { otherHasWritten: true, studentRepliesToAdmin: true })));
  assert.equal(reason(decideSend(student, admin, { otherHasWritten: false, studentRepliesToAdmin: true })), "not_allowed");
});

test("nobody messages deactivated accounts or themselves", () => {
  assert.equal(reason(decideSend(admin, { ...student, active: false }, start)), "inactive");
  assert.equal(reason(decideSend(admin, admin, start)), "not_allowed");
});

test("tags describe how the other person is connected to the viewer", () => {
  assert.equal(plainTag(describe(student, formTeacher)), "English Teacher, Form Teacher");
  assert.equal(plainTag(describe(student, mathsTeacher)), "Mathematics Teacher");
  assert.equal(plainTag(describe(admin, formTeacher)), "English Teacher, Literature Teacher, Form Teacher (JSS 2A)");
  assert.equal(plainTag(describe(student, admin)), "School admin");
  assert.equal(plainTag(describe(student, bursar)), "Bursar");
  assert.equal(plainTag(describe(admin, officer)), "Attendance officer");
  assert.deepEqual(describe(formTeacher, student), { role: "Student", className: "JSS 2A", yourFormClass: true });
  assert.deepEqual(describe(mathsTeacher, student), { role: "Student", className: "JSS 2A", yourFormClass: false });
  assert.equal(plainTag(describe(bursar, student)), "Student, JSS 2A");
});

test("message requests are validated", () => {
  const id = "a1111111-1111-4111-8111-111111111111";
  assert.equal(startConversationSchema.safeParse({ recipientId: id, body: "Hello" }).success, true);
  assert.equal(startConversationSchema.safeParse({ recipientId: id, body: "   " }).success, false);
  assert.equal(startConversationSchema.safeParse({ recipientId: id, body: "x".repeat(2001) }).success, false);
  assert.equal(startConversationSchema.safeParse({ recipientId: "nope", body: "Hi" }).success, false);
  assert.equal(updateMessagingSettingsSchema.safeParse({}).success, false);
  assert.equal(updateMessagingSettingsSchema.safeParse({ parentEmails: true }).success, true);
});
