import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { assertLlmConfigured, getProvider, GENERATOR_MODEL } from './lib/ai/registry';
import { withLlmContext } from './lib/ai/runtime';
import { extractJson } from './lib/ai/extract-json';
import { buildGeneratorPrompt } from './lib/ai/prompts/generator';

const QUESTION_TYPES = new Set(['OPEN_ENDED', 'SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'CODING', 'WHITEBOARD', 'RESEARCH']);

const DEFAULT_CRITERIA = [
  { name: 'Technical Knowledge', description: 'Depth and accuracy of knowledge in the skills the job requires.' },
  { name: 'Problem-Solving Skills', description: 'How the candidate breaks down and solves unfamiliar problems.' },
  { name: 'Communication Skills', description: 'Clarity, structure and confidence when explaining ideas.' },
  { name: 'Analytical Thinking', description: 'Quality of reasoning, trade-off analysis and use of evidence.' },
  { name: 'Domain Knowledge', description: 'Understanding of the domain and practices of the role.' },
];

/** Used when the model is unavailable, so publishing a job never fails because of the AI provider. */
function fallbackQuestions(job: { title: string; requiredSkills: string[] }): { text: string; type: string; description?: string }[] {
  const skills = job.requiredSkills.slice(0, 3);
  return [
    { text: `Tell me about yourself and why you are interested in the ${job.title} role.`, type: 'OPEN_ENDED' },
    ...skills.map((s) => ({ text: `Describe a project where you used ${s}. What was your role and what was the outcome?`, type: 'OPEN_ENDED' })),
    { text: 'Walk me through a difficult problem you solved recently. How did you approach it?', type: 'OPEN_ENDED' },
    { text: 'Tell me about a time you had to explain a complex idea to someone non-technical.', type: 'OPEN_ENDED' },
    { text: 'Is there anything else you would like us to know about you?', type: 'OPEN_ENDED' },
  ];
}

export interface JobForInterview {
  id: string;
  employerId: string;
  title: string;
  description: string;
  responsibilities: string | null;
  qualifications: string | null;
  requiredSkills: string[];
  preferredSkills: string[];
  experienceLevel: string;
}

/** Creates (once) the AI interview that goes with a job posting. */
@Injectable()
export class JobInterviewService {
  private readonly logger = new Logger(JobInterviewService.name);

  constructor(private prisma: PrismaService) {}

  async ensureForJob(job: JobForInterview): Promise<string> {
    const existing = await this.prisma.aiInterview.findFirst({ where: { jobId: job.id }, select: { id: true } });
    if (existing) return existing.id;

    const generated = await this.tryGenerate(job);
    const questions = (generated?.questions?.length ? generated.questions : fallbackQuestions(job)).slice(0, 15);
    const criteria = Array.isArray(generated?.assessmentCriteria) && generated.assessmentCriteria.length ? generated.assessmentCriteria : DEFAULT_CRITERIA;

    const created = await this.prisma.aiInterview.create({
      data: {
        employerId: job.employerId,
        jobId: job.id,
        title: `${job.title} - AI Interview`,
        description: generated?.description || `Screening interview for the ${job.title} position.`,
        objective: generated?.objective || `Assess the candidate's fit for ${job.title}.`,
        assessmentCriteria: criteria as Prisma.InputJsonValue,
        // Application interviews are voice interviews; chat stays enabled as a text fallback.
        mode: 'VOICE',
        chatEnabled: true,
        voiceEnabled: true,
        requireInvite: true,
        isActive: true,
        publicSlug: null, // never listed as an open interview; candidates reach it only through their application
        timeLimitMinutes: Math.min(60, Math.max(10, Number(generated?.estimatedDurationMinutes) || 20)),
        requiredSkills: job.requiredSkills,
        experienceLevel: job.experienceLevel,
        publishedAt: new Date(),
        questions: {
          create: questions.map((q: any, i: number) => ({
            order: i,
            text: String(q.text),
            description: q.description ?? null,
            type: (QUESTION_TYPES.has(q.type) ? q.type : 'OPEN_ENDED') as any,
            options: q.options ?? Prisma.JsonNull,
            starterCode: q.starterCode ?? Prisma.JsonNull,
            followUpPrompts: Array.isArray(q.followUpPrompts) ? q.followUpPrompts : Prisma.JsonNull,
            timeLimitSeconds: typeof q.timeLimitSeconds === 'number' ? q.timeLimitSeconds : null,
            isRequired: q.isRequired !== false,
          })),
        },
      },
      select: { id: true },
    });
    return created.id;
  }

  private async tryGenerate(job: JobForInterview): Promise<Record<string, any> | null> {
    try {
      assertLlmConfigured();
      const provider = getProvider(GENERATOR_MODEL);
      const jd = [
        `Title: ${job.title} (${job.experienceLevel})`,
        `Required skills: ${job.requiredSkills.join(', ')}`,
        job.preferredSkills.length ? `Preferred skills: ${job.preferredSkills.join(', ')}` : '',
        `Description: ${job.description}`,
        job.responsibilities ? `Responsibilities: ${job.responsibilities}` : '',
        job.qualifications ? `Qualifications: ${job.qualifications}` : '',
      ].filter(Boolean).join('\n').slice(0, 6000);
      const messages = buildGeneratorPrompt(
        `A screening interview for the ${job.title} position. Assess technical knowledge, problem-solving, communication, analytical thinking and domain knowledge.`,
        20, 'en', jd, undefined, false,
      );
      const res = await withLlmContext({ employerId: job.employerId, purpose: 'job_interview_generate' }, () =>
        provider.generateResponse({ messages, temperature: 0.6, maxTokens: 8192, model: GENERATOR_MODEL }),
      );
      const parsed = extractJson<Record<string, any>>(res.content);
      return Array.isArray(parsed.questions) ? parsed : null;
    } catch (e) {
      this.logger.warn(`Job interview generation failed, using the default questions: ${(e as Error).message}`);
      return null;
    }
  }
}
