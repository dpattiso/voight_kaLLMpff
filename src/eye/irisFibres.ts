import { seededRng, type Rng } from '../sim/rng';

// The iris of the cinematic eye is grown, not painted. A real iris is a mesh of
// fine strands running outward from the pupil, in layers: a dense carpet at the
// back, thicker cords over it, and heavy cords on top that fan out from a ring
// part-way out (the collarette). Where the upper layers part they leave
// lozenge-shaped pits (crypts) through which the layers beneath show. This file
// grows those strands, one at a time, as ribbons of geometry. The bake then
// draws them into a texture holding colour and height.
//
// - No collarette is drawn. A ring of bright ribbon round the iris reads as a line drawn on the eye. The
//   collarette is what it is in an eye: the place where the pupil's fine strands end and the heavy cords of
//   the outer iris begin, and where those cords are joined to their neighbours by arches. The scalloped edge
//   is the arches and nothing else.
// - The crypts are in the arches, hard up against the collarette, and not scattered half-way to the root.
// - Something shows in them: a looser weave of finer strands under the cords, running a little across.
// - The iris falls away into the pupil at its inner edge, in a rounded lip.
// - And no two eyes need be alike in any of this: where the collarette lies, how many arches it has, how
//   many of them hold a crypt and how large, how much shows underneath, are settled for each eye from its
//   own number (anatomyOf), and can be given outright.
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

/** How one eye's iris is put together: what differs from eye to eye. */
export interface IrisAnatomy {
  /** Where the collarette lies, as a share of the way from the pupil's edge to the root: about 0.2 to 0.42. */
  collaretteAt: number;
  /** How much it wavers as it goes round: 1 is ordinary. */
  wavers: number;
  /** How many heavy cords fan out from it, and how stout they are (1 ordinary). */
  cords: number;
  stout: number;
  /** How many arches there are round the collarette, and how many of them are there at all: 0 none .. 1 every one. */
  arches: number;
  arched: number;
  /** How far out from the collarette the arches spring. */
  archDeep: number;
  /** How many of the arches hold a crypt (0 none .. 1 all), how large those are (1 ordinary), and how far beyond the arch they begin. */
  crypts: number;
  cryptSize: number;
  cryptsOut: number;
  /** How many small crypts there are near the root. */
  rootCrypts: number;
  /** How much shows under the cords where they part: 0 nothing .. 1 a full weave of finer strands. */
  under: number;
  /** How ragged the outer ends of the pupil's strands are: 0 all end on the collarette .. 1 well to either side of it. */
  ragged: number;
  /** How far the iris falls away into the pupil at its inner edge: 0 a flat cut .. 1 a full lip. */
  lip: number;
}

/** One eye's anatomy, settled from its own number. The same number always gives the same eye. */
export function anatomyOf(seed: number): IrisAnatomy {
  const rng = seededRng(Math.round(seed * 1000) + 4099);
  const between = (lo: number, hi: number) => lo + (hi - lo) * rng();
  return {
    collaretteAt: between(0.22, 0.4),
    wavers: between(0.6, 1.5),
    cords: Math.round(between(120, 190)),
    stout: between(0.75, 1.4),
    arches: Math.round(between(16, 30)),
    arched: between(0.55, 1),
    archDeep: between(0.035, 0.09),
    crypts: between(0.25, 0.85),
    cryptSize: between(0.7, 1.35),
    cryptsOut: between(0.005, 0.05),
    rootCrypts: Math.round(between(3, 12)),
    under: between(0.4, 1),
    ragged: between(0.3, 1),
    lip: between(0.6, 1),
  };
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
export function growIris(seed: number, like: IrisAnatomy = anatomyOf(seed)): IrisGeometry {
  const rng = seededRng(Math.round(seed * 1000) + 17);
  const between = (lo: number, hi: number) => lo + (hi - lo) * rng();

  // The collarette: a wavering ring about a third of the way out.
  const collaretteWave = ringWave(rng, [
    [2, 0.03],
    [3, 0.022],
    [5, 0.014],
    [9, 0.008],
  ]);
  const collarette = (u: number) => like.collaretteAt + like.wavers * collaretteWave(u);

  // The arches. Round the collarette the heavy cords are joined to their neighbours: so many posts stand
  // round the ring, a little out from it, and from each post to the next an arch hangs in toward the pupil
  // and touches the collarette at its lowest. Every heavy cord springs from an arch.
  const posts: number[] = [];
  for (let i = 0; i < like.arches; i++) posts.push((i + between(-0.3, 0.3)) / like.arches);
  const deepAt = posts.map(() => like.archDeep * between(0.6, 1.3));
  /** The arch over this place: which it is, how far across it this place is (0 one post .. 1 the next), and how far out the arch is here. */
  const archOver = (u: number) => {
    const turn = ((u % 1) + 1) % 1;
    let j = posts.length - 1;
    for (let i = 0; i < posts.length; i++) if (turn >= (posts[i] ?? 0)) j = i;
    if (turn < (posts[0] ?? 0)) j = posts.length - 1;
    const from = posts[j] ?? 0,
      next = j + 1 < posts.length ? (posts[j + 1] ?? 1) : (posts[0] ?? 0) + 1;
    const span = next - from;
    const across = Math.min(1, Math.max(0, ((((turn - from) % 1) + 1) % 1) / span));
    const deep = (deepAt[j] ?? 0) * (1 - across) + (deepAt[(j + 1) % posts.length] ?? 0) * across;
    return { j, across, span, out: deep * (2 * across - 1) * (2 * across - 1) };
  };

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
    const body = t < tc ? 0.74 + 0.26 * smoothstep(0, tc, t) : 1 - 0.36 * smoothstep(tc, 1, t);
    // (and at its inner edge it falls away into the pupil: a lip, not a cut)
    return body * (1 - 0.6 * like.lip * (1 - smoothstep(0, 0.07, t)));
  };

  // Crypts: in the arches, hard up against the collarette; and a few small ones near the root.
  const crypts: Crypt[] = [];
  /** Which arches are there at all: where one is missing the collarette is only the end of the pupil's strands. */
  const standing = posts.map(() => rng() < like.arched);
  posts.forEach((from, j) => {
    const next = j + 1 < posts.length ? (posts[j + 1] ?? 1) : (posts[0] ?? 0) + 1;
    const span = next - from;
    if (!standing[j] || rng() >= like.crypts) return;
    const u = from + span * between(0.42, 0.58);
    const halfT = between(0.04, 0.1) * like.cryptSize;
    crypts.push({
      u,
      t: collarette(u) + like.cryptsOut * between(0.3, 1.6) + halfT,
      halfU: Math.min(span * between(0.26, 0.4), 0.02) * like.cryptSize,
      halfT,
      deep: rng() < 0.12,
    });
  });
  for (let i = 0; i < like.rootCrypts; i++) {
    crypts.push({
      u: rng(),
      t: between(0.72, 0.9),
      halfU: between(0.003, 0.007),
      halfT: between(0.025, 0.06),
      deep: rng() < 0.2,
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
    opts: { waver: number; taper: number; drift?: number; deepOnly?: boolean; round?: number; under?: boolean },
  ) => {
    const lean = rng() < 0.5 ? -1 : 1;
    const spread = between(0.72, 1.4);
    const w1 = { size: opts.waver * between(0.4, 1), rate: between(5, 11), phase: rng() * TAU };
    const w2 = { size: opts.waver * between(0.2, 0.6), rate: between(14, 26), phase: rng() * TAU };
    const bright = rng();
    const own = rng();
    const zoneShift = between(-0.2, 0.16);
    const drift = opts.drift ?? 0;
    const path: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = t0 + ((t1 - t0) * i) / steps;
      const grown = t - t0;
      let u = u0 + sway(u0, t) - sway(u0, t0) + drift * grown;
      u += w1.size * Math.sin(w1.rate * t + w1.phase) + w2.size * Math.sin(w2.rate * t + w2.phase);
      // (not every strand is pushed quite to a crypt's rim, or only to it: the rim is a band of them, not a line)
      u += spread * part(u, t, lean, opts.deepOnly ?? false);
      path.push(u, t);
    }
    const tc = collarette(u0);
    const halfAt = (i: number, n: number) => {
      const k = i / (n - 1);
      // pointed where it starts and ends, and narrowing toward the root
      return width * (1 - opts.taper * k) * Math.min(1, 0.35 + 6 * k, 0.35 + 6 * (1 - k));
    };
    // (the weave under the cords is not one of the cords: it is not handed over with them)
    if ((kind === FibreKind.Mid || kind === FibreKind.Front) && !opts.under) {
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
      // (the colour of the pupil's side goes over into the outer colour across a broad band, strand by strand: no edge)
      (t) => [bright, smoothstep(tc - 0.24, tc + 0.3, t + zoneShift), own, kind],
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
      collarette(u0) + between(-0.02 - 0.05 * like.ragged, 0.01 + 0.03 * like.ragged),
      12,
      between(0.0004, 0.0008),
      between(0.5, 0.74),
      { waver: 0.0008, taper: 0.15 },
    );
  }

  // Under the cords: a looser weave of finer strands that runs a little across the lie of the rest. It is
  // what shows where the cords part, and in the crypts: the cords are a top layer, and this is under it.
  for (let i = 0, many = Math.round(320 * like.under); i < many; i++) {
    const u0 = (i + rng()) / many;
    const t0 = collarette(u0) + between(-0.03, 0.12);
    strand(
      FibreKind.Mid,
      u0,
      t0,
      Math.min(t0 + between(0.22, 0.5), 0.98),
      26,
      between(0.0004, 0.0008),
      between(0.3, 0.44),
      {
        waver: 0.0022,
        taper: 0.25,
        drift: (rng() < 0.5 ? -1 : 1) * between(0.012, 0.045),
        deepOnly: true,
        under: true,
      },
    );
  }

  // The front layer: heavy cords fanning out from the arches. A third of them fork.
  for (let i = 0; i < like.cords; i++) {
    const u0 = (i + rng()) / like.cords;
    const over = archOver(u0);
    // (where there is no arch, a cord begins where it will: a little out, or on the collarette itself)
    const t0 = collarette(u0) + (standing[over.j] ? over.out : between(0, like.archDeep)) - between(0, 0.008);
    const width = between(0.0011, 0.0024) * like.stout;
    const crest = between(0.68, 0.95);
    strand(FibreKind.Front, u0, t0, between(0.9, 1), 40, width, crest, { waver: 0.004, taper: 0.45, round: 0.16 });
    if (rng() < 0.35) {
      const at = Math.max(between(0.42, 0.7), t0 + 0.08);
      strand(FibreKind.Front, u0 + sway(u0, at) - sway(u0, t0), at, between(0.88, 1), 24, width * 0.7, crest * 0.94, {
        waver: 0.003,
        taper: 0.4,
        drift: (rng() < 0.5 ? -1 : 1) * between(0.008, 0.02),
        round: 0.16,
      });
    }
  }

  // The arches themselves: each a cord of the same stuff as those that spring from it, hung from post to
  // post. They are the collarette's scalloped edge: nothing else is drawn there.
  posts.forEach((from, j) => {
    if (!standing[j]) return;
    const next = j + 1 < posts.length ? (posts[j + 1] ?? 1) : (posts[0] ?? 0) + 1;
    const deepA = deepAt[j] ?? 0,
      deepB = deepAt[(j + 1) % posts.length] ?? 0;
    const waver = { size: between(0.002, 0.006), rate: between(2, 5), phase: rng() * TAU };
    const path: number[] = [];
    const steps = 22;
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      const u = from + (next - from) * k;
      const deep = deepA * (1 - k) + deepB * k;
      path.push(
        u,
        collarette(u) +
          deep * (2 * k - 1) * (2 * k - 1) +
          waver.size * Math.sin(waver.rate * Math.PI * k + waver.phase) * Math.sin(Math.PI * k),
      );
    }
    const width = between(0.0013, 0.0024) * like.stout;
    const crest = between(0.72, 0.96);
    const bright = rng(),
      own = rng(),
      zoneShift = between(-0.13, 0.1);
    const tc = collarette(from);
    ribbons.add(
      path,
      (i, n) => width * Math.min(1, 0.5 + 4 * (i / (n - 1)), 0.5 + 4 * (1 - i / (n - 1))),
      (t) => crest * thickness(from, t),
      0.16,
      (t) => [bright, smoothstep(tc - 0.1, tc + 0.24, t + zoneShift), own, FibreKind.Front],
    );
  });

  return ribbons.finish(crypts, cords);
}
