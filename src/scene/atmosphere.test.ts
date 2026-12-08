import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Ashtray } from './Ashtray';
import { Dust } from './Dust';

describe('the ashtray', () => {
  const ashtray = new Ashtray(3.85, 0.7);

  it('stands on the table where it was put, and throws a shadow', () => {
    const box = new THREE.Box3().setFromObject(ashtray.group);
    expect(box.min.y).toBeGreaterThanOrEqual(-1e-6);
    expect(box.max.y).toBeLessThan(0.3);
    expect((box.min.x + box.max.x) / 2).toBeCloseTo(3.85, 0);
    const casters: THREE.Object3D[] = [];
    ashtray.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && o.castShadow) casters.push(o);
    });
    expect(casters.length).toBeGreaterThan(3);
  });

  it('has a thread of smoke rising from inside the dish, not from the table', () => {
    const s = ashtray.smoke;
    const height = s.geometry.parameters.height;
    const foot = s.position.y - height / 2;
    expect(foot).toBeGreaterThan(0.08);
    expect(foot).toBeLessThan(0.25);
    expect(Math.hypot(s.position.x - 3.85, s.position.z - 0.7)).toBeLessThan(0.3);
    expect(s.material.transparent).toBe(true);
    expect(s.material.depthWrite).toBe(false);
  });

  it('keeps an ember that breathes but never goes out', () => {
    const levels: number[] = [];
    let ember: THREE.MeshStandardMaterial | undefined;
    ashtray.group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m && 'emissive' in m && m.emissive.r > 0.5) ember = m;
    });
    expect(ember).toBeDefined();
    for (let t = 0; t < 30; t += 0.1) {
      ashtray.update(t, 1);
      levels.push(ember!.emissiveIntensity);
    }
    expect(Math.min(...levels)).toBeGreaterThan(0.5);
    expect(Math.max(...levels) - Math.min(...levels)).toBeGreaterThan(0.5);
  });
});

describe('dust in the light', () => {
  it('is a cloud of motes between the smoke bank and the examiner, lit along the shafts', () => {
    const dust = new Dust([5.76, 3.5, -5, 17], 400);
    const position = dust.points.geometry.getAttribute('position');
    expect(position.count).toBe(400);
    for (let i = 0; i < position.count; i++) {
      expect(position.getZ(i)).toBeGreaterThan(-5); // in front of the bank the shafts are drawn on
      expect(position.getY(i)).toBeGreaterThan(0); // above the table
    }
    // the motes move in the shader, so the bounds are given
    expect(dust.points.geometry.boundingSphere).not.toBeNull();
    const m = dust.points.material;
    expect(m.blending).toBe(THREE.AdditiveBlending);
    expect(m.vertexShader).toContain('cameraPosition');
    expect((m.uniforms.uFan.value as THREE.Vector4).toArray()).toEqual([5.76, 3.5, -5, 17]);
  });

  it('is as bright as the window light, and cools when a flyer passes', () => {
    const dust = new Dust([5.76, 3.5, -5, 17], 10);
    const colour = dust.points.material.uniforms.uColor.value as THREE.Color;
    dust.update(1, 1, 0, 1);
    const warm = colour.clone();
    dust.update(1, 0.4, 0, 1);
    expect(colour.r).toBeCloseTo(warm.r * 0.4);
    dust.update(1, 1, 1, 1);
    expect(colour.b / colour.r).toBeGreaterThan(warm.b / warm.r);
  });
});
