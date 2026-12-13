import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BREATH, BREATH_ATLAS, BREATH_BOX, BREATH_GRID, BREATH_SOLIDS, BreathFluid, breathLookup } from './Breath';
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
  it('comes on at once, is held, and tails off: over a second and a bit', () => {
    expect(BreathFluid.blowing(-0.1)).toBe(0);
    expect(BreathFluid.blowing(0)).toBe(0);
    expect(BreathFluid.blowing(0.2)).toBe(1);
    expect(BreathFluid.blowing(BREATH.lasts / 2)).toBe(1);
    expect(BreathFluid.blowing(BREATH.lasts - 0.1)).toBeGreaterThan(0);
    expect(BreathFluid.blowing(BREATH.lasts - 0.1)).toBeLessThan(0.5);
    expect(BreathFluid.blowing(BREATH.lasts + 0.01)).toBe(0);
    expect(BREATH.lasts).toBeGreaterThan(0.8);
    expect(BREATH.lasts).toBeLessThan(2.5);
  });

  it('is kept from feeding on itself', () => {
    // (helping the air to keep turning is what makes curls; too much of it and the air ran away to a
    // hundred times the speed of the breath and flung the smoke out of the room)
    expect(BREATH.curls).toBeLessThan(4);
    expect(BREATH.curls).toBeGreaterThan(0);
    // one step of the sum never carries anything more than a couple of cells
    const cell = BREATH_BOX.size.x / BREATH_GRID.x;
    expect((1.5 * BREATH.speed * (1 / 30)) / cell).toBeLessThan(4);
  });

  it('hangs in the air for some while, and is let go before the block is put away', () => {
    const fluid = new BreathFluid(new THREE.Vector3(6.7, 3.1, 2.4), new THREE.Vector3(0.8, 3.3, -2.8));
    expect(fluid.active).toBe(false);
    fluid.exhale();
    expect(fluid.active).toBe(true);
    expect(BREATH.hangs).toBeGreaterThan(15);
    expect(BREATH.lastGoes).toBeLessThan(BREATH.hangs / 2);
    // by the time it is put away the quick letting-go has taken it down to a few parts in a hundred
    expect(Math.exp(-BREATH.lastGoes / (BREATH.lastGoes / 4))).toBeLessThan(0.03);
  });
});
