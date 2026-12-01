-- When an admin skips the "set up grading" banner it stays hidden for the whole school.

-- AlterTable
ALTER TABLE "School" ADD COLUMN     "gradingGuideDismissedAt" TIMESTAMP(3);
