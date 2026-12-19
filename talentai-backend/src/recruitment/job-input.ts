import { BadRequestException } from '@nestjs/common';

// Validation and normalisation of the job form. Pure functions, so the rules are unit-tested without a database.

export const EMPLOYMENT_TYPES = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP', 'FREELANCE'] as const;
export const WORK_MODES = ['REMOTE', 'HYBRID', 'ONSITE'] as const;
export const EXPERIENCE_LEVELS = ['ENTRY', 'JUNIOR', 'MID', 'SENIOR', 'LEAD'] as const;

export interface JobData {
  title: string;
  companyName: string | null;
  department: string | null;
  category: string | null;
  roleType: string | null;
  commitmentType: (typeof EMPLOYMENT_TYPES)[number];
  workMode: (typeof WORK_MODES)[number] | null;
  location: string | null;
  experienceLevel: (typeof EXPERIENCE_LEVELS)[number];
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
}

const str = (v: unknown, max = 200): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.trim().slice(0, max);
  return t || null;
};

const num = (v: unknown): number | null => {
  if (v === '' || v == null) return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Accepts an array or a comma/newline separated string; trims, de-duplicates case-insensitively and caps the list. */
export function cleanSkills(v: unknown): string[] {
  const raw = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,\n]/) : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const t = item.trim().slice(0, 60);
    const key = t.toLowerCase();
    if (!t || seen.has(key)) continue;
    seen.add(key);
    out.push(t);
    if (out.length >= 30) break;
  }
  return out;
}

/** Entry <1y, Junior <3y, Mid <6y, Senior <9y, otherwise Lead. */
export function levelFromYears(years: number | null): (typeof EXPERIENCE_LEVELS)[number] {
  if (years == null || years < 1) return 'ENTRY';
  if (years < 3) return 'JUNIOR';
  if (years < 6) return 'MID';
  if (years < 9) return 'SENIOR';
  return 'LEAD';
}

function pickEnum<T extends string>(v: unknown, allowed: readonly T[], label: string, fallback: T | null): T | null {
  if (v == null || v === '') return fallback;
  const up = typeof v === 'string' ? v.toUpperCase().replace(/[\s-]+/g, '_') : '';
  const normalised = up === 'ON_SITE' ? 'ONSITE' : up;
  if (!(allowed as readonly string[]).includes(normalised)) throw new BadRequestException(`${label} is not valid`);
  return normalised as T;
}

/**
 * Validates the job form. A draft only needs a title; publishing needs everything a candidate must see
 * (description, skills, location, openings, a salary range that makes sense and a deadline that is not in the past).
 */
export function parseJobInput(body: Record<string, any>, opts: { publish: boolean; now?: Date }): JobData {
  const now = opts.now ?? new Date();
  const title = str(body.title, 160);
  if (!title) throw new BadRequestException('Job title is required');

  const minExperience = num(body.minExperience);
  const maxExperience = num(body.maxExperience);
  if (minExperience != null && minExperience < 0) throw new BadRequestException('Minimum experience cannot be negative');
  if (minExperience != null && maxExperience != null && maxExperience < minExperience) throw new BadRequestException('Maximum experience must be at least the minimum');

  const rateFrom = num(body.rateFrom) ?? 0;
  const rateTo = num(body.rateTo) ?? 0;
  if (rateFrom < 0 || rateTo < 0) throw new BadRequestException('Salary cannot be negative');
  if (rateTo < rateFrom) throw new BadRequestException('Maximum salary must be at least the minimum');

  const openings = num(body.openings) ?? 1;
  if (!Number.isInteger(openings) || openings < 1 || openings > 10_000) throw new BadRequestException('Openings must be a whole number of at least 1');

  let deadline: Date | null = null;
  if (body.deadline) {
    const d = new Date(body.deadline);
    if (Number.isNaN(+d)) throw new BadRequestException('Application deadline is not a valid date');
    deadline = d;
  }

  const workMode = pickEnum(body.workMode, WORK_MODES, 'Work mode', null);
  const requiredSkills = cleanSkills(body.requiredSkills);
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const location = str(body.location, 160);

  if (opts.publish) {
    if (description.length < 30) throw new BadRequestException('Add a job description of at least 30 characters before publishing');
    if (!requiredSkills.length) throw new BadRequestException('Add at least one required skill before publishing');
    if (!location && workMode !== 'REMOTE') throw new BadRequestException('Add a job location (or choose Remote) before publishing');
    if (deadline && +deadline < +now - 24 * 3600_000) throw new BadRequestException('The application deadline is in the past');
  }

  return {
    title,
    companyName: str(body.companyName, 160),
    department: str(body.department, 120),
    category: str(body.category, 120),
    roleType: str(body.roleType ?? body.category, 120),
    commitmentType: pickEnum(body.commitmentType ?? body.employmentType, EMPLOYMENT_TYPES, 'Employment type', 'FULL_TIME')!,
    workMode,
    location,
    experienceLevel: pickEnum(body.experienceLevel, EXPERIENCE_LEVELS, 'Experience level', null) ?? levelFromYears(minExperience),
    minExperience,
    maxExperience,
    requiredSkills,
    preferredSkills: cleanSkills(body.preferredSkills),
    description,
    responsibilities: str(body.responsibilities, 8000),
    qualifications: str(body.qualifications, 4000),
    openings,
    rateFrom,
    rateTo,
    salaryCurrency: (str(body.salaryCurrency, 6) ?? 'USD').toUpperCase(),
    salaryPeriod: (str(body.salaryPeriod, 10) ?? 'YEAR').toUpperCase(),
    deadline,
  };
}

/** JOB-2026-0042: year plus a zero padded sequence for the employer. */
export function formatJobCode(year: number, sequence: number): string {
  return `JOB-${year}-${String(sequence).padStart(4, '0')}`;
}

/** A job is visible to candidates only while it is published and not past its deadline (the deadline day is inclusive). */
export function isOpenForApplications(job: { status: string; deadline: Date | null }, now = new Date()): boolean {
  if (job.status !== 'ACTIVE') return false;
  if (!job.deadline) return true;
  const endOfDeadlineDay = new Date(job.deadline);
  endOfDeadlineDay.setUTCHours(23, 59, 59, 999);
  return +now <= +endOfDeadlineDay;
}
