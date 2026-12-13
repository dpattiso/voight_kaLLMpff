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

// ---------- the grown iris (cinematic eye) ----------
// The strands from irisFibres.ts are drawn here as ribbons, nearest on top,
// into a texture of the unwrapped iris: RGB the colour of whatever strand is
// uppermost at each point, A its height. The eye shader reads the height as
// real relief: it finds where the line of sight meets it, and where one strand
// throws its shadow on another.

/** Size of the grown iris texture. */
export const FIBRE_SIZE = { width: 4096, height: 1024 };

export const fibreVertex = /* glsl */ `
attribute vec3 aShape;
attribute vec4 aTint;
uniform float uShift;     // the strip is drawn three times, so strands crossing its ends join up
varying vec2 vPos;
varying vec3 vShape;
varying vec4 vTint;
void main() {
  vPos = position.xy;
  vShape = aShape;
  vTint = aTint;
  gl_Position = vec4((position.x + uShift) * 2.0 - 1.0, position.y * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const fibreFragment = /* glsl */ `
precision highp float;
uniform float uSeed;
uniform vec3 uColInner;
uniform vec3 uColOuter;
varying vec2 vPos;
varying vec3 vShape;
varying vec4 vTint;
${NOISE_GLSL}
void main() {
  float a = vPos.x * 6.28318530718;
  float t = vPos.y;
  float across = vShape.x;
  float kind = vTint.w;
  float crown = 1.0 - across * across;            // 1 along the crest of the strand, 0 at its edges

  // height: a rounded strand, pressed down where the iris folds as the pupil opens (contraction furrows)
  float h = vShape.y - vShape.z * (1.0 - crown);
  float fold = 0.5 + 0.5 * sin(t * 44.0 + 4.0 * noise3(polar(a, 2.0, uSeed)));
  h -= 0.11 * fold * fold * fold * smoothstep(0.52, 0.72, t) * smoothstep(1.0, 0.92, t);
  h = clamp(h, 0.02, 1.0);

  // colour: the pupil side and the outer side differ, and no two strands are quite alike
  vec3 col = mix(uColInner, uColOuter, vTint.y);
  float lum = dot(col, vec3(0.3, 0.5, 0.2));
  float layer = kind < 0.5 ? 0.74 : kind < 1.5 ? 0.96 : kind < 2.5 ? 1.14 : kind < 3.5 ? 0.98 : 1.16;
  // the front cords carry less pigment: paler, and a little greyer
  if (kind > 1.5 && kind < 2.5 || kind > 3.5) col = mix(col, vec3(lum) * 1.15 + 0.03, 0.22);
  col *= layer * mix(0.62, 1.45, vTint.x);
  col *= 0.86 + 0.28 * noise3(vec3(t * 11.0, vTint.z * 61.0, uSeed));          // uneven along its length
  // freckles of pigment lying on the upper layers
  float fleck = smoothstep(0.66, 0.84, noise3(polar(a, 13.0, t * 7.0 + uSeed * 5.0)));
  fleck *= smoothstep(0.22, 0.42, t) * step(0.5, kind);
  col = mix(col, vec3(0.46, 0.23, 0.06) * (0.8 + 0.5 * vTint.x), fleck * 0.62);
  // the flanks of a strand face away from the light and sit in each other's shade
  col *= 0.62 + 0.38 * crown;

  gl_FragColor = vec4(col, h);
  gl_FragDepth = 1.0 - h;                          // the higher strand wins
}
`;

/** What shows where no strand covers: the dark back of the iris. */
export const fibreFloorFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uSeed;
uniform vec3 uColOuter;
${NOISE_GLSL}
void main() {
  float a = vUv.x * 6.28318530718;
  float n = noise3(polar(a, 40.0, vUv.y * 30.0 + uSeed));
  gl_FragColor = vec4((uColOuter * 0.13 + vec3(0.014, 0.010, 0.009)) * (0.7 + 0.6 * n), 0.02);
  gl_FragDepth = 0.99;
}
`;

// ---------- the grown veins (cinematic eye) ----------
// The vessels from eyeVeins.ts are drawn as soft-edged ribbons into a texture
// of the white of the eye: R how much vessel there is at each point (less for
// the finer ones), G how far in toward the iris that point is. Where vessels
// cross, the stronger shows.

/** Size of the vein texture. */
export const VEIN_SIZE = 3072;
/** Size of the picture of the upper lid's veins (which is drawn out five times taller than the lid is, so needs less). */
export const LID_VEIN_SIZE = 2048;

export const veinVertex = /* glsl */ `
attribute vec3 aShape;
uniform float uSpan;
varying vec3 vShape;
void main() {
  vShape = aShape;
  gl_Position = vec4(position.xy / (0.5 * uSpan), 0.0, 1.0);
}
`;

export const veinFragment = /* glsl */ `
precision highp float;
varying vec3 vShape;
void main() {
  float core = smoothstep(1.0, 0.2, abs(vShape.x));
  // the vessels go in the first channel and the fine twigs, which are told by their sign, in the third
  if (vShape.z < 0.0) gl_FragColor = vec4(0.0, vShape.y, core * -vShape.z, 1.0);
  else gl_FragColor = vec4(core * (0.32 + 0.68 * vShape.z), vShape.y, 0.0, 1.0);
}
`;

// ---------- skin relief (cinematic eye) ----------
// Skin seen close is not smooth. Fine furrows divide it into small plates, a
// finer set of furrows divides those, and pores sit among them. That relief is
// drawn once into a texture that tiles: R the height, G and B its slope, A a
// slow mottling used for colour. The eye shader lays it over the lids, stretched
// along them, and lights it.

/** Size of the skin relief texture, and how much skin one copy of it covers (in half picture heights). */
export const SKIN_SIZE = 1024;
export const SKIN_TILE = 1.2;

export const skinBakeFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
float h21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
// smooth noise that repeats every n cells
float tnoise(vec2 x, float n) {
  vec2 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float a = h21(mod(i, n)), b = h21(mod(i + vec2(1.0, 0.0), n));
  float c = h21(mod(i + vec2(0.0, 1.0), n)), d = h21(mod(i + vec2(1.0, 1.0), n));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
// Scattered points, n cells to the tile: x distance to the nearest, y to the next nearest, z a number for the nearest.
vec3 cells(vec2 x, float n, float salt) {
  vec2 i = floor(x), f = fract(x);
  float f1 = 8.0, f2 = 8.0, id = 0.0;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      vec2 g = vec2(float(dx), float(dy));
      vec2 c = mod(i + g, n) + salt;
      vec2 r = g + vec2(h21(c), h21(c + 17.17)) - f;
      float d = dot(r, r);
      if (d < f1) { f2 = f1; f1 = d; id = h21(c + 5.5); }
      else if (d < f2) { f2 = d; }
    }
  }
  return vec3(sqrt(f1), sqrt(f2), id);
}
float relief(vec2 uv) {
  vec2 w = uv + 0.010 * vec2(tnoise(uv * 9.0, 9.0), tnoise(uv * 9.0 + 3.7, 9.0));
  vec3 plates = cells(w * 34.0, 34.0, 0.0);
  vec3 fine = cells(w * 93.0, 93.0, 40.0);
  vec3 pores = cells(w * 41.0, 41.0, 90.0);
  // the pores that can be seen as pores: fewer, wider, each a pit with a slightly raised lip
  vec3 open = cells(w * 19.0, 19.0, 150.0);
  float has = step(0.3, open.z) * (0.35 + 0.65 * open.z);
  float pit = smoothstep(0.12, 0.03, open.x) * has;
  float lip = smoothstep(0.26, 0.16, open.x) * smoothstep(0.06, 0.13, open.x) * has;
  float furrow = 1.0 - smoothstep(0.0, 0.22, plates.y - plates.x);
  float furrowFine = 1.0 - smoothstep(0.0, 0.26, fine.y - fine.x);
  float pore = smoothstep(0.20, 0.03, pores.x) * step(0.4, pores.z);
  float lumps = tnoise(uv * 15.0, 15.0) - 0.5;
  // the furrows are plain in some places and nearly absent in others
  float marked = 0.35 + 0.9 * tnoise(uv * 6.0 + 2.2, 6.0);
  return 0.55 + 0.10 * (plates.z - 0.5) + 0.14 * lumps - 0.30 * marked * furrow - 0.12 * furrowFine - 0.36 * pore - 0.46 * pit + 0.07 * lip;
}
void main() {
  float e = 0.5 / ${SKIN_SIZE.toFixed(1)};
  float h = relief(vUv);
  float dx = (relief(vUv + vec2(e, 0.0)) - relief(vUv - vec2(e, 0.0))) / (2.0 * e);
  float dy = (relief(vUv + vec2(0.0, e)) - relief(vUv - vec2(0.0, e))) / (2.0 * e);
  float mottle = 0.5 * tnoise(vUv * 3.0, 3.0) + 0.3 * tnoise(vUv * 7.0 + 1.3, 7.0) + 0.2 * tnoise(vUv * 17.0 + 4.1, 17.0);
  gl_FragColor = vec4(h, dx, dy, mottle);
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
