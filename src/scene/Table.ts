import * as THREE from 'three';
import { WOOD_TILE, makeMahogany } from './wood';
import { WORN, makeWear } from './wear';
import { TABLE } from './layout';
import { WALL } from './windowPattern';

// The table top: dark mahogany with a dull finish, lit the way a dull top is.
//
//   It mirrors nothing. (It was polished, and mirrored the room: the room drawn a second time from
//   beneath the table, for every picture. That was half of all the work the page did for a picture, and
//   on a laptop that was already too warm it was what made everything stutter.) What a dull finish does
//   with a bright thing standing on it is lay a soft glow of that thing's colour along the wood toward
//   whoever is looking: not its shape, only its light. That is worked out for each of the machine's lamps
//   and screens, from where it is and where the eye is, and costs next to nothing.
//
//   The machine's lamps and screens also light the wood itself: each throws a
//   pool of its own colour onto the top in front of it, as bright as the lamp
//   is at that moment. The window's light and the lamps of what goes past it reach the
//   table as they reach everything else in the room, with their shadows.

/** Something on the machine that gives off light. */
export interface Lamp {
  /** Where it is, in the room. */
  position: THREE.Vector3;
  /** Its colour and brightness at this moment. */
  light: THREE.Color;
  /** Roughly how big it is across: a wide source lights softly up close. */
  size: number;
}

/**
 * How high the table top is. Everything that stands on it is built from the
 * floor of the scene (y = 0) with rounded lower edges, and seen from as low as
 * the examiner sits, light showed under those edges: things looked as if they
 * were floating. The top is a little above the floor, so that they stand in it
 * by the depth of that rounding and meet it squarely.
 */
export const TABLE_TOP = 0.06;

/** How many lamps the table can be lit by. */
export const MAX_LAMPS = 8;

/**
 * The glow a lamp lays in the finish (lampGlow). tight: how narrow the patch is (a mirror's would be
 * endlessly so; 1 is no patch at all, only an even wash). bright: how strong it is, against the pool of
 * light the same lamp throws on the wood. least: how much of it there is seen from straight above, where
 * a dull finish shows least; it rises to all of it seen along the wood.
 */
export const GLOW = { tight: 10, bright: 1.3, least: 0.2 };
/** The finish is never smoother than this, however smooth the wood under it: it is dull, not polished. */
export const DULLEST_SMOOTH = 0.58;

const DECLARATIONS = /* glsl */ `
const float WALL_AT = ${WALL.at.toFixed(2)};
const float GLOW_TIGHT = ${GLOW.tight.toFixed(1)};
uniform vec3 uLampPos[${MAX_LAMPS}];
uniform vec3 uLampLight[${MAX_LAMPS}];
uniform float uLampSize[${MAX_LAMPS}];
uniform vec4 uFoot;         // where the machine stands on the table: its least x and z, then its greatest (as the machine has them)
uniform vec4 uFootTurn;     // how it is turned on the table: the cosine and sine of the turn, and the point it is turned about (x, z)
uniform sampler2D tWear;    // the marks of use on the table top: r scratches, g dust and smears, b rings (wear.ts)
uniform vec4 uWearFrame;    // the part of the table that picture covers: from x, z, and how far each way
uniform float uWear;        // how much of it shows
varying vec3 vTablePos;
// How far a point on the table is from the foot of the machine (0 at its edge and under it).
float fromFoot(vec3 at) {
  // (the machine stands a little off square: the point is looked at as the machine has it)
  vec2 off = at.xz - uFootTurn.zw;
  vec2 p = vec2(uFootTurn.x * off.x - uFootTurn.y * off.y, uFootTurn.y * off.x + uFootTurn.x * off.y) + uFootTurn.zw;
  return length(max(max(uFoot.xy - p, p - uFoot.zw), 0.0));
}
// Light arriving on the table top at a point from the machine's lamps. They are
// all on its front, facing out over the table, so each lights what lies in
// front of it and nothing behind.
vec3 lampLight(vec3 at) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${MAX_LAMPS}; i++) {
    vec3 to = uLampPos[i] - at;
    float d2 = dot(to, to);
    vec3 dir = to * inversesqrt(max(d2, 1e-4));
    sum += uLampLight[i] * max(dir.y, 0.0) * max(-dir.z, 0.0) / (d2 + uLampSize[i] * uLampSize[i]);
  }
  return sum;
}
// The glow those same lamps lay in the finish, toward the eye. A dull finish scatters what a polished one
// would mirror: so in place of the lamp's picture there is a soft patch of its colour, about where the
// picture would have been and a good deal wider, strongest seen at a low angle. to: from the point to the eye.
vec3 lampGlow(vec3 at, vec3 toEye) {
  // (the way a ray from the eye leaves a level surface)
  vec3 bounce = vec3(-toEye.x, toEye.y, -toEye.z);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${MAX_LAMPS}; i++) {
    vec3 to = uLampPos[i] - at;
    float d2 = dot(to, to);
    vec3 dir = to * inversesqrt(max(d2, 1e-4));
    float lobe = pow(max(dot(bounce, dir), 0.0), GLOW_TIGHT);
    sum += uLampLight[i] * lobe / (d2 + uLampSize[i] * uLampSize[i]);
  }
  return sum;
}
`;

// The marks of use (wear.ts). A scratch has cut the varnish: it is pale and does not shine. Dust
// and smears are a dull film over it. A ring is where the varnish bloomed under something wet.
// All of them show mostly as places where the finish takes the light differently.
const WEAR = /* glsl */ `
  {
    vec3 worn = uWear * texture2D(tWear, (vTablePos.xz - uWearFrame.xy) / uWearFrame.zw).rgb;
    // (a dull finish: the wood's own smoothness shows through it only as a little more or less of a sheen)
    roughnessFactor = mix(${DULLEST_SMOOTH.toFixed(2)}, 1.0, roughnessFactor);
    roughnessFactor = clamp(roughnessFactor + 0.45 * worn.r + 0.42 * worn.g + 0.3 * worn.b, 0.03, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.47, 0.42), clamp(0.28 * worn.r + 0.2 * worn.g + 0.22 * worn.b, 0.0, 0.7));
  }
`;

const LIGHTING = /* glsl */ `
  {
    // (nothing of the room's rough picture, which the shiny things in the room make do with: this is not one of them)
    reflectedLight.indirectSpecular = vec3(0.0);
    // No light from outside reaches the foot of the window's wall: what comes in by the window
    // comes down as it comes forward and lands well out on the table. But the wall has no thickness
    // to the light, and a line of it got in under the wall, all along it: a bright strip at the
    // back of the room with nothing to make it, that came and went with whatever flew past outside.
    float underTheWall = smoothstep(WALL_AT, WALL_AT + 1.8, vTablePos.z);
    reflectedLight.directDiffuse *= underTheWall;
    reflectedLight.directSpecular *= underTheWall;
    // the lamps' light on the wood itself
    reflectedLight.directDiffuse += lampLight(vTablePos) * material.diffuseColor;
    // Close in under the machine's edge the table sees little but the machine: the room's
    // light does not get in there, and that dark is what seats the machine on the wood.
    float away = fromFoot(vTablePos);
    float open = mix(0.3, 1.0, smoothstep(0.0, 0.55, away));
    reflectedLight.directDiffuse *= open;
    reflectedLight.indirectDiffuse *= open;
    // And their glow in the finish: a soft patch of each lamp's colour laid along the wood toward the eye,
    // more of it the lower the eye is, and less where the finish is scratched or dusty. It begins a little
    // way out from the machine's foot, as its pool of light does.
    vec3 toEye = normalize(cameraPosition - vTablePos);
    float glance = mix(${GLOW.least.toFixed(2)}, 1.0, pow(1.0 - saturate(toEye.y), 3.0));
    float sheen = 1.0 - smoothstep(${DULLEST_SMOOTH.toFixed(2)}, 1.0, material.roughness);
    reflectedLight.indirectSpecular +=
      lampGlow(vTablePos, toEye) * ${GLOW.bright.toFixed(2)} * glance * mix(0.35, 1.0, sheen) * smoothstep(0.0, 0.35, away);
  }
`;

export class Table {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private readonly uniforms = {
    uLampPos: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector3()) },
    uLampLight: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector3()) },
    uLampSize: { value: new Array<number>(MAX_LAMPS).fill(1) },
    uFoot: { value: new THREE.Vector4(-1e3, -1e3, -1e3, -1e3) },
    uFootTurn: { value: new THREE.Vector4(1, 0, 0, 0) },
    tWear: { value: null as THREE.Texture | null },
    uWearFrame: { value: new THREE.Vector4(WORN.x, WORN.z, WORN.span, WORN.span) },
    uWear: { value: 1 },
  };
  constructor(renderer: THREE.WebGLRenderer) {
    const wood = makeMahogany(renderer);
    for (const t of [wood.map, wood.roughnessMap]) t.repeat.set(60 / WOOD_TILE.along, 40 / WOOD_TILE.across);
    const wear = makeWear();
    // (the table is seen at a low angle: its marks have to hold up seen nearly edge-on)
    wear.anisotropy = renderer.capabilities.getMaxAnisotropy();
    this.uniforms.tWear.value = wear;
    const material = new THREE.MeshStandardMaterial({
      map: wood.map,
      roughnessMap: wood.roughnessMap,
      // a dark top
      color: new THREE.Color(0.36, 0.36, 0.36),
      metalness: 0,
      roughness: 1,
      envMapIntensity: 0, // (it mirrors nothing: see above)
    });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTablePos;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvTablePos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${DECLARATIONS}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${WEAR}`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${LIGHTING}`);
    };
    // The top is as big as the table is (layout.ts): from the wall to its near edge, and from one
    // end to the other. (Its wood and its marks are laid out as they were when it had no ends, on a
    // sheet sixty by forty about the middle of the room: so nothing on it has moved.)
    const wide = TABLE.right - TABLE.left,
      deep = TABLE.near - WALL.at;
    const top = new THREE.PlaneGeometry(wide, deep);
    // (it is turned to lie flat below: its own up is the room's away from the examiner)
    top.translate((TABLE.left + TABLE.right) / 2, -(TABLE.near + WALL.at) / 2, 0);
    const at = top.getAttribute('position'),
      uv = top.getAttribute('uv');
    for (let i = 0; i < at.count; i++) uv.setXY(i, (at.getX(i) + 30) / 60, (at.getY(i) + 20) / 40);
    this.mesh = new THREE.Mesh(top, material);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = TABLE_TOP;
    this.mesh.receiveShadow = true;
  }

  /** Tell the table where the machine stands on it: the least and greatest x and z of its foot. */
  setFoot(minX: number, minZ: number, maxX: number, maxZ: number, turn = 0, pivotX = 0, pivotZ = 0): void {
    this.uniforms.uFoot.value.set(minX, minZ, maxX, maxZ);
    this.uniforms.uFootTurn.value.set(Math.cos(turn), Math.sin(turn), pivotX, pivotZ);
  }

  /** How much the marks of use on the table top show: 0 a new table .. 1 this one. */
  set wear(amount: number) {
    this.uniforms.uWear.value = amount;
  }

  /** Tell the table what is lighting it this frame. */
  setLamps(lamps: readonly Lamp[]): void {
    const u = this.uniforms;
    for (let i = 0; i < MAX_LAMPS; i++) {
      const lamp = lamps[i];
      if (lamp) {
        u.uLampPos.value[i].copy(lamp.position);
        u.uLampLight.value[i].set(lamp.light.r, lamp.light.g, lamp.light.b);
        u.uLampSize.value[i] = lamp.size;
      } else {
        u.uLampLight.value[i].set(0, 0, 0);
      }
    }
  }
}
