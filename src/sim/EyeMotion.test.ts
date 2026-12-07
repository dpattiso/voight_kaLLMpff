import { describe, expect, it } from 'vitest';
import { EyeMotion, type EyeMotionParams } from './EyeMotion';
import { seededRng } from './rng';

const calm: EyeMotionParams = { gazeWander: 0.035, blinkRate: 1, restlessness: 1 };

/** Run the motion for a while at a given frame rate and record every pose. */
function run(params: EyeMotionParams, seconds: number, fps = 60, seed = 5) {
  const m = new EyeMotion(seededRng(seed));
  const frames = [];
  const dt = 1 / fps;
  for (let i = 0; i < seconds * fps; i++) {
    const breath = 0.5 - 0.5 * Math.cos((i * dt * 14 / 60) * Math.PI * 2);
    m.update(dt, params, breath);
    frames.push({ ...m.pose });
  }
  return frames;
}

const range = (xs: number[]) => Math.max(...xs) - Math.min(...xs);

describe('head motion', () => {
  const frames = run(calm, 60);

  it('never holds perfectly still', () => {
    // any two-second window shows movement
    for (let start = 0; start + 120 <= frames.length; start += 120) {
      const window = frames.slice(start, start + 120);
      expect(range(window.map((f) => f.headY)) + range(window.map((f) => f.headX))).toBeGreaterThan(0.0015);
    }
  });

  it('stays subtle', () => {
    for (const f of frames) {
      expect(Math.abs(f.headX)).toBeLessThan(0.2);
      expect(Math.abs(f.headY)).toBeLessThan(0.15);
      expect(Math.abs(f.headScale - 1)).toBeLessThan(0.06);
      expect(Math.abs(f.headRoll)).toBeLessThan(0.06);
    }
  });

  it('moves smoothly, without jumps', () => {
    let worst = 0;
    for (let i = 1; i < frames.length; i++) {
      worst = Math.max(worst, Math.hypot(frames[i].headX - frames[i - 1].headX, frames[i].headY - frames[i - 1].headY));
    }
    expect(worst).toBeLessThan(0.004);   // per frame at 60 fps
  });

  it('rises and falls with breathing', () => {
    // correlate vertical head position with the breath cycle
    let sum = 0;
    frames.forEach((f, i) => { sum += f.headY * -Math.cos((i / 60) * (14 / 60) * Math.PI * 2); });
    expect(sum / frames.length).toBeGreaterThan(0.001);
  });
});

describe('eye motion', () => {
  const frames = run(calm, 60);
  const speed = frames.slice(1).map((f, i) => Math.hypot(f.gazeX - frames[i].gazeX, f.gazeY - frames[i].gazeY) * 60);

  it('alternates between holding still and quick jumps', () => {
    const fast = speed.filter((v) => v > 0.25).length / speed.length;
    const slow = speed.filter((v) => v < 0.05).length / speed.length;
    expect(fast).toBeGreaterThan(0.005);    // saccades happen
    expect(fast).toBeLessThan(0.15);        // but most of the time is fixation
    expect(slow).toBeGreaterThan(0.7);
  });

  it('keeps the gaze within a believable range', () => {
    for (const f of frames) expect(Math.hypot(f.gazeX, f.gazeY)).toBeLessThan(0.25);
  });

  it('is livelier for a restless subject than a sedated one', () => {
    const travel = (p: EyeMotionParams) => {
      const fr = run(p, 90, 60, 9);
      let d = 0;
      for (let i = 1; i < fr.length; i++) d += Math.hypot(fr[i].headX - fr[i - 1].headX, fr[i].headY - fr[i - 1].headY);
      return d;
    };
    expect(travel({ ...calm, restlessness: 1.8 })).toBeGreaterThan(travel({ ...calm, restlessness: 0.55 }) * 1.5);
  });
});

describe('blinks', () => {
  it('happen a few times a minute and fully reopen', () => {
    const frames = run(calm, 60);
    let blinks = 0;
    for (let i = 1; i < frames.length; i++) if (frames[i - 1].blink < 0.5 && frames[i].blink >= 0.5) blinks++;
    expect(blinks).toBeGreaterThan(5);
    expect(blinks).toBeLessThan(40);
    expect(frames.filter((f) => f.blink === 0).length / frames.length).toBeGreaterThan(0.8);
  });
});

describe('frame rate', () => {
  it('does not change the character of the motion', () => {
    const spread = (fps: number) => {
      const fr = run(calm, 120, fps, 3);
      const mean = fr.reduce((s, f) => s + f.headX, 0) / fr.length;
      return Math.sqrt(fr.reduce((s, f) => s + (f.headX - mean) ** 2, 0) / fr.length);
    };
    const a = spread(30), b = spread(144);
    expect(a / b).toBeGreaterThan(0.5);
    expect(a / b).toBeLessThan(2);
  });
});
