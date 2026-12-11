import * as THREE from 'three';

// A maker's mark. One replicant in ten still carries its serial number: written, in letters
// far too small to see with the eye wide, either along one of its eyelashes or round inside
// its iris. Wherever it is, something lies across part of it (another lash, or the strands
// of the iris itself), so it has to be searched for with the scope right in, and read in
// pieces. A human never has one.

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

/** Where round the iris a serial may begin: on either side, from just under the level of the pupil to part of the way down. */
export const IRIS_PLACES: Array<[number, number]> = [
  [0.02, 0.1],
  [0.375, 0.455],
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
    // (a lower lash somewhere under the middle of the eye; or in the outer part of the iris to one side of the
    // pupil or the other, a little below the level of it: the lids lie over the top of the iris and over the
    // bottom of it, and nothing written there would ever be seen. Round the iris runs from 0 at nine o'clock,
    // through 0.25 at six, to 0.5 at three.)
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
