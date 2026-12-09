import { normFor } from '../sim/examiner';
import type { Nature, Temperament } from '../sim/model';
import type { Manner } from './manner';
import { SETTLING, WEARING } from './patience';
import type { StimulusRecord } from '../sim/SubjectSim';

// After the verdict the examiner is shown the interview again, question by
// question, with what each response meant: which readings were what a person
// gives and which were what a replicant gives. Knowing only that the call was
// wrong teaches nothing; this is what was there to be seen.

/** One thing a response showed, and which way it points. */
export interface Sign {
  label: string;
  /** What gives this kind of reading. 'neither' is a plain fact that points nowhere. */
  points: Nature | 'neither';
}

export interface DebriefRow {
  question: string;
  /** How provoking the question was, 0..1. */
  intensity: number;
  /** Below this a question is only there to set a baseline. */
  provoking: boolean;
  pupil: Sign;
  flush: Sign;
  flicker: Sign;
}

export interface InterviewReview {
  rows: DebriefRow[];
  /** What, looking back, there was to go on: at most a few plain sentences. */
  hindsight: string[];
}

export interface AskedQuestion {
  text: string;
  intensity: number;
  record: StimulusRecord;
}

/** A flicker of expression: when it began, on the subject's clock, and how long it was held. */
export interface Flicker {
  start: number;
  hold: number;
}

const PROVOKING = 0.3;
/** A flicker held longer than this, or arriving later than this, was produced rather than felt. */
const PERFORMED = { hold: 0.35, delay: 0.95 };

function flickerAfter(
  record: StimulusRecord,
  next: StimulusRecord | undefined,
  flickers: Flicker[],
): Flicker | undefined {
  const until = Math.min(record.time + 3.5, next?.time ?? Infinity);
  return flickers.find((f) => f.start > record.time && f.start <= until);
}

export function reviewInterview(
  asked: AskedQuestion[],
  flickers: Flicker[],
  truth: Nature,
  temperament: Temperament,
  /** Set if the subject got up and left: how they took being questioned. */
  walkedOut?: Manner,
): InterviewReview {
  const norm = normFor(temperament);
  const rows: DebriefRow[] = asked.map((q, i) => {
    const r = q.record;
    const provoking = q.intensity >= PROVOKING;
    const flick = flickerAfter(r, asked[i + 1]?.record, flickers);
    const delay = flick ? flick.start - r.time : 0;

    let pupil: Sign;
    // (a pupil that the light in the room was moving at the time tells nothing either way)
    if (r.disturbed) pupil = { label: 'spoiled by the light', points: 'neither' };
    else if (!provoking)
      pupil =
        r.latency === null ? { label: 'steady', points: 'neither' } : { label: 'jumped at nothing', points: 'neither' };
    else if (r.latency === null) pupil = { label: 'no response', points: 'replicant' };
    else if (r.latency > norm.latency + 0.3) pupil = { label: `late, ${r.latency.toFixed(2)} s`, points: 'replicant' };
    else pupil = { label: `prompt, ${r.latency.toFixed(2)} s`, points: 'human' };

    let flush: Sign;
    if (!provoking) flush = { label: '', points: 'neither' };
    else if (r.blushDelta < norm.flush * 0.4) flush = { label: 'flat', points: 'replicant' };
    else if (r.blushDelta < norm.flush * 0.75) flush = { label: 'faint', points: 'neither' };
    else flush = { label: 'rose', points: 'human' };

    let flicker: Sign;
    if (!flick)
      flicker =
        provoking && q.intensity >= 0.45 ? { label: 'none', points: 'replicant' } : { label: '', points: 'neither' };
    else if (!provoking) flicker = { label: 'a twitch, unprompted', points: 'neither' };
    else if (flick.hold > PERFORMED.hold || delay > PERFORMED.delay)
      flicker = { label: `late and held, at ${delay.toFixed(1)} s`, points: 'replicant' };
    else flicker = { label: `at ${delay.toFixed(1)} s, gone at once`, points: 'human' };

    return { question: q.text, intensity: q.intensity, provoking, pupil, flush, flicker };
  });

  // What there was to go on, said plainly.
  const hard = rows.filter((r) => r.provoking);
  const count = (which: Nature) =>
    hard.reduce((n, r) => n + [r.pupil, r.flush, r.flicker].filter((s) => s.points === which).length, 0);
  const forTruth = count(truth),
    against = count(truth === 'human' ? 'replicant' : 'human');
  const hindsight: string[] = [];
  if (walkedOut) {
    // how many hard questions came one after another before they went
    let run = 0;
    for (let i = asked.length - 1; i >= 0 && asked[i].intensity >= SETTLING; i--)
      if (asked[i].intensity >= WEARING) run++;
    hindsight.push(
      `The subject walked out after ${run} hard question${run === 1 ? '' : 's'} with nothing easier between them. A plain question now and then lets a subject settle, and a ${walkedOut} one needs it sooner than most. Walking out says nothing about what they were.`,
    );
  }
  if (!hard.length) {
    hindsight.push(
      'No provoking question was asked, so the machine had nothing to measure. Baseline questions alone cannot tell a person from a replicant.',
    );
    return { rows, hindsight };
  }
  const spoiled = hard.filter((r) => r.pupil.label === 'spoiled by the light').length;
  if (spoiled)
    hindsight.push(
      `${spoiled === 1 ? 'One hard question was' : `${spoiled} hard questions were`} asked while the light in the room was changing: something at the window, a beam through the blind. The pupil answers to light before it answers to anything else, so those pupil readings were thrown away. Wait for the window to clear before you ask.`,
    );
  const kind = truth === 'human' ? 'a person' : 'a replicant';
  hindsight.push(
    `Over ${hard.length} provoking question${hard.length === 1 ? '' : 's'}, ${forTruth} reading${forTruth === 1 ? '' : 's'} pointed to ${kind} and ${against} pointed the other way.`,
  );
  // the clearest single moment
  const strength = (r: DebriefRow) =>
    [r.pupil, r.flush, r.flicker].filter((s) => s.points === truth).length * (0.5 + r.intensity);
  const clearest = [...hard].sort((a, b) => strength(b) - strength(a))[0];
  if (clearest && strength(clearest) > 0) {
    const named: Array<[string, Sign]> = [
      ['pupil', clearest.pupil],
      ['flush', clearest.flush],
      ['flicker', clearest.flicker],
    ];
    const signs = named.filter(([, sign]) => sign.points === truth && sign.label);
    hindsight.push(
      `The clearest moment was "${shorten(clearest.question, 70)}": ${signs.map(([what, sign]) => `${what} ${sign.label}`).join('; ')}.`,
    );
  }
  // does the response grow with the question? a person's does
  if (hard.length >= 3) {
    const spread = Math.max(...hard.map((r) => r.intensity)) - Math.min(...hard.map((r) => r.intensity));
    if (spread >= 0.25) {
      const k = correlation(
        hard.map((r) => r.intensity),
        asked.filter((q) => q.intensity >= PROVOKING).map((q) => q.record.peakDilation),
      );
      if (k > 0.45) hindsight.push('The harder the question, the larger the response: that is how a person reacts.');
      else if (k < 0.15)
        hindsight.push('The response was much the same whatever was asked: a reaction played back, not felt.');
    }
  }
  if (against > forTruth)
    hindsight.push(
      temperament === 'sedated' || temperament === 'guarded'
        ? `Most of the readings pointed the wrong way. A ${temperament} subject reads slow and flat whatever they are: this one needed the scope, or more questions.`
        : 'Most of the readings pointed the wrong way. An advanced model, or an unlucky run: more questions would have settled it.',
    );
  if (
    hard.every((r) => !r.flicker.label || r.flicker.points !== 'human') &&
    truth === 'human' &&
    hard.some((r) => r.flicker.points === 'replicant')
  )
    hindsight.push(
      'Their face gave little away, which looked bad for them. It happens with the sedated and the guarded.',
    );
  return { rows, hindsight };
}

export const shorten = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;

function correlation(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return 0;
  const mx = xs.slice(0, n).reduce((a, b) => a + b, 0) / n,
    my = ys.slice(0, n).reduce((a, b) => a + b, 0) / n;
  let sxy = 0,
    sxx = 0,
    syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
}
