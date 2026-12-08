import { generateSubject, questionBudget, type Nature, type Temperament } from './model';
import { seededRng } from './rng';
import {
  runHeadless,
  runInterview,
  summarize,
  type InterviewRun,
  type ResponseSummary,
  type ScriptStep,
} from './scripted';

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

// ---------- the same examiner with the scope and the replay ----------
// The scope shows the flicker of expression that follows a hard question, and
// the replay lets it be timed. This examiner reads those as well as the
// machine. How much better it does than the one above is what the scope is
// worth at each difficulty.

/** What the flickers after the harder questions came to. */
export interface FlickerSummary {
  /** Fraction of hard questions that drew no flicker at all. */
  missRate: number;
  /** Mean seconds from the question to the flicker. NaN if there were none. */
  meanDelay: number;
  /** Mean seconds a flicker was held. NaN if there were none. */
  meanHold: number;
  /** How many flickers that is the mean of. */
  seen: number;
}

/** Only a question at least this provoking can be counted on to draw a flicker from a person. */
const FLICKER_QUESTION = 0.5;

export function summarizeFlickers(run: InterviewRun): FlickerSummary {
  const hard = run.records.filter((r) => r.intensity >= FLICKER_QUESTION);
  const delays: number[] = [],
    holds: number[] = [];
  for (const r of hard) {
    const next = run.records[run.records.indexOf(r) + 1];
    const until = Math.min(r.time + 3.5, next?.time ?? Infinity);
    const f = run.flickers.find((x) => x.start > r.time && x.start <= until);
    if (!f) continue;
    delays.push(f.start - r.time);
    holds.push(f.hold);
  }
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
  return {
    missRate: hard.length ? 1 - delays.length / hard.length : 0,
    meanDelay: mean(delays),
    meanHold: mean(holds),
    seen: delays.length,
  };
}

/** What a person's flickers come to, and how far from that is still a person. */
export const FLICKER_NORM = { delay: 0.4, hold: 0.13, miss: 0.15, delaySlack: 0.14, holdSlack: 0.07, missSlack: 0.25 };

/** A sedated or guarded face gives less away, whoever it belongs to. */
function flickerNormFor(temperament: Temperament): { delay: number; miss: number } {
  switch (temperament) {
    case 'sedated':
      return { delay: FLICKER_NORM.delay + 0.15, miss: 0.5 };
    case 'guarded':
      return { delay: FLICKER_NORM.delay, miss: 0.36 };
    default:
      return { delay: FLICKER_NORM.delay, miss: FLICKER_NORM.miss };
  }
}

/** Higher means more replicant-like. Zero for a face that does what a person's does. */
export function scopeSuspicion(f: FlickerSummary, temperament: Temperament = 'calm'): number {
  const norm = flickerNormFor(temperament);
  const absent = Math.max(0, f.missRate - norm.miss - FLICKER_NORM.missSlack);
  if (!f.seen) return 1.2 * absent;
  const late = Math.max(0, f.meanDelay - norm.delay - FLICKER_NORM.delaySlack);
  const held = Math.max(0, f.meanHold - FLICKER_NORM.hold - FLICKER_NORM.holdSlack);
  return 2.5 * late + 5 * held + 1.2 * absent;
}

/**
 * How closely an examiner can time a flicker from the replay, per flicker, in
 * seconds: the counter gives when it came; how long it was held is judged by eye.
 */
const READING_ERROR = { delay: 0.03, hold: 0.04 };

/** Fraction of subjects called correctly by an examiner who also uses the scope and the replay. */
export function scopeAccuracy(difficulty: number, subjects = 200, seed = 1): number {
  const rng = seededRng(seed * 7919 + difficulty);
  const eye = seededRng(seed * 104729 + difficulty);
  const error = () => (eye() + eye() + eye() + eye() - 2) * 1.73; // roughly a unit normal
  let right = 0;
  for (let i = 0; i < subjects; i++) {
    const profile = generateSubject(difficulty, rng);
    const run = runInterview(profile, seed * 100003 + i * 31 + difficulty, referenceScript(difficulty));
    const f = summarizeFlickers(run);
    const n = Math.sqrt(Math.max(1, f.seen));
    f.meanDelay += (error() * READING_ERROR.delay) / n;
    f.meanHold += (error() * READING_ERROR.hold) / n;
    const total = suspicion(summarize(run.records), profile.temperament) + scopeSuspicion(f, profile.temperament);
    if ((total > SUSPICION_THRESHOLD ? 'replicant' : 'human') === profile.nature) right++;
  }
  return right / subjects;
}
