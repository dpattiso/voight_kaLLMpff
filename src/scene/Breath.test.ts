import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  BREATH,
  BREATH_ATLAS,
  BREATH_BOX,
  BREATH_GRID,
  BREATH_SOLIDS,
  BreathFluid,
  PUFFS,
  PUFF_KINDS,
  THREAD,
  breathLookup,
} from './Breath';
import { SUBJECT } from './layout';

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
    BEHIND = new THREE.Vector3(2.2, 3.4, -4.2);
  const fluid = () => new BreathFluid(MOUTH, BEHIND);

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

  it('is blown behind the machine, and not at its screen', () => {
    const [jet] = fluid().jetsFor('plain', 0.5);
    // (the screen faces the room at z 1.8, and the housing behind it goes back to -0.9 and across to x 3)
    // by the time the breath has come level with the housing's right side it is well behind its back
    const reaches = (MOUTH.x - 3.0) / -jet.way.x;
    expect(MOUTH.z + jet.way.z * reaches).toBeLessThan(-0.9);
    expect(jet.way.z).toBeLessThan(-0.7);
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
  it('keeps the air worked out for as long as it burns, and its smoke is a thread beside a breath', () => {
    const f = new BreathFluid(new THREE.Vector3(6.7, 3.1, 2.4), new THREE.Vector3(2.2, 3.4, -4.2));
    expect(f.active).toBe(false);
    f.setThread(new THREE.Vector3(3.0, 0.3, 2.9));
    expect(f.active).toBe(true);
    f.setThread();
    expect(f.active).toBe(false);
    // a twentieth of the smoke of a breath, from a narrower place, and warm enough to climb
    expect(THREAD.smoke).toBeLessThan(PUFFS.plain.smoke / 15);
    expect(THREAD.wide).toBeLessThan(PUFFS.plain.wide / 2);
    expect(THREAD.warmth / THREAD.smoke).toBeGreaterThan(PUFFS.plain.warmth / PUFFS.plain.smoke);
    // and the ashtray is inside the block: its floor is the table top
    expect(BREATH_BOX.min.y).toBe(0);
  });
});
