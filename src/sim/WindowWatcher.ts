import { seededRng, type Rng } from './rng';

// The subject can see out of the window from where they sit, and what goes past
// out there sometimes takes their eye: a great craft nearly always, a car now
// and then. It is not a tell. People and replicants both do it, each at their
// own rate, and never in the moments after a question, when the examiner is
// reading them.
//
// An eye does not go to the middle of a thing and ride there. It lands on some
// part of it (a little high, a little low), and on anything big enough it moves
// about: from the hull to the lamps under it, to the screen, and on. So a look
// out of the window is not a level sweep to one side and back: it goes up and
// down as well. And the window is not the only other thing in the room. Now and
// then, with nothing outside to see, the subject looks the other way, across the
// room, for a moment.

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
export const WATCH = { car: [0.55, 1.0], great: [1.1, 2.4], rest: 5 };
/**
 * How far from the middle of a thing the eye may come to rest on it, across and up, in the eye's
 * picture; and for a great craft, how long it rests on one part before it goes to another
 * (seconds, least and most).
 */
// (Not far: the eye is on the middle of the thing, and goes with it as it moves. On a great craft it shifts a little about that middle.)
export const ROAM = { car: [0.003, 0.004], great: [0.018, 0.016], dwell: [0.45, 1.2] };
/** The look the other way: about how often for a subject of ordinary curiosity, and for how long (seconds). */
export const ASIDE = { every: 90, hold: [0.5, 1.3] };

export class WindowWatcher {
  /** What has come into view, and whether the question of looking at it is still open. */
  private readonly inView = new Map<number, { open: boolean; again: number }>();
  private watching: number | undefined;
  private until = 0;
  private restUntil = 0;
  private t = 0;
  /** How many looks out of the window there have been. For tests and tuning. */
  looks = 0;
  /** How many looks the other way, across the room. */
  asides = 0;
  /** Where on the thing being watched the eye is resting, from its middle; and where it is on its way to. */
  private restX = 0;
  private restY = 0;
  private partX = 0;
  private partY = 0;
  private nextPart = 0;
  private asideUntil = 0;
  private nextAside: number;
  /**
   * Dice of its own, for where the eye lands and for the looks the other way: so that these
   * take nothing from the dice everything else about the subject is thrown with.
   */
  private readonly own: Rng;

  /** curiosity: how readily this subject's eye is drawn (1 ordinary). */
  constructor(
    private readonly rng: Rng = Math.random,
    readonly curiosity = 1,
  ) {
    this.own = seededRng(Math.round(curiosity * 104729) + 31);
    this.nextAside = (ASIDE.every * (0.35 + 0.9 * this.own())) / curiosity;
  }

  /** The eye goes to some part of the thing: a new one, somewhere within its bounds. */
  private part(great: boolean): void {
    const [across, up] = great ? ROAM.great : ROAM.car;
    this.partX = across * (2 * this.own() - 1);
    this.partY = up * (2 * this.own() - 1);
    this.nextPart = this.t + ROAM.dwell[0] + (ROAM.dwell[1] - ROAM.dwell[0]) * this.own();
  }

  /**
   * free: whether the subject's eyes are their own just now (not in the moments after a question, not shut against a light).
   * across: where the gaze goes to look to the other side of the room from the window, if the subject is to do that at all.
   */
  step(dt: number, passing: readonly Passing[], free: boolean, across?: { x: number; y: number }): Looking {
    this.t += dt;
    for (const id of this.inView.keys()) if (!passing.some((p) => p.id === id)) this.inView.delete(id);

    // keep on with what is being watched, while it is there and the time is not up
    if (this.watching !== undefined) {
      const seen = passing.find((p) => p.id === this.watching);
      if (seen && free && this.t < this.until) {
        // (on a great craft the eye moves from one part of it to another; it does not slide there, it goes)
        if (seen.kind !== 'car' && this.t > this.nextPart) this.part(true);
        const k = 1 - Math.exp(-dt / 0.045);
        this.restX += (this.partX - this.restX) * k;
        this.restY += (this.partY - this.restY) * k;
        return { kind: 'follow', x: seen.gazeX + this.restX, y: seen.gazeY + this.restY };
      }
      this.watching = undefined;
      this.restUntil = this.t + WATCH.rest * (0.7 + 0.6 * this.rng());
      return undefined;
    }
    // (while they are looking the other way, their eyes are not free for anything outside)
    free &&= this.t >= this.asideUntil;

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
      this.part(great);
      this.restX = this.partX;
      this.restY = this.partY;
      return { kind: 'turn', x: p.gazeX + this.restX, y: p.gazeY + this.restY, hold };
    }

    // Nothing outside has their eye. Now and then they look the other way: across the room,
    // a little further or less far each time, and not level.
    if (
      across &&
      free &&
      this.t > this.restUntil &&
      this.t > this.nextAside &&
      !passing.some((p) => p.kind !== 'car')
    ) {
      const hold = ASIDE.hold[0] + (ASIDE.hold[1] - ASIDE.hold[0]) * this.own();
      this.asides++;
      this.asideUntil = this.t + hold;
      this.restUntil = this.asideUntil + 1;
      this.nextAside = this.t + (ASIDE.every * (0.45 + 1.1 * this.own())) / this.curiosity;
      return {
        kind: 'turn',
        // (never further that way than they were given: the eye is not finished beyond it)
        x: across.x * (0.6 + 0.4 * this.own()),
        y: across.y + 0.07 * (this.own() - 0.5),
        hold,
      };
    }
    return undefined;
  }
}
