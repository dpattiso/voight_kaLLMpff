import { describe, expect, it } from 'vitest';
import { seededRng } from '../sim/rng';
import { IRIS_PLACES, SERIAL_CHANCE, rollSerial, serialFor } from './serial';
import { eyeFragment, eyeFragmentCinematic } from './eyeShader';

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
    // in the iris, the taller a strand stands the less of the writing shows through it
    // (though never all of it is hidden: it has to be findable)
    expect(eyeFragmentCinematic).toMatch(/ink \* [\d.]+ \* mix\(0\.\d+, 1\.0, smoothstep\([\d.]+, [\d.]+, h\)\)/);
    // on a lash, it is on one lower lash only (the one picked out by its own number), and only where that lash is the one on top
    expect(eyeFragmentCinematic).toContain('abs(lowerWhich - carries) < 0.5');
    expect(eyeFragmentCinematic).toMatch(/ink \* [\d.]+ \* lower\.x\)/);
    // (the classic eye is not drawn finely enough to carry one)
    expect(eyeFragment).not.toContain('the serial number, if this is the lash');
  });
});

describe('a serial that can be found', () => {
  it('is written in the iris only where the lamp lights it, and clear of the lids', () => {
    // (the lamp is low on the nose's side: its light pools on the far side of the iris, and the near side is dark)
    const runsOn = 0.27 / (2 * Math.PI * 0.8); // how far round the number itself reaches from where it begins
    for (const [from, to] of IRIS_PLACES) {
      expect(from).toBeGreaterThan(0.33); // right of half past four
      expect(to + runsOn).toBeLessThan(0.6); // and stopping short of the upper lid, about two o'clock
    }
  });

  it('is big enough to read with the scope right in, and is laid true across the strands', () => {
    const long = Number(/const float SERIAL_LONG = ([\d.]+);/.exec(eyeFragmentCinematic)![1]);
    const tall = Number(/const float SERIAL_TALL = ([\d.]+);/.exec(eyeFragmentCinematic)![1]);
    // a fifth of a millimetre tall (it was under a tenth, and nobody ever found it), on an iris six millimetres across the half
    expect(tall * 5.85).toBeGreaterThan(0.12);
    expect(tall * 5.85).toBeLessThan(0.25);
    expect(long / tall).toBeGreaterThan(9);
    expect(eyeFragmentCinematic).toContain('atan(flatAt.y, flatAt.x) / TAU + 0.5 - uSerial.y');
    // lit up for finding, it shines of itself and does not depend on the light where it is
    expect(eyeFragmentCinematic).toContain('iris = mix(iris, vec3(1.0, 0.0, 0.6), serialShown);');
  });
});
