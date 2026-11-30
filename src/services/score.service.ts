import { prisma } from "../config/db";
import { GradingService } from "./grading.service";
import { AssessmentService, AssessmentPart } from "./assessment.service";
import { TeacherPortalService } from "./teacher-portal.service";
import { successResponse, failResponse } from "../utils/response";
import { formatOrdinal } from "../utils/ordinal";
import { NotificationService } from "./notification.service";
import { ResultService } from "./result.service";

export class ScoreService {
  private static mapToResponse(s: any, student: any, subjectName: string, parts: AssessmentPart[]) {
    const pos = s.subjectPosition || 0;
    return {
      id: s.id,
      studentId: s.studentId,
      studentName: student.fullName,
      admissionNumber: student.admissionNumber,
      subjectId: s.subjectId,
      subjectName,
      firstCA: Number(s.firstCA),
      secondCA: Number(s.secondCA),
      exam: Number(s.exam),
      componentScores: AssessmentService.valuesOf(s, parts),
      total: Number(s.total),
      grade: s.grade,
      remark: formatOrdinal(pos),
      subjectPosition: pos,
    };
  }


  /**
   * Compute and update subject positions (rank by total descending) for all scores in a class+subject+term
   */
  private static async computeSubjectPositions(schoolId: string, classId: string, subjectId: string, termId: string) {
    const scores = await prisma.score.findMany({
      where: { schoolId, classId, subjectId, termId },
      orderBy: { total: "desc" },
    });

    let position = 0;
    let lastTotal = -1;
    for (let i = 0; i < scores.length; i++) {
      if (Number(scores[i].total) !== lastTotal) {
        position = i + 1;
        lastTotal = Number(scores[i].total);
      }
      await prisma.score.update({
        where: { id: scores[i].id },
        data: { subjectPosition: position },
      });
    }
  }

  static async enterScore(
    schoolId: string,
    teacherId: string | null,
    request: any,
    userRole?: string,
    userId?: string
  ) {
    // If the caller is a Teacher, enforce assignment-based access control
    if (userRole === "Teacher" && userId) {
      const check = await TeacherPortalService.verifyAssignment(
        schoolId,
        userId,
        request.classId,
        request.subjectId
      );
      if (!check.allowed) {
        return failResponse(check.message || "You are not assigned to teach this subject in this class.");
      }
      teacherId = check.teacherId;
    }

    // Check if result editing is active for this class
    const classEntity = await prisma.class.findFirst({
      where: { id: request.classId, schoolId },
    });
    if (!classEntity) {
      return failResponse("Class not found.");
    }
    if (!classEntity.isResultEditingActive) {
      return failResponse("Result editing is not active for this class. The Form Teacher must activate it before scores can be entered or edited.");
    }

    const student = await prisma.student.findFirst({
      where: { id: request.studentId, schoolId, classId: request.classId, status: "Active" },
    });

    if (!student) {
      return failResponse("Student must be active and assigned to the selected class.");
    }

    const subject = await prisma.subject.findFirst({
      where: { id: request.subjectId, schoolId },
    });

    if (!subject) {
      return failResponse("Subject not found in this school.");
    }

    const [term, classSubject] = await Promise.all([
      prisma.term.findFirst({
        where: { id: request.termId, academicSession: { schoolId } },
      }),
      prisma.classSubject.findFirst({
        where: { classId: request.classId, subjectId: request.subjectId },
      }),
    ]);
    if (!term || !classEntity.academicSessionId || term.academicSessionId !== classEntity.academicSessionId) {
      return failResponse("The selected term and class must belong to the same school academic session.");
    }
    if (!classSubject) {
      return failResponse("The selected subject is not assigned to this class.");
    }

    // Check if scores are locked (result already submitted/approved/published)
    const existingResult = await prisma.result.findFirst({
      where: {
        schoolId,
        studentId: request.studentId,
        termId: request.termId,
        status: { in: ["Submitted", "Approved", "Published"] },
      },
    });
    if (existingResult) {
      return failResponse("Scores are locked. The class results have already been submitted for approval.");
    }

    const layout = await AssessmentService.layoutFor(schoolId, request.classId, request.termId);
    const built = AssessmentService.buildEntry(layout.parts, request);
    if (!built.ok) {
      return failResponse(built.message);
    }
    const { componentScores, total, firstCA, secondCA, exam } = built.values;
    const grade = await GradingService.getGrade(schoolId, total, request.classId);

    const existing = await prisma.score.findFirst({
      where: {
        schoolId,
        studentId: request.studentId,
        subjectId: request.subjectId,
        termId: request.termId,
      },
    });

    let scoreRecord;

    if (existing) {
      if (existing.isLocked) {
        return failResponse("This score is locked and cannot be edited.");
      }
      scoreRecord = await prisma.score.update({
        where: { id: existing.id },
        data: {
          firstCA,
          secondCA,
          exam,
          componentScores,
          total,
          grade,
          remark: request.remark || "",
          enteredByTeacherId: teacherId || null,
        },
      });
    } else {
      if (!layout.frozen) {
        await AssessmentService.freezeLayout(schoolId, request.classId, request.termId, layout.parts);
      }
      scoreRecord = await prisma.score.create({
        data: {
          schoolId,
          studentId: request.studentId,
          subjectId: request.subjectId,
          classId: request.classId,
          termId: request.termId,
          academicSessionId: term.academicSessionId,
          firstCA,
          secondCA,
          exam,
          componentScores,
          total,
          grade,
          remark: request.remark || "",
          enteredByTeacherId: teacherId || null,
        },
      });
    }

    // Recompute subject positions for this class+subject+term
    await this.computeSubjectPositions(schoolId, request.classId, request.subjectId, request.termId);

    // Re-fetch the score to get updated subjectPosition
    scoreRecord = await prisma.score.findUnique({ where: { id: scoreRecord.id } });

    // Check if class score sheet is complete and notify Form Teacher
    this.notifyFormTeacherIfComplete(schoolId, request.classId, request.termId);

    return successResponse(
      this.mapToResponse(scoreRecord, student, subject.name, layout.parts),
      "Score entered successfully."
    );
  }

  static async bulkEnterScores(
    schoolId: string,
    teacherId: string | null,
    request: any,
    userRole?: string,
    userId?: string
  ) {
    // If the caller is a Teacher, enforce assignment-based access control
    if (userRole === "Teacher" && userId) {
      const check = await TeacherPortalService.verifyAssignment(
        schoolId,
        userId,
        request.classId,
        request.subjectId
      );
      if (!check.allowed) {
        return failResponse(check.message || "You are not assigned to teach this subject in this class.");
      }
      teacherId = check.teacherId;
    }

    // Check if result editing is active for this class
    const classEntity = await prisma.class.findFirst({
      where: { id: request.classId, schoolId },
    });
    if (!classEntity) {
      return failResponse("Class not found.");
    }
    if (!classEntity.isResultEditingActive) {
      return failResponse("Result editing is not active for this class. The Form Teacher must activate it before scores can be entered or edited.");
    }

    const subject = await prisma.subject.findFirst({
      where: { id: request.subjectId, schoolId },
    });

    if (!subject) {
      return failResponse("Subject not found in this school.");
    }

    const [term, classSubject] = await Promise.all([
      prisma.term.findFirst({
        where: { id: request.termId, academicSession: { schoolId } },
      }),
      prisma.classSubject.findFirst({
        where: { classId: request.classId, subjectId: request.subjectId },
      }),
    ]);
    if (!term || !classEntity.academicSessionId || term.academicSessionId !== classEntity.academicSessionId) {
      return failResponse("The selected term and class must belong to the same school academic session.");
    }
    if (!classSubject) {
      return failResponse("The selected subject is not assigned to this class.");
    }

    const requestedStudentIds = request.scores.map((entry: any) => entry.studentId);
    if (new Set(requestedStudentIds).size !== requestedStudentIds.length) {
      return failResponse("The bulk score request contains duplicate students.");
    }
    const eligibleStudents = await prisma.student.findMany({
      where: {
        id: { in: requestedStudentIds },
        schoolId,
        classId: request.classId,
        status: "Active",
      },
      select: { id: true },
    });
    if (eligibleStudents.length !== requestedStudentIds.length) {
      return failResponse("Every score must reference an active student in the selected class.");
    }

    const responses: any[] = [];

    // Run sequentially to ensure proper database locking/transactions or simplicity
    // Check if scores are locked for any student in this class+term
    const lockedResult = await prisma.result.findFirst({
      where: {
        schoolId,
        classId: request.classId,
        termId: request.termId,
        status: { in: ["Submitted", "Approved", "Published"] },
      },
    });
    if (lockedResult) {
      return failResponse("Scores are locked. The class results have already been submitted for approval.");
    }

    const { rules: gradingRules } = await GradingService.resolveRules(schoolId, request.classId);
    const layout = await AssessmentService.layoutFor(schoolId, request.classId, request.termId);

    // Check every entry against the breakdown before saving any, so a bad row doesn't leave a half-saved sheet
    const builtEntries = new Map<string, any>();
    for (const entry of request.scores) {
      const built = AssessmentService.buildEntry(layout.parts, entry);
      if (!built.ok) {
        return failResponse(built.message);
      }
      builtEntries.set(entry.studentId, built.values);
    }
    let layoutFrozen = layout.frozen;

    for (const entry of request.scores) {
      const student = await prisma.student.findFirst({
        where: { id: entry.studentId, schoolId, classId: request.classId, status: "Active" },
      });

      if (!student) continue;

      const { componentScores, total, firstCA, secondCA, exam } = builtEntries.get(entry.studentId);
      const grade = GradingService.gradeFor(gradingRules, total);

      const existing = await prisma.score.findFirst({
        where: {
          schoolId,
          studentId: entry.studentId,
          subjectId: request.subjectId,
          termId: request.termId,
        },
      });

      let scoreRecord;

      if (existing) {
        if (existing.isLocked) continue; // skip locked scores
        scoreRecord = await prisma.score.update({
          where: { id: existing.id },
          data: {
            firstCA,
            secondCA,
            exam,
            componentScores,
            total,
            grade,
            remark: entry.remark || "",
            enteredByTeacherId: teacherId || null,
          },
        });
      } else {
        if (!layoutFrozen) {
          await AssessmentService.freezeLayout(schoolId, request.classId, request.termId, layout.parts);
          layoutFrozen = true;
        }
        scoreRecord = await prisma.score.create({
          data: {
            schoolId,
            studentId: entry.studentId,
            subjectId: request.subjectId,
            classId: request.classId,
            termId: request.termId,
            academicSessionId: term.academicSessionId,
            firstCA,
            secondCA,
            exam,
            componentScores,
            total,
            grade,
            remark: entry.remark || "",
            enteredByTeacherId: teacherId || null,
          },
        });
      }

      responses.push(this.mapToResponse(scoreRecord, student, subject.name, layout.parts));
    }

    // Recompute subject positions
    await this.computeSubjectPositions(schoolId, request.classId, request.subjectId, request.termId);

    // Check if class score sheet is complete and notify Form Teacher
    this.notifyFormTeacherIfComplete(schoolId, request.classId, request.termId);

    return successResponse(responses, `${responses.length} scores entered successfully.`);
  }

  static async getClassScoreSheet(schoolId: string, classId: string, subjectId: string, termId: string) {
    const classEntity = await prisma.class.findFirst({
      where: { id: classId, schoolId },
    });

    if (!classEntity) {
      return failResponse("Class not found.");
    }

    const subject = await prisma.subject.findFirst({
      where: { id: subjectId, schoolId },
    });

    if (!subject) {
      return failResponse("Subject not found.");
    }

    const term = await prisma.term.findFirst({
      where: { id: termId, academicSession: { schoolId } },
      include: { academicSession: true },
    });

    if (!term) {
      return failResponse("Term not found.");
    }

    const scores = await prisma.score.findMany({
      where: {
        schoolId,
        classId,
        subjectId,
        termId,
      },
      include: {
        student: true,
      },
      orderBy: {
        student: {
          fullName: "asc",
        },
      },
    });

    const layout = await AssessmentService.layoutFor(schoolId, classId, termId);

    const scoresMapped = scores.map((s) => {
      const pos = s.subjectPosition || 0;
      return {
        id: s.id,
        studentId: s.studentId,
        studentName: s.student.fullName,
        admissionNumber: s.student.admissionNumber,
        subjectId: s.subjectId,
        subjectName: subject.name,
        firstCA: Number(s.firstCA),
        secondCA: Number(s.secondCA),
        exam: Number(s.exam),
        componentScores: AssessmentService.valuesOf(s, layout.parts),
        total: Number(s.total),
        grade: s.grade,
        remark: formatOrdinal(pos),
        subjectPosition: pos,
      };
    });

    return successResponse({
      classId: classEntity.id,
      className: `${classEntity.name} ${classEntity.arm}`.trim(),
      subjectId: subject.id,
      subjectName: subject.name,
      termName: term.termNumber,
      sessionName: term.academicSession.name,
      // The parts this sheet is entered in, and whether they're fixed for the term because scores exist
      components: layout.parts,
      componentsFrozen: layout.frozen,
      scores: scoresMapped,
    }, "Score sheet retrieved.");
  }

  static async getStudentScores(schoolId: string, studentId: string, termId: string) {
    const student = await prisma.student.findFirst({
      where: { id: studentId, schoolId },
    });

    if (!student) {
      return failResponse("Student not found.");
    }

    const scores = await prisma.score.findMany({
      where: {
        schoolId,
        studentId,
        termId,
      },
      include: {
        subject: true,
      },
      orderBy: {
        subject: {
          name: "asc",
        },
      },
    });

    // Breakdown per class the scores were entered in (a student may have moved class)
    const partsByClass = new Map<string, AssessmentPart[]>();
    for (const classId of new Set(scores.map((s) => s.classId))) {
      partsByClass.set(classId, (await AssessmentService.layoutFor(schoolId, classId, termId)).parts);
    }

    const response = scores.map((s) => {
      const pos = s.subjectPosition || 0;
      return {
        id: s.id,
        studentId: s.studentId,
        studentName: student.fullName,
        admissionNumber: student.admissionNumber,
        subjectId: s.subjectId,
        subjectName: s.subject.name,
        firstCA: Number(s.firstCA),
        secondCA: Number(s.secondCA),
        exam: Number(s.exam),
        breakdown: AssessmentService.breakdownOf(s, partsByClass.get(s.classId) || AssessmentService.DefaultParts),
        total: Number(s.total),
        grade: s.grade,
        remark: formatOrdinal(pos),
        subjectPosition: pos,
      };
    });

    return successResponse(response, "Student scores retrieved.");
  }


  private static async notifyFormTeacherIfComplete(schoolId: string, classId: string, termId: string) {
    try {
      const { allEntered } = await ResultService.checkAllSubjectsEntered(schoolId, classId, termId);
      if (allEntered) {
        const classEntity = await prisma.class.findFirst({
          where: { id: classId, schoolId },
          include: { formTeacher: true },
        });
        if (classEntity?.formTeacher?.userId) {
          NotificationService.sendToUser(
            classEntity.formTeacher.userId,
            "class_results_ready",
            {
              classId,
              className: `${classEntity.name} ${classEntity.arm}`.trim(),
              termId,
              message: `All subject scores have been entered for class ${classEntity.name} ${classEntity.arm}. You can now compute and submit results.`
            }
          );
        }
      }
    } catch (err) {
      console.error("Failed to check or send form teacher notification:", err);
    }
  }
}
