ALTER TABLE "students"
ADD COLUMN IF NOT EXISTS "medicalReportUrl" TEXT,
ADD COLUMN IF NOT EXISTS "medicalConditionNote" TEXT,
ADD COLUMN IF NOT EXISTS "medicalReportUpdatedAt" TIMESTAMP(3);
