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

describe('governed by what the graphics card says it spends', () => {
  /**
   * A card that takes `at1` milliseconds over a picture at a sharpness of 1, and more or less as the
   * square of the sharpness, with a part that does not change (the smoke, the eye) of `fixed`. It is
   * allowed `budget` a picture. Pictures all arrive on time: it is keeping up, whatever it costs it.
   */
  function governed(at1: number, fixed: number, budget: number, seconds: number, maxRatio = 1.5) {
    let clock = 0;
    const history: number[] = [];
    const res = new AdaptiveResolution(
      maxRatio,
      () => {},
      () => clock,
    );
    while (clock < seconds * 1000) {
      clock += REFRESH;
      res.frame();
      // (every other refresh is drawn, and timed)
      if (Math.round(clock / REFRESH) % 2 === 0) res.card(fixed + at1 * res.ratio * res.ratio, budget);
      history.push(res.ratio);
    }
    return { res, history };
  }

  it('brings a card that is over what it is allowed back inside it, though every picture was on time', () => {
    const { res } = governed(20, 4, 15, 60);
    // (15 allowed, 4 of it fixed: there is room for a sharpness of about 0.74, and it settles a little under)
    expect(res.ratio).toBeLessThan(0.76);
    expect(res.ratio).toBeGreaterThan(0.6);
    expect(res.load).toBeLessThanOrEqual(1.02);
    expect(res.load).toBeGreaterThan(0.7);
  });

  it('gives a card with time to spare the sharpest picture there is', () => {
    const { res } = governed(4, 2, 15, 40);
    expect(res.ratio).toBeCloseTo(1.5, 1);
    expect(res.load).toBeLessThan(1);
  });

  it('settles, and does not hunt', () => {
    const { history } = governed(12, 3, 15, 120);
    const late = history.slice(-60 * 60);
    expect(Math.max(...late) - Math.min(...late)).toBeLessThan(0.08);
  });

  it('goes no lower than the least sharpness, for a card that cannot manage even that', () => {
    const { res } = governed(60, 20, 15, 60);
    expect(res.ratio).toBeCloseTo(0.6, 2);
    expect(res.load).toBeGreaterThan(1);
  });

  it('follows the card when what it is allowed changes: more pictures a second is less time for each', () => {
    let clock = 0;
    const res = new AdaptiveResolution(
      1.5,
      () => {},
      () => clock,
    );
    const run = (seconds: number, budget: number) => {
      const until = clock + seconds * 1000;
      while (clock < until) {
        clock += REFRESH;
        res.frame();
        res.card(2 + 8 * res.ratio * res.ratio, budget);
      }
      return res.ratio;
    };
    const thirty = run(60, 15);
    const sixty = run(60, 7.5);
    expect(sixty).toBeLessThan(thirty - 0.2);
    expect(run(60, 15)).toBeGreaterThan(sixty + 0.2);
  });

  it('is not used where the card will not say: then it goes by whether pictures arrive on time, as before', () => {
    const { res } = simulate(() => 0, 20);
    expect(res.load).toBeUndefined();
    expect(res.ratio).toBeCloseTo(1.5, 1);
  });
});
