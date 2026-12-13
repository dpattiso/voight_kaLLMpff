import * as THREE from 'three';
import { Stage, fullscreenVertex } from '../scene/screen';
import type { Puff } from '../scene/Breath';

// Smoke across the lens, as a fluid.
//
// The machine's lens is a hand's breadth from the subject's eye, and what it sees is a patch of
// face a couple of centimetres across. The room's own block of air (Breath.ts) is cut far too
// coarsely to say anything about so small a place: the whole of this picture is one of its cells.
// So the air in front of the eye is worked out separately, the same way, but flat: a sheet of it
// between the eye and the lens, cut finely (a quarter of a millimetre to a cell), with the smoke
// carried on it, rising, curling and pushed along as the room's is.
//
// A breath reaches it from below, where the mouth is, and is gone again within a second or two:
// the breath itself carries it on past the eye, and the air between a face and a lens is never
// still enough to keep it. What is let down through the nose goes downward, and hardly comes
// before the eye at all.

/** The sheet of air: how many cells across and up, and what part of the eye's picture it covers (the picture's own units). */
export const EYE_AIR = { across: 208, up: 156, min: new THREE.Vector2(-3.4, -2.55), size: new THREE.Vector2(6.8, 5.1) };

/** How smoke of each kind comes before the eye. Lengths in the eye's picture's units, times in seconds. */
export const EYE_PUFFS: Record<
  Puff,
  {
    lasts: number;
    puffs: number;
    speed: number;
    wide: number;
    smoke: number;
    from: [number, number];
    way: [number, number];
    rough: number;
  }
> = {
  plain: { lasts: 0.7, puffs: 1, speed: 9, wide: 0.55, smoke: 26, from: [0.2, -2.4], way: [-0.25, 1], rough: 0.9 },
  nervous: { lasts: 0.9, puffs: 3, speed: 15, wide: 0.34, smoke: 34, from: [0.5, -2.4], way: [-0.5, 1], rough: 1.3 },
  idle: { lasts: 1.4, puffs: 1, speed: 3.2, wide: 1.1, smoke: 10, from: [0.1, -2.6], way: [0.05, 1], rough: 0.5 },
  nose: { lasts: 0.6, puffs: 1, speed: 3, wide: 0.3, smoke: 3, from: [-1.6, -2.5], way: [0.2, 0.5], rough: 0.5 },
};

/** How the smoke behaves once it is before the eye. */
export const EYE_SMOKE = {
  /** How long it takes to thin away (it is also carried off), and how long the air takes to settle. */
  fades: 0.34,
  settles: 1.6,
  /** The draught across the lens, which takes it on up and aside. */
  draught: new THREE.Vector2(-1.5, 3.8),
  /** How hard it rises of itself, how strongly its curls are kept, and how hard it is jostled. */
  lifts: 16,
  curls: 1.6,
  jostles: 60,
  /** The fastest the air goes, and how long after a breath there is anything left to work out. */
  fastest: 24,
  hangs: 4,
  settlesOver: 14,
};

const common = /* glsl */ `
const vec2 GRID = vec2(${EYE_AIR.across}.0, ${EYE_AIR.up}.0);
vec4 cell(highp sampler2D sheet, vec2 c) {
  return texelFetch(sheet, ivec2(clamp(c, vec2(0.5), GRID - 0.5)), 0);
}
vec4 sheetAt(highp sampler2D sheet, vec2 p) {
  return texture2D(sheet, clamp(p, vec2(0.5), GRID - 0.5) / GRID);
}
bool outside(vec2 c) {
  return any(lessThan(c, vec2(0.0))) || any(greaterThan(c, GRID));
}
`;

const carryFragment = /* glsl */ `
${common}
uniform highp sampler2D tAir;
uniform highp sampler2D tCarried;
uniform float uDt;
uniform vec4 uKeeps;
void main() {
  vec2 c = gl_FragCoord.xy;
  gl_FragColor = sheetAt(tCarried, c - uDt * cell(tAir, c).xy) * uKeeps;
}
`;

// (carried forward and back, and half the smear between the two taken off: as in Breath.ts)
const sharpFragment = /* glsl */ `
${common}
uniform highp sampler2D tAir;
uniform highp sampler2D tWas;
uniform highp sampler2D tThere;
uniform highp sampler2D tBack;
uniform float uDt;
uniform vec4 uKeeps;
uniform vec2 uFrom;
uniform float uWide;
uniform float uPuts;
uniform float uMarked;
void main() {
  vec2 c = gl_FragCoord.xy;
  vec4 better = cell(tThere, c) + 0.5 * (cell(tWas, c) - cell(tBack, c));
  vec2 corner = floor(c - uDt * cell(tAir, c).xy - 0.5) + 0.5;
  vec4 least = vec4(1e9), most = vec4(-1e9);
  for (int k = 0; k < 4; k++) {
    vec4 one = cell(tWas, corner + vec2(float(k & 1), float(k >> 1)));
    least = min(least, one);
    most = max(most, one);
  }
  vec4 carried = clamp(better, least, most) * uKeeps;
  vec2 off = (c - uFrom) / uWide;
  float put = uPuts * uDt * exp(-dot(off, off));
  carried.r += put;
  // (marked as it comes, so that its grain goes with it: when it came, and where across the stream)
  carried.gb += put * vec2(uMarked, off.x);
  gl_FragColor = carried;
}
`;

const pushFragment = /* glsl */ `
${common}
uniform highp sampler2D tAir;
uniform highp sampler2D tSmoke;
uniform float uDt;
uniform float uTime;
uniform vec2 uFrom;
uniform float uWide;
uniform vec2 uGoes;
uniform float uRough;
uniform float uLifts;
uniform float uCurls;
uniform float uJostles;
uniform vec2 uDraught;
uniform float uSettles;
uniform float uFastest;
float turning(vec2 c) {
  return 0.5 * ((cell(tAir, c + vec2(1.0, 0.0)).y - cell(tAir, c - vec2(1.0, 0.0)).y) - (cell(tAir, c + vec2(0.0, 1.0)).x - cell(tAir, c - vec2(0.0, 1.0)).x));
}
void main() {
  vec2 c = gl_FragCoord.xy;
  vec2 going = cell(tAir, c).xy;
  float smoke = cell(tSmoke, c).r;
  going.y += uDt * uLifts * smoke;
  // air that is turning is kept turning
  float turn = turning(c);
  vec2 toMore = vec2(abs(turning(c + vec2(1.0, 0.0))) - abs(turning(c - vec2(1.0, 0.0))), abs(turning(c + vec2(0.0, 1.0))) - abs(turning(c - vec2(0.0, 1.0))));
  toMore /= length(toMore) + 1e-4;
  going += uDt * uCurls * turn * vec2(toMore.y, -toMore.x);
  // smoky air is jostled
  vec2 knot = floor(c / 5.0) + floor(uTime * 9.0) * vec2(3.0, 7.0);
  vec2 jostle = fract(sin(vec2(dot(knot, vec2(17.13, 61.71)), dot(knot, vec2(29.31, 13.97)))) * 43758.5453) - 0.5;
  going += uDt * uJostles * clamp(smoke * 4.0, 0.0, 1.0) * jostle;
  // the draught across the lens takes it
  going += (uDraught - going) * (1.0 - exp(-uDt / uSettles));
  // and where the breath comes in, that is what the air is doing
  float fast = length(uGoes);
  if (fast > 1e-3) {
    vec2 off = (c - uFrom) / uWide;
    vec2 patch_ = floor(c / 3.0) + floor(uTime * 16.0) * vec2(7.0, 3.0);
    vec2 rough = fract(sin(vec2(dot(patch_, vec2(12.99, 78.23)), dot(patch_, vec2(39.35, 11.14)))) * 43758.5453) - 0.5;
    going = mix(going, uGoes + fast * uRough * rough, clamp(1.6 * exp(-dot(off, off)), 0.0, 1.0));
  }
  going *= min(1.0, uFastest / max(length(going), 1e-4));
  gl_FragColor = vec4(going, 0.0, 0.0);
}
`;

const gathersFragment = /* glsl */ `
${common}
uniform highp sampler2D tAir;
void main() {
  vec2 c = gl_FragCoord.xy;
  gl_FragColor = vec4(0.5 * (cell(tAir, c + vec2(1.0, 0.0)).x - cell(tAir, c - vec2(1.0, 0.0)).x + cell(tAir, c + vec2(0.0, 1.0)).y - cell(tAir, c - vec2(0.0, 1.0)).y), 0.0, 0.0, 0.0);
}
`;

const pressureLookup = /* glsl */ `
uniform highp sampler2D tPressure;
float pressureAt(vec2 c) {
  return outside(c) ? 0.0 : cell(tPressure, c).r;
}
`;
const pressureFragment = /* glsl */ `
${common}
${pressureLookup}
uniform highp sampler2D tGathers;
void main() {
  vec2 c = gl_FragCoord.xy;
  float round = pressureAt(c + vec2(1.0, 0.0)) + pressureAt(c - vec2(1.0, 0.0)) + pressureAt(c + vec2(0.0, 1.0)) + pressureAt(c - vec2(0.0, 1.0));
  gl_FragColor = vec4((round - cell(tGathers, c).r) / 4.0, 0.0, 0.0, 0.0);
}
`;
const yieldsFragment = /* glsl */ `
${common}
${pressureLookup}
uniform highp sampler2D tAir;
void main() {
  vec2 c = gl_FragCoord.xy;
  vec2 going = cell(tAir, c).xy - 0.5 * vec2(pressureAt(c + vec2(1.0, 0.0)) - pressureAt(c - vec2(1.0, 0.0)), pressureAt(c + vec2(0.0, 1.0)) - pressureAt(c - vec2(0.0, 1.0)));
  gl_FragColor = vec4(going, 0.0, 0.0);
}
`;

export class EyeSmoke {
  private kind: Puff = 'plain';
  private since = Infinity;
  private clock = 0;
  private cleared = true;
  private held = false;
  private readonly stage = new Stage();
  private readonly air: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly smoke: THREE.WebGLRenderTarget[];
  private readonly pressure: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly gathers: THREE.WebGLRenderTarget;
  private readonly carry: THREE.ShaderMaterial;
  private readonly sharp: THREE.ShaderMaterial;
  private readonly push: THREE.ShaderMaterial;
  private readonly gather: THREE.ShaderMaterial;
  private readonly press: THREE.ShaderMaterial;
  private readonly yields: THREE.ShaderMaterial;
  /** Cells to one unit of the eye's picture. */
  private readonly perUnit = EYE_AIR.across / EYE_AIR.size.x;

  constructor() {
    const target = () =>
      new THREE.WebGLRenderTarget(EYE_AIR.across, EYE_AIR.up, {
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
    const material = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({
        vertexShader: fullscreenVertex,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
        uniforms,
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
      uDt: { value: 0 },
      uKeeps: { value: new THREE.Vector4(1, 1, 1, 1) },
      uFrom: { value: new THREE.Vector2() },
      uWide: { value: 1 },
      uPuts: { value: 0 },
      uMarked: { value: 0 },
    });
    this.push = material(pushFragment, {
      tAir: { value: null },
      tSmoke: { value: null },
      uDt: { value: 0 },
      uTime: { value: 0 },
      uFrom: { value: new THREE.Vector2() },
      uWide: { value: 1 },
      uGoes: { value: new THREE.Vector2() },
      uRough: { value: 0 },
      uLifts: { value: 0 },
      uCurls: { value: 0 },
      uJostles: { value: 0 },
      uDraught: { value: new THREE.Vector2() },
      uSettles: { value: 1 },
      uFastest: { value: 1 },
    });
    this.gather = material(gathersFragment, { tAir: { value: null } });
    this.press = material(pressureFragment, { tPressure: { value: null }, tGathers: { value: this.gathers.texture } });
    this.yields = material(yieldsFragment, { tPressure: { value: null }, tAir: { value: null } });
  }

  /** The sheet as the eye's shader wants it: r how much smoke, g and b its own marks (so much mark to so much smoke). */
  get texture(): THREE.Texture {
    return this.smoke[0].texture;
  }

  /** Whether there is any smoke before the eye. */
  get active(): boolean {
    return this.since < EYE_SMOKE.hangs;
  }

  /** A breath has been let out: it will be before the eye in a moment. */
  exhale(kind: Puff = 'plain'): void {
    this.kind = kind;
    this.since = 0;
    this.held = false;
  }

  /** How hard smoke of this kind is coming before the eye, this long after the breath: 0 not at all .. 1. */
  static coming(since: number, kind: Puff = 'plain'): number {
    const { lasts, puffs } = EYE_PUFFS[kind];
    if (since < 0 || since > lasts) return 0;
    const each = lasts / puffs;
    const into = since % each;
    const on = puffs > 1 ? 0.55 * each : each;
    if (into > on) return 0;
    return Math.min(1, into / 0.08) * Math.min(1, (on - into) / Math.min(0.25, 0.4 * on));
  }

  /** For building: a breath let into still air before the eye, run on to this age (seconds), and left there. */
  hold(renderer: THREE.WebGLRenderer, age: number, kind: Puff = 'plain'): void {
    this.clear(renderer);
    this.exhale(kind);
    for (let t = 0; t < age; t += 1 / 60) this.step(renderer, 1 / 60);
    this.held = true;
  }

  private clear(renderer: THREE.WebGLRenderer): void {
    const previous = renderer.getRenderTarget();
    const colour = renderer.getClearColor(new THREE.Color()),
      alpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    for (const target of [...this.air, ...this.smoke, ...this.pressure, this.gathers]) {
      renderer.setRenderTarget(target);
      renderer.clear();
    }
    renderer.setClearColor(colour, alpha);
    renderer.setRenderTarget(previous);
    this.cleared = true;
  }

  update(renderer: THREE.WebGLRenderer, dt: number): void {
    if (this.held) return;
    if (!this.active) {
      if (!this.cleared) this.clear(renderer);
      return;
    }
    this.step(renderer, Math.min(Math.max(dt, 1e-4), 1 / 30));
  }

  private step(renderer: THREE.WebGLRenderer, dt: number): void {
    this.cleared = false;
    const previous = renderer.getRenderTarget();
    const stage = this.stage;
    const k = this.perUnit;
    this.clock += dt;
    const puff = EYE_PUFFS[this.kind];
    const coming = EyeSmoke.coming(this.since, this.kind);
    // (each of a nervous smoker's puffs comes a little differently from the last)
    const which = Math.floor(this.since / (puff.lasts / puff.puffs));
    const from = new THREE.Vector2(puff.from[0] + (puff.puffs > 1 ? 0.5 * (which - 1) : 0), puff.from[1])
      .sub(EYE_AIR.min)
      .multiplyScalar(k);
    const way = new THREE.Vector2(puff.way[0] + (puff.puffs > 1 ? -0.25 * (which - 1) : 0), puff.way[1]).normalize();
    this.since += dt;

    let u = this.carry.uniforms;
    u.uDt.value = dt;
    u.tAir.value = this.air[0].texture;
    u.tCarried.value = this.air[0].texture;
    (u.uKeeps.value as THREE.Vector4).setScalar(Math.exp(-dt / (4 * EYE_SMOKE.settles)));
    stage.draw(renderer, this.carry, this.air[1]);

    u = this.push.uniforms;
    u.uDt.value = dt;
    u.uTime.value = this.clock;
    u.tAir.value = this.air[1].texture;
    u.tSmoke.value = this.smoke[0].texture;
    (u.uFrom.value as THREE.Vector2).copy(from);
    u.uWide.value = puff.wide * k;
    (u.uGoes.value as THREE.Vector2).copy(way).multiplyScalar(puff.speed * coming * k);
    u.uRough.value = puff.rough;
    u.uLifts.value = EYE_SMOKE.lifts * k;
    u.uCurls.value = EYE_SMOKE.curls;
    u.uJostles.value = EYE_SMOKE.jostles * k;
    (u.uDraught.value as THREE.Vector2).copy(EYE_SMOKE.draught).multiplyScalar(k);
    u.uSettles.value = EYE_SMOKE.settles;
    u.uFastest.value = EYE_SMOKE.fastest * k;
    stage.draw(renderer, this.push, this.air[0]);

    this.gather.uniforms.tAir.value = this.air[0].texture;
    stage.draw(renderer, this.gather, this.gathers);
    for (let i = 0; i < EYE_SMOKE.settlesOver; i++) {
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
    (u.uKeeps.value as THREE.Vector4).setScalar(Math.exp(-dt / EYE_SMOKE.fades));
    (u.uFrom.value as THREE.Vector2).copy(from);
    u.uWide.value = puff.wide * k;
    u.uPuts.value = puff.smoke * coming;
    u.uMarked.value = 2.5 * this.clock;
    stage.draw(renderer, this.sharp, next);
    this.smoke[0] = next;
    this.smoke[3] = was;

    renderer.setRenderTarget(previous);
  }
}
