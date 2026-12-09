-- "What's new" banners each person has skipped or tried. Additive only.

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "dismissedIntros" TEXT[] DEFAULT ARRAY[]::TEXT[];
