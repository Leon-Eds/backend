import { Router } from "express";
import { IdCardController } from "../controllers/id-card.controller";
import { authMiddleware } from "../middlewares/auth.middleware";
import { requireSchoolId } from "../middlewares/tenant.middleware";
import { createRateLimiter } from "../middlewares/security.middleware";
import { validateBody } from "../middlewares/validation.middleware";
import {
  createIdCardOrderSchema,
  renderIdCardBatchSchema,
  setIdCardAccessSchema,
  setIdCardPrintStatusSchema,
  updateIdCardSettingsSchema,
} from "../validations/id-card.validation";

const router = Router();
const previewLimit = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 120, keyPrefix: "id-card-preview-self" });
const orderLimit = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 20, keyPrefix: "id-card-order" });
const superAdmin = authMiddleware(["SuperAdmin"]);
const schoolAdmin = [authMiddleware(["SchoolAdmin"]), requireSchoolId];

/**
 * @swagger
 * tags:
 *   name: ID Cards
 *   description: ID card previews, prices, download access and bulk downloads
 */

/**
 * @swagger
 * /api/id-cards/me/preview:
 *   get:
 *     summary: Watermarked preview of the signed-in user's own ID card
 *     tags: [ID Cards]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: PNG image of the card with a watermark and a QR code that doesn't scan
 */
router.get(
  "/me/preview",
  previewLimit,
  authMiddleware(["Student", "Teacher", "Bursar", "AttendanceOfficer", "SchoolAdmin"]),
  requireSchoolId,
  IdCardController.myPreview
);

/**
 * @swagger
 * /api/id-cards/settings:
 *   get:
 *     summary: ID card prices in naira (SuperAdmin only)
 *     tags: [ID Cards]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: "{ virtualCardPrice, physicalCardPrice }"
 *   put:
 *     summary: Set ID card prices in naira (SuperAdmin only)
 *     tags: [ID Cards]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               virtualCardPrice:
 *                 type: integer
 *               physicalCardPrice:
 *                 type: integer
 *     responses:
 *       200:
 *         description: Prices updated
 */
router.get("/settings", superAdmin, IdCardController.getSettings);
router.put("/settings", superAdmin, validateBody(updateIdCardSettingsSchema), IdCardController.updateSettings);

/**
 * @swagger
 * /api/id-cards/schools/{schoolId}:
 *   get:
 *     summary: A school's card counts, cards paid this session, download access and orders (SuperAdmin only)
 *     tags: [ID Cards]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: "{ school, session, counts, paid, access, orders }"
 */
router.get("/schools/:schoolId", superAdmin, IdCardController.schoolSummary);

/**
 * @swagger
 * /api/id-cards/schools/{schoolId}/access:
 *   put:
 *     summary: Override a school's ID card downloads (SuperAdmin only)
 *     description: override true always allows downloads, false always blocks them, null follows payments
 *     tags: [ID Cards]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Access updated
 */
router.put("/schools/:schoolId/access", superAdmin, validateBody(setIdCardAccessSchema), IdCardController.setAccess);

/**
 * @swagger
 * /api/id-cards/schools/{schoolId}/holders:
 *   get:
 *     summary: Everyone at a school who gets an ID card, with the ZIP folder for each (SuperAdmin only)
 *     tags: [ID Cards]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: "{ school, holders: [{ type, id, name, folder }] }"
 */
router.get("/schools/:schoolId/holders", superAdmin, IdCardController.schoolHolders);

/**
 * @swagger
 * /api/id-cards/schools/{schoolId}/batch:
 *   post:
 *     summary: Generate up to 8 ID card PDFs at once for the bulk ZIP download (SuperAdmin only)
 *     tags: [ID Cards]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: "{ cards: [{ type, id, fileName, pdf (base64) }], missing }"
 */
router.post("/schools/:schoolId/batch", superAdmin, validateBody(renderIdCardBatchSchema), IdCardController.renderBatch);

/**
 * @swagger
 * /api/id-cards/school:
 *   get:
 *     summary: The school's card counts, prices and what paying for this session costs (SchoolAdmin only)
 *     tags: [ID Cards]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: "{ session, prices, counts, unpaidCount, totals, access, orders }"
 */
router.get("/school", ...schoolAdmin, IdCardController.schoolQuote);

/**
 * @swagger
 * /api/id-cards/school/orders:
 *   post:
 *     summary: Start a Paystack payment for the chosen groups' cards not yet paid for this session (SchoolAdmin only)
 *     tags: [ID Cards]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               type:
 *                 type: string
 *                 enum: [Virtual, Physical]
 *               groups:
 *                 type: array
 *                 items:
 *                   type: string
 *                   enum: [Admin, Staff, Student]
 *     responses:
 *       201:
 *         description: "{ orderId, reference, authorizationUrl }"
 */
router.post("/school/orders", orderLimit, ...schoolAdmin, validateBody(createIdCardOrderSchema), IdCardController.createOrder);

/**
 * @swagger
 * /api/id-cards/school/orders/{reference}/verify:
 *   post:
 *     summary: Check a payment after Paystack redirects back, unlocking the cards if it succeeded (SchoolAdmin only)
 *     tags: [ID Cards]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: The order with its status
 */
router.post("/school/orders/:reference/verify", ...schoolAdmin, IdCardController.verifyOrder);

/**
 * @swagger
 * /api/id-cards/orders:
 *   get:
 *     summary: Paid ID card orders from every school and how many are unseen (SuperAdmin only)
 *     tags: [ID Cards]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: "{ unseen, orders }"
 */
router.get("/orders", superAdmin, IdCardController.paidOrders);

/**
 * @swagger
 * /api/id-cards/orders/seen:
 *   post:
 *     summary: Mark every paid order as seen (SuperAdmin only)
 *     tags: [ID Cards]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: "{ marked }"
 */
router.post("/orders/seen", superAdmin, IdCardController.markOrdersSeen);

/**
 * @swagger
 * /api/id-cards/orders/{orderId}/print:
 *   put:
 *     summary: Mark a paid physical order as to print or delivered (SuperAdmin only)
 *     tags: [ID Cards]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Print status updated
 */
router.put("/orders/:orderId/print", superAdmin, validateBody(setIdCardPrintStatusSchema), IdCardController.setPrintStatus);

export default router;
