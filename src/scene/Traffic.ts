import * as THREE from 'three';
import type { Rng } from '../sim/rng';
import { WINDOW } from './windowPattern';

// The traffic outside the window. Every craft is a real object flying a path
// through the air beyond the glass, seen through the slats of the blind:
//
//   near lanes    speeders tearing past just outside, left to right or right
//                 to left, some peeling away upward as they go;
//   middle air    others crossing further off, smaller and slower to the eye;
//   far lanes     a steady stream a long way out, mostly lights;
//   the hauler    rarely, something very large and very slow: a municipal
//                 hauler working its way along the building with its beacons
//                 flashing and its searchlights playing over the windows;
//   the barge     rarer still, an advertising barge: a long hull carrying a
//                 great lit screen that runs one advert after another and
//                 washes the room in its colours as it drifts by.
//
// Distance takes the colour out of things: a craft far off is pale against
// the glow of the city, one close to is black.

/** Where the examiner sits, near enough. Paths are laid out as seen from here through the window. */
const EYE = new THREE.Vector3(0.3, 1.75, 11.2);
/** The glow of the city behind everything, as the blind lets it through. */
export const SKY = new THREE.Color(1.0, 0.86, 0.66).multiplyScalar(4.5);

/**
 * A point outside, given as where it appears in the window (u across, v up,
 * each -1..1 at the window's edges) and how far beyond the glass it is.
 */
function outside(u: number, v: number, beyond: number): THREE.Vector3 {
  const k = (EYE.z - (WINDOW.z - beyond)) / (EYE.z - WINDOW.z);
  return new THREE.Vector3(
    EYE.x + (WINDOW.x + u * WINDOW.half - EYE.x) * k,
    EYE.y + (WINDOW.y + v * WINDOW.half - EYE.y) * k,
    WINDOW.z - beyond,
  );
}

/** What the largest craft now in front of the window is doing to its light. */
export interface TrafficShadow {
  /** 0 nothing in the way .. 1 squarely in front. */
  amount: number;
  /** Where it is across the window and up it (-1..1), and which way it is heading (1 right, -1 left). */
  x: number;
  y: number;
  dir: number;
  /** How large it looms, against an ordinary speeder close to (1). */
  size: number;
  /** 0 a speeder's sleek outline .. 1 a slab. */
  boxy: number;
}

// ---------- the craft ----------

/** A body cut from a side profile, nose toward +x, and given a width. */
function profiled(points: Array<[number, number]>, width: number, smooth: boolean): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const pts = points.map(([x, y]) => new THREE.Vector2(x, y));
  shape.moveTo(pts[0].x, pts[0].y);
  if (smooth) shape.splineThru(pts.slice(1));
  else for (const p of pts.slice(1)) shape.lineTo(p.x, p.y);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false, curveSegments: 8 });
  g.translate(0, 0, -width / 2);
  return g;
}

interface Design {
  body: THREE.BufferGeometry;
  /** Nose to tail. */
  length: number;
  /** Lamps: where, how big, what colour, and whether it flashes. */
  lamps: Array<{ at: [number, number, number]; size: number; color: [number, number, number]; flash?: number }>;
}

const HEAD: [number, number, number] = [7, 8, 10];
const TAIL: [number, number, number] = [10, 1.1, 0.5];
const AMBER: [number, number, number] = [10, 5, 0.8];
const BLUE: [number, number, number] = [1.5, 4, 12];

function designs(): Design[] {
  return [
    // a sleek two-seater: long nose, one curve of canopy
    {
      body: profiled(
        [
          [-1.5, -0.2],
          [1.35, -0.22],
          [1.62, -0.06],
          [0.95, 0.12],
          [0.35, 0.42],
          [-0.45, 0.47],
          [-1.2, 0.26],
          [-1.58, 0.1],
        ],
        1.15,
        true,
      ),
      length: 3.2,
      lamps: [
        { at: [1.55, -0.05, 0.4], size: 0.07, color: HEAD },
        { at: [-1.55, 0.05, 0.4], size: 0.07, color: TAIL },
        { at: [-0.4, 0.5, 0], size: 0.05, color: BLUE, flash: 2.4 },
      ],
    },
    // a cab: a plain wedge, low at the nose and tall and square at the back
    {
      body: profiled(
        [
          [-1.45, -0.28],
          [1.45, -0.28],
          [1.68, -0.12],
          [0.15, 0.56],
          [-1.05, 0.64],
          [-1.5, 0.5],
          [-1.56, -0.1],
        ],
        1.3,
        false,
      ),
      length: 3.25,
      lamps: [
        { at: [1.62, -0.12, 0.45], size: 0.07, color: HEAD },
        { at: [-1.55, 0.2, 0.45], size: 0.08, color: TAIL },
        { at: [-0.6, 0.7, 0], size: 0.06, color: AMBER },
      ],
    },
    // a van: all box, with a step down to the cab
    {
      body: profiled(
        [
          [-1.6, -0.32],
          [1.45, -0.32],
          [1.62, -0.06],
          [1.55, 0.24],
          [1.05, 0.62],
          [-1.5, 0.66],
          [-1.64, 0.3],
        ],
        1.4,
        false,
      ),
      length: 3.3,
      lamps: [
        { at: [1.6, 0.0, 0.5], size: 0.08, color: HEAD },
        { at: [-1.62, 0.1, 0.5], size: 0.07, color: TAIL },
        { at: [-1.62, 0.55, 0.5], size: 0.05, color: AMBER, flash: 1.5 },
      ],
    },
    // a skiff: long, low and open, with a fin at the tail
    {
      body: profiled(
        [
          [-1.75, -0.13],
          [1.6, -0.15],
          [1.95, -0.02],
          [0.6, 0.1],
          [0.2, 0.3],
          [-0.4, 0.32],
          [-1.0, 0.14],
          [-1.45, 0.52],
          [-1.72, 0.52],
          [-1.82, 0.0],
        ],
        0.9,
        true,
      ),
      length: 3.75,
      lamps: [
        { at: [1.9, -0.02, 0.3], size: 0.06, color: HEAD },
        { at: [-1.78, 0.2, 0.3], size: 0.06, color: TAIL },
        { at: [-1.6, 0.56, 0], size: 0.05, color: [9, 1, 1], flash: 3 },
      ],
    },
  ];
}

/**
 * The hauler: a slab of a thing, a cab at the front and a long box behind,
 * hung about with beacons, running lights and searchlights.
 */
function haulerBody(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    parts.push(g);
  };
  box(7.2, 3.3, 3.4, -1.1, 0.1); // the box
  box(2.0, 2.3, 3.2, 3.5, -0.4); // the cab, set lower
  box(0.5, 0.9, 3.0, 4.6, -1.0); // its chin
  box(6.6, 0.3, 3.0, -1.1, 1.9); // roof rails
  box(1.2, 0.5, 1.0, 0.8, 2.2); // a housing on the roof
  box(0.25, 1.6, 0.25, -3.9, 2.4); // masts
  box(0.2, 1.1, 0.2, 2.2, 2.0);
  for (const x of [-3.4, -1.1, 1.2]) box(1.5, 0.5, 2.6, x, -1.8); // lift pods underneath
  // merged by hand: three's merge helper lives in the examples, and this is a handful of boxes
  const position: number[] = [];
  for (const g of parts) {
    const flat = g.toNonIndexed();
    position.push(...(flat.getAttribute('position').array as Float32Array));
    flat.dispose();
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  return merged;
}

/** The advertising barge: a long shallow hull, a deckhouse aft, and the back of a great screen standing on it. */
function bargeBody(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    parts.push(g);
  };
  box(11.4, 1.1, 3.2, 0, -1.95); // the hull
  box(1.3, 0.7, 2.4, 6.1, -1.85); // its bow
  box(8.0, 0.5, 1.3, 0, -2.7); // keel
  box(2.2, 1.3, 2.4, -4.4, -0.75); // deckhouse
  box(0.3, 2.9, 0.3, -5.0, 1.3); // mast
  box(7.1, 4.1, 0.3, 0.7, 1.0); // the screen's back and frame
  for (const x of [-2.2, 0.7, 3.6]) box(0.3, 1.0, 0.3, x, -1.2); // what it stands on
  const position: number[] = [];
  for (const g of parts) {
    const flat = g.toNonIndexed();
    position.push(...(flat.getAttribute('position').array as Float32Array));
    flat.dispose();
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  return merged;
}

/** The adverts the barge runs: for each, the colour it throws into the room. Their artwork is drawn in adArtwork(). */
const ADVERTS: Array<[number, number, number]> = [
  [1.0, 0.32, 0.62],
  [0.18, 0.9, 0.86],
  [1.0, 0.66, 0.16],
];
/** How long the barge's screen holds each advert. */
export const ADVERT_SECONDS = 4.5;

/**
 * The barge's adverts, drawn one above another on a single sheet. They are
 * this game's own: three invented brands, nothing taken from anywhere.
 */
function adArtwork(): THREE.Texture {
  if (typeof document === 'undefined') {
    // nowhere to draw (a test, say): a plain white sheet
    const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    blank.needsUpdate = true;
    return blank;
  }
  const w = 512,
    h = 288;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h * ADVERTS.length;
  const ctx = c.getContext('2d')!;
  ctx.textAlign = 'center';
  const title = (text: string, y: number, size: number, color: string, spacing = '0.12em') => {
    ctx.font = `700 ${size}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
    ctx.letterSpacing = spacing;
    ctx.fillStyle = color;
    ctx.fillText(text, w / 2, y);
  };

  // 1. SOMNA, a sleep aid: a banded moon going down behind a dusk sky
  const dusk = ctx.createLinearGradient(0, 0, 0, h);
  dusk.addColorStop(0, '#2a0a4a');
  dusk.addColorStop(0.6, '#c2185b');
  dusk.addColorStop(1, '#ff8a3c');
  ctx.fillStyle = dusk;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffe9c4';
  ctx.beginPath();
  ctx.arc(w / 2, 150, 92, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c2185b';
  for (let i = 0; i < 6; i++) ctx.fillRect(w / 2 - 100, 150 + i * 16 + i * i, 200, 3 + i * 1.6);
  title('SOMNA', 92, 76, '#ffffff', '0.22em');
  title('SLEEP IS A PLACE', 268, 22, '#ffe9c4', '0.3em');

  // 2. VERA LUX, an optician: rings like an iris
  ctx.translate(0, h);
  ctx.fillStyle = '#03201f';
  ctx.fillRect(0, 0, w, h);
  for (let i = 9; i > 0; i--) {
    ctx.strokeStyle = i % 2 ? '#35f0e0' : '#0d7f7a';
    ctx.lineWidth = i % 3 === 0 ? 7 : 3;
    ctx.beginPath();
    ctx.arc(128, h / 2, i * 13, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.arc(128, h / 2, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.font = '700 64px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  ctx.letterSpacing = '0.1em';
  ctx.fillStyle = '#e8fffd';
  ctx.fillText('VERA', 262, 132);
  ctx.fillStyle = '#35f0e0';
  ctx.fillText('LUX', 262, 200);
  ctx.font = '700 18px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  ctx.letterSpacing = '0.26em';
  ctx.fillStyle = '#9fded9';
  ctx.fillText('SEE WHAT YOU WANT', 262, 240);
  ctx.textAlign = 'center';

  // 3. KESTREL FREIGHT, a carrier: hazard stripes along the bottom
  ctx.translate(0, h);
  ctx.fillStyle = '#ffa41c';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#17110a';
  for (let i = -6; i < 16; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 48, h);
    ctx.lineTo(i * 48 + 24, h);
    ctx.lineTo(i * 48 + 24 + 70, h - 70);
    ctx.lineTo(i * 48 + 70, h - 70);
    ctx.fill();
  }
  ctx.fillRect(0, 0, w, 30);
  title('KESTREL', 118, 82, '#17110a', '0.14em');
  title('FREIGHT  /  ANYWHERE BY MORNING', 172, 22, '#17110a', '0.2em');

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

const screenVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const screenFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tAds;
uniform float uTime;
float hash(float n) { return fract(sin(n * 91.345) * 47453.5453); }
void main() {
  float turn = uTime / ${ADVERT_SECONDS.toFixed(1)};
  float which = mod(floor(turn), ${ADVERTS.length.toFixed(1)});
  // the picture tears for a moment as one advert gives way to the next
  float tear = step(fract(turn), 0.05) * (hash(floor(vUv.y * 22.0) + floor(turn)) - 0.5) * 0.3;
  vec2 uv = vec2(vUv.x + tear, (vUv.y + ${(ADVERTS.length - 1).toFixed(1)} - which) / ${ADVERTS.length.toFixed(1)});
  vec3 col = texture2D(tAds, uv).rgb;
  col *= 0.74 + 0.26 * sin(vUv.y * 260.0);          // the screen is made of rows of lamps
  col *= 0.92 + 0.08 * sin(uTime * 37.0);
  gl_FragColor = vec4(col * 3.4, 1.0);   // bright enough to glow, not so bright that its colours wash out
}
`;

// ---------- flying them ----------

interface Craft {
  root: THREE.Group;
  bodies: THREE.MeshBasicMaterial[];
  ghosts: THREE.Mesh[];
  lamps: Array<{ mesh: THREE.Mesh; flash: number; phase: number }>;
  path: THREE.CatmullRomCurve3;
  t: number;
  duration: number;
  length: number;
  near: boolean;
  /** One of the two great slow craft (the hauler or the barge). */
  hauler: boolean;
  /** The barge's screen, if this is the barge. */
  screen: THREE.ShaderMaterial | undefined;
  /** 1 heading right, -1 left. Only kept for the great craft. */
  heading: number;
  heard: boolean;
  /** Seconds it takes to cross the window itself. */
  cross: number;
  /** For the hauler: its searchlights, and the angle each is turned to. */
  beams: Array<{ pivot: THREE.Group; rate: number; phase: number }>;
  /** A far lane's craft goes round again when it runs out of sky. */
  loops: boolean;
}

const lampGeometry = new THREE.SphereGeometry(1, 10, 8);
const UP = new THREE.Vector3(0, 1, 0);

export class Traffic {
  readonly group = new THREE.Group();
  readonly shadow: TrafficShadow = { amount: 0, x: 0, y: 0, dir: 1, size: 1, boxy: 0 };
  /** A searchlight playing on the window: how bright in the room, and from which side. */
  readonly beam = { level: 0, x: 0 };
  /** How busy the air is. 0 clears it (the far lanes carry on). */
  density = 1;
  /** A speeder is about to pass close: how long it will take to cross, and the side it comes from (-1 left). */
  onPass: (seconds: number, from: number) => void = () => {};
  /** The hauler has come into hearing. */
  onHauler: (seconds: number, from: number) => void = () => {};
  /**
   * The advertising barge has come into hearing. showing: which advert is on
   * its screen; untilNext: seconds before the screen moves on to the next.
   */
  onBarge: (seconds: number, from: number, showing: number, untilNext: number) => void = () => {};
  /** The colour the barge's screen is throwing into the room this frame (black when there is no barge). */
  readonly glow = new THREE.Color(0, 0, 0);

  private readonly designs = designs();
  private readonly haulerGeometry = haulerBody();
  private readonly bargeGeometry = bargeBody();
  private adverts: THREE.Texture | undefined;
  private readonly craft: Craft[] = [];
  private time = 0;
  private nextNear: number;
  private nextMiddle: number;
  private nextHauler: number;
  private nextBarge: number;
  private readonly tangent = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly lift = new THREE.Vector3();
  private readonly basis = new THREE.Matrix4();
  private readonly seen = new THREE.Vector3();

  constructor(private readonly rng: Rng = Math.random) {
    this.nextNear = 4 + 5 * rng();
    this.nextMiddle = 2 + 4 * rng();
    this.nextHauler = 100 + 140 * rng();
    this.nextBarge = 220 + 260 * rng();
    // the far lanes are never empty
    for (let i = 0; i < 7; i++) this.launchFar(rng());
  }

  private between(lo: number, hi: number): number {
    return lo + (hi - lo) * this.rng();
  }

  private launch(
    design: Design | 'hauler' | 'barge',
    points: THREE.Vector3[],
    duration: number,
    opts: { near?: boolean; loops?: boolean; start?: number; cross?: number; heading?: number } = {},
  ): Craft {
    const hauler = design === 'hauler' || design === 'barge';
    const root = new THREE.Group();
    const geometry = design === 'hauler' ? this.haulerGeometry : design === 'barge' ? this.bargeGeometry : design.body;
    // The great craft carry their lamps and lights on the side that faces the
    // building, whichever way they are going: +1 or -1 along their own width.
    const face = (opts.heading ?? 1) >= 0 ? 1 : -1;
    const bodies: THREE.MeshBasicMaterial[] = [];
    const ghosts: THREE.Mesh[] = [];
    // A craft close to and going fast is never seen sharp: it is drawn several
    // times along its path, each faint, so that it smears.
    const copies = opts.near && !hauler ? 7 : 1;
    for (let i = 0; i < copies; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: copies > 1,
        opacity: copies > 1 ? 0.3 : 1,
        depthWrite: copies === 1,
      });
      bodies.push(material);
      const mesh = new THREE.Mesh(geometry, material);
      if (i === 0) root.add(mesh);
      else {
        ghosts.push(mesh);
        this.group.add(mesh);
      }
    }
    const lamps: Craft['lamps'] = [];
    const lamp = (at: [number, number, number], size: number, color: [number, number, number], flash = 0) => {
      const mesh = new THREE.Mesh(lampGeometry, new THREE.MeshBasicMaterial({ color: new THREE.Color(...color) }));
      mesh.position.set(...at);
      mesh.scale.setScalar(size);
      root.add(mesh);
      lamps.push({ mesh, flash, phase: this.rng() * 6.283 });
    };
    const beams: Craft['beams'] = [];
    let screen: THREE.ShaderMaterial | undefined;
    const searchlight = (x: number, y: number, z: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, z * face);
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(1.5, 8, 20, 1, true),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(0.5, 0.62, 0.8),
          transparent: true,
          opacity: 0.13,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      // the cone's point at the lamp, opening out toward the building, and ending at its wall
      cone.geometry.translate(0, -4, 0);
      cone.rotation.x = (-face * Math.PI) / 2;
      pivot.add(cone);
      root.add(pivot);
      lamp([x, y, (z + 0.05) * face], 0.2, [9, 10, 12]);
      beams.push({ pivot, rate: this.between(0.5, 0.9), phase: this.rng() * 6.283 });
    };
    if (design === 'barge') {
      // the screen, facing the building, with a row of bulbs along its top and bottom
      this.adverts ??= adArtwork();
      screen = new THREE.ShaderMaterial({
        vertexShader: screenVertex,
        fragmentShader: screenFragment,
        uniforms: { tAds: { value: this.adverts }, uTime: { value: 0 } },
      });
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 3.7), screen);
      panel.position.set(0.7, 1.0, 0.17 * face);
      if (face < 0) panel.rotation.y = Math.PI;
      root.add(panel);
      for (let i = 0; i < 10; i++)
        for (const y of [-1.0, 3.0]) lamp([-2.6 + i * 0.73, y, 0.2 * face], 0.055, [10, 7, 3], 0.8 + 0.25 * (i % 3));
      for (const x of [-4.2, -1.4, 1.4, 4.2]) lamp([x, -2.55, 1.2 * face], 0.2, [3, 6, 10]); // lift pods
      lamp([-5.0, 2.8, 0], 0.09, [10, 1, 1], 0.9);
      lamp([6.7, -1.8, 0.9 * face], 0.13, HEAD);
      for (let i = 0; i < 8; i++) lamp([-5.2 + i * 1.5, -1.45, 1.62 * face], 0.06, i % 2 ? [9, 1.2, 0.6] : [2, 9, 6]);
      searchlight(-4.4, -0.2, 1.3);
      searchlight(5.2, -1.4, 1.3);
    } else if (hauler) {
      // beacons at the corners, a row of running lights down the flank, the glow of the lift pods
      for (const [x, z] of [
        [-4.6, 1.75],
        [2.5, 1.75],
        [4.55, 1.65],
      ])
        lamp([x, 1.85, z * face], 0.16, AMBER, 1.6);
      for (let i = 0; i < 9; i++)
        lamp([-4.4 + i * 0.85, -1.5, 1.75 * face], 0.07, i % 3 === 0 ? [9, 1.2, 0.6] : [2, 9, 6]);
      for (const x of [-3.4, -1.1, 1.2]) lamp([x, -2.1, 0.9 * face], 0.22, [3, 6, 10]);
      lamp([-3.9, 3.25, 0], 0.09, [10, 1, 1], 0.9);
      lamp([4.7, -0.3, 1.1 * face], 0.14, HEAD);
      // searchlights: cones of light swung slowly over the face of the building
      searchlight(-2.8, 1.2, 1.75);
      searchlight(0.6, -1.4, 1.75);
      searchlight(3.3, 0.6, 1.75);
    } else for (const l of design.lamps) lamp(l.at, l.size, l.color, l.flash ?? 0);

    this.group.add(root);
    const craft: Craft = {
      root,
      bodies,
      ghosts,
      lamps,
      path: new THREE.CatmullRomCurve3(points, false, 'centripetal'),
      t: opts.start ?? 0,
      duration,
      length: design === 'hauler' ? 9.6 : design === 'barge' ? 11.6 : design.length,
      near: opts.near ?? false,
      hauler,
      screen,
      heading: face,
      heard: false,
      cross: opts.cross ?? duration / 4,
      beams,
      loops: opts.loops ?? false,
    };
    this.craft.push(craft);
    return craft;
  }

  private pick(): Design {
    return this.designs[Math.floor(this.rng() * this.designs.length)];
  }

  /** Send a speeder past close to the window now. */
  sendSpeeder(): void {
    const dir = this.rng() < 0.5 ? -1 : 1;
    const v = this.between(-0.55, 0.5);
    const beyond = this.between(2.6, 4.5);
    // some dawdle and some tear by: from a little over half the usual speed to nearly twice it
    const pace = 0.6 * Math.pow(3.1, this.rng());
    const cross = this.between(0.38, 0.78) / pace; // seconds to cross the window itself
    if (this.rng() < 0.3) {
      // one that comes in level and peels away upward and outward as it passes
      this.launch(
        this.pick(),
        [
          outside(-4.4 * dir, v - 0.15, beyond),
          outside(-1.6 * dir, v - 0.05, beyond + 0.3),
          outside(0.1 * dir, v + 0.35, beyond + 2.5),
          outside(0.9 * dir, v + 1.5, beyond + 10),
          outside(1.3 * dir, v + 3.6, beyond + 26),
        ],
        cross * 3.6,
        { near: true, cross },
      );
    } else {
      this.launch(
        this.pick(),
        [
          outside(-4.4 * dir, v + this.between(-0.1, 0.1), beyond),
          outside(0, v, beyond + this.between(-0.4, 0.4)),
          outside(4.4 * dir, v + this.between(-0.15, 0.15), beyond),
        ],
        cross * 4.4,
        { near: true, cross },
      );
    }
  }

  private launchMiddle(): void {
    const dir = this.rng() < 0.5 ? -1 : 1;
    const beyond = this.between(16, 48);
    const v = this.between(-0.7, 0.8);
    const kind = this.rng();
    const points =
      kind < 0.5
        ? // straight across, drifting a little up or down
          [
            outside(-1.9 * dir, v, beyond),
            outside(0, v + this.between(-0.1, 0.1), beyond),
            outside(1.9 * dir, v + this.between(-0.3, 0.3), beyond),
          ]
        : kind < 0.75
          ? // coming down out of the murk and across, closing all the while
            [
              outside(1.5 * dir, 1.7, beyond + 50),
              outside(0.7 * dir, 0.8, beyond + 22),
              outside(-0.4 * dir, 0.1, beyond + 6),
              outside(-1.9 * dir, -0.5, beyond),
            ]
          : // climbing away up and out
            [
              outside(-1.9 * dir, v - 0.3, beyond),
              outside(-0.5 * dir, v, beyond + 4),
              outside(0.4 * dir, v + 0.8, beyond + 18),
              outside(0.8 * dir, 1.9, beyond + 46),
            ];
    this.launch(this.pick(), points, this.between(2.2, 5) * (0.6 + beyond / 40));
  }

  private launchFar(start = 0): void {
    // two lanes a long way out, slanting across the sky in opposite directions
    const lane = this.rng() < 0.5 ? 0 : 1;
    const dir = lane === 0 ? 1 : -1;
    const beyond = lane === 0 ? this.between(90, 120) : this.between(140, 190);
    const v0 = lane === 0 ? 0.55 : -0.1;
    const wobble = this.between(-0.06, 0.06);
    this.launch(
      this.pick(),
      [
        outside(-1.5 * dir, v0 - 0.25 + wobble, beyond),
        outside(0, v0 + wobble, beyond + 8),
        outside(1.5 * dir, v0 + 0.3 + wobble, beyond),
      ],
      this.between(14, 24),
      { loops: true, start },
    );
  }

  /** Bring the hauler past now. */
  sendHauler(): void {
    if (this.craft.some((c) => c.hauler)) return; // one great craft at a time
    const dir = this.rng() < 0.5 ? -1 : 1;
    const v = this.between(-0.2, 0.12);
    this.launch(
      'hauler',
      [outside(-3.3 * dir, v, 8.5), outside(0, v + 0.05, 8), outside(3.3 * dir, v, 8.5)],
      this.between(12, 16),
      {
        heading: dir,
      },
    );
  }

  /** Bring the advertising barge past now. */
  sendBarge(): void {
    if (this.craft.some((c) => c.hauler)) return;
    const dir = this.rng() < 0.5 ? -1 : 1;
    const v = this.between(-0.12, 0.1);
    this.launch(
      'barge',
      [outside(-3.5 * dir, v, 11), outside(0, v, 10.4), outside(3.5 * dir, v, 11)],
      this.between(18, 24),
      {
        heading: dir,
      },
    );
  }

  update(dt: number): void {
    this.time += dt;
    const busy = Math.max(this.density, 0.05);
    if (this.density > 0) {
      if (this.time > this.nextNear) {
        this.sendSpeeder();
        // they come singly, and now and then a few close together
        this.nextNear = this.time + (this.rng() < 0.25 ? this.between(0.8, 2.6) : this.between(7, 22)) / busy;
      }
      if (this.time > this.nextMiddle) {
        this.launchMiddle();
        this.nextMiddle = this.time + this.between(3, 10) / busy;
      }
      if (this.time > this.nextHauler) {
        this.sendHauler();
        this.nextHauler = this.time + this.between(170, 340) / busy;
      }
      if (this.time > this.nextBarge) {
        // (if the hauler is in the way, it waits its turn)
        const clear = !this.craft.some((c) => c.hauler);
        if (clear) this.sendBarge();
        this.nextBarge = this.time + (clear ? this.between(260, 520) / busy : 25);
      }
    }

    const shadow = this.shadow;
    shadow.amount = 0;
    this.beam.level = 0;
    this.glow.setRGB(0, 0, 0);
    for (let i = this.craft.length - 1; i >= 0; i--) {
      const c = this.craft[i];
      c.t += dt / c.duration;
      if (c.t >= 1) {
        if (c.loops) c.t -= 1;
        else {
          this.retire(c);
          this.craft.splice(i, 1);
          continue;
        }
      }
      this.place(c.root, c, c.t);
      // the smear: copies trailing back along the path, fainter the further back
      c.ghosts.forEach((ghost, k) => {
        this.place(ghost, c, Math.max(0, c.t - ((k + 1) * 0.016) / c.duration));
        c.bodies[k + 1].opacity = 0.26 * (1 - k / c.ghosts.length);
      });

      // distance takes the black out of it
      const beyond = WINDOW.z - c.root.position.z;
      const haze = 1 - Math.exp(-beyond / 75);
      for (const body of c.bodies) body.color.copy(SKY).multiplyScalar(0.9 * haze * haze);
      for (const lamp of c.lamps)
        lamp.mesh.visible = lamp.flash === 0 || Math.sin(this.time * lamp.flash * 6.283 + lamp.phase) > 0.2;

      // where it stands in the window, as the examiner sees it
      const k = (EYE.z - WINDOW.z) / (EYE.z - c.root.position.z);
      this.seen.copy(c.root.position).sub(EYE).multiplyScalar(k).add(EYE);
      const u = (this.seen.x - WINDOW.x) / WINDOW.half;
      const v = (this.seen.y - WINDOW.y) / WINDOW.half;
      const looms = ((c.length / 3.25) * k) / (c.hauler ? 2.2 : 1);

      if (c.near || c.hauler) {
        const reach = c.hauler ? 2.4 : 1.6;
        const amount =
          Math.min(1, Math.max(0, (reach - Math.abs(u)) * 3)) * Math.min(1, Math.max(0, (1.5 - Math.abs(v)) * 3));
        if (amount * looms > shadow.amount * shadow.size || shadow.amount === 0) {
          this.path(c, Math.min(1, c.t + 0.01), this.tangent);
          shadow.amount = amount;
          shadow.x = u;
          shadow.y = v;
          shadow.dir = this.tangent.x - c.root.position.x >= 0 ? 1 : -1;
          shadow.size = c.hauler ? 2.6 : looms;
          shadow.boxy = c.hauler ? 1 : 0;
        }
        // heard a moment before it is seen
        if (!c.heard && Math.abs(u) < (c.hauler ? 3.2 : 3.4)) {
          c.heard = true;
          const from = u < 0 ? -1 : 1;
          if (c.screen) {
            const turn = this.time / ADVERT_SECONDS;
            this.onBarge(
              c.duration * (1 - c.t),
              from,
              Math.floor(turn) % ADVERTS.length,
              (1 - (turn - Math.floor(turn))) * ADVERT_SECONDS,
            );
          } else if (c.hauler) this.onHauler(c.duration * (1 - c.t), from);
          else this.onPass(c.cross, from);
        }
      }

      // the barge's screen throws its colour into the room while it is in the window
      if (c.screen) {
        c.screen.uniforms.uTime.value = this.time;
        const showing = ADVERTS[Math.floor(this.time / ADVERT_SECONDS) % ADVERTS.length];
        const inView = Math.min(1, Math.max(0, (2.3 - Math.abs(u)) * 1.1));
        this.glow
          .setRGB(showing[0], showing[1], showing[2])
          .multiplyScalar(0.2 * inView * (0.92 + 0.08 * Math.sin(this.time * 37)));
      }

      // the hauler's searchlights swing to and fro; when one comes round onto this window the room is flooded
      for (const b of c.beams) {
        const swing = 0.75 * Math.sin(this.time * b.rate + b.phase);
        const tilt = 0.3 * Math.sin(this.time * b.rate * 0.63 + b.phase * 1.7);
        b.pivot.rotation.set(tilt, swing, 0);
        // the angle from this lamp to the window, set against where the lamp is pointing
        const toWindow = Math.atan2(
          WINDOW.x - (c.root.position.x + b.pivot.position.x * c.heading),
          WINDOW.z - c.root.position.z,
        );
        const off = swing - toWindow;
        const hit = Math.exp(-(off * off) / 0.035) * Math.exp(-(tilt * tilt) / 0.12);
        if (hit > this.beam.level) {
          this.beam.level = hit;
          this.beam.x = Math.max(-1, Math.min(1, -u * 0.6));
        }
      }
    }
  }

  private path(c: Craft, t: number, into: THREE.Vector3): THREE.Vector3 {
    return c.path.getPoint(Math.min(1, Math.max(0, t)), into);
  }

  /** Put a body on its path at t, nose along the direction of travel. */
  private place(object: THREE.Object3D, c: Craft, t: number): void {
    this.path(c, t, object.position);
    c.path.getTangent(Math.min(1, Math.max(0, t)), this.tangent);
    this.side.crossVectors(this.tangent, UP).normalize();
    this.lift.crossVectors(this.side, this.tangent).normalize();
    this.basis.makeBasis(this.tangent, this.lift, this.side);
    object.quaternion.setFromRotationMatrix(this.basis);
  }

  private retire(c: Craft): void {
    this.group.remove(c.root, ...c.ghosts);
    for (const m of c.bodies) m.dispose();
    for (const l of c.lamps) (l.mesh.material as THREE.Material).dispose();
    c.screen?.dispose();
    for (const b of c.beams)
      b.pivot.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
        }
      });
  }
}
