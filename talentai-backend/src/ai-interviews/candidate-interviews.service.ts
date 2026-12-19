import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { normalizeEmail } from './lib/participation';
import { candidateSkillList, matchSkills } from './lib/skills';

/** An interview is listed to candidates while it is published (has a share slug) and switched on. */
const OPEN = { isActive: true, publicSlug: { not: null }, jobId: null } as const;

const LISTING_SELECT = {
  id: true,
  title: true,
  description: true,
  objective: true,
  requiredSkills: true,
  experienceLevel: true,
  timeLimitMinutes: true,
  mode: true,
  chatEnabled: true,
  voiceEnabled: true,
  antiCheatingEnabled: true,
  language: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
  employer: { select: { companyName: true } },
  _count: { select: { questions: true } },
} as const;

type ListingRow = {
  id: string; title: string; description: string | null; objective: string | null; requiredSkills: string[];
  experienceLevel: string | null; timeLimitMinutes: number | null; mode: string; chatEnabled: boolean; voiceEnabled: boolean;
  antiCheatingEnabled: boolean; language: string; publishedAt: Date | null; createdAt: Date; updatedAt: Date;
  employer: { companyName: string | null }; _count: { questions: number };
};

function interviewType(row: Pick<ListingRow, 'chatEnabled' | 'voiceEnabled'>): string {
  if (row.voiceEnabled && row.chatEnabled) return 'Voice or text chat';
  if (row.voiceEnabled) return 'Voice interview';
  return 'Text chat interview';
}

/** What the candidate should know before starting; built from the interview's real settings. */
function instructionsFor(row: ListingRow): string[] {
  const out: string[] = [];
  out.push(row.timeLimitMinutes ? `The interview takes about ${row.timeLimitMinutes} minutes.` : 'There is no fixed time limit, but please finish in one sitting.');
  out.push(row._count.questions > 0
    ? `It has ${row._count.questions} question${row._count.questions === 1 ? '' : 's'} and is conducted by an AI interviewer.`
    : 'It is conducted by an AI interviewer.');
  if (row.voiceEnabled) out.push('Find a quiet place and allow microphone access when your browser asks. You can mute at any time.');
  if (row.antiCheatingEnabled) out.push('Camera and screen sharing may be required, and tab switching and pasting are recorded.');
  out.push('Use the latest version of Chrome and keep this tab open until you finish.');
  out.push('You can take each interview only once with the same email address.');
  return out;
}

@Injectable()
export class CandidateInterviewsService {
  constructor(private prisma: PrismaService) {}

  private async profileFor(userId: string) {
    return this.prisma.candidateProfile.findUnique({ where: { userId }, select: { skillTags: true, resumeParsedSkills: true, experienceLevel: true } });
  }

  private shape(row: ListingRow, skills: string[], takenIds: Set<string>) {
    const match = matchSkills(row.requiredSkills, skills);
    return {
      id: row.id,
      title: row.title,
      companyName: row.employer.companyName,
      description: row.description,
      requiredSkills: row.requiredSkills,
      experienceLevel: row.experienceLevel,
      durationMinutes: row.timeLimitMinutes,
      interviewType: interviewType(row),
      questionCount: row._count.questions,
      status: 'OPEN' as const,
      publishedAt: (row.publishedAt ?? row.createdAt).toISOString(),
      createdAt: row.createdAt.toISOString(),
      alreadyTaken: takenIds.has(row.id),
      ...match,
    };
  }

  /** Interviews that were already taken with the candidate's account email (for a "Taken" badge only; the server still decides on attend). */
  private async takenBy(userId: string, ids: string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    const email = normalizeEmail(user?.email);
    if (!email) return new Set();
    const rows = await this.prisma.aiInterviewParticipation.findMany({ where: { emailNormalized: email, interviewId: { in: ids } }, select: { interviewId: true } });
    return new Set(rows.map((r) => r.interviewId));
  }

  /**
   * Open interviews ranked by how well they match the candidate's skills. By default only interviews that share at least one
   * skill are returned; `all` returns every open interview (matches still come first).
   */
  async list(userId: string, opts: { all?: boolean } = {}) {
    const [profile, rows] = await Promise.all([
      this.profileFor(userId),
      this.prisma.aiInterview.findMany({
        where: OPEN,
        select: LISTING_SELECT,
        orderBy: [{ publishedAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
      }),
    ]);
    const skills = candidateSkillList(profile);
    const taken = await this.takenBy(userId, rows.map((r) => r.id));
    const shaped = rows.map((r) => this.shape(r as ListingRow, skills, taken));
    const visible = opts.all ? shaped : shaped.filter((i) => i.matchedSkills.length > 0);
    visible.sort((a, b) => b.matchPercent - a.matchPercent || b.publishedAt.localeCompare(a.publishedAt));
    return { candidateSkills: skills, total: shaped.length, interviews: visible };
  }

  async detail(userId: string, id: string) {
    const row = await this.prisma.aiInterview.findFirst({ where: { id, ...OPEN }, select: LISTING_SELECT });
    if (!row) throw new NotFoundException('This interview is no longer open.');
    const profile = await this.profileFor(userId);
    const taken = await this.takenBy(userId, [id]);
    return {
      ...this.shape(row as ListingRow, candidateSkillList(profile), taken),
      objective: row.objective,
      language: row.language,
      instructions: instructionsFor(row as ListingRow),
    };
  }
}
