import type * as THREE from 'three';
import { ball, block, capsule, join, loft, mirrored, plate, ring, rod, tilt } from './hulls';

// The craft that fly past the window: four small ones, the hauler and the
// advertising barge. Each is a lofted hull (hulls.ts) with the things a
// working vehicle has hung on it: engine pods, fins, a canopy, bumpers, racks,
// aerials, lift rings underneath. Nose toward +x, up +y; z is across.

/** A lamp on a craft: where, how big, what colour, and how often it flashes (0: steady). */
export interface Lamp {
  at: [number, number, number];
  size: number;
  color: [number, number, number];
  flash?: number;
  /** Where in its flashing it begins, in radians (left out, each lamp begins where it likes): for lamps that take turns. */
  phase?: number;
  /**
   * Seen from all round. (A lamp off the centre line is otherwise taken to be on that flank and facing
   * out of it, and is not seen from the other side, nor much from ahead.)
   */
  round?: boolean;
  /**
   * Its glare has a ring round it: the halo a very bright lamp is given by the lens that looks at it
   * through wet air. (One lamp on a craft at most: the police's roof light.)
   */
  halo?: boolean;
}

export interface Design {
  body: THREE.BufferGeometry;
  /** Nose to tail. */
  length: number;
  /** Lamps. One given off the centre line is fitted to both flanks. */
  lamps: Lamp[];
}

export const HEAD: [number, number, number] = [7, 8, 10];
export const TAIL: [number, number, number] = [10, 1.1, 0.5];
export const AMBER: [number, number, number] = [10, 5, 0.8];
export const BLUE: [number, number, number] = [1.5, 4, 12];

/** Just proud of a point on the skin, so a lamp there is not sunk in the hull. */
const proud = (p: [number, number, number], by = 0.03): [number, number, number] => [p[0], p[1], p[2] + by];

/** A coupe: a teardrop with a bubble of a canopy, an engine pod on each quarter and a fin on each pod. */
function coupe(): Design {
  const hull = loft({
    length: 3.2,
    width: 1.25,
    top: [
      [-1, 0.12],
      [-0.7, 0.3],
      [-0.25, 0.4],
      [0.2, 0.34],
      [0.6, 0.12],
      [1, -0.03],
    ],
    bottom: [
      [-1, -0.04],
      [-0.6, -0.2],
      [0.55, -0.22],
      [1, -0.1],
    ],
    nose: { full: 2.2, blunt: 0.1 },
    tail: { full: 3, blunt: 0.4 },
    square: 2.6,
    tuck: 0.28,
  });
  const canopy = loft({
    length: 1.3,
    width: 0.8,
    top: [
      [-1, 0.0],
      [-0.35, 0.21],
      [0.3, 0.18],
      [1, 0.0],
    ],
    bottom: [
      [-1, -0.08],
      [1, -0.08],
    ],
    nose: { full: 2, blunt: 0 },
    tail: { full: 2.4, blunt: 0 },
    square: 2.2,
    tuck: 0.3,
  }).geometry.translate(-0.12, 0.36, 0);
  const pod = capsule(1.15, 0.17, [-0.95, 0.03, 0.66]);
  const intake = ring(0.15, 0.035, [-0.4, 0.03, 0.66]);
  const fin = tilt(
    plate(
      [
        [-0.3, 0],
        [0.26, 0],
        [-0.04, 0.44],
        [-0.3, 0.44],
      ],
      0.045,
      [-1.22, 0.14, 0.66],
    ),
    [-1.22, 0.14, 0.66],
    -0.3,
    0,
    0,
  );
  const strut = block(0.5, 0.06, 0.3, [-0.9, 0.05, 0.5], 0.03);
  return {
    body: join([
      hull.geometry,
      canopy,
      ...mirrored(pod),
      ...mirrored(intake),
      ...mirrored(fin),
      ...mirrored(strut),
      // lift rings underneath, fore and aft
      rod(0.07, 0.24, [0.75, -0.25, 0]),
      rod(0.07, 0.26, [-0.55, -0.24, 0]),
      // a blade of a spoiler between the fins
      block(0.2, 0.035, 1.3, [-1.4, 0.5, 0], 0.015),
    ]),
    length: 3.2,
    lamps: [
      { at: proud(hull.skin(0.84, 0.02)), size: 0.07, color: HEAD },
      { at: [-1.54, 0.03, 0.66], size: 0.075, color: TAIL },
      { at: [-0.3, 0.6, 0], size: 0.05, color: BLUE, flash: 2.4 },
    ],
  };
}

/** A cab: a rounded wedge, low at the nose and tall at the back, with a sign on the roof and a bar across the tail. */
function cab(): Design {
  const hull = loft({
    length: 3.25,
    width: 1.38,
    top: [
      [-1, 0.5],
      [-0.72, 0.64],
      [-0.1, 0.6],
      [0.28, 0.42],
      [0.7, 0.1],
      [1, -0.08],
    ],
    bottom: [
      [-1, -0.2],
      [-0.7, -0.28],
      [0.8, -0.28],
      [1, -0.16],
    ],
    nose: { full: 2.6, blunt: 0.3 },
    tail: { full: 4, blunt: 0.68 },
    square: 3.6,
    tuck: 0.3,
  });
  const skirt = capsule(2.2, 0.09, [0, -0.27, 0.64]);
  const liftRing = ring(0.19, 0.045, [1.0, -0.31, 0.38], 'y');
  const aftRing = ring(0.21, 0.045, [-1.05, -0.31, 0.4], 'y');
  const stalk = rod(0.2, 0.025, [-1.42, 0.66, 0.5]);
  return {
    body: join([
      hull.geometry,
      ...mirrored(skirt),
      ...mirrored(liftRing),
      ...mirrored(aftRing),
      ...mirrored(stalk),
      block(0.5, 0.13, 0.72, [-0.42, 0.72, 0], 0.05), // the roof sign
      block(0.26, 0.04, 1.36, [-1.44, 0.77, 0], 0.018), // a wing across the tail
      capsule(1.3, 0.08, [-1.62, -0.1, 0], 'z'), // bumpers
      capsule(0.95, 0.07, [1.56, -0.17, 0], 'z'),
      tilt(rod(0.75, 0.012, [-1.0, 1.0, 0.32]), [-1.0, 0.65, 0.32], 0, 0, 0.3), // a whip aerial, raked back
    ]),
    length: 3.25,
    lamps: [
      { at: proud(hull.skin(0.88, 0.03)), size: 0.07, color: HEAD },
      { at: proud(hull.skin(-0.96, 0.06)), size: 0.08, color: TAIL },
      { at: [-0.42, 0.82, 0], size: 0.06, color: AMBER },
    ],
  };
}

/** A van: all box, but a box with its corners rounded right off, a rack on the roof and its engines slung underneath. */
function van(): Design {
  const hull = loft({
    length: 3.3,
    width: 1.46,
    top: [
      [-1, 0.6],
      [-0.85, 0.66],
      [0.45, 0.64],
      [0.7, 0.5],
      [0.9, 0.2],
      [1, 0.0],
    ],
    bottom: [
      [-1, -0.28],
      [-0.8, -0.32],
      [0.85, -0.32],
      [1, -0.2],
    ],
    nose: { full: 4, blunt: 0.55 },
    tail: { full: 6, blunt: 0.85 },
    square: 4.5,
    tuck: 0.12,
  });
  const rail = capsule(1.9, 0.035, [-0.3, 0.75, 0.46]);
  const engine = capsule(1.05, 0.17, [-0.8, -0.42, 0.42]);
  const nozzle = ring(0.13, 0.04, [-1.3, -0.42, 0.42]);
  const mirror = block(0.07, 0.15, 0.1, [0.78, 0.34, 0.8], 0.03);
  const step = capsule(1.2, 0.05, [0.1, -0.33, 0.72]);
  return {
    body: join([
      hull.geometry,
      ...mirrored(rail),
      ...mirrored(engine),
      ...mirrored(nozzle),
      ...mirrored(mirror),
      ...mirrored(step),
      ...[-1.1, -0.3, 0.5].map((x) => capsule(1.0, 0.03, [x, 0.75, 0], 'z')), // the rack's cross bars
      block(0.62, 0.17, 0.72, [-0.7, 0.8, 0], 0.06), // something lashed to it
      capsule(1.4, 0.075, [1.6, -0.22, 0], 'z'), // bumpers
      capsule(1.42, 0.075, [-1.66, -0.2, 0], 'z'),
      rod(0.5, 0.012, [0.3, 0.92, -0.4]), // a short aerial
    ]),
    length: 3.3,
    lamps: [
      { at: proud(hull.skin(0.93, 0.0)), size: 0.08, color: HEAD },
      { at: proud(hull.skin(-0.985, 0.02)), size: 0.07, color: TAIL },
      { at: proud(hull.skin(-0.985, 0.17)), size: 0.05, color: AMBER, flash: 1.5 },
    ],
  };
}

/** A skiff: long, low and narrow, with an outrigger on each side, a small screen and a tall raked fin. */
function skiff(): Design {
  const hull = loft({
    length: 3.75,
    width: 1.0,
    top: [
      [-1, 0.08],
      [-0.7, 0.16],
      [-0.25, 0.28],
      [0.1, 0.28],
      [0.4, 0.12],
      [1, 0.0],
    ],
    bottom: [
      [-1, -0.05],
      [-0.5, -0.14],
      [0.6, -0.15],
      [1, -0.06],
    ],
    nose: { full: 1.8, blunt: 0.04 },
    tail: { full: 2.6, blunt: 0.3 },
    square: 2.4,
    tuck: 0.2,
  });
  const screen = loft({
    length: 0.75,
    width: 0.6,
    top: [
      [-1, 0.0],
      [-0.2, 0.17],
      [1, 0.0],
    ],
    bottom: [
      [-1, -0.06],
      [1, -0.06],
    ],
    nose: { full: 2, blunt: 0 },
    tail: { full: 3, blunt: 0.2 },
    square: 2.2,
    tuck: 0.35,
  }).geometry.translate(0.12, 0.27, 0);
  const outrigger = capsule(1.6, 0.085, [-0.3, -0.05, 0.8]);
  const fore = block(0.13, 0.045, 0.5, [0.15, -0.05, 0.55], 0.02);
  const aft = block(0.13, 0.045, 0.5, [-0.75, -0.05, 0.55], 0.02);
  return {
    body: join([
      hull.geometry,
      screen,
      ...mirrored(outrigger),
      ...mirrored(fore),
      ...mirrored(aft),
      plate(
        [
          [-0.46, 0],
          [0.22, 0],
          [-0.14, 0.58],
          [-0.42, 0.58],
        ],
        0.05,
        [-1.38, 0.12, 0],
      ), // the fin
      block(0.7, 0.17, 0.56, [-0.78, 0.2, 0], 0.07), // a load, strapped down aft
      rod(0.55, 0.014, [2.05, -0.01, 0], 'x'), // a probe on the nose
      rod(0.06, 0.2, [0.9, -0.16, 0]), // lift rings
      rod(0.06, 0.22, [-0.9, -0.13, 0]),
    ]),
    length: 3.75,
    lamps: [
      { at: proud(hull.skin(0.8, 0.03)), size: 0.06, color: HEAD },
      { at: [-1.1, -0.05, 0.84], size: 0.06, color: TAIL },
      { at: [-1.72, 0.74, 0], size: 0.05, color: [9, 1, 1], flash: 3 },
    ],
  };
}

export const designs = (): Design[] => [coupe(), cab(), van(), skiff()];

/**
 * A police flyer. A wedge of a body, low at the nose and tall and square at the back, most of its
 * front half a bubble of glass; its two front wheels carried well out ahead of it on an arm each,
 * in housings like drums; the back wheels half sunk in its flanks; and on the roof behind the glass,
 * a bar of lamps. It is nobody's in particular: the kind of thing a city like this one would have.
 *
 * onCall: with its roof lamps going, red and blue by turns and a white one between them stuttering.
 * (Otherwise they are dark, and it is one more craft with a bar on its roof.)
 */
export function patrol(onCall: boolean): Design {
  const hull = loft({
    length: 3.0,
    width: 1.36,
    top: [
      [-1, 0.34],
      [-0.72, 0.5],
      [-0.3, 0.53],
      [0.15, 0.4],
      [0.6, 0.17],
      [1, 0.02],
    ],
    bottom: [
      [-1, -0.1],
      [-0.6, -0.24],
      [0.6, -0.22],
      [1, -0.08],
    ],
    nose: { full: 1.8, blunt: 0.25 },
    tail: { full: 3.2, blunt: 0.62 },
    square: 3.0,
    tuck: 0.2,
  });
  // (the glass: set into the slope of the nose, not standing on it)
  const canopy = tilt(
    loft({
      length: 1.6,
      width: 1.02,
      top: [
        [-1, 0.0],
        [-0.45, 0.27],
        [0.25, 0.25],
        [1, 0.0],
      ],
      bottom: [
        [-1, -0.14],
        [1, -0.14],
      ],
      nose: { full: 2, blunt: 0 },
      tail: { full: 2.2, blunt: 0 },
      square: 2.1,
      tuck: 0.3,
    }).geometry.translate(0.22, 0.36, 0),
    [0.22, 0.36, 0],
    0,
    0,
    -0.17,
  );
  // the front wheels, out ahead on their arms
  const arm = capsule(1.0, 0.13, [1.62, -0.07, 0.5]);
  const drum = ball(0.36, 0.36, 0.2, [2.08, -0.07, 0.56]);
  const tyre = ring(0.35, 0.07, [2.08, -0.07, 0.56], 'z');
  // the back ones, half in the flank
  const backTyre = ring(0.31, 0.075, [-0.9, -0.12, 0.64], 'z');
  const backHub = ball(0.3, 0.3, 0.1, [-0.9, -0.12, 0.66]);
  const sill = block(1.5, 0.12, 0.2, [0.05, -0.17, 0.66], 0.05);
  return {
    body: join([
      hull.geometry,
      canopy,
      ...mirrored(arm),
      ...mirrored(drum),
      ...mirrored(tyre),
      ...mirrored(backTyre),
      ...mirrored(backHub),
      ...mirrored(sill),
      // the bar of lamps across the roof, and its domes
      block(0.3, 0.1, 1.06, [PATROL_LAMPS.bar, 0.56, 0], 0.03),
      // (five of them, in a row from one side to the other)
      ...mirrored(ball(0.085, 0.08, 0.085, [PATROL_LAMPS.bar, 0.64, 2 * PATROL_LAMPS.apart])),
      ...mirrored(ball(0.085, 0.08, 0.085, [PATROL_LAMPS.bar, 0.64, PATROL_LAMPS.apart])),
      // (the middle one on a post, above the rest)
      rod(PATROL_LAMPS.raised, 0.03, [PATROL_LAMPS.bar, 0.64 + PATROL_LAMPS.raised / 2, 0]),
      ball(0.085, 0.08, 0.085, [PATROL_LAMPS.bar, 0.64 + PATROL_LAMPS.raised, 0]),
      // the housing of the great lamp in its nose, between the wheels' arms
      ball(0.2, 0.17, 0.24, [1.42, -0.04, 0]),
      // a lip across the tail, and the lift rings underneath
      block(0.3, 0.05, 1.22, [-1.36, 0.47, 0], 0.02),
      rod(0.07, 0.25, [0.55, -0.26, 0]),
      rod(0.07, 0.27, [-0.55, -0.27, 0]),
      // an aerial
      rod(0.5, 0.012, [-1.2, 0.72, 0.4]),
    ]),
    length: 3.9,
    // Its lamps are what is seen of it, coming on. One great white headlamp in its nose, in the middle,
    // between the arms that carry the front wheels; and on the outer side of each front wheel a warm
    // white one. On a call: five across the roof (red, blue, warm white, blue, red, from one side to
    // the other), the reds and the blues taking turns; and underneath, at each of its four corners, a
    // red and a blue doing the same, dimmer than the roof's: they are for whoever is below it.
    // They are far brighter than an ordinary craft's (they are meant to be seen, and against the glare
    // of a city), and they are seen from all round.
    // (A lamp given off the centre line is fitted to both sides: so three are given for the roof's five.)
    lamps: [
      { at: [1.62, -0.04, 0], size: 0.2, color: PATROL_LAMPS.head },
      { at: [2.08, -0.07, 0.8], size: 0.12, color: PATROL_LAMPS.warm, round: true },
      { at: [-1.53, 0.12, 0.5], size: 0.08, color: [16, 1.6, 0.7], round: true },
      ...(onCall
        ? ([
            // the roof
            {
              at: [PATROL_LAMPS.bar, 0.68, 2 * PATROL_LAMPS.apart],
              size: 0.14,
              color: PATROL_LAMPS.red,
              flash: PATROL.flashes,
              phase: 0,
              round: true,
            },
            {
              at: [PATROL_LAMPS.bar, 0.68, PATROL_LAMPS.apart],
              size: 0.14,
              color: PATROL_LAMPS.blue,
              flash: PATROL.flashes,
              phase: Math.PI,
              round: true,
            },
            {
              at: [PATROL_LAMPS.bar, 0.69 + PATROL_LAMPS.raised, 0],
              halo: true,
              // (It stands up off the roof on its bar, to be seen from all round: from ahead as much as from
              // either side. It was taken for a lamp set in the roof, which the hull hides from anyone below
              // and ahead of it: and a flyer coming straight on had no halo.)
              round: true,
              // (a steady light: it does not flash and it does not turn)
              size: 0.13,
              color: PATROL_LAMPS.warm,
            },
            // underneath: a strip of them across it at the front, and another at the back (which begins the
            // other way about, so that the whole of it is never one colour): red, blue, blue, red
            ...(
              [
                [1.0, 0],
                [-1.05, Math.PI],
              ] as const
            ).flatMap(([x, turn]): Lamp[] => [
              {
                at: [x, -0.27, PATROL_LAMPS.strip[1]],
                size: 0.1,
                color: dim(PATROL_LAMPS.red),
                flash: PATROL.flashes,
                phase: turn,
                round: true,
              },
              {
                at: [x, -0.27, PATROL_LAMPS.strip[0]],
                size: 0.1,
                color: dim(PATROL_LAMPS.blue),
                flash: PATROL.flashes,
                phase: turn + Math.PI,
                round: true,
              },
            ]),
          ] satisfies Lamp[])
        : []),
    ],
  };
}
/** How fast the lamps on a police flyer's roof flash, each of them, in turns a second. */
export const PATROL = { flashes: 2.6 };
/**
 * A police flyer's lamps: where along it the bar on its roof is, and how far apart the five lamps on
 * that bar are; their colours; and how bright the ones underneath are beside the roof's.
 */
type Rgb = [number, number, number];
export const PATROL_LAMPS: {
  bar: number;
  apart: number;
  raised: number;
  strip: [number, number];
  red: Rgb;
  blue: Rgb;
  warm: Rgb;
  head: Rgb;
  under: number;
} = {
  bar: -0.52,
  apart: 0.21,
  // how far above the others the roof's middle lamp stands: fifteen centimetres (the craft is some five
  // metres long, and four of these units)
  raised: 0.12,
  // how far out from the middle the lamps of a strip underneath are, each side: the blue, then the red
  strip: [0.2, 0.41],
  red: [44, 3, 1.5],
  blue: [3, 9, 46],
  warm: [30, 24, 14],
  head: [34, 35, 38],
  under: 0.36,
};
const dim = (c: Rgb): Rgb => [c[0] * PATROL_LAMPS.under, c[1] * PATROL_LAMPS.under, c[2] * PATROL_LAMPS.under];

/**
 * The hauler: a slab of a thing, a cab at the front and a long box behind,
 * with everything a municipal lorry carries bolted to the outside of it.
 */
export function haulerBody(): THREE.BufferGeometry {
  const cabin = loft({
    length: 2.5,
    width: 3.2,
    top: [
      [-1, 0.85],
      [-0.15, 0.85],
      [0.35, 0.55],
      [0.8, -0.25],
      [1, -0.7],
    ],
    bottom: [
      [-1, -1.5],
      [0.8, -1.5],
      [1, -1.2],
    ],
    nose: { full: 5, blunt: 0.8 },
    tail: { full: 8, blunt: 0.95 },
    square: 5,
    tuck: 0.1,
  }).geometry.translate(3.45, 0, 0);
  const rail = capsule(6.7, 0.1, [-1.1, 1.86, 1.45]);
  const stack = rod(1.9, 0.16, [2.15, 1.75, 1.25]);
  const stackCap = rod(0.12, 0.2, [2.15, 2.72, 1.25]);
  const tank = capsule(2.5, 0.28, [-2.3, -1.5, 1.8]);
  const ram = tilt(rod(2.0, 0.06, [-4.85, 0.0, 1.5]), [-4.85, 0.0, 1.5], 0, 0, 0.5);
  const ribs = [-4.2, -3.2, -2.2, -1.2, -0.2, 0.8, 1.8].flatMap((x) =>
    mirrored(block(0.13, 2.9, 0.12, [x, 0.1, 1.72], 0.05)),
  );
  const pods = [-3.4, -1.1, 1.2].flatMap((x) => [
    capsule(2.9, 0.33, [x, -1.8, 0], 'z'),
    ...mirrored(rod(0.32, 0.3, [x, -2.16, 0.85], 'y', 0.2)), // the nozzles under each pod
  ]);
  return join([
    block(7.2, 3.3, 3.4, [-1.1, 0.1, 0], 0.36), // the box
    cabin,
    ...ribs,
    ...pods,
    ...mirrored(rail),
    ...[-3.8, -2.4, -1.0, 0.4, 1.8].map((x) => capsule(2.95, 0.07, [x, 1.84, 0], 'z')), // roof ribs
    ...mirrored(stack),
    ...mirrored(stackCap),
    ...mirrored(tank),
    ...mirrored(ram),
    // the tailgate of the hopper, tipped back a little
    tilt(block(0.8, 2.5, 3.0, [-4.85, -0.15, 0], 0.3), [-4.85, -1.4, 0], 0, 0, 0.22),
    capsule(3.0, 0.22, [4.7, -1.28, 0], 'z'), // the chin bumper
    capsule(2.6, 0.08, [4.78, -0.72, 0], 'z'), // and a guard bar above it
    block(0.5, 0.09, 2.9, [3.95, 0.72, 0], 0.04), // a visor over the screen
    block(1.2, 0.5, 1.0, [0.8, 2.12, 0], 0.16), // a housing on the roof
    // a boom folded down along the roof, with its block at the end
    tilt(block(3.4, 0.24, 0.24, [-2.0, 2.3, -0.65], 0.09), [-0.4, 2.1, -0.65], 0, 0, -0.1),
    block(0.22, 0.4, 0.22, [-3.65, 2.28, -0.65], 0.07),
    // masts, one with a crosstree and one with a dish
    rod(1.6, 0.07, [-3.9, 2.55, 0]),
    capsule(1.1, 0.04, [-3.9, 2.9, 0], 'z'),
    rod(1.1, 0.05, [2.2, 2.25, -0.9]),
    tilt(ball(0.42, 0.11, 0.42, [-0.9, 2.45, 0.7]), [-0.9, 2.45, 0.7], 0.5, 0, 0.2),
    rod(0.5, 0.035, [-0.9, 2.15, 0.7]),
  ]);
}

/** The advertising barge: a long shallow hull like a boat's, a deckhouse aft, and a great screen standing on it in a frame. */
export function bargeBody(): THREE.BufferGeometry {
  const hull = loft({
    length: 12.6,
    width: 3.2,
    top: [
      [-1, -1.4],
      [1, -1.35],
    ],
    bottom: [
      [-1, -2.2],
      [-0.8, -2.5],
      [0.65, -2.5],
      [1, -1.7],
    ],
    nose: { full: 2.2, blunt: 0.12 },
    tail: { full: 5, blunt: 0.7 },
    square: 3.4,
    tuck: 0,
  }).geometry.translate(0.5, 0, 0);
  const railing = capsule(8.4, 0.04, [1.0, -1.05, 1.5]);
  const posts = [-3, -1, 1, 3, 5].flatMap((x) => mirrored(rod(0.36, 0.03, [x, -1.22, 1.5])));
  const pods = [-4.2, -1.4, 1.4, 4.2].flatMap((x) => [
    capsule(2.7, 0.3, [x, -2.55, 0], 'z'),
    ...mirrored(rod(0.26, 0.26, [x, -2.86, 0.9], 'y', 0.18)),
  ]);
  return join([
    hull,
    capsule(8.4, 0.28, [0, -2.72, 0]), // the keel
    ...pods,
    ...mirrored(railing),
    ...posts,
    // the deckhouse, a bridge on top of it and a funnel behind
    block(2.2, 1.3, 2.4, [-4.4, -0.75, 0], 0.26),
    block(1.25, 0.5, 1.8, [-4.15, 0.12, 0], 0.16),
    rod(0.95, 0.24, [-5.05, 0.3, 0.7], 'y', 0.2),
    // its mast: crosstree, and a whip above
    rod(2.9, 0.08, [-5.0, 1.3, 0]),
    capsule(1.7, 0.045, [-5.0, 2.3, 0], 'z'),
    rod(0.9, 0.015, [-5.0, 3.15, 0]),
    // the screen's back, and the frame it hangs in
    block(7.1, 4.1, 0.3, [0.7, 1.0, 0], 0.1),
    capsule(7.5, 0.13, [0.7, 3.1, 0]),
    capsule(7.5, 0.13, [0.7, -1.1, 0]),
    capsule(4.4, 0.13, [-2.95, 1.0, 0], 'y'),
    capsule(4.4, 0.13, [4.35, 1.0, 0], 'y'),
    // stays from the top of the frame down to the deck, fore and aft, and the posts it stands on
    tilt(rod(4.9, 0.05, [5.15, 0.9, 0]), [5.15, 0.9, 0], 0, 0, 0.36),
    tilt(rod(4.6, 0.05, [-3.6, 1.0, 0]), [-3.6, 1.0, 0], 0, 0, -0.3),
    ...[-2.2, 0.7, 3.6].map((x) => rod(0.5, 0.15, [x, -1.25, 0])),
  ]);
}
