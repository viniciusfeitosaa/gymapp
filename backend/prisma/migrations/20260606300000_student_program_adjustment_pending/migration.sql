-- Ajuste pendente quando o programa de treino expira
ALTER TABLE "students" ADD COLUMN "workoutProgramAdjustmentPending" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "students" ADD COLUMN "workoutProgramExpiryNotifiedEndDate" TIMESTAMP(3);
