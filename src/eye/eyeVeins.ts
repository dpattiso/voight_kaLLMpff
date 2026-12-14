import { gaussian, seededRng } from '../sim/rng';

// The blood vessels in the white of the cinematic eye are grown, like its
// iris. Each starts out at the edge of the eye, mostly toward one corner or
// the other, and makes its way in toward the iris: wandering, tapering, and
// forking into finer vessels as it goes. Most stop well short of the iris;
// in a tired or reddened eye they are let run right up to it.
//
// Those are the vessels that can be seen across a table. Seen close, through
// the scope, the white is covered in far finer ones: hair-thin twigs that leave
// the vessels at every few steps and wander off across the white, forking
// again as they go; others with no visible parent at all; and a ring of very
// short ones standing out from the edge of the iris, which show only when the
// eye is red. There are some hundreds of them to an eye.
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
   * stout the vessel is here (0 a hair .. 1 a main vessel). For one of the
   * fine twigs the last is below zero instead: minus how plainly it shows
   * (-1 as plainly as they ever do).
   */
  shape: Float32Array;
  index: Uint32Array;
  vessels: number;
  /** How many of the fine twigs there are, over and above the vessels. */
  capillaries: number;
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

/** The lid's veins: how long a step of one is, how fine one gets before it gives out, and the threads' step and thickness. */
const LID_STEP = 0.016;
const LID_FINEST = 0.0016;
const LID_THREAD_STEP = 0.009;
const LID_THREAD = [0.001, 0.0022];
const STEP = 0.022;
const FINEST = 0.0022;
/** The fine twigs: how long a step of one is, and how thick they are, least and most. */
const TWIG_STEP = 0.013;
const TWIG_WIDTH = [0.0015, 0.0032];

/** Grow the vessels of one eye. The same seed always grows the same eye. */
export function growVeins(seed: number): VeinGeometry {
  const rng = seededRng(Math.round(seed * 1000) + 4099);
  const between = (lo: number, hi: number) => lo + (hi - lo) * rng();
  const position: number[] = [];
  const shape: number[] = [];
  const index: number[] = [];
  let vessels = 0;
  const grown: Array<Array<[number, number, number]>> = [];

  /** Lay one vessel down as a ribbon. shows: for a fine twig, how plainly it shows (0..1). */
  const ribbon = (path: Array<[number, number, number]>, shows?: number) => {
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
      const stout = shows === undefined ? Math.min(1, Math.max(0, (w - FINEST) / 0.015)) : -shows;
      for (const side of [-1, 1]) {
        position.push(px + (side * -dy * half) / len, py + (side * dx * half) / len);
        shape.push(side, reach, stout);
      }
      if (i < path.length - 1) {
        const k = base + 2 * i;
        index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
  };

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
      // (the stoutest of them is a thread, not a cord: a third of a millimetre across at the most)
      width: between(0.007, 0.0135),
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
    grown.push(path);
    ribbon(path);
  }

  // ---------- the fine twigs ----------
  // (drawn from their own run of chances, so that the vessels above are the same as they were without them)
  const fine = seededRng(Math.round(seed * 1000) + 7717);
  const among = (lo: number, hi: number) => lo + (hi - lo) * fine();
  interface Twig {
    x: number;
    y: number;
    heading: number;
    width: number;
    steps: number;
    forks: number;
    shows: number;
  }
  const twigs: Twig[] = [];
  // off the vessels, every few steps, to one side or the other
  for (const path of grown)
    for (let i = 3; i < path.length - 2; i++) {
      if (fine() > 0.14) continue;
      const along = Math.atan2(path[i + 1][1] - path[i][1], path[i + 1][0] - path[i][0]);
      twigs.push({
        x: path[i][0],
        y: path[i][1],
        heading: along + (fine() < 0.5 ? -1 : 1) * among(0.45, 1.35),
        width: among(TWIG_WIDTH[0], TWIG_WIDTH[1]),
        steps: Math.round(among(10, 48)),
        forks: 0,
        shows: among(0.5, 1),
      });
    }
  // on their own, anywhere in the white, though more toward the corners
  const loose = Math.round(among(70, 110));
  for (let i = 0; i < loose; i++) {
    const side = fine() < 0.5 ? 0 : Math.PI;
    const at = fine() < 0.6 ? side + gaussian(fine) * 0.6 : fine() * Math.PI * 2;
    const r = among(1.2, 2.15);
    twigs.push({
      x: Math.cos(at) * r,
      y: Math.sin(at) * r,
      heading: fine() * Math.PI * 2,
      width: among(TWIG_WIDTH[0], TWIG_WIDTH[1] * 0.8),
      steps: Math.round(among(8, 34)),
      forks: 0,
      shows: among(0.35, 0.8),
    });
  }
  // and the ring of short ones standing out from the edge of the iris
  const ring = Math.round(among(70, 100));
  for (let i = 0; i < ring; i++) {
    const at = fine() * Math.PI * 2;
    const r = among(1.03, 1.1);
    twigs.push({
      x: Math.cos(at) * r,
      y: Math.sin(at) * r,
      heading: at + gaussian(fine) * 0.4,
      width: among(TWIG_WIDTH[0], TWIG_WIDTH[1] * 0.7),
      steps: Math.round(among(5, 16)),
      forks: 1,
      shows: among(0.5, 1),
    });
  }
  let capillaries = 0;
  while (twigs.length) {
    const twig = twigs.pop()!;
    const path: Array<[number, number, number]> = [];
    let { x, y, heading, width } = twig;
    const sway = { size: among(0.05, 0.16), rate: among(0.3, 0.9), phase: fine() * 6.283 };
    for (let n = 0; n < twig.steps; n++) {
      path.push([x, y, width]);
      const r = Math.hypot(x, y);
      if (r < LIMBUS + 0.02 || r > EDGE + 0.15) break;
      // they go nowhere in particular
      heading += gaussian(fine) * 0.2 + sway.size * Math.sin(n * sway.rate + sway.phase);
      x += Math.cos(heading) * TWIG_STEP;
      y += Math.sin(heading) * TWIG_STEP;
      width = Math.max(TWIG_WIDTH[0] * 0.8, width * 0.99);
      if (twig.forks < 2 && n > 3 && fine() < 0.06) {
        twigs.push({
          x,
          y,
          heading: heading + (fine() < 0.5 ? -1 : 1) * among(0.4, 1.1),
          width: Math.max(TWIG_WIDTH[0] * 0.8, width * 0.8),
          steps: Math.round((twig.steps - n) * among(0.5, 1.1)) + 4,
          forks: twig.forks + 1,
          shows: twig.shows * among(0.7, 1),
        });
        twig.forks++;
      }
    }
    if (path.length < 4) continue;
    capillaries++;
    ribbon(path, twig.shows);
  }

  return {
    position: new Float32Array(position),
    shape: new Float32Array(shape),
    index: new Uint32Array(index),
    vessels,
    capillaries,
  };
}

// ---------- the upper lid's veins ----------
// The skin of the upper lid is the thinnest on the body (a third of a millimetre by the lashes,
// under one all the way up), and what runs under it shows through: plainest on a closed eye, in fair
// skin, and in the old. Not a net. A few veins come up across the lid on a slant from either corner,
// and one or two run along it higher up; each forks, and its branches fork, into threads; and
// between them lie hair-fine red ones that seem to belong to nothing, thickest toward the lashes and
// the nose. They are grown here as the white's are, and drawn into a picture of their own.
//
// The lid is measured across in the eye's own units, and up it in the same: along its skin, from the
// lashes. The picture is laid on the skin by that measure (see the upper lid, in eyeShader), so it
// covers the whole of the lid as it is with the eye shut, and the nearest of the loose skin above the
// crease. (It was kept in lengths of lid, from the lashes to wherever the crease then was, and was
// stretched and squeezed with every blink.)

/** The lid's vein picture covers this much across, in the eye's units, centred on the eye. */
export const LID_VEIN_SPAN = 4.6;
/** And this much up the lid, in lengths of lid from the lashes to the crease as it stands with the eye open. */
export const LID_VEIN_UP = 3;
/** How tall one such length of lid is taken to be, in the eye's units, when the veins are grown. */
const LID_LENGTH = 1.6 / 3;
const LID_WIDE = 2.05;
const LID_TALL = LID_VEIN_UP * LID_LENGTH;
/** How much skin the picture covers up the lid, from the lashes, in the eye's units. */
export const LID_VEINS_TALL = LID_TALL;

/** Grow the veins of one upper lid. The same seed always grows the same lid. */
export function growLidVeins(seed: number): VeinGeometry {
  const rng = seededRng(Math.round(seed * 1000) + 9311);
  const between = (lo: number, hi: number) => lo + (hi - lo) * rng();
  const position: number[] = [];
  const shape: number[] = [];
  const index: number[] = [];
  // (from the lid, measured as it lies, to the square its picture is drawn in)
  const place = (x: number, y: number): [number, number] => [x, (y / LID_TALL - 0.5) * LID_VEIN_SPAN];
  const ribbon = (path: Array<[number, number, number]>, shows?: number) => {
    const base = position.length / 2;
    for (let i = 0; i < path.length; i++) {
      const [px, py, w] = path[i];
      const a = path[Math.max(i - 1, 0)],
        b = path[Math.min(i + 1, path.length - 1)];
      const dx = b[0] - a[0],
        dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      const half = w * 1.7 * Math.min(1, (path.length - 1 - i) / 6 + 0.25);
      const stout = shows === undefined ? Math.min(1, Math.max(0, (w - LID_FINEST) / 0.009)) : -shows;
      for (const side of [-1, 1]) {
        position.push(...place(px + (side * -dy * half) / len, py + (side * dx * half) / len));
        shape.push(side, 0.5, stout);
      }
      if (i < path.length - 1) {
        const k = base + 2 * i;
        index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
  };
  const within = (x: number, y: number) => Math.abs(x) < LID_WIDE && y > 0.01 && y < LID_TALL - 0.01;

  interface Tip {
    x: number;
    y: number;
    heading: number;
    width: number;
    forks: number;
  }
  const tips: Tip[] = [];
  // up across the lid from the nose's corner, and from the outer one
  const fromNose = Math.round(between(1, 3)),
    fromTemple = Math.round(between(1, 2)),
    along = Math.round(between(1, 2));
  for (let i = 0; i < fromNose; i++)
    tips.push({
      x: between(-1.75, -0.8),
      y: between(0.02, 0.12),
      heading: between(0.35, 1.05),
      width: between(0.006, 0.011),
      forks: 0,
    });
  for (let i = 0; i < fromTemple; i++)
    tips.push({
      x: between(0.8, 1.8),
      y: between(0.03, 0.18),
      heading: Math.PI - between(0.3, 0.95),
      width: between(0.006, 0.011),
      forks: 0,
    });
  // and along it, higher up, under the crease and over it
  for (let i = 0; i < along; i++)
    tips.push({
      x: between(-1.5, -0.3),
      y: between(0.3, 0.62),
      heading: between(-0.25, 0.3),
      width: between(0.005, 0.009),
      forks: 0,
    });

  let vessels = 0;
  const grown: Array<Array<[number, number, number]>> = [];
  while (tips.length) {
    const tip = tips.pop()!;
    const path: Array<[number, number, number]> = [];
    let { x, y, heading, width } = tip;
    const sway = { size: between(0.04, 0.11), rate: between(0.2, 0.55), phase: rng() * 6.283 };
    for (let n = 0; n < 190; n++) {
      path.push([x, y, width]);
      if (!within(x, y) || width < LID_FINEST) break;
      heading += gaussian(rng) * 0.11 + sway.size * Math.sin(n * sway.rate + sway.phase);
      x += Math.cos(heading) * LID_STEP;
      y += Math.sin(heading) * LID_STEP;
      width *= 0.993;
      if (tip.forks < 5 && n > 5 && rng() < 0.035 + 2.2 * width) {
        tips.push({
          x,
          y,
          heading: heading + (rng() < 0.5 ? -1 : 1) * between(0.4, 1.05),
          width: width * between(0.5, 0.78),
          forks: tip.forks + 1,
        });
        width *= 0.9;
        tip.forks++;
      }
    }
    if (path.length < 4) continue;
    vessels++;
    grown.push(path);
    ribbon(path);
  }

  // the threads
  const fine = seededRng(Math.round(seed * 1000) + 5519);
  const among = (lo: number, hi: number) => lo + (hi - lo) * fine();
  interface Thread {
    x: number;
    y: number;
    heading: number;
    width: number;
    steps: number;
    forks: number;
    shows: number;
  }
  const threads: Thread[] = [];
  for (const path of grown)
    for (let i = 3; i < path.length - 2; i++) {
      if (fine() > 0.1) continue;
      const way = Math.atan2(path[i + 1][1] - path[i][1], path[i + 1][0] - path[i][0]);
      threads.push({
        x: path[i][0],
        y: path[i][1],
        heading: way + (fine() < 0.5 ? -1 : 1) * among(0.5, 1.3),
        width: among(LID_THREAD[0], LID_THREAD[1]),
        steps: Math.round(among(10, 44)),
        forks: 0,
        shows: among(0.5, 1),
      });
    }
  // (on their own: most of them low on the lid, and toward the nose)
  const loose = Math.round(among(55, 85));
  for (let i = 0; i < loose; i++)
    threads.push({
      x: fine() < 0.55 ? among(-1.9, 0.2) : among(-1.9, 1.9),
      y: LID_TALL * Math.pow(fine(), 1.8) * 0.9 + 0.02,
      heading: fine() * Math.PI * 2,
      width: among(LID_THREAD[0], LID_THREAD[1] * 0.8),
      steps: Math.round(among(8, 30)),
      forks: 0,
      shows: among(0.35, 0.85),
    });
  let capillaries = 0;
  while (threads.length) {
    const thread = threads.pop()!;
    const path: Array<[number, number, number]> = [];
    let { x, y, heading, width } = thread;
    const sway = { size: among(0.05, 0.16), rate: among(0.3, 0.9), phase: fine() * 6.283 };
    for (let n = 0; n < thread.steps; n++) {
      path.push([x, y, width]);
      if (!within(x, y)) break;
      heading += gaussian(fine) * 0.2 + sway.size * Math.sin(n * sway.rate + sway.phase);
      x += Math.cos(heading) * LID_THREAD_STEP;
      y += Math.sin(heading) * LID_THREAD_STEP;
      width = Math.max(LID_THREAD[0] * 0.8, width * 0.99);
      if (thread.forks < 2 && n > 3 && fine() < 0.06) {
        threads.push({
          x,
          y,
          heading: heading + (fine() < 0.5 ? -1 : 1) * among(0.4, 1.1),
          width: Math.max(LID_THREAD[0] * 0.8, width * 0.8),
          steps: Math.round((thread.steps - n) * among(0.5, 1.1)) + 4,
          forks: thread.forks + 1,
          shows: thread.shows * among(0.7, 1),
        });
        thread.forks++;
      }
    }
    if (path.length < 4) continue;
    capillaries++;
    ribbon(path, thread.shows);
  }

  return {
    position: new Float32Array(position),
    shape: new Float32Array(shape),
    index: new Uint32Array(index),
    vessels,
    capillaries,
  };
}
