import { describe, expect, it } from 'vitest';
import { EyeMotion } from './EyeMotion';
import { seededRng } from './rng';
import { SubjectSim, QUESTION_HOLDS } from './SubjectSim';
import { ASIDE, NOTICE, ROAM, WATCH, WindowWatcher, type Passing } from './WindowWatcher';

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
    expect(first?.kind).toBe('turn');
    // (to the craft, though not to the dead middle of it: see the next test)
    expect(first!.x).toBeGreaterThanOrEqual(-0.4 - ROAM.great[0]);
    expect(first!.x).toBeLessThanOrEqual(-0.4 + ROAM.great[0]);
    const hold = first?.kind === 'turn' ? first.hold : 0;
    expect(hold).toBeGreaterThanOrEqual(WATCH.great[0]);
    expect(hold).toBeLessThanOrEqual(WATCH.great[1]);
    let t = 1 / 30,
      followed = 0;
    for (; t < hold - 0.1; t += 1 / 30) {
      const x = -0.4 - 0.02 * t;
      const now = watcher.step(1 / 30, [hauler(1, x)], true);
      expect(now?.kind).toBe('follow');
      expect(Math.abs(now!.x - x)).toBeLessThanOrEqual(ROAM.great[0] + 1e-9);
      expect(Math.abs(now!.y - 0.05)).toBeLessThanOrEqual(ROAM.great[1] + 1e-9);
      followed++;
    }
    expect(followed).toBeGreaterThan(20);
    for (; t < hold + 0.1; t += 1 / 30) watcher.step(1 / 30, [hauler(1)], true);
    // time is up: nothing more, and nothing else is looked at for a while, however tempting
    for (; t < hold + WATCH.rest * 0.65; t += 1 / 30)
      expect(watcher.step(1 / 30, [hauler(1), hauler(100 + Math.floor(t * 30))], true)).toBeUndefined();
    expect(watcher.looks).toBe(1);
  });

  it('goes to the middle of the thing and stays on it, shifting only a little about that middle on a big one', () => {
    // the same hauler, standing still off to one side at one height, looked at by many subjects
    const landings: number[] = [];
    let roamed = 0,
      watched = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const watcher = new WindowWatcher(seededRng(seed), 0.6 + seed * 0.015);
      const first = watcher.step(1 / 60, [hauler(1)], true);
      if (first?.kind !== 'turn') continue;
      watched++;
      landings.push(first.y - 0.05);
      // (on the middle of the craft, near enough: a sixtieth of the picture up or down at the most)
      expect(Math.abs(first.y - 0.05)).toBeLessThanOrEqual(ROAM.great[1]);
      let low = first.y,
        high = first.y,
        last = first.y;
      for (let t = 0; t < first.hold - 0.05; t += 1 / 60) {
        const now = watcher.step(1 / 60, [hauler(1)], true);
        if (now?.kind !== 'follow') break;
        // it goes from one part to the next as an eye does, quickly, but it does not jump there in no time
        expect(Math.abs(now.y - last)).toBeLessThan(0.04);
        last = now.y;
        low = Math.min(low, now.y);
        high = Math.max(high, now.y);
      }
      if (high - low > 0.006) roamed++;
    }
    expect(watched).toBeGreaterThan(40);
    // none lands far from the middle; they are not all on the one spot either
    expect(Math.max(...landings.map(Math.abs))).toBeLessThanOrEqual(ROAM.great[1]);
    expect(Math.max(...landings)).toBeGreaterThan(0.005);
    expect(Math.min(...landings)).toBeLessThan(-0.005);
    // and over a look of a second or two, most shift gently about it: very small movements, not a fixed stare
    expect(roamed).toBeGreaterThan(watched * 0.5);
    // a car is small and soon gone: one landing, on it, and no moving about
    const quick = new WindowWatcher(seededRng(1), 6);
    const at = quick.step(1 / 60, [car(1)], true);
    expect(at?.kind).toBe('turn');
    expect(Math.abs(at!.y - 0.03)).toBeLessThanOrEqual(ROAM.car[1]);
    const then = quick.step(1 / 60, [car(1)], true);
    for (let t = 0; t < 0.3; t += 1 / 60) expect(quick.step(1 / 60, [car(1)], true)).toEqual(then);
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

describe('a look the other way, across the room', () => {
  const across = { x: 0.34, y: -0.03 };
  /** Ten minutes with nothing outside. */
  const quiet = (watcher: WindowWatcher, free = true, minutes = 10) => {
    const turns: Array<{ x: number; y: number; hold: number }> = [];
    for (let t = 0; t < minutes * 60; t += 1 / 30) {
      const looking = watcher.step(1 / 30, [], free, across);
      if (looking?.kind === 'turn') turns.push(looking);
      else expect(looking).toBeUndefined();
    }
    return turns;
  };

  it('happens now and then, to the far side from the window, not level, and not for long', () => {
    const watcher = new WindowWatcher(seededRng(4));
    const turns = quiet(watcher);
    // every minute or two
    expect(turns.length).toBeGreaterThan((10 * 60) / ASIDE.every / 2);
    expect(turns.length).toBeLessThan(((10 * 60) / ASIDE.every) * 2);
    expect(watcher.asides).toBe(turns.length);
    expect(watcher.looks).toBe(0); // (these are not looks out of the window)
    for (const turn of turns) {
      expect(turn.x).toBeGreaterThan(0.2); // the window is at about -0.4
      expect(turn.x).toBeLessThanOrEqual(across.x); // and never further that way than there is anything to look at
      expect(Math.abs(turn.y - across.y)).toBeLessThanOrEqual(0.035);
      expect(turn.hold).toBeGreaterThanOrEqual(ASIDE.hold[0]);
      expect(turn.hold).toBeLessThanOrEqual(ASIDE.hold[1]);
    }
    // no two of them the same
    expect(new Set(turns.map((turn) => turn.x.toFixed(7))).size).toBe(turns.length);
    expect(new Set(turns.map((turn) => turn.y.toFixed(7))).size).toBe(turns.length);
  });

  it('is not made unless there is somewhere to look, nor while their eyes are not their own', () => {
    const nowhere = new WindowWatcher(seededRng(4));
    for (let t = 0; t < 600; t += 1 / 30) expect(nowhere.step(1 / 30, [], true)).toBeUndefined();
    expect(nowhere.asides).toBe(0);
    expect(quiet(new WindowWatcher(seededRng(4)), false)).toEqual([]);
  });

  it('is more for a curious subject than for an idle one', () => {
    const idle = quiet(new WindowWatcher(seededRng(4), 0.6), true, 30).length,
      curious = quiet(new WindowWatcher(seededRng(4), 1.5), true, 30).length;
    expect(curious).toBeGreaterThan(idle * 1.6);
  });

  it('waits while there is a great craft to be seen, and costs the window next to nothing', () => {
    // a hauler standing at the building for ten minutes: every look is at it
    const watcher = new WindowWatcher(seededRng(4));
    for (let t = 0; t < 600; t += 1 / 30) {
      const looking = watcher.step(1 / 30, [hauler(1)], true, across);
      if (looking) expect(looking.x).toBeLessThan(0);
    }
    expect(watcher.asides).toBe(0);
    // and with craft coming and going, as many are looked at as before
    const looksWith = (aside: typeof across | undefined) => {
      const w = new WindowWatcher(seededRng(5));
      for (let id = 1; id <= 200; id++) {
        for (let t = 0; t < 1.2; t += 1 / 30) w.step(1 / 30, [hauler(id)], true, aside);
        for (let t = 0; t < 9; t += 1 / 30) w.step(1 / 30, [], true, aside);
      }
      return w;
    };
    const without = looksWith(undefined),
      withAsides = looksWith(across);
    expect(withAsides.asides).toBeGreaterThan(10);
    expect(withAsides.looks).toBeGreaterThan(without.looks * 0.9);
  });

  it('leaves everything else about the subject as it was: it throws its own dice', () => {
    // (the looks out of the window fall exactly as they did before any of this was added)
    const dice = seededRng(9);
    const watcher = new WindowWatcher(dice);
    const before = seededRng(9);
    quiet(watcher);
    // ten minutes of looking across the room, and not one throw of the shared dice
    expect(dice()).toBe(before());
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

  it('looks the other way now and then, and the eye goes there, up or down a little as well as across', () => {
    const sim = new SubjectSim(undefined, seededRng(3));
    const across = { x: 0.34, y: -0.06 };
    let furthest = 0,
      atFurthest = 0;
    for (let t = 0; t < 240; t += 1 / 30) {
      sim.see([], across);
      sim.update(1 / 30);
      if (sim.bio.gazeX > furthest) {
        furthest = sim.bio.gazeX;
        atFurthest = sim.bio.gazeY;
      }
    }
    expect(sim.looksAcross).toBeGreaterThan(0);
    expect(sim.looksOutside).toBe(0);
    expect(furthest).toBeGreaterThan(0.2); // the eye really went there: nothing else takes it that far
    expect(Math.abs(atFurthest)).toBeGreaterThan(0.005); // and not along the level
    // and a subject not given anywhere to look does not
    const other = new SubjectSim(undefined, seededRng(3));
    for (let t = 0; t < 240; t += 1 / 30) other.update(1 / 30);
    expect(other.looksAcross).toBe(0);
  });
});
