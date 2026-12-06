import { describe, expect, it } from 'vitest';
import { buildUsageReport, DEFAULT_MONTHLY_BUDGET, monthRange, type UsageRow } from './usage-report';

const row = (over: Partial<UsageRow>): UsageRow => ({
  employerId: 'e1', purpose: 'interview_chat', model: 'm', promptTokens: 60, completionTokens: 40, totalTokens: 100, createdAt: new Date('2026-12-02T10:00:00Z'), ...over,
});
const emps = [{ id: 'e1', companyName: 'Oneminstores', email: 'a@x.com' }, { id: 'e2', companyName: null, email: 'b@x.com' }];

describe('monthRange', () => {
  it('covers exactly the UTC month, including December to January', () => {
    const { start, end } = monthRange(new Date('2026-12-15T12:00:00Z'));
    expect(start.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(end.toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });
});

describe('buildUsageReport', () => {
  it('is all zeros with no usage', () => {
    const r = buildUsageReport([], emps, DEFAULT_MONTHLY_BUDGET);
    expect(r).toMatchObject({ usedThisMonth: 0, calls: 0, percentUsed: 0, byEmployer: [], byPurpose: [], byDay: [] });
  });

  it('adds up tokens, calls and the share of the budget', () => {
    const r = buildUsageReport([row({}), row({ totalTokens: 300 }), row({ employerId: 'e2', totalTokens: 600 })], emps, 2000);
    expect(r.usedThisMonth).toBe(1000);
    expect(r.calls).toBe(3);
    expect(r.percentUsed).toBe(50);
  });

  it('lists usage per employer, largest first, with names and shares', () => {
    const r = buildUsageReport([row({ totalTokens: 100 }), row({ employerId: 'e2', totalTokens: 300 }), row({ totalTokens: 100 })], emps, 1000);
    expect(r.byEmployer.map((e) => e.company)).toEqual(['b@x.com', 'Oneminstores']); // no company name: falls back to the email
    expect(r.byEmployer[1]).toMatchObject({ tokens: 200, calls: 2, percentOfTotal: 40, email: 'a@x.com' });
    expect(r.byEmployer[0]).toMatchObject({ tokens: 300, percentOfTotal: 60 });
  });

  it('keeps platform-level calls separate from any employer', () => {
    const r = buildUsageReport([row({ employerId: null, purpose: 'resume_parse', totalTokens: 50 })], emps, 1000);
    expect(r.byEmployer).toHaveLength(1);
    expect(r.byEmployer[0]).toMatchObject({ employerId: null, company: 'Platform (not tied to an employer)', tokens: 50 });
  });

  it('shows an unknown employer id safely', () => {
    const r = buildUsageReport([row({ employerId: 'gone' })], emps, 1000);
    expect(r.byEmployer[0].company).toBe('Unnamed employer');
  });

  it('groups by purpose and by day', () => {
    const r = buildUsageReport([
      row({ purpose: 'interview_report', totalTokens: 500 }), row({ purpose: 'interview_chat', totalTokens: 100 }), row({ purpose: 'interview_chat', totalTokens: 100, createdAt: new Date('2026-12-03T01:00:00Z') }),
    ], emps, 1000);
    expect(r.byPurpose).toEqual([{ purpose: 'interview_report', tokens: 500, calls: 1 }, { purpose: 'interview_chat', tokens: 200, calls: 2 }]);
    expect(r.byDay).toEqual([{ day: '2026-12-02', tokens: 600 }, { day: '2026-12-03', tokens: 100 }]);
  });

  it('does not divide by a zero budget', () => {
    expect(buildUsageReport([row({})], emps, 0).percentUsed).toBe(0);
  });
});
