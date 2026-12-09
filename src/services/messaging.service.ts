import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "../config/db";
import { successResponse, failResponse } from "../utils/response";
import { emailService } from "../utils/email";
import { resolveFrontendUrl } from "../utils/frontend-url";

export const MESSAGE_MAX_LENGTH = 2000;
const PAGE_SIZE = 50;
const CONTACT_LIMIT = 50;

/** Roles that take part in messaging. Super admins don't belong to a school. */
const MESSAGING_ROLES: UserRole[] = ["SchoolAdmin", "Teacher", "Bursar", "AttendanceOfficer", "Student"];

/**
 * Everything the rules and tags need to know about one person: their role and,
 * for teachers and students, which classes connect them.
 */
export interface Person {
  id: string;
  name: string;
  role: UserRole;
  avatarUrl: string;
  active: boolean;
  teacher?: {
    id: string;
    /** Subjects taught, with the class each is taught in */
    assignments: { classId: string; subject: string }[];
    formClasses: { id: string; label: string }[];
  };
  student?: {
    classId: string | null;
    classLabel: string | null;
    formTeacherId: string | null;
  };
}

/**
 * Why someone can't send: not_allowed (the rules never allow it), replies_off (the school turned
 * off student replies to admins), link_ended (the teacher no longer teaches the student), inactive
 * (the other account is deactivated or the student has left).
 */
export type BlockedReason = "not_allowed" | "replies_off" | "link_ended" | "inactive";
export type SendDecision = { ok: true } | { ok: false; reason: BlockedReason };

/** The other person's relationship to the viewer, as data the app turns into words in each language. */
export interface RelationshipTag {
  role: UserRole;
  /** Teachers: subjects they teach (in the viewer's class when the viewer is a student) */
  subjects?: string[];
  /** Teachers, seen by a student: they are this student's form teacher */
  formTeacher?: boolean;
  /** Teachers, seen by an admin: the classes they are form teacher of */
  formClasses?: string[];
  /** Students: their class */
  className?: string | null;
  /** Students, seen by a teacher: this is the teacher's form class */
  yourFormClass?: boolean;
}

/** Does this teacher currently teach this student, as a subject teacher or as form teacher? */
export function teaches(teacher: Person, student: Person): boolean {
  const classId = student.student?.classId;
  if (!teacher.teacher || !classId) return false;
  return (
    teacher.teacher.formClasses.some((c) => c.id === classId) || teacher.teacher.assignments.some((a) => a.classId === classId)
  );
}

export function isFormTeacherOf(teacher: Person, student: Person): boolean {
  return !!teacher.teacher && !!student.student?.formTeacherId && student.student.formTeacherId === teacher.teacher.id;
}

/**
 * The messaging rules. `otherHasWritten` is true when the recipient has already sent a message in
 * this pair's conversation: that is what lets someone who can't start a conversation reply.
 */
export function decideSend(
  sender: Person,
  recipient: Person,
  opts: { otherHasWritten: boolean; studentRepliesToAdmin: boolean }
): SendDecision {
  const no = (reason: BlockedReason): SendDecision => ({ ok: false, reason });
  if (sender.id === recipient.id) return no("not_allowed");
  if (!MESSAGING_ROLES.includes(sender.role) || !MESSAGING_ROLES.includes(recipient.role)) return no("not_allowed");
  if (!recipient.active || !sender.active) return no("inactive");

  const r = recipient.role;
  switch (sender.role) {
    case "SchoolAdmin":
      return { ok: true };

    case "Teacher":
      if (r === "SchoolAdmin") return opts.otherHasWritten ? { ok: true } : no("not_allowed");
      if (r === "Student") return teaches(sender, recipient) ? { ok: true } : no(opts.otherHasWritten ? "link_ended" : "not_allowed");
      return no("not_allowed");

    case "Bursar":
      if (r === "SchoolAdmin") return opts.otherHasWritten ? { ok: true } : no("not_allowed");
      if (r === "Student") return { ok: true };
      return no("not_allowed");

    case "AttendanceOfficer":
      if (r === "SchoolAdmin") return opts.otherHasWritten ? { ok: true } : no("not_allowed");
      return no("not_allowed");

    case "Student":
      if (r === "Teacher") {
        if (isFormTeacherOf(recipient, sender)) return { ok: true };
        if (!opts.otherHasWritten) return no("not_allowed");
        return teaches(recipient, sender) ? { ok: true } : no("link_ended");
      }
      if (r === "Bursar") return opts.otherHasWritten ? { ok: true } : no("not_allowed");
      if (r === "SchoolAdmin") {
        if (!opts.otherHasWritten) return no("not_allowed");
        return opts.studentRepliesToAdmin ? { ok: true } : no("replies_off");
      }
      return no("not_allowed");

    default:
      return no("not_allowed");
  }
}

const uniq = (values: string[]) => [...new Set(values)];

/** How `other` is described to `viewer`. */
export function describe(viewer: Person, other: Person): RelationshipTag {
  if (other.role === "Teacher") {
    const t = other.teacher;
    if (viewer.role === "Student") {
      const classId = viewer.student?.classId;
      return {
        role: "Teacher",
        subjects: uniq((t?.assignments || []).filter((a) => a.classId === classId).map((a) => a.subject)),
        formTeacher: isFormTeacherOf(other, viewer),
      };
    }
    if (viewer.role === "SchoolAdmin") {
      return {
        role: "Teacher",
        subjects: uniq((t?.assignments || []).map((a) => a.subject)),
        formClasses: (t?.formClasses || []).map((c) => c.label),
      };
    }
    return { role: "Teacher" };
  }
  if (other.role === "Student") {
    return {
      role: "Student",
      className: other.student?.classLabel ?? null,
      ...(viewer.role === "Teacher" && other.student?.classId
        ? { yourFormClass: !!viewer.teacher?.formClasses.some((c) => c.id === other.student!.classId) }
        : {}),
    };
  }
  return { role: other.role };
}

const classLabel = (c: { name: string; arm: string } | null | undefined, studentArm?: string | null) =>
  c ? `${c.name} ${c.arm || studentArm || ""}`.trim() : null;

/** Load everyone named, with the class links the rules and tags need. Only people in this school. */
export async function loadPeople(schoolId: string, userIds: string[]): Promise<Map<string, Person>> {
  const ids = uniq(userIds);
  if (ids.length === 0) return new Map();
  const users = await prisma.user.findMany({
    where: { id: { in: ids }, schoolId },
    select: {
      id: true,
      name: true,
      role: true,
      isActive: true,
      profilePictureUrl: true,
      teachers: {
        where: { schoolId },
        take: 1,
        select: {
          id: true,
          fullName: true,
          isActive: true,
          profilePictureUrl: true,
          subjectAssignments: { select: { classId: true, subject: { select: { name: true } } } },
          formClasses: { select: { id: true, name: true, arm: true } },
        },
      },
      students: {
        where: { schoolId },
        take: 1,
        select: {
          fullName: true,
          status: true,
          arm: true,
          profilePictureUrl: true,
          classId: true,
          class: { select: { name: true, arm: true, formTeacherId: true } },
        },
      },
    },
  });

  const people = new Map<string, Person>();
  for (const u of users) {
    const t = u.teachers[0];
    const s = u.students[0];
    const person: Person = {
      id: u.id,
      name: (u.role === "Teacher" ? t?.fullName : u.role === "Student" ? s?.fullName : null) || u.name,
      role: u.role,
      avatarUrl: (u.role === "Teacher" ? t?.profilePictureUrl : u.role === "Student" ? s?.profilePictureUrl : null) || u.profilePictureUrl || "",
      active: u.isActive && (u.role !== "Teacher" || t?.isActive !== false) && (u.role !== "Student" || s?.status === "Active"),
    };
    if (u.role === "Teacher" && t) {
      person.teacher = {
        id: t.id,
        assignments: t.subjectAssignments.map((a) => ({ classId: a.classId, subject: a.subject.name })),
        formClasses: t.formClasses.map((c) => ({ id: c.id, label: classLabel(c)! })),
      };
    }
    if (u.role === "Student") {
      person.student = {
        classId: s?.classId ?? null,
        classLabel: classLabel(s?.class, s?.arm),
        formTeacherId: s?.class?.formTeacherId ?? null,
      };
    }
    people.set(u.id, person);
  }
  return people;
}

/** Conversation pairs are stored with the smaller user ID first. */
function pair(a: string, b: string) {
  return a < b ? { userAId: a, userBId: b } : { userAId: b, userBId: a };
}

type ConversationRow = Prisma.ConversationGetPayload<{}>;

function side(c: ConversationRow, userId: string) {
  const isA = c.userAId === userId;
  return { otherId: isA ? c.userBId : c.userAId, readAt: isA ? c.userAReadAt : c.userBReadAt };
}

function personView(viewer: Person, other: Person | undefined, otherId: string) {
  if (!other) return { id: otherId, name: "", avatarUrl: "", tag: null as RelationshipTag | null }; // the app shows "Former member"
  return { id: other.id, name: other.name, avatarUrl: other.avatarUrl, tag: describe(viewer, other) };
}

const mapMessage = (m: { id: string; senderId: string; body: string; createdAt: Date }) => ({
  id: m.id,
  senderId: m.senderId,
  body: m.body,
  createdAt: m.createdAt,
});

export class MessagingService {
  private static async me(schoolId: string, userId: string) {
    const people = await loadPeople(schoolId, [userId]);
    return people.get(userId) ?? null;
  }

  private static async schoolSettings(schoolId: string) {
    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { name: true, messagingStudentRepliesToAdmin: true, messagingParentEmails: true },
    });
    return {
      name: school?.name || "",
      studentRepliesToAdmin: school?.messagingStudentRepliesToAdmin ?? false,
      parentEmails: school?.messagingParentEmails ?? false,
    };
  }

  private static async hasWritten(conversationId: string | undefined, userId: string) {
    if (!conversationId) return false;
    return (await prisma.message.count({ where: { conversationId, senderId: userId }, take: 1 })) > 0;
  }

  /** The signed-in user's conversations, most recent first. */
  static async listConversations(schoolId: string, userId: string) {
    const me = await this.me(schoolId, userId);
    if (!me) return failResponse("User not found.");

    const conversations = await prisma.conversation.findMany({
      where: { schoolId, OR: [{ userAId: userId }, { userBId: userId }] },
      orderBy: { lastMessageAt: "desc" },
      take: 200,
      include: { messages: { orderBy: { createdAt: "desc" }, take: 1 } },
    });

    const others = conversations.map((c) => side(c, userId).otherId);
    const [people, unreadRows] = await Promise.all([
      loadPeople(schoolId, others),
      conversations.length
        ? prisma.message.groupBy({
            by: ["conversationId"],
            where: {
              senderId: { not: userId },
              OR: conversations.map((c) => {
                const readAt = side(c, userId).readAt;
                return readAt ? { conversationId: c.id, createdAt: { gt: readAt } } : { conversationId: c.id };
              }),
            },
            _count: { _all: true },
          })
        : Promise.resolve([] as { conversationId: string; _count: { _all: number } }[]),
    ]);
    const unread = new Map(unreadRows.map((r) => [r.conversationId, r._count._all]));

    return successResponse(
      conversations.map((c) => {
        const { otherId } = side(c, userId);
        const last = c.messages[0];
        return {
          id: c.id,
          other: personView(me, people.get(otherId), otherId),
          lastMessage: last ? mapMessage(last) : null,
          lastMessageAt: c.lastMessageAt,
          unread: unread.get(c.id) ?? 0,
        };
      }),
      "Conversations retrieved."
    );
  }

  /** How many conversations have messages the user hasn't read: the sidebar badge. */
  static async unreadCount(schoolId: string, userId: string) {
    const count = await prisma.conversation.count({
      where: {
        schoolId,
        lastSenderId: { not: userId },
        OR: [
          { userAId: userId, OR: [{ userAReadAt: null }, { userAReadAt: { lt: prisma.conversation.fields.lastMessageAt } }] },
          { userBId: userId, OR: [{ userBReadAt: null }, { userBReadAt: { lt: prisma.conversation.fields.lastMessageAt } }] },
        ],
      },
    });
    return successResponse({ count }, "Unread count retrieved.");
  }

  /** People the user may start a conversation with, filtered by name. */
  static async contacts(schoolId: string, userId: string, query: string) {
    const me = await this.me(schoolId, userId);
    if (!me) return failResponse("User not found.");
    const q = query.trim();
    const nameFilter = q ? { contains: q, mode: "insensitive" as const } : undefined;

    let candidateIds: string[] = [];
    switch (me.role) {
      case "SchoolAdmin": {
        const users = await prisma.user.findMany({
          where: {
            schoolId,
            isActive: true,
            id: { not: userId },
            role: { in: MESSAGING_ROLES },
            ...(nameFilter
              ? {
                  OR: [
                    { name: nameFilter },
                    { teachers: { some: { fullName: nameFilter } } },
                    { students: { some: { fullName: nameFilter } } },
                  ],
                }
              : {}),
          },
          orderBy: { name: "asc" },
          take: CONTACT_LIMIT * 2,
          select: { id: true },
        });
        candidateIds = users.map((u) => u.id);
        break;
      }
      case "Teacher": {
        const classIds = uniq([
          ...(me.teacher?.assignments.map((a) => a.classId) || []),
          ...(me.teacher?.formClasses.map((c) => c.id) || []),
        ]);
        if (classIds.length === 0) break;
        const students = await prisma.student.findMany({
          where: { schoolId, status: "Active", classId: { in: classIds }, userId: { not: null }, ...(nameFilter ? { fullName: nameFilter } : {}) },
          orderBy: { fullName: "asc" },
          take: CONTACT_LIMIT * 2,
          select: { userId: true },
        });
        candidateIds = students.map((s) => s.userId!);
        break;
      }
      case "Bursar": {
        const students = await prisma.student.findMany({
          where: { schoolId, status: "Active", userId: { not: null }, ...(nameFilter ? { fullName: nameFilter } : {}) },
          orderBy: { fullName: "asc" },
          take: CONTACT_LIMIT * 2,
          select: { userId: true },
        });
        candidateIds = students.map((s) => s.userId!);
        break;
      }
      case "Student": {
        if (!me.student?.formTeacherId) break;
        const teacher = await prisma.teacher.findFirst({
          where: { id: me.student.formTeacherId, schoolId, isActive: true, ...(nameFilter ? { fullName: nameFilter } : {}) },
          select: { userId: true },
        });
        if (teacher) candidateIds = [teacher.userId];
        break;
      }
      default:
        break;
    }

    const people = await loadPeople(schoolId, candidateIds);
    const settings = await this.schoolSettings(schoolId);
    const allowed = candidateIds
      .map((id) => people.get(id))
      .filter((p): p is Person => !!p && decideSend(me, p, { otherHasWritten: false, studentRepliesToAdmin: settings.studentRepliesToAdmin }).ok)
      .slice(0, CONTACT_LIMIT);

    const existing = allowed.length
      ? await prisma.conversation.findMany({
          where: { OR: allowed.map((p) => pair(userId, p.id)) },
          select: { id: true, userAId: true, userBId: true },
        })
      : [];
    const conversationWith = new Map(existing.map((c) => [c.userAId === userId ? c.userBId : c.userAId, c.id]));

    return successResponse(
      allowed.map((p) => ({ ...personView(me, p, p.id), conversationId: conversationWith.get(p.id) ?? null })),
      "Contacts retrieved."
    );
  }

  /** One conversation: the other person, whether the user can reply (and why not), and a page of messages. */
  static async getConversation(schoolId: string, userId: string, conversationId: string, before?: Date) {
    const conversation = await prisma.conversation.findFirst({
      where: { id: conversationId, schoolId, OR: [{ userAId: userId }, { userBId: userId }] },
    });
    if (!conversation) return failResponse("Conversation not found.");
    const { otherId } = side(conversation, userId);

    const [people, settings, otherHasWritten, page] = await Promise.all([
      loadPeople(schoolId, [userId, otherId]),
      this.schoolSettings(schoolId),
      this.hasWritten(conversation.id, otherId),
      prisma.message.findMany({
        where: { conversationId: conversation.id, ...(before ? { createdAt: { lt: before } } : {}) },
        orderBy: { createdAt: "desc" },
        take: PAGE_SIZE + 1,
      }),
    ]);
    const me = people.get(userId);
    if (!me) return failResponse("User not found.");
    const other = people.get(otherId);
    const decision: SendDecision = other
      ? decideSend(me, other, { otherHasWritten, studentRepliesToAdmin: settings.studentRepliesToAdmin })
      : { ok: false, reason: "inactive" };

    const hasMore = page.length > PAGE_SIZE;
    return successResponse(
      {
        id: conversation.id,
        other: personView(me, other, otherId),
        canReply: decision.ok,
        blockedReason: decision.ok ? null : decision.reason,
        messages: page.slice(0, PAGE_SIZE).reverse().map(mapMessage),
        hasMore,
      },
      "Conversation retrieved."
    );
  }

  /** Send a message to someone, starting the conversation if this pair doesn't have one yet. */
  static async sendToUser(schoolId: string, userId: string, recipientId: string, body: string) {
    const existing = await prisma.conversation.findUnique({ where: { userAId_userBId: pair(userId, recipientId) } });
    if (existing && existing.schoolId !== schoolId) return failResponse("Conversation not found.");
    return this.send(schoolId, userId, recipientId, body, existing);
  }

  /** Reply in an existing conversation. */
  static async sendInConversation(schoolId: string, userId: string, conversationId: string, body: string) {
    const conversation = await prisma.conversation.findFirst({
      where: { id: conversationId, schoolId, OR: [{ userAId: userId }, { userBId: userId }] },
    });
    if (!conversation) return failResponse("Conversation not found.");
    return this.send(schoolId, userId, side(conversation, userId).otherId, body, conversation);
  }

  private static async send(schoolId: string, userId: string, recipientId: string, rawBody: string, conversation: ConversationRow | null) {
    const body = rawBody.trim();
    if (!body) return failResponse("Write a message first.");
    if (body.length > MESSAGE_MAX_LENGTH) return failResponse(`Messages can be at most ${MESSAGE_MAX_LENGTH} characters.`);

    const [people, settings, otherHasWritten] = await Promise.all([
      loadPeople(schoolId, [userId, recipientId]),
      this.schoolSettings(schoolId),
      this.hasWritten(conversation?.id, recipientId),
    ]);
    const me = people.get(userId);
    const recipient = people.get(recipientId);
    if (!me || !recipient) return failResponse("You can't message this person.");

    const decision = decideSend(me, recipient, { otherHasWritten, studentRepliesToAdmin: settings.studentRepliesToAdmin });
    if (!decision.ok) return { ...failResponse(BLOCKED_MESSAGES[decision.reason]), reason: decision.reason };

    const now = new Date();
    const ids = pair(userId, recipientId);
    const mineRead = ids.userAId === userId ? { userAReadAt: now } : { userBReadAt: now };
    // Only the first message waiting for them triggers a parent email, not every one in a row
    const theirRead = conversation ? side(conversation, recipientId).readAt : null;
    const firstUnread = !conversation || conversation.lastSenderId !== userId || (theirRead !== null && theirRead >= conversation.lastMessageAt);

    const { saved, conversationId } = await prisma.$transaction(async (tx) => {
      // Two people starting the same conversation at once both land in the one row
      const convo = await tx.conversation.upsert({
        where: { userAId_userBId: ids },
        create: { schoolId, ...ids, startedById: userId, lastSenderId: userId, lastMessageAt: now, ...mineRead },
        update: { lastSenderId: userId, lastMessageAt: now, ...mineRead },
      });
      const message = await tx.message.create({ data: { conversationId: convo.id, senderId: userId, body, createdAt: now } });
      return { saved: message, conversationId: convo.id };
    });

    if (recipient.role === "Student" && settings.parentEmails && firstUnread) {
      await this.emailParent(schoolId, settings.name, me, recipient).catch((err) =>
        console.error("[MessagingService] Could not email parent:", err)
      );
    }

    return successResponse({ conversationId, message: mapMessage(saved) }, "Message sent.");
  }

  /** Tell the student's parent there's a new message. The message itself stays in the app. */
  private static async emailParent(schoolId: string, schoolName: string, sender: Person, recipient: Person) {
    const student = await prisma.student.findFirst({
      where: { schoolId, userId: recipient.id },
      select: { fullName: true, parent: { select: { fullName: true, email: true } } },
    });
    const to = student?.parent?.email?.trim();
    if (!student || !to) return;
    await emailService.sendNewMessageEmail(to, {
      parentName: student.parent!.fullName,
      studentName: student.fullName,
      schoolName,
      senderName: sender.name,
      senderTag: plainTag(describe(recipient, sender)),
      link: `${resolveFrontendUrl()}/dashboard/messages`,
    });
  }

  static async markRead(schoolId: string, userId: string, conversationId: string) {
    const conversation = await prisma.conversation.findFirst({
      where: { id: conversationId, schoolId, OR: [{ userAId: userId }, { userBId: userId }] },
      select: { userAId: true },
    });
    if (!conversation) return failResponse("Conversation not found.");
    await prisma.conversation.update({
      where: { id: conversationId },
      data: conversation.userAId === userId ? { userAReadAt: new Date() } : { userBReadAt: new Date() },
    });
    return successResponse({ read: true }, "Conversation marked as read.");
  }

  /** The two messaging switches on the school settings page. */
  static async getSettings(schoolId: string) {
    const s = await this.schoolSettings(schoolId);
    return successResponse({ studentRepliesToAdmin: s.studentRepliesToAdmin, parentEmails: s.parentEmails }, "Messaging settings retrieved.");
  }

  static async updateSettings(schoolId: string, input: { studentRepliesToAdmin?: boolean; parentEmails?: boolean }) {
    const school = await prisma.school.update({
      where: { id: schoolId },
      data: {
        messagingStudentRepliesToAdmin: input.studentRepliesToAdmin,
        messagingParentEmails: input.parentEmails,
      },
      select: { messagingStudentRepliesToAdmin: true, messagingParentEmails: true },
    });
    return successResponse(
      { studentRepliesToAdmin: school.messagingStudentRepliesToAdmin, parentEmails: school.messagingParentEmails },
      "Messaging settings saved."
    );
  }
}

const BLOCKED_MESSAGES: Record<BlockedReason, string> = {
  not_allowed: "You can't message this person.",
  replies_off: "Your school has turned off replies to school admins.",
  link_ended: "This teacher no longer teaches this student, so the conversation is closed.",
  inactive: "This account is no longer active.",
};

/** English wording of a tag, for emails. The app builds its own wording in each language. */
export function plainTag(tag: RelationshipTag): string {
  switch (tag.role) {
    case "SchoolAdmin":
      return "School admin";
    case "Bursar":
      return "Bursar";
    case "AttendanceOfficer":
      return "Attendance officer";
    case "Teacher": {
      const parts = (tag.subjects || []).map((s) => `${s} Teacher`);
      if (tag.formTeacher) parts.push("Form Teacher");
      for (const c of tag.formClasses || []) parts.push(`Form Teacher (${c})`);
      return parts.length ? parts.join(", ") : "Teacher";
    }
    case "Student":
      return tag.className ? `Student, ${tag.className}` : "Student";
    default:
      return "";
  }
}
