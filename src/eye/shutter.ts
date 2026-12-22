// Motion blur for the scope, done the way a film camera does it: the shutter
// stays open for part of each frame, and whatever moves in that time is
// smeared across the film. Here the eye is drawn at several moments within the
// open shutter and the drawings are added together. A still eye is drawn once.

/** Everything about the eye that moves fast enough to blur. */
export interface Pose {
  gazeX: number;
  gazeY: number;
  headX: number;
  headY: number;
  headScale: number;
  headRoll: number;
  blink: number;
  pupil: number;
  lidLift: number;
}

/** The fraction of each frame for which the shutter is open (a film camera's 180 degrees). */
export const SHUTTER = 0.5;
/** Movement, in pixels, that one drawing is allowed to stand for before another is added. */
const PIXELS_PER_DRAWING = 2.5;
// How far, in half picture heights, a full change of each kind moves things on screen.
const LID_TRAVEL = 0.75;
const HEAD_REACH = 1.5;

/** How many pixels the picture moves between two poses, at the fastest-moving point. */
export function travel(from: Pose, to: Pose, pixelsPerUnit: number): number {
  const gaze = Math.hypot(to.gazeX - from.gazeX, to.gazeY - from.gazeY) * to.headScale;
  const head = Math.hypot(to.headX - from.headX, to.headY - from.headY);
  const lid = Math.abs(to.blink - from.blink) * LID_TRAVEL;
  const lean = (Math.abs(to.headScale - from.headScale) + Math.abs(to.headRoll - from.headRoll)) * HEAD_REACH;
  return Math.max(gaze + head, lid, lean) * pixelsPerUnit;
}

/** How many moments to draw for that much movement during the open shutter. */
export function drawingsFor(travelPixels: number, most: number): number {
  const wanted = Math.ceil((travelPixels * SHUTTER) / PIXELS_PER_DRAWING);
  return Math.min(Math.max(wanted, 1), Math.max(1, Math.floor(most)));
}

/**
 * The moments to draw, as fractions of the way from the last frame's pose (0)
 * to this frame's (1). They are spread evenly over the time the shutter was
 * open, which is the last part of the frame.
 */
export function moments(count: number): number[] {
  return Array.from({ length: count }, (_, k) => 1 - (SHUTTER * (k + 0.5)) / count);
}

export function between(from: Pose, to: Pose, t: number): Pose {
  const mix = (a: number, b: number) => a + (b - a) * t;
  return {
    gazeX: mix(from.gazeX, to.gazeX),
    gazeY: mix(from.gazeY, to.gazeY),
    headX: mix(from.headX, to.headX),
    headY: mix(from.headY, to.headY),
    headScale: mix(from.headScale, to.headScale),
    headRoll: mix(from.headRoll, to.headRoll),
    blink: mix(from.blink, to.blink),
    pupil: mix(from.pupil, to.pupil),
    lidLift: mix(from.lidLift, to.lidLift),
  };
}

// How many of those drawings the machine can afford.
//
//   Each drawing is the whole eye over again. A still eye is drawn once; one that is moving, as many as
//   six times, and closest in (where the same movement crosses the most of the picture, and the iris,
//   which costs most, fills it) that was three to five times for nearly every picture: a picture took
//   three times as long as there was time for, and the scope ran at a third of its speed. A smear that
//   arrives late is worth less than a sharp picture on time. So the scope is given as many drawings as
//   it has been keeping up with: when pictures come late it is given fewer, down to the one, and when
//   they have come on time for a while it is tried with one more.
/** A picture is late that took this many times as long as it was meant to... */
export const LATE = 1.25;
/** ...and the drawings are cut when this many of the last few (so many) were: one late picture is a hiccup, not a habit. */
export const LATE_ENOUGH = 2;
export const LATE_WITHIN = 8;
/**
 * After a cut, how long (seconds) before one more drawing is tried. If that try is cut in its turn, the next
 * is left twice as long, and so on up to the longest: a machine that cannot do it is not asked every few seconds.
 */
export const TRIES_AGAIN = 3;
export const TRIES_AGAIN_AT_MOST = 30;
/** A try that is cut within this long (seconds) of being made has failed. */
const TRY_FAILS_WITHIN = 2;
/** The first pictures after the scope is taken up are slow for reasons of their own, and are not counted: so many. */
export const SETTLES = 20;

export class ShutterBudget {
  /** How many drawings a picture may have, for now. */
  allowed: number;
  private readonly late: boolean[] = [];
  private triesAt = 0;
  private triedAt = -Infinity;
  private wait = TRIES_AGAIN;
  private settling = SETTLES;

  /** most: as many as a picture is ever given. */
  constructor(private readonly most: number) {
    this.allowed = Math.max(1, Math.floor(most));
  }

  /**
   * A picture has been drawn. took: how long since the one before (ms). meant: how long that was meant
   * to be. drew: how many drawings of the eye were in it. now: the time (seconds). Returns how many
   * drawings the next picture may have.
   */
  frame(took: number, meant: number, drew: number, now: number): number {
    if (this.settling > 0) {
      this.settling--;
      return this.allowed;
    }
    const most = Math.max(1, Math.floor(this.most));
    this.late.push(took > LATE * meant);
    if (this.late.length > LATE_WITHIN) this.late.shift();
    const lately = this.late.filter(Boolean).length;
    if (lately >= LATE_ENOUGH && drew > 1) {
      // (one fewer than it was drawn with, which may be fewer already than it was allowed)
      this.allowed = Math.max(1, Math.min(this.allowed, drew) - 1);
      this.late.length = 0;
      this.wait = now - this.triedAt < TRY_FAILS_WITHIN ? Math.min(2 * this.wait, TRIES_AGAIN_AT_MOST) : TRIES_AGAIN;
      this.triesAt = now + this.wait;
    } else if (lately === 0 && this.late.length >= LATE_WITHIN && this.allowed < most && now >= this.triesAt) {
      this.allowed += 1;
      this.late.length = 0;
      this.triedAt = now;
      this.triesAt = now + TRIES_AGAIN;
    }
    return this.allowed;
  }

  /** The scope has been taken up again: its first pictures say nothing about what it can keep up with. */
  rest(): void {
    this.late.length = 0;
    this.settling = SETTLES;
  }
}
