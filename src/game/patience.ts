import { MAX_DIFFICULTY, MIN_DIFFICULTY, type Temperament } from '../sim/model';
import type { Rng } from '../sim/rng';
import type { Manner } from './manner';

// Nobody sits through this for ever. Every hard question wears at the subject,
// and hard questions one after another wear faster than the same questions
// with room to breathe between them. A plain question lets them settle. Press
// too far without let-up and they get up and go, and the examiner has to call
// it on what there is.
//
// How long a subject lasts comes from their manner and temperament, never from
// what they are: a person and a replicant walk out equally readily, so walking
// out is not a tell.

/** How the subject is bearing up, as anyone across the table could see. */
export type Composure = 'settled' | 'restless' | 'on edge' | 'gone';
export const COMPOSURES: Composure[] = ['settled', 'restless', 'on edge', 'gone'];

/** What a full-strength question costs each manner, as a fraction of all the patience they have. */
const DRAIN: Record<Manner, number> = {
  cooperative: 0.05,
  combative: 0.09,
  evasive: 0.08,
  legalistic: 0.11,
  frightened: 0.12,
};
const TEMPER: Record<Temperament, number> = { calm: 1, nervous: 1.15, guarded: 1, sedated: 0.7 };

/** A question less provoking than this lets the subject settle. */
export const SETTLING = 0.2;
/** A question at least this provoking wears at them. */
export const WEARING = 0.3;
/** What a settling question gives back. */
const RELIEF = 0.15;
/** Each hard question straight after another costs this much more, up to four in a row. */
const NO_LET_UP = 0.25;

export class Patience {
  private level: number;
  private streak = 0;
  private readonly rate: number;

  constructor(manner: Manner, temperament: Temperament, difficulty: number, rng: Rng = Math.random) {
    const t = Math.min(1, Math.max(0, (difficulty - MIN_DIFFICULTY) / (MAX_DIFFICULTY - MIN_DIFFICULTY)));
    // harder cases bring subjects with less time for this
    this.rate = DRAIN[manner] * TEMPER[temperament] * (0.85 + 0.35 * t);
    // nobody can be sure quite how much a stranger will take
    this.level = 0.9 + 0.2 * rng();
  }

  /** A question has been put and answered. Returns how the subject is bearing up now. */
  take(intensity: number): Composure {
    if (intensity < SETTLING) {
      this.level = Math.min(1.1, this.level + RELIEF);
      this.streak = 0;
    } else if (intensity >= WEARING) {
      const weight = (Math.min(1, intensity) - 0.25) / 0.75;
      this.level -= this.rate * weight * (1 + NO_LET_UP * Math.min(this.streak, 4));
      this.streak++;
    }
    return this.composure;
  }

  /** Hard questions put one after another with nothing easier between them. */
  get unbroken(): number {
    return this.streak;
  }

  get composure(): Composure {
    if (this.level <= 0) return 'gone';
    if (this.level < 0.3) return 'on edge';
    if (this.level < 0.6) return 'restless';
    return 'settled';
  }
}
