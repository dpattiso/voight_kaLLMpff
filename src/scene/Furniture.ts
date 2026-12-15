import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { DOOR, PANE_GLOW, SHADE_LETS } from './Corridor';
import { LENS, SEAT, SUBJECT, TABLE, WALLS } from './layout';
import { TABLE_TOP } from './Table';
import { WALL } from './windowPattern';

// What the room has in it besides the machine: the table as a made thing, the floor it stands on,
// the subject's chair, and the subject.
//
// None of it is seen from the examiner's seat, or next to none: the table fills the bottom of
// that picture and the subject is off its right-hand edge. It is here because the room is a room,
// and can now be walked round (editorCamera.ts): and so that what the lens is pointed at is there
// to be seen. The lens looks at the left eye of somebody sitting down, at the end of the table.

/** How the subject is built, in the room's units (a tenth of a metre). */
export const SITTER = {
  /** The head: half its width, its height and its depth; and how far behind the eyes its middle is. */
  head: [0.76, 1.12, 0.98] as const,
  eyesAhead: 0.8,
  /** Half the distance between the eyes. */
  eyesApart: 0.32,
  /** How far below the eyes the shoulders are, and how far apart. */
  shoulders: 2.35,
  across: 3.9,
  /** How far forward of the hips the head is carried: they lean in to the lens. */
  leans: 0.9,
};

/** How bright the door's glass is drawn, for each unit of the corridor's light on it (the window, which is 13, is the brightest thing in the room). */
export const DOOR_GLOWS = 0.16;

const UP = new THREE.Vector3(0, 1, 0);

/** A limb: a rounded bar from one place to another. */
function limb(from: THREE.Vector3, to: THREE.Vector3, radius: number, material: THREE.Material): THREE.Mesh {
  const long = from.distanceTo(to);
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, long, 6, 16), material);
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, to.clone().sub(from).normalize());
  return mesh;
}

/** The door: how far it stands either side of its pane of glass and above it, and how thick it and its frame are. */
export const DOOR_LEAF = { beside: 0.9, above: 1.4, thick: 0.4, frame: 0.7 };

export interface Furniture {
  /**
   * The walls, the ceiling and the door. The table's polish does not mirror them: its reflections
   * were made for a room that was dark beyond the window's wall, and are left as they were.
   */
  unreflected: THREE.Object3D[];
  /** The subject, in their chair: to be put out of sight when they have walked out. (The chair stays.) */
  sitter: THREE.Group;
  /** Everything that was added: none of it throws a shadow, and all of it takes them. */
  all: THREE.Group;
}

export function buildFurniture(scene: THREE.Scene): Furniture {
  const all = new THREE.Group();
  const floorAt = TABLE_TOP + TABLE.floor;
  const wood = new THREE.MeshStandardMaterial({ color: 0x120a07, roughness: 0.55, metalness: 0 });
  const box = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material,
    r = 0.04,
  ) => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, 0.45 * Math.min(w, h, d))), material);
    mesh.position.set(x, y, z);
    all.add(mesh);
    return mesh;
  };

  // The table: under its top a slab of the same wood, a rail set in from its edges, and a leg at each corner.
  const wide = TABLE.right - TABLE.left,
    deep = TABLE.near - WALL.at;
  const midX = (TABLE.left + TABLE.right) / 2,
    midZ = (TABLE.near + WALL.at) / 2;
  box(wide, TABLE.thick, deep, midX, TABLE_TOP - TABLE.thick / 2 - 0.004, midZ, wood, 0.06);
  box(wide - 2.4, 0.9, deep - 2.4, midX, TABLE_TOP - TABLE.thick - 0.45, midZ, wood, 0.05);
  for (const x of [TABLE.left + 1.0, TABLE.right - 1.0])
    for (const z of [WALL.at + 1.0, TABLE.near - 1.0])
      box(0.8, -TABLE.floor - TABLE.thick, 0.8, x, (TABLE_TOP - TABLE.thick + floorAt) / 2, z, wood, 0.08);

  // The floor: dark boards, a long way each way.
  const floor = new THREE.Mesh(
    // (the room's own floor, wall to wall: there is none of it outside the windows)
    new THREE.PlaneGeometry(WALLS.right - DOOR.x, WALLS.behind - WALL.at).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x0b0c0d, roughness: 0.82, metalness: 0 }),
  );
  floor.position.set((WALLS.right + DOOR.x) / 2, floorAt, (WALLS.behind + WALL.at) / 2);
  all.add(floor);

  // The subject sits facing the lens (as far as that is level: the lens is a little below their eye).
  const ahead = LENS.clone().sub(SUBJECT).setY(0).normalize();
  const right = new THREE.Vector3().crossVectors(ahead, UP);
  const place = (forward: number, up: number, toRight: number) =>
    SUBJECT.clone().addScaledVector(ahead, forward).addScaledVector(right, toRight).setY(up);
  const turn = Math.atan2(-ahead.x, -ahead.z); // (a thing built facing -z, turned to face that way)
  const seatAt = floorAt + SEAT.high;

  // The chair: steel, with a seat and a back of dark leather. It stays when the subject goes.
  const steel = new THREE.MeshStandardMaterial({ color: 0x2a2f31, roughness: 0.35, metalness: 0.9 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x0d0e0f, roughness: 0.6, metalness: 0 });
  const chair = new THREE.Group();
  const hips = place(-SITTER.eyesAhead - SITTER.leans - 0.6, seatAt, SITTER.eyesApart);
  chair.position.copy(hips);
  chair.rotation.y = turn;
  const part = (w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.05), material);
    mesh.position.set(x, y, z);
    chair.add(mesh);
  };
  part(4.4, 0.5, 4.2, 0, -0.25, -0.9, leather); // (its seat runs forward of the hips, under the thighs)
  part(4.2, 4.6, 0.45, 0, 3.0, 1.45, leather); // its back
  for (const x of [-2.0, 2.0]) {
    part(0.22, SEAT.high - 0.5, 0.22, x, -0.5 - (SEAT.high - 0.5) / 2, -2.8, steel);
    part(0.22, SEAT.high + 4.9, 0.22, x, (5.3 - SEAT.high) / 2 - 0.1, 1.6, steel);
  }
  all.add(chair);

  // The subject. Not a portrait: a seated figure of the right size in a dark coat, its left eye
  // where the lens is looking. Its hands are in its lap, under the table.
  const sitter = new THREE.Group();
  const coat = new THREE.MeshStandardMaterial({ color: 0x14171a, roughness: 0.88, metalness: 0 });
  const skin = new THREE.MeshStandardMaterial({ color: 0x6a4f3e, roughness: 0.7, metalness: 0 });
  const [headWide, headTall, headDeep] = SITTER.head;
  const head = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), skin);
  head.scale.set(headWide, headTall, headDeep);
  head.position.copy(place(-SITTER.eyesAhead, SUBJECT.y + 0.12, SITTER.eyesApart));
  head.rotation.y = turn;
  sitter.add(head);
  const neckTop = place(-SITTER.eyesAhead - 0.15, SUBJECT.y - 0.9, SITTER.eyesApart);
  const chest = place(-SITTER.eyesAhead - 0.45, SUBJECT.y - SITTER.shoulders, SITTER.eyesApart);
  sitter.add(limb(neckTop, chest.clone().setY(chest.y + 0.3), 0.5, skin));
  // the trunk: from the hips up to the shoulders, leaning in
  const trunkTop = chest.clone().setY(chest.y - 0.9);
  const trunkFoot = hips.clone().setY(seatAt + 0.2);
  const rises = trunkTop.clone().sub(trunkFoot);
  const trunk = new THREE.Mesh(new RoundedBoxGeometry(SITTER.across * 0.86, rises.length() + 1.0, 2.3, 4, 0.9), coat);
  trunk.position.copy(trunkFoot).add(trunkTop).multiplyScalar(0.5);
  // (built upright and facing -z: turned to face the lens, then tipped forward as far as they lean)
  trunk.rotation.order = 'YXZ';
  trunk.rotation.y = turn;
  trunk.rotation.x = -Math.atan2(Math.hypot(rises.x, rises.z), rises.y);
  sitter.add(trunk);
  const shoulderBar = limb(
    chest.clone().addScaledVector(right, -SITTER.across / 2 + 0.6),
    chest.clone().addScaledVector(right, SITTER.across / 2 - 0.6),
    0.62,
    coat,
  );
  sitter.add(shoulderBar);
  for (const side of [-1, 1]) {
    // an arm: down from the shoulder to an elbow by the ribs, and forward to a hand in the lap
    const shoulder = chest.clone().addScaledVector(right, side * (SITTER.across / 2 - 0.3));
    const elbow = hips
      .clone()
      .addScaledVector(right, side * 2.1)
      .addScaledVector(ahead, 0.9)
      .setY(seatAt + 2.0);
    const hand = hips
      .clone()
      .addScaledVector(right, side * 0.7)
      .addScaledVector(ahead, 2.9)
      .setY(seatAt + 1.35);
    sitter.add(limb(shoulder, elbow, 0.48, coat), limb(elbow, hand, 0.4, coat));
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), skin);
    fist.position.copy(hand).addScaledVector(ahead, 0.35);
    sitter.add(fist);
    // a leg: along the seat to the knee, and down to a foot on the floor
    const hip = hips
      .clone()
      .addScaledVector(right, side * 0.95)
      .setY(seatAt + 0.75);
    const knee = hip.clone().addScaledVector(ahead, 4.3);
    const ankle = knee
      .clone()
      .addScaledVector(ahead, 0.5)
      .setY(floorAt + 0.75);
    sitter.add(limb(hip, knee, 0.72, coat), limb(knee, ankle, 0.52, coat));
    const shoe = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.7, 2.7, 2, 0.25), leather);
    shoe.position
      .copy(ankle)
      .addScaledVector(ahead, 0.75)
      .setY(floorAt + 0.36);
    shoe.rotation.y = turn;
    sitter.add(shoe);
  }
  all.add(sitter);

  // The walls and the ceiling. The far wall, with the window, is the room's already (Room.ts).
  const shell = new THREE.Group();
  const plaster = new THREE.MeshStandardMaterial({ color: 0x10191b, roughness: 0.95, metalness: 0 });
  const ceilingAt = floorAt + WALLS.ceiling;
  const left = DOOR.x,
    tall = ceilingAt - floorAt,
    midY = (ceilingAt + floorAt) / 2;
  const long = WALLS.behind - WALL.at,
    midLong = (WALLS.behind + WALL.at) / 2;
  const across = WALLS.right - left,
    midAcross = (WALLS.right + left) / 2;
  const slab = (w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    shell.add(mesh);
    return mesh;
  };
  slab(0.5, tall, long, left - 0.25, midY, midLong, plaster); // the wall the door is in
  slab(0.5, tall, long, WALLS.right + 0.25, midY, midLong, plaster); // the wall behind the subject
  slab(across, tall, 0.5, midAcross, midY, WALLS.behind + 0.25, plaster); // the wall behind the examiner
  slab(
    across + 1,
    0.5,
    long + 1,
    midAcross,
    ceilingAt + 0.25,
    midLong,
    new THREE.MeshStandardMaterial({ color: 0x0b1113, roughness: 0.95 }),
  );
  // a skirting along the foot of each of them, and a strip light's housing along the ceiling, unlit
  const trim = new THREE.MeshStandardMaterial({ color: 0x0a0f10, roughness: 0.6 });
  slab(0.16, 1.0, long, left + 0.08, floorAt + 0.5, midLong, trim);
  slab(0.16, 1.0, long, WALLS.right - 0.08, floorAt + 0.5, midLong, trim);
  slab(across, 1.0, 0.16, midAcross, floorAt + 0.5, WALLS.behind - 0.08, trim);
  slab(1.6, 0.5, 12, 0, ceilingAt - 0.25, 4, trim);

  // The door, in the left-hand wall: a plain dark leaf in a frame, with a pane of frosted glass in
  // its upper half and a shade pulled most of the way down behind the glass. The corridor's light is
  // on: the bare strip of glass below the shade's hem is bright with it, and the shade glows.
  const doorMid = (DOOR.near + DOOR.far) / 2,
    paneWide = DOOR.far - DOOR.near,
    paneTall = DOOR.top - DOOR.bottom;
  const leafTop = DOOR.top + DOOR_LEAF.above,
    leafWide = paneWide + 2 * DOOR_LEAF.beside;
  const leafWood = new THREE.MeshStandardMaterial({ color: 0x0d1314, roughness: 0.5, metalness: 0.1 });
  const face = left + DOOR_LEAF.thick / 2;
  // (the leaf, as four pieces round the glass)
  slab(DOOR_LEAF.thick, DOOR.bottom - floorAt, leafWide, face, (DOOR.bottom + floorAt) / 2, doorMid, leafWood);
  slab(DOOR_LEAF.thick, DOOR_LEAF.above, leafWide, face, DOOR.top + DOOR_LEAF.above / 2, doorMid, leafWood);
  for (const side of [-1, 1])
    slab(
      DOOR_LEAF.thick,
      paneTall,
      DOOR_LEAF.beside,
      face,
      (DOOR.bottom + DOOR.top) / 2,
      doorMid + (side * (paneWide + DOOR_LEAF.beside)) / 2,
      leafWood,
    );
  // (its frame, and a handle on the side nearer the examiner)
  for (const side of [-1, 1])
    slab(
      DOOR_LEAF.thick + 0.2,
      leafTop - floorAt + DOOR_LEAF.frame,
      DOOR_LEAF.frame,
      face,
      (leafTop + DOOR_LEAF.frame + floorAt) / 2,
      doorMid + (side * (leafWide + DOOR_LEAF.frame)) / 2,
      trim,
    );
  slab(
    DOOR_LEAF.thick + 0.2,
    DOOR_LEAF.frame,
    leafWide + 2 * DOOR_LEAF.frame,
    face,
    leafTop + DOOR_LEAF.frame / 2,
    doorMid,
    trim,
  );
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 1.1, 12),
    new THREE.MeshStandardMaterial({ color: 0x8a8f90, roughness: 0.3, metalness: 1 }),
  );
  handle.rotation.x = Math.PI / 2;
  handle.position.set(left + DOOR_LEAF.thick + 0.35, floorAt + 10.2, DOOR.near - DOOR_LEAF.beside + 0.75);
  shell.add(handle);
  // (the glass: the bare strip under the hem, and the shade above it)
  const glow = new THREE.Color(...PANE_GLOW).multiplyScalar(DOOR_GLOWS);
  const hemAt = DOOR.bottom + DOOR.hem * paneTall;
  const pane = (from: number, to: number, lets: number) => {
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(paneWide, to - from),
      new THREE.MeshBasicMaterial({ color: glow.clone().multiplyScalar(lets) }),
    );
    glass.rotation.y = Math.PI / 2; // (it faces into the room: toward +x)
    glass.position.set(left + DOOR_LEAF.thick * 0.6, (from + to) / 2, doorMid);
    shell.add(glass);
  };
  pane(DOOR.bottom, hemAt, 1);
  pane(hemAt, DOOR.top, SHADE_LETS);
  all.add(shell);

  // None of it throws a shadow (the room's light and the shafts in its smoke are as they were
  // with nobody drawn in the chair); all of it stands in whatever light there is.
  all.traverse((o) => {
    o.castShadow = false;
    o.receiveShadow = true;
  });
  scene.add(all);
  return { sitter, all, unreflected: [shell] };
}
