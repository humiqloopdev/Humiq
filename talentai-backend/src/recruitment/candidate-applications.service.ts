import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { AiService } from '../ai/ai.service';
import { NotificationsService } from '../notifications/notifications.service';
import { JobInterviewService } from '../ai-interviews/job-interview.service';
import { SessionsService } from '../ai-interviews/sessions.service';
import { isValidEmail, normalizeEmail } from '../ai-interviews/lib/participation';
import { cleanSkills, isOpenForApplications } from './job-input';
import { scorecardOf, sessionSummary } from './shape';

const JOB_CARD_SELECT = {
  id: true, jobCode: true, title: true, companyName: true, location: true, workMode: true, commitmentType: true, status: true, deadline: true,
  employer: { select: { companyName: true } },
} satisfies Prisma.JobSelect;

const APP_INCLUDE = {
  job: { select: JOB_CARD_SELECT },
  aiSession: { select: { id: true, status: true, lastActivityAt: true, startedAt: true, completedAt: true, totalDurationSeconds: true, scorecard: true } },
} satisfies Prisma.ApplicationInclude;

type AppRow = Prisma.ApplicationGetPayload<{ include: typeof APP_INCLUDE }>;

const appendHistory = (current: unknown, status: string, by: string, note?: string): Prisma.InputJsonValue => {
  const list = Array.isArray(current) ? current : [];
  return [...list, { status, at: new Date().toISOString(), by, ...(note ? { note } : {}) }] as Prisma.InputJsonValue;
};

/** What a candidate sees of their own scorecard: scores and feedback, but not the employer-facing hiring recommendation. */
function candidateScorecard(session: AppRow['aiSession']) {
  const card = scorecardOf(session);
  if (!card) return null;
  const { recommendation: _hidden, ...rest } = card;
  return rest;
}

function shapeApplication(a: AppRow) {
  return {
    id: a.id,
    status: a.status,
    appliedAt: a.appliedAt,
    updatedAt: a.updatedAt,
    history: a.statusHistory,
    job: {
      id: a.job.id,
      jobCode: a.job.jobCode,
      title: a.job.title,
      companyName: a.job.companyName ?? a.job.employer.companyName,
      location: a.job.location,
      workMode: a.job.workMode,
      employmentType: a.job.commitmentType,
      open: isOpenForApplications({ status: a.job.status, deadline: a.job.deadline }),
    },
    interview: { ...sessionSummary(a.aiSession), sessionId: a.aiSession?.id ?? null },
    scorecard: candidateScorecard(a.aiSession),
  };
}

@Injectable()
export class CandidateApplicationsService {
  private readonly logger = new Logger(CandidateApplicationsService.name);

  constructor(
    private prisma: PrismaService,
    private ai: AiService,
    private notifications: NotificationsService,
    private jobInterviews: JobInterviewService,
    private sessions: SessionsService,
  ) {}

  private async profileFor(userId: string) {
    const profile = await this.prisma.candidateProfile.findUnique({ where: { userId }, include: { user: { select: { fullName: true, email: true, phone: true } } } });
    if (!profile) throw new NotFoundException('Candidate profile not found');
    return profile;
  }

  /** Values to pre-fill the application form with. */
  async prefill(userId: string) {
    const p = await this.profileFor(userId);
    const parsed = (p.resumeParsedSkills as { skills?: string[] } | string[] | null) ?? null;
    const parsedSkills = Array.isArray(parsed) ? parsed : parsed?.skills ?? [];
    return {
      fullName: p.user.fullName,
      email: p.user.email,
      phone: p.user.phone ?? '',
      currentDesignation: p.primaryRole ?? '',
      skills: cleanSkills([...p.skillTags, ...parsedSkills]),
      hasResume: !!p.resumeUrl,
    };
  }

  /** Has the signed-in candidate applied to this job? Used by the job details page. */
  async statusForJob(userId: string, jobId: string) {
    const p = await this.profileFor(userId);
    const a = await this.prisma.application.findUnique({ where: { jobId_candidateId: { jobId, candidateId: p.id } }, select: { id: true, status: true } });
    return { applied: !!a, applicationId: a?.id ?? null, status: a?.status ?? null };
  }

  async apply(userId: string, jobId: string, body: Record<string, any>, file?: Express.Multer.File) {
    const p = await this.profileFor(userId);

    const job = await this.prisma.job.findUnique({ where: { id: jobId }, include: { employer: { select: { userId: true } } } });
    if (!job || !isOpenForApplications(job)) throw new NotFoundException('This job is not accepting applications');

    // One application per candidate per job, enforced here for a clear message and by the database unique index for races.
    const existing = await this.prisma.application.findUnique({ where: { jobId_candidateId: { jobId, candidateId: p.id } }, select: { id: true } });
    if (existing) throw new ConflictException('You have already applied for this job.');

    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const email = normalizeEmail(body.email);
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const skills = cleanSkills(body.skills);
    const totalExperience = body.totalExperience === '' || body.totalExperience == null ? NaN : Number(body.totalExperience);
    if (fullName.length < 2) throw new BadRequestException('Enter your full name');
    if (!isValidEmail(email)) throw new BadRequestException('Enter a valid email address');
    if (phone.replace(/\D/g, '').length < 7) throw new BadRequestException('Enter a valid phone number');
    if (!Number.isFinite(totalExperience) || totalExperience < 0 || totalExperience > 60) throw new BadRequestException('Enter your total experience in years (0 to 60)');
    if (!skills.length) throw new BadRequestException('Add at least one relevant skill');
    const resumePath = file?.path ?? p.resumeUrl;
    if (!resumePath) throw new BadRequestException('Upload your resume (PDF, DOC or DOCX)');

    let aiMatchScore: number | null = null;
    try {
      aiMatchScore = await this.ai.matchScore({ ...p, skillTags: skills } as any, job);
    } catch (e) {
      this.logger.warn(`Match score failed: ${(e as Error).message}`);
    }

    let application;
    try {
      application = await this.prisma.application.create({
        data: {
          jobId,
          candidateId: p.id,
          aiMatchScore,
          fullName,
          email,
          phone,
          skills,
          totalExperience,
          currentCompany: typeof body.currentCompany === 'string' ? body.currentCompany.trim().slice(0, 160) || null : null,
          currentDesignation: typeof body.currentDesignation === 'string' ? body.currentDesignation.trim().slice(0, 160) || null : null,
          coverNote: typeof body.coverNote === 'string' ? body.coverNote.trim().slice(0, 2000) || null : null,
          resumeUrl: resumePath,
          statusHistory: appendHistory([], 'APPLIED', 'candidate'),
        },
        include: APP_INCLUDE,
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('You have already applied for this job.');
      throw e;
    }

    // The job's AI interview normally exists from publish time; make sure it does for older jobs. Never blocks the application.
    let interviewReady = true;
    try {
      await this.jobInterviews.ensureForJob({ ...job });
    } catch (e) {
      interviewReady = false;
      this.logger.warn(`AI interview not ready for job ${jobId}: ${(e as Error).message}`);
    }

    await Promise.all([
      this.notifications.notify({
        userId: job.employer.userId, type: 'NEW_APPLICATION', email: true,
        title: 'New candidate application received', body: `${fullName} applied for ${job.title}`, link: `/employer/recruitment/jobs/${jobId}`,
      }),
      this.notifications.notify({
        userId, type: 'APPLICATION_SUBMITTED', email: true,
        title: 'Application submitted', body: `Your application for ${job.title} was received.`, link: '/candidate/recruitment/applications',
      }),
      interviewReady
        ? this.notifications.notify({
            userId, type: 'INTERVIEW_INVITATION',
            title: 'AI interview invitation', body: `Complete the AI interview for ${job.title} to finish your application.`, link: '/candidate/recruitment/applications',
          })
        : Promise.resolve(),
    ]);

    return { application: shapeApplication(application), interviewAvailable: interviewReady };
  }

  async list(userId: string) {
    const p = await this.profileFor(userId);
    const rows = await this.prisma.application.findMany({ where: { candidateId: p.id }, include: APP_INCLUDE, orderBy: { appliedAt: 'desc' } });
    return { items: rows.map(shapeApplication) };
  }

  private async owned(userId: string, id: string) {
    const p = await this.profileFor(userId);
    const a = await this.prisma.application.findFirst({ where: { id, candidateId: p.id }, include: APP_INCLUDE });
    if (!a) throw new NotFoundException('Application not found');
    return { p, a };
  }

  async get(userId: string, id: string) {
    const { a } = await this.owned(userId, id);
    return shapeApplication(a);
  }

  /** Starts (or resumes) the AI interview for an application. The candidate then continues in the existing interview room. */
  async startInterview(userId: string, id: string) {
    const { p, a } = await this.owned(userId, id);
    if (['REJECTED', 'WITHDRAWN', 'HIRED'].includes(a.status)) throw new BadRequestException('This application is closed.');

    if (a.aiSession) {
      if (a.aiSession.status === 'COMPLETED') throw new ConflictException('You have already completed this interview.');
      return { sessionId: a.aiSession.id, resumed: true };
    }

    const job = await this.prisma.job.findUnique({ where: { id: a.job.id } });
    if (!job) throw new NotFoundException('Job not found');
    const interviewId = await this.jobInterviews.ensureForJob({ ...job });

    const app = await this.prisma.application.findUniqueOrThrow({ where: { id } });
    const { sessionId } = await this.sessions.startForJob(interviewId, app.email ?? '', app.fullName, {
      source: 'job-application',
      applicationId: id,
      skills: app.skills,
      totalExperience: app.totalExperience,
      currentCompany: app.currentCompany,
      currentDesignation: app.currentDesignation,
      candidateId: p.id,
    });
    await this.prisma.application.update({
      where: { id },
      data: { aiSessionId: sessionId, statusHistory: appendHistory(app.statusHistory, 'INTERVIEW_STARTED', 'candidate') },
    });
    return { sessionId, resumed: false };
  }

  async withdraw(userId: string, id: string) {
    const { a } = await this.owned(userId, id);
    if (a.status === 'WITHDRAWN') return { id, status: a.status };
    if (a.status === 'HIRED') throw new BadRequestException('A hired application cannot be withdrawn.');
    const app = await this.prisma.application.findUniqueOrThrow({ where: { id } });
    await this.prisma.application.update({ where: { id }, data: { status: 'WITHDRAWN', statusHistory: appendHistory(app.statusHistory, 'WITHDRAWN', 'candidate') } });
    return { id, status: 'WITHDRAWN' };
  }
}
