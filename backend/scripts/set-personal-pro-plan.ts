/**
 * Ativa plano Pro para um personal (testes / suporte).
 * Uso: cd backend && npx tsx scripts/set-personal-pro-plan.ts <email>
 */
import { PrismaClient } from '@prisma/client';

const UNLIMITED_STUDENTS = 999;
const email = process.argv[2]?.trim().toLowerCase();

if (!email) {
  console.error('Uso: npx tsx scripts/set-personal-pro-plan.ts <email>');
  process.exit(1);
}

const prisma = new PrismaClient();

async function main() {
  const personal = await prisma.personalTrainer.findUnique({ where: { email } });
  if (!personal) {
    console.error(`Personal não encontrado: ${email}`);
    process.exit(1);
  }

  const updated = await prisma.personalTrainer.update({
    where: { id: personal.id },
    data: { maxStudentsAllowed: UNLIMITED_STUDENTS },
    select: { id: true, name: true, email: true, maxStudentsAllowed: true },
  });

  console.log('Plano Pro aplicado:', updated);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
