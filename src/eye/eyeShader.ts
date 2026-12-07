// Procedural human eye, rendered to a texture and shown through the CRT.
// Everything is driven by uniforms so the biometric simulation can animate it.

export const eyeVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const eyeFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform float uTime;
uniform float uAspect;
uniform float uPupil;   // pupil radius as a fraction of iris radius
uniform float uBlink;   // 0 open .. 1 closed
uniform float uSeed;
uniform float uBlush;
uniform float uPx;      // size of one pixel in iris space
uniform float uRelief;
uniform vec2  uGaze;
uniform vec3  uColInner;
uniform vec3  uColOuter;
uniform vec3  uColRim;

const float IRIS_R = 1.02;

float hash2(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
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
float noise2(vec2 p) { return noise3(vec3(p, 0.37)); }
float fbm2(vec2 p) { return fbm3(vec3(p, 1.91)); }

// Angular coordinate mapped onto a circle so noise is seamless around the iris.
vec3 polar(float a, float f, float z) { return vec3(cos(a) * f, sin(a) * f, z); }

// Fibre relief of the iris stroma. t: 0 at pupil edge, 1 at limbus.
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
  vec2 s = (vUv * 2.0 - 1.0) * vec2(uAspect, 1.0);   // screen space
  vec2 p = (s - uGaze) / IRIS_R;                     // iris space, radius 1
  float rr = length(p);
  float a = atan(p.y, p.x);
  vec2 dir = rr > 1e-4 ? p / rr : vec2(1.0, 0.0);
  vec2 L = normalize(vec2(-0.55, 0.75));             // key light, upper left

  // eyelid curves first, so covered pixels can skip the expensive eyeball
  float b = uBlink * uBlink * (3.0 - 2.0 * uBlink);
  float yUp = mix(0.90, -0.62, b) - 0.14 * s.x * s.x + 0.03 * s.x;
  float yLo = mix(-0.93, -0.70, b) + 0.10 * s.x * s.x;
  float dUp = yUp - s.y;       // >0 below the upper lid
  float dLo = s.y - yLo;       // >0 above the lower lid
  bool onEye = dUp > -0.03 && dLo > -0.03;

  // ---------- sclera ----------
  vec3 sclera = vec3(0.0);
  if (onEye && rr > 0.93) {
    sclera = vec3(0.80, 0.77, 0.72);
    sclera = mix(sclera, vec3(0.74, 0.52, 0.46), smoothstep(1.3, 2.6, rr) * 0.75);
    vec2 vq = p * 2.2 + 3.0 * vec2(fbm2(p * 1.3 + uSeed), fbm2(p * 1.3 + 7.3 + uSeed));
    float vein = 1.0 - abs(2.0 * fbm2(vq) - 1.0);
    float veins = smoothstep(0.90, 0.985, vein) * smoothstep(1.02, 1.5, rr);
    sclera = mix(sclera, vec3(0.50, 0.10, 0.08), veins * 0.6);
    sclera *= 1.0 - 0.45 * smoothstep(0.9, 2.8, rr);          // eyeball curvature
    sclera *= 0.82 + 0.18 * dot(dir, L) * smoothstep(1.0, 2.0, rr);
  }

  // ---------- iris ----------
  vec3 iris = vec3(0.0);
  if (onEye && rr < 1.07) {
    float pupilR = uPupil * (1.0 + 0.025 * (noise3(polar(a, 4.0, uSeed)) - 0.5));
    float t = clamp((rr - pupilR) / (1.0 - pupilR), 0.0, 1.0);
    float h = irisHeight(a, t);

    float tc = 0.30 + 0.16 * (noise3(polar(a, 5.0, uSeed * 2.0)) - 0.5);   // collarette
    float inner = 1.0 - smoothstep(tc - 0.10, tc + 0.12, t);
    iris = mix(uColOuter, uColInner, inner);
    // colour flecks
    float fleck = smoothstep(0.62, 0.9, noise3(polar(a, 11.0, t * 6.0 + uSeed * 5.0)));
    iris = mix(iris, uColInner * 1.15, fleck * 0.35 * smoothstep(0.2, 0.5, t));
    iris *= 0.22 + 2.5 * h * h;
    // collarette ridge
    iris += 0.22 * uColInner * exp(-pow((t - tc) / 0.04, 2.0)) * (0.5 + h);
    // crypts
    float crypt = noise3(polar(a, 7.0, t * 5.0 + uSeed * 3.0));
    iris *= 1.0 - 0.6 * smoothstep(0.60, 0.82, crypt) * smoothstep(0.12, 0.3, t) * (1.0 - smoothstep(0.5, 0.8, t));
    // contraction furrows (stronger when the pupil is wide and the iris bunches up)
    float furrow = 0.5 + 0.5 * sin(t * 48.0 + 4.0 * noise3(polar(a, 2.0, uSeed)));
    iris *= 1.0 - (0.08 + 0.25 * uPupil) * smoothstep(0.5, 0.95, t) * furrow * furrow;
    // relief lighting from the fibres, using screen-space derivatives of the height
    vec2 grad = vec2(dFdx(h), dFdy(h)) / uPx;
    float relief = -dot(grad, L);
    iris *= 1.0 + clamp(relief * uRelief, -0.65, 1.0);
    // light refracted through the cornea pools on the far side from the key
    float caustic = smoothstep(-0.2, 1.0, dot(dir, -L)) * smoothstep(0.25, 0.85, t);
    iris *= 1.0 + 0.55 * caustic;
    iris *= 0.75 + 0.25 * smoothstep(-1.0, 0.6, dot(dir, L));
    // limbal ring
    iris = mix(iris, uColRim, smoothstep(0.70, 1.0, t) * 0.9);
    // pupillary ruff and pupil
    iris = mix(iris, vec3(0.05, 0.025, 0.012), (1.0 - smoothstep(0.0, 0.05, t)) * 0.8);
    float pupilMask = smoothstep(pupilR + 0.012, pupilR - 0.012, rr);
    vec3 pupilCol = vec3(0.004, 0.005, 0.007) + 0.012 * vec3(0.4, 0.6, 0.7) * (1.0 - rr / max(pupilR, 0.01));
    iris = mix(iris, pupilCol, pupilMask);
  }

  float limbus = smoothstep(0.965, 1.04, rr);
  vec3 col = mix(iris, sclera, limbus);

  // ---------- cornea reflections ----------
  vec2 hp = p - vec2(-0.30, 0.33) + uGaze * 0.45;
  float ca = cos(0.22), sa = sin(0.22);
  hp = vec2(ca * hp.x - sa * hp.y, sa * hp.x + ca * hp.y);
  hp.x += hp.y * hp.y * 0.9;                                  // bend over the dome
  float win = smoothstep(0.125, 0.10, abs(hp.x)) * smoothstep(0.165, 0.14, abs(hp.y));
  float mull = smoothstep(0.006, 0.016, abs(hp.x)) * smoothstep(0.05, 0.13, abs(fract(hp.y * 6.0 + 0.5) - 0.5));
  float soft = exp(-dot(hp, hp) / 0.09);
  col += vec3(0.92, 0.96, 1.0) * (win * (0.25 + 0.75 * mull) * 0.95 + soft * 0.08);
  vec2 h2 = p - vec2(0.36, -0.30) + uGaze * 0.3;
  col += vec3(1.0, 0.92, 0.8) * exp(-dot(h2, h2) / 0.0035) * 0.55;
  col += vec3(0.5, 0.6, 0.65) * 0.05 * smoothstep(0.55, 1.0, rr) * (1.0 - limbus);   // corneal sheen

  // ---------- eyelids ----------
  col *= 1.0 - 0.78 * smoothstep(0.50, 0.0, dUp);           // lid shadow
  col *= 1.0 - 0.30 * smoothstep(0.10, 0.0, dLo);
  col += vec3(0.9, 0.95, 1.0) * 0.5 * smoothstep(0.022, 0.006, abs(dLo - 0.016))
       * (0.4 + 0.6 * noise2(vec2(s.x * 14.0, uTime * 0.3)));  // tear line

  float skinN = fbm2(s * 7.0 + 3.0);
  vec3 skin = vec3(0.52, 0.33, 0.26) * (0.72 + 0.5 * skinN);
  skin += vec3(0.16, 0.02, 0.015) * uBlush;
  skin *= 0.9 + 0.1 * noise2(s * 90.0);                      // pores
  // upper lid
  float upSkin = smoothstep(0.0, -0.012, dUp);
  vec3 upCol = skin * (0.45 + 0.55 * smoothstep(0.0, 0.5, -dUp));
  upCol = mix(vec3(0.42, 0.20, 0.17), upCol, smoothstep(0.0, 0.035, -dUp));   // wet margin
  float crease = smoothstep(0.03, 0.0, abs(-dUp - 0.36 - 0.03 * s.x * s.x));
  upCol *= 1.0 - 0.45 * crease;
  col = mix(col, upCol, upSkin);
  // lower lid
  float loSkin = smoothstep(0.0, -0.012, dLo);
  vec3 loCol = skin * (0.6 + 0.4 * smoothstep(0.0, 0.4, -dLo));
  loCol = mix(vec3(0.50, 0.27, 0.23), loCol, smoothstep(0.0, 0.04, -dLo));
  col = mix(col, loCol, loSkin);
  // lashes: dark strokes hanging off the upper lid margin over the eye
  float lx = s.x * 34.0 + 2.0 * noise2(vec2(s.x * 5.0, 1.0));
  float lashId = floor(lx);
  float lashLen = 0.10 + 0.09 * hash2(vec2(lashId, 3.0));
  float lean = (hash2(vec2(lashId, 9.0)) - 0.5) * 0.5 + s.x * 0.25;
  float lf = abs(fract(lx + lean * dUp * 8.0) - 0.5);
  float lash = smoothstep(0.26, 0.05, lf) * smoothstep(lashLen, 0.0, dUp) * step(-0.01, dUp);
  col = mix(col, vec3(0.012, 0.01, 0.01), lash * 0.9);

  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;
