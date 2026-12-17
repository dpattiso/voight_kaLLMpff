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
/** What is left of somebody's patience once they have been brought to the end of it and have done something about it. */
const A_THREAD = 0.05;
/** What it gives back to be left alone for a moment, with nothing asked: once. */
export const LEFT_ALONE = 0.09;

export class Patience {
  private level: number;
  private streak = 0;
  private readonly rate: number;
  /** They are at the very end of it (see brace): the next hard question is one too many, whatever it is. */
  private hanging = false;
  /** They have been left a silence since the last question, and a second one gives nothing. */
  private waited = false;

  constructor(manner: Manner, temperament: Temperament, difficulty: number, rng: Rng = Math.random) {
    const t = Math.min(1, Math.max(0, (difficulty - MIN_DIFFICULTY) / (MAX_DIFFICULTY - MIN_DIFFICULTY)));
    // harder cases bring subjects with less time for this
    this.rate = DRAIN[manner] * TEMPER[temperament] * (0.85 + 0.35 * t);
    // nobody can be sure quite how much a stranger will take
    this.level = 0.9 + 0.2 * rng();
  }

  /** A question has been put and answered. Returns how the subject is bearing up now. */
  take(intensity: number): Composure {
    this.waited = false;
    if (intensity < SETTLING) {
      this.level = Math.min(1.1, this.level + RELIEF);
      this.streak = 0;
      this.hanging = false;
    } else if (intensity >= WEARING) {
      const weight = (Math.min(1, intensity) - 0.25) / 0.75;
      this.level -= this.rate * weight * (1 + NO_LET_UP * Math.min(this.streak, 4));
      if (this.hanging) this.level = Math.min(this.level, 0);
      this.streak++;
    }
    return this.composure;
  }

  /**
   * The examiner has said nothing, and let it sit. It gives a little back, and breaks a run of hard
   * questions: but only the once. A second silence on top of the first gives nothing: they have seen
   * what is being done.
   */
  leave(): Composure {
    if (!this.waited) {
      this.level = Math.min(1.1, this.level + LEFT_ALONE);
      this.streak = 0;
    }
    this.waited = true;
    return this.composure;
  }

  /**
   * They were brought to the end of it, and have done something other than go (got to their feet,
   * say). They are still there, by a thread: one more hard question and it breaks. An easy one, or
   * being let alone, mends it a little, as it does at any time.
   */
  brace(): Composure {
    this.level = A_THREAD;
    this.hanging = true;
    return this.composure;
  }

  /**
   * They have somewhere to be, and the time is running out (Interview.tick). Whatever else has been
   * asked of them, they are no easier in their mind than this: cap is the most patience they can have
   * left (1: all of it). With none of the time left they are hanging by a thread, as in brace.
   */
  hurry(cap: number): Composure {
    this.level = Math.min(this.level, Math.max(A_THREAD, cap));
    if (cap <= A_THREAD) this.hanging = true;
    return this.composure;
  }

  /** At the very end of it: the next hard question is one too many. */
  get braced(): boolean {
    return this.hanging;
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
