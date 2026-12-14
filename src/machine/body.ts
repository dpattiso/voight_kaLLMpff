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
  housing: [3.85, 3.0, 2.65, 1.075, 1.5, 0.425],
  /** The plate on top of it, and the cap on that. */
  top: [3.3, 0.14, 2.1, 1.0, 3.05, 0.3],
  cap: [1.5, 0.1, 0.9, 0.5, 3.15, 0.5],
  /** The deck the two small monitors stand on. */
  deck: [2.5, 0.5, 1.4, -2.0, 1.25, -1.3],
  /** The box the bellows stand on, behind the housing. */
  bellows: [2.3, 2.1, 1.7, 1.95, 2.05, -1.75],
} as const satisfies Record<string, Box>;

/**
 * The arm. It stands on the base behind the housing, goes up to an elbow, and from there reaches out
 * over the end of the table to the lens (which is where the subject's eye is: see layout.ts).
 */
export const ARM = {
  foot: [3.0, 1.0, -2.35],
  elbow: [3.42, 4.15, -1.7],
  /** How thick the upright is, and the reach, as radii. */
  upright: 0.085,
  reach: 0.06,
} as const;

/** Where the two small monitors' screens are (their middles), and the main one's: all face +z. */
export const SCREENS = {
  main: [0.45, 1.38, 1.815],
  small: [
    [-2.58, 1.9, 1.39],
    [-1.42, 1.9, 1.39],
  ],
} as const;
