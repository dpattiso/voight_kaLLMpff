import * as THREE from 'three';

// A shader is not made ready until the first time something is drawn with it, and making one ready
// stops everything while it is done: a tenth of a second on a quick machine, and several seconds on a
// laptop that has slowed its processor to keep cool. Left to itself the game did that in the middle of
// an interview: the first time a hauler came to the window, the first time a cigarette was lit (fourteen
// of them at once, for the smoke), the first time the scope was put to the eye. The picture froze, and
// the sound with it. So they are all made ready at the start, behind the opening screen.

/** Every material an object holds directly: the passes of a smoke, say, which are not in any scene. */
export function materialsOf(holder: object): THREE.Material[] {
  const found = new Set<THREE.Material>();
  for (const value of Object.values(holder)) {
    if ((value as THREE.Material | null)?.isMaterial) found.add(value as THREE.Material);
    else if ((value as THREE.Mesh | null)?.isMesh) {
      const material = (value as THREE.Mesh).material;
      for (const m of Array.isArray(material) ? material : [material]) if (m?.isMaterial) found.add(m);
    }
  }
  return [...found];
}

const flat = new THREE.PlaneGeometry(2, 2);
const eyeOfIt = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

/** Make these materials' shaders ready, as they will be used when drawing to whatever is being drawn to now. */
export function compileMaterials(renderer: THREE.WebGLRenderer, materials: THREE.Material[]): void {
  if (!materials.length) return;
  const scene = new THREE.Scene();
  for (const material of materials) scene.add(new THREE.Mesh(flat, material));
  renderer.compile(scene, eyeOfIt);
}
