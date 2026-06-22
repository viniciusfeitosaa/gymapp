/**
 * One-off: garante activationStatus PENDING para alunos sem firebaseUid.
 * Uso: npx tsx scripts/migrate-students-to-pending.ts
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const result = await prisma.student.updateMany({
    where: { firebaseUid: null, activationStatus: 'ACTIVE' },
    data: { activationStatus: 'PENDING' },
  });
  console.log(`Atualizados ${result.count} aluno(s) para PENDING.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
