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
