import { SCLERA_SPAN } from './eyeBake';

// Procedural human eye, rendered to a texture and shown through the CRT.
// The eye is lit as a solid object by a small set of lights (the window, a
// passing flyer, coloured ambient from the street, a cigarette ember), and
// everything is driven by uniforms so the simulation can animate it. Detail
// that does not change from frame to frame is baked into textures (eyeBake.ts).

/** Iris radius as a fraction of half the picture height. Smaller shows more of the lids. */
export const IRIS_RADIUS = 0.78;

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
uniform vec2  uGaze;
uniform vec2  uHead;    // head position relative to the camera
uniform float uHeadScale;
uniform float uHeadRoll;
uniform float uLidLift; // eyes widen a little with arousal, narrow in smoke
uniform vec3  uColInner;
uniform vec3  uColOuter;
uniform vec3  uColRim;

// lighting: directions point toward the light, in view space (z toward the camera)
uniform vec3  uKeyDir;    // the window
uniform vec3  uKeyCol;
uniform vec3  uSweepDir;  // a flyer's lights passing outside
uniform vec3  uSweepCol;
uniform vec3  uAmbient;   // street glow, tinted by neon
uniform vec3  uEmberCol;  // cigarette ember, from below
uniform float uBlinds;    // how far the blind-slat shadows have slid

// the subject's look
uniform vec3  uSkin;
uniform float uAge;       // 0 young .. 1 old: deeper lines, heavier lids
uniform float uLiner;     // eyeliner and mascara
uniform float uBloodshot;
uniform float uTears;     // 0 dry .. 1 welling up
uniform float uSmoke;     // cigarette smoke drifting past the lens
uniform float uTilt;      // how much higher the outer corner sits than the inner
uniform float uOpen;      // how wide the lids part, around 1
uniform float uRound;     // -1 narrow and pointed .. 1 round
uniform float uHood;      // 0 open crease .. 1 heavily hooded lid
uniform float uShadow;    // eye shadow strength
uniform vec3  uShadowCol;
uniform float uLash;      // 0 natural .. 1 heavy, mascaraed lashes

// baked detail
uniform sampler2D tIris;   // unwrapped iris: rgb colour, a fibre relief
uniform sampler2D tSclera; // vein pattern in the white of the eye
uniform sampler2D tNoise;  // tiling noise: r smooth, g and b layered, a fine

const float IRIS_R = ${IRIS_RADIUS.toFixed(3)};
const float GLOBE_R = 1.75;                              // eyeball radius in the same units
const float CORNEA_K = 0.78;                            // how steeply the cornea bulges
const vec3 VIEW = vec3(0.0, 0.0, 1.0);
// The eye sits a little right of centre so the lids can be seen closing toward the inner corner.
const float EYE_X = 0.16;
// Corners of the eye, measured from the centre of the iris: inner (by the nose) and outer.
const float X_IN = -1.80;
const float X_OUT = 1.98;
const vec3 EMBER_DIR = vec3(0.243, -0.777, 0.580);

float hash2(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
// Noise looked up from the tiling texture rather than computed.
float tn(vec2 p) { return texture2D(tNoise, p * 0.0625).r; }    // smooth
float tf(vec2 p) { return texture2D(tNoise, p * 0.0625).g; }    // layered
float tf2(vec2 p) { return texture2D(tNoise, p * 0.0625).b; }   // layered, a different pattern

// ---------- lighting ----------
// How much of each directional light reaches this point: x for the window,
// y for the flyer. Both pass through venetian blinds, so they fall in bars;
// the window light also carries the slow shadows of rain running down the glass.
vec2 lightShade(vec2 s) {
  float rain = 0.84 + 0.32 * tn(vec2(s.x * 6.5, s.y * 1.3 + uTime * 0.5));
  float slant = s.y * 2.5 + s.x * 0.4;
  float still = smoothstep(0.12, 0.40, abs(fract(slant) - 0.5));
  float moving = smoothstep(0.10, 0.36, abs(fract(slant * 1.15 + uBlinds) - 0.5));
  return vec2((0.62 + 0.38 * still) * rain, 0.25 + 0.75 * moving);
}

// Light arriving on a surface. wrap > 0 lets light creep past the shadow edge,
// which is how skin and the white of the eye behave.
vec3 lightDiffuse(vec3 n, float wrap, vec2 shade) {
  float w = 1.0 + wrap;
  vec3 e = uAmbient * (0.7 + 0.3 * n.y);
  e += uKeyCol * shade.x * clamp((dot(n, uKeyDir) + wrap) / w, 0.0, 1.0);
  e += uSweepCol * shade.y * clamp((dot(n, uSweepDir) + wrap) / w, 0.0, 1.0);
  e += uEmberCol * clamp((dot(n, EMBER_DIR) + wrap) / w, 0.0, 1.0);
  return e;
}

vec3 lightSpecular(vec3 n, float power, vec2 shade) {
  vec3 sp = uKeyCol * shade.x * pow(max(dot(n, normalize(uKeyDir + VIEW)), 0.0), power);
  sp += uSweepCol * shade.y * pow(max(dot(n, normalize(uSweepDir + VIEW)), 0.0), power);
  sp += uEmberCol * pow(max(dot(n, normalize(EMBER_DIR + VIEW)), 0.0), power);
  return sp;
}

// The iris sits in a shallow bowl behind the cornea. Light bends on the way in
// and pools on the far side from the source: that crescent is most of what
// makes an eye look alive.
vec3 irisLight(vec3 n, vec2 dir, float t, vec3 lightDir, vec3 lightCol) {
  vec3 bent = normalize(vec3(lightDir.xy * 0.7, lightDir.z + 0.45));
  float direct = 0.22 + 0.78 * max(dot(n, bent), 0.0);
  float side = length(lightDir.xy);
  float pool = pow(max(dot(dir, -lightDir.xy / max(side, 1e-3)), 0.0), 1.6) * smoothstep(0.25, 0.9, t) * side;
  return lightCol * (direct + 1.5 * pool);
}

// One row of eyelashes. x runs along the lid, d is the distance from the lash
// line. Each lash is a tapered stroke with its own length, lean and curl.
float lashRow(float x, float d, float density, float lenBase, float lenVar, float width, float seed) {
  if (d < -0.004) return 0.0;
  float id0 = floor(x * density);
  float cov = 0.0;
  for (int k = -2; k <= 2; k++) {
    float id = id0 + float(k);
    float r1 = hash2(vec2(id, seed));
    float r2 = hash2(vec2(id, seed + 7.0));
    float r3 = hash2(vec2(id, seed + 13.0));
    float len = lenBase + lenVar * r2;
    float u = d / len;                                         // 0 at the root, 1 at the tip
    if (u > 1.0) continue;
    float rootX = (id + 0.5 + (r1 - 0.5) * 0.8) / density;
    float cx = rootX + (r3 - 0.5) * 0.45 * d + (r1 - 0.5) * 1.1 * d * d / len;
    float w = width * (1.0 - 0.82 * u);
    cov = max(cov, smoothstep(w, w * 0.3, abs(x - cx)) * smoothstep(1.0, 0.75, u));
  }
  return cov;
}

// Skin of an eyelid, lit as a surface draped over the eyeball. hgt is a small
// height map (wrinkles) whose slope bends the surface normal.
vec3 lidSkin(vec2 s, float hgt, float redness, float occlusion, vec2 shade, vec4 tint) {
  float pores = texture2D(tNoise, (s * 105.0 + 5.0) / 64.0).a;
  vec2 q = s - vec2(0.0, -0.05);
  vec3 n = normalize(vec3(q, sqrt(max(GLOBE_R * GLOBE_R - dot(q, q), 0.08))));
  vec2 slope = vec2(dFdx(hgt), dFdy(hgt)) / (uPx * IRIS_R);
  n = normalize(n + vec3(-slope * 0.022, 0.0));
  vec3 flushed = uSkin * vec3(0.96, 0.66, 0.68) + vec3(0.03, 0.0, 0.0);
  vec3 base = mix(uSkin, flushed, clamp(redness, 0.0, 1.0));
  base += vec3(0.14, 0.02, 0.015) * uBlush;
  base = mix(base, tint.rgb, tint.a * 0.88);                     // make-up sits on top of the skin
  base *= (0.88 + 0.2 * hgt) * (0.94 + 0.12 * pores);            // creases and pores hold less light
  vec3 light = lightDiffuse(n, 0.34, shade);
  // blood under the skin warms the light where it thins toward shadow
  float lum = dot(light, vec3(0.3, 0.5, 0.2));
  vec3 lit = base * light * mix(vec3(1.0, 0.76, 0.68), vec3(1.0), smoothstep(0.1, 0.7, lum));
  lit += lightSpecular(n, 26.0, shade) * (0.08 + 0.10 * tint.a);  // faint sheen, more over powder
  return lit * occlusion;
}

void main() {
  // The head moves in front of a fixed camera, so everything is drawn in head space.
  vec2 screen = (vUv * 2.0 - 1.0) * vec2(uAspect, 1.0);
  float cr = cos(uHeadRoll), sr = sin(uHeadRoll);
  vec2 s = mat2(cr, -sr, sr, cr) * (screen - uHead) / uHeadScale - vec2(EYE_X, 0.0);
  vec2 p = (s - uGaze) / IRIS_R;                     // iris space, radius 1
  float rr = length(p);
  float a = atan(p.y, p.x);
  vec2 dir = rr > 1e-4 ? p / rr : vec2(1.0, 0.0);
  vec2 shade = lightShade(s);

  // Eyelid edges first, so covered pixels can skip the expensive eyeball.
  //
  // The opening between the lids is an almond, not an oval. It runs from the
  // inner corner by the nose (left: lower and rounder) to the outer corner
  // (right: a little higher and sharper). The upper lid peaks on the nose side
  // of centre; the lower lid dips on the outer side. The lids follow the gaze
  // up and down, and the upper lid closes onto the lower.
  float b = uBlink * uBlink * (3.0 - 2.0 * uBlink);
  float follow = uGaze.y * 0.55;
  float x2 = s.x * s.x;
  float u = clamp((s.x - X_IN) / (X_OUT - X_IN), 0.0, 1.0);        // 0 at the inner corner, 1 at the outer
  float base = mix(-0.10 - 0.5 * uTilt, 0.05 + 0.5 * uTilt, u);    // the line joining the corners
  float sharp = 0.78 - 0.24 * uRound;                              // lower fills out the corners, higher pinches them
  float arcUp = pow(sin(3.14159265 * pow(u, 0.80)), sharp);
  float arcLo = pow(sin(3.14159265 * pow(u, 1.20)), sharp + 0.12);
  float upH = (0.69 - 0.06 * uAge) * uOpen + uLidLift + follow;
  float loH = 0.70 * uOpen + 0.3 * uLidLift - 0.35 * follow;
  float yLo = base - loH * mix(1.0, 0.84, b) * arcLo;              // the lower lid rises a little on a blink
  float yUp = mix(base + upH * arcUp, yLo - 0.004, b);
  float dUp = yUp - s.y;       // >0 below the upper lid
  float dLo = s.y - yLo;       // >0 above the lower lid
  bool onEye = dUp > -0.03 && dLo > -0.03;

  // Surface normals: the white of the eye is a sphere, the cornea a steeper dome on it.
  vec3 nGlobe = normalize(vec3(s, sqrt(max(GLOBE_R * GLOBE_R - dot(s, s), 0.1))));
  vec2 pc = p * CORNEA_K;
  vec3 nCornea = normalize(vec3(pc, sqrt(max(1.0 - dot(pc, pc), 0.04))));
  float limbus = smoothstep(0.965, 1.04, rr);

  // ---------- sclera ----------
  vec3 sclera = vec3(0.0);
  if (onEye && rr > 0.93) {
    float red = clamp(uBloodshot + 0.6 * uTears, 0.0, 1.0);
    vec3 albedo = mix(vec3(0.88, 0.85, 0.80), vec3(0.86, 0.70, 0.66), 0.35 * red);
    albedo = mix(albedo, vec3(0.80, 0.56, 0.50), smoothstep(1.3, 2.6, rr) * 0.75);       // pinker toward the corners
    float vein = texture2D(tSclera, p / ${SCLERA_SPAN.toFixed(1)} + 0.5).r;
    float veins = smoothstep(0.90 - 0.13 * red, 0.985, vein) * smoothstep(1.02, 1.5 - 0.3 * red, rr);
    albedo = mix(albedo, vec3(0.55, 0.11, 0.09), veins * (0.6 + 0.3 * red));
    // a faintly uneven wet surface catches the light in soft streaks
    vec3 nWet = normalize(nGlobe + vec3(0.05 * (tn(s * 9.0 + uSeed) - 0.5), 0.05 * (tn(s * 9.0 + 4.0) - 0.5), 0.0));
    sclera = albedo * lightDiffuse(nGlobe, 0.55, shade);
    sclera += lightSpecular(nWet, 34.0, shade) * (0.16 + 0.25 * uTears);
  }

  // ---------- iris ----------
  vec3 iris = vec3(0.0);
  if (onEye && rr < 1.07) {
    // the pupil's edge is never a perfect circle
    float pupilR = uPupil * (1.0 + 0.012 * sin(a * 3.0 + uSeed) * sin(a * 5.0 + 1.7 * uSeed));
    float t = clamp((rr - pupilR) / (1.0 - pupilR), 0.0, 1.0);
    // colour and fibre relief come from the baked iris, which stretches with the pupil
    vec4 baked = texture2D(tIris, vec2(a / 6.28318530718 + 0.5, t));
    vec3 albedo = baked.rgb;
    float h = baked.a;
    // contraction furrows (stronger when the pupil is wide and the iris bunches up)
    float furrow = 0.5 + 0.5 * sin(t * 48.0 + 2.0 * sin(a * 2.0 + uSeed));
    albedo *= 1.0 - (0.08 + 0.25 * uPupil) * smoothstep(0.5, 0.95, t) * furrow * furrow;

    // a bowl, roughened by the fibres
    vec2 grad = vec2(dFdx(h), dFdy(h)) / uPx;
    vec3 nIris = normalize(vec3(-p * 0.5 - clamp(grad * 0.035, -0.6, 0.6), 1.0));
    vec3 light = uAmbient * 0.9;
    light += irisLight(nIris, dir, t, uKeyDir, uKeyCol * shade.x);
    light += irisLight(nIris, dir, t, uSweepDir, uSweepCol * shade.y);
    light += irisLight(nIris, dir, t, EMBER_DIR, uEmberCol);
    iris = albedo * light;
    iris *= 1.0 - 0.35 * smoothstep(0.55, 1.0, t);                           // the bowl's rim sits in shadow

    iris = mix(iris, uColRim * (0.4 + 0.6 * dot(light, vec3(0.33))), smoothstep(0.70, 1.0, t) * 0.9);   // limbal ring
    iris = mix(iris, vec3(0.05, 0.025, 0.012) * light, (1.0 - smoothstep(0.0, 0.05, t)) * 0.8);        // pupillary ruff
    float pupilMask = smoothstep(pupilR + 0.012, pupilR - 0.012, rr);
    vec3 pupilCol = vec3(0.004, 0.005, 0.007) + 0.012 * uAmbient * (1.0 - rr / max(pupilR, 0.01));
    iris = mix(iris, pupilCol, pupilMask);
  }

  vec3 col = mix(iris, sclera, limbus);

  // ---------- cornea: reflections of the room ----------
  if (onEye) {
    float keyLevel = dot(uKeyCol, vec3(0.3, 0.5, 0.2));
    // the window, with its glazing bars, bent over the dome
    vec2 hp = p - vec2(-0.30, 0.33) + uGaze * 0.45;
    float ca = cos(0.22), sa = sin(0.22);
    hp = vec2(ca * hp.x - sa * hp.y, sa * hp.x + ca * hp.y);
    hp.x += hp.y * hp.y * 0.9;
    float win = smoothstep(0.125, 0.10, abs(hp.x)) * smoothstep(0.165, 0.14, abs(hp.y));
    float mull = smoothstep(0.006, 0.016, abs(hp.x)) * smoothstep(0.05, 0.13, abs(fract(hp.y * 6.0 + 0.5) - 0.5));
    float soft = exp(-dot(hp, hp) / 0.09);
    col += uKeyCol * (win * (0.25 + 0.75 * mull) * 0.85 + soft * 0.07) * (1.0 - limbus);
    // a second, softer catchlight from the room behind the camera
    vec2 h2 = p - vec2(0.36, -0.30) + uGaze * 0.3;
    col += (uAmbient * 2.2 + vec3(0.25, 0.22, 0.18) * keyLevel) * exp(-dot(h2, h2) / 0.0035) * (1.0 - limbus);
    // the flyer's lights slide across as bright slats
    vec2 sp = p - normalize(uSweepDir + VIEW).xy / CORNEA_K + uGaze * 0.45;
    float slats = smoothstep(0.10, 0.34, abs(fract(sp.y * 7.0 + uBlinds * 3.0) - 0.5));
    vec2 spw = sp * vec2(1.0, 0.55);
    col += uSweepCol * exp(-dot(spw, spw) / 0.022) * (0.2 + 0.8 * slats) * 0.9 * (1.0 - limbus);
    // the ember, a small warm point low on the cornea
    col += lightSpecular(nCornea, 240.0, vec2(0.0)) * 1.4 * (1.0 - limbus);
    // glancing reflection of the room around the edge of the dome, and across the wet white
    vec3 nSurf = normalize(mix(nCornea, nGlobe, limbus));
    col += uAmbient * 1.5 * pow(1.0 - nSurf.z, 2.6);
  }

  // ---------- inner corner: the small pink fold beside the nose ----------
  float corner = smoothstep(X_IN + 0.52, X_IN + 0.16, s.x);
  if (onEye && corner > 0.0) {
    vec3 flesh = vec3(0.80, 0.37, 0.35) * (0.8 + 0.3 * tn(s * 26.0)) * lightDiffuse(nGlobe, 0.6, shade);
    flesh += lightSpecular(normalize(nGlobe + vec3(0.12 * (tn(s * 30.0) - 0.5), 0.0, 0.0)), 30.0, shade) * 0.3;
    col = mix(col, flesh, corner);
  }

  // ---------- shadow and moisture where the lids meet the eye ----------
  col *= 1.0 - 0.66 * smoothstep(0.46, 0.0, dUp);            // soft shadow under the upper lid
  col *= 1.0 - 0.42 * exp(-max(dUp, 0.0) / 0.03);            // tight contact shadow at the lash line
  col *= 1.0 - 0.26 * smoothstep(0.10, 0.0, dLo);
  float wet = tn(vec2(s.x * 11.0, uTime * 0.25));
  vec3 glint = uKeyCol * shade.x + uSweepCol * shade.y + uAmbient * 1.5;
  // tear meniscus: a bright line along the lower lid that thickens as the eye wells up
  float pool = smoothstep(0.020 + 0.03 * uTears, 0.005, abs(dLo - 0.014 - 0.012 * uTears));
  col += glint * (0.34 + 0.9 * uTears) * pool * (0.35 + 0.65 * wet);

  // ---------- upper lid ----------
  if (dUp < 0.012) {
    float e = max(-dUp, 0.0);                                 // distance above the lid margin
    // The crease sits just above the lid when open and unrolls as the lid closes.
    float creaseAt = mix(0.30 * (1.0 - 0.72 * uHood), 0.98, b) + 0.05 * x2;   // a hooded lid folds close to the lashes
    float v = e / creaseAt;                                   // 0 at the margin, 1 at the crease
    float foldDepth = 1.0 - 0.72 * b;
    // fine wrinkles run along the lid and stretch out with it
    float warp = tn(vec2(s.x * 2.4, v * 2.0 + uSeed));
    float lines = 1.0 - abs(2.0 * tf(vec2(s.x * 1.5 + 1.4 * warp, v * 4.2 + 0.8 * warp + uSeed)) - 1.0);
    lines = smoothstep(0.35, 1.0, lines);
    // (on a hooded lid the visible strip is too narrow for them: they would read as streaks)
    float hgt = (0.2 + 0.4 * uAge) * (1.0 - 0.75 * uHood * (1.0 - b)) * lines * (1.0 - 0.5 * b) * smoothstep(1.6, 0.9, v) + 0.26 * tn(s * 17.0 + 2.0);
    float below = max(1.0 - v, 0.0) * creaseAt;               // distance below the crease
    float above = max(v - 1.0, 0.0) * creaseAt;
    float foldShadow = exp(-pow(below / 0.05, 2.0)) * step(v, 1.0) * foldDepth;
    float foldBulge = exp(-pow((above - 0.075) / 0.06, 2.0)) * step(1.0, v) * foldDepth;
    float occ = (1.0 - (0.58 + 0.2 * uHood) * foldShadow) * (1.0 + (0.16 + 0.2 * uHood) * foldBulge);
    occ *= 1.0 - 0.5 * exp(-e / 0.022);                       // dark lash line along the margin
    occ *= 1.0 - 0.8 * uLiner * exp(-e / 0.045);              // eyeliner
    occ *= 1.0 - 0.18 * smoothstep(0.9, 1.9, abs(s.x));       // falls away toward the corners
    float red = 0.08 + 0.42 * exp(-e / 0.07) + 0.25 * foldShadow + 0.3 * uTears * exp(-e / 0.12);
    // eye shadow: from the lashes up over the crease, heavier toward the outer corner, a little uneven
    float powder = uShadow * smoothstep(1.7, 0.55, v) * (0.5 + 0.5 * exp(-e / 0.3)) * (0.72 + 0.28 * tn(s * 8.0 + 3.0)) * (0.75 + 0.45 * u);
    vec3 lid = lidSkin(s, hgt, red, occ, shade, vec4(uShadowCol, clamp(powder, 0.0, 1.0)));
    col = mix(col, lid, smoothstep(0.004, -0.008, dUp));
  }

  // ---------- lower lid ----------
  if (dLo < 0.012) {
    float e = max(-dLo, 0.0);                                 // distance below the lid margin
    float warp = tn(vec2(s.x * 2.2 + 5.0, e * 3.0 + uSeed));
    float lines = 1.0 - abs(2.0 * tf2(vec2(s.x * 1.4 + 1.3 * warp + 3.0, e * 5.0 + uSeed + 4.0)) - 1.0);
    lines = smoothstep(0.35, 1.0, lines);
    float hgt = (0.18 + 0.36 * uAge) * lines * smoothstep(0.03, 0.14, e) + 0.26 * tn(s * 17.0 + 9.0);
    float bag = exp(-pow((e - 0.36 - 0.04 * x2) / 0.06, 2.0));   // the soft fold under the eye
    float occ = (1.0 - (0.16 + 0.22 * uAge) * bag) * (1.0 - 0.15 * smoothstep(0.9, 1.9, abs(s.x)));
    float smudge = uShadow * 0.5 * exp(-max(e - 0.05, 0.0) / 0.08) * (0.6 + 0.6 * u);   // shadow smudged under the lashes
    vec3 lid = lidSkin(s, hgt, 0.08 + 0.38 * exp(-e / 0.08) + 0.18 * bag + 0.35 * uTears * exp(-e / 0.15), occ, shade, vec4(uShadowCol, clamp(smudge, 0.0, 1.0)));
    // the waterline: the wet inner rim of the lid, facing up toward the camera
    float rim = smoothstep(0.050, 0.034, e);
    vec3 water = vec3(0.86, 0.50, 0.47) * (0.72 + 0.28 * tn(vec2(s.x * 30.0, e * 60.0))) * lightDiffuse(vec3(0.0, 0.5, 0.87), 0.5, shade);
    water += glint * (0.26 + 0.5 * uTears) * smoothstep(0.012, 0.002, abs(e - 0.013)) * (0.3 + 0.7 * wet);
    lid = mix(lid, water, rim);
    lid *= 1.0 - (0.25 + 0.5 * uLiner) * exp(-pow((e - 0.055) / 0.012, 2.0));   // lash line just below the rim
    col = mix(col, lid, smoothstep(0.004, -0.008, dLo));
    // sparse lower lashes
    float lower = lashRow(s.x + 0.11, e - 0.05, 13.0 + 6.0 * uLash, 0.06, 0.06 + 0.05 * uLash, 0.0065 * (1.0 + 0.6 * uLash), 31.0);
    lower *= smoothstep(0.03, 0.18, u) * smoothstep(1.0, 0.9, u);
    col = mix(col, vec3(0.03, 0.02, 0.018), lower * (0.6 + 0.35 * uLash));
  }

  // ---------- upper lashes ----------
  // Rooted along the lid margin, fanning outward toward the corners. They ride
  // with the lid, so they stay in view when the eye is half closed.
  float ld = dUp + 0.012;
  if (ld > -0.004 && ld < 0.52) {
    float lxr = s.x / (1.0 + 0.5 * max(ld, 0.0));             // fan: lashes lean away from the centre
    float thick = 1.0 + 0.9 * uLash;                          // mascara thickens and lengthens them
    float longer = (1.0 + 0.45 * uLash) * (0.78 + 0.5 * u);   // and they run longer toward the outer corner
    float lash = max(lashRow(lxr, ld, 23.0 + 9.0 * uLash, 0.17 * longer, 0.13 * longer, 0.0115 * thick, 3.0),
                     lashRow(lxr + 0.021, ld, 15.0 + 8.0 * uLash, 0.11 * longer, 0.10 * longer, 0.0095 * thick, 11.0));
    lash *= smoothstep(0.02, 0.16, u) * smoothstep(1.0, 0.92, u);   // none in the corners themselves
    col = mix(col, vec3(0.014, 0.010, 0.009), lash * 0.94);
  }

  // ---------- cigarette smoke drifting between the eye and the lens ----------
  if (uSmoke > 0.01) {
    vec2 q = screen * 1.25 + vec2(uTime * 0.07, -uTime * 0.21);
    vec2 curl = vec2(tf(q * 0.8 + 3.0), tf2(q * 0.8 + 9.0 + uTime * 0.05));
    float density = smoothstep(0.34, 0.8, tf(q + 1.6 * curl)) * uSmoke;
    vec3 smoke = (uAmbient * 1.6 + uKeyCol * 0.42 * shade.x + uSweepCol * 0.6 * shade.y + uEmberCol * 0.5) * vec3(0.86, 0.88, 0.92);
    col = mix(col, smoke, clamp(density * 0.8, 0.0, 0.85));
  }

  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;
