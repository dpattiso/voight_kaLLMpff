import * as THREE from 'three';

// The table top: polished mahogany. The grain is drawn once, on the graphics
// card, into two textures that tile: the colour of the wood, and how rough its
// surface is (the open pores of the grain are duller than the varnish between
// them). x runs along the grain.

const vertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const GRAIN = /* glsl */ `
precision highp float;
varying vec2 vUv;
float h21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
// smooth noise that repeats every n cells each way
float tnoise(vec2 x, vec2 n) {
  vec2 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float a = h21(mod(i, n)), b = h21(mod(i + vec2(1.0, 0.0), n));
  float c = h21(mod(i + vec2(0.0, 1.0), n)), d = h21(mod(i + vec2(1.0, 1.0), n));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float layered(vec2 x, vec2 n) {
  return 0.55 * tnoise(x, n) + 0.30 * tnoise(x * 2.0 + 3.1, n * 2.0) + 0.15 * tnoise(x * 4.0 + 7.7, n * 4.0);
}
// x: how light the wood is here (0 the darkest figure .. 1 the palest), y: an open pore, z: the fine fibre
vec3 grain(vec2 uv) {
  // the grain never runs dead straight
  float y = uv.y + 0.018 * (tnoise(uv * vec2(3.0, 4.0), vec2(3.0, 4.0)) - 0.5);
  // ribbon figure: broad bands along the board that take the light differently
  float ribbon = 0.5 + 0.5 * sin(6.2831853 * (y * 6.0 + 0.9 * (tnoise(uv * vec2(2.0, 3.0) + 5.0, vec2(2.0, 3.0)) - 0.5)));
  float streak = layered(vec2(uv.x * 3.0, y * 46.0) + 9.0, vec2(3.0, 46.0));
  float fibre = layered(vec2(uv.x * 7.0, y * 230.0), vec2(7.0, 230.0));
  float pore = smoothstep(0.70, 0.90, tnoise(vec2(uv.x * 70.0, y * 560.0), vec2(70.0, 560.0)));
  float light = clamp(0.10 + 0.34 * ribbon + 0.75 * (streak - 0.5) + 0.45 * (fibre - 0.5) + 0.25, 0.0, 1.0);
  return vec3(light, pore, fibre);
}
`;

const colourFragment = /* glsl */ `
${GRAIN}
void main() {
  vec3 g = grain(vUv);
  // deep red-brown, running to a warmer, paler red where the figure catches the light
  vec3 col = mix(vec3(0.050, 0.013, 0.007), vec3(0.150, 0.042, 0.017), smoothstep(0.0, 0.55, g.x));
  col = mix(col, vec3(0.290, 0.095, 0.034), smoothstep(0.5, 1.0, g.x));
  col *= 1.0 - 0.5 * g.y;
  gl_FragColor = vec4(col, 1.0);
}
`;

const roughFragment = /* glsl */ `
${GRAIN}
void main() {
  vec3 g = grain(vUv);
  // long fine scratches along and across the top, from years of things slid over it
  float across = smoothstep(0.985, 1.0, tnoise(vec2(vUv.x * 900.0, vUv.y * 2.0) + 3.0, vec2(900.0, 2.0)));
  float along = smoothstep(0.988, 1.0, tnoise(vec2(vUv.x * 2.0, vUv.y * 700.0) + 8.0, vec2(2.0, 700.0)));
  float smudge = tnoise(vUv * vec2(5.0, 4.0) + 2.0, vec2(5.0, 4.0));
  float r = 0.20 + 0.26 * g.y + 0.07 * (g.z - 0.5) + 0.10 * smudge + 0.22 * max(across, along);
  gl_FragColor = vec4(vec3(clamp(r, 0.04, 1.0)), 1.0);
}
`;

/** How much table one copy of the grain covers, in the room's units: along the grain, and across it. */
export const WOOD_TILE = { along: 12, across: 6 };

export interface WoodTextures {
  map: THREE.Texture;
  roughnessMap: THREE.Texture;
}

/** Draw the mahogany. Call once; the textures tile in both directions. */
export function makeMahogany(renderer: THREE.WebGLRenderer): WoodTextures {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  scene.add(quad);
  const draw = (fragmentShader: string, type: THREE.TextureDataType): THREE.Texture => {
    const target = new THREE.WebGLRenderTarget(2048, 1024, {
      type,
      depthBuffer: false,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: true,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
    });
    // the table is seen at a low angle, where ordinary filtering would smear the grain away
    target.texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const material = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader, depthTest: false });
    quad.material = material;
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(previous);
    material.dispose();
    return target.texture;
  };
  // the colour needs more than eight bits: the wood is dark, and banding shows in dark gradients
  const map = draw(colourFragment, THREE.HalfFloatType);
  const roughnessMap = draw(roughFragment, THREE.UnsignedByteType);
  quad.geometry.dispose();
  return { map, roughnessMap };
}
