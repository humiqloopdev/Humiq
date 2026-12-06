// Skill matching between a candidate's profile and an interview's required skills.

/** "Node.js", "node js" and "NodeJS" all compare equal; punctuation and spacing are ignored. */
export function normalizeSkill(raw: unknown): string {
  return typeof raw === 'string' ? raw.toLowerCase().replace(/[^a-z0-9+#]/g, '') : '';
}

/** Accepts a plain list, or the resume-parser shape ({ skills: [...] }). Anything else yields no skills. */
export function extractSkillList(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === 'string');
  if (value && typeof value === 'object' && Array.isArray((value as { skills?: unknown }).skills)) {
    return ((value as { skills: unknown[] }).skills).filter((v): v is string => typeof v === 'string');
  }
  return [];
}

/** Every distinct skill a candidate has declared or that was parsed from their resume. */
export function candidateSkillList(profile: { skillTags?: string[] | null; resumeParsedSkills?: unknown } | null): string[] {
  if (!profile) return [];
  const seen = new Map<string, string>();
  for (const s of [...(profile.skillTags ?? []), ...extractSkillList(profile.resumeParsedSkills)]) {
    const key = normalizeSkill(s);
    if (key && !seen.has(key)) seen.set(key, s.trim());
  }
  return [...seen.values()];
}

export interface SkillMatch {
  matchedSkills: string[];
  missingSkills: string[];
  /** 0-100 share of the required skills the candidate has; 0 when the interview lists none. */
  matchPercent: number;
}

export function matchSkills(required: string[] | null | undefined, candidateSkills: string[]): SkillMatch {
  const have = new Set(candidateSkills.map(normalizeSkill).filter(Boolean));
  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];
  const seen = new Set<string>();
  for (const skill of required ?? []) {
    const key = normalizeSkill(skill);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    (have.has(key) ? matchedSkills : missingSkills).push(skill.trim());
  }
  const total = matchedSkills.length + missingSkills.length;
  return { matchedSkills, missingSkills, matchPercent: total ? Math.round((matchedSkills.length / total) * 100) : 0 };
}

/** Required skills typed by an employer: trimmed, de-duplicated (case-insensitively), capped. */
export function cleanSkillInput(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out = new Map<string, string>();
  for (const v of value) {
    if (typeof v !== 'string') continue;
    const label = v.trim().slice(0, 60);
    const key = normalizeSkill(label);
    if (key && !out.has(key)) out.set(key, label);
  }
  return [...out.values()].slice(0, 30);
}
