import { describe, expect, it } from 'vitest';
import {
  HUMAN_TRAITS,
  aidLevelForDifficulty,
  generateSubject,
  questionBudget,
  replicantTraits,
  type SubjectProfile,
} from './model';
import { seededRng } from './rng';
import { runHeadless, summarize, type ResponseSummary } from './scripted';

const human: SubjectProfile = { nature: 'human', sophistication: 0, temperament: 'calm' };
const replicant = (sophistication: number): SubjectProfile => ({
  nature: 'replicant',
  sophistication,
  temperament: 'calm',
});

/** Average the measured summary over several seeded interviews. */
function average(profile: SubjectProfile, runs = 24): ResponseSummary {
  const sums = { meanLatency: 0, missRate: 0, meanDilation: 0, meanBlush: 0, meanBpm: 0 };
  let latencyRuns = 0;
  for (let seed = 1; seed <= runs; seed++) {
    const s = summarize(runHeadless(profile, seed));
    if (!Number.isNaN(s.meanLatency)) {
      sums.meanLatency += s.meanLatency;
      latencyRuns++;
    }
    sums.missRate += s.missRate;
    sums.meanDilation += s.meanDilation;
    sums.meanBlush += s.meanBlush;
    sums.meanBpm += s.meanBpm;
  }
  return {
    meanLatency: sums.meanLatency / latencyRuns,
    missRate: sums.missRate / runs,
    meanDilation: sums.meanDilation / runs,
    meanBlush: sums.meanBlush / runs,
    meanBpm: sums.meanBpm / runs,
  };
}

describe('response traits', () => {
  it('moves every replicant tell toward the human value as sophistication rises', () => {
    const keys = Object.keys(HUMAN_TRAITS) as Array<keyof typeof HUMAN_TRAITS>;
    for (const key of keys) {
      const gaps = [0, 0.25, 0.5, 0.75, 1].map((s) => Math.abs(replicantTraits(s)[key] - HUMAN_TRAITS[key]));
      for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeLessThan(gaps[i - 1]);
      expect(gaps[gaps.length - 1]).toBeGreaterThan(0); // never fully human
    }
  });
});

describe('measured responses', () => {
  const h = average(human);
  const levels = [0, 0.5, 1].map((s) => average(replicant(s)));

  it('reads a human as fast, flushed and reliable', () => {
    expect(h.meanLatency).toBeGreaterThan(0.25);
    expect(h.meanLatency).toBeLessThan(0.5);
    expect(h.missRate).toBeLessThan(0.05);
    expect(h.meanBlush).toBeGreaterThan(0.15);
  });

  it('reads a basic replicant as slow, flat and unreliable', () => {
    const basic = levels[0];
    expect(basic.missRate).toBeGreaterThan(0.5);
    expect(basic.meanBlush).toBeLessThan(0.05);
    expect(basic.meanDilation).toBeLessThan(h.meanDilation * 0.5);
  });

  it('narrows the measured gap to human as the replicant gets more advanced', () => {
    for (let i = 1; i < levels.length; i++) {
      expect(levels[i].meanBlush).toBeGreaterThan(levels[i - 1].meanBlush);
      expect(levels[i].meanDilation).toBeGreaterThan(levels[i - 1].meanDilation);
      expect(levels[i].missRate).toBeLessThan(levels[i - 1].missRate);
    }
    expect(levels[2].meanLatency).toBeLessThan(levels[1].meanLatency);
  });

  it('leaves the most advanced replicant measurably slower than a human', () => {
    expect(levels[2].meanLatency - h.meanLatency).toBeGreaterThan(0.05);
    expect(levels[2].meanBlush).toBeLessThan(h.meanBlush);
  });

  it('draws no pupil response from a human on calibration questions', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const calibration = runHeadless(human, seed).filter((r) => r.intensity < 0.2);
      expect(calibration.every((r) => r.latency === null)).toBe(true);
    }
  });

  it('is deterministic for a given seed', () => {
    expect(runHeadless(replicant(0.6), 7)).toEqual(runHeadless(replicant(0.6), 7));
  });
});

describe('difficulty', () => {
  it('fields more advanced replicants at higher difficulty', () => {
    const meanSoph = (d: number) => {
      const rng = seededRng(d * 101);
      let sum = 0;
      for (let i = 0; i < 200; i++) sum += generateSubject(d, rng, 'replicant').sophistication;
      return sum / 200;
    };
    expect(meanSoph(1)).toBeLessThan(0.1);
    expect(meanSoph(5)).toBeGreaterThan(meanSoph(1));
    expect(meanSoph(10)).toBeGreaterThan(0.9);
  });

  it('brings more confounding temperaments at higher difficulty', () => {
    const confounded = (d: number) => {
      const rng = seededRng(d * 13 + 5);
      let n = 0;
      for (let i = 0; i < 400; i++) if (generateSubject(d, rng).temperament !== 'calm') n++;
      return n / 400;
    };
    expect(confounded(10)).toBeGreaterThan(confounded(1) + 0.3);
  });

  it('withdraws instrument aids and questions as difficulty rises', () => {
    expect(aidLevelForDifficulty(1)).toBe(2);
    expect(aidLevelForDifficulty(5)).toBe(1);
    expect(aidLevelForDifficulty(10)).toBe(0);
    expect(questionBudget(1)).toBe(30);
    expect(questionBudget(10)).toBe(12);
  });
});
