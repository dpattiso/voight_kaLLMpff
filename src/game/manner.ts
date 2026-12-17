import type { Rng } from '../sim/rng';
import type { Temperament } from '../sim/model';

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

/** The chance that a replicant does not know it is one. */
export const UNAWARE_CHANCE = 0.35;

/**
 * From this difficulty up, a replicant that knows what it is is a Nexus-6: the most capable make there is,
 * clever, cold, and set on living. It does not expect the test to save it. What it works on is the examiner:
 * that the two of them are of one batch, that they have known each other, and that the examiner has only
 * forgotten (server/prompts.ts). Nothing in the game ever settles whether it is right.
 */
export const NEXUS_FROM = 8;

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
