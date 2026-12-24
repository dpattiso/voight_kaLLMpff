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
  MONITOR_ASPECT,
  MONITOR_TAKES_IN,
  SCOPE_STARTS,
  SCOPE_STOPS,
  SCOPE_WIDE,
  SCOPE_UP,
} from '../eye/EyeRenderer';
import { eyeFragment } from '../eye/eyeShader';
import { seededRng } from '../sim/rng';
import { Traffic } from './Traffic';
import {
  ASHTRAY,
  EXAMINER,
  MACHINE,
  LENS,
  LENS_LOOKS_UP,
  SEAT,
  SUBJECT_BACK,
  SUBJECT,
  TABLE,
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
import { SITTER } from './Furniture';
import { WALL, WINDOW } from './windowPattern';

const degrees = (radians: number) => (radians * 180) / Math.PI;

describe('the room as it is set out', () => {
  it('has the subject looking into a lens held a hand away, straight in front of them', () => {
    const lens = fromTheSeat(LENS);
    expect(lens.x).toBeCloseTo(0, 6);
    // (they sit at the lens, not along the table from it: that was tried, and they were put back)
    expect(SUBJECT_BACK).toBe(0);
    expect(lens.z).toBeGreaterThan(3);
    expect(lens.z).toBeLessThan(5); // 30 to 50 cm
    // ten centimetres lower than it was, which was level with the eye: so it looks up at the eye, a little
    expect(lens.y).toBeCloseTo(-0.9, 6);
    expect(degrees(LENS_LOOKS_UP)).toBeGreaterThan(9);
    expect(degrees(LENS_LOOKS_UP)).toBeLessThan(16);
    expect(Math.tan(LENS_LOOKS_UP)).toBeCloseTo(0.9 / lens.z, 6);
  });

  it('seats the subject at the end of a table of the usual height', () => {
    // the table: seventy-five centimetres, give or take; against the wall, and out past the examiner
    expect(-TABLE.floor).toBeGreaterThan(7.2);
    expect(-TABLE.floor).toBeLessThan(7.8);
    expect(TABLE.near).toBeGreaterThan(EXAMINER.z);
    // the examiner sees none of its ends from their seat on an ordinary screen: only its top, to the wall
    expect(TABLE.left).toBeLessThan(-15);
    // the subject's eye is a seated person's: a hundred and ten to a hundred and twenty-five centimetres off the floor,
    // and seventy to eighty above their seat (they lean in to the lens a little); no stander's is under a hundred and forty
    const offFloor = SUBJECT.y - TABLE.floor;
    expect(offFloor).toBeGreaterThan(11);
    expect(offFloor).toBeLessThan(12.5);
    expect(SEAT.high).toBeGreaterThan(4);
    expect(SEAT.high).toBeLessThan(4.8);
    expect(offFloor - SEAT.high).toBeGreaterThan(6.8);
    expect(offFloor - SEAT.high).toBeLessThan(8.2);
    // they are at its right-hand end: just beyond it, with the table in front of them and the lens over it
    expect(SUBJECT.x).toBeGreaterThan(TABLE.right + 0.4);
    expect(SUBJECT.x).toBeLessThan(TABLE.right + 1.6);
    expect(LENS.x).toBeLessThan(TABLE.right);
    expect(SUBJECT.z).toBeLessThan(TABLE.near);
    // and the ashtray is on it, in their reach
    expect(ASHTRAY.x).toBeLessThan(TABLE.right - 1);
    // the lens is held between the table and their eye: it looks up at someone sitting, not across at someone standing
    expect(LENS.y).toBeGreaterThan(2);
    expect(LENS.y).toBeLessThan(SUBJECT.y);
    // the figure in the chair is built about that eye: its head is a head's size, and its shoulders are under it
    expect(SITTER.head[1] * 2).toBeGreaterThan(2);
    expect(SITTER.head[1] * 2).toBeLessThan(2.5);
    expect(SUBJECT.y - SITTER.shoulders).toBeGreaterThan(0.8); // (clear of the table top)
    expect(SITTER.eyesApart * 2).toBeGreaterThan(0.55);
    expect(SITTER.eyesApart * 2).toBeLessThan(0.7);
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
    // (that is given by the eye's camera, for its angle: where the lens is, it is as it was)
    expect(eyeFragment).toContain('uniform vec2  FROM_BELOW;');
    const below = eye.uniforms.FROM_BELOW.value as THREE.Vector2;
    expect(below.x).toBeCloseTo(0.9, 9);
    expect(below.y).toBeCloseTo(1.16, 9);
    expect(eyeFragment).toContain('cutLo *= FROM_BELOW.x;');
    // The eye's camera can be put at another angle, to try it. As it stands (0 and 0) nothing is turned.
    const turn = eye.uniforms.uCam.value as THREE.Matrix3;
    expect(eye.eyeCamera.up).toBe(0);
    expect(eye.eyeCamera.round).toBe(0);
    eye.setEyeCamera();
    expect(turn.equals(new THREE.Matrix3())).toBe(true);
    // The rays themselves are turned: from below the camera looks up, and from round to one side back across.
    expect(eyeFragment).toContain('vec3 rd = (uCam * vec3(0.0, 0.0, -1.0)) * toHead;');
    // The face is a solid thing for those rays to meet: the ball under the lids, the socket beyond it, and the
    // lids laid on that with a thickness of their own and a sloped margin at the edge. Square on, a ray
    // meets it where it always did; from an angle, the lid is met sooner and hides what is behind its edge.
    expect(eyeFragment).toContain('float faceStands(vec2 s) {');
    expect(eyeFragment).toContain('s = through.xy + (standsHere - through.z) / toTheLens.z * toTheLens.xy;');
    expect(eyeFragment).toContain('stands = mix(stands, LID_DEEP * smoothstep(0.0, LID_SLOPE, outside), 0.7);');
    expect(eyeFragment).toContain('vec2 inLens = (vec3(s, standsHere) * uCam).xy;');
    const deep = Number(/const float LID_DEEP = ([\d.]+);/.exec(eyeFragment)![1]);
    const slope = Number(/const float LID_SLOPE = ([\d.]+);/.exec(eyeFragment)![1]);
    // (two millimetres or so, in a picture whose unit is seven and a half; and its margin is narrower than it is deep)
    expect(deep * 7.5).toBeGreaterThan(1.4);
    expect(deep * 7.5).toBeLessThan(2.6);
    expect(slope).toBeLessThan(deep);
    expect(/const float FACE_BALL = ([\d.]+);/.exec(eyeFragment)![1]).toBe(
      /const float GLOBE_R = ([\d.]+);/.exec(eyeFragment)![1],
    );
    const looks = () => new THREE.Vector3(0, 0, -1).applyMatrix3(turn);
    eye.setEyeCamera({ up: 30 });
    expect(looks().y).toBeCloseTo(0.5, 6);
    // (and the upper lashes, which stand out toward the lens, are seen longer from below)
    expect((eye.uniforms.FROM_BELOW.value as THREE.Vector2).y).toBeGreaterThan(1.16 * 1.2);
    expect(looks().x).toBeCloseTo(0, 6);
    // (and what it sees in the middle of its picture is a place below the middle of the eye)
    expect(new THREE.Vector3(0, 0, 1).applyMatrix3(turn).y).toBeLessThan(0);
    eye.setEyeCamera({ up: 0, round: 25 });
    expect(looks().x).toBeLessThan(-0.4);
    expect(looks().y).toBeCloseTo(0, 6);
    eye.setEyeCamera({ round: 0 });
    expect(turn.equals(new THREE.Matrix3())).toBe(true);
    expect((eye.uniforms.FROM_BELOW.value as THREE.Vector2).y).toBeCloseTo(1.16, 9);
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
    // (toward the nose it goes a little further than its widest view: as far as the inner corner of the eye)
    expect(f.x - f.scale * aspect).toBeGreaterThanOrEqual(SCOPE_STOPS - 1e-9);
    expect(f.x + f.scale * aspect).toBeLessThanOrEqual(wide.x + wide.scale * aspect + 1e-9);
    expect(f.y - f.scale).toBeGreaterThanOrEqual(wide.y - wide.scale - 1e-9);
    // (upward it goes a little further than its widest view: as far as the under edge of the brow)
    expect(f.y + f.scale).toBeLessThanOrEqual(wide.y + wide.scale + SCOPE_UP + 1e-9);
  };

  it('starts with the iris in the middle of the picture, whatever the shape of the screen', () => {
    for (const aspect of [1, 4 / 3, 16 / 10, 16 / 9, 21 / 9]) {
      const wide = scopeFraming(1, aspect, iris);
      expect(wide.x).toBeCloseTo(iris.x, 9);
      expect(wide.y).toBeCloseTo(iris.y, 9);
      // and closing in keeps it there
      for (const zoom of [1.5, 2.5, 4.5]) {
        const f = scopeFraming(zoom, aspect, iris);
        expect(f.x).toBeCloseTo(iris.x, 9);
        expect(f.y).toBeCloseTo(iris.y, 9);
      }
    }
    // as much of the picture is over the iris as under it: the lower lid has no more of it than the upper
    const wide = scopeFraming(1, 16 / 9, iris);
    expect(wide.y + wide.scale - iris.y).toBeCloseTo(iris.y - (wide.y - wide.scale), 9);
  });

  it('can be moved up to the edge of the brow, at any zoom, and no further', () => {
    for (const zoom of [1, 2, 4.5]) {
      const rest = scopeFraming(zoom, 16 / 9, iris);
      const up = scopeFraming(zoom, 16 / 9, iris, { x: 0, y: 9 });
      const wide = scopeFraming(1, 16 / 9, iris);
      expect(up.y + up.scale).toBeCloseTo(wide.y + wide.scale + SCOPE_UP, 9);
      // (at its widest that is not far: the view is aimed at the iris now, and has most of the way to the brow already)
      expect(up.y).toBeGreaterThan(rest.y + 0.2);
      // (and down it stops where it always did)
      const down = scopeFraming(zoom, 16 / 9, iris, { x: 0, y: -9 });
      expect(down.y - down.scale).toBeCloseTo(wide.y - wide.scale, 9);
    }
    // the brow's line is from about 0.6 above the middle of the eye: the top of the picture gets past that
    const wide = scopeFraming(1, 16 / 9, iris, { x: 0, y: 9 });
    expect(wide.y + wide.scale).toBeGreaterThan(0.9);
    expect(SCOPE_UP).toBeLessThan(0.8);
  });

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
    // at its widest that edge is short of there, for the view is centred on the iris: moved toward the nose as
    // far as it goes, it is exactly there. The far edge is short of the outer corner on any screen
    for (const aspect of [4 / 3, 16 / 9, 21 / 9]) {
      const wide = scopeFraming(1, aspect, iris);
      expect(wide.x - wide.scale * aspect).toBeGreaterThan(SCOPE_STOPS);
      const nosewards = scopeFraming(1, aspect, iris, { x: -9, y: 0 });
      expect(nosewards.x - nosewards.scale * aspect).toBeCloseTo(SCOPE_STOPS, 9);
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

  it('starts at its widest, so that coming through from the screen is no jump and nothing has to be backed out of', () => {
    expect(SCOPE_STARTS).toBe(1);
    // and the machine's own screen has the whole iris in it with a margin of white round it, on a screen that is all
    // but square; and it goes most of the way after the iris so as not to lose it
    expect(MONITOR_TAKES_IN).toBeGreaterThan(0.62);
    expect(MONITOR_TAKES_IN).toBeLessThan(0.8);
    expect(MONITOR_ASPECT).toBeGreaterThan(1);
    expect(MONITOR_ASPECT).toBeLessThan(1.15);
    expect(MONITOR_FOLLOWS).toBeGreaterThan(0.3);
    expect(MONITOR_FOLLOWS).toBeLessThan(0.8);
  });
});

describe('the picture in a long shallow window', () => {
  it('is never wider for its height than its widest, and the subject in the chair is outside it', async () => {
    const { WIDEST_PICTURE, pictureWide, EXAMINER, SUBJECT } = await import('./layout');
    expect(pictureWide(1280, 800)).toBe(1280);
    expect(pictureWide(1920, 1080)).toBe(1920);
    expect(pictureWide(3000, 400)).toBe(Math.round(400 * WIDEST_PICTURE));
    expect(pictureWide(3000, 400) / 400).toBeCloseTo(WIDEST_PICTURE, 2);
    // What the room's camera takes in at that width (it is 30 degrees from top to bottom, and looks straight
    // down the room from the examiner's seat): the figure in the chair, a unit and a half or so across, is beyond it.
    const halfAcross = Math.tan((15 * Math.PI) / 180) * WIDEST_PICTURE;
    const edge = EXAMINER.x + halfAcross * (EXAMINER.z - SUBJECT.z);
    expect(SUBJECT.x - 1.4).toBeGreaterThan(edge);
  });

  it("keeps the camera at the machine's screen above the table and all that lies on it, however far down the picture is moved", async () => {
    const { MONITOR_LOWEST, monitorDown } = await import('./layout');
    const { TABLE_TOP } = await import('./Table');
    const { DESK } = await import('./Desk');
    // the tallest thing on the table before the machine is the binder: the camera stays well over it, and over the pen on its papers
    const tallest =
      TABLE_TOP + Math.max(DESK.binder.size[1], DESK.folder.size[1] + 5 * DESK.sheet.apart + DESK.pen.thick);
    expect(MONITOR_LOWEST).toBeGreaterThan(tallest + 0.4);
    // (the main screen's middle is at 1.38, and the camera before it, as it is before it is moved, about as high)
    const high = 1.38;
    for (const half of [0.95, 1.5, 2.4])
      for (const zoom of [1, 1.5, 2, 3, 4]) {
        const down = monitorDown(high, half, zoom);
        expect(high - down).toBeGreaterThanOrEqual(MONITOR_LOWEST - 1e-9);
        // never further than the plain view shows, either
        expect(down).toBeLessThanOrEqual(half * (1 - 1 / zoom) + 1e-9);
        expect(down).toBeGreaterThanOrEqual(0);
      }
    // not zoomed in, it does not move at all; zoomed right in, it is the table that stops it
    expect(monitorDown(high, 1.5, 1)).toBe(0);
    expect(monitorDown(high, 1.5, 4)).toBeCloseTo(high - MONITOR_LOWEST);
    // and the foot of the main screen can still be brought into the picture (its lower edge is at about 0.52)
    expect(MONITOR_LOWEST - 0.95 / 4).toBeLessThan(0.66);
    // (a camera that starts below that height, on some odd window, is simply not taken lower)
    expect(monitorDown(0.5, 1.5, 4)).toBe(0);
  });
});
