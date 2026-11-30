import { Router } from "express";
import { AssessmentController } from "../controllers/assessment.controller";
import { authMiddleware } from "../middlewares/auth.middleware";
import { requireSchoolId } from "../middlewares/tenant.middleware";
import { validateBody } from "../middlewares/validation.middleware";
import { setAssessmentComponentsSchema } from "../validations/assessment.validation";

const router = Router();

/**
 * @swagger
 * tags:
 *   name: Assessment
 *   description: How a subject's 100 marks are split into parts (CA1, Project, Exam, ...)
 */

/**
 * @swagger
 * /api/assessment/components:
 *   get:
 *     summary: The score breakdown set up for the school, or for a class (SchoolAdmin only)
 *     tags: [Assessment]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: classId
 *         required: false
 *         schema:
 *           type: string
 *         description: Return the breakdown this class is set up with (its own, else the school-wide one)
 *     responses:
 *       200:
 *         description: Parts in order, and whether they come from the class, the school or the default
 */
router.get("/components", authMiddleware(["SchoolAdmin"]), requireSchoolId, AssessmentController.getConfig);

/**
 * @swagger
 * /api/assessment/components:
 *   post:
 *     summary: Set the school-wide score breakdown, or a class's own (SchoolAdmin only)
 *     description: Parts must be whole numbers adding up to exactly 100. Terms in which a class already has scores keep their breakdown.
 *     tags: [Assessment]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - components
 *             properties:
 *               classId:
 *                 type: string
 *                 nullable: true
 *               components:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required:
 *                     - name
 *                     - maxScore
 *                   properties:
 *                     key:
 *                       type: string
 *                       description: Existing part key, to keep it when renaming
 *                     name:
 *                       type: string
 *                     maxScore:
 *                       type: integer
 *     responses:
 *       200:
 *         description: Breakdown saved
 */
router.post("/components", authMiddleware(["SchoolAdmin"]), requireSchoolId, validateBody(setAssessmentComponentsSchema), AssessmentController.setConfig);

/**
 * @swagger
 * /api/assessment/components/classes:
 *   get:
 *     summary: List classes that have their own score breakdown (SchoolAdmin only)
 *     tags: [Assessment]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Class IDs with their own breakdown
 */
router.get("/components/classes", authMiddleware(["SchoolAdmin"]), requireSchoolId, AssessmentController.getClassOverrides);

/**
 * @swagger
 * /api/assessment/components/classes/{classId}:
 *   delete:
 *     summary: Remove a class's own breakdown so it uses the school-wide one (SchoolAdmin only)
 *     tags: [Assessment]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: classId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Class reverted to the school-wide breakdown
 */
router.delete("/components/classes/:classId", authMiddleware(["SchoolAdmin"]), requireSchoolId, AssessmentController.clearClassConfig);

/**
 * @swagger
 * /api/assessment/layout:
 *   get:
 *     summary: The breakdown scores are entered against for a class and term (SchoolAdmin/Teacher)
 *     tags: [Assessment]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: classId
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: termId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Parts in order, and whether the term is frozen because scores exist
 */
router.get("/layout", authMiddleware(["SchoolAdmin", "Teacher"]), requireSchoolId, AssessmentController.getLayout);

export default router;
