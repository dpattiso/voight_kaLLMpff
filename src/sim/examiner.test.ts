import { describe, expect, it } from 'vitest';
import { generateSubject } from './model';
import { seededRng } from './rng';
import { runHeadless, summarize } from './scripted';
import { referenceAccuracy, referenceScript, suspicion } from './examiner';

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
