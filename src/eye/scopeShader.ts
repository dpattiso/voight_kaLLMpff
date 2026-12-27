// The scope: what the machine's lens sees, shown directly instead of on its
// screen. The eye has been drawn at full sharpness into a texture holding the
// real brightness of every point, including highlights far brighter than
// white, and (from the cinematic eye) how far each point stands toward the
// lens. This pass is the lens and the film:
//
//   focus      the lens is sharp at one distance only. It is held on the iris;
//              what stands nearer (the tips of the lashes, the brow) or lies
//              further back (the corners of the eye) goes soft.
//   flare      an anamorphic lens draws every bright point out sideways into a
//              blue streak, and its blur is taller than it is wide.
//   halation   bright points bleed into the film around them, warm.
//   then the response of film to light, the dark surround of the eyepiece, the
//   machine's reticle (which can be switched off), and grain.
/**
 * The flare, worked out on its own at a fraction of the picture's size, since
 * it is smooth along its length. Each sample is itself a long thin sliver of
 * the picture, taken by the graphics card's own stretched filtering, so the
 * streak stays thin and unbroken.
 */
export const flareFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tEye;
uniform vec2 uTexel;      // size of one pixel of the full picture
void main() {
  vec3 streak = vec3(0.0);
  vec2 along = vec2(0.012, 0.0), across = vec2(0.0, 1.5 * uTexel.y);
  for (int i = -9; i <= 9; i++) {
    if (i == 0) continue;
    float fi = float(i);
    vec3 lit = textureGrad(tEye, vUv + fi * along, along, across).rgb;
    streak += max(lit - 0.55, 0.0) * exp(-abs(fi) * 0.27);
  }
  gl_FragColor = vec4(streak, 1.0);
}
`;

export const scopeFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform sampler2D tEye;   // rgb light, a depth toward the lens
uniform sampler2D tFlare; // the picture's bright points, drawn out sideways (flareFragment)
uniform float uAspect;
uniform float uTime;
uniform float uExposure;
uniform vec2  uCentre;    // centre of the eyepiece, in half-heights from the middle of the screen
uniform vec2  uTexel;     // size of one pixel of the picture
uniform float uEyepiece;  // how much of the eyepiece's dark surround there is: 1 all of it
uniform float uFocus;     // the depth that is sharp
uniform float uBlur;      // pixels of blur for each unit of depth away from it (0: everything sharp)
uniform float uFlare;
uniform vec4  uSideSoft;  // how soft the picture goes away from the iris: by how many dots at most; from how many of the iris's own radii out it begins; how much more it blurs by depth; and by how many radii it is at its most
uniform float uPrintFlesh; // how far what is dark and red in the picture is taken back toward the colour of skin
uniform vec4  uPrintCast;  // the print's cast: what its shadows and middle tones are multiplied by, and how much of that there is
uniform float uPrintWash;  // how washed out the print is: its blacks lifted
uniform float uSoftens;   // how much of that softness there is: all of it with the scope at its widest, none with it closed right in
float sideSoft = 0.0;
uniform int   uTaps;      // how many samples the blur is built from
// The reticle: what the machine draws over the picture for whoever is at the eyepiece (see main).
uniform float uReticle;   // 0 not shown .. 1 shown
uniform vec3  uIrisAt;    // where the iris is, from the eyepiece's centre (xy), and its radius: in half-heights of the picture
uniform float uPupilR;    // the pupil's radius, in the same
uniform float uPupilMm;   // how wide the pupil is, in millimetres
uniform float uMm;        // a millimetre at the eye, in half-heights of the picture
uniform float uSharp;     // 0 the lens still hunting .. 1 sharp
uniform float uLidsShut;  // 0 the eye open .. 1 shut
uniform float uLock;      // 1 the machine has the pupil .. 0 it has lost it (smoke before the lens, or the eye gone)
uniform vec3  uTaken;     // what it has closed on instead: where, from the eyepiece's centre (xy), and its radius

// The print: how hard it is (0 as the film has it .. 1 a full S of contrast), and how far the blacks are
// let fall away; and the casts of its shadows and of its lights.
const vec2 PRINT = vec2(0.85, 0.03);
const vec3 SHADOWS_ARE = vec3(0.74, 1.0, 1.12);
const vec3 LIGHTS_ARE = vec3(1.08, 1.0, 0.88);

// How film responds to light: a gentle toe, a long shoulder, highlights that roll off instead of clipping.
vec3 film(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

float hash(vec2 p) {
  p = fract(p * vec2(443.897, 441.423));
  p += dot(p, p.yx + 19.19);
  return fract((p.x + p.y) * p.x);
}

// A hair line, a pixel or so wide, where d (how far off it this point is) is nothing.
float hair(float d, float px) {
  return smoothstep(1.5 * px, 0.45 * px, abs(d));
}
// How far a point is from a stroke between two places.
float strokeTo(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
// One figure of a seven-bar readout, in a box half as wide as it is tall (p: 0..0.5 across, 0..1 up):
// how far this point is from the nearest bar that is lit. (Less than nought: no figure, and only the
// middle bar is lit, which is how such a readout says it has nothing to read.)
float figure(vec2 p, int n) {
  const int LIT[10] = int[10](0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F);
  int on = n < 0 ? 0x40 : LIT[clamp(n, 0, 9)];
  float d = 1e3;
  if ((on & 1) != 0) d = min(d, strokeTo(p, vec2(0.08, 1.0), vec2(0.42, 1.0)));     // top
  if ((on & 2) != 0) d = min(d, strokeTo(p, vec2(0.5, 0.92), vec2(0.5, 0.58)));     // upper right
  if ((on & 4) != 0) d = min(d, strokeTo(p, vec2(0.5, 0.42), vec2(0.5, 0.08)));     // lower right
  if ((on & 8) != 0) d = min(d, strokeTo(p, vec2(0.08, 0.0), vec2(0.42, 0.0)));     // bottom
  if ((on & 16) != 0) d = min(d, strokeTo(p, vec2(0.0, 0.42), vec2(0.0, 0.08)));    // lower left
  if ((on & 32) != 0) d = min(d, strokeTo(p, vec2(0.0, 0.92), vec2(0.0, 0.58)));    // upper left
  if ((on & 64) != 0) d = min(d, strokeTo(p, vec2(0.08, 0.5), vec2(0.42, 0.5)));    // middle
  return d;
}

// The reticle. Everything in it is there to be read:
//   the ring and the cross   fixed in the eyepiece: where the lens is pointed.
//   four brackets            stand wide and flicker while the lens hunts for its focus, and close on
//                            the ring and hold when the picture is sharp: do not trust a reading before.
//   a ring of hours          rides on the iris and goes where it goes, marked off like a clock face,
//                            so that a mark in the iris can be called by its hour; a fine line joins
//                            it to the cross whenever the eye has got away from the lens.
//   a caliper                closed on the pupil's edge, with the pupil's width beside it in
//                            millimetres and tenths.
//   a rule                   under the ring: a centimetre at the eye, in millimetres.
//   a sweep                  going round the iris, to say the machine is reading it.
// All of that is for a pupil the machine can see. When it cannot (smoke blown across the lens, or the
// subject up out of the chair), it has lost it, and shows that it has: the ring of hours and the sweep
// go out, for there is no iris to put them on; the caliper goes hunting, closing for a moment on
// whatever in the picture it takes for a pupil and then jumping to the next; and beside it, where the
// width was, are two bars and a point, which is no reading at all.
// v: this point, from the eyepiece's centre. Returns how much of the machine's own light is here
// (x), and how much of its warning colour (y).
vec2 reticle(vec2 v, float px) {
  float r = length(v);
  float ang = atan(v.y, v.x);
  const float TURN = 6.28318530718;
  // ---- fixed in the eyepiece ----
  float ring = hair(r - 0.66, px);
  float tickAt = abs(fract(ang / TURN * 36.0 + 0.5) - 0.5) / 36.0 * TURN * r;
  float major = step(abs(fract(ang / TURN * 4.0 + 0.5) - 0.5), 0.02);
  float ticks = hair(tickAt, px) * step(0.66, r) * step(r, 0.675 + 0.03 * major);
  float cross_ = hair(min(abs(v.x), abs(v.y)), px) * step(0.012, r) * step(r, 0.035);
  float lit = 0.16 * ring + 0.30 * ticks + 0.22 * cross_;
  // the brackets
  float reach = mix(0.56, 0.468, uSharp);
  vec2 a = abs(v);
  float bracket = hair(a.x - reach, px) * step(reach - 0.07, a.y) * step(a.y, reach) + hair(a.y - reach, px) * step(reach - 0.07, a.x) * step(a.x, reach);
  lit += bracket * mix(0.10 + 0.14 * step(0.5, fract(uTime * 5.0)), 0.42, uSharp);
  // the rule: a centimetre, in millimetres, with the fifth and the tenth marked taller; or, close in,
  // where a centimetre would be wider than the eyepiece, a millimetre in tenths
  float part = 10.0 * uMm > 1.0 ? 0.1 : 1.0;                // what one mark is, in millimetres
  float along = v.x / max(uMm * part, 1e-5);                // marks from the middle
  float fine = smoothstep(3.0 * px, 6.0 * px, uMm * part);  // (stood too far back, the marks would run together)
  float nearest = floor(along + 0.5);
  float tall = mod(nearest, 5.0) == 0.0 ? 0.026 : 0.013;
  float below = v.y + 0.735;
  float rule = hair(below, px) * step(abs(along), 5.0);
  rule += hair((along - nearest) * uMm * part, px) * step(abs(nearest), 5.0) * step(0.0, below) * step(below, tall) * fine;
  // (which of the two it is: one small block over its end for a centimetre, none for a millimetre)
  rule += step(abs(along - 5.0) * uMm * part, 0.006) * step(tall + 0.006, below) * step(below, tall + 0.014) * step(0.5, part);
  lit += 0.30 * rule;
  // ---- riding on the eye ----
  float open = 1.0 - smoothstep(0.25, 0.7, uLidsShut);
  bool has = uLock > 0.5;
  vec2 rides = has ? uIrisAt.xy : uTaken.xy;                // where what it has hold of is
  vec2 w = v - rides;
  float rw = length(w);
  float aw = atan(w.y, w.x);
  float iris = uIrisAt.z, pupil = has ? uPupilR : uTaken.z;
  // the ring of hours, broken, a little outside the iris's edge
  float hours = hair(rw - iris, px) * step(0.5, fract(aw / TURN * 60.0));
  float hourAt = abs(fract(aw / TURN * 12.0 + 0.5) - 0.5) / 12.0 * TURN * rw;
  float quarter = step(abs(fract(aw / TURN * 4.0 + 0.5) - 0.5), 0.02);
  hours += hair(hourAt, px) * step(iris, rw) * step(rw, (1.035 + 0.035 * quarter) * iris);
  // (and a small mark at its middle, with a fine broken line back to the cross when the eye has moved off it)
  float off = length(rides);
  float lead = hair(strokeTo(v, vec2(0.0), rides), px) * step(0.5, fract(r / 0.018)) * smoothstep(0.03, 0.06, off) * step(0.04, r);
  float mark = hair(abs(w.x) + abs(w.y) - 0.012, px);
  // the caliper: four arcs on the pupil's edge, two jaws, and the width read out beside it
  float arcs = hair(rw - pupil, px) * step(abs(fract(aw / TURN * 4.0 + 0.5) - 0.5), 0.3);
  float jaws = hair(abs(w.x) - pupil, px) * step(abs(w.y), 0.022);
  jaws += hair(w.y, px) * step(pupil, w.x) * step(w.x, pupil + 0.05);
  const float TALL = 0.034;                                 // how tall the figures are
  vec2 at = (w - vec2(pupil + 0.062, -0.5 * TALL)) / TALL;
  float mm = clamp(uPupilMm, 0.0, 9.9);
  float figures = min(figure(at, has ? int(floor(mm)) : -1), figure(at - vec2(0.95, 0.0), has ? int(floor(fract(mm) * 10.0 + 1e-3)) : -1));
  figures = min(figures, max(length(at - vec2(0.725, 0.03)) - 0.03, 0.0));   // the point between them
  float read = smoothstep(0.075 + 1.2 * px / TALL, 0.075, figures);
  // the sweep, between the pupil and the iris's edge
  float behind = fract((aw - uTime * 1.3) / TURN);
  float sweep = exp(-behind * 14.0) * step(1.08 * pupil, rw) * step(rw, iris);
  // (hunting, it is shown whatever the lids are doing, and it flickers: it is not sure of what it has)
  float hunts = 0.55 + 0.45 * step(0.5, fract(uTime * 7.0));
  if (has) lit += open * (0.20 * hours + 0.26 * lead + 0.34 * mark + 0.5 * arcs + 0.5 * jaws + 0.06 * sweep);
  else lit += hunts * (0.26 * lead + 0.34 * mark + 0.5 * arcs + 0.5 * jaws);
  return vec2(lit, (has ? open : hunts) * 0.75 * read);
}

// Radius, in pixels, of the disc a point at this depth is smeared into.
float blurAt(float depth) {
  // (the lens is sharp on the iris and nowhere else: away from it, toward the corners of the eye, the picture
  // goes soft, more than the depth of things there would make it by itself)
  return min(abs(depth - uFocus) * uBlur * mix(1.0, uSideSoft.z, uSoftens) + sideSoft, 26.0);
}

// The picture as the lens forms it: rgb, and in alpha the blur at this point.
vec4 focused(vec2 uv) {
  vec4 centre = textureLod(tEye, uv, 0.0);
  float own = blurAt(centre.a);
  // is anything out of focus near here that could smear across this point?
  float radius = max(own, blurAt(textureLod(tEye, uv, 4.0).a));
  if (radius < 0.6) return vec4(centre.rgb, own);
  vec3 sum = centre.rgb;
  float weight = 1.0;
  float turn = hash(gl_FragCoord.xy) * 6.2831853;
  float taps = float(uTaps);
  float lod = max(log2(radius * 1.77 / sqrt(taps)), 0.0);   // each sample stands for a patch of the disc
  for (int i = 1; i <= uTaps; i++) {
    float fi = float(i);
    float r = sqrt(fi / taps) * radius;
    float a = fi * 2.39996323 + turn;
    vec4 tap = textureLod(tEye, uv + vec2(cos(a), 1.2 * sin(a)) * r * uTexel, lod);
    float theirs = blurAt(tap.a);
    // something behind this point cannot smear over it by more than this point is itself blurred
    if (tap.a < centre.a) theirs = min(theirs, own);
    float w = smoothstep(r - 1.0, r + 1.0, theirs);
    sum += tap.rgb * w;
    weight += w;
  }
  return vec4(sum / weight, own);
}

void main() {
  vec2 half_ = vec2(uAspect, 1.0);
  vec2 v = (vUv * 2.0 - 1.0) * half_ - uCentre;      // position measured from the eyepiece's centre
  float r = length(v);
  vec2 c0 = 0.5 + 0.5 * uCentre / half_;
  vec2 d = vUv - c0;

  sideSoft = uSoftens * uSideSoft.x * smoothstep(uSideSoft.y, uSideSoft.w, length((vUv * 2.0 - 1.0) * half_ - uCentre - uIrisAt.xy) / max(uIrisAt.z, 1e-3));
  vec4 lensed = focused(vUv);
  vec3 col = lensed.rgb;

  // the glass bends red and blue by slightly different amounts, more toward its edge
  float k = 0.0016 * r * r / (1.0 + 0.12 * lensed.a);
  float soft = log2(max(lensed.a, 1.0));
  vec3 straight = textureLod(tEye, vUv, soft).rgb;
  col.r += textureLod(tEye, c0 + d * (1.0 + k), soft).r - straight.r;
  col.b += textureLod(tEye, c0 + d * (1.0 - k), soft).b - straight.b;

  // halation: bright points bleed into the film around them, and the bleed is warm
  vec3 near = textureLod(tEye, vUv, 2.5).rgb, mid = textureLod(tEye, vUv, 4.5).rgb, wide = textureLod(tEye, vUv, 6.5).rgb;
  vec3 glow = near * 0.30 + mid * 0.40 + wide * 0.30;
  col = mix(col, glow, 0.07) + max(near * 0.4 + mid * 0.6 - 0.72, 0.0) * vec3(0.56, 0.36, 0.22);

  // anamorphic flare: every bright point is drawn out sideways into a thin blue streak
  col += texture2D(tFlare, vUv).rgb * vec3(0.16, 0.38, 1.0) * 0.24 * uFlare;

  col = film(col * uExposure);
  // The print. It is a hard one: the picture's range is drawn out at both ends, so that what was
  // dim is dark and what was bright burns, and there is very little left in the middle that is
  // merely lit. The blacks go right down (and what little is in them is cold, the green-blue of a
  // night city); the lights are warm.
  col = mix(col, col * col * (3.0 - 2.0 * col), PRINT.x);
  col = max(col - PRINT.y, 0.0) / (1.0 - PRINT.y);
  float tone = dot(col, vec3(0.25, 0.6, 0.15));
  col *= mix(SHADOWS_ARE, vec3(1.0), smoothstep(0.0, 0.42, tone));
  col *= mix(vec3(1.0), LIGHTS_ARE, smoothstep(0.5, 1.0, tone));

  // the eyepiece: a dark surround, and it closes in well before the edge
  // (for filming with a lens of its own, as much of that as is asked for: the rest is a lens's own soft falling off)
  float surround = mix(0.02, 1.0, smoothstep(1.32, 0.52, r));
  col *= uEyepiece < 1.0 ? mix(mix(0.35, 1.0, smoothstep(2.5, 0.7, r)), surround, uEyepiece) : surround;
  // The skin: lit as dimly as this, it comes out a deep red, all of it the light that goes through flesh.
  // What is dark and red in the picture is taken back toward the colour of skin.
  { float lum = dot(col, vec3(0.3, 0.55, 0.15)); float red = clamp((col.r - max(col.g, col.b)) / max(col.r, 1e-3), 0.0, 1.0); col = mix(col, lum * vec3(1.3, 0.94, 0.78), uPrintFlesh * red * (1.0 - smoothstep(0.3, 0.6, lum))); }
  // And the print's own cast: its shadows and its middle tones are green-blue, and only its lights are left
  // white; and it can be washed out, its blacks lifted.
  { float lum = dot(col, vec3(0.3, 0.55, 0.15)); col *= mix(vec3(1.0), uPrintCast.rgb, uPrintCast.a * (1.0 - smoothstep(0.35, 0.9, lum))); col = mix(col, 0.86 * col + vec3(0.028, 0.05, 0.047), uPrintWash); }

  // the reticle, if it is switched on: the machine's own light, laid over the picture
  if (uReticle > 0.002) {
    float px = 2.0 / float(textureSize(tEye, 0).y);
    vec2 drawn = reticle(v, px);
    col += uReticle * (vec3(0.45, 0.95, 0.90) * drawn.x + vec3(1.0, 0.72, 0.30) * drawn.y);
  }

  // film grain, finer in the highlights
  float g = hash(gl_FragCoord.xy + fract(uTime) * 311.7) - 0.5;
  col += g * 0.03 * smoothstep(0.0, 0.25, dot(col, vec3(0.33))) * (1.0 - 0.6 * dot(col, vec3(0.33)));

  // the canvas expects display-encoded colour
  gl_FragColor = vec4(pow(max(col, 0.0), vec3(1.0 / 2.2)), 1.0);
}
`;
