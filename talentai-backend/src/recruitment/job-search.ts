// Filtering, facet counts and sorting for the public job board. Pure functions (unit-tested).

export interface SearchableJob {
  title: string;
  companyName: string | null;
  department: string | null;
  location: string | null;
  commitmentType: string;
  workMode: string | null;
  experienceLevel: string;
  requiredSkills: string[];
  preferredSkills: string[];
  description: string;
  rateTo: number;
  publishedAt: Date | null;
  createdAt: Date;
}

export interface JobFilters {
  workMode: string[];
  type: string[];
  experience: string[];
  department: string[];
  /** City names picked from the Location facet (first part of the job location). */
  cities: string[];
  /** Free text from the location search box. */
  location: string;
  skills: string[];
  /** Only jobs published within this many days. */
  postedWithinDays: number | null;
}

export type FacetKey = 'workMode' | 'type' | 'experience' | 'department' | 'city' | 'posted';

export const POSTED_BUCKETS = [1, 3, 7, 15, 30] as const;

export const list = (v: unknown): string[] =>
  (typeof v === 'string' ? v.split(',') : Array.isArray(v) ? v : []).map((s) => String(s).trim()).filter(Boolean);

export function parseFilters(q: Record<string, string | undefined>): JobFilters {
  const posted = Number(q.posted);
  return {
    workMode: list(q.workMode).map((s) => s.toUpperCase()),
    type: list(q.type).map((s) => s.toUpperCase()),
    experience: list(q.experience).map((s) => s.toUpperCase()),
    department: list(q.department).map((s) => s.toLowerCase()),
    cities: list(q.cities).map((s) => s.toLowerCase()),
    location: (q.location ?? '').trim().toLowerCase(),
    skills: list(q.skills).map((s) => s.toLowerCase()),
    postedWithinDays: Number.isFinite(posted) && posted > 0 ? posted : null,
  };
}

/** "Chennai, India" -> "Chennai"; "India (Remote)" -> "India (Remote)". */
export const cityOf = (location: string | null): string | null => {
  const c = location?.split(',')[0]?.trim();
  return c ? c : null;
};

const postedAt = (j: SearchableJob) => +(j.publishedAt ?? j.createdAt);

/** Does the job pass every filter, optionally ignoring one facet (used to count that facet's own options). */
export function passes(j: SearchableJob, f: JobFilters, except?: FacetKey, now = Date.now()): boolean {
  if (except !== 'workMode' && f.workMode.length && !(j.workMode && f.workMode.includes(j.workMode))) return false;
  if (except !== 'type' && f.type.length && !f.type.includes(j.commitmentType)) return false;
  if (except !== 'experience' && f.experience.length && !f.experience.includes(j.experienceLevel)) return false;
  if (except !== 'department' && f.department.length && !(j.department && f.department.includes(j.department.toLowerCase()))) return false;
  if (except !== 'city' && f.cities.length) {
    const city = cityOf(j.location)?.toLowerCase();
    if (!city || !f.cities.includes(city)) return false;
  }
  if (except !== 'posted' && f.postedWithinDays != null && now - postedAt(j) > f.postedWithinDays * 86_400_000) return false;
  if (f.location && !(j.location ?? '').toLowerCase().includes(f.location)) return false;
  if (f.skills.length) {
    const have = [...j.requiredSkills, ...j.preferredSkills].map((s) => s.toLowerCase());
    if (!f.skills.some((w) => have.some((h) => h.includes(w)))) return false;
  }
  return true;
}

export interface Facets {
  workMode: Record<string, number>;
  type: Record<string, number>;
  experience: Record<string, number>;
  department: Record<string, number>;
  city: Record<string, number>;
  posted: Record<string, number>;
}

const bump = (m: Record<string, number>, k: string | null | undefined) => { if (k) m[k] = (m[k] ?? 0) + 1; };

/** Counts for every option, each computed with all the OTHER filters applied (so counts show what picking it would give). */
export function buildFacets(jobs: SearchableJob[], f: JobFilters, now = Date.now()): Facets {
  const out: Facets = { workMode: {}, type: {}, experience: {}, department: {}, city: {}, posted: {} };
  for (const j of jobs) {
    if (passes(j, f, 'workMode', now)) bump(out.workMode, j.workMode);
    if (passes(j, f, 'type', now)) bump(out.type, j.commitmentType);
    if (passes(j, f, 'experience', now)) bump(out.experience, j.experienceLevel);
    if (passes(j, f, 'department', now)) bump(out.department, j.department);
    if (passes(j, f, 'city', now)) bump(out.city, cityOf(j.location));
    if (passes(j, f, 'posted', now)) {
      const ageDays = (now - postedAt(j)) / 86_400_000;
      for (const b of POSTED_BUCKETS) if (ageDays <= b) out.posted[String(b)] = (out.posted[String(b)] ?? 0) + 1;
    }
  }
  return out;
}

/** Relevance: title hits weigh most, then skills, company and description. Without a search it falls back to newest first. */
export function relevance(j: SearchableJob, terms: string[]): number {
  if (!terms.length) return 0;
  const title = j.title.toLowerCase();
  const skills = [...j.requiredSkills, ...j.preferredSkills].map((s) => s.toLowerCase());
  const company = (j.companyName ?? '').toLowerCase();
  const desc = j.description.toLowerCase();
  let score = 0;
  for (const t of terms) {
    if (title.includes(t)) score += 5;
    if (skills.some((s) => s.includes(t))) score += 3;
    if (company.includes(t)) score += 2;
    if (desc.includes(t)) score += 1;
  }
  return score;
}

export const searchTerms = (text: string | undefined): string[] => (text ?? '').toLowerCase().split(/\s+/).filter((t) => t.length > 1);

export function sortJobs<T extends SearchableJob>(jobs: T[], sort: string | undefined, terms: string[]): T[] {
  const copy = [...jobs];
  if (sort === 'salary') return copy.sort((a, b) => b.rateTo - a.rateTo || postedAt(b) - postedAt(a));
  if (sort === 'date') return copy.sort((a, b) => postedAt(b) - postedAt(a));
  // relevance (default)
  return copy.sort((a, b) => relevance(b, terms) - relevance(a, terms) || postedAt(b) - postedAt(a));
}

/** Short plain-text preview of the description for the job rows. */
export function summarize(description: string, max = 170): string {
  const flat = description.replace(/\s+/g, ' ').trim();
  return flat.length <= max ? flat : `${flat.slice(0, max).replace(/\s+\S*$/, '')}…`;
}

/** Groups job titles that differ only by case or spacing, and returns the most common ones with their counts. */
export function popularTitles(titles: string[], limit = 8): { title: string; count: number }[] {
  const groups = new Map<string, { title: string; count: number }>();
  for (const raw of titles) {
    const title = raw.replace(/\s+/g, ' ').trim();
    if (!title) continue;
    const key = title.toLowerCase();
    const g = groups.get(key);
    if (g) g.count += 1;
    else groups.set(key, { title, count: 1 }); // the first spelling seen is the one shown
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || a.title.localeCompare(b.title)).slice(0, Math.max(0, limit));
}
