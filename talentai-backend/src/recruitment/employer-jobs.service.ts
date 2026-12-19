import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { JobInterviewService } from '../ai-interviews/job-interview.service';
import { formatJobCode, parseJobInput } from './job-input';
import { average, overallOf, shapeJob, type JobRow } from './shape';

export interface JobListQuery {
  search?: string;
  status?: string;
  type?: string;
  sort?: string;
  dir?: string;
  page?: string;
  pageSize?: string;
}

/** Employer side of Job Management: create, edit, publish, duplicate, close and list with live metrics. */
@Injectable()
export class EmployerJobsService {
  private readonly logger = new Logger(EmployerJobsService.name);

  constructor(
    private prisma: PrismaService,
    private jobInterviews: JobInterviewService,
  ) {}

  async employerFor(userId: string) {
    const profile = await this.prisma.employerProfile.findUnique({ where: { userId }, select: { id: true, companyName: true } });
    if (!profile) throw new NotFoundException('Employer profile not found');
    return profile;
  }

  async ownedJob(userId: string, jobId: string) {
    const employer = await this.employerFor(userId);
    const job = await this.prisma.job.findFirst({ where: { id: jobId, employerId: employer.id } });
    if (!job) throw new NotFoundException('Job not found');
    return { employer, job };
  }

  private async nextJobCode(): Promise<string> {
    const year = new Date().getFullYear();
    const count = await this.prisma.job.count({ where: { jobCode: { startsWith: `JOB-${year}-` } } });
    return formatJobCode(year, count + 1);
  }

  /** Creates the AI interview for a published job. Never blocks publishing: candidates can still apply, and it is retried at apply time. */
  private async prepareInterview(job: JobRow & { employerId: string }) {
    try {
      await this.jobInterviews.ensureForJob({ ...job });
    } catch (e) {
      this.logger.warn(`Could not prepare the AI interview for job ${job.id}: ${(e as Error).message}`);
    }
  }

  /** Publishing a job is the "launch" step of employer onboarding, so the first published job completes it (as the older launch flow did). */
  private async markOnboarded(employerId: string) {
    await this.prisma.employerProfile.updateMany({ where: { id: employerId, onboardingCompleted: false }, data: { onboardingCompleted: true, onboardingStep: 4 } });
  }

  async create(userId: string, body: Record<string, any>) {
    const employer = await this.employerFor(userId);
    const publish = body.publish === true;
    const data = parseJobInput(body, { publish });

    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const job = await this.prisma.job.create({
          data: {
            ...data,
            companyName: data.companyName ?? employer.companyName,
            employerId: employer.id,
            jobCode: await this.nextJobCode().then((c) => (attempt ? formatJobCode(new Date().getFullYear(), Number(c.split('-')[2]) + attempt) : c)),
            status: publish ? 'ACTIVE' : 'DRAFT',
            publishedAt: publish ? new Date() : null,
          },
        });
        if (publish) { await this.markOnboarded(employer.id); await this.prepareInterview(job); }
        return shapeJob(job);
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002' && attempt < 4) continue; // job code collision, try the next number
        throw e;
      }
    }
    throw new BadRequestException('Could not allocate a job ID, please try again');
  }

  async get(userId: string, jobId: string) {
    const { job } = await this.ownedJob(userId, jobId);
    const [metrics, interview] = await Promise.all([this.metricsFor([jobId]), this.prisma.aiInterview.findFirst({ where: { jobId }, select: { id: true, _count: { select: { questions: true } } } })]);
    return { ...shapeJob(job), metrics: metrics.get(jobId) ?? emptyMetrics(), aiInterview: interview ? { id: interview.id, questionCount: interview._count.questions } : null };
  }

  async update(userId: string, jobId: string, body: Record<string, any>) {
    const { employer, job } = await this.ownedJob(userId, jobId);
    const publish = body.publish === true;
    // Editing a live job keeps it fully valid; closing/draft edits are lenient.
    const data = parseJobInput(body, { publish: publish || job.status === 'ACTIVE' });
    const updated = await this.prisma.job.update({
      where: { id: jobId },
      data: {
        ...data,
        companyName: data.companyName ?? employer.companyName,
        ...(publish ? { status: 'ACTIVE', publishedAt: job.publishedAt ?? new Date() } : {}),
      },
    });
    if (publish) { await this.markOnboarded(employer.id); await this.prepareInterview(updated); }
    return shapeJob(updated);
  }

  async setStatus(userId: string, jobId: string, status: string) {
    const { employer, job } = await this.ownedJob(userId, jobId);
    if (!['PUBLISHED', 'CLOSED', 'DRAFT'].includes(status)) throw new BadRequestException('Status must be DRAFT, PUBLISHED or CLOSED');
    if (status === 'PUBLISHED') {
      parseJobInput({ ...shapeJob(job), rateFrom: job.rateFrom, rateTo: job.rateTo, commitmentType: job.commitmentType }, { publish: true });
    }
    const updated = await this.prisma.job.update({
      where: { id: jobId },
      data: { status: status === 'PUBLISHED' ? 'ACTIVE' : status === 'CLOSED' ? 'CLOSED' : 'DRAFT', ...(status === 'PUBLISHED' ? { publishedAt: job.publishedAt ?? new Date() } : {}) },
    });
    if (status === 'PUBLISHED') { await this.markOnboarded(employer.id); await this.prepareInterview(updated); }
    return shapeJob(updated);
  }

  async duplicate(userId: string, jobId: string) {
    const { job } = await this.ownedJob(userId, jobId);
    const { id: _id, jobCode: _code, createdAt: _c, updatedAt: _u, publishedAt: _p, deadline: _d, status: _s, ...rest } = job;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const copy = await this.prisma.job.create({
          data: { ...rest, title: `${job.title} (Copy)`, jobCode: await this.nextJobCode().then((c) => formatJobCode(new Date().getFullYear(), Number(c.split('-')[2]) + attempt)), status: 'DRAFT', deadline: null, publishedAt: null },
        });
        return shapeJob(copy);
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002' && attempt < 4) continue;
        throw e;
      }
    }
    throw new BadRequestException('Could not allocate a job ID, please try again');
  }

  async remove(userId: string, jobId: string) {
    const { job } = await this.ownedJob(userId, jobId);
    const applications = await this.prisma.application.count({ where: { jobId } });
    if (applications > 0) throw new BadRequestException('This job already has applications. Close it instead of deleting it.');
    if (job.status === 'ACTIVE') throw new BadRequestException('Close the job before deleting it.');
    await this.prisma.job.delete({ where: { id: jobId } });
    return { success: true };
  }

  /** Per-job counters for the listing: impressions, applications, AI interviews completed and the average AI score. */
  async metricsFor(jobIds: string[]): Promise<Map<string, ReturnType<typeof emptyMetrics>>> {
    const out = new Map<string, ReturnType<typeof emptyMetrics>>();
    if (!jobIds.length) return out;
    const [views, uniques, apps] = await Promise.all([
      this.prisma.jobImpression.groupBy({ by: ['jobId'], where: { jobId: { in: jobIds } }, _count: { _all: true } }),
      this.prisma.jobImpression.groupBy({ by: ['jobId'], where: { jobId: { in: jobIds }, isUnique: true }, _count: { _all: true } }),
      this.prisma.application.findMany({ where: { jobId: { in: jobIds } }, select: { jobId: true, status: true, aiSession: { select: { status: true, scorecard: true } } } }),
    ]);
    for (const id of jobIds) out.set(id, emptyMetrics());
    for (const v of views) out.get(v.jobId)!.impressions = v._count._all;
    for (const u of uniques) out.get(u.jobId)!.uniqueVisitors = u._count._all;
    const scores = new Map<string, (number | null)[]>();
    for (const a of apps) {
      const m = out.get(a.jobId)!;
      m.applications++;
      if (['SHORTLISTED', 'INTERVIEW_SCHEDULED', 'OFFER_RECEIVED', 'HIRED'].includes(a.status)) m.shortlisted++;
      if (a.aiSession?.status === 'COMPLETED') {
        m.interviewsCompleted++;
        scores.set(a.jobId, [...(scores.get(a.jobId) ?? []), overallOf(a.aiSession)]);
      }
    }
    for (const [id, list] of scores) out.get(id)!.avgScore = average(list);
    return out;
  }

  async list(userId: string, q: JobListQuery) {
    const employer = await this.employerFor(userId);
    const where: Prisma.JobWhereInput = { employerId: employer.id };
    if (q.status && ['DRAFT', 'PUBLISHED', 'CLOSED'].includes(q.status)) {
      where.status = q.status === 'PUBLISHED' ? 'ACTIVE' : q.status === 'DRAFT' ? 'DRAFT' : { in: ['CLOSED', 'PAUSED'] };
    }
    if (q.type) where.commitmentType = q.type as any;
    const search = q.search?.replace(/\u0000/g, '').trim();
    if (search) {
      const s = search;
      where.OR = [
        { title: { contains: s, mode: 'insensitive' } },
        { jobCode: { contains: s, mode: 'insensitive' } },
        { department: { contains: s, mode: 'insensitive' } },
        { location: { contains: s, mode: 'insensitive' } },
      ];
    }
    const jobs = await this.prisma.job.findMany({ where, orderBy: { createdAt: 'desc' }, take: 1000 });
    const metrics = await this.metricsFor(jobs.map((j) => j.id));

    let rows = jobs.map((j) => ({ ...shapeJob(j), metrics: metrics.get(j.id) ?? emptyMetrics() }));
    const dir = q.dir === 'asc' ? 1 : -1;
    const key = q.sort ?? 'createdAt';
    const val = (r: (typeof rows)[number]): number | string => {
      switch (key) {
        case 'title': return r.title.toLowerCase();
        case 'deadline': return r.deadline ? +r.deadline : 0;
        case 'publishedAt': return r.publishedAt ? +r.publishedAt : 0;
        case 'impressions': return r.metrics.impressions;
        case 'applications': return r.metrics.applications;
        case 'score': return r.metrics.avgScore ?? -1;
        default: return +r.createdAt;
      }
    };
    rows = rows.sort((a, b) => (val(a) < val(b) ? -dir : val(a) > val(b) ? dir : 0));

    const page = Math.max(1, parseInt(q.page ?? '1', 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(q.pageSize ?? '10', 10) || 10));
    const counts = { all: 0, DRAFT: 0, PUBLISHED: 0, CLOSED: 0 } as Record<string, number>;
    for (const r of rows) { counts.all++; counts[r.status]++; }
    return { items: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, page, pageSize, counts };
  }
}

export function emptyMetrics() {
  return { impressions: 0, uniqueVisitors: 0, applications: 0, shortlisted: 0, interviewsCompleted: 0, avgScore: null as number | null };
}
