import { describe, expect, it } from 'vitest';
import { PUPIL_LOCK, PupilLock } from './pupilLock';
import { EYE_AIR, SMOKE_SEEN, smokeHides } from './EyeSmoke';
import { eyeFragment } from './eyeShader';
import { scopeFragment } from './scopeShader';
import { seededRng } from '../sim/rng';

/** Take a lock on by so long, in steps of a thirtieth of a second, with the pupil hidden so much. */
function run(lock: PupilLock, seconds: number, hidden: number, inShot = true): void {
  for (let t = 0; t < seconds - 1e-9; t += 1 / 30) lock.update(1 / 30, hidden, inShot);
}

describe("the machine's hold on the pupil", () => {
  it('has the pupil of an eye that is at the lens with nothing in front of it', () => {
    const lock = new PupilLock(seededRng(1));
    run(lock, 10, 0);
    expect(lock.locked).toBe(true);
    // a wisp across it is not enough to lose it
    run(lock, 10, PUPIL_LOCK.losesAt - 0.1);
    expect(lock.locked).toBe(true);
  });

  it('loses it when smoke is blown across the lens, and has it back a moment after the smoke has cleared', () => {
    const lock = new PupilLock(seededRng(2));
    // (not at the first flicker of it: it must be gone for a moment)
    run(lock, PUPIL_LOCK.letsGo / 2, 0.9);
    expect(lock.locked).toBe(true);
    run(lock, PUPIL_LOCK.letsGo, 0.9);
    expect(lock.locked).toBe(false);
    // for as long as the smoke is there, it has not got it
    run(lock, 6, 0.9);
    expect(lock.locked).toBe(false);
    // thinning smoke that still hides a good part of it does not give it back
    run(lock, 3, (PUPIL_LOCK.findsAt + PUPIL_LOCK.losesAt) / 2);
    expect(lock.locked).toBe(false);
    // clear, it must see the pupil steadily before it says it has it
    run(lock, PUPIL_LOCK.finds / 2, 0);
    expect(lock.locked).toBe(false);
    run(lock, PUPIL_LOCK.finds, 0);
    expect(lock.locked).toBe(true);
    // (it is harder to get back than to keep: so smoke hanging about the edge of enough does not make it chatter)
    expect(PUPIL_LOCK.findsAt).toBeLessThan(PUPIL_LOCK.losesAt);
  });

  it('loses it when the eye is out of the picture, whatever else, and has it back when the eye is', () => {
    const lock = new PupilLock(seededRng(3));
    run(lock, 1, 0, false);
    expect(lock.locked).toBe(false);
    run(lock, 5, 0, false);
    expect(lock.locked).toBe(false);
    run(lock, 1, 0, true);
    expect(lock.locked).toBe(true);
  });

  it('goes hunting while it has nothing: from one thing to another about the eyepiece, never still', () => {
    const lock = new PupilLock(seededRng(4));
    run(lock, 0.5, 1);
    const places = new Set<string>();
    let moved = 0;
    for (let i = 0; i < 300; i++) {
      const was = { ...lock.taken };
      lock.update(1 / 30, 1, true);
      const { x, y, r } = lock.taken;
      // within the eyepiece, with a little room for what it is on to drift
      expect(Math.hypot(x, y)).toBeLessThan(PUPIL_LOCK.reach + PUPIL_LOCK.drifts * PUPIL_LOCK.stays[1] + 1e-6);
      expect(r).toBeGreaterThanOrEqual(PUPIL_LOCK.sizes[0]);
      expect(r).toBeLessThanOrEqual(PUPIL_LOCK.sizes[1]);
      if (r !== was.r) places.add(`${x.toFixed(3)},${y.toFixed(3)}`);
      if (x !== was.x || y !== was.y) moved++;
    }
    // ten seconds of it: a good many things taken for a pupil, and the caliper moving the whole time
    expect(places.size).toBeGreaterThan(15);
    expect(places.size).toBeLessThan(90);
    expect(moved).toBe(300);
    // and with the pupil back, it is on the pupil again and hunts no more
    run(lock, 1, 0);
    const held = { ...lock.taken };
    run(lock, 1, 0);
    expect(lock.locked).toBe(true);
    expect(lock.taken).toEqual(held);
  });

  it('starts each subject with the pupil in hand', () => {
    const lock = new PupilLock(seededRng(5));
    run(lock, 2, 1, false);
    expect(lock.locked).toBe(false);
    lock.reset();
    expect(lock.locked).toBe(true);
    // (and has to lose it afresh)
    run(lock, PUPIL_LOCK.letsGo / 2, 1);
    expect(lock.locked).toBe(true);
  });
});

describe('what smoke hides of the eye from the lens', () => {
  const middle = { x: 0, y: 0 };

  it('is reckoned from the same sheets of smoke as the picture is drawn with', () => {
    const list = (name: string) =>
      new RegExp(`const float ${name}\\[5\\] = float\\[5\\]\\(([^)]+)\\);`)
        .exec(eyeFragment)![1]
        .split(',')
        .map(Number);
    expect(list('SMOKE_AT')).toEqual(SMOKE_SEEN.at);
    expect(list('SMOKE_SHARE')).toEqual(SMOKE_SEEN.share);
    const from = [
      ...eyeFragment
        .match(/const vec2 SMOKE_FROM\[5\] = vec2\[5\]\((.+)\);/)![1]
        .matchAll(/vec2\(([-\d.]+), ([-\d.]+)\)/g),
    ];
    expect(from.map((m) => [Number(m[1]), Number(m[2])])).toEqual(SMOKE_SEEN.from);
    expect(Number(/const float SMOKE_HIDES = ([\d.]+);/.exec(eyeFragment)![1])).toBe(SMOKE_SEEN.hides);
    expect(Number(/const float SMOKE_BLURS = ([\d.]+);/.exec(eyeFragment)![1])).toBe(SMOKE_SEEN.blurs);
    const fogs = /const vec3 LENS_FOGS = vec3\(([\d.]+), ([\d.]+), ([\d.]+)\);/.exec(eyeFragment)!.map(Number);
    expect([fogs[1], fogs[3]]).toEqual(SMOKE_SEEN.fogs);
  });

  it('is nothing in clear air, nearly everything in a thick breath, and more the thicker', () => {
    expect(smokeHides(() => 0, middle, middle)).toBe(0);
    const thin = smokeHides(() => 0.06, middle, middle);
    const some = smokeHides(() => 0.5, middle, middle);
    const thick = smokeHides(() => 3, middle, middle);
    expect(thin).toBeGreaterThan(0);
    expect(thin).toBeLessThan(PUPIL_LOCK.findsAt); // a wisp does not cost the machine the pupil
    expect(some).toBeGreaterThan(thin);
    expect(thick).toBeGreaterThan(some);
    expect(thick).toBeGreaterThan(0.95); // a breath sent at the lens does
    expect(thick).toBeLessThanOrEqual(1);
  });

  it('is what is in front of the place asked about, and not smoke off at the side of the picture', () => {
    // a knot of smoke on the sheet where the nearest sheet shows the middle of the picture
    const at = { u: (0 - EYE_AIR.min.x) / EYE_AIR.size.x, v: (0 - EYE_AIR.min.y) / EYE_AIR.size.y };
    const knot = (u: number, v: number) =>
      Math.hypot((u - at.u) * EYE_AIR.size.x, (v - at.v) * EYE_AIR.size.y) < 0.25 ? 4 : 0;
    const over = smokeHides(knot, middle, middle);
    const beside = smokeHides(knot, { x: 1.6, y: 0.3 }, middle);
    expect(over).toBeGreaterThan(0.5);
    expect(beside).toBeLessThan(over - 0.3);
  });
});

describe("the scope's caliper with no pupil to close on", () => {
  it('is told whether the machine has the pupil, and what it has closed on if not', () => {
    expect(scopeFragment).toMatch(/uniform float uLock;/);
    expect(scopeFragment).toMatch(/uniform vec3\s+uTaken;/);
    expect(scopeFragment).toContain('bool has = uLock > 0.5;');
    expect(scopeFragment).toContain('vec2 rides = has ? uIrisAt.xy : uTaken.xy;');
    expect(scopeFragment).toContain('pupil = has ? uPupilR : uTaken.z;');
  });

  it('reads nothing off what it has taken for one: two bars and a point', () => {
    // (the middle bar alone is the seventh: 0x40)
    expect(scopeFragment).toContain('int on = n < 0 ? 0x40 : LIT[clamp(n, 0, 9)];');
    expect(scopeFragment).toContain('figure(at, has ? int(floor(mm)) : -1)');
    expect(scopeFragment).toContain('has ? int(floor(fract(mm) * 10.0 + 1e-3)) : -1)');
  });

  it('shows no ring of hours and no sweep, for there is no iris to put them on, and flickers', () => {
    const lost = /else lit \+= hunts \* \(([^;]+)\);/.exec(scopeFragment)![1];
    expect(lost).toContain('arcs');
    expect(lost).toContain('jaws');
    expect(lost).not.toContain('hours');
    expect(lost).not.toContain('sweep');
    expect(scopeFragment).toMatch(/float hunts = [\d.]+ \+ [\d.]+ \* step\(0\.5, fract\(uTime \* [\d.]+\)\);/);
    // with the pupil in hand it is drawn as it always was, and put out while the lid is shut
    expect(scopeFragment).toContain(
      'if (has) lit += open * (0.20 * hours + 0.26 * lead + 0.34 * mark + 0.5 * arcs + 0.5 * jaws + 0.06 * sweep);',
    );
  });
});
