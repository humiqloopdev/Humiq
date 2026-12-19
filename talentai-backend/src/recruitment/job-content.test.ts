import { describe, expect, it } from 'vitest';
import { buildContentPrompt, experienceText, parseContentInput, parseContentReply, templateContent } from './job-content';

const input = (o: Record<string, any> = {}) => {
  const r = parseContentInput({ title: 'Senior Backend Engineer', category: 'Software', experienceLevel: 'senior', minExperience: 5, maxExperience: 9, skills: ['Node.js', 'PostgreSQL', 'node.js'], ...o });
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

describe('parseContentInput', () => {
  it('requires a title of at least 3 characters', () => {
    expect(parseContentInput({ title: '  ' }).ok).toBe(false);
    expect(parseContentInput({ title: 'QA' }).ok).toBe(false);
    expect(parseContentInput({}).ok).toBe(false);
  });

  it('normalises the level, de-duplicates skills and ignores junk numbers', () => {
    const v = input({ experienceLevel: 'nonsense', minExperience: 'x', maxExperience: 99 });
    expect(v.experienceLevel).toBeNull();
    expect(v.minExperience).toBeNull();
    expect(v.maxExperience).toBeNull();
    expect(input().skills).toEqual(['Node.js', 'PostgreSQL']);
    expect(input().experienceLevel).toBe('SENIOR');
  });
});

describe('prompt', () => {
  it('includes the title, category, experience and skills and forbids invented details', () => {
    const p = buildContentPrompt(input());
    expect(p.user).toContain('Senior Backend Engineer');
    expect(p.user).toContain('Category: Software');
    expect(p.user).toContain('Required skills: Node.js, PostgreSQL');
    expect(p.user).toContain('senior (5-9 years of experience)');
    expect(p.system).toMatch(/Do not invent/);
    expect(p.system).toContain('VALID JSON');
  });
});

describe('parseContentReply', () => {
  const good = { description: 'A'.repeat(60), responsibilities: ['- Build APIs', '2. Review code'], qualifications: ['B.E./B.Tech'] };

  it('turns bullets into one clean line each', () => {
    const c = parseContentReply(good)!;
    expect(c.responsibilities).toBe('Build APIs\nReview code');
    expect(c.qualifications).toBe('B.E./B.Tech');
  });

  it('accepts newline separated strings', () => {
    expect(parseContentReply({ ...good, responsibilities: '• One\n• Two' })!.responsibilities).toBe('One\nTwo');
  });

  it('rejects empty or too-short replies', () => {
    expect(parseContentReply({ description: 'short', responsibilities: ['x'] })).toBeNull();
    expect(parseContentReply({ description: 'A'.repeat(60), responsibilities: [] })).toBeNull();
    expect(parseContentReply({})).toBeNull();
  });
});

describe('template fallback', () => {
  it('uses only what was entered and leaves no placeholders', () => {
    const t = templateContent(input());
    expect(t.description).toContain('Senior Backend Engineer');
    expect(t.description).toContain('Node.js, PostgreSQL');
    expect(t.responsibilities.split('\n').length).toBeGreaterThanOrEqual(5);
    expect(`${t.description}${t.responsibilities}${t.qualifications}`).not.toMatch(/\[|\]|undefined|null/);
  });

  it('describes experience', () => {
    expect(experienceText({ experienceLevel: 'MID', minExperience: 2, maxExperience: null })).toBe('mid-level (2+ years of experience)');
    expect(experienceText({ experienceLevel: null, minExperience: null, maxExperience: null })).toBe('');
  });
});
