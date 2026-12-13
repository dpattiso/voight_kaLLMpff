import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Ashtray } from './Ashtray';
import { Cigarette, DRAG_SECONDS, PUFF_EVERY, THROUGH_NOSE, mannerOf } from './Cigarette';
import { CHARACTERS } from '../../server/characters';
import { EYE_PUFFS, EYE_SMOKE, EyeSmoke } from '../eye/EyeSmoke';
import { Dust } from './Dust';
import { eyeFragment, eyeFragmentCinematic } from '../eye/eyeShader';
import { FLOOD } from './Room';
import { crtFragment, loadTubeStyle, saveTubeStyle } from '../crt/crtMaterial';
import { seededRng } from '../sim/rng';
import { TABLE_TOP } from './Table';
import { EYE, Traffic } from './Traffic';
import { WindowView } from './WindowView';
import { OUTSIDE_LAYER, WINDOW } from './windowPattern';

describe('the ashtray', () => {
  const ashtray = new Ashtray(3.85, 0.7, TABLE_TOP);

  it('stands on the table where it was put, and throws a shadow', () => {
    const box = new THREE.Box3().setFromObject(ashtray.group);
    // set into the table top by the curve under its base, so no light shows beneath it
    expect(box.min.y).toBeLessThan(TABLE_TOP);
    expect(box.min.y).toBeGreaterThan(TABLE_TOP - 0.03);
    expect(box.max.y).toBeLessThan(TABLE_TOP + 0.3);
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
    expect(foot).toBeGreaterThan(TABLE_TOP + 0.06);
    expect(foot).toBeLessThan(TABLE_TOP + 0.25);
    expect(Math.hypot(s.position.x - 3.85, s.position.z - 0.7)).toBeLessThan(0.3);
    expect(s.material.transparent).toBe(true);
    expect(s.material.depthWrite).toBe(false);
  });

  it('has the dark under its edge that says it is resting on the table', () => {
    const contact = ashtray.contact;
    expect(contact.parent).toBe(ashtray.group);
    // lying flat, just clear of the table top, and wider than the dish
    const at = contact.getWorldPosition(new THREE.Vector3());
    expect(at.y).toBeGreaterThan(TABLE_TOP);
    expect(at.y).toBeLessThan(TABLE_TOP + 0.01);
    expect(contact.geometry.parameters.radius).toBeGreaterThan(0.4);
    expect(contact.material.transparent).toBe(true);
    expect(contact.material.depthWrite).toBe(false);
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

describe('the view out of the window, for the eye to reflect', () => {
  const view = new WindowView(EYE);

  it('is framed exactly on the glass', () => {
    const corner = (sx: number, sy: number) =>
      view.locate(new THREE.Vector3(WINDOW.x + sx * WINDOW.half, WINDOW.y + sy * WINDOW.half, WINDOW.z));
    expect(corner(-1, -1).x).toBeCloseTo(0, 5);
    expect(corner(-1, -1).y).toBeCloseTo(0, 5);
    expect(corner(1, 1).x).toBeCloseTo(1, 5);
    expect(corner(1, 1).y).toBeCloseTo(1, 5);
    expect(corner(0, 0).x).toBeCloseTo(0.5, 5);
    expect(corner(0.5, -0.5).y).toBeCloseTo(0.25, 5);
  });

  it('puts a craft where the examiner sees it in the window, however far beyond the glass it is', () => {
    // along one line of sight from the examiner's seat through a point on the window
    const onGlass = new THREE.Vector3(WINDOW.x + 0.4 * WINDOW.half, WINDOW.y - 0.2 * WINDOW.half, WINDOW.z);
    for (const far of [1.2, 2, 6]) {
      const beyond = EYE.clone().lerp(onGlass, far);
      const at = view.locate(beyond);
      expect(at.x).toBeCloseTo(0.7, 5);
      expect(at.y).toBeCloseTo(0.4, 5);
    }
  });

  it('takes in everything that flies: every part of every craft is marked as outside', () => {
    const traffic = new Traffic(seededRng(6));
    traffic.sendSpeeder();
    traffic.sendHauler();
    for (let t = 0; t < 6; t += 1 / 30) traffic.update(1 / 30);
    let parts = 0;
    traffic.group.traverse((o) => {
      if (o === traffic.group) return;
      parts++;
      expect(o.layers.isEnabled(OUTSIDE_LAYER), o.type).toBe(true);
      expect(o.layers.isEnabled(0)).toBe(true); // and still in the room's own view
    });
    expect(parts).toBeGreaterThan(40);
  });

  it("has a flyer's light out beyond the close traffic, where the eye sees it as the window does", () => {
    // further out than the near lane, the hauler's station and the barge's track
    expect(FLOOD.beyond).toBeGreaterThan(30);
    // and wide enough that the window never shows its edge
    expect(FLOOD.span).toBeGreaterThan(1.3);
    // the eye no longer paints a beam of its own over what it reflects
    expect(eyeFragmentCinematic).not.toContain('uSweepCol * 60.0 * beam');
  });

  it('is what both eyes reflect, the other way round, in place of a drawn stand-in', () => {
    for (const shader of [eyeFragment, eyeFragmentCinematic]) {
      expect(shader).toContain('uniform sampler2D tWindow;');
      expect(shader).toContain('vec3 throughWindow(');
      expect(shader).not.toContain('uOcclude');
      expect(shader).not.toContain('speederShape');
    }
    // a point on the window is seen in the eye with left and right exchanged
    expect(eyeFragmentCinematic).toContain('throughWindow(vec2(-p.x, p.y), soft)');
    expect(eyeFragment).toMatch(/throughWindow\(vec2\(-hp\.x/);
  });
});

describe("the subject's cigarette", () => {
  it('sends its smoke up past the eye from below, arriving over a second or two, not all at once', () => {
    const cigarette = new Cigarette();
    cigarette.light(true);
    let breathedOut = false;
    cigarette.onExhale = () => (breathedOut = true);
    cigarette.drag();
    const dt = 1 / 60;
    for (let t = 0; t < DRAG_SECONDS + dt; t += dt) cigarette.update(dt);
    expect(breathedOut).toBe(true);
    // at the moment of breathing out there is nothing in front of the eye yet
    expect(cigarette.smoke).toBeLessThan(0.08);
    expect(cigarette.smokeRise).toBeLessThan(0.05);
    const seen: Array<[number, number]> = [];
    for (let i = 0; i < 12 * 60; i++) {
      cigarette.update(dt);
      seen.push([cigarette.smoke, cigarette.smokeRise]);
    }
    const at = (seconds: number) => seen[Math.round(seconds * 60) - 1];
    // half a second on it has only reached the lower part of the picture, and is still thin
    expect(at(0.5)[1]).toBeLessThan(0.35);
    expect(at(0.5)[0]).toBeLessThan(0.6);
    // it is thickest a second or two in, by when it is most of the way up
    const thickest = seen.findIndex(([smoke]) => smoke === Math.max(...seen.map((x) => x[0]))) / 60;
    expect(thickest).toBeGreaterThan(1);
    expect(thickest).toBeLessThan(3);
    expect(at(2)[1]).toBeGreaterThan(0.6);
    expect(Math.max(...seen.map((x) => x[0]))).toBeGreaterThan(0.75);
    // it only ever climbs, and it clears again
    for (let i = 1; i < seen.length; i++) expect(seen[i][1]).toBeGreaterThanOrEqual(seen[i - 1][1]);
    expect(at(12)[0]).toBeLessThan(0.15);
  });

  it('has no smoke about it when it is put out', () => {
    const cigarette = new Cigarette();
    cigarette.light(true);
    cigarette.drag();
    for (let t = 0; t < 3; t += 1 / 60) cigarette.update(1 / 60);
    expect(cigarette.smoke).toBeGreaterThan(0.3);
    cigarette.light(false);
    cigarette.update(1 / 60);
    expect(cigarette.smoke).toBeLessThan(0.01);
  });
});

describe('the tubes', () => {
  it('are drawn as real tubes unless the player chooses sharp screens, and remember the choice', () => {
    const kept = new Map<string, string>();
    const storage = {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
    };
    expect(loadTubeStyle(storage)).toBe('crt');
    saveTubeStyle('sharp', storage);
    expect(loadTubeStyle(storage)).toBe('sharp');
    saveTubeStyle('crt', storage);
    expect(loadTubeStyle(storage)).toBe('crt');
    expect(loadTubeStyle(undefined)).toBe('crt');
  });

  it('take a 576-line picture and lay the phosphor over everything, the noise included', () => {
    expect(crtFragment).toContain('576.0');
    // the mask is applied after the snow, the grain and the dropped lines, and before the glass
    const mask = crtFragment.indexOf('if (uPhosphor > 0.0)');
    expect(mask).toBeGreaterThan(crtFragment.indexOf('float grain'));
    expect(mask).toBeGreaterThan(crtFragment.indexOf('float drop'));
    expect(crtFragment).toContain('// The glass.');
    expect(mask).toBeLessThan(crtFragment.indexOf('// The glass.'));
  });

  it('have a phosphor pitch of their own, whatever they are seen from or drawn at', () => {
    // the stripes and the scan lines are placed on the tube, never on the pixels of the view:
    // that is what lets them beat against those pixels as the view closes in
    expect(crtFragment).not.toContain('gl_FragCoord');
    expect(crtFragment).toContain('p * vec2(uTriads');
    // and each pixel takes in exactly what lies under it, so there is no threshold at which they switch off
    expect(crtFragment).toMatch(/float lit\(float x, float h, float start, float width\)/);
    expect(crtFragment).not.toMatch(/float fade = clamp\(1\.0 - fwidth/);
  });
});

describe('a smoker left to themself', () => {
  const smoke = (cigarette: Cigarette, seconds: number, free = true) => {
    const exhaled: number[] = [];
    let pulls = 0,
      t = 0;
    cigarette.onExhale = () => exhaled.push(t);
    cigarette.onDrag = () => pulls++;
    for (; t < seconds; t += 1 / 30) cigarette.update(1 / 30, free);
    return { exhaled, pulls };
  };

  it('takes a pull of their own accord every so often, and lets the smoke out after each', () => {
    const cigarette = new Cigarette(seededRng(3));
    cigarette.light(true);
    const { exhaled, pulls } = smoke(cigarette, 300);
    // five minutes: one every twenty-five seconds or so
    expect(exhaled.length).toBeGreaterThan(7);
    expect(exhaled.length).toBeLessThan(21);
    expect(pulls).toBeGreaterThanOrEqual(exhaled.length);
    // the first soon after lighting it, and none hard on the heels of another
    expect(exhaled[0]).toBeLessThan(14 + DRAG_SECONDS + 0.1);
    for (let i = 1; i < exhaled.length; i++) {
      expect(exhaled[i] - exhaled[i - 1]).toBeGreaterThanOrEqual(PUFF_EVERY[0] - 0.1);
      expect(exhaled[i] - exhaled[i - 1]).toBeLessThanOrEqual(PUFF_EVERY[1] + DRAG_SECONDS + 0.1);
    }
  });

  it('does not while they are in the middle of an answer, nor if they do not smoke', () => {
    const busy = new Cigarette(seededRng(3));
    busy.light(true);
    expect(smoke(busy, 120, false).exhaled.length).toBe(0);
    const none = new Cigarette(seededRng(3));
    none.light(false);
    expect(smoke(none, 120).exhaled.length).toBe(0);
  });

  it('puts the next one off when a pull is asked of them', () => {
    const cigarette = new Cigarette(seededRng(5));
    cigarette.light(true);
    cigarette.drag();
    const { exhaled, pulls } = smoke(cigarette, PUFF_EVERY[0] - 0.5);
    // (the one asked for, announced by whoever asked; and no other yet)
    expect(exhaled.length).toBe(1);
    expect(pulls).toBe(0);
  });
});

describe('how each smoker lets the smoke out', () => {
  const kinds = (cigarette: Cigarette, seconds: number) => {
    const out: string[] = [];
    cigarette.onExhale = (kind) => out.push(kind);
    for (let t = 0; t < seconds; t += 1 / 20) cigarette.update(1 / 20);
    return out;
  };

  it('goes by their temperament, unless their file says otherwise', () => {
    expect(mannerOf('nervous')).toBe('nervous');
    expect(mannerOf('sedated')).toBe('idle');
    expect(mannerOf('calm')).toBe('plain');
    expect(mannerOf('guarded')).toBe('plain');
  });

  it('is their own manner from the mouth, and now and then down through the nose', () => {
    const cigarette = new Cigarette(seededRng(8));
    cigarette.light(true, 'nervous', true);
    const out = kinds(cigarette, 1800);
    expect(out.length).toBeGreaterThan(40);
    expect(new Set(out)).toEqual(new Set(['nervous', 'nose']));
    const nose = out.filter((kind) => kind === 'nose').length / out.length;
    expect(nose).toBeGreaterThan(THROUGH_NOSE - 0.15);
    expect(nose).toBeLessThan(THROUGH_NOSE + 0.15);
  });

  it('is never through the nose for one who does not, and a pull that is asked for is let out as asked', () => {
    const model = new Cigarette(seededRng(8));
    model.light(true, 'idle', false);
    expect(new Set(kinds(model, 900))).toEqual(new Set(['idle']));
    // the model, and only the model, is such a one
    const never = CHARACTERS.filter((c) => c.smoking?.nose === false).map((c) => c.occupation);
    expect(never).toEqual(['Advertising hologram model']);
    const asked = new Cigarette(seededRng(2));
    asked.light(true, 'plain', true);
    asked.drag('nose');
    expect(kinds(asked, 2)).toEqual(['nose']);
  });
});

describe('smoke before the eye', () => {
  it('is there within half a second of the breath and has cleared in a second or two', () => {
    for (const kind of ['plain', 'nervous', 'idle'] as const) {
      const puff = EYE_PUFFS[kind];
      expect(EyeSmoke.coming(0.3 * (puff.lasts / puff.puffs), kind)).toBeGreaterThan(0.5);
      expect(EyeSmoke.coming(puff.lasts + 0.01, kind)).toBe(0);
      // what is left a second after the last of it came is a few parts in a hundred, and it is being carried off besides
      expect(Math.exp(-1 / EYE_SMOKE.fades)).toBeLessThan(0.08);
      expect(puff.lasts + 1).toBeLessThanOrEqual(2.5);
    }
    // the draught across the lens takes it up and away
    expect(EYE_SMOKE.draught.y).toBeGreaterThan(2);
    expect(EYE_SMOKE.hangs).toBeLessThan(5);
  });

  it('is as the smoker let it out: hard and quick from the nervous, a slow cloud from the idle, next to none from the nose', () => {
    expect(EYE_PUFFS.nervous.puffs).toBeGreaterThanOrEqual(2);
    expect(EYE_PUFFS.nervous.speed).toBeGreaterThan(1.4 * EYE_PUFFS.plain.speed);
    expect(EYE_PUFFS.idle.speed).toBeLessThan(0.5 * EYE_PUFFS.plain.speed);
    expect(EYE_PUFFS.idle.wide).toBeGreaterThan(1.5 * EYE_PUFFS.plain.wide);
    // let down through the nose it goes downward, away from the eye
    expect(EYE_PUFFS.nose.smoke).toBeLessThan(0.2 * EYE_PUFFS.plain.smoke);
    const smoke = new EyeSmoke();
    expect(smoke.active).toBe(false);
    smoke.exhale('idle');
    expect(smoke.active).toBe(true);
  });
});
