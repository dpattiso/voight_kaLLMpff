import { seededRng, type Rng } from '../sim/rng';

// The iris of the cinematic eye is grown, not painted. A real iris is a mesh of
// fine strands running outward from the pupil, in layers: a dense carpet at the
// back, thicker cords over it, and a raised, scalloped ring part-way out (the
// collarette) where the pattern changes character. Where the upper layers part
// they leave lozenge-shaped pits (crypts) through which the layers beneath
// show. This file grows those strands, one at a time, as ribbons of geometry.
// The bake then draws them into a texture holding colour and height.
//
// Everything is laid out on the unwrapped iris: u runs once around the pupil
// (0..1, wrapping), t runs from the pupil's edge (0) to the root (1).

/** The unwrapped iris texture is this many times wider than it is tall. */
export const FIBRE_ASPECT = 4;

/** Which layer a strand belongs to. The bake colours and stacks them differently. */
export const FibreKind = { Deep: 0, Mid: 1, Front: 2, Pupillary: 3, Collarette: 4 } as const;
export type FibreKind = (typeof FibreKind)[keyof typeof FibreKind];

/** A pit where the upper layers part. */
export interface Crypt {
  u: number;
  t: number;
  /** Half-width around the iris and half-length along it. */
  halfU: number;
  halfT: number;
  /** A deep crypt parts the bottom layer too, showing the dark floor of the iris. */
  deep: boolean;
}

/**
 * One of the cords of the two upper layers, as it runs: for whatever has to find a particular strand
 * again after the iris is grown (a maker's serial number is written along one: see serial.ts).
 */
export interface Cord {
  kind: FibreKind;
  /** u, t pairs along its middle: the ribbon is straight between one pair and the next. */
  path: number[];
  /** Its half-width at each of those places, in units of u. */
  half: number[];
  /** And how high its crest stands there, 0..1. */
  height: number[];
}

export interface IrisGeometry {
  /** Two numbers per vertex: u, t. */
  position: Float32Array;
  /** Three per vertex: across the strand (-1 edge .. 1 edge), height of its crest (0..1), how rounded it is. */
  shape: Float32Array;
  /** Four per vertex: brightness, zone (0 pupil side .. 1 outer), a random number for the strand, its kind. */
  tint: Float32Array;
  index: Uint32Array;
  strands: number;
  crypts: Crypt[];
  /** The middle and front layers' cords, in the order they were grown. */
  cords: Cord[];
}

const TAU = Math.PI * 2;
const wrapDiff = (d: number) => d - Math.round(d);
const smoothstep = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** A smooth function of position around the iris, built from a few waves so that it joins up with itself. */
function ringWave(rng: Rng, waves: Array<[number, number]>): (u: number) => number {
  const terms = waves.map(([count, size]) => ({ count, size, phase: rng() * TAU }));
  return (u) => terms.reduce((sum, w) => sum + w.size * Math.sin(TAU * w.count * u + w.phase), 0);
}

/** Accumulates ribbons into flat arrays. */
class Ribbons {
  private position: number[] = [];
  private shape: number[] = [];
  private tint: number[] = [];
  private index: number[] = [];
  strands = 0;

  /**
   * One strand. path holds u, t pairs. halfWidth is in units of u, measured
   * across the strand; height is its crest at each point.
   */
  add(
    path: number[],
    halfWidth: (i: number, n: number) => number,
    height: (t: number) => number,
    round: number,
    tint: (t: number) => [number, number, number, number],
  ): void {
    const n = path.length / 2;
    if (n < 2) return;
    const base = this.position.length / 2;
    for (let i = 0; i < n; i++) {
      const u = path[2 * i],
        t = path[2 * i + 1];
      // direction of travel, in the texture's own proportions, so the ribbon has an even width
      const a = Math.max(i - 1, 0),
        b = Math.min(i + 1, n - 1);
      const dx = (path[2 * b] - path[2 * a]) * FIBRE_ASPECT,
        dy = path[2 * b + 1] - path[2 * a + 1];
      const len = Math.hypot(dx, dy) || 1;
      const nx = dy / len,
        ny = -dx / len;
      const w = halfWidth(i, n);
      const h = height(t);
      const c = tint(t);
      for (const side of [-1, 1]) {
        this.position.push(u + side * nx * w, t + side * ny * w * FIBRE_ASPECT);
        this.shape.push(side, h, round);
        this.tint.push(c[0], c[1], c[2], c[3]);
      }
      if (i < n - 1) {
        const k = base + 2 * i;
        this.index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    this.strands++;
  }

  finish(crypts: Crypt[], cords: Cord[]): IrisGeometry {
    return {
      position: new Float32Array(this.position),
      shape: new Float32Array(this.shape),
      tint: new Float32Array(this.tint),
      index: new Uint32Array(this.index),
      strands: this.strands,
      crypts,
      cords,
    };
  }
}

/** Grow one iris. The same seed always grows the same iris. */
export function growIris(seed: number): IrisGeometry {
  const rng = seededRng(Math.round(seed * 1000) + 17);
  const between = (lo: number, hi: number) => lo + (hi - lo) * rng();

  // The collarette: a wavering ring about a third of the way out.
  const collaretteWave = ringWave(rng, [
    [2, 0.03],
    [3, 0.022],
    [5, 0.014],
    [9, 0.008],
  ]);
  const collaretteBase = between(0.27, 0.35);
  const collarette = (u: number) => collaretteBase + collaretteWave(u);

  // The lie of the strands: neighbours sway together, so the pattern flows rather than tangles.
  const swayA = ringWave(rng, [
    [3, 0.006],
    [7, 0.004],
    [13, 0.002],
  ]);
  const swayB = ringWave(rng, [
    [4, 0.005],
    [11, 0.003],
  ]);
  const sway = (u: number, t: number) => swayA(u) * Math.sin(2.4 * t + 0.6) + swayB(u) * t * t;

  // How thick the iris is along its length: thin at the pupil's edge, thickest
  // at the collarette, thinning again toward the root.
  const thickness = (u: number, t: number) => {
    const tc = collarette(u);
    return t < tc ? 0.74 + 0.26 * smoothstep(0, tc, t) : 1 - 0.36 * smoothstep(tc, 1, t);
  };

  // Crypts: most sit just outside the collarette, a few small ones near the root.
  const crypts: Crypt[] = [];
  const nearCollarette = Math.round(between(20, 36));
  for (let i = 0; i < nearCollarette; i++) {
    const u = rng();
    const halfT = between(0.045, 0.13);
    crypts.push({
      u,
      t: collarette(u) + 0.03 + halfT + between(0, 0.16),
      halfU: between(0.005, 0.014),
      halfT,
      deep: rng() < 0.25,
    });
  }
  const nearRoot = Math.round(between(7, 14));
  for (let i = 0; i < nearRoot; i++) {
    crypts.push({
      u: rng(),
      t: between(0.72, 0.9),
      halfU: between(0.003, 0.007),
      halfT: between(0.025, 0.06),
      deep: rng() < 0.25,
    });
  }

  /** How far a strand passing (u, t) is pushed aside by the crypts it meets. */
  const part = (u: number, t: number, lean: number, deepOnly: boolean): number => {
    let shift = 0;
    for (const c of crypts) {
      if (deepOnly && !c.deep) continue;
      const along = (t - c.t) / c.halfT;
      if (along <= -1 || along >= 1) continue;
      const half = c.halfU * (1 - along * along); // a lens shape: widest in the middle
      const d = wrapDiff(u - c.u);
      const a = Math.abs(d);
      if (a >= 2 * half) continue;
      // strands inside the pit are crowded out to its rim, which is what gives a crypt its thick border
      const side = d === 0 ? lean : Math.sign(d);
      shift += side * (half + a / 2 - a);
    }
    return shift;
  };

  const ribbons = new Ribbons();
  const cords: Cord[] = [];

  /** A strand that follows the lie of the iris from t0 to t1, with a waver of its own. */
  const strand = (
    kind: FibreKind,
    u0: number,
    t0: number,
    t1: number,
    steps: number,
    width: number,
    crest: number,
    opts: { waver: number; taper: number; drift?: number; deepOnly?: boolean; round?: number },
  ) => {
    const lean = rng() < 0.5 ? -1 : 1;
    const w1 = { size: opts.waver * between(0.4, 1), rate: between(5, 11), phase: rng() * TAU };
    const w2 = { size: opts.waver * between(0.2, 0.6), rate: between(14, 26), phase: rng() * TAU };
    const bright = rng();
    const own = rng();
    const zoneShift = between(-0.13, 0.1);
    const drift = opts.drift ?? 0;
    const path: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = t0 + ((t1 - t0) * i) / steps;
      const grown = t - t0;
      let u = u0 + sway(u0, t) - sway(u0, t0) + drift * grown;
      u += w1.size * Math.sin(w1.rate * t + w1.phase) + w2.size * Math.sin(w2.rate * t + w2.phase);
      u += part(u, t, lean, opts.deepOnly ?? false);
      path.push(u, t);
    }
    const tc = collarette(u0);
    const halfAt = (i: number, n: number) => {
      const k = i / (n - 1);
      // pointed where it starts and ends, and narrowing toward the root
      return width * (1 - opts.taper * k) * Math.min(1, 0.35 + 6 * k, 0.35 + 6 * (1 - k));
    };
    if (kind === FibreKind.Mid || kind === FibreKind.Front) {
      const n = path.length / 2;
      cords.push({
        kind,
        path,
        half: Array.from({ length: n }, (_, i) => halfAt(i, n)),
        height: Array.from({ length: n }, (_, i) => crest * thickness(u0, path[2 * i + 1])),
      });
    }
    ribbons.add(
      path,
      halfAt,
      (t) => crest * thickness(u0, t),
      opts.round ?? 0.1,
      (t) => [bright, smoothstep(tc - 0.1, tc + 0.24, t + zoneShift), own, kind],
    );
  };

  // The back layer: a dense carpet of fine strands, pupil to root.
  for (let i = 0; i < 1500; i++) {
    strand(FibreKind.Deep, (i + rng()) / 1500, 0, 1, 36, between(0.00028, 0.0005), between(0.2, 0.42), {
      waver: 0.0018,
      taper: 0.1,
      deepOnly: true,
      round: 0.06,
    });
  }

  // The middle layer: thicker cords. Some start at the pupil, some at the collarette.
  for (let i = 0; i < 620; i++) {
    const u0 = (i + rng()) / 620;
    const t0 = rng() < 0.35 ? collarette(u0) - between(0, 0.05) : 0;
    strand(FibreKind.Mid, u0, t0, between(0.94, 1), 40, between(0.0005, 0.0011), between(0.42, 0.68), {
      waver: 0.003,
      taper: 0.3,
    });
  }

  // The pupillary zone: fine, straight strands from the pupil's edge up to the collarette.
  for (let i = 0; i < 520; i++) {
    const u0 = (i + rng()) / 520;
    strand(
      FibreKind.Pupillary,
      u0,
      0,
      collarette(u0) + between(-0.02, 0.01),
      12,
      between(0.0004, 0.0008),
      between(0.5, 0.74),
      { waver: 0.0008, taper: 0.15 },
    );
  }

  // The front layer: heavy cords fanning out from the collarette. A third of them fork.
  for (let i = 0; i < 170; i++) {
    const u0 = (i + rng()) / 170;
    const t0 = collarette(u0) - between(0, 0.015);
    const width = between(0.0011, 0.0024);
    const crest = between(0.68, 0.95);
    strand(FibreKind.Front, u0, t0, between(0.9, 1), 40, width, crest, { waver: 0.004, taper: 0.45, round: 0.16 });
    if (rng() < 0.35) {
      const at = between(0.42, 0.7);
      strand(FibreKind.Front, u0 + sway(u0, at) - sway(u0, t0), at, between(0.88, 1), 24, width * 0.7, crest * 0.94, {
        waver: 0.003,
        taper: 0.4,
        drift: (rng() < 0.5 ? -1 : 1) * between(0.008, 0.02),
        round: 0.16,
      });
    }
  }

  // The collarette itself: a scalloped ridge, two strands braided round the ring.
  for (let lap = 0; lap < 2; lap++) {
    const teeth = Math.round(between(46, 64));
    const jitter = ringWave(rng, [
      [17, 0.004],
      [29, 0.003],
    ]);
    const phase = rng();
    const path: number[] = [];
    const steps = teeth * 10;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const saw = Math.abs(((u * teeth + phase) % 1) - 0.5) * 2; // 0..1..0 across each scallop
      path.push(u, collarette(u) + 0.011 * (saw - 0.5) * (lap === 0 ? 1 : -1) + jitter(u));
    }
    const bright = between(0.5, 0.9);
    const own = rng();
    const crest = between(0.86, 1);
    ribbons.add(
      path,
      () => 0.0026,
      () => crest,
      0.2,
      () => [bright, 0.35, own, FibreKind.Collarette],
    );
  }

  return ribbons.finish(crypts, cords);
}
