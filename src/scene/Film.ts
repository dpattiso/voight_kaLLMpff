import * as THREE from 'three';
import { BlendFunction, Effect } from 'postprocessing';

// What film does to a picture that a sensor does not.

// Halation. A very bright point on film is ringed with red: its light goes through the
// emulsion, bounces off the back of the film and comes up again a little way off, into the
// layer that sees red. It is what makes a lit window on film glow warm at its edges.
const halationFragment = /* glsl */ `
uniform sampler2D tGlow;
uniform float uAmount;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 glow = texture2D(tGlow, uv).rgb;
  outputColor = vec4(inputColor.rgb + glow * vec3(1.0, 0.26, 0.08) * uAmount, inputColor.a);
}
`;

export class HalationEffect extends Effect {
  /** glow: the picture's bright parts, already spread (the bloom's own picture will do). */
  constructor(glow: THREE.Texture, amount = 0.35) {
    super('HalationEffect', halationFragment, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>([
        ['tGlow', new THREE.Uniform(glow)],
        ['uAmount', new THREE.Uniform(amount)],
      ]),
    });
  }
}

// The print: the stock's colour, and its grain. Shadows sit a little up off black and lean
// cool; highlights lean warm; colour thins out in the dark. The grain is the film's, not the
// screen's: clumps a little larger than a pixel, different in each colour layer, strongest in
// the middle tones and nearly gone in the highlights.
const printFragment = /* glsl */ `
uniform vec3 uLift;
uniform vec3 uGain;
uniform float uGrain;
uniform float uSeed;
float grainAt(vec2 p, float salt) {
  p = fract((p + salt) * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
// (smooth between neighbouring clumps, so that it is grain and not static)
float clumps(vec2 p, float salt) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(grainAt(i, salt), grainAt(i + vec2(1.0, 0.0), salt), f.x),
             mix(grainAt(i + vec2(0.0, 1.0), salt), grainAt(i + vec2(1.0, 1.0), salt), f.x), f.y);
}
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, 0.86 + 0.2 * smoothstep(0.0, 0.45, l));
  c += uLift * (1.0 - l) * (1.0 - l);
  c *= mix(vec3(1.0), uGain, smoothstep(0.2, 0.95, l));
  vec2 p = uv * resolution / 1.7;
  vec3 n = vec3(clumps(p, uSeed), clumps(p + 31.7, uSeed + 3.1), clumps(p + 67.3, uSeed + 7.7)) - 0.5;
  n = mix(vec3(dot(n, vec3(0.333))), n, 0.45) + (grainAt(uv * resolution, uSeed + 1.3) - 0.5) * 0.35;
  float body = sqrt(clamp(l, 0.0, 1.0));
  c += n * uGrain * (0.25 + 1.1 * body) * (1.0 - 0.75 * l);
  outputColor = vec4(max(c, 0.0), inputColor.a);
}
`;

export class PrintEffect extends Effect {
  constructor() {
    super('PrintEffect', printFragment, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>([
        ['uLift', new THREE.Uniform(new THREE.Vector3(0.0012, 0.0026, 0.0034))],
        ['uGain', new THREE.Uniform(new THREE.Vector3(1.035, 1.0, 0.94))],
        ['uGrain', new THREE.Uniform(0.045)],
        ['uSeed', new THREE.Uniform(0)],
      ]),
    });
  }

  /** How heavy the grain is: 0 none, about 0.045 as shot. */
  get grain(): number {
    return this.uniforms.get('uGrain')!.value as number;
  }
  set grain(amount: number) {
    this.uniforms.get('uGrain')!.value = amount;
  }

  override update(_renderer: THREE.WebGLRenderer, _input: THREE.WebGLRenderTarget, deltaTime = 0): void {
    // a new frame of film, a new arrangement of grain (24 of them a second, as film has)
    this.since += deltaTime;
    if (this.since >= 1 / 24) {
      this.since %= 1 / 24;
      this.uniforms.get('uSeed')!.value = (this.uniforms.get('uSeed')!.value + 0.6180339) % 16;
    }
  }
  private since = 0;
}
