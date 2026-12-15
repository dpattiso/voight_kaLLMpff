import * as THREE from 'three';

// The editor's camera: for looking at the room from where the game never does.
//
// The game's camera sits in the examiner's seat and does not leave it. With the developer's console
// up, the camera can be taken off that seat and moved: it is held on a pivot (a point of the room it
// looks at), at some distance, and from some direction.
//
//   dragging with the left button   turns it about the pivot (the pivot stays where it is, and stays
//                                   in the middle of the picture)
//   dragging with the right button  moves the pivot, and the camera with it, across the picture and
//                                   up and down it: what was under the pointer stays under it
//   the wheel                       takes it nearer the pivot, or further off
//
// It begins wherever the game's camera is, looking where that looks, so that taking hold of it
// changes nothing until it is moved.

/** How far a drag turns it (radians for each pixel), how the wheel closes in, and the limits it is kept to. */
export const EDITOR_CAMERA = {
  turns: 0.005,
  wheel: 0.0012,
  /** Never quite straight down or straight up: it would not know which way was up. */
  steepest: THREE.MathUtils.degToRad(88),
  nearest: 0.5,
  furthest: 400,
};

export class EditorCamera {
  /** Whether it has been taken off the examiner's seat. */
  on = false;
  /** The point it looks at and turns about. */
  readonly pivot = new THREE.Vector3();
  /** How far off it is, which way round (0 looks along -z, as the examiner does), and how far above level it stands. */
  distance = 10;
  round = 0;
  above = 0;

  /** Take it off the seat: from where the game's camera is, looking at this point. */
  take(from: THREE.Vector3, lookingAt: THREE.Vector3): void {
    const off = from.clone().sub(lookingAt);
    this.pivot.copy(lookingAt);
    this.distance = THREE.MathUtils.clamp(off.length(), EDITOR_CAMERA.nearest, EDITOR_CAMERA.furthest);
    this.round = Math.atan2(off.x, off.z);
    this.above = Math.asin(THREE.MathUtils.clamp(off.y / Math.max(off.length(), 1e-9), -1, 1));
    this.on = true;
  }

  /** Give it back to the game. */
  release(): void {
    this.on = false;
  }

  /** Where the camera is. */
  position(into = new THREE.Vector3()): THREE.Vector3 {
    const level = Math.cos(this.above);
    return into
      .set(Math.sin(this.round) * level, Math.sin(this.above), Math.cos(this.round) * level)
      .multiplyScalar(this.distance)
      .add(this.pivot);
  }

  /** Turn it about the pivot: so many pixels across and down the picture. */
  turn(dx: number, dy: number): void {
    this.round -= dx * EDITOR_CAMERA.turns;
    this.above = THREE.MathUtils.clamp(
      this.above + dy * EDITOR_CAMERA.turns,
      -EDITOR_CAMERA.steepest,
      EDITOR_CAMERA.steepest,
    );
  }

  /**
   * Move it across the picture and up and down it, pivot and all: so many pixels, in a picture so
   * many pixels high taken at this angle of view (degrees, top to bottom). What is at the pivot's
   * distance moves with the pointer.
   */
  pan(dx: number, dy: number, height: number, fov: number): void {
    const perPixel = (2 * this.distance * Math.tan(THREE.MathUtils.degToRad(fov / 2))) / Math.max(height, 1);
    // (the picture's own across and up, in the room)
    const across = new THREE.Vector3(Math.cos(this.round), 0, -Math.sin(this.round));
    const up = new THREE.Vector3(
      -Math.sin(this.round) * Math.sin(this.above),
      Math.cos(this.above),
      -Math.cos(this.round) * Math.sin(this.above),
    );
    this.pivot.addScaledVector(across, -dx * perPixel).addScaledVector(up, dy * perPixel);
  }

  /** Nearer the pivot or further off: by the wheel's turn. */
  dolly(deltaY: number): void {
    this.distance = THREE.MathUtils.clamp(
      this.distance * Math.exp(deltaY * EDITOR_CAMERA.wheel),
      EDITOR_CAMERA.nearest,
      EDITOR_CAMERA.furthest,
    );
  }

  /** Put a camera where this is, looking at the pivot. */
  apply(camera: THREE.Camera): void {
    this.position(camera.position);
    camera.lookAt(this.pivot);
  }
}
