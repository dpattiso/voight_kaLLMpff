import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { LENS, roomToMachine } from '../scene/layout';
import { ARM, BODY, SENSOR, SHOULDER } from './body';

describe("the machine's bulk", () => {
  it('has a housing no wider than its screen needs, and a shoulder sloping down from it on the right', () => {
    const [w, h, d, x, y, z] = BODY.housing;
    const [sw, sh, sd, sx, sy, sz] = BODY.shoulder;
    // the shoulder begins where the housing ends, and ends at the base's edge; as deep as the housing, and flush with its face
    expect(sx - sw / 2).toBeCloseTo(x + w / 2, 9);
    expect(sx + sw / 2).toBeLessThanOrEqual(BODY.base[3] + BODY.base[0] / 2);
    expect(sd).toBe(d);
    expect(sz).toBe(z);
    expect(sy - sh / 2).toBe(0);
    // its block is low: under half the housing's height; and the slope comes down to it from near the housing's top
    expect(sh).toBeLessThan(0.5 * h);
    expect(SHOULDER.from).toBeGreaterThan(0.9 * (y + h / 2));
    expect(SHOULDER.from).toBeLessThanOrEqual(y + h / 2);
    // (steep: it loses more height than it has width)
    expect(SHOULDER.from - sh).toBeGreaterThan(sw);
  });

  it('has a block of keys behind the small monitors, on the base and within it', () => {
    const [w, h, d, x, y, z] = BODY.keys;
    const [bw, bh, bd, bx, , bz] = BODY.base;
    expect(y - h / 2).toBeCloseTo(bh, 9);
    expect(x - w / 2).toBeGreaterThan(bx - bw / 2);
    expect(z - d / 2).toBeGreaterThanOrEqual(bz - bd / 2 - 1e-9);
    // behind the monitors' bodies (which go back to -0.55), and clear of the housing beside it
    expect(z + d / 2).toBeLessThan(-0.55);
    expect(x + w / 2).toBeLessThan(BODY.housing[3] - BODY.housing[0] / 2 + 0.1);
  });

  it('carries its lens on one straight arm, hinged at the back corner of the base', () => {
    const foot = new THREE.Vector3(...ARM.foot),
      elbow = new THREE.Vector3(...ARM.elbow),
      lens = roomToMachine(LENS.clone());
    const [bw, bh, bd, bx, , bz] = BODY.base;
    // on the base's top, at its right edge, near the back
    expect(foot.y).toBeCloseTo(bh, 9);
    expect(foot.x).toBeCloseTo(bx + bw / 2, 9);
    expect(foot.z).toBeLessThan(bz - bd / 4);
    // (outside the bellows' box, which it stands beside)
    expect(foot.x).toBeGreaterThan(BODY.bellows[3] + BODY.bellows[0] / 2);
    // the link and the rod are in one line: the elbow is on the line from the hinge to the lens, well under half way along
    const whole = lens.clone().sub(foot);
    const part = elbow.clone().sub(foot);
    expect(part.angleTo(whole)).toBeLessThan(THREE.MathUtils.degToRad(2));
    expect(part.length() / whole.length()).toBeGreaterThan(0.25);
    expect(part.length() / whole.length()).toBeLessThan(0.5);
    // and it rises all the way: the lens is above the elbow, the elbow above the hinge
    expect(elbow.y).toBeGreaterThan(foot.y + 0.5);
    expect(lens.y).toBeGreaterThan(elbow.y + 0.5);
  });

  it('holds a small ball of a lens in the opening of a plate, on a block the rod comes up into', () => {
    // the lens is small in its opening, with room round it for the spokes that hold it
    expect(SENSOR.ball).toBeGreaterThan(0.1);
    expect(SENSOR.ball * 2).toBeLessThan(SENSOR.hole);
    // the opening is through the plate, with plate left above it and to one side
    expect(SENSOR.hole).toBeLessThan(SENSOR.plate - 0.1);
    // it is a plate: much wider than it is thick
    expect(SENSOR.thick * 6).toBeLessThan(2 * SENSOR.plate);
    // The block is back down the arm from the lens: clear of the plate, and well short of the elbow.
    const elbow = new THREE.Vector3(...ARM.elbow),
      lens = roomToMachine(LENS.clone());
    expect(SENSOR.block).toBeGreaterThan(SENSOR.plate * SENSOR.scale + 0.2);
    expect(SENSOR.block).toBeLessThan(0.55 * lens.distanceTo(elbow));
    // and the head is not too big for so short an arm: no wider than two thirds of the rod's length
    expect(2 * SENSOR.plate * SENSOR.scale).toBeLessThan(0.67 * lens.distanceTo(elbow));
  });
});
