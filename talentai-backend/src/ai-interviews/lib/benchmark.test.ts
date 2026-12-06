import { describe, expect, it } from 'vitest';
import { buildBenchmark, criteriaFromInsights, MIN_COMPANY_SAMPLE, normalizeName, type PeerScore } from './benchmark';

const peer = (employerId: string, name: string, score: number): PeerScore => ({ employerId, name, score });
const own = (name: string, scores: number[]) => scores.map((s) => peer('me', name, s));
const others = (name: string, scores: number[]) => scores.map((s, i) => peer(`o${i % 4}`, name, s));

describe('criteriaFromInsights', () => {
  it('reads name or criterion and numeric or numeric-string scores, skipping junk', () => {
    expect(criteriaFromInsights({ criteriaEvaluations: [{ name: 'A', score: 7 }, { criterion: 'B', score: '5.5' }, { name: '', score: 3 }, { name: 'C', score: 'x' }, null] }))
      .toEqual([{ name: 'A', score: 7 }, { name: 'B', score: 5.5 }]);
  });
  it('is empty for missing or malformed insights', () => {
    expect(criteriaFromInsights(null)).toEqual([]);
    expect(criteriaFromInsights({})).toEqual([]);
    expect(criteriaFromInsights({ criteriaEvaluations: 'x' })).toEqual([]);
  });
});

describe('buildBenchmark', () => {
  it('converts the candidate score to a percentage', () => {
    const r = buildBenchmark({ employerId: 'me', candidate: [{ name: 'Prompt Engineering', score: 5.2 }], peers: [] });
    expect(r.criteria[0]).toMatchObject({ name: 'Prompt Engineering', candidate: 52, company: null, platform: null });
  });

  it('averages the company\'s other candidates once there are enough of them', () => {
    const r = buildBenchmark({ employerId: 'me', candidate: [{ name: 'Prompt Engineering', score: 5.2 }], peers: own('Prompt Engineering', [8, 7.5, 8]) });
    expect(r.criteria[0].company).toBe(78.3);
    expect(r.criteria[0].companySample).toBe(3);
  });

  it('shows no average below the minimum group size, so one person is never "the average"', () => {
    const r = buildBenchmark({ employerId: 'me', candidate: [{ name: 'X', score: 5 }], peers: own('X', [9, 9]) });
    expect(MIN_COMPANY_SAMPLE).toBe(3);
    expect(r.criteria[0].company).toBeNull();
    expect(r.criteria[0].companySample).toBe(2);
  });

  it('matches criterion names ignoring case and spacing', () => {
    expect(normalizeName('  Prompt   ENGINEERING ')).toBe('prompt engineering');
    const r = buildBenchmark({ employerId: 'me', candidate: [{ name: 'prompt engineering', score: 5 }], peers: own('Prompt  Engineering', [6, 6, 6]) });
    expect(r.criteria[0].company).toBe(60);
  });

  it('does not mix criteria with different names', () => {
    const r = buildBenchmark({ employerId: 'me', candidate: [{ name: 'Communication', score: 5 }], peers: own('Coding', [9, 9, 9]) });
    expect(r.criteria[0].company).toBeNull();
  });

  it('builds a platform average only from enough samples across enough employers, never counting the company itself', () => {
    const base = { employerId: 'me', candidate: [{ name: 'X', score: 5 }] };
    expect(buildBenchmark({ ...base, peers: others('X', [6, 6, 6, 6]) }).criteria[0].platform).toBeNull(); // 4 samples
    expect(buildBenchmark({ ...base, peers: [...own('X', [10, 10, 10]), ...others('X', [6, 6, 6, 6, 6])] }).criteria[0].platform).toBe(60);
    const oneEmployer = [1, 2, 3, 4, 5, 6].map((s) => peer('same', 'X', s));
    expect(buildBenchmark({ ...base, peers: oneEmployer }).criteria[0].platform).toBeNull(); // all from one employer
  });

  it('clamps out-of-range scores', () => {
    const r = buildBenchmark({ employerId: 'me', candidate: [{ name: 'X', score: 14 }], peers: [] });
    expect(r.criteria[0].candidate).toBe(100);
  });

  it('gives overall averages only when every criterion has one', () => {
    const peers = [...own('A', [8, 8, 8]), ...own('B', [6, 6, 6])];
    const full = buildBenchmark({ employerId: 'me', candidate: [{ name: 'A', score: 4 }, { name: 'B', score: 6 }], peers });
    expect(full.overall).toEqual({ candidate: 50, company: 70, platform: null });
    const partial = buildBenchmark({ employerId: 'me', candidate: [{ name: 'A', score: 4 }, { name: 'C', score: 6 }], peers });
    expect(partial.overall.company).toBeNull();
  });

  it('copes with no criteria', () => {
    expect(buildBenchmark({ employerId: 'me', candidate: [], peers: [] }).criteria).toEqual([]);
  });
});

import { buildSectionBenchmark, sectionScoresFrom } from './benchmark';

describe('sectionScoresFrom', () => {
  const qs = [
    { order: 0, text: 'Write a prompt that summarises a ticket', section: 'PROMPT_ENGINEERING' },
    { order: 1, text: 'Which prompt reduces hallucination?', section: 'PROMPT_ENGINEERING' },
    { order: 2, text: 'Tell me about a hard project', section: 'CORE' },
    { order: 3, text: 'How do you design an API?', section: 'CORE' },
  ];
  it('averages each section separately, matching evaluations to questions by text', () => {
    const insights = { questionEvaluations: [
      { question: 'Tell me about a hard project', score: 8 }, { question: 'How do you design an API?', score: 6 },
      { question: 'Write a prompt that summarises a ticket', score: 5 }, { question: 'Which prompt reduces hallucination?', score: 5.4 },
    ] };
    const r = sectionScoresFrom(qs, insights);
    expect(r.CORE).toBe(7);
    expect(r.PROMPT_ENGINEERING).toBeCloseTo(5.2, 5);
  });
  it('falls back to position when the model rewrote the question text', () => {
    const r = sectionScoresFrom(qs, { questionEvaluations: [{ question: 'q1?', score: 4 }, { question: 'q2?', score: 6 }, { question: 'q3?', score: 8 }, { question: 'q4?', score: 10 }] });
    expect(r.PROMPT_ENGINEERING).toBe(5);
    expect(r.CORE).toBe(9);
  });
  it('leaves a section empty when it has no scored questions or there is no report', () => {
    expect(sectionScoresFrom(qs.slice(2), { questionEvaluations: [{ question: 'Tell me about a hard project', score: 8 }] })).toEqual({ CORE: 8, PROMPT_ENGINEERING: null });
    expect(sectionScoresFrom(qs, null)).toEqual({ CORE: null, PROMPT_ENGINEERING: null });
    expect(sectionScoresFrom([], { questionEvaluations: [{ score: 5 }] })).toEqual({ CORE: null, PROMPT_ENGINEERING: null });
  });
  it('treats untagged questions as core', () => {
    expect(sectionScoresFrom([{ order: 0, text: 'a', section: 'weird' }], { questionEvaluations: [{ question: 'a', score: 7 }] }).CORE).toBe(7);
  });
});

describe('buildSectionBenchmark', () => {
  const peers = (employer: string, n: number, score: number) => Array.from({ length: n }, () => ({ employerId: employer, scores: { CORE: null, PROMPT_ENGINEERING: score } }));
  it('gives the candidate and the company average for prompt engineering (52% vs 78%)', () => {
    const r = buildSectionBenchmark('PROMPT_ENGINEERING', 'me', 5.2, peers('me', 3, 7.8));
    expect(r).toMatchObject({ candidate: 52, company: 78, companySample: 3, platform: null });
  });
  it('shows no company average with too few peers, and ignores peers that lack the section', () => {
    const r = buildSectionBenchmark('PROMPT_ENGINEERING', 'me', 5, [...peers('me', 2, 9), { employerId: 'me', scores: { CORE: 5, PROMPT_ENGINEERING: null } }]);
    expect(r.company).toBeNull();
    expect(r.companySample).toBe(2);
  });
  it('builds the platform average only from several other employers', () => {
    const many = [...peers('a', 2, 6), ...peers('b', 2, 6), ...peers('c', 2, 6)];
    expect(buildSectionBenchmark('PROMPT_ENGINEERING', 'me', 5, many).platform).toBe(60);
    expect(buildSectionBenchmark('PROMPT_ENGINEERING', 'me', 5, peers('a', 8, 6)).platform).toBeNull();
  });
  it('keeps a missing candidate score as null', () => {
    expect(buildSectionBenchmark('CORE', 'me', null, []).candidate).toBeNull();
  });
});
