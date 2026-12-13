import * as THREE from 'three';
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
/** Where the block is in the room: its least corner and its size. */
export const BREATH_BOX = {
  min: new THREE.Vector3(-3.6, 0.8, -5.0),
  size: new THREE.Vector3(11.0, 6.4, 8.2),
};
/** What stands in the air's way: the machine's base, the housing of its main screen, and the block its small screens stand on. */
export const BREATH_SOLIDS: Array<[THREE.Vector3, THREE.Vector3]> = [
  [new THREE.Vector3(-3.2, -1, -2.7), new THREE.Vector3(3.2, 1.0, 1.7)],
  [new THREE.Vector3(-0.85, -1, -0.9), new THREE.Vector3(3.0, 3.2, 1.75)],
  [new THREE.Vector3(-3.25, -1, -2.0), new THREE.Vector3(-0.75, 1.5, -0.6)],
];

/** How a breath is blown, and how the smoke behaves afterwards. Lengths in the room's units, times in seconds. */
export const BREATH = {
  /** How long the breath is let out for. */
  lasts: 1.3,
  /** How fast it leaves the mouth, and how wide the mouth's jet is. */
  speed: 7,
  mouth: 0.26,
  /** How much smoke a second of blowing puts into the air at the mouth, and how warm it is. */
  smoke: 48,
  warmth: 8,
  /** How hard warmth lifts the air, and how hard smoke weighs it down. */
  lifts: 1.1,
  weighs: 0.05,
  /** How strongly air that is turning is kept turning (too much, and it feeds on itself and runs away). */
  curls: 2.2,
  /** How hard air with smoke in it is jostled about (the room's units a second, each second). */
  jostles: 5,
  /** How long the smoke, its warmth and the air's own motion take to die away. */
  smokeFades: 11,
  warmthFades: 4.5,
  airSettles: 6,
  /** The room's own slow draught, which carries everything along once the breath is spent. */
  draught: new THREE.Vector3(-0.2, 0.04, -0.14),
  /** How long after a breath the air is still worth working out. */
  hangs: 30,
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
// (Used for the air's own motion, and for the smoke and warmth in it, which also have the mouth to come from.)
const carryFragment = /* glsl */ `
${common}
uniform highp sampler2D tAir;      // which way the air is going, in cells a second
uniform highp sampler2D tCarried;  // what is being carried
uniform float uDt;
uniform vec4 uKeeps;               // how much of each number is left after this step
uniform vec3 uMouth;               // where the breath comes out, in cells
uniform float uMouthWide;
uniform vec4 uPuts;                // what a second of blowing adds at the mouth
void main() {
  vec3 c = here();
  if (solid(c)) {
    gl_FragColor = vec4(0.0);
    return;
  }
  vec3 going = cell(tAir, c).xyz;
  vec4 carried = breathAt(tCarried, c - uDt * going) * uKeeps;
  vec3 off = (c - uMouth) / uMouthWide;
  carried += uPuts * uDt * exp(-dot(off, off));
  gl_FragColor = carried;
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
uniform vec3 uMouth;
uniform float uMouthWide;
uniform vec4 uPuts;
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
  vec3 off = (c - uMouth) / uMouthWide;
  float put = uPuts.r * uDt * exp(-dot(off, off));
  carried.rg += uPuts.rg / max(uPuts.r, 1e-5) * put;
  // Smoke is marked as it leaves the mouth: when in the breath it came out, and where across the
  // mouth. The marks go with it wherever the air takes it (kept as so much mark to so much smoke,
  // so that they mix as smoke mixes). Whoever draws the smoke can then give it a grain that is
  // the smoke's own: one that travels with it, and is drawn out and folded as it is.
  carried.ba += put * vec2(uMarked, 1.7 * off.y + 1.1 * off.z + 0.6 * off.x);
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
uniform vec3 uMouth;
uniform float uMouthWide;
uniform vec3 uBlown;               // which way and how fast the breath goes, in cells a second (nothing, when none is being let out)
uniform vec2 uLifts;               // how hard warmth lifts, how hard smoke weighs
uniform float uCurls;
uniform vec3 uDraught;
uniform float uSettles;
uniform float uFastest;             // the fastest the air may go, in cells a second
uniform float uJostles;             // how hard smoky air is jostled, in cells a second, each second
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
  // the room's draught takes it, slowly
  going += (uDraught - going) * (1.0 - exp(-uDt / uSettles));
  // and at the mouth the breath is simply what the air is doing: never quite steadily
  vec3 off = (c - uMouth) / uMouthWide;
  float blown = exp(-dot(off, off)) * step(1e-3, length(uBlown));
  // (A breath is not a smooth stream. It comes out rough: buffeted this way and that from one small
  // part of it to the next and from one instant to the next, and it is that roughness, turned into
  // eddies by the air it runs into, that breaks the smoke up into curls and threads.)
  vec3 patch_ = floor(c / 1.6) + floor(uTime * 14.0) * vec3(7.0, 3.0, 5.0);
  vec3 rough = fract(sin(vec3(dot(patch_, vec3(12.99, 78.23, 37.72)), dot(patch_, vec3(39.35, 11.14, 83.16)), dot(patch_, vec3(73.16, 52.24, 9.15)))) * 43758.5453) - 0.5;
  vec3 unsteady = length(uBlown) * (1.1 * rough + 0.25 * vec3(sin(c.y * 1.3 + uTime * 9.0), sin(c.z * 1.7 + uTime * 7.3), sin(c.x * 1.1 + uTime * 11.0)));
  going = mix(going, uBlown + unsteady, clamp(blown * 1.6, 0.0, 1.0));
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
  if (outside(c)) return 0.0;
  if (solid(c)) return mine;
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

export class BreathFluid {
  /** How long ago the last breath began (seconds). */
  private since = Infinity;
  private clock = 0;
  /** (a block newly made is empty) */
  private cleared = true;
  private held = false;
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
  private readonly mouthCell = new THREE.Vector3();
  private readonly blown = new THREE.Vector3();
  /** The way to the window's light, in the room. Set by whoever knows it. */
  readonly toLight = new THREE.Vector3(0.6, 0.5, -0.6).normalize();

  /** mouth: where the smoke leaves the subject. toward: the point it is blown at. */
  constructor(
    private readonly mouth: THREE.Vector3,
    private readonly toward: THREE.Vector3,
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
    this.mouthCell.copy(mouth).sub(BREATH_BOX.min).divide(this.cell);
    const mouthWide = BREATH.mouth / this.cell.x;
    this.carry = material(carryFragment, {
      tAir: { value: null },
      tCarried: { value: null },
      uDt: { value: 0 },
      uKeeps: { value: new THREE.Vector4(1, 1, 1, 1) },
      uMouth: { value: this.mouthCell },
      uMouthWide: { value: mouthWide },
      uPuts: { value: new THREE.Vector4() },
    });
    this.sharp = material(sharpFragment, {
      tAir: { value: null },
      tWas: { value: null },
      tThere: { value: null },
      tBack: { value: null },
      uMarked: { value: 0 },
      uDt: { value: 0 },
      uKeeps: { value: new THREE.Vector4(1, 1, 1, 1) },
      uMouth: { value: this.mouthCell },
      uMouthWide: { value: mouthWide },
      uPuts: { value: new THREE.Vector4() },
    });
    this.turn = material(turningFragment, { tAir: { value: null } });
    this.push = material(pushFragment, {
      tAir: { value: null },
      tSmoke: { value: null },
      tTurning: { value: this.turning.texture },
      uDt: { value: 0 },
      uTime: { value: 0 },
      uMouth: { value: this.mouthCell },
      uMouthWide: { value: mouthWide },
      uBlown: { value: this.blown },
      uLifts: { value: new THREE.Vector2(BREATH.lifts / this.cell.y, BREATH.weighs / this.cell.y) },
      uCurls: { value: BREATH.curls },
      uDraught: { value: BREATH.draught.clone().divide(this.cell) },
      uSettles: { value: BREATH.airSettles },
      uJostles: { value: BREATH.jostles / this.cell.x },
      uFastest: { value: (1.5 * BREATH.speed) / this.cell.x },
    });
    this.gather = material(gathersFragment, { tAir: { value: null } });
    this.press = material(pressureFragment, { tPressure: { value: null }, tGathers: { value: this.gathers.texture } });
    this.yields = material(yieldsFragment, { tPressure: { value: null }, tAir: { value: null } });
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

  /** Whether there is any smoke in the air worth drawing. */
  get active(): boolean {
    return this.since < BREATH.hangs;
  }

  /** Let a breath out. */
  exhale(): void {
    this.since = 0;
    this.held = false;
  }

  /** How hard the subject is blowing, this long after the breath began: 0 not at all .. 1. */
  static blowing(since: number): number {
    if (since < 0 || since > BREATH.lasts) return 0;
    return Math.min(1, since / 0.12) * Math.min(1, (BREATH.lasts - since) / 0.35);
  }

  /** For building: a breath let out and run on to this age (seconds), and left there. */
  hold(renderer: THREE.WebGLRenderer, age: number): void {
    this.clear(renderer);
    this.exhale();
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

  /** Take the air on by so long. Does nothing when there is no breath in it. */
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
    this.step(renderer, Math.min(Math.max(dt, 1e-4), 1 / 30));
  }

  private step(renderer: THREE.WebGLRenderer, dt: number): void {
    this.cleared = false;
    const previous = renderer.getRenderTarget();
    const stage = this.stage;
    this.clock += dt;
    const blowing = BreathFluid.blowing(this.since);
    this.since += dt;

    // the air carries itself
    let u = this.carry.uniforms;
    u.uDt.value = dt;
    u.tAir.value = this.air[0].texture;
    u.tCarried.value = this.air[0].texture;
    (u.uKeeps.value as THREE.Vector4).setScalar(Math.exp(-dt / BREATH.airSettles / 4));
    (u.uPuts.value as THREE.Vector4).set(0, 0, 0, 0);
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
    this.blown
      .copy(this.toward)
      .sub(this.mouth)
      .normalize()
      .multiplyScalar(BREATH.speed * blowing)
      .divide(this.cell);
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

    // the smoke and its warmth go with the air, and more comes from the mouth while the breath lasts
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
    // (the last of it is let go quickly, so that it has thinned to nothing before the block is put away)
    const fades = this.since > BREATH.hangs - BREATH.lastGoes ? BREATH.lastGoes / 4 : BREATH.smokeFades;
    const keeps = Math.exp(-dt / fades);
    (u.uKeeps.value as THREE.Vector4).set(keeps, Math.exp(-dt / BREATH.warmthFades), keeps, keeps);
    (u.uPuts.value as THREE.Vector4).set(BREATH.smoke * blowing, BREATH.warmth * blowing, 0, 0);
    u.uMarked.value = 3 * (this.since - dt);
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
