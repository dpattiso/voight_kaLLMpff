import { describe, expect, it } from 'vitest';
import { EyeMotion } from './EyeMotion';
import { seededRng } from './rng';
import { SubjectSim, QUESTION_HOLDS } from './SubjectSim';
import { NOTICE, WATCH, WindowWatcher, type Passing } from './WindowWatcher';

const car = (id: number, near = true): Passing => ({ id, kind: 'car', near, gazeX: -0.4, gazeY: 0.03 });
const hauler = (id: number, gazeX = -0.42): Passing => ({ id, kind: 'hauler', near: true, gazeX, gazeY: 0.05 });

/** Send things past one at a time, each in view for a while and then gone, and count the looks. */
function looksAt(make: (id: number) => Passing, count: number, free = true, seed = 5): number {
  const watcher = new WindowWatcher(seededRng(seed));
  for (let id = 1; id <= count; id++) {
    for (let t = 0; t < 1.2; t += 1 / 30) watcher.step(1 / 30, [make(id)], free);
    for (let t = 0; t < 9; t += 1 / 30) watcher.step(1 / 30, [], free); // (long enough to be ready for the next)
  }
  return watcher.looks;
}

describe('what takes the subject’s eye outside the window', () => {
  it('is a great craft nearly every time, a passing car only now and then, a far-off one hardly ever', () => {
    const great = looksAt((id) => hauler(id), 200) / 200;
    const cars = looksAt((id) => car(id), 400) / 400;
    const far = looksAt((id) => car(id, false), 400) / 400;
    expect(great).toBeGreaterThan(NOTICE.hauler - 0.1);
    expect(great).toBeLessThan(1);
    expect(cars).toBeGreaterThan(0.08);
    expect(cars).toBeLessThan(0.26);
    expect(far).toBeLessThan(0.07);
  });

  it('never takes it while their eyes are not their own, though a great craft will still be there after', () => {
    expect(looksAt((id) => car(id), 200, false)).toBe(0);
    expect(looksAt((id) => hauler(id), 100, false)).toBe(0);
    // a hauler that arrived mid-question is looked at once the question has passed
    let looked = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const watcher = new WindowWatcher(seededRng(seed));
      for (let t = 0; t < 3; t += 1 / 30) watcher.step(1 / 30, [hauler(1)], false);
      expect(watcher.looks).toBe(0);
      for (let t = 0; t < 3; t += 1 / 30) watcher.step(1 / 30, [hauler(1)], true);
      looked += watcher.looks > 0 ? 1 : 0;
    }
    expect(looked).toBeGreaterThan(40 * (NOTICE.hauler - 0.2));
  });

  it('turns to it, follows it as it moves, then lets it go and rests before anything else', () => {
    // (a seed with which this hauler is looked at)
    const seed = [1, 2, 3, 4, 5, 6, 7, 8].find((s) => seededRng(s)() < NOTICE.hauler)!;
    const watcher = new WindowWatcher(seededRng(seed));
    const first = watcher.step(1 / 30, [hauler(1, -0.4)], true);
    expect(first).toMatchObject({ kind: 'turn', x: -0.4 });
    const hold = first?.kind === 'turn' ? first.hold : 0;
    expect(hold).toBeGreaterThanOrEqual(WATCH.great[0]);
    expect(hold).toBeLessThanOrEqual(WATCH.great[1]);
    let t = 1 / 30,
      followed = 0;
    for (; t < hold - 0.1; t += 1 / 30) {
      const x = -0.4 - 0.02 * t;
      expect(watcher.step(1 / 30, [hauler(1, x)], true)).toEqual({ kind: 'follow', x, y: 0.05 });
      followed++;
    }
    expect(followed).toBeGreaterThan(20);
    for (; t < hold + 0.1; t += 1 / 30) watcher.step(1 / 30, [hauler(1)], true);
    // time is up: nothing more, and nothing else is looked at for a while, however tempting
    for (; t < hold + WATCH.rest * 0.65; t += 1 / 30)
      expect(watcher.step(1 / 30, [hauler(1), hauler(100 + Math.floor(t * 30))], true)).toBeUndefined();
    expect(watcher.looks).toBe(1);
  });

  it('is more for some subjects than for others, and no more for a person than for a replicant', () => {
    const idle = new WindowWatcher(seededRng(3), 0.6),
      curious = new WindowWatcher(seededRng(3), 1.5);
    for (const watcher of [idle, curious])
      for (let id = 1; id <= 400; id++) {
        for (let t = 0; t < 1; t += 1 / 30) watcher.step(1 / 30, [car(id)], true);
        for (let t = 0; t < 9; t += 1 / 30) watcher.step(1 / 30, [], true);
      }
    expect(curious.looks).toBeGreaterThan(idle.looks * 1.6);
  });
});

describe('the eye, turned to something outside', () => {
  const params = {
    gazeWander: 0.02,
    blinkRate: 1,
    restlessness: 1,
    stress: 0,
    blinkJitter: 1,
    blinkFlutter: 0,
    blinkHeavy: 0,
  };

  it('goes to it, stays on it as it moves, and comes back to the lens', () => {
    const motion = new EyeMotion(seededRng(2));
    motion.autoBlink = false;
    for (let t = 0; t < 2; t += 1 / 60) motion.update(1 / 60, params, 0.5);
    expect(Math.abs(motion.pose.gazeX)).toBeLessThan(0.15);
    motion.watch(-0.42, 0.05, 1.5);
    expect(motion.lookingAway).toBe(true);
    for (let t = 0; t < 0.13; t += 1 / 60) motion.update(1 / 60, params, 0.5);
    expect(motion.pose.gazeX).toBeLessThan(-0.36); // there in about a tenth of a second: an eye is quick
    const head = motion.pose.headX;
    for (let t = 0; t < 0.9; t += 1 / 60) {
      motion.follow(-0.42 - 0.06 * t, 0.05);
      motion.update(1 / 60, params, 0.5);
    }
    expect(motion.pose.gazeX).toBeLessThan(-0.43); // carried along with it
    expect(motion.pose.headX).toBeLessThan(head + 0.02); // the head has gone a little of the way too, not the other way
    for (let t = 0; t < 1.5; t += 1 / 60) motion.update(1 / 60, params, 0.5);
    expect(motion.lookingAway).toBe(false);
    expect(Math.abs(motion.pose.gazeX)).toBeLessThan(0.15);
    // and once back, being told where the thing has got to moves nothing
    const before = motion.pose.gazeX;
    motion.follow(-0.6, 0.2);
    for (let t = 0; t < 0.3; t += 1 / 60) motion.update(1 / 60, params, 0.5);
    expect(Math.abs(motion.pose.gazeX - before)).toBeLessThan(0.1);
  });
});

describe('a subject at the window', () => {
  it('looks out at a hauler, but not in the moments after a question', () => {
    let looked = 0,
      lookedEarly = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const sim = new SubjectSim(undefined, seededRng(seed));
      for (let t = 0; t < 1; t += 1 / 30) sim.update(1 / 30);
      sim.stimulate(0.6);
      sim.see([hauler(1)]);
      let most = 0;
      for (let t = 0; t < QUESTION_HOLDS - 0.2; t += 1 / 30) sim.update(1 / 30);
      lookedEarly += sim.looksOutside;
      for (let t = 0; t < 4; t += 1 / 30) {
        sim.update(1 / 30);
        most = Math.min(most, sim.bio.gazeX);
      }
      if (sim.looksOutside > 0) {
        looked++;
        expect(most).toBeLessThan(-0.3); // the eye really went there
      }
    }
    expect(lookedEarly).toBe(0);
    expect(looked).toBeGreaterThan(15);
  });
});
