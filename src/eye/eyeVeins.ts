import { gaussian, seededRng } from '../sim/rng';

// The blood vessels in the white of the cinematic eye are grown, like its
// iris. Each starts out at the edge of the eye, mostly toward one corner or
// the other, and makes its way in toward the iris: wandering, tapering, and
// forking into finer vessels as it goes. Most stop well short of the iris;
// in a tired or reddened eye they are let run right up to it.
//
// Lengths are in iris radii, measured from the centre of the iris.

/** The vein texture covers this much of the eye, edge to edge. */
export const VEIN_SPAN = 4.6;
/** Where the vessels start, and where the iris ends. */
const EDGE = 2.25;
const LIMBUS = 1.0;

export interface VeinGeometry {
  /** Two numbers per vertex: x, y. */
  position: Float32Array;
  /**
   * Three per vertex: across the vessel (-1 edge .. 1 edge); how far in toward
   * the iris this point is (0 at the edge of the eye .. 1 at the iris); how
   * stout the vessel is here (0 a hair .. 1 a main vessel).
   */
  shape: Float32Array;
  index: Uint32Array;
  vessels: number;
}

interface Tip {
  x: number;
  y: number;
  heading: number;
  width: number;
  /** How near the iris this one will go before it gives out. */
  stop: number;
  forks: number;
}

const STEP = 0.022;
const FINEST = 0.0022;

/** Grow the vessels of one eye. The same seed always grows the same eye. */
export function growVeins(seed: number): VeinGeometry {
  const rng = seededRng(Math.round(seed * 1000) + 4099);
  const between = (lo: number, hi: number) => lo + (hi - lo) * rng();
  const position: number[] = [];
  const shape: number[] = [];
  const index: number[] = [];
  let vessels = 0;

  const tips: Tip[] = [];
  const trunks = Math.round(between(22, 30));
  for (let i = 0; i < trunks; i++) {
    // most come in from the two corners of the eye, a few from above and below
    const side = rng() < 0.5 ? 0 : Math.PI;
    const at = rng() < 0.72 ? side + gaussian(rng) * 0.5 : rng() * Math.PI * 2;
    tips.push({
      x: Math.cos(at) * EDGE,
      y: Math.sin(at) * EDGE,
      heading: at + Math.PI + gaussian(rng) * 0.25,
      width: between(0.009, 0.021),
      stop: LIMBUS + 0.03 + 0.5 * rng() * rng(),
      forks: 0,
    });
  }

  while (tips.length) {
    const tip = tips.pop()!;
    const path: Array<[number, number, number]> = []; // x, y, width
    let { x, y, heading, width } = tip;
    // each vessel has its own slow meander on top of its jitter
    const sway = { size: between(0.03, 0.09), rate: between(0.25, 0.6), phase: rng() * 6.283 };
    for (let n = 0; n < 150; n++) {
      path.push([x, y, width]);
      const r = Math.hypot(x, y);
      if (r < tip.stop || width < FINEST || r > EDGE + 0.2) break;
      // it wanders, but on the whole it is making for the iris
      const inward = Math.atan2(-y, -x);
      let turn = inward - heading;
      turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
      heading += 0.07 * turn + gaussian(rng) * 0.13 + sway.size * Math.sin(n * sway.rate + sway.phase);
      x += Math.cos(heading) * STEP;
      y += Math.sin(heading) * STEP;
      width *= 0.992;
      // a fork: a finer vessel leaves at an angle, and this one carries on a little thinner
      if (tip.forks < 5 && n > 4 && rng() < 0.03 + 1.6 * width) {
        tips.push({
          x,
          y,
          heading: heading + (rng() < 0.5 ? -1 : 1) * between(0.35, 0.95),
          width: width * between(0.5, 0.75),
          stop: Math.max(LIMBUS + 0.02, tip.stop + between(-0.12, 0.2)),
          forks: tip.forks + 1,
        });
        width *= 0.9;
        tip.forks++;
      }
    }
    if (path.length < 3) continue;
    vessels++;
    const base = position.length / 2;
    for (let i = 0; i < path.length; i++) {
      const [px, py, w] = path[i];
      const a = path[Math.max(i - 1, 0)],
        b = path[Math.min(i + 1, path.length - 1)];
      const dx = b[0] - a[0],
        dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      // drawn a little wider than the vessel, so that its edge can be soft; it comes to a point at its end
      const half = w * 1.7 * Math.min(1, (path.length - 1 - i) / 6 + 0.25);
      const reach = Math.min(1, Math.max(0, (2.0 - Math.hypot(px, py)) / (2.0 - LIMBUS)));
      const stout = Math.min(1, Math.max(0, (w - FINEST) / 0.015));
      for (const side of [-1, 1]) {
        position.push(px + (side * -dy * half) / len, py + (side * dx * half) / len);
        shape.push(side, reach, stout);
      }
      if (i < path.length - 1) {
        const k = base + 2 * i;
        index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
  }
  return {
    position: new Float32Array(position),
    shape: new Float32Array(shape),
    index: new Uint32Array(index),
    vessels,
  };
}
