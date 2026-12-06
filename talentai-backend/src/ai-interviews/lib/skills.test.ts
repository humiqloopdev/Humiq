import { describe, expect, it } from 'vitest';
import { candidateSkillList, cleanSkillInput, extractSkillList, matchSkills, normalizeSkill } from './skills';

describe('normalizeSkill', () => {
  it('ignores case, spacing and punctuation', () => {
    expect(normalizeSkill('Node.js')).toBe(normalizeSkill('node js'));
    expect(normalizeSkill('NodeJS')).toBe(normalizeSkill('Node.JS'));
  });
  it('keeps + and # so C++ / C# stay distinct from C', () => {
    expect(normalizeSkill('C++')).not.toBe(normalizeSkill('C'));
    expect(normalizeSkill('C#')).not.toBe(normalizeSkill('C'));
  });
});

describe('candidateSkillList', () => {
  it('merges profile tags with parsed resume skills without duplicates', () => {
    const list = candidateSkillList({ skillTags: ['React', 'TypeScript'], resumeParsedSkills: { skills: ['react', 'Node.js'] } });
    expect(list).toEqual(['React', 'TypeScript', 'Node.js']);
  });
  it('accepts a plain array for parsed skills and tolerates junk', () => {
    expect(candidateSkillList({ skillTags: [], resumeParsedSkills: ['Go', 3 as never] })).toEqual(['Go']);
    expect(extractSkillList('nope')).toEqual([]);
    expect(extractSkillList(null)).toEqual([]);
    expect(candidateSkillList(null)).toEqual([]);
  });
});

describe('matchSkills', () => {
  it('reports matched, missing and a percentage', () => {
    const m = matchSkills(['React', 'Node.js', 'GraphQL', 'AWS'], ['react', 'nodejs']);
    expect(m.matchedSkills).toEqual(['React', 'Node.js']);
    expect(m.missingSkills).toEqual(['GraphQL', 'AWS']);
    expect(m.matchPercent).toBe(50);
  });
  it('is 100% when the candidate has everything', () => {
    expect(matchSkills(['Java'], ['JAVA']).matchPercent).toBe(100);
  });
  it('is 0 with no overlap, no required skills or no candidate skills', () => {
    expect(matchSkills(['Java'], ['Go']).matchPercent).toBe(0);
    expect(matchSkills([], ['Go'])).toEqual({ matchedSkills: [], missingSkills: [], matchPercent: 0 });
    expect(matchSkills(null, ['Go']).matchPercent).toBe(0);
    expect(matchSkills(['Java'], []).matchedSkills).toEqual([]);
  });
  it('counts a repeated required skill once', () => {
    expect(matchSkills(['React', 'react', 'REACT'], ['React']).matchPercent).toBe(100);
  });
});

describe('cleanSkillInput', () => {
  it('trims, de-duplicates case-insensitively and drops blanks', () => {
    expect(cleanSkillInput([' React ', 'react', '', '   ', 'Node.js'])).toEqual(['React', 'Node.js']);
  });
  it('ignores non-arrays and non-strings, and caps the list', () => {
    expect(cleanSkillInput('React')).toEqual([]);
    expect(cleanSkillInput([1, null, 'Go'])).toEqual(['Go']);
    expect(cleanSkillInput(Array.from({ length: 50 }, (_, i) => `skill${i}`))).toHaveLength(30);
  });
});
