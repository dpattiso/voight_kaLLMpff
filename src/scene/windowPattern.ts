// What the room's window and its reflection in the subject's eye have in common,
// kept in one place so that the two cannot drift apart.

/** The window: where its centre is in the room, and half its width and height. It faces into the room (+z). */
export const WINDOW = { x: 6.8, y: 3.9, z: -11.5, half: 3.25 };

/**
 * The wall the window is set in: where its face toward the room stands (z), and how thick it
 * is. WINDOW.z is where the blind hangs, which is in the room, half a unit this side of the
 * wall. Outside does not begin there. It begins at the wall's far face.
 */
export const WALL = { at: -12, deep: 0.7 };

/**
 * The layer everything outside the window is on, as well as the usual one, so
 * that the view out can be drawn by itself for the eye to reflect (WindowView.ts).
 */
export const OUTSIDE_LAYER = 1;

/** How many slats the window's blind has. The eye's reflection of it counts the same. */
export const WINDOW_SLATS = 15;

/** How much of the blind is slat, and not the gap between one slat and the next, on the whole. */
export const SLAT_SOLID = 0.3;

/**
 * The blind as it actually hangs. No blind is ruled: each slat is turned a little more or less
 * shut than the next, one or two have been bent and hang nearly closed, and each sags between
 * the cords that hold it. One entry to each slat, from the bottom (there is one more slat than
 * there are gaps): solid is how much of its pitch it covers, sag how far its middle hangs below
 * its ends (both in pitches). The pane, and the shadows the blind throws, are both drawn from this.
 */
export const BLIND: ReadonlyArray<{ solid: number; sag: number }> = (() => {
  let seed = 4099;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  return Array.from({ length: WINDOW_SLATS + 1 }, (_, k) => {
    const bent = k === 4 || k === 11;
    return {
      solid: bent ? 0.5 + 0.12 * random() : SLAT_SOLID * (0.86 + 0.3 * random()),
      sag: 0.015 + 0.05 * random() + (bent ? 0.05 : 0),
    };
  });
})();

/** Where the blind's two cords hang, across the window (-1..1), and how thick they are in the same measure. */
export const CORDS = { at: [-0.56, 0.52], width: 0.007 };
