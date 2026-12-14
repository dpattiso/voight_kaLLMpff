import { describe, expect, it } from 'vitest';
import { seededRng } from '../sim/rng';
import { IRIS_PLACES, SERIAL_CHANCE, SERIAL_LIES, SERIAL_SPANS, rollSerial, serialFor, serialLine } from './serial';
import { FibreKind, growIris } from './irisFibres';
import { eyeFragment } from './eyeShader';

describe('a serial number on a replicant', () => {
  it('is TC, two blocks of five letters and figures, and a batch letter: a different one each time', () => {
    const rng = seededRng(7);
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const serial = rollSerial(rng);
      expect(serial).toMatch(/^TC-[A-Z0-9]{5}-[A-Z0-9]{5}-[ABC]$/);
      seen.add(serial);
    }
    expect(seen.size).toBe(200);
    expect(new Set([...seen].map((s) => s.slice(-1))).size).toBe(3);
  });

  it('is carried by one replicant in ten, and never by a human', () => {
    const rng = seededRng(3);
    let marked = 0,
      lash = 0;
    for (let i = 0; i < 4000; i++) {
      expect(serialFor('human', rng)).toBeUndefined();
      const mark = serialFor('replicant', rng);
      if (!mark) continue;
      marked++;
      if (mark.where === 'lash') {
        lash++;
        expect(Math.abs(mark.at)).toBeLessThanOrEqual(0.55);
      } else {
        // to one side of the pupil or the other and a little below it, where neither lid lies over the iris
        expect(IRIS_PLACES.some(([from, to]) => mark.at >= from && mark.at <= to)).toBe(true);
      }
    }
    expect(SERIAL_CHANCE).toBe(0.1);
    expect(marked / 4000).toBeGreaterThan(0.08);
    expect(marked / 4000).toBeLessThan(0.12);
    // on a lash about as often as in the iris
    expect(lash / marked).toBeGreaterThan(0.4);
    expect(lash / marked).toBeLessThan(0.6);
  });

  it('is written under something: the strands of the iris, or the lashes in front of the one it is on', () => {
    // in the iris it is on one strand, and whatever stands higher than that strand's crest is lying over it and hides it
    expect(eyeFragment).toContain('float onIt = smoothstep(uSerialOn.w + 0.10, uSerialOn.w + 0.03, h);');
    expect(eyeFragment).toContain('albedo *= 1.0 - ink * 0.6 * onIt;');
    // on a lash, it is on one lower lash only (the one picked out by its own number), and only where that lash is the one on top
    expect(eyeFragment).toContain('abs(lowerWhich - carries) < 0.5');
    expect(eyeFragment).toMatch(/ink \* [\d.]+ \* lower\.x\)/);
  });
});

describe('a serial that can be found', () => {
  it('is written in the iris only where the lamp lights it, and clear of the lids', () => {
    // (the lamp is low on the nose's side: its light pools on the far side of the iris, and the near side is dark)
    for (const [from, to] of IRIS_PLACES) {
      expect(from).toBeGreaterThan(0.33); // right of half past four
      expect(to).toBeLessThan(0.56); // and short of the upper lid, about two o'clock
    }
    // and out between the collarette (a third of the way out, give or take) and the root
    expect(SERIAL_LIES.from).toBeGreaterThan(0.44);
    expect(SERIAL_LIES.to).toBeLessThan(0.9);
  });

  it('is written along one strand of the second layer, as tall as the strand is wide', () => {
    for (const seed of [1.1, 12.3, 27.4, 44.4]) {
      const { cords } = growIris(seed);
      // (every cord of the two upper layers is handed over: the heavy front ones lie on top)
      expect(cords.filter((c) => c.kind === FibreKind.Mid).length).toBe(620);
      expect(cords.some((c) => c.kind === FibreKind.Front)).toBe(true);
      for (const [from, to] of IRIS_PLACES) {
        for (const at of [from, (from + to) / 2, to]) {
          const line = serialLine(cords, at)!;
          expect(line).toBeDefined();
          expect(line.runs).toHaveLength(SERIAL_SPANS + 1);
          // it is on a cord of the middle layer: the same places are on one such cord's own path
          const owner = cords.find((c) => c.kind === FibreKind.Mid && line.runs.every((u) => c.path.includes(u)));
          expect(owner).toBeDefined();
          // near where it was wanted (within a twentieth of the way round)
          expect(Math.abs(line.runs[SERIAL_SPANS / 2] - at)).toBeLessThan(0.09);
          // in the outer part of the iris
          expect(line.from).toBeGreaterThanOrEqual(SERIAL_LIES.from);
          expect(line.from + line.long).toBeLessThanOrEqual(SERIAL_LIES.to + 1e-9);
          // A twentieth of a millimetre tall, or less: it is no taller than its cord is wide. (Round the
          // iris at three quarters of the way out is 0.75 x 2 pi x 5.85 mm; it was a seventh of a millimetre
          // tall, written across the strands, and showed from well back.)
          const tall = 2 * line.half * 0.75 * 2 * Math.PI * 5.85;
          expect(tall).toBeLessThan(0.07);
          expect(tall).toBeGreaterThan(0.02);
          // and ten to twenty times as long as that (along an iris some 3.6 mm from pupil to root)
          const long = line.long * 3.6;
          expect(long / tall).toBeGreaterThan(8);
          expect(long / tall).toBeLessThan(40);
          expect(line.height).toBeGreaterThan(0.2);
          expect(line.height).toBeLessThan(0.75);
        }
      }
    }
    // the same iris and place give the same strand
    const again = growIris(12.3).cords;
    expect(serialLine(again, 0.42)).toEqual(serialLine(growIris(12.3).cords, 0.42));
    // (six whole irises are grown for this: it is given the time for it)
  }, 30000);

  it('is drawn where that strand is, and can be lit up for finding it', () => {
    expect(eyeFragment).toContain(`const int SERIAL_SPANS = ${SERIAL_SPANS};`);
    expect(eyeFragment).toContain(`uniform float uSerialRuns[${SERIAL_SPANS + 1}];`);
    // along the strand by how far along the iris the eye's ray has landed, across it by how far round from the strand's middle
    expect(eyeFragment).toContain('float along = (t - uSerialOn.x) / uSerialOn.y;');
    expect(eyeFragment).toContain('float across = (fract(uv.x - middle + 0.5) - 0.5) / uSerialOn.z;');
    // lit up for finding, it shines of itself and does not depend on the light where it is
    expect(eyeFragment).toContain('iris = mix(iris, vec3(1.0, 0.0, 0.6), serialShown);');
  });
});
