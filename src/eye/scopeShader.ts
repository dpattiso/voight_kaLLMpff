// The scope: what the machine's lens sees, shown directly instead of on its
// screen. The eye has been drawn at full sharpness into a texture holding the
// real brightness of every point, including highlights far brighter than
// white, and (from the cinematic eye) how far each point stands toward the
// lens. This pass is the lens and the film:
//
//   focus      the lens is sharp at one distance only. It is held on the iris;
//              what stands nearer (the tips of the lashes, the brow) or lies
//              further back (the corners of the eye) goes soft.
//   flare      an anamorphic lens draws every bright point out sideways into a
//              blue streak, and its blur is taller than it is wide.
//   halation   bright points bleed into the film around them, warm.
//   then the response of film to light, the dark surround of the eyepiece, a
//   reticle, and grain.
/**
 * The flare, worked out on its own at a fraction of the picture's size, since
 * it is smooth along its length. Each sample is itself a long thin sliver of
 * the picture, taken by the graphics card's own stretched filtering, so the
 * streak stays thin and unbroken.
 */
export const flareFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tEye;
uniform vec2 uTexel;      // size of one pixel of the full picture
void main() {
  vec3 streak = vec3(0.0);
  vec2 along = vec2(0.012, 0.0), across = vec2(0.0, 1.5 * uTexel.y);
  for (int i = -9; i <= 9; i++) {
    if (i == 0) continue;
    float fi = float(i);
    vec3 lit = textureGrad(tEye, vUv + fi * along, along, across).rgb;
    streak += max(lit - 0.55, 0.0) * exp(-abs(fi) * 0.27);
  }
  gl_FragColor = vec4(streak, 1.0);
}
`;

export const scopeFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform sampler2D tEye;   // rgb light, a depth toward the lens
uniform sampler2D tFlare; // the picture's bright points, drawn out sideways (flareFragment)
uniform float uAspect;
uniform float uTime;
uniform float uExposure;
uniform vec2  uCentre;    // centre of the eyepiece, in half-heights from the middle of the screen
uniform vec2  uTexel;     // size of one pixel of the picture
uniform float uFocus;     // the depth that is sharp
uniform float uBlur;      // pixels of blur for each unit of depth away from it (0: everything sharp)
uniform float uFlare;
uniform int   uTaps;      // how many samples the blur is built from

// How film responds to light: a gentle toe, a long shoulder, highlights that roll off instead of clipping.
vec3 film(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

float hash(vec2 p) {
  p = fract(p * vec2(443.897, 441.423));
  p += dot(p, p.yx + 19.19);
  return fract((p.x + p.y) * p.x);
}

// Radius, in pixels, of the disc a point at this depth is smeared into.
float blurAt(float depth) {
  return min(abs(depth - uFocus) * uBlur, 26.0);
}

// The picture as the lens forms it: rgb, and in alpha the blur at this point.
vec4 focused(vec2 uv) {
  vec4 centre = textureLod(tEye, uv, 0.0);
  float own = blurAt(centre.a);
  // is anything out of focus near here that could smear across this point?
  float radius = max(own, blurAt(textureLod(tEye, uv, 4.0).a));
  if (radius < 0.6) return vec4(centre.rgb, own);
  vec3 sum = centre.rgb;
  float weight = 1.0;
  float turn = hash(gl_FragCoord.xy) * 6.2831853;
  float taps = float(uTaps);
  float lod = max(log2(radius * 1.77 / sqrt(taps)), 0.0);   // each sample stands for a patch of the disc
  for (int i = 1; i <= uTaps; i++) {
    float fi = float(i);
    float r = sqrt(fi / taps) * radius;
    float a = fi * 2.39996323 + turn;
    vec4 tap = textureLod(tEye, uv + vec2(cos(a), 1.2 * sin(a)) * r * uTexel, lod);
    float theirs = blurAt(tap.a);
    // something behind this point cannot smear over it by more than this point is itself blurred
    if (tap.a < centre.a) theirs = min(theirs, own);
    float w = smoothstep(r - 1.0, r + 1.0, theirs);
    sum += tap.rgb * w;
    weight += w;
  }
  return vec4(sum / weight, own);
}

void main() {
  vec2 half_ = vec2(uAspect, 1.0);
  vec2 v = (vUv * 2.0 - 1.0) * half_ - uCentre;      // position measured from the eyepiece's centre
  float r = length(v);
  vec2 c0 = 0.5 + 0.5 * uCentre / half_;
  vec2 d = vUv - c0;

  vec4 lensed = focused(vUv);
  vec3 col = lensed.rgb;

  // the glass bends red and blue by slightly different amounts, more toward its edge
  float k = 0.0016 * r * r / (1.0 + 0.12 * lensed.a);
  float soft = log2(max(lensed.a, 1.0));
  vec3 straight = textureLod(tEye, vUv, soft).rgb;
  col.r += textureLod(tEye, c0 + d * (1.0 + k), soft).r - straight.r;
  col.b += textureLod(tEye, c0 + d * (1.0 - k), soft).b - straight.b;

  // halation: bright points bleed into the film around them, and the bleed is warm
  vec3 near = textureLod(tEye, vUv, 2.5).rgb, mid = textureLod(tEye, vUv, 4.5).rgb, wide = textureLod(tEye, vUv, 6.5).rgb;
  vec3 glow = near * 0.30 + mid * 0.40 + wide * 0.30;
  col = mix(col, glow, 0.05) + max(near * 0.4 + mid * 0.6 - 0.9, 0.0) * vec3(0.34, 0.24, 0.17);

  // anamorphic flare: every bright point is drawn out sideways into a thin blue streak
  col += texture2D(tFlare, vUv).rgb * vec3(0.16, 0.38, 1.0) * 0.15 * uFlare;

  col = film(col * uExposure);
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.35);      // a firmer print: deeper shadows, the same highlights

  // the eyepiece: a soft dark surround
  col *= mix(0.05, 1.0, smoothstep(1.55, 0.70, r));

  // reticle: a fine ring with tick marks, and a small cross at the centre
  float px = 2.0 / float(textureSize(tEye, 0).y);
  float ring = smoothstep(1.6 * px, 0.4 * px, abs(r - 0.66));
  float ang = atan(v.y, v.x);
  float tickAt = abs(fract(ang / 6.28318530718 * 36.0 + 0.5) - 0.5) / 36.0 * 6.28318530718 * r;
  float major = step(abs(fract(ang / 6.28318530718 * 4.0 + 0.5) - 0.5), 0.02);
  float ticks = smoothstep(1.4 * px, 0.4 * px, tickAt) * step(0.66, r) * step(r, 0.675 + 0.03 * major);
  float cross_ = smoothstep(1.4 * px, 0.4 * px, min(abs(v.x), abs(v.y))) * step(0.012, r) * step(r, 0.035);
  col += vec3(0.45, 0.95, 0.90) * (0.16 * ring + 0.30 * ticks + 0.22 * cross_);

  // film grain, finer in the highlights
  float g = hash(gl_FragCoord.xy + fract(uTime) * 311.7) - 0.5;
  col += g * 0.03 * smoothstep(0.0, 0.25, dot(col, vec3(0.33))) * (1.0 - 0.6 * dot(col, vec3(0.33)));

  // the canvas expects display-encoded colour
  gl_FragColor = vec4(pow(max(col, 0.0), vec3(1.0 / 2.2)), 1.0);
}
`;
