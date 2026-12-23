import * as THREE from 'three';

// The city, flown over: what is laid over the eye in the opening.
//
// This is not the game's city, which is a view from a window and cannot be flown through. It is a
// place built for the one shot: a stretch of ground with a city's lamps on it out to the horizon,
// dark blocks and towers standing up out of them, and every so often, to one side of the way or the
// other, a refinery: a tall stack with its pipes wound round it, columns and tanks and racks of pipe
// about its foot, lesser stacks each with a flame on it, and lamps hung all over the lot. The tall
// stacks throw up a ball of fire as the eye comes level with them.
//
// It is all solid: things pass in front of one another as the eye goes by. Only the lamps of the
// ground, which are far too many to stand up one by one, are drawn flat on it.
//
// And it comes round again. The stretch is so long (LOOP.length); it is stood out along the way
// several times over, end to end; and the eye flies the length of one and is put back at its start,
// where everything is as it was. Every fire, every flicker and every lamp's twinkling keeps time
// with that, so that the picture at the end of a turn is the picture at its beginning.
//
// Lengths are in heights: the eye flies one unit above the ground.

/** The stretch that comes round again: how long it is, and how long the eye takes to fly it. */
export const LOOP = { length: 48, seconds: 45 };

/** What stands on the stretch. */
export const CITY = {
  /** Which copies of the stretch are stood out along the way: the one the eye is in is 0, and it looks ahead. */
  copies: [-1, 0, 1, 2, 3] as const,
  /**
   * How many refineries stand beside the way, and how far to either side of it their tall stacks are (the
   * nearest and the furthest): never under the eye, where a fire, which is drawn flat, would be seen to turn
   * about as the eye went over it. And how many more stand further off on either hand (as many to the left as
   * to the right, and spaced out along the way on each side), how far out (never so far that the eye, going
   * by, is out of reach of their fires: see sees), and how much of a whole works each of those is built with.
   */
  plants: 3,
  aside: [3.6, 7.0] as const,
  beyond: 8,
  far: [7.5, 19] as const,
  farShare: 0.5,
  /** How tall the tall stacks are: the shortest and the tallest. (The eye is at 1.) */
  tall: [1.3, 2.1] as const,
  /** How many blocks and how many towers the rest of the city has, and how far to either side it is built. */
  blocks: 1500,
  towers: 190,
  wide: 42,
  /** How long a ball of fire lasts (seconds, least and most), and how long before the eye comes level it begins
   * (well before: it is on the way up to a thing that it is seen best, ahead and to one side). */
  lasts: [4.6, 5.8] as const,
  lead: 4,
  /**
   * How far off a stack can be and still throw up its fire: one further than this from the eye when its
   * time comes lets it pass. (The eye sees a long way, and with every stack in sight burning there is no
   * dark left for a fire to be seen against.)
   */
  sees: 20,
  /** How thick the air is: how much of a thing is lost to it in each height of distance. */
  haze: 0.011,
};

/** How many dots across each of the six faces of the picture of everything round the eye. */
export const FACE = 1024;

type Colour = readonly [number, number, number];
const SODIUM: Colour = [1.0, 0.46, 0.12];
const WARM: Colour = [1.0, 0.85, 0.6];
const COLD: Colour = [0.8, 0.9, 1.0];
const RED: Colour = [1.0, 0.12, 0.06];
const TEAL: Colour = [0.3, 0.95, 0.85];

/** Chance, but the same every time: the city is the same city whenever it is built. */
function chance(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A fire: where its burner is, and how it burns. */
interface Fire {
  x: number;
  y: number;
  z: number;
  /** How big: the fire's own unit of length, in heights. */
  size: number;
  seed: number;
  /** A ball of fire thrown up now and then, or a flame that is always there. */
  thrown: boolean;
  /** For one that is thrown: how often (seconds), when the first is (seconds into the turn), and how long each lasts. */
  every: number;
  first: number;
  lasts: number;
}

const UP = new THREE.Vector3(0, 1, 0);

/** Everything that stands on one stretch, as it is being put there. */
class Works {
  readonly boxes: THREE.Matrix4[] = [];
  readonly posts: THREE.Matrix4[] = [];
  readonly spires: THREE.Matrix4[] = [];
  readonly balls: THREE.Matrix4[] = [];
  /** Each lamp: where it is, its colour (as bright as it is), and a number of its own. */
  readonly lamps: number[] = [];
  readonly fires: Fire[] = [];
  private readonly turnOf = new THREE.Quaternion();

  constructor(readonly random: () => number) {}

  between(least: number, most: number): number {
    return least + (most - least) * this.random();
  }

  /** A block, standing on (x, y, z): so wide, so tall and so deep, and turned so far about. */
  box(x: number, y: number, z: number, wide: number, tall: number, deep: number, turn = 0): void {
    this.boxes.push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromAxisAngle(UP, turn),
        new THREE.Vector3(wide, tall, deep),
      ),
    );
  }

  /** A round post standing on (x, y, z): so thick and so tall. Narrowing as it goes up, if asked. */
  post(x: number, y: number, z: number, thick: number, tall: number, narrowing = false): void {
    (narrowing ? this.spires : this.posts).push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion(),
        new THREE.Vector3(thick, tall, thick),
      ),
    );
  }

  /** A pipe from one place to another. */
  pipe(from: THREE.Vector3, to: THREE.Vector3, thick: number): void {
    const along = to.clone().sub(from);
    const long = along.length();
    if (long < 1e-5) return;
    this.turnOf.setFromUnitVectors(UP, along.divideScalar(long));
    this.posts.push(new THREE.Matrix4().compose(from, this.turnOf.clone(), new THREE.Vector3(thick, long, thick)));
  }

  /** A ball about (x, y, z): or, flattened, a dome. */
  ball(x: number, y: number, z: number, round: number, flattened = 1): void {
    this.balls.push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion(),
        new THREE.Vector3(round, round * flattened, round),
      ),
    );
  }

  lamp(x: number, y: number, z: number, colour: Colour, bright = 1): void {
    this.lamps.push(x, y, z, colour[0] * bright, colour[1] * bright, colour[2] * bright, this.random() * 100);
  }

  /** A lamp of whatever colour a city's lamps mostly are. */
  anyLamp(x: number, y: number, z: number, bright = 1): void {
    const pick = this.random();
    this.lamp(
      x,
      y,
      z,
      pick < 0.56 ? SODIUM : pick < 0.76 ? WARM : pick < 0.88 ? COLD : pick < 0.96 ? RED : TEAL,
      bright,
    );
  }
}

/**
 * A refinery, about the foot of its tall stack at (x0, z0). Nothing of it is copied from anywhere:
 * it is what such a place has (a flare stack, columns, tanks, pipes in racks, a derrick or two), put
 * down by chance within a yard, and lit as such places are, with a lamp wherever a man might have to go.
 * share: how much of a whole works it has (1 all of it; less for one that is only ever seen from far off).
 */
function refinery(w: Works, x0: number, z0: number, tall: number, share = 1): void {
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  /** So many of a thing, in a whole works: fewer in one that is only ever seen from far off. */
  const some = (whole: number) => Math.max(1, Math.round(whole * share));
  const round = () => w.random() * Math.PI * 2;
  // the yard: aprons of concrete laid one over another as the works grew, so that none of the city's own
  // lamps shine up through it (and so that it has no shape that can be told, lit by its own fire)
  for (let i = 0, many = some(9 + Math.floor(w.random() * 5)); i < many; i++) {
    const a = round(),
      out = i === 0 ? 0 : w.between(0.2, 1.5);
    w.box(
      x0 + Math.cos(a) * out,
      0,
      z0 + Math.sin(a) * out,
      w.between(0.5, 1.5),
      w.between(0.004, 0.012),
      w.between(0.4, 1.1),
      (Math.floor(w.random() * 8) * Math.PI) / 8,
    );
  }

  // ---- the tall stack ----
  const foot = w.between(0.07, 0.1);
  w.box(x0, 0, z0, 3.4 * foot, 0.05, 3.4 * foot, round());
  const lifts = 3;
  const lift = (tall - 0.1) / lifts;
  let thick = foot;
  for (let i = 0; i < lifts; i++) {
    const y = 0.05 + i * lift;
    w.post(x0, y, z0, thick, lift, true);
    // (a gallery round the head of each lift, with its lamps)
    const gallery = thick * 0.72 + 0.045;
    w.post(x0, y + lift - 0.014, z0, gallery, 0.014);
    for (let k = 0; k < 3; k++) {
      const a = round();
      w.lamp(
        x0 + Math.cos(a) * gallery,
        y + lift + 0.012,
        z0 + Math.sin(a) * gallery,
        i === lifts - 1 ? RED : SODIUM,
        i === lifts - 1 ? 2.2 : 1.2,
      );
    }
    thick *= 0.72;
  }
  // (the burner: a cup at its head)
  w.post(x0, tall - 0.05, z0, thick * 1.6, 0.05);
  // pipes straight up its sides
  for (let k = 0; k < 3; k++) {
    const a = round();
    w.pipe(
      v(x0 + Math.cos(a) * (foot + 0.03), 0, z0 + Math.sin(a) * (foot + 0.03)),
      v(x0 + Math.cos(a) * (foot * 0.42 + 0.02), tall * 0.92, z0 + Math.sin(a) * (foot * 0.42 + 0.02)),
      0.011,
    );
  }
  // and one wound round it, from its foot nearly to its head
  {
    const turns = w.between(2, 3.2),
      pieces = share < 1 ? 14 : 34,
      starts = round();
    let was: THREE.Vector3 | undefined;
    for (let i = 0; i <= pieces; i++) {
      const up = i / pieces;
      const out = foot * (1 - 0.6 * up) + 0.032;
      const a = starts + up * turns * Math.PI * 2;
      const at = v(x0 + Math.cos(a) * out, 0.06 + up * (tall * 0.86 - 0.06), z0 + Math.sin(a) * out);
      if (was) w.pipe(was, at, 0.0095);
      was = at;
    }
  }
  // stays, from the ground to half-way up
  for (let k = 0; k < 3; k++) {
    const a = round();
    w.pipe(
      v(x0 + Math.cos(a) * 0.6, 0, z0 + Math.sin(a) * 0.6),
      v(x0 + Math.cos(a) * foot * 0.7, tall * 0.5, z0 + Math.sin(a) * foot * 0.7),
      0.006,
    );
  }
  const lasts = w.between(CITY.lasts[0], CITY.lasts[1]);
  w.fires.push({
    x: x0,
    y: tall,
    z: z0,
    size: w.between(0.8, 1.05),
    seed: w.between(1, 90),
    thrown: true,
    every: 1,
    first: 0,
    lasts,
  });

  /** Somewhere in the yard, clear of the stack's own foot. */
  const somewhere = (least = 0.28, most = 1.15) => {
    const a = round(),
      out = w.between(least, most);
    return { x: x0 + Math.cos(a) * out, z: z0 + Math.sin(a) * out };
  };

  // ---- columns: tall drums with galleries round them and a dome on top ----
  for (let i = 0, many = some(6 + Math.floor(w.random() * 4)); i < many; i++) {
    const at = somewhere(),
      drum = w.between(0.032, 0.07),
      high = w.between(0.24, 0.62);
    w.post(at.x, 0, at.z, drum, high);
    w.ball(at.x, high, at.z, drum, 0.6);
    for (let k = 1, rings = 2 + Math.floor(w.random() * 3); k <= rings; k++) {
      const y = (high * k) / (rings + 0.4);
      w.post(at.x, y, at.z, drum + 0.026, 0.008);
      const a = round();
      w.lamp(
        at.x + Math.cos(a) * (drum + 0.03),
        y + 0.014,
        at.z + Math.sin(a) * (drum + 0.03),
        w.random() < 0.6 ? WARM : SODIUM,
        1.1,
      );
    }
    // (a pipe up its side, and over to the ground a little way off)
    const a = round(),
      c = Math.cos(a),
      s = Math.sin(a);
    w.pipe(
      v(at.x + c * (drum + 0.012), 0, at.z + s * (drum + 0.012)),
      v(at.x + c * (drum + 0.012), high * 0.9, at.z + s * (drum + 0.012)),
      0.008,
    );
    w.pipe(
      v(at.x + c * (drum + 0.012), high * 0.9, at.z + s * (drum + 0.012)),
      v(at.x + c * (drum + 0.2), high * 0.9, at.z + s * (drum + 0.2)),
      0.008,
    );
    w.pipe(
      v(at.x + c * (drum + 0.2), high * 0.9, at.z + s * (drum + 0.2)),
      v(at.x + c * (drum + 0.2), 0, at.z + s * (drum + 0.2)),
      0.008,
    );
  }

  // ---- tanks: squat drums with a low dome, and a few round ones up on legs ----
  for (let i = 0, many = some(5 + Math.floor(w.random() * 4)); i < many; i++) {
    const at = somewhere(0.4, 1.25),
      drum = w.between(0.08, 0.17),
      high = w.between(0.05, 0.13);
    w.post(at.x, 0, at.z, drum, high);
    w.ball(at.x, high, at.z, drum * 0.98, 0.22);
    w.anyLamp(at.x, high + drum * 0.22 + 0.012, at.z, 0.9);
  }
  for (let i = 0, many = some(2 + Math.floor(w.random() * 2)); i < many; i++) {
    const at = somewhere(0.4, 1.2),
      big = w.between(0.055, 0.09);
    w.ball(at.x, big + 0.04, at.z, big);
    for (let k = 0; k < 4; k++) {
      const a = (k + 0.5) * (Math.PI / 2);
      w.pipe(
        v(at.x + Math.cos(a) * big * 0.8, 0, at.z + Math.sin(a) * big * 0.8),
        v(at.x + Math.cos(a) * big * 0.6, big * 0.7 + 0.04, at.z + Math.sin(a) * big * 0.6),
        0.006,
      );
    }
    w.lamp(at.x, 2 * big + 0.05, at.z, COLD, 0.9);
  }

  // ---- racks of pipe: several pipes side by side, carried on legs, with a lamp every so often ----
  for (let i = 0, many = some(8 + Math.floor(w.random() * 4)); i < many; i++) {
    const from = somewhere(0.15, 0.9);
    const alongX = w.random() < 0.5;
    const long = w.between(0.8, 2.3) * (w.random() < 0.5 ? 1 : -1);
    const high = w.between(0.05, 0.17);
    const pipes = 3 + Math.floor(w.random() * 3);
    const dx = alongX ? 1 : 0,
      dz = alongX ? 0 : 1;
    for (let k = 0; k < pipes; k++) {
      const off = (k - (pipes - 1) / 2) * 0.03,
        thick = w.between(0.007, 0.014);
      const ax = from.x + dz * off,
        az = from.z + dx * off;
      w.pipe(v(ax, high + thick, az), v(ax + dx * long, high + thick, az + dz * long), thick);
    }
    const span = pipes * 0.03 + 0.02;
    for (let s = 0; s <= Math.abs(long) + 1e-6; s += 0.3) {
      const at = Math.sign(long) * s;
      const bx = from.x + dx * at,
        bz = from.z + dz * at;
      w.box(bx - dz * span * 0.5, 0, bz - dx * span * 0.5, 0.012, high, 0.012);
      w.box(bx + dz * span * 0.5, 0, bz + dx * span * 0.5, 0.012, high, 0.012);
      w.box(bx, high - 0.012, bz, dz ? span : 0.014, 0.012, dx ? span : 0.014);
      if (w.random() < 0.55)
        w.lamp(bx + dz * span * 0.5, high + 0.035, bz + dx * span * 0.5, w.random() < 0.8 ? SODIUM : COLD, 1.0);
    }
    // (at its far end it goes up, and off sideways to something)
    const ex = from.x + dx * long,
      ez = from.z + dz * long,
      rise = w.between(0.08, 0.3),
      over = w.between(0.15, 0.5) * (w.random() < 0.5 ? 1 : -1);
    w.pipe(v(ex, high, ez), v(ex, high + rise, ez), 0.012);
    w.pipe(v(ex, high + rise, ez), v(ex + dz * over, high + rise, ez + dx * over), 0.012);
    w.pipe(v(ex + dz * over, high + rise, ez + dx * over), v(ex + dz * over, 0, ez + dx * over), 0.012);
  }

  // ---- a derrick or two: four legs drawing together, braced all the way up ----
  for (let i = 0, many = some(2 + Math.floor(w.random() * 2)); i < many; i++) {
    const at = somewhere(0.45, 1.2),
      wide = w.between(0.09, 0.14),
      high = w.between(0.45, 0.8),
      levels = 6;
    const corner = (level: number, k: number) => {
      const half = wide * (1 - 0.85 * (level / levels));
      const a = (k + 0.5) * (Math.PI / 2);
      return v(at.x + Math.SQRT2 * half * Math.cos(a), (high * level) / levels, at.z + Math.SQRT2 * half * Math.sin(a));
    };
    for (let level = 0; level < levels; level++)
      for (let k = 0; k < 4; k++) {
        w.pipe(corner(level, k), corner(level + 1, k), 0.006);
        w.pipe(corner(level + 1, k), corner(level + 1, (k + 1) % 4), 0.004);
        w.pipe(corner(level, k), corner(level + 1, (k + (level % 2 ? 1 : 3)) % 4), 0.004);
      }
    w.lamp(at.x, high + 0.02, at.z, RED, 2.0);
    w.lamp(at.x + wide * 0.4, high * 0.5, at.z, SODIUM, 1.0);
  }

  // ---- the lesser stacks: thin, each with a flame that is always there ----
  for (let i = 0, many = some(3 + Math.floor(w.random() * 3)); i < many; i++) {
    const at = somewhere(0.5, 1.3),
      high = tall * w.between(0.42, 0.72),
      shaft = w.between(0.016, 0.026);
    w.post(at.x, 0, at.z, shaft * 1.5, high * 0.5, true);
    w.post(at.x, high * 0.5, at.z, shaft, high * 0.5);
    w.post(at.x, high * 0.5 - 0.008, at.z, shaft + 0.03, 0.01);
    w.lamp(at.x + shaft + 0.03, high * 0.5 + 0.015, at.z, SODIUM, 1.1);
    w.fires.push({
      x: at.x,
      y: high,
      z: at.z,
      size: w.between(0.13, 0.24),
      seed: w.between(1, 90),
      thrown: false,
      every: 1,
      first: 0,
      lasts: 1,
    });
  }

  // ---- sheds ----
  for (let i = 0, many = some(4 + Math.floor(w.random() * 3)); i < many; i++) {
    const at = somewhere(0.35, 1.25),
      wide = w.between(0.14, 0.38),
      deep = w.between(0.12, 0.3),
      high = w.between(0.04, 0.1);
    w.box(at.x, 0, at.z, wide, high, deep, w.random() < 0.5 ? 0 : Math.PI / 2);
    w.anyLamp(at.x, high + 0.012, at.z, 0.9);
  }
  // ---- a tank farm: equal tanks in rows, a low wall round the lot, a lamp on a pole at each corner ----
  {
    const a = round(),
      out = w.between(1.35, 1.8);
    const cx = x0 + Math.cos(a) * out,
      cz = z0 + Math.sin(a) * out;
    const rows = 2 + Math.floor(w.random() * 2),
      cols = 3 + Math.floor(w.random() * 2);
    const drum = w.between(0.065, 0.095),
      gap = drum * 2.6,
      high = w.between(0.07, 0.12);
    const turn = round(),
      c = Math.cos(turn),
      s = Math.sin(turn);
    const place = (along: number, across: number) => ({
      x: cx + c * along - s * across,
      z: cz + s * along + c * across,
    });
    for (let r = 0; r < rows; r++)
      for (let q = 0; q < cols; q++) {
        const p = place((q - (cols - 1) / 2) * gap, (r - (rows - 1) / 2) * gap);
        w.post(p.x, 0, p.z, drum, high);
        w.ball(p.x, high, p.z, drum * 0.98, 0.2);
        // (a pipe from each to the next, along the row)
        if (q > 0) {
          const before = place((q - 1 - (cols - 1) / 2) * gap, (r - (rows - 1) / 2) * gap);
          w.pipe(v(before.x, high * 0.5, before.z), v(p.x, high * 0.5, p.z), 0.008);
        }
        if (w.random() < 0.5) w.anyLamp(p.x, high + drum * 0.2 + 0.012, p.z, 0.8);
      }
    const halfLong = (cols * gap) / 2 + 0.05,
      halfDeep = (rows * gap) / 2 + 0.05;
    for (const side of [-1, 1]) {
      const along = place(0, side * halfDeep),
        across = place(side * halfLong, 0);
      w.box(along.x, 0, along.z, 2 * halfLong, 0.022, 0.012, -turn);
      w.box(across.x, 0, across.z, 0.012, 0.022, 2 * halfDeep, -turn);
      for (const end of [-1, 1]) {
        const corner = place(end * halfLong, side * halfDeep);
        w.pipe(v(corner.x, 0, corner.z), v(corner.x, 0.14, corner.z), 0.004);
        w.lamp(corner.x, 0.15, corner.z, COLD, 1.3);
      }
    }
    // (and the main it is filled by, back to the works)
    w.pipe(v(cx, 0.03, cz), v(x0 + Math.cos(a) * 0.3, 0.03, z0 + Math.sin(a) * 0.3), 0.014);
  }

  // ---- vessels lying down: drums on their sides, in rows, each on two saddles ----
  for (let i = 0, many = some(2 + Math.floor(w.random() * 2)); i < many; i++) {
    const at = somewhere(0.4, 1.35),
      turn = round(),
      c = Math.cos(turn),
      s = Math.sin(turn);
    const thick = w.between(0.028, 0.045),
      long = w.between(0.28, 0.5);
    for (let k = 0, row = 3 + Math.floor(w.random() * 3); k < row; k++) {
      const off = (k - (row - 1) / 2) * thick * 3;
      const ax = at.x - s * off,
        az = at.z + c * off;
      const y = thick + 0.03;
      w.pipe(v(ax - (c * long) / 2, y, az - (s * long) / 2), v(ax + (c * long) / 2, y, az + (s * long) / 2), thick);
      w.ball(ax - (c * long) / 2, y, az - (s * long) / 2, thick);
      w.ball(ax + (c * long) / 2, y, az + (s * long) / 2, thick);
      for (const end of [-0.3, 0.3]) w.box(ax + c * long * end, 0, az + s * long * end, 0.02, y, thick * 1.6, -turn);
      // (and a pipe off the top of each, up and over to the next)
      w.pipe(v(ax, y + thick, az), v(ax, y + thick + 0.05, az), 0.006);
      if (k > 0)
        w.pipe(v(ax, y + thick + 0.05, az), v(ax + s * thick * 3, y + thick + 0.05, az - c * thick * 3), 0.006);
    }
    w.lamp(at.x, 2 * thick + 0.1, at.z, SODIUM, 1.1);
  }

  // ---- cooling towers: broad, drawing in toward the top ----
  {
    const at = somewhere(1.0, 1.6);
    for (let i = 0, many = some(2 + Math.floor(w.random() * 2)); i < many; i++) {
      const drum = w.between(0.12, 0.18),
        high = w.between(0.2, 0.34);
      const x = at.x + (i - 1) * 0.36 + w.between(-0.03, 0.03),
        z = at.z + w.between(-0.08, 0.08);
      w.post(x, 0, z, drum, high, true);
      w.post(x, high - 0.01, z, drum * 0.72 + 0.012, 0.014);
      w.lamp(x + drum * 0.74, high + 0.015, z, RED, 1.6);
      w.lamp(x - drum * 0.74, high + 0.015, z, RED, 1.6);
    }
  }

  // ---- the frame: an open structure of several floors, posts and decks, with vessels standing in it,
  // stairs up its side and a lamp on every deck ----
  for (let i = 0, many = some(1 + Math.floor(w.random() * 2)); i < many; i++) {
    const at = somewhere(0.45, 1.2),
      turn = round(),
      c = Math.cos(turn),
      s = Math.sin(turn);
    const bays = 2 + Math.floor(w.random() * 2),
      deep = 1 + Math.floor(w.random() * 2),
      bay = w.between(0.13, 0.18),
      floors = 3 + Math.floor(w.random() * 3),
      storey = w.between(0.09, 0.12);
    const place = (along: number, across: number) => ({
      x: at.x + c * along - s * across,
      z: at.z + s * along + c * across,
    });
    const long = bays * bay,
      wide = deep * bay;
    for (let q = 0; q <= bays; q++)
      for (let r = 0; r <= deep; r++) {
        const p = place(q * bay - long / 2, r * bay - wide / 2);
        w.box(p.x, 0, p.z, 0.011, floors * storey, 0.011, -turn);
      }
    for (let f = 1; f <= floors; f++) {
      const y = f * storey;
      w.box(at.x, y - 0.006, at.z, long + 0.02, 0.006, wide + 0.02, -turn);
      // (a rail round the deck)
      for (const side of [-1, 1]) {
        const edge = place(0, (side * wide) / 2);
        w.pipe(
          v(edge.x - (c * long) / 2, y + 0.02, edge.z - (s * long) / 2),
          v(edge.x + (c * long) / 2, y + 0.02, edge.z + (s * long) / 2),
          0.0025,
        );
      }
      const corner = place(((f % 2 ? 1 : -1) * long) / 2, wide / 2);
      w.lamp(corner.x, y + 0.03, corner.z, f === floors ? RED : w.random() < 0.6 ? SODIUM : WARM, 1.1);
      // the stair up to it, turn about on the one side
      const foot = place(((f % 2 ? -1 : 1) * long) / 2, -wide / 2 - 0.015),
        head = place(((f % 2 ? 1 : -1) * long) / 2, -wide / 2 - 0.015);
      w.pipe(v(foot.x, y - storey, foot.z), v(head.x, y, head.z), 0.005);
    }
    // what stands in it
    for (let k = 0, things = 2 + Math.floor(w.random() * 3); k < things; k++) {
      const p = place(w.between(-0.4, 0.4) * long, w.between(-0.3, 0.3) * wide);
      const drum = w.between(0.022, 0.04),
        from = Math.floor(w.random() * (floors - 1)) * storey,
        high = w.between(1, 2.2) * storey;
      w.post(p.x, from, p.z, drum, high);
      w.ball(p.x, from + high, p.z, drum, 0.6);
    }
  }

  // ---- a pipe bridge: the works' pipes, carried off over the roofs to somewhere else in the city ----
  for (let i = 0, many = some(1 + Math.floor(w.random() * 2)); i < many; i++) {
    const from = somewhere(0.3, 0.8),
      a = round(),
      c = Math.cos(a),
      s = Math.sin(a);
    const long = w.between(2.6, 4.6),
      high = w.between(0.1, 0.16);
    for (let k = 0; k < 4; k++) {
      const off = (k - 1.5) * 0.026;
      w.pipe(
        v(from.x - s * off, high + 0.012, from.z + c * off),
        v(from.x + c * long - s * off, high + 0.012, from.z + s * long + c * off),
        w.between(0.007, 0.012),
      );
    }
    for (let d = 0; d <= long; d += 0.4) {
      const bx = from.x + c * d,
        bz = from.z + s * d;
      w.box(bx - s * 0.06, 0, bz + c * 0.06, 0.011, high, 0.011, -a);
      w.box(bx + s * 0.06, 0, bz - c * 0.06, 0.011, high, 0.011, -a);
      w.box(bx, high - 0.01, bz, 0.012, 0.01, 0.13, -a);
      if (Math.round(d / 0.4) % 2 === 0) w.lamp(bx + s * 0.06, high + 0.035, bz - c * 0.06, SODIUM, 0.9);
    }
  }
}

/** One stretch of the city: its refineries, and the blocks and towers between and beyond them. */
function stretch(seconds: number): Works {
  const w = new Works(chance(1982));
  const speed = LOOP.length / seconds;
  const plants: { x: number; z: number }[] = [];
  for (let i = 0; i < CITY.plants; i++) {
    const out = w.random();
    const x = (i % 2 ? 1 : -1) * (CITY.aside[0] + (CITY.aside[1] - CITY.aside[0]) * out * out);
    const z = ((i + 0.5) * LOOP.length) / CITY.plants + w.between(-1.4, 1.4);
    const before = w.fires.length;
    refinery(w, x, z, w.between(CITY.tall[0], CITY.tall[1]));
    plants.push({ x, z });
    // Its fire is thrown up so as to be at its height as the eye comes level with it; and, being
    // thrown up three times in a turn, it is seen going up far off as well.
    const thrown = w.fires[before];
    if (thrown) {
      thrown.every = seconds / 3;
      thrown.first = z / speed - CITY.lead;
    }
  }
  // And the rest of them, further off on either hand: turn about to the left and to the right, and on each
  // side spaced out along the way (the one side's standing between the other's), so that there is as much
  // fire on the one hand as on the other. Their fires go up turn about as well, one after another round
  // the lot, left and right.
  const aSide = Math.ceil(CITY.beyond / 2);
  for (let i = 0; i < CITY.beyond; i++) {
    const right = i % 2 === 1,
      place = Math.floor(i / 2);
    let x = 0,
      z = 0;
    for (let tries = 0; tries < 30; tries++) {
      x = (right ? 1 : -1) * w.between(CITY.far[0], CITY.far[1]);
      z =
        (((place + (right ? 0.75 : 0.25) + w.between(-0.18, 0.18)) / aSide) * LOOP.length + LOOP.length) % LOOP.length;
      const crowded = plants.some((p) => {
        const dz = Math.abs(z - p.z);
        return Math.hypot(x - p.x, Math.min(dz, LOOP.length - dz)) < 6;
      });
      if (!crowded) break;
    }
    const before = w.fires.length;
    refinery(w, x, z, w.between(CITY.tall[0], CITY.tall[1]), CITY.farShare);
    plants.push({ x, z });
    const thrown = w.fires[before];
    if (thrown) {
      thrown.every = seconds / (2 + (place % 2));
      thrown.first = ((i + 0.5 + w.between(-0.2, 0.2)) / CITY.beyond) * thrown.every;
    }
  }
  const inAYard = (x: number, z: number, clear: number) =>
    plants.some((p) => {
      const dz = Math.abs(z - p.z);
      return Math.abs(x - p.x) < clear && Math.min(dz, LOOP.length - dz) < clear;
    });

  // the blocks: low, and thickest near the way
  for (let i = 0; i < CITY.blocks; i++) {
    const out = w.random();
    const x = (w.random() < 0.5 ? 1 : -1) * CITY.wide * Math.pow(out, 1.5);
    const z = w.random() * LOOP.length;
    const wide = w.between(0.08, 0.3),
      deep = w.between(0.08, 0.3),
      rare = w.random(),
      tall = 0.03 + 0.2 * rare * rare;
    if (inAYard(x, z, 2.1)) continue;
    w.box(x, 0, z, wide, tall, deep, w.random() < 0.7 ? 0 : w.random() * Math.PI);
    // (most of them dark: the city's lamps are in its streets)
    if (w.random() < 0.3) w.anyLamp(x + w.between(-0.5, 0.5) * wide, tall + 0.01, z + w.between(-0.5, 0.5) * deep, 0.8);
  }
  // the towers: a block, a lesser block on it, a mast on that, and a lamp at its head
  for (let i = 0; i < CITY.towers; i++) {
    const x = (w.random() < 0.5 ? 1 : -1) * w.between(0.7, CITY.wide);
    const z = w.random() * LOOP.length;
    if (inAYard(x, z, 2.1)) continue;
    const wide = w.between(0.1, 0.2),
      first = w.between(0.18, 0.42),
      second = w.between(0.12, 0.26),
      mast = w.between(0.08, 0.2);
    const turn = w.random() * Math.PI;
    w.box(x, 0, z, wide, first, wide * w.between(0.7, 1.2), turn);
    w.box(x, first, z, wide * 0.58, second, wide * 0.58, turn);
    w.post(x, first + second, z, 0.012, mast, true);
    w.lamp(x, first + second + mast + 0.01, z, w.random() < 0.7 ? RED : SODIUM, 2.4);
    for (let k = 0, many = 3 + Math.floor(w.random() * 4); k < many; k++) {
      const a = w.random() * Math.PI * 2;
      w.anyLamp(x + Math.cos(a) * wide * 0.62, w.between(0.03, first), z + Math.sin(a) * wide * 0.62, 0.8);
    }
  }
  return w;
}

// ---------- how it is drawn ----------

const FIRES = CITY.plants + CITY.beyond;

/** What the shaders share: the same chance, and noise that comes round again. */
const shared = /* glsl */ `
const float PI = 3.14159265;
const float LOOP_LONG = ${LOOP.length.toFixed(1)};
const float HAZE = ${CITY.haze.toFixed(4)};
float hash1(float n) { return fract(sin(n) * 43758.5453); }
float hash2(vec2 p) {
  p = fract(p * vec2(443.897, 441.423));
  p += dot(p, p.yx + 19.19);
  return fract((p.x + p.y) * p.x);
}
// noise that is the same again every so many cells up the page
float noiseAgain(vec2 p, float again) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float y0 = mod(i.y, again), y1 = mod(i.y + 1.0, again);
  return mix(mix(hash2(vec2(i.x, y0)), hash2(vec2(i.x + 1.0, y0)), f.x), mix(hash2(vec2(i.x, y1)), hash2(vec2(i.x + 1.0, y1)), f.x), f.y);
}
// how far along the way one place is from another, by the shorter way round
float alongFrom(float z, float other) { return mod(z - other + 0.5 * LOOP_LONG, LOOP_LONG) - 0.5 * LOOP_LONG; }
`;

/** The sky, and the ground with its lamps: everything that is too far off, or too flat, to be built. */
const backdropFragment = /* glsl */ `
precision highp float;
#define FIRES ${FIRES}
varying vec3 vDir;
uniform float uPhase;          // how far through the turn: 0..1
uniform vec3 uEye;             // where the eye is
uniform vec4 uFires[FIRES];    // each tall stack's fire: where it is, and how hard it burns
uniform float uBig;            // how big a lamp is drawn, to what it is
${shared}
float fbm(vec2 p) {
  return 0.55 * noiseAgain(p, 4096.0) + 0.28 * noiseAgain(p * 2.1 + 7.0, 4096.0) + 0.17 * noiseAgain(p * 4.3 + 19.0, 4096.0);
}

// The lights of the city's floor, at one fineness: a lamp to a plot, not in every plot. Whole districts
// are lit and whole districts dark; and the lamps are in the streets, which run straight, along the way
// and across it: between the streets there is next to nothing.
// at: the place on the ground. far: how far off it is. plot: how big a plot is (a whole number of them to the stretch).
vec3 lookWay = vec3(0.0, 0.0, 1.0);   // which way this dot of the picture looks
vec3 lampIn(vec2 id, float far, float plot, float salt) {
  vec2 key = vec2(id.x, mod(id.y, LOOP_LONG / plot));
  float r1 = hash2(key + salt), r2 = hash2(key + 17.3 + salt), r3 = hash2(key + 5.1 + 2.0 * salt);
  vec2 where = id * plot;
  float district = smoothstep(0.46, 0.6, 0.6 * noiseAgain(where / 8.0 + vec2(3.0, 0.0), LOOP_LONG / 8.0) + 0.4 * noiseAgain(where / 16.0 + vec2(11.0, 0.0), LOOP_LONG / 16.0));
  // (no street runs straight under the way: it would be a line of lamps down the middle of the picture)
  bool along = mod(id.x + 2.0, 6.0) < 0.5, across = mod(key.y, 8.0) < 0.5;
  float street = (along || across) ? 1.0 : 0.0;
  // (hardly a lamp that is not in a street; and none at all, street or no, where a district is dark,
  // but for the odd one along a road that runs through it)
  // (and no street is lit all the way along it: whole lengths of it are dark, here and there, by chance)
  float runs = along
    ? noiseAgain(vec2(id.x * 3.7 + salt, where.y / 3.0), LOOP_LONG / 3.0)
    : noiseAgain(vec2(where.x / 3.0 + salt, key.y * 5.3 + 40.0), 4096.0);
  float kept = street * smoothstep(0.42, 0.48, runs);
  float lit = step(1.0 - (district * (0.03 + 0.8 * kept) + 0.07 * kept), r1);
  // (a street's lamps stand in a line down it, near enough: not ruled)
  vec2 stands = 0.25 + 0.5 * vec2(r2, r3);
  if (along) stands.x = 0.5 + 0.2 * (r2 - 0.5);
  if (across) stands.y = 0.5 + 0.2 * (r3 - 0.5);
  vec2 lamp = (id + stands) * plot;
  // (They are not all of a size: most are ordinary, some are small, and the odd one is a great lamp.)
  float r4 = hash2(key + 31.7 + 3.0 * salt);
  float great = 0.6 + 0.7 * r4 + 1.5 * pow(r4, 7.0);
  // (never smaller than the picture can draw, however far off)
  float size = uBig * great * (0.004 + 0.0032 * far);
  // (A lamp is not a patch of light lying on the ground: it is a glow, and round whichever way it is
  // looked at. So it is measured across the line of sight, not along the ground.)
  float off = length(cross(lookWay, vec3(lamp.x, 0.0, lamp.y) - uEye));
  // (bright at its heart and falling away softly to nothing at its edge; and never so big that it would be
  // cut off by the edge of the plot it stands in)
  float reach = min(1.6 * size, 0.3 * plot);
  float glow = max(1.0 - off / reach, 0.0);
  float spot = glow * glow * (0.45 + 0.55 * smoothstep(0.55, 0.9, glow));
  vec3 col = r3 < 0.66 ? vec3(1.0, 0.48, 0.13) : r3 < 0.88 ? vec3(0.85, 0.9, 1.0) : r2 < 0.5 ? vec3(1.0, 0.18, 0.1) : vec3(0.3, 0.95, 0.85);
  // (each twinkles a whole number of times in a turn, so that it is where it was when the turn comes round)
  float twinkle = 0.75 + 0.25 * sin(2.0 * PI * uPhase * floor(20.0 + 60.0 * r2) + 40.0 * r1);
  // (And one in twenty or so is a lamp that flashes: on for a third of its time and off for the rest,
  // about once a second, and a whole number of times in a turn like everything else.)
  float beat = fract(uPhase * floor(28.0 + 30.0 * r1) + r2);
  twinkle = mix(twinkle, 1.6 * smoothstep(0.0, 0.05, beat) * (1.0 - smoothstep(0.3, 0.38, beat)), step(0.95, hash2(key + 47.9 + salt)));
  // (too far off to be told one from the next, a fineness is let go: what is left of it is the glow)
  float told = smoothstep(26.0 * sqrt(plot), 13.0 * sqrt(plot), far);
  return col * spot * lit * twinkle * (0.5 + r2) * told;
}

// (Seen low across the ground, a lamp's glow stands up over the plot behind it: so the plot this line of
// sight comes down in is asked, and the one before it.)
vec3 lamps(vec2 at, float far, float plot, float salt) {
  vec2 id = floor(at / plot);
  vec3 c = lampIn(id, far, plot, salt);
  vec2 nearer = floor((at - normalize(lookWay.xz + 1e-5) * plot * 0.7) / plot);
  if (nearer != id) c += lampIn(nearer, far, plot, salt);
  return c;
}

vec3 sky(vec3 d) {
  float up = max(d.y, 0.0);
  vec3 c = mix(vec3(0.003, 0.0018, 0.0012), vec3(0.0008, 0.0009, 0.0014), smoothstep(0.0, 0.4, up));
  // (the glow of all of it, along the horizon)
  c += vec3(0.006, 0.003, 0.0015) * exp(-up / 0.04);
  // low cloud, lit from beneath
  float cloud = fbm(d.xz / (0.22 + up) * 1.2);
  c += vec3(0.004, 0.002, 0.001) * smoothstep(0.45, 0.85, cloud) * smoothstep(0.02, 0.3, up);
  return c;
}

void main() {
  vec3 d = normalize(vDir);
  vec3 col;
  if (d.y < -1e-3) {
    lookWay = d;
    float ground = uEye.y / -d.y;
    vec2 at = d.xz * ground + uEye.xz;
    col = vec3(0.004, 0.005, 0.008);
    col += 2.2 * lamps(at, ground, 0.25, 0.0);
    col += 3.0 * lamps(at, ground, 0.75, 3.7);
    col += 4.2 * lamps(at, ground, 2.0, 11.1);
    col += 5.5 * lamps(at, ground, 6.0, 29.3);
    // (and what is too far to be lamps: a glow, brighter over the lit districts)
    float lit = smoothstep(0.3, 0.7, noiseAgain(at / 8.0 + vec2(3.0, 0.0), LOOP_LONG / 8.0));
    col += vec3(0.5, 0.26, 0.09) * (0.25 + 0.75 * lit) * smoothstep(5.0, 60.0, ground) * 0.12;
    // every fire lights the ground about its stack: a very little (lit up, the ground shows as the flat thing it is)
    for (int i = 0; i < FIRES; i++) {
      vec2 off = vec2(at.x - uFires[i].x, alongFrom(at.y, uFires[i].z));
      col += vec3(1.0, 0.42, 0.12) * uFires[i].w * 0.04 * exp(-dot(off, off) / 2.2);
    }
    // the haze, which is black, takes all of it with distance: long before the horizon, where the lamps
    // would be crowded together into a band of light, there is nothing left of them
    col = mix(col, sky(vec3(d.x, 0.0, d.z)), smoothstep(11.0, 55.0, ground));
  } else col = sky(d);
  gl_FragColor = vec4(col, 1.0);
}
`;

const backdropVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}
`;

/** Everything that is built: dark, lit a little by the sky and by the city under it, and brightly by a fire near by. */
const solidVertex = /* glsl */ `
varying vec3 vAt;
varying vec3 vFaces;
void main() {
  vec4 at = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vAt = at.xyz;
  vFaces = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * at;
}
`;
const solidFragment = /* glsl */ `
precision highp float;
#define FIRES ${FIRES}
varying vec3 vAt;
varying vec3 vFaces;
uniform vec3 uEye;
uniform float uSees;
uniform vec4 uFires[FIRES];
${shared}
void main() {
  vec3 n = normalize(vFaces);
  // what the sky sheds on it, and what comes up off the city: more of that low down, among the lamps
  vec3 col = vec3(0.003, 0.0036, 0.0052) * (0.35 + 0.65 * max(n.y, 0.0));
  col += vec3(0.008, 0.0045, 0.002) * (0.15 + 0.7 * max(-n.y, 0.0) + 0.85 * (1.0 - abs(n.y))) * exp(-vAt.y * 2.2);
  // (a fire lights what stands up, not the flat of the yard under it)
  float stands = 1.0 - 0.92 * max(n.y, 0.0) * (1.0 - smoothstep(0.01, 0.07, vAt.y));
  // (nor anything so far off that its stack's fire is not thrown up at all)
  stands *= 1.0 - smoothstep(uSees, uSees + 6.0, length(vAt - uEye));
  for (int i = 0; i < FIRES; i++) {
    vec3 to = vec3(uFires[i].x - vAt.x, uFires[i].y - vAt.y, -alongFrom(vAt.z, uFires[i].z));
    float far2 = dot(to, to);
    float turned = dot(n, to) * inversesqrt(max(far2, 1e-4));
    col += vec3(1.0, 0.45, 0.14) * uFires[i].w * (0.2 + 0.8 * max(turned, 0.0)) * 0.9 * stands / (1.0 + 1.3 * far2);
  }
  // the air between: far off, a thing is not black but the colour of the haze, and darker than what is lit behind it
  float far = length(vAt - uEye);
  col = mix(col, vec3(0.004, 0.003, 0.002), max(1.0 - exp(-far * HAZE * 1.6), smoothstep(14.0, 60.0, far)));
  gl_FragColor = vec4(col, 1.0);
}
`;

/** The lamps that hang on what is built: each a point of light, never less than the picture can draw. */
const lampVertex = /* glsl */ `
attribute vec3 aTint;
attribute float aSeed;
uniform float uPhase;
uniform float uDots;     // how many dots a thing one unit across at one unit off would cover
uniform float uBig;      // how big a lamp is drawn, to what it is
varying vec3 vTint;
${shared}
void main() {
  vec4 seen = viewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * seen;
  float far = length(seen.xyz);
  // (not all of a size: most ordinary, some small, the odd one a great lamp)
  float chance = hash1(aSeed + 5.0);
  float great = 0.65 + 0.7 * chance + 1.3 * pow(chance, 7.0);
  float across = uBig * great * 0.026 * uDots / max(far, 1e-3);
  float drawn = clamp(across, 1.7, 48.0);
  gl_PointSize = drawn;
  float twinkle = 0.78 + 0.22 * sin(2.0 * PI * uPhase * floor(15.0 + 50.0 * hash1(aSeed)) + aSeed);
  // (and one in sixteen or so flashes, as a lamp on a mast does: about once a second, a whole number of times a turn)
  float beat = fract(uPhase * floor(28.0 + 30.0 * hash1(aSeed + 2.0)) + hash1(aSeed + 9.0));
  twinkle = mix(twinkle, 1.7 * smoothstep(0.0, 0.05, beat) * (1.0 - smoothstep(0.3, 0.38, beat)), step(0.94, hash1(aSeed + 11.0)));
  // (drawn bigger than it is, it is drawn fainter by as much)
  vTint = aTint * 3.2 * twinkle * exp(-far * HAZE * 1.2) * (1.0 - smoothstep(18.0, 58.0, far)) * min(1.0, (across * across) / (drawn * drawn) * 3.0);
}
`;
const lampFragment = /* glsl */ `
precision highp float;
varying vec3 vTint;
void main() {
  float out_ = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vTint * smoothstep(1.0, 0.15, out_), 1.0);
}
`;

/**
 * The fires. Each is drawn on an upright card turned to face the eye: a card is enough for a thing
 * with no hard edge. Every one's flickering is counted in whole turns of its own noise to the turn of
 * the flight (the noise is the same again every sixteen cells, and time carries it sixteens at a time).
 */
const fireVertex = /* glsl */ `
attribute vec3 aBase;    // where the burner is
attribute vec4 aLook;    // how big, its own number, thrown (0) or always there (1), which copy
attribute vec2 aNow;     // how far through its burning (0..1), and how hard it burns
varying vec2 vF;
varying vec4 vLook;
varying vec2 vNow;
varying float vClear;
uniform float uSees;
${shared}
// the wind: it carries the top of every fire the same way, whichever side it is seen from
const vec3 WIND = vec3(0.26, 0.0, -0.12);
void main() {
  vec2 f = vec2(position.x * 6.4, position.y * 7.2 + 3.0);
  vec3 toEye = cameraPosition - aBase;
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toEye));
  vec3 at = aBase + (right * f.x + vec3(0.0, 1.0, 0.0) * f.y + WIND * max(f.y, 0.0)) * aLook.x;
  vF = f;
  vLook = aLook;
  vNow = aNow;
  vClear = exp(-length(toEye) * HAZE * 0.7) * (1.0 - 0.8 * smoothstep(22.0, 75.0, length(toEye)));
  // (the flames that are always there are small things, and not seen from far off)
  if (aLook.z > 0.5) vClear *= 1.0 - smoothstep(uSees, uSees + 8.0, length(toEye));
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  // (one that is not burning is not drawn)
  if (aLook.z < 0.5 && aNow.x >= 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;
const fireFragment = /* glsl */ `
precision highp float;
varying vec2 vF;
varying vec4 vLook;
varying vec2 vNow;
varying float vClear;
uniform float uPhase;
${shared}
float pn(vec2 p) { return noiseAgain(p, 16.0); }
float fbm(vec2 p) { return 0.55 * pn(p) + 0.29 * pn(p * 2.0 + vec2(7.0, 3.0)) + 0.16 * pn(p * 4.0 + vec2(19.0, 5.0)); }

// (red where it is thin and cooling, orange in its body, yellow at its heart, and all but white where it is hottest)
vec3 glowOf(float heat) {
  return vec3(1.0, 0.13, 0.025) * 1.2 * smoothstep(0.0, 0.32, heat)
       + vec3(1.0, 0.4, 0.07) * 2.6 * smoothstep(0.18, 0.72, heat)
       + vec3(1.0, 0.78, 0.4) * 3.8 * smoothstep(0.62, 1.25, heat)
       + vec3(1.0, 0.94, 0.78) * 3.0 * smoothstep(1.15, 1.9, heat);
}

// A ball of fire thrown up off a stack: it climbs through its burning, swelling and rolling over on
// itself as it goes, drawing a stem of flame up after it; and by the end it is smoke.
vec4 thrown(vec2 f, float seed, float through, float burn) {
  float climbed = 0.45 + 3.9 * through * (1.0 - 0.32 * through);
  float size = 0.34 + 0.95 * pow(through, 0.7);
  vec2 q = (f - vec2(0.0, climbed)) / size;
  vec2 warp = vec2(fbm(q * 1.4 + vec2(seed, -uPhase * 48.0)), fbm(q * 1.4 + vec2(seed + 31.0, 4.0 - uPhase * 48.0))) - 0.5;
  vec2 qq = q + 0.55 * warp;
  // (a cap, broader than it is tall, drawn in underneath where the air comes up into it)
  float under = smoothstep(0.0, -1.0, qq.y);
  float r = length(qq * vec2(1.0 + 0.5 * under, 1.12));
  float lobes = fbm(qq * 3.2 + vec2(seed * 3.0, -uPhase * 64.0));
  // (and creased, where one roll of it meets the next: darker there, and red)
  float crease = smoothstep(0.0, 0.55, abs(2.0 * pn(qq * 3.6 + 2.0 * warp + vec2(seed * 7.0, -uPhase * 96.0)) - 1.0));
  float body = smoothstep(1.0, 0.72, r + 0.46 * (lobes - 0.5) + 0.16 * (pn(qq * 7.0 + vec2(seed * 5.0, -uPhase * 96.0)) - 0.5));
  float hot = 1.0 - smoothstep(0.25, 0.92, through);
  // (and at the last it does not go out all at once: it thins, and comes apart into wisps, and those go)
  float fades = 1.0 - smoothstep(0.62, 1.0, through);
  body *= smoothstep(0.0, 0.3, lobes + 0.25 - 0.95 * smoothstep(0.6, 1.0, through));
  float heat = body * (0.2 + 1.15 * lobes + 0.7 * max(1.0 - r, 0.0)) * mix(0.5, 1.0, crease) * (0.1 * fades + 0.9 * hot) * 1.25;
  // the stem: narrow at the burner, widening into the ball, torn and flickering
  float up = f.y / climbed;
  float sway = 0.3 * (pn(vec2(seed + 9.0, f.y * 1.4 - uPhase * 64.0)) - 0.5) * smoothstep(0.0, 1.0, f.y);
  float wide = mix(0.075, 0.55 * size, up * up);
  float stem = smoothstep(wide, 0.3 * wide, abs(f.x + sway)) * step(0.0, f.y) * smoothstep(1.0, 0.7, up);
  stem *= 0.3 + 1.25 * pn(vec2(f.x * 8.0 + seed, f.y * 3.5 - uPhase * 160.0));
  float alight = smoothstep(0.0, 0.07, through) * (1.0 - smoothstep(0.4, 0.88, through));
  heat += 0.95 * stem * alight;
  // and at the burner itself, as long as it burns at all
  float flare = smoothstep(0.5, 0.0, length(vec2(f.x * 3.0, (f.y - 0.2) * 1.8))) * burn;
  heat += flare * (0.7 + 0.8 * pn(vec2(f.x * 9.0 + seed, f.y * 5.0 - uPhase * 192.0)));
  vec3 fire = glowOf(heat);
  // (spent, the ball is smoke: a dark thing, with the light of the burner still on its under side)
  float smoke = body * smoothstep(0.3, 0.7, through) * fades * 0.8;
  // its light in the air round it
  vec2 about = f - vec2(0.0, 0.6 * climbed);
  fire += vec3(1.0, 0.4, 0.12) * 0.07 * burn * exp(-dot(about, about * vec2(1.0, 0.35)) * 1.1);
  return vec4(fire, smoke);
}

// A flame that is always there: a tongue of it, blown over and torn.
vec4 standing(vec2 f, float seed) {
  float sway = 0.4 * (pn(vec2(seed, f.y * 2.0 - uPhase * 128.0)) - 0.5) * f.y;
  float reach = 1.25 + 0.5 * pn(vec2(seed + 4.0, uPhase * 160.0));
  float wide = 0.2 * smoothstep(0.0, 0.14, f.y) * max(1.0 - f.y / reach, 0.0);
  float tongue = smoothstep(wide, 0.15 * wide, abs(f.x + sway)) * step(0.0, f.y) * step(f.y, reach);
  float torn = pn(vec2(f.x * 7.0 + seed, f.y * 4.0 - uPhase * 192.0));
  float heat = tongue * (0.5 + 1.0 * torn) * (1.15 - 0.6 * f.y / reach);
  vec3 fire = glowOf(heat);
  fire += vec3(1.0, 0.4, 0.12) * 0.05 * exp(-dot(f - vec2(0.0, 0.5), f - vec2(0.0, 0.5)) * 1.6);
  return vec4(fire, 0.0);
}

void main() {
  vec4 f = vLook.z < 0.5 ? thrown(vF, vLook.y, vNow.x, vNow.y) : standing(vF, vLook.y);
  vec3 smoke = vec3(0.035, 0.022, 0.015) + vec3(0.5, 0.2, 0.06) * 0.1 * vNow.y;
  gl_FragColor = vec4((f.rgb + smoke * f.a) * vClear, f.a * vClear);
}
`;

/** The flight: the city, where the eye has got to over it, and the picture of everything round the eye. */
export class Flight {
  readonly scene = new THREE.Scene();
  readonly target: THREE.WebGLCubeRenderTarget;
  /** How far along the stretch the eye is, and how far through the turn (0..1). */
  along = 0;
  phase = 0;
  /** How much fire there is about the eye just now, by how near it is: 0 none .. 1 or so a stack burning close by. */
  glow = 0;
  /** And which side most of it is on: -1 the eye's left .. 1 its right. */
  glowSide = 0;
  /** How many things it is built of, for the curious. */
  readonly built: { solids: number; lamps: number; fires: number };
  private readonly camera: THREE.CubeCamera;
  private readonly backdrop: THREE.Mesh;
  private readonly fires: Fire[];
  private readonly now: THREE.InstancedBufferAttribute;
  /** For each fire, in each place it stands: whether the ball it is throwing up now is one that is seen. And how old each fire's was, last time. */
  private readonly shown: Uint8Array;
  private readonly lastAge: Float32Array;
  private readonly shared: {
    uPhase: THREE.IUniform<number>;
    uBig: THREE.IUniform<number>;
    uSees: THREE.IUniform<number>;
    uEye: THREE.IUniform<THREE.Vector3>;
    uFires: THREE.IUniform<THREE.Vector4[]>;
  };

  /**
   * face: how many dots across each face of the picture. seconds: how long a turn takes. big: how big
   * the lamps are drawn, to what they are (laid over an eye the picture is small, and a lamp its true size is lost).
   * height: how high the eye flies (the tall stacks are about 1). sees: how far off a stack can be and
   * still throw up its fire.
   */
  constructor(
    face = FACE,
    readonly seconds = LOOP.seconds,
    big = 1,
    readonly height = 1,
    readonly sees: number = CITY.sees,
  ) {
    this.target = new THREE.WebGLCubeRenderTarget(face, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: true,
    });
    this.camera = new THREE.CubeCamera(0.02, 600, this.target);
    this.shared = {
      uPhase: { value: 0 },
      uBig: { value: big },
      uSees: { value: sees },
      uEye: { value: new THREE.Vector3(0, 1, 0) },
      uFires: { value: Array.from({ length: FIRES }, () => new THREE.Vector4()) },
    };
    const works = stretch(seconds);
    this.fires = works.fires;
    this.shown = new Uint8Array(this.fires.length * CITY.copies.length);
    this.lastAge = new Float32Array(this.fires.length).fill(-1);
    const copies = CITY.copies;

    // the sky and the ground: a great box about the eye, drawn first and behind everything
    this.backdrop = new THREE.Mesh(
      new THREE.BoxGeometry(2, 2, 2),
      new THREE.ShaderMaterial({
        vertexShader: backdropVertex,
        fragmentShader: backdropFragment,
        uniforms: this.shared,
        side: THREE.BackSide,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.backdrop.scale.setScalar(200);
    this.backdrop.renderOrder = -10;
    this.backdrop.frustumCulled = false;
    this.scene.add(this.backdrop);

    // what is built, every piece of it stood out once for each copy of the stretch
    const solid = new THREE.ShaderMaterial({
      vertexShader: solidVertex,
      fragmentShader: solidFragment,
      uniforms: this.shared,
    });
    const stand = (geometry: THREE.BufferGeometry, places: THREE.Matrix4[]) => {
      const mesh = new THREE.InstancedMesh(geometry, solid, places.length * copies.length);
      const moved = new THREE.Matrix4(),
        placed = new THREE.Matrix4();
      let n = 0;
      for (const copy of copies) {
        moved.makeTranslation(0, 0, copy * LOOP.length);
        for (const place of places) mesh.setMatrixAt(n++, placed.multiplyMatrices(moved, place));
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
    };
    stand(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), works.boxes);
    stand(new THREE.CylinderGeometry(1, 1, 1, 14).translate(0, 0.5, 0), works.posts);
    stand(new THREE.CylinderGeometry(0.72, 1, 1, 14).translate(0, 0.5, 0), works.spires);
    stand(new THREE.IcosahedronGeometry(1, 1), works.balls);

    // its lamps
    {
      const each = works.lamps.length / 7;
      const position = new Float32Array(each * copies.length * 3),
        tint = new Float32Array(each * copies.length * 3),
        seed = new Float32Array(each * copies.length);
      let n = 0;
      for (const copy of copies)
        for (let i = 0; i < each; i++, n++) {
          const l = works.lamps;
          position.set([l[i * 7] ?? 0, l[i * 7 + 1] ?? 0, (l[i * 7 + 2] ?? 0) + copy * LOOP.length], n * 3);
          tint.set([l[i * 7 + 3] ?? 0, l[i * 7 + 4] ?? 0, l[i * 7 + 5] ?? 0], n * 3);
          seed[n] = l[i * 7 + 6] ?? 0;
        }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
      geometry.setAttribute('aTint', new THREE.BufferAttribute(tint, 3));
      geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
      const points = new THREE.Points(
        geometry,
        new THREE.ShaderMaterial({
          vertexShader: lampVertex,
          fragmentShader: lampFragment,
          uniforms: { uPhase: this.shared.uPhase, uBig: this.shared.uBig, uDots: { value: face / 2 } },
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      points.frustumCulled = false;
      points.renderOrder = 1;
      this.scene.add(points);
    }

    // its fires
    {
      const many = this.fires.length * copies.length;
      const card = new THREE.PlaneGeometry(1, 1);
      const geometry = new THREE.InstancedBufferGeometry();
      geometry.index = card.index;
      geometry.setAttribute('position', card.getAttribute('position'));
      const base = new Float32Array(many * 3),
        look = new Float32Array(many * 4);
      let n = 0;
      for (const copy of copies)
        for (const fire of this.fires) {
          base.set([fire.x, fire.y, fire.z + copy * LOOP.length], n * 3);
          look.set([fire.size, fire.seed, fire.thrown ? 0 : 1, copy], n * 4);
          n++;
        }
      this.now = new THREE.InstancedBufferAttribute(new Float32Array(many * 2), 2);
      this.now.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('aBase', new THREE.InstancedBufferAttribute(base, 3));
      geometry.setAttribute('aLook', new THREE.InstancedBufferAttribute(look, 4));
      geometry.setAttribute('aNow', this.now);
      geometry.instanceCount = many;
      const cards = new THREE.Mesh(
        geometry,
        new THREE.ShaderMaterial({
          vertexShader: fireVertex,
          fragmentShader: fireFragment,
          uniforms: { uPhase: this.shared.uPhase, uSees: this.shared.uSees },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.CustomBlending,
          blendEquation: THREE.AddEquation,
          blendSrc: THREE.OneFactor,
          blendDst: THREE.OneMinusSrcAlphaFactor,
          blendSrcAlpha: THREE.OneFactor,
          blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
        }),
      );
      cards.frustumCulled = false;
      cards.renderOrder = 2;
      this.scene.add(cards);
    }
    this.built = {
      solids: (works.boxes.length + works.posts.length + works.spires.length + works.balls.length) * copies.length,
      lamps: (works.lamps.length / 7) * copies.length,
      fires: this.fires.length * copies.length,
    };
  }

  /** The picture of everything round the eye. */
  get texture(): THREE.CubeTexture {
    return this.target.texture;
  }

  /**
   * Put the flight where it is at this time (seconds, from any beginning), and draw what is round the eye
   * then. behind: how long the eye has been held still in all, while everything else went on (seconds).
   */
  update(renderer: THREE.WebGLRenderer, time: number, behind = 0): void {
    const within = (t: number) => ((t % this.seconds) + this.seconds) % this.seconds;
    const turn = within(time);
    this.phase = turn / this.seconds;
    this.along = (within(time - behind) / this.seconds) * LOOP.length;
    const eye = this.shared.uEye.value.set(0, this.height, this.along);
    this.shared.uPhase.value = this.phase;

    // every fire, as it is at this moment of the turn
    const each = this.fires.length;
    let glow = 0,
      side = 0,
      tall = 0;
    this.fires.forEach((fire, i) => {
      let through = 0,
        burn = 1;
      if (fire.thrown) {
        const age = (((turn - fire.first) % fire.every) + fire.every) % fire.every;
        through = Math.min(age / fire.lasts, 1);
        // (up in a quarter of a second, and dying away over the last part of it)
        const up = Math.min(age / 0.25, 1);
        const down = 1 - Math.min(Math.max((through - 0.55) / 0.45, 0), 1);
        burn = through < 1 ? up * down * down : 0;
        // Whether it is thrown up at all is settled as its time comes, for each place the stack stands
        // along the way: only if it is near enough to the eye then. (And at the very first, for one
        // already burning.)
        const begins = age < (this.lastAge[i] ?? 0) || (this.lastAge[i] ?? -1) < 0;
        this.lastAge[i] = age;
        for (let copy = 0; copy < CITY.copies.length; copy++) {
          const k = copy * each + i;
          if (begins) {
            const ahead = fire.z + (CITY.copies[copy] ?? 0) * LOOP.length - this.along;
            this.shown[k] = Math.hypot(fire.x, ahead) <= this.sees ? 1 : 0;
          }
          const on = this.shown[k] === 1;
          this.now.setXY(k, on ? through : 1, on ? burn : 0);
        }
        // (how near it is to the eye, by the shorter way round; and whether, there, it is burning)
        const ahead = ((((fire.z - this.along) % LOOP.length) + LOOP.length * 1.5) % LOOP.length) - LOOP.length / 2;
        const nearest = CITY.copies.indexOf(
          Math.round((this.along + ahead - fire.z) / LOOP.length) as (typeof CITY.copies)[number],
        );
        const burning = nearest >= 0 && this.shown[nearest * each + i] === 1 ? burn : 0;
        const lit = this.shared.uFires.value[tall++];
        lit?.set(fire.x, fire.y + 1.2 * fire.size, fire.z, burning);
        const near = burning * Math.exp(-Math.hypot(fire.x, ahead) / 5);
        glow += near;
        side += near * Math.sign(fire.x);
      } else for (let copy = 0; copy < CITY.copies.length; copy++) this.now.setXY(copy * each + i, through, burn);
    });
    this.now.needsUpdate = true;
    this.glow = glow;
    this.glowSide = glow > 1e-4 ? side / glow : 0;

    this.backdrop.position.copy(eye);
    this.camera.position.copy(eye);
    const previous = renderer.getRenderTarget();
    this.camera.update(renderer, this.scene);
    renderer.setRenderTarget(previous);
  }
}

/**
 * The city by itself, as a camera flying with the eye would have it: for building it, with no eye to
 * wait for. yaw and pitch turn the camera (radians: to the right, and up); wide is half its field of
 * view up and down, as a tangent.
 */
export class CityViewer {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  readonly material: THREE.ShaderMaterial;

  constructor(city: THREE.CubeTexture) {
    this.material = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tCity: { value: city },
        uAspect: { value: 1 },
        uTurned: { value: new THREE.Vector2() },
        uWide: { value: 0.6 },
        uExposure: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`,
      fragmentShader: /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform samplerCube tCity;
uniform float uAspect;
uniform vec2 uTurned;
uniform float uWide;
uniform float uExposure;
void main() {
  vec2 p = (vUv * 2.0 - 1.0) * vec2(uAspect, 1.0) * uWide;
  // (flying toward +z with +y up, the right hand is toward -x)
  vec3 d = normalize(vec3(-p.x, p.y, 1.0));
  float sp = sin(uTurned.y), cp = cos(uTurned.y), sy = sin(uTurned.x), cy = cos(uTurned.x);
  d = vec3(d.x, d.y * cp + d.z * sp, d.z * cp - d.y * sp);
  d = vec3(d.x * cy - d.z * sy, d.y, d.z * cy + d.x * sy);
  vec3 col = textureLod(tCity, d, 0.0).rgb;
  col = 1.0 - exp(-col * uExposure);
  gl_FragColor = vec4(pow(col, vec3(1.0 / 2.2)), 1.0);
}`,
    });
    this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material));
  }

  render(renderer: THREE.WebGLRenderer, aspect: number, yaw: number, pitch: number, wide: number): void {
    const u = this.material.uniforms;
    u.uAspect.value = aspect;
    (u.uTurned.value as THREE.Vector2).set(yaw, pitch);
    u.uWide.value = wide;
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
  }
}
