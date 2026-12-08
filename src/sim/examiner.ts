import { generateSubject, questionBudget, type Nature, type Temperament } from './model';
import { seededRng } from './rng';
import { runHeadless, summarize, type ResponseSummary, type ScriptStep } from './scripted';

/**
 * A by-the-book examiner that judges from the machine's readings alone. It is
 * a yardstick for tuning: how often it is right at each difficulty tells us
 * how hard the instruments alone make the game.
 */

/** Typical measured readings for a calm human on provoking questions. */
export const HUMAN_NORM = { latency: 0.42, flush: 0.22 };

/**
 * What a human of this temperament should read. The temperament is on the
 * dossier, so allowing for it is fair play: a sedated human is slow and flat.
 */
export function normFor(temperament: Temperament): { latency: number; flush: number } {
  switch (temperament) {
    case 'sedated':
      return { latency: HUMAN_NORM.latency + 0.24, flush: HUMAN_NORM.flush * 0.5 };
    case 'guarded':
      return { latency: HUMAN_NORM.latency, flush: HUMAN_NORM.flush * 0.7 };
    default:
      return HUMAN_NORM;
  }
}

/** Higher means more replicant-like. Around 0.2 for a human. */
export function suspicion(s: ResponseSummary, temperament: Temperament = 'calm'): number {
  const norm = normFor(temperament);
  const late = Number.isNaN(s.meanLatency) ? 1.2 : Math.max(0, s.meanLatency - norm.latency);
  const flat = Math.max(0, norm.flush - s.meanBlush) / norm.flush;
  return 1.6 * late + 1.2 * s.missRate + 0.8 * flat;
}

export const SUSPICION_THRESHOLD = 0.5;

export const referenceVerdict = (s: ResponseSummary, temperament: Temperament = 'calm'): Nature =>
  suspicion(s, temperament) > SUSPICION_THRESHOLD ? 'replicant' : 'human';

/** The interview the reference examiner gives: calibrate twice, then provoke. */
export function referenceScript(difficulty: number): ScriptStep[] {
  const provoking = Math.min(10, questionBudget(difficulty) - 2);
  const levels = [0.5, 0.7, 0.9, 0.6, 0.8];
  return [
    { wait: 2, intensity: 0.05, label: 'calibration' },
    { wait: 7, intensity: 0.08, label: 'calibration' },
    ...Array.from({ length: provoking }, (_, i) => ({
      wait: 9,
      intensity: levels[i % levels.length],
      label: 'provoke',
    })),
  ];
}

/** Fraction of randomly rolled subjects the reference examiner calls correctly. */
export function referenceAccuracy(difficulty: number, subjects = 200, seed = 1): number {
  const rng = seededRng(seed * 7919 + difficulty);
  let right = 0;
  for (let i = 0; i < subjects; i++) {
    const profile = generateSubject(difficulty, rng);
    const records = runHeadless(profile, seed * 100003 + i * 31 + difficulty, referenceScript(difficulty));
    if (referenceVerdict(summarize(records), profile.temperament) === profile.nature) right++;
  }
  return right / subjects;
}
