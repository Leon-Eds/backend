import { Router } from "express";
import { GradingController } from "../controllers/grading.controller";
import { authMiddleware } from "../middlewares/auth.middleware";
import { requireSchoolId } from "../middlewares/tenant.middleware";
import { validateBody } from "../middlewares/validation.middleware";
import { bulkCreateGradingRulesSchema } from "../validations/grading.validation";

const router = Router();

/**
 * @swagger
 * tags:
 *   name: Grading
 *   description: API for managing grading rules and structures
 */

/**
 * @swagger
 * /api/grading/rules:
 *   post:
 *     summary: Set or update grading rules in bulk (SchoolAdmin only)
 *     tags: [Grading]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: header
 *         name: School-Id
 *         required: true
 *         schema:
 *           type: string
 *         description: The school ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - rules
 *             properties:
 *               classId:
 *                 type: string
 *                 nullable: true
 *                 description: Omit for the school-wide scale; a class ID sets that class's own scale
 *               rules:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required:
 *                     - grade
 *                     - minScore
 *                     - maxScore
 *                   properties:
 *                     grade:
 *                       type: string
 *                       description: Free-text label such as A, A1, B+
 *                     minScore:
 *                       type: integer
 *                     maxScore:
 *                       type: integer
 *                     remark:
 *                       type: string
 *     responses:
 *       200:
 *         description: Grading rules configured successfully
 */
router.post("/rules", authMiddleware(["SchoolAdmin"]), requireSchoolId, validateBody(bulkCreateGradingRulesSchema), GradingController.setGradingRules);

/**
 * @swagger
 * /api/grading/rules:
 *   get:
 *     summary: Retrieve the grading rules in force, for the school or a class (SchoolAdmin/Teacher)
 *     tags: [Grading]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: classId
 *         required: false
 *         schema:
 *           type: string
 *         description: Return the scale that applies to this class (its own, else the school-wide one)
 *       - in: header
 *         name: School-Id
 *         required: true
 *         schema:
 *           type: string
 *         description: The school ID
 *     responses:
 *       200:
 *         description: Grading rules retrieved successfully
 */
router.get("/rules", authMiddleware(["SchoolAdmin", "Teacher"]), requireSchoolId, GradingController.getGradingRules);

/**
 * @swagger
 * /api/grading/rules/classes:
 *   get:
 *     summary: List classes that have their own grading rules (SchoolAdmin only)
 *     tags: [Grading]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Class IDs with custom grading rules
 */
router.get("/rules/classes", authMiddleware(["SchoolAdmin"]), requireSchoolId, GradingController.getClassOverrides);

/**
 * @swagger
 * /api/grading/rules/classes/{classId}:
 *   delete:
 *     summary: Remove a class's own grading rules so it uses the school-wide scale (SchoolAdmin only)
 *     tags: [Grading]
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
 *         description: Class reverted to the school-wide scale
 */
router.delete("/rules/classes/:classId", authMiddleware(["SchoolAdmin"]), requireSchoolId, GradingController.clearClassRules);

/**
 * @swagger
 * /api/grading/guide:
 *   get:
 *     summary: Whether to show admins the "set up grading" banner (SchoolAdmin only)
 *     tags: [Grading]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: "{ show, dismissed, hasGradingScale, hasScoreBreakdown }"
 */
router.get("/guide", authMiddleware(["SchoolAdmin"]), requireSchoolId, GradingController.getGuide);

/**
 * @swagger
 * /api/grading/guide/dismiss:
 *   post:
 *     summary: Skip the "set up grading" banner for the whole school (SchoolAdmin only)
 *     tags: [Grading]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Banner hidden for every admin at the school
 */
router.post("/guide/dismiss", authMiddleware(["SchoolAdmin"]), requireSchoolId, GradingController.dismissGuide);

export default router;
