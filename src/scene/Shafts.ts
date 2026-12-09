import * as THREE from 'three';
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';

// Light in the air.
//
// The room is full of smoke, and smoke shows light: where the window's light
// comes through the blind it hangs in the air as slabs, one to each gap between
// the slats, and anything that stands in the light cuts its own shape out of
// them. None of that is painted. For every pixel the line of sight is walked
// from the lens to whatever it ends on, and at each step the question is asked
// that is asked of any surface in the room: can this point see the light? The
// answer is read from the same shadow map the surfaces use (which has the wall,
// the blind's slats, the machine and everything else in it), so the shafts are
// where the light is, exactly, and move when it moves.
//
// The haze also dims what is seen through it and lifts the far wall toward its
// own colour: the further off, the more air there is in the way.
//
// It is worked out at half size, smoothed without letting it spill across
// edges, and laid over the picture before the lens gets it.

const fullscreenVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const marchFragment = /* glsl */ `
#include <common>
#include <packing>
uniform highp sampler2D tDepth;
uniform sampler2D tShadow;
uniform sampler2D tNoise;
uniform mat4 uInvViewProj;
uniform mat4 uShadowMatrix;
uniform vec3 uCamPos;
uniform vec3 uToLight;
uniform vec3 uLight;      // the window's light, as the haze takes it
uniform vec3 uAmbient;    // the room's own glow, which the haze scatters too
uniform float uHaze;      // how thick the air is: how much of the light is scattered for each unit travelled
uniform float uTime;
uniform float uFrame;
uniform float uWall;      // how far back the room goes (z)
uniform vec4 uPrism;      // the window as the light sees it: its least and greatest across and up, in the shadow map
varying vec2 vUv;

// one number per pixel, different every frame: where along its first step each walk starts
float jitter(vec2 p) {
  return fract(52.9829189 * fract(dot(p + 5.588238 * uFrame, vec2(0.06711056, 0.00583715))));
}

// Smoke is not even: it hangs in sheets and drifts.
float thickness(vec3 p) {
  vec2 n = texture2D(tNoise, p.xz * 0.034 + vec2(uTime * 0.0045, p.y * 0.061 - uTime * 0.0021)).rg;
  return 0.42 + 2.3 * n.r * n.g + 0.5 * n.g;
}

void main() {
  float depth = texture2D(tDepth, vUv).r;
  vec4 far = uInvViewProj * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec3 toEnd = far.xyz / far.w - uCamPos;
  float reach = length(toEnd);
  vec3 dir = toEnd / reach;
  // the haze is in the room, not out of the window
  if (dir.z < 0.0) reach = min(reach, (uWall - uCamPos.z) / dir.z);
  reach = min(reach, 42.0);

  // Smoke throws most of the light it scatters onward, nearly the way it was going: a shaft is
  // far brighter looked into than looked along.
  float g = 0.6;
  float toward = dot(dir, -uToLight);
  float phase = 0.12 + (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * toward, 1.5) * 0.25;

  // The air between the lens and what it sees dims it, and adds the room's own glow, whether
  // or not the window's light is in it.
  float through = exp(-uHaze * reach);
  vec3 scattered = uAmbient * (1.0 - through);

  // The window's light is only in one part of the room: the prism the window throws, along the
  // way the light travels. Seen from the light that prism is a plain rectangle, and a line of
  // sight is a straight line across it: so where the line enters and leaves the light is found
  // at once, and every step is spent inside it, where the slats' shadows have to be resolved.
  vec3 s0 = (uShadowMatrix * vec4(uCamPos, 1.0)).xyz;
  vec3 ds = (uShadowMatrix * vec4(dir, 0.0)).xyz;
  vec2 run = sign(ds.xy) * max(abs(ds.xy), vec2(1e-6));
  vec2 one = (uPrism.xy - s0.xy) / run, other = (uPrism.zw - s0.xy) / run;
  vec2 first = min(one, other), last = max(one, other);
  float enters = max(max(first.x, first.y), 0.0);
  float leaves = min(min(last.x, last.y), reach);
  if (leaves > enters) {
    float stride = (leaves - enters) / float(SHAFT_STEPS);
    float t = enters + stride * jitter(gl_FragCoord.xy);
    vec3 lightInAir = vec3(0.0);
    for (int i = 0; i < SHAFT_STEPS; i++) {
      vec3 s = s0 + ds * t;
      if (s.z < 1.0 && s.z - 0.0015 < unpackRGBAToDepth(texture2D(tShadow, s.xy)))
        lightInAir += exp(-uHaze * t) * thickness(uCamPos + dir * t);
      t += stride;
    }
    scattered += uLight * phase * lightInAir * uHaze * stride;
  }
  gl_FragColor = vec4(scattered, through);
}
`;

// Smoothing: along one direction at a time, and never across an edge (a point is only
// averaged with points at much the same distance from the lens).
const smoothFragment = /* glsl */ `
#include <common>
#include <packing>
uniform sampler2D tInput;
uniform highp sampler2D tDepth;
uniform vec2 uStep;
uniform float uNear;
uniform float uFar;
varying vec2 vUv;
float distanceAt(vec2 uv) {
  return -perspectiveDepthToViewZ(texture2D(tDepth, uv).r, uNear, uFar);
}
void main() {
  float here = distanceAt(vUv);
  vec4 sum = vec4(0.0);
  float weight = 0.0;
  for (int i = -2; i <= 2; i++) {
    vec2 at = vUv + uStep * float(i);
    float w = exp(-float(i * i) / 2.5) * max(0.0, 1.0 - abs(distanceAt(at) - here) / (0.06 * here + 0.25));
    sum += texture2D(tInput, at) * w;
    weight += w;
  }
  gl_FragColor = weight > 0.0 ? sum / weight : texture2D(tInput, vUv);
}
`;

const laidOverFragment = /* glsl */ `
uniform sampler2D tShafts;
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  vec4 air = texture2D(tShafts, uv);
  // what is seen through the haze is dimmed by it, and the haze's own light is added
  outputColor = vec4(inputColor.rgb * air.a + air.rgb, inputColor.a);
}
`;

/** A small tiling picture of drifting unevenness, two different patterns in red and green. */
function makeHazeNoise(size = 128): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const lattice = (seed: number, n: number) => {
    const v = new Float32Array(n * n);
    let s = seed;
    for (let i = 0; i < v.length; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      v[i] = s / 4294967296;
    }
    return v;
  };
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const layer = (grid: Float32Array, n: number, x: number, y: number) => {
    const fx = x * n,
      fy = y * n;
    const x0 = Math.floor(fx) % n,
      y0 = Math.floor(fy) % n;
    const x1 = (x0 + 1) % n,
      y1 = (y0 + 1) % n;
    const tx = smooth(fx - Math.floor(fx)),
      ty = smooth(fy - Math.floor(fy));
    const a = grid[y0 * n + x0] + (grid[y0 * n + x1] - grid[y0 * n + x0]) * tx;
    const b = grid[y1 * n + x0] + (grid[y1 * n + x1] - grid[y1 * n + x0]) * tx;
    return a + (b - a) * ty;
  };
  for (let channel = 0; channel < 2; channel++) {
    const octaves = [4, 8, 16, 32].map((n, i) => ({ n, grid: lattice(91 + 37 * channel + i, n), weight: 0.5 ** i }));
    const total = octaves.reduce((sum, o) => sum + o.weight, 0);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        let v = 0;
        for (const o of octaves) v += o.weight * layer(o.grid, o.n, x / size, y / size);
        data[(y * size + x) * 4 + channel] = Math.round(255 * Math.min(1, Math.max(0, (v / total - 0.25) * 2)));
      }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export class ShaftsEffect extends Effect {
  /** How thick the air is (the share of light scattered for each unit of the room it crosses). */
  haze = 0.016;
  /** How strongly the window's light shows in it, beside what it does to a surface. */
  strength = 1.1;
  /** The room's own glow, as the haze scatters it: the colour the far wall is lifted toward. */
  readonly ambient = new THREE.Color(0.02, 0.035, 0.04);

  private readonly targets: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly march: THREE.ShaderMaterial;
  private readonly smooth: THREE.ShaderMaterial;
  private readonly quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly stage = new THREE.Scene();
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly toLight = new THREE.Vector3();
  private readonly seen = new THREE.Vector3();
  private frame = 0;
  private clock = 0;

  /**
   * camera: what the room is seen through. light: the window's light, whose shadow map says
   * where it reaches. wall: how far back the room goes. opening: the corners of the window the
   * light comes in by. steps: how many points of each line of sight are tried.
   */
  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly light: THREE.DirectionalLight,
    wall: number,
    private readonly opening: readonly THREE.Vector3[],
    steps = 36,
  ) {
    super('ShaftsEffect', laidOverFragment, {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, THREE.Uniform>([['tShafts', new THREE.Uniform(null)]]),
    });
    const options = { type: THREE.HalfFloatType, depthBuffer: false };
    this.targets = [new THREE.WebGLRenderTarget(1, 1, options), new THREE.WebGLRenderTarget(1, 1, options)];
    this.march = new THREE.ShaderMaterial({
      vertexShader: fullscreenVertex,
      fragmentShader: marchFragment,
      defines: { SHAFT_STEPS: steps },
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDepth: { value: null },
        tShadow: { value: null },
        tNoise: { value: makeHazeNoise() },
        uInvViewProj: { value: new THREE.Matrix4() },
        uShadowMatrix: { value: new THREE.Matrix4() },
        uCamPos: { value: new THREE.Vector3() },
        uToLight: { value: new THREE.Vector3(0, 0, -1) },
        uLight: { value: new THREE.Vector3() },
        uAmbient: { value: new THREE.Vector3() },
        uHaze: { value: 0 },
        uTime: { value: 0 },
        uFrame: { value: 0 },
        uWall: { value: wall },
        uPrism: { value: new THREE.Vector4(0, 0, 1, 1) },
      },
    });
    this.smooth = new THREE.ShaderMaterial({
      vertexShader: fullscreenVertex,
      fragmentShader: smoothFragment,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tInput: { value: null },
        tDepth: { value: null },
        uStep: { value: new THREE.Vector2() },
        uNear: { value: camera.near },
        uFar: { value: camera.far },
      },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.march);
    this.quad.frustumCulled = false;
    this.stage.add(this.quad);
    this.uniforms.get('tShafts')!.value = this.targets[0].texture;
  }

  override setDepthTexture(depthTexture: THREE.Texture): void {
    this.march.uniforms.tDepth.value = depthTexture;
    this.smooth.uniforms.tDepth.value = depthTexture;
  }

  override setSize(width: number, height: number): void {
    const w = Math.max(1, Math.ceil(width / 2)),
      h = Math.max(1, Math.ceil(height / 2));
    for (const target of this.targets) target.setSize(w, h);
  }

  override update(renderer: THREE.WebGLRenderer, _input: THREE.WebGLRenderTarget, deltaTime = 0): void {
    const shadow = this.light.shadow.map;
    const [a, b] = this.targets;
    const previous = renderer.getRenderTarget();
    const u = this.march.uniforms;
    if (!shadow || !u.tDepth.value) {
      // (nothing to go by yet: clear air)
      renderer.setRenderTarget(a);
      renderer.setClearColor(0x000000, 1);
      renderer.clear();
      renderer.setRenderTarget(previous);
      return;
    }
    const camera = this.camera;
    this.clock += deltaTime;
    (u.uInvViewProj.value as THREE.Matrix4).multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    (u.uShadowMatrix.value as THREE.Matrix4).copy(this.light.shadow.matrix);
    (u.uCamPos.value as THREE.Vector3).setFromMatrixPosition(camera.matrixWorld);
    this.toLight.copy(this.light.position).sub(this.light.target.position).normalize();
    (u.uToLight.value as THREE.Vector3).copy(this.toLight);
    const k = this.light.intensity * this.strength;
    (u.uLight.value as THREE.Vector3).set(this.light.color.r * k, this.light.color.g * k, this.light.color.b * k);
    (u.uAmbient.value as THREE.Vector3).set(this.ambient.r, this.ambient.g, this.ambient.b);
    u.tShadow.value = shadow.texture;
    // the window, as the light sees it
    const prism = u.uPrism.value as THREE.Vector4;
    prism.set(Infinity, Infinity, -Infinity, -Infinity);
    for (const corner of this.opening) {
      this.seen.copy(corner).applyMatrix4(this.light.shadow.matrix);
      prism.set(
        Math.min(prism.x, this.seen.x),
        Math.min(prism.y, this.seen.y),
        Math.max(prism.z, this.seen.x),
        Math.max(prism.w, this.seen.y),
      );
    }
    u.uHaze.value = this.haze;
    u.uTime.value = this.clock;
    u.uFrame.value = this.frame = (this.frame + 1) % 64;

    this.quad.material = this.march;
    renderer.setRenderTarget(a);
    renderer.render(this.stage, this.flat);
    const s = this.smooth.uniforms;
    s.uNear.value = camera.near;
    s.uFar.value = camera.far;
    this.quad.material = this.smooth;
    s.tInput.value = a.texture;
    (s.uStep.value as THREE.Vector2).set(1 / a.width, 0);
    renderer.setRenderTarget(b);
    renderer.render(this.stage, this.flat);
    s.tInput.value = b.texture;
    (s.uStep.value as THREE.Vector2).set(0, 1 / a.height);
    renderer.setRenderTarget(a);
    renderer.render(this.stage, this.flat);
    renderer.setRenderTarget(previous);
  }
}
