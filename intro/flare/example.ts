import * as THREE from 'three';
import type { FlareKind } from '../city';

// A way of drawing a flare, at its very plainest: it is here to show how one is put in, and is not meant
// to be looked at. (?flares=example in the address.)
//
// A way of drawing a flare is a file in this folder that gives a makeFlare. That is called once, as the
// page starts, with the renderer: so whatever the flare is made from (the frames of a simulation, say)
// can be worked out there and then, on the graphics card, and kept in a picture. It hands back the piece
// of shader that draws the fire from that picture, and the picture itself as one of the shader's uniforms.

const blobVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;
const blobFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
void main() {
  float out_ = length(vUv - 0.5) * 2.0;
  gl_FragColor = vec4(vec3(smoothstep(1.0, 0.2, out_)), 1.0);
}
`;

export function makeFlare(renderer: THREE.WebGLRenderer): FlareKind {
  // the picture, made once: here only a soft round blob
  const made = new THREE.WebGLRenderTarget(64, 64, { type: THREE.HalfFloatType, depthBuffer: false });
  const scene = new THREE.Scene();
  scene.add(
    new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({ vertexShader: blobVertex, fragmentShader: blobFragment, depthTest: false }),
    ),
  );
  const was = renderer.getRenderTarget();
  renderer.setRenderTarget(made);
  renderer.render(scene, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));
  renderer.setRenderTarget(was);

  return {
    uniforms: { tExample: { value: made.texture } },
    glsl: /* glsl */ `
uniform sampler2D tExample;
// (at: across and up from the burner, in the fire's own sizes. See FlareKind in city.ts.)
vec4 thrown(vec2 at, float seed, float through, float burn) {
  float climbed = 0.5 + 4.0 * through;
  vec2 uv = (at - vec2(0.0, climbed)) / (0.6 + through) * 0.5 + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec4(0.0);
  float there = texture2D(tExample, uv).r * (1.0 - through);
  return vec4(vec3(1.0, 0.6, 0.2) * 3.0 * there, there);
}
`,
  };
}
