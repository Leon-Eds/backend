-- Paid ID cards replace subscriptions: card prices, per-session orders, the cards each order paid
-- for, a super admin download override, and a cut-off for unsigned QR codes on cards printed
-- before signed codes. Additive only.

-- CreateEnum
CREATE TYPE "IdCardHolderType" AS ENUM ('Admin', 'Staff', 'Student');

-- CreateEnum
CREATE TYPE "IdCardOrderType" AS ENUM ('Virtual', 'Physical');

-- CreateEnum
CREATE TYPE "IdCardOrderStatus" AS ENUM ('Pending', 'Paid', 'Failed');

-- CreateEnum
CREATE TYPE "IdCardPrintStatus" AS ENUM ('NotRequired', 'ToPrint', 'Delivered');

-- AlterTable
ALTER TABLE "School" ADD COLUMN     "idCardDownloadOverride" BOOLEAN,
ADD COLUMN     "legacyQrAcceptedUntil" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "PlatformSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "virtualCardPrice" INTEGER NOT NULL DEFAULT 1500,
    "physicalCardPrice" INTEGER NOT NULL DEFAULT 2000,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdCardOrder" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "academicSessionId" UUID NOT NULL,
    "type" "IdCardOrderType" NOT NULL,
    "status" "IdCardOrderStatus" NOT NULL DEFAULT 'Pending',
    "printStatus" "IdCardPrintStatus" NOT NULL DEFAULT 'NotRequired',
    "adminCount" INTEGER NOT NULL,
    "staffCount" INTEGER NOT NULL,
    "studentCount" INTEGER NOT NULL,
    "unitPrice" INTEGER NOT NULL,
    "totalAmount" INTEGER NOT NULL,
    "reference" VARCHAR(100),
    "holders" JSONB NOT NULL,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidAt" TIMESTAMP(3),
    "seenAt" TIMESTAMP(3),

    CONSTRAINT "IdCardOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaidIdCard" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "academicSessionId" UUID NOT NULL,
    "holderType" "IdCardHolderType" NOT NULL,
    "holderId" UUID NOT NULL,
    "orderId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaidIdCard_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "IdCardOrder_reference_key" ON "IdCardOrder"("reference");

-- CreateIndex
CREATE INDEX "IdCardOrder_schoolId_academicSessionId_idx" ON "IdCardOrder"("schoolId", "academicSessionId");

-- CreateIndex
CREATE INDEX "PaidIdCard_schoolId_academicSessionId_idx" ON "PaidIdCard"("schoolId", "academicSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "PaidIdCard_academicSessionId_holderType_holderId_key" ON "PaidIdCard"("academicSessionId", "holderType", "holderId");

-- AddForeignKey
ALTER TABLE "IdCardOrder" ADD CONSTRAINT "IdCardOrder_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdCardOrder" ADD CONSTRAINT "IdCardOrder_academicSessionId_fkey" FOREIGN KEY ("academicSessionId") REFERENCES "AcademicSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaidIdCard" ADD CONSTRAINT "PaidIdCard_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaidIdCard" ADD CONSTRAINT "PaidIdCard_academicSessionId_fkey" FOREIGN KEY ("academicSessionId") REFERENCES "AcademicSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaidIdCard" ADD CONSTRAINT "PaidIdCard_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "IdCardOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The prices start at the defaults
INSERT INTO "PlatformSettings" ("id", "virtualCardPrice", "physicalCardPrice", "updatedAt")
VALUES (1, 1500, 2000, CURRENT_TIMESTAMP);

-- Cards already printed carry unsigned QR codes: they keep scanning until the end of the school's
-- current session (a year from now if the school has no current session)
UPDATE "School" s SET "legacyQrAcceptedUntil" = COALESCE(
  (SELECT a."endDate" + INTERVAL '1 day' FROM "AcademicSession" a WHERE a."schoolId" = s."id" AND a."isCurrent" = true ORDER BY a."endDate" DESC LIMIT 1),
  CURRENT_TIMESTAMP + INTERVAL '365 days'
);
