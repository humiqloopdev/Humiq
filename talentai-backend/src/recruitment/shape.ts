import type { Scorecard } from '../ai-interviews/lib/scorecard';
import { interviewState } from '../ai-interviews/lib/scorecard';

/** Scorecard stored on a session, or null when none was generated yet. */
export function scorecardOf(session: { scorecard?: unknown } | null | undefined): Scorecard | null {
  const c = session?.scorecard as Scorecard | null | undefined;
  return c && typeof c === 'object' && 'scores' in c ? c : null;
}

export function overallOf(session: { scorecard?: unknown } | null | undefined): number | null {
  return scorecardOf(session)?.scores?.overall ?? null;
}

export function average(values: (number | null | undefined)[]): number | null {
  const v = values.filter((x): x is number => typeof x === 'number');
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
}

type SessionLike = { status: string; lastActivityAt: Date; startedAt?: Date; completedAt?: Date | null; totalDurationSeconds?: number | null; scorecard?: unknown } | null | undefined;

export function sessionSummary(session: SessionLike) {
  return {
    state: interviewState(session as any),
    startedAt: session?.startedAt ?? null,
    completedAt: session?.completedAt ?? null,
    durationSeconds: session?.totalDurationSeconds ?? null,
  };
}

export interface JobRow {
  id: string;
  jobCode: string | null;
  title: string;
  companyName: string | null;
  department: string | null;
  category: string | null;
  roleType: string | null;
  commitmentType: string;
  workMode: string | null;
  location: string | null;
  experienceLevel: string;
  minExperience: number | null;
  maxExperience: number | null;
  requiredSkills: string[];
  preferredSkills: string[];
  description: string;
  responsibilities: string | null;
  qualifications: string | null;
  openings: number;
  rateFrom: number;
  rateTo: number;
  salaryCurrency: string;
  salaryPeriod: string;
  deadline: Date | null;
  publishedAt: Date | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}

/** The job fields exposed to the employer UI. Status is shown as DRAFT / PUBLISHED / CLOSED (ACTIVE is "published"; PAUSED reads as closed). */
export function shapeJob(j: JobRow) {
  return {
    id: j.id,
    jobCode: j.jobCode,
    title: j.title,
    companyName: j.companyName,
    department: j.department,
    category: j.category ?? j.roleType,
    employmentType: j.commitmentType,
    workMode: j.workMode,
    location: j.location,
    experienceLevel: j.experienceLevel,
    minExperience: j.minExperience,
    maxExperience: j.maxExperience,
    requiredSkills: j.requiredSkills,
    preferredSkills: j.preferredSkills,
    description: j.description,
    responsibilities: j.responsibilities,
    qualifications: j.qualifications,
    openings: j.openings,
    salaryFrom: j.rateFrom,
    salaryTo: j.rateTo,
    salaryCurrency: j.salaryCurrency,
    salaryPeriod: j.salaryPeriod,
    deadline: j.deadline,
    publishedAt: j.publishedAt,
    status: j.status === 'ACTIVE' ? 'PUBLISHED' : j.status === 'DRAFT' ? 'DRAFT' : 'CLOSED',
    createdAt: j.createdAt,
    updatedAt: j.updatedAt,
  };
}
