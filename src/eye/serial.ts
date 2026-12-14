import * as THREE from 'three';
import { type Cord, FibreKind } from './irisFibres';

// A maker's mark. One replicant in ten still carries its serial number: written, in letters
// far too small to see with the eye wide, either along one of its eyelashes or along one of
// the strands of its iris. Wherever it is, something lies across part of it (another lash,
// or the heavier strands of the iris that lie over the one it is on), so it has to be
// searched for with the scope right in, and read in pieces. A human never has one.

/** Where a serial number is written. at: across the lower lid (-1..1) for a lash, or round the iris (0..1) for the iris. */
export interface SerialMark {
  text: string;
  where: 'lash' | 'iris';
  at: number;
}

/** How many replicants in every hundred carry one. */
export const SERIAL_CHANCE = 0.1;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789';

/** A serial number: TC-XXXXX-XXXXX-A, each X a letter or a figure, and the last a batch: A, B or C. */
export function rollSerial(rng: () => number = Math.random): string {
  const block = () => Array.from({ length: 5 }, () => LETTERS[Math.floor(rng() * LETTERS.length)]).join('');
  return `TC-${block()}-${block()}-${'ABC'[Math.floor(rng() * 3)]}`;
}

/**
 * Where round the iris a serial may begin. Only on the side away from the machine's lamp: the lamp is low and on the
 * nose's side, its light crosses the iris and pools on the far side, and the near side is in the dark, where
 * nothing written could be read. From about half past four round to a little above three o'clock (the number
 * itself runs on a twentieth of the way round from where it begins, and must stop short of the upper lid).
 */
export const IRIS_PLACES: Array<[number, number]> = [
  [0.36, 0.43],
  [0.45, 0.515],
];
function irisPlace(rng: () => number): number {
  const [from, to] = IRIS_PLACES[rng() < 0.5 ? 0 : 1];
  return from + (to - from) * rng();
}

/** Whether this subject carries a serial number, and if so what and where. */
export function serialFor(nature: 'human' | 'replicant', rng: () => number = Math.random): SerialMark | undefined {
  if (nature !== 'replicant' || rng() >= SERIAL_CHANCE) return undefined;
  const lash = rng() < 0.5;
  return {
    text: rollSerial(rng),
    where: lash ? 'lash' : 'iris',
    // (a lower lash somewhere under the middle of the eye; or in the outer part of the iris on its lit side,
    // about the level of the pupil: the lids lie over the top of the iris and over the bottom of it, and nothing
    // written there would ever be seen. Round the iris runs from 0 at nine o'clock, through 0.25 at six, to 0.5
    // at three.)
    at: lash ? -0.55 + 1.1 * rng() : irisPlace(rng),
  };
}

/** The number as a picture to be written from: white on black, one line. */
export function serialTexture(text: string): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 27px "Courier New", monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1, canvas.width - 12);
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  return texture;
}

/**
 * A serial number in an iris is written along one strand of it: a cord of the middle layer, the
 * second from the top, out in the part of the iris between the collarette and the root. It is as
 * tall as that cord is wide, a twentieth of a millimetre, and is not to be seen at all until the
 * scope is as close in as it goes. This is the line it is written on.
 */
export interface SerialLine {
  /** Where round the iris (u) the cord's middle is at each of SERIAL_SPANS + 1 places evenly along the writing. */
  runs: number[];
  /** Where along the iris the writing begins (t: 0 the pupil's edge .. 1 the root), and how far it runs. */
  from: number;
  long: number;
  /** The writing's half-height, in units of u: a little less than the cord's own half-width. */
  half: number;
  /** How high the cord's crest stands there: whatever stands higher is lying over it. */
  height: number;
}
/** How many straight lengths of the cord the writing runs along (the cord is straight between one place on its path and the next). */
export const SERIAL_SPANS = 8;
/** Where along the iris it may be: clear of the collarette, and short of the root, where the white's rim lies over the iris. */
export const SERIAL_LIES = { from: 0.46, to: 0.84 };

const wrapDiff = (d: number) => d - Math.round(d);
/** Where round the iris a cord's middle is at a place along it, or nothing if the cord does not reach there. */
function cordAt(cord: Cord, t: number): { u: number; half: number } | undefined {
  const n = cord.path.length / 2;
  if (t < cord.path[1] || t > cord.path[2 * n - 1]) return undefined;
  for (let i = 0; i < n - 1; i++) {
    const t0 = cord.path[2 * i + 1],
      t1 = cord.path[2 * i + 3];
    if (t > t1) continue;
    const k = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
    return {
      u: cord.path[2 * i] + (cord.path[2 * i + 2] - cord.path[2 * i]) * k,
      half: cord.half[i] + (cord.half[i + 1] - cord.half[i]) * k,
    };
  }
  return undefined;
}

/**
 * Choose the cord a serial is written along, and where on it. at: whereabouts round the iris it is
 * wanted (see IRIS_PLACES). Of the middle layer's cords near there, the one taken is the widest of
 * those that the heavy cords of the front layer leave mostly uncovered: a serial that cannot be
 * found at all is no use to anybody.
 */
export function serialLine(cords: readonly Cord[], at: number): SerialLine | undefined {
  const front = cords.filter((c) => c.kind === FibreKind.Front);
  let best: { line: SerialLine; score: number } | undefined;
  for (const cord of cords) {
    if (cord.kind !== FibreKind.Mid) continue;
    const n = cord.path.length / 2;
    let first = 0;
    while (first < n && cord.path[2 * first + 1] < SERIAL_LIES.from) first++;
    const last = first + SERIAL_SPANS;
    if (last > n - 1 || cord.path[2 * last + 1] > SERIAL_LIES.to) continue;
    const middle = cord.path[2 * (first + SERIAL_SPANS / 2)];
    const off = Math.abs(wrapDiff(middle - at));
    if (off > 0.09) continue;
    let half = Infinity,
      height = 0,
      clear = 0;
    const runs: number[] = [];
    for (let i = first; i <= last; i++) {
      const u = cord.path[2 * i],
        t = cord.path[2 * i + 1];
      runs.push(u);
      half = Math.min(half, cord.half[i]);
      height += cord.height[i] / (SERIAL_SPANS + 1);
      const covered = front.some((over) => {
        const there = cordAt(over, t);
        return there !== undefined && Math.abs(wrapDiff(there.u - u)) < there.half + 0.3 * cord.half[i];
      });
      if (!covered) clear++;
    }
    // (most of it showing counts for most; then a wide cord; then being near where it was wanted)
    const score =
      (clear >= SERIAL_SPANS - 1 ? 10 : clear / SERIAL_SPANS) + half * 1500 - (off > 0.035 ? 3 + off * 20 : 0);
    const line = {
      runs,
      from: cord.path[2 * first + 1],
      long: cord.path[2 * last + 1] - cord.path[2 * first + 1],
      half: 0.88 * half,
      height,
    };
    if (!best || score > best.score) best = { line, score };
  }
  return best?.line;
}
