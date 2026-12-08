import { describe, expect, it } from 'vitest';
import { AdaptiveResolution } from './AdaptiveResolution';

const REFRESH = 1000 / 60;

/**
 * Drive the controller with frames from a pretend display. late(ratio) says
 * what share of frames miss their refresh at a given pixel ratio.
 */
function simulate(late: (ratio: number, seconds: number) => number, seconds: number, maxRatio = 1.5) {
  let clock = 0;
  let state = 1;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const history: number[] = [];
  const res = new AdaptiveResolution(
    maxRatio,
    () => {},
    () => clock,
  );
  while (clock < seconds * 1000) {
    clock += rand() < late(res.ratio, clock / 1000) ? REFRESH * 2 : REFRESH;
    res.frame();
    history.push(res.ratio);
  }
  return { res, history };
}

describe('AdaptiveResolution', () => {
  it('climbs to the ceiling when the GPU keeps up', () => {
    const { res } = simulate(() => 0, 20);
    expect(res.ratio).toBeCloseTo(1.5, 1);
    expect(res.stalls).toBe(0);
  });

  it('settles under the point where the GPU starts missing frames', () => {
    const { res, history } = simulate((ratio) => (ratio > 1.0 ? 0.9 : 0), 60);
    expect(res.ratio).toBeLessThanOrEqual(1.0);
    expect(res.ratio).toBeGreaterThan(0.8);
    // and it stays there rather than hunting up and down
    const tail = history.slice(-600);
    expect(Math.max(...tail) - Math.min(...tail)).toBeLessThan(0.12);
  });

  it('does not blur the picture when late frames have nothing to do with resolution', () => {
    // all is well for ten seconds; then a quarter of frames are late whatever the
    // ratio, as when the browser stalls on something else
    const { res, history } = simulate((_ratio, t) => (t < 10 ? 0 : 0.25), 90);
    const reached = Math.max(...history);
    expect(reached).toBeGreaterThan(1.3);
    expect(res.stalls).toBeGreaterThanOrEqual(1);
    // it tries a couple of steps down, finds no improvement, and comes back
    const after = history.slice(history.length / 2);
    expect(Math.min(...after)).toBeGreaterThan(reached * 0.6);
    expect(res.ratio).toBeGreaterThan(reached * 0.8);
  });

  it('keeps going down when the GPU is far out of its depth', () => {
    // nothing below 0.8 is late; everything above it is
    const { res } = simulate((ratio, t) => (t > 8 && ratio > 0.8 ? 1 : 0), 60);
    expect(res.ratio).toBeLessThanOrEqual(0.8);
    expect(res.stalls).toBe(0);
  });

  it('drops at once when the ceiling is lowered', () => {
    const { res } = simulate(() => 0, 20);
    res.setMax(1);
    expect(res.ratio).toBe(1);
    expect(res.max).toBe(1);
  });
});
