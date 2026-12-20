import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import type { Request, Response } from 'express';
import { PrismaService } from '../common/prisma/prisma.service';
import { isOpenForApplications } from './job-input';
import { classifyImpression, isBotUserAgent } from './recruitment.util';
import { buildFacets, parseFilters, passes, popularTitles, searchTerms, sortJobs, summarize } from './job-search';
import { shapeJob, type JobRow } from './shape';

export interface PublicJobQuery {
  search?: string;
  skills?: string;
  location?: string;
  cities?: string;
  posted?: string;
  experience?: string;
  type?: string;
  workMode?: string;
  department?: string;
  sort?: string;
  page?: string;
  pageSize?: string;
}

const EMPLOYER_SELECT = { companyName: true, logoUrl: true, industry: true, website: true, headquarters: true, companySize: true, description: true } as const;

const VISITOR_COOKIE = 'hq_vid';

/** Only published jobs that have not passed their deadline. */
function openWhere(now = new Date()): Prisma.JobWhereInput {
  const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  return { status: 'ACTIVE', OR: [{ deadline: null }, { deadline: { gte: startOfToday } }] };
}

function shapePublic(j: JobRow & { employer: { companyName: string | null; logoUrl: string | null; industry: string | null } }) {
  const s = shapeJob(j);
  return {
    id: s.id,
    jobCode: s.jobCode,
    title: s.title,
    companyName: s.companyName ?? j.employer.companyName,
    logoUrl: j.employer.logoUrl,
    department: s.department,
    category: s.category,
    employmentType: s.employmentType,
    workMode: s.workMode,
    location: s.location,
    experienceLevel: s.experienceLevel,
    minExperience: s.minExperience,
    maxExperience: s.maxExperience,
    requiredSkills: s.requiredSkills,
    preferredSkills: s.preferredSkills,
    salaryFrom: s.salaryFrom,
    salaryTo: s.salaryTo,
    salaryCurrency: s.salaryCurrency,
    salaryPeriod: s.salaryPeriod,
    openings: s.openings,
    deadline: s.deadline,
    publishedAt: s.publishedAt ?? j.createdAt,
    summary: summarize(j.description),
  };
}

/** Candidate-facing job board and job impression tracking. */
@Injectable()
export class PublicJobsService {
  constructor(private prisma: PrismaService) {}

  async search(q: PublicJobQuery) {
    const where: Prisma.JobWhereInput = { AND: [openWhere()] };
    const and = where.AND as Prisma.JobWhereInput[];
    // Postgres text cannot hold NUL characters; strip them so odd input can never cause a server error.
    const search = q.search?.replace(/\u0000/g, '').trim();
    if (search) {
      const s = search;
      and.push({ OR: [{ title: { contains: s, mode: 'insensitive' } }, { description: { contains: s, mode: 'insensitive' } }, { companyName: { contains: s, mode: 'insensitive' } }, { department: { contains: s, mode: 'insensitive' } }] });
    }

    // Text search runs in the database; the facet filters, counts and sorting run here so every option can show its own count.
    const rows = await this.prisma.job.findMany({ where, include: { employer: { select: EMPLOYER_SELECT } }, orderBy: [{ publishedAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }], take: 1000 });
    const filters = parseFilters(q as Record<string, string | undefined>);
    const matching = rows.filter((j) => passes(j, filters));
    const sorted = sortJobs(matching, q.sort, [...searchTerms(search), ...filters.skills]);

    const page = Math.max(1, parseInt(q.page ?? '1', 10) || 1);
    const pageSize = Math.min(50, Math.max(1, parseInt(q.pageSize ?? '20', 10) || 20));
    return {
      items: sorted.slice((page - 1) * pageSize, page * pageSize).map((j) => shapePublic(j)),
      total: sorted.length,
      page,
      pageSize,
      facets: {
        ...buildFacets(rows, filters),
        // kept for older callers
        departments: [...new Set(rows.map((r) => r.department).filter((x): x is string => !!x))].sort(),
        locations: [...new Set(rows.map((r) => r.location).filter((x): x is string => !!x))].sort(),
      },
    };
  }

  /** Open job count plus the most common job titles, for the home page tags. Counts come from live published jobs only. */
  async popular(limit = 8) {
    const rows = await this.prisma.job.findMany({ where: openWhere(), select: { title: true } });
    return { total: rows.length, titles: popularTitles(rows.map((r) => r.title), limit) };
  }

  async detail(id: string) {
    const job = await this.prisma.job.findFirst({ where: { id, ...openWhere() }, include: { employer: { select: EMPLOYER_SELECT } } });
    if (!job || !isOpenForApplications(job)) throw new NotFoundException('This job is no longer available');
    return {
      ...shapePublic(job),
      description: job.description,
      responsibilities: job.responsibilities,
      qualifications: job.qualifications,
      company: {
        name: job.companyName ?? job.employer.companyName,
        industry: job.employer.industry,
        website: job.employer.website,
        headquarters: job.employer.headquarters,
        size: job.employer.companySize,
        about: job.employer.description,
      },
    };
  }

  /**
   * Counts a job-detail view. The visitor is identified by a first-party cookie (set here), so a refresh inside 30 minutes
   * is not counted again, a return visit counts as another view but not another unique visitor, and bots are ignored.
   */
  async recordImpression(jobId: string, req: Request, res: Response) {
    if (isBotUserAgent(req.headers['user-agent'])) return { counted: false, reason: 'bot' };
    const job = await this.prisma.job.findFirst({ where: { id: jobId, ...openWhere() }, select: { id: true } });
    if (!job) throw new NotFoundException('Job not found');

    let visitorId = req.cookies?.[VISITOR_COOKIE] as string | undefined;
    if (!visitorId || !/^[a-f0-9-]{36}$/.test(visitorId)) {
      visitorId = randomUUID();
      res.cookie(VISITOR_COOKIE, visitorId, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 365 * 86_400_000 });
    }
    // Stored as a hash so the table holds no raw identifier.
    const visitorKey = createHash('sha256').update(`${process.env.AUTH_SECRET ?? 'hq'}:${visitorId}`).digest('hex').slice(0, 32);

    const previous = await this.prisma.jobImpression.findMany({ where: { jobId, visitorKey }, select: { createdAt: true }, orderBy: { createdAt: 'desc' }, take: 1 });
    const verdict = classifyImpression(previous);
    if (!verdict.count) return { counted: false, reason: 'recent' };
    await this.prisma.jobImpression.create({ data: { jobId, visitorKey, isUnique: verdict.unique } });
    return { counted: true, unique: verdict.unique };
  }
}
