import * as THREE from 'three';

// Detail that never changes while a subject is in the chair (the iris pattern,
// the veins in the white of the eye) is drawn once into textures here. The eye
// shader then looks it up instead of recomputing layers of noise for every
// pixel of every frame.

const NOISE_GLSL = /* glsl */ `
float hash3(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise3(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x),
        mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
        mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm3(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 5; i++) {
    s += a * noise3(p);
    p = p * 2.03 + vec3(13.1, 7.7, 3.3);
    a *= 0.5;
  }
  return s;
}
float fbm2(vec2 p) { return fbm3(vec3(p, 1.91)); }
// Angular coordinate mapped onto a circle so noise is seamless around the iris.
vec3 polar(float a, float f, float z) { return vec3(cos(a) * f, sin(a) * f, z); }
`;

export const bakeVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * The iris, unwrapped: x is the angle around the pupil, y runs from the pupil
 * edge (0) to the limbus (1). RGB is the surface colour, A the fibre relief.
 */
export const irisBakeFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uSeed;
uniform vec3 uColInner;
uniform vec3 uColOuter;
${NOISE_GLSL}
// Fibre relief of the iris stroma.
float irisHeight(float a, float t) {
  float w = noise3(polar(a, 3.0, t * 2.0 + uSeed)) - 0.5;
  float aa = a + w * 0.16 * (0.3 + t);
  float coarse = fbm3(polar(aa, 9.0, t * 1.1 + uSeed));
  float fine = fbm3(polar(aa, 36.0, t * 2.4 + uSeed * 1.7));
  float hair = noise3(polar(aa, 95.0, t * 3.0 + uSeed * 0.3));
  float ridged = 1.0 - abs(2.0 * fine - 1.0);
  return 0.42 * coarse + 0.43 * ridged + 0.15 * hair;
}
void main() {
  float a = (vUv.x - 0.5) * 6.28318530718;
  float t = vUv.y;
  float h = irisHeight(a, t);
  float tc = 0.30 + 0.16 * (noise3(polar(a, 5.0, uSeed * 2.0)) - 0.5);   // collarette
  float inner = 1.0 - smoothstep(tc - 0.10, tc + 0.12, t);
  vec3 albedo = mix(uColOuter, uColInner, inner);
  float fleck = smoothstep(0.62, 0.9, noise3(polar(a, 11.0, t * 6.0 + uSeed * 5.0)));
  albedo = mix(albedo, uColInner * 1.15, fleck * 0.35 * smoothstep(0.2, 0.5, t));
  albedo *= 0.22 + 2.5 * h * h;
  albedo += 0.22 * uColInner * exp(-pow((t - tc) / 0.04, 2.0)) * (0.5 + h);   // collarette ridge
  float crypt = noise3(polar(a, 7.0, t * 5.0 + uSeed * 3.0));
  albedo *= 1.0 - 0.6 * smoothstep(0.60, 0.82, crypt) * smoothstep(0.12, 0.3, t) * (1.0 - smoothstep(0.5, 0.8, t));
  gl_FragColor = vec4(albedo, h);
}
`;

/** How far the sclera texture reaches, in iris radii either side of the iris centre. */
export const SCLERA_SPAN = 5.2;

/** Blood vessels in the white of the eye: a ridge pattern, strongest where the value nears 1. */
export const scleraBakeFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uSeed;
${NOISE_GLSL}
void main() {
  vec2 p = (vUv - 0.5) * ${SCLERA_SPAN.toFixed(1)};
  vec2 vq = p * 2.2 + 3.0 * vec2(fbm2(p * 1.3 + uSeed), fbm2(p * 1.3 + 7.3 + uSeed));
  float vein = 1.0 - abs(2.0 * fbm2(vq) - 1.0);
  gl_FragColor = vec4(vec3(vein), 1.0);
}
`;

/**
 * A tiling noise texture, generated once. Channels:
 * R smooth noise (16 cells across), G and B two different layered noises,
 * A fine noise (64 cells across). It repeats seamlessly, and its mipmaps stop
 * fine detail from shimmering when seen small.
 */
export function makeNoiseTexture(size = 256): THREE.DataTexture {
  let state = 0x9e3779b9;
  const rand = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const lattice = (period: number) => {
    const values = new Float32Array(period * period);
    for (let i = 0; i < values.length; i++) values[i] = rand();
    // value at texture coordinates (u, v) in 0..1, wrapping at the edges
    return (u: number, v: number) => {
      const x = u * period,
        y = v * period;
      const x0 = Math.floor(x),
        y0 = Math.floor(y);
      let fx = x - x0,
        fy = y - y0;
      fx = fx * fx * (3 - 2 * fx);
      fy = fy * fy * (3 - 2 * fy);
      const xa = x0 % period,
        xb = (x0 + 1) % period,
        ya = (y0 % period) * period,
        yb = ((y0 + 1) % period) * period;
      const top = values[ya + xa] + (values[ya + xb] - values[ya + xa]) * fx;
      const bottom = values[yb + xa] + (values[yb + xb] - values[yb + xa]) * fx;
      return top + (bottom - top) * fy;
    };
  };
  const smooth = lattice(16);
  const fine = lattice(64);
  const layersA = [16, 32, 64, 128].map(lattice);
  const layersB = [16, 32, 64, 128].map(lattice);
  const layered = (layers: Array<(u: number, v: number) => number>, u: number, v: number) =>
    layers.reduce((sum, layer, i) => sum + layer(u, v) * 0.5 ** (i + 1), 0);

  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size,
        v = y / size,
        i = (y * size + x) * 4;
      data[i] = smooth(u, v) * 255;
      data[i + 1] = layered(layersA, u, v) * 255;
      data[i + 2] = layered(layersB, u, v) * 255;
      data[i + 3] = fine(u, v) * 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
