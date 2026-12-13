import { describe, expect, it } from 'vitest';
import { BLINK, EyeMotion, HEAD_GOES, type EyeMotionParams } from './EyeMotion';
import { seededRng } from './rng';

const calm: EyeMotionParams = {
  gazeWander: 0.035,
  blinkRate: 1,
  restlessness: 1,
  stress: 0,
  blinkJitter: 1,
  blinkFlutter: 0.12,
  blinkHeavy: 0.1,
};

/** Run the motion for a while at a given frame rate and record every pose. */
function run(params: EyeMotionParams, seconds: number, fps = 60, seed = 5) {
  const m = new EyeMotion(seededRng(seed));
  const frames = [];
  const dt = 1 / fps;
  for (let i = 0; i < seconds * fps; i++) {
    const breath = 0.5 - 0.5 * Math.cos(((i * dt * 14) / 60) * Math.PI * 2);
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
    expect(worst).toBeLessThan(0.004); // per frame at 60 fps
  });

  it('rises and falls with breathing', () => {
    // correlate vertical head position with the breath cycle
    let sum = 0;
    frames.forEach((f, i) => {
      sum += f.headY * -Math.cos((i / 60) * (14 / 60) * Math.PI * 2);
    });
    expect(sum / frames.length).toBeGreaterThan(0.001);
  });
});

describe('eye motion', () => {
  const frames = run(calm, 60);
  const speed = frames.slice(1).map((f, i) => Math.hypot(f.gazeX - frames[i].gazeX, f.gazeY - frames[i].gazeY) * 60);

  it('alternates between holding still and quick jumps', () => {
    const fast = speed.filter((v) => v > 0.25).length / speed.length;
    const slow = speed.filter((v) => v < 0.05).length / speed.length;
    expect(fast).toBeGreaterThan(0.005); // saccades happen
    expect(fast).toBeLessThan(0.15); // but most of the time is fixation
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
  it('is seen to shut, and not in one jump, however slowly the game is drawn', () => {
    for (const fps of [20, 30, 60]) {
      const frames = run({ ...calm, blinkFlutter: 0 }, 120, fps);
      let blinks = 0;
      for (let i = 1; i < frames.length; i++) {
        if (frames[i - 1].blink !== 0 || frames[i].blink === 0) continue;
        // one blink, from the first frame the lid is down at all to the last
        let end = i;
        while (end < frames.length && frames[end].blink > 0) end++;
        if (end === frames.length) break;
        const lids = frames.slice(i, end).map((f) => f.blink);
        const most = Math.max(...lids);
        const top = lids.indexOf(most);
        blinks++;
        // the lid is part of the way down before it is all the way down
        expect(top, `at ${fps} a second: ${lids.join(' ')}`).toBeGreaterThanOrEqual(1);
        expect(lids[0], `at ${fps} a second: ${lids.join(' ')}`).toBeLessThanOrEqual(0.62);
        // and part of the way up before it is open again
        expect(lids.length - 1 - top).toBeGreaterThanOrEqual(2);
      }
      expect(blinks).toBeGreaterThan(5);
    }
  });

  it('is all but the same at 60 frames a second for being held back at 30', () => {
    // (at 120 a second every frame is one step of the motion, and what is shown is the motion itself)
    const shown = run({ ...calm, blinkFlutter: 0 }, 120, 60);
    const itself = run({ ...calm, blinkFlutter: 0 }, 120, 120);
    let apart = 0;
    for (let i = 0; i < shown.length; i++) apart = Math.max(apart, Math.abs(shown[i].blink - itself[2 * i + 1].blink));
    expect(apart).toBeLessThan(0.05);
  });

  it('happen a few times a minute and fully reopen', () => {
    const frames = run(calm, 60);
    let blinks = 0;
    for (let i = 1; i < frames.length; i++) if (frames[i - 1].blink < 0.5 && frames[i].blink >= 0.5) blinks++;
    expect(blinks).toBeGreaterThan(5);
    expect(blinks).toBeLessThan(40);
    expect(frames.filter((f) => f.blink === 0).length / frames.length).toBeGreaterThan(0.8);
  });

  /** How long each blink lasts, from the lid starting down to its being fully up again, in seconds. */
  function lengths(params: EyeMotionParams): number[] {
    const fps = 240;
    const frames = run(params, 240, fps);
    const out: number[] = [];
    let began = -1;
    frames.forEach((f, i) => {
      if (began < 0 && f.blink > 0) began = i;
      else if (began >= 0 && f.blink === 0) {
        out.push((i - began) / fps);
        began = -1;
      }
    });
    return out;
  }

  it('are quick: a fifth of a second or so, shut faster than they open', () => {
    const quick = lengths({ ...calm, blinkFlutter: 0 });
    expect(quick.length).toBeGreaterThan(15);
    const mean = quick.reduce((a, b) => a + b, 0) / quick.length;
    expect(mean).toBeGreaterThan(0.15);
    expect(mean).toBeLessThan(0.27);
    expect(Math.max(...quick)).toBeLessThan(0.32);
    // closing takes well under half the blink
    const frames = run({ ...calm, blinkFlutter: 0 }, 60, 240);
    let down = 0,
      up = 0;
    for (let i = 1; i < frames.length; i++) {
      if (frames[i].blink > frames[i - 1].blink) down++;
      else if (frames[i].blink < frames[i - 1].blink) up++;
    }
    expect(down).toBeLessThan(up * 0.7);
  });

  it('take longer for the heavy-lidded, but nowhere near twice as long', () => {
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const light = mean(lengths({ ...calm, blinkFlutter: 0, blinkHeavy: 0 }));
    const heavy = mean(lengths({ ...calm, blinkFlutter: 0, blinkHeavy: 0.8 }));
    expect(heavy).toBeGreaterThan(light * 1.3);
    expect(heavy).toBeLessThan(light * 1.9);
    expect(heavy).toBeLessThan(0.42);
  });
});

/** Times (in seconds) at which blinks begin. */
function blinkTimes(params: EyeMotionParams, seconds: number, seed = 5): number[] {
  const frames = run(params, seconds, 60, seed);
  const times: number[] = [];
  for (let i = 1; i < frames.length; i++) if (frames[i - 1].blink < 0.4 && frames[i].blink >= 0.4) times.push(i / 60);
  return times;
}

describe('blinking and the person', () => {
  it('quickens under stress', () => {
    const relaxed = blinkTimes({ ...calm, blinkFlutter: 0 }, 180).length;
    const pressed = blinkTimes({ ...calm, blinkFlutter: 0, stress: 1 }, 180).length;
    expect(pressed).toBeGreaterThan(relaxed * 1.7);
  });

  it('follows the character: some people simply blink more', () => {
    expect(blinkTimes({ ...calm, blinkRate: 1.6 }, 180).length).toBeGreaterThan(
      blinkTimes({ ...calm, blinkRate: 0.6 }, 180).length * 1.8,
    );
  });

  it('is uneven for a person and metronomic without jitter', () => {
    const spread = (jitter: number) => {
      const t = blinkTimes({ ...calm, blinkJitter: jitter, blinkFlutter: 0 }, 300, 11);
      const gaps = t.slice(1).map((x, i) => x - t[i]);
      const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      return Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length) / mean;
    };
    expect(spread(1)).toBeGreaterThan(spread(0.1) * 1.5);
  });

  it('comes in flurries for someone who flutters', () => {
    const quickPairs = (flutter: number) => {
      const t = blinkTimes({ ...calm, blinkFlutter: flutter }, 240, 3);
      return t.slice(1).filter((x, i) => x - t[i] < 0.7).length;
    };
    expect(quickPairs(0.8)).toBeGreaterThan(quickPairs(0) + 5);
  });

  it('closes more slowly on heavy lids', () => {
    const closedShare = (heavy: number) => {
      const frames = run({ ...calm, blinkHeavy: heavy, blinkFlutter: 0 }, 240, 60, 4);
      const blinks = blinkTimes({ ...calm, blinkHeavy: heavy, blinkFlutter: 0 }, 240, 4).length;
      return frames.filter((f) => f.blink > 0.5).length / Math.max(1, blinks);
    };
    expect(closedShare(0.9)).toBeGreaterThan(closedShare(0) * 1.4);
  });
});

describe('frame rate', () => {
  it('does not change the character of the motion', () => {
    const spread = (fps: number) => {
      const fr = run(calm, 120, fps, 3);
      const mean = fr.reduce((s, f) => s + f.headX, 0) / fr.length;
      return Math.sqrt(fr.reduce((s, f) => s + (f.headX - mean) ** 2, 0) / fr.length);
    };
    const a = spread(30),
      b = spread(144);
    expect(a / b).toBeGreaterThan(0.5);
    expect(a / b).toBeLessThan(2);
  });
});

describe('a blink, timed', () => {
  it('is over in an eighth to a sixth of a second, as a real one is', () => {
    const least = BLINK.close[0] + BLINK.hold[0] + BLINK.open[0];
    const most = least + BLINK.close[1] + BLINK.hold[1] + BLINK.open[1];
    expect(least).toBeGreaterThan(0.1);
    expect(most).toBeLessThan(0.19);
    // the lid comes down about twice as fast as it goes up
    expect(BLINK.open[0] / BLINK.close[0]).toBeGreaterThan(1.7);
  });
});

describe('the head, when the eyes go to the window', () => {
  it('goes a little of the way after them, and less up than across', () => {
    expect(HEAD_GOES[0]).toBeGreaterThan(0.15);
    expect(HEAD_GOES[0]).toBeLessThan(0.4);
    expect(HEAD_GOES[1]).toBeLessThan(HEAD_GOES[0]);
    const motion = new EyeMotion(seededRng(4));
    const still = { ...calm, restlessness: 0.0001 };
    for (let i = 0; i < 120; i++) motion.update(1 / 60, still, 0.5);
    const before = motion.pose.headX;
    motion.watch(0.6, 0.1, 3);
    let most = 0;
    for (let i = 0; i < 90; i++) {
      motion.update(1 / 60, still, 0.5);
      most = Math.max(most, motion.pose.headX - before);
    }
    // it has turned: by something like a quarter of what the eyes did, not all of it and not nothing
    expect(most).toBeGreaterThan(0.08);
    expect(most).toBeLessThan(0.3);
  });
});
