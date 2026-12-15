import * as THREE from 'three';
import { type Aim, BREATH_BOX, type BreathFluid, type Puff, breathLookup } from '../scene/Breath';
import { Stage, fullscreenVertex } from '../scene/screen';

// Smoke across the lens.
//
// The machine's lens looks at the subject's eye from a couple of hand's breadths off, down a line
// that passes through the same air the subject's smoke is in. So what it sees of that smoke is not
// made up: it is the smoke of the room's own fluid (Breath.ts), wherever that has come between
// the lens and the eye.
//
// But the room's fluid cannot be drawn into the eye's picture as it stands. Its cells are a
// centimetre across, and the whole of the eye's picture is hardly more than one of them: it would
// say "there is smoke" and nothing about its shape. So there is a second fluid, flat and fine (a
// quarter of a millimetre to a cell), on a sheet of air before the eye; and it is fed from the
// first. Along every line of sight the room's fluid is asked two things: how much smoke lies
// there, and which way across the picture that smoke is going. The fine sheet is given smoke at
// that rate, coming in from the side it is coming from, and is blown the way the room's air is
// blowing; and its own small turbulence does the rest. When the room's smoke moves off the line
// of sight, nothing more comes in, what is there is carried out of the picture, and the eye is
// clear again.
//
// Smoke close to the face is what is seen as smoke: it is near where the lens is focused. What
// hangs close to the lens itself is so far out of focus that it is a faint even greying at most,
// and the lens is hooded against it: so the nearer the lens, the less the room's smoke counts.

/** The sheet of air: how many cells across and up, and what part of the eye's picture it covers (the picture's own units). */
export const EYE_AIR = { across: 208, up: 156, min: new THREE.Vector2(-3.4, -2.55), size: new THREE.Vector2(6.8, 5.1) };

/** How the fine sheet is fed from the room, and how its smoke behaves. */
export const EYE_SMOKE = {
  /** How much of the room's units one unit of the eye's picture is (seven and a half millimetres, to the room's ten centimetres). */
  unit: 0.075,
  /** How much of the way from the face to the lens the room's smoke is looked for, and in how many steps. */
  looks: 0.8,
  /** And never further from the face than this, in the room's units (thirty-two centimetres). */
  lookFar: 3.2,
  steps: 10,
  /** How much smoke a second comes into the sheet for each unit of the room's smoke on the line of sight. */
  feeds: 22,
  /**
   * How much of the room's air's speed the sheet's air takes. (All of it would be true, and would
   * send the smoke across this small picture in a tenth of a second: a flicker. This is slow
   * enough to be seen as smoke going by.)
   */
  takes: 0.22,
  /** How long smoke lasts in the sheet if nothing carries it off, and how long the air takes to come to the room's way of going. */
  fades: 0.4,
  follows: 0.22,
  /** With no smoke coming, the draught across the lens that clears what is left. */
  draught: new THREE.Vector2(-1.4, 3.4),
  settles: 0.9,
  /** How hard it rises of itself, how strongly its curls are kept, and how hard it is jostled. */
  lifts: 10,
  curls: 1.6,
  jostles: 60,
  /** The fastest the sheet's air goes, and how many times its pressure is gone over at each step. */
  fastest: 24,
  settlesOver: 14,
  /**
   * How much of what the room has on the line of sight is let before the eye when the breath was sent
   * aside: a stray wisp, at most. (A breath sent at the lens is let in whole: that is the point of it.)
   */
  strays: 0.12,
  /** How long after a breath the sheet is still worked out: the room's smoke may be a while coming by. */
  watches: 16,
};

const common = /* glsl */ `
const vec2 SHEET = vec2(${EYE_AIR.across}.0, ${EYE_AIR.up}.0);
vec4 cell(highp sampler2D sheet, vec2 c) {
  return texelFetch(sheet, ivec2(clamp(c, vec2(0.5), SHEET - 0.5)), 0);
}
vec4 sheetAt(highp sampler2D sheet, vec2 p) {
  return texture2D(sheet, clamp(p, vec2(0.5), SHEET - 0.5) / SHEET);
}
bool outside(vec2 c) {
  return any(lessThan(c, vec2(0.0))) || any(greaterThan(c, SHEET));
}
`;

// What of the room's smoke lies before the eye, along the line of sight through one cell of the sheet.
const fromTheRoom = /* glsl */ `
${breathLookup}
uniform highp sampler2D tRoom;       // the room's block: r how much smoke
uniform highp sampler2D tRoomAir;    // and which way its air is going, in its cells a second
uniform vec3 uRoomMin;
uniform vec3 uRoomSize;
uniform vec3 uRoomCell;
uniform vec3 uLens;                  // where the lens is, in the room
uniform vec3 uEyeAt;                 // and the eye
uniform vec3 uRight;                 // the picture's own across and up, in the room
uniform vec3 uUp;
uniform vec4 uAir;                   // the part of the picture the sheet covers: least corner, and size
uniform float uUnit;
uniform float uLooks;
// x how much (counted the less the nearer the lens); y and z which way it is going across the picture, in the picture's units a second
vec3 before(vec2 c) {
  vec2 p = uAir.xy + c / SHEET * uAir.zw;
  vec3 onFace = uEyeAt + (p.x * uRight + p.y * uUp) * uUnit;
  float much = 0.0;
  vec3 going = vec3(0.0);
  for (int i = 0; i < SIGHT_STEPS; i++) {
    float along = (float(i) + 0.5) / float(SIGHT_STEPS);
    vec3 inRoom = (mix(onFace, uLens, along * uLooks) - uRoomMin) / uRoomSize;
    // (beyond the air that is worked out, there is no smoke to speak of)
    if (any(lessThan(inRoom, vec3(0.0))) || any(greaterThan(inRoom, vec3(1.0)))) continue;
    vec3 at = inRoom * GRID;
    float smoke = breathAt(tRoom, at).r * (1.0 - along);
    much += smoke;
    going += smoke * breathAt(tRoomAir, at).xyz;
  }
  vec3 way = going / max(much, 1e-4) * uRoomCell;
  float stride = length(uLens - uEyeAt) * uLooks / float(SIGHT_STEPS);
  return vec3(much * stride, dot(way, uRight) / uUnit, dot(way, uUp) / uUnit);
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

// (carried forward and back, and half the smear between the two taken off: as in Breath.ts. And more
// comes in, as much as the room has on this line of sight: from the side the room's air is bringing it
// from, in streaks, as smoke comes.)
const sharpFragment = /* glsl */ `
${common}
${fromTheRoom}
uniform highp sampler2D tAir;
uniform highp sampler2D tWas;
uniform highp sampler2D tThere;
uniform highp sampler2D tBack;
uniform float uDt;
uniform float uTime;
uniform vec4 uKeeps;
uniform float uFeeds;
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
  vec3 room = before(c);
  if (room.x > 1e-4) {
    vec2 way = room.yz / max(length(room.yz), 1e-3);
    vec2 from = c / SHEET - 0.5;
    // (most of it at the side it comes in by; and in streaks across the way it is going, which shift as it comes)
    float upwind = smoothstep(-0.35, 0.45, dot(from, -way));
    float across = dot(from, vec2(-way.y, way.x)) * 9.0;
    float streak = 0.5 + 0.5 * sin(across * 2.3 + 1.9 * sin(across * 0.9 + uTime * 1.3) + uTime * 2.1);
    // (a great deal of smoke on the line of sight does not bring in a great deal more than a good deal does)
    float put = uFeeds * uDt * room.x / (1.0 + room.x / 0.5) * upwind * (0.25 + 1.5 * streak * streak);
    carried.r += put;
    // (marked as it comes, so that its grain goes with it: when it came, and where across the stream)
    carried.gb += put * vec2(0.6 * uTime, across * 0.35);
  }
  gl_FragColor = carried;
}
`;

const pushFragment = /* glsl */ `
${common}
${fromTheRoom}
uniform highp sampler2D tAir;
uniform highp sampler2D tSmoke;
uniform float uDt;
uniform float uTime;
uniform float uTakes;
uniform float uFollows;
uniform float uPerUnit;              // cells of the sheet to one unit of the picture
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
  // While the room has smoke on this line of sight, the sheet's air goes the way the room's is going
  // there (though not as fast: see what it takes). When it has none, the draught across the lens
  // has it, and takes what is left out of the picture.
  vec3 room = before(c);
  float there = smoothstep(0.0, 0.02, room.x);
  vec2 wind = mix(uDraught, room.yz * uTakes * uPerUnit, there);
  going += (wind - going) * (1.0 - exp(-uDt / mix(uSettles, uFollows, there)));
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

/**
 * The eye's picture, as the lens sees it, laid out in the room: which way its "across" and its
 * "up" go. The lens looks from where it is toward the eye, upright.
 */
export function sightAxes(lens: THREE.Vector3, eye: THREE.Vector3): { right: THREE.Vector3; up: THREE.Vector3 } {
  const ahead = eye.clone().sub(lens).normalize();
  const right = new THREE.Vector3().crossVectors(ahead, new THREE.Vector3(0, 1, 0)).normalize();
  return { right, up: new THREE.Vector3().crossVectors(right, ahead).normalize() };
}

export class EyeSmoke {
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
  /** How much of the room's smoke on the line of sight is let before the eye: all of it, or (of a breath sent aside) a stray wisp. */
  private lets = 1;
  /** Cells to one unit of the eye's picture. */
  private readonly perUnit = EYE_AIR.across / EYE_AIR.size.x;

  /** room: the room's fluid, which this one is fed from. lens, eye: where the machine's lens and the subject's eye are, in the room. */
  constructor(
    private readonly room: BreathFluid,
    lens: THREE.Vector3,
    eye: THREE.Vector3,
  ) {
    const axes = sightAxes(lens, eye);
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
    const material = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, defines = {}) =>
      new THREE.ShaderMaterial({
        vertexShader: fullscreenVertex,
        fragmentShader,
        defines,
        depthTest: false,
        depthWrite: false,
        uniforms,
      });
    const sight = () => ({
      tRoom: { value: null },
      tRoomAir: { value: null },
      uRoomMin: { value: BREATH_BOX.min },
      uRoomSize: { value: BREATH_BOX.size },
      uRoomCell: { value: room.cellSize },
      uLens: { value: lens.clone() },
      uEyeAt: { value: eye.clone() },
      uRight: { value: axes.right },
      uUp: { value: axes.up },
      uAir: { value: new THREE.Vector4(EYE_AIR.min.x, EYE_AIR.min.y, EYE_AIR.size.x, EYE_AIR.size.y) },
      uUnit: { value: EYE_SMOKE.unit },
      // (so far from the face and no further, however far off the lens is: it is smoke by the face that is seen as smoke)
      uLooks: { value: Math.min(EYE_SMOKE.looks, EYE_SMOKE.lookFar / Math.max(lens.distanceTo(eye), 1e-6)) },
    });
    this.carry = material(carryFragment, {
      tAir: { value: null },
      tCarried: { value: null },
      uDt: { value: 0 },
      uKeeps: { value: new THREE.Vector4(1, 1, 1, 1) },
    });
    this.sharp = material(
      sharpFragment,
      {
        ...sight(),
        tAir: { value: null },
        tWas: { value: null },
        tThere: { value: null },
        tBack: { value: null },
        uDt: { value: 0 },
        uTime: { value: 0 },
        uKeeps: { value: new THREE.Vector4(1, 1, 1, 1) },
        uFeeds: { value: 0 },
      },
      { SIGHT_STEPS: EYE_SMOKE.steps },
    );
    this.push = material(
      pushFragment,
      {
        ...sight(),
        tAir: { value: null },
        tSmoke: { value: null },
        uDt: { value: 0 },
        uTime: { value: 0 },
        uTakes: { value: 0 },
        uFollows: { value: 1 },
        uPerUnit: { value: this.perUnit },
        uLifts: { value: 0 },
        uCurls: { value: 0 },
        uJostles: { value: 0 },
        uDraught: { value: new THREE.Vector2() },
        uSettles: { value: 1 },
        uFastest: { value: 1 },
      },
      { SIGHT_STEPS: EYE_SMOKE.steps },
    );
    this.gather = material(gathersFragment, { tAir: { value: null } });
    this.press = material(pressureFragment, { tPressure: { value: null }, tGathers: { value: this.gathers.texture } });
    this.yields = material(yieldsFragment, { tPressure: { value: null }, tAir: { value: null } });
  }

  /** The sheet as the eye's shader wants it: r how much smoke, g and b its own marks (so much mark to so much smoke). */
  get texture(): THREE.Texture {
    return this.smoke[0].texture;
  }

  /** Whether there may be any smoke before the eye: whether a breath has been let out lately enough for some to come by. */
  get active(): boolean {
    return this.held || this.room.sinceBreath < EYE_SMOKE.watches;
  }

  /** A breath has been let out, aside or at the lens: what the room has of it on the line of sight will be let before the eye accordingly. */
  breathed(aim: Aim): void {
    this.lets = aim === 'lens' ? 1 : EYE_SMOKE.strays;
  }

  /**
   * For building: a breath of this kind let out into still air, the room's fluid and this sheet both
   * run on to this age (seconds), and left there.
   */
  hold(renderer: THREE.WebGLRenderer, age: number, kind: Puff = 'plain', aim: Aim = 'lens'): void {
    this.clear(renderer);
    this.room.empty(renderer);
    this.room.exhale(kind, aim);
    this.breathed(aim);
    for (let t = 0; t < age; t += 1 / 60) {
      this.room.advance(renderer, 1 / 60);
      this.step(renderer, 1 / 60);
    }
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

  /** Take the sheet on by so long. (After the room's fluid has been taken on: it is that this is fed from.) */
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

    let u = this.carry.uniforms;
    u.uDt.value = dt;
    u.tAir.value = this.air[0].texture;
    u.tCarried.value = this.air[0].texture;
    (u.uKeeps.value as THREE.Vector4).setScalar(Math.exp(-dt / (4 * EYE_SMOKE.settles)));
    stage.draw(renderer, this.carry, this.air[1]);

    u = this.push.uniforms;
    u.tRoom.value = this.room.texture;
    u.tRoomAir.value = this.room.airTexture;
    u.uDt.value = dt;
    u.uTime.value = this.clock;
    u.tAir.value = this.air[1].texture;
    u.tSmoke.value = this.smoke[0].texture;
    u.uTakes.value = EYE_SMOKE.takes;
    u.uFollows.value = EYE_SMOKE.follows;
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
    u.tRoom.value = this.room.texture;
    u.tRoomAir.value = this.room.airTexture;
    u.uDt.value = dt;
    u.uTime.value = this.clock;
    u.tAir.value = this.air[0].texture;
    u.tWas.value = was.texture;
    u.tThere.value = there.texture;
    u.tBack.value = back.texture;
    (u.uKeeps.value as THREE.Vector4).setScalar(Math.exp(-dt / EYE_SMOKE.fades));
    u.uFeeds.value = EYE_SMOKE.feeds * this.lets;
    stage.draw(renderer, this.sharp, next);
    this.smoke[0] = next;
    this.smoke[3] = was;

    renderer.setRenderTarget(previous);
  }
}
