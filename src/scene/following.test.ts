import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FOLLOWS_MOST, viewOf } from './following';
import { buildFurniture, STANDS } from './Furniture';
import { LENS, SUBJECT, TABLE } from './layout';
import { TABLE_TOP } from './Table';

describe('the subject, in the room', () => {
  const furniture = buildFurniture(new THREE.Scene());

  it('sits with the left eye where the lens is set to look', () => {
    furniture.pose(0, 0, 0);
    expect(furniture.eye.distanceTo(SUBJECT)).toBeLessThan(1e-6);
  });

  it('gets up: the eye goes up and round toward the examiner, and comes back down', () => {
    furniture.pose(1, 0, 0);
    const up = furniture.eye.clone();
    expect(up.y - SUBJECT.y).toBeGreaterThan(2.5);
    expect(up.y - SUBJECT.y).toBeLessThan(4);
    // (the examiner is round to the subject's left, which is the low side of x and the high side of z)
    expect(up.x).toBeLessThan(SUBJECT.x);
    furniture.pose(0.5, 0, 0);
    expect(furniture.eye.y).toBeGreaterThan(SUBJECT.y);
    expect(furniture.eye.y).toBeLessThan(up.y);
    furniture.pose(0, 0, 0);
    expect(furniture.eye.distanceTo(SUBJECT)).toBeLessThan(1e-6);
    expect(STANDS.chair).toBeGreaterThan(0);
  });

  it('leans on the table with both hands, and they are on it', () => {
    furniture.pose(1, 0, 0);
    const fists = furniture.sitter.children.filter(
      (o) => (o as THREE.Mesh).geometry?.type === 'SphereGeometry' && o.scale.x === 1,
    );
    expect(fists).toHaveLength(2);
    for (const fist of fists) {
      expect(fist.position.x).toBeLessThan(TABLE.right);
      expect(fist.position.z).toBeLessThan(TABLE.near);
      expect(fist.position.y).toBeGreaterThan(TABLE_TOP);
      expect(fist.position.y).toBeLessThan(TABLE_TOP + 1);
    }
    furniture.pose(0, 0, 0);
    for (const fist of fists) expect(fist.position.y).toBeLessThan(TABLE_TOP);
  });

  it('shows what it has in its hand only once that is out', () => {
    const pistol = furniture.sitter.children.find((o) => o.type === 'Group')!;
    furniture.pose(0, 1, 0);
    expect(pistol.visible).toBe(false);
    furniture.pose(0, 0, 1);
    expect(pistol.visible).toBe(true);
    furniture.pose(0, 0, 0);
    expect(pistol.visible).toBe(false);
  });
});

describe('what the lens makes of an eye that has left its place', () => {
  it('is nothing, with the eye in the chair and the lens where it is kept', () => {
    const seen = viewOf(SUBJECT, LENS);
    expect(seen.up).toBeCloseTo(0);
    expect(seen.round).toBeCloseTo(0);
    expect(seen.near).toBeCloseTo(1);
  });

  it('is a look from further below and further off, held to what the picture of the eye can stand', () => {
    const eye = SUBJECT.clone().add(new THREE.Vector3(-0.6, 3.1, 0.4));
    const left = viewOf(eye, LENS);
    expect(left.up).toBe(FOLLOWS_MOST.up);
    expect(left.near).toBeLessThan(1);
    expect(Math.abs(left.round)).toBeLessThanOrEqual(FOLLOWS_MOST.round);
    // a lens that has gone some of the way after it looks from less far below than one that has not moved
    const part = viewOf(
      SUBJECT.clone().add(new THREE.Vector3(0, 1.2, 0)),
      LENS.clone().add(new THREE.Vector3(0, 0.8, 0)),
    );
    const none = viewOf(SUBJECT.clone().add(new THREE.Vector3(0, 1.2, 0)), LENS);
    expect(part.up).toBeGreaterThan(0);
    expect(part.up).toBeLessThan(none.up);
  });
});
