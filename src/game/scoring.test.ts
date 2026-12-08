import { describe, expect, it } from 'vitest';
import { applyResult, emptyCareer, rankFor, scoreVerdict, type ScoreInput } from './scoring';

const base: ScoreInput = { truth: 'replicant', call: 'replicant', difficulty: 1, asked: 6, budget: 30 };

describe('scoreVerdict', () => {
  it('names all four outcomes', () => {
    expect(scoreVerdict({ ...base }).outcome).toBe('replicant-retired');
    expect(scoreVerdict({ ...base, call: 'human' }).outcome).toBe('replicant-escaped');
    expect(scoreVerdict({ ...base, truth: 'human', call: 'human' }).outcome).toBe('human-cleared');
    expect(scoreVerdict({ ...base, truth: 'human' }).outcome).toBe('human-retired');
  });

  it('rewards using fewer questions', () => {
    const quick = scoreVerdict({ ...base, asked: 3 }).points;
    const slow = scoreVerdict({ ...base, asked: 30 }).points;
    expect(quick).toBeGreaterThan(slow);
    expect(slow).toBe(100);
  });

  it('pays and costs more at higher difficulty', () => {
    expect(scoreVerdict({ ...base, difficulty: 10 }).points).toBeGreaterThan(scoreVerdict(base).points);
    expect(scoreVerdict({ ...base, difficulty: 10, call: 'human' }).points).toBeLessThan(
      scoreVerdict({ ...base, call: 'human' }).points,
    );
  });

  it('makes retiring a human the worst outcome', () => {
    const retired = scoreVerdict({ ...base, truth: 'human' }).points;
    const escaped = scoreVerdict({ ...base, call: 'human' }).points;
    expect(retired).toBeLessThan(escaped);
  });

  it('makes a blind guess lose on average at every difficulty', () => {
    for (let difficulty = 1; difficulty <= 10; difficulty++) {
      for (const call of ['human', 'replicant'] as const) {
        const guess = { difficulty, asked: 0, budget: 30, call };
        const expected =
          (scoreVerdict({ ...guess, truth: 'human' }).points + scoreVerdict({ ...guess, truth: 'replicant' }).points) /
          2;
        expect(expected).toBeLessThan(0);
      }
    }
  });

  it('has a breakdown that adds up', () => {
    const r = scoreVerdict({ ...base, difficulty: 4 });
    expect(r.breakdown.reduce((s, b) => s + b.points, 0)).toBe(r.points);
  });
});

describe('career', () => {
  it('tracks streaks, totals and mistakes', () => {
    let c = emptyCareer();
    c = applyResult(c, scoreVerdict(base));
    c = applyResult(c, scoreVerdict({ ...base, truth: 'human', call: 'human' }));
    c = applyResult(c, scoreVerdict({ ...base, truth: 'human' }));
    expect(c).toMatchObject({ cases: 3, correct: 2, streak: 0, bestStreak: 2, humansRetired: 1, replicantsEscaped: 0 });
    expect(c.score).toBe(140 + 140 - 200);
  });

  it('ranks by score', () => {
    expect(rankFor(-50)).toBe('Under review');
    expect(rankFor(0)).toBe('Probationer');
    expect(rankFor(5000)).toBe('Blade Runner, first grade');
  });
});
