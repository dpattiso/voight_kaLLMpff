import { WINDOW_SLATS } from '../scene/windowPattern';
import { FIBRE_SIZE, SKIN_SIZE, SKIN_TILE } from './eyeBake';
import { LID_VEIN_SPAN, LID_VEIN_UP, LID_VEINS_TALL, VEIN_SPAN } from './eyeVeins';
import { SERIAL_SPANS } from './serial';

// Procedural human eye, rendered to a texture and shown through the CRT.
// The eye is lit as a solid object by a small set of lights (the window, a
// passing flyer, coloured ambient from the street, a cigarette ember), and
// everything is driven by uniforms so the simulation can animate it. Detail
// that does not change from frame to frame is baked into textures (eyeBake.ts).

/** Iris radius as a fraction of half the picture height. Smaller shows more of the lids. */
export const IRIS_RADIUS = 0.78;

/**
 * A number between 0 and 1 from another number, the same every time: the way a shader does it
 * (the sine, scaled up, and the whole part thrown away), in single precision as a shader would.
 */
export function numberFrom(x: number): number {
  const scaled = Math.fround(Math.fround(Math.sin(Math.fround(x))) * Math.fround(43758.5453));
  return scaled - Math.floor(scaled);
}

/**
 * The numbers that make one eye's cut its own, from its seed: four for the lids, one for how much
 * hair has come loose, and three for each of up to five loose strands.
 */
export function ownNumbers(seed: number): { own: number[]; loose: number; stray: number[][] } {
  return {
    own: [12.9898, 78.233, 39.425, 93.989].map((k) => numberFrom(seed * k)),
    loose: numberFrom(seed * 57.31),
    stray: [0, 1, 2, 3, 4].map((i) => [91.7, 47.3, 163.1].map((k) => numberFrom((seed + i * 7.31) * k))),
  };
}
/** Half the window's width and height as the eye sees it: the tangent of half the angle it takes up. */
export const WINDOW_SPAN = 0.31;

export const eyeVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// The fragment shader is written in parts, in the order they run: the head (inputs, lighting, the
// eyelids' geometry), what the lids keep off the eye, the eyeball itself (ray-traced), and the tail
// (the lids' skin, the lashes, smoke). The helpers each part needs are put in ahead of main.
// (There was a second, cheaper eye once, painted as a picture of a sphere. It is gone.)
const FRAG_HEAD = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform float uTime;
uniform float uAspect;
uniform float uPupil;   // pupil radius as a fraction of iris radius
uniform float uBlink;   // 0 open .. 1 closed
uniform float uSeed;
uniform vec4  uOwn;       // four numbers of this eye's own, 0..1, from its seed (ownNumbers)
uniform float uLoose;     // and one for how much hair has come loose
uniform vec3  uStray[5];  // and three for each loose strand
uniform float uBlush;
uniform float uPx;      // size of one pixel in iris space
uniform vec2  uGaze;
// The camera on the eye, when it is not square on to the head: the turn that takes a way as the camera
// has it to the same way as the head has it (EyeRenderer.setEyeCamera). Everything here is drawn as
// the head has it; so what the camera sees is turned into that first, and the eye, which is given as
// looking so far off the lens, is turned with it.
uniform mat3  uCam;
// How near the lens is: one over how far it stands from the iris. 0: so far off that every ray comes in side by
// side, which is how the machine and the scope see the eye. With the lens near, what stands forward (the lashes,
// the lids, the front of the cornea) is larger than what lies behind it, and passes sooner as the lens comes in.
uniform float uLensNear;
vec2 gazeOffTheLens() { return uGaze; }
vec2 gazeAsTheHeadHasIt;
#define uGaze gazeAsTheHeadHasIt
// The face as a solid thing, for the camera's rays to meet. The ball of the eye is traced as a ball
// (below). Round it is the face: how far each place on it (across and up, as the head has it) stands
// toward the lens. Under the lids it is the ball; out beyond the ball it is the socket and the brow
// and the cheek, which do not fall away as a ball does. The lids are laid on that, with a thickness
// of their own: see LID_DEEP.
const float FACE_BALL = 1.75;   // (the ball's radius under the lids: GLOBE_R, which is given further down)
float faceStands(vec2 s) {
  float ball = sqrt(max(FACE_BALL * FACE_BALL - dot(s, s), 0.0));
  float socket = FACE_BALL * (0.74 - 0.035 * dot(s, s)) + 0.1 * smoothstep(0.7, 1.7, s.y);
  float near = max(0.3 - abs(ball - socket), 0.0) / 0.3;
  return max(ball, socket) + 0.075 * near * near;
}
// A lid is a thing with thickness: its skin stands this far off the ball it lies on (two millimetres),
// and at its edge it is cut off on a slope this wide, which is the lid's margin (the wet rim the
// lashes grow from the outer side of). Seen square on, the margin is a band along the lid's edge; from
// below, the upper lid's margin is turned toward the lens and is seen wider, and the lower lid's is
// turned away and is seen narrower, or not at all. What is behind the lid's edge is hidden by it.
const float LID_DEEP = 0.26;
const float LID_SLOPE = 0.11;
// which way the lens is from the eye, as the head has it; and how far the face stands where this ray meets it
vec3 toTheLens;
// which way this ray is going, for what is mirrored
vec3 lookedAlong = vec3(0.0, 0.0, -1.0);
float standsHere;
uniform float uLidFollow;  // where the lids have got to in following the eye up or down (see EyeRenderer.update)
// (and an eye that is turned down in the head to a camera below it has its lids down with it, as for any look down)
float lidsFollowGiven() { return uLidFollow; }
float lidsFollowInTheHead;
#define uLidFollow lidsFollowInTheHead
uniform vec2  uHead;    // head position relative to the camera
uniform float uHeadScale;
uniform float uHeadRoll;
uniform float uLidLift; // eyes widen a little with arousal, narrow in smoke
uniform vec3  uColInner;
uniform vec3  uColOuter;
uniform vec3  uColRim;
uniform float uIrisGlow; // an implant: how much light the iris gives off of itself

// lighting: directions point toward the light, in view space (z toward the camera)
uniform vec3  uKeyDir;    // the window's light: from the window's side, and from above, as the sky's light comes
uniform vec3  uWindowDir; // the way to the window itself, for its reflection in the eye
uniform vec3  uKeyCol;
uniform vec3  uSweepDir;  // a flyer's lights passing outside
uniform vec3  uSweepCol;
uniform vec3  uAmbient;   // street glow, tinted by neon
uniform vec3  uEmberCol;  // cigarette ember, from below
// The machine's own lamp, beside its lens: low, and on the nose's side of the eye. It is close,
// so it lights the near part of the face more than the far. (Only the cinematic eye is lit by it.)
uniform vec3  uLampDir;
uniform vec3  uLampCol;
float lampLit = 1.0;      // how much of it reaches the point being drawn
float lampWraps = -1.0;   // how far round a surface its light creeps, where that is not as far as the other lights' do (less than nothing: as far as theirs)
// A light over the subject's head: the room's own, high up and a little in front. It is what puts
// the brow's shadow in the socket and the upper lid's on the eye. (Only the cinematic eye is lit by it.)
uniform vec3  uTopDir;
uniform vec3  uTopCol;
float topLit = 1.0;       // how much of that reaches the point being drawn
uniform float uBlinds;    // how far the blind-slat shadows have slid

// the subject's look
uniform vec3  uSkin;
uniform float uAge;       // 0 young .. 1 old: deeper lines, heavier lids
uniform float uLiner;     // eyeliner and mascara
uniform float uBloodshot;
uniform float uTears;     // 0 dry .. 1 welling up
uniform float uSmoke;     // cigarette smoke drifting past the lens
// What is this subject's own, beyond what their file says (see look.ts):
uniform vec3  uLashCol;   // the lashes' own colour, before any mascara
uniform vec3  uLashForm;  // x how thickly they grow (1 ordinary), y how long, z how much there is of the lower ones
uniform sampler2D tSerial;  // a maker's serial number, white on black (see serial.ts)
uniform vec3  uSerial;     // x: where it is written (0 nowhere, 1 in the iris, 2 on a lash); y: whereabouts there
// In an iris it is written along one strand (see serialLine): where that strand's middle is, round the
// iris, at each of the places the writing passes; then where along the iris the writing begins (x), how
// far it runs (y), its half-height round the iris (z), and how high the strand's crest stands (w).
uniform float uSerialRuns[${SERIAL_SPANS + 1}];
uniform vec4  uSerialOn;
uniform vec3  uFlesh;     // the inner corner: x the caruncle's size (1 ordinary), y how deep its colour (0 pale .. 1 red), z how lumpy
uniform vec4  uSkinForm;  // x how coarse the grain (1 ordinary), y how oily, z how dark under the eye (0..1), w how freckled (0..1)
uniform vec3  uWhite;     // the cast of the white of the eye
uniform vec3  uMascara;   // the colour of the mascara on the lashes (black, usually; not always)
uniform vec4  uLowerLine; // liner on the lower lid: its colour (rgb) and how heavily it is drawn (a, 0 none .. 1 heavy)
uniform float uSmokeRise; // how far up the picture it has climbed: 0 still below it .. 1 over all of it
uniform float uTilt;      // how much higher the outer corner sits than the inner
uniform float uOpen;      // how wide the lids part, around 1
uniform float uBrowBush;  // 0 a brow of the usual kind .. 1 an old man's: broad, thick, long in the hair and unruly
uniform vec2  FROM_BELOW; // the eye as its camera has it from below (see where it is used)
uniform float uRound;     // -1 narrow and pointed .. 1 round
uniform float uHood;      // 0 open crease .. 1 heavily hooded lid
// The cut of the lids, which runs in families (look.ts): x how far a fold of skin from the upper lid
// comes down over the inner corner (0 none .. 1 it hides the corner's flesh); y how plain the crease
// above the lid is (0 a single lid with none .. 1); z how high that crease stands (1 ordinary);
// w how deep the lower lid's curve is (1 ordinary).
uniform vec4  uLidCut;
uniform float uEyeLong;   // how long the eye is from corner to corner beside its iris: 1 is 2.5 irises
uniform float uShadow;    // eye shadow strength
uniform vec3  uShadowCol;
uniform float uLash;      // 0 natural .. 1 heavy, mascaraed lashes
uniform float uLashCurl;  // 0 lashes as they grow (leaning along the lid, then turning up) .. 1 curled and painted: dead straight and tall
uniform vec3 uLidRoll;    // the lower lid's roll, close under its edge: how far it stands out, how far below the edge its crest is, how broad it is
uniform vec3 uLidDrops[2]; // a drop of water on the lower lid's wet edge, with a lamp in it: how far across the face, how wide, how bright
uniform vec3 uDropLight;  // what those drops are lit by, if it is given (not less than nought): left out, whatever light there is to glint
uniform vec3 uRimWet;     // how much is kept of: the light on the lower lid's edge; the line of wet along it; the line of tears where it meets the eye
uniform vec2 uPupilLip;   // the shade where the iris rolls over into the pupil: how far out it reaches (as a share of the way to the root), how deep at the very edge
uniform float uIrisSoft;  // how much less sharply the iris's strands are read than the picture could hold them
uniform sampler2D tWindow; // the view out of the window at this moment: the city's glow, and whatever is flying past in front of it
// How much of the city's glow comes through the window at a point on it
// (-1..1 each way, as the window is seen from the room): 1 for clear sky, next
// to nothing where a craft is in the way, more than 1 where one of its lamps
// is. It is read from a picture of the real view out, so what the eye reflects
// is what is there: every craft, in its own shape, where it really is.
// soft blurs it, for rougher surfaces.
vec3 throughWindow(vec2 c, float soft) {
  vec3 seen = textureLod(tWindow, c * 0.5 + 0.5, soft * 40.0).rgb;
  return min(seen / vec3(4.5, 3.87, 2.97), vec3(3.0));
}

uniform float uSweepX;    // where a flyer's beam is across the window (-1..1)
uniform vec3  uFrame;     // the camera's framing: xy the centre of the picture, z how much it takes in
// the face around the eye: flickers of expression and signs of strain (MicroExpressions.ts)
uniform float uSquint;    // 0..1 the lower lid drawn up, the skin under it bunched
uniform float uBrow;      // -1 a frown .. 1 the brow thrown up
uniform float uTremor;    // 0..1 the lower lid trembling
uniform float uSweat;     // 0..1 sweat on the skin
uniform float uPulse;     // 0..1 the heartbeat, as it shows in the thin skin of the lid
uniform float uWeight;    // this drawing's share of the frame, when several moments are added into one (motion blur)

// baked detail
uniform sampler2D tSclera; // vein pattern in the white of the eye
uniform sampler2D tNoise;  // tiling noise: r smooth, g and b layered, a fine

const float IRIS_R = ${IRIS_RADIUS.toFixed(3)};
const float IRIS_STANDS = 1.60 * IRIS_R;                 // how far forward the iris lies, in the head (ZI, below)
// The serial number in an iris (see serial.ts): how many straight lengths of its strand it is written along.
const int SERIAL_SPANS = ${SERIAL_SPANS};
const float GLOBE_R = 1.75;                              // eyeball radius in the same units
const float CORNEA_K = 0.78;                            // how steeply the cornea bulges
const vec3 VIEW = vec3(0.0, 0.0, 1.0);
// The eye sits a little right of centre so the lids can be seen closing toward the inner corner.
const float EYE_X = 0.16;
// Corners of the eye, measured from the centre of the iris: inner (by the nose) and outer.
const float X_IN = -1.92;
// how far below the middle of the iris the line from one corner of the eye to the other passes
const float CORNERS_LOW = 0.20;
// how far out from the inner corner the opening begins under the fullest fold of skin
const float FOLD_REACH = 0.36;
// how far the cornea pushes a lid's edge out where it lies under it
const float CORNEA_LIFTS = 0.045;
// How far out from where it is drawn by default this eye's inner corner stands: eyes are not all one
// length from corner to corner (uEyeLong), and what sits in the corner goes with the corner.
float cornerOut = 0.0;
const float X_OUT = 1.98;
const vec3 EMBER_DIR = vec3(0.243, -0.777, 0.580);

float hash2(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
// Noise looked up from the tiling texture rather than computed.
float tn(vec2 p) { return texture2D(tNoise, p * 0.0625).r; }    // smooth
float tf(vec2 p) { return texture2D(tNoise, p * 0.0625).g; }    // layered
float tf2(vec2 p) { return texture2D(tNoise, p * 0.0625).b; }   // layered, a different pattern
// The same, read at the texture's own fineness and no coarser, for use inside a loop.
//   Left to itself a texture is read as finely as the picture needs at that point, which is worked out
//   from how the place read differs from one dot of the picture to the next. Inside a loop that cannot
//   be worked out, and on Windows (where the shader is handed to Direct3D) every "if" that has such a
//   loop anywhere inside it is then done in full for every dot of the picture, whether or not it is
//   true: the whole lower lid was worked out for a dot in the middle of the iris, and all five sheets
//   of smoke for a picture with no smoke in it. That was more than half the cost of the scope. Read at
//   a stated fineness, nothing has to be worked out, and what is not wanted is not done.
//   (It is used only where the noise is read larger than life, where the two are the same. Where it is
//   not, as in the grain of the smoke, the reading is taken out of the loop instead: see smokeGrain.)
float tn0(vec2 p) { return textureLod(tNoise, p * 0.0625, 0.0).r; }

// ---------- lighting ----------
// How much of each directional light reaches this point: x for the window,
// y for the flyer. Both pass through venetian blinds, so they fall in bars;
// the window light also carries the slow shadows of rain running down the glass.
vec2 lightShade(vec2 s) {
  float rain = 0.84 + 0.32 * tn(vec2(s.x * 6.5, s.y * 1.3 + uTime * 0.5));
  // (a few broad bars: the blind is some way off, and this is a small patch of face)
  float slant = s.y * 0.625 + s.x * 0.1;
  float still = smoothstep(0.12, 0.40, abs(fract(slant) - 0.5));
  float moving = smoothstep(0.10, 0.36, abs(fract(slant * 1.15 + uBlinds) - 0.5));
  return vec2((0.62 + 0.38 * still) * rain, 0.25 + 0.75 * moving);
}

// Light arriving on a surface. wrap > 0 lets light creep past the shadow edge,
// which is how skin and the white of the eye behave.
vec3 lightDiffuse(vec3 n, float wrap, vec2 shade) {
  float w = 1.0 + wrap;
  vec3 e = uAmbient * (0.7 + 0.3 * n.y);
  e += uKeyCol * shade.x * clamp((dot(n, uKeyDir) + wrap) / w, 0.0, 1.0);
  e += uSweepCol * shade.y * clamp((dot(n, uSweepDir) + wrap) / w, 0.0, 1.0);
  e += uEmberCol * clamp((dot(n, EMBER_DIR) + wrap) / w, 0.0, 1.0);
  float wl = lampWraps < 0.0 ? wrap : lampWraps;
  e += uLampCol * lampLit * clamp((dot(n, uLampDir) + wl) / (1.0 + wl), 0.0, 1.0);
  e += uTopCol * topLit * clamp((dot(n, uTopDir) + wrap) / w, 0.0, 1.0);
  return e;
}

vec3 lightSpecular(vec3 n, float power, vec2 shade) {
  vec3 sp = uKeyCol * shade.x * pow(max(dot(n, normalize(uKeyDir + VIEW)), 0.0), power);
  sp += uSweepCol * shade.y * pow(max(dot(n, normalize(uSweepDir + VIEW)), 0.0), power);
  sp += uEmberCol * pow(max(dot(n, normalize(EMBER_DIR + VIEW)), 0.0), power);
  sp += uLampCol * lampLit * pow(max(dot(n, normalize(uLampDir + VIEW)), 0.0), power);
  sp += uTopCol * topLit * pow(max(dot(n, normalize(uTopDir + VIEW)), 0.0), power);
  return sp;
}

// The iris sits in a shallow bowl behind the cornea. Light bends on the way in
// and pools on the far side from the source: that crescent is most of what
// makes an eye look alive.
vec3 irisLight(vec3 n, vec2 dir, float t, vec3 lightDir, vec3 lightCol) {
  vec3 bent = normalize(vec3(lightDir.xy * 0.7, lightDir.z + 0.45));
  float direct = 0.22 + 0.78 * max(dot(n, bent), 0.0);
  float side = length(lightDir.xy);
  float pool = pow(max(dot(dir, -lightDir.xy / max(side, 1e-3)), 0.0), 1.6) * smoothstep(0.25, 0.9, t) * side;
  return lightCol * (direct + 1.5 * pool);
}

// One row of eyelashes. x runs along the lid, d is the distance from the lash
// line. Each lash is a tapered stroke with its own length, lean and curl.
float lashRow(float x, float d, float density, float lenBase, float lenVar, float width, float seed) {
  if (d < -0.004) return 0.0;
  float id0 = floor(x * density);
  float cov = 0.0;
  for (int k = -2; k <= 2; k++) {
    float id = id0 + float(k);
    float r1 = hash2(vec2(id, seed));
    float r2 = hash2(vec2(id, seed + 7.0));
    float r3 = hash2(vec2(id, seed + 13.0));
    float len = lenBase + lenVar * r2;
    float u = d / len;                                         // 0 at the root, 1 at the tip
    if (u > 1.0) continue;
    float rootX = (id + 0.5 + (r1 - 0.5) * 0.8) / density;
    float cx = rootX + (r3 - 0.5) * 0.45 * d + (r1 - 0.5) * 1.1 * d * d / len;
    float w = width * (1.0 - 0.82 * u);
    cov = max(cov, smoothstep(w, w * 0.3, abs(x - cx)) * smoothstep(1.0, 0.75, u));
  }
  return cov;
}

// Skin of an eyelid, lit as a surface draped over the eyeball. hgt is a small
// height map (wrinkles) whose slope bends the surface normal.
vec3 lidSkin(vec2 s, float hgt, float redness, float occlusion, vec2 shade, vec4 tint) {
  float pores = texture2D(tNoise, (s * 105.0 + 5.0) / 64.0).a;
  vec2 q = s - vec2(0.0, -0.05);
  vec3 n = normalize(vec3(q, sqrt(max(GLOBE_R * GLOBE_R - dot(q, q), 0.08))));
  vec2 slope = vec2(dFdx(hgt), dFdy(hgt)) / (uPx * IRIS_R);
  n = normalize(n + vec3(-slope * 0.022, 0.0));
  vec3 flushed = uSkin * vec3(0.96, 0.66, 0.68) + vec3(0.03, 0.0, 0.0);
  vec3 base = mix(uSkin, flushed, clamp(redness, 0.0, 1.0));
  base += vec3(0.14, 0.02, 0.015) * uBlush;
  base = mix(base, tint.rgb, tint.a * 0.88);                     // make-up sits on top of the skin
  base *= (0.88 + 0.2 * hgt) * (0.94 + 0.12 * pores);            // creases and pores hold less light
  vec3 light = lightDiffuse(n, 0.34, shade);
  // blood under the skin warms the light where it thins toward shadow
  float lum = dot(light, vec3(0.3, 0.5, 0.2));
  vec3 lit = base * light * mix(vec3(1.0, 0.76, 0.68), vec3(1.0), smoothstep(0.1, 0.7, lum));
  lit += lightSpecular(n, 26.0, shade) * (0.08 + 0.10 * tint.a);  // faint sheen, more over powder
  return lit * occlusion;
}

void main() {
  // The head moves in front of a fixed camera, so everything is drawn in head space.
  vec2 screen = (vUv * 2.0 - 1.0) * vec2(uAspect, 1.0) * uFrame.z + uFrame.xy;
  float cr = cos(uHeadRoll), sr = sin(uHeadRoll);
  vec2 s = mat2(cr, -sr, sr, cr) * (screen - uHead) / uHeadScale - vec2(EYE_X, 0.0);
  {
    // From where the camera is. The lids and the skin round them lie on the ball of the eye, or near
    // it: so the place in the camera's picture is taken as a place on that ball, and turned to where
    // the head has it. From below, the opening between the lids is seen higher up the picture and
    // shallower, as it is; from one side, further over and narrower.
    // (Its ray: through this place in the camera's picture, and along the way the camera looks. Where
    // that meets the face is found by trying: the face is nearly flat to a ray so nearly square on.)
    toTheLens = uCam * vec3(0.0, 0.0, 1.0);
    vec3 through = uCam * vec3(s, 0.0);
    if (uLensNear > 0.0) {
      vec2 over = mat2(cr, -sr, sr, cr) * (uFrame.xy - uHead) / uHeadScale - vec2(EYE_X, 0.0);
      toTheLens = uCam * normalize(vec3((over - s) * uLensNear, 1.0));
      through = uCam * vec3(s, IRIS_STANDS);
      lookedAlong = -toTheLens;
    }
    standsHere = 0.9 * GLOBE_R;
    for (int k = 0; k < 5; k++) {
      s = through.xy + (standsHere - through.z) / toTheLens.z * toTheLens.xy;
      standsHere = faceStands(s);
    }
    // (and an eye that is on the lens is turned, in the head, toward wherever the lens is)
    vec2 off = gazeOffTheLens() / (ZL * IRIS_R);
    off *= min(1.0, 0.999 / max(length(off), 1e-4));
    gazeAsTheHeadHasIt = (uCam * vec3(off, sqrt(1.0 - dot(off, off)))).xy * (ZL * IRIS_R);
    lidsFollowInTheHead = lidsFollowGiven() + gazeAsTheHeadHasIt.y - gazeOffTheLens().y;
  }
  // Spectacles, if the subject wears them. The glass is clear: what it does is bend the light a
  // little, so that everything behind a lens is seen a few parts in a hundred smaller (or larger)
  // than beside it. Very little: these are not bottle ends.
  vec2 sFace = s;
  if (uGlasses.x > 0.5 && lensEdge(s) < 0.0) s = LENS_AT + (s - LENS_AT) * (1.0 + uGlasses.y);
  vec2 p = (s - uGaze) / IRIS_R;                     // iris space, radius 1
  float rr = length(p);
  float a = atan(p.y, p.x);
  vec2 dir = rr > 1e-4 ? p / rr : vec2(1.0, 0.0);
  vec2 shade = lightShade(s);
  // (and the frame stands a finger's breadth off the face, in the window's light: its shadow lies
  // across the face below it, soft, and the fainter the thinner the frame)
  if (uGlasses.x > 0.5) {
    float inWay = frameDist(sFace + uKeyDir.xy / max(uKeyDir.z, 0.3) * GLASS_OFF);
    shade.x *= 1.0 - uGlasses.z * smoothstep(0.30, -0.02, inWay);
  }

  // Eyelid edges first, so covered pixels can skip the expensive eyeball.
  //
  // The opening between the lids is not a lens of two matching arcs. At the
  // inner corner, by the nose (left), it begins as a small low bay, where the
  // tear duct is: the lids part slowly there and the corner turns down. The
  // upper lid then climbs steeply, peaks on the nose side of centre, and runs
  // out long and nearly straight to a pointed outer corner, which sits a
  // little higher. The lower lid is an even bowl, lowest under the iris.
  // No two eyes are cut quite alike: besides what the
  // subject's file says of them, a few of these proportions are this eye's own.
  float b = uBlink * uBlink * (3.0 - 2.0 * uBlink);
  float follow = uLidFollow * 0.55;
  // (Further down than a glance goes, the lids go with the eye nearly all the way: the upper comes down
  // on the cornea and stays on it, and the lower is pushed down ahead of it. An eye looking at the floor
  // is a narrow one with the iris still in it, not an open one with the iris gone under the lid.)
  float wellDown = min(uLidFollow + LIDS_GLANCE, 0.0);
  float x2 = s.x * s.x;
  // (Where a fold of skin from the upper lid comes down over the inner corner, the opening between the
  // lids does not reach that corner: it ends short of it, as round as any corner, and the corner's
  // flesh is under the fold with plain skin over it.)
  // (Nor are all eyes one length from corner to corner beside an iris of one size: see look.ts.)
  cornerOut = X_IN * (uEyeLong - 1.0);
  float xOut = X_OUT * uEyeLong;
  float xIn = X_IN + cornerOut + FOLD_REACH * uLidCut.x;
  float u = clamp((s.x - xIn) / (xOut - xIn), 0.0, 1.0);           // 0 at the inner corner, 1 at the outer
  // (This eye's own numbers are worked out once, off the card, and handed over: see ownNumbers. Worked out
  // here, from the sine of a large number scaled up forty thousand times, they came out differently from
  // one frame to the next on one browser and one graphics card, and the lids jumped between two shapes.)
  vec4 own = uOwn;
  // (The corners of an eye are not level with the middle of it. A line from one to the other passes
  // under the pupil, through the lower part of the iris: most of the opening is above that line, under
  // the arch of the upper lid, and the lower lid hangs only a little way below it. Corners level with
  // the pupil, and as much opening below them as above, is the almond again.)
  // The cut of the opening, drawn from life (see lidUpper). The ends of an eye are angles, not the ends
  // of a capsule: the lids meet at the outer corner in a point of forty degrees or so, and the white
  // either side of the iris is a triangle that narrows to its corner, not a block with a rounded end.
  // The upper lid climbs steeply from the nose, is highest over the inner edge of the pupil, and runs
  // down to the outer corner long and nearly straight. The lower lid is an even bowl, lowest under the
  // iris, coming up to either corner alike. And the outer corner stands some two millimetres above the
  // inner.
  float base = mix(-0.13 - 0.5 * uTilt, 0.10 + 0.5 * uTilt, u) - CORNERS_LOW;    // the line joining the corners
  base -= (0.05 + 0.04 * own.x) * pow(1.0 - u, 7.0);               // the inner corner turns down toward the nose
  float m = clamp((u - 0.045) / 0.955, 0.0, 1.0);                  // the main opening starts where the bay ends
  float bay = smoothstep(0.0, 0.05, u) * pow(1.0 - u, 4.0);        // the inner corner's own small opening
  // Left as they are, the lids would close on the inner corner as two nearly straight edges
  // and meet in a point, with a thin beak of an opening running on beyond it. A real corner
  // is round: the lids part at once and bend round the caruncle. So over the first seventh of
  // the eye's length each lid follows the round of a nose (a curve that leaves the corner
  // straight up and down and bends over), drawn to meet that lid's own curve at the height the
  // lid has there; the two are run together over the join, and beyond it the lids are exactly
  // where they were.
  const float U_JOIN = 0.14;
  float nose = sqrt(clamp(u / U_JOIN, 0.0, 1.0));
  float joined = smoothstep(0.6 * U_JOIN, 1.3 * U_JOIN, u);
  float mJoin = (U_JOIN - 0.045) / 0.955;
  float bayJoin = pow(1.0 - U_JOIN, 4.0);
  float upH = (0.63 + CORNERS_LOW - 0.06 * uAge + 0.06 * (own.w - 0.5)) * uOpen + uLidLift + follow + 0.5 * wellDown;
  float loH = (0.64 - CORNERS_LOW + 0.08 * (own.x - 0.5)) * uOpen * uLidCut.w + 0.3 * uLidLift - 0.35 * follow - 0.62 * wellDown;
  // Flickers of expression move the lids only slightly: a flinch draws the lower
  // lid up, a flash of the brow lifts the upper lid and opens its crease, a frown
  // presses the fold down. Too little to read on the machine's screen.
  upH += 0.022 * max(uBrow, 0.0) - 0.016 * max(-uBrow, 0.0) - 0.012 * uSquint;
  loH -= 0.045 * uSquint;
  float hood = clamp(uHood - 0.20 * uBrow, 0.0, 1.0);
  // how far each lid stands off the line joining the corners, eye open; and the same, with the corner rounded
  // (With the years the loose skin over the lid comes down on its outer part, and a heavy fold does
  // at any age: the opening is left a triangle, tallest toward the nose. And the lower lid slackens
  // and hangs, all along, and a little more toward the outer side.)
  float droops = (0.10 + 0.30 * uAge) * hood * smoothstep(0.42, 0.92, m);
  float sags = uAge * uAge * (0.10 + 0.08 * smoothstep(0.3, 0.75, m));
  float cutUp = lidUpper(m, own.y) * (1.0 - droops), cutUpJoin = lidUpper(mJoin, own.y);
  float cutLo = LOWER_DEEPER * lidLower(m, own.z) * (1.0 + sags), cutLoJoin = LOWER_DEEPER * lidLower(mJoin, own.z);
  // (The lens is below the eye and looks up at it, and the eye looks down into the lens. The upper lid
  // goes down with the eye, and is where it was over the iris; the lower lid goes down much less, and
  // from below its edge stands higher against the eye: it comes up toward the pupil.)
  cutLo *= FROM_BELOW.x;
  cutLoJoin *= FROM_BELOW.x;
  float openUp = mix((upH * cutUpJoin + 0.05 * bayJoin) * nose, upH * cutUp + 0.05 * bay, joined);
  float lowering = loH * mix(1.0, 0.78, b);                                       // the lower lid rises a little on a blink
  float openLo = mix(
    (lowering * cutLoJoin + 0.035 * bayJoin * (1.0 - b)) * nose,
    lowering * cutLo + 0.035 * bay * (1.0 - b),
    joined);
  float yLo = base - openLo;
  // under strain the outer part of the lower lid trembles, a few times a second
  yLo += 0.006 * uTremor * sin(uTime * 57.0 + s.x * 9.0) * exp(-pow((s.x - 0.7) / 0.5, 2.0)) * (1.0 - b);
  // The upper lid comes down as an arch and keeps that arch for most of the
  // way. Only as it nears the lower lid does its edge sag to lie along it.
  float sag = b * mix(0.5, 1.0, smoothstep(0.55, 1.0, b));
  float yUp = base + (1.0 - b) * openUp + sag * (yLo - 0.004 - base);
  // The cornea stands up from the ball, and the lids lie over it: where it is, each lid's edge is
  // pushed a little out and round it. When the eye turns, that swelling goes with the cornea along
  // the lids. (Without it the lids keep one shape whatever is under them, and the eye turning
  // behind them looks like a flat disc sliding under a stencil. Straight ahead, the lids' shape is
  // as it was: only the difference is added.)
  float overAt = (s.x - uGaze.x) / (1.05 * IRIS_R), overRest = s.x / (1.05 * IRIS_R);
  float swell = exp(-overAt * overAt) - exp(-overRest * overRest);
  float lidsOpen = 1.0 - b;
  yUp += CORNEA_LIFTS * swell * lidsOpen * smoothstep(0.02, 0.2, u) * smoothstep(1.0, 0.85, u);
  yLo -= 0.6 * CORNEA_LIFTS * swell * lidsOpen * smoothstep(0.02, 0.2, u) * smoothstep(1.0, 0.85, u);
  float dUp = yUp - s.y;       // >0 below the upper lid
  float dLo = s.y - yLo;       // >0 above the lower lid
  {
    // The lids' own thickness. Where the ray meets a lid it meets it sooner than it would the ball
    // under it: nearer the lens by as much as the lid stands there, which from an angle is a
    // different place on the lid. (Found by trying, as before. Square on, it is the same place.)
    vec2 onTheBall = s;
    float stands = 0.0;
    for (int k = 0; k < 5; k++) {
      float outside = max(yLo - (onTheBall.y + stands * toTheLens.y / toTheLens.z), (onTheBall.y + stands * toTheLens.y / toTheLens.z) - yUp);
      stands = mix(stands, LID_DEEP * smoothstep(0.0, LID_SLOPE, outside), 0.7);
    }
    s = onTheBall + stands * toTheLens.xy / toTheLens.z;
    standsHere += stands;
    dUp = yUp - s.y;
    dLo = s.y - yLo;
    p = (s - uGaze) / IRIS_R;
    rr = length(p);
    a = atan(p.y, p.x);
    dir = rr > 1e-4 ? p / rr : vec2(1.0, 0.0);
  }
  bool onEye = dUp > -0.03 && dLo > -0.03;
  // The crease above the lid belongs to the socket, not to the lid's edge: it
  // keeps its arch and very nearly its place while the lid slides down from
  // under it on a blink. It stands furthest from the lashes over the middle
  // of the lid and closes in on them toward both corners; a hooded lid folds
  // close to the lashes all along, and with age the fold sags over the outer corner.
  float creaseRun = 0.28 + 0.72 * pow(max(sin(3.14159265 * pow(u, 0.9)), 0.0), 0.7);
  creaseRun *= 1.0 - (0.45 * uAge + 0.25 * hood) * smoothstep(0.5, 0.95, u);
  // (three millimetres of lid show under the fold in an eye with a plain crease, not two)
  float creaseY = base + openUp + 0.02 + CREASE_STANDS * uLidCut.z * (1.0 - 0.72 * hood) * creaseRun - 0.07 * b;
  // past either corner there is no lid margin any more, only skin
  float pastCorner = max(xIn - s.x, 0.0) + max(s.x - xOut, 0.0);

`;

// ---------- cinematic eyeball ----------
// The eye as a solid object, ray-traced for every pixel. Lengths are in iris
// radii. The eyeball is a sphere; the cornea is a smaller, steeper sphere set
// forward so that the two meet at the limbus, the edge of the iris. A ray from
// the camera reflects off the cornea (showing the room) and bends through it to
// land on the iris, which sits on a plane further back. Light reaching the iris
// is traced the same way in reverse, which is what gives the bright crescent on
// the side away from the window and the shadowed rim on the side toward it.
const RAY_HELPERS = /* glsl */ `
const float RG = 2.03;     // eyeball radius
const float RC = 1.28;     // corneal radius
const float ZL = 1.767;    // height of the limbus plane: sqrt(RG*RG - 1)
const float CD = 0.968;    // centre of the corneal sphere along the eye's axis: ZL - sqrt(RC*RC - 1)
const float ZI = 1.60;     // the iris plane, behind the limbus
// how far down the eye looks, in the picture's units, before the lids begin to go down with it in earnest
const float LIDS_GLANCE = 0.42;
// how much the film of tears on the white glistens in each light, and how soft the cornea's mirror is
// how far a breath of smoke across the lens hides what is behind it
const float SMOKE_HIDES = 1.7;
const float WHITE_WET = 0.5;
const float CORNEA_BLURS = 0.013;
// how bright the white of the eye gets before it begins to be held back from burning out
const float WHITE_HOLDS = 0.8;
// how much of the lamp the white is given, and how far round the ball the lamp's light creeps (see where they are used)
const float WHITE_TAKES = 0.7;
const float WHITE_TURNS = 0.6;
// the furthest the eye turns from straight ahead, as the sine of the angle: fifty degrees
const float EYE_TURNS = 0.77;
// how much of what the iris gives back comes from inside its body and not off its strands, and how much of the light on it soaks in
// how far the white of the eye departs from one even white, here and there: about a fifteenth, either way
const float WHITE_VARIES = 0.13;
const float IRIS_BODY = 0.7;
const float IRIS_SOAKS = 0.5;
// how much of a raking light the cornea throws across on to the far side of the iris
// (It was a fifth more, and the lit side of a pale iris was one even blaze with no strands in it.)
const float IRIS_THROWN = 1.8;
const float IOR = 1.376;   // refractive index of the cornea and the fluid behind it

// Nearest (or, with far set, farthest) point where a ray meets a sphere. -1 if it misses.
float hitSphere(vec3 o, vec3 d, vec3 c, float r, bool far) {
  vec3 oc = o - c;
  float b = dot(oc, d);
  float h = b * b - (dot(oc, oc) - r * r);
  if (h < 0.0) return -1.0;
  h = sqrt(h);
  return far ? -b + h : -b - h;
}

float fresnel(float cosine) {
  return 0.025 + 0.975 * pow(1.0 - clamp(cosine, 0.0, 1.0), 5.0);
}

// What the eye is facing, as a function of direction: a dim interview room, the
// window up and to the left with its blinds half closed, and straight ahead
// the dark head of the machine's sensor with its red lamp. The room is
// modelled, not captured from the scene, so that it stays perfectly sharp in
// the reflection, and the window is drawn to the same pattern as the one in
// the room (square, the same count of slats). What is seen through the window
// is not modelled: it is the view out itself, the other way round, as in any
// mirror.
// soft blurs it, for rougher surfaces.
// The door behind the examiner's left shoulder, as the eye has it (Corridor.ts; all in the eye's picture's
// axes and the room's lengths): the middle of its pane; the way the corridor runs along it, and up;
// its pane (x half its width, y half its height, z how high its middle is above the table, w how high
// the corridor's floor is); its shade (x how far up the pane the hem hangs, y how much light the shade
// lets through); its light; and whoever is passing (for each: x how far along from the middle of the
// pane, y how high the top of their head, z how far through their stride, w which way they are going,
// or 0 for nobody).
uniform vec3 uDoorAt;
uniform vec3 uDoorAcross;
uniform vec3 uDoorUp;
uniform vec4 uDoorPane;
uniform vec2 uDoorShade;
uniform vec3 uDoorGlow;
uniform vec4 uPassing[2];
uniform vec2 uBuilds[2];    // and how each is built: x how stout (1 is ordinary), y whether in a long coat

// How far a point is from a limb: a line from a to b, thick ra at a and rb at b.
float limb(vec2 p, vec2 a, vec2 b, float ra, float rb) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}
// And from a rounded mass: an egg so wide and so tall, about a point.
float mass(vec2 p, vec2 at, vec2 size) {
  vec2 q = (p - at) / size;
  return (length(q) - 1.0) * min(size.x, size.y);
}
// Two shapes run into one, with flesh in the angle between them.
float joined(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

// Somebody walking past the door, seen from the side through frosted glass: how much of the light
// at a point of the pane they keep back. A body with some flesh on it: a chest, a belly and a seat
// that run into one another, a neck and a head, legs that stride (the one coming forward bent at
// the knee) and arms that swing against them, all thicker where they join the body than at their
// ends. People are not built alike: build.x is how much there is of them (under 1 slight, over 1
// stout, with a belly that goes before them), and build.y whether they have a long coat on, which
// hangs from the shoulders to the knee and hides most of the legs. The frosting takes every edge
// off the lot, and what is left is the shape of somebody going by.
const float FROSTED = 2.6;       // how far the glass smears what is behind it, in the room's lengths
// (Whoever passes is close against the glass, and fills a good part of it: they are drawn so much larger than life.)
const float PASSER_LOOMS = 1.38;
float walking(vec2 q, vec4 who, vec2 build) {
  if (who.w == 0.0) return 0.0;
  float tall = (who.y - uDoorPane.w) * PASSER_LOOMS;
  // (in body heights: forward of them, and up from the floor)
  vec2 p = vec2((q.x - who.x) * who.w, q.y + uDoorPane.z - uDoorPane.w) / tall;
  if (abs(p.x) > 0.8) return 0.0;
  float stout = build.x;
  float belly = max(stout - 1.0, 0.0);
  // (the trunk leans into the step and comes upright again: forward as the heel comes down)
  float lean = 0.02 + 0.014 * cos(12.566371 * who.z);
  vec2 hip = vec2(0.0, 0.52);
  vec2 neck = vec2(0.012 + lean, 0.83);
  // the trunk: seat, belly and chest
  float d = mass(p, vec2(-0.012, 0.535), vec2(0.078 * stout, 0.075));
  d = joined(d, mass(p, vec2(0.012 + 0.11 * belly + 0.3 * lean, 0.62), vec2(0.072 * stout + 0.07 * belly, 0.09)), 0.05);
  d = joined(d, mass(p, vec2(0.008 + 0.7 * lean, 0.745), vec2(0.082 * stout, 0.095)), 0.05);
  // neck and head
  d = joined(d, limb(p, neck, neck + vec2(0.015, 0.06), 0.034 * stout, 0.03 * stout), 0.02);
  d = joined(d, mass(p, neck + vec2(0.025, 0.10), vec2(0.066, 0.07)), 0.012);
  for (int i = 0; i < 2; i++) {
    // Each leg goes through its own round, half a stride behind the other, and the round is not
    // even: for six tenths of it the foot is on the floor and the body goes over it, the thigh
    // swept steadily back, the knee giving a little as the weight comes on and bending as the
    // heel lifts; then the leg is thrown forward, bent double, in the four tenths that are left.
    // That unevenness is a walk. A leg that swings to and fro like a pendulum is a clockwork toy.
    float round = fract(who.z + 0.5 * float(i));
    float thigh, bend;
    if (round < 0.62) {
      float on = round / 0.62;
      thigh = mix(0.44, -0.34, on);
      bend = 0.2 * exp(-pow((on - 0.16) / 0.13, 2.0)) + 0.55 * smoothstep(0.78, 1.0, on);
    } else {
      float off = (round - 0.62) / 0.38;
      float through = off * off * (3.0 - 2.0 * off);
      thigh = mix(-0.34, 0.44, through);
      bend = mix(0.55, 0.04, through) + 0.62 * sin(3.14159265 * off);
    }
    float shin = thigh - bend;
    vec2 knee = hip + 0.245 * vec2(sin(thigh), -cos(thigh));
    vec2 foot = knee + 0.25 * vec2(sin(shin), -cos(shin));
    d = joined(d, limb(p, hip, knee, 0.062 * stout, 0.042 * stout), 0.03);
    d = joined(d, limb(p, knee, foot, 0.042 * stout, 0.03), 0.015);
    d = min(d, limb(p, foot, foot + vec2(0.055, -0.004), 0.024, 0.018));      // and a foot on the end of it
    // the arm on that side goes against the leg, a little behind it, and bends as it comes forward
    float upper = -0.40 * cos(6.2831853 * round - 0.35);
    float fore = upper + 0.28 + 0.3 * max(upper, 0.0);
    vec2 shoulder = neck + vec2(0.0, -0.02);
    vec2 elbow = shoulder + 0.165 * vec2(sin(upper), -cos(upper));
    vec2 hand = elbow + 0.15 * vec2(sin(fore), -cos(fore));
    d = joined(d, limb(p, shoulder, elbow, 0.042 * stout, 0.033 * stout), 0.02);
    d = joined(d, limb(p, elbow, hand, 0.033 * stout, 0.026), 0.012);
    d = min(d, mass(p, hand + 0.02 * vec2(sin(fore), -cos(fore)), vec2(0.026, 0.03)));
  }
  // a long coat: it hangs from the shoulders, stands off the body, and sways a little with the stride
  if (build.y > 0.5) {
    float hem = 0.30 + 0.02 * sin(12.566371 * who.z);
    float sway = 0.025 * sin(6.2831853 * who.z) * smoothstep(0.75, 0.3, p.y);
    float wide = mix(0.135 * stout + 0.05 * belly, 0.092 * stout, smoothstep(hem, 0.80, p.y));
    float coat = max(abs(p.x - 0.01 - 0.06 * belly * smoothstep(0.8, 0.55, p.y) - sway) - wide, max(hem - p.y, p.y - 0.81));
    d = joined(d, coat, 0.03);
  }
  float smear = FROSTED / tall;
  return smoothstep(0.7 * smear, -0.5 * smear, d);
}

vec3 roomSeenByEye(vec3 d, float soft) {
  vec3 c = uAmbient * (0.55 + 0.45 * smoothstep(-0.7, 0.5, d.y));

  // the window: project the direction onto the wall it is set in
  // (where the window is, which is level with the eye: not where its light comes from, which is the sky above it)
  vec3 wz = uWindowDir;
  vec3 wx = normalize(cross(vec3(0.0, 1.0, 0.0), wz));
  vec3 wy = cross(wz, wx);
  float facing = dot(d, wz);
  if (facing > 0.02) {
    vec2 w = vec2(dot(d, wx), dot(d, wy)) / facing;
    const float SIZE = ${WINDOW_SPAN.toFixed(2)};                                  // half the window's width and height, as the eye sees it
    vec2 p = w / SIZE;                                        // position on the window, -1..1 each way, as in the room
    float e = (0.012 + soft) / SIZE;
    float inside = smoothstep(1.0 + e, 1.0 - e, abs(p.x)) * smoothstep(1.0 + e, 1.0 - e, abs(p.y));
    // slats of the blind, bright between them
    float gap = 1.0 - smoothstep(0.30 - 5.0 * soft, 0.42 + 5.0 * soft, abs(fract((p.y * 0.5 + 0.5) * ${WINDOW_SLATS.toFixed(1)}) - 0.5));
    gap = mix(gap, 0.6, clamp(soft * 10.0, 0.0, 1.0));
    float rain = 0.85 + 0.3 * tn(vec2(w.x * 9.0, w.y * 2.0 + uTime * 0.4));
    // between the slats, the view out (a point on the window is seen in the eye the other way
    // round); the slats themselves only leak a little of the light behind them
    vec3 outside = vec3(1.3, 1.22, 1.1) * throughWindow(vec2(-p.x, p.y), soft);
    vec3 glass = 34.0 * (0.06 * uKeyCol + 0.94 * gap * outside) * rain;
    // (a flyer's lights, or a searchlight turned this way, are in that view already: behind the
    // traffic or on it, as they really are)
    c = mix(c, glass, inside);
    c += uKeyCol * 0.35 * exp(-dot(w, w) * 1.3) * (1.0 - inside);      // its glow in the smoky air
  }

  // The door, well round to the subject's left (the picture's right): a pane of frosted glass with
  // the corridor's light behind it, and a thin shade drawn most of the way down over that. The shade
  // glows, dully and evenly, and shows nothing of what is behind it. Under its hem the glass is bare:
  // brighter, and whoever is walking past out there shows in it as they go, a soft dark shape.
  // (Found where it is: the ray is followed to the wall the door is in.)
  {
    vec3 square = cross(uDoorAcross, uDoorUp);
    float toward = dot(d, square);
    float far = dot(uDoorAt, square) / (abs(toward) > 1e-4 ? toward : 1e-4);
    if (far > 0.0) {
      vec3 on = d * far - uDoorAt;
      vec2 q = vec2(dot(on, uDoorAcross), dot(on, uDoorUp));     // along the corridor and up, from the middle of the pane
      float e = 0.4 + 1.2 * soft * far;
      float inside = smoothstep(e, -e, abs(q.x) - uDoorPane.x) * smoothstep(e, -e, abs(q.y) - uDoorPane.y);
      if (inside > 0.0) {
        float hem = uDoorPane.y * (2.0 * uDoorShade.x - 1.0);
        float bare = smoothstep(hem + 0.1 + e, hem - 0.1 - e, q.y);
        float hidden = max(walking(q, uPassing[0], uBuilds[0]), walking(q, uPassing[1], uBuilds[1]));
        float through = mix(uDoorShade.y, 1.0 - 0.85 * hidden, bare);
        // (the hem has a batten sewn into it: a dark line across)
        through *= 1.0 - 0.6 * exp(-pow((q.y - hem - 0.15) / 0.22, 2.0));
        c = mix(c, uDoorGlow * through, inside);
      }
      // its glow in the smoky air round it
      c += uDoorGlow * 0.012 * exp(-dot(q, q) / 90.0);
    }
  }

  // straight ahead: the sensor that is looking at this eye
  float ahead = d.z;
  if (ahead > 0.05) {
    vec2 m = d.xy / ahead;
    float head = smoothstep(0.21 + soft, 0.17 - soft, length(m - vec2(0.0, -0.02)));
    c = mix(c, vec3(0.003), head * 0.94);
    c += uAmbient * 2.4 * exp(-pow((length(m - vec2(0.0, -0.02)) - 0.105) / 0.010, 2.0));   // the rim of its lens
    vec2 lamp = m - vec2(0.075, 0.07);
    c += vec3(9.0, 0.9, 0.5) * exp(-dot(lamp, lamp) / 0.00045);
  }

  // a cigarette's ember, low and close
  c += uEmberCol * 30.0 * exp(-(1.0 - dot(d, EMBER_DIR)) * 260.0);
  // the light overhead: a shaded bulb, seen high in the eye if the lid leaves it room
  c += uTopCol * 16.0 * smoothstep(cos(0.17 + 2.0 * soft), cos(0.11), dot(d, uTopDir));
  // the machine's lamp: a small frosted face, bright, with the glow it makes in the smoky air round it
  float toLamp = dot(d, uLampDir);
  c += uLampCol * (30.0 * smoothstep(cos(0.105 + 2.0 * soft), cos(0.06), toLamp) + 1.1 * exp(-(1.0 - toLamp) * 16.0));
  return c;
}

// ---------- the grown iris ----------
// The iris is a mat of strands with real depth (irisFibres.ts grows them, the
// bake draws them into tFibre: colour, and height in alpha).
uniform sampler2D tFibre;
// how much of the lid the picture of its veins covers: across, and up it (in lengths of lid from the lashes to the crease)
const float LID_VEIN_SPAN = ${LID_VEIN_SPAN.toFixed(1)};
const float LID_VEIN_UP = ${LID_VEIN_UP.toFixed(1)};
// how much of the skin above the lashes the picture of the lid's veins covers, in the eye's own lengths:
// the whole of the lid, shut, and the nearest of the loose skin above its crease
const float LID_VEINS_TALL = ${LID_VEINS_TALL.toFixed(2)};
uniform sampler2D tEyeSmoke;   // smoke before the eye, as a fluid: r how much, g and b its marks (so much mark to so much smoke)
uniform vec4 uEyeAir;          // the part of the picture that sheet of air covers: its least corner, and its size
uniform float uEyeSmokeOn;
// Smoke before the eye is not a picture hung in front of it. It is in forty centimetres of air
// between the face and the lens, and the lens sees all of that air at once: so it is drawn as it
// lies in depth, in sheets one behind another from the face to the lens.
//   - Each sheet is a different part of the same smoke (the fluid's sheet is a good deal bigger
//     than the picture), so they are not copies of one another.
//   - The lens takes in less and less of the air the nearer the air is to it: so a nearer sheet is
//     seen larger, and what drifts in it crosses the picture faster. The sheets slide over one
//     another as the smoke moves, which is what says there is depth in it.
//   - The lens is focused on the eye. Smoke by the face is sharp, wisp by wisp; a little way off
//     the face it is soft; and near the lens it is not smoke to look at at all, only a greying.
//   - The lamp is beside the lens: it lights the near smoke hard and the far smoke through the
//     near, and what smoke there is throws its shade on the face behind it.
// SMOKE_AT: how far each sheet is from the face toward the lens (0 the face .. 1 the lens).
// SMOKE_SHARE: how much of the smoke each holds. SMOKE_FROM: which part of the fluid's sheet each is.
// SMOKE_BLURS: how far out of focus smoke is for each part of the way to the lens, in the picture's units.
const int SMOKE_SHEETS = 5;
const float SMOKE_AT[5] = float[5](0.03, 0.09, 0.17, 0.28, 0.45);
const float SMOKE_SHARE[5] = float[5](0.44, 0.36, 0.30, 0.26, 0.22);
const vec2 SMOKE_FROM[5] = vec2[5](vec2(0.0, 0.0), vec2(0.7, -0.45), vec2(-0.8, 0.5), vec2(1.0, 0.6), vec2(-0.6, -0.7));
const float SMOKE_BLURS = 0.9;
// And over all of it, the lens fogs. Smoke right up against the lens, and smoke anywhere in the
// lens's sight thick enough, is seen as nothing but a loss of the picture: its blacks go grey, its
// lights go flat, and the whole of it is the colour of lit smoke. LENS_FOGS: how much for the smoke
// that is before the eye, how much for a breath that has just been let out at all, and the most.
const vec3 LENS_FOGS = vec3(1.1, 0.16, 0.72);
// The smoke before the eye, at a place on its sheet. (Read at its own fineness, which is the only one it
// has: so that it can be read in a loop, and the smoke left undone when there is none. See tn0.)
vec4 smokeAt(vec2 at) { return textureLod(tEyeSmoke, at, 0.0); }
// What one sheet has at a place in the picture: the smoke there and its marks, spread as far as that
// sheet is out of focus. within: how far inside the sheet's edge the place is. beside: how much smoke
// lies beside it toward the lamp. (Nothing in this is worked out from one dot of the picture to the
// next: so all of it is left undone when there is no smoke.)
vec4 smokeAir(vec2 q, float toLens, vec2 lampWay, out float within, out float beside) {
  vec2 at = (q - uEyeAir.xy) / uEyeAir.zw;
  within = min(min(at.x, 1.0 - at.x), min(at.y, 1.0 - at.y));
  beside = 0.0;
  if (within <= 0.0) return vec4(0.0);
  vec4 air = smokeAt(at);
  // (out of focus: what is there is spread over a disc, the wider the nearer the lens)
  vec2 spread = SMOKE_BLURS * toLens / uEyeAir.zw;
  if (spread.x > 0.006) {
    const vec2 RING[8] = vec2[8](vec2(1.0, 0.0), vec2(0.71, 0.71), vec2(0.0, 1.0), vec2(-0.71, 0.71), vec2(-1.0, 0.0), vec2(-0.71, -0.71), vec2(0.0, -1.0), vec2(0.71, -0.71));
    for (int i = 0; i < 8; i++) air += smokeAt(at + RING[i] * spread * (i % 2 == 0 ? 1.0 : 0.55));
    air /= 9.0;
  }
  beside = smokeAt(at + lampWay * 0.22 / uEyeAir.zw).r;
  return air;
}
// Its grain is its own: layers across the breath, each uneven along its length, drawn out and folded as
// the air has drawn and folded the smoke (the marks say where each bit began). x: how uneven the layers
// are here; y: the fine grain.
// (This is read as finely as the picture needs, which is worked out from one dot of the picture to the
// next: so it is done for every dot, smoke or none, outside any "if" and any loop. It is two readings
// of the noise for each sheet. With no smoke the marks are nought, and what is read is not used.)
vec2 smokeGrain(vec4 air) {
  vec2 mark = air.gb / max(air.r, 1e-4);
  return vec2(tf(vec2(0.8 * mark.x, 1.5 * mark.y) + 3.0), tf2(1.7 * mark + 9.0));
}
// How much smoke a sheet has at a place, from what it holds there and its grain.
float smokeDensity(vec4 air, float within, float toLens, vec2 grain) {
  vec2 mark = air.gb / max(air.r, 1e-4);
  float layer = 1.0 - abs(2.0 * fract(1.2 * mark.y + 0.8 * grain.x) - 1.0);
  // (the grain is fine, and is seen only where the smoke is in focus: further off it is one soft body)
  float fine = mix(layer * layer * (0.45 + 1.1 * grain.y), 0.5, smoothstep(0.05, 0.3, toLens));
  float density = air.r * (0.4 + 1.5 * fine);
  density *= smoothstep(0.0, 0.05, within);
  // (the last thin of it is not a veil over everything: it is let go)
  density *= smoothstep(0.02, 0.2, density);
  return density;
}
uniform sampler2D tLidVeins;   // the upper lid's veins, grown and drawn as the white's are: r how much vein, b how much of a fine thread
uniform sampler2D tVeins;   // the white's blood vessels: r how much vessel, g how far in toward the iris, b how much of a fine twig
uniform float uVeinReach;   // how far in toward the iris they are let run
const float TAU = 6.28318530718;
const float RELIEF = 0.11;                          // how deep the iris's relief runs, in iris radii
const vec2 FIBRE_TEXELS = vec2(${FIBRE_SIZE.width.toFixed(1)}, ${FIBRE_SIZE.height.toFixed(1)});

// the pupil's edge is never a perfect circle
float pupilRadius(float angle) {
  return uPupil * (1.0 + 0.012 * sin(angle * 3.0 + uSeed) * sin(angle * 5.0 + 1.7 * uSeed));
}

// Where a point on the iris falls on the unwrapped texture: x around the pupil,
// y from the pupil's edge (0) to the root (1). y is negative inside the pupil.
vec2 irisUv(vec2 xy) {
  float angle = atan(xy.y, xy.x);
  float pr = pupilRadius(angle);
  vec2 uv = vec2(angle / TAU + 0.5, (length(xy) - pr) / (1.0 - pr));
  // as the pupil opens the iris gathers up, and its strands, slack now, fall into waves
  float slack = smoothstep(0.26, 0.62, uPupil);
  uv.x += slack * 0.0065 * (textureLod(tNoise, vec2(uv.x * 16.0, uv.y * 0.45), 0.0).r - 0.5);
  return uv;
}

// Height of the iris at a point: 0 at its back, 1 at the crest of the tallest strand. The pupil is a hole.
float irisHeight(vec2 xy, float lod) {
  vec2 uv = irisUv(xy);
  if (uv.y < 0.0) return -8.0;
  return textureLod(tFibre, vec2(uv.x, min(uv.y, 1.0)), lod).a;
}

// Light from one source arriving at a point on the iris. Everything here is in
// the eye's own frame. lightDir points toward the source. The light has to come
// in through the cornea, bending as it does: this finds where it came in, then
// asks how concentrated the beam is on arrival, whether it had to pass through
// the white of the eye (in which case it did not arrive at all), and whether a
// taller strand stands in its way. flatAt is the point on a flat iris, which
// gives a steady answer for the beam; at is the point on the strand itself.
// (It also keeps count, in irisArrived, of the light that reaches this part of the iris at all, whichever
// way the strand there faces and whatever stands beside it: that is the light that soaks into the iris.)
vec3 irisArrived = vec3(0.0);
// What a strand lets through of the light it stands in the way of: how much, and (set where the iris
// is drawn) in what colour. And how much of the light the whole iris takes comes out again far from
// where it went in.
const float IRIS_THROUGH = 0.6;
const float IRIS_SPREADS = 0.42;
// How much a strand that is turned from the light glows with what has come through it from behind.
const float IRIS_BACKLIT = 0.7;
vec3 irisThrough = vec3(0.38);
vec3 lightOnIris(vec3 flatAt, vec3 at, vec3 n, vec3 lightDir, vec3 lightCol, float lod, float depth) {
  if (lightCol.r + lightCol.g + lightCol.b < 1e-4) return vec3(0.0);
  vec3 centre = vec3(0.0, 0.0, CD);
  vec3 inside = refract(-lightDir, vec3(0.0, 0.0, 1.0), 1.0 / IOR);   // first guess: as if it entered at the apex
  vec3 entry = flatAt;
  vec3 nEntry = vec3(0.0, 0.0, 1.0);
  for (int i = 0; i < 3; i++) {
    float t = hitSphere(flatAt, -inside, centre, RC, true);
    entry = flatAt - inside * t;
    nEntry = normalize(entry - centre);
    inside = refract(-lightDir, nEntry, 1.0 / IOR);
  }
  float open = smoothstep(1.05, 0.88, length(entry.xy));     // came in through the cornea, not the white
  float passed = 1.0 - fresnel(dot(nEntry, lightDir));
  // how much of the incoming beam's cross-section ends up on this patch of iris
  vec3 bu = normalize(cross(lightDir, vec3(0.0, 1.0, 0.0)));
  vec3 bv = cross(lightDir, bu);
  vec2 beam = vec2(dot(entry, bu), dot(entry, bv));
  float beamArea = abs(dFdx(beam.x) * dFdy(beam.y) - dFdx(beam.y) * dFdy(beam.x));
  float irisArea = abs(dFdx(flatAt.x) * dFdy(flatAt.y) - dFdx(flatAt.y) * dFdy(flatAt.x));
  float gathered = clamp(beamArea / max(irisArea, 1e-9), 0.0, 4.0);
  // walk back toward the light across the iris: does anything stand taller than the ray?
  float over = 0.0;
  for (int i = 1; i <= 5; i++) {
    vec3 q = at - inside * (0.026 * float(i));
    over = max(over, ZI + depth * (irisHeight(q.xy, lod) - 0.5) - q.z);
  }
  float lit = 1.0 - smoothstep(0.002, 0.02, over);
  // strands are translucent: shadows on the iris are soft and never black
  float facing = clamp((dot(n, -inside) + 0.3) / 1.3, 0.0, 1.0);
  // And a strand lit from one side is lit through: the flank of it that is turned from the light
  // is not dark, it glows in the strand's colour, as the rim of an ear does against a window. It is
  // that glow on the far flank of every strand that makes them threads of tissue and not of paint.
  float turned = clamp(0.35 - dot(n, -inside), 0.0, 1.0);
  vec3 backlit = IRIS_BACKLIT * irisThrough * turned * mix(0.5, 1.0, lit);
  // The white of the eye is not a wall. Where the light had to come through the rim of it to get
  // here, a little still does, reddened and spread by the passage: the side of the iris in the
  // rim's shadow is dim and warm, never black.
  vec3 throughRim = (1.0 - open) * 0.10 * vec3(1.0, 0.50, 0.34);
  // A light that only rakes across the eye still gets into it. The cornea stands up into the beam
  // like a lens on its side, takes what strikes its near flank, and throws it down across the
  // chamber on to the far side of the iris, gathered: the side away from a low lamp is the lit
  // side, softly and from within, for that light arrives spread out and soaks straight in. (The
  // sum above loses it: at so low an angle the beam it follows is a sliver, and comes to nothing.)
  float rakes = 1.0 - clamp(lightDir.z, 0.0, 1.0);
  vec2 farSide = -lightDir.xy / max(length(lightDir.xy), 1e-4);
  float thrown = rakes * rakes * rakes * smoothstep(-0.45, 0.9, dot(flatAt.xy, farSide));
  vec3 across = lightCol * IRIS_THROWN * thrown;
  irisArrived += lightCol * passed * gathered * (open + throughRim) + across;
  return lightCol * passed * gathered * (open * (facing * mix(irisThrough, vec3(1.0), lit) + backlit) + throughRim * 0.6) + across * (0.3 * mix(0.6, 1.0, lit) + 0.25 * backlit);
}
`;

const EYEBALL = /* glsl */ `
  // Normal of the eyeball as the lids see it (for the skin that lies on it).
  vec3 nGlobe = normalize(vec3(s, sqrt(max(GLOBE_R * GLOBE_R - dot(s, s), 0.1))));
  vec3 col = vec3(0.0);
  if (onEye) {
    // The eye turns about its centre. Its axis points wherever the gaze has moved the iris.
    // (An eye turns about fifty degrees to either side before it stops, and somewhat less upward: as far
    // toward the nose as that, the inner edge of the iris is in under the fold in the corner. The
    // subject never looks so far of their own accord; the examiner's own stick can take it there.)
    vec2 turn = uGaze / (ZL * IRIS_R);
    turn *= min(1.0, EYE_TURNS / max(length(turn), 1e-4));
    vec3 axis = vec3(turn, sqrt(1.0 - dot(turn, turn)));
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), axis));
    mat3 toHead = mat3(right, cross(axis, right), axis);   // the eye's frame, written in head space

    // A ray from the camera, straight in along the way the camera looks, expressed in the eye's own
    // frame. (Where in the camera's picture this is: the place on the ball, turned back.)
    vec2 inLens = (vec3(s, standsHere) * uCam).xy;
    vec3 ro = (uCam * vec3(inLens / IRIS_R, 8.0)) * toHead;
    vec3 rd = (uCam * vec3(0.0, 0.0, -1.0)) * toHead;
    if (uLensNear > 0.0) {
      ro = (vec3(s, standsHere) / IRIS_R + 8.0 * toTheLens) * toHead;
      rd = -toTheLens * toHead;
    }
    vec3 centre = vec3(0.0, 0.0, CD);

    float tCornea = hitSphere(ro, rd, centre, RC, false);
    vec3 hc = ro + rd * tCornea;
    // (Only the cap of that sphere is cornea: the part that stands up out of the ball. The rest of it is
    // inside the eye and is nothing. With the eye turned far to one side a ray can come at the sphere
    // from beside it and strike its under half first: that is not the cornea, and must not be taken for it.)
    float rhoC = tCornea > 0.0 && hc.z > CD ? length(hc.xy) : 9.0;
    // (the white does not stop at an edge: it thins out over the rim of the iris, a soft grey-blue band a millimetre wide)
    float throughCornea = smoothstep(1.075, 0.915, rhoC);      // 1 over the iris, 0 over the white

    // ---------- the white of the eye ----------
    vec3 white = vec3(0.0);
    float whiteDepth = 0.0, frontDepth = 0.0;
    if (throughCornea < 1.0) {
      // Where the ray meets the eyeball. The eyeball is a ball, and the opening
      // between the lids is wider than it: toward either corner its surface turns
      // away from the lens, and short of the corner it has turned out of sight
      // altogether. Past that edge there is no white, only the pocket the lids
      // make with the ball (and, on the nose side, what fills it: see the inner
      // corner, below). The surface is followed to within a hair of its edge.
      vec3 near = ro - rd * dot(ro, rd);
      float miss = length(near);
      float kept = min(miss, 0.985 * RG);
      float turned = miss / RG;                                  // 0 facing the lens .. 1 at the ball's edge .. more past it
      vec3 hg = near * (kept / max(miss, 1e-4)) - rd * sqrt(RG * RG - kept * kept);
      whiteDepth = (toHead * hg).z * IRIS_R;
      vec3 nW = toHead * normalize(hg);
      float rho = length(hg.xy);
      float red = clamp(uBloodshot + 0.6 * uTears, 0.0, 1.0);
      vec3 albedo = mix(vec3(0.90, 0.87, 0.82), vec3(0.88, 0.71, 0.67), 0.35 * red) * uWhite;
      albedo = mix(albedo, vec3(0.82, 0.57, 0.51), smoothstep(1.3, 2.0, rho) * 0.7);        // pinker away from the iris
      // The white of an eye is not porcelain. It is a coat of tough fibre with a thin skin over it,
      // and no two parts of it are quite one colour: it is clouded, a shade creamier here and a
      // shade greyer or bluer there (where the coat is thinner and the dark inside shows through);
      // it is a little yellowed in the band the lids leave bare to the weather, on either side of
      // the iris, and more so with the years; and it has a faint grain. All of it very slight: it
      // is still white. Each eye has its own (the clouds are placed by the eye's own number).
      {
        vec2 on = hg.xy * 4.5 + 3.7 * uSeed;
        float cloud = tn(on) - 0.5;
        float drift = tn(on * 1.8 + 11.0) - 0.5;
        float grain = tn(on * 8.0 + 5.0) - 0.5;
        albedo *= 1.0 + WHITE_VARIES * (1.0 * cloud + 0.35 * grain);
        albedo *= mix(vec3(1.0), vec3(1.035, 0.995, 0.90), WHITE_VARIES * 9.0 * clamp(drift, 0.0, 0.5));     // creamier
        albedo *= mix(vec3(1.0), vec3(0.94, 0.975, 1.03), WHITE_VARIES * 9.0 * clamp(-drift, 0.0, 0.5));    // greyer, bluer
        float bare = smoothstep(1.1, 1.55, abs(hg.x)) * exp(-hg.y * hg.y / 0.45);
        albedo *= mix(vec3(1.0), vec3(1.02, 0.965, 0.84), bare * (0.10 + 0.30 * uAge) * (0.6 + 0.8 * tn(on * 0.8 + 8.0)));
      }
      // The vessels. Each was grown from the edge of the eye in toward the iris;
      // how far in they are let run is the subject's own, and a reddened eye
      // lets them run further. The finest show only when the eye is red, and a
      // red eye is flushed pink around every cluster of them.
      vec2 veinAt = hg.xy / ${VEIN_SPAN.toFixed(1)} + 0.5;
      vec3 vein = texture2D(tVeins, veinAt).rgb;
      float limit = uVeinReach + 0.45 * red;
      float allowed = 1.0 - smoothstep(limit - 0.20, limit + 0.04, vein.g);
      float veins = smoothstep(mix(0.50, 0.08, red), mix(0.82, 0.42, red), vein.r) * allowed;
      vec2 flush = textureLod(tVeins, veinAt, 5.5).rg;
      albedo = mix(albedo, vec3(0.86, 0.50, 0.47), clamp(flush.r * (1.5 + 9.0 * red) * (1.0 - smoothstep(limit - 0.1, limit + 0.25, flush.g)), 0.0, 0.55));
      // The fine twigs, hundreds of them, which only the scope is close enough to make out: paler
      // than the vessels and never as plain, reaching a little nearer the iris than the vessels
      // are let, and right up to it, in a ring, when the eye is red.
      float twigs = vein.b * (1.0 - smoothstep(limit + 0.05, limit + 0.45, vein.g)) * (0.34 + 0.5 * red);
      albedo = mix(albedo, vec3(0.63, 0.21, 0.19), twigs);
      albedo = mix(albedo, vec3(0.47, 0.07, 0.06), veins * (0.62 + 0.33 * red));
      // Light sinks into the white and spreads before it comes back out: soft
      // shading that never goes fully dark, warmer where it thins toward shadow.
      // The cornea stands up from the ball like a watch glass, and a lamp low at one side cannot reach
      // the white just beyond it: the dome takes that light and bends it down into the eye. So the
      // white on the far side of the iris from the lamp lies in the dome's shade.
      float lampReaches = lampLit;
      {
        vec3 toLamp = uLampDir * toHead;
        vec3 fromDome = hg - centre;
        float along = max(-dot(fromDome, toLamp), 0.0);
        vec3 nearest = fromDome + toLamp * along;
        float inDome = smoothstep(RC, 0.84 * RC, length(nearest)) * step(1e-3, along) * smoothstep(0.99 * RG, 1.04 * RG, length(nearest + centre));
        lampLit *= 1.0 - 0.6 * inDome;
      }
      // The lamp is held back on the white, and is not let creep as far round the ball as the
      // room's broad lights are. The white gives back several times what an iris does, and the
      // lamp is set for the iris: at its full strength the whole white stood at the top of what
      // the picture can hold, its lit side and its shaded side alike, and was a flat pale shape
      // with nothing of a ball in it. A small lamp close by leaves the side turned from it in
      // shade, and it is that shade, running round into the light, that shows the white is round.
      lampLit *= WHITE_TAKES;
      lampWraps = WHITE_TURNS;
      vec3 light = lightDiffuse(nW, 0.75, shade);
      lampWraps = -1.0;
      lampLit = lampReaches;
      float lum = dot(light, vec3(0.3, 0.5, 0.2));
      white = albedo * light * mix(vec3(1.0, 0.70, 0.56), vec3(1.0), smoothstep(0.04, 0.75, lum));
      // The lamp's light does not stop at the surface of the white. It goes in, is passed about
      // inside, and comes out again all round where it went in, warmer for the journey: the
      // white glows on the lamp's side, and the glow runs on well past where the lamp itself can reach.
      float into = clamp(0.5 + 0.5 * dot(nW, uLampDir), 0.0, 1.0);
      // (held back as the lamp's own light on the white is: see WHITE_TAKES)
      white += albedo * uLampCol * lampLit * vec3(1.0, 0.66, 0.46) * 0.29 * into * into;
      // near the iris the white is thin, and the dark inside shows through as blue-grey
      white *= mix(vec3(0.62, 0.66, 0.72), vec3(1.0), smoothstep(1.0, 1.17, rho));
      // the wet film over it mirrors the room, a little unevenly
      // (An eye is wet. The film lies thicker in some places than others, and is drawn into fine
      // ripples by the vessels under it: so besides mirroring the room it glistens, catching each
      // light in a broken patch of brightness on the side of the ball that is turned toward it.)
      vec3 nWet = normalize(nW + 0.045 * vec3(tn(s * 9.0 + uSeed) - 0.5, tn(s * 9.0 + 4.0) - 0.5, 0.0)
                               + 0.022 * vec3(tn(s * 41.0 + 2.0 * uSeed) - 0.5, tn(s * 41.0 + 9.0) - 0.5, 0.0));
      vec3 seen = reflect(lookedAlong, nWet);
      {
        float film = 0.55 + 0.9 * tn(s * 5.0 + 6.0 + uSeed);
        float toKey = pow(max(dot(nWet, normalize(uKeyDir + vec3(0.0, 0.0, 1.0))), 0.0), 70.0);
        float toLamp = pow(max(dot(nWet, normalize(uLampDir + vec3(0.0, 0.0, 1.0))), 0.0), 34.0);
        float toTop = pow(max(dot(nWet, normalize(uTopDir + vec3(0.0, 0.0, 1.0))), 0.0), 50.0);
        white += WHITE_WET * film * (uKeyCol * shade.x * toKey + 1.6 * uLampCol * lampLit * toLamp + 0.6 * uSweepCol * shade.y * toKey + uTopCol * topLit * toTop);
      }
      // (near its edge the ball is seen so obliquely that it would mirror everything: but there it is deep among the lids, and mirrors them)
      white += roomSeenByEye(seen, 0.05) * fresnel(nWet.z) * (0.95 + 0.6 * uTears) * smoothstep(0.97, 0.72, turned);
      // As it turns away it also sinks back between the lids, where less of the room's light reaches it.
      white *= 1.0 - 0.34 * smoothstep(0.62, 1.0, turned);
      // The lamp is set for the iris, which is dark. When the eye turns and brings its white round into
      // the middle of the lamp's pool, the white is far brighter than the picture can hold: it must go
      // up to white gently, keeping the round of the ball in it, and not all at once as a flat patch.
      {
        float bright = max(white.r, max(white.g, white.b));
        float over = max(bright - WHITE_HOLDS, 0.0) / (1.0 - WHITE_HOLDS);
        white *= (min(bright, WHITE_HOLDS) + (1.0 - WHITE_HOLDS) * (1.0 - exp(-over))) / max(bright, 1e-4);
      }
      // Past the edge: the pocket. The same wet skin that lines the lids, in their shadow.
      vec3 pocket = vec3(0.74, 0.40, 0.37) * (0.8 + 0.25 * tn(s * 15.0)) * lightDiffuse(normalize(vec3(-0.5 * s.x / max(abs(s.x), 0.1), 0.0, 1.0)), 0.7, shade) * 0.5;
      white = mix(white, pocket, smoothstep(0.955, 1.0, turned));
      whiteDepth -= 0.2 * IRIS_R * smoothstep(0.985, 1.2, turned);
    }

    // ---------- through the cornea ----------
    vec3 front = vec3(0.0);
    if (throughCornea > 0.0) {
      vec3 nc = normalize(hc - centre);
      vec3 nW = toHead * nc;
      float mirror = fresnel(nW.z);
      // (The cornea is not optical glass: the film of tears on it is never quite even, and what it
      // mirrors is a very little soft at the edges.)
      vec3 reflected = roomSeenByEye(reflect(lookedAlong, nW), CORNEA_BLURS);

      // bend into the eye, toward the iris
      vec3 rin = refract(rd, nc, 1.0 / IOR);
      vec3 flatAt = hc + rin * ((ZI - hc.z) / rin.z);            // where it would meet a flat iris

      // The iris is not flat. Step along the ray through its relief to find the
      // strand it actually lands on: seen at an angle, tall strands hide what
      // lies behind them, and the pits between them open and close as the eye turns.
      float thick = RELIEF * (0.8 + 0.6 * uPupil);               // a gathered iris stands thicker
      float lod = clamp(log2(uPx / 0.0009) + uIrisSoft, 0.0, 7.0);
      float sTop = (ZI + 0.5 * thick - hc.z) / rin.z;
      float sBot = (ZI - 0.5 * thick - hc.z) / rin.z;
      float sHit = sBot, sPrev = sTop, dPrev = 0.0;
      for (int i = 0; i <= 8; i++) {
        float sAt = mix(sTop, sBot, float(i) / 8.0);
        vec3 q = hc + rin * sAt;
        float d = q.z - (ZI + thick * (irisHeight(q.xy, lod) - 0.5));
        if (d < 0.0) {
          sHit = i == 0 ? sAt : mix(sPrev, sAt, dPrev / (dPrev - d));
          break;
        }
        sPrev = sAt;
        dPrev = d;
      }
      vec3 at = hc + rin * sHit;
      frontDepth = (toHead * at).z * IRIS_R;                     // the iris is seen where it lies, behind the cornea
      float ri = length(at.xy);
      float ai = atan(at.y, at.x);
      float pupilR = pupilRadius(ai);
      vec2 uv = irisUv(at.xy);
      float t = clamp(uv.y, 0.0, 1.0);
      uv.y = t;

      vec4 baked = textureLod(tFibre, uv, lod);
      vec3 albedo = baked.rgb;
      float serialShown = 0.0;
      float h = baked.a;
      // A serial number, if there is one in this iris. It is written along one strand: a cord of the
      // second layer down, out between the collarette and the root, in letters as tall as the cord is
      // wide (a twentieth of a millimetre). It is not ink: it is the strand's own colour a shade darker.
      // And it is on that strand and nothing else: where a heavier cord of the top layer lies across
      // it, the writing is under that cord and is not seen.
      if (uSerial.x > 0.5 && uSerial.x < 1.5 && uSerialOn.y > 0.0) {
        float along = (t - uSerialOn.x) / uSerialOn.y;             // 0 where the writing begins .. 1 where it ends
        // (the strand is straight from each place on its path to the next: its middle, here)
        float span = clamp(along, 0.0, 1.0) * float(SERIAL_SPANS);
        int before = min(int(span), SERIAL_SPANS - 1);
        float middle = mix(uSerialRuns[before], uSerialRuns[before + 1], span - float(before));
        float across = (fract(uv.x - middle + 0.5) - 0.5) / uSerialOn.z;     // -1 one edge of the writing .. 1 the other
        if (along > 0.0 && along < 1.0 && abs(across) < 1.0) {
          float ink = texture2D(tSerial, vec2(along, 0.5 + 0.5 * across)).r;
          // (whatever stands higher than this strand's own crest is something lying over it)
          float onIt = smoothstep(uSerialOn.w + 0.10, uSerialOn.w + 0.03, h);
          albedo *= 1.0 - ink * 0.6 * onIt;
        }
        // (for finding it, when building: the place is lit up, a good deal wider than the writing: see setSerial)
        if (uSerial.z > 0.5 && along > -0.15 && along < 1.15 && abs(across) < 5.0)
          serialShown = abs(across) < 1.0 && along > 0.0 && along < 1.0 ? 0.3 + 0.7 * texture2D(tSerial, vec2(along, 0.5 + 0.5 * across)).r : 0.22;
      }
      // closer than the baked strands can resolve, each one still has a grain of its own
      float grain = textureLod(tNoise, vec2(uv.x * 96.0, t * 2.0), max(log2(uPx / 0.00028), 0.0)).a;
      albedo *= 1.0 + 0.32 * (grain - 0.5) * smoothstep(2.5, 0.5, lod);

      // which way the strand faces here, from the heights beside it
      vec2 e = exp2(lod) / FIBRE_TEXELS;
      float hAround = textureLod(tFibre, uv + vec2(e.x, 0.0), lod).a;
      float hAlong = textureLod(tFibre, vec2(uv.x, min(t + e.y, 1.0)), lod).a;
      vec2 outward = at.xy / max(ri, 1e-4);
      vec2 slope = outward * ((hAlong - h) / (e.y * (1.0 - pupilR)));
      slope += vec2(-outward.y, outward.x) * ((hAround - h) / (e.x * TAU * max(ri, 0.1)));
      slope *= thick;
      slope /= max(1.0, length(slope) / 2.2);
      // (the iris as a whole is a shallow cone)
      vec3 nIris = normalize(vec3(-at.xy * 0.28 - slope, 1.0));
      // pits gather less of the room's stray light than crests do
      float pit = textureLod(tFibre, uv, lod + 3.5).a - h;
      vec3 light = uAmbient * 0.75 * clamp(1.0 - 1.5 * pit, 0.5, 1.15);
      irisArrived = vec3(0.0);
      // The iris's own colour hereabouts (not this strand's), and deeper: the colour of light that has been through it.
      vec3 hereabouts = textureLod(tFibre, uv, lod + 3.0).rgb;
      float tone = max(dot(hereabouts, vec3(0.3, 0.5, 0.2)), 1e-3);
      vec3 within = mix(hereabouts, hereabouts * hereabouts / tone, 0.3);       // (light that has been through more of it is deeper in colour)
      // A strand is not a wire. It is a thread of clouded jelly, and the light that a taller one
      // keeps off its neighbour is not stopped: it comes on through the strand, less of it and the
      // strand's own colour. So a shadow inside the iris is never grey: it is the iris's colour, deeper.
      irisThrough = IRIS_THROUGH * within / max(max(within.r, max(within.g, within.b)), 1e-3);
      light += lightOnIris(flatAt, at, nIris, uKeyDir * toHead, uKeyCol * shade.x, lod, thick);
      light += lightOnIris(flatAt, at, nIris, uSweepDir * toHead, uSweepCol * shade.y, lod, thick);
      light += lightOnIris(flatAt, at, nIris, EMBER_DIR * toHead, uEmberCol, lod, thick);
      // (the lamp comes in low through the side of the cornea and pools on the far side of the iris: the glow of the eye on the machine's screen)
      // (It gets in by the cornea, which stands clear of the lids and of the ball's own shade: what the
      // lower lid's shadow does to the white beside the iris, it does not do to the light inside it.)
      float lampIn = max(lampLit, 0.58);
      light += lightOnIris(flatAt, at, nIris, uLampDir * toHead, uLampCol * lampIn, lod, thick);
      // (the light overhead: it comes in through the top of the cornea, except where the upper lid's shadow lies)
      light += lightOnIris(flatAt, at, nIris, uTopDir * toHead, uTopCol * topLit, lod, thick);
      // The iris is not a net of lit threads over a hole. It is a body of soft, clouded tissue a
      // good half millimetre thick, with the strands standing on it: light goes into it, is
      // scattered about inside, and comes out again all over, its own colour and deeper, from
      // between the strands as well as from them. So under what the strands give back from their
      // surfaces there is the glow of the body itself: the iris's colour hereabouts (not this
      // strand's), lit by all the light that reaches this part of the iris, with no strand's shadow
      // in it. It is fullest in the hollows, where there is most tissue between the surface and
      // the dark backing of the iris, and it is what fills them.
      // And the light that soaks in does not stay where it went in. The iris is one body of tissue
      // in one chamber of clear water: what goes into it on the lit side is carried through it, and
      // thrown about the chamber, and some comes out on the dark side, a long way from where it
      // went in. So the side of the iris the lamp does not reach is not dead: it glows, dimly and
      // in its own colour, by the light the rest of the iris took. (irisTook: all the light that
      // got in at the cornea, wherever on the iris it fell.)
      vec3 irisTook = uKeyCol * shade.x * (0.25 + 0.75 * max(uKeyDir.z, 0.0)) + uSweepCol * shade.y * 0.5 + uEmberCol * 0.4
                    + uLampCol * lampIn * IRIS_THROWN * 0.5 + uTopCol * topLit * (0.25 + 0.75 * max(uTopDir.z, 0.0));
      vec3 soaked = uAmbient * 0.6 + IRIS_SOAKS * (irisArrived + IRIS_SPREADS * irisTook);
      vec3 iris = albedo * light * (1.0 - 0.3 * IRIS_BODY) + within * soaked * IRIS_BODY * mix(1.0, 0.45, h);
      iris = mix(iris, uColRim * (0.25 + 0.5 * dot(light + soaked, vec3(0.2))), smoothstep(0.82, 1.0, t) * 0.62);   // limbal ring
      // (the iris has some thickness, and rolls over into the pupil: its inner margin is in the shade of that roll)
      iris *= mix(1.0, 1.0 - uPupilLip.y, pow(1.0 - smoothstep(0.0, uPupilLip.x, t), 1.3));
      iris = mix(iris, vec3(0.05, 0.025, 0.012) * light, (1.0 - smoothstep(0.0, 0.05, t)) * 0.8);        // pupillary ruff
      // (an implant is lit from behind, like a sign: it shows its colour whatever light is on it, least by the pupil)
      iris += uIrisGlow * (0.6 * albedo + 0.4 * within) * smoothstep(0.02, 0.16, t);
      // beyond the iris root: the dark angle where it meets the wall of the eye
      iris *= smoothstep(1.10, 1.0, ri);
      // (lit up for finding it, it shines of itself: the part of the iris it is in may be in the dark)
      iris = mix(iris, vec3(1.0, 0.0, 0.6), serialShown);
      // the pupil: the lens behind it returns almost nothing, a faint ghost of the room at most
      float pupilMask = smoothstep(pupilR + 0.012, pupilR - 0.012, ri);
      vec3 lens = 0.012 * roomSeenByEye(reflect(lookedAlong, normalize(toHead * vec3(at.xy * 0.4, 1.0))), 0.04);
      iris = mix(iris, vec3(0.003, 0.004, 0.006) + lens, pupilMask);

      front = iris * (1.0 - mirror) * vec3(0.99, 0.985, 0.97) + reflected * mirror;
    }

    float rim = 4.0 * throughCornea * (1.0 - throughCornea);       // 1 in the middle of that band
    white *= mix(vec3(1.0), vec3(0.74, 0.79, 0.88), rim);
    col = mix(white, front, throughCornea);
    depth = mix(whiteDepth, frontDepth, throughCornea);
  }
`;

// ---------- cinematic lids, lashes and skin ----------
// Lids painted flat and shaded to look round do not hold up close. Here the skin around
// the eye is a surface with a lie of its own: the eye sits in a socket, with
// the brow and cheek standing forward of it and the nose rising beside it; the
// lid creases as real folds; and over all of it runs the fine relief of skin
// (furrows and pores, baked into tSkin). It is lit the way skin takes light:
// red travels furthest beneath the surface, so red sees a softer surface than
// blue, and an oily sheen picks out every small facet. The lids have thickness,
// with an edge turned toward the eye, and the lashes are lit as hairs and throw
// their shadows on the eye beneath them.
const SKIN_HELPERS = /* glsl */ `
// ---------- the cut of the opening between the lids ----------
// How far each lid stands off the line joining the corners, going along the eye (m: 0 where the
// opening proper begins by the nose, 1 at the outer corner), as a part of its greatest. mine: this
// eye's own variation.
// The upper lid has a shoulder on the nose's side and none on the other: it is up to three quarters
// of its height a fifth of the way along, at its highest two fifths of the way, and from there comes
// down to the outer corner in a line that is nearly straight and meets the corner at an angle. (A
// fold of skin over the inner corner takes the shoulder off; a round eye has more of one.)
float lidUpper(float m, float mine) {
  float shoulder = 0.62 - 0.20 * uRound + 0.25 * uLidCut.x;
  float p = mix(shoulder, 1.05, smoothstep(0.42, 0.95, m));
  return pow(max(sin(3.14159265 * pow(m, 0.76 + 0.12 * mine)), 0.0), p);
}
// The lower lid is an even bowl: lowest under the iris (a hair to the outer side of its middle, no
// more), and coming up to either corner alike. (It was drawn tipped, lowest under the iris's outer
// edge and nearly level by the nose, and every eye in the cast sagged toward the temple. Photographs
// of a dozen eyes, straight on, have not one that does.)
float lidLower(float m, float mine) {
  float p = mix(0.72 - 0.26 * uRound, 0.95, smoothstep(0.55, 0.97, m));
  return pow(max(sin(3.14159265 * pow(m, 1.04 + 0.10 * mine)), 0.0), p);
}
// (a trim on how deep the lower lid is cut, for building: none)
const float LOWER_DEEPER = 1.0;
// The eye as the lens has it from a little below: x how much of its depth below the corners the lower lid keeps,
// y how much longer the upper lashes are seen to be (they stand out toward the lens, and from under them more of their length shows).
// (Given by EyeRenderer, with the other things that are given. x is as it always was. y goes with the camera:
// a lash that stands out toward the lens as it climbs is seen longer from below, and shorter from above.)
// how far above the lashes the crease of a plain double lid stands, with the eye open
const float CREASE_STANDS = 0.42;
// Where the plica's free edge meets the lids, and where the caruncle sits, across the picture.
const float PLICA_EDGE = -1.43;
// How much of the shine that was on the flesh of the inner corner is left on it: it is wet, and has a few
// small lights on it; with all of it, it was glazed, and looked like a cut of fish.
const float CORNER_SHINES = 0.2;
const float CARUNCLE_X = -1.70;
// How big the caruncle is, across and up (it is never more than a third of the height of the opening it sits in).
const vec2 CARUNCLE_SIZE = vec2(0.210, 0.170);
// The tear duct's opening in the lower lid's rim: how far along the eye from the inner corner
// (just clear of the caruncle, at the fold's edge), how far down the rim from its inner edge,
// and how big the hole and the rise it sits on are.
const float DUCT_AT = 0.072;
const float DUCT_DOWN = 0.030;
const float DUCT_HOLE = 0.021;
const float DUCT_RISE = 0.046;

// The plica's free edge, across the picture, at a height in the opening (-1 at
// the lower lid .. 1 at the upper). It is a crescent with its hollow toward
// the iris: it reaches furthest toward the iris along each lid, and in the
// middle of the opening it stands well back toward the nose, so that the white
// of the ball runs on into the corner there, and the fold is only a narrow
// sickle round the caruncle.
float plicaEdge(float across) {
  return PLICA_EDGE + cornerOut - 0.085 * (1.0 - across * across);
}

uniform sampler2D tSkin;    // tiling skin relief: r height, gb slope, a slow mottling
const float SKIN_TILE = ${SKIN_TILE.toFixed(2)};
const float SKIN_TEXELS = ${SKIN_SIZE.toFixed(1)};
const float MICRO_DEPTH = 0.0042;     // how deep the fine relief runs, in the same units as the picture
// how thick a hair of the skin's down is, in the picture's units (a hundredth of a millimetre or so)
const float VELLUS_STOUT = 0.0016;
// how many of the places a hair of down might grow have one
const float VELLUS_GROWS = 0.8;
const float LASH_ROOT = 0.040;
// How long the lashes are, beside what they were first drawn. (They were first drawn a third of the
// length lashes are: an upper lash is a centimetre long, and seen from the front, curling toward the
// lens, shows as half that and more. Short, they made every eye look too big for its lashes.)
const float LASHES_LONG = 1.8;
// (and the lower ones, which were shorter still beside what they should be: two thirds of the upper's length, not a third)
const float LOWER_LASHES = 2.2;
// The lower lid's rim, the wet ledge between the eye and the lashes: how wide it is seen (a lid is two
// millimetres thick, and its rim is looked at from a little above).
const float RIM_LO = 0.078;
// How far each lid's skin rolls back toward the ball as it comes to its edge: the edge is a rounded lip, not a cut.
const float LID_LIP = 0.030;        // the lid's thickness as seen: how far in from its edge the lashes are rooted

// how far the brow's shelf stands forward over the eye, and the nose's ridge beside it, in the picture's units
// (A face is not flat. The brow's rim stands a finger's breadth in front of the eye it shelters, and the
// ridge of the nose further still.)
const float BROW_STANDS = 1.35;
const float NOSE_STANDS = 1.5;

// slope of smoothstep(a, b, x)
float dstep(float a, float b, float x) {
  float t = clamp((x - a) / (b - a), 0.0, 1.0);
  return 6.0 * t * (1.0 - t) / (b - a);
}

// The brow: the rim of bone over the eye, with the flesh of the brow on it. It is a shelf, not a
// slope. The lid runs back under it into the hollow of the socket, and then the face comes forward
// in half the height of a lid to stand over the eye: an edge, with an underside that looks down.
// That underside is what a light from above leaves in shadow and a lamp from below picks out, and
// either way it is the line that says where the eye stops and the forehead begins. It is arched:
// highest a little outside the middle of the eye, falling toward the temple, and dipping to the
// root of the nose. Returns how far it stands forward (x), and how fast that changes going right
// and going up (y, z).
// The line of the brow, along the face: how high above the middle of the eye the rim of bone over it
// is at its steepest (x), and how fast that changes going right (y). It is an arch, and a real one:
// highest over the eye, a little to the outer side of its middle, and coming down by as much as the
// eye is tall to the root of the nose on one side, and further, round the outer corner toward the
// cheekbone, on the other. (It was all but level, a rail, and stood a brow's own breadth too high.)
const float BROW_LOW = 0.62;              // where the line is at the root of the nose, and beyond
const float BROW_ARCH = 0.60;             // how far above that it stands over the eye
const vec2 BROW_RIM = vec2(0.6, 0.35);    // how far below the line the rim begins to rise, and how far above it is at its full height
vec2 browLine(float x) {
  float arch = exp(-pow((x - 0.3) / 2.0, 2.0));
  float line = BROW_LOW + BROW_ARCH * arch - 0.22 * smoothstep(1.4, 3.4, x);
  float lineRuns = -2.0 * BROW_ARCH * arch * (x - 0.3) / (2.0 * 2.0) - 0.22 * dstep(1.4, 3.4, x);
  return vec2(line, lineRuns);
}
vec3 browShelf(vec2 s) {
  vec2 lies = browLine(s.x);
  float line = lies.x, lineRuns = lies.y;
  float under = line - BROW_RIM.x, over = line + BROW_RIM.y;
  float rise = dstep(under, over, s.y);
  // (It is a brow, over an eye, and not a rail across the face: it stands most over the eye, and runs
  // out toward the root of the nose on one side and into the temple on the other.)
  float from = s.x - 0.3;
  float over2 = smoothstep(1.8, 3.6, abs(from));
  float stands = 1.0 - 0.85 * over2;
  float standsRuns = -0.85 * dstep(1.8, 3.6, abs(from)) * sign(from);
  float up = smoothstep(under, over, s.y);
  return BROW_STANDS * vec3(stands * up, stands * -rise * lineRuns + standsRuns * up, stands * rise);
}

// The nose, as much of it as stands beside an eye: its side. From the hollow by the inner corner
// the face turns and climbs, steeply, to the ridge of the nose, a thumb's breadth away and well
// forward of the eye; and over the ridge it falls away to the other side. It is not one height all
// the way up: at the level of the brow, where it runs into the forehead, it stands least, and it
// stands further the lower down the face. Returned as the brow is.
vec3 noseSide(vec2 s) {
  float tall = mix(1.22, 0.72, smoothstep(-1.7, 1.0, s.y));
  float tallRuns = -0.5 * dstep(-1.7, 1.0, s.y);
  // (Its foot is not a straight line down the face. It comes nearest the eye at the inner corner,
  // and bows away from it above, toward the brow, and below, toward the cheek.)
  float from = s.y + 0.1;
  float bow = min(0.2 * from * from, 0.8);
  float bowRuns = bow < 0.8 ? 0.4 * from : 0.0;
  float x = s.x + bow;
  float wall = 0.45 * smoothstep(X_IN - 0.10, X_IN - 0.75, x) + 1.15 * smoothstep(X_IN - 0.55, X_IN - 1.55, x) - 1.1 * smoothstep(X_IN - 2.3, X_IN - 3.2, x);
  float wallRuns = 0.45 * dstep(X_IN - 0.10, X_IN - 0.75, x) + 1.15 * dstep(X_IN - 0.55, X_IN - 1.55, x) - 1.1 * dstep(X_IN - 2.3, X_IN - 3.2, x);
  return NOSE_STANDS * vec3(tall * wall, tall * wallRuns, tallRuns * wall + tall * wallRuns * bowRuns);
}

// The lie of the face around the eye, as a slope (how fast the surface comes
// toward the camera going right, and going up). Near the lids the skin drapes
// over the eyeball. Further out: the brow above and the cheek below stand
// forward, the nose rises on the inner side, the temple falls away on the outer.
vec2 faceSlope(vec2 s) {
  vec2 q = s - vec2(0.0, -0.05);
  float drape = smoothstep(2.3, 1.1, length(q * vec2(0.72, 1.25)));
  vec2 g = -q / sqrt(max(4.0 - dot(q, q), 0.7)) * drape;
  g.y += 0.42 * dstep(-0.75, -1.9, s.y);
  g.x -= 0.25 * dstep(X_OUT + 0.1, X_OUT + 1.3, s.x);
  // the brow's shelf over the eye, and the side of the nose beside it (it climbs on to its ridge and goes over)
  g += browShelf(s).yz + noseSide(s).yz;
  // (and the forehead falls back from the brow)
  g.y -= 0.30 * dstep(1.95, 2.9, s.y);
  return g;
}

// How far the face stands toward the lens at each point, in the same units as
// the picture: the surface whose slope faceSlope gives. The scope focuses by it.
float faceDepth(vec2 s) {
  vec2 q = s - vec2(0.0, -0.05);
  float drape = smoothstep(2.3, 1.1, length(q * vec2(0.72, 1.25)));
  float z = mix(0.75, sqrt(max(2.5 - dot(q, q), 0.3)) + 0.08, drape);
  z += 0.42 * smoothstep(-0.75, -1.9, s.y) - 0.25 * smoothstep(X_OUT + 0.1, X_OUT + 1.3, s.x);
  z += browShelf(s).x + noseSide(s).x;
  z -= 0.30 * smoothstep(1.95, 2.9, s.y);
  return z;
}
// (The same, without the nose: for what stands in the way of the machine's lamp. The lamp is close,
// beside the lens and in front of the face; its light comes to the eye past the nose, not through it.)
float faceDepthByTheEye(vec2 s) {
  return faceDepth(s) - noseSide(s).x;
}

// ---------- the face round the eye, as it stands in the light ----------
// The eye is set back in the head. The brow overhangs it, the nose stands well
// out beside it, the cheek below. This is how far those stand out in front of
// the eye, drawn large and plain: not for shading the skin (faceSlope does
// that) but for the shadows they throw across it and across the eye.
float standsOut(vec2 s) {
  float nose = 2.2 * smoothstep(X_IN + 0.1, X_IN - 2.0, s.x);
  // (the brow's shelf begins low over the eye: it is its underside that keeps the window's light off the lid)
  // (along the same arch as the rim itself: see browLine)
  float rim = BROW_LOW + BROW_ARCH * exp(-(s.x - 0.3) * (s.x - 0.3) / 4.0) - 0.22 * smoothstep(1.4, 3.4, s.x);
  float brow = 0.95 * smoothstep(rim - 0.5, rim + BROW_RIM.y, s.y) * (1.0 - 0.85 * smoothstep(X_OUT - 0.3, X_OUT + 1.5, s.x));
  brow *= 1.0 - 0.85 * smoothstep(X_IN - 0.2, X_IN - 1.6, s.x);    // (the brow runs out into the root of the nose)
  float cheek = 0.45 * smoothstep(-1.1, -2.5, s.y);
  return max(nose, brow) + 0.25 * min(nose, brow) + cheek;
}

// How much of a light reaches this point of the face past the brow and the nose:
// 1 all of it. Follow the light back from the point and see whether the face
// rises into its way. The shadows are soft, and softer the further off the
// thing that throws them; and never black, for the room fills them in.
float pastTheFace(vec2 s, vec3 toLight) {
  float across = max(length(toLight.xy), 1e-3);
  vec2 along = toLight.xy / across;
  float climb = toLight.z / across;
  float from = standsOut(s);
  float blocked = 0.0;
  for (int i = 0; i < 5; i++) {
    float d = 0.3 + float(i) * (0.34 + 0.06 * float(i));     // 0.3, 0.7, 1.2, 1.9, 2.6
    blocked = max(blocked, (standsOut(s + along * d) - from - climb * d) / (0.5 * d + 0.15));
  }
  // (deep: the room fills its shadows in very little. It filled in half, and nothing on the face was ever dark.)
  return 1.0 - 0.78 * smoothstep(0.0, 1.0, blocked);
}

// How strongly the machine's lamp falls at a point of the face. Its beam is narrow and it is
// aimed at the eye: a pool of light on the eye itself, a little stronger on the side the lamp
// is on, and all but gone by the edges of the picture. That is what makes it a lamp and not
// daylight.
// how much of the lamp's light on skin comes back out of it as a glow from inside, all round where it fell
// (It was twice this, and was half the light on the skin: an even glow with no shape in it, which is what flat is.)
const float SKIN_GLOWS = 0.08;
// how much the lamp is held back on the fairest skin (see where it is used)
const float SKIN_FAIR_HELD = 0.45;
// The brightest skin, brought down to where the picture can show it: how bright skin must be before it
// is brought down at all (x), and how much of what is over that is kept, as a power (y); and how dark a
// skin is left quite alone (x), and how fair a one is brought down in full (y). (See where they are used.)
const vec2 SKIN_HOLDS = vec2(0.2, 0.5);
const vec2 SKIN_HELD_FROM = vec2(0.12, 0.3);
// The lamp's light come back up off the cheek, the lower lid and the ball: the way it comes from (from
// below, and a little in front), and how much of the lamp it is.
const vec3 LAMP_BACK_FROM = vec3(0.0, -0.862, 0.507);
const float LAMP_COMES_BACK = 0.6;
// how much of a light a lid's own fold keeps off the part of the lid in its shadow
const float LID_SELF_SHADE = 0.75;
// (how much of the lamp falls at this point of the face with nothing in its way: for telling how much has been kept off)
float lampFalls = 1.0;
const float LAMP_POOL = 1.05;                        // how wide the pool is: where it has fallen to about a third
float lampReach(vec2 s) {
  vec2 off = s - vec2(-0.1, -0.18);
  float pool = exp(-dot(off, off) / (LAMP_POOL * LAMP_POOL));
  // (and round the pool a wide, dim skirt of light: enough to find the brow over the eye and the nose beside it)
  float skirt = 0.09 * exp(-dot(off, off) / (2.5 * 2.5));
  return 0.012 + skirt + 1.5 * pool * clamp(1.0 + 0.22 * dot(off, normalize(uLampDir.xy)), 0.6, 1.45);
}

// The lamp is low, and the face round the eye is not flat: the eye bulges under its lids, and
// what lies beyond the crown of that bulge, as the lamp has it, is in its shadow. For a lamp
// below and to the nose's side that is the upper lid, above the lashes, and most of all its
// outer part. How much of the lamp is kept off a point of skin by the face nearer the lamp.
float lampHorizon(vec2 s) {
  vec2 toLamp = normalize(uLampDir.xy);
  float climbs = uLampDir.z / max(length(uLampDir.xy), 1e-3);
  float here = faceDepthByTheEye(s);
  float inWay = 0.0;
  for (int i = 1; i <= 5; i++) {
    float d = 0.12 * float(i) * (1.0 + 0.35 * float(i));       // 0.16, 0.41, 0.74, 1.15, 1.65
    // (the lamp has some size, and its shadow no sharp edge: the further off the thing that throws it, the softer)
    inWay = max(inWay, (faceDepthByTheEye(s + toLamp * d) - here - climbs * d) / (0.5 * d + 0.07));
  }
  return 1.0 - 0.93 * smoothstep(0.0, 1.0, inWay);
}

// ---------- the eyebrow ----------
const float BROW_Y = 0.36;                // how far above the line of the rim the middle of the eyebrow lies: on its crest
// Where the brow is at a point: x how far along it (0 its head, by the nose .. 1 its tail), y how far across
// (-1 its lower edge .. 1 its upper), z its half-thickness there. Each brow is its own: how high, how arched,
// how heavy. It goes up with surprise, and a frown drags its head down.
vec3 browAt(vec2 s, vec4 own) {
  float x0 = X_IN - 0.25, x1 = X_OUT + 0.45;
  float t = (s.x - x0) / (x1 - x0);
  float peak = 0.60 + 0.12 * own.x;
  float tc = clamp(t, 0.0, 1.0);
  float rise = tc < peak ? 1.0 - pow(1.0 - tc / peak, 1.8) : 1.0 - 0.85 * pow((tc - peak) / (1.0 - peak), 1.6);
  // (It grows on the rim of bone over the eye, and goes where that goes: up from the root of the nose,
  // over the eye, and down toward the temple. What is its own is how much more than the bone it arches,
  // and whether it sits a little above the crest or a little under it.)
  float yc = browLine(s.x).x + BROW_Y + 0.12 * (own.z - 0.5) + (0.04 + 0.14 * own.y) * rise + 0.5 * uTilt * (tc - 0.3);
  yc += 0.07 * uBrow - 0.07 * max(-uBrow, 0.0) * (1.0 - tc);
  float w = (0.16 + 0.10 * own.w) * (1.0 - 0.25 * uAge) * (1.0 + 1.3 * uBrowBush) * mix(1.0, mix(0.26, 0.5, uBrowBush), smoothstep(0.3, 1.0, tc)) * smoothstep(-0.02, 0.08, t) * smoothstep(1.02, 0.97, t);
  return vec3(t, (s.y - yc) / max(w, 1e-3), w);
}

// The hairs of the brow. They are short, and they lie in a set way: at the
// head, by the nose, they stand nearly upright; along the body they lie over
// toward the temple, those of the lower edge slanting up and those of the upper
// edge slanting down, so that they meet along the middle, and the brow narrows
// to its tail as they come together. Returns how much of this point a hair
// covers (x), how far along the hair it is (y, 0 root .. 1 tip), and two
// numbers of that hair's own (z, w).
vec4 browHair(vec2 s, vec4 own, float pixel) {
  vec3 at = browAt(s, own);
  vec4 best = vec4(0.0);
  if (at.x < -0.03 || at.x > 1.03 || abs(at.y) > 1.7 + 0.9 * uBrowBush || at.z < 0.004) return best;
  const float RUN = 0.34;                                     // the brow is laid in overlapping lengths, each about a hair long
  const float ROWS = 5.5;
  float upright = 1.0 - smoothstep(0.03, 0.30, at.x);
  float gather = mix(2.3, -2.7, upright);                     // how fast the hairs close on the middle line (or, at the head, climb away from the lower edge)
  float lowered = 1.8 * upright;
  float heavy = 0.55 + 0.45 * own.w - 0.25 * uAge + 0.8 * uBrowBush;   // how many of the hairs there might be are there
  for (int layer = 0; layer < 4; layer++) {
    float fl = float(layer);
    float pos = (s.x - X_IN) / RUN + fl * 0.25 + own.x;
    float run = floor(pos);
    float al = (pos - run) * RUN;                             // how far along this length
    float grow = exp(gather * (al - 0.5 * RUN));
    float psi = (at.y + lowered) * grow;                      // constant along a hair
    float row0 = floor(psi * ROWS + hash2(vec2(run, fl + 3.0)));
    for (int k = -1; k <= 1; k++) {
      float row = row0 + float(k);
      vec2 id = vec2(run * 7.0 + fl + 40.0 * own.y, row);
      float r1 = hash2(id), r2 = hash2(id + 11.1), r3 = hash2(id + 23.7);
      if (r3 > heavy) continue;
      // (a bushy brow's hairs are long, and no two of a length)
      float len = min((0.15 + 0.13 * r2) * (0.8 + 0.5 * own.z) * (1.0 + (0.3 + 0.9 * r1) * uBrowBush), RUN * 0.95);
      float start = r1 * (RUN - len);
      float u = (al - start) / len;
      if (u < 0.0 || u > 1.0) continue;
      float centre = (row + 0.5 + (r2 - 0.5) * (0.7 + 0.25 * uBrowBush) - hash2(vec2(run, fl + 3.0))) / ROWS;
      // (and a bushy brow's hairs do not keep to their line: each veers its own way as it goes, and some stand right out of it)
      centre += (r1 - 0.5) * (0.5 + 1.6 * step(0.8, r3 / max(heavy, 1e-3))) * uBrowBush * max(u, 0.0) / ROWS * 3.0;
      // it must be rooted in the brow, whose edges are ragged, not ruled
      float rootAcross = centre / exp(gather * (start - 0.5 * RUN)) - lowered;
      float rooted = smoothstep(1.0 + (0.35 + 0.8 * uBrowBush) * r1, 0.8, abs(rootAcross));
      float off = abs(psi - centre) * at.z / grow;            // how far from the hair, across it, in the picture's units
      float w = 0.0062 * (1.0 + 0.7 * uBrowBush) * (1.0 - 0.7 * u) * smoothstep(0.0, 0.1, u);
      float c = smoothstep(w + pixel, w * 0.35, off) * smoothstep(1.0, 0.8, u) * rooted;
      if (c > best.x) best = vec4(c, u, r1, r2);
    }
  }
  return best;
}

// ---------- hair off the head ----------
// A few strands that have come loose and hang down past the brow and the
// temple: none on some heads, several on others. They are nearer the lens than
// the face is. Returns how much of this point a strand covers (x), and a number
// of that strand's own (y).
vec2 strayHair(vec2 s, float pixel) {
  vec2 best = vec2(0.0);
  float loose = uLoose;
  float count = floor(max(loose - 0.35, 0.0) * 9.0);          // a third and more have none; up to five
  if (count < 1.0 || s.y < -1.9) return best;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    if (fi >= count) break;
    vec3 r = uStray[i];
    // most fall by the temple; the odd one over the outer brow
    float x0 = mix(X_OUT - 0.5, X_OUT + 2.4, r.x);
    float tip = mix(1.3, -1.5, r.y * r.y);
    float h = s.y - tip;                                      // how far above its end
    if (h < 0.0) continue;
    // a lock is a few hairs that keep company and part toward their ends; it hangs in a slow curve and turns in at the tip
    float lean = 0.5 * (r.z - 0.5);
    float cx = x0 + lean * h + 0.16 * sin(h * (0.9 + 1.1 * r.x) + 6.28 * r.y) + 0.45 * (r.z - 0.5) * exp(-h / 0.6);
    for (int k = 0; k < 3; k++) {
      float fk = float(k);
      float q = fract(r.x * 7.7 + fk * 0.37);
      float own = cx + (fk - 1.0) * (0.012 + 0.05 * exp(-h / (0.5 + q))) + 0.02 * sin(h * 2.3 + 6.28 * q);
      float cut = h - 0.35 * q;                               // each ends at its own length
      if (cut < 0.0) continue;
      float w = 0.0034 * (0.3 + 0.7 * smoothstep(0.0, 0.5, cut));
      float c = smoothstep(w + pixel, w * 0.3, abs(s.x - own)) * (0.55 + 0.45 * q);
      if (c > best.x) best = vec2(c, q);
    }
  }
  return best;
}

// ---------- spectacles ----------
// Some subjects wear them. A lens stands in front of each eye, a finger's breadth off the face, in a
// frame: and at the distance this picture is taken from, an eye fills it, so that for the most part
// the frame is out of the picture and the lens is all there is across it. Which is to say nothing,
// for the glass is clear: it is known to be there by the very little it shrinks or swells what is
// behind it, by the frame's soft shadow across the face, and by the frame itself when the picture
// is wide enough to take it in.
//   1  round wire: a thin round of gold or steel wire about each lens
//   2  horn: a heavy dark frame, mottled, polished
//   3  the cut kind: no frame at all, the lens cut with its corners off and its edge polished, hung
//      from a flat bar of dark metal that runs over both eyes with a hair of light let into it
//   4  square wire: as the round, with squarer lenses
uniform vec4 uGlasses;      // x which (0 none); y how much smaller the lens shows what is behind it (below 0: larger); z how dark the frame's shadow is on the face
uniform vec3 uGlassCol;     // the frame's own colour: the metal's, or the horn's
const vec2 LENS_AT = vec2(0.12, -0.30);     // the middle of the lens, in the picture
const float GLASS_OFF = 1.6;                // how far in front of the face it stands (twelve millimetres)

// How far a point is outside the lens's outline (below 0: within it).
float lensEdge(vec2 p) {
  vec2 q = abs(p - LENS_AT);
  if (uGlasses.x > 2.5 && uGlasses.x < 3.5) {
    const vec2 HALF = vec2(3.0, 1.8);
    return max(max(q.x - HALF.x, q.y - HALF.y), (q.x + q.y - (HALF.x + HALF.y - 0.95)) * 0.7071);
  }
  vec3 cut = uGlasses.x < 1.5 ? vec3(2.2, 2.0, 1.92) : uGlasses.x < 2.5 ? vec3(2.7, 1.9, 0.75) : vec3(2.55, 1.65, 0.55);   // half its width and height, and how round its corners
  vec2 w = q - cut.xy + cut.z;
  return length(max(w, 0.0)) + min(max(w.x, w.y), 0.0) - cut.z;
}
float barTo(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
// How far a point is outside the frame's own stuff (below 0: on it). The rim, the bridge going off
// over the nose, and the side going back to the ear.
float frameDist(vec2 p) {
  float d = lensEdge(p);
  vec2 q = p - LENS_AT;
  if (uGlasses.x > 2.5 && uGlasses.x < 3.5) {
    // (the bar: over the top of the lens and on past it both ways)
    vec2 bar = abs(q - vec2(0.5, 1.98)) - vec2(8.0, 0.21);
    // (and the two short posts the lens hangs from it by)
    vec2 post = abs(vec2(abs(q.x) - 1.7, q.y - 1.68)) - vec2(0.07, 0.13);
    return min(length(max(bar, 0.0)) + min(max(bar.x, bar.y), 0.0), length(max(post, 0.0)) + min(max(post.x, post.y), 0.0)) - 0.03;
  }
  if (uGlasses.x > 1.5 && uGlasses.x < 2.5) {
    float rim = max(-d, d - 0.50);
    vec2 bridge = abs(q - vec2(-4.6, 1.05)) - vec2(1.7, 0.30);
    vec2 side = abs(q - vec2(6.0, 1.15)) - vec2(3.0, 0.27);
    return min(rim, min(length(max(bridge, 0.0)) + min(max(bridge.x, bridge.y), 0.0), length(max(side, 0.0)) + min(max(side.x, side.y), 0.0)) - 0.04);
  }
  vec2 lens = uGlasses.x < 1.5 ? vec2(2.2, 2.0) : vec2(2.55, 1.65);
  float rim = abs(d) - 0.065;
  // (the bridge is a wire arched over the nose; the side leaves from the lens's outer edge, a little above the middle)
  float arch = barTo(vec2(q.x + lens.x + 1.5, q.y - 0.75 - 0.35 * (1.0 - pow((q.x + lens.x + 1.5) / 1.5, 2.0))), vec2(-1.5, 0.0), vec2(1.5, 0.0)) - 0.06;
  float side = barTo(q, vec2(lens.x, 0.55), vec2(lens.x + 6.0, 0.85)) - 0.07;
  // (and the pad that rests on the nose, on its own small wire)
  float pad = min(barTo(q, vec2(-lens.x + 0.02, -0.2), vec2(-lens.x - 0.45, -0.75)) - 0.035, length((q - vec2(-lens.x - 0.55, -1.0)) / vec2(0.16, 0.34)) * 0.16 - 0.16);
  return min(min(rim, arch), min(side, pad));
}

// ---------- the lids' shadows on the eyeball ----------
// A lid is a thick thing: two millimetres of it stand up from the ball all along its edge, the upper
// more than the lower. Whatever light comes at the eye from beyond a lid has that edge in its way, and
// the lid's shadow lies on the ball on the far side of it: the lower lid's thrown up the eye by a lamp
// that is below it, the upper lid's thrown down by a window or a lamp above. It is a shadow with a
// shape. It follows the lid's own curve, set over the way the light is going; it is shorter where the
// ball swells toward the light (over the cornea, most of all) and longer where the ball falls away;
// and it is sharp where it starts, at the lid, and soft at its far edge.
// how much of a light a lid's shadow takes off the eye, in the thick of it (the rest comes round, and through the lid)
const float LID_SHADOW_DEEP = 0.82;
// How dark the eye is close in under a lid, from every light at once: under the upper lid how much (x)
// and how far down the eye it runs before it has fallen to about a third (y); over the lower, the same (z, w).
const vec4 LIDS_CLOSE = vec4(0.7, 0.14, 0.3, 0.05);
const vec2 LID_STANDS = vec2(0.24, 0.17);     // how far the upper lid's edge stands up from the ball, and the lower's
const float LID_REACH = 0.9;                  // further than this across the eye, a lid's shadow has run out
// how far toward the lens the eye's surface stands at a point: the ball, and the cornea on it
float eyeStands(vec2 p) {
  float ball = RG * IRIS_R;
  vec2 on = (p - uGaze) / IRIS_R;
  return sqrt(max(ball * ball - dot(p, p), 0.04)) + 0.17 * exp(-dot(on, on) / 0.62);
}
// How much of one light a lid keeps off the eye at s (0 none .. 1 all of it). dUp, dLo: how far
// below the upper lid's edge and above the lower's this point is; upRuns, loRuns: how steeply each
// edge climbs across the picture hereabouts.
float lidCasts(vec2 s, vec3 toLight, float dUp, float dLo, float upRuns, float loRuns) {
  float across = max(length(toLight.xy), 1e-3);
  vec2 dir = toLight.xy / across;
  float climbs = toLight.z / across;            // how fast the way to the light rises off the eye
  float here = eyeStands(s);
  // (the way to the light, followed across the eye until it comes to a lid's edge)
  float toUp = max(dUp, 0.0) / max(dir.y - upRuns * dir.x, 0.06);
  float toLo = max(dLo, 0.0) / max(loRuns * dir.x - dir.y, 0.06);
  float overUp = LID_STANDS.x + eyeStands(s + dir * toUp) - here - climbs * toUp;
  float overLo = LID_STANDS.y + eyeStands(s + dir * toLo) - here - climbs * toLo;
  // (none of these lights is a point: the shadow's edge is soft from the first, and softer the further it has come)
  float byUp = smoothstep(-0.35, 1.0, overUp / (0.55 * toUp + 0.05)) * smoothstep(LID_REACH, 0.35 * LID_REACH, toUp);
  float byLo = smoothstep(-0.35, 1.0, overLo / (0.55 * toLo + 0.05)) * smoothstep(LID_REACH, 0.35 * LID_REACH, toLo);
  // (a light from above has the upper lid in its way, one from below the lower; one from the side, neither)
  return byUp * smoothstep(0.05, 0.3, dir.y) + byLo * smoothstep(-0.05, -0.3, dir.y);
}

// The soft parts in the inner corner, which are no part of the eyeball: they
// lie in front of it, in the pocket between the ball and the nose. p is a
// point in the picture; mid and gapH are the middle and the height of the
// opening between the lids there. Returns how far toward the lens the surface
// stands (x), and how much of it at that point is the caruncle (y, 0 none .. 1
// its crown).
//
// From the iris toward the nose: the plica, a fold of the eye's own skin. Its
// free edge lies on the ball, as a crescent hollowed toward the iris
// (plicaEdge); from there the fold runs back toward the
// corner as a sheet, sloping away far more gently than the ball beneath it
// does, so that the ball drops out from under it. On that sheet, in the angle
// of the lids and beyond the ball's edge altogether, sits the caruncle: a
// rounded mound.
vec2 cornerTissue(vec2 p, float mid, float gapH) {
  float ball = RG * IRIS_R;
  float across = clamp((p.y - mid) / (0.5 * gapH), -1.0, 1.0);
  float edge = plicaEdge(across);
  float lift = sqrt(max(ball * ball - edge * edge - p.y * p.y, 0.04));     // the ball's surface, where the edge lies on it
  float run = max(edge - p.x, 0.0);                                         // how far along the fold from its edge
  // a rounded lip at the edge, then the sheet
  float sheet = lift + 0.03 * smoothstep(0.0, 0.05, run) - 0.55 * run;
  vec2 seat = vec2(CARUNCLE_X + cornerOut, mid - 0.04 * gapH);
  vec2 q = (p - seat) / (uFlesh.x * vec2(CARUNCLE_SIZE.x, min(CARUNCLE_SIZE.y, 0.44 * gapH)));
  // It is not a round bead. It fills the angle of the lids: blunt and full on the side toward the
  // eye, where it stands against the fold, and drawn out to a point into the corner, like a drop
  // lying on its side. And it is a cluster of small glands, so it is lobed, not smooth.
  q.x *= q.x < 0.0 ? 0.72 : 1.0;
  q.y /= mix(0.5, 1.0, smoothstep(-1.0, 0.25, q.x));
  float lobes = 0.80 + 0.30 * tn(p * 13.0 + 3.0 * uSeed) + 0.14 * tn(p * 31.0 + 7.0 * uSeed);
  float dome = pow(max(1.0 - dot(q, q), 0.0), 1.1) * lobes;
  float base = lift + 0.03 - 0.55 * max(edge - CARUNCLE_X, 0.0) - 0.015;   // it is bedded a little way into the sheet
  float mound = base + 0.085 * dome;
  // (the two run into each other round the mound's foot, with no crease)
  float k = 0.035;
  float h = max(k - abs(sheet - mound), 0.0) / k;
  float z = max(sheet, mound) + h * h * k * 0.25;
  return vec2(z, dome > 0.0 && mound > sheet - k ? smoothstep(0.0, 0.5, dome) : 0.0);
}

// One light falling on skin. soft is the surface without its fine relief.
// What is under the eye, besides skin (look.ts): x dark circles, y bags, z creases; each 0 none .. 1 a great deal.
uniform vec3 uUnder;

// How the skin under the eye lies, at a point so far below the lid's edge (q) and so far across
// (x): how far it stands forward of the face. Everybody has the lid's small swell under the lashes
// and the hollow under that, which deepens with age. Some have more. A bag: the lid's fat let
// forward, a soft pouch that hangs from under the lashes and ends in a fold where it meets the
// cheek, fullest under the middle of the eye and toward the nose. And creases: not the fine grain
// of the skin but lines cut into it, three or four of them, following the lid round and breaking
// here and there, as skin has that has folded the same way for fifty years.
// (How far these stand: the bag's fullness, the depth of the fold at its foot, and the depth of a crease.
// They are surfaces, with a lit side and a side in shadow, and not marks on the skin.)
const vec3 UNDER_STANDS = vec3(0.075, 0.030, 0.0125);
float underLies(float q, float x) {
  float x2 = x * x;
  // (and the lid is a full one: it stands out in a roll close under its own edge)
  float lies = (0.010 + 0.016 * uSquint) * exp(-pow((q - 0.17) / 0.10, 2.0)) + uLidRoll.x * exp(-pow((q - uLidRoll.y) / uLidRoll.z, 2.0));
  lies -= (0.004 + 0.050 * uAge) * exp(-pow((q - 0.74 + 0.08 * x2) / 0.12, 2.0));
  float span = exp(-pow((x + 0.15) / 1.2, 2.0));
  // (A bag hangs like a hammock from the two corners: deepest under the middle of the eye, and coming\n  // up to the lid toward either end. Drawn the other way, further from the lid the further out, it is\n  // a ring round the eye, which nobody has.)\n  // (And it is not a welt three millimetres deep under the lashes, which is a second lid: a bag is the
  // best part of a centimetre from the lid to its foot.)
  float foot = 0.80 - 0.09 * x2;                                  // where the bag ends, on the cheek
  lies += uUnder.y * span * UNDER_STANDS.x * exp(-pow((q - 0.45) / 0.21, 2.0)) * smoothstep(foot + 0.03, foot - 0.10, q);
  lies -= uUnder.y * span * UNDER_STANDS.y * exp(-pow((q - foot) / 0.045, 2.0));
  return lies;
}
// (The creases, apart: they are too fine to throw a shadow worth following, and are left out of that.)
float underCreases(float q, float x) {
  float x2 = x * x;
  float cut = 0.0;
  for (int i = 0; i < 4; i++) {
    float k = float(i);
    // (They are not rules drawn close under the lashes, which read as a second edge to the lid: the first
    // is a millimetre down, and they are spread over the three or four millimetres below that.)
    float at = 0.115 + 0.074 * k - (0.006 + 0.009 * k) * x2 + 0.006 * sin(x * (2.3 + k) + 1.7 * k + uSeed);
    float runs = smoothstep(0.38, 0.72, tn0(vec2(x * 1.1 + 4.0 * k, 3.0 * k) + uSeed)) * smoothstep(1.95, 1.3, abs(x));
    cut += (UNDER_STANDS.z - 0.0018 * k) * runs * exp(-pow((q - at) / 0.011, 2.0));
  }
  return -uUnder.z * cut;
}

// Light on skin goes into it, and travels under it before it comes out: red furthest, then green,
// blue hardly at all. How much that shows depends on how the skin is bent. Where it is nearly flat
// (a cheek) the light that comes out is the light that went in beside it, and the skin is lit as
// any surface is: it goes dark where it turns from the light, at a line. Where it is bent tightly
// (the edge of a lid, a crease, the fold at the corner) light that went in on the lit side comes
// out on the dark one: the line is spread into a band, and the band is red, then orange, before
// it is lit skin. So the same lamp draws every curve about the eye differently, by how tight it is.
//   SKIN_SCATTERS   how far each colour travels under the skin, in the picture's units (a third of
//                   one is two and a half millimetres)
//   SKIN_BENDS_MOST the tightest bend that is reckoned with, as so many to the unit; SKIN_BENDS_FULL the
//                   tightness past which no more light is carried round
//   scatter         how far round the bend each colour is carried here (set by skinLit, from the bend)
const vec3 SKIN_SCATTERS = vec3(0.42, 0.15, 0.065);
const float SKIN_BENDS_MOST = 8.0;
const float SKIN_BENDS_FULL = 2.4;
const float SKIN_BEND_OVER = 0.14;
const vec3 SKIN_SCATTERS_LEAST = vec3(0.08, 0.035, 0.02);
vec3 skinDiffuse(vec3 nSoft, vec3 n, vec3 toLight, vec3 lightCol, vec3 scatter) {
  vec3 facing = mix(vec3(dot(n, toLight)), vec3(dot(nSoft, toLight)), vec3(0.62, 0.42, 0.30));
  vec3 comes = clamp((facing + scatter) / (1.0 + scatter), 0.0, 1.0);
  // (what is carried round into the dark is taken from the lit side: the light is spread, not added to)
  return lightCol * pow(comes, 1.0 + scatter);
}
// Light through skin, where it is thin enough to be shone through: a lid, and most of all a lid's
// edge. SKIN_THICK: how thick ordinary skin is taken to be over what is behind it, and a lid at its
// thinnest, in millimetres. SKIN_STOPS: how much of each colour a millimetre of it stops.
// SKIN_THROUGH: how much of the lamp gets round behind it to come through.
const vec2 SKIN_THICK = vec2(3.0, 0.5);
const vec3 SKIN_STOPS = vec3(0.45, 1.5, 2.4);
const float SKIN_THROUGH = 0.30;
// How much the hollows about the eye lose of the light that comes from all round, and the swells gain.
const float SKIN_FORM = 0.09;
// (set by whoever draws a lid's wet edge, which is the thinnest skin there is: 1 there)
float skinRim = 0.0;

// The sheen on skin: a broad one from the surface as a whole, a tighter one from its oil.
float skinSheen(vec3 n, vec3 toLight) {
  vec3 h = normalize(toLight + VIEW);
  float nh = max(dot(n, h), 0.0);
  float f = 0.028 + 0.972 * pow(1.0 - max(dot(h, VIEW), 0.0), 5.0);
  return f * (1.05 * pow(nh, 12.0) + 2.5 * pow(nh, 48.0)) * max(dot(n, toLight), 0.0);
}

// Skin at a point.
//   fold      slope of the folds and wrinkles here, over and above the lie of the face
//   grain     where on the skin this is (xy), and how its fine relief is stretched (zw): on a lid it runs along
//             the lid. Everything that marks the skin (relief, blotches, moles, veins) is placed by this, so
//             that it travels with the skin when a lid moves.
//   thin      0 ordinary skin .. 1 the thin skin of a lid, which shows the blood and the veins beneath
// The down on the skin. A lid is not bare: like all the skin of the face it carries a fine, short,
// colourless hair, a tenth the thickness of a lash and a millimetre long at most, lying flat and all
// going much one way. It is all but invisible square on. A light that rakes the skin picks each one
// out as a thread of brightness, and that is most of what makes skin under a low lamp look like skin
// and not like a painted surface. at: the place on the skin; px: how much of it a pixel takes in.
// Returns how much of this point is hair (x), and that hair's own number (y).
// (One sowing of it: one hair to a square of a lattice, rooted anywhere in its square, some squares bare.
// turned: how far this lattice is turned from the face's own up and down, so that its hairs can be
// laid the way the others lie. lie: the way the hair lies hereabouts.)
vec2 vellusSown(vec2 at, float px, float cell, float sown, float turned, float lie) {
  vec2 g = at / cell;
  vec2 first = floor(g - 0.5);
  vec2 found = vec2(0.0);
  for (int j = 0; j < 2; j++) {
    for (int i = 0; i < 2; i++) {
      vec2 id = first + vec2(float(i), float(j));
      float own = hash2(id + 3.7 + sown);
      float other = hash2(id * 1.7 + 11.3 + sown);
      if (hash2(id * 2.3 + 5.9 + sown) > VELLUS_GROWS) continue;     // (a bare patch)
      vec2 root = (id + vec2(own, other)) * cell;
      // (they lie down and outward, each a little off the common way)
      float way = lie + 1.1 * (hash2(id + 9.1 + sown) - 0.5) - turned;
      // (never longer than half its square, so that the squares searched are all that can hold it)
      vec2 end = root + vec2(cos(way), sin(way)) * min(0.0225 + 0.0412 * other, 0.5 * cell);
      vec2 pa = at - root, ba = end - root;
      float along = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
      float off = length(pa - ba * along);
      float stout = VELLUS_STOUT * (1.0 - 0.75 * along);            // it fines away to nothing
      // (finer than a pixel, it is a part of that pixel and no more)
      float seen = smoothstep(stout + 0.75 * px, stout, off) * min(1.0, 2.0 * stout / max(px, 1e-5));
      if (seen > found.x) found = vec2(seen, own);
    }
  }
  return found;
}
// Down does not grow in rows. Sown one hair to a square of one lattice, each kept to the middle of
// its square and all lying one way, it showed the lattice: ranks and files of hairs, like a planted
// field seen from the air. So it is sown three times over, on three lattices of different mesh
// turned different ways, each hair rooted anywhere in its square and some squares left bare; the
// ground is pulled a little out of true first; and the way the hair lies wanders from one part of
// the face to the next, as it does on a face.
vec2 vellus(vec2 at, float px) {
  float lie = -1.15 + 0.5 * tn(at * 1.3) + 1.5 * (tn(at * 0.47 + 7.0) - 0.5);
  vec2 bent = at + 0.05 * vec2(tn(at * 2.3 + 5.0), tn(at * 2.3 + 31.0)) + 0.016 * vec2(tn(at * 7.1 + 2.0), tn(at * 7.1 + 19.0));
  vec2 found = vellusSown(bent, px, 0.128, 0.0, 0.0, lie);
  // (turned 37 degrees, and 71)
  vec2 next = vellusSown(mat2(0.7986, -0.6018, 0.6018, 0.7986) * bent + 3.1, px, 0.117, 40.0, 0.6458, lie);
  if (next.x > found.x) found = next;
  next = vellusSown(mat2(0.3256, -0.9455, 0.9455, 0.3256) * bent + 7.7, px, 0.139, 80.0, 1.2392, lie);
  if (next.x > found.x) found = next;
  return found;
}

vec3 skinLit(vec2 s, vec2 fold, vec4 grain, float redness, float occlusion, float gloss, float thin, vec2 shade, vec4 tint) {
  // Two copies of the relief at different sizes and angles, traded off slowly
  // across the face, so that the pattern is never seen to repeat.
  float lodRaw = log2(uPx * IRIS_R * max(grain.z, grain.w) * SKIN_TEXELS / SKIN_TILE);
  float lod = max(lodRaw, 0.0);
  vec2 at = grain.xy * grain.zw;
  mat2 turn = mat2(0.8, -0.6, 0.6, 0.8);
  vec4 g1 = textureLod(tSkin, at / SKIN_TILE, lod);
  vec4 g2 = textureLod(tSkin, turn * at / (0.71 * SKIN_TILE) + 0.37, lod + 0.5);
  g2.gb = (g2.gb * turn) / 0.71;
  vec4 g = mix(g1, g2, smoothstep(0.3, 0.7, tn(grain.xy * 1.3 + 7.0)));
  // Closer in than that relief can follow, a finer copy of it carries on beneath: skin does not
  // go smooth when it is looked at closely, it goes on having grain.
  const float FINER = 0.27;
  mat2 turn2 = mat2(0.6, 0.8, -0.8, 0.6);
  vec4 g3 = textureLod(tSkin, turn2 * at / (FINER * SKIN_TILE) + 0.61, max(lodRaw - log2(FINER), 0.0));
  g3.gb = (g3.gb * turn2) / FINER;
  g.gb += 0.30 * g3.gb;
  g.r += 0.35 * (g3.r - 0.5);
  // And further off than it can be made out, a broader copy stands in for what is seen of skin
  // at arm's length: the wider furrows that net it, and the pores that are plain to the eye.
  const float BROADER = 2.6;
  mat2 turn3 = mat2(0.96, 0.28, -0.28, 0.96);
  vec4 g4 = textureLod(tSkin, turn3 * at / (BROADER * SKIN_TILE) + 0.19, max(lodRaw - log2(BROADER), 0.0));
  g4.gb = (g4.gb * turn3) / BROADER;
  g.gb += 1.6 * g4.gb;
  g.r += 0.55 * (g4.r - 0.5);
  // the skin of the nose is coarser, and its pores wider
  float coarse = uSkinForm.x * (1.0 + 0.7 * smoothstep(X_IN - 0.5, X_IN - 1.7, s.x));
  vec2 micro = g.gb * grain.zw * (MICRO_DEPTH / SKIN_TILE) * (0.75 + 0.9 * uAge) * coarse;   // skin coarsens with age, and some is coarser anyway

  vec2 faceLies = faceSlope(s);
  vec2 lie = faceLies + fold;
  vec3 nSoft = normalize(vec3(-lie, 1.0));
  vec3 n = normalize(vec3(-(lie + micro), 1.0));

  // colour: blood near the surface, uneven pigment, the odd mole
  float mottle = g.a;
  vec3 flushed = uSkin * vec3(0.96, 0.66, 0.68) + vec3(0.03, 0.0, 0.0);
  vec3 base = mix(uSkin, flushed, clamp(redness + 0.30 * (mottle - 0.5), 0.0, 1.0));
  base *= 0.90 + 0.20 * tn(grain.xy * 3.1 + 21.0);
  // and, finer than the blotches, the blood in it is never spread quite evenly
  base *= 1.0 + vec3(0.11, -0.03, -0.07) * (g3.a - 0.5) * 1.3;
  vec2 cell = floor(grain.xy * 3.0 + uSeed), within = fract(grain.xy * 3.0 + uSeed);
  float r1 = hash2(cell), r2 = hash2(cell + 3.1);
  // (how many is the subject's own: from next to none to a good scattering)
  float mole = step(1.0 - 0.012 - 0.05 * uSkinForm.w, r1) * smoothstep(0.07 + 0.08 * r2, 0.03 + 0.06 * r2, length(within - 0.25 - 0.5 * vec2(r2, hash2(cell + 7.7))));
  base = mix(base, base * vec3(0.46, 0.33, 0.27), 0.85 * mole);
  // freckles: much smaller, much paler, and in drifts
  vec2 fcell = floor(grain.xy * 14.0 + uSeed * 1.7), fin = fract(grain.xy * 14.0 + uSeed * 1.7);
  float f1 = hash2(fcell + 11.3), f2 = hash2(fcell + 5.9);
  float drift = smoothstep(0.35, 0.75, tn(grain.xy * 1.1 + 13.0 + uSeed));
  float freckle = step(1.0 - 0.55 * uSkinForm.w * drift, f1) * smoothstep(0.26, 0.10, length(fin - 0.3 - 0.4 * vec2(f2, hash2(fcell + 2.2))));
  base = mix(base, base * vec3(0.74, 0.58, 0.48), 0.55 * freckle * (0.5 + 0.5 * f2));
  // under thin skin the veins show, faintly blue
  float vein = texture2D(tSclera, grain.xy * 0.21 + vec2(0.31, 0.17) + 0.013 * uSeed).r;
  base = mix(base, base * vec3(0.80, 0.86, 1.02), 0.45 * thin * smoothstep(0.90, 0.985, vein) * (1.0 + 0.6 * uPulse));   // and they throb
  base += vec3(0.14, 0.02, 0.015) * uBlush;
  base = mix(base, tint.rgb, tint.a * 0.88);                     // make-up sits on top of the skin
  base *= 1.0 - clamp(0.165 - 0.30 * g.r, -0.06, 0.22) * coarse;  // furrows and pores hold less light, the more so the coarser the skin
  base *= 1.0 - 0.07 * uSweat;                                   // damp skin is a shade darker

  // How the skin is bent here: how tightly (whichever way), and whether into a hollow or over a swell.
  float pxSkin = uPx * IRIS_R;
  // (The face's own lie is taken over a little distance, not at the point: it is made of parts
  // joined smoothly but not perfectly, and reckoned at a point its bend jumps at each join, which
  // showed as rings round the eye. The folds on it are fine things, and are taken at the point.)
  vec2 lieAcross = (faceSlope(s + vec2(SKIN_BEND_OVER, 0.0)) - faceLies) / SKIN_BEND_OVER + dFdx(fold) / pxSkin;
  vec2 lieUp = (faceSlope(s + vec2(0.0, SKIN_BEND_OVER)) - faceLies) / SKIN_BEND_OVER + dFdy(fold) / pxSkin;
  float bends = min(length(vec4(lieAcross, lieUp)), SKIN_BENDS_MOST);
  float hollow = clamp(lieAcross.x + lieUp.y, -SKIN_BENDS_MOST, SKIN_BENDS_MOST);
  // (thin skin has less in it to stop the light, and carries it further)
  // (past a certain tightness a bend carries no more: but each colour still its own distance, so that the band stays red)
  vec3 scatter = SKIN_SCATTERS * min(bends, SKIN_BENDS_FULL) + SKIN_SCATTERS_LEAST + thin * vec3(0.12, 0.04, 0.02);
  // (a hollow sees less of the room than a swell does, and less of the lit skin round it)
  float form = clamp(1.0 - SKIN_FORM * hollow, 0.45, 1.4);

  vec3 light = uAmbient * (0.7 + 0.3 * nSoft.y) * (0.8 + 0.4 * g.r) * form;
  light += skinDiffuse(nSoft, n, uKeyDir, uKeyCol * shade.x, scatter);
  light += skinDiffuse(nSoft, n, uSweepDir, uSweepCol * shade.y, scatter);
  light += skinDiffuse(nSoft, n, EMBER_DIR, uEmberCol, scatter);
  light += skinDiffuse(nSoft, n, uTopDir, uTopCol * topLit, scatter);
  // The lamp's light on skin does not stop at the edge of a shadow. It goes on under the skin
  // and comes out a little way inside the shadow, red most of all, for red travels furthest
  // through flesh: so a shadow on skin has no hard grey edge. Its edge is soft, and it is warm,
  // going from the lit skin through orange and red to the dark. (kept: how much of the lamp's
  // light here the things in its way have left; each colour is kept back less the further it
  // travels under the skin.)
  float kept = clamp(lampLit / max(lampFalls, 1e-4), 0.0, 1.0);
  vec3 keptEach = pow(vec3(kept), vec3(0.40, 0.72, 0.95));
  // (Fair skin gives back two or three times what dark skin does, and under a lamp set for an
  // iris it was all one pale blaze: so the fairer the skin, the more the lamp is held back on it,
  // and its lit side and its shaded side can be told apart.)
  float fair = 1.0 - SKIN_FAIR_HELD * smoothstep(0.2, 0.58, dot(uSkin, vec3(0.3, 0.5, 0.2)));
  vec3 lampHere = uLampCol * fair * lampFalls * keptEach;
  light += skinDiffuse(nSoft, n, uLampDir, lampHere, scatter);
  // And the lamp's light comes back up off what it falls on. The cheek, the lower lid and the ball
  // itself are lit from below and from close to, and they throw a soft warm light back up on to
  // the skin over the eye, where the lamp itself cannot get (the ball is in its way: lampHorizon).
  // It has no shadow in it, for it comes from all of that at once. Without it the upper lid and
  // the brow were a black hole over a lit eye, and nothing said the eye had a lid over it at all.
  light += skinDiffuse(nSoft, n, LAMP_BACK_FROM, uLampCol * fair * LAMP_COMES_BACK * vec3(1.0, 0.72, 0.55) * pow(clamp(lampFalls / 1.5, 0.0, 1.0), 0.42), scatter);
  // (and a hollow is a little shaded from the lights themselves, by its own sides: less than from the room, but it is)
  light *= mix(1.0, form, 0.45);
  // blood under the skin warms the light where it thins toward shadow
  float lum = dot(light, vec3(0.3, 0.5, 0.2));
  vec3 lit = base * light * mix(vec3(1.0, 0.82 - 0.05 * thin, 0.76 - 0.05 * thin), vec3(1.0), smoothstep(0.1, 0.7, lum));

  vec3 sheen = uKeyCol * shade.x * skinSheen(n, uKeyDir) + uSweepCol * shade.y * skinSheen(n, uSweepDir);
  sheen += uEmberCol * skinSheen(n, EMBER_DIR);
  sheen += uLampCol * lampLit * skinSheen(n, uLampDir);
  sheen += uTopCol * topLit * skinSheen(n, uTopDir);
  sheen += uAmbient * 0.30 * pow(1.0 - n.z, 3.0);                // the room, glancing off
  // Scattering beneath the skin, for the lamp, which is close and low and shows it plainly.
  // Light that goes into skin travels under it before it comes out, and comes out red, having
  // been through blood. So where the skin turns away from the lamp it does not go dark at a
  // line: it glows red along that line, as a hand does held up to a torch. And where the skin
  // is thin (a lid, a lid's edge) the lamp shines a little way through it from behind.
  float toLamp = dot(nSoft, uLampDir);
  // (Where the skin turns away more than skin lying flat to the lens does, that is. The lamp is
  // so low that flat skin is itself all but edge-on to it, and if that counted as turning away
  // the whole face would glow.)
  float flatTo = exp(-uLampDir.z * uLampDir.z / 0.10);
  vec3 under = vec3(0.30, 0.085, 0.04) * max(exp(-toLamp * toLamp / 0.10) - 0.8 * flatTo, 0.0) / max(1.0 - 0.8 * flatTo, 0.2);
  // (it is the lamp's own light that comes out again: where the lamp is kept off, so is this)
  lit += mix(base, vec3(0.9, 0.55, 0.45), 0.35) * lampHere * under * (0.35 + 0.5 * g.a);
  // And through it. A lid is a millimetre of skin with the lamp's light on the far side of it as
  // well as this one: on the ball beneath, on the wet edge, in the air under the lashes. What gets
  // through comes out the colour of the blood it passed, and the thinner the skin the more of it and
  // the less red: a lid glows deep red, its edge orange. It is not this side's light, so what
  // shadows this side (the lashes, the lid's own fold) does not put it out, or not by much.
  float shoneThrough = max(thin, skinRim);
  vec3 through = shoneThrough * exp(-mix(SKIN_THICK.x, SKIN_THICK.y, shoneThrough) * SKIN_STOPS);
  lit += mix(base, vec3(0.95, 0.30, 0.20), 0.6) * uLampCol * lampFalls * through * SKIN_THROUGH * fair
       * clamp(0.75 - toLamp, 0.0, 1.0) * mix(1.0, kept, 0.4) * (0.7 + 0.6 * g.a);
  // And skin is lit from inside itself. Some of the light that goes into it wanders a long way
  // before it comes out, and comes out everywhere round where it went in, deep in colour and with
  // no shadow in it at all: the dim, even, ruddy glow a lit face has beyond the edge of the light
  // and inside its own shadows, which is why flesh under a lamp never looks like painted plaster.
  // (And lit skin lights the skin beside it, which comes to the same.)
  vec3 deep = base * mix(vec3(1.0), vec3(1.08, 0.62, 0.48), 0.55) * form;
  float round = pow(clamp(lampFalls / 1.5, 0.0, 1.0), 0.42);             // the lamp's pool, spread much wider
  lit += deep * uLampCol * SKIN_GLOWS * round * (0.45 + 0.55 * pow(kept, 0.3)) * (0.8 + 0.4 * g.a) * fair;
  // The lamp is set for the iris, which is dark, and skin that faces it squarely is far brighter than
  // the picture can hold: a shut lid, which lies over the ball and is turned to the lamp as the ball
  // is, came out one pale blaze from the lashes to the crease, with no round in it and no grain. So
  // the brightest skin is brought down, and brought down in proportion (above SKIN_HOLDS.x, twice as
  // bright in comes out about half as much brighter again): its lit side is still its lit side, and
  // the fall from that to its shaded side is all kept, lower down where the picture can show it.
  // Dark skin never gets that bright and is left as it is; the shine on skin, which is added after
  // this, is not held back at all, for a shine is meant to be the brightest thing there.
  {
    float bright = max(lit.r, max(lit.g, lit.b));
    float holds = mix(1.0, SKIN_HOLDS.y, smoothstep(SKIN_HELD_FROM.x, SKIN_HELD_FROM.y, dot(uSkin, vec3(0.3, 0.5, 0.2))));
    if (bright > SKIN_HOLDS.x) lit *= pow(SKIN_HOLDS.x / bright, 1.0 - holds);
  }
  // sweat lies as a film over the skin, and beads where the pores are
  float damp = uSweat * (1.3 + 2.2 * smoothstep(0.42, 0.2, g.r));
  lit += sheen * gloss * uSkinForm.y * (0.45 + 1.1 * g.r) * (1.0 + 1.2 * tint.a) * (1.0 + damp);
  // the down: each hair a thread of light where a light rakes it, and nearly nothing where none does
  vec2 down = vellus(grain.xy, uPx * IRIS_R);
  if (down.x > 0.0) {
    float rakes = 1.0 - 0.7 * abs(n.z * uLampDir.z);
    vec3 caught = 0.09 * lampHere * rakes + 0.05 * uKeyCol * shade.x + 0.04 * uTopCol * topLit + 0.03 * uAmbient;
    lit += down.x * (0.5 + 0.8 * down.y) * caught * vec3(1.0, 0.94, 0.86) * (1.0 - 0.6 * tint.a);
  }
  return lit * occlusion;
}

// The lines that fan out from the outer corner of the eye: barely there in the
// young, cut deep with age, and deeper for a moment in a flinch. Returns how
// deep the groove is at this point, 0..1.
float crowsFeet(vec2 s) {
  vec2 d = s - vec2(X_OUT - 0.06, 0.05 + 0.5 * uTilt);
  float r = length(d);
  float line = 1.0 - abs(2.0 * tn(vec2(atan(d.y, d.x) * 3.2 + uSeed, r * 0.5 + 3.0)) - 1.0);
  return smoothstep(0.80, 1.0, line) * smoothstep(0.10, 0.32, r) * smoothstep(1.5, 0.6, r) * smoothstep(-0.12, 0.25, d.x);
}

// One row of lashes, as lashRow, but also saying where on the lash this point
// is, so that it can be lit as a hair: x how much of the pixel it covers, y how
// far along it (0 root .. 1 tip), z how far across (-1 .. 1). A lash comes
// toward the lens as it grows, so its tip is a little out of focus.
// Returns how much of this point a lash covers (x), how far along the lash it is (y), where
// across its width (z), and that lash's own tone (w, 0..1): no two hairs are quite one colour.
// (and which lash of the row that was, counted along it: left in lashWhich)
// How far a lash has leaned away from the middle by the time it has gone so far from its root: curled, a
// steady lean; as it grows, most of its lean at once and then upright.
float lashLeans(float far, float most, float soon, float steady) {
  return mix(most * (1.0 - exp(-far / soon)), steady * far, uLashCurl);
}
float lashWhich = 0.0;
vec4 lashStroke(float x, float d, float density, float lenBase, float lenVar, float width, float seed) {
  vec4 best = vec4(0.0);
  lashWhich = -1000.0;
  if (d < -0.012) return best;
  float id0 = floor(x * density);
  for (int k = -2; k <= 2; k++) {
    float id = id0 + float(k);
    float r1 = hash2(vec2(id, seed));
    float r2 = hash2(vec2(id, seed + 7.0));
    float r3 = hash2(vec2(id, seed + 13.0));
    float len = lenBase + lenVar * r2;
    float dl = d + (r3 - 0.5) * 0.016;                         // no two are rooted at quite the same height
    float u = dl / len;
    if (u > 1.0 || u < 0.0) continue;
    // (a lash as it grows is stoutest near its root)
    u = pow(u, 1.0 / mix(1.7, 1.0, uLashCurl));
    float rootX = (id + 0.5 + (r1 - 0.5) * 0.8) / density;
    // (it leans and bends as far to one side as it ever did, over its greater length: the lashes either
    // side are all that is looked at for this place, and one that strayed further would be cut off short)
    float cx = rootX + ((r3 - 0.5) * 0.30 * dl + (r1 - 0.5) * 0.8 * dl * dl / len) / LASHES_LONG;
    // lashes gather into points, three or four to a point, the more so under mascara
    cx += ((floor(id / 3.0) * 3.0 + 1.5) / density - rootX) * u * (0.35 + 0.5 * uLash);
    float w = width * (1.0 - 0.82 * u) * smoothstep(-0.02, 0.05, u);
    float c = smoothstep(w * (1.0 + 0.7 * u), w * (0.3 - 0.25 * u), abs(x - cx)) * smoothstep(1.0, 0.75, u);
    if (c > best.x) {
      best = vec4(c, u, (x - cx) / w, hash2(vec2(id, seed + 29.0)));
      lashWhich = id;
    }
  }
  return best;
}

// The shadow a row of lashes throws on what is behind it, from a light that is not a point.
// A lamp has some size, so a shadow has no edge: it is a soft stripe, wider the further the
// lash stood from what it falls on. And each lash keeps back the same amount of light however
// far its shadow has spread: a shadow twice as wide is half as dark, and where the shadows have
// spread into one another they add up to an even shade with no lines in it. (Drawing them with
// lashStroke, as the lashes themselves are drawn, gave every shadow a solid middle and left a
// crease wherever two met: hard lines, both.) The lashes are the same ones lashStroke draws,
// for the same row and seed. keeps: how much light one lash keeps back, as a width of full
// shadow; spread: how wide its shadow has grown here. Returns the share of the light kept back.
float lashShadow(float x, float d, float density, float lenBase, float lenVar, float keeps, float spread, float seed) {
  if (d < -0.03) return 0.0;
  float id0 = floor(x * density);
  float kept = 0.0;
  for (int k = -4; k <= 4; k++) {
    float id = id0 + float(k);
    float r1 = hash2(vec2(id, seed));
    float r2 = hash2(vec2(id, seed + 7.0));
    float r3 = hash2(vec2(id, seed + 13.0));
    float len = lenBase + lenVar * r2;
    float dl = d + (r3 - 0.5) * 0.016;
    float u = dl / len;
    // (nor has it a sharp end: it comes in at the root and goes out at the tip over a little way)
    float within = smoothstep(-0.14, 0.1, u) * smoothstep(1.08, 0.65, u);
    if (within <= 0.0) continue;
    float rootX = (id + 0.5 + (r1 - 0.5) * 0.8) / density;
    // (it leans and bends as far to one side as it ever did, over its greater length: the lashes either
    // side are all that is looked at for this place, and one that strayed further would be cut off short)
    float cx = rootX + ((r3 - 0.5) * 0.30 * dl + (r1 - 0.5) * 0.8 * dl * dl / len) / LASHES_LONG;
    cx += ((floor(id / 3.0) * 3.0 + 1.5) / density - rootX) * u * (0.35 + 0.5 * uLash);
    float off = (x - cx) / spread;
    // a lash thins toward its tip, and keeps back less light there
    kept += keeps * (1.0 - 0.82 * clamp(u, 0.0, 1.0)) / (1.7725 * spread) * exp(-off * off) * within;
  }
  return min(kept, 0.9);
}

// how many scales there are along a lash, from root to tip
const float LASH_SCALES = 120.0;
// A lash is a glossy dark hair: a thin bright line runs along the side of it that faces the light.
vec3 lashLit(vec4 lash, vec2 shade) {
  // their own colour, covered by however much mascara is on them (which need not be black)
  float painted = smoothstep(0.1, 0.75, uLash);
  // (mascara lies on the hair dark and matt: its colour is in the sheen more than in the body)
  vec3 body = mix(uLashCol, uMascara * 0.4, painted);
  // one hair is a little lighter, the next a little darker, one a touch warmer, one cooler: slightly
  float tone = lash.w - 0.5;
  body *= (1.0 + 0.7 * tone) * vec3(1.0 + 0.16 * tone, 1.0, 1.0 - 0.16 * tone);
  // Nor is any one hair the same from end to end, or like its neighbour. It is stout and dark where
  // it leaves the lid, and fines away to a tip that is paler and lets a little light through; its
  // surface is scaled, which breaks the light along it into a run of brighter and duller lengths
  // (mascara clots those into beads); and some hairs are glossy and some are dull, as they happen
  // to have been oiled or rubbed.
  float ownA = fract(lash.w * 17.31), ownB = fract(lash.w * 43.73);
  body *= mix(0.68, 1.0, smoothstep(0.0, 0.28, lash.y));
  body = mix(body, body * 1.9 + 0.012, (1.0 - painted) * smoothstep(0.5, 1.0, lash.y) * (0.35 + 0.65 * ownA));
  float scales = tn(vec2(lash.w * 91.0, lash.y * mix(30.0, 11.0, painted)));
  body *= 0.78 + 0.44 * scales;
  // Closer than that, a hair is seen to be sheathed: flat scales lapped one over the next like the
  // tiles of a roof, each a few thousandths of a millimetre long and all pointing to the tip, their
  // free edges wavering round the shaft. The edge of each is a hair-fine dark line with the bright
  // shoulder of the next scale beyond it. (Only the scope, right in, is close enough: further out
  // they run together into the hair's plain sheen. Mascara buries them.)
  float tiled = lash.y * LASH_SCALES + 0.55 * sin(lash.z * 3.2 + lash.w * 40.0) + 0.9 * tn(vec2(lash.w * 50.0 + lash.z * 1.5, lash.y * 36.0));
  float close = smoothstep(0.5, 0.12, LASH_SCALES * uPx * IRIS_R / 0.13) * (1.0 - 0.8 * painted);
  float tile = fract(tiled);
  float lap = smoothstep(0.76, 0.97, tile);
  body *= 1.0 - 0.38 * lap * close;
  float shoulder = smoothstep(0.0, 0.18, tile) * smoothstep(0.5, 0.18, tile);
  vec3 light = uKeyCol * shade.x + uSweepCol * shade.y + 0.45 * uLampCol * lampLit + 0.7 * uTopCol * topLit;
  float gloss = mix(0.2, 3.0, ownB * ownB) * mix(1.0, 0.6, painted);
  float side = sign(uKeyDir.x) * (0.45 + 0.5 * (ownA - 0.5));
  float bends = sin(3.14159265 * clamp(lash.y * 1.1, 0.0, 1.0));
  float streak = smoothstep(0.32, 0.0, abs(lash.z - side)) * bends * (0.5 + 1.0 * scales) * (1.0 + close * (1.6 * shoulder - 0.5));
  // (and on a glossy one, a point of light where it bends over)
  float glint = smoothstep(0.16, 0.0, abs(lash.z - side)) * pow(max(bends, 0.0), 7.0);
  // (coloured mascara shows most where the light runs along the hair)
  vec3 gleam = mix(vec3(1.0), uMascara / max(max(uMascara.r, max(uMascara.g, uMascara.b)), 1e-3), 0.85 * painted);
  return body * (0.4 + 0.5 * dot(light, vec3(0.33)) + 1.5 * uAmbient)
    + ((light * 0.15 + uEmberCol * 0.04) * streak + light * 0.34 * glint) * gloss * gleam;
}
`;

/** Before the eyeball is lit: what the upper lid and its lashes keep off it. */
const LID_SHADOWS = /* glsl */ `
  // The lid's edge stands proud of the eye, and its lashes further still. The
  // window is above them, so they shade the eye beneath: a soft band under the
  // lid, and under that the shade of the lashes.
  // (first, what the brow and the nose keep off this part of the face)
  shade *= vec2(pastTheFace(s, uKeyDir), pastTheFace(s, uSweepDir));
  // The lamp: a pool of light on the eye. On the skin the face's own roundness stands in its
  // way as well (the eye itself is that roundness, and is shaded by how it faces the lamp).
  float lampBase = lampReach(s) * pastTheFace(s, uLampDir);
  float lampOnSkin = lampBase * lampHorizon(s);
  // (the light overhead has the brow in its way, for the skin under it)
  float topOnSkin = pastTheFace(s, uTopDir);
  topLit = topOnSkin;
  lampFalls = lampReach(s);
  lampLit = lampBase;
  // Shadows under the lamp. It is low and to one side, so whatever stands up off the face
  // throws its shadow up and away across it: a long way, for a thing of any height.
  vec2 lampThrown = uLampDir.xy / max(uLampDir.z, 0.2);       // how far across the picture the way to the lamp goes for each unit it comes forward
  const float LASH_STANDS = 1.7;                              // how far a lash stands off for each unit of its length (as for the window's shadows, above)
  // The lower lashes' shadows on the eye: how wide one is where it starts (x), how much wider for each
  // unit its lash stood off (y), and how much light a lash keeps back, as a width of full shadow (z).
  // (They were made softer twice, and were then too soft: an even shade with no lashes in it. Under the
  // lamp, which is small and close, each is a stripe that can be told from the next for most of its length.)
  const vec3 LASH_SHADOW = vec3(0.019, 0.3, 0.0095);
  // (how steeply each lid's edge climbs across the picture just here: for the shadows the lids throw)
  vec2 goesAcross = vec2(dFdx(s.x), dFdy(s.x));
  float perStep = max(dot(goesAcross, goesAcross), 1e-12);
  float upRuns = clamp(dot(vec2(dFdx(yUp), dFdy(yUp)), goesAcross) / perStep, -1.5, 1.5);
  float loRuns = clamp(dot(vec2(dFdx(yLo), dFdy(yLo)), goesAcross) / perStep, -1.5, 1.5);
  if (onEye) {
    // The lid that is between the eye and the lamp throws its shadow across the eye, away from the
    // lamp (lidCasts): the lower lid's, up the eye, where the lamp is below; the upper lid's, down
    // it, if the lamp is put above.
    lampLit *= 1.0 - LID_SHADOW_DEEP * lidCasts(s, uLampDir, dUp, dLo, upRuns, loRuns) * (1.0 - b);
    // (and close in under that lid's edge the lamp is a little shut off whatever its angle)
    lampLit *= mix(0.72, 1.0, smoothstep(0.0, 0.16, dLo));
    // The lower lashes point down and out toward the lens. The lamp is below them: their
    // shadows are thrown up over the lid's wet edge and on to the bottom of the eye. Follow
    // the light back from this point to the lash that would be in its way.
    float runLo = -lampThrown.y * LASH_STANDS - 1.0;
    if (runLo > 0.1) {
      float along = (dLo + RIM_LO) / runLo;                    // how far along that lash
      float stood = LASH_STANDS * along;
      float below = RIM_LO + along;
      float xLash = (s.x + lampThrown.x * stood) / (1.0 + 0.7 * max(below - RIM_LO - 0.008, 0.0));
      // (soft from the first, and spreading: by half way up the white they have run together: see lashShadow)
      float spread = LASH_SHADOW.x + LASH_SHADOW.y * max(stood, 0.0);
      float lashes = lashShadow(xLash + 0.11, along, (15.0 + 6.0 * uLash) * uLashForm.x, LOWER_LASHES * 0.09, LOWER_LASHES * (0.07 + 0.08 * uLash), LASH_SHADOW.z * (1.0 + 0.3 * uLash), spread, 31.0);
      lashes *= min((0.6 + 0.35 * uLash) * uLashForm.z, 1.0);
      lashes += (0.05 + 0.06 * uLash) * uLashForm.z * smoothstep(0.17 * runLo, 0.0, dLo);   // and the dimmer shade of them all together
      lampLit *= 1.0 - lashes * smoothstep(0.07, 0.2, u) * smoothstep(1.0, 0.9, u) * (1.0 - b);
    }
    // The caruncle and the fold it sits on stand up from the white beside them, on the lamp's
    // own side: their shadow lies out across the white toward the iris.
    if (u < 0.34) {
      float gapH = max(yUp - yLo, 1e-3);
      float mid = 0.5 * (yUp + yLo);
      float ball = RG * IRIS_R;
      vec2 toLamp = normalize(uLampDir.xy);
      float climbs = uLampDir.z / max(length(uLampDir.xy), 1e-3);
      float here = sqrt(max(ball * ball - dot(s, s), 0.04));    // how far forward the white stands at this point
      float inWay = 0.0;
      for (int i = 1; i <= 4; i++) {
        float d = 0.045 * float(i) * (1.0 + 0.25 * float(i));
        vec2 q = s + toLamp * d;
        float across = clamp((q.y - mid) / (0.5 * gapH), -1.0, 1.0);
        if (q.x > plicaEdge(across) || q.x < X_IN + cornerOut) continue;    // (nothing stands there but the white itself)
        // (cornerTissue0: the same, with its noise read at a stated fineness, for this is a loop: see tn0)
        inWay = max(inWay, (cornerTissue0(q, mid, gapH).x - here - climbs * d) / (0.45 * d + 0.012));
      }
      lampLit *= 1.0 - 0.62 * smoothstep(0.0, 1.0, inWay);
    }
  }
  vec2 shadeSkin = shade;
  float skinDepth = faceDepth(s);
  float depth = skinDepth;
  float edgeW = LASH_ROOT * (1.0 - 0.6 * b);
  float lashThick = 1.3 + 1.7 * uLash;                        // mascara thickens and lengthens them: a full coat of it more than doubles a lash
  // (and they run longer toward the outer corner; but not, under any amount of mascara, past a centimetre as the lens sees them)
  float lashLong = min(LASHES_LONG * (1.25 + 0.65 * uLash) * (0.72 + 0.6 * u) * uLashForm.y * mix(0.62, 1.0, uLashCurl), 3.6) * FROM_BELOW.y;
  // The upper lashes come forward off the lid and curl up over it. They turn
  // with the lid as it closes: 1 swept up, 0 pointing straight at the lens,
  // -1 lying down over the cheek on a closed eye.
  float lashTurn = mix(1.0, -1.0, smoothstep(0.25, 0.85, b));
  float lashEnds = smoothstep(0.02, 0.16, u) * smoothstep(1.0, 0.92, u);   // none in the corners themselves
  if (onEye) {
    vec2 thrown = uKeyDir.xy / uKeyDir.z;                     // how far a shadow falls for each unit of height
    // (all of it soft: the window is a broad light, not a lamp, and throws no hard edge)
    float lidShade = smoothstep(-0.03 * thrown.y, 0.34 * thrown.y, dUp);
    // A lash climbs the picture as it comes toward the lens, and the window's
    // light, from above, throws its shadow back down past its own root onto the
    // eye. Follow the light back from this point to the lash that would be in
    // its way. The window is broad, so the shadows are soft, and softer the
    // further the lash stood off.
    const float RISE = 1.7;                                   // how far a lash stands off for each unit it climbs
    float run = RISE * thrown.y - 1.0;
    float dBack = (dUp - 0.014 - 0.03 * thrown.y) / run;
    float off = 0.03 + RISE * max(dBack, 0.0);
    float xBack = (s.x + thrown.x * off) / (1.0 + 0.6 * max(dBack, 0.0));
    float blur = 1.6 + 9.0 * off;
    float streaks = lashStroke(xBack, dBack, (23.0 + 9.0 * uLash) * uLashForm.x, 0.17 * lashLong, 0.13 * lashLong, 0.0080 * lashThick * blur, 3.0).x;
    streaks *= smoothstep(0.34, 0.02, dBack) * 0.5 / pow(blur, 0.8);
    // and beneath the streaks, the dimmer shade of the fringe as a whole
    float fringe = (0.07 + 0.08 * uLash) * smoothstep(0.42 * lashLong * run + 0.14, -0.03, dUp);
    float lashShade = (streaks + fringe) * lashEnds * max(lashTurn, 0.0);
    // The light overhead: the upper lid is square in its way. Its shadow comes down over the top of
    // the eye, with the lashes' shadows in it (lidCasts).
    topLit *= (1.0 - LID_SHADOW_DEEP * lidCasts(s, uTopDir, dUp, dLo, upRuns, loRuns) * (1.0 - b)) * (1.0 - 0.8 * lashShade);
    // (the lid is a thick thing standing on the ball, and the ball under its edge is in its shadow)
    shade.x *= mix(0.62, 1.0, lidShade) * (1.0 - lashShade);
    shade.y *= mix(0.72, 1.0, lidShade) * (1.0 - 0.6 * lashShade);
    // (and the lid's own shadow, with its shape, in the window's light and a flyer's: see lidCasts)
    shade.x *= 1.0 - LID_SHADOW_DEEP * lidCasts(s, uKeyDir, dUp, dLo, upRuns, loRuns) * (1.0 - b);
    shade.y *= 1.0 - LID_SHADOW_DEEP * lidCasts(s, uSweepDir, dUp, dLo, upRuns, loRuns) * (1.0 - b);
  }
`;

const TAIL = /* glsl */ `
  shade = shadeSkin;
  lampLit = lampOnSkin;
  topLit = topOnSkin;
  // ---------- the eye, close in under its lids ----------
  // A lid is not a line drawn on the ball. It is a thick edge standing on it, with a fringe of
  // lashes over that, and the ball goes in under it: close in under a lid less of every light
  // gets to the eye, whichever way the light comes, and less of the room is there to be mirrored.
  // Deepest right at the lid and soon gone; and more under the upper lid, which stands further
  // off the ball and overhangs it, than over the lower. It is what sets the ball back behind its lids.
  if (onEye) col *= 1.0 - (LIDS_CLOSE.x * exp(-max(dUp, 0.0) / LIDS_CLOSE.y) + LIDS_CLOSE.z * exp(-max(dLo, 0.0) / LIDS_CLOSE.w)) * (1.0 - b);

  // ---------- the inner corner ----------
  // The eyeball stops short of this corner (see the white, above). What is seen
  // here is not the white of the eye but the soft parts that lie in front of
  // it: the plica, and on it the caruncle (cornerTissue). They are a surface of
  // their own, with a slope of their own, and are lit by it: where the ball has
  // turned almost edge-on and gone dim, the fold lying on it still faces the
  // lens, so its edge shows as the place where the shading changes.
  float lidRun = smoothstep(0.04, 0.15, u);                  // the lids' own edges only begin beyond it
  float wet = tn(vec2(s.x * 11.0, uTime * 0.25));
  vec3 glint = uKeyCol * shade.x + uSweepCol * shade.y + uLampCol * lampLit + uTopCol * topLit + uAmbient * 1.5;
  if (onEye && u < 0.2) {
    float gapH = max(yUp - yLo, 1e-3);
    float mid = 0.5 * (yUp + yLo);
    float across = clamp((s.y - mid) / (0.5 * gapH), -1.0, 1.0);        // -1 at the lower lid .. 1 at the upper
    float edge = plicaEdge(across);
    float cover = smoothstep(edge + 0.006, edge - 0.006, s.x);          // 1 where the fold lies over the ball
    // the fold's lip stands a little proud of the white: its shadow falls on the white beside it
    col *= 1.0 - 0.10 * exp(-max(s.x - edge, 0.0) / 0.025) * step(edge, s.x);
    if (cover > 0.0) {
      vec2 here = cornerTissue(s, mid, gapH);
      const float E = 0.012;
      float zx = (cornerTissue(s + vec2(E, 0.0), mid, gapH).x - cornerTissue(s - vec2(E, 0.0), mid, gapH).x) / (2.0 * E);
      float zy = (cornerTissue(s + vec2(0.0, E), mid, gapH).x - cornerTissue(s - vec2(0.0, E), mid, gapH).x) / (2.0 * E);
      float lump = tn(s * 21.0 + 4.0), grain = tn(s * 52.0);
      float onMound = here.y;
      // the mound is a cluster of small glands, lumpy and grainy; the fold is smooth
      float rough = (0.62 * onMound + 0.1 * (1.0 - onMound)) * uFlesh.z;      // the mound is lumpy; the fold only slightly uneven
      // (Under its lobes the mound has a grain: it is a cluster of small glands under fine skin with
      // a few fine hairs, and close to it is pebbled, each pebble a fifth of a millimetre or less.)
      vec2 pebbled = vec2(tn(s * 64.0 + 3.0), tn(s * 64.0 + 19.0)) - 0.5 + 0.6 * (vec2(tn(s * 150.0 + 7.0), tn(s * 150.0 + 41.0)) - 0.5);
      // (And the fold is not a smooth sheet. It is loose, wet membrane, gathered: fine pleats run along
      // it, following its free edge round, closer together toward the corner.)
      float along = edge - s.x + 0.05 * tn(s * 6.0 + 2.0);
      float pleats = sin(along * 150.0 + 5.0 * tn(s * 9.0 + 4.0)) + 0.5 * sin(along * 330.0 + 7.0 * tn(s * 14.0));
      vec3 nT = normalize(vec3(
        -zx + rough * (lump - 0.5) + 0.42 * onMound * uFlesh.z * pebbled.x + 0.16 * (1.0 - onMound) * pleats,
        -zy + rough * (tn(s * 21.0 + 11.0) - 0.5) + 0.42 * onMound * uFlesh.z * pebbled.y,
        1.0));
      // The fold is flesh, not white: pink, mottled, with fine blood vessels running along it
      // toward the corner, and deeper in colour the further in it goes. It must not be mistaken
      // for the white of the ball it lies on.
      float mottle = tn(s * 9.0 + 2.0), fine = tn(s * 34.0 + 7.0);
      float vessels = smoothstep(0.66, 0.92, tn(vec2(s.x * 9.0 + 3.0 * tn(s * 4.0), s.y * 24.0 + 7.0 * tn(s * 3.0 + 5.0))));
      // (how deep its colour is, and how veined, is the subject's own: from pale pink to red)
      vec3 foldSkin = mix(vec3(0.87, 0.52, 0.48), vec3(0.80, 0.43, 0.40), smoothstep(0.0, 0.3, edge - s.x));
      foldSkin *= mix(vec3(1.05, 1.16, 1.16), vec3(0.94, 0.80, 0.80), uFlesh.y);
      foldSkin *= 0.84 + 0.2 * mottle * uFlesh.z + 0.1 * fine;
      foldSkin = mix(foldSkin, vec3(0.55, 0.14, 0.13), (0.08 + 0.38 * uFlesh.y) * vessels);
      // (blood shows deeper where the membrane is gathered thick, in the troughs of its pleats)
      foldSkin *= mix(vec3(1.0), vec3(0.86, 0.70, 0.70), 0.5 - 0.5 * clamp(pleats, -1.0, 1.0));
      // (the mound is a shade deeper and redder than the fold it sits on)
      vec3 moundSkin = mix(vec3(0.90, 0.52, 0.47), vec3(0.72, 0.25, 0.23), uFlesh.y) * (0.84 + (0.16 * lump + 0.08 * grain) * uFlesh.z);
      // (its grain shows in its colour too: paler on each pebble's crown, deeper between them)
      moundSkin *= 0.88 + 0.26 * tn(s * 64.0 + 3.0) * tn(s * 150.0 + 7.0) * 2.0;
      // (its glands show as pale yellowish points in the pink)
      moundSkin = mix(moundSkin, vec3(0.95, 0.80, 0.62), 0.45 * smoothstep(0.74, 0.88, tn(s * 85.0 + 5.0 * uSeed)));
      vec3 flesh = mix(foldSkin, moundSkin, onMound);
      // (it is seen as a shape by how it turns from the light: lit less softly than skin, so that its
      // lobes have a lit side and a side in shade)
      vec3 tissue = flesh * lightDiffuse(nT, 0.5, shade);
      // It is soft, wet flesh with blood close under it, and light goes into it as into a lip: it glows
      // from inside, pink, wherever any light reaches the corner, and is never the grey of a thing lit
      // only on its surface. (But the glow is not all of it: it was most of it, and the corner looked
      // like a flat patch of pink paint. It is the less where the flesh is turned away from the lens.)
      tissue += flesh * vec3(1.0, 0.50, 0.42) * (0.78 * uLampCol * max(lampLit, 0.12) + 0.18 * uKeyCol * shade.x + 0.85 * uAmbient) * (0.6 + 0.75 * onMound) * (0.7 + 0.3 * nT.z);
      // And it is wet: a film of tears lies over all of it. The film is a mirror, a poor one. It shows
      // the room, softly; and every lamp there is lies on it as a small hard light, one to each lobe
      // of the mound, broken where the film is thin and running together where it is pooled.
      float film = 0.45 + 0.55 * smoothstep(0.3, 0.7, tn(s * 26.0 + uTime * 0.05 + 2.0));
      vec3 nFilm = normalize(nT + 0.14 * vec3(tn(s * 88.0) - 0.5, tn(s * 88.0 + 31.0) - 0.5, 0.0));
      // (softly, and never much: the room has a window in it, and a film that mirrored that would be a sheet of white)
      tissue += roomSeenByEye(reflect(lookedAlong, nT), 0.25) * min(0.03 + fresnel(nT.z), 0.16) * 0.5 * (0.3 + 0.7 * CORNER_SHINES);
      // (But the mound is all small rounded lobes, and each of them holds the window as a point of
      // light of its own, somewhere on its flank: that, more than anything, is what says it is wet.)
      tissue += roomSeenByEye(reflect(lookedAlong, nFilm), 0.06) * min(0.06 + 1.2 * fresnel(nFilm.z), 0.42) * onMound * film * CORNER_SHINES;
      // (small lights, and hard: a wide soft shine over the whole of it is a glazed tile, not an eye)
      // (The fold is a smooth sheet, and where it faces half way between a lamp and the lens the whole
      // of that part of it would shine: so on the fold the lights are faint. On the mound, which is all
      // small lobes, each lobe has one, and they are bright.)
      tissue += lightSpecular(nT, 110.0, shade) * (0.015 + 0.10 * onMound) * film * CORNER_SHINES;
      // (and each lobe's lit side has the soft shine of a wet thing, round its small hard light)
      tissue += lightSpecular(nT, 30.0, shade) * 0.18 * onMound * film * CORNER_SHINES * 0.6;
      tissue += lightSpecular(nFilm, 340.0, shade) * (0.05 + 0.75 * onMound) * film * CORNER_SHINES;
      // (on the fold the film lies along the pleats: a thread of light down each crest that faces a lamp, not a sheet)
      tissue += lightSpecular(nT, 70.0, shade) * 0.16 * (1.0 - onMound) * film * smoothstep(0.2, 0.9, pleats) * CORNER_SHINES;
      // (the tears lie deepest round the mound's foot, where it meets the fold: a bright thread of them there, and a dark one beside it)
      float foot = smoothstep(0.0, 0.18, onMound) * smoothstep(0.55, 0.2, onMound);
      tissue *= 1.0 - 0.12 * foot;
      tissue += glint * 0.16 * foot * film * smoothstep(0.55, 0.85, tn(s * 40.0 + 9.0)) * CORNER_SHINES;
      // the further into the corner, the deeper among the lids and the nose, and the less light
      tissue *= 1.0 - 0.22 * smoothstep(0.16, 0.0, u);
      col = mix(col, tissue, cover);
      depth = mix(depth, here.x, cover);
      // tears gather in the angle beneath the mound when the eye wells up
      vec2 q = (s - vec2(CARUNCLE_X, mid - 0.04 * gapH)) / (uFlesh.x * vec2(CARUNCLE_SIZE.x, min(CARUNCLE_SIZE.y, 0.44 * gapH)));
      col += glint * 0.8 * uTears * exp(-pow((length(q) - 1.0) / 0.16, 2.0)) * smoothstep(0.2, -0.6, q.y) * (0.3 + 0.7 * wet) * cover;
    }
  }

  // ---------- the room's stray light is kept off the eye close under the lids ----------
  col *= 1.0 - 0.26 * smoothstep(0.46, 0.0, dUp);
  col *= 1.0 - 0.30 * exp(-max(dUp, 0.0) / 0.075);
  col *= 1.0 - 0.26 * smoothstep(0.10, 0.0, dLo);
  // (and right in the angle where each lid's edge meets the ball almost no light gets at all: a dark seam)
  col *= 1.0 - 0.34 * exp(-max(dUp, 0.0) / 0.020) * lidRun;
  col *= 1.0 - 0.22 * exp(-max(dLo, 0.0) / 0.016) * lidRun;
  // tear meniscus: a bright line along the lower lid that thickens as the eye wells up
  float pool = smoothstep(0.012 + 0.03 * uTears, 0.003, abs(dLo - 0.010 - 0.012 * uTears));
  col += uRimWet.z * glint * (0.18 + 0.9 * uTears) * pool * (0.35 + 0.65 * wet) * (1.0 - b) * lidRun;

  float pixel = uPx * IRIS_R;

  // ---------- upper lid ----------
  if (dUp < 0.012) {
    float e0 = max(-dUp, 0.0) + 1.5 * pastCorner;             // distance above the lid's inner edge
    float e = max(e0 - edgeW, 0.0);                           // distance up the face of the lid
    // How the lid's skin goes. The lid is a stiff plate with skin on it, and the
    // crease is where that plate ends: it belongs to the lid, and is a fixed
    // length of skin up from the lashes. Above it the skin is loose, and hangs
    // from the brow. With the eye open the plate is drawn up into the socket,
    // and the loose skin, having nowhere to go, bunches and hangs over it in a
    // fold: what shows of the lid is only what the fold leaves uncovered. As the
    // eye closes the lid slides out from under the fold, the fold standing
    // where it was, until the crease itself comes out; and from there the lid
    // draws the loose skin down after it, and the fold is pulled out flat. So
    // nothing above the lid slides: it is gathered when the eye is open and
    // stretched when it is shut.
    float yOpen = base + openUp;                              // the lid's edge, eye open
    float foldOpen = creaseY + 0.07 * b;                      // where the fold hangs, eye open
    float platform = foldOpen - yOpen;                        // how much lid shows under it then
    float travel = max(yOpen - (yLo - 0.004), 0.0);           // how far the edge comes down to close
    float plate = platform + 0.6 * travel;                    // from the lashes up to the crease, along the skin
    float creaseNow = yUp + plate;
    float kf = 0.12 * min(1.0, 5.0 * b);
    float hf = max(kf - abs(foldOpen - creaseNow), 0.0) / max(kf, 1e-4);
    float foldY = min(foldOpen, creaseNow) - hf * hf * kf * 0.25;
    float drawn = clamp((foldOpen - foldY) / (0.4 * travel + 1e-3), 0.0, 1.0);   // 0 the fold hanging slack .. 1 pulled out flat
    float slack = 1.0 - drawn;
    float creaseAt = foldY - yUp;                             // how far above the lid's edge the fold now is
    float v = e / creaseAt;                                   // 0 at the margin, 1 at the fold
    float foldDepth = (1.0 - 0.72 * mix(b, drawn, 0.6)) * smoothstep(0.02, 0.24, u) * uLidCut.y;   // the crease fades out before the inner corner
    // Where on the skin this is. The lid's own skin travels with its edge. The
    // loose skin above is fixed at the brow and gathered toward the fold: most
    // closely gathered right at the fold, and by as much as there is slack.
    float above = e - creaseAt;
    float spare = 0.4 * travel * slack;                       // the skin there is no room for
    float gathered = 0.42 * spare * exp(-max(above, 0.0) / 0.16);
    // (on the lid the grain runs along it, drawn out sideways; above the fold that eases away into plain skin)
    float drawnOut = above < 0.0 ? 2.1 : 1.0 + 1.1 * exp(-above / 0.25);
    vec2 onSkin = vec2(s.x, above < 0.0 ? e : (s.y - gathered + 0.275 * (1.0 - exp(-above / 0.25))) / drawnOut);
    // fine wrinkles run along the lid; they are in its skin, and go where it goes
    float vm = e / platform;
    float warp = tn(vec2(s.x * 2.4, vm * 2.0 + uSeed));
    float lines = 1.0 - abs(2.0 * tf(vec2(s.x * 1.5 + 1.4 * warp, vm * 4.2 + 0.8 * warp + uSeed)) - 1.0);
    lines = smoothstep(0.35, 1.0, lines);
    float crinkle = (0.2 + 0.4 * uAge) * (1.0 - 0.75 * hood * (1.0 - b)) * lines * (1.0 - 0.5 * b) * smoothstep(1.6, 0.9, v) + 0.26 * tn(onSkin * 17.0 + 2.0);
    // gathered skin puckers: fine folds along the lid, just above the crease, that pull out as it is drawn down
    float pucker = 1.0 - abs(2.0 * tf2(vec2(s.x * 1.1 + 0.6 * warp + 9.0, onSkin.y * 13.0 + uSeed)) - 1.0);
    crinkle += (0.22 + 0.5 * uAge) * slack * smoothstep(0.45, 1.0, pucker) * exp(-max(above, 0.0) / 0.13) * step(0.0, above) * smoothstep(0.1, 0.3, u);
    // The crease as a fold with depth: the lid's face runs down into a groove,
    // and above the groove the skin of the brow side rolls forward over it,
    // fullest where it is slackest.
    float groove = 0.046 * foldDepth;
    float roll = (0.040 + 0.05 * hood + 0.03 * max(-uBrow, 0.0)) * foldDepth;
    float relief = above < 0.0 ? -groove * exp(above / 0.035) : -groove + (groove + roll) * (1.0 - exp(-above / 0.065));
    relief += 0.026 * slack * smoothstep(0.02, 0.24, u) * exp(-pow((above - 0.12) / 0.10, 2.0));
    // under the lid the eye is not a plain ball: the cornea stands up from it, and the lid rides over that
    vec2 overCornea = (s - uGaze) / IRIS_R;
    relief += 0.030 * exp(-dot(overCornea, overCornea) / 1.3) * smoothstep(0.02, -0.08, above);
    // The lid shades itself. Its crease is a groove with a roll of skin standing over it, and a
    // light that comes at the lid from one side leaves the other side of that in shadow: the
    // window's light, from above, puts the roll's shadow on the lid's face under the crease (the
    // darker the heavier the fold); the lamp, from below and all but level, puts the lid's own
    // swell across the groove. Each light is followed back from this point across the lid's own
    // shape, to see whether the lid stands in its way.
#define LID_LIES(a) (((a) < 0.0 ? -groove * exp((a) / 0.035) : -groove + (groove + roll) * (1.0 - exp(-(a) / 0.065))) + 0.026 * slack * smoothstep(0.02, 0.24, u) * exp(-pow(((a) - 0.12) / 0.10, 2.0)))
    float liesHere = LID_LIES(above);
    vec3 selfShade = vec3(1.0);                               // for the window's light, a flyer's, and the lamp's
    for (int k = 0; k < 3; k++) {
      vec3 toLight = k == 0 ? uKeyDir : k == 1 ? uSweepDir : uLampDir;
      float across = max(length(toLight.xy), 1e-3);
      float climbs = toLight.z / across;                      // how fast the light's ray rises off the face as it goes
      float goes = toLight.y / across;                        // and how fast it goes up the face
      float inWay = 0.0;
      for (int i = 1; i <= 5; i++) {
        float d = 0.028 * float(i) * (1.0 + 0.45 * float(i));  // 0.04, 0.11, 0.20, 0.31, 0.46
        inWay = max(inWay, (LID_LIES(above + goes * d) - liesHere - climbs * d) / (0.35 * d + 0.012));
      }
      selfShade[k] = 1.0 - LID_SELF_SHADE * smoothstep(0.0, 1.0, inWay);
    }
    float crow = crowsFeet(s) * uAge * (0.3 + 0.7 * uAge) * (1.0 + 1.2 * uSquint);
    float hgt = relief + 0.022 * crinkle - 0.014 * crow - LID_LIP * exp(-e0 / 0.05) * lidRun;
    vec2 fold = vec2(dFdx(hgt), dFdy(hgt)) / pixel;
    float inGroove = exp(-pow(above / 0.05, 2.0)) * foldDepth;
    float occ = 1.0 - (0.58 + 0.2 * hood) * inGroove;        // little of the room's light gets into the groove
    occ *= 1.0 - 0.45 * lidRun * exp(-e / 0.022);             // the dark line of the lash roots
    occ *= 1.0 - (0.10 + 0.10 * uLash) * lashEnds * max(lashTurn, 0.0) * exp(-e / 0.10);   // and the soft shade the lashes lay on the lid
    occ *= 1.0 - 0.8 * uLiner * exp(-e / 0.045);              // eyeliner
    float red = 0.08 + 0.36 * exp(-e / 0.07) + 0.12 * inGroove * step(above, 0.0) + 0.3 * uTears * exp(-e / 0.12);
    // eye shadow: from the lashes up over the crease, heavier toward the outer corner, a little uneven
    float powder = uShadow * smoothstep(1.7, 0.55, v) * (0.5 + 0.5 * exp(-e / 0.3)) * (0.72 + 0.28 * tn(onSkin * 8.0 + 3.0)) * (0.75 + 0.45 * u);
    // Under the lamp the upper lashes, which curl up over the lid and stand off it, throw their
    // shadows up the lid: long ones, for the lamp is low, each soft at its far end. (Not when
    // the eye is shut and they lie down over the cheek.)
    // (Nor when the lamp is level with them or above: their shadows then fall down on the eye, not up
    // the lid. Worked out all the same, the sum divided by nothing and took a root of less than nothing,
    // and every bit of skin above the lids' line came out black.)
    float runUp = 1.0 - lampThrown.y * LASH_STANDS;
    if (lashTurn > 0.0 && runUp > 0.1) {
      float along = (e0 + 0.014) / runUp;
      float stood = LASH_STANDS * along;
      float xLash = (s.x + lampThrown.x * stood) / (1.0 + 0.6 * max(along, 0.0));
      float len = lashLong * max(abs(lashTurn), 0.16);
      float soften = 2.2 + 13.0 * stood;
      float lashes = lashStroke(xLash, along, (23.0 + 9.0 * uLash) * uLashForm.x, 0.17 * len, 0.13 * len, 0.0080 * lashThick * soften, 3.0).x;
      lashes *= 0.9 / pow(soften, 0.8);
      lashes += (0.07 + 0.09 * uLash) * smoothstep(0.24 * len * runUp, 0.0, e0);    // the fringe as a whole
      lampLit = lampOnSkin * (1.0 - lashes * lashEnds * lashTurn);
    }
    lampLit *= selfShade.z;
    vec3 lid = skinLit(s, fold, vec4(onSkin, 1.0, drawnOut), red, occ, 1.1, smoothstep(1.3, 0.3, v), shade * selfShade.xy, vec4(uShadowCol, clamp(powder, 0.0, 1.0)));
    lampLit = lampOnSkin;
    // Eye shadow is ground pigment with a shimmer in it: it gives back light of its own colour from
    // whatever light there is, and shows even where heavy lashes have thrown the whole lid into their
    // shade. (As plain colour on the skin it went black there, and a lid thick with it looked bare.)
    lid += uShadowCol * clamp(powder, 0.0, 1.0) * (0.8 * uLampCol * lampOnSkin + 0.5 * uKeyCol * shade.x + 3.0 * uAmbient) * (0.55 + 0.45 * tn(onSkin * 38.0 + 5.0));
    // The skin of the upper lid is the thinnest on the body, and the small veins under it show
    // through: a few fine branching threads, blue-violet, plainest in fair skin and in the old,
    // and not at all under powder. They belong to the skin and stretch with it as the lid closes.
    {
      // (They are grown, as the vessels in the white are: a few veins coming up across the lid from
      // either corner, forking and forking again into threads, and a scatter of hair-fine ones that
      // belong to none of them: see growLidVeins. They lie under the skin, so their edges are soft.)
      // They are in the skin, and go where the skin goes. So they are laid out by how far along the
      // skin a place is from the lashes, and not by how far up the picture it is. The lid's own skin
      // is a plate that travels with its edge: its veins come down with it whole, and with the eye open
      // most of them are tucked away under the fold. The loose skin above the crease is made fast along
      // the brow and to the crease, and is drawn out between the two as the lid comes down: its veins
      // stretch a little, one way, from where they are made fast. (Laid out as so many parts of the way
      // from lashes to crease, they stretched three and four times over, up and down at once, with every
      // blink: the crease is a third as far from the lashes with the eye open as with it shut.)
      float madeFast = browLine(s.x).x + BROW_RIM.y;                  // the crest of the brow, where the skin does not move
      float looseLong = max(madeFast - (foldOpen - 0.4 * travel), 0.1);   // the loose skin's own length: what it spans drawn out flat
      float alongSkin = above < 0.0
        ? e
        : plate + (s.y < madeFast ? (s.y - foldY) * looseLong / max(madeFast - foldY, 0.05) : looseLong + s.y - madeFast);
      vec2 on = vec2(s.x / LID_VEIN_SPAN + 0.5, clamp(alongSkin / LID_VEINS_TALL, 0.0, 1.0));
      vec3 net = texture2D(tLidVeins, on, 0.7).rgb;
      float veined = smoothstep(0.06, 0.5, net.r);
      float threads = smoothstep(0.05, 0.6, net.b);
      float there = smoothstep(0.03, 0.12, alongSkin) * smoothstep(0.98 * LID_VEINS_TALL, 0.72 * LID_VEINS_TALL, alongSkin) * smoothstep(0.03, 0.2, u) * smoothstep(1.0, 0.8, u);
      float thin = (0.38 + 0.5 * uAge) * (0.5 + 0.5 * smoothstep(0.2, 0.6, uSkin.r));
      float bare = there * thin * (1.0 - clamp(powder, 0.0, 1.0));
      // the veins are blue-violet through the skin; the finest threads are nearer the surface, and redder
      lid *= mix(vec3(1.0), vec3(0.50, 0.63, 0.98), 0.9 * veined * bare);
      lid *= mix(vec3(1.0), vec3(0.88, 0.60, 0.74), 0.75 * threads * bare);
    }
    // the lid's own edge: turned down toward the eye and away from the window, and moist
    skinRim = 1.0;                                              // (the lid's edge: lit through, from the skin below it)
    vec3 edge = skinLit(s, vec2(0.0, 1.5), vec4(s.x, e0, 1.0, 1.0), 0.35, 0.5 - 0.3 * uLiner, 1.8, 0.0, shade, vec4(0.0));
    skinRim = 0.0;
    lid = mix(mix(lid, edge, lidRun), lid, smoothstep(0.55 * edgeW, 1.05 * edgeW, e0));
    col = mix(col, lid, smoothstep(0.004, -0.008, dUp));
    depth = mix(depth, skinDepth, smoothstep(0.004, -0.008, dUp));
  }

  // ---------- lower lid ----------
  if (dLo < 0.012) {
    float e = max(-dLo, 0.0) + 1.5 * pastCorner;              // distance below the lid margin
    float warp = tn(vec2(s.x * 2.2 + 5.0, e * 3.0 + uSeed));
    float lines = 1.0 - abs(2.0 * tf2(vec2(s.x * 1.4 + 1.3 * warp + 3.0, e * 5.0 + uSeed + 4.0)) - 1.0);
    lines = smoothstep(0.35, 1.0, lines);
    float crinkle = (0.18 + 0.36 * uAge) * (1.0 + 1.8 * uSquint) * lines * smoothstep(0.03, 0.14, e) + 0.26 * tn(vec2(s.x, e) * 17.0 + 9.0);
    // the fine lines under the eye, which run with the lid and multiply with age
    float fine = 1.0 - abs(2.0 * tf(vec2(s.x * 0.8 + 2.0 * warp, e * 11.0 + uSeed)) - 1.0);
    fine = smoothstep(0.55, 1.0, fine) * smoothstep(0.04, 0.12, e) * smoothstep(1.1, 0.5, e);
    crinkle -= (0.02 + 1.0 * uAge * uAge) * fine * (0.35 + 0.9 * tn(vec2(s.x, e) * 2.6 + 11.0));   // crepey in patches, not ruled
    float crow = crowsFeet(s) * uAge * (0.3 + 0.7 * uAge) * (1.0 + 1.2 * uSquint);
    // the lid swells a little below the lashes, then drops into the fold under the eye
    float bag = exp(-pow((e - 0.74 + 0.08 * x2) / 0.12, 2.0));
    float creased = underCreases(e, s.x);
    float hgt = 0.022 * crinkle + underLies(e, s.x) + creased - 0.014 * crow - LID_LIP * exp(-max(e - RIM_LO, 0.0) / 0.05) * lidRun;
    vec2 fold = vec2(dFdx(hgt), dFdy(hgt)) / pixel;
    // And so does the lower lid: its swell under the lashes and the hollow under that (deep, in the
    // old) are in each other's light. The lamp, from below, leaves the hollow in the shade of the
    // cheek's edge, and the strip under the lashes in the shade of the swell.
#define UNDER_LIES(q) underLies(max(q, 0.0), s.x)
    float liesHere = UNDER_LIES(e);
    vec3 selfShade = vec3(1.0);                               // for the window's light, a flyer's, and the lamp's
    for (int k = 0; k < 3; k++) {
      vec3 toLight = k == 0 ? uKeyDir : k == 1 ? uSweepDir : uLampDir;
      float across = max(length(toLight.xy), 1e-3);
      float climbs = toLight.z / across;                      // how fast the light's ray rises off the face as it goes
      float goes = toLight.y / across;                        // and how fast it goes up the face
      float inWay = 0.0;
      for (int i = 1; i <= 5; i++) {
        float d = 0.028 * float(i) * (1.0 + 0.45 * float(i));  // 0.04, 0.11, 0.20, 0.31, 0.46
        inWay = max(inWay, (UNDER_LIES(e - goes * d) - liesHere - climbs * d) / (0.35 * d + 0.012));
      }
      selfShade[k] = 1.0 - LID_SELF_SHADE * smoothstep(0.0, 1.0, inWay);
    }

    float occ = (1.0 - (0.03 + 0.22 * uAge) * bag) * (1.0 - 0.15 * smoothstep(0.9, 1.9, abs(s.x))) * (1.0 - 0.25 * crow);
    // (a crease is a cut with sides: the room's light does not get to the bottom of it)
    occ *= 1.0 - 0.5 * clamp(-creased / 0.014, 0.0, 1.0);
    // (nor under the foot of a bag, where it folds on to the cheek)
    occ *= 1.0 - 0.3 * uUnder.y * exp(-pow((e - 0.82 + 0.09 * x2) / 0.05, 2.0)) * exp(-pow((s.x + 0.15) / 1.2, 2.0));
    float smudge = uShadow * 0.5 * exp(-max(e - 0.05, 0.0) / 0.08) * (0.6 + 0.6 * u);   // shadow smudged under the lashes
    float red = 0.08 + 0.28 * exp(-e / 0.08) + (0.04 + 0.20 * uAge) * bag + 0.35 * uTears * exp(-e / 0.15);
    // (the lower lashes hang out over this skin, and the lamp is below them: between their roots
    // and the lid's edge their shadows lie on it)
    float runSkin = -lampThrown.y * LASH_STANDS - 1.0;
    if (runSkin > 0.1 && e < RIM_LO) {
      float along = (RIM_LO - e) / runSkin;
      float stood = LASH_STANDS * along;
      float xLash = (s.x + lampThrown.x * stood) / (1.0 + 0.7 * max(along - 0.008, 0.0));
      // (soft, as they are on the eye: see lashShadow)
      float spread = LASH_SHADOW.x + LASH_SHADOW.y * max(stood, 0.0);
      float lashes = lashShadow(xLash + 0.11, along, (15.0 + 6.0 * uLash) * uLashForm.x, LOWER_LASHES * 0.09, LOWER_LASHES * (0.07 + 0.08 * uLash), LASH_SHADOW.z * (1.0 + 0.3 * uLash), spread, 31.0);
      lampLit = lampOnSkin * (1.0 - lashes * smoothstep(0.07, 0.2, u) * smoothstep(1.0, 0.9, u) * min((0.6 + 0.35 * uLash) * uLashForm.z, 1.0));
    }
    lampLit *= selfShade.z;
    vec3 lid = skinLit(s, fold, vec4(s.x, e, 1.0, 1.6), red, occ, 1.0, smoothstep(0.7, 0.1, e), shade * selfShade.xy, vec4(uShadowCol, clamp(smudge, 0.0, 1.0)));
    lampLit = lampOnSkin;
    // Liner on the lower lid: drawn along under the lashes from the tear duct outward,
    // heavier and wider toward the outer corner, and smudged down a little into the skin.
    float kohl = uLowerLine.a * smoothstep(RIM_LO - 0.016, RIM_LO - 0.002, e) * exp(-max(e - RIM_LO + 0.002, 0.0) / (0.016 + 0.03 * uLowerLine.a));
    kohl *= smoothstep(0.08, 0.24, u) * (0.6 + 0.55 * u) * smoothstep(1.0, 0.94, u);
    lid = mix(lid, uLowerLine.rgb * (0.5 + 0.6 * dot(glint, vec3(0.33))), clamp(kohl, 0.0, 0.92));
    // the shadow under the eye: thin skin over dark blood, bluish, deepest toward the nose
    float hollow = uSkinForm.z * exp(-pow((e - 0.30) / 0.22, 2.0)) * smoothstep(1.7, -0.6, s.x);
    lid = mix(lid, lid * vec3(0.70, 0.66, 0.80), 0.6 * hollow);
    // Dark circles: what too little sleep, kept up, leaves under an eye. Not one colour and not an
    // even one: the blue of veins through thin skin, the purple of blood pooled in it, and where it
    // is worst a smoky brown that is nearly black, in patches that run into one another, deepest by
    // the nose and fading along the bone. (Concealer hides it: see look.ts.)
    float ring = uUnder.x * exp(-pow((e - 0.25) / 0.19, 2.0)) * smoothstep(1.9, -0.9, s.x) * smoothstep(0.02, 0.09, e);
    ring *= 0.55 + 0.6 * tn(vec2(s.x * 2.1, e * 3.4) + uSeed);
    float blot = tn(vec2(s.x * 1.6 + 3.0, e * 4.2) + 1.3 * uSeed);
    float soot = tn(vec2(s.x * 3.3 + 9.0, e * 7.0) + 0.7 * uSeed);
    vec3 stain = mix(vec3(0.60, 0.70, 0.96), vec3(0.80, 0.56, 0.84), smoothstep(0.35, 0.65, blot));
    stain = mix(stain, vec3(0.50, 0.44, 0.46), 0.6 * smoothstep(0.45, 0.8, soot));
    lid = mix(lid, lid * stain, clamp(0.85 * ring, 0.0, 0.9));
    // the waterline: the wet inner rim of the lid, facing up toward the camera, with the window in it
    float rim = smoothstep(RIM_LO - 0.002, RIM_LO - 0.015, e) * (1.0 - 0.9 * b) * lidRun;       // the lids meet edge to edge, and the rim is hidden
    // (a ledge: nearly flat on top where it meets the eye, and rounding over into the skin at its outer edge)
    float over = smoothstep(0.45 * RIM_LO, RIM_LO, e);
    vec3 nRim = normalize(vec3(-0.5 * faceSlope(s).x + 0.07 * (tn(s * 40.0) - 0.5), mix(0.62, 0.25, over), mix(0.78, 0.95, over)));
    vec3 rimFlesh = vec3(0.80, 0.40, 0.37) * (0.62 + 0.3 * tn(vec2(s.x * 30.0, e * 60.0)));
    vec3 water = rimFlesh * lightDiffuse(nRim, 0.5, shade) * uRimWet.x;
    // (it is the same wet, blood-filled flesh as the corner's, and glows as that does: pink, never grey)
    water += rimFlesh * vec3(1.0, 0.50, 0.42) * (0.26 * uLampCol * lampOnSkin + 0.12 * uKeyCol * shade.x + 0.6 * uAmbient);
    water += uRimWet.y * glint * (0.26 + 0.5 * uTears) * smoothstep(0.012, 0.002, abs(e - 0.4 * RIM_LO)) * (0.3 + 0.7 * wet);
    // It is wet flesh, and close to it is not a painted band. Fine blood vessels run along it; the
    // mouths of its oil glands stand in a row down its middle, a pale point each; and the film of
    // tears on it is uneven, so that a lamp lies on it as a broken string of small lights.
    {
      float alongRim = s.x * 60.0;
      float threads = smoothstep(0.62, 0.9, tn(vec2(alongRim * 0.35 + 3.0 * tn(vec2(s.x * 9.0, 2.0)), e * 210.0 + 4.0 * tn(vec2(s.x * 6.0, 7.0)))));
      water *= mix(vec3(1.0), vec3(0.72, 0.42, 0.44), 0.45 * threads);
      float gland = smoothstep(0.16, 0.05, length(vec2(fract(alongRim * 0.42) - 0.5, (e - 0.55 * RIM_LO) / RIM_LO * 2.4)));
      water = mix(water, water * 1.25 + vec3(0.10, 0.07, 0.05) * dot(glint, vec3(0.33)), 0.5 * gland);
      vec3 nWet = normalize(nRim + 0.30 * vec3(tn(vec2(alongRim * 1.3, e * 300.0)) - 0.5, tn(vec2(alongRim * 1.3 + 9.0, e * 300.0 + 5.0)) - 0.5, 0.0));
      water += lightSpecular(nWet, 150.0, shade) * 0.5 * (0.35 + 0.65 * wet);
      water += lightSpecular(nRim, 26.0, shade) * 0.10;
    }
    // (wet in patches, not a bright seam from end to end)
    water += roomSeenByEye(reflect(lookedAlong, nRim), 0.10) * fresnel(nRim.z) * (0.10 + 0.8 * uTears) * smoothstep(0.3, 0.75, wet);
    // (and on that wet edge a point of light or two: not the whole edge shining from end to end, which a
    // lid's does not, but a drop of water with a lamp in it)
    for (int i = 0; i < 2; i++) { vec2 off = vec2((s.x - uLidDrops[i].x) / uLidDrops[i].y, (e - 0.5 * RIM_LO) / (0.5 * RIM_LO)); float drop = exp(-dot(off, off) * 2.5); water += (uDropLight.x < 0.0 ? min(glint, vec3(1.5)) : uDropLight) * uLidDrops[i].z * (drop * drop + 0.1 * drop); }
    // (heavy liner is run along the wet rim itself as well)
    water = mix(water, uLowerLine.rgb * (0.4 + 0.5 * dot(glint, vec3(0.33))), 0.75 * smoothstep(0.5, 1.0, uLowerLine.a) * smoothstep(0.08, 0.2, u));
    lid = mix(lid, water, rim);
    // The tear duct (the punctum). Tears leave the eye by a hole in the rim of each lid, a
    // little way out from the corner: just beside the caruncle, where the lashes stop. The
    // lower one is the one that is seen. It sits on a small pale rise that stands up from the
    // wet rim (the rim is red with blood, the rise has almost none), and the hole itself is
    // dark: a pit, with the lamp catching the wet lip on its far side. The rim is seen nearly
    // edge on, so the round hole in it shows as a flat oval, twice as wide as it is tall.
    vec2 duct = vec2((u - DUCT_AT) * (xOut - xIn), DUCT_DOWN - e) * vec2(1.0, 2.0);   // from its middle: across, and up the picture
    float ductR = length(duct);
    float there = (1.0 - 0.85 * b) * smoothstep(0.02, 0.07, u);            // shut, the rims meet and it is hidden
    float rise = exp(-ductR * ductR / (DUCT_RISE * DUCT_RISE));
    vec2 outward = duct / max(ductR, 1e-4);
    // where the lamp is coming from, in the picture (and failing a lamp, the window)
    vec2 lampFrom = normalize(uLampDir.xy + vec2(1e-3, 2e-3));
    // the rise: paler than the rim it stands on, lit on the side toward the lamp and shaded on the other
    vec3 papilla = mix(lid, vec3(0.84, 0.60, 0.55) * dot(glint, vec3(0.34)) + 0.3 * lid, 0.6);
    papilla *= 1.0 + 0.5 * dot(outward, lampFrom) * smoothstep(0.25, 0.8, ductR / DUCT_RISE) * smoothstep(1.6, 0.9, ductR / DUCT_RISE);
    lid = mix(lid, papilla, 0.85 * rise * rise * there);
    // the hole: dark, and darkest toward the lamp, whose light does not reach down that side of it
    float pit = smoothstep(DUCT_HOLE, 0.55 * DUCT_HOLE, ductR);
    vec3 down = vec3(0.075, 0.014, 0.016) * (0.35 + 0.65 * max(-dot(outward, lampFrom), 0.0)) * dot(glint, vec3(0.33));
    lid = mix(lid, down, 0.96 * pit * there);
    // its lip is wet: one small light on the far side from the lamp, and a fine dark line round the rest
    float fromLip = (ductR - DUCT_HOLE) / (0.22 * DUCT_HOLE);
    float lip = exp(-fromLip * fromLip);
    lid *= 1.0 - 0.38 * lip * there * (1.0 - pit);
    lid += glint * 0.5 * lip * there * pow(max(-dot(outward, lampFrom), 0.0), 3.0) * (0.45 + 0.55 * wet);
    lid *= 1.0 - (0.25 + 0.5 * uLiner) * lidRun * exp(-pow((e - RIM_LO - 0.004) / 0.011, 2.0)) * (1.0 - 0.75 * rise * there);   // lash line just below the rim (it stops for the tear duct)
    col = mix(col, lid, smoothstep(0.004, -0.008, dLo));
    depth = mix(depth, skinDepth, smoothstep(0.004, -0.008, dLo));
    // sparse lower lashes
    float lowX = s.x / (1.0 + lashLeans(max(e - RIM_LO - 0.008, 0.0), 0.3, 0.14, 0.7));        // they fan outward as they fall
    // (their roots are not all on one line: each starts a little above or below its neighbours)
    vec4 lower = lashStroke(lowX + 0.11, e - RIM_LO - 0.02 * (tn(vec2(lowX * 17.0, 7.3)) - 0.5), (15.0 + 6.0 * uLash) * uLashForm.x, LOWER_LASHES * 0.09, LOWER_LASHES * (0.07 + 0.08 * uLash), 0.0058 * (1.0 + 0.6 * uLash), 31.0);
    float lowerWhich = lashWhich;
    lower.x *= smoothstep(0.07, 0.2, u) * smoothstep(1.0, 0.9, u);   // (none nearer the nose than the tear duct)
    col = mix(col, lashLit(lower, shade), lower.x * min((0.6 + 0.35 * uLash) * uLashForm.z, 1.0));
    // the serial number, if this is the lash that carries it: scratched pale along the hair. (A lower lash:
    // they lie against the skin, in focus, where the upper ones stand out toward the lens and are a blur.)
    // The lashes cross each other, and wherever another lies over this one it covers the writing.
    if (uSerial.x > 1.5) {
      float carries = floor((uSerial.y + 0.11) * (15.0 + 6.0 * uLash) * uLashForm.x);
      // (over as much of the hair as it always was: the hair is longer now, and the writing is no bigger for it)
      vec2 q = vec2((lower.y - 0.2) / (0.72 / LOWER_LASHES), 0.5 - 0.44 * lower.z);
      if (abs(lowerWhich - carries) < 0.5 && q.x > 0.0 && q.x < 1.0) {
        float ink = texture2D(tSerial, q).r;
        // (pale on a dark hair, dark on a fair one)
        float fair = smoothstep(0.12, 0.3, dot(col, vec3(0.3, 0.5, 0.2)));
        // (and not paint: the hair's own colour, a shade lighter or darker)
        // (it shows by whatever light is on the lid: the light from overhead as much as the one from the side)
        vec3 mark = mix(col * 2.1 + 0.055 * (uKeyCol * shade.x + uLampCol * lampLit + uTopCol * topLit + uAmbient), col * 0.55, fair);
        col = mix(col, mark, ink * 0.75 * lower.x);
        if (uSerial.z > 0.5) col = mix(col, vec3(1.0, 0.0, 0.6), 0.5 * lower.x);
      }
    }
    depth = mix(depth, skinDepth + 0.15 * lower.y, lower.x);
  }

  // ---------- beyond the corners: plain skin, where the two lids have run into one ----------
  if (pastCorner > 0.0) {
    float crow = crowsFeet(s) * uAge * (0.3 + 0.7 * uAge) * (1.0 + 1.2 * uSquint);
    float hgt = 0.0057 * tn(s * 17.0 + 5.0) - 0.014 * crow;
    vec3 plain = skinLit(s, vec2(dFdx(hgt), dFdy(hgt)) / pixel, vec4(s, 1.0, 1.0), 0.12, 0.92, 1.0, 0.0, shade, vec4(0.0));
    col = mix(col, plain, smoothstep(0.0, 0.16, pastCorner));
    depth = mix(depth, skinDepth, smoothstep(0.0, 0.16, pastCorner));
  }

  // ---------- the eyebrow, and any hair come loose over the face ----------
  // Hair is the colour of the lashes without their mascara, a little lighter; with age some of it goes grey.
  if (s.y > 0.9) {
    vec4 hair = browHair(s, own, pixel);
    vec3 where = browAt(s, own);
    float along = smoothstep(-0.02, 0.06, where.x) * smoothstep(1.02, 0.94, where.x) * step(0.004, where.z);
    // The brow is a pad of hair standing off the skin, not a mark on it. The skin under it is
    // darker for the roots in it; the hairs lie one over another, and those beneath are in the
    // shade of those above; and the whole of it throws a soft shadow down the skin below, away
    // from the window.
    float under = smoothstep(1.25, 0.5, abs(where.y)) * along;
    col *= 1.0 - (0.16 + 0.14 * own.w) * under;
    vec2 thrown = uKeyDir.xy / max(uKeyDir.z, 0.2);
    vec3 lee = browAt(s + thrown * 0.07, own);                // what stands between here and the light
    float shaded = smoothstep(1.3, 0.6, abs(lee.y)) * step(0.004, lee.z) * smoothstep(-0.02, 0.06, lee.x) * smoothstep(1.02, 0.94, lee.x);
    col *= 1.0 - 0.26 * shade.x * shaded * (1.0 - 0.6 * under);
    // each hair's own thin shadow on what lies just under it
    float over = browHair(s + thrown * 0.016, own, pixel).x;
    col *= 1.0 - 0.30 * shade.x * over * along;
    if (hair.x > 0.0) {
      vec3 body = uLashCol * 1.35 + 0.012;
      body = mix(body, vec3(0.42, 0.41, 0.40), step(1.0 - 0.75 * smoothstep(0.55, 1.0, uAge), hair.w) * 0.8);
      body *= 0.8 + 0.5 * hair.z;
      // dark and bedded in at the root, finer and lighter to the tip, and in the shade of the hairs that lie over it
      body *= mix(0.55, 1.15, smoothstep(0.0, 0.7, hair.y)) * (1.0 - 0.45 * over);
      // the upper side of the pad faces the window, the under side is turned from it
      float facing = clamp(0.75 + 0.35 * where.y * sign(uKeyDir.y), 0.4, 1.1);
      vec3 light = (uKeyCol * shade.x * facing + uSweepCol * shade.y);
      // a hair is glossy: the light runs along it in a thin line, brightest where it bends over
      float gleam = pow(max(sin(3.14159265 * clamp(hair.y * 1.15, 0.0, 1.0)), 0.0), 3.0) * (0.4 + 1.2 * hair.z);
      vec3 lit = body * (0.30 + 0.60 * dot(light, vec3(0.33)) + 1.5 * uAmbient) + (light * 0.10 + uEmberCol * 0.04) * gleam;
      col = mix(col, lit, hair.x * 0.93);
      depth = mix(depth, skinDepth + 0.03 + 0.05 * hair.y, hair.x);
    }
  }
  vec2 strand = strayHair(s, pixel);
  if (strand.x > 0.0) {
    vec3 body = (uLashCol * 1.5 + 0.015) * (0.75 + 0.5 * strand.y);
    body = mix(body, vec3(0.42, 0.41, 0.40), step(1.0 - 0.75 * smoothstep(0.55, 1.0, uAge), strand.y) * 0.8);
    vec3 light = uKeyCol * shade.x + uSweepCol * shade.y;
    vec3 lit = body * (0.35 + 0.6 * dot(light, vec3(0.33)) + 1.5 * uAmbient) + light * 0.07;
    col = mix(col, lit, strand.x * 0.8);
    depth = mix(depth, skinDepth + 0.5, strand.x);
  }

  // ---------- upper lashes ----------
  // Rooted along the front of the lid's edge in three ragged rows, they come
  // forward and curl up over the lid, sweeping outward toward the corners. They
  // turn with the lid: as it closes they point at the lens for an instant,
  // foreshortened, and then lie down over the cheek.
  float reach = max(abs(lashTurn), 0.16);
  float ld = lashTurn > 0.0 ? 0.014 - dUp : dUp + 0.9 * edgeW;   // distance along the lash from its root
  if (ld > -0.012 && ld < 0.62 * LASHES_LONG * reach) {
    float lxr = s.x / (1.0 + lashLeans(max(ld, 0.0), 0.42, 0.3, 0.6));             // fan: lashes sweep away from the centre
    float len = lashLong * reach;
    vec4 back = lashStroke(lxr + 0.043, ld + 0.008, (13.0 + 6.0 * uLash) * uLashForm.x, 0.13 * len, 0.11 * len, 0.0052 * lashThick, 23.0);
    vec4 mid = lashStroke(lxr + 0.021, ld, (15.0 + 8.0 * uLash) * uLashForm.x, 0.11 * len, 0.10 * len, 0.0062 * lashThick, 11.0);
    vec4 front = lashStroke(lxr, ld, (23.0 + 9.0 * uLash) * uLashForm.x, 0.17 * len, 0.13 * len, 0.0080 * lashThick, 3.0);
    // (A lash stands out from the lid toward the lens, clear of the shadow the ball throws on the
    // lid behind it (lampHorizon): the lamp, from below, catches it along most of its length. So
    // the upper lashes are lit hairs over a darker lid, and not shapes cut out of it.)
    lampLit = mix(lampOnSkin, lampBase, smoothstep(0.0, 0.22, ld));
    col = mix(col, lashLit(back, shade) * 0.8, back.x * lashEnds * 0.85);
    col = mix(col, lashLit(mid, shade), mid.x * lashEnds * 0.94);
    col = mix(col, lashLit(front, shade), front.x * lashEnds * 0.96);
    lampLit = lampOnSkin;
    // a lash stands further toward the lens the further along it you go
    float lashRoot = faceDepth(vec2(s.x, yUp)) + 0.02;
    depth = mix(depth, lashRoot + 0.22 * back.y, back.x * lashEnds);
    depth = mix(depth, lashRoot + 0.26 * mid.y, mid.x * lashEnds);
    depth = mix(depth, lashRoot + 0.30 * front.y, front.x * lashEnds);
  }

  // ---------- spectacles ----------
  if (uGlasses.x > 0.5) {
    float fd = frameDist(sFace);
    float soften = max(1.5 * pixel, 0.004);
    bool horn = uGlasses.x > 1.5 && uGlasses.x < 2.5;
    bool cut = uGlasses.x > 2.5 && uGlasses.x < 3.5;
    float ld = lensEdge(sFace);
    // The cut lens has no frame about it, but it has an edge: a millimetre and a half of polished
    // glass seen end on, which is dark where it looks into the lens's own thickness and has a bright
    // line where it turns the window's light or the lamp's toward the lens.
    if (cut) {
      float lip = smoothstep(0.035, 0.012, abs(ld + 0.02));
      const float E = 0.01;
      vec2 g = normalize(vec2(lensEdge(sFace + vec2(E, 0.0)) - lensEdge(sFace - vec2(E, 0.0)), lensEdge(sFace + vec2(0.0, E)) - lensEdge(sFace - vec2(0.0, E))) + 1e-5);
      vec3 turned = roomSeenByEye(reflect(lookedAlong, normalize(vec3(0.82 * g, 0.57))), 0.06);
      col = mix(col, col * 0.5 + 0.09 * min(turned, vec3(8.0)) + 0.6 * uAmbient + 0.7 * uLampCol * max(lampOnSkin, 0.1) * max(dot(g, -normalize(uLampDir.xy)), 0.0), lip);
    }
    if (fd < soften) {
      const float E = 0.01;
      vec2 g = vec2(frameDist(sFace + vec2(E, 0.0)) - frameDist(sFace - vec2(E, 0.0)), frameDist(sFace + vec2(0.0, E)) - frameDist(sFace - vec2(0.0, E)));
      g /= max(length(g), 1e-4);
      // (wire is round in section; horn and the bar are flat, with their edges taken off)
      float bevel = horn ? 0.12 : cut ? 0.06 : 0.065;
      float t = clamp(1.0 + fd / bevel, 0.0, 1.0);
      vec3 nF = normalize(vec3(g * t, sqrt(max(1.0 - t * t, 0.03))));
      vec3 room = min(roomSeenByEye(reflect(lookedAlong, nF), 0.03), vec3(9.0));
      lampLit = lampOnSkin;
      vec3 lightF = lightDiffuse(nF, 0.15, shadeSkin);
      vec3 shine = lightSpecular(nF, 70.0, shadeSkin);
      vec3 frame;
      if (horn) {
        // horn, or what passes for it: dark, with paler amber clouds in it, under a polish that mirrors the room
        float cloud = smoothstep(0.45, 0.8, tn(sFace * 1.7 + 3.0 * uSeed)) * (0.6 + 0.4 * tn(sFace * 6.0));
        vec3 body = mix(uGlassCol, uGlassCol * vec3(6.0, 3.2, 1.3) + vec3(0.05, 0.02, 0.0), cloud);
        frame = body * (lightF + 2.2 * uAmbient) + room * (fresnel(nF.z) * 0.9 + 0.012) + shine * 0.5;
      } else if (cut) {
        // dark metal, brushed along its length, with a hair of light let into it near its lower edge
        float brushed = 0.75 + 0.5 * tn(vec2(sFace.x * 1.5, sFace.y * 160.0));
        frame = uGlassCol * brushed * (0.5 * lightF + 0.35 * room + 1.2 * shine + 1.6 * uAmbient);
        float line = exp(-pow((sFace.y - LENS_AT.y - 1.86) / 0.016, 2.0));
        frame += vec3(0.30, 1.0, 0.78) * 1.5 * line * (0.8 + 0.2 * sin(uTime * 1.7));
      } else {
        // bright metal: it has next to no colour of its own, and shows the room, tinted
        frame = uGlassCol * (0.12 * lightF + 0.9 * room + 1.6 * shine);
      }
      float on = smoothstep(soften, -soften, fd);
      col = mix(col, frame, on);
      depth = mix(depth, skinDepth + GLASS_OFF, on);
    }
  }

  // ---------- cigarette smoke drifting between the eye and the lens ----------
  // It is worked out as a fluid, on a sheet of air between the eye and the lens (EyeSmoke.ts): how
  // much smoke is at each point of that sheet, and the marks that smoke was given as it came, which
  // have travelled with it. It is in front of everything, lids and lashes and spectacles alike, and
  // it does not move with the head: it is in the air, and the lens is looking through it.
  // (In three parts, so that the first and the last, which are nearly all of the work, are left undone when
  // there is no smoke: what each sheet holds here; the grain of each, which has to be read for every dot
  // of the picture whether there is smoke or not (see smokeGrain); and what is made of them.)
  vec4 airs[5] = vec4[5](vec4(0.0), vec4(0.0), vec4(0.0), vec4(0.0), vec4(0.0));
  float inside[5] = float[5](0.0, 0.0, 0.0, 0.0, 0.0);
  float besides[5] = float[5](0.0, 0.0, 0.0, 0.0, 0.0);
  if (uEyeSmokeOn > 0.5) {
    vec2 lampWay = normalize(uLampDir.xy + vec2(1e-3, 2e-3));
    for (int i = 0; i < SMOKE_SHEETS; i++) {
      // (the lens takes in less of the air the nearer it is: the sheet is seen larger about the picture's middle)
      vec2 q = uFrame.xy + (screen - uFrame.xy) * (1.0 - SMOKE_AT[i]) + SMOKE_FROM[i];
      airs[i] = smokeAir(q, SMOKE_AT[i], lampWay, inside[i], besides[i]);
    }
  }
  vec2 grains[5];
  grains[0] = smokeGrain(airs[0]);
  grains[1] = smokeGrain(airs[1]);
  grains[2] = smokeGrain(airs[2]);
  grains[3] = smokeGrain(airs[3]);
  grains[4] = smokeGrain(airs[4]);
  if (uEyeSmokeOn > 0.5) {
    vec2 lampWay = normalize(uLampDir.xy + vec2(1e-3, 2e-3));
    // every sheet, at this place in the picture: how much smoke, and how much beside it toward the lamp
    vec2 sheets[5];
    float inAll = 0.0;
    for (int i = 0; i < SMOKE_SHEETS; i++) {
      sheets[i] = vec2(smokeDensity(airs[i], inside[i], SMOKE_AT[i], grains[i]), besides[i]) * vec2(SMOKE_SHARE[i], 1.0);
      inAll += sheets[i].x;
    }
    vec3 roomOnSmoke = (uAmbient * 2.4 + uKeyCol * 0.8 + uSweepCol * 0.6 * shade.y + uEmberCol * 0.5 + uTopCol * 0.4) * vec3(0.92, 0.92, 0.94);
    // (smoke is grey: it gives back a warm lamp's light a good deal less warm than it came)
    vec3 lampOnSmoke = mix(uLampCol, vec3(dot(uLampCol, vec3(0.3, 0.5, 0.2))), 0.6) * 0.62 * vec3(0.95, 0.94, 0.92);
    // The smoke stands between the lamp and the face: where it is thick, the face behind it is in its shade.
    col *= mix(1.0, exp(-1.1 * inAll), 0.55);
    // From the face outward, each sheet over the last. It is breath with smoke in it, thick as milk:
    // where a sheet has smoke, there is smoke to look at and little behind it.
    float nearer = inAll;
    for (int i = 0; i < SMOKE_SHEETS; i++) {
      float density = sheets[i].x;
      nearer -= density;                                     // (what lies between this sheet and the lamp)
      float thick = clamp(1.0 - exp(-SMOKE_HIDES * density), 0.0, 0.97);
      // (it shades itself, and is shaded by the sheets nearer the lamp; and the lamp is brighter on it the nearer it is)
      float between = sheets[i].y * (1.0 + 1.2 * SMOKE_SHARE[i]) + 1.4 * nearer;
      float lit = exp(-0.9 * between);
      float lampNear = min(pow(1.0 / (1.0 - SMOKE_AT[i]), 1.4), 1.8);
      vec3 smoke = roomOnSmoke + lampOnSmoke * lampNear * (0.25 + 0.95 * lit);
      col = mix(col, smoke, thick);
    }
    // And the fog on the lens: the smoke that is too near to be seen as smoke, and all of it together
    // when there is enough. Taken over a wide patch about the middle of the picture, so that it is one
    // even greying and not a shape.
    vec2 mid = (uFrame.xy - uEyeAir.xy) / uEyeAir.zw;
    float haze = 0.0;
    for (int i = 0; i < 6; i++) {
      float turn = 1.047 * float(i);
      haze += smokeAt(mid + vec2(cos(turn), sin(turn)) * (i % 2 == 0 ? 1.1 : 0.5) / uEyeAir.zw).r;
    }
    float fog = min(1.0 - exp(-LENS_FOGS.x * haze / 6.0 - LENS_FOGS.y * uSmoke * uSmokeRise), LENS_FOGS.z);
    col = mix(col, roomOnSmoke * 0.7 + lampOnSmoke * 0.75, fog);
  }

  // alpha carries how far each point stands toward the lens, for the scope's focus
  gl_FragColor = vec4(max(col, 0.0), depth) * uWeight;
}
`;

/** The eye: lids that move as a person's do, around a ray-traced eyeball, with lids and skin lit as surfaces. */
/**
 * A function of the shader, and after it a twin of it that reads its noise at a stated fineness (tn0),
 * named with a 0 on the end: for calling from inside a loop (see tn0).
 */
export function withTwinForLoops(source: string, signature: string): string {
  const from = source.indexOf(signature);
  const to = source.indexOf('\n}\n', from) + 3;
  if (from < 0 || to < 3) throw new Error(`no such function in the shader: ${signature}`);
  const name = signature.slice(0, signature.indexOf('('));
  const twin = source.slice(from, to).replace(name, `${name}0`).replaceAll('tn(', 'tn0(');
  return source.slice(0, to) + twin + source.slice(to);
}

export const eyeFragment =
  FRAG_HEAD.replace(
    'void main() {',
    `${RAY_HELPERS}\n${withTwinForLoops(SKIN_HELPERS, 'vec2 cornerTissue(vec2 p, float mid, float gapH) {')}\nvoid main() {`,
  ) +
  LID_SHADOWS +
  EYEBALL +
  TAIL;
