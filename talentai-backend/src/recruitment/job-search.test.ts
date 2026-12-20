import { describe, expect, it } from 'vitest';
import { buildFacets, cityOf, parseFilters, passes, popularTitles, relevance, sortJobs, summarize, type SearchableJob } from './job-search';

const NOW = new Date('2026-06-20T12:00:00Z').getTime();
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000);
const job = (o: Partial<SearchableJob>): SearchableJob => ({
  title: 'Engineer', companyName: 'Acme', department: 'Engineering', location: 'Chennai, India', commitmentType: 'FULL_TIME', workMode: 'HYBRID', experienceLevel: 'MID',
  requiredSkills: ['Node.js'], preferredSkills: [], description: 'Build things', rateTo: 100, publishedAt: daysAgo(2), createdAt: daysAgo(2), ...o,
});

const jobs = [
  job({ title: 'Backend Engineer', workMode: 'HYBRID', location: 'Chennai, India', rateTo: 300, publishedAt: daysAgo(1) }),
  job({ title: 'Frontend Developer', workMode: 'REMOTE', location: 'India (Remote)', requiredSkills: ['React'], department: 'Design', rateTo: 200, publishedAt: daysAgo(5) }),
  job({ title: 'QA Engineer', workMode: 'ONSITE', location: 'Hyderabad, India', commitmentType: 'CONTRACT', experienceLevel: 'SENIOR', rateTo: 150, publishedAt: daysAgo(20) }),
];

describe('filters', () => {
  it('parses comma separated multi values and numbers', () => {
    const f = parseFilters({ workMode: 'remote,hybrid', type: 'FULL_TIME', skills: 'React, Node', posted: '7' });
    expect(f.workMode).toEqual(['REMOTE', 'HYBRID']);
    expect(f.skills).toEqual(['react', 'node']);
    expect(f.postedWithinDays).toBe(7);
    expect(parseFilters({}).postedWithinDays).toBeNull();
  });

  it('applies several facets together', () => {
    const f = parseFilters({ workMode: 'HYBRID,REMOTE', experience: 'MID' });
    expect(jobs.filter((j) => passes(j, f, undefined, NOW)).map((j) => j.title)).toEqual(['Backend Engineer', 'Frontend Developer']);
  });

  it('filters by posted-within days and by city', () => {
    expect(jobs.filter((j) => passes(j, parseFilters({ posted: '3' }), undefined, NOW))).toHaveLength(1);
    expect(jobs.filter((j) => passes(j, parseFilters({ cities: 'hyderabad' }), undefined, NOW)).map((j) => j.title)).toEqual(['QA Engineer']);
    expect(cityOf('Chennai, India')).toBe('Chennai');
    expect(cityOf(null)).toBeNull();
  });

  it('matches skills case-insensitively and by substring', () => {
    expect(jobs.filter((j) => passes(j, parseFilters({ skills: 'node' }), undefined, NOW))).toHaveLength(2);
  });
});

describe('facet counts', () => {
  it('counts every option with the other filters applied', () => {
    const f = parseFilters({ workMode: 'REMOTE' });
    const facets = buildFacets(jobs, f, NOW);
    expect(facets.workMode).toEqual({ HYBRID: 1, REMOTE: 1, ONSITE: 1 }); // own facet ignored, so options stay visible
    expect(facets.type).toEqual({ FULL_TIME: 1 }); // only the remote job counts here
    expect(facets.department).toEqual({ Design: 1 });
  });

  it('builds cumulative posted buckets', () => {
    const facets = buildFacets(jobs, parseFilters({}), NOW);
    expect(facets.posted).toEqual({ '1': 1, '3': 1, '7': 2, '15': 2, '30': 3 });
  });
});

describe('sorting', () => {
  it('ranks title matches above description matches and falls back to newest', () => {
    const a = job({ title: 'Data Analyst', description: 'react', publishedAt: daysAgo(1) });
    const b = job({ title: 'React Developer', description: 'x', publishedAt: daysAgo(9) });
    expect(relevance(b, ['react'])).toBeGreaterThan(relevance(a, ['react']));
    expect(sortJobs([a, b], 'relevance', ['react'])[0]).toBe(b);
    expect(sortJobs([b, a], 'relevance', [])[0]).toBe(a);
  });

  it('sorts by date and by salary', () => {
    expect(sortJobs(jobs, 'date', []).map((j) => j.title)[0]).toBe('Backend Engineer');
    expect(sortJobs(jobs, 'salary', []).map((j) => j.rateTo)).toEqual([300, 200, 150]);
  });
});

describe('summarize', () => {
  it('shortens at a word boundary', () => {
    expect(summarize('word '.repeat(100), 20).endsWith('…')).toBe(true);
    expect(summarize('short text')).toBe('short text');
  });
});

describe('popularTitles', () => {
  it('counts each title and sorts the most common first', () => {
    const r = popularTitles(['Business Analyst', 'Data Analyst', 'Business Analyst', 'Business Analyst', 'Data Analyst', 'Designer']);
    expect(r).toEqual([
      { title: 'Business Analyst', count: 3 },
      { title: 'Data Analyst', count: 2 },
      { title: 'Designer', count: 1 },
    ]);
  });

  it('treats titles that differ only by case or spacing as one title', () => {
    const r = popularTitles(['Business Analyst', 'business  analyst ', 'BUSINESS ANALYST']);
    expect(r).toEqual([{ title: 'Business Analyst', count: 3 }]);
  });

  it('respects the limit and ignores empty titles', () => {
    const r = popularTitles(['A', 'B', 'C', '   ', ''], 2);
    expect(r).toHaveLength(2);
    expect(popularTitles(['A'], 0)).toEqual([]);
  });

  it('returns nothing when there are no jobs', () => {
    expect(popularTitles([])).toEqual([]);
  });
});
