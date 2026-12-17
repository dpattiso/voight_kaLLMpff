// The machine's bulk: the few large boxes it is made of and the arm that carries its lens, in the
// machine's own measure (x to its right as the examiner faces it, y up from the table, z toward the
// examiner). They are set down here, apart from the building of the thing (Machine.ts), because where
// they stand matters to more than the machine: they are what is in the way of the window, what the
// subject would have to see round to read a screen, and what the room's smoke has to go round.

/** A box: its size across, up and through, and where its middle is. */
export type Box = readonly [w: number, h: number, d: number, x: number, y: number, z: number];

export const BODY = {
  /** The slab everything stands on. */
  base: [6.4, 1.0, 4.4, 0, 0.5, -0.5],
  /** The housing of the main screen. */
  housing: [2.7, 3.0, 2.65, 0.5, 1.5, 0.425],
  /**
   * Its shoulder, on the right: a low block with the three keys on its face, and over that the casing
   * comes down from the housing's top to the block's in one slope (see SHOULDER).
   */
  shoulder: [1.15, 1.25, 2.65, 2.425, 0.625, 0.425],
  /** The plate on top of the housing, and the cap on that. */
  top: [2.4, 0.14, 2.1, 0.5, 3.05, 0.3],
  cap: [1.5, 0.1, 0.9, 0.5, 3.15, 0.5],
  /** The deck the two small monitors stand on. */
  deck: [2.5, 0.5, 1.4, -2.0, 1.25, -1.3],
  /** The block behind the two small monitors, with keys on its top. */
  keys: [2.3, 0.95, 1.2, -2.0, 1.475, -2.0],
  /** The box the bellows stand on, behind the housing. */
  bellows: [2.3, 2.1, 1.7, 1.95, 2.05, -1.75],
} as const satisfies Record<string, Box>;

/**
 * The arm. It is hinged on the base's back corner, on the right: a flat link from that hinge to an
 * elbow, and from the elbow a rod, in one line with the link, to the lens (which is held out over the
 * end of the table to the subject's eye, and a little below it: see layout.ts).
 */
export const ARM = {
  foot: [3.2, 1.0, -2.35],
  elbow: [3.66, 1.9, -1.66],
  /** How thick the upright is, and the reach, as radii. */
  upright: 0.085,
  reach: 0.06,
} as const;

/**
 * How far the arm goes after an eye that has left its place: how far it swings up on its hinge (in
 * radians), and how far its inner tube runs out of the outer (which is no longer than the tube is).
 * It is a short arm, made to be set once to somebody sitting down. It does what it can.
 */
export const ARM_FOLLOWS = { swing: 0.42, out: 0.3 };

/**
 * The sensor at the end of the arm (in the machine's units: a tenth of a metre). A flat plate, face on
 * to the subject, with a round opening in it; in the opening a small ball of a lens, held by spokes;
 * and round the opening, where the plate is cut away, a ring that is not closed. Behind and below it
 * is the block the arm's rod comes up into, which carries the plate on a short shaft.
 *   ball    the lens's radius
 *   hole    the opening's radius
 *   plate   half the plate's width and height, and thick: how thick it is
 *   block   how far back down the arm from the lens the block is
 *   scale   how big the head is made, of the sizes given above (the arm is a short one)
 */
export const SENSOR = { ball: 0.15, hole: 0.42, plate: 0.62, thick: 0.12, block: 0.8, scale: 0.8 };

/** How high the shoulder's slope begins, against the housing; it comes down to the top of the low block. */
export const SHOULDER = { from: 2.85 };

/** The main screen's glass: how wide and how tall. All but square. (It was 2.3 wide: a television's shape.) */
export const MAIN_SCREEN = { wide: 1.9, tall: 1.725 };

/** Where the two small monitors' screens are (their middles), and the main one's: all face +z. */
export const SCREENS = {
  main: [0.45, 1.38, 1.815],
  small: [
    [-2.58, 1.9, 1.39],
    [-1.42, 1.9, 1.39],
  ],
} as const;
