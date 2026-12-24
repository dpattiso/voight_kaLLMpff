import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EyeRenderer, POLICE_BEHIND_WALL, POLICE_ON_FACE } from '../eye/EyeRenderer';
import { DOOR } from './Corridor';
import { DOOR_LEAF } from './Furniture';
import { LightRig } from './LightRig';
import { POLICE_IN_ROOM, POLICE_LAMP, POLICE_SHADOWS, policeShadows } from './Room';
import {
  LAMP_HALO,
  LENS_HALO,
  PAST_BOTH,
  POLICE_BEAMS,
  Traffic,
  pastBothWindows,
  policeBeams,
  policeInWindows,
  policeAtOpening,
} from './Traffic';
import { patrol } from './craft';
import { CITY_WINDOW, EXAMINER, SUBJECT, TABLE, WALLS, asTheLensHasIt, inTheEyesPicture } from './layout';
import { seededRng } from '../sim/rng';
import { WALL, WINDOW } from './windowPattern';

describe("the police's roof lamps, in the room", () => {
  const outside = new THREE.Vector3(WINDOW.x, WINDOW.y, WINDOW.z - 4);

  it('throw a red beam and a blue one, opposite each other, going round: the room has one, then nothing, then the other', () => {
    const turn = 1 / POLICE_BEAMS.turns;
    let red = 0,
      blue = 0,
      dark = 0,
      both = 0;
    const steps = 400;
    for (let i = 0; i < steps; i++) {
      const b = policeBeams(outside, (i / steps) * turn);
      if (b.red > 0.25 * POLICE_BEAMS.strength) red++;
      if (b.blue > 0.25 * POLICE_BEAMS.strength) blue++;
      if (b.red < 0.02 && b.blue < 0.02) dark++;
      if (b.red > 0.02 && b.blue > 0.02) both++;
    }
    // each is in the room for a part of each turn, the same part; they are never there together; and between them it is dark
    expect(red).toBeGreaterThan(0.08 * steps);
    expect(red).toBeLessThan(0.3 * steps);
    expect(Math.abs(red - blue)).toBeLessThanOrEqual(2);
    expect(both).toBe(0);
    expect(dark).toBeGreaterThan(0.25 * steps);
    // half a turn after the red is at its height, the blue is, and as bright
    const times = Array.from({ length: steps }, (_, i) => (i / steps) * turn);
    const reddest = times.reduce((a, t) => (policeBeams(outside, t).red > policeBeams(outside, a).red ? t : a));
    expect(policeBeams(outside, reddest + turn / 2).blue).toBeCloseTo(policeBeams(outside, reddest).red, 2);
    // once or twice a second: a flash to be seen, not a flicker
    expect(POLICE_BEAMS.turns).toBeGreaterThan(0.7);
    expect(POLICE_BEAMS.turns).toBeLessThan(2);
  });

  it('are the brighter the nearer the window the flyer is, and are nothing much from far off', () => {
    const most = (at: THREE.Vector3) =>
      Math.max(...Array.from({ length: 200 }, (_, i) => policeBeams(at, i / 200 / POLICE_BEAMS.turns).red));
    const near = most(outside),
      off = most(new THREE.Vector3(WINDOW.x + 60, WINDOW.y, WINDOW.z - 40)),
      far = most(new THREE.Vector3(WINDOW.x, WINDOW.y + 10, WINDOW.z - 400));
    expect(near).toBeGreaterThan(0.8 * POLICE_BEAMS.strength);
    expect(off).toBeLessThan(0.1 * near);
    // (as the square of the distance: a flyer forty metres off is a thousandth of one at the window)
    expect(far).toBeLessThan(0.002 * near);
    const at = (far_: number) => most(new THREE.Vector3(WINDOW.x, WINDOW.y, WINDOW.z - far_));
    expect(at(140) / at(70)).toBeCloseTo(0.25, 1);
    expect(POLICE_BEAMS.reach).toBeLessThan(20);
  });

  it('come from a flyer that is on a call, and from no other', () => {
    for (const onCall of [true, false]) {
      const traffic = new Traffic(seededRng(7));
      expect(traffic.sendPatrol(onCall, 'pass')).toBe(true);
      let most = 0;
      for (let i = 0; i < 700; i++) {
        traffic.update(1 / 60);
        most = Math.max(most, traffic.police.light.r, traffic.police.light.b);
        // (and it is one or the other: red, or blue)
        if (traffic.police.light.r > 0.2) expect(traffic.police.light.b).toBeLessThan(0.3 * traffic.police.light.r);
      }
      if (onCall) expect(most).toBeGreaterThan(0.3);
      else expect(most).toBe(0);
    }
  });

  it('are in the room all the way across both windows, the same, and for a little before and after', () => {
    const cityFar = (CITY_WINDOW.x - CITY_WINDOW.halfWide - WINDOW.x) / WINDOW.half;
    // all of them anywhere before the first window, the wall between, or the second
    for (const u of [1, 0, -1, -2.5, (CITY_WINDOW.x - WINDOW.x) / WINDOW.half, cityFar])
      expect(policeInWindows(u, 0)).toBe(1);
    // they begin before the flyer is seen and go on after it has gone: but not from a long way off to either side
    expect(policeInWindows(1 + 0.5 * POLICE_BEAMS.lead, 0)).toBeGreaterThan(0.2);
    expect(policeInWindows(1 + 0.5 * POLICE_BEAMS.lead, 0)).toBeLessThan(0.8);
    expect(policeInWindows(cityFar - 0.5 * POLICE_BEAMS.lead, 0)).toBeGreaterThan(0.2);
    expect(policeInWindows(1 + POLICE_BEAMS.lead, 0)).toBe(0);
    expect(policeInWindows(cityFar - POLICE_BEAMS.lead, 0)).toBe(0);
    expect(POLICE_BEAMS.lead).toBeGreaterThan(1);
    expect(POLICE_BEAMS.lead).toBeLessThan(4);
    // and none from well above the windows or below them
    expect(policeInWindows(0, 2.2)).toBe(0);
    // a flyer close before the second window lights the room as one close before the first does
    const most = (at: THREE.Vector3) =>
      Math.max(...Array.from({ length: 200 }, (_, i) => policeBeams(at, i / 200 / POLICE_BEAMS.turns).red));
    const first = most(new THREE.Vector3(WINDOW.x, WINDOW.y, WINDOW.z - 5)),
      second = most(new THREE.Vector3(CITY_WINDOW.x, CITY_WINDOW.y, WINDOW.z - 5)),
      between = most(new THREE.Vector3((WINDOW.x + CITY_WINDOW.x) / 2, WINDOW.y, WINDOW.z - 5));
    expect(second).toBeCloseTo(first, 6);
    expect(between).toBeCloseTo(first, 6);
    // On a pass, from when it is first lit to when it is last: it crosses both windows lit, with no dark stretch
    // longer than the gap between one beam and the next.
    const traffic = new Traffic(seededRng(11));
    expect(traffic.sendPatrol(true, 'pass')).toBe(true);
    const lit: Array<{ t: number; u: number }> = [];
    for (let i = 0; i < 1500; i++) {
      traffic.update(1 / 60);
      if (Math.max(traffic.police.light.r, traffic.police.light.b) <= 0.02) continue;
      const from = traffic.police.from;
      const k = (EXAMINER.z - WINDOW.z) / (EXAMINER.z - from.z);
      lit.push({ t: i / 60, u: (EXAMINER.x + (from.x - EXAMINER.x) * k - WINDOW.x) / WINDOW.half });
    }
    expect(lit.length).toBeGreaterThan(20);
    const us = lit.map((l) => l.u);
    // lit before the first window and before the second
    expect(us.some((u) => Math.abs(u) < 1)).toBe(true);
    expect(us.some((u) => u < (CITY_WINDOW.x - WINDOW.x) / WINDOW.half + 1 && u > cityFar)).toBe(true);
    // never from beyond the lead at either end
    expect(Math.max(...us)).toBeLessThan(1 + POLICE_BEAMS.lead + 0.05);
    expect(Math.min(...us)).toBeGreaterThan(cityFar - POLICE_BEAMS.lead - 0.05);
    for (let i = 1; i < lit.length; i++) expect(lit[i].t - lit[i - 1].t).toBeLessThan(1.2 / POLICE_BEAMS.turns);
  });

  it('is mostly kept off the eye while the flyer is behind the wall: three parts in ten of it are left', () => {
    const second = (CITY_WINDOW.x - WINDOW.x) / WINDOW.half;
    // before either window it is at an opening; between them, or off to either side, it is behind the wall
    expect(policeAtOpening(0, 0)).toBe(1);
    expect(policeAtOpening(second, 0)).toBe(1);
    expect(policeAtOpening(second / 2, 0)).toBe(0);
    expect(policeAtOpening(2, 0)).toBe(0);
    expect(policeAtOpening(second - 2, 0)).toBe(0);
    expect(policeAtOpening(0, 1.6)).toBe(0);
    expect(POLICE_BEHIND_WALL).toBeCloseTo(0.3, 9);
    const rig = new LightRig(seededRng(2));
    const eye = new EyeRenderer();
    const lit = (open: number) => {
      rig.setPolice({ r: 1, g: 0.05, b: 0.03 }, { x: 4, y: 5, z: -20 }, open);
      const none = { ...rig.state, police: [0, 0, 0] as [number, number, number] };
      eye.setLights(none, 0);
      const without = (eye.uniforms.uSweepCol.value as THREE.Vector3).x;
      eye.setLights(rig.state, 0);
      return (eye.uniforms.uSweepCol.value as THREE.Vector3).x - without;
    };
    expect(lit(0) / lit(1)).toBeCloseTo(POLICE_BEHIND_WALL, 5);
  });

  it('is a steady light in the middle of the roof: it does not flash', () => {
    const warm = patrol(true).lamps.find((l) => l.halo)!;
    expect(warm.flash ?? 0).toBe(0);
    expect(warm.phase).toBeUndefined();
  });

  it('are the light of the window for as long as they are in the room, and are kept out by whatever stands in it', () => {
    const rig = new LightRig(seededRng(3));
    rig.update(1 / 60);
    rig.setPolice({ r: 1, g: 0.05, b: 0.03 }, { x: 4, y: 5, z: -20 });
    expect(rig.state.police[0]).toBeCloseTo(1 - Math.min(0.9, rig.state.cover), 9);
    expect(rig.state.policeFrom).toEqual([4, 5, -20]);
    // in the room they are several times the window's own light, for the moment they are there: the room goes red
    expect(POLICE_IN_ROOM).toBeGreaterThan(2);
    expect(POLICE_IN_ROOM).toBeLessThan(8);
  });

  it('light the face in the scope, in their colour, from where the flyer is', () => {
    const eye = new EyeRenderer();
    // (the little green-blue that is always on the eye's far side comes by the same light: it is put out
    // here, so that what is measured is the police's alone)
    eye.softFill = 0;
    const rig = new LightRig(seededRng(3));
    rig.update(1 / 60);
    const lit = (police: [number, number, number], from: [number, number, number]) => {
      eye.setLights({ ...rig.state, sweep: 0, police, policeFrom: from }, 0);
      return {
        col: (eye.uniforms.uSweepCol.value as THREE.Vector3).clone(),
        dir: (eye.uniforms.uSweepDir.value as THREE.Vector3).clone(),
      };
    };
    // with none, nothing: the passing flyer's light is as it was
    expect(lit([0, 0, 0], [0, 0, -30]).col.length()).toBe(0);
    // a red beam is red on the face, a blue one blue, and as bright as it is said to be
    const red = lit([1, 0.05, 0.03], [WINDOW.x, WINDOW.y, WINDOW.z - 15]);
    expect(red.col.x).toBeCloseTo(POLICE_ON_FACE, 9);
    expect(red.col.x).toBeGreaterThan(10 * red.col.z);
    const blue = lit([0.05, 0.2, 1], [WINDOW.x, WINDOW.y, WINDOW.z - 15]);
    expect(blue.col.z).toBeGreaterThan(4 * blue.col.x);
    // and it comes from the flyer: the way to it from the eye, as the lens has that
    const at = new THREE.Vector3(WINDOW.x, WINDOW.y, WINDOW.z - 15);
    const way = asTheLensHasIt(inTheEyesPicture(at.clone()));
    expect(red.dir.angleTo(way)).toBeLessThan(THREE.MathUtils.degToRad(3));
    expect(red.dir.length()).toBeCloseTo(1, 6);
    // a flyer at the other side of the window lights the face from further that way
    const left = lit([1, 0, 0], [WINDOW.x - 30, WINDOW.y, WINDOW.z - 15]).dir,
      right = lit([1, 0, 0], [WINDOW.x + 30, WINDOW.y, WINDOW.z - 15]).dir;
    expect(left.angleTo(right)).toBeGreaterThan(THREE.MathUtils.degToRad(40));
    // (never from behind the face)
    expect(lit([1, 0, 0], [SUBJECT.x + 300, SUBJECT.y, SUBJECT.z + 40]).dir.z).toBeGreaterThan(0.1);
  });
});

describe('a craft that goes off to the left of the first window', () => {
  /** Where a place outside is seen in the first window, from the examiner's seat: -1..1 across it. */
  const across = (p: THREE.Vector3) => {
    const k = (EXAMINER.z - WINDOW.z) / (EXAMINER.z - p.z);
    return (EXAMINER.x + (p.x - EXAMINER.x) * k - WINDOW.x) / WINDOW.half;
  };
  const cityLeft = (CITY_WINDOW.x - CITY_WINDOW.halfWide - WINDOW.x) / WINDOW.half;

  it('goes on across the second window and out of sight of that too, lamps and all', () => {
    // out of sight of both is well to the left of the second window's left-hand edge
    expect(PAST_BOTH).toBeLessThan(cityLeft - 2);
    for (const flight of ['pass', 'arrive', 'depart'] as const)
      for (let seed = 1; seed <= 8; seed++) {
        const traffic = new Traffic(seededRng(seed));
        expect(traffic.sendPatrol(true, flight)).toBe(true);
        const craft = (traffic as unknown as { craft: Array<{ path: THREE.Curve<THREE.Vector3>; lamps: unknown[] }> })
          .craft;
        const it = craft[craft.length - 1];
        // whichever end of its way is off to the left is past the second window; neither end is in the middle of it
        for (const end of [it.path.getPoint(0), it.path.getPoint(1)]) {
          const u = across(end);
          const inSecondWindow = u < -1.5 && u > cityLeft - 1.5;
          expect(inSecondWindow).toBe(false);
        }
        // and somewhere on its way it does cross the second window: it is seen there
        let crosses = false;
        for (let i = 0; i <= 200; i++) {
          const u = across(it.path.getPoint(i / 200));
          if (u < cityLeft + 1.9 && u > cityLeft) crosses = true;
        }
        expect(crosses).toBe(true);
        // (its lamps are its own all the way: nothing puts them out before it is gone)
        expect(it.lamps.length).toBeGreaterThan(5);
      }
  }, 60000);

  it('is carried on the way it was going, and a way that never went left is left alone', () => {
    const at = (u: number, v: number, beyond: number) => {
      const k = (EXAMINER.z - (WINDOW.z - beyond)) / (EXAMINER.z - WINDOW.z);
      return new THREE.Vector3(
        EXAMINER.x + (WINDOW.x + u * WINDOW.half - EXAMINER.x) * k,
        EXAMINER.y + (WINDOW.y + v * WINDOW.half - EXAMINER.y) * k,
        WINDOW.z - beyond,
      );
    };
    // one that ends off to the left: a place is added beyond it, further left, and no nearer
    const leftward = [at(4.5, 0, 9), at(0, 0, 4), at(-2.4, 0.1, 5), at(-4.8, 0.3, 8)];
    const longer = pastBothWindows(leftward);
    expect(longer).toHaveLength(5);
    expect(longer.slice(0, 4)).toEqual(leftward);
    expect(across(longer[4])).toBeCloseTo(PAST_BOTH, 6);
    expect(WINDOW.z - longer[4].z).toBeGreaterThanOrEqual(8);
    // one that begins there has the place added before it
    const reversed = pastBothWindows([...leftward].reverse());
    expect(reversed).toHaveLength(5);
    expect(across(reversed[0])).toBeCloseTo(PAST_BOTH, 6);
    // one that begins and ends to the right, or far out in the first window, is as it was
    const rightward = [at(4.6, 0, 8), at(0.5, 0, 4), at(1.2, 1, 20)];
    expect(pastBothWindows(rightward)).toEqual(rightward);
    // and one already past both is as it was
    const gone = [at(4.6, 0, 8), at(0, 0, 4), at(PAST_BOTH - 1, 0, 9)];
    expect(pastBothWindows(gone)).toEqual(gone);
  });
});

describe("the halo round the police's roof light", () => {
  it('is on one lamp only: the warm white one in the middle of the roof', () => {
    const haloed = patrol(true).lamps.filter((l) => l.halo);
    expect(haloed).toHaveLength(1);
    expect(haloed[0].at[2]).toBe(0);
    expect(haloed[0].at[1]).toBeGreaterThan(0.7);
    expect(patrol(false).lamps.some((l) => l.halo)).toBe(false);
  });

  it("is a ring in the examiner's lens: a fixed size in the picture, fine, and only while the lamp is seen through the window", () => {
    // a fifth of the picture's height, or thereabouts: far bigger than the lamp, as in a photograph of one
    expect(LENS_HALO.radius).toBeGreaterThan(0.12);
    expect(LENS_HALO.radius).toBeLessThan(0.3);
    expect(LENS_HALO.fine).toBeLessThan(0.08);
    const traffic = new Traffic(seededRng(7));
    const camera = new THREE.PerspectiveCamera();
    const shown = (
      eye: THREE.Vector3,
      lamp: THREE.Vector3,
      looksAt = new THREE.Vector3(WINDOW.x, WINDOW.y, WINDOW.z),
    ) => {
      camera.position.copy(eye);
      camera.lookAt(looksAt);
      camera.updateMatrixWorld(true);
      camera.updateProjectionMatrix();
      traffic.halo.at.copy(lamp);
      traffic.halo.light.setRGB(30, 24, 14);
      traffic.halo.mesh.onBeforeRender(
        undefined as never,
        undefined as never,
        camera,
        undefined as never,
        undefined as never,
        undefined as never,
      );
      return (traffic.halo.mesh.material.uniforms.uLight.value as THREE.Vector3).length();
    };
    // (a lamp twenty beyond the glass that the examiner sees so far across the window from its middle)
    const k = (EXAMINER.z - (WINDOW.z - 20)) / (EXAMINER.z - WINDOW.z);
    const seenAt = (across: number) =>
      new THREE.Vector3(EXAMINER.x + (WINDOW.x + across - EXAMINER.x) * k, WINDOW.y, WINDOW.z - 20);
    // seen through the middle of the window, it is there
    const through = shown(EXAMINER, seenAt(0));
    expect(through).toBeGreaterThan(0.5);
    // It comes up as the lamp comes into the opening: with the lamp behind the frame at the opening's edge there
    // is none yet (the ring was seen before the lamp was), and a little way in there is some, but not all of it.
    expect(shown(EXAMINER, seenAt(WINDOW.half - 0.1))).toBe(0);
    const coming = shown(EXAMINER, seenAt(WINDOW.half - 0.45));
    expect(coming).toBeGreaterThan(0);
    expect(coming).toBeLessThan(0.6 * through);
    expect(LENS_HALO.from).toBeGreaterThanOrEqual(0.2);
    // and a lens that is not looking at the lamp has no halo for it
    expect(shown(EXAMINER, seenAt(0), new THREE.Vector3(-60, WINDOW.y, WINDOW.z))).toBe(0);
    // off to one side, where the wall is between the examiner and the lamp, there is none
    expect(shown(EXAMINER, new THREE.Vector3(WINDOW.x + 60, WINDOW.y, WINDOW.z - 20))).toBe(0);
    expect(shown(EXAMINER, new THREE.Vector3(WINDOW.x, WINDOW.y + 30, WINDOW.z - 20))).toBe(0);
    // and a lamp that is dark has none
    traffic.halo.light.setRGB(0, 0, 0);
    camera.position.copy(EXAMINER);
    traffic.halo.at.set(WINDOW.x, WINDOW.y, WINDOW.z - 20);
    traffic.halo.mesh.onBeforeRender(
      undefined as never,
      undefined as never,
      camera,
      undefined as never,
      undefined as never,
      undefined as never,
    );
    expect((traffic.halo.mesh.material.uniforms.uLight.value as THREE.Vector3).length()).toBe(0);
    // Through the second window it is there as well. And with something in the room between the eye and the
    // lamp (the machine, say) there is none: a lens makes no halo round a light it cannot see.
    traffic.halo.light.setRGB(30, 24, 14);
    const cityOut = new THREE.Vector3(CITY_WINDOW.x - 20, CITY_WINDOW.y + 6, WINDOW.z - 60);
    // (with the lens turned to that window)
    const atCity = new THREE.Vector3(CITY_WINDOW.x, CITY_WINDOW.y, WINDOW.z);
    expect(shown(EXAMINER, cityOut, atCity)).toBeGreaterThan(0.5);
    const inTheWay = new THREE.Mesh(new THREE.BoxGeometry(6, 6, 1));
    inTheWay.position.copy(EXAMINER).lerp(cityOut, 0.2);
    inTheWay.updateMatrixWorld(true);
    traffic.halo.occluders.push(inTheWay);
    expect(shown(EXAMINER, cityOut, atCity)).toBe(0);
    // (something in the room that is not in the way of it does not put it out)
    inTheWay.position.x += 30;
    inTheWay.updateMatrixWorld(true);
    expect(shown(EXAMINER, cityOut, atCity)).toBeGreaterThan(0.5);
    traffic.halo.occluders.length = 0;
    // it is the lens's: drawn over everything, and added to the picture
    expect(traffic.halo.mesh.material.depthTest).toBe(false);
    expect(traffic.halo.mesh.material.blending).toBe(THREE.AdditiveBlending);
    // (the glare out at the window has its own faint ring too, for what mirrors the window)
    expect(LAMP_HALO.at).toBeLessThan(1);
    expect(LAMP_HALO.wider).toBeGreaterThan(2);
  });
});

describe('the room', () => {
  it('has four walls, a ceiling of the usual height, and the door in the wall on the left', () => {
    // two metres seventy from floor to ceiling, or near it
    expect(WALLS.ceiling).toBeGreaterThan(24);
    expect(WALLS.ceiling).toBeLessThan(30);
    // the wall behind the subject is behind the subject, and the one behind the examiner behind the examiner, with room to spare
    expect(WALLS.right).toBeGreaterThan(SUBJECT.x + 8);
    expect(WALLS.behind).toBeGreaterThan(EXAMINER.z + 8);
    expect(WALLS.behind).toBeGreaterThan(TABLE.near + 5);
    // the left-hand wall is where the door is, and the door's glass is all within the room's length and height
    expect(DOOR.x).toBeLessThan(TABLE.left);
    expect(DOOR.near - DOOR_LEAF.beside - DOOR_LEAF.frame).toBeGreaterThan(WALL.at);
    expect(DOOR.far + DOOR_LEAF.beside + DOOR_LEAF.frame).toBeLessThan(WALLS.behind);
    const ceiling = TABLE.floor + WALLS.ceiling;
    expect(DOOR.top + DOOR_LEAF.above + DOOR_LEAF.frame).toBeLessThan(ceiling);
    // the door is a door's height (about two metres ten) and a door's width (under a metre)
    const tall = DOOR.top + DOOR_LEAF.above - TABLE.floor,
      wide = DOOR.far - DOOR.near + 2 * DOOR_LEAF.beside;
    expect(tall).toBeGreaterThan(19.5);
    expect(tall).toBeLessThan(22.5);
    expect(wide).toBeGreaterThan(8);
    expect(wide).toBeLessThan(11);
    // from the examiner's seat, on an ordinary screen, none of the new walls is in the picture: only the far one
    const halfAcross = Math.tan(THREE.MathUtils.degToRad(15)) * (16 / 9);
    expect(Math.abs(DOOR.x - EXAMINER.x) / (EXAMINER.z - WALL.at)).toBeGreaterThan(halfAcross);
    expect((WALLS.right - EXAMINER.x) / (EXAMINER.z - WALL.at)).toBeGreaterThan(halfAcross);
  });
});

describe("the shadows of the police's lamp", () => {
  it('are worked out over the room, however far off the lamp is', () => {
    for (const far of [14, 30, 60, 95, 140, 240]) {
      const over = policeShadows(far);
      // the middle of the room is well inside them, with the whole room to either side of it
      expect(over.near).toBeLessThanOrEqual(Math.max(1, far - 20));
      expect(over.far).toBeGreaterThan(far + 20);
      expect(over.near).toBeGreaterThanOrEqual(0.5);
      // and they are no wider than takes the room in: at least as wide as the room, and not many times wider
      const across = far * Math.tan(over.spread);
      expect(across).toBeLessThanOrEqual(POLICE_SHADOWS.takesIn + 1e-9);
      expect(over.spread).toBeLessThanOrEqual(POLICE_LAMP.spread);
      if (far > 20) expect(across).toBeCloseTo(POLICE_SHADOWS.takesIn, 6);
    }
    // close to, it throws as wide as it ever did
    expect(policeShadows(8).spread).toBe(POLICE_LAMP.spread);
    // And a thing's shadow begins close behind it, wherever the lamp is: a tenth of a unit or so at the
    // middle of the room, and not a unit or two (which had the lamp shining in under the machine's front).
    for (const [far, toWall] of [
      [18, 3],
      [22, 5],
      [32, 14],
      [60, 44],
      [95, 80],
    ]) {
      const over = policeShadows(far, toWall);
      // (it begins short of the wall, which is the first thing in the lamp's way)
      expect(over.near).toBeLessThan(Math.max(toWall, 0.6));
      const depthOf = (d: number) => (over.far / (over.far - over.near)) * (1 - over.near / d);
      const behind = (depth: number) => over.near / (1 - (depth * (over.far - over.near)) / over.far);
      const slack = behind(depthOf(far) - over.bias) - far;
      expect(slack).toBeGreaterThan(0.03);
      expect(slack).toBeLessThan(0.25);
    }
  });
});

describe('two police flyers in sight at once', () => {
  it('have a halo each', () => {
    const traffic = new Traffic(seededRng(7));
    traffic.density = 0;
    expect(traffic.sendPatrol(true, 'arrive')).toBe(true);
    let both = 0,
      second = false;
    for (let i = 0; i < 60 * 16; i++) {
      traffic.update(1 / 60);
      if (!second && i > 60 * 3) second = traffic.sendPatrol(true, 'depart');
      const lit = traffic.halos.filter((h) => h.light.r + h.light.g + h.light.b > 0);
      if (lit.length >= 2) {
        both++;
        // (and they are round different lamps)
        expect(lit[0].at.distanceTo(lit[1].at)).toBeGreaterThan(1);
      }
    }
    expect(second).toBe(true);
    expect(both).toBeGreaterThan(60);
    expect(traffic.halos).toHaveLength(LENS_HALO.most);
    expect(traffic.halos[0]).toBe(traffic.halo);
    // what stands in the way of one stands in the way of all of them
    for (const halo of traffic.halos) expect(halo.occluders).toBe(traffic.halo.occluders);
  });
});
