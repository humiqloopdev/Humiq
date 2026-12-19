import { describe, expect, it } from 'vitest';
import { buildScorecard, cleanScore, interviewState, overallFrom, partialScorecard, recommendationFor } from './scorecard';

describe('scorecard helpers', () => {
  it('clamps and rounds scores', () => {
    expect(cleanScore(104)).toBe(100);
    expect(cleanScore(-3)).toBe(0);
    expect(cleanScore('72.6')).toBe(73);
    expect(cleanScore('abc')).toBeNull();
    expect(cleanScore(undefined)).toBeNull();
  });

  it('averages only the scores that exist', () => {
    expect(overallFrom({ technical: 80, communication: 60 })).toBe(70);
    expect(overallFrom({})).toBeNull();
  });

  it('maps overall score to a recommendation', () => {
    expect(recommendationFor(85)).toBe('STRONGLY_RECOMMENDED');
    expect(recommendationFor(70)).toBe('RECOMMENDED');
    expect(recommendationFor(55)).toBe('FURTHER_EVALUATION');
    expect(recommendationFor(20)).toBe('NOT_RECOMMENDED');
    expect(recommendationFor(null)).toBeNull();
  });

  it('computes overall and recommendation itself, ignoring what the model claims', () => {
    const c = buildScorecard({ scores: { technical: 90, communication: 90, problemSolving: 90, analytical: 90, domain: 90, overall: 10 }, recommendation: 'NOT_RECOMMENDED', strengths: ['a'], summary: ' ok ' });
    expect(c.scores.overall).toBe(90);
    expect(c.recommendation).toBe('STRONGLY_RECOMMENDED');
    expect(c.summary).toBe('ok');
    expect(c.generatedBy).toBe('AI');
  });

  it('builds a partial scorecard from a 1-10 report score', () => {
    const c = partialScorecard(7, 'sum');
    expect(c.partial).toBe(true);
    expect(c.scores.overall).toBe(70);
    expect(c.recommendation).toBe('RECOMMENDED');
  });

  it('derives the interview state', () => {
    const now = Date.now();
    expect(interviewState(null)).toBe('NOT_STARTED');
    expect(interviewState({ status: 'COMPLETED', lastActivityAt: new Date(now) })).toBe('COMPLETED');
    expect(interviewState({ status: 'ABANDONED', lastActivityAt: new Date(now) })).toBe('INTERRUPTED');
    expect(interviewState({ status: 'IN_PROGRESS', lastActivityAt: new Date(now - 5 * 60_000) }, now)).toBe('IN_PROGRESS');
    expect(interviewState({ status: 'IN_PROGRESS', lastActivityAt: new Date(now - 60 * 60_000) }, now)).toBe('INTERRUPTED');
  });
});
