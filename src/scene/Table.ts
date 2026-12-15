import * as THREE from 'three';
import { WOOD_TILE, makeMahogany } from './wood';
import { WORN, makeWear } from './wear';
import { TABLE } from './layout';
import { WALL } from './windowPattern';

// The table top: dark polished mahogany, lit the way a polished top is.
//
//   It is a mirror, dimly. Everything standing on it and behind it (the
//   machine, its screens and lamps, the window) is reflected in the varnish,
//   faintly when looked at from above and strongly at a low angle, sharp where
//   the varnish is smooth and blurred where the grain's open pores break it up.
//   The reflection is the real room, drawn a second time from beneath the
//   table, so a lamp that flashes on the machine flashes in the table too.
//
//   The machine's lamps and screens also light the wood itself: each throws a
//   pool of its own colour onto the top in front of it, as bright as the lamp
//   is at that moment.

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

const DECLARATIONS = /* glsl */ `
const float WALL_AT = ${WALL.at.toFixed(2)};
uniform sampler2D tMirror;
uniform mat4 uMirrorMatrix;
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
`;

// The marks of use (wear.ts). A scratch has cut the varnish: it is pale and does not shine. Dust
// and smears are a dull film over it. A ring is where the varnish bloomed under something wet.
// All of them show mostly as places where the room is no longer mirrored.
const WEAR = /* glsl */ `
  {
    vec3 worn = uWear * texture2D(tWear, (vTablePos.xz - uWearFrame.xy) / uWearFrame.zw).rgb;
    roughnessFactor = clamp(roughnessFactor + 0.45 * worn.r + 0.42 * worn.g + 0.3 * worn.b, 0.03, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.47, 0.42), clamp(0.28 * worn.r + 0.2 * worn.g + 0.22 * worn.b, 0.0, 0.7));
  }
`;

const LIGHTING = /* glsl */ `
  {
    // (what the varnish mirrors is the room as drawn, below: not the rough picture of it that
    // the other shiny things in the room make do with, which would be the same thing twice)
    reflectedLight.indirectSpecular = vec3(0.0);
    // (and the window's light, glancing off the varnish toward the lens, is the glare of a source
    // the mirror already shows as the window: left whole it burns a hole in the picture)
    reflectedLight.directSpecular *= 0.3;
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
    // The room, mirrored in the varnish: strongest at a glancing angle, and blurred where the
    // surface is rough. But a reflection blurs with distance: what stands on the table is
    // mirrored sharp where it touches, and only softens further out. (Blurred all alike, the
    // bright room beside the machine smears in under its edge, and the machine seems to float
    // on a line of light.)
    vec4 seen = uMirrorMatrix * vec4(vTablePos, 1.0);
    float blur = mix(0.4, 0.8 + material.roughness * 8.0, smoothstep(0.0, 1.6, away));
    // (a searchlight flooding the window is many times brighter than anything else in the room:
    // its picture in the varnish is held down, as varnish that is not a true mirror holds it)
    // (So is the glint off anything polished that stands on the table. Seen from beneath, as the
    // mirror sees it, a chrome switch throws the window's light straight down: a white spark in the
    // wood under the machine, brighter than the switch itself, which reads as light getting in under it.)
    vec3 mirrored = min(textureLod(tMirror, seen.xy / seen.w, blur).rgb, vec3(mix(1.3, 4.0, smoothstep(0.4, 2.2, away))));
    float smoothness = 1.0 - material.roughness;
    float glance = 0.045 + 0.955 * pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 5.0);
    reflectedLight.indirectSpecular += mirrored * glance * smoothness * smoothness * 1.2;
  }
`;

export class Table {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private readonly mirror: THREE.WebGLRenderTarget;
  private readonly mirrorCamera = new THREE.PerspectiveCamera();
  /** Ground beyond the far wall, for the mirror alone: see reflect. */
  private readonly outside = new THREE.Mesh(
    new THREE.PlaneGeometry(800, 400).rotateX(-Math.PI / 2).translate(0, TABLE_TOP + 0.002, WALL.at - 200),
    // (the mirror looks up at it from underneath)
    new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide }),
  );
  private readonly uniforms = {
    tMirror: { value: null as THREE.Texture | null },
    uMirrorMatrix: { value: new THREE.Matrix4() },
    uLampPos: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector3()) },
    uLampLight: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector3()) },
    uLampSize: { value: new Array<number>(MAX_LAMPS).fill(1) },
    uFoot: { value: new THREE.Vector4(-1e3, -1e3, -1e3, -1e3) },
    uFootTurn: { value: new THREE.Vector4(1, 0, 0, 0) },
    tWear: { value: null as THREE.Texture | null },
    uWearFrame: { value: new THREE.Vector4(WORN.x, WORN.z, WORN.span, WORN.span) },
    uWear: { value: 1 },
  };
  private readonly looking = new THREE.Vector3();
  private readonly cut = new THREE.Vector4();
  private readonly corner = new THREE.Vector4();
  private readonly toView = new THREE.Matrix4();
  /** Things that must not appear in the reflection (a lens effect, smoke in front of the lens). */
  readonly unreflected: THREE.Object3D[] = [];

  constructor(renderer: THREE.WebGLRenderer) {
    const wood = makeMahogany(renderer);
    for (const t of [wood.map, wood.roughnessMap]) t.repeat.set(60 / WOOD_TILE.along, 40 / WOOD_TILE.across);
    this.mirror = new THREE.WebGLRenderTarget(16, 16, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: true,
    });
    this.uniforms.tMirror.value = this.mirror.texture;
    const wear = makeWear();
    // (the table is seen at a low angle: its marks have to hold up seen nearly edge-on)
    wear.anisotropy = renderer.capabilities.getMaxAnisotropy();
    this.uniforms.tWear.value = wear;
    const material = new THREE.MeshStandardMaterial({
      map: wood.map,
      roughnessMap: wood.roughnessMap,
      // a dark top: most of what is seen in it is reflection, not the wood's own colour
      color: new THREE.Color(0.36, 0.36, 0.36),
      metalness: 0,
      roughness: 1,
      envMapIntensity: 0, // the mirror below replaces the stock reflection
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

  /** Match the reflection to the size of the picture. It is soft, so half size is plenty. */
  setSize(width: number, height: number): void {
    this.mirror.setSize(Math.max(16, Math.round(width / 2)), Math.max(16, Math.round(height / 2)));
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

  /**
   * Draw the room as the table reflects it: from where the camera would be if
   * it were as far below the table top as it is above it, looking up.
   */
  reflect(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    const m = this.mirrorCamera;
    camera.getWorldDirection(this.looking);
    m.position.set(camera.position.x, 2 * TABLE_TOP - camera.position.y, camera.position.z);
    m.up.set(0, -1, 0);
    m.lookAt(m.position.x + this.looking.x, m.position.y - this.looking.y, m.position.z + this.looking.z);
    m.projectionMatrix.copy(camera.projectionMatrix);
    m.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    m.updateMatrixWorld();
    // from a point in the room to where it falls in the reflected picture
    this.uniforms.uMirrorMatrix.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(m.projectionMatrix)
      .multiply(m.matrixWorldInverse);

    // Nothing below the table top belongs in the reflection. Things stand a little way into
    // the table, and without this the mirror would look up at their undersides and show those
    // where they meet it, which makes them seem to hover. The view is cut off at the table top
    // itself (by slanting its near limit to lie along it), so each thing's reflection starts
    // exactly where the thing meets the wood.
    this.cut.set(0, 1, 0, -TABLE_TOP).applyMatrix4(this.toView.copy(m.matrixWorldInverse).invert().transpose());
    const e = m.projectionMatrix.elements;
    this.corner.set(
      (Math.sign(this.cut.x) + e[8]) / e[0],
      (Math.sign(this.cut.y) + e[9]) / e[5],
      -1,
      (1 + e[10]) / e[14],
    );
    this.cut.multiplyScalar(2 / this.cut.dot(this.corner));
    e[2] = this.cut.x;
    e[6] = this.cut.y;
    e[10] = this.cut.z + 1;
    e[14] = this.cut.w;

    const hidden = [this.mesh, ...this.unreflected].filter((o) => o.visible);
    for (const o of hidden) o.visible = false;
    // Cutting the view off at the table top also cuts the foot off the far wall, and from as low as
    // the mirror looks it saw out under the wall to the city: a strip of the sky's glow, and of
    // whatever flew past, lying along the back of the table where it meets the wall. So for this
    // drawing only there is ground outside, black, at the table's own height from the wall back.
    if (!this.outside.parent) scene.add(this.outside);
    this.outside.visible = true;
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(this.mirror);
    renderer.render(scene, m);
    renderer.setRenderTarget(previous);
    for (const o of hidden) o.visible = true;
    this.outside.visible = false;
  }
}
