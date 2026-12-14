import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  EyeRenderer,
  MONITOR_AIM_Y,
  PUPIL_AT,
  WINDOW_LIGHT,
  WINDOW_SEEN,
  WINDOW_SPAN,
  scopeFraming,
  scopeWide,
  MONITOR_FOLLOWS,
  MONITOR_TAKES_IN,
  SCOPE_STARTS,
  SCOPE_STOPS,
  SCOPE_WIDE,
} from '../eye/EyeRenderer';
import { eyeFragment } from '../eye/eyeShader';
import { seededRng } from '../sim/rng';
import {
  PUFF_HIDES,
  PUFF_LASTS,
  PUFF_NEAR_SIDE,
  PUFF_PIECES,
  PUFF_THICK,
  SMOKE_SHAPES,
  SmokePuff,
  smokeShapes,
  type SmokeLayer,
} from './Smoke';
import { Traffic } from './Traffic';
import {
  ASHTRAY,
  EXAMINER,
  MACHINE,
  LENS,
  LENS_LOOKS_UP,
  SUBJECT,
  WINDOW_CENTRE,
  asTheLensHasIt,
  bearingFromTheSeat,
  fromTheSeat,
  gazeAcross,
  gazeToward,
  inTheEyesPicture,
  machineToRoom,
  roomToMachine,
} from './layout';
import { ARM, BODY, SCREENS } from '../machine/body';
import { WALL, WINDOW } from './windowPattern';

const degrees = (radians: number) => (radians * 180) / Math.PI;

describe('the room as it is set out', () => {
  it('has the subject looking into a lens held a hand away, straight in front of them', () => {
    const lens = fromTheSeat(LENS);
    expect(lens.x).toBeCloseTo(0, 6);
    expect(lens.z).toBeGreaterThan(3);
    expect(lens.z).toBeLessThan(5); // 30 to 50 cm
    // ten centimetres lower than it was, which was level with the eye: so it looks up at the eye, a little
    expect(lens.y).toBeCloseTo(-0.9, 6);
    expect(degrees(LENS_LOOKS_UP)).toBeGreaterThan(9);
    expect(degrees(LENS_LOOKS_UP)).toBeLessThan(16);
    expect(Math.tan(LENS_LOOKS_UP)).toBeCloseTo(0.9 / lens.z, 6);
  });

  it('gives the eye its lights as the lens has them, from below, and points the lens at the pupil', () => {
    // what is level with the eye and straight in front of it is above the middle of the lens's picture
    const ahead = asTheLensHasIt(new THREE.Vector3(0, 0, 1));
    expect(ahead.y).toBeCloseTo(Math.sin(LENS_LOOKS_UP), 9);
    expect(ahead.length()).toBeCloseTo(1, 9);
    // the way to the lens itself is the middle of it
    const toLens = asTheLensHasIt(new THREE.Vector3(0, -Math.sin(LENS_LOOKS_UP), Math.cos(LENS_LOOKS_UP)));
    expect(toLens.x).toBeCloseTo(0, 9);
    expect(toLens.y).toBeCloseTo(0, 9);
    expect(toLens.z).toBeCloseTo(1, 9);
    // the eye's lights are turned so, and are still of unit length
    const eye = new EyeRenderer();
    const key = eye.uniforms.uKeyDir.value as THREE.Vector3;
    expect(key.distanceTo(asTheLensHasIt(WINDOW_LIGHT.clone()))).toBeLessThan(1e-9);
    expect(key.length()).toBeCloseTo(1, 3);
    expect((eye.uniforms.uWindowDir.value as THREE.Vector3).y).toBeGreaterThan(WINDOW_SEEN.y);
    // the monitor's picture has the pupil in its middle, with the head at rest: across, and up and down
    expect(PUPIL_AT).toBe(0.16);
    expect(eyeFragment).toContain('const float EYE_X = 0.16;');
    expect(MONITOR_AIM_Y).toBe(0);
    // and seen from below, the lower lid's edge stands a little higher against the eye
    const below = /const vec2 FROM_BELOW = vec2\(([\d.]+), ([\d.]+)\);/.exec(eyeFragment)!;
    expect(Number(below[1])).toBeLessThan(0.95);
    expect(Number(below[1])).toBeGreaterThan(0.75);
    expect(eyeFragment).toContain('cutLo *= FROM_BELOW.x;');
  });

  it('puts the window in front of the subject and to their right, where they can see all of it', () => {
    const edges = [-1, 1].map((side) =>
      bearingFromTheSeat(new THREE.Vector3(WINDOW.x + side * WINDOW.half, WINDOW.y, WINDOW.z)),
    );
    for (const edge of edges) {
      expect(degrees(edge.round)).toBeGreaterThan(15); // off to the right of the lens, clear of it
      expect(degrees(edge.round)).toBeLessThan(60); // and well inside what a person sees without turning round
    }
    expect(Math.abs(degrees(bearingFromTheSeat(WINDOW_CENTRE).up))).toBeLessThan(10);
    // (across the table with their back to the far wall, they could not: it would be behind them)
    expect(fromTheSeat(WINDOW_CENTRE).z).toBeGreaterThan(0);
  });

  it("lights the eye from where the window is: the left of the eye's picture, the nose's side", () => {
    const toWindow = inTheEyesPicture(WINDOW_CENTRE);
    expect(toWindow.x).toBeLessThan(-0.4);
    expect(toWindow.z).toBeGreaterThan(0.4);
    expect(WINDOW_LIGHT.x).toBeLessThan(0);
    expect(WINDOW_LIGHT.z).toBeGreaterThan(0);
    // the eye's own light comes from within the window's span, as the subject has it
    const light = degrees(Math.atan2(-WINDOW_LIGHT.x, WINDOW_LIGHT.z));
    const left = degrees(bearingFromTheSeat(new THREE.Vector3(WINDOW.x - WINDOW.half, WINDOW.y, WINDOW.z)).round);
    const right = degrees(bearingFromTheSeat(new THREE.Vector3(WINDOW.x + WINDOW.half, WINDOW.y, WINDOW.z)).round);
    expect(light).toBeGreaterThan(left);
    expect(light).toBeLessThan(right);
  });

  it("mirrors the window in the eye on the nose's side, with its foot level with the pupil", () => {
    // (it was once mirrored where its light comes from, which is the sky: up at eleven o'clock, as if the subject sat on the floor;
    // and then with its middle level with the pupil, as if their eye were half way up the window)
    const foot = Math.atan2(WINDOW_SEEN.y, Math.hypot(WINDOW_SEEN.x, WINDOW_SEEN.z)) - Math.atan(WINDOW_SPAN);
    expect(Math.abs(foot)).toBeLessThan(0.01);
    expect(WINDOW_SEEN.x).toBeLessThan(-0.4);
    expect(WINDOW_SEEN.z).toBeGreaterThan(0.4);
    expect(WINDOW_LIGHT.y).toBeGreaterThan(WINDOW_SEEN.y);
  });

  it('turns the eye toward the nose, and not out of its socket, to look out of the window', () => {
    const gaze = gazeToward(WINDOW_CENTRE);
    expect(gaze.x).toBeLessThan(-0.3);
    expect(gaze.x).toBeGreaterThan(-0.6);
    expect(Math.abs(gaze.y)).toBeLessThan(0.1);
    const lens = gazeToward(LENS);
    expect(lens.x).toBeCloseTo(0, 6);
    // higher things are looked up at
    expect(gazeToward(new THREE.Vector3(WINDOW.x, WINDOW.y + 8, WINDOW.z - 10)).y).toBeGreaterThan(gaze.y + 0.05);
  });

  it('has somewhere for the subject to look the other way: across the room, and lower', () => {
    const window = gazeToward(WINDOW_CENTRE),
      across = gazeAcross();
    // the other side, and about as far round
    expect(Math.sign(across.x)).toBe(-Math.sign(window.x));
    expect(Math.abs(across.x)).toBeGreaterThan(0.25);
    expect(Math.abs(across.x)).toBeLessThanOrEqual(Math.abs(window.x));
    // down at the table, not level with the window
    expect(across.y).toBeLessThan(window.y - 0.04);
    expect(across.y).toBeGreaterThan(-0.2);
  });

  it('seats the subject at the end of the table, beside the examiner and out of their view', () => {
    const examiner = bearingFromTheSeat(EXAMINER);
    expect(degrees(examiner.round)).toBeLessThan(-70); // off to their left
    expect(degrees(examiner.round)).toBeGreaterThan(-120);
    // The examiner looks square at the far wall. Even on a very wide screen the subject's head is off its edge.
    for (const aspect of [4 / 3, 16 / 9, 21 / 9]) {
      const halfWidth = Math.max(Math.tan(THREE.MathUtils.degToRad(15)) * aspect, 4.6 / EXAMINER.z);
      const edge = EXAMINER.x + halfWidth * (EXAMINER.z - SUBJECT.z);
      expect(SUBJECT.x - 0.9).toBeGreaterThan(edge);
    }
    // the ashtray is within their reach, and nearer the examiner than the machine's front is: they can get to it too
    expect(Math.hypot(SUBJECT.x - ASHTRAY.x, SUBJECT.z - ASHTRAY.z)).toBeLessThan(4.5);
    expect(ASHTRAY.z).toBeGreaterThan(MACHINE.pivot.z + 0.8);
    expect(Math.hypot(EXAMINER.x - ASHTRAY.x, EXAMINER.z - ASHTRAY.z)).toBeLessThan(9);
  });

  it('stands the machine in front of the examiner, a little off square, its screens turned from the subject', () => {
    // where its own measure has it: the middle of its main screen is what it is turned about, and that is where it stands
    expect(MACHINE.at.distanceTo(MACHINE.pivot)).toBeCloseTo(0, 9);
    for (const place of [new THREE.Vector3(...BODY.housing.slice(3)), new THREE.Vector3(...ARM.elbow)])
      expect(roomToMachine(machineToRoom(place)).distanceTo(place)).toBeCloseTo(0, 9);
    expect(machineToRoom(new THREE.Vector3(...SCREENS.main)).x).toBeCloseTo(MACHINE.at.x, 9);
    // the examiner has its screens very nearly square on
    const examiner = roomToMachine(EXAMINER);
    const [mx, , face] = SCREENS.main;
    expect(examiner.z).toBeGreaterThan(face + 8);
    expect(Math.abs(degrees(Math.atan2(examiner.x - mx, examiner.z - face)))).toBeLessThan(6);
    // The subject, at the end of the table, is all but edge on to the main screen: under three degrees off its
    // face, from where nothing on it can be made out. (It is turned from them, a little: square to the table it
    // would be nearer six.)
    const eye = roomToMachine(SUBJECT);
    const off = degrees(Math.atan2(eye.z - face, eye.x - mx));
    expect(off).toBeLessThan(3);
    expect(degrees(MACHINE.turn)).toBeLessThan(-2);
    expect(degrees(Math.atan2(SUBJECT.z - MACHINE.at.z, SUBJECT.x - MACHINE.at.x))).toBeGreaterThan(off + 2);
    // and the two small screens, set back beside the main one's housing, have that housing between them and the subject
    const [w, h, d, x, y, z] = BODY.housing;
    for (const small of SCREENS.small) {
      const to = new THREE.Vector3(...small);
      let near = 0,
        far = 1;
      for (const [from, toward, least, most] of [
        [eye.x, to.x, x - w / 2, x + w / 2],
        [eye.y, to.y, y - h / 2, y + h / 2],
        [eye.z, to.z, z - d / 2, z + d / 2],
      ]) {
        const a = (least - from) / (toward - from),
          b = (most - from) / (toward - from);
        near = Math.max(near, Math.min(a, b));
        far = Math.min(far, Math.max(a, b));
      }
      expect(near).toBeLessThan(far);
    }
  });

  it('gives the subject the great craft that call at the building when the examiner has them, and not before', () => {
    for (const call of ['sendHauler', 'sendBarge'] as const) {
      const traffic = new Traffic(seededRng(21));
      traffic.density = 0;
      traffic[call]();
      let seen = 0,
        most = 0;
      for (let t = 0; t < 40; t += 1 / 20) {
        traffic.update(1 / 20);
        // (what is outside is the same for both of them: the window as the examiner sees it)
        const sights = traffic.sightsFrom(EXAMINER).filter((s) => s.kind !== 'car');
        if (sights.length) seen += 1 / 20;
        for (const s of sights) {
          // what the list says of where to look agrees with the room: measured at the wall, whose opening it is seen through
          const k = (EXAMINER.z - WALL.at) / (EXAMINER.z - s.at.z);
          expect(s.u).toBeCloseTo((EXAMINER.x + (s.at.x - EXAMINER.x) * k - WINDOW.x) / WINDOW.half, 6);
          expect(Math.abs(s.u)).toBeLessThanOrEqual(1); // (what is looked at is the part in the window, never a part behind the wall)
          most = Math.max(most, 1 - Math.abs(s.u));
          // and to look at it the eye turns toward the nose
          expect(gazeToward(s.at).x).toBeLessThan(-0.2);
        }
      }
      expect(seen).toBeGreaterThan(3); // in their window for a good few seconds
      expect(most).toBeGreaterThan(0.3); // and not just at its edge
    }
  }, 60000);
});

describe('the scope, moved about', () => {
  const iris = { x: 0.16, y: 0 };
  const within = (f: { x: number; y: number; scale: number }, aspect: number) => {
    const wide = scopeFraming(1, aspect, iris);
    expect(f.x - f.scale * aspect).toBeGreaterThanOrEqual(wide.x - wide.scale * aspect - 1e-9);
    expect(f.x + f.scale * aspect).toBeLessThanOrEqual(wide.x + wide.scale * aspect + 1e-9);
    expect(f.y - f.scale).toBeGreaterThanOrEqual(wide.y - wide.scale - 1e-9);
    expect(f.y + f.scale).toBeLessThanOrEqual(wide.y + wide.scale + 1e-9);
  };

  it('never takes in more than it did at its widest', () => {
    const wide = scopeFraming(1, 16 / 9, iris);
    expect(wide.scale).toBe(scopeWide(16 / 9));
    // it cannot be drawn back past that
    expect(scopeFraming(0.5, 16 / 9, iris)).toEqual(wide);
    // nor moved, at its widest: there is nowhere to go
    const pushed = scopeFraming(1, 16 / 9, iris, { x: 3, y: -2 });
    expect(pushed.x).toBeCloseTo(wide.x);
    expect(pushed.y).toBeCloseTo(wide.y);
    expect(pushed.panX).toBeCloseTo(0);
  });

  it('can be moved about when closed in, as far as the edge of the widest view and no further', () => {
    for (const aspect of [4 / 3, 16 / 9])
      for (const zoom of [1.2, 2, 4.5])
        for (const pan of [
          { x: 0, y: 0 },
          { x: 0.2, y: -0.1 },
          { x: 9, y: 9 },
          { x: -9, y: -9 },
          { x: 9, y: -9 },
        ]) {
          const f = scopeFraming(zoom, aspect, iris, pan);
          within(f, aspect);
          // a small move is taken whole; a move past the edge is cut short, and says so
          if (Math.abs(pan.x) < 1 && zoom >= 2) expect(f.panX).toBeCloseTo(pan.x);
          if (Math.abs(pan.x) > 1) expect(Math.abs(f.panX)).toBeLessThan(Math.abs(pan.x));
        }
    // closed right in, there is the whole eye to move across
    const left = scopeFraming(4.5, 16 / 9, iris, { x: -9, y: 0 }),
      right = scopeFraming(4.5, 16 / 9, iris, { x: 9, y: 0 });
    expect(right.x - left.x).toBeGreaterThan(2.4);
  });

  it('stops at the inner corner of the eye, whatever the shape of the screen', () => {
    for (const aspect of [1, 4 / 3, 16 / 9, 21 / 9, 32 / 9])
      for (const zoom of [1, 1.5, 3, 4.5])
        for (const pan of [
          { x: 0, y: 0 },
          { x: -9, y: 0 },
          { x: -9, y: 9 },
        ]) {
          const f = scopeFraming(zoom, aspect, { x: -0.3, y: 0 }, pan);
          expect(f.x - f.scale * aspect).toBeGreaterThanOrEqual(SCOPE_STOPS - 1e-9);
        }
    // at its widest that edge is exactly there, and the far edge is short of the outer corner on any screen
    for (const aspect of [4 / 3, 16 / 9, 21 / 9]) {
      const wide = scopeFraming(1, aspect, iris);
      expect(wide.x - wide.scale * aspect).toBeCloseTo(SCOPE_STOPS, 9);
      expect(wide.x + wide.scale * aspect).toBeLessThan(1.98 + 0.16);
      expect(wide.scale).toBeCloseTo(scopeWide(aspect), 12);
      expect(wide.scale).toBeLessThanOrEqual(SCOPE_WIDE);
    }
  });

  it('is closer in than it was', () => {
    expect(SCOPE_WIDE).toBeLessThan(1.15);
  });
});

describe('the scope with its limits off', () => {
  it('backs out as far as it is asked and goes where it is put', () => {
    const iris = { x: 0.2, y: 0.05 };
    const out = scopeFraming(0.25, 16 / 9, iris, { x: 0, y: 0 }, true);
    expect(out.scale).toBeCloseTo(scopeWide(16 / 9) / 0.25, 9);
    // the whole eye, corner to corner, with room to spare
    expect(out.x - out.scale * (16 / 9)).toBeLessThan(-2.2);
    expect(out.x + out.scale * (16 / 9)).toBeGreaterThan(2.4);
    const moved = scopeFraming(0.25, 16 / 9, iris, { x: 5, y: -4 }, true);
    expect(moved.x - out.x).toBeCloseTo(5, 9);
    expect(moved.y - out.y).toBeCloseTo(-4, 9);
    // (and with them on it is as it was)
    expect(scopeFraming(0.25, 16 / 9, iris)).toEqual(scopeFraming(1, 16 / 9, iris));
  });

  it('starts well closer in than its widest: on the iris, with no bare brow over it', () => {
    expect(SCOPE_STARTS).toBeCloseTo(1.7, 9);
    // and the machine's own screen is closer than it was by the same, going half way after the iris so as not to lose it
    expect(1 / MONITOR_TAKES_IN).toBeCloseTo(1.3, 1);
    expect(MONITOR_FOLLOWS).toBeGreaterThan(0.3);
    expect(MONITOR_FOLLOWS).toBeLessThan(0.8);
  });
});

describe('a breath of smoke let out across the table', () => {
  const MOUTH = new THREE.Vector3(6.7, 3.1, 2.4),
    BEHIND = new THREE.Vector3(0.8, 2.9, -2.8),
    NEAR = new THREE.Vector3(2.4, 2.3, 2.5);
  const breath = (seed = 4) =>
    new SmokePuff({ density: new THREE.Texture() } as unknown as SmokeLayer, MOUTH, BEHIND, NEAR, seededRng(seed), 24);
  const pieces = (puff: SmokePuff) =>
    puff.group.children.filter((c) => c.visible) as Array<THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>>;

  it('is made of shapes worked out beforehand: ragged, each different, and gone before its own edge', () => {
    const size = 48;
    const shapes = smokeShapes(size);
    expect(shapes.length).toBe(4 * 4 * size * size);
    expect(Array.from(smokeShapes(size))).toEqual(Array.from(shapes)); // the same every time
    const thick = (k: number, i: number, j: number) =>
      shapes[4 * ((Math.floor(k / 2) * size + j) * 2 * size + (k % 2) * size + i)];
    const sums: number[] = [];
    for (let k = 0; k < SMOKE_SHAPES; k++) {
      let sum = 0,
        full = 0,
        clear = 0;
      for (let j = 0; j < size; j++)
        for (let i = 0; i < size; i++) {
          const d = thick(k, i, j);
          sum += d;
          if (d > 200) full++;
          if (d === 0) clear++;
          // nothing of it at the edge of its own quarter of the picture, to show as a square
          if (i === 0 || j === 0 || i === size - 1 || j === size - 1) expect(d).toBe(0);
        }
      sums.push(sum);
      // thick hearts, and a good deal of clear air: not a haze, and not a disc
      expect(full).toBeGreaterThan(0.02 * size * size);
      expect(clear).toBeGreaterThan(0.3 * size * size);
      expect(clear).toBeLessThan(0.9 * size * size);
    }
    expect(new Set(sums).size).toBe(SMOKE_SHAPES);
    // lit from one side: within a shape the light on it is not all one value
    let least = 255,
      most = 0;
    for (let n = 1; n < shapes.length; n += 4) {
      least = Math.min(least, shapes[n]);
      most = Math.max(most, shapes[n]);
    }
    expect(most - least).toBeGreaterThan(120);
  });

  it('is let out in a dozen pieces, thick, which go off behind the machine: all but a few', () => {
    expect(PUFF_HIDES).toBeGreaterThan(0.9);
    expect(PUFF_THICK).toBeGreaterThan(1.2);
    const puff = breath();
    puff.emit();
    for (let t = 0; t < 4; t += 1 / 30) puff.update(1 / 30);
    const out = pieces(puff);
    expect(out.length).toBe(PUFF_PIECES);
    // (the machine's screen faces the room at 1.8; its housing's back is at -0.9)
    const behind = out.filter((m) => m.position.z < 1.5).length;
    const nearSide = out.filter((m) => m.position.z > 1.9).length;
    expect(nearSide).toBe(PUFF_NEAR_SIDE);
    expect(behind).toBe(PUFF_PIECES - PUFF_NEAR_SIDE);
    // (and the first of it is already past the back of the housing)
    expect(out.filter((m) => m.position.z < -0.9).length).toBeGreaterThanOrEqual(2);
    // they have come well in from the subject, and are still thick
    for (const m of out) expect(MOUTH.x - m.position.x).toBeGreaterThan(1.5);
    const amounts = out.map((m) => m.material.uniforms.uAmount.value as number);
    expect(Math.max(...amounts)).toBeGreaterThan(1.3);
    // what strays the near side is the thin of it
    const strayed = out.filter((m) => m.position.z > 1.9).map((m) => m.material.uniforms.uAmount.value as number);
    expect(Math.max(...strayed)).toBeLessThan(0.6 * Math.max(...amounts));
    // and no two pieces are the one shape in the one place
    expect(new Set(out.map((m) => m.position.x.toFixed(2))).size).toBeGreaterThan(PUFF_PIECES - 2);
  });

  it('spreads, rises, thins away and is gone; and a second breath can be let out before it has', () => {
    const puff = breath(9);
    puff.emit();
    for (let t = 0; t < 3; t += 0.1) puff.update(0.1);
    const early = pieces(puff).map((m) => ({ y: m.position.y, size: m.scale.y }));
    for (let t = 3; t < 8; t += 0.1) puff.update(0.1);
    const later = pieces(puff).map((m) => ({ y: m.position.y, size: m.scale.y }));
    const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
    expect(mean(later.map((p) => p.y))).toBeGreaterThan(mean(early.map((p) => p.y)) + 0.5);
    expect(mean(later.map((p) => p.size))).toBeGreaterThan(mean(early.map((p) => p.size)) + 0.5);
    const two = breath(2);
    two.emit();
    for (let t = 0; t < 3; t += 0.1) two.update(0.1);
    two.emit();
    for (let t = 0; t < 2; t += 0.1) two.update(0.1);
    expect(two.inTheAir).toBe(2 * PUFF_PIECES);
    for (let t = 0; t < PUFF_LASTS[1] + 2; t += 0.1) two.update(0.1);
    expect(two.inTheAir).toBe(0);
  });
});
