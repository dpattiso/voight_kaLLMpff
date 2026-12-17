import * as THREE from 'three';
import { WALL, WINDOW } from './windowPattern';

// The room, set out.
//
// It is one room with one window, in the far wall and off to the right. A long
// table stands across it. Three things are placed at that table, and everything
// else follows from where they are.
//
// The examiner (the player) sits at the table's long near side, facing the far
// wall. The machine stands on the table in front of them, its screens turned
// their way. They look at the machine, not at the subject: that is what the
// machine is for.
//
// The subject sits at the table's right-hand end, just out of the examiner's
// view, turned in toward the machine. They are not across the table with
// their back to the far wall: from there they could not see the window, and
// their eye could not hold its reflection. Where they are, the far wall is in
// front of them. Their cigarette lies in the ashtray at that end of the table,
// by their hand.
//
// The machine's arm reaches out over that end of the table and holds its lens
// a hand's length from the subject's left eye, the one on the examiner's side.
// The subject looks into the lens. The window is then ahead of them and well
// to their right. In a picture of that eye, taken from in front, their right is
// the picture's left: so the window's light falls from the left of the picture,
// the side the nose is on, its reflection lies on that side of the cornea, and
// to glance out of the window the eye turns toward the nose.
//
// One liberty is taken with all this. What is outside the window is given to the subject
// as the examiner sees it, not as it would be from the subject's own seat a little way
// along: the same craft is in the window, in the reflection in the subject's eye, and in
// the subject's mind to glance at, all at the same moment. From two seats it would not be.
//
// The examiner is square on to the subject's left, an arm's length along the
// table: near enough to slide a photograph across, and the one place from which
// the subject cannot watch the examiner and the lens at once.
//
// Lengths are the scene's own units, about a tenth of a metre. x runs to the
// examiner's right, y up, z toward the examiner.

/** Where the examiner's eyes are, near enough: the room is seen from here. */
export const EXAMINER = new THREE.Vector3(0.3, 1.75, 11.2);
/**
 * How far along the table from the machine the subject sits, beyond where they sit at the lens:
 * nothing. (They were tried two metres along it. The lens was then a long way off, their smoke was
 * no longer in the examiner's picture, and they were put back. The table, the wall behind them and
 * the air that is worked out about them all go with this, if it is tried again.)
 */
export const SUBJECT_BACK = 0;
/** The subject's left eye. */
export const SUBJECT = new THREE.Vector3(7.0 + SUBJECT_BACK, 4.0, 2.5);
/**
 * The lens at the end of the machine's arm, which looks at that eye: at the middle of its pupil.
 * It is held a hand's breadth lower than the eye (it was level with it), and so looks up at it a little.
 */
export const LENS = new THREE.Vector3(4.41, 3.1, -0.54);
/** How far up the lens looks to see the eye, in radians. */
export const LENS_LOOKS_UP = Math.atan2(SUBJECT.y - LENS.y, Math.hypot(SUBJECT.x - LENS.x, SUBJECT.z - LENS.z));
/**
 * A way that was given as the subject's head has it (y straight up, z level and toward the lens), as
 * the lens has it, looking up from below: what is level with the eye and in front of it is above
 * the middle of the lens's picture, and what is overhead is a little behind it.
 */
export function asTheLensHasIt(way: THREE.Vector3): THREE.Vector3 {
  const c = Math.cos(LENS_LOOKS_UP),
    s = Math.sin(LENS_LOOKS_UP);
  return way.set(way.x, way.y * c + way.z * s, way.z * c - way.y * s);
}

/**
 * How the machine stands on the table. Nobody sets a thing down dead square: it is turned a
 * few degrees, about the middle of its main screen, the way the examiner pushed it, with its
 * screens a little away from the subject. turn is in radians, anticlockwise seen from above.
 *
 * pivot: the middle of its main screen, in the machine's own measure: what it is turned about.
 * at: where in the room that stands. (The same place: the machine is where its own measure has
 * it. It was tried further along the table, to the examiner's left, to bring it clear of the
 * window behind; and the room was the worse to look at for it, and it was put back.)
 */
export const MACHINE = {
  turn: THREE.MathUtils.degToRad(-3.6),
  pivot: new THREE.Vector3(0.45, 0, 1.815),
  at: new THREE.Vector3(0.45, 0, 1.815),
};

/** A place on the machine, given in the machine's own measure, as a place in the room; and the other way. */
export function machineToRoom(local: THREE.Vector3, into = new THREE.Vector3()): THREE.Vector3 {
  return into.copy(local).sub(MACHINE.pivot).applyAxisAngle(UP, MACHINE.turn).add(MACHINE.at);
}
export function roomToMachine(point: THREE.Vector3, into = new THREE.Vector3()): THREE.Vector3 {
  return into.copy(point).sub(MACHINE.at).applyAxisAngle(UP, -MACHINE.turn).add(MACHINE.pivot);
}

/**
 * The table, and where the subject sits at it. The table is a long one, set against the wall under
 * the window, of the usual height (seventy-five centimetres: the floor is that far below its top,
 * which is where y is 0). The examiner sits at its long side; the subject at its right-hand end, on
 * a chair of the usual height, drawn up to it and turned to the lens. So the subject's eye is some
 * forty centimetres above the table, and a hundred and fifteen above the floor: a seated person's.
 *
 *   TABLE   its ends (left and right, along x), its near edge (toward the examiner: the wall is the
 *           far one), how thick its top is, and how far down the floor is
 *   SEAT    how high the subject's chair is, above the floor
 */
export const TABLE = { left: -22, right: 6.2 + SUBJECT_BACK, near: 12.5, thick: 0.4, floor: -7.5 };
export const SEAT = { high: 4.4 };
/**
 * The room itself. The wall with the window in it is the far one (windowPattern.ts); the door is in
 * the wall on the examiner's left (Corridor.ts), which is where that wall is. This is the rest:
 * the wall on the right, behind the subject; the wall behind the examiner; and how high the
 * ceiling is above the floor (two metres seventy).
 */
/**
 * The second window, which looks out over the city (City.ts). It is in the far wall with the first,
 * to the left of the machine as the examiner has it, and made exactly as the first is: the same size,
 * the same frame and bars, the same blind let down over it. No lamp stands outside this one, and it
 * is not all light: the city is seen through it, between the slats.
 */
export const CITY_WINDOW = { x: -7.4, y: WINDOW.y, halfWide: WINDOW.half, halfTall: WINDOW.half };
/**
 * The two windows look out the same way, on two different things: outside the first is a lamp and
 * the lit haze, and outside the second the city by night. What is outside is divided between them
 * by the line from the examiner's seat through a point of the wall between the two (BETWEEN): from
 * that seat, everything seen through the first window is on one side of it and everything seen
 * through the second on the other. cityShare: how much a place outside is the city's (1) and not
 * the lamp's (0).
 */
export const BETWEEN = 0.9;
export function cityEdge(z: number): number {
  return EXAMINER.x + ((BETWEEN - EXAMINER.x) * (EXAMINER.z - z)) / (EXAMINER.z - WALL.at);
}
export function cityShare(x: number, z: number): number {
  // (the line is fine where it leaves the wall, and broader the further out: a craft crossing it far off changes colour over its own length)
  const broad = Math.min(6, 2 + 0.03 * Math.max(WALL.at - z, 0));
  return THREE.MathUtils.smoothstep(cityEdge(z) - x, -broad, broad);
}
/**
 * At the machine's screen the examiner can close in and move the picture down: but the camera itself
 * goes with it, in over the table, and is never brought lower than this (a height in the room: the
 * table's top is at 0.06). The table is far below it, and so is all that lies on the table before the machine (the folder and its sheets, the pen, the
 * binder, which is the tallest of them): it was taken down through them, and through the table.
 */
export const MONITOR_LOWEST = 0.86;
/**
 * How far down the picture at the machine's screen may be moved, where the camera is this high before
 * it is moved at all, half the height it sees at the screen is this much, and it is zoomed in this far:
 * as far as keeps the picture inside what the plain view shows, and the camera above MONITOR_LOWEST.
 */
export function monitorDown(cameraHigh: number, half: number, zoom: number): number {
  return Math.max(0, Math.min(half * (1 - 1 / zoom), cameraHigh - MONITOR_LOWEST));
}

export const WALLS = { right: 24 + SUBJECT_BACK, behind: 36, ceiling: 27 };

/** Where the ashtray stands on the table: between the two of them, in reach of both. */
export const ASHTRAY = { x: 3.0, z: 2.9 };

const UP = new THREE.Vector3(0, 1, 0);
const ahead = new THREE.Vector3();
const right = new THREE.Vector3();
const to = new THREE.Vector3();

/**
 * Where something in the room is as the subject has it, looking into the lens:
 * x how far to their right, y how far above their eye, z how far in front.
 */
export function fromTheSeat(point: THREE.Vector3, into = new THREE.Vector3()): THREE.Vector3 {
  ahead.copy(LENS).sub(SUBJECT).setY(0).normalize();
  right.crossVectors(ahead, UP);
  to.copy(point).sub(SUBJECT);
  return into.set(to.dot(right), to.y, to.dot(ahead));
}

/**
 * The way to something in the room, in the picture the lens takes of the eye:
 * x to the picture's right (the subject's left), y up, z out of the picture
 * toward the lens. The eye's lights are given in the same way.
 */
export function inTheEyesPicture(point: THREE.Vector3, into = new THREE.Vector3()): THREE.Vector3 {
  fromTheSeat(point, into);
  return into.set(-into.x, into.y, into.z).normalize();
}

/**
 * A point of the room, and a direction in it, in the axes of the eye's picture (x to the picture's right,
 * which is the subject's left; y up; z out toward the lens), measured from the eye and not made to unit
 * length: for placing in the eye's reflections something that has a place and a size in the room.
 */
export function placeInTheEyesPicture(point: THREE.Vector3, into = new THREE.Vector3()): THREE.Vector3 {
  fromTheSeat(point, into);
  return into.set(-into.x, into.y, into.z);
}
export function wayInTheEyesPicture(way: THREE.Vector3, into = new THREE.Vector3()): THREE.Vector3 {
  ahead.copy(LENS).sub(SUBJECT).setY(0).normalize();
  right.crossVectors(ahead, UP);
  return into.set(-way.dot(right), way.y, way.dot(ahead));
}

/** How far round to their right, and how far up, the subject must look to see it: both in radians. */
export function bearingFromTheSeat(point: THREE.Vector3): { round: number; up: number } {
  const p = fromTheSeat(point, to);
  return { round: Math.atan2(p.x, p.z), up: Math.atan2(p.y, Math.hypot(p.x, p.z)) };
}

/** How much of a look to one side the eye itself makes; the head turns for the rest. */
const EYES_SHARE = 0.6;
/** How far the iris travels across the picture for the eye's turn: the picture's units for a quarter turn. */
const IRIS_TRAVEL = 1.15;
/** The eye turns no further than this, in radians, however far off the thing is. */
const EYES_LIMIT = 0.5;

/**
 * Where the subject's gaze goes, in the eye's picture, to look at something in
 * the room: 0, 0 is into the lens. For anything out of the window x comes out
 * negative: toward the nose.
 */
export function gazeToward(point: THREE.Vector3): { x: number; y: number } {
  const { round, up } = bearingFromTheSeat(point);
  const turn = THREE.MathUtils.clamp(round * EYES_SHARE, -EYES_LIMIT, EYES_LIMIT);
  const lift = THREE.MathUtils.clamp(up * EYES_SHARE, -EYES_LIMIT, EYES_LIMIT);
  return { x: -IRIS_TRAVEL * Math.sin(turn), y: IRIS_TRAVEL * Math.sin(lift) };
}

/**
 * Where the subject's gaze goes to look the other way from the window: as far round to their
 * other hand as the window is to this one, near enough, and lower, at the table and the
 * examiner's side of it and not at the wall. Nothing flies past there. They look all the same.
 */
export function gazeAcross(): { x: number; y: number } {
  const window = gazeToward(WINDOW_CENTRE);
  return { x: -0.85 * window.x, y: window.y - 0.1 };
}

/**
 * Where something outside stands in the window, looked at from a place in the
 * room: -1..1 across and up the glass. Outside that it cannot be seen from there.
 */
export function throughTheWindow(from: THREE.Vector3, point: THREE.Vector3): { u: number; v: number } {
  const k = (from.z - WINDOW.z) / (from.z - point.z);
  return {
    u: (from.x + (point.x - from.x) * k - WINDOW.x) / WINDOW.half,
    v: (from.y + (point.y - from.y) * k - WINDOW.y) / WINDOW.half,
  };
}

/** The middle of the window. */
export const WINDOW_CENTRE = new THREE.Vector3(WINDOW.x, WINDOW.y, WINDOW.z);

/**
 * The widest the picture is ever drawn, as its width over its height. In a window wider than that for its
 * height, the picture is this shape and stands in the middle of it.
 */
export const WIDEST_PICTURE = 2.2;
/** How wide the picture is, in a window of this size. */
export function pictureWide(windowWide: number, windowTall: number): number {
  return Math.min(windowWide, Math.round(windowTall * WIDEST_PICTURE));
}
