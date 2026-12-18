import * as THREE from 'three';
import { LENS, LENS_LOOKS_UP, SUBJECT } from './layout';

// The machine is set up for somebody sitting down: the lens a hand's breadth from the eye, a little
// below it, looking up. A subject who gets to their feet takes the eye out of that. The arm goes after
// them as far as it is made to (Machine.follow), which is not all the way: so the lens ends up looking
// at the eye from further below, a little from one side, and from further off. This is what the scope
// then shows of it, worked out from where the eye and the lens have got to in the room.

/**
 * The furthest from its usual angle the eye is ever drawn, in degrees: the picture of the lids holds
 * up to about this (EyeRenderer.eyeCamera). An arm left further behind than that shows no worse.
 */
export const FOLLOWS_MOST = { up: 13, round: 7 };
/** How long the arm is in catching up with a head that has moved, in seconds: it is a motor on a hinge. */
export const ARM_LAGS = 0.8;
/** How long it takes somebody to get up out of a chair, or back down into one; and to put a hand somewhere, or bring it out. */
export const POSTURE_TAKES = { stand: 1.2, away: 1.4 };
/**
 * How far out of the middle of the lens's picture the eye goes, when it has gone all the way up and the
 * arm has not yet moved at all: in the picture's own measure (its height is about one). It is out of
 * the top of it. As the arm catches up, it comes back.
 */
export const LEFT_BEHIND = { up: 0.95, across: 0.22, away: 1.9 };

const level = (from: THREE.Vector3, to: THREE.Vector3) => Math.hypot(to.x - from.x, to.z - from.z);

/**
 * The eye as the lens has it, from wherever the two of them are: how much further up at it the lens
 * looks than it does at somebody in the chair, and how much further round (both in degrees, and no
 * more than FOLLOWS_MOST); and how near it is, against where it is kept (1: as near; less: further off).
 */
export function viewOf(eye: THREE.Vector3, lens: THREE.Vector3): { up: number; round: number; near: number } {
  const up = THREE.MathUtils.radToDeg(Math.atan2(eye.y - lens.y, level(lens, eye)) - LENS_LOOKS_UP);
  // (round: which way the eye has gone from the line the lens was set along, seen from above)
  const was = Math.atan2(SUBJECT.x - LENS.x, SUBJECT.z - LENS.z);
  const now = Math.atan2(eye.x - lens.x, eye.z - lens.z);
  const round = THREE.MathUtils.radToDeg(Math.atan2(Math.sin(now - was), Math.cos(now - was)));
  return {
    up: THREE.MathUtils.clamp(up, -FOLLOWS_MOST.up, FOLLOWS_MOST.up),
    round: THREE.MathUtils.clamp(round, -FOLLOWS_MOST.round, FOLLOWS_MOST.round),
    near: SUBJECT.distanceTo(LENS) / Math.max(eye.distanceTo(lens), 1e-3),
  };
}
