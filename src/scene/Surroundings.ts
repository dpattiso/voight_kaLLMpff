import * as THREE from 'three';
import { DOOR, PANE_GLOW, SHADE_LETS } from './Corridor';
import { KEY } from './Room';
import { SLAT_SOLID, WINDOW, WINDOW_SLATS } from './windowPattern';

// What the room's shiny things have to reflect.
//
// Metal, glass and lacquer show mostly what is round them, so what is round them
// has to be this room and not some other: one bright window with a blind across
// it, in the far wall and off to the right; dark walls; a dark ceiling; the
// table, with the window's light lying on it in a streak; and the dim wall
// behind the examiner, which is all a surface facing the lens has to mirror.
// It is built once, roughly, as a box of plain glowing surfaces seen from where
// the machine stands, and blurred into the form the materials read.

/** Where the surroundings are seen from: about the middle of the machine. */
const FROM = new THREE.Vector3(0.2, 1.6, 0);

function blindPicture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#0b0906';
  g.fillRect(0, 0, 64, 256);
  const pitch = 256 / WINDOW_SLATS;
  for (let k = 0; k < WINDOW_SLATS; k++) {
    const shine = g.createLinearGradient(0, k * pitch, 0, (k + 1) * pitch);
    const edge = SLAT_SOLID / 2;
    shine.addColorStop(edge, 'rgba(255,255,255,0)');
    shine.addColorStop(edge + 0.12, 'rgba(255,255,255,1)');
    shine.addColorStop(1 - edge - 0.12, 'rgba(255,255,255,1)');
    shine.addColorStop(1 - edge, 'rgba(255,255,255,0)');
    g.fillStyle = shine;
    g.fillRect(0, k * pitch, 64, pitch);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
}

function streakPicture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 128, 128);
  const glow = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
}

/** The room as its shiny things see it, ready to be given to the scene. */
export function makeSurroundings(renderer: THREE.WebGLRenderer): THREE.Texture {
  const room = new THREE.Scene();
  const glowing = (r: number, g: number, b: number, map?: THREE.Texture) =>
    new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), map, side: THREE.DoubleSide });
  const sheet = (
    w: number,
    h: number,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    turnY = 0,
    turnX = 0,
  ) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(x - FROM.x, y - FROM.y, z - FROM.z);
    mesh.rotation.set(turnX, turnY, 0);
    room.add(mesh);
  };
  // the far wall, and the window in it
  sheet(90, 50, glowing(0.012, 0.02, 0.022), 0, 8, -12.2);
  sheet(2 * WINDOW.half, 2 * WINDOW.half, glowing(13, 10.8, 7.8, blindPicture()), WINDOW.x, WINDOW.y, -12);
  // the side walls and the ceiling
  sheet(60, 50, glowing(0.01, 0.016, 0.018), -28, 8, 5, Math.PI / 2);
  sheet(60, 50, glowing(0.014, 0.018, 0.018), 28, 8, 5, -Math.PI / 2);
  sheet(90, 60, glowing(0.008, 0.012, 0.014), 0, 16, 5, 0, Math.PI / 2);
  // the wall behind the examiner: all there is for a face turned to the lens to mirror
  sheet(90, 50, glowing(0.2, 0.235, 0.25), 0, 8, 24, Math.PI);
  // The door, in the side wall behind the examiner's left shoulder: its pane, glowing dully through the
  // shade drawn down over it, and the bright strip of bare glass under the shade's hem. (Nobody passing:
  // this picture of the room is made once. The subject's eye, which can see the door, mirrors it as it is.)
  const along = (DOOR.near + DOOR.far) / 2,
    tall = DOOR.top - DOOR.bottom;
  const dull = PANE_GLOW.map((v) => v * SHADE_LETS) as [number, number, number];
  sheet(DOOR.far - DOOR.near, tall, glowing(...dull), DOOR.x + 0.1, (DOOR.bottom + DOOR.top) / 2, along, Math.PI / 2);
  sheet(
    DOOR.far - DOOR.near,
    tall * DOOR.hem,
    glowing(...PANE_GLOW),
    DOOR.x + 0.15,
    DOOR.bottom + (tall * DOOR.hem) / 2,
    along,
    Math.PI / 2,
  );
  // the table, and the window's light where it lies on it and bounces
  sheet(90, 60, glowing(0.022, 0.014, 0.01), 0, 0.06, 5, 0, -Math.PI / 2);
  const reach = 0 - WINDOW.z + 3;
  sheet(
    9,
    16,
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.55, 0.4, 0.26),
      map: streakPicture(),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    WINDOW.x - KEY.across * reach,
    0.08,
    2,
    0,
    -Math.PI / 2,
  );

  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(room, 0.025, 0.1, 120).texture;
  pmrem.dispose();
  room.traverse((o) => {
    const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    mesh.material.map?.dispose();
    mesh.material.dispose();
  });
  return texture;
}
