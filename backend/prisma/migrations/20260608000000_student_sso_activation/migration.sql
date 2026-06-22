-- CreateEnum
CREATE TYPE "StudentActivationStatus" AS ENUM ('PENDING', 'ACTIVE');

-- AlterTable
ALTER TABLE "students" ADD COLUMN "firebaseUid" TEXT,
ADD COLUMN "authProvider" TEXT,
ADD COLUMN "activationStatus" "StudentActivationStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN "linkedAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "students_firebaseUid_key" ON "students"("firebaseUid");

-- Existing students without Firebase UID stay PENDING until they bind via SSO
UPDATE "students" SET "activationStatus" = 'PENDING' WHERE "firebaseUid" IS NULL;
