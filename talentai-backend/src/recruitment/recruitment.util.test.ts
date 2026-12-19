import { describe, expect, it } from 'vitest';
import { buildFunnel, classifyImpression, dailySeries, isBotUserAgent, lastDays, matchesTab, parseTab, scoreDistribution, tabCounts } from './recruitment.util';

describe('candidate tabs', () => {
  const items = [
    { status: 'APPLIED', interview: 'NOT_STARTED' as const },
    { status: 'IN_REVIEW', interview: 'IN_PROGRESS' as const },
    { status: 'APPLIED', interview: 'COMPLETED' as const },
    { status: 'SHORTLISTED', interview: 'COMPLETED' as const },
    { status: 'REJECTED', interview: 'NOT_STARTED' as const },
    { status: 'APPLIED', interview: 'INTERRUPTED' as const },
  ];

  it('matches each tab', () => {
    expect(matchesTab('applied', items[0])).toBe(true);
    expect(matchesTab('applied', items[3])).toBe(false);
    expect(matchesTab('interview_pending', items[0])).toBe(true);
    expect(matchesTab('interview_pending', items[4])).toBe(false); // rejected candidates are not "pending"
    expect(matchesTab('interview_pending', items[5])).toBe(true); // interrupted can retry
    expect(matchesTab('interview_in_progress', items[1])).toBe(true);
    expect(matchesTab('interview_completed', items[2])).toBe(true);
    expect(matchesTab('shortlisted', items[3])).toBe(true);
    expect(matchesTab('rejected', items[4])).toBe(true);
  });

  it('counts per tab and falls back to all', () => {
    const c = tabCounts(items);
    expect(c.all).toBe(6);
    expect(c.interview_completed).toBe(2);
    expect(parseTab('nope')).toBe('all');
    expect(parseTab('rejected')).toBe('rejected');
  });
});

describe('analytics helpers', () => {
  it('buckets scores', () => {
    const d = scoreDistribution([0, 19, 20, 55, 79, 80, 100]);
    expect(d.map((b) => b.count)).toEqual([2, 1, 1, 1, 2]);
  });

  it('builds a funnel with conversion per step', () => {
    const f = buildFunnel({ impressions: 200, applications: 50, started: 25, completed: 20, shortlisted: 5 });
    expect(f.map((s) => s.conversion)).toEqual([100, 25, 50, 80, 25]);
    expect(f[4].ofTotal).toBe(2.5);
    expect(buildFunnel({ impressions: 0, applications: 0, started: 0, completed: 0, shortlisted: 0 })[1].conversion).toBe(0);
  });

  it('zero fills a daily series', () => {
    const now = new Date('2026-06-10T12:00:00Z');
    const s = dailySeries([new Date('2026-06-10T01:00:00Z'), new Date('2026-06-10T09:00:00Z'), new Date('2026-06-08T09:00:00Z')], 4, now);
    expect(s.map((x) => x.date)).toEqual(['2026-06-07', '2026-06-08', '2026-06-09', '2026-06-10']);
    expect(s.map((x) => x.count)).toEqual([0, 1, 0, 2]);
    expect(lastDays(s, 2)).toBe(2);
  });
});

describe('impression rules', () => {
  const now = new Date('2026-06-10T12:00:00Z');

  it('counts a first visit as total and unique', () => {
    expect(classifyImpression([], now)).toEqual({ count: true, unique: true });
  });

  it('ignores a refresh inside the window', () => {
    expect(classifyImpression([{ createdAt: new Date('2026-06-10T11:50:00Z') }], now)).toEqual({ count: false, unique: false });
  });

  it('counts a later return as another view but not another unique visitor', () => {
    expect(classifyImpression([{ createdAt: new Date('2026-06-10T09:00:00Z') }], now)).toEqual({ count: true, unique: false });
  });

  it('flags bots and empty user agents', () => {
    expect(isBotUserAgent('Googlebot/2.1')).toBe(true);
    expect(isBotUserAgent('')).toBe(true);
    expect(isBotUserAgent(undefined)).toBe(true);
    expect(isBotUserAgent('curl/8.0')).toBe(true);
    expect(isBotUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36')).toBe(false);
  });
});
