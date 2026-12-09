import * as THREE from 'three';
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';
import { Smoother, Stage, fullscreenVertex } from './screen';

// Shade where things meet.
//
// The room's stray light comes from everywhere, and so it gets less far into a
// corner than on to an open face: where a bezel meets a panel, under a key,
// between the slats of a grille, at the foot of the machine, it is darker. That
// darkening is most of what tells the eye that a thing is solid and sits on
// what it sits on. It is worked out from the picture's depth alone: for each
// point, how much of the space in front of it is taken up by its neighbours.
// Half size, smoothed without crossing edges, and kept off whatever is giving
// out light of its own.

const shadeFragment = /* glsl */ `
#include <common>
uniform highp sampler2D tDepth;
uniform mat4 uProjection;
uniform mat4 uProjectionInverse;
uniform vec2 uTexel;
uniform float uRadius;     // how far round a point is looked at, in the room's units
uniform float uFrame;
varying vec2 vUv;

vec3 placeAt(vec2 uv) {
  vec4 at = uProjectionInverse * vec4(uv * 2.0 - 1.0, texture2D(tDepth, uv).r * 2.0 - 1.0, 1.0);
  return at.xyz / at.w;
}
float turn(vec2 p) {
  return fract(52.9829189 * fract(dot(p + 5.588238 * uFrame, vec2(0.06711056, 0.00583715))));
}
void main() {
  if (texture2D(tDepth, vUv).r >= 0.99995) { gl_FragColor = vec4(1.0); return; }
  vec3 p = placeAt(vUv);
  // Which way the surface faces, from its neighbours: on each axis, whichever side is on the same surface.
  vec3 right = placeAt(vUv + vec2(uTexel.x, 0.0)), left = placeAt(vUv - vec2(uTexel.x, 0.0));
  vec3 up = placeAt(vUv + vec2(0.0, uTexel.y)), down = placeAt(vUv - vec2(0.0, uTexel.y));
  vec3 dx = abs(right.z - p.z) < abs(p.z - left.z) ? right - p : p - left;
  vec3 dy = abs(up.z - p.z) < abs(p.z - down.z) ? up - p : p - down;
  vec3 n = normalize(cross(dx, dy));
  if (n.z < 0.0) n = -n;

  // the stretch of picture that radius covers at this distance
  float span = uRadius * uProjection[1][1] * 0.5 / max(-p.z, 0.1);
  vec2 shape = vec2(uProjection[0][0] / uProjection[1][1], 1.0);
  float start = 6.2831853 * turn(gl_FragCoord.xy);
  float shut = 0.0;
  for (int i = 0; i < AO_TAPS; i++) {
    float k = (float(i) + 0.5) / float(AO_TAPS);
    float a = start + k * 15.08;                                // a spiral out from the point
    vec3 q = placeAt(vUv + vec2(cos(a), sin(a)) * span * sqrt(k) * shape);
    vec3 v = q - p;
    float d2 = dot(v, v);
    // a neighbour counts for how far it stands into the half of space the surface faces, and not at all if it is out of reach
    shut += max(0.0, dot(v, n) / sqrt(d2 + 1e-5) - 0.12) * max(0.0, 1.0 - d2 / (uRadius * uRadius));
  }
  gl_FragColor = vec4(vec3(clamp(1.0 - 2.4 * shut / float(AO_TAPS), 0.0, 1.0)), 1.0);
}
`;

export const shadedFragment = /* glsl */ `
uniform sampler2D tShade;
uniform float uStrength;
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  float open = texture2D(tShade, uv).r;
  // One point of the picture that is not a number at all (a shader somewhere having divided
  // nothing by nothing) would be spread by the lens and the bloom until it had blacked the
  // whole picture out. It is stopped here, at the first pass, as a black point and no more.
  vec3 seen = inputColor.rgb;
  if (any(isnan(seen)) || any(isinf(seen))) seen = vec3(0.0);
  seen = max(seen, 0.0);
  // (what gives out light of its own is not shaded by its surroundings)
  float lit = smoothstep(0.6, 2.2, max(seen.r, max(seen.g, seen.b)));
  float shade = mix(1.0, open, uStrength * (1.0 - lit));
  // shade is not grey: a corner is a shade warmer as well as darker, its light having come off what is round it
  outputColor = vec4(seen * mix(vec3(shade), vec3(shade * shade, shade * shade * 0.98, shade * shade * 0.96), 0.35), inputColor.a);
}
`;

export class OcclusionEffect extends Effect {
  private readonly targets: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly shade: THREE.ShaderMaterial;
  private readonly stage = new Stage();
  private readonly smoother = new Smoother();
  private frame = 0;

  /** radius: how far round each point is looked at, in the room's units. taps: how many neighbours are tried. */
  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    radius = 0.45,
    taps = 10,
  ) {
    super('OcclusionEffect', shadedFragment, {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, THREE.Uniform>([
        ['tShade', new THREE.Uniform(null)],
        ['uStrength', new THREE.Uniform(0.85)],
      ]),
    });
    const options = { type: THREE.UnsignedByteType, depthBuffer: false };
    this.targets = [new THREE.WebGLRenderTarget(1, 1, options), new THREE.WebGLRenderTarget(1, 1, options)];
    this.shade = new THREE.ShaderMaterial({
      vertexShader: fullscreenVertex,
      fragmentShader: shadeFragment,
      defines: { AO_TAPS: taps },
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDepth: { value: null },
        uProjection: { value: new THREE.Matrix4() },
        uProjectionInverse: { value: new THREE.Matrix4() },
        uTexel: { value: new THREE.Vector2() },
        uRadius: { value: radius },
        uFrame: { value: 0 },
      },
    });
    this.uniforms.get('tShade')!.value = this.targets[0].texture;
  }

  /** How dark the corners go: 0 not at all .. 1 fully. */
  get strength(): number {
    return this.uniforms.get('uStrength')!.value as number;
  }
  set strength(value: number) {
    this.uniforms.get('uStrength')!.value = value;
  }

  override setDepthTexture(depthTexture: THREE.Texture): void {
    this.shade.uniforms.tDepth.value = depthTexture;
    this.smoother.depth = depthTexture;
  }

  override setSize(width: number, height: number): void {
    const w = Math.max(1, Math.ceil(width / 2)),
      h = Math.max(1, Math.ceil(height / 2));
    for (const target of this.targets) target.setSize(w, h);
    (this.shade.uniforms.uTexel.value as THREE.Vector2).set(1 / Math.max(1, width), 1 / Math.max(1, height));
  }

  override update(renderer: THREE.WebGLRenderer): void {
    const u = this.shade.uniforms;
    if (!u.tDepth.value) return;
    const previous = renderer.getRenderTarget();
    (u.uProjection.value as THREE.Matrix4).copy(this.camera.projectionMatrix);
    (u.uProjectionInverse.value as THREE.Matrix4).copy(this.camera.projectionMatrixInverse);
    u.uFrame.value = this.frame = (this.frame + 1) % 64;
    const [a, b] = this.targets;
    this.stage.draw(renderer, this.shade, a);
    this.smoother.run(renderer, this.stage, this.camera, a, b, 1.5);
    renderer.setRenderTarget(previous);
  }
}
