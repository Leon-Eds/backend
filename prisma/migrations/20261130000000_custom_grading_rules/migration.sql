-- Grade labels become free text so schools can use their own scales (A1, B2, A+, ...).
-- Columns are converted in place so existing grades and rules are kept.

-- DropIndex
DROP INDEX "GradingRule_schoolId_grade_key";

-- AlterTable
ALTER TABLE "GradingRule" ADD COLUMN "classId" UUID;
ALTER TABLE "GradingRule" ALTER COLUMN "grade" TYPE VARCHAR(10) USING "grade"::text;

-- AlterTable
ALTER TABLE "Score" ALTER COLUMN "grade" TYPE VARCHAR(10) USING "grade"::text;

-- DropEnum
DROP TYPE "Grade";

-- CreateIndex
CREATE INDEX "GradingRule_schoolId_classId_idx" ON "GradingRule"("schoolId", "classId");

-- CreateIndex
CREATE UNIQUE INDEX "GradingRule_schoolId_classId_grade_key" ON "GradingRule"("schoolId", "classId", "grade");

-- AddForeignKey
ALTER TABLE "GradingRule" ADD CONSTRAINT "GradingRule_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE;
