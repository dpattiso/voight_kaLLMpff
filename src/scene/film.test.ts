import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { KEY, SLAT_SOLID } from './Room';
import { loadGraphics, saveGraphics } from './graphics';
import { WINDOW, WINDOW_SLATS } from './windowPattern';

describe('the window’s hard light', () => {
  const toLight = (swing = 0) => new THREE.Vector3(KEY.across + KEY.swing * swing, KEY.down, -1).normalize();
  /** Where the light that lands on a point came through the window's wall: across and up, in half-windows from its middle. */
  const cameThrough = (point: THREE.Vector3, swing = 0) => {
    const d = toLight(swing);
    const t = (WINDOW.z - point.z) / d.z;
    return {
      u: (point.x + d.x * t - WINDOW.x) / WINDOW.half,
      v: (point.y + d.y * t - WINDOW.y) / WINDOW.half,
    };
  };

  it('really comes in by the window: what it lights is what the window can see along it', () => {
    // the ashtray's end of the table, the right-hand end of the machine and its top are in it
    for (const lit of [
      new THREE.Vector3(3.0, 0.06, 2.9),
      new THREE.Vector3(3.0, 3.2, -0.5),
      new THREE.Vector3(4.5, 0.06, 0),
    ]) {
      const at = cameThrough(lit);
      expect(Math.abs(at.u)).toBeLessThan(1);
      expect(Math.abs(at.v)).toBeLessThan(1);
    }
    // the far left of the table is not: the wall is in the way
    expect(Math.abs(cameThrough(new THREE.Vector3(-4, 0.06, 2)).u)).toBeGreaterThan(1);
    // it comes from outside: its source is beyond the wall the window is in
    const source = KEY.aim.clone().addScaledVector(toLight(), KEY.from);
    expect(source.z).toBeLessThan(WINDOW.z - 10);
    // and the whole of the window is inside what its shadows are worked out for
    const axis = KEY.aim.clone().addScaledVector(toLight(), (KEY.aim.z - WINDOW.z) / -toLight().z);
    expect(Math.hypot(WINDOW.x - axis.x, WINDOW.y - axis.y) + WINDOW.half * Math.SQRT2).toBeLessThan(KEY.reach);
  });

  it('falls in stripes: a few to the depth of the table, as wide apart as the slats and the angle make them', () => {
    const pitch = (2 * WINDOW.half) / WINDOW_SLATS;
    const apartOnTable = pitch / KEY.down;
    expect(apartOnTable).toBeGreaterThan(1);
    expect(apartOnTable).toBeLessThan(3);
    expect(SLAT_SOLID).toBeGreaterThan(0.2);
    expect(SLAT_SOLID).toBeLessThan(0.5); // more gap than slat
  });

  it('swings with a searchlight, and still comes through the window', () => {
    for (const swing of [-1, 1]) {
      const at = cameThrough(
        new THREE.Vector3(WINDOW.x + 4 * (KEY.across + KEY.swing * swing) * -1 + 1.5, 1.5, -7.5),
        swing,
      );
      expect(Number.isFinite(at.u)).toBe(true);
      // the lit patch moves across the room the way the light is thrown
      const patch = WINDOW.x - (KEY.across + KEY.swing * swing) * (0 - WINDOW.z);
      if (swing > 0) expect(patch).toBeLessThan(WINDOW.x - 5);
      else expect(patch).toBeGreaterThan(WINDOW.x + 2);
    }
  });
});

describe('how much is asked of the graphics card', () => {
  const store = () => {
    const kept = new Map<string, string>();
    return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
  };

  it('is the film picture unless the card is one that will not manage it', () => {
    expect(loadGraphics('ANGLE (NVIDIA, NVIDIA RTX A2000 Laptop GPU Direct3D11)', store())).toBe('film');
    expect(loadGraphics('', store())).toBe('film');
    expect(loadGraphics('ANGLE (Intel, Intel(R) UHD Graphics Direct3D11)', store())).toBe('plain');
    expect(loadGraphics('Google SwiftShader', store())).toBe('plain');
  });

  it('is whatever the player chose, whatever the card', () => {
    const storage = store();
    saveGraphics('film', storage);
    expect(loadGraphics('Intel(R) UHD Graphics', storage)).toBe('film');
    saveGraphics('plain', storage);
    expect(loadGraphics('NVIDIA RTX', storage)).toBe('plain');
    expect(loadGraphics('NVIDIA RTX', undefined)).toBe('film');
  });
});
