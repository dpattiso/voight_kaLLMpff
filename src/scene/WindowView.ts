import * as THREE from 'three';
import { OUTSIDE_LAYER, WINDOW } from './windowPattern';

// What the window shows, as a picture. The subject's eye reflects the window,
// and a reflection that can be looked at through the scope has to be of what
// is really there: so the view out through the window (the glow of the city
// and everything flying past in front of it, lamps, searchlights and all) is
// drawn to a small picture every frame, from where the examiner sits and
// framed exactly on the glass, and the eye mirrors that picture.
//
// Only what is outside is drawn (everything outside is marked as such, on its
// own layer): the blind is the eye's own business, and so is the rain.

export class WindowView {
  private readonly target: THREE.WebGLRenderTarget;
  private readonly camera = new THREE.PerspectiveCamera();

  /** from: where the window is looked at from. */
  constructor(from: THREE.Vector3, size = 384) {
    this.target = new THREE.WebGLRenderTarget(size, size, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: true,
    });
    const camera = this.camera;
    camera.position.copy(from);
    camera.layers.set(OUTSIDE_LAYER);
    camera.updateMatrixWorld();
    // A view squarely at the wall, but taking in only the window's own rectangle, wherever
    // that lies off to the side: the picture's edges are the window's edges.
    const near = 1,
      far = 800;
    const k = near / (from.z - WINDOW.z);
    camera.projectionMatrix.makePerspective(
      (WINDOW.x - WINDOW.half - from.x) * k,
      (WINDOW.x + WINDOW.half - from.x) * k,
      (WINDOW.y + WINDOW.half - from.y) * k,
      (WINDOW.y - WINDOW.half - from.y) * k,
      near,
      far,
    );
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }

  /** The picture: clear sky is the colour of the city's glow, and whatever is in front of it is there in front of it. */
  get texture(): THREE.Texture {
    return this.target.texture;
  }

  /** Where in the picture a point in the world falls: 0..1 across and up. For tests and tuning. */
  locate(point: THREE.Vector3, into = new THREE.Vector3()): THREE.Vector3 {
    into.copy(point).applyMatrix4(this.camera.matrixWorldInverse).applyMatrix4(this.camera.projectionMatrix);
    return into.set(into.x * 0.5 + 0.5, into.y * 0.5 + 0.5, into.z);
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    // (The shadows in the room are redrawn by whichever view asks next. Not this one: it sees
    // only what is outside, and would leave the room with the shadows of that alone.)
    const shadows = renderer.shadowMap;
    const auto = shadows.autoUpdate,
      due = shadows.needsUpdate;
    shadows.autoUpdate = false;
    shadows.needsUpdate = false;
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.render(scene, this.camera);
    renderer.setRenderTarget(previous);
    shadows.autoUpdate = auto;
    shadows.needsUpdate = due;
  }
}
