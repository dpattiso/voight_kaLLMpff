import * as THREE from 'three';
import type { Flight } from './city';

// A patrol craft, that goes by. It comes up the way toward the flier from far ahead, hangs close beside it
// for a moment as it passes, and goes off behind toward the great houses on the horizon: so that it is seen
// coming in the picture of what is ahead, and seen going in the picture of what is behind. Once in every
// turn of the flight.
//
// It is our own: a pod of a hull with a glazed nose, a lifting drum out on a stub of wing at either side, and
// two booms back from the drums to a tail. Its patrol lamps are dark; the one lamp on its back is lit.
//
// It does not fly as a thing on a rail. It is held up by its drums, and hangs: it sways from side to side and
// rises and sinks a little all the time, leans into each sway, slows almost to a stand as it comes abreast,
// and gathers way again as it leaves.

/** How long the craft is, in heights (a tall stack is a height and a half or so). */
const LONG = 0.24;
/** When in the turn it is abreast of the flier (seconds), and how far to one side of it and below it then. */
const ABREAST = { at: 13, aside: 0.85, under: 0.32 };
/** Which way round behind the great house it makes for lies (as the houses are laid on the sky: see city.ts). */
const MAKES_FOR = -0.105;

/** Where it is, from the flier, so many seconds into the turn: across the way, up, and along it (ahead is more than nothing). */
export function craftFrom(seconds: number, into = new THREE.Vector3()): THREE.Vector3 {
  const since = seconds - ABREAST.at;
  // (slowest as it comes abreast, and quicker the further off it is either way: far enough off by the turn's
  // end, and far enough at its beginning, to be out of sight when the one becomes the other)
  const far = 0.8 * Math.pow(Math.abs(since), 1.6) + 0.4 * Math.abs(since);
  const along = since < 0 ? far : -far;
  // (coming, it keeps to its side of the way; going, it bears off toward the house, and climbs to it)
  const bears = Math.min(Math.max((far - 4) / 66, 0), 1);
  const eased = bears * bears * (3 - 2 * bears);
  const aside =
    since < 0 ? ABREAST.aside + 0.018 * far : ABREAST.aside + (-far * Math.tan(MAKES_FOR) - ABREAST.aside) * eased;
  // (It comes down out of the sky to pass, and goes up into it again as it leaves: so that far off, either
  // way, its lamp is a lamp in the sky and not one more among the city's.)
  const up = -ABREAST.under + (since < 0 ? 0.02 : 0.03) * far;
  // what its hanging adds: a slow sway and a quicker one, a rise and fall, never in step with one another
  const sway = 0.2 * Math.sin(seconds * 0.93 + 1.0) + 0.07 * Math.sin(seconds * 2.3);
  const heave = 0.06 * Math.sin(seconds * 1.7 + 0.5) + 0.03 * Math.sin(seconds * 3.3 + 2.0);
  return into.set(aside + sway, up + heave, along);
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
  col += vec3(0.55, 0.66, 0.8) * 0.05 * max(dot(n, to * inversesqrt(max(off2, 1e-8))), 0.0) / (1.0 + 900.0 * off2);
  col += uGlows;
  // (far off it goes into the air, as everything does)
  float far = length(vAt - cameraPosition);
  col = mix(col, vec3(0.006, 0.003, 0.002), smoothstep(30.0, 200.0, far));
  gl_FragColor = vec4(col, 1.0);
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

  constructor(private readonly flight: Flight) {
    const metal = new THREE.ShaderMaterial({
      vertexShader: bodyVertex,
      fragmentShader: bodyFragment,
      uniforms: { uLamp: this.lamp, uGlows: { value: new THREE.Vector3() }, uPlain: this.plain },
    });
    const glazed = new THREE.ShaderMaterial({
      vertexShader: bodyVertex,
      fragmentShader: bodyFragment,
      uniforms: { uLamp: this.lamp, uGlows: { value: new THREE.Vector3(0.012, 0.02, 0.022) }, uPlain: this.plain },
    });
    // (Built nose toward +z, in lengths of its own half-length; every piece is shaped in its own geometry, so
    // that none is stretched as it is drawn and its faces are told truly.)
    const piece = (geometry: THREE.BufferGeometry, x: number, y: number, z: number, stuff = metal) => {
      const mesh = new THREE.Mesh(geometry.translate(x, y, z), stuff);
      mesh.frustumCulled = false;
      this.body.add(mesh);
    };
    const lying = (geometry: THREE.BufferGeometry) => geometry.rotateX(Math.PI / 2);
    // the hull, and its glazed nose
    piece(new THREE.SphereGeometry(1, 18, 12).scale(0.34, 0.2, 1.0), 0, 0, 0);
    piece(new THREE.SphereGeometry(1, 14, 10).scale(0.23, 0.15, 0.4), 0, 0.12, 0.42, glazed);
    for (const side of [-1, 1]) {
      // a lifting drum at either side, with a collar round it, out on a stub of wing
      piece(lying(new THREE.CylinderGeometry(0.15, 0.12, 0.8, 12)), side * 0.64, -0.03, -0.02);
      piece(lying(new THREE.CylinderGeometry(0.19, 0.19, 0.1, 12)), side * 0.64, -0.03, 0.22);
      piece(new THREE.BoxGeometry(0.4, 0.04, 0.34), side * 0.44, 0, -0.02);
      // a boom back from it to the tail, and a fin standing on the boom's end
      piece(new THREE.BoxGeometry(0.055, 0.055, 0.95), side * 0.64, 0.03, -0.88);
      piece(new THREE.BoxGeometry(0.03, 0.26, 0.24), side * 0.64, 0.17, -1.28);
      // and a skid under the hull, on two struts
      piece(new THREE.BoxGeometry(0.03, 0.03, 0.9), side * 0.2, -0.27, 0.05);
      for (const end of [-0.25, 0.35]) piece(new THREE.BoxGeometry(0.025, 0.1, 0.025), side * 0.2, -0.21, end);
    }
    piece(new THREE.BoxGeometry(1.33, 0.03, 0.2), 0, 0.05, -1.3);
    // (the post its one lit lamp stands on, and the dark bar of patrol lamps across its back behind that)
    piece(new THREE.CylinderGeometry(0.016, 0.016, 0.1, 6), 0, 0.24, -0.12);
    piece(new THREE.BoxGeometry(0.4, 0.035, 0.07), 0, 0.2, -0.32);
    this.body.scale.setScalar(LONG / 2);
    flight.addForFlier(this.body);
    this.lamps = flight.movingLamps(5);
  }

  /** Put it where it is at this moment of the turn (seconds into it, of so many in all). */
  update(seconds: number, turn: number): void {
    const eye = this.flight.eye;
    craftFrom(seconds, this.at).add(eye);
    craftFrom(seconds + 0.12, this.next).add(eye);
    this.body.position.copy(this.at);
    // it heads the way it is going; leans into its sway; and noses down a little, more as it gathers way
    this.body.lookAt(this.next);
    this.body.rotateZ(-(0.32 * Math.cos(seconds * 0.93 + 1.0) + 0.14 * Math.cos(seconds * 2.3)));
    this.body.rotateX(0.07 + 0.05 * Math.cos(seconds * 1.7 + 0.5));
    this.body.updateMatrixWorld(true);
    this.plain.value = this.flight.plain ? 1 : 0;
    // Its lamps. The one on its back, white with a little blue in it, and a glare round it in the thick air;
    // the dull glow under either drum of whatever holds it up; and a small red lamp at the head of either fin.
    const where = (x: number, y: number, z: number) => this.spot.set(x, y, z).applyMatrix4(this.body.matrixWorld);
    this.lamp.value.copy(where(0, 0.31, -0.12));
    // (as the turn ends, and as it begins again, they are let down and brought up: it is far off both times,
    // but not so far that a lamp could go out and come on again unseen)
    const lit = Math.min(Math.max(seconds / 2.5, 0), 1) * Math.min(Math.max((turn - seconds) / 2.5, 0), 1);
    this.body.visible = lit > 0;
    this.lamps.set(0, this.spot, [2.6 * lit, 3.0 * lit, 3.6 * lit], true);
    this.lamps.set(1, where(0.64, -0.14, -0.02), [0.25 * lit, 0.75 * lit, 0.7 * lit]);
    this.lamps.set(2, where(-0.64, -0.14, -0.02), [0.25 * lit, 0.75 * lit, 0.7 * lit]);
    this.lamps.set(3, where(0.64, 0.32, -1.3), [0.9 * lit, 0.08 * lit, 0.04 * lit]);
    this.lamps.set(4, where(-0.64, 0.32, -1.3), [0.9 * lit, 0.08 * lit, 0.04 * lit]);
  }
}
