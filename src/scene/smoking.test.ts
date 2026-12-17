import { describe, expect, it } from 'vitest';
import { seededRng } from '../sim/rng';
import { PUFFS } from './Breath';
import { BURNS, Cigarette, DRAG_SECONDS, FLAME_SECONDS, PUFF_EVERY, PULLS, URGE, urgeWaits } from './Cigarette';

// The cigarette, as whoever plays the subject has it smoked (sim/state.ts): how much, how, put out and lit.

/** Let time pass. What came of it: when smoke was let out and how, the pulls taken unasked, what was lit and what went out. */
function smoke(cigarette: Cigarette, seconds: number, free = true, step = 1 / 30) {
  const out: Array<{ at: number; kind: string }> = [];
  let pulls = 0,
    lit = 0;
  const went: boolean[] = [];
  cigarette.onExhale = (kind) => out.push({ at: t, kind });
  cigarette.onDrag = () => pulls++;
  cigarette.onLight = () => lit++;
  cigarette.onOut = (putOut) => went.push(putOut);
  let t = 0;
  for (; t < seconds; t += step) cigarette.update(step, free);
  return { out, pulls, lit, went };
}

describe('how much they are at it', () => {
  it('sets how long they wait between pulls: the usual at a half, far less at the top, far more at the bottom', () => {
    expect(urgeWaits(0.5)).toBeCloseTo(1);
    expect(urgeWaits(1)).toBeCloseTo(1 / URGE.span);
    expect(urgeWaits(URGE.forgets)).toBeCloseTo(URGE.span, 0);
    for (let u = URGE.forgets; u < 1; u += 0.1) expect(urgeWaits(u + 0.1)).toBeLessThan(urgeWaits(u));
    // (forgotten between the fingers: all but never)
    expect(urgeWaits(0)).toBeGreaterThan(2 * URGE.span);
    // and even one who is hardly ever without it leaves the room some air
    expect(PUFF_EVERY[0] * urgeWaits(1)).toBeGreaterThan(12);
  });

  it('is how often they pull on it, left to themselves', () => {
    const pulls = (urge: number | undefined) => {
      const cigarette = new Cigarette(seededRng(4));
      cigarette.light(true);
      cigarette.setUrge(urge);
      return smoke(cigarette, 900, true, 0.1).out.length;
    };
    const [forgotten, some, usual, hard, unsaid] = [0, 0.25, 0.5, 1, undefined].map(pulls);
    expect(forgotten).toBeLessThanOrEqual(3);
    expect(some).toBeLessThan(usual);
    expect(hard).toBeGreaterThan(1.8 * usual);
    // (where nobody has said, it is as it always was)
    expect(unsaid).toBe(usual);
  });

  it('brings the pull they were waiting to take nearer when it rises, and puts it off when it falls', () => {
    const next = (urge: number) => {
      const cigarette = new Cigarette(seededRng(9));
      cigarette.light(true);
      cigarette.setUrge(0.5);
      smoke(cigarette, 2);
      cigarette.setUrge(urge);
      return smoke(cigarette, 200).out[0].at;
    };
    expect(next(1)).toBeLessThan(next(0.5));
    expect(next(0.2)).toBeGreaterThan(next(0.5));
  });
});

describe('the ways of taking a pull', () => {
  it('are a long one, short hard ones and an ordinary one: each let out its own way, after its own time', () => {
    expect(PULLS.long.takes).toBeGreaterThan(1.5 * DRAG_SECONDS);
    expect(PULLS.quick.takes).toBeLessThan(0.7 * DRAG_SECONDS);
    expect(PUFFS.long.lasts).toBeGreaterThan(1.5 * PUFFS.plain.lasts);
    expect(PUFFS.long.speed).toBeLessThan(PUFFS.plain.speed);
    for (const [how, kind] of [
      ['drag', 'idle'],
      ['long', 'long'],
      ['quick', 'nervous'],
    ] as const) {
      const cigarette = new Cigarette(seededRng(1));
      // (one whose own way is to let it go without blowing)
      cigarette.light(true, 'idle', false);
      expect(cigarette.pull(how)).toBe(PULLS[how].takes);
      const { out } = smoke(cigarette, 4);
      expect(out).toHaveLength(1);
      expect(out[0].kind).toBe(kind);
      expect(out[0].at).toBeCloseTo(PULLS[how].takes, 0);
    }
  });

  it('is the way they go on smoking between questions, until they are asked for another', () => {
    const cigarette = new Cigarette(seededRng(6));
    cigarette.light(true, 'plain', false);
    cigarette.pull('quick');
    expect(cigarette.way).toBe('quick');
    expect(new Set(smoke(cigarette, 300).out.map((o) => o.kind))).toEqual(new Set(['nervous']));
    cigarette.pull('drag');
    expect(new Set(smoke(cigarette, 150).out.map((o) => o.kind))).toEqual(new Set(['plain']));
    // (a new subject starts as their file has them)
    cigarette.light(true, 'plain', false);
    expect(cigarette.way).toBe('drag');
    expect(cigarette.urge).toBeUndefined();
  });
});

describe('a cigarette', () => {
  it('burns down, faster for being pulled on, and is then out', () => {
    // eight minutes left alone, or a dozen pulls or so
    expect(1 / BURNS.resting).toBeGreaterThan(300);
    const each = DRAG_SECONDS * BURNS.pulled;
    expect(1 / each).toBeGreaterThan(8);
    expect(1 / each).toBeLessThan(25);
    const cigarette = new Cigarette(seededRng(2));
    cigarette.light(true);
    const before = cigarette.left;
    cigarette.pull('long');
    smoke(cigarette, 3);
    expect(before - cigarette.left).toBeCloseTo(3 * BURNS.resting + PULLS.long.takes * BURNS.pulled, 2);
  });

  it('is followed by another, by one who is still at it: lit as they next reach for it', () => {
    const cigarette = new Cigarette(seededRng(2));
    cigarette.light(true);
    cigarette.setUrge(0.8);
    const { out, lit, went } = smoke(cigarette, 1500, true, 0.1);
    expect(lit).toBeGreaterThanOrEqual(2);
    // (each went out of itself: nobody put it out)
    expect(went.length).toBeGreaterThanOrEqual(lit);
    expect(went.every((putOut) => !putOut)).toBe(true);
    // and the smoking goes on across it without a long gap: lighting one is a pull on it
    for (let i = 1; i < out.length; i++)
      expect(out[i].at - out[i - 1].at).toBeLessThan(urgeWaits(0.8) * PUFF_EVERY[1] + 2 * DRAG_SECONDS + 0.5);
  });

  it('is not, by one who has all but forgotten it: nor while they are in the middle of an answer', () => {
    const idle = new Cigarette(seededRng(2));
    idle.light(true);
    idle.setUrge(URGE.another - 0.1);
    const left = smoke(idle, 2400, true, 0.1);
    expect(left.went).toEqual([false]);
    expect(left.lit).toBe(0);
    expect(idle.lit).toBe(false);
    const busy = new Cigarette(seededRng(2));
    busy.light(true);
    busy.setUrge(1);
    expect(smoke(busy, 900, false, 0.1).lit).toBe(0);
    expect(busy.lit).toBe(false);
  });

  it('can be put out, and stays out until one is lit or a pull is asked for', () => {
    const cigarette = new Cigarette(seededRng(3));
    cigarette.light(true);
    cigarette.setUrge(1);
    smoke(cigarette, 1);
    cigarette.stub();
    const after = smoke(cigarette, 600, true, 0.1);
    expect(cigarette.lit).toBe(false);
    expect(after.out).toHaveLength(0);
    expect(after.lit).toBe(0);
    expect(cigarette.ember).toBeLessThan(0.01);
    // (put out twice, it is put out once)
    let outs = 0;
    cigarette.onOut = () => outs++;
    cigarette.stub();
    expect(outs).toBe(0);
    // asked for a pull with none alight, they light one: and the lighting of it is the pull
    let lights = 0;
    cigarette.onLight = () => lights++;
    expect(cigarette.pull('long')).toBe(DRAG_SECONDS);
    expect(lights).toBe(1);
    expect(cigarette.lit).toBe(true);
    expect(cigarette.left).toBe(1);
    expect(cigarette.way).toBe('long');
  });

  it('is lit with a flame, which is brief, and drawn on as it is lit', () => {
    const cigarette = new Cigarette(seededRng(3));
    // (one who came in without one alight, and has a packet in a pocket)
    cigarette.light(false, 'plain', false);
    expect(smoke(cigarette, 300, true, 0.1).out).toHaveLength(0);
    expect(cigarette.strike()).toBe(DRAG_SECONDS);
    expect(cigarette.flame).toBe(1);
    // (one that is alight is not lit again)
    expect(cigarette.strike()).toBe(0);
    const first = smoke(cigarette, 0.3);
    expect(cigarette.flame).toBeGreaterThan(0.4);
    expect(cigarette.ember).toBeGreaterThan(0.3);
    expect(first.out).toHaveLength(0);
    const then = smoke(cigarette, DRAG_SECONDS);
    expect(cigarette.flame).toBe(0);
    expect(FLAME_SECONDS).toBeLessThan(DRAG_SECONDS);
    expect(then.out.map((o) => o.kind)).toEqual(['plain']);
    // and from then on it is smoked like any other
    expect(smoke(cigarette, 200, true, 0.1).out.length).toBeGreaterThanOrEqual(1);
  });
});
