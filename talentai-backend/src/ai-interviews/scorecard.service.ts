import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { assertLlmConfigured, getProvider, REPORT_MODEL } from './lib/ai/registry';
import { withLlmContext } from './lib/ai/runtime';
import { friendlyAiError } from './lib/ai/friendly-error';
import { extractJson } from './lib/ai/extract-json';
import { getSessionOverallScore } from './lib/session-score';
import { buildScorecard, partialScorecard, type Scorecard } from './lib/scorecard';
import type { LLMMessage } from './lib/ai/types';

const MAX_TRANSCRIPT_CHARS = 24_000;

function buildPrompt(job: { title: string; description: string; requiredSkills: string[]; preferredSkills: string[]; experienceLevel: string }, transcript: string, summary: string | null): LLMMessage[] {
  return [
    {
      role: 'system',
      content: `You are an expert technical recruiter evaluating a candidate's AI interview for a specific job. Be fair, specific and evidence-based; only use what is in the transcript.

Job: ${job.title} (${job.experienceLevel})
Required skills: ${job.requiredSkills.join(', ') || 'n/a'}
Preferred skills: ${job.preferredSkills.join(', ') || 'n/a'}
Job description: ${job.description.slice(0, 2500)}
${summary ? `\nExisting interview report summary:\n${summary.slice(0, 2500)}\n` : ''}
Transcript:
${transcript}

Score each dimension from 0 to 100 for THIS job. Use null for a dimension the interview gave no evidence about.
Return VALID JSON ONLY (ASCII double quotes):
{
  "scores": { "technical": 0-100, "communication": 0-100, "problemSolving": 0-100, "analytical": 0-100, "domain": 0-100 },
  "strengths": ["specific strength"],
  "weaknesses": ["specific weakness"],
  "improvements": ["concrete area of improvement"],
  "summary": "one paragraph evaluation for the hiring team"
}`,
    },
  ];
}

/** AI evaluation scorecard for job interviews, plus the notifications that go with finishing one. */
@Injectable()
export class ScorecardService {
  private readonly logger = new Logger(ScorecardService.name);

  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  /** (Re)generates and stores the scorecard for a finished job-interview session. */
  async generate(sessionId: string): Promise<Scorecard> {
    const session = await this.prisma.aiInterviewSession.findUnique({
      where: { id: sessionId },
      include: { interview: { include: { job: true } }, messages: { orderBy: { timestamp: 'asc' } }, application: { include: { candidate: { select: { userId: true } }, job: { include: { employer: { select: { userId: true } } } } } } },
    });
    if (!session) throw new ServiceUnavailableException('Session not found');
    const job = session.interview.job;
    if (!job) throw new ServiceUnavailableException('This interview is not linked to a job.');

    const transcript = session.messages
      .filter((m) => m.contentType === 'TEXT' && m.role !== 'SYSTEM')
      .map((m) => `${m.role === 'USER' ? 'Candidate' : 'Interviewer'}: ${m.content}`)
      .join('\n\n')
      .slice(0, MAX_TRANSCRIPT_CHARS);

    let card: Scorecard;
    try {
      assertLlmConfigured();
      if (!transcript.trim()) throw new Error('empty transcript');
      const provider = getProvider(REPORT_MODEL);
      const res = await withLlmContext({ employerId: session.interview.employerId, sessionId, purpose: 'job_scorecard' }, () =>
        provider.generateResponse({ messages: buildPrompt(job, transcript, session.summary), temperature: 0.2, maxTokens: 4096, model: REPORT_MODEL }),
      );
      card = buildScorecard(extractJson<Record<string, any>>(res.content));
    } catch (e) {
      this.logger.warn(`Scorecard model call failed for ${sessionId}: ${friendlyAiError(e)}`);
      card = partialScorecard(getSessionOverallScore(session.insights as any), session.summary);
      // Nothing usable to show: leave the scorecard empty so the employer can retry instead of seeing a blank card.
      if (card.scores.overall == null) throw new ServiceUnavailableException('The AI evaluation is unavailable right now. Please try again shortly.');
    }

    await this.prisma.aiInterviewSession.update({ where: { id: sessionId }, data: { scorecard: card as any, scorecardAt: new Date() } });

    const app = session.application;
    if (app && !session.scorecardAt) {
      await this.notifications.notify({
        userId: app.job.employer.userId,
        type: 'SCORECARD_READY',
        title: 'New AI scorecard generated',
        body: `${app.fullName ?? session.participantName ?? 'A candidate'} · ${app.job.title}`,
        link: `/employer/recruitment/jobs/${app.jobId}`,
      });
    }
    return card;
  }

  /** Called when a job-interview session is completed: tells the employer and the candidate. */
  async onCompleted(sessionId: string): Promise<void> {
    try {
      const app = await this.prisma.application.findUnique({
        where: { aiSessionId: sessionId },
        include: { candidate: { select: { userId: true } }, job: { include: { employer: { select: { userId: true } } } } },
      });
      if (!app) return;
      const who = app.fullName ?? 'A candidate';
      await Promise.all([
        this.notifications.notify({ userId: app.job.employer.userId, type: 'INTERVIEW_COMPLETED', title: `${who} completed the AI interview`, body: app.job.title, link: `/employer/recruitment/jobs/${app.jobId}`, email: true }),
        this.notifications.notify({ userId: app.candidate.userId, type: 'INTERVIEW_COMPLETED_CANDIDATE', title: 'Your AI interview is complete', body: `Thanks for completing the interview for ${app.job.title}. The hiring team will review it.`, link: '/candidate/recruitment/applications' }),
      ]);
    } catch (e) {
      this.logger.warn(`Completion notification failed: ${(e as Error).message}`);
    }
  }
}
