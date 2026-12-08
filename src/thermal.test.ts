import { describe, expect, it } from 'vitest';
import { ClockWatch, THROTTLED_BELOW } from '../server/clock';
import { ThermalGuard } from './thermal';

describe('processor speed watch', () => {
  it('reads full speed until it has seen the processor slow down', () => {
    const watch = new ClockWatch();
    expect(watch.speed).toBe(1);
    expect(watch.note(1000)).toBe(1);
    expect(watch.note(980)).toBe(1); // the best of the last few
  });

  it('reads a clamped processor as a fraction of the best it has seen', () => {
    const watch = new ClockWatch();
    for (const rate of [1000, 990, 1010]) watch.note(rate);
    // the clamp measured on the laptop: about a third of full speed, and it stays there
    let speed = 1;
    for (const rate of [330, 320, 325]) speed = watch.note(rate);
    expect(speed).toBeCloseTo(0.33, 1);
    expect(speed).toBeLessThan(THROTTLED_BELOW);
    for (const rate of [1000, 1000, 1000]) speed = watch.note(rate);
    expect(speed).toBeCloseTo(0.99, 1);
  });

  it('is not fooled by one slow measurement, or by nonsense', () => {
    const watch = new ClockWatch();
    for (const rate of [1000, 1000, 1000]) watch.note(rate);
    expect(watch.note(200)).toBe(1); // something else had the processor for a moment
    expect(watch.note(NaN)).toBe(1);
    expect(watch.note(0)).toBe(1);
  });
});

describe('overheating guard', () => {
  it('eases off when the processor is held back, and says so once', () => {
    const guard = new ThermalGuard();
    expect(guard.report(1)).toBeUndefined();
    expect(guard.report(0.7)).toBeUndefined(); // busy, not throttled
    expect(guard.report(0.33)).toBe('hot');
    expect(guard.hot).toBe(true);
    expect(guard.report(0.32)).toBeUndefined();
  });

  it('goes back to normal only once the processor has stayed recovered', () => {
    const guard = new ThermalGuard();
    guard.report(0.3);
    expect(guard.report(0.95)).toBeUndefined(); // one good report is not enough
    expect(guard.report(0.4)).toBeUndefined(); // and it slipped back
    expect(guard.report(0.9)).toBeUndefined();
    expect(guard.report(0.92)).toBe('cool');
    expect(guard.hot).toBe(false);
    expect(guard.report(0.33)).toBe('hot'); // and it can happen again
  });

  it('ignores a report it cannot read', () => {
    const guard = new ThermalGuard();
    expect(guard.report(NaN)).toBeUndefined();
    expect(guard.hot).toBe(false);
  });
});
