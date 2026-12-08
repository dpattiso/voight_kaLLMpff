// What the room's window and its reflection in the subject's eye have in common,
// kept in one place so that the two cannot drift apart.

/** The window: where its centre is in the room, and half its width and height. It faces into the room (+z). */
export const WINDOW = { x: 6.8, y: 3.9, z: -11.5, half: 3.25 };

/** The outline of a speeder passing the window. */
export const SPEEDER_GLSL = /* glsl */ `
// two shapes run together into one, with no crease where they join
float fuse(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
// Something seen side on against the window. c is a position on the window,
// -1..1 each way; x is where the thing is; heading is 1 if it is travelling to
// the right, -1 to the left; craft.x is how large it looms (1 an ordinary
// speeder close to) and craft.y what it is: 0 a speeder (a long teardrop of a
// hull, deep at the tail and drawn out to a low nose, the canopy rising out of
// it in one curve, a round pod at the nose) .. 1 a slab of a hauler.
// Returns the distance from its outline: negative inside.
float speederShape(vec2 c, float x, float heading, vec2 craft) {
  vec2 p = vec2((c.x - x) * (heading < 0.0 ? -1.0 : 1.0), c.y + 0.06) / craft.x;   // nose toward +x
  vec2 tail = vec2(-0.36, 0.012), nose = vec2(0.40, -0.035);
  float along = clamp(dot(p - tail, nose - tail) / dot(nose - tail, nose - tail), 0.0, 1.0);
  float d = length(p - tail - (nose - tail) * along) - mix(0.094, 0.062, along);
  d = fuse(d, (length((p - vec2(-0.06, 0.050)) / vec2(0.26, 0.135)) - 1.0) * 0.135, 0.10);      // canopy
  d = fuse(d, length(p - vec2(0.405, -0.030)) - 0.086, 0.08);                                   // wheel pod
  d = fuse(d, (length((p - vec2(-0.42, 0.015)) / vec2(0.085, 0.100)) - 1.0) * 0.085, 0.06);     // the fuller tail
  vec2 bar = p - vec2(clamp(p.x, -0.13, -0.06), 0.192);
  d = fuse(d, length(bar) - 0.010, 0.02);                                                       // light bar
  d = max(d, -(p.y + 0.116));                                                                   // a flat underside
  vec2 slab = abs(p - vec2(0.0, 0.04)) - vec2(0.52, 0.19);
  d = mix(d, length(max(slab, 0.0)) + min(max(slab.x, slab.y), 0.0) - 0.02, craft.y);
  return d * craft.x;
}
// How much of the window's light it blocks at a point. A speeder is close and
// going fast, so it is never seen sharp: its outline is smeared along its path
// and soft all round. A hauler is slow, and nearly sharp.
float speeder(vec2 c, float x, float heading, vec2 craft) {
  float smear = 0.085 * (1.0 - 0.85 * craft.y);
  float sum = 0.0;
  for (int i = 0; i < 7; i++) sum += smoothstep(0.11, -0.05, speederShape(c, x + (float(i) - 3.0) * smear, heading, craft));
  return sum / 7.0;
}
`;

/** How many slats the window's blind has. The eye's reflection of it counts the same. */
export const WINDOW_SLATS = 15;
