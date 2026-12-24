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
  blocks: 3400,
  towers: 640,
  /** And how many knots of plain chimneys stand about the near part of it, and how many great blue lamps. */
  knots: 56,
  glares: 60,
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
  /** Not a fire at all, but the glare in the thick air behind a tall stack, that it stands out against. */
  glare?: boolean;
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

  /** A great blue-white lamp, of the kind that has a glare round it in thick air. (Told from the rest by its number.) */
  glare(x: number, y: number, z: number): void {
    this.lamps.push(x, y, z, 0.5 * 4, 0.72 * 4, 1.0 * 4, 1000 + this.random() * 100);
  }

  /** A chimney: a plain stack that throws up no fire, on a foot, with a red or an orange lamp at its head. */
  chimney(x: number, z: number, tall: number, thick: number): void {
    this.box(x, 0, z, 3 * thick, 0.03, 3 * thick, this.random() * Math.PI);
    this.post(x, 0.03, z, thick, tall * 0.55, true);
    this.post(x, 0.03 + tall * 0.55, z, thick * 0.72, tall * 0.45 - 0.03);
    this.post(x, tall * 0.55 + 0.02, z, thick * 0.72 + 0.02, 0.012);
    this.post(x, tall - 0.02, z, thick * 0.95, 0.02);
    this.lamp(x, tall + 0.015, z, this.random() < 0.6 ? RED : SODIUM, 2.6);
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
  // It is built as a spire is built: in stages, each narrower than the one under it, with ribs up its
  // faces, a gallery at the head of each stage and a ring of pinnacles standing on the gallery; piers
  // stand off from its foot and lean buttresses in against it; and round the burner at its head is a
  // crown of spikes. Nothing about it is for show: it is what a very tall thin thing has to be to stand.
  const foot = w.between(0.085, 0.115);
  w.box(x0, 0, z0, 3.6 * foot, 0.035, 3.6 * foot, 0);
  w.box(x0, 0, z0, 3.6 * foot, 0.035, 3.6 * foot, Math.PI / 4);
  w.box(x0, 0.035, z0, 2.8 * foot, 0.03, 2.8 * foot, Math.PI / 8);
  const lifts = 4;
  const stages = [0.34, 0.27, 0.22, 0.17];
  const faces = 8,
    turned = round();
  let thick = foot,
    y = 0.065;
  for (let i = 0; i < lifts; i++) {
    const lift = (tall - 0.065 - 0.06) * (stages[i] ?? 0.25);
    const above = thick * 0.72;
    w.post(x0, y, z0, thick, lift, true);
    // (ribs up its faces, standing a little proud of it)
    for (let k = 0; k < faces; k++) {
      const a = turned + (k * Math.PI * 2) / faces;
      w.pipe(
        v(x0 + Math.cos(a) * thick * 1.04, y, z0 + Math.sin(a) * thick * 1.04),
        v(x0 + Math.cos(a) * above * 1.06, y + lift, z0 + Math.sin(a) * above * 1.06),
        0.0055 + 0.03 * thick,
      );
    }
    // (a gallery at its head, and on the gallery a ring of pinnacles, each with a knob at its point)
    const gallery = above + 0.03 + 0.25 * thick;
    w.post(x0, y + lift - 0.012, z0, gallery, 0.014);
    w.post(x0, y + lift - 0.03, z0, above + 0.012, 0.02, true);
    const spikes = i < 2 ? 8 : 6;
    for (let k = 0; k < spikes; k++) {
      const a = turned + ((k + 0.5) * Math.PI * 2) / spikes;
      const px = x0 + Math.cos(a) * gallery * 0.92,
        pz = z0 + Math.sin(a) * gallery * 0.92;
      const high = lift * (i === lifts - 1 ? 0.3 : 0.2) + 0.03;
      w.post(px, y + lift, pz, 0.006 + 0.07 * thick, high, true);
      w.ball(px, y + lift + high, pz, 0.006 + 0.03 * thick);
      if (k % 2 === 0)
        w.lamp(px, y + lift + high + 0.012, pz, i === lifts - 1 ? RED : SODIUM, i === lifts - 1 ? 2.2 : 1.0);
    }
    y += lift;
    thick = above;
  }
  // (the burner: a cup at its head, and a crown of spikes leaning out round it)
  w.post(x0, tall - 0.06, z0, thick * 1.5, 0.06);
  for (let k = 0; k < 6; k++) {
    const a = turned + (k * Math.PI * 2) / 6;
    w.pipe(
      v(x0 + Math.cos(a) * thick * 1.4, tall - 0.05, z0 + Math.sin(a) * thick * 1.4),
      v(x0 + Math.cos(a) * thick * 2.6, tall + 0.03, z0 + Math.sin(a) * thick * 2.6),
      0.004,
    );
  }
  // piers standing off from its foot, each with a pinnacle of its own, and a buttress leaning in from each:
  // an arc of it up to the first gallery, and a lesser one over that to the second
  for (let k = 0; k < 6; k++) {
    const a = turned + ((k + 0.5) * Math.PI * 2) / 6;
    const c = Math.cos(a),
      s = Math.sin(a);
    const out = foot * 3.4,
      pier = tall * 0.2;
    w.box(x0 + c * out, 0, z0 + s * out, 0.03, pier, 0.03, -a);
    w.post(x0 + c * out, pier, z0 + s * out, 0.014, pier * 0.45, true);
    w.ball(x0 + c * out, pier * 1.45, z0 + s * out, 0.009);
    const reach = (from: number, fromY: number, to: number, toY: number) => {
      let was: THREE.Vector3 | undefined;
      for (let j = 0; j <= 5; j++) {
        const t = j / 5;
        // (it rises fast at first and then leans in level: half a pointed arch)
        const at = v(
          x0 + c * (from + (to - from) * t * t),
          fromY + (toY - fromY) * Math.sin((t * Math.PI) / 2),
          z0 + s * (from + (to - from) * t * t),
        );
        if (was) w.pipe(was, at, 0.0065);
        was = at;
      }
    };
    reach(out, pier * 0.95, foot * 0.8, tall * 0.33);
    reach(out, pier * 0.6, foot * 0.62, tall * 0.56);
  }
  const lasts = w.between(CITY.lasts[0], CITY.lasts[1]);
  // (only a works that is built in full has the glare behind its stack: those are the near ones)
  if (share >= 1)
    w.fires.push({
      x: x0,
      y: 0,
      z: z0,
      size: tall * 0.5,
      seed: 0,
      thrown: false,
      glare: true,
      every: 1,
      first: 0,
      lasts: 1,
    });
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

  // ---- chimneys: plain stacks crowded about the tall one, of all heights under it, that throw up nothing ----
  for (let i = 0, many = some(7 + Math.floor(w.random() * 6)); i < many; i++) {
    const at = somewhere(0.2, 1.0);
    w.chimney(at.x, at.z, tall * w.between(0.4, 0.95), w.between(0.018, 0.04));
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
    const thrown = w.fires.slice(before).find((fire) => fire.thrown);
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
    const thrown = w.fires.slice(before).find((fire) => fire.thrown);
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
  // chimneys, in knots of a few, all over the near part of the city: none of them throws up a fire
  for (let i = 0; i < CITY.knots; i++) {
    const x = (w.random() < 0.5 ? 1 : -1) * w.between(0.9, 18);
    const z = w.random() * LOOP.length;
    if (inAYard(x, z, 1.7)) continue;
    for (let k = 0, many = 2 + Math.floor(w.random() * 4); k < many; k++)
      w.chimney(x + w.between(-0.28, 0.28), z + w.between(-0.28, 0.28), w.between(0.5, 1.7), w.between(0.02, 0.045));
  }
  // and the great blue-white lamps, a few of them, each with its glare
  for (let i = 0; i < CITY.glares; i++)
    w.glare((w.random() < 0.5 ? 1 : -1) * w.between(0.6, 34), w.between(0.06, 0.5), w.random() * LOOP.length);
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
      w.anyLamp(x + Math.cos(a) * wide * 0.8, w.between(0.03, first), z + Math.sin(a) * wide * 0.8, 0.8);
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
// One plot's lamp: whether it has one (1 or 0), where it stands, and three numbers of its own. The ground asks,
// which shows it; and so does whatever is built beside it, which some of them light.
float lampOf(vec2 id, float plot, float salt, out vec2 lamp, out vec3 own) {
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
  // (a street's lamps stand in a line down it, near enough: not ruled)
  vec2 stands = 0.25 + 0.5 * vec2(r2, r3);
  if (along) stands.x = 0.5 + 0.2 * (r2 - 0.5);
  if (across) stands.y = 0.5 + 0.2 * (r3 - 0.5);
  lamp = (id + stands) * plot;
  own = vec3(r1, r2, r3);
  return step(1.0 - (district * (0.03 + 0.8 * kept) + 0.07 * kept), r1);
}
// Its colour. (For the flier, the cold lamps are the near ones: blue and white close at hand, and further off
// more and more of them the orange of sodium, until far away there is hardly anything else.)
vec3 lampColour(vec3 own, float far, float flier) {
  float cold = mix(0.22, mix(0.62, 0.04, smoothstep(4.0, 48.0, far)), flier);
  return own.z < 0.88 - cold ? vec3(1.0, 0.48, 0.13) : own.z < 0.88 ? (own.y < 0.55 ? vec3(0.68, 0.84, 1.0) : vec3(0.93, 0.96, 1.0)) : own.y < 0.5 ? vec3(1.0, 0.18, 0.1) : vec3(0.3, 0.95, 0.85);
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
uniform float uFlier;          // 0 the picture is for the eye to have laid over it .. 1 it is the flier's own view
uniform vec3 uBolt;            // lightning: which way round it is, how bright at this instant, and a number of its own
uniform float uPlain;          // 1: every light is out and the day is let in, for looking at what is built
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
  vec2 lamp;
  vec3 own;
  float lit = lampOf(id, plot, salt, lamp, own);
  float r1 = own.x, r2 = own.y, r3 = own.z;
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
  vec3 col = lampColour(own, far, uFlier);
  // (each twinkles a whole number of times in a turn, so that it is where it was when the turn comes round)
  float twinkle = 0.75 + 0.25 * sin(2.0 * PI * uPhase * floor(20.0 + 60.0 * r2) + 40.0 * r1);
  // (too far off to be told one from the next, a fineness is let go: what is left of it is the glow)
  float reaches = mix(1.0, 4.5, uFlier);
  float told = smoothstep(26.0 * reaches * sqrt(plot), 13.0 * reaches * sqrt(plot), far);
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

// How far to one side a stroke of lightning is at this height: it is never straight.
float crook(float high, float own) {
  return 0.006 * sin(high * 260.0 + own * 7.0) + 0.003 * sin(high * 610.0 + own * 3.0) + 0.009 * sin(high * 95.0 + own);
}

// The lamps that are too far off to be told apart as lamps on streets: toward the horizon they crowd into
// broken lines of light, orange nearly all of them. (They are not stood on the ground one by one, as the
// near ones are: they are scattered by the way they are looked at, which at that distance comes to the same.)
vec3 farLamps(vec3 d, float ground) {
  vec2 g = vec2(atan(d.x, d.z) * 520.0, log(ground) * 46.0);
  vec2 id = floor(g);
  float r1 = hash2(id + 3.1), r2 = hash2(id + 9.7);
  vec2 off = fract(g) - 0.5 - 0.5 * (vec2(r2, hash2(id + 5.3)) - 0.5);
  float spot = smoothstep(0.34, 0.05, length(off));
  vec3 col = r2 < 0.86 ? vec3(1.0, 0.48, 0.13) : vec3(0.9, 0.95, 1.0);
  return col * step(0.88, r1) * spot * (0.4 + r2);
}

vec3 sky(vec3 d) {
  float up = max(d.y, 0.0);
  vec3 c = mix(vec3(0.003, 0.0018, 0.0012), vec3(0.0008, 0.0009, 0.0014), smoothstep(0.0, 0.4, up));
  // (the glow of all of it, along the horizon)
  c += vec3(0.006, 0.003, 0.0015) * exp(-up / 0.04);
  // low cloud, lit from beneath
  float cloud = fbm(d.xz / (0.22 + up) * 1.2);
  c += vec3(0.004, 0.002, 0.001) * smoothstep(0.45, 0.85, cloud) * smoothstep(0.02, 0.3, up);
  // The flier's sky: along the horizon the last of a day long over, a very dark orange red; and over that
  // it goes down into a green so dark it is all but black. A few small clouds low in it, as if painted there.
  vec3 f = mix(vec3(0.034, 0.0072, 0.0017), vec3(0.0014, 0.004, 0.0027), smoothstep(0.0, 0.03, up));
  f = mix(f, vec3(0.00012, 0.0003, 0.00024), smoothstep(0.07, 0.36, up));
  // Lightning, far off and low: a forked stroke out of the dark a little way up the sky, down to the
  // horizon, blue, with a glow round every branch of it and the sky about its head lit for the instant.
  {
    float beside = atan(d.x, d.z) - uBolt.x;
    const float HEAD = 0.062;
    float nearest = up < HEAD ? abs(beside - crook(up, uBolt.z)) : 1.0;
    float lesser = 1.0;
    for (int i = 0; i < 3; i++) {
      float n = float(i);
      float from = HEAD * (0.74 - 0.21 * n);                                   // where this branch leaves the stroke
      float goes = (mod(n, 2.0) < 0.5 ? 1.0 : -1.0) * (0.7 + 0.5 * hash1(uBolt.z + n));   // and which way it leans as it falls
      float long_ = HEAD * (0.3 + 0.16 * hash1(uBolt.z * 3.0 + n));
      if (up < from && up > from - long_) {
        float at = crook(from, uBolt.z) + goes * (from - up) + 0.0022 * sin(up * 880.0 + 5.0 * n + uBolt.z);
        lesser = min(lesser, abs(beside - at));
      }
    }
    float stroke = smoothstep(0.0011, 0.0002, nearest) + 0.6 * smoothstep(0.0008, 0.0002, lesser);
    float glow = 0.4 * exp(-nearest / 0.005) + 0.22 * exp(-lesser / 0.004) + 0.09 * exp(-min(nearest, lesser) / 0.028);
    f += vec3(0.42, 0.6, 1.5) * uBolt.y * (2.6 * stroke + glow) * smoothstep(HEAD, 0.8 * HEAD, up);
    f += vec3(0.018, 0.035, 0.1) * uBolt.y * exp(-beside * beside / 0.035) * exp(-abs(up - HEAD) / 0.09);
  }
  // (the clouds: half a dozen of them, each a long low black smear lying across the last of the light)
  float round_ = atan(d.x, d.z);
  for (int i = 0; i < 7; i++) {
    float n = float(i);
    vec2 at = vec2(-1.3 + 2.6 * hash1(n * 7.3 + 1.0), 0.006 + 0.04 * hash1(n * 3.1 + 2.0));
    vec2 wide = vec2(0.07 + 0.13 * hash1(n * 5.7 + 3.0), 0.003 + 0.006 * hash1(n * 9.1 + 4.0));
    vec2 off = (vec2(round_, up) - at) / wide;
    off.y += 0.35 * sin(off.x * 2.3 + n);
    f *= 1.0 - 0.8 * smoothstep(0.25, 0.75, exp(-dot(off, off)));
  }
  // (and the far city itself, standing against it: a low black line the whole way round)
  // (and over the middle of the picture, lower than those, a few clouds of a red so dark it is all but black:
  // the last light is on their under sides and on nothing else of them)
  for (int i = 0; i < 4; i++) {
    float n = float(i);
    vec2 at = vec2(-0.34 + 0.68 * hash1(n * 4.7 + 21.0), 0.011 + 0.014 * hash1(n * 6.3 + 22.0));
    vec2 wide = vec2(0.1 + 0.12 * hash1(n * 2.9 + 23.0), 0.0028 + 0.003 * hash1(n * 8.1 + 24.0));
    vec2 off = (vec2(round_, up) - at) / wide;
    off.y += 0.3 * sin(off.x * 2.7 + n);
    f = mix(f, vec3(0.0085, 0.0011, 0.0005), 0.9 * smoothstep(0.2, 0.7, exp(-dot(off, off))));
  }
  // (and hills, far off: low and long, black against it, with the smog of the city lying in front of them)
  float round2 = atan(d.x, d.z);
  float hills = 0.006 + 0.0045 * sin(round2 * 5.0 + 1.0) + 0.003 * sin(round2 * 11.0 + 4.0) + 0.0012 * sin(round2 * 37.0);
  f *= smoothstep(hills, hills + 0.0016, up);
  f = mix(f, vec3(0.0075, 0.0038, 0.0026), 0.85 * exp(-up / 0.0035));
  return mix(c, f, uFlier);
}

void main() {
  vec3 d = normalize(vDir);
  if (uPlain > 0.5) {
    gl_FragColor = vec4(d.y < 0.0 ? vec3(0.1, 0.1, 0.11) : mix(vec3(0.42, 0.45, 0.5), vec3(0.2, 0.26, 0.36), smoothstep(0.0, 0.5, d.y)), 1.0);
    return;
  }
  vec3 col;
  if (d.y < -1e-3) {
    lookWay = d;
    float ground = uEye.y / -d.y;
    vec2 at = d.xz * ground + uEye.xz;
    col = vec3(0.0006, 0.0007, 0.001);
    col += 2.2 * lamps(at, ground, 0.25, 0.0);
    col += 3.0 * lamps(at, ground, 0.75, 3.7);
    col += 4.2 * lamps(at, ground, 2.0, 11.1);
    col += 5.5 * lamps(at, ground, 6.0, 29.3);
    // (and what is too far to be lamps: a glow, brighter over the lit districts)
    float lit = smoothstep(0.3, 0.7, noiseAgain(at / 8.0 + vec2(3.0, 0.0), LOOP_LONG / 8.0));
    col += vec3(0.5, 0.26, 0.09) * (0.25 + 0.75 * lit) * smoothstep(5.0, 60.0, ground) * 0.03;
    // every fire lights the ground about its stack: a very little (lit up, the ground shows as the flat thing it is)
    for (int i = 0; i < FIRES; i++) {
      vec2 off = vec2(at.x - uFires[i].x, alongFrom(at.y, uFires[i].z));
      col += vec3(1.0, 0.42, 0.12) * uFires[i].w * 0.012 * exp(-dot(off, off) / 2.2);
    }
    // the haze, which is black, takes all of it with distance: long before the horizon, where the lamps
    // would be crowded together into a band of light, there is nothing left of them
    // (For the flier there is no such haze: the lamps go on to the horizon, in a thin glare that thickens
    // with distance, and only at the last are lost in the colour of the sky there.)
    // (Where the city is built, its blocks stand in front of the lamps beyond them, more and more with
    // distance. Past what is built, to either side and far ahead, the same is reckoned: or the built part
    // would show as a darker patch with edges.)
    float bare = max(smoothstep(22.0, 44.0, abs(at.x)), smoothstep(120.0, 150.0, at.y - uEye.z));
    col *= 1.0 - uFlier * bare * 0.62 * smoothstep(12.0, 90.0, ground);
    col += uFlier * vec3(0.016, 0.0055, 0.0022) * smoothstep(8.0, 120.0, ground);
    col += uFlier * 1.5 * farLamps(d, ground) * smoothstep(110.0, 260.0, ground);
    col = mix(col, sky(vec3(d.x, 0.0, d.z)), mix(smoothstep(11.0, 55.0, ground), 0.0, uFlier));
    col = mix(col, vec3(0.0075, 0.0038, 0.0026), uFlier * smoothstep(170.0, 900.0, ground));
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
uniform float uThrows;
uniform float uFlier;
uniform float uPlain;
uniform float uLampLight;      // how brightly the city's lamps light what is built beside them
uniform vec4 uFires[FIRES];
${shared}
void main() {
  vec3 n = normalize(vFaces);
  // What it is made of. Nothing in a city is one flat colour: roofs are laid in sheets with seams between
  // them, walls are built in storeys and bays, some panels are new and some filthy, and some will take a
  // shine where others will not. (All of it is found from where a point is, so it needs no picture.)
  bool roof = abs(n.y) > 0.6;
  vec2 laid = roof ? vAt.xz * 24.0 : vec2(dot(vAt.xz, vec2(-n.z, n.x)) * 26.0, vAt.y * 38.0);
  vec2 panel = floor(laid);
  float seam = smoothstep(0.4, 0.5, max(abs(fract(laid.x) - 0.5), abs(fract(laid.y) - 0.5)));
  float made = (0.72 + 0.5 * hash2(panel + (roof ? 0.0 : 31.0))) * (1.0 - 0.55 * seam) * (0.8 + 0.4 * noiseAgain(laid * 0.23, 4096.0));
  float shines = hash2(panel + 57.0);
  if (uPlain > 0.5) {
    // (plain daylight from over one shoulder, and the sky's own: nothing else)
    float day = 0.22 + 0.5 * max(dot(n, normalize(vec3(-0.4, 0.8, -0.45))), 0.0) + 0.2 * max(n.y, 0.0) + 0.08 * abs(n.x);
    gl_FragColor = vec4(vec3(0.5, 0.49, 0.47) * day * made * mix(1.0, 0.5, smoothstep(0.0, 120.0, length(vAt - uEye))), 1.0);
    return;
  }
  // what the sky sheds on it, and what comes up off the city: more of that low down, among the lamps
  vec3 col = vec3(0.0006, 0.0007, 0.001) * (0.35 + 0.65 * max(n.y, 0.0));
  col += vec3(0.0012, 0.0007, 0.0003) * (0.15 + 0.7 * max(-n.y, 0.0) + 0.85 * (1.0 - abs(n.y))) * exp(-vAt.y * 2.2);
  // (a fire lights what stands up, not the flat of the yard under it)
  float stands = 1.0 - 0.92 * max(n.y, 0.0) * (1.0 - smoothstep(0.01, 0.07, vAt.y));
  // (nor anything so far off that its stack's fire is not thrown up at all)
  stands *= 1.0 - smoothstep(uThrows, uThrows + 6.0, length(vAt - uEye));
  for (int i = 0; i < FIRES; i++) {
    vec3 to = vec3(uFires[i].x - vAt.x, uFires[i].y - vAt.y, -alongFrom(vAt.z, uFires[i].z));
    float far2 = dot(to, to);
    float turned = dot(n, to) * inversesqrt(max(far2, 1e-4));
    col += made * vec3(1.0, 0.45, 0.14) * uFires[i].w * (0.2 + 0.8 * max(turned, 0.0)) * (0.08 + 0.55 * max(n.y, 0.0) * smoothstep(0.02, 0.1, vAt.y)) * stands / (1.0 + 1.3 * far2);
    // (and the panels that take a shine throw the fire back: a glint, where the angle is right)
    vec3 half_ = normalize(to * inversesqrt(max(far2, 1e-4)) + normalize(uEye - vAt));
    col += vec3(1.0, 0.6, 0.3) * uFires[i].w * shines * shines * pow(max(dot(n, half_), 0.0), mix(10.0, 70.0, shines)) * 0.5 * stands * (1.0 - 0.7 * seam) / (1.0 + 0.6 * far2);
  }
  // the air between: far off, a thing is not black but the colour of the haze, and darker than what is lit behind it
  float far = length(vAt - uEye);
  col = mix(col, vec3(0.0008, 0.0006, 0.0005), max(1.0 - exp(-far * HAZE * 1.6), smoothstep(14.0, 60.0, far)));
  // Some of the city's lamps are lamps indeed, and light what stands beside them: a little way up a tower's
  // side, the wall of a block, the foot of a stack. Not all of them: about half, and those only close to.
  for (int level = 0; level < 2; level++) {
    float plot = level == 0 ? 0.75 : 2.0, salt = level == 0 ? 3.7 : 11.1;
    vec2 first = floor(vAt.xz / plot - 0.5);
    for (int k = 0; k < 4; k++) {
      vec2 id = first + vec2(float(k / 2), float(k - 2 * (k / 2)));
      vec2 lamp;
      vec3 own;
      if (lampOf(id, plot, salt, lamp, own) < 0.5 || fract(own.x * 71.3 + own.y * 13.7) > 0.55) continue;
      vec3 to = vec3(lamp.x - vAt.x, 0.07 - vAt.y, lamp.y - vAt.z);
      float off2 = dot(to, to);
      float reach = 0.55 * sqrt(plot);
      float turned = dot(n, to) * inversesqrt(max(off2, 1e-4));
      col += made * lampColour(own, far, uFlier) * uLampLight * smoothstep(0.1, 0.32, vAt.y) * (0.3 + 0.7 * max(turned, 0.0)) * (1.0 - smoothstep(0.5 * reach, reach, sqrt(off2))) / (1.0 + 26.0 * off2 / plot);
    }
  }
  // (For the flier the thin glare of the far lamps is in the air in front of what is built as well as behind
  // it: without it every far block stands out black against the glare on the ground.)
  col += uFlier * vec3(0.016, 0.0055, 0.0022) * smoothstep(8.0, 120.0, far);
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
uniform float uFlier;
uniform float uPlain;
varying float vGlare;
varying vec3 vTint;
${shared}
void main() {
  vec4 seen = viewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * seen;
  float far = length(seen.xyz);
  // (not all of a size: most ordinary, some small, the odd one a great lamp)
  float chance = hash1(aSeed + 5.0);
  float great = 0.65 + 0.7 * chance + 1.3 * pow(chance, 7.0);
  // (a few are great blue-white lamps with a glare round them, that carries a long way in the thick air)
  vGlare = step(999.5, aSeed);
  float across = uBig * great * mix(1.0, 9.0, vGlare) * 0.026 * uDots / max(far, 1e-3);
  float drawn = clamp(across, 1.7, mix(48.0, 160.0, vGlare));
  gl_PointSize = drawn;
  float twinkle = 0.78 + 0.22 * sin(2.0 * PI * uPhase * floor(15.0 + 50.0 * hash1(aSeed)) + aSeed);
  // (drawn bigger than it is, it is drawn fainter by as much)
  vTint = (1.0 - uPlain) * aTint * 3.2 * twinkle * exp(-far * HAZE * 1.2) * (1.0 - mix(smoothstep(18.0, 58.0, far), smoothstep(70.0, 240.0, far), uFlier)) * min(1.0, (across * across) / (drawn * drawn) * 3.0);
}
`;
const lampFragment = /* glsl */ `
precision highp float;
varying vec3 vTint;
varying float vGlare;
void main() {
  float out_ = length(gl_PointCoord - 0.5) * 2.0;
  // (a lamp: bright nearly to its edge. A glare: a small bright heart, and a long soft fall away from it.)
  float lamp = smoothstep(1.0, 0.15, out_);
  float glare = 0.9 * smoothstep(0.16, 0.03, out_) + 0.16 * pow(max(1.0 - out_, 0.0), 3.0);
  gl_FragColor = vec4(vTint * mix(lamp, glare, vGlare), 1.0);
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
// (a fire's own numbers are the same all over its card: handed on as they are, not smoothed across it.
// Smoothed, they come out a hair different at every dot, and a hash makes a great deal of a hair.)
flat varying vec4 vLook;
flat varying vec2 vNow;
flat varying vec3 vToward;
flat varying float vDots;
varying float vClear;
uniform float uSees;
uniform float uDots;
${shared}
// the wind: it carries the top of every fire the same way, whichever side it is seen from
const vec3 WIND = vec3(0.26, 0.0, -0.12);
void main() {
  vec2 f = vec2(position.x * 8.0, position.y * 7.2 + 3.0);
  vec3 toEye = cameraPosition - aBase;
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toEye));
  // (the wind takes a fire's top, not the glare in the air behind a stack; and that glare is behind it)
  float fire = step(aLook.z, 1.5);
  vec3 at = aBase + (right * f.x + vec3(0.0, 1.0, 0.0) * f.y + fire * (aLook.z < 0.5 ? 0.0 : 0.1 + 0.9 * hash1(aLook.y * 0.37)) * WIND * max(f.y, 0.0)) * aLook.x - (1.0 - fire) * 0.9 * normalize(toEye);
  vF = f;
  vLook = aLook;
  vNow = aNow;
  // (which way the burner lies from the eye, and how many dots of the picture one of the fire's own sizes covers)
  vToward = -normalize(toEye);
  vDots = uDots * aLook.x / max(length(toEye), 0.01);
  vClear = exp(-length(toEye) * HAZE * 0.7) * (1.0 - 0.8 * smoothstep(22.0, 75.0, length(toEye)));
  // (the flames that are always there are small things, and not seen from far off)
  if (aLook.z > 0.5) vClear *= 1.0 - smoothstep(uSees, uSees + 8.0, length(toEye));
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  // (one that is not burning is not drawn)
  if (aLook.z < 0.5 && aNow.x >= 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;
/**
 * A way of drawing the fire a tall stack throws up. The rest of the fire's shader is the same whichever is
 * used: this is the part that says what the fire looks like at a place on its card.
 *
 * glsl must define `vec4 thrown(vec2 at, float seed, float through, float burn)`: at is the place on the card,
 * across (x, nought on the stack's axis) and up (y, nought at the burner), in the fire's own sizes, the card
 * running from -4 to 4 across and from -0.6 to 6.6 up; seed is the fire's own number, the same all over its card;
 * through is how far through its life it is (0 just lit .. 1 gone); burn is how hard the burner is burning
 * (0..1). It gives back the light it sends (rgb, already multiplied by how much there is of it) and how much it
 * hides of what is behind it (a). It may use anything declared above it in the fire's shader (uPhase, uFlier,
 * hash1, hash2, noiseAgain, pn, fbm, glowOf, n3, billows, fbm3; and two things that are the same all over the
 * card: vToward, the way the burner lies from the eye in the world, and vDots, how many dots of the picture
 * one of the fire's own sizes covers) and may declare uniforms of its own, whose values it hands over in
 * `uniforms`. The cards are drawn the farthest first.
 */
export interface FlareKind {
  glsl: string;
  uniforms?: Record<string, THREE.IUniform>;
  /**
   * True if thrown() sees to its own smoke. Otherwise the fire's shader adds a little brown light wherever the
   * fire hides what is behind it (in proportion to a), which is right for the noise and wrong for black soot.
   */
  ownSmoke?: boolean;
}

/** The fire as noise makes it: a column of billowing gas, followed through a step at a time. */
const thrownOfNoise = /* glsl */ `
// A ball of fire thrown up off a stack: it climbs through its burning, swelling and rolling over on
// itself as it goes, drawing a stem of flame up after it; and by the end it is smoke.
//
// It is not painted on its card. The card is a window on to a solid of burning gas, and the line of sight
// is followed through that solid, a step at a time: at each step, how much gas is there (a ball, torn by
// the air, with a stem under it), how hot it is (hottest deep inside, and young), what light it gives, and
// how much it hides of what is behind it. So the nearer rolls of it stand in front of the further, dark at
// their edges where they are cooler and sooty, and the whole has depth as it turns.
vec4 thrown(vec2 at, float seed, float through, float burn) {
  float climbed = 0.45 + 5.4 * through * (1.0 - 0.3 * through);
  float size = 0.34 + 0.95 * pow(through, 0.7);
  // (the wind has some of them: one leans a good deal as it goes up, another hardly at all)
  float leans = 0.3 * (hash1(seed * 1.3) - 0.3);
  vec2 f = vec2(at.x - leans * max(at.y, 0.0) * (0.45 + 0.07 * at.y), at.y);
  float hot = 1.0 - smoothstep(0.38, 0.92, through);
  // (and it is gone before its time is up: it does not go out all at once)
  float last = 1.0 - smoothstep(0.95, 0.995, through);
  // its light in the air round it, while it is hot
  vec2 about = f - vec2(0.0, 0.6 * climbed);
  vec3 air = vec3(1.0, 0.4, 0.12) * 0.07 * burn * exp(-dot(about, about * vec2(1.0, 0.35)) * 1.1);
  air += vec3(1.0, 0.62, 0.28) * 0.12 * hot * exp(-dot(f - vec2(0.0, climbed), f - vec2(0.0, climbed)) / (size * size * 1.5));
  // (and none of that light reaches the edge of the card it is drawn on)
  air *= last * smoothstep(4.0, 2.8, abs(at.x)) * smoothstep(-0.6, 0.1, at.y) * smoothstep(6.6, 5.3, at.y);
  // (nowhere near it: nothing to follow)
  bool byColumn = f.y > -0.15 && f.y < climbed + 1.7 * size && abs(f.x) < 0.35 + 2.3 * size * smoothstep(0.0, 1.0, f.y / max(climbed - size, 0.3));
  if (!byColumn) return vec4(air, 0.0);

  float going = smoothstep(0.76, 0.99, through);
  // It is not one ball but a head with lesser heads under it, each thrown up after the last: a column of
  // them, all the way down to the burner, and all of the one stuff.
  // (And no two are put together alike: in one the heads are stacked askew, one well out to a side of the
  // next; in another a puff is thrown clean off to one hand; each head is its own size.)
  float h1 = hash1(seed * 2.1), h2 = hash1(seed * 3.3), h3 = hash1(seed * 4.7), h4 = hash1(seed * 5.9);
  float hand = h4 < 0.5 ? -1.0 : 1.0;
  vec3 heads[4];
  heads[0] = vec3(0.3 * size * (h1 - 0.5), climbed, size * (0.82 + 0.3 * h2));
  heads[1] = vec3(0.6 * size * (h2 - 0.5) + 0.2 * size * hand, climbed - (0.85 + 0.25 * h3) * size, (0.52 + 0.3 * h1) * size);
  heads[2] = vec3(-0.5 * size * (h3 - 0.5) - 0.18 * size * hand, climbed - (1.55 + 0.4 * h1) * size, (0.36 + 0.24 * h4) * size);
  heads[3] = vec3(hand * (0.75 + 0.35 * h2) * size, climbed - (0.1 + 0.7 * h3) * size, (0.3 + 0.28 * h1) * size * step(0.3, h3));
  // (fewer steps where the picture is only to be laid small over an eye)
  int steps = uFlier > 0.5 ? 40 : 8;
  float deep = 1.5 * size;
  float pace = 2.0 * deep / float(steps);
  float rise = uPhase * 96.0;
  float startAt = hash2(gl_FragCoord.xy * 0.37 + seed);
  vec3 lit = vec3(0.0);
  float clear = 1.0;
  for (int i = 0; i < 40; i++) {
    if (i >= steps || clear < 0.03) break;
    vec3 p = vec3(f.x, f.y, -deep + (float(i) + 0.35 + 0.3 * startAt) * pace);
    // how far inside the nearest head this place is (1 at its middle, nought at its skin)
    float within = -1.0;
    for (int k = 0; k < 4; k++) {
      float round_ = heads[k].z * smoothstep(0.0, 0.5, heads[k].y);
      if (round_ > 0.01) within = max(within, 1.0 - length(vec3(p.x - heads[k].x, (p.y - heads[k].y) * 1.1, p.z)) / round_);
    }
    // (no head of it hangs below the burner it came out of)
    within -= 3.0 * (1.0 - smoothstep(-0.08, 0.12, p.y));
    // (and under the heads, the neck they are thrown up on: narrow at the burner, widening into them)
    float up = clamp(p.y / max(climbed, 0.2), 0.0, 1.0);
    float neck = mix(0.16, 0.42 * size, up * up);
    // (When the burner shuts, the neck is not drawn in to nothing where it stands: its foot leaves the
    // burner and goes up after the heads, and it is torn away with them.)
    float foot = climbed * smoothstep(0.5, 0.95, through);
    within = max(within, 1.0 - length(vec2(p.x, p.z)) / neck - 4.0 * (1.0 - smoothstep(foot - 0.05, foot + 0.35, p.y) * smoothstep(1.0, 0.75, up)));
    vec3 q = vec3(p.x, p.y - climbed, p.z) / size;
    // the round heads of it, large and small, rolling up through it; and the air tearing at it
    float big = billows(q * 3.5 + vec3(seed, -rise * 0.5, seed * 0.7));
    float small = billows(q * 8.6 + vec3(seed * 3.0, -rise * 1.1, 1.0));
    float lumps = 0.68 * big + 0.32 * small;
    float torn = n3(q * 1.4 + vec3(seed * 2.0, -rise * 0.6, 4.0));
    // It does not go out all over at once. It is used up from the foot: the neck first, then the lesser
    // heads, and the great ball at the top of the plume last of all, which is the thickest of it and is
    // still burning when everything under it is gone. And that goes from below as well, so that the very
    // last of the fire is at the plume's top.
    float highUp = clamp(p.y / (climbed + 0.8 * size), 0.0, 1.0);
    float inBall = clamp(1.0 - length(vec3(p.x - heads[0].x, p.y - heads[0].y, p.z)) / heads[0].z, 0.0, 1.0);
    float late = 0.3 * highUp * highUp + 0.1 * inBall;
    float goes = smoothstep(0.5 + late, 0.74 + late, through);
    float burns = 1.0 - smoothstep(0.3 + 0.9 * late, 0.72 + 0.7 * late, through);
    float inside = within + 0.5 * (lumps - 0.42) + 0.55 * (torn - 0.5) + 0.25 * inBall - goes * (2.6 - 1.1 * lumps) * (1.0 - 0.5 * inBall);
    // (While it is on the burner it comes to a point there, no wider than the burner is: it does not sit on
    // the stack like a lid.)
    float lifted = smoothstep(0.0, 0.5, p.y);
    inside -= (1.0 - smoothstep(0.0, 0.25, foot)) * (1.0 - lifted) * max(length(vec2(p.x, p.z)) - mix(0.1, 0.55, lifted), 0.0) * 10.0;
    if (inside <= 0.0) continue;
    // (it has a skin: a little way in, it is as thick as it gets)
    float gas = smoothstep(0.0, 0.2, inside);
    // Its light. The crown of each head is where it burns: pale while it is young. The creases between
    // the heads are cooler gas: dark, and red. And whole patches of it are not burning at all but are
    // soot, black, carried up in it: more of them as it cools. At the last it is all smoke, with the
    // light of what is still burning on it from inside.
    float crown = smoothstep(0.3, 0.72, lumps) * (0.55 + 0.45 * smoothstep(0.2, 0.7, small));
    float soot = smoothstep(0.56 - 0.2 * (1.0 - burns), 0.74, n3(q * 2.1 + vec3(seed * 4.0, -rise * 0.4, 7.0)));
    vec3 young = mix(vec3(0.2, 0.05, 0.012), vec3(1.0, 0.8, 0.46) * 2.5, crown);
    vec3 old = mix(vec3(0.03, 0.018, 0.013), vec3(0.6, 0.15, 0.03), crown * crown);
    vec3 glows = mix(mix(old, young, burns), vec3(0.012, 0.008, 0.006), 0.92 * soot);
    lit += clear * glows * gas * pace * 5.0;
    clear *= exp(-gas * pace * 13.0);
  }
  return vec4((lit + air * clear), 1.0 - clear) * vec4(vec3(last), last);
}

`;

const fireFragmentWith = (thrown: string, ownSmoke: boolean) => /* glsl */ `
#define HOST_SMOKE ${ownSmoke ? '0.0' : '1.0'}
precision highp float;
varying vec2 vF;
// (a fire's own numbers are the same all over its card: handed on as they are, not smoothed across it.
// Smoothed, they come out a hair different at every dot, and a hash makes a great deal of a hair.)
flat varying vec4 vLook;
flat varying vec2 vNow;
flat varying vec3 vToward;
flat varying float vDots;
varying float vClear;
uniform float uPhase;
uniform float uPlain;
uniform float uFlier;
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

// Noise through a solid, the same again every sixteen cells up it.
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float y0 = mod(i.y, 16.0), y1 = mod(i.y + 1.0, 16.0);
  vec2 a = vec2(37.0, 17.0) * i.z, b = vec2(37.0, 17.0) * (i.z + 1.0);
  float near = mix(mix(hash2(vec2(i.x, y0) + a), hash2(vec2(i.x + 1.0, y0) + a), f.x), mix(hash2(vec2(i.x, y1) + a), hash2(vec2(i.x + 1.0, y1) + a), f.x), f.y);
  float far = mix(mix(hash2(vec2(i.x, y0) + b), hash2(vec2(i.x + 1.0, y0) + b), f.x), mix(hash2(vec2(i.x, y1) + b), hash2(vec2(i.x + 1.0, y1) + b), f.x), f.y);
  return mix(near, far, f.z);
}
// How near a place in a solid is to the heart of the cell it is in: 1 at the heart, falling away to the
// walls between one cell and the next. (It is what gives a cloud of burning gas its round heads, packed
// against one another with a crease between each and its neighbours, like a cauliflower's.)
float billows(vec3 p) {
  vec3 i = floor(p - 0.5), f = p - i;
  float nearest = 9.0;
  for (int z = 0; z < 2; z++) for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 cell = i + g;
    vec2 key = vec2(cell.x, mod(cell.y, 16.0)) + vec2(37.0, 17.0) * cell.z;
    vec3 heart = g + vec3(hash2(key), hash2(key + 11.3), hash2(key + 23.7));
    nearest = min(nearest, length(f - heart));
  }
  return 1.0 - clamp(nearest / 0.9, 0.0, 1.0);
}
float fbm3(vec3 p) { return 0.5 * n3(p) + 0.3 * n3(p * 2.0 + vec3(5.0, 3.0, 9.0)) + 0.2 * n3(p * 4.0 + vec3(11.0, 7.0, 2.0)); }

${thrown}
// A flame that is always there: a tongue of it, blown over and torn.
vec4 standing(vec2 f, float seed) {
  // (each in its own time: one flickers faster than the next, and none begins where another does)
  float quick = 16.0 * floor(5.0 + 7.0 * hash1(seed * 1.7));
  float began = 16.0 * hash1(seed * 2.9);
  float sway = 0.4 * (pn(vec2(seed, f.y * 2.0 - uPhase * quick + began)) - 0.5) * f.y;
  float reach = (0.75 + 0.35 * hash1(seed * 4.3)) * (1.0 + 0.3 * pn(vec2(seed + 4.0, uPhase * (quick + 32.0) + began)));
  float wide = 0.2 * (0.45 + 0.55 * smoothstep(0.0, 0.14, f.y)) * max(1.0 - f.y / reach, 0.0);
  float tongue = smoothstep(wide, 0.15 * wide, abs(f.x + sway)) * step(-0.04, f.y) * step(f.y, reach);
  float torn = pn(vec2(f.x * 4.0 + seed, f.y * 2.4 - uPhase * (quick + 64.0) + began));
  float heat = tongue * (0.5 + 1.0 * torn) * (1.15 - 0.6 * f.y / reach);
  vec3 fire = glowOf(heat);
  fire += vec3(1.0, 0.4, 0.12) * 0.05 * exp(-dot(f - vec2(0.0, 0.5), f - vec2(0.0, 0.5)) * 1.6);
  return vec4(fire, 0.0);
}

void main() {
  // (a branch, and not a choice between three: so that a card of one kind does not pay for the others)
  vec4 f;
  if (vLook.z < 0.5) f = thrown(vF, vLook.y, vNow.x, vNow.y);
  else if (vLook.z < 1.5) f = standing(vF, vLook.y);
  else f = vec4(vec3(0.03, 0.016, 0.009) * exp(-dot(vF - vec2(0.0, 2.2), (vF - vec2(0.0, 2.2)) * vec2(1.0, 0.55)) / 1.6), 0.0);
  // (what hides is smoke, and has a little light of its own; unless the fire's kind sees to its own smoke)
  vec3 smoke = (vec3(0.035, 0.022, 0.015) + vec3(0.5, 0.2, 0.06) * 0.1 * vNow.y) * (vLook.z < 0.5 ? HOST_SMOKE : 1.0);
  gl_FragColor = vec4((f.rgb + smoke * f.a) * vClear, f.a * vClear) * (1.0 - uPlain);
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
  /** Hold every thrown fire at this moment of its life (0 just lit .. 1 gone), whatever the time: for looking at one. */
  forced: number | undefined;
  /** How many things it is built of, for the curious. */
  readonly built: { solids: number; lamps: number; fires: number };
  private readonly camera: THREE.CubeCamera;
  private readonly backdrop: THREE.Mesh;
  /** How many dots a thing one unit across covers at one unit off, in whatever picture is being drawn: the lamps are sized by it. */
  private readonly dots = { value: 512 };
  private readonly fires: Fire[];
  /** What the fires' cards are drawn with; and whether that is by a kind of flare handed in, and not by the city's own noise. */
  private burning: THREE.ShaderMaterial | undefined;
  flared = false;
  private readonly now: THREE.InstancedBufferAttribute;
  private readonly bases: THREE.InstancedBufferAttribute;
  private readonly looks: THREE.InstancedBufferAttribute;
  /** Every fire's numbers in the order they were laid down, and the order they are drawn in now (farthest first). */
  private readonly laid: { base: Float32Array; look: Float32Array; now: Float32Array; order: number[] };
  private readonly far: Float32Array;
  /** For each fire, in each place it stands: whether the ball it is throwing up now is one that is seen. And how old each fire's was, last time. */
  private readonly shown: Uint8Array;
  private readonly lastAge: Float32Array;
  /** Set when how far a stack may be and still throw is changed: which fires are seen is then settled afresh, all at once. */
  private resettle = false;
  private readonly shared: {
    uPhase: THREE.IUniform<number>;
    uBig: THREE.IUniform<number>;
    uSees: THREE.IUniform<number>;
    uThrows: THREE.IUniform<number>;
    uFlier: THREE.IUniform<number>;
    uBolt: THREE.IUniform<THREE.Vector3>;
    uPlain: THREE.IUniform<number>;
    uLampLight: THREE.IUniform<number>;
    uEye: THREE.IUniform<THREE.Vector3>;
    uFires: THREE.IUniform<THREE.Vector4[]>;
  };

  /**
   * face: how many dots across each face of the picture. seconds: how long a turn takes. big: how big
   * the lamps are drawn, to what they are (laid over an eye the picture is small, and a lamp its true size is lost).
   * height: how high the eye flies (the tall stacks are about 1). sees: how far off a stack can be and
   * still throw up its fire. flare: how those fires are drawn, if not as the noise draws them (see FlareKind).
   */
  constructor(
    face = FACE,
    readonly seconds = LOOP.seconds,
    big = 1,
    readonly height = 1,
    readonly sees: number = CITY.sees,
    flare?: FlareKind,
  ) {
    this.target = new THREE.WebGLCubeRenderTarget(face, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: true,
    });
    this.camera = new THREE.CubeCamera(0.02, 600, this.target);
    this.dots.value = face / 2;
    this.shared = {
      uPhase: { value: 0 },
      uBig: { value: big },
      uSees: { value: sees },
      uThrows: { value: sees },
      uFlier: { value: 0 },
      uBolt: { value: new THREE.Vector3() },
      uPlain: { value: 0 },
      uLampLight: { value: 0.1 },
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
          uniforms: {
            uPhase: this.shared.uPhase,
            uBig: this.shared.uBig,
            uFlier: this.shared.uFlier,
            uPlain: this.shared.uPlain,
            uDots: this.dots,
          },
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
          look.set([fire.size, fire.seed, fire.glare ? 2 : fire.thrown ? 0 : 1, copy], n * 4);
          n++;
        }
      // (The cards are drawn the farthest first, so that a near fire hides a far one and not the other way
      // about. So each fire's numbers are kept as they were laid down, and handed to the card every time in
      // order of distance.)
      this.laid = { base, look, now: new Float32Array(many * 2), order: Array.from({ length: many }, (_, k) => k) };
      this.far = new Float32Array(many);
      this.now = new THREE.InstancedBufferAttribute(new Float32Array(many * 2), 2);
      this.bases = new THREE.InstancedBufferAttribute(new Float32Array(base), 3);
      this.looks = new THREE.InstancedBufferAttribute(new Float32Array(look), 4);
      for (const each of [this.now, this.bases, this.looks]) each.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('aBase', this.bases);
      geometry.setAttribute('aLook', this.looks);
      geometry.setAttribute('aNow', this.now);
      geometry.instanceCount = many;
      this.flared = flare !== undefined;
      this.burning = new THREE.ShaderMaterial({
        vertexShader: fireVertex,
        fragmentShader: fireFragmentWith(flare?.glsl ?? thrownOfNoise, flare?.ownSmoke ?? false),
        uniforms: {
          ...(flare?.uniforms ?? {}),
          uDots: this.dots,
          uPhase: this.shared.uPhase,
          uSees: this.shared.uSees,
          uPlain: this.shared.uPlain,
          uFlier: this.shared.uFlier,
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      });
      const cards = new THREE.Mesh(geometry, this.burning);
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
   * How far off a stack can be and still throw up its fire, as things are now: sees, until it is set otherwise.
   * (The flier's own view looks a long way further than the eye mirrors, and with only the stacks about the
   * eye burning most of what it looks at is dark.) Changing it settles afresh, at once, which of the fires
   * now burning are seen: so it is for changing as one picture is cut to another, not while one is watched.
   */
  get throws(): number {
    return this.shared.uThrows.value;
  }
  set throws(far: number) {
    if (far === this.shared.uThrows.value) return;
    this.shared.uThrows.value = far;
    this.resettle = true;
  }

  /**
   * Goes back to the city's own fires of noise: for when the card will not build the shader of the kind of
   * flare that was handed in. (A fire of noise is better than no fire.)
   */
  ownFires(): void {
    if (!this.burning || !this.flared) return;
    this.flared = false;
    this.burning.fragmentShader = fireFragmentWith(thrownOfNoise, false);
    this.burning.needsUpdate = true;
  }

  /**
   * Put the flight where it is at this time (seconds, from any beginning), and draw what is round the eye
   * then. behind: how long the eye has been held still in all, while everything else went on (seconds).
   * round: whether to draw the picture of everything round the eye (it is a good half of the work of a frame,
   * and nothing but the eye looks at it).
   */
  update(renderer: THREE.WebGLRenderer, time: number, behind = 0, round = true): void {
    const within = (t: number) => ((t % this.seconds) + this.seconds) % this.seconds;
    const turn = within(time);
    this.phase = turn / this.seconds;
    this.along = (within(time - behind) / this.seconds) * LOOP.length;
    const eye = this.shared.uEye.value.set(0, this.height, this.along);
    this.shared.uPhase.value = this.phase;

    // Lightning, far off on the horizon: four strokes in a turn, each somewhere else, each a flicker of two or
    // three flashes over a third of a second.
    {
      const strokes = 4;
      const k = Math.floor(this.phase * strokes);
      const since = turn - ((k + 0.37) / strokes) * this.seconds;
      const flash = (after: number) => (after >= 0 ? Math.exp(-after / 0.045) : 0);
      const bright = since >= 0 ? Math.max(flash(since), 0.7 * flash(since - 0.11), 0.45 * flash(since - 0.24)) : 0;
      const own = Math.abs(Math.sin((k + 1) * 12.9898) * 43758.5453) % 1;
      this.shared.uBolt.value.set(-0.55 + 1.1 * own, bright, 10 + 37 * own);
    }

    // every fire, as it is at this moment of the turn
    const each = this.fires.length;
    let glow = 0,
      side = 0,
      tall = 0;
    this.fires.forEach((fire, i) => {
      let through = 0,
        burn = 1;
      if (fire.thrown) {
        // (held at one moment of its life, if that is asked: for looking at it)
        const age =
          this.forced !== undefined
            ? this.forced * fire.lasts
            : (((turn - fire.first) % fire.every) + fire.every) % fire.every;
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
          if (begins || this.resettle) {
            const ahead = fire.z + (CITY.copies[copy] ?? 0) * LOOP.length - this.along;
            this.shown[k] = Math.hypot(fire.x, ahead) <= this.throws ? 1 : 0;
          }
          const on = this.shown[k] === 1 || this.forced !== undefined;
          this.laid.now.set([on ? through : 1, on ? burn : 0], k * 2);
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
      } else
        for (let copy = 0; copy < CITY.copies.length; copy++) this.laid.now.set([through, burn], (copy * each + i) * 2);
    });
    this.resettle = false;
    // the cards, the farthest from the eye first
    {
      const { base, look, now, order } = this.laid;
      const far = this.far;
      for (let k = 0; k < far.length; k++)
        far[k] = Math.hypot((base[k * 3] ?? 0) - eye.x, (base[k * 3 + 2] ?? 0) - eye.z);
      order.sort((a, b) => (far[b] ?? 0) - (far[a] ?? 0) || a - b);
      const bases = this.bases.array as Float32Array,
        looks = this.looks.array as Float32Array,
        nows = this.now.array as Float32Array;
      order.forEach((k, n) => {
        bases.set(base.subarray(k * 3, k * 3 + 3), n * 3);
        looks.set(look.subarray(k * 4, k * 4 + 4), n * 4);
        nows.set(now.subarray(k * 2, k * 2 + 2), n * 2);
      });
      this.bases.needsUpdate = true;
      this.looks.needsUpdate = true;
    }
    this.now.needsUpdate = true;
    this.glow = glow;
    this.glowSide = glow > 1e-4 ? side / glow : 0;

    this.backdrop.position.copy(eye);
    this.camera.position.copy(eye);
    if (!round) return;
    const previous = renderer.getRenderTarget();
    this.dots.value = this.target.width / 2;
    this.camera.update(renderer, this.scene);
    renderer.setRenderTarget(previous);
  }

  /** How brightly the city's lamps light what is built beside them (0: they light nothing). */
  set lampLight(much: number) {
    this.shared.uLampLight.value = much;
  }

  /** Every light out, and plain daylight let in: for looking at what is built. */
  set plain(on: boolean) {
    this.shared.uPlain.value = on ? 1 : 0;
  }
  get plain(): boolean {
    return this.shared.uPlain.value > 0.5;
  }

  /** Where the eye is now. */
  get eye(): THREE.Vector3 {
    return this.shared.uEye.value;
  }

  /**
   * Draw the city as a camera has it (one that is where the eye is: see FlierView), into whatever the
   * renderer is set to draw to. big: how big the lamps are drawn for it, to what they are. dots: how many
   * dots of that picture a thing one unit across covers at one unit off.
   */
  drawFor(renderer: THREE.WebGLRenderer, camera: THREE.Camera, big: number, dots: number): void {
    const was = this.shared.uBig.value;
    this.shared.uBig.value = big;
    this.shared.uFlier.value = 1;
    this.dots.value = dots;
    renderer.render(this.scene, camera);
    this.shared.uBig.value = was;
    this.shared.uFlier.value = 0;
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

/**
 * The flier's own view: a camera that goes where the eye goes, looking ahead over the city and a little
 * down. It is what the eye is looking at, seen straight and not in an eye: the right way round, and as
 * sharp as the picture can hold. (Drawn first into a picture that can hold the fires' brightness, and then
 * printed from that.)
 */
export class FlierView {
  readonly camera = new THREE.PerspectiveCamera(40, 2.39, 0.02, 600);
  private readonly held: THREE.WebGLRenderTarget;
  private readonly scene = new THREE.Scene();
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly print: THREE.ShaderMaterial;

  constructor(private readonly flight: Flight) {
    this.held = new THREE.WebGLRenderTarget(16, 16, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      samples: 4,
    });
    this.print = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: { tHeld: { value: this.held.texture }, uExposure: { value: 1.3 } },
      vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`,
      fragmentShader: /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tHeld;
uniform float uExposure;
void main() {
  vec3 col = texture2D(tHeld, vUv).rgb * uExposure;
  // (as film takes light: a long shoulder, so that a fire burns out to white and does not clip)
  col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
  float edge = length((vUv - 0.5) * vec2(1.0, 0.7));
  col *= mix(1.0, 0.55, smoothstep(0.35, 0.75, edge));
  gl_FragColor = vec4(pow(col, vec3(1.0 / 2.2)), 1.0);
}`,
    });
    this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.print));
  }

  /**
   * Draw it to the screen. down: how far below level the camera looks, and field: how much it takes in up
   * and down (both as angles, in degrees). lamps: how big the city's lamps are drawn, to what they are.
   */
  render(
    renderer: THREE.WebGLRenderer,
    down: number,
    field: number,
    lamps: number,
    exposure: number,
    turned = 0,
  ): void {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    if (this.held.width !== size.x || this.held.height !== size.y) this.held.setSize(size.x, size.y);
    const camera = this.camera;
    camera.fov = field;
    camera.aspect = size.x / size.y;
    camera.updateProjectionMatrix();
    const at = this.flight.eye;
    const tilt = (down * Math.PI) / 180;
    camera.position.copy(at);
    // (turned: how far round to its right hand it looks, in degrees)
    const round = (turned * Math.PI) / 180;
    camera.lookAt(
      at.x - Math.sin(round) * Math.cos(tilt),
      at.y - Math.sin(tilt),
      at.z + Math.cos(round) * Math.cos(tilt),
    );
    camera.updateMatrixWorld();
    renderer.setRenderTarget(this.held);
    renderer.clear();
    this.flight.drawFor(renderer, camera, lamps, size.y / (2 * Math.tan((field * Math.PI) / 360)));
    this.print.uniforms.uExposure.value = exposure;
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.flat);
  }
}
