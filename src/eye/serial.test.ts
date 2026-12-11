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
    expect(eyeFragmentCinematic).toMatch(/ink \* [\d.]+ \* smoothstep\([\d.]+, [\d.]+, h\)/);
    // on a lash, it is on one lower lash only (the one picked out by its own number), and only where that lash is the one on top
    expect(eyeFragmentCinematic).toContain('abs(lowerWhich - carries) < 0.5');
    expect(eyeFragmentCinematic).toMatch(/ink \* [\d.]+ \* lower\.x\)/);
    // (the classic eye is not drawn finely enough to carry one)
    expect(eyeFragment).not.toContain('the serial number, if this is the lash');
  });
});
