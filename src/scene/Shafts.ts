import * as THREE from 'three';
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';
import { BREATH_BOX, type BreathFluid, breathLookup } from './Breath';
import { Smoother, Stage, fullscreenVertex } from './screen';
import { THREAD_BOX, type ThreadFluid, threadLookup } from './Thread';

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
// A breath of cigarette smoke, if one is in the air: a block of the room worked out as a fluid
// (Breath.ts). r how much smoke is in each cell of it, g how much of the window's light gets to
// that cell through the rest of the smoke.
uniform highp sampler2D tBreath;
uniform float uBreathOn;
uniform vec3 uBreathMin;
uniform vec3 uBreathSize;
uniform vec3 uBreathGlow;   // the room's own light in the smoke, from every side
uniform vec3 uPolice;       // a police flyer's lamps, as they are in the room just now (nothing, when there is none)
uniform vec3 uPoliceAt;     // and where they are, outside
// How much of that light the smoke at a place throws toward the lens: some of it whichever way it
// is seen from, and a good deal more when the lens is looking toward the lamps through it, as
// smoke does with any light.
vec3 policeIn(vec3 p, vec3 dir) {
  float toward = max(dot(dir, normalize(uPoliceAt - p)), 0.0);
  return uPolice * (0.35 + 1.3 * toward * toward * toward);
}
uniform float uBreathThick; // how much of what is behind it a unit's length of full smoke hides
// The thread of smoke from the cigarette in the ashtray: a block of its own, finely cut (Thread.ts).
uniform highp sampler2D tThread;
uniform float uThreadOn;
uniform vec3 uThreadMin;
uniform vec3 uThreadSize;
uniform float uThreadThick;
varying vec2 vUv;
${breathLookup}
${threadLookup}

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
  // ---------- a breath of smoke ----------
  // The same walk, through the block the breath is in, as far as whatever the line of sight ends on
  // (so the machine hides what is behind it, and nothing is cut off at an edge). Smoke is thick:
  // each step hides some of what is behind it, and shows instead the light that is in it there. The
  // window's light, where the blind lets it fall and as much as comes through the smoke on its way,
  // thrown mostly forward; and the room's own light, which is in it everywhere.
  if (uBreathOn > 0.5) {
    vec3 safe = sign(dir) * max(abs(dir), vec3(1e-5));
    vec3 one = (uBreathMin - uCamPos) / safe, other = (uBreathMin + uBreathSize - uCamPos) / safe;
    vec3 first = min(one, other), last = max(one, other);
    float from = max(max(first.x, first.y), max(first.z, 0.0));
    float to = min(min(last.x, last.y), min(last.z, reach));
    if (to > from) {
      float stride = (to - from) / float(BREATH_STEPS);
      float t = from + stride * jitter(gl_FragCoord.xy + 17.0);
      float shows = 1.0;
      vec3 lit = vec3(0.0);
      for (int i = 0; i < BREATH_STEPS; i++) {
        vec3 p = uCamPos + dir * t;
        vec4 smoke = breathAt(tBreath, (p - uBreathMin) / uBreathSize * GRID);
        // (smoke has an edge: the thinnest of it, which the sum spreads everywhere, is not seen at all)
        // (and it is not as even as the sum's cells make it: it is in folds and threads finer than they are)
        // Its grain is its own: looked up by the marks the smoke was given at the mouth, which have
        // travelled with it, so the threads go where the smoke goes and are drawn out as it is. Threads,
        // not clouds: the crests of the pattern, with nearly clear air between.
        // (Smoke leaves the mouth in layers, and the air draws each layer out into a sheet and folds
        // it: a sheet seen edge on is a bright thread, and seen flat is a veil. So the grain is layers
        // across the mouth, a few of them, each uneven along its length.)
        vec2 uneven = texture2D(tNoise, smoke.ba * vec2(0.31, 0.23) + vec2(0.011 * p.z, 0.017 * p.x)).rg;
        float layer = 1.0 - abs(2.0 * fract(smoke.a * 1.5 + 0.9 * uneven.r) - 1.0);
        float fine = smoke.r * (0.05 + 3.4 * layer * layer * layer * (0.35 + 1.3 * uneven.g));
        float thick = fine * smoothstep(0.003, 0.03, fine);
        if (thick > 0.002) {
          float hides = 1.0 - exp(-uBreathThick * thick * stride);
          vec3 s = (uShadowMatrix * vec4(p, 1.0)).xyz;
          bool inLight = s.x > uPrism.x && s.x < uPrism.z && s.y > uPrism.y && s.y < uPrism.w && s.z < 1.0
            && s.z - 0.0015 < unpackRGBAToDepth(texture2D(tShadow, s.xy));
          // (The room's light is in it everywhere, and most of that is the window's, come round by the
          // walls: so it too is thrown forward, and smoke between the lens and the window is the brightest.)
          vec3 here = uBreathGlow * (0.2 + 0.8 * smoke.g) * (0.55 + 1.5 * phase);
          if (inLight) here += uLight * (0.3 + 1.8 * phase) * smoke.g;
          // (and the police's lamps, red and then blue, when one of them is going by)
          here += policeIn(p, dir) * (0.3 + 0.7 * smoke.g);
          lit += shows * hides * here;
          shows *= 1.0 - hides;
          if (shows < 0.01) break;
        }
        t += stride;
      }
      scattered = scattered * shows + lit;
      through *= shows;
    }
  }
  // ---------- the thread from the ashtray ----------
  // (the same again, through its own small block, in steps as fine as it is)
  if (uThreadOn > 0.5) {
    vec3 safe = sign(dir) * max(abs(dir), vec3(1e-5));
    vec3 one = (uThreadMin - uCamPos) / safe, other = (uThreadMin + uThreadSize - uCamPos) / safe;
    vec3 first = min(one, other), last = max(one, other);
    float from = max(max(first.x, first.y), max(first.z, 0.0));
    float to = min(min(last.x, last.y), min(last.z, reach));
    if (to > from) {
      float stride = (to - from) / float(THREAD_STEPS);
      float t = from + stride * jitter(gl_FragCoord.xy + 31.0);
      float shows = 1.0;
      vec3 lit = vec3(0.0);
      // (whether the window's light gets to it is asked once, for the middle of the block on this line
      // of sight: the block is a hand's breadth through, and what shades one end of that shades the other)
      vec3 s = (uShadowMatrix * vec4(uCamPos + dir * 0.5 * (from + to), 1.0)).xyz;
      bool inLight = s.x > uPrism.x && s.x < uPrism.z && s.y > uPrism.y && s.y < uPrism.w && s.z < 1.0
        && s.z - 0.0015 < unpackRGBAToDepth(texture2D(tShadow, s.xy));
      for (int i = 0; i < THREAD_STEPS; i++) {
        vec3 p = uCamPos + dir * t;
        vec2 smoke = threadInLayer(tThread, (p - uThreadMin) / uThreadSize * THREAD_GRID).rg;
        // (only the last of it is let go: thin smoke is still smoke, and it is the thin of it that is a wisp)
        float fine = smoke.r * smoothstep(0.003, 0.04, smoke.r);
        if (fine > 0.004) {
          float hides = 1.0 - exp(-uThreadThick * fine * stride);
          vec3 here = uBreathGlow * (0.2 + 0.8 * smoke.g) * (0.55 + 1.5 * phase);
          if (inLight) here += uLight * (0.3 + 1.8 * phase) * smoke.g;
          here += policeIn(p, dir) * (0.3 + 0.7 * smoke.g);
          lit += shows * hides * here;
          shows *= 1.0 - hides;
          if (shows < 0.01) break;
        }
        t += stride;
      }
      scattered = scattered * shows + lit;
      through *= shows;
    }
  }
  gl_FragColor = vec4(scattered, through);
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
  /** The window's light at its ordinary strength: above this the shafts brighten less than the light does. */
  ordinary = 4.2;
  /** How strongly the window's light shows in it, beside what it does to a surface. */
  strength = 1.1;
  /** A breath of smoke in the air, if the room has one to show. */
  breath?: BreathFluid;
  /** The thread from a cigarette left burning, if there is one, and how much a unit's length of its smoke hides. */
  thread?: ThreadFluid;
  threadThick = 12;
  /** The room's own light as thick smoke shows it, and how much a unit's length of full smoke hides. */
  readonly breathGlow = new THREE.Color(1.55, 1.68, 1.86);
  breathThick = 6;
  /**
   * A police flyer's lamps as the smoke in the room has them just now (the breath, and the thread from
   * the ashtray): their light, and where they are. Nothing, when none is going by. Given by whoever
   * knows (main).
   */
  readonly police = new THREE.Color(0, 0, 0);
  readonly policeAt = new THREE.Vector3(0, 4, -30);
  /** The room's own glow, as the haze scatters it: the colour the far wall is lifted toward. */
  readonly ambient = new THREE.Color(0.02, 0.035, 0.04);

  private readonly targets: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly march: THREE.ShaderMaterial;
  private readonly stage = new Stage();
  private readonly smoother = new Smoother();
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
      defines: { SHAFT_STEPS: steps, BREATH_STEPS: 36, THREAD_STEPS: 22 },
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
        tBreath: { value: null },
        uBreathOn: { value: 0 },
        uBreathMin: { value: BREATH_BOX.min },
        uBreathSize: { value: BREATH_BOX.size },
        uBreathGlow: { value: new THREE.Vector3() },
        uPolice: { value: new THREE.Vector3() },
        uPoliceAt: { value: new THREE.Vector3(0, 4, -30) },
        uBreathThick: { value: 0 },
        tThread: { value: null },
        uThreadOn: { value: 0 },
        uThreadMin: { value: new THREE.Vector3() },
        uThreadSize: { value: THREAD_BOX.size },
        uThreadThick: { value: 0 },
      },
    });
    this.uniforms.get('tShafts')!.value = this.targets[0].texture;
  }

  override setDepthTexture(depthTexture: THREE.Texture): void {
    this.march.uniforms.tDepth.value = depthTexture;
    this.smoother.depth = depthTexture;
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
    // (a searchlight is many times the window's own light on a surface; in the air it reads as
    // beams, not as a white-out, because the eye and the film both give way to it)
    const k = this.strength * this.ordinary * Math.pow(this.light.intensity / this.ordinary, 0.3);
    (u.uLight.value as THREE.Vector3).set(this.light.color.r * k, this.light.color.g * k, this.light.color.b * k);
    (u.uAmbient.value as THREE.Vector3).set(this.ambient.r, this.ambient.g, this.ambient.b);
    (u.uPolice.value as THREE.Vector3).set(this.police.r, this.police.g, this.police.b);
    (u.uPoliceAt.value as THREE.Vector3).copy(this.policeAt);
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
    // the breath, if there is one in the air
    const breath = this.breath;
    u.uBreathOn.value = breath?.active ? 1 : 0;
    if (breath) {
      u.tBreath.value = breath.texture;
      breath.toLight.copy(this.toLight);
      const level = Math.pow(this.light.intensity / this.ordinary, 0.3);
      (u.uBreathGlow.value as THREE.Vector3)
        .set(this.breathGlow.r, this.breathGlow.g, this.breathGlow.b)
        .multiplyScalar(level);
      u.uBreathThick.value = this.breathThick;
    }
    const thread = this.thread;
    u.uThreadOn.value = thread?.on ? 1 : 0;
    if (thread) {
      u.tThread.value = thread.texture;
      (u.uThreadMin.value as THREE.Vector3).copy(thread.min);
      u.uThreadThick.value = this.threadThick;
    }
    u.uHaze.value = this.haze;
    u.uTime.value = this.clock;
    u.uFrame.value = this.frame = (this.frame + 1) % 64;

    this.stage.draw(renderer, this.march, a);
    this.smoother.run(renderer, this.stage, camera, a, b);
    renderer.setRenderTarget(previous);
  }
}
