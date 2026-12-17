import { describe, expect, it } from 'vitest';
import { DEFAULT_FRAME_CAP, FRAME_CAPS, FramePacer, loadFrameCap, saveFrameCap } from './frameRate';

/** How many pictures are drawn in a second of a screen that refreshes so many times in it. */
function drawn(pacer: FramePacer, hertz: number, atMost?: number): number {
  let count = 0;
  for (let i = 0; i < hertz; i++) if (pacer.due(1000 + (i * 1000) / hertz, atMost)) count++;
  return count;
}

describe('how many pictures a second are drawn', () => {
  it('is thirty unless the player says otherwise, on any screen', () => {
    expect(DEFAULT_FRAME_CAP).toBe(30);
    expect(drawn(new FramePacer(), 60)).toBe(30);
    // (on a faster screen it is as near thirty as whole refreshes allow, and never more)
    for (const hertz of [75, 120, 144, 165, 240]) {
      const count = drawn(new FramePacer(30), hertz);
      expect(count, `${hertz}`).toBeLessThanOrEqual(30);
      expect(count, `${hertz}`).toBeGreaterThanOrEqual(24);
    }
  });

  it('is sixty, or every one the screen offers, if that is asked for', () => {
    expect(drawn(new FramePacer(60), 60)).toBe(60);
    expect(drawn(new FramePacer(60), 120)).toBe(60);
    expect(drawn(new FramePacer(0), 60)).toBe(60);
    expect(drawn(new FramePacer(0), 144)).toBe(144);
  });

  it('is never drawn early because a refresh came a hair before its time', () => {
    const pacer = new FramePacer(30);
    let count = 0;
    // (a sixty-a-second screen whose refreshes wander by a millisecond either way)
    for (let i = 0; i < 600; i++) if (pacer.due(i * 16.667 + (i % 3) - 1)) count++;
    expect(count).toBe(300);
  });

  it('is held to less for a while when the machine is overheating, whatever was asked for', () => {
    expect(drawn(new FramePacer(0), 60, 30)).toBe(30);
    expect(drawn(new FramePacer(60), 60, 30)).toBe(30);
    // (and one that is already at thirty is not halved again)
    expect(drawn(new FramePacer(30), 60, 30)).toBe(30);
  });

  it('is remembered', () => {
    const kept = new Map<string, string>();
    const storage = {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
    };
    expect(loadFrameCap(storage)).toBe(30);
    for (const cap of FRAME_CAPS) {
      saveFrameCap(cap, storage);
      expect(loadFrameCap(storage)).toBe(cap);
    }
    kept.set('vk-frames', '45');
    expect(loadFrameCap(storage)).toBe(30);
    expect(loadFrameCap(undefined)).toBe(30);
  });
});
