import * as THREE from 'three';

// Small means for working on whole pictures: drawing one with a shader into another, and
// smoothing one without letting it spill across the edges of things.

export const fullscreenVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/** Draws a picture-sized shader into a target. */
export class Stage {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: THREE.Mesh<THREE.PlaneGeometry, THREE.Material>;

  constructor() {
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial());
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  draw(renderer: THREE.WebGLRenderer, material: THREE.Material, target: THREE.WebGLRenderTarget | null): void {
    this.quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.camera);
  }
}

// Smoothing: along one direction at a time, and never across an edge (a point is only
// averaged with points at much the same distance from the lens).
const smoothFragment = /* glsl */ `
#include <common>
#include <packing>
uniform sampler2D tInput;
uniform highp sampler2D tDepth;
uniform vec2 uStep;
uniform float uNear;
uniform float uFar;
varying vec2 vUv;
float distanceAt(vec2 uv) {
  return -perspectiveDepthToViewZ(texture2D(tDepth, uv).r, uNear, uFar);
}
void main() {
  float here = distanceAt(vUv);
  vec4 sum = vec4(0.0);
  float weight = 0.0;
  for (int i = -2; i <= 2; i++) {
    vec2 at = vUv + uStep * float(i);
    float w = exp(-float(i * i) / 2.5) * max(0.0, 1.0 - abs(distanceAt(at) - here) / (0.06 * here + 0.25));
    sum += texture2D(tInput, at) * w;
    weight += w;
  }
  gl_FragColor = weight > 0.0 ? sum / weight : texture2D(tInput, vUv);
}
`;

/** Smooths what is in one target, by way of another of the same size, leaving the result in the first. */
export class Smoother {
  private readonly material = new THREE.ShaderMaterial({
    vertexShader: fullscreenVertex,
    fragmentShader: smoothFragment,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tInput: { value: null },
      tDepth: { value: null },
      uStep: { value: new THREE.Vector2() },
      uNear: { value: 0.1 },
      uFar: { value: 100 },
    },
  });

  set depth(texture: THREE.Texture | null) {
    this.material.uniforms.tDepth.value = texture;
  }

  /** spread: how far apart the points averaged are, in the target's own pixels. */
  run(
    renderer: THREE.WebGLRenderer,
    stage: Stage,
    camera: THREE.PerspectiveCamera,
    a: THREE.WebGLRenderTarget,
    b: THREE.WebGLRenderTarget,
    spread = 1,
  ): void {
    const u = this.material.uniforms;
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    u.tInput.value = a.texture;
    (u.uStep.value as THREE.Vector2).set(spread / a.width, 0);
    stage.draw(renderer, this.material, b);
    u.tInput.value = b.texture;
    (u.uStep.value as THREE.Vector2).set(0, spread / a.height);
    stage.draw(renderer, this.material, a);
  }
}
