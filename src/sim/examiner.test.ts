import { describe, expect, it } from 'vitest';
import { buildModel, generateSubject } from './model';
import { seededRng } from './rng';
import { runHeadless, summarize } from './scripted';
import { referenceAccuracy, referenceScript, scopeAccuracy, scopeSuspicion, suspicion } from './examiner';

/** Median suspicion the reference examiner assigns to replicants at a difficulty. */
function replicantMedian(difficulty: number): number {
  const rng = seededRng(difficulty * 17);
  const scores: number[] = [];
  for (let i = 0; i < 80; i++) {
    const p = generateSubject(difficulty, rng, 'replicant');
    scores.push(suspicion(summarize(runHeadless(p, i * 13 + difficulty, referenceScript(difficulty))), p.temperament));
  }
  return scores.sort((a, b) => a - b)[40];
}

describe('difficulty curve, judged by the reference examiner', () => {
  const accuracy = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((d) => referenceAccuracy(d, 200));

  it('is close to certain at the easy end', () => {
    expect(accuracy[0]).toBeGreaterThanOrEqual(0.97);
    expect(accuracy[3]).toBeGreaterThanOrEqual(0.93);
  });

  it('is hard but better than a coin toss at the top', () => {
    expect(accuracy[9]).toBeGreaterThan(0.55);
    expect(accuracy[9]).toBeLessThan(0.82);
  });

  it('never gets noticeably easier as difficulty rises', () => {
    for (let i = 1; i < accuracy.length; i++) expect(accuracy[i]).toBeLessThanOrEqual(accuracy[i - 1] + 0.05);
    expect(accuracy[7]).toBeLessThan(accuracy[0]);
    expect(accuracy[9]).toBeLessThan(accuracy[7]);
  });

  it('makes replicants look steadily more human', () => {
    const medians = [1, 3, 5, 7, 9, 10].map(replicantMedian);
    for (let i = 1; i < medians.length; i++) expect(medians[i]).toBeLessThan(medians[i - 1]);
  });
}, 120000);

describe('the scope and the replay, judged by an examiner who uses them', () => {
  const levels = [1, 4, 7, 8, 9, 10];
  const machine = levels.map((d) => referenceAccuracy(d, 200));
  const scope = levels.map((d) => scopeAccuracy(d, 200));

  it('never cost the examiner much, and are close to certain at the easy end', () => {
    for (let i = 0; i < levels.length; i++) expect(scope[i]).toBeGreaterThan(machine[i] - 0.05);
    expect(scope[0]).toBeGreaterThanOrEqual(0.95);
  });

  it('are worth most where the machine alone is failing', () => {
    expect(scope[3]).toBeGreaterThan(machine[3] + 0.03);
    expect(scope[4]).toBeGreaterThan(machine[4] + 0.04);
    expect(scope[5]).toBeGreaterThanOrEqual(machine[5]);
  });

  it('do not settle the hardest cases: a replay can be timed, but people differ', () => {
    expect(scope[5]).toBeLessThan(0.85);
    expect(scope[5]).toBeGreaterThan(0.58);
    expect(scope[5]).toBeLessThan(scope[3]);
  });

  it('give each person a flicker of their own', () => {
    const rng = seededRng(5);
    const people = Array.from({ length: 300 }, () =>
      buildModel({ nature: 'human', sophistication: 0, temperament: 'calm' }, rng),
    );
    const holds = people.map((p) => p.microHold).sort((a, b) => a - b);
    const delays = people.map((p) => p.microDelay).sort((a, b) => a - b);
    expect(holds[270] / holds[30]).toBeGreaterThan(1.6);
    expect(delays[270] / delays[30]).toBeGreaterThan(1.3);
    // the best replicant's flicker falls inside that range...
    const best = Array.from({ length: 300 }, () =>
      buildModel({ nature: 'replicant', sophistication: 1, temperament: 'calm' }, rng),
    );
    const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
    expect(median(best.map((p) => p.microHold))).toBeLessThan(holds[285]);
    expect(median(best.map((p) => p.microDelay))).toBeLessThan(delays[285]);
    // ...and a crude one's is nowhere near it
    const crude = buildModel({ nature: 'replicant', sophistication: 0, temperament: 'calm' }, rng);
    expect(crude.microHold).toBeGreaterThan(holds[299] * 1.5);
  });

  it('allow for a face that gives little away', () => {
    const quiet = { missRate: 0.6, meanDelay: 0.5, meanHold: 0.13, seen: 4 };
    expect(scopeSuspicion(quiet, 'calm')).toBeGreaterThan(0);
    expect(scopeSuspicion(quiet, 'sedated')).toBe(0);
    expect(scopeSuspicion({ missRate: 1, meanDelay: NaN, meanHold: NaN, seen: 0 }, 'calm')).toBeGreaterThan(0.5);
  });
}, 240000);
