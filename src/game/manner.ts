import type { Rng } from '../sim/rng';
import { MAX_DIFFICULTY, MIN_DIFFICULTY, type Temperament } from '../sim/model';

// How a subject takes being questioned. Some get on with it; some turn the
// questions round, go quiet, stand on their rights or simply want to leave.
// It comes from their temperament and from chance, never from what they are:
// a person and a replicant are equally likely to be difficult, so being
// difficult is not a tell. It only makes the interview harder to run.

export type Manner = 'cooperative' | 'combative' | 'evasive' | 'legalistic' | 'frightened';
export const MANNERS: Manner[] = ['cooperative', 'combative', 'evasive', 'legalistic', 'frightened'];

/** For each temperament, the manners it tends to and how likely each is. */
const LEANINGS: Record<Temperament, Array<[Manner, number]>> = {
  calm: [
    ['cooperative', 0.5],
    ['combative', 0.25],
    ['legalistic', 0.25],
  ],
  nervous: [
    ['frightened', 0.5],
    ['evasive', 0.25],
    ['cooperative', 0.25],
  ],
  guarded: [
    ['legalistic', 0.4],
    ['combative', 0.3],
    ['evasive', 0.3],
  ],
  sedated: [
    ['evasive', 0.5],
    ['cooperative', 0.5],
  ],
};

export function pickManner(temperament: Temperament, rng: Rng = Math.random): Manner {
  let roll = rng();
  for (const [manner, chance] of LEANINGS[temperament]) {
    if (roll < chance) return manner;
    roll -= chance;
  }
  return 'cooperative';
}

// What a replicant knows of itself, and what it does about it. The harder the level, the less there is
// to hear: so the kinds that give themselves away in what they say are the common ones at the bottom, and
// at the top most of them are telling the truth as they know it.
//
//   One that does not know it is one answers sincerely: its words give nothing away, only its body. They
//   are few at the easy levels and most of them at the hard ones (unawareChance). Some of those come, under
//   the questions, to see what they are (DAWNS): slowly, a hard question at a time (DOUBT).
//
//   One that does know may work on the examiner: that the two of them have met, that they are of one
//   batch. A crude make does it often and badly, and is easily heard doing it; the best does it rarely,
//   once, and deniably (worksOnExaminer). So it is a tell that fades as the level rises, like the others.

/** How many of the replicants do not know they are: of all of them, at the easiest level and at the hardest. */
export const UNAWARE = { easiest: 0.15, hardest: 0.7 };
/** The chance that a replicant met at this difficulty does not know it is one. */
export function unawareChance(difficulty: number): number {
  const t = Math.min(1, Math.max(0, (difficulty - MIN_DIFFICULTY) / (MAX_DIFFICULTY - MIN_DIFFICULTY)));
  return UNAWARE.easiest + (UNAWARE.hardest - UNAWARE.easiest) * t;
}

/** Of those that do not know, how many come to see it under the questions. */
export const DAWNS = 0.4;
/**
 * How the seeing comes. Each question loaded more than `from` adds to a doubt, by how far over it is
 * times `gains`; the doubt goes from nothing to 1, and is told to whoever plays them in `stages` steps
 * (server/prompts.ts: doubtNote). About six hard questions bring it all the way.
 */
export const DOUBT = { from: 0.3, gains: 0.42, stages: 4 };
/** Which step of it a doubt has come to: 0 none .. DOUBT.stages, when they know. */
export const doubtStage = (doubt: number): number =>
  Math.min(DOUBT.stages, Math.max(0, Math.floor(doubt * DOUBT.stages + 1e-9)));

/**
 * The chance that a replicant that knows what it is works on the examiner as one of its own: most of
 * the crude ones, few of the best. (How it goes about it is its make's as well: server/prompts.ts.)
 */
export const worksOnExaminer = (sophistication: number): number => 0.7 - 0.4 * Math.min(1, Math.max(0, sophistication));

/**
 * How ready each manner is to pass a remark of their own on what is going on round them, when nobody is
 * speaking: the chance, each time something happens that could be remarked on.
 */
export const REMARKS: Record<Manner, number> = {
  cooperative: 0.45,
  combative: 0.6,
  evasive: 0.15,
  legalistic: 0.3,
  frightened: 0.35,
};
