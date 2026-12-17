-- Cookieless page-view counts for the public website. Additive only.

-- CreateTable
CREATE TABLE "PageView" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "path" VARCHAR(300) NOT NULL,
    "referrer" VARCHAR(200),
    "visitorId" VARCHAR(16) NOT NULL,
    "country" VARCHAR(2),
    "device" VARCHAR(10) NOT NULL,
    "browser" VARCHAR(20) NOT NULL,
    "os" VARCHAR(20) NOT NULL,

    CONSTRAINT "PageView_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PageView_createdAt_idx" ON "PageView"("createdAt");
