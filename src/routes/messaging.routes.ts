import { Router } from "express";
import { MessagingController } from "../controllers/messaging.controller";
import { authMiddleware } from "../middlewares/auth.middleware";
import { requireSchoolId } from "../middlewares/tenant.middleware";
import { validateBody } from "../middlewares/validation.middleware";
import { sendMessageSchema, startConversationSchema, updateMessagingSettingsSchema } from "../validations/messaging.validation";

const router = Router();
const member = [authMiddleware(["SchoolAdmin", "Teacher", "Bursar", "AttendanceOfficer", "Student"]), requireSchoolId];
const schoolAdmin = [authMiddleware(["SchoolAdmin"]), requireSchoolId];

/**
 * @swagger
 * tags:
 *   name: Messages
 *   description: Private one-to-one messages between people in a school
 */

/**
 * @swagger
 * /api/messages/conversations:
 *   get:
 *     summary: The signed-in user's conversations, most recent first
 *     tags: [Messages]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Each conversation with the other person, their relationship tag, the last message and an unread count
 *   post:
 *     summary: Message someone, starting the conversation if needed
 *     description: The rules decide who may start a conversation; a blocked send returns 403 with a reason.
 *     tags: [Messages]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [recipientId, body]
 *             properties:
 *               recipientId: { type: string, format: uuid }
 *               body: { type: string, maxLength: 2000 }
 *     responses:
 *       200:
 *         description: "{ conversationId, message }"
 *       403:
 *         description: Not allowed to message this person; reason is not_allowed, replies_off, link_ended or inactive
 */
router.get("/conversations", ...member, MessagingController.conversations);
router.post("/conversations", ...member, validateBody(startConversationSchema), MessagingController.start);

/**
 * @swagger
 * /api/messages/unread-count:
 *   get:
 *     summary: How many conversations have unread messages
 *     tags: [Messages]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: "{ count }"
 */
router.get("/unread-count", ...member, MessagingController.unreadCount);

/**
 * @swagger
 * /api/messages/contacts:
 *   get:
 *     summary: People the signed-in user may start a conversation with
 *     tags: [Messages]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: q
 *         schema: { type: string }
 *         description: Filter by name
 *     responses:
 *       200:
 *         description: Up to 50 people, each with a relationship tag and any existing conversation ID
 */
router.get("/contacts", ...member, MessagingController.contacts);

/**
 * @swagger
 * /api/messages/settings:
 *   get:
 *     summary: The school's messaging settings (SchoolAdmin only)
 *     tags: [Messages]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: "{ studentRepliesToAdmin, parentEmails }"
 *   put:
 *     summary: Change the school's messaging settings (SchoolAdmin only)
 *     tags: [Messages]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               studentRepliesToAdmin: { type: boolean }
 *               parentEmails: { type: boolean }
 *     responses:
 *       200:
 *         description: The saved settings
 */
router.get("/settings", ...schoolAdmin, MessagingController.getSettings);
router.put("/settings", ...schoolAdmin, validateBody(updateMessagingSettingsSchema), MessagingController.updateSettings);

/**
 * @swagger
 * /api/messages/conversations/{id}:
 *   get:
 *     summary: One conversation and a page of its messages
 *     tags: [Messages]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: before
 *         schema: { type: string, format: date-time }
 *         description: Load messages older than this
 *     responses:
 *       200:
 *         description: "{ other, canReply, blockedReason, messages, hasMore }"
 *       404:
 *         description: Not found, or not one of the user's conversations
 */
router.get("/conversations/:id", ...member, MessagingController.conversation);

/**
 * @swagger
 * /api/messages/conversations/{id}/messages:
 *   post:
 *     summary: Reply in a conversation
 *     tags: [Messages]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [body]
 *             properties:
 *               body: { type: string, maxLength: 2000 }
 *     responses:
 *       200:
 *         description: "{ conversationId, message }"
 *       403:
 *         description: Replies not allowed; see reason
 */
router.post("/conversations/:id/messages", ...member, validateBody(sendMessageSchema), MessagingController.send);

/**
 * @swagger
 * /api/messages/conversations/{id}/read:
 *   post:
 *     summary: Mark a conversation as read
 *     tags: [Messages]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Marked as read
 */
router.post("/conversations/:id/read", ...member, MessagingController.markRead);

export default router;
