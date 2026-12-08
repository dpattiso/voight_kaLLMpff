import * as THREE from 'three';
import { WOOD_TILE, makeMahogany } from './wood';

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

/** How many lamps the table can be lit by. */
export const MAX_LAMPS = 8;

const DECLARATIONS = /* glsl */ `
uniform sampler2D tMirror;
uniform mat4 uMirrorMatrix;
uniform vec3 uLampPos[${MAX_LAMPS}];
uniform vec3 uLampLight[${MAX_LAMPS}];
uniform float uLampSize[${MAX_LAMPS}];
varying vec3 vTablePos;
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

const LIGHTING = /* glsl */ `
  {
    // the lamps' light on the wood itself
    reflectedLight.directDiffuse += lampLight(vTablePos) * material.diffuseColor;
    // the room, mirrored in the varnish: blurred where the surface is rough, strongest at a glancing angle
    vec4 seen = uMirrorMatrix * vec4(vTablePos, 1.0);
    vec3 mirrored = textureLod(tMirror, seen.xy / seen.w, 0.8 + material.roughness * 8.0).rgb;
    float smoothness = 1.0 - material.roughness;
    float glance = 0.045 + 0.955 * pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 5.0);
    reflectedLight.indirectSpecular += mirrored * glance * smoothness * smoothness * 1.2;
  }
`;

export class Table {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private readonly mirror: THREE.WebGLRenderTarget;
  private readonly mirrorCamera = new THREE.PerspectiveCamera();
  private readonly uniforms = {
    tMirror: { value: null as THREE.Texture | null },
    uMirrorMatrix: { value: new THREE.Matrix4() },
    uLampPos: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector3()) },
    uLampLight: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector3()) },
    uLampSize: { value: new Array<number>(MAX_LAMPS).fill(1) },
  };
  private readonly looking = new THREE.Vector3();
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
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${LIGHTING}`);
    };
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), material);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.receiveShadow = true;
  }

  /** Match the reflection to the size of the picture. It is soft, so half size is plenty. */
  setSize(width: number, height: number): void {
    this.mirror.setSize(Math.max(16, Math.round(width / 2)), Math.max(16, Math.round(height / 2)));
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
    m.position.set(camera.position.x, -camera.position.y, camera.position.z);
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

    const hidden = [this.mesh, ...this.unreflected].filter((o) => o.visible);
    for (const o of hidden) o.visible = false;
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(this.mirror);
    renderer.render(scene, m);
    renderer.setRenderTarget(previous);
    for (const o of hidden) o.visible = true;
  }
}
