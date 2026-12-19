// Drafting the job description, responsibilities and qualifications from a few inputs. Pure functions (unit-tested):
// the prompt, the parser for the model's reply, and a plain template used when the AI provider is not available.
import { cleanSkills, EXPERIENCE_LEVELS } from './job-input';

export interface ContentInput {
  title: string;
  category: string | null;
  department: string | null;
  experienceLevel: string | null;
  minExperience: number | null;
  maxExperience: number | null;
  skills: string[];
  preferredSkills: string[];
  employmentType: string | null;
  workMode: string | null;
}

export interface JobContent {
  description: string;
  responsibilities: string;
  qualifications: string;
}

const str = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.replace(/\s+/g, ' ').trim().slice(0, max);
  return t || null;
};
const num = (v: unknown): number | null => {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 60 ? n : null;
};

/** Cleans what the browser sent; the title is the only required field. Returns an error message instead of throwing so it is easy to test. */
export function parseContentInput(body: Record<string, any>): { ok: true; value: ContentInput } | { ok: false; error: string } {
  const title = str(body.title, 120);
  if (!title || title.length < 3) return { ok: false, error: 'Enter a job title of at least 3 characters.' };
  const level = typeof body.experienceLevel === 'string' ? body.experienceLevel.toUpperCase() : '';
  return {
    ok: true,
    value: {
      title,
      category: str(body.category, 80),
      department: str(body.department, 80),
      experienceLevel: (EXPERIENCE_LEVELS as readonly string[]).includes(level) ? level : null,
      minExperience: num(body.minExperience),
      maxExperience: num(body.maxExperience),
      skills: cleanSkills(body.skills).slice(0, 15),
      preferredSkills: cleanSkills(body.preferredSkills).slice(0, 10),
      employmentType: str(body.employmentType, 30),
      workMode: str(body.workMode, 30),
    },
  };
}

const LEVEL_TEXT: Record<string, string> = { ENTRY: 'entry-level', JUNIOR: 'junior', MID: 'mid-level', SENIOR: 'senior', LEAD: 'lead' };

export function experienceText(i: Pick<ContentInput, 'experienceLevel' | 'minExperience' | 'maxExperience'>): string {
  const years = i.minExperience != null && i.maxExperience != null ? `${i.minExperience}-${i.maxExperience} years` : i.minExperience != null ? `${i.minExperience}+ years` : i.maxExperience != null ? `up to ${i.maxExperience} years` : '';
  const level = i.experienceLevel ? LEVEL_TEXT[i.experienceLevel] : '';
  return [level, years && `(${years} of experience)`].filter(Boolean).join(' ');
}

export function buildContentPrompt(i: ContentInput): { system: string; user: string } {
  const lines = [
    `Job title: ${i.title}`,
    i.category && `Category: ${i.category}`,
    i.department && `Department: ${i.department}`,
    experienceText(i) && `Experience: ${experienceText(i)}`,
    i.skills.length && `Required skills: ${i.skills.join(', ')}`,
    i.preferredSkills.length && `Preferred skills: ${i.preferredSkills.join(', ')}`,
    i.employmentType && `Employment type: ${i.employmentType.replace(/_/g, ' ').toLowerCase()}`,
    i.workMode && `Work mode: ${i.workMode.toLowerCase()}`,
  ].filter(Boolean);
  return {
    system: `You are an experienced recruiter writing a job posting. Write clear, specific, inclusive, professional copy that fits the role and seniority.
Rules:
- Do not invent a company name, salary, benefits, location or perks. Do not use placeholders such as [Company].
- Mention the given skills naturally where they fit; do not just list them.
- "description": 2 short paragraphs (about 110-170 words total): what the role is and the impact the person will have.
- "responsibilities": 6 to 8 concrete bullet points, each one sentence starting with a verb.
- "qualifications": 3 to 5 bullet points covering education, experience and key skills.
Return VALID JSON ONLY (ASCII double quotes), exactly:
{ "description": "string", "responsibilities": ["string"], "qualifications": ["string"] }`,
    user: lines.join('\n'),
  };
}

const clean = (s: string) => s.replace(/^[\s•\-*\d.)]+/, '').replace(/\s+/g, ' ').trim();
const asList = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : []).filter((x): x is string => typeof x === 'string').map(clean).filter(Boolean);

/** Turns the model's JSON into the three text fields (bullets become one item per line). Returns null if it is unusable. */
export function parseContentReply(parsed: Record<string, any>): JobContent | null {
  const description = typeof parsed.description === 'string' ? parsed.description.replace(/\r/g, '').trim() : '';
  const responsibilities = asList(parsed.responsibilities).slice(0, 10);
  const qualifications = asList(parsed.qualifications).slice(0, 8);
  if (description.length < 40 || !responsibilities.length) return null;
  return { description: description.slice(0, 3000), responsibilities: responsibilities.join('\n'), qualifications: qualifications.join('\n') };
}

/** Plain draft built from the inputs only. Used when the AI provider is not configured or fails, and always labelled as such. */
export function templateContent(i: ContentInput): JobContent {
  const exp = experienceText(i);
  const skills = i.skills.slice(0, 6);
  const area = i.category ?? i.department;
  const description = [
    `We are looking for ${exp ? `a ${exp} ` : 'a '}${i.title}${area ? ` to join our ${area} team` : ' to join our team'}. In this role you will take ownership of meaningful work, collaborate closely with colleagues across the business and help us deliver high-quality results.`,
    skills.length ? `You will work with ${skills.join(', ')}${i.preferredSkills.length ? `, and experience with ${i.preferredSkills.slice(0, 4).join(', ')} is a plus` : ''}. We value clear communication, curiosity and a habit of learning.` : 'We value clear communication, curiosity and a habit of learning.',
  ].join('\n\n');
  const responsibilities = [
    `Own the day-to-day delivery of ${i.title.toLowerCase()} work from planning through completion`,
    skills.length ? `Apply ${skills.slice(0, 3).join(', ')} to solve real problems for the team and our customers` : 'Apply your expertise to solve real problems for the team and our customers',
    'Collaborate with teammates and stakeholders to understand requirements and agree priorities',
    'Maintain high standards of quality, documentation and reliability',
    'Share knowledge, review work and support the growth of the people around you',
    'Identify opportunities to improve our processes and tools, and act on them',
  ].join('\n');
  const qualifications = [
    "Bachelor's degree in a relevant field, or equivalent practical experience",
    exp ? `Proven experience as a ${exp} ${i.title}` : `Proven experience in a similar ${i.title} role`,
    skills.length ? `Working knowledge of ${skills.join(', ')}` : 'Strong working knowledge of the tools used in this role',
    'Good written and verbal communication skills',
  ].join('\n');
  return { description, responsibilities, qualifications };
}
