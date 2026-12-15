import * as THREE from 'three';
import { BREATH_BOX, type BreathFluid, breathLookup } from './Breath';
import { Stage, fullscreenVertex } from './screen';

// The thread of smoke from a cigarette left burning.
//
// It is a thin thing: a few millimetres across where it leaves the lit end, and for a hand's
// length above that. The room's own block of air (Breath.ts) is cut a centimetre to a cell, and
// cannot hold anything so fine: whatever is put into it is at once a cell wide, and a thread
// becomes a column. So the thread has a block of its own, small and five times as finely cut,
// standing over the ashtray: a little way round the lit end, and up as far as a thread stays a
// thread. It is worked out the same way the room's is (the air carries itself and its smoke; warm
// smoke rises; and the air goes nowhere it cannot), and the room's air blows through it: what the
// room's fluid says the air is doing there, sideways, this block's air does too. So a breath
// sent that way bends the thread, and the draught leans it.
//
// At the top of its block the thread is let go, and the room's fluid takes the smoke on from there
// as the loose, spreading thing it has by then become.

/**
 * The block: how many cells each way, and how its layers are laid out as tiles. Across and up, five
 * to one of the room's cells. From front to back they are three times as coarse: that is the way the
 * examiner looks through the block, and how finely the smoke is cut along the line of sight is not
 * seen. (Cut as finely that way as the others, the block was three times the work, and it showed in
 * how fast the picture was drawn.)
 */
export const THREAD_GRID = { x: 217, y: 143, z: 22, tilesX: 6, tilesY: 4 };
/**
 * How big the block is, how far below the cigarette's lit end it starts, how much of it lies to the
 * lit end's left, and how much behind it (away from the examiner). The room's draught goes back and to
 * the left, and the smoke must have room to drift that way before it comes to a side of the block: with
 * the block nine centimetres from front to back and the lit end in the middle of it, the smoke was at
 * the back of it in a few seconds, and was thinned away there before it had risen a hand's breadth.
 */
export const THREAD_BOX = { size: new THREE.Vector3(5.0, 3.3, 1.5), below: 0.12, left: 2.5, back: 0.95 };

/** How the thread behaves. Lengths in the room's units (a tenth of a metre), times in seconds. */
export const THREAD_SMOKE = {
  /** How wide the lit end is (three millimetres), how fast the smoke leaves it, and how much smoke and warmth a second of burning gives. */
  wide: 0.024,
  speed: 0.5,
  smoke: 5,
  warmth: 6,
  /** How hard warmth lifts the air; and the fastest the air goes (a thread climbs at a walking finger's pace, not a jet's). */
  lifts: 0.45,
  fastest: 1.1,
  /** How long smoke and warmth last, left to themselves. */
  // (the warmth is kept long enough for the smoke to go on climbing to the top of its block, where the
  // room's fluid takes it on: losing it in three seconds, the smoke stalled and hung a hand's breadth up)
  fades: 18,
  warmthFades: 8,
  /** How hard the room's slow air currents push it sideways (the room's units a second, each second). */
  currents: 0.03,
  /**
   * How hard the air stirs it, once it is clear of the lit end: and how far above the lit end that
   * begins (two or three centimetres), and by what height it is in full (six). Below that it is a
   * thread; above, it is drawn out into wisps and spread wide.
   */
  // (It is the air of a shut room, and gentle: eddies of a centimetre or two a second, that turn over
  // in ten seconds and more. Stirred five times as hard, the smoke was in a gale. What disturbs it is
  // somebody's breath across the table: see takes.)
  wanders: 0.085,
  /** How long the air takes to come to rest of itself, with nothing stirring it. */
  rests: 2.5,
  wavers: [0.25, 0.6],
  /** How much of the room's sideways air this block's air takes on, and how quickly. */
  takes: 0.32,
  follows: 1.2,
  /** How many times the pressure is gone over at each step. */
  settles: 6,
};

/** The block is taken on one frame in so many: it is a large one, and its smoke is slow. */
export const THREAD_EVERY = 3;

const { x: NX, y: NY, z: NZ, tilesX: TX, tilesY: TY } = THREAD_GRID;
/** The size of the picture the block is kept in. */
export const THREAD_ATLAS = { width: NX * TX, height: NY * TY };

/** Looking the thread's block up from a shader, by a place in it measured in cells. */
export const threadLookup = /* glsl */ `
const vec3 THREAD_GRID = vec3(${NX}.0, ${NY}.0, ${NZ}.0);
const vec2 THREAD_TILES = vec2(${TX}.0, ${TY}.0);
const vec2 THREAD_ATLAS = vec2(${NX * TX}.0, ${NY * TY}.0);
vec2 threadTile(float layer) {
  return vec2(mod(layer, THREAD_TILES.x), floor(layer / THREAD_TILES.x)) * THREAD_GRID.xy;
}
vec4 threadAt(highp sampler2D block, vec3 p) {
  p = clamp(p, vec3(0.5), THREAD_GRID - 0.5);
  float z = p.z - 0.5;
  float below = floor(z);
  float above = min(below + 1.0, THREAD_GRID.z - 1.0);
  return mix(texture2D(block, (threadTile(below) + p.xy) / THREAD_ATLAS), texture2D(block, (threadTile(above) + p.xy) / THREAD_ATLAS), z - below);
}
// (The same, from the one layer the place is in: half the looking up, for whoever steps through the
// block from front to back a layer at a time and has no use for what lies between two layers.)
vec4 threadInLayer(highp sampler2D block, vec3 p) {
  p = clamp(p, vec3(0.5), THREAD_GRID - 0.5);
  return texture2D(block, (threadTile(floor(p.z)) + p.xy) / THREAD_ATLAS);
}
`;

const common = /* glsl */ `
${threadLookup}
// the cell this point of the picture is: its middle, in cells
vec3 here() {
  vec2 tile = floor(gl_FragCoord.xy / THREAD_GRID.xy);
  return vec3(gl_FragCoord.xy - tile * THREAD_GRID.xy, tile.x + tile.y * THREAD_TILES.x + 0.5);
}
bool outside(vec3 c) {
  return any(lessThan(c, vec3(0.0))) || any(greaterThan(c, THREAD_GRID));
}
vec4 cell(highp sampler2D block, vec3 c) {
  c = clamp(c, vec3(0.5), THREAD_GRID - 0.5);
  return texelFetch(block, ivec2(threadTile(floor(c.z)) + floor(c.xy)), 0);
}
`;

const carryFragment = /* glsl */ `
${common}
uniform highp sampler2D tAir;
uniform highp sampler2D tCarried;
uniform float uDt;
uniform vec4 uKeeps;
void main() {
  vec3 c = here();
  gl_FragColor = threadAt(tCarried, c - uDt * cell(tAir, c).xyz) * uKeeps;
}
`;

// (carried forward and back, and half the smear between the two taken off: as in Breath.ts. A thread
// two cells wide would not last a second otherwise.)
const sharpFragment = /* glsl */ `
${common}
uniform highp sampler2D tAir;
uniform highp sampler2D tWas;
uniform highp sampler2D tThere;
uniform highp sampler2D tBack;
uniform float uDt;
uniform vec4 uKeeps;
uniform vec3 uTipAt;               // the lit end, in cells
uniform float uTipWide;
uniform vec2 uPuts;                // what a second of burning adds there: smoke, and warmth
void main() {
  vec3 c = here();
  vec4 better = cell(tThere, c) + 0.5 * (cell(tWas, c) - cell(tBack, c));
  vec3 corner = floor(c - uDt * cell(tAir, c).xyz - 0.5) + 0.5;
  vec4 least = vec4(1e9), most = vec4(-1e9);
  for (int k = 0; k < 8; k++) {
    vec4 one = cell(tWas, corner + vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1)));
    least = min(least, one);
    most = max(most, one);
  }
  vec4 carried = clamp(better, least, most) * uKeeps;
  // (it is let go as it comes to the top of the block: the room's fluid has it from there)
  carried *= smoothstep(THREAD_GRID.y - 1.0, THREAD_GRID.y - 14.0, c.y);
  // (and it thins away well before it comes to a side: there is no wall there for it to stop at)
  vec2 toSide = min(c.xz, THREAD_GRID.xz - c.xz);
  carried *= mix(exp(-uDt * 3.0), 1.0, smoothstep(1.0, 9.0, min(toSide.x, 3.0 * toSide.y)));
  vec3 off = (c - uTipAt) / uTipWide;
  carried.rg += uPuts * uDt * exp(-dot(off, off));
  gl_FragColor = carried;
}
`;

const pushFragment = /* glsl */ `
${common}
${breathLookup}
uniform highp sampler2D tAir;
uniform highp sampler2D tSmoke;      // r how much smoke, g how warm
uniform highp sampler2D tRoomAir;    // the room's own air, which blows through this block
uniform vec3 uRoomMin;
uniform vec3 uRoomSize;
uniform vec3 uRoomCell;
uniform vec3 uBoxMin;
uniform vec3 uCell;
uniform float uDt;
uniform float uTime;
uniform vec3 uTipAt;
uniform float uTipWide;
uniform float uTipGoes;              // how fast the smoke leaves the lit end, in cells a second
uniform float uLifts;
uniform float uWanders;
uniform float uCurrents;             // how hard the room's slow currents push it sideways, in cells a second, each second
uniform vec2 uWavers;                // where above the lit end it begins to waver, and where it is breaking up (cells)
uniform float uTakes;
uniform float uFollows;
uniform float uFastest;
void main() {
  vec3 c = here();
  vec3 going = cell(tAir, c).xyz;
  vec2 smoke = cell(tSmoke, c).rg;
  going.y += uDt * uLifts * smoke.g;
  // It climbs straight, a line, for two or three centimetres. Above that the air has it.
  // The stirring of the air: slow eddies, ten centimetres across and four, turning over one another
  // and never twice the same. Each part of it goes only across itself (what pushes along x does not
  // change along x), so it gathers the smoke nowhere and thins it nowhere: it draws it out, into
  // sheets and then into threads, which is what a wisp is. (It was jostled before, by a different
  // random push in every centimetre of it and only where the smoke was: and that balled it up.)
  const float WIDE = 6.2832 / 46.0, CLOSE = 6.2832 / 19.0;
  // (measured in the cells across: a cell from front to back is so many of those)
  float deep = uCell.z / uCell.x;
  vec3 e = c * vec3(1.0, 1.0, deep);
  vec3 slow = uTime * vec3(0.09, 0.12, 0.07), quick = uTime * vec3(0.17, 0.14, 0.2);
  vec3 stirs = vec3(
    sin(WIDE * e.z + slow.x) + cos(WIDE * e.y + 1.7 + slow.y),
    sin(WIDE * e.x + 2.9 - slow.z) + cos(WIDE * e.z + 0.6 + slow.x),
    sin(WIDE * e.y + 4.1 + slow.y) + cos(WIDE * e.x + 3.3 - slow.z));
  stirs += 0.6 * vec3(
    sin(CLOSE * e.z + 1.1 - quick.x) + cos(CLOSE * e.y + 5.2 + quick.y),
    sin(CLOSE * e.x + 0.4 + quick.z) + cos(CLOSE * e.z + 2.2 - quick.x),
    sin(CLOSE * e.y + 3.6 - quick.y) + cos(CLOSE * e.x + 1.9 + quick.z));
  going += uDt * uWanders * smoothstep(uWavers.x, uWavers.y, c.y - uTipAt.y) * stirs * vec3(1.0, 0.45, 1.0 / deep);
  // No room's air is still. Slow currents cross it, this way at one height and that way at another,
  // shifting all the time: far too gentle to feel, and enough to bend a thread of smoke into a long
  // lazy S that never keeps its shape. (Hardly at all just over the lit end, and more the higher.)
  float high = c.y - uTipAt.y;
  vec2 current = vec2(
    sin(high * 0.11 + uTime * 0.9) + 0.6 * sin(high * 0.23 - uTime * 1.7 + 1.3),
    sin(high * 0.13 - uTime * 0.7 + 2.1) + 0.6 * sin(high * 0.29 + uTime * 1.3 + 0.4));
  going.xz += uDt * uCurrents * smoothstep(0.1 * uWavers.x, 1.2 * uWavers.x, high) * current * vec2(1.0, 1.0 / deep);
  // the room's air blows through it: sideways, this air goes as the room's does here
  // (the room's worked air is the air about the subject: where this block is outside it, there is none of it to take)
  vec3 inRoom = (uBoxMin + c * uCell - uRoomMin) / uRoomSize;
  float roomHas = step(0.0, min(min(inRoom.x, inRoom.y), inRoom.z)) * step(max(max(inRoom.x, inRoom.y), inRoom.z), 1.0);
  vec3 wind = roomHas * breathAt(tRoomAir, inRoom * GRID).xyz * uRoomCell / uCell * uTakes;
  // (not just over the lit end, where it is hottest and goes straightest)
  going.xz += (wind.xz - going.xz) * (1.0 - exp(-uDt / uFollows)) * smoothstep(0.3 * uWavers.x, uWavers.x, c.y - uTipAt.y);
  // (and there, what would carry it sideways dies away: a thread just off a cigarette is a plumb line)
  going.xz *= mix(exp(-uDt * 2.5), 1.0, smoothstep(0.0, uWavers.x, c.y - uTipAt.y));
  // and at the lit end the smoke simply leaves, upward
  vec3 off = (c - uTipAt) / uTipWide;
  going = mix(going, vec3(0.0, uTipGoes, 0.0), clamp(1.5 * exp(-dot(off, off)), 0.0, 1.0));
  going *= min(1.0, uFastest / max(length(going * vec3(1.0, 1.0, deep)), 1e-4));
  gl_FragColor = vec4(going, 0.0);
}
`;

const gathersFragment = /* glsl */ `
${common}
uniform highp sampler2D tAir;
vec3 airAt(vec3 c) {
  return c.y < 0.0 ? vec3(0.0) : cell(tAir, c).xyz;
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

// (the block's sides and top are open, for the room goes on beyond them; its floor is not)
// (The cells are not cubes: see THREAD_GRID. The air's speed is kept in cells a second, each way in
// that way's own cells, so carrying is as it would be for cubes. Where it matters is here: pressure
// pushes less across a long cell than a short one, as the square of how much longer.)
const pressureLookup = /* glsl */ `
uniform highp sampler2D tPressure;
uniform float uSlack;        // (a cell's size across) / (its size from front to back), squared
float pressureAt(vec3 c, float mine) {
  if (c.y < 0.0) return mine;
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
    uSlack * (pressureAt(c + vec3(0.0, 0.0, 1.0), mine) + pressureAt(c - vec3(0.0, 0.0, 1.0), mine));
  gl_FragColor = vec4((round - cell(tGathers, c).r) / (4.0 + 2.0 * uSlack), 0.0, 0.0, 0.0);
}
`;
const yieldsFragment = /* glsl */ `
${common}
${pressureLookup}
uniform highp sampler2D tAir;
void main() {
  vec3 c = here();
  float mine = cell(tPressure, c).r;
  vec3 going = cell(tAir, c).xyz - 0.5 * vec3(
    pressureAt(c + vec3(1.0, 0.0, 0.0), mine) - pressureAt(c - vec3(1.0, 0.0, 0.0), mine),
    pressureAt(c + vec3(0.0, 1.0, 0.0), mine) - pressureAt(c - vec3(0.0, 1.0, 0.0), mine),
    uSlack * (pressureAt(c + vec3(0.0, 0.0, 1.0), mine) - pressureAt(c - vec3(0.0, 0.0, 1.0), mine)));
  if (c.y < 1.0) going.y = max(going.y, 0.0);
  gl_FragColor = vec4(going, 0.0);
}
`;

// What the room's light pass is given: how much smoke is in each cell, and how much of the window's
// light gets to it through the rest of the thread.
const litFragment = /* glsl */ `
${common}
uniform highp sampler2D tSmoke;
uniform vec3 uToLight;             // the way to the window's light, in cells
uniform float uStops;
void main() {
  vec3 c = here();
  float between = 0.0;
  for (int i = 1; i <= 6; i++) between += threadAt(tSmoke, c + uToLight * (float(i) - 0.5) * 1.5).r;
  gl_FragColor = vec4(cell(tSmoke, c).r, exp(-uStops * between * 1.5), 0.0, 1.0);
}
`;

export class ThreadFluid {
  /** Whether the cigarette is burning in air that is being worked out and drawn. */
  on = false;
  /** Where the block is in the room: its least corner. */
  readonly min = new THREE.Vector3();
  /** Where the thread is let go, at the top of the block: the room's fluid takes the smoke on from here. */
  readonly top = new THREE.Vector3();
  private clock = 0;
  private cleared = true;
  private owed = 0;
  private waited = 0;
  private readonly stage = new Stage();
  private readonly air: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly smoke: THREE.WebGLRenderTarget[];
  private readonly pressure: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly gathers: THREE.WebGLRenderTarget;
  private readonly lit: THREE.WebGLRenderTarget;
  private readonly carry: THREE.ShaderMaterial;
  private readonly sharp: THREE.ShaderMaterial;
  private readonly push: THREE.ShaderMaterial;
  private readonly gather: THREE.ShaderMaterial;
  private readonly press: THREE.ShaderMaterial;
  private readonly yields: THREE.ShaderMaterial;
  private readonly light: THREE.ShaderMaterial;
  private readonly cell = THREAD_BOX.size.clone().divide(new THREE.Vector3(NX, NY, NZ));

  /** room: the room's fluid, whose air blows through this block. tip: the cigarette's lit end, in the room. */
  constructor(
    private readonly room: BreathFluid,
    tip: THREE.Vector3,
  ) {
    this.min.set(tip.x - THREAD_BOX.left, tip.y - THREAD_BOX.below, tip.z - THREAD_BOX.back);
    this.top.set(tip.x, this.min.y + THREAD_BOX.size.y - 0.15, tip.z);
    const target = () =>
      new THREE.WebGLRenderTarget(THREAD_ATLAS.width, THREAD_ATLAS.height, {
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
    this.lit = target();
    const material = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({
        vertexShader: fullscreenVertex,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
        uniforms,
      });
    const tipAt = tip.clone().sub(this.min).divide(this.cell);
    const tipWide = THREAD_SMOKE.wide / this.cell.x;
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
      uDt: { value: 0 },
      uKeeps: { value: new THREE.Vector4(1, 1, 1, 1) },
      uTipAt: { value: tipAt },
      uTipWide: { value: tipWide },
      uPuts: { value: new THREE.Vector2() },
    });
    this.push = material(pushFragment, {
      tAir: { value: null },
      tSmoke: { value: null },
      tRoomAir: { value: null },
      uRoomMin: { value: BREATH_BOX.min },
      uRoomSize: { value: BREATH_BOX.size },
      uRoomCell: { value: room.cellSize },
      uBoxMin: { value: this.min },
      uCell: { value: this.cell },
      uDt: { value: 0 },
      uTime: { value: 0 },
      uTipAt: { value: tipAt },
      uTipWide: { value: tipWide },
      uTipGoes: { value: 0 },
      uLifts: { value: 0 },
      uWanders: { value: 0 },
      uCurrents: { value: 0 },
      uWavers: { value: new THREE.Vector2() },
      uTakes: { value: 0 },
      uFollows: { value: 1 },
      uFastest: { value: 1 },
    });
    this.gather = material(gathersFragment, { tAir: { value: null } });
    const slack = { value: (this.cell.x / this.cell.z) ** 2 };
    this.press = material(pressureFragment, {
      tPressure: { value: null },
      tGathers: { value: this.gathers.texture },
      uSlack: slack,
    });
    this.yields = material(yieldsFragment, { tPressure: { value: null }, tAir: { value: null }, uSlack: slack });
    this.light = material(litFragment, {
      tSmoke: { value: null },
      uToLight: { value: new THREE.Vector3() },
      uStops: { value: 0.5 },
    });
  }

  /** The block as the light pass wants it: r how much smoke, g how much of the window's light reaches it. */
  get texture(): THREE.Texture {
    return this.lit.texture;
  }

  /** How big one cell of the block is, in the room's units. */
  get cellSize(): THREE.Vector3 {
    return this.cell;
  }

  private clear(renderer: THREE.WebGLRenderer): void {
    const previous = renderer.getRenderTarget();
    const colour = renderer.getClearColor(new THREE.Color()),
      alpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    for (const target of [...this.air, ...this.smoke, ...this.pressure, this.gathers, this.lit]) {
      renderer.setRenderTarget(target);
      renderer.clear();
    }
    renderer.setClearColor(colour, alpha);
    renderer.setRenderTarget(previous);
    this.cleared = true;
  }

  /** Take the thread on by so long. (After the room's fluid has been taken on: its air blows through this.) */
  update(renderer: THREE.WebGLRenderer, dt: number): void {
    if (!this.on) {
      if (!this.cleared) this.clear(renderer);
      return;
    }
    // (a thread climbs slowly, and its block is a large one: one frame in three is enough)
    this.waited = (this.waited + 1) % THREAD_EVERY;
    if (this.waited !== 0) {
      this.owed += dt;
      return;
    }
    dt += this.owed;
    this.owed = 0;
    this.step(renderer, Math.min(Math.max(dt, 1e-4), 1 / 12));
  }

  /** For building: the thread run on by so many seconds at once, from still air. */
  settle(renderer: THREE.WebGLRenderer, seconds: number): void {
    this.clear(renderer);
    // (in longer strides than it is watched in: nobody sees these)
    for (let t = 0; t < seconds; t += 1 / 15) this.step(renderer, 1 / 15);
  }

  private step(renderer: THREE.WebGLRenderer, dt: number): void {
    this.cleared = false;
    const previous = renderer.getRenderTarget();
    const stage = this.stage;
    const s = THREAD_SMOKE;
    const perUnit = 1 / this.cell.y;
    this.clock += dt;

    let u = this.carry.uniforms;
    u.uDt.value = dt;
    u.tAir.value = this.air[0].texture;
    u.tCarried.value = this.air[0].texture;
    // (sideways it comes to rest soon; its rising is left to rise)
    (u.uKeeps.value as THREE.Vector4).set(Math.exp(-dt / s.rests), Math.exp(-dt / 12), Math.exp(-dt / s.rests), 1);
    stage.draw(renderer, this.carry, this.air[1]);

    u = this.push.uniforms;
    u.uDt.value = dt;
    u.uTime.value = this.clock;
    u.tAir.value = this.air[1].texture;
    u.tSmoke.value = this.smoke[0].texture;
    u.tRoomAir.value = this.room.airTexture;
    u.uTipGoes.value = s.speed * perUnit;
    u.uLifts.value = s.lifts * perUnit;
    u.uWanders.value = s.wanders * perUnit;
    u.uCurrents.value = s.currents * perUnit;
    (u.uWavers.value as THREE.Vector2).set(s.wavers[0] * perUnit, s.wavers[1] * perUnit);
    u.uTakes.value = s.takes;
    u.uFollows.value = s.follows;
    u.uFastest.value = s.fastest * perUnit;
    stage.draw(renderer, this.push, this.air[0]);

    this.gather.uniforms.tAir.value = this.air[0].texture;
    stage.draw(renderer, this.gather, this.gathers);
    for (let i = 0; i < s.settles; i++) {
      this.press.uniforms.tPressure.value = this.pressure[0].texture;
      stage.draw(renderer, this.press, this.pressure[1]);
      this.pressure.reverse();
    }
    u = this.yields.uniforms;
    u.tPressure.value = this.pressure[0].texture;
    u.tAir.value = this.air[0].texture;
    stage.draw(renderer, this.yields, this.air[1]);
    this.air.reverse();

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
    (u.uKeeps.value as THREE.Vector4).set(Math.exp(-dt / s.fades), Math.exp(-dt / s.warmthFades), 1, 1);
    (u.uPuts.value as THREE.Vector2).set(s.smoke, s.warmth);
    stage.draw(renderer, this.sharp, next);
    this.smoke[0] = next;
    this.smoke[3] = was;

    u = this.light.uniforms;
    u.tSmoke.value = this.smoke[0].texture;
    (u.uToLight.value as THREE.Vector3).copy(this.room.toLight).divide(this.cell).normalize();
    stage.draw(renderer, this.light, this.lit);
    renderer.setRenderTarget(previous);
  }
}
