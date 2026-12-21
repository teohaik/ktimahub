-- People on record without a login (e.g. leaseholders), plus personal details.

-- AlterEnum
ALTER TYPE "UserStatus" ADD VALUE 'NO_ACCOUNT';

-- AlterTable
ALTER TABLE "User"
  ADD COLUMN "firstName" TEXT,
  ADD COLUMN "lastName" TEXT,
  ADD COLUMN "fatherName" TEXT,
  ADD COLUMN "motherName" TEXT,
  ADD COLUMN "afm" TEXT,
  ADD COLUMN "idCardNumber" TEXT,
  ADD COLUMN "birthDate" DATE;

-- CreateIndex
CREATE UNIQUE INDEX "User_afm_key" ON "User"("afm");

-- Backfill: split today's free-text name. The last word is taken as the surname
-- (a guess; the admin can correct any row by editing it). The display name is
-- left unchanged here and becomes "lastName firstName" on the next edit.
UPDATE "User"
SET "lastName"  = substring(btrim("name") from '(\S+)$'),
    "firstName" = CASE
      WHEN btrim("name") ~ '\s' THEN regexp_replace(btrim("name"), '\s+\S+$', '')
      ELSE NULL
    END
WHERE "name" IS NOT NULL AND btrim("name") <> '';
