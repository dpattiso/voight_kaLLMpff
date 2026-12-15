import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EDITOR_CAMERA, EditorCamera } from './editorCamera';

const EXAMINER = new THREE.Vector3(0.3, 1.75, 11.2),
  LOOKS_AT = new THREE.Vector3(0.15, 1.05, 0);

describe("the editor's camera", () => {
  it("is on the examiner's seat until it is taken off, and taking it moves nothing", () => {
    const cam = new EditorCamera();
    expect(cam.on).toBe(false);
    cam.take(EXAMINER, LOOKS_AT);
    expect(cam.on).toBe(true);
    expect(cam.position().distanceTo(EXAMINER)).toBeLessThan(1e-9);
    expect(cam.pivot.distanceTo(LOOKS_AT)).toBe(0);
    const three = new THREE.PerspectiveCamera();
    cam.apply(three);
    const looks = three.getWorldDirection(new THREE.Vector3());
    expect(looks.angleTo(LOOKS_AT.clone().sub(EXAMINER))).toBeLessThan(1e-6);
    cam.release();
    expect(cam.on).toBe(false);
  });

  it('turns about what it looks at with the left button: the pivot stays, and stays as far off', () => {
    const cam = new EditorCamera();
    cam.take(EXAMINER, LOOKS_AT);
    const far = cam.distance;
    // dragged to the right, it goes round to the left of the room (what is looked at turns to the right)
    cam.turn(200, 0);
    expect(cam.pivot.distanceTo(LOOKS_AT)).toBe(0);
    expect(cam.position().distanceTo(LOOKS_AT)).toBeCloseTo(far, 9);
    expect(cam.position().x).toBeLessThan(EXAMINER.x - 5);
    expect(cam.position().y).toBeCloseTo(EXAMINER.y, 9);
    // dragged down, it rises: and it never goes over the top
    cam.turn(0, 100);
    expect(cam.position().y).toBeGreaterThan(EXAMINER.y + 3);
    cam.turn(0, 5000);
    expect(cam.above).toBe(EDITOR_CAMERA.steepest);
    expect(cam.position().distanceTo(LOOKS_AT)).toBeCloseTo(far, 9);
    cam.turn(0, -50000);
    expect(cam.above).toBe(-EDITOR_CAMERA.steepest);
    // all the way round is where it began
    const once = new EditorCamera();
    once.take(EXAMINER, LOOKS_AT);
    once.turn((2 * Math.PI) / EDITOR_CAMERA.turns, 0);
    expect(once.position().distanceTo(EXAMINER)).toBeLessThan(1e-6);
  });

  it('moves across the picture and up and down it with the right button, what is under the pointer staying there', () => {
    const cam = new EditorCamera();
    cam.take(new THREE.Vector3(0, 0, 10), new THREE.Vector3(0, 0, 0));
    const fov = 30,
      height = 800;
    // from straight in front: dragged right, the room goes right (so the camera and its pivot go left), level
    cam.pan(100, 0, height, fov);
    const perPixel = (2 * 10 * Math.tan(THREE.MathUtils.degToRad(15))) / height;
    expect(cam.pivot.x).toBeCloseTo(-100 * perPixel, 9);
    expect(cam.pivot.y).toBeCloseTo(0, 9);
    expect(cam.position().x).toBeCloseTo(cam.pivot.x, 9);
    expect(cam.position().z).toBeCloseTo(10, 9);
    // dragged down, the room goes down: the camera goes up
    cam.pan(0, 50, height, fov);
    expect(cam.pivot.y).toBeCloseTo(50 * perPixel, 9);
    // it neither turns nor comes nearer
    expect(cam.distance).toBe(10);
    expect(cam.round).toBe(0);
    // from any side it is still across the picture and up it: never toward what is looked at or away
    const side = new EditorCamera();
    side.take(new THREE.Vector3(7, 4, -3), new THREE.Vector3(1, 1, 1));
    const before = side.pivot.clone(),
      looks = side.pivot.clone().sub(side.position()).normalize();
    side.pan(37, -81, height, fov);
    expect(side.pivot.clone().sub(before).dot(looks)).toBeCloseTo(0, 9);
    // and in a picture of the camera's own, the old pivot has moved as many pixels as the drag
    const three = new THREE.PerspectiveCamera(fov, 1.5, 0.1, 500);
    side.apply(three);
    three.updateMatrixWorld();
    const seen = before.clone().project(three);
    expect((seen.x * 1.5 * height) / 2).toBeCloseTo(37, 4);
    expect((-seen.y * height) / 2).toBeCloseTo(-81, 4);
  });

  it('goes nearer and further with the wheel, between limits', () => {
    const cam = new EditorCamera();
    cam.take(EXAMINER, LOOKS_AT);
    const far = cam.distance;
    cam.dolly(-300);
    expect(cam.distance).toBeLessThan(far);
    expect(cam.pivot.distanceTo(LOOKS_AT)).toBe(0);
    cam.dolly(-1e6);
    expect(cam.distance).toBe(EDITOR_CAMERA.nearest);
    cam.dolly(1e6);
    expect(cam.distance).toBe(EDITOR_CAMERA.furthest);
  });
});
