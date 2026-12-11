import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { KEY, SLAT_SOLID } from './Room';
import { loadGraphics, saveGraphics } from './graphics';
import { WALL, WINDOW, WINDOW_SLATS } from './windowPattern';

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

describe('the surface of the machine', () => {
  it('is only worked on while the material is marked as weathered', async () => {
    const { weather, weathered } = await import('../machine/finish');
    const material = new THREE.MeshStandardMaterial();
    weather(material, { grain: 0.5, dust: 0.5 });
    expect(material.defines?.WEATHERED).toBeUndefined();
    weathered(material, true);
    expect(material.defines).toHaveProperty('WEATHERED');
    const version = material.version;
    weathered(material, true); // (asking twice does not build it twice)
    expect(material.version).toBe(version);
    weathered(material, false);
    expect(material.defines).not.toHaveProperty('WEATHERED');
    // the paint's pebbling and the dust are laid on by where a point is in the room
    const shader = {
      uniforms: {},
      vertexShader: '#include <common>\n#include <project_vertex>',
      fragmentShader: '#include <common>\n#include <normal_fragment_maps>',
    };
    material.onBeforeCompile(shader as never, undefined as never);
    expect(shader.fragmentShader).toContain('#ifdef WEATHERED');
    expect(shader.fragmentShader).toContain('smoothstep(0.3, 0.92, facing.y)'); // dust lies on what faces up
    expect(shader.vertexShader).toContain('vFinishAt = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  });
});

describe('surfaces that have been used', () => {
  it('marks the table where it is worked at, and the picture of the marks covers all of it that is seen', async () => {
    const { WORN } = await import('./wear');
    const { ASHTRAY, EXAMINER } = await import('./layout');
    // the ashtray, the table in front of the machine, and the table out to the edges of the examiner's view
    for (const [x, z] of [
      [ASHTRAY.x, ASHTRAY.z],
      [0.5, 5],
      [-5.5, 2],
      [5.5, 2],
      [0, 8],
    ]) {
      expect(x).toBeGreaterThan(WORN.x);
      expect(x).toBeLessThan(WORN.x + WORN.span);
      expect(z).toBeGreaterThan(WORN.z);
      expect(z).toBeLessThan(WORN.z + WORN.span);
    }
    expect(WORN.z + WORN.span).toBeLessThan(EXAMINER.z); // (it stops short of the examiner's own edge of the table)
  });

  it('makes the window a made thing: a sill that comes in under the blind, and bars that stand in the light', async () => {
    const { WINDOW_FIT } = await import('./Room');
    // the sill reaches into the room past where the blind hangs
    expect(WALL.at + WINDOW_FIT.sill).toBeGreaterThan(WINDOW.z);
    // (the opening's depth is the wall's own thickness: one measure, kept in one place)
    expect(WINDOW_FIT.deep).toBe(WALL.deep);
    // the bars are inside the opening, and thin beside a slat's pitch
    expect(Math.abs(WINDOW_FIT.upright)).toBeLessThan(1);
    expect(Math.abs(WINDOW_FIT.across)).toBeLessThan(1);
    expect(WINDOW_FIT.bar).toBeLessThan((2 * WINDOW.half) / WINDOW_SLATS);
    expect(WINDOW_FIT.deep).toBeGreaterThan(0.3); // a wall with some thickness to it
  });

  it("gives a tube's glass the room to mirror once, and its brightness every time", async () => {
    const { createCrtMaterial, mirrorRoom, crtFragment } = await import('../crt/crtMaterial');
    const tube = createCrtMaterial(new THREE.Texture());
    const room = new THREE.Texture();
    const built = tube.version;
    mirrorRoom(tube, room, 0.8);
    expect(tube.uniforms.envMap.value).toBe(room);
    expect(tube.uniforms.uMirror.value).toBe(0.8);
    expect(tube.version).toBeGreaterThan(built); // (the shader is rebuilt to read it)
    const rebuilt = tube.version;
    mirrorRoom(tube, room, 0.3);
    expect(tube.version).toBe(rebuilt);
    expect(tube.uniforms.uMirror.value).toBe(0.3);
    mirrorRoom(tube, null, 0.3);
    expect(tube.uniforms.uMirror.value).toBe(0);
    // the reflection is of the room in front of the glass, bent by the bulge of the tube's face
    expect(crtFragment).toContain('textureCubeUV(envMap, into');
    expect(crtFragment).not.toContain('a soft streak from the window on the right');
  });
});

describe('the smoke of the cigarette in the ashtray', () => {
  it('is blown aside a moment after the subject breathes out, and comes back upright', async () => {
    const { GUST, gustAt } = await import('./Ashtray');
    // nothing until the breath has crossed the table
    expect(gustAt(-5)).toBe(0);
    expect(gustAt(0)).toBe(0);
    expect(gustAt(GUST.arrives)).toBe(0);
    expect(gustAt(-Infinity)).toBe(0);
    expect(gustAt(Infinity)).toBe(0);
    // it builds smoothly, is at its height when it has built, and dies away over some seconds
    let last = 0,
      most = 0,
      at = 0;
    for (let t = 0; t < 30; t += 0.05) {
      const g = gustAt(t);
      expect(g).toBeGreaterThanOrEqual(0);
      expect(g).toBeLessThanOrEqual(1);
      expect(Math.abs(g - last)).toBeLessThan(0.06); // no jolt
      if (g > most) {
        most = g;
        at = t;
      }
      last = g;
    }
    expect(most).toBeGreaterThan(0.95);
    expect(at).toBeCloseTo(GUST.arrives + GUST.builds, 0);
    expect(gustAt(GUST.arrives + GUST.builds + 3 * GUST.dies)).toBeLessThan(0.06);
    expect(gustAt(25)).toBeLessThan(0.01);
  });
});

describe('a picture that cannot be blacked out by one bad point', () => {
  /** What each power in a shader is taken of. */
  const powersOf = (shader: string): string[] => {
    const bases: string[] = [];
    for (let i = shader.indexOf('pow('); i >= 0; i = shader.indexOf('pow(', i + 1)) {
      let depth = 0,
        j = i + 4;
      for (; j < shader.length; j++) {
        const ch = shader[j];
        if (ch === '(') depth++;
        else if (ch === ')' && depth-- === 0) break;
        else if (ch === ',' && depth === 0) break;
      }
      bases.push(shader.slice(i + 4, j).trim());
    }
    return bases;
  };

  it('takes no power of anything that could be below nothing, in whatever is drawn into the room', async () => {
    // (With the picture's edges smoothed, a point at the very edge of a sheet is handed values from
    // just outside it: a height of a hair less than nothing, say. A power of that is not a number,
    // and the bloom spreads one such point over the whole picture. It happened: the thread of smoke.)
    const room = await import('./Room');
    const { ribbonFragment } = await import('./Ashtray');
    const traffic = await import('./Traffic');
    const { crtFragment } = await import('../crt/crtMaterial');
    const drawn = {
      window: room.windowFragment,
      flare: room.flareFragment,
      flood: room.floodFragment,
      ribbon: ribbonFragment,
      tube: crtFragment,
      hull: traffic.hullFragment,
      glare: traffic.glareFragment,
      advert: traffic.screenFragment,
    };
    let checked = 0;
    for (const [name, shader] of Object.entries(drawn))
      for (const base of powersOf(shader)) {
        checked++;
        expect(base, `${name}: pow(${base}, …)`).toMatch(/^(max|abs|clamp|saturate|length)\(/);
      }
    expect(checked).toBeGreaterThan(4); // (the check is finding them)
    expect(powersOf('x = pow(a - b, 2.0) + pow(max(c, 0.0), 1.5);')).toEqual(['a - b', 'max(c, 0.0)']);
    // the thread of smoke keeps its height within the sheet
    expect(ribbonFragment).toContain('float y = clamp(vUv.y, 0.0, 1.0);');
  });

  it('stops anything that is not a number at the first pass, before the lens and the bloom can spread it', async () => {
    const { shadedFragment } = await import('./Occlusion');
    expect(shadedFragment).toContain('if (any(isnan(seen)) || any(isinf(seen))) seen = vec3(0.0);');
    // and it is the cleaned picture that goes on, not the one that came in
    expect(shadedFragment).toMatch(/outputColor = vec4\(seen \* /);
    expect(shadedFragment).not.toMatch(/outputColor = vec4\(inputColor/);
  });
});
