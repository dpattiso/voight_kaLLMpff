import * as THREE from 'three';
import type { Flight } from './city';
import { PATROL_LAMPS, patrol } from '../src/scene/craft';

// One of the police, going by. It comes up the way toward the flier from far ahead, hangs close beside it
// for a moment as it passes, and goes off behind toward the great houses on the horizon: so that it is seen
// coming in the picture of what is ahead, and seen going in the picture of what is behind. Once in every
// turn of the flight.
//
// It is the game's own police flyer (src/scene/craft.ts), the same hull that goes past the room's windows,
// taken as it is: not on a call, so the bar of lamps on its roof is dark, and only the one steady lamp in
// the middle of that bar is lit.
//
// It goes by in one long easy curve, with nothing sudden in it. At first it is a lamp on the horizon among the
// city's lamps, and stands there, for four or five seconds, a little brighter all the time: there is no
// telling it from one of them. Then it is seen to be coming. It comes slowly, slowest of all as it passes
// under the flier; and it goes off as slowly.

/** How long the craft is, in heights (a tall stack is a height and a half or so). */
const LONG = 0.24;
/** A metre, in heights: the craft is some five metres long. */
export const METRE = LONG / 5;
/** How long it stands off before it is seen to be coming (seconds), how long it is coming after that, and how far off it stands. */
const STANDS_OFF = { for: 4.5, coming: 16, far: 60 };
/** When in the turn it is abreast of the flier (seconds). */
const ABREAST = { at: STANDS_OFF.for + STANDS_OFF.coming };
/**
 * Coming: how far below the line where the sky meets the city it is while it stands off (as a slope: it is
 * just under that line, in front of the hills), and how far to one side of the way; and where it passes the
 * flier, which is close under it and a very little to the same side, so that it goes out of the picture low
 * and to that side, almost into the lens.
 */
const COMES = { under: 0.012, aside: 0.25, passesAside: 0.08, passesUnder: 0.2 };
/** Going: how far to one side of whoever looks after it, and how far below, it is as it comes into that picture. */
const GOES = { aside: 0.85, under: 0.32 };
const eased = (part: number) => {
  const p = Math.min(Math.max(part, 0), 1);
  return p * p * (3 - 2 * p);
};
/** The same, gentler at either end: it is a long time getting under way. */
const gentler = (part: number) => {
  const p = Math.min(Math.max(part, 0), 1);
  return p * p * p * (10 + p * (-15 + 6 * p));
};

/**
 * How far off it is, so long before it is abreast of the flier (seconds). It comes in as a thing does that is
 * going to pass close: slowing all the way, at one steady rate, and never slowing and then quickening. (Only
 * at the very first, as it leaves where it stood, does it gather way; and further off than that it hardly
 * moves.)
 */
const COMES_AT = { passing: 1.2, slows: 0.407, from: 13 };
const steadily = (before: number) => COMES_AT.passing * before + 0.5 * COMES_AT.slows * before * before;
const comingFrom = (before: number) => {
  if (before <= COMES_AT.from) return steadily(before);
  if (before > STANDS_OFF.coming) return STANDS_OFF.far + 0.3 * (before - STANDS_OFF.coming);
  // (from where it stood to its steady coming: a curve that leaves the one at the pace it had there, and
  // meets the other at the pace that has)
  const span = STANDS_OFF.coming - COMES_AT.from,
    u = (before - COMES_AT.from) / span;
  const p0 = steadily(COMES_AT.from),
    m0 = (COMES_AT.passing + COMES_AT.slows * COMES_AT.from) * span,
    p1 = STANDS_OFF.far,
    m1 = 0.3 * span;
  return (
    (2 * u * u * u - 3 * u * u + 1) * p0 +
    (u * u * u - 2 * u * u + u) * m0 +
    (-2 * u * u * u + 3 * u * u) * p1 +
    (u * u * u - u * u) * m1
  );
};
/** And so long after: away at much the pace it came by at, and gathering a little way all the time. */
const goneTo = (after: number) => Math.min(1.3 * after + 0.0215 * after * after, STANDS_OFF.far);
/** How far off it has gone, going, when it is dead ahead of whoever looks after it: where the picture of it is let go. */
const DEAD_AHEAD = 16;

/**
 * How long after it is abreast of the flier it comes into the picture of what is behind, at that picture's
 * edge: by which time it is just below where the sky meets the city, and stays there.
 */
export const COMES_INTO_SIGHT = ABREAST.at + 0.89;
/** And how long after it is abreast of the flier it is dead ahead of whoever looks after it, and a good way off: where that picture is let go. */
export const DEAD_AHEAD_AFTER = (() => {
  let after = 0;
  while (goneTo(after) < DEAD_AHEAD && after < 60) after += 0.05;
  return after;
})();
/** When in the turn it is abreast of the flier, and gone from the picture of what is ahead (seconds). */
export const PASSES = ABREAST.at;
/** How near the flier it has to be for a lens to make a halo of its lamp: nearer than this it has one, and it comes and goes by degrees. */
const HALO_WITHIN = 30 * METRE;

/** Where it is, from the flier, so many seconds into the turn: across the way, up, and along it (ahead is more than nothing). */
export function craftFrom(seconds: number, into = new THREE.Vector3()): THREE.Vector3 {
  const since = seconds - ABREAST.at;
  const far = since < 0 ? comingFrom(-since) : goneTo(since);
  const along = since < 0 ? far : -far;
  // (Coming, it keeps a little to one side of the way all the way in, and closes on it as it passes. Going,
  // it comes across onto the way back and keeps to it: dead ahead of whoever looks after it, and no turning
  // off to either hand.)
  const aside =
    since < 0
      ? COMES.passesAside + (COMES.aside - COMES.passesAside) * eased(far / 14)
      : GOES.aside * (1 - eased((far - 2) / (DEAD_AHEAD - 4)));
  // (Coming, it is under the line where the sky meets the city from the first, and lower and lower in the
  // picture as it nears, to pass close under the flier. Going, it is a very little higher than whoever is
  // looking after it, and keeps so, just over that line.)
  const up =
    since < 0
      ? -COMES.passesUnder - (COMES.under * far - COMES.passesUnder) * eased(far / 9)
      : -GOES.under + (GOES.under + 0.07) * eased(far / 1.1);
  return into.set(aside, up, along);
}

const bodyVertex = /* glsl */ `
varying vec3 vFaces;
varying vec3 vAt;
void main() {
  vec4 at = modelMatrix * vec4(position, 1.0);
  vAt = at.xyz;
  vFaces = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * at;
}
`;
const bodyFragment = /* glsl */ `
precision highp float;
varying vec3 vFaces;
varying vec3 vAt;
uniform vec3 uLamp;     // where the lamp on its back is
uniform vec3 uGlows;    // what light it gives of itself (the glazed nose: the cabin's lamps behind it)
uniform float uPlain;   // 1: every light is out and the day is let in
void main() {
  vec3 n = normalize(vFaces);
  if (uPlain > 0.5) {
    float day = 0.22 + 0.5 * max(dot(n, normalize(vec3(-0.4, 0.8, -0.45))), 0.0) + 0.2 * max(n.y, 0.0);
    gl_FragColor = vec4(vec3(0.3, 0.31, 0.34) * day, 1.0);
    return;
  }
  // dark metal: the sky on its back, the glow of the city on its belly,
  vec3 col = vec3(0.0016, 0.0018, 0.0023) * (0.3 + 0.7 * max(n.y, 0.0));
  col += vec3(0.011, 0.0052, 0.002) * max(-n.y, 0.0);
  // and its own lamp on whatever of it faces the lamp
  vec3 to = uLamp - vAt;
  float off2 = dot(to, to);
  col += vec3(1.0, 0.42, 0.15) * 0.05 * max(dot(n, to * inversesqrt(max(off2, 1e-8))), 0.0) / (1.0 + 900.0 * off2);
  col += uGlows;
  // (far off it goes into the air, as everything does)
  float far = length(vAt - cameraPosition);
  col = mix(col, vec3(0.006, 0.003, 0.002), smoothstep(30.0, 200.0, far));
  gl_FragColor = vec4(col, 1.0);
}
`;

// Its roof lamp, as a lens has it: a bright heart and a soft glow round that, always; and, when it is close, a
// long thin streak across, a short one up and down and a faint ring standing off from it. Nothing of the
// game's: any lens does this to any bright lamp at night. (Each is drawn on a card that faces whoever is
// looking, about the lamp: one card for the lamp, and a bigger one for what the lens adds.)
const flareVertex = /* glsl */ `
uniform vec3 uAt;
uniform float uSize;
varying vec2 vP;
void main() {
  vP = position.xy * 2.0;
  vec4 seen = viewMatrix * vec4(uAt, 1.0);
  seen.xy += position.xy * uSize;
  gl_Position = projectionMatrix * seen;
}
`;
const flareFragment = /* glsl */ `
precision highp float;
uniform float uLit;
uniform float uHalo;    // 0: the lamp itself .. 1: what the lens adds to it
varying vec2 vP;
void main() {
  float r = length(vP);
  vec3 lamp = vec3(1.0, 0.42, 0.15) * (3.2 * exp(-r * r / 0.012) + 0.35 * exp(-r * r / 0.12));
  float across = 0.9 * exp(-abs(vP.y) / 0.012) * exp(-abs(vP.x) / 0.46);
  float upright = 0.4 * exp(-abs(vP.x) / 0.011) * exp(-abs(vP.y) / 0.24);
  float ring = 0.16 * exp(-pow((r - 0.56) / 0.045, 2.0));
  vec3 lens = vec3(1.0, 0.42, 0.15) * (across + upright + 0.3 * exp(-r * r / 0.045)) + vec3(1.0, 0.34, 0.12) * ring;
  gl_FragColor = vec4(uLit * mix(lamp, lens, uHalo) * (1.0 - smoothstep(0.8, 1.0, r)), 1.0);
}
`;

export class Craft {
  readonly body = new THREE.Group();
  private readonly lamp = { value: new THREE.Vector3() };
  private readonly plain = { value: 0 };
  private readonly lamps: ReturnType<Flight['movingLamps']>;
  private readonly at = new THREE.Vector3();
  private readonly next = new THREE.Vector3();
  private readonly spot = new THREE.Vector3();
  private readonly hull = new THREE.Group();
  private readonly roofLamp = new THREE.Vector3();
  private readonly tail = new THREE.Vector3();
  private readonly roofs = {
    uAt: { value: new THREE.Vector3() },
    uSize: { value: 0.1 },
    uLit: { value: 0 },
    uHalo: { value: 0 },
  };
  private readonly halo = { uAt: this.roofs.uAt, uSize: { value: 0.1 }, uLit: { value: 0 }, uHalo: { value: 1 } };
  private readonly cards: THREE.Mesh[] = [];

  constructor(private readonly flight: Flight) {
    const metal = new THREE.ShaderMaterial({
      vertexShader: bodyVertex,
      fragmentShader: bodyFragment,
      uniforms: { uLamp: this.lamp, uGlows: { value: new THREE.Vector3() }, uPlain: this.plain },
    });
    // (The game's hull is built nose toward +x and some three units long. Here it is carried in a frame
    // of its own, turned so that its nose is toward +z, which is the way this craft is made to head, and
    // made the size a thing of its kind is among the stacks.)
    const design = patrol(false);
    const hull = new THREE.Mesh(design.body, metal);
    hull.frustumCulled = false;
    this.hull.add(hull);
    this.hull.rotation.y = -Math.PI / 2;
    this.hull.scale.setScalar(LONG / design.length);
    this.body.add(this.hull);
    // (where its lamps are, in the hull's own measure: the one on its roof stands on the middle of the bar,
    // just proud of the hull there; and a small red one at either corner of its tail)
    design.body.computeBoundingBox();
    const box = design.body.boundingBox ?? new THREE.Box3();
    const at = design.body.getAttribute('position');
    let roof = box.min.y;
    for (let i = 0; i < at.count; i++)
      if (Math.abs(at.getX(i) - PATROL_LAMPS.bar) < 0.12 && Math.abs(at.getZ(i)) < 0.2)
        roof = Math.max(roof, at.getY(i));
    this.roofLamp.set(PATROL_LAMPS.bar, roof + PATROL_LAMPS.raised + 0.04, 0);
    this.tail.set(box.min.x + 0.04, (box.min.y + box.max.y) / 2, box.max.z * 0.72);
    flight.addForFlier(this.body);
    this.lamps = flight.movingLamps(3);
    for (const uniforms of [this.roofs, this.halo]) {
      const card = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.ShaderMaterial({
          vertexShader: flareVertex,
          fragmentShader: flareFragment,
          uniforms,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          // (what the lens adds is in the lens: it lies over the craft itself, and is not hidden by it)
          depthTest: uniforms !== this.halo,
        }),
      );
      card.frustumCulled = false;
      card.renderOrder = 3;
      flight.addForFlier(card);
      this.cards.push(card);
    }
  }

  /** Put it where it is at this moment of the turn (seconds into it, of so many in all). */
  update(seconds: number, turn: number): void {
    const eye = this.flight.eye;
    craftFrom(seconds, this.at).add(eye);
    craftFrom(seconds + 0.12, this.next).add(eye);
    this.body.position.copy(this.at);
    // it heads the way it is going, and noses down a very little
    this.body.lookAt(this.next);
    this.body.rotateX(0.05);
    this.body.updateMatrixWorld(true);
    this.plain.value = this.flight.plain ? 1 : 0;
    // Its lamps. The one on its roof, the warm red-orange of the lamps on the stacks; and a small red one at
    // either corner of its tail.
    const where = (x: number, y: number, z: number) => this.spot.set(x, y, z).applyMatrix4(this.hull.matrixWorld);
    // How bright they are. While it stands on the horizon they come up slowly, from next to nothing: a lamp
    // that might be one of the city's, and is seen to be a little brighter each time it is looked at. As the
    // turn ends they are let down again. And a long way off behind, they go out.
    const stood = Math.min(Math.max(seconds / STANDS_OFF.for, 0), 1);
    const back = this.at.z - eye.z;
    const lit =
      (0.12 + 0.88 * stood * stood) * Math.min(Math.max((turn - seconds) / 2.5, 0), 1) * (1 - eased((-back - 44) / 12));
    this.body.visible = lit > 0;
    this.lamp.value.copy(where(this.roofLamp.x, this.roofLamp.y, this.roofLamp.z));
    // (the roof lamp is drawn by its card, below: the lamps drawn as the city's are, are the two on its tail)
    this.lamps.set(0, this.spot, [0, 0, 0]);
    const off = this.spot.distanceTo(eye);
    // (how nearly under the flier it is: there, there is more flare than craft)
    const under = gentler(1 - off / (1.3 * HALO_WITHIN));
    this.roofs.uAt.value.copy(this.spot);
    // (Far off it is as small as a lamp can be drawn; and as it comes in it grows, to the size a lamp close
    // by is in a picture: it does not go on growing as the craft does.)
    // (how big its card is, as an angle: its bright heart is a ninth of that across)
    const across = 0.014 + 0.05 * (1 - eased(off / 26)) + 0.7 * under;
    this.roofs.uSize.value = Math.max(off, 0.5) * across;
    this.roofs.uLit.value = this.flight.plain ? 0 : 0.9 * lit * (1 - eased((off - 110) / 90));
    // (And what the lens adds to it, while it is close: at its full within fifteen metres or so, and none
    // at all beyond a hundred. Between, it comes up as the craft comes in and goes as it leaves.)
    // (by degrees, and slow ones: it begins to show from three times as far off as it is full at, and is a
    // long time coming to anything)
    const close = gentler(1 - (off - 0.5 * HALO_WITHIN) / (3.0 * HALO_WITHIN));
    this.halo.uSize.value = (0.14 + 0.3 * under) * Math.max(off, 0.5);
    this.halo.uLit.value = this.flight.plain ? 0 : (1.1 + 3.2 * under) * lit * close * close;
    for (const card of this.cards) card.visible = lit > 0;
    this.lamps.set(1, where(this.tail.x, this.tail.y, this.tail.z), [0.9 * lit, 0.08 * lit, 0.04 * lit]);
    this.lamps.set(2, where(this.tail.x, this.tail.y, -this.tail.z), [0.9 * lit, 0.08 * lit, 0.04 * lit]);
  }
}
