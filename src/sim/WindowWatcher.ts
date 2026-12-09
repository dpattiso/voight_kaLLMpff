import type { Rng } from './rng';

// The subject can see out of the window from where they sit, and what goes past
// out there sometimes takes their eye: a great craft nearly always, a car now
// and then. It is not a tell. People and replicants both do it, each at their
// own rate, and never in the moments after a question, when the examiner is
// reading them.

/** Something passing outside, as the subject has it. */
export interface Passing {
  /** The same number for as long as it is the same craft. */
  id: number;
  kind: 'car' | 'hauler' | 'barge';
  /** Whether it is close to the building (a far-off car draws nobody's eye). */
  near: boolean;
  /** Where the gaze goes to look at it, in the eye's picture. */
  gazeX: number;
  gazeY: number;
}

/** What the eyes are to do this moment. */
export type Looking =
  { kind: 'turn'; x: number; y: number; hold: number } | { kind: 'follow'; x: number; y: number } | undefined;

/** How likely each kind of thing is to be looked at when it comes into view, for a subject of ordinary curiosity. */
export const NOTICE = { barge: 0.75, hauler: 0.85, car: 0.16, farCar: 0.03 };
/** For how long (seconds, least and most), and how long before anything else is looked at. */
export const WATCH = { car: [0.45, 0.9], great: [1.1, 2.4], rest: 5 };

export class WindowWatcher {
  /** What has come into view, and whether the question of looking at it is still open. */
  private readonly inView = new Map<number, { open: boolean; again: number }>();
  private watching: number | undefined;
  private until = 0;
  private restUntil = 0;
  private t = 0;
  /** How many looks out of the window there have been. For tests and tuning. */
  looks = 0;

  /** curiosity: how readily this subject's eye is drawn (1 ordinary). */
  constructor(
    private readonly rng: Rng = Math.random,
    readonly curiosity = 1,
  ) {}

  /** free: whether the subject's eyes are their own just now (not in the moments after a question, not shut against a light). */
  step(dt: number, passing: readonly Passing[], free: boolean): Looking {
    this.t += dt;
    for (const id of this.inView.keys()) if (!passing.some((p) => p.id === id)) this.inView.delete(id);

    // keep on with what is being watched, while it is there and the time is not up
    if (this.watching !== undefined) {
      const seen = passing.find((p) => p.id === this.watching);
      if (seen && free && this.t < this.until) return { kind: 'follow', x: seen.gazeX, y: seen.gazeY };
      this.watching = undefined;
      this.restUntil = this.t + WATCH.rest * (0.7 + 0.6 * this.rng());
      return undefined;
    }

    for (const p of passing) {
      let known = this.inView.get(p.id);
      if (!known) {
        // it has just come into view: is it looked at?
        const chance = p.kind === 'car' ? (p.near ? NOTICE.car : NOTICE.farCar) : NOTICE[p.kind];
        known = { open: this.rng() < Math.min(0.95, chance * this.curiosity), again: 0 };
        this.inView.set(p.id, known);
      } else if (!known.open && known.again > 0 && this.t > known.again) {
        // a great craft that stays is looked at again, sometimes
        known.open = true;
        known.again = 0;
      }
      if (!known.open) continue;
      // a car is gone in a moment: if the eyes are not free now, it is missed
      if (!free || this.t < this.restUntil) {
        if (p.kind === 'car') known.open = false;
        continue;
      }
      known.open = false;
      const great = p.kind !== 'car';
      const [least, most] = great ? WATCH.great : WATCH.car;
      const hold = least + (most - least) * this.rng();
      if (great && this.rng() < 0.4) known.again = this.t + hold + 4 + 6 * this.rng();
      this.watching = p.id;
      this.until = this.t + hold;
      this.looks++;
      return { kind: 'turn', x: p.gazeX, y: p.gazeY, hold };
    }
    return undefined;
  }
}
