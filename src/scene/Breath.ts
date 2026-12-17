import * as THREE from 'three';
import { MACHINE, SUBJECT_BACK } from './layout';
import { Stage, fullscreenVertex } from './screen';

// A breath of smoke, as a fluid.
//
// The smoke a subject lets out is not drawn: it is air with smoke in it, and the air is moved. A
// block of the room, from the subject's chair across behind the machine and past it, is cut into
// small cells (a centimetre or so each way). Every cell holds how fast its air is going and which
// way, how much smoke is in it, and how warm it is; and several times a second the whole block is
// taken one step forward the way a fluid goes:
//
//   - the air carries itself, its smoke and its warmth along with it;
//   - warm smoke rises, the breath pushes where it is being blown, and wherever the air is already
//     turning it is helped to keep turning (or the small curls, which are most of what smoke looks
//     like, would be smoothed away by the sum itself);
//   - and then the air is made to go nowhere it cannot: what flows into a cell must flow out of
//     it, and none of it goes through the machine. That one rule is what makes a puff roll up into
//     a ring, curl over the top of the machine, and draw the room's air in behind it.
//
// All of it is done on the graphics card. The block is kept as a picture: its layers, from the
// back of the room to the front, laid side by side as tiles, so that one drawing of that picture
// moves every cell of the block at once. Nothing is worked out while no breath is in the air.
//
// What is seen of it is found by the pass that walks each line of sight through the room's air
// (Shafts.ts): at each step it asks this block how much smoke is there and how much of the
// window's light gets through the rest of the smoke to reach it.

/** The block: how many cells each way, and how its layers are laid out as tiles. */
export const BREATH_GRID = { x: 96, y: 56, z: 72, tilesX: 9, tilesY: 8 };
/** Where the block is in the room: its least corner and its size. (Its floor is the table's top, which nothing goes through.) */
export const BREATH_BOX = {
  // (it is the air about the subject, and goes where they sit)
  min: new THREE.Vector3(-3.6 + SUBJECT_BACK, 0.0, -5.0),
  size: new THREE.Vector3(11.0, 6.4, 8.2),
};
/** What stands in the air's way: the machine's base, the housing of its main screen, and the block its small screens stand on. */
/** How far along the table the machine stands from where its own measure has it (see layout.ts). */
const MACHINE_ALONG = MACHINE.at.x - MACHINE.pivot.x;
export const BREATH_SOLIDS: Array<[THREE.Vector3, THREE.Vector3]> = (
  [
    [new THREE.Vector3(-3.2, -1, -2.7), new THREE.Vector3(3.2, 1.0, 1.7)],
    [new THREE.Vector3(-0.85, -1, -0.9), new THREE.Vector3(3.0, 3.2, 1.75)],
    [new THREE.Vector3(-3.25, -1, -2.0), new THREE.Vector3(-0.75, 1.5, -0.6)],
    // (and the box its bellows stand on, behind the housing)
    [new THREE.Vector3(0.8, -1, -2.6), new THREE.Vector3(3.1, 3.1, -0.9)],
  ] as Array<[THREE.Vector3, THREE.Vector3]>
).map(([least, most]) => [least.setX(least.x + MACHINE_ALONG), most.setX(most.x + MACHINE_ALONG)]);
/**
 * The bellows: the one thing in the room that moves. Their leaves open and close with the subject's
 * breathing, and the air over them goes up and down with them: a little, and only close by. Where they
 * are, how far round them the air is moved, and how much of the leaves' own speed the air takes on.
 */
/**
 * A person is warm, and the air against a warm face is always going up it: slowly, but enough that
 * smoke let go by the mouth does not hang before the eyes. It climbs the face and is gone over the
 * head in a second or two. How far round the head that rising air reaches, and how fast it goes.
 */
export const FACE_WARMS = { above: 0.55, reach: 0.8, rises: 3.3 };
export const BELLOWS = { at: new THREE.Vector3(1.9, 3.75, -1.75), reach: 1.15, takes: 0.35 };

/**
 * The ways smoke is let out. Not everybody smokes alike.
 *   plain    a breath blown out, as most people do it
 *   nervous  short hard puffs, two or three together, got rid of quickly
 *   idle     not blown at all: the mouth is opened and the smoke let go, to rise round the face as a cloud
 *   nose     let down through the nose: two thin streams, side by side, going downward
 */
/**
 * Which way breath comes out of a nose: a little more down than forward (fifty degrees below level),
 * so that with its own warmth lifting it as it goes it travels at about forty-five. (It is blown
 * harder than it was, and is less warm: it went a hand's breadth and turned up.)
 */
export const NOSE_DOWN = { ahead: 1, down: 1.25 };

export type Puff = 'plain' | 'nervous' | 'idle' | 'nose' | 'long';
export const PUFF_KINDS: readonly Puff[] = ['plain', 'nervous', 'idle', 'nose', 'long'];
/**
 * Each kind: how long it lasts in all, in how many separate puffs, how fast it leaves and how wide
 * the stream is, how much smoke a second of it puts in the air and how warm that is, and how rough
 * the stream is (1 an ordinary breath). Lengths in the room's units, times in seconds.
 */
export const PUFFS: Record<
  Puff,
  { lasts: number; puffs: number; speed: number; wide: number; smoke: number; warmth: number; rough: number }
> = {
  plain: { lasts: 1.3, puffs: 1, speed: 7, wide: 0.26, smoke: 48, warmth: 8, rough: 1.1 },
  nervous: { lasts: 1.5, puffs: 3, speed: 11, wide: 0.19, smoke: 60, warmth: 6, rough: 1.5 },
  idle: { lasts: 2.6, puffs: 1, speed: 1.2, wide: 0.42, smoke: 22, warmth: 15, rough: 0.5 },
  nose: { lasts: 1.7, puffs: 1, speed: 6.2, wide: 0.17, smoke: 30, warmth: 2.2, rough: 0.7 },
  // (after a long pull, held: a long slow stream of it, steadier than an ordinary breath and no more smoke a second)
  long: { lasts: 2.5, puffs: 1, speed: 5, wide: 0.3, smoke: 40, warmth: 9, rough: 0.8 },
};
/** Where a breath is sent: aside, clear of the machine's lens, as anybody does who is not trying to give offence; or straight at the lens. */
export type Aim = 'aside' | 'lens';
/** How far to the side of the mouth smoke that is simply let go is let go from, by one keeping it clear of the lens. */
export const IDLE_ASIDE = 0.55;
/**
 * Smoke blown at the lens goes on past it, into the middle of the room and over the machine's own
 * screens: where it is not wanted, for it is the lens it was meant for and the room has smoke
 * enough. It is not let get there. From a little short of the lens on, and anywhere but well to the
 * right of it (where a breath sent aside goes), smoke is thinned away at this rate: so much of it
 * each second. What is seen of a breath blown at the lens is a cloud about the lens, at the edge of
 * the picture, and no more.
 */
export const PAST_THE_LENS = { right: 0.5, thins: 3.5 };
/** A cigarette left burning: the thread of smoke that climbs from it. */
// (This block is far too coarse for the thread itself, which is a few millimetres across: that is
// worked out in a block of its own, five times as fine, over the ashtray (Thread.ts). What comes into
// this one is what the thread has become by the top of that block: loose, slow, already spreading.)
export const THREAD = { speed: 0.7, wide: 0.2, smoke: 0.9, warmth: 2.2, rough: 0.15 };
/** How many streams of smoke there can be at once: two nostrils (or one mouth), and a cigarette left burning. */
const JETS = 3;

/** How the smoke behaves once it is in the air. Lengths in the room's units, times in seconds. */
export const BREATH = {
  /** The fastest a breath leaves anybody: nothing in the room's air goes much faster than this. */
  speed: 11,
  /** How hard warmth lifts the air, and how hard smoke weighs it down. */
  lifts: 1.1,
  weighs: 0.05,
  /** How strongly air that is turning is kept turning (too much, and it feeds on itself and runs away). */
  curls: 2.2,
  /** How hard air with smoke in it is jostled about (the room's units a second, each second). */
  jostles: 5,
  /** How long the smoke, its warmth and the air's own motion take to die away. */
  smokeFades: 7.5,
  warmthFades: 4.5,
  airSettles: 6,
  /** The room's own slow draught, which carries everything along once the breath is spent. */
  draught: new THREE.Vector3(-0.12, 0.04, -0.2),
  /** How long after a breath the air is still worth working out (if no cigarette is burning in it). */
  hangs: 30,
  /** The same, where the room is not drawing it and only the lens has any use for it. */
  unseen: 16,
  /** And how long before that the last of the smoke begins to be let go. */
  lastGoes: 8,
  /** How many times the pressure is gone over at each step. */
  settles: 12,
};

const { x: NX, y: NY, z: NZ, tilesX: TX, tilesY: TY } = BREATH_GRID;
/** The size of the picture the block is kept in. */
export const BREATH_ATLAS = { width: NX * TX, height: NY * TY };

/** Looking the block up from a shader: by a place in it, measured in cells (three ways smoothed), or by the cell itself. */
export const breathLookup = /* glsl */ `
const vec3 GRID = vec3(${NX}.0, ${NY}.0, ${NZ}.0);
const vec2 TILES = vec2(${TX}.0, ${TY}.0);
const vec2 ATLAS = vec2(${NX * TX}.0, ${NY * TY}.0);
vec2 tileOf(float layer) {
  return vec2(mod(layer, TILES.x), floor(layer / TILES.x)) * GRID.xy;
}
vec4 breathAt(highp sampler2D block, vec3 p) {
  p = clamp(p, vec3(0.5), GRID - 0.5);
  float z = p.z - 0.5;
  float below = floor(z);
  float above = min(below + 1.0, GRID.z - 1.0);
  return mix(texture2D(block, (tileOf(below) + p.xy) / ATLAS), texture2D(block, (tileOf(above) + p.xy) / ATLAS), z - below);
}
`;

const common = /* glsl */ `
#define JETS ${JETS}
${breathLookup}
uniform vec3 uCell;                // how big a cell is, in the room's units
uniform vec3 uBoxMin;
uniform vec3 uSolidMin[${BREATH_SOLIDS.length}];
uniform vec3 uSolidMax[${BREATH_SOLIDS.length}];
// the cell this point of the picture is: its middle, in cells
vec3 here() {
  vec2 tile = floor(gl_FragCoord.xy / GRID.xy);
  return vec3(gl_FragCoord.xy - tile * GRID.xy, tile.x + tile.y * TILES.x + 0.5);
}
bool outside(vec3 c) {
  return any(lessThan(c, vec3(0.0))) || any(greaterThan(c, GRID));
}
// whether a cell is inside something solid
bool solid(vec3 c) {
  if (c.y < 0.0) return true;      // (the table's top)
  vec3 w = uBoxMin + c * uCell;
  for (int i = 0; i < ${BREATH_SOLIDS.length}; i++)
    if (all(greaterThan(w, uSolidMin[i])) && all(lessThan(w, uSolidMax[i]))) return true;
  return false;
}
vec4 cell(highp sampler2D block, vec3 c) {
  c = clamp(c, vec3(0.5), GRID - 0.5);
  return texelFetch(block, ivec2(tileOf(floor(c.z)) + floor(c.xy)), 0);
}
`;

// The air carries things with it: what is in a cell now is what was a step upstream a moment ago.
// (Used for the air's own motion, and for the smoke and warmth in it.)
const carryFragment = /* glsl */ `
${common}
uniform highp sampler2D tAir;      // which way the air is going, in cells a second
uniform highp sampler2D tCarried;  // what is being carried
uniform float uDt;
uniform vec4 uKeeps;               // how much of each number is left after this step
void main() {
  vec3 c = here();
  if (solid(c)) {
    gl_FragColor = vec4(0.0);
    return;
  }
  vec3 going = cell(tAir, c).xyz;
  gl_FragColor = breathAt(tCarried, c - uDt * going) * uKeeps;
}
`;

// Carried that way, step after step, smoke is smeared: every step takes a little of each cell's
// smoke and gives it to its neighbours, and in a few seconds a thread of smoke is a fog. So the
// smoke is carried twice: forward a step, and then back again the same step, which ought to
// return it exactly where it began. By how much it has not is the smear, and half of that is
// taken back off. (Never to more or less than was in the cells it came from: or the correction
// would make smoke out of nothing at an edge.)
const sharpFragment = /* glsl */ `
${common}
uniform highp sampler2D tAir;
uniform highp sampler2D tWas;      // the smoke as it was
uniform highp sampler2D tThere;    // carried forward a step
uniform highp sampler2D tBack;     // and carried back again
uniform float uMarked;            // the mark this moment's smoke is given: how far into the breath it is
uniform float uDt;
uniform vec4 uKeeps;
uniform vec3 uJetAt[JETS];         // where each stream of smoke comes out, in cells
uniform float uJetWide[JETS];
uniform vec2 uJetPuts[JETS];       // what a second of it adds there: smoke, and warmth
uniform vec3 uLensAt;              // the machine's lens, in the room
uniform vec3 uSight;               // the way from the subject's face through it
uniform vec2 uPastLens;            // past it, and not this far to its right: how fast smoke is thinned away
void main() {
  vec3 c = here();
  if (solid(c)) {
    gl_FragColor = vec4(0.0);
    return;
  }
  vec4 better = cell(tThere, c) + 0.5 * (cell(tWas, c) - cell(tBack, c));
  vec3 from = c - uDt * cell(tAir, c).xyz;
  vec3 corner = floor(from - 0.5) + 0.5;
  vec4 least = vec4(1e9), most = vec4(-1e9);
  for (int k = 0; k < 8; k++) {
    vec4 one = cell(tWas, corner + vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1)));
    least = min(least, one);
    most = max(most, one);
  }
  vec4 carried = clamp(better, least, most) * uKeeps;
  // (what was blown at the lens and has gone on past it is not let into the middle of the room)
  vec3 fromLens = uBoxMin + c * uCell - uLensAt;
  float past = dot(fromLens, uSight);
  carried *= exp(-uDt * uPastLens.y * smoothstep(-0.7, 0.0, past) * smoothstep(uPastLens.x + 0.3, uPastLens.x - 0.3, fromLens.x));
  for (int i = 0; i < JETS; i++) {
    vec3 off = (c - uJetAt[i]) / uJetWide[i];
    float put = uDt * exp(-dot(off, off));
    carried.rg += uJetPuts[i] * put;
  // Smoke is marked as it leaves the mouth: when in the breath it came out, and where across the
  // mouth. The marks go with it wherever the air takes it (kept as so much mark to so much smoke,
  // so that they mix as smoke mixes). Whoever draws the smoke can then give it a grain that is
  // the smoke's own: one that travels with it, and is drawn out and folded as it is.
    carried.ba += uJetPuts[i].x * put * vec2(uMarked + 3.0 * float(i), 1.7 * off.y + 1.1 * off.z + 0.6 * off.x);
  }
  gl_FragColor = carried;
}
`;

// How much the air is turning at each cell, and about which way.
const turningFragment = /* glsl */ `
${common}
uniform highp sampler2D tAir;
void main() {
  vec3 c = here();
  vec3 r = cell(tAir, c + vec3(1.0, 0.0, 0.0)).xyz, l = cell(tAir, c - vec3(1.0, 0.0, 0.0)).xyz;
  vec3 u = cell(tAir, c + vec3(0.0, 1.0, 0.0)).xyz, d = cell(tAir, c - vec3(0.0, 1.0, 0.0)).xyz;
  vec3 f = cell(tAir, c + vec3(0.0, 0.0, 1.0)).xyz, b = cell(tAir, c - vec3(0.0, 0.0, 1.0)).xyz;
  vec3 turn = 0.5 * vec3((u.z - d.z) - (f.y - b.y), (f.x - b.x) - (r.z - l.z), (r.y - l.y) - (u.x - d.x));
  gl_FragColor = vec4(turn, length(turn));
}
`;

// What pushes the air: warmth, the weight of smoke, the breath itself, the room's draught, and its own turning.
const pushFragment = /* glsl */ `
${common}
uniform highp sampler2D tAir;
uniform highp sampler2D tSmoke;    // r how much smoke, g how warm
uniform highp sampler2D tTurning;
uniform float uDt;
uniform float uTime;
uniform vec3 uJetAt[JETS];
uniform float uJetWide[JETS];
uniform vec3 uJetGoes[JETS];       // which way and how fast each stream goes, in cells a second (nothing, when it is not running)
uniform float uJetRough[JETS];     // how rough it is: 1 an ordinary breath
uniform vec2 uLifts;               // how hard warmth lifts, how hard smoke weighs
uniform float uCurls;
uniform vec3 uDraught;
uniform float uSettles;
uniform float uFastest;             // the fastest the air may go, in cells a second
uniform float uJostles;             // how hard smoky air is jostled, in cells a second, each second
uniform vec3 uPumpAt;               // the bellows, in cells
uniform float uPumpWide;
uniform float uPumpGoes;            // how fast the air over them is going up (or down), in cells a second
uniform vec3 uWarmAt[2];            // where the air is warmed and rises: against the subject's face, and over a cigarette's lit end (in cells)
uniform vec3 uWarmWide[2];
uniform float uWarmRises[2];
void main() {
  vec3 c = here();
  if (solid(c)) {
    gl_FragColor = vec4(0.0);
    return;
  }
  vec3 going = cell(tAir, c).xyz;
  vec2 smoke = cell(tSmoke, c).rg;
  going.y += uDt * (uLifts.x * smoke.g - uLifts.y * smoke.r);
  // air that is turning is pushed round the way it turns, toward where the turning is strongest
  vec4 turn = cell(tTurning, c);
  vec3 toMore = vec3(
    cell(tTurning, c + vec3(1.0, 0.0, 0.0)).a - cell(tTurning, c - vec3(1.0, 0.0, 0.0)).a,
    cell(tTurning, c + vec3(0.0, 1.0, 0.0)).a - cell(tTurning, c - vec3(0.0, 1.0, 0.0)).a,
    cell(tTurning, c + vec3(0.0, 0.0, 1.0)).a - cell(tTurning, c - vec3(0.0, 0.0, 1.0)).a);
  going += uDt * uCurls * cross(toMore / (length(toMore) + 1e-4), turn.xyz);
  // Air with a breath in it is never still. Wherever there is smoke the air is jostled, a little, this
  // way here and that way there, differently from one moment to the next: too small a thing to move
  // the cloud, but enough to wrinkle its layers and tease their edges out into threads.
  vec3 knot = floor(c / 2.4) + floor(uTime * 6.0) * vec3(3.0, 7.0, 5.0);
  vec3 jostle = fract(sin(vec3(dot(knot, vec3(17.13, 61.71, 43.37)), dot(knot, vec3(29.31, 13.97, 71.83)), dot(knot, vec3(53.77, 37.19, 11.03)))) * 43758.5453) - 0.5;
  going += uDt * uJostles * clamp(smoke.r * 5.0, 0.0, 1.0) * jostle;
  // the bellows fan the air just over them, up as they open and down as they close: gently
  vec3 fromPump = (c - uPumpAt) / uPumpWide;
  going.y += (uPumpGoes - going.y) * exp(-dot(fromPump, fromPump)) * (1.0 - exp(-uDt * 1.5)) * step(1e-4, abs(uPumpGoes));
  // and warmed air climbs: against the subject's face, always, and over the lit end of a cigarette
  for (int i = 0; i < 2; i++) {
    if (uWarmRises[i] <= 0.0) continue;
    vec3 fromWarm = (c - uWarmAt[i]) / uWarmWide[i];
    float warmed = exp(-dot(fromWarm, fromWarm));
    going.y += (uWarmRises[i] - going.y) * warmed * (1.0 - exp(-uDt * 3.5));
    // (and it goes straight: what would carry it sideways is held off, in the thick of the column)
    going.xz *= 1.0 - 0.6 * warmed * float(i) * (1.0 - exp(-uDt * 6.0));
  }
  // the room's draught takes it, slowly
  going += (uDraught - going) * (1.0 - exp(-uDt / uSettles));
  // and where smoke is being let out, that stream is simply what the air is doing: never quite steadily
  vec3 patch_ = floor(c / 1.6) + floor(uTime * 14.0) * vec3(7.0, 3.0, 5.0);
  vec3 rough = fract(sin(vec3(dot(patch_, vec3(12.99, 78.23, 37.72)), dot(patch_, vec3(39.35, 11.14, 83.16)), dot(patch_, vec3(73.16, 52.24, 9.15)))) * 43758.5453) - 0.5;
  vec3 sways = vec3(sin(c.y * 1.3 + uTime * 9.0), sin(c.z * 1.7 + uTime * 7.3), sin(c.x * 1.1 + uTime * 11.0));
  for (int i = 0; i < JETS; i++) {
    float fast = length(uJetGoes[i]);
    if (fast < 1e-3) continue;
    vec3 off = (c - uJetAt[i]) / uJetWide[i];
    float blown = exp(-dot(off, off));
    going = mix(going, uJetGoes[i] + fast * uJetRough[i] * (rough + 0.23 * sways), clamp(blown * 1.6, 0.0, 1.0));
  }
  // (A breath is not a smooth stream. It comes out rough: buffeted this way and that from one small
  // part of it to the next and from one instant to the next, and it is that roughness, turned into
  // eddies by the air it runs into, that breaks the smoke up into curls and threads.)
  // (nothing in a room goes faster than the breath that stirred it)
  going *= min(1.0, uFastest / max(length(going), 1e-4));
  gl_FragColor = vec4(going, 0.0);
}
`;

// How much more air is coming into each cell than leaving it (which cannot be: see the next two).
const gathersFragment = /* glsl */ `
${common}
uniform highp sampler2D tAir;
vec3 airAt(vec3 c) {
  return solid(c) ? vec3(0.0) : cell(tAir, c).xyz;
}
void main() {
  vec3 c = here();
  float gathers = 0.5 * (
    airAt(c + vec3(1.0, 0.0, 0.0)).x - airAt(c - vec3(1.0, 0.0, 0.0)).x +
    airAt(c + vec3(0.0, 1.0, 0.0)).y - airAt(c - vec3(0.0, 1.0, 0.0)).y +
    airAt(c + vec3(0.0, 0.0, 1.0)).z - airAt(c - vec3(0.0, 0.0, 1.0)).z);
  gl_FragColor = vec4(gathers, 0.0, 0.0, 0.0);
}
`;

// The pressure that would put that right, found by going over the block again and again: each
// cell takes the mean of its neighbours', less what is gathering in it. The block's own faces are
// open (the room goes on beyond them); nothing passes into a solid.
const pressureLookup = /* glsl */ `
uniform highp sampler2D tPressure;
float pressureAt(vec3 c, float mine) {
  if (solid(c)) return mine;
  if (outside(c)) return 0.0;
  return cell(tPressure, c).r;
}
`;
const pressureFragment = /* glsl */ `
${common}
${pressureLookup}
uniform highp sampler2D tGathers;
void main() {
  vec3 c = here();
  float mine = cell(tPressure, c).r;
  float round =
    pressureAt(c + vec3(1.0, 0.0, 0.0), mine) + pressureAt(c - vec3(1.0, 0.0, 0.0), mine) +
    pressureAt(c + vec3(0.0, 1.0, 0.0), mine) + pressureAt(c - vec3(0.0, 1.0, 0.0), mine) +
    pressureAt(c + vec3(0.0, 0.0, 1.0), mine) + pressureAt(c - vec3(0.0, 0.0, 1.0), mine);
  gl_FragColor = vec4((round - cell(tGathers, c).r) / 6.0, 0.0, 0.0, 0.0);
}
`;

// And the air is pushed from where the pressure is high to where it is low, which leaves it going nowhere it cannot.
const yieldsFragment = /* glsl */ `
${common}
${pressureLookup}
uniform highp sampler2D tAir;
void main() {
  vec3 c = here();
  if (solid(c)) {
    gl_FragColor = vec4(0.0);
    return;
  }
  float mine = cell(tPressure, c).r;
  vec3 going = cell(tAir, c).xyz - 0.5 * vec3(
    pressureAt(c + vec3(1.0, 0.0, 0.0), mine) - pressureAt(c - vec3(1.0, 0.0, 0.0), mine),
    pressureAt(c + vec3(0.0, 1.0, 0.0), mine) - pressureAt(c - vec3(0.0, 1.0, 0.0), mine),
    pressureAt(c + vec3(0.0, 0.0, 1.0), mine) - pressureAt(c - vec3(0.0, 0.0, 1.0), mine));
  // (it slides along a solid's face, and does not go into it)
  if (solid(c + vec3(1.0, 0.0, 0.0))) going.x = min(going.x, 0.0);
  if (solid(c - vec3(1.0, 0.0, 0.0))) going.x = max(going.x, 0.0);
  if (solid(c + vec3(0.0, 1.0, 0.0))) going.y = min(going.y, 0.0);
  if (solid(c - vec3(0.0, 1.0, 0.0))) going.y = max(going.y, 0.0);
  if (solid(c + vec3(0.0, 0.0, 1.0))) going.z = min(going.z, 0.0);
  if (solid(c - vec3(0.0, 0.0, 1.0))) going.z = max(going.z, 0.0);
  gl_FragColor = vec4(going, 0.0);
}
`;

// What the room's light pass is given: how much smoke is in each cell, and how much of the
// window's light gets to it through the smoke that lies between it and the window.
const litFragment = /* glsl */ `
${common}
uniform highp sampler2D tSmoke;
uniform vec3 uToLight;             // the way to the window's light, in cells
uniform float uStops;              // how much light a cell's length of thick smoke stops
void main() {
  vec3 c = here();
  float between = 0.0;
  for (int i = 1; i <= LIT_STEPS; i++) between += breathAt(tSmoke, c + uToLight * (float(i) - 0.5) * 1.5).r;
  vec4 smoke = cell(tSmoke, c);
  // (and where in the breath each cell's smoke came from: see what the mouth puts in)
  gl_FragColor = vec4(smoke.r, exp(-uStops * between * 1.5), smoke.ba / max(smoke.r, 1e-4));
}
`;

interface Jet {
  /** Where it comes out, in the room. */
  at: THREE.Vector3;
  /** The way it goes. */
  way: THREE.Vector3;
  speed: number;
  wide: number;
  smoke: number;
  warmth: number;
  rough: number;
}

export class BreathFluid {
  /** The breath now being let out, or the last one: what kind, and how long ago it began (seconds). */
  private kind: Puff = 'plain';
  private since = Infinity;
  private clock = 0;
  /** (a block newly made is empty) */
  private cleared = true;
  private held = false;
  /** Time owed to the air, while it is being taken forward only every other frame. */
  private owed = 0;
  private skipped = false;
  private readonly stage = new Stage();
  private readonly air: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  /** The smoke: as it is, carried forward a step, carried back again, and as it will be (see sharpFragment). */
  private readonly smoke: THREE.WebGLRenderTarget[];
  private readonly pressure: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly gathers: THREE.WebGLRenderTarget;
  private readonly turning: THREE.WebGLRenderTarget;
  private readonly lit: THREE.WebGLRenderTarget;
  private readonly carry: THREE.ShaderMaterial;
  private readonly sharp: THREE.ShaderMaterial;
  private readonly turn: THREE.ShaderMaterial;
  private readonly push: THREE.ShaderMaterial;
  private readonly gather: THREE.ShaderMaterial;
  private readonly press: THREE.ShaderMaterial;
  private readonly yields: THREE.ShaderMaterial;
  private readonly light: THREE.ShaderMaterial;
  private readonly cell = BREATH_BOX.size.clone().divide(new THREE.Vector3(NX, NY, NZ));
  private readonly jetAt = Array.from({ length: JETS }, () => new THREE.Vector3());
  private readonly jetGoes = Array.from({ length: JETS }, () => new THREE.Vector3());
  private readonly jetWide = new Array<number>(JETS).fill(1);
  private readonly jetRough = new Array<number>(JETS).fill(0);
  private readonly jetPuts = Array.from({ length: JETS }, () => new THREE.Vector2());
  private readonly warmAt = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly warmWide = [new THREE.Vector3(1, 1, 1), new THREE.Vector3(1, 1, 1)];
  private readonly warmRises = [0, 0];
  /** A cigarette left burning in the block, if there is one: where its lit end is. */
  private thread?: THREE.Vector3;
  /** The way to the window's light, in the room. Set by whoever knows it. */
  readonly toLight = new THREE.Vector3(0.6, 0.5, -0.6).normalize();

  /** Where the breath now being let out (or the last) is sent: aside, clear of the lens, or straight at it. */
  private aim: Aim = 'aside';

  /**
   * mouth: where the smoke leaves the subject. aside: the point a breath is blown at by anybody
   * with manners, well clear of the machine's lens. lens: where that lens is, for those without.
   */
  constructor(
    private readonly mouth: THREE.Vector3,
    private readonly aside: THREE.Vector3,
    private readonly lens: THREE.Vector3 = aside,
  ) {
    const target = () =>
      new THREE.WebGLRenderTarget(BREATH_ATLAS.width, BREATH_ATLAS.height, {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        generateMipmaps: false,
      });
    this.air = [target(), target()];
    this.smoke = [target(), target(), target(), target()];
    this.pressure = [target(), target()];
    this.gathers = target();
    this.turning = target();
    this.lit = target();
    const shared = () => ({
      uCell: { value: this.cell },
      uBoxMin: { value: BREATH_BOX.min },
      uSolidMin: { value: BREATH_SOLIDS.map(([least]) => least) },
      uSolidMax: { value: BREATH_SOLIDS.map(([, most]) => most) },
    });
    const material = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, defines = {}) =>
      new THREE.ShaderMaterial({
        vertexShader: fullscreenVertex,
        fragmentShader,
        defines,
        depthTest: false,
        depthWrite: false,
        uniforms: { ...shared(), ...uniforms },
      });
    this.carry = material(carryFragment, {
      tAir: { value: null },
      tCarried: { value: null },
      uDt: { value: 0 },
      uKeeps: { value: new THREE.Vector4(1, 1, 1, 1) },
    });
    this.sharp = material(sharpFragment, {
      tAir: { value: null },
      tWas: { value: null },
      tThere: { value: null },
      tBack: { value: null },
      uMarked: { value: 0 },
      uDt: { value: 0 },
      uKeeps: { value: new THREE.Vector4(1, 1, 1, 1) },
      uJetAt: { value: this.jetAt },
      uJetWide: { value: this.jetWide },
      uJetPuts: { value: this.jetPuts },
      uLensAt: { value: lens },
      uSight: {
        value: lens
          .clone()
          .sub(mouth)
          .add(new THREE.Vector3(0, -0.9, 0))
          .normalize(),
      },
      uPastLens: { value: new THREE.Vector2(PAST_THE_LENS.right, lens === aside ? 0 : PAST_THE_LENS.thins) },
    });
    this.turn = material(turningFragment, { tAir: { value: null } });
    this.push = material(pushFragment, {
      tAir: { value: null },
      tSmoke: { value: null },
      tTurning: { value: this.turning.texture },
      uDt: { value: 0 },
      uTime: { value: 0 },
      uJetAt: { value: this.jetAt },
      uJetWide: { value: this.jetWide },
      uJetGoes: { value: this.jetGoes },
      uJetRough: { value: this.jetRough },
      uLifts: { value: new THREE.Vector2(BREATH.lifts / this.cell.y, BREATH.weighs / this.cell.y) },
      uCurls: { value: BREATH.curls },
      uDraught: { value: BREATH.draught.clone().divide(this.cell) },
      uSettles: { value: BREATH.airSettles },
      uJostles: { value: BREATH.jostles / this.cell.x },
      uPumpAt: { value: new THREE.Vector3() },
      uPumpWide: { value: BELLOWS.reach / this.cell.x },
      uPumpGoes: { value: 0 },
      uWarmAt: { value: this.warmAt },
      uWarmWide: { value: this.warmWide },
      uWarmRises: { value: this.warmRises },
      uFastest: { value: (1.5 * BREATH.speed) / this.cell.x },
    });
    this.gather = material(gathersFragment, { tAir: { value: null } });
    this.press = material(pressureFragment, { tPressure: { value: null }, tGathers: { value: this.gathers.texture } });
    this.yields = material(yieldsFragment, { tPressure: { value: null }, tAir: { value: null } });
    // the air against the subject's face
    this.warmAt[0]
      .copy(mouth)
      .add(new THREE.Vector3(0, FACE_WARMS.above, 0))
      .sub(BREATH_BOX.min)
      .divide(this.cell);
    this.warmWide[0].setScalar(FACE_WARMS.reach / this.cell.x);
    this.warmRises[0] = FACE_WARMS.rises / this.cell.y;
    this.light = material(
      litFragment,
      { tSmoke: { value: null }, uToLight: { value: new THREE.Vector3() }, uStops: { value: 0.3 } },
      { LIT_STEPS: 10 },
    );
  }

  /** The block as the light pass wants it: r how much smoke, g how much of the window's light reaches it, b and a the smoke's own marks. */
  get texture(): THREE.Texture {
    return this.lit.texture;
  }

  /**
   * Whether the room is drawing this air. (Where it is not, a breath is still worked out, for the sake of
   * what the lens sees of it across the eye: but only for as long as that takes.)
   */
  shown = true;

  /** Whether there is any smoke in the air worth working out. */
  get active(): boolean {
    return !!this.thread || this.since < (this.shown ? BREATH.hangs : BREATH.unseen);
  }

  /** Let a breath out, in one way or another, aside or at the lens. */
  exhale(kind: Puff = 'plain', aim: Aim = 'aside'): void {
    this.kind = kind;
    this.aim = aim;
    this.since = 0;
    this.held = false;
  }

  /** The bellows: where they are in the room, and how fast their leaves are rising just now (the room's units a second; falling, below 0). */
  setBellows(at: THREE.Vector3, rising: number): void {
    (this.push.uniforms.uPumpAt.value as THREE.Vector3).copy(at).sub(BREATH_BOX.min).divide(this.cell);
    this.push.uniforms.uPumpGoes.value = (BELLOWS.takes * rising) / this.cell.y;
  }

  /** How long ago the last breath was let out (seconds). */
  get sinceBreath(): number {
    return this.since;
  }

  /** Which way the air in the block is going, cell by cell (in cells a second), laid out as the smoke is. */
  get airTexture(): THREE.Texture {
    return this.air[0].texture;
  }

  /** How big one cell of the block is, in the room's units. */
  get cellSize(): THREE.Vector3 {
    return this.cell;
  }

  /** Take the air on by one step of so long, whether or not anything is in it: for whoever is running it by hand. */
  advance(renderer: THREE.WebGLRenderer, dt: number): void {
    this.step(renderer, dt);
  }

  /**
   * Run the air on by so many seconds at once, as it stands: so that when it is first seen it has
   * been going for a while, and is not an empty room that smoke is only now coming into.
   */
  run(renderer: THREE.WebGLRenderer, seconds: number): void {
    for (let t = 0; t < seconds; t += 1 / 30) this.step(renderer, 1 / 30);
  }

  /** Empty the block. */
  empty(renderer: THREE.WebGLRenderer): void {
    this.clear(renderer);
  }

  /** A cigarette's smoke comes into this air here, where its own fine block lets it go (or, with nothing given, there is none). */
  setThread(at?: THREE.Vector3): void {
    this.thread = at?.clone();
  }

  /** How hard smoke of this kind is being let out, this long after it began: 0 not at all .. 1. */
  static blowing(since: number, kind: Puff = 'plain'): number {
    const { lasts, puffs } = PUFFS[kind];
    if (since < 0 || since > lasts) return 0;
    // (one breath, or several short ones with a catch of the breath between)
    const each = lasts / puffs;
    const into = since % each;
    const on = puffs > 1 ? 0.55 * each : each;
    if (into > on) return 0;
    return Math.min(1, into / 0.12) * Math.min(1, (on - into) / Math.min(0.35, 0.4 * on));
  }

  /**
   * The streams of smoke a breath of this kind is, this long after it began. A mouth is one; a
   * nose is two, a little apart and going down; and let go without blowing, it barely moves at all,
   * and what moves it is its own warmth.
   */
  jetsFor(kind: Puff, since: number, aim: Aim = this.aim): Jet[] {
    const blowing = BreathFluid.blowing(since, kind);
    if (blowing <= 0) return [];
    const p = PUFFS[kind];
    const atLens = aim === 'lens';
    const ahead = (atLens ? this.lens : this.aside).clone().sub(this.mouth).normalize();
    // (which side is "aside": the side the breath is sent to by one who is sending it clear of the lens)
    const facing = this.lens.clone().sub(this.mouth).setY(0).normalize();
    const side = this.aside.clone().sub(this.mouth).setY(0).normalize();
    const across = side.addScaledVector(facing, -side.dot(facing));
    if (across.lengthSq() < 1e-6) across.crossVectors(facing, new THREE.Vector3(0, 1, 0));
    across.normalize();
    const jet = (at: THREE.Vector3, way: THREE.Vector3): Jet => ({
      at,
      way: way.normalize(),
      speed: p.speed * blowing,
      wide: p.wide,
      smoke: p.smoke * blowing,
      warmth: p.warmth * blowing,
      rough: p.rough,
    });
    if (kind === 'nose') {
      // (the nostrils: just above the mouth, a finger's breadth apart, each stream going down and a little out)
      const nose = this.mouth
        .clone()
        .add(new THREE.Vector3(0, 0.22, 0))
        .addScaledVector(ahead, 0.08);
      // (and, unless it is meant for the lens, the head is turned a little aside to do it)
      return [-1, 1].map((nostril) =>
        jet(
          nose.clone().addScaledVector(across, 0.15 * nostril),
          // (down and forward: the way a nose points)
          ahead
            .clone()
            .setY(0)
            .normalize()
            .multiplyScalar(NOSE_DOWN.ahead)
            .add(new THREE.Vector3(0, -NOSE_DOWN.down, 0))
            .addScaledVector(across, 0.12 * nostril + (atLens ? 0 : 0.3)),
        ),
      );
    }
    if (kind === 'idle')
      // (let go from the corner of the mouth, on the side away from the lens, to climb beside the face
      // and not across the eyes: unless it is meant for the lens)
      return [
        jet(
          this.mouth.clone().addScaledVector(across, atLens ? 0 : IDLE_ASIDE),
          ahead
            .clone()
            .multiplyScalar(0.55)
            .add(new THREE.Vector3(0, 0.8, 0)),
        ),
      ];
    if (kind === 'nervous') {
      // (each puff goes a little differently from the last: down and aside, to be rid of it)
      const which = Math.floor(since / (p.lasts / p.puffs));
      return [
        jet(
          this.mouth.clone(),
          ahead
            .clone()
            .add(new THREE.Vector3(0, -0.12 - 0.07 * which, 0))
            .addScaledVector(across, 0.16 * (which - 1)),
        ),
      ];
    }
    return [jet(this.mouth.clone(), ahead)];
  }

  /** For building: a breath let out into still air and run on to this age (seconds), and left there. */
  hold(renderer: THREE.WebGLRenderer, age: number, kind: Puff = 'plain', aim: Aim = 'aside'): void {
    this.clear(renderer);
    this.exhale(kind, aim);
    for (let t = 0; t < age; t += 1 / 60) this.step(renderer, 1 / 60);
    this.held = true;
  }

  private clear(renderer: THREE.WebGLRenderer): void {
    const previous = renderer.getRenderTarget();
    const colour = renderer.getClearColor(new THREE.Color()),
      alpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    for (const target of [...this.air, ...this.smoke, ...this.pressure, this.gathers, this.turning, this.lit]) {
      renderer.setRenderTarget(target);
      renderer.clear();
    }
    renderer.setClearColor(colour, alpha);
    renderer.setRenderTarget(previous);
    this.cleared = true;
  }

  /** Take the air on by so long. Does nothing when there is no smoke in it and none coming. */
  update(renderer: THREE.WebGLRenderer, dt: number): void {
    if (this.held) {
      // (held still, for looking at: but the light may have moved)
      const previous = renderer.getRenderTarget();
      this.relight(renderer);
      renderer.setRenderTarget(previous);
      return;
    }
    if (!this.active) {
      // (the last of it has gone: empty the block, once, so that nothing stale is ever drawn)
      if (!this.cleared) this.clear(renderer);
      return;
    }
    // (With only a cigarette's thread in the air, which climbs slowly, every other frame is enough: a
    // breath is quick, and is followed frame by frame.)
    if (this.since > BREATH.hangs) {
      this.skipped = !this.skipped;
      if (this.skipped) {
        this.owed += dt;
        return;
      }
      dt += this.owed;
      this.owed = 0;
    }
    this.step(renderer, Math.min(Math.max(dt, 1e-4), 1 / 24));
  }

  private setJets(jets: Jet[]): void {
    for (let i = 0; i < JETS; i++) {
      const jet = jets[i];
      if (!jet) {
        this.jetGoes[i].set(0, 0, 0);
        this.jetPuts[i].set(0, 0);
        this.jetWide[i] = 1;
        continue;
      }
      this.jetAt[i].copy(jet.at).sub(BREATH_BOX.min).divide(this.cell);
      this.jetGoes[i].copy(jet.way).multiplyScalar(jet.speed).divide(this.cell);
      this.jetWide[i] = jet.wide / this.cell.x;
      this.jetRough[i] = jet.rough;
      this.jetPuts[i].set(jet.smoke, jet.warmth);
    }
  }

  private step(renderer: THREE.WebGLRenderer, dt: number): void {
    this.cleared = false;
    const previous = renderer.getRenderTarget();
    const stage = this.stage;
    this.clock += dt;
    // what is letting smoke out at this moment: the breath, and the cigarette left burning
    const jets = this.jetsFor(this.kind, this.since);
    if (this.thread) jets.push({ at: this.thread, way: new THREE.Vector3(0, 1, 0), ...THREAD });
    this.setJets(jets);
    this.since += dt;

    // the air carries itself
    let u = this.carry.uniforms;
    u.uDt.value = dt;
    u.tAir.value = this.air[0].texture;
    u.tCarried.value = this.air[0].texture;
    (u.uKeeps.value as THREE.Vector4).setScalar(Math.exp(-dt / BREATH.airSettles / 4));
    stage.draw(renderer, this.carry, this.air[1]);

    // how it is turning
    this.turn.uniforms.tAir.value = this.air[1].texture;
    stage.draw(renderer, this.turn, this.turning);

    // what pushes it
    u = this.push.uniforms;
    u.uDt.value = dt;
    u.uTime.value = this.clock;
    u.uCurls.value = BREATH.curls;
    u.uJostles.value = BREATH.jostles / this.cell.x;
    u.uFastest.value = (1.5 * BREATH.speed) / this.cell.x;
    u.tAir.value = this.air[1].texture;
    u.tSmoke.value = this.smoke[0].texture;
    stage.draw(renderer, this.push, this.air[0]);

    // and it is made to go nowhere it cannot
    this.gather.uniforms.tAir.value = this.air[0].texture;
    stage.draw(renderer, this.gather, this.gathers);
    for (let i = 0; i < BREATH.settles; i++) {
      this.press.uniforms.tPressure.value = this.pressure[0].texture;
      stage.draw(renderer, this.press, this.pressure[1]);
      this.pressure.reverse();
    }
    u = this.yields.uniforms;
    u.tPressure.value = this.pressure[0].texture;
    u.tAir.value = this.air[0].texture;
    stage.draw(renderer, this.yields, this.air[1]);
    this.air.reverse();

    // the smoke and its warmth go with the air, and more comes from wherever it is being let out
    // (carried forward, carried back, and the smear between the two taken off: see sharpFragment)
    const [was, there, back, next] = this.smoke;
    u = this.carry.uniforms;
    u.tAir.value = this.air[0].texture;
    (u.uKeeps.value as THREE.Vector4).setScalar(1);
    u.tCarried.value = was.texture;
    stage.draw(renderer, this.carry, there);
    u.uDt.value = -dt;
    u.tCarried.value = there.texture;
    stage.draw(renderer, this.carry, back);
    u = this.sharp.uniforms;
    u.uDt.value = dt;
    u.tAir.value = this.air[0].texture;
    u.tWas.value = was.texture;
    u.tThere.value = there.texture;
    u.tBack.value = back.texture;
    // (the last of a breath is let go quickly, so that it has thinned to nothing before the block is put
    // away: unless a cigarette is burning, when the block is never put away)
    const going = !this.thread && this.since > BREATH.hangs - BREATH.lastGoes;
    const keeps = Math.exp(-dt / (going ? BREATH.lastGoes / 4 : BREATH.smokeFades));
    (u.uKeeps.value as THREE.Vector4).set(keeps, Math.exp(-dt / BREATH.warmthFades), keeps, keeps);
    u.uMarked.value = 0.7 * this.clock;
    stage.draw(renderer, this.sharp, next);
    this.smoke[0] = next;
    this.smoke[3] = was;

    this.relight(renderer);
    renderer.setRenderTarget(previous);
  }

  /** How the window's light gets through the smoke as it now lies. */
  private relight(renderer: THREE.WebGLRenderer): void {
    const u = this.light.uniforms;
    u.tSmoke.value = this.smoke[0].texture;
    (u.uToLight.value as THREE.Vector3).copy(this.toLight).divide(this.cell).normalize();
    this.stage.draw(renderer, this.light, this.lit);
  }
}
