import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  BREATH,
  BREATH_ATLAS,
  BREATH_BOX,
  BREATH_GRID,
  BREATH_SOLIDS,
  BreathFluid,
  IDLE_ASIDE,
  PAST_THE_LENS,
  PUFFS,
  PUFF_KINDS,
  THREAD,
  breathLookup,
} from './Breath';
import { LENS, SUBJECT, SUBJECT_BACK } from './layout';
import { THREAD_ATLAS, THREAD_BOX, THREAD_EVERY, THREAD_GRID, THREAD_SMOKE, ThreadFluid } from './Thread';

describe('the block of air a breath of smoke is worked out in', () => {
  it('is cut into near-cubes of a centimetre or so, and kept as tiles in one picture', () => {
    const cell = BREATH_BOX.size.clone().divide(new THREE.Vector3(BREATH_GRID.x, BREATH_GRID.y, BREATH_GRID.z));
    // (the room's unit is a tenth of a metre)
    for (const side of cell.toArray()) {
      expect(side * 10).toBeGreaterThan(0.8);
      expect(side * 10).toBeLessThan(1.6);
    }
    expect(Math.max(...cell.toArray()) / Math.min(...cell.toArray())).toBeLessThan(1.05);
    // every layer has a tile, and the picture is not a monster
    expect(BREATH_GRID.tilesX * BREATH_GRID.tilesY).toBeGreaterThanOrEqual(BREATH_GRID.z);
    expect(BREATH_ATLAS.width).toBe(BREATH_GRID.x * BREATH_GRID.tilesX);
    expect(BREATH_ATLAS.height).toBe(BREATH_GRID.y * BREATH_GRID.tilesY);
    expect(BREATH_ATLAS.width * BREATH_ATLAS.height).toBeLessThan(600000);
    expect(breathLookup).toContain(
      `const vec3 GRID = vec3(${BREATH_GRID.x}.0, ${BREATH_GRID.y}.0, ${BREATH_GRID.z}.0);`,
    );
  });

  it("takes in the subject's mouth, the machine, and the air behind and beside it", () => {
    const max = BREATH_BOX.min.clone().add(BREATH_BOX.size);
    const mouth = new THREE.Vector3(SUBJECT.x - 0.3, SUBJECT.y - 0.9, SUBJECT.z - 0.1);
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(mouth[axis]).toBeGreaterThan(BREATH_BOX.min[axis] + 0.4);
      expect(mouth[axis]).toBeLessThan(max[axis] - 0.4);
    }
    // behind the housing of the main screen (whose back is at -0.9), and well past its left side
    expect(BREATH_BOX.min.z).toBeLessThan(-3);
    expect(BREATH_BOX.min.x).toBeLessThan(-3);
    // (it is the air about the subject, and would go with them if they were sat further along the table)
    expect(BREATH_BOX.min.x).toBeCloseTo(-3.6 + SUBJECT_BACK, 9);
    // and the machine stands in the air's way: its housing is one of the solids, and nothing is blown through it
    expect(BREATH_SOLIDS.length).toBeGreaterThanOrEqual(2);
    expect(
      BREATH_SOLIDS.some(
        ([least, most]) => least.x < 0.45 && most.x > 0.45 && most.y > 3 && least.z < 0 && most.z > 1.5,
      ),
    ).toBe(true);
    // the mouth itself is in clear air
    for (const [least, most] of BREATH_SOLIDS)
      expect(mouth.x > most.x || mouth.x < least.x || mouth.y > most.y || mouth.z > most.z || mouth.z < least.z).toBe(
        true,
      );
  });
});

describe('a breath, as it is blown', () => {
  const MOUTH = new THREE.Vector3(6.7, 3.1, 2.4),
    ASIDE = new THREE.Vector3(5.4, 3.4, -4.0);
  const fluid = () => new BreathFluid(MOUTH, ASIDE, LENS);

  it('comes on at once, is held, and tails off: over a second and a bit', () => {
    const lasts = PUFFS.plain.lasts;
    expect(BreathFluid.blowing(-0.1)).toBe(0);
    expect(BreathFluid.blowing(0)).toBe(0);
    expect(BreathFluid.blowing(0.2)).toBe(1);
    expect(BreathFluid.blowing(lasts / 2)).toBe(1);
    expect(BreathFluid.blowing(lasts - 0.1)).toBeGreaterThan(0);
    expect(BreathFluid.blowing(lasts - 0.1)).toBeLessThan(0.5);
    expect(BreathFluid.blowing(lasts + 0.01)).toBe(0);
    expect(lasts).toBeGreaterThan(0.8);
    expect(lasts).toBeLessThan(2.5);
  });

  it('is sent aside by anybody with manners: clear of the lens, and nowhere near the screens', () => {
    const [jet] = fluid().jetsFor('plain', 0.5, 'aside');
    // the lens looks at the subject's eye straight down the way a breath would otherwise go
    const sight = LENS.clone().sub(MOUTH).normalize();
    const off = (Math.acos(jet.way.dot(sight)) * 180) / Math.PI;
    expect(off).toBeGreaterThan(25);
    // level with the lens, the middle of the breath is well off to one side of it: further than the breath is wide
    const reach = LENS.clone().sub(MOUTH).dot(jet.way);
    const passes = MOUTH.clone().addScaledVector(jet.way, reach);
    expect(passes.distanceTo(LENS)).toBeGreaterThan(1.5);
    // and it goes back into the room, not forward over the table at the screens (which face the room at z 1.8)
    expect(jet.way.z).toBeLessThan(-0.8);
    expect(passes.x).toBeGreaterThan(LENS.x);
  });

  it('is blown straight at the lens by those who mean it', () => {
    const [jet] = fluid().jetsFor('plain', 0.5, 'lens');
    const toLens = LENS.clone().sub(MOUTH).normalize();
    expect(jet.way.dot(toLens)).toBeGreaterThan(0.999);
    // the nervous one's puffs, at the lens, are still all about it
    for (const t of [0.1, 0.6, 1.1]) {
      const puff = fluid().jetsFor('nervous', t, 'lens')[0];
      if (puff) expect(puff.way.dot(toLens)).toBeGreaterThan(0.9);
    }
  });

  it('keeps smoke that is simply let go, or let down the nose, off the eyes unless it is meant for the lens', () => {
    const f = fluid();
    const sight = LENS.clone().sub(MOUTH).setY(0).normalize();
    const side = (p: THREE.Vector3) => p.clone().sub(MOUTH).setY(0).cross(sight).y; // which side of the face
    const [aside] = f.jetsFor('idle', 1, 'aside'),
      [atLens] = f.jetsFor('idle', 1, 'lens');
    // let go from the corner of the mouth away from the lens's line, to climb beside the face
    expect(aside.at.distanceTo(MOUTH)).toBeCloseTo(IDLE_ASIDE, 6);
    expect(atLens.at.distanceTo(MOUTH)).toBeLessThan(1e-9);
    expect(Math.sign(side(aside.at))).toBe(Math.sign(side(ASIDE)));
    // and the nose's two streams lean the same way
    const lean = (jets: ReturnType<BreathFluid['jetsFor']>) => jets[0].way.clone().add(jets[1].way).setY(0);
    const turned = lean(f.jetsFor('nose', 0.6, 'aside')),
      square = lean(f.jetsFor('nose', 0.6, 'lens'));
    expect(turned.clone().sub(square).dot(aside.at.clone().sub(MOUTH))).toBeGreaterThan(0.1);
  });

  it('does not let what was blown at the lens go on into the middle of the room', () => {
    // from the lens on, and everywhere but well to its right, smoke is thinned away: most of it within a second
    expect(Math.exp(-PAST_THE_LENS.thins)).toBeLessThan(0.05);
    // a breath sent aside goes further to the right than that, and is left alone
    expect(ASIDE.x - LENS.x).toBeGreaterThan(PAST_THE_LENS.right + 0.3);
  });

  it('is short hard puffs from a nervous smoker: several, quick, narrow, each a little differently aimed', () => {
    const { lasts, puffs, speed, wide } = PUFFS.nervous;
    expect(puffs).toBeGreaterThanOrEqual(2);
    expect(speed).toBeGreaterThan(1.3 * PUFFS.plain.speed);
    expect(wide).toBeLessThan(PUFFS.plain.wide);
    // on, off, on: there is a catch of the breath between them
    const each = lasts / puffs;
    let starts = 0,
      was = 0;
    for (let t = 0; t <= lasts; t += 0.01) {
      const now = BreathFluid.blowing(t, 'nervous');
      if (now > 0 && was === 0) starts++;
      was = now;
    }
    expect(starts).toBe(puffs);
    expect(BreathFluid.blowing(0.9 * each, 'nervous')).toBe(0);
    const f = fluid();
    const first = f.jetsFor('nervous', 0.3 * each)[0],
      last = f.jetsFor('nervous', (puffs - 1 + 0.3) * each)[0];
    expect(first.way.distanceTo(last.way)).toBeGreaterThan(0.1);
  });

  it('is not blown at all by one who does not care: let go, slowly and widely, to rise', () => {
    const [jet] = fluid().jetsFor('idle', 1);
    expect(PUFFS.idle.speed).toBeLessThan(0.3 * PUFFS.plain.speed);
    expect(PUFFS.idle.wide).toBeGreaterThan(1.4 * PUFFS.plain.wide);
    expect(PUFFS.idle.lasts).toBeGreaterThan(1.5 * PUFFS.plain.lasts);
    // it goes up more than along, and is warm, so that it rises round the face as a cloud
    expect(jet.way.y).toBeGreaterThan(0.7);
    expect(PUFFS.idle.warmth / PUFFS.idle.smoke).toBeGreaterThan(2 * (PUFFS.plain.warmth / PUFFS.plain.smoke));
  });

  it('comes down through the nose as two streams, side by side, going downward', () => {
    const jets = fluid().jetsFor('nose', 0.6);
    expect(jets.length).toBe(2);
    const [left, right] = jets;
    // a little apart, level with each other, above the mouth
    expect(left.at.distanceTo(right.at)).toBeGreaterThan(0.2);
    expect(left.at.distanceTo(right.at)).toBeLessThan(0.5);
    expect(left.at.y).toBeCloseTo(right.at.y, 6);
    expect(left.at.y).toBeGreaterThan(MOUTH.y);
    for (const jet of jets) {
      expect(jet.way.y).toBeLessThan(-0.7); // more down than anything
      // down and forward together: some fifty degrees below level, to travel at forty-five with its warmth lifting it
      const below = (Math.atan2(-jet.way.y, Math.hypot(jet.way.x, jet.way.z)) * 180) / Math.PI;
      expect(below).toBeGreaterThan(44);
      expect(below).toBeLessThan(56);
      // blown, not let fall: faster than breath let go, and not so warm that it turns up at once
      expect(jet.speed).toBeGreaterThan(4);
      expect(PUFFS.nose.warmth).toBeLessThan(PUFFS.plain.warmth);
      expect(jet.wide).toBeLessThan(PUFFS.plain.wide);
    }
    // (and they part a little as they go)
    expect(left.way.distanceTo(right.way)).toBeGreaterThan(0.1);
  });

  it('lets nothing out once the breath is over, whatever kind it was', () => {
    const f = fluid();
    for (const kind of PUFF_KINDS) {
      expect(f.jetsFor(kind, PUFFS[kind].lasts + 0.05)).toEqual([]);
      expect(f.jetsFor(kind, 0.3 * (PUFFS[kind].lasts / PUFFS[kind].puffs)).length).toBeGreaterThan(0);
      // nothing leaves anybody faster than the fastest the air is allowed to go
      expect(PUFFS[kind].speed).toBeLessThanOrEqual(BREATH.speed);
    }
  });

  it('is kept from feeding on itself', () => {
    // (helping the air to keep turning is what makes curls; too much of it and the air ran away to a
    // hundred times the speed of the breath and flung the smoke out of the room)
    expect(BREATH.curls).toBeLessThan(4);
    expect(BREATH.curls).toBeGreaterThan(0);
    // one step of the sum never carries anything more than a few cells
    const cell = BREATH_BOX.size.x / BREATH_GRID.x;
    expect((1.5 * BREATH.speed * (1 / 24)) / cell).toBeLessThan(6.5);
  });

  it('hangs in the air for some while, and is let go before the block is put away', () => {
    const f = fluid();
    expect(f.active).toBe(false);
    f.exhale('nervous');
    expect(f.active).toBe(true);
    expect(BREATH.hangs).toBeGreaterThan(15);
    expect(BREATH.lastGoes).toBeLessThan(BREATH.hangs / 2);
    // by the time it is put away the quick letting-go has taken it down to a few parts in a hundred
    expect(Math.exp(-BREATH.lastGoes / (BREATH.lastGoes / 4))).toBeLessThan(0.03);
  });
});

describe('a cigarette left burning in the ashtray', () => {
  const tip = new THREE.Vector3(3.0, 0.3, 2.9);

  it("has a block of its own for its thread, five times as finely cut as the room's", () => {
    const room = BREATH_BOX.size.x / BREATH_GRID.x;
    const fine = THREAD_BOX.size.x / THREAD_GRID.x;
    expect(room / fine).toBeGreaterThan(4.5);
    expect(room / fine).toBeLessThan(5.6);
    // cubes across and up; from front to back, the way the examiner looks through it, three times as coarse
    const cell = THREAD_BOX.size.clone().divide(new THREE.Vector3(THREAD_GRID.x, THREAD_GRID.y, THREAD_GRID.z));
    expect(cell.y / cell.x).toBeGreaterThan(0.97);
    expect(cell.y / cell.x).toBeLessThan(1.03);
    expect(cell.z / cell.x).toBeGreaterThan(2.5);
    expect(cell.z / cell.x).toBeLessThan(3.5);
    expect(THREAD_GRID.tilesX * THREAD_GRID.tilesY).toBeGreaterThanOrEqual(THREAD_GRID.z);
    expect(THREAD_ATLAS.width * THREAD_ATLAS.height).toBeLessThan(800000);
    // (a block that size is not worked out every frame)
    expect(THREAD_EVERY).toBeGreaterThanOrEqual(3);
    // half a metre across, so that the smoke has room to drift and curl before it is let go; and thin from front to back
    expect(THREAD_BOX.size.x).toBeCloseTo(5, 9);
    expect(THREAD_BOX.size.y).toBeGreaterThan(2 * THREAD_BOX.size.z);
    // fifteen centimetres from front to back, most of it behind the lit end, the way the draught takes the smoke
    expect(THREAD_BOX.size.z).toBeGreaterThanOrEqual(1.4);
    expect(THREAD_BOX.back).toBeGreaterThan(0.55 * THREAD_BOX.size.z);
    expect(THREAD_BOX.back).toBeLessThan(THREAD_BOX.size.z - 0.3);
  });

  it('gives off a thread as thin as its lit end, which climbs slowly', () => {
    // three millimetres across (the room's unit is ten centimetres): a cell and a bit of its own block, a quarter of one of the room's
    expect(THREAD_SMOKE.wide * 100).toBeLessThanOrEqual(4);
    expect(THREAD_SMOKE.wide).toBeGreaterThan(THREAD_BOX.size.x / THREAD_GRID.x);
    expect(THREAD_SMOKE.wide * 100).toBeLessThan(3);
    expect(THREAD_SMOKE.wide).toBeLessThan(0.3 * (BREATH_BOX.size.x / BREATH_GRID.x));
    // ten centimetres a second at the most: not a jet (it was thirty and more, and looked like one)
    expect(THREAD_SMOKE.fastest).toBeLessThanOrEqual(1.2);
    expect(THREAD_SMOKE.speed).toBeLessThan(0.6);
    // the room's slow currents bend it, but far less than its own rising carries it: it leans, it is not swept flat
    expect(THREAD_SMOKE.currents).toBeGreaterThan(0);
    expect(THREAD_SMOKE.currents).toBeLessThan(0.2 * THREAD_SMOKE.fastest);
    // straight for the first hand's length, wavering above that
    // (straight for three centimetres, no more: it was ten, and stood up like a rod)
    expect(THREAD_SMOKE.wavers[0]).toBeLessThanOrEqual(0.35);
    expect(THREAD_SMOKE.wavers[0]).toBeGreaterThan(0.1);
    // and by six centimetres up the air has it altogether: it is drawn out into wisps and spread, not carried up as a column
    expect(THREAD_SMOKE.wavers[1]).toBeLessThanOrEqual(0.8);
    // The air that has it is a shut room's: its eddies come to rest in a few seconds and are pushed gently, so
    // that they never go faster than two or three centimetres a second (it was a gale: five times the push, and
    // nothing to stop it). What disturbs the smoke is the room's own air, when somebody breathes out across the table.
    expect(THREAD_SMOKE.rests).toBeLessThan(4);
    const eddies = THREAD_SMOKE.wanders * THREAD_SMOKE.rests * 1.6; // (the push, for as long as it lasts, at its strongest)
    expect(eddies).toBeLessThan(0.4);
    expect(eddies).toBeLessThan(0.5 * THREAD_SMOKE.fastest);
    expect(THREAD_SMOKE.currents).toBeLessThan(0.05);
    expect(THREAD_SMOKE.takes).toBeGreaterThan(0.2);
    // it keeps its warmth long enough to go on climbing to the top of its block (it lost it in three seconds, and hung)
    expect(THREAD_SMOKE.warmthFades).toBeGreaterThan(6);
    // and its smoke hangs about: a quarter of a minute and more
    expect(THREAD_SMOKE.fades).toBeGreaterThanOrEqual(18);
    expect(THREAD_SMOKE.wavers[1]).toBeGreaterThan(THREAD_SMOKE.wavers[0] + 0.2);
  });

  it("stands over the lit end, and hands its smoke on to the room's fluid at the top", () => {
    const room = new BreathFluid(new THREE.Vector3(6.7, 3.1, 2.4), new THREE.Vector3(5.4, 3.4, -4.0), LENS);
    const thread = new ThreadFluid(room, tip);
    // the lit end is inside the block, in the middle of it across and near the bottom
    // (with a quarter of a metre of the block either side of it: it has thinned away long before it comes to a side)
    expect(tip.x - thread.min.x).toBeCloseTo(THREAD_BOX.left, 9);
    expect(THREAD_BOX.left).toBeCloseTo(THREAD_BOX.size.x / 2, 9);
    expect(tip.z - thread.min.z).toBeCloseTo(THREAD_BOX.back, 9);
    expect(tip.y - thread.min.y).toBeCloseTo(THREAD_BOX.below, 9);
    // where it is let go is at the top, and inside the room's own block
    expect(thread.top.y).toBeGreaterThan(tip.y + 2.5);
    const roomTop = BREATH_BOX.min.y + BREATH_BOX.size.y;
    expect(thread.top.y).toBeLessThan(roomTop - 1);
    expect(room.active).toBe(false);
    room.setThread(thread.top);
    expect(room.active).toBe(true);
    room.setThread();
    expect(room.active).toBe(false);
    // what the room is given there is loose and slow: wider than the thread by far, and little of it
    expect(THREAD.wide).toBeGreaterThan(5 * THREAD_SMOKE.wide);
    expect(THREAD.smoke).toBeLessThan(PUFFS.plain.smoke / 20);
    expect(thread.on).toBe(false);
  });
});
