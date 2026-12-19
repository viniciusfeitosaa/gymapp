-- Período da ficha de treinos do aluno (início / fim)
ALTER TABLE "students" ADD COLUMN "workoutProgramStartDate" TIMESTAMP(3),
ADD COLUMN "workoutProgramEndDate" TIMESTAMP(3);
