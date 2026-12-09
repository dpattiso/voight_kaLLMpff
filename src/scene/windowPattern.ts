// What the room's window and its reflection in the subject's eye have in common,
// kept in one place so that the two cannot drift apart.

/** The window: where its centre is in the room, and half its width and height. It faces into the room (+z). */
export const WINDOW = { x: 6.8, y: 3.9, z: -11.5, half: 3.25 };

/**
 * The layer everything outside the window is on, as well as the usual one, so
 * that the view out can be drawn by itself for the eye to reflect (WindowView.ts).
 */
export const OUTSIDE_LAYER = 1;

/** How many slats the window's blind has. The eye's reflection of it counts the same. */
export const WINDOW_SLATS = 15;
