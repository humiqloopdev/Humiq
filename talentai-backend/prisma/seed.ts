import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  // Admin has no self-signup in the product flow (see diagram: "No self-signup —
  // admin logs in with a seeded account"). This is that seed.
  const adminEmail = process.env.SEED_SUPER_ADMIN_EMAIL || 'super.admin@talentai.com';
  const adminPassword = process.env.SEED_SUPER_ADMIN_PASSWORD || 'ChangeMe123!';

  const passwordHash = await bcrypt.hash(adminPassword, 12);

  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      passwordHash,
      fullName: 'Super Admin',
      role: Role.SUPER_ADMIN,
    },
  });

  // Sensible default AI provider config (admin can change via /admin/llm-settings)
  await prisma.llmSetting.upsert({
    where: { id: 'default-llm-setting' },
    update: {},
    create: {
      id: 'default-llm-setting',
      provider: process.env.DEFAULT_LLM_PROVIDER || 'gemini',
      model: process.env.DEFAULT_LLM_MODEL || 'gemini-3.1-flash-lite',
      endpoint: process.env.DEFAULT_LLM_ENDPOINT || 'https://generativelanguage.googleapis.com',
      apiKeyRef: 'DEFAULT_LLM_API_KEY',
      isActive: true,
    },
  });

  // Default scoring model weights (admin-tunable)
  await prisma.scoringModel.upsert({
    where: { id: 'default-scoring-model' },
    update: {},
    create: {
      id: 'default-scoring-model',
      name: 'Default match scoring',
      weights: { skillsMatch: 0.5, experienceLevel: 0.2, rateFit: 0.15, interviewScore: 0.15 },
      isActive: true,
    },
  });

  // Default interview question set (admin-tunable)
  await prisma.interviewConfig.upsert({
    where: { id: 'default-interview-config' },
    update: {},
    create: {
      id: 'default-interview-config',
      name: 'General screening (8 questions)',
      questionSet: {
        questions: [
          'Walk me through your most recent role and key responsibilities.',
          'Describe a challenging technical problem you solved recently.',
          'How do you approach working with ambiguous requirements?',
          'Tell me about a time you disagreed with a teammate. How did you resolve it?',
          'What tools/technologies are you strongest in, and why?',
          'How do you prioritize when everything feels urgent?',
          'Describe your ideal work environment and team structure.',
          'Why are you interested in this type of role?',
        ],
      },
      rubric: { criteria: ['communication', 'technical depth', 'problem solving', 'culture fit'] },
      isDefault: true,
    },
  });

  console.log(`Seeded super admin: ${adminEmail}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
