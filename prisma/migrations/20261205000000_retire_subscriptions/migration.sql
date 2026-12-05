-- Subscriptions are retired: every school gets every feature, so bring back the accounts an
-- expired plan suspended. Live Paystack subscriptions are cancelled through the API, not here.

UPDATE "User" u SET "isActive" = true
FROM "Teacher" t
WHERE t."userId" = u."id" AND t."suspendedBySubscription" = true AND t."isActive" = false;

UPDATE "Teacher" SET "isActive" = true, "suspendedBySubscription" = false
WHERE "suspendedBySubscription" = true;

UPDATE "User" u SET "isActive" = true
FROM "Student" s
WHERE s."userId" = u."id" AND s."suspendedBySubscription" = true AND s."status" = 'Suspended';

UPDATE "Student" SET "status" = 'Active'
WHERE "suspendedBySubscription" = true AND "status" = 'Suspended';

UPDATE "Student" SET "suspendedBySubscription" = false
WHERE "suspendedBySubscription" = true;

UPDATE "School" SET "subscriptionStatus" = 'Active'
WHERE "subscriptionStatus" = 'Expired';
