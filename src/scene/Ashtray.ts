import * as THREE from 'three';

// The examiner's side of the table: a heavy glass ashtray with a cigarette
// left burning on its rim, and the thread of smoke that climbs from it. It is
// part of the room, so the window lights it, it throws a shadow, and the
// polished table shows it upside down.

const ribbonVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Smoke off a resting cigarette: a thread as thin as a pencil line that
// climbs straight for a hand's width, begins to waver, and then folds over on
// itself and thins away.
export const ribbonFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uLight;
uniform float uGust;     // 0 still air .. 1 a breath from the right, blowing it over to the left
float hash(float n) { return fract(sin(n) * 43758.5453); }
float noise(float x) {
  float i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(hash(i), hash(i + 1.0), f);
}
void main() {
  // 0 at the cigarette, 1 where it has gone. (Held to that range: at the sheet's own edges,
  // with the picture's edges being smoothed, a point can be handed a place just outside the
  // sheet, and a power of a number below nothing is no number at all. One such point is
  // enough to black the whole picture out once the bloom has spread it.)
  float y = clamp(vUv.y, 0.0, 1.0);
  float t = uTime;
  // the higher it has risen, the further the room's air has pushed it about
  float sway = (noise(y * 2.6 - t * 0.22) - 0.5) * 0.75 * y * smoothstep(0.1, 0.6, y)
             + (noise(y * 7.5 - t * 0.5 + 3.7) - 0.5) * 0.26 * smoothstep(0.18, 0.5, y);
  // A breath across the table from the right carries it over to the left: hardly at all where
  // it leaves the cigarette, more the higher it has climbed. Smoke that is being carried does
  // not wander as much, and it is spread thinner.
  sway *= 1.0 - 0.45 * uGust;
  float x = vUv.x - 0.5 - sway + uGust * 0.3 * pow(max(y, 0.0), 1.5);
  float width = mix(0.007, 0.075, y * y) * (1.0 + 1.3 * uGust * y);
  float thread = exp(-x * x / (width * width));
  // where it folds, it separates into two or three strands
  float strands = 0.55 + 0.45 * sin(x / width * 2.4 + noise(y * 9.0 - t * 0.7) * 6.0);
  thread *= mix(1.0, strands, smoothstep(0.3, 0.75, y));
  float alpha = thread * smoothstep(0.0, 0.015, y) * (1.0 - smoothstep(0.55, 1.0, y)) * mix(0.6, 0.28, y) * (1.0 - 0.3 * uGust * y);
  gl_FragColor = vec4(vec3(0.86, 0.86, 0.84) * (0.3 + 1.0 * uLight), alpha);
}
`;

/**
 * A breath across the table: how long it takes to get to the ashtray (seconds), how long it
 * takes to build once it is there, and how quickly it dies away.
 */
export const GUST = { arrives: 1.0, builds: 1.8, dies: 3.2 };

/** How hard the thread of smoke is being blown aside, so long after the subject breathed out: 0 not at all .. 1. */
export function gustAt(since: number): number {
  if (!(since > GUST.arrives)) return 0;
  const t = since - GUST.arrives;
  const up = Math.min(1, t / GUST.builds);
  return up * up * (3 - 2 * up) * Math.exp(-Math.max(0, t - GUST.builds) / GUST.dies);
}

const RADIUS = 0.36;
/** How far the turned curve under the dish stands clear of a flat surface at its edge. */
const SEAT = 0.02;
const RIM = 0.135;
const GAUGE = 0.023; // half the thickness of a cigarette

export class Ashtray {
  readonly group = new THREE.Group();
  /** The thread of smoke. Not something a table top reflects sharply enough to be worth drawing twice. */
  readonly smoke: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  /** Where the cigarette's lit end is, in the room: where its smoke starts from. */
  readonly tip = new THREE.Vector3();
  private readonly ember: THREE.MeshStandardMaterial;
  /** The dark where it sits: the light that cannot get in under its edge. */
  readonly contact: THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial>;

  private readonly glass: THREE.MeshPhysicalMaterial;

  /**
   * Draw the dish as glass that light goes through (the table is seen through it, bent and
   * stained amber, darker where the glass is thick), or as dark glass that only shines. The
   * first has the room drawn an extra time for it to look through.
   */
  setClear(on: boolean): void {
    const glass = this.glass;
    if (on === glass.transmission > 0) return;
    glass.transmission = on ? 1 : 0;
    glass.thickness = on ? 0.28 : 0;
    glass.ior = 1.52;
    glass.color.set(on ? 0xd9b27c : 0x3a2412);
    glass.attenuationColor.set(0x6b3a12);
    glass.attenuationDistance = on ? 0.16 : Infinity;
    glass.roughness = on ? 0.06 : 0.12;
    glass.needsUpdate = true;
  }

  /** y: the height of the surface it stands on. */
  constructor(x: number, z: number, y = 0) {
    const g = this.group;
    // (set into the surface by the depth of the curve under its base)
    g.position.set(x, y - SEAT, z);

    // the dish: thick dark glass, turned
    const profile = [
      [0, 0],
      [RADIUS - 0.06, 0],
      [RADIUS - 0.01, 0.025],
      [RADIUS, RIM - 0.02],
      [RADIUS - 0.012, RIM],
      [RADIUS - 0.045, RIM],
      [RADIUS - 0.075, 0.06],
      [RADIUS - 0.1, 0.045],
      [0, 0.04],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const glass = new THREE.MeshPhysicalMaterial({
      color: 0x3a2412,
      roughness: 0.12,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      envMapIntensity: 3,
    });
    this.glass = glass;
    const dish = new THREE.Mesh(new THREE.LatheGeometry(profile, 40), glass);
    dish.castShadow = dish.receiveShadow = true;
    g.add(dish);

    // what is in it: a bed of ash and two stubs from earlier in the shift
    const ashMaterial = new THREE.MeshStandardMaterial({ color: 0x6a6761, roughness: 1 });
    const bed = new THREE.Mesh(new THREE.CircleGeometry(RADIUS - 0.09, 24), ashMaterial);
    bed.rotation.x = -Math.PI / 2;
    bed.position.y = 0.05;
    bed.receiveShadow = true;
    g.add(bed);
    const paper = new THREE.MeshStandardMaterial({ color: 0xe6e0d2, roughness: 0.9 });
    const filter = new THREE.MeshStandardMaterial({ color: 0xb8823e, roughness: 0.85 });
    for (const [sx, sz, turn] of [
      [-0.11, 0.07, 0.5],
      [0.02, -0.13, 2.3],
    ]) {
      const stub = new THREE.Mesh(new THREE.CylinderGeometry(GAUGE, GAUGE * 1.15, 0.13, 10), filter);
      stub.rotation.set(Math.PI / 2 - 0.25, 0, turn, 'ZXY');
      stub.position.set(sx, 0.075, sz);
      stub.castShadow = true;
      g.add(stub);
    }

    // the one still burning, left across the rim: filter out over the table, the lit end in over the dish
    const smoking = new THREE.Group();
    const part = (length: number, at: number, material: THREE.Material, radius = GAUGE) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 12), material);
      m.rotation.z = Math.PI / 2; // along the group's x
      m.position.x = at + length / 2;
      m.castShadow = true;
      smoking.add(m);
      return m;
    };
    this.ember = new THREE.MeshStandardMaterial({ color: 0x1a0d08, emissive: 0xff5a1c, emissiveIntensity: 2 });
    // lengths along the cigarette, from the filter end at -0.17 to the tip of the ash at +0.33
    part(0.13, -0.17, filter);
    part(0.3, -0.04, paper);
    part(0.014, 0.26, this.ember, GAUGE * 0.98);
    part(0.056, 0.274, ashMaterial, GAUGE * 0.92);
    const tilt = 0.17; // the lit end hangs lower
    const swing = 0.5; // and it lies at an angle to the examiner, not square on
    smoking.rotation.set(0, Math.PI - swing, 0);
    smoking.rotateZ(-tilt);
    // it rests where it crosses the rim
    const rest = new THREE.Vector3(Math.cos(swing) * (RADIUS - 0.03), RIM + GAUGE, -Math.sin(swing) * (RADIUS - 0.03));
    smoking.position.copy(rest);
    g.add(smoking);

    // Where it meets the table: close under its edge almost no light gets in, and that
    // dark is what says a thing is resting on a surface and not hanging over it.
    this.contact = new THREE.Mesh(
      new THREE.CircleGeometry(RADIUS * 1.55, 40),
      new THREE.ShaderMaterial({
        vertexShader: ribbonVertex,
        fragmentShader: /* glsl */ `
          precision highp float;
          varying vec2 vUv;
          void main() {
            float r = length(vUv - 0.5) / 0.5 * 1.55;                 // 1 at the dish's own edge
            float dark = 0.78 * smoothstep(1.5, 0.98, r) * smoothstep(0.55, 0.9, r)   // deepest right at the edge
                       + 0.5 * smoothstep(1.0, 0.8, r);                             // and whatever shows of the table beneath it
            gl_FragColor = vec4(0.0, 0.0, 0.0, clamp(dark, 0.0, 0.85));
          }
        `,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.contact.rotation.x = -Math.PI / 2;
    this.contact.position.y = SEAT + 0.004;
    this.contact.renderOrder = 1;
    g.add(this.contact);

    // the smoke rises from the lit end
    const height = 2.5;
    this.smoke = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6, height),
      new THREE.ShaderMaterial({
        vertexShader: ribbonVertex,
        fragmentShader: ribbonFragment,
        uniforms: { uTime: { value: 0 }, uLight: { value: 1 }, uGust: { value: 0 } },
        transparent: true,
        depthWrite: false,
      }),
    );
    g.updateMatrixWorld(true);
    const tip = smoking.localToWorld(new THREE.Vector3(0.27, GAUGE, 0));
    this.tip.copy(tip);
    this.smoke.position.set(tip.x, tip.y + height / 2, tip.z);
  }

  /** light: how bright the window light is at this moment (1 is usual). */
  /** The subject has breathed out across the table: their breath will reach this smoke in a moment. */
  blow(): void {
    this.blownAt = this.now;
  }
  private now = 0;
  private blownAt = -Infinity;

  update(time: number, light: number): void {
    this.now = time;
    this.smoke.material.uniforms.uGust.value = gustAt(time - this.blownAt);
    this.smoke.material.uniforms.uTime.value = time;
    this.smoke.material.uniforms.uLight.value = light;
    // the ember breathes, as a cigarette nobody is drawing on does
    this.ember.emissiveIntensity = 1.6 + 0.7 * Math.sin(time * 1.7) * Math.sin(time * 0.6) + 0.3 * Math.sin(time * 9.0);
  }
}
