import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { DOOR, PANE_GLOW, SHADE_LETS } from './Corridor';
import { EXAMINER, LENS, SEAT, SUBJECT, TABLE, WALLS } from './layout';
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

/**
 * Where the subject is when they have got to their feet, and are leaning over the table on their hands.
 * head: the middle of the head, from the hips as they were in the chair (toward the lens, to the
 * figure's right, and above the floor). chair: how far back the chair is shoved as they come up out of it.
 */
export const STANDS = { head: [1.75, -0.7, 14.7] as const, chair: 1.9 };

/** A limb: a rounded bar from one place to another. */
function limb(from: THREE.Vector3, to: THREE.Vector3, radius: number, material: THREE.Material): THREE.Mesh {
  const long = from.distanceTo(to);
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, long, 6, 16), material);
  // (how long it was made, ends and all: it is stretched from that to wherever its ends are put)
  mesh.userData.made = long + 2 * radius;
  mesh.userData.radius = radius;
  return refit(mesh, from, to);
}

const way = new THREE.Vector3();
/** Put a limb between two places. */
function refit(mesh: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3): THREE.Mesh {
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, way.copy(to).sub(from).normalize());
  mesh.scale.y = (from.distanceTo(to) + 2 * (mesh.userData.radius as number)) / (mesh.userData.made as number);
  return mesh;
}

/** The door: how far it stands either side of its pane of glass and above it, and how thick it and its frame are. */
export const DOOR_LEAF = { beside: 0.9, above: 1.4, thick: 0.4, frame: 0.7 };

export interface Furniture {
  /** The subject, in their chair: to be put out of sight when they have walked out. (The chair stays.) */
  sitter: THREE.Group;
  /**
   * Put the subject as they are: how far up out of the chair (0 in it .. 1 on their feet, leaning over
   * the table on their hands); how far the right hand has gone under the table, to what some of them
   * have there; and how far that has been brought out and pointed at the examiner. Each 0 .. 1.
   */
  pose(stand: number, reach: number, draw: number): void;
  /** Where the subject's left eye is, as they are put now. (In the chair: where the lens is set to look.) */
  eye: THREE.Vector3;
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

  // The subject. Not a portrait: a figure of the right size in a dark coat, its left eye where the lens
  // is looking. In the chair its hands are in its lap, under the table. It can also get to its feet and
  // lean over the table on its hands; put a hand under the table to what it has there; and bring that
  // out and point it (pose, below). It is one set of joints, moved between the places they have in each.
  const sitter = new THREE.Group();
  const coat = new THREE.MeshStandardMaterial({ color: 0x14171a, roughness: 0.88, metalness: 0 });
  const skin = new THREE.MeshStandardMaterial({ color: 0x6a4f3e, roughness: 0.7, metalness: 0 });
  const gunmetal = new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.38, metalness: 0.85 });
  const [headWide, headTall, headDeep] = SITTER.head;
  const eyeHigh = SUBJECT.y - floorAt;
  /** A place given from the hips as they are in the chair: forward (toward the lens), to the figure's right, and above the floor. */
  const at = (forward: number, toRight: number, high: number) =>
    hips
      .clone()
      .addScaledVector(ahead, forward)
      .addScaledVector(right, toRight)
      .setY(floorAt + high);
  type Side = {
    shoulder: THREE.Vector3;
    elbow: THREE.Vector3;
    hand: THREE.Vector3;
    hip: THREE.Vector3;
    knee: THREE.Vector3;
    ankle: THREE.Vector3;
  };
  type Joints = {
    head: THREE.Vector3;
    neck: THREE.Vector3;
    chest: THREE.Vector3;
    hips: THREE.Vector3;
    sides: [Side, Side];
  };
  const half = SITTER.across / 2 - 0.3;
  // In the chair, leaning in to the lens.
  const seated: Joints = {
    head: at(1.5, 0, eyeHigh + 0.12),
    neck: at(1.35, 0, eyeHigh - 0.9),
    chest: at(1.05, 0, eyeHigh - SITTER.shoulders),
    hips: at(0, 0, SEAT.high),
    sides: [-1, 1].map((side) => ({
      shoulder: at(1.05, side * half, eyeHigh - SITTER.shoulders),
      elbow: at(0.9, side * 2.1, SEAT.high + 2.0),
      hand: at(2.9, side * 0.7, SEAT.high + 1.35),
      hip: at(0, side * 0.95, SEAT.high + 0.75),
      knee: at(4.3, side * 0.95, SEAT.high + 0.75),
      ankle: at(4.8, side * 0.95, 0.75),
    })) as [Side, Side],
  };
  // On their feet: the chair shoved back, the feet drawn in under them, the weight on both hands, flat
  // on the table, and the head out over it and round toward the examiner.
  const tableHigh = TABLE_TOP - floorAt;
  const standing: Joints = {
    head: at(STANDS.head[0], STANDS.head[1], STANDS.head[2]),
    neck: at(1.6, -0.6, 13.7),
    chest: at(1.2, -0.45, 12.3),
    hips: at(-0.9, 0, 8.2),
    sides: [-1, 1].map((side) => {
      const shoulder = at(1.2, -0.45 + side * half, 12.3);
      const hand = side < 0 ? at(4.3, -2.3, tableHigh + 0.35) : at(4.9, -0.1, tableHigh + 0.35);
      return {
        shoulder,
        elbow: shoulder
          .clone()
          .lerp(hand, 0.5)
          .addScaledVector(right, side * 0.7)
          .add(new THREE.Vector3(0, 0.3, 0)),
        hand,
        hip: at(-0.9, side * 0.95, 8.7),
        knee: at(0.5, side * 0.95, 4.6),
        ankle: at(0.1, side * 0.95, 0.75),
      };
    }) as [Side, Side],
  };
  const head = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), skin);
  head.scale.set(headWide, headTall, headDeep);
  head.rotation.y = turn;
  // (the trunk is made as long as it is in the chair, from just above the hips to just under the shoulders)
  const trunkMade =
    seated.chest
      .clone()
      .setY(seated.chest.y - 0.9)
      .distanceTo(seated.hips.clone().setY(seated.hips.y + 0.2)) + 1.0;
  const trunk = new THREE.Mesh(new RoundedBoxGeometry(SITTER.across * 0.86, trunkMade, 2.3, 4, 0.9), coat);
  const facing = new THREE.Quaternion().setFromAxisAngle(UP, turn);
  const neck = limb(seated.neck, seated.chest, 0.5, skin);
  const shoulderBar = limb(seated.sides[0].shoulder, seated.sides[1].shoulder, 0.62, coat);
  sitter.add(head, trunk, neck, shoulderBar);
  const limbs = [0, 1].map((i) => {
    const j = seated.sides[i];
    const parts = {
      upper: limb(j.shoulder, j.elbow, 0.48, coat),
      fore: limb(j.elbow, j.hand, 0.4, coat),
      fist: new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), skin),
      thigh: limb(j.hip, j.knee, 0.72, coat),
      shin: limb(j.knee, j.ankle, 0.52, coat),
      shoe: new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.7, 2.7, 2, 0.25), leather),
    };
    parts.shoe.rotation.y = turn;
    sitter.add(...Object.values(parts));
    return parts;
  });
  // What some of them have on them: a small pistol, in the right hand once it has been brought out.
  const pistol = new THREE.Group();
  {
    const barrel = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.34, 1.5, 2, 0.06), gunmetal);
    barrel.position.set(0, 0.2, -0.55);
    const grip = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.85, 0.42, 2, 0.08), gunmetal);
    grip.position.set(0, -0.2, 0.05);
    grip.rotation.x = 0.25;
    pistol.add(barrel, grip);
    pistol.visible = false;
  }
  sitter.add(pistol);
  all.add(sitter);

  const eye = SUBJECT.clone();
  const mix = (a: THREE.Vector3, b: THREE.Vector3, t: number) => a.clone().lerp(b, t);
  const ease = (t: number) => {
    const x = Math.min(1, Math.max(0, t));
    return x * x * (3 - 2 * x);
  };
  const chairHome = chair.position.clone();
  const pose = (stand: number, reach: number, draw: number): void => {
    const s = ease(stand),
      r = ease(reach),
      d = ease(draw);
    const headAt = mix(seated.head, standing.head, s);
    const neckAt = mix(seated.neck, standing.neck, s);
    const chestAt = mix(seated.chest, standing.chest, s);
    const hipsAt = mix(seated.hips, standing.hips, s);
    head.position.copy(headAt);
    refit(neck, neckAt, chestAt.clone().setY(chestAt.y + 0.3));
    // the trunk: from the hips up to the shoulders, turned to face the lens and tipped the way they lean
    const foot = hipsAt.clone().setY(hipsAt.y + 0.2),
      top = chestAt.clone().setY(chestAt.y - 0.9);
    const rises = top.clone().sub(foot);
    trunk.position.copy(foot).add(top).multiplyScalar(0.5);
    trunk.quaternion.setFromUnitVectors(UP, rises.clone().normalize()).multiply(facing);
    trunk.scale.y = (rises.length() + 1.0) / trunkMade;
    refit(
      shoulderBar,
      chestAt.clone().addScaledVector(right, -SITTER.across / 2 + 0.6),
      chestAt.clone().addScaledVector(right, SITTER.across / 2 - 0.6),
    );
    limbs.forEach((parts, i) => {
      const a = seated.sides[i],
        b = standing.sides[i];
      const shoulder = mix(a.shoulder, b.shoulder, s);
      let elbow = mix(a.elbow, b.elbow, s),
        hand = mix(a.hand, b.hand, s);
      if (i === 1) {
        // The right hand. Under the table, to what is there: in at the front of the coat, low on the other side.
        const inside = mix(hipsAt, chestAt, 0.4).addScaledVector(ahead, 0.95).addScaledVector(right, -0.55);
        const tucked = shoulder
          .clone()
          .addScaledVector(right, 0.75)
          .addScaledVector(ahead, 0.35)
          .setY(shoulder.y - 2.35);
        hand = hand.lerp(inside, r);
        elbow = elbow.lerp(tucked, r);
        // And out again, with it: the arm straight, and what is in the hand pointed where the examiner sits.
        const way = EXAMINER.clone().sub(shoulder).normalize();
        hand = hand.lerp(shoulder.clone().addScaledVector(way, 4.7), d);
        elbow = elbow.lerp(
          shoulder
            .clone()
            .addScaledVector(way, 2.4)
            .setY(shoulder.y + 2.4 * way.y - 0.2),
          d,
        );
        pistol.visible = d > 0.35;
        pistol.position.copy(hand).addScaledVector(way, 0.55);
        pistol.lookAt(pistol.position.clone().add(way));
      }
      refit(parts.upper, shoulder, elbow);
      refit(parts.fore, elbow, hand);
      parts.fist.position.copy(hand).addScaledVector(hand.clone().sub(elbow).normalize(), 0.35);
      const hip = mix(a.hip, b.hip, s),
        knee = mix(a.knee, b.knee, s),
        ankle = mix(a.ankle, b.ankle, s);
      refit(parts.thigh, hip, knee);
      refit(parts.shin, knee, ankle);
      parts.shoe.position
        .copy(ankle)
        .addScaledVector(ahead, 0.75)
        .setY(floorAt + 0.36);
    });
    // (the chair goes back as they come up out of it)
    chair.position.copy(chairHome).addScaledVector(ahead, -STANDS.chair * s);
    // the left eye: where it is in the head, wherever the head has got to
    eye
      .copy(headAt)
      .addScaledVector(ahead, SITTER.eyesAhead)
      .addScaledVector(right, -SITTER.eyesApart)
      .setY(headAt.y - 0.12);
  };
  pose(0, 0, 0);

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
  return { sitter, pose, eye, all };
}
