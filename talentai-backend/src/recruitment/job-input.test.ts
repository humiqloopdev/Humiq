import { describe, expect, it } from 'vitest';
import { cleanSkills, formatJobCode, isOpenForApplications, levelFromYears, parseJobInput } from './job-input';

const valid = {
  title: 'Backend Engineer',
  description: 'Build and run our hiring platform APIs with a small, friendly team.',
  requiredSkills: ['Node.js', 'PostgreSQL'],
  location: 'Bengaluru',
  workMode: 'Hybrid',
  employmentType: 'FULL_TIME',
  minExperience: 2,
  maxExperience: 5,
  rateFrom: 1000,
  rateTo: 2000,
  openings: 2,
};

describe('parseJobInput', () => {
  it('accepts a complete form for publishing', () => {
    const j = parseJobInput(valid, { publish: true });
    expect(j.commitmentType).toBe('FULL_TIME');
    expect(j.workMode).toBe('HYBRID');
    expect(j.experienceLevel).toBe('JUNIOR');
    expect(j.openings).toBe(2);
  });

  it('lets a draft through with only a title', () => {
    const j = parseJobInput({ title: 'Draft role' }, { publish: false });
    expect(j.requiredSkills).toEqual([]);
    expect(j.rateTo).toBe(0);
    expect(j.openings).toBe(1);
  });

  it('refuses to publish without the fields candidates need', () => {
    expect(() => parseJobInput({ title: 'x' }, { publish: true })).toThrow(/description/);
    expect(() => parseJobInput({ ...valid, requiredSkills: [] }, { publish: true })).toThrow(/skill/);
    expect(() => parseJobInput({ ...valid, location: '', workMode: 'ONSITE' }, { publish: true })).toThrow(/location/);
  });

  it('allows remote jobs without a location', () => {
    expect(parseJobInput({ ...valid, location: '', workMode: 'Remote' }, { publish: true }).workMode).toBe('REMOTE');
  });

  it('rejects inconsistent ranges', () => {
    expect(() => parseJobInput({ ...valid, rateFrom: 5, rateTo: 1 }, { publish: false })).toThrow(/salary/i);
    expect(() => parseJobInput({ ...valid, minExperience: 5, maxExperience: 2 }, { publish: false })).toThrow(/experience/i);
    expect(() => parseJobInput({ ...valid, openings: 0 }, { publish: false })).toThrow(/openings/i);
    expect(() => parseJobInput({ ...valid, employmentType: 'WEEKENDS' }, { publish: false })).toThrow(/employment/i);
  });

  it('rejects a deadline in the past only when publishing', () => {
    const now = new Date('2026-06-10T00:00:00Z');
    expect(() => parseJobInput({ ...valid, deadline: '2026-05-01' }, { publish: true, now })).toThrow(/deadline/);
    expect(parseJobInput({ ...valid, deadline: '2026-05-01' }, { publish: false, now }).deadline).toBeInstanceOf(Date);
  });
});

describe('helpers', () => {
  it('cleans skills', () => {
    expect(cleanSkills('React, react ,  Node ,,')).toEqual(['React', 'Node']);
    expect(cleanSkills(['a', 'A', 3, ' b '])).toEqual(['a', 'b']);
    expect(cleanSkills(undefined)).toEqual([]);
  });

  it('maps years to a level', () => {
    expect([0, 1, 4, 7, 12].map(levelFromYears)).toEqual(['ENTRY', 'JUNIOR', 'MID', 'SENIOR', 'LEAD']);
    expect(levelFromYears(null)).toBe('ENTRY');
  });

  it('formats job codes', () => {
    expect(formatJobCode(2026, 7)).toBe('JOB-2026-0007');
    expect(formatJobCode(2026, 12345)).toBe('JOB-2026-12345');
  });

  it('treats the deadline day as still open', () => {
    const now = new Date('2026-06-10T15:00:00Z');
    expect(isOpenForApplications({ status: 'ACTIVE', deadline: new Date('2026-06-10') }, now)).toBe(true);
    expect(isOpenForApplications({ status: 'ACTIVE', deadline: new Date('2026-06-09') }, now)).toBe(false);
    expect(isOpenForApplications({ status: 'ACTIVE', deadline: null }, now)).toBe(true);
    expect(isOpenForApplications({ status: 'DRAFT', deadline: null }, now)).toBe(false);
  });
});
