import * as THREE from 'three';

const vertex = /* glsl */ `
varying vec2 vUv;
varying vec3 vViewPos;
varying vec3 vNormal;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPos = mv.xyz;
  vNormal = normalMatrix * normal;
  gl_Position = projectionMatrix * mv;
}
`;

const fragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying vec3 vViewPos;
varying vec3 vNormal;
uniform sampler2D tMap;
uniform float uTime;
uniform float uLines;
uniform float uGain;
uniform float uCurve;
uniform float uNoise;
uniform float uSoft;
uniform float uContrast;
uniform vec3 uTint;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 c = vUv * 2.0 - 1.0;
  // tube curvature: the picture bulges toward the viewer
  vec2 d = c * (1.0 + uCurve * dot(c, c)) / (1.0 + uCurve);
  vec2 uv = d * 0.5 + 0.5;

  // rounded picture mask
  vec2 q = abs(c) - vec2(0.90);
  float corner = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  float mask = smoothstep(0.085, 0.060, corner);

  // line jitter and colour misconvergence
  float line = floor(uv.y * uLines);
  float jit = (hash(vec2(line, floor(uTime * 30.0))) - 0.5) * 0.0012;
  float tear = smoothstep(0.985, 1.0, sin(uv.y * 2.3 + uTime * 0.9)) * 0.004;
  vec2 o = vec2(jit + tear, 0.0);
  float ab = 0.0016 + 0.002 * dot(c, c);
  vec3 col = vec3(0.0);
  for (int i = -1; i <= 1; i++) {
    vec2 b = vec2(float(i) * uSoft, 0.0);
    col.r += texture2D(tMap, uv + o + b + vec2(ab, 0.0)).r;
    col.g += texture2D(tMap, uv + o + b).g;
    col.b += texture2D(tMap, uv + o + b - vec2(ab, 0.0)).b;
  }
  col /= 3.0;
  // a video camera's steep response: deep shadows, hot highlights
  col = pow(max(col, 0.0), vec3(uContrast)) * (1.0 + 0.35 * (uContrast - 1.0));

  // scanlines, faded out when they would alias
  float sl = sin(uv.y * uLines * 3.14159265);
  sl *= sl;
  float fade = clamp(1.0 - fwidth(uv.y * uLines) * 1.3, 0.0, 1.0);
  col *= mix(0.86, 0.66 + 0.40 * sl, fade);

  // mains hum bar and frame flicker
  col *= 0.93 + 0.07 * sin(uv.y * 5.0 - uTime * 1.7);
  col *= 0.97 + 0.03 * sin(uTime * 53.0);
  col += (hash(uv * vec2(733.0, 517.0) + fract(uTime) * 91.0) - 0.5) * uNoise;

  // tube vignette and phosphor colour
  col *= 1.0 - 0.42 * pow(length(c * vec2(0.92, 1.0)), 3.0);
  col = col * uTint * uGain + vec3(0.010, 0.016, 0.018);
  col *= mask;

  // glass: fresnel sheen and a soft streak from the window on the right
  vec3 n = normalize(vNormal);
  vec3 v = normalize(-vViewPos);
  float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  float streak = smoothstep(0.35, 0.0, abs(c.x * 0.8 - c.y * 0.35 - 0.72)) * smoothstep(-1.0, 0.6, c.y);
  col += vec3(1.0, 0.93, 0.80) * (0.035 * streak + 0.25 * fres);

  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;

export interface CrtOptions {
  lines?: number;
  gain?: number;
  curve?: number;
  noise?: number;
  soft?: number;
  contrast?: number;
  tint?: THREE.ColorRepresentation;
}

export function createCrtMaterial(map: THREE.Texture, opts: CrtOptions = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: {
      tMap: { value: map },
      uTime: { value: 0 },
      uLines: { value: opts.lines ?? 300 },
      uGain: { value: opts.gain ?? 1.5 },
      uCurve: { value: opts.curve ?? 0.07 },
      uNoise: { value: opts.noise ?? 0.05 },
      uSoft: { value: opts.soft ?? 0.0012 },
      uContrast: { value: opts.contrast ?? 1 },
      uTint: { value: new THREE.Color(opts.tint ?? 0xffffff) },
    },
  });
}
