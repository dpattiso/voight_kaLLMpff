import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// How the craft outside the window are built. A craft is a hull with fittings
// on it. The hull is lofted: a rounded cross-section carried from tail to
// nose, taller and wider amidships and drawn in at the ends, so it is curved
// whichever way it is seen, with no flat sides and no sharp corners. The
// fittings (pods, fins, canopies, bumpers, aerials) are rounded shapes of the
// same kind, placed on it. Everything is merged into one piece.

/** Height against position along the length, as points to be joined by a smooth curve. s runs from -1 at the tail to 1 at the nose. */
type Outline = Array<[number, number]>;

/** How one end of a hull is drawn in, as seen from above. */
interface End {
  /** How full it stays before it closes: 2 is a half ellipse, higher is blunter-shouldered. */
  full: number;
  /** How much of its width it still has at the very end: 0 comes to a point, 1 is cut off square. */
  blunt: number;
}

export interface HullSpec {
  length: number;
  width: number;
  /** The upper and lower edges of its side view. */
  top: Outline;
  bottom: Outline;
  nose: End;
  tail: End;
  /** The cross-section: 2 is an ellipse, 5 is close to a box with rounded corners. */
  square: number;
  /** How much narrower it is across the top than across the middle (0 none). */
  tuck: number;
}

export interface Hull {
  geometry: THREE.BufferGeometry;
  /**
   * A point on its skin, for mounting things on. s: along the length (-1 tail
   * .. 1 nose). around: where round the section, in turns: 0 the middle of
   * the flank on the +z side, 0.25 the top, 0.5 the other flank, 0.75 underneath.
   */
  skin(s: number, around: number): [number, number, number];
}

/** A smooth curve through an outline's points. */
function through(points: Outline): (s: number) => number {
  const slope = (i: number) => {
    const a = points[Math.max(0, i - 1)],
      b = points[Math.min(points.length - 1, i + 1)];
    return (b[1] - a[1]) / (b[0] - a[0] || 1);
  };
  return (s) => {
    let i = 0;
    while (i < points.length - 2 && s > points[i + 1][0]) i++;
    const [x0, y0] = points[i],
      [x1, y1] = points[i + 1];
    const span = x1 - x0 || 1;
    const t = Math.min(1, Math.max(0, (s - x0) / span));
    const t2 = t * t,
      t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * y0 +
      (t3 - 2 * t2 + t) * span * slope(i) +
      (-2 * t3 + 3 * t2) * y1 +
      (t3 - t2) * span * slope(i + 1)
    );
  };
}

const ALONG = 30;
const AROUND = 18;

/** Carry a rounded section from tail to nose. */
export function loft(spec: HullSpec): Hull {
  const top = through(spec.top),
    bottom = through(spec.bottom);
  // how much of its width (and, right at the ends, of its height) it has at s
  const drawnIn = (s: number, power: number) => {
    const end = s >= 0 ? spec.nose : spec.tail;
    return end.blunt + (1 - end.blunt) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(s), power)));
  };
  const bend = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 2 / spec.square);
  const skin = (s: number, around: number): [number, number, number] => {
    const end = s >= 0 ? spec.nose : spec.tail;
    const angle = around * Math.PI * 2;
    const across = bend(Math.cos(angle)),
      up = bend(Math.sin(angle));
    const halfWidth = (spec.width / 2) * drawnIn(s, end.full);
    // the outline may not close at the ends by itself: the last of the length rounds it off
    const halfHeight = ((top(s) - bottom(s)) / 2) * drawnIn(s, 8);
    return [
      (s * spec.length) / 2,
      (top(s) + bottom(s)) / 2 + halfHeight * up,
      halfWidth * across * (1 - spec.tuck * Math.max(0, up)),
    ];
  };

  const position: number[] = [];
  for (let i = 0; i < ALONG; i++) {
    // closer together toward the ends, where the shape changes fastest
    const s = -Math.cos((Math.PI * i) / (ALONG - 1));
    for (let j = 0; j < AROUND; j++) position.push(...skin(s, j / AROUND));
  }
  const index: number[] = [];
  for (let i = 0; i < ALONG - 1; i++)
    for (let j = 0; j < AROUND; j++) {
      const a = i * AROUND + j,
        b = i * AROUND + ((j + 1) % AROUND),
        c = a + AROUND,
        d = b + AROUND;
      index.push(a, b, c, b, d, c);
    }
  // close the two ends
  for (const [ring, s, flip] of [
    [0, -1, false],
    [ALONG - 1, 1, true],
  ] as const) {
    const centre = position.length / 3;
    position.push((s * spec.length) / 2, (top(s) + bottom(s)) / 2, 0);
    for (let j = 0; j < AROUND; j++) {
      const a = ring * AROUND + j,
        b = ring * AROUND + ((j + 1) % AROUND);
      if (flip) index.push(centre, a, b);
      else index.push(centre, b, a);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return { geometry, skin };
}

type Axis = 'x' | 'y' | 'z';
type At = [number, number, number];

/** Turn something made standing up (along y) to lie along another axis. */
function lay(g: THREE.BufferGeometry, axis: Axis): THREE.BufferGeometry {
  if (axis === 'x') g.rotateZ(-Math.PI / 2);
  else if (axis === 'z') g.rotateX(Math.PI / 2);
  return g;
}

/** A rod with rounded ends: a pod, a rail, a bumper, a tank. length is over all. */
export function capsule(length: number, radius: number, at: At, axis: Axis = 'x'): THREE.BufferGeometry {
  const g = lay(new THREE.CapsuleGeometry(radius, Math.max(0.001, length - 2 * radius), 5, 12), axis);
  return g.translate(...at);
}

/** A plain rod or drum, or a taper if its two ends differ. */
export function rod(
  length: number,
  radius: number,
  at: At,
  axis: Axis = 'y',
  farRadius = radius,
): THREE.BufferGeometry {
  return lay(new THREE.CylinderGeometry(farRadius, radius, length, 12), axis).translate(...at);
}

/** A box with its edges rounded off. */
export function block(w: number, h: number, d: number, at: At, radius = 0.06): THREE.BufferGeometry {
  return new RoundedBoxGeometry(w, h, d, 3, Math.min(radius, Math.min(w, h, d) * 0.49)).translate(...at);
}

/** A ball, or a flattened one. */
export function ball(rx: number, ry: number, rz: number, at: At): THREE.BufferGeometry {
  return new THREE.SphereGeometry(1, 14, 10).scale(rx, ry, rz).translate(...at);
}

/** A ring: an intake, a thruster's lip. It lies across the given axis. */
export function ring(radius: number, tube: number, at: At, axis: Axis = 'x'): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(radius, tube, 8, 18);
  if (axis === 'x') g.rotateY(Math.PI / 2);
  else if (axis === 'y') g.rotateX(Math.PI / 2);
  return g.translate(...at);
}

/**
 * A thin plate with rounded edges, cut to an outline: a fin, a wing, a
 * spoiler. The outline is given standing up in the craft's side view (x
 * along, y up) and the plate is `thick` through.
 */
export function plate(outline: Array<[number, number]>, thick: number, at: At): THREE.BufferGeometry {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const edge = thick * 0.45;
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: thick - 2 * edge,
    bevelEnabled: true,
    bevelThickness: edge,
    bevelSize: edge,
    bevelSegments: 3,
    curveSegments: 6,
  });
  return g.translate(0, 0, -(thick - 2 * edge) / 2).translate(...at);
}

/** Tilt a fitting about a point: angles in radians about x, y and z. */
export function tilt(g: THREE.BufferGeometry, about: At, x: number, y: number, z: number): THREE.BufferGeometry {
  g.translate(-about[0], -about[1], -about[2]);
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z)));
  return g.translate(...about);
}

/** The same fitting on the other flank. */
export function mirrored(g: THREE.BufferGeometry): THREE.BufferGeometry[] {
  const other = g.clone().scale(1, 1, -1);
  // turned inside out by the reflection: put its faces the right way round again
  const index = other.getIndex();
  if (index) {
    const a = index.array;
    for (let i = 0; i < a.length; i += 3) [a[i + 1], a[i + 2]] = [a[i + 2], a[i + 1]];
  } else {
    for (const name of ['position', 'normal'] as const) {
      const attr = other.getAttribute(name);
      if (!attr) continue;
      const a = attr.array;
      for (let i = 0; i < a.length; i += 9)
        for (let k = 0; k < 3; k++) [a[i + 3 + k], a[i + 6 + k]] = [a[i + 6 + k], a[i + 3 + k]];
    }
  }
  other.computeVertexNormals();
  return [g, other];
}

/** Make one piece of many, keeping each one's own surface normals. The pieces are used up. */
export function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const position: number[] = [],
    normal: number[] = [];
  for (const part of parts) {
    if (!part.getAttribute('normal')) part.computeVertexNormals();
    const flat = part.index ? part.toNonIndexed() : part;
    position.push(...(flat.getAttribute('position').array as Float32Array));
    normal.push(...(flat.getAttribute('normal').array as Float32Array));
    if (flat !== part) flat.dispose();
    part.dispose();
  }
  const whole = new THREE.BufferGeometry();
  whole.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  whole.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return whole;
}
