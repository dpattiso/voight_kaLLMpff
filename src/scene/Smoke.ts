import * as THREE from 'three';

const sheetVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const quadVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const NOISE = /* glsl */ `
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 x) {
  vec2 i = floor(x), f = fract(x);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
`;

// The costly part: how thick the smoke is at each point. Computed small and
// only every few frames. It holds nothing but the smoke itself, so it can be
// slid along between computations without anything else moving with it.
const densityFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uSpeed;
uniform float uScale;
uniform float uAspect;
uniform float uOffset;
${NOISE}
// Layered noise. Fewer octaves where the result only steers other noise:
// fine detail there is invisible and costs the same as anywhere else.
float fbm(vec2 p, int octaves) {
  float a = 0.5, s = 0.0;
  mat2 m = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 6; i++) {
    if (i >= octaves) break;
    s += a * noise(p);
    p = m * p * 2.02 + 11.7;
    a *= 0.5;
  }
  return s;
}
void main() {
  float t = uTime * uSpeed;
  vec2 q = vUv * vec2(uAspect, 1.0) * uScale + uOffset;
  q.x += t * 0.30;
  q.y -= t * 0.05;
  // domain warping gives the curling, folding motion of smoke
  vec2 w = vec2(fbm(q * 0.8 + vec2(0.0, t * 0.10), 3), fbm(q * 0.8 + vec2(5.2, -t * 0.08), 3));
  vec2 w2 = vec2(fbm(q * 1.6 + 2.5 * w + vec2(1.7, t * 0.13), 3), fbm(q * 1.6 + 2.5 * w + vec2(8.3, 2.8), 3));
  float d = fbm(q + 2.2 * w2, 5);
  float wisps = fbm(q * 2.6 + 3.0 * w + vec2(t * 0.22, 0.0), 4);
  d = smoothstep(0.30, 0.86, d * 0.72 + wisps * 0.36);
  gl_FragColor = vec4(d, d, d, 1.0);
}
`;

// The cheap part, done for every pixel of the sheet every frame: light the
// smoke. The window glow and the shafts through the blinds are fixed in the
// room, so they are worked out here, at the sheet's own coordinates, and stay
// put while the smoke drifts through them.
const sheetFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tMap;
uniform vec2 uShift;
uniform float uNow;
uniform float uDensity;
uniform float uShafts;
uniform float uAspect;
uniform vec2 uLightPos;
uniform vec4 uOcclude;    // a craft at the window: x how much it blocks, y where across the window (-1..1), z how high, w how large
uniform vec3 uColLit;
uniform vec3 uColShade;
${NOISE}
void main() {
  float d = texture2D(tMap, vUv + uShift).r;
  vec2 lp = (vUv - uLightPos) * vec2(uAspect, 1.0);
  float ld = length(lp);
  float lit = exp(-ld * 1.5);
  float ang = atan(lp.y, lp.x);
  float rays = 0.5 + 0.5 * sin(ang * 44.0 + 2.0 * sin(ang * 7.0));
  rays = rays * rays * (0.6 + 0.4 * noise(vec2(ang * 9.0, uNow * 0.4)));
  float shafts = rays * exp(-ld * 0.9) * uShafts;
  // Each shaft leaves the window in its own direction. A speeder in front of
  // the window stands in the way of those that leave through the part it
  // covers: a wedge of shadow that swings across the smoke as it passes, and
  // nearly all of them at the moment it is dead centre.
  vec2 dir = lp / max(ld, 1e-4);
  vec2 craft = vec2(uOcclude.y, -0.06 + uOcclude.z);
  vec2 miss = (craft - dir * clamp(dot(craft, dir), 0.0, 1.0)) * vec2(1.0, 2.4);
  float blocked = uOcclude.x * smoothstep(0.66, 0.16, length(miss) / max(uOcclude.w, 0.3));
  shafts *= 1.0 - 0.94 * blocked;
  lit *= 1.0 - 0.30 * blocked;

  vec3 col = mix(uColShade, uColLit, clamp(lit * 1.3 + shafts, 0.0, 1.0));
  col *= 0.4 + 2.2 * lit + 1.4 * shafts;
  float alpha = d * uDensity * (0.22 + 0.9 * lit + 0.6 * shafts);
  alpha += shafts * uDensity * 0.10;
  alpha *= smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x)
         * smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`;

export interface SmokeOptions {
  width: number;
  height: number;
  position: [number, number, number];
  lightPos: [number, number];
  density: number;
  scale: number;
  shafts: number;
  offset: number;
  /** Texture height in pixels. Smoke is soft, so it is simulated small and stretched. */
  resolution?: number;
}

/** One drifting sheet of smoke, lit by the window. */
export class SmokeLayer {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  /** uDensity, uShafts and uSpeed may be changed at any time. */
  readonly uniforms: Record<string, THREE.IUniform>;
  /** How thick the smoke is, in the red channel. */
  readonly density: THREE.Texture;
  private readonly target: THREE.WebGLRenderTarget;
  private readonly simScene = new THREE.Scene();
  private readonly simCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly shift = new THREE.Vector2();
  private simulatedAt = 0;

  constructor(o: SmokeOptions) {
    const aspect = o.width / o.height;
    const resY = o.resolution ?? 256;
    this.target = new THREE.WebGLRenderTarget(Math.round(resY * aspect), resY, {
      depthBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.density = this.target.texture;
    // one set of values shared by the simulation and the sheet that shows it
    const u = (this.uniforms = {
      uTime: { value: 0 },
      uNow: { value: 0 },
      uSpeed: { value: 1 },
      uScale: { value: o.scale },
      uAspect: { value: aspect },
      uOffset: { value: o.offset },
      uDensity: { value: o.density },
      uShafts: { value: o.shafts },
      uOcclude: { value: new THREE.Vector4(0, 0, 0, 1) },
      uLightPos: { value: new THREE.Vector2(...o.lightPos) },
      uColLit: { value: new THREE.Color(1.0, 0.9, 0.74) },
      uColShade: { value: new THREE.Color(0.07, 0.12, 0.14) },
      tMap: { value: this.density },
      uShift: { value: this.shift },
    });
    this.simScene.add(
      new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.ShaderMaterial({
          vertexShader: quadVertex,
          fragmentShader: densityFragment,
          depthTest: false,
          depthWrite: false,
          uniforms: { uTime: u.uTime, uSpeed: u.uSpeed, uScale: u.uScale, uAspect: u.uAspect, uOffset: u.uOffset },
        }),
      ),
    );
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(o.width, o.height),
      new THREE.ShaderMaterial({
        vertexShader: sheetVertex,
        fragmentShader: sheetFragment,
        transparent: true,
        depthWrite: false,
        uniforms: {
          tMap: u.tMap,
          uShift: u.uShift,
          uNow: u.uNow,
          uDensity: u.uDensity,
          uShafts: u.uShafts,
          uOcclude: u.uOcclude,
          uAspect: u.uAspect,
          uLightPos: u.uLightPos,
          uColLit: u.uColLit,
          uColShade: u.uColShade,
        },
      }),
    );
    this.mesh.position.set(...o.position);
  }

  /** Recompute the smoke for this moment. Need not happen every frame: see present(). */
  render(renderer: THREE.WebGLRenderer, time: number): void {
    this.uniforms.uTime.value = time;
    this.simulatedAt = time;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.render(this.simScene, this.simCamera);
    renderer.setRenderTarget(prev);
  }

  /**
   * Call every frame. Between simulations the smoke keeps drifting at its own
   * speed, so the motion stays smooth while the costly swirling is recomputed
   * only every few frames. Only the smoke slides; its lighting does not.
   */
  present(time: number): void {
    const speed = this.uniforms.uSpeed.value as number;
    const since = (time - this.simulatedAt) * speed;
    const aspect = this.uniforms.uAspect.value as number;
    const scale = this.uniforms.uScale.value as number;
    this.shift.set((since * 0.3) / (aspect * scale), (-since * 0.05) / scale);
    this.uniforms.uNow.value = time * speed;
  }
}

/** How nearly the thick of a breath of smoke hides what is behind it: all but. */
export const PUFF_HIDES = 0.97;

const puffFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tMap;
uniform float uAmount;
uniform float uDrift;
const float PUFF_HIDES = ${PUFF_HIDES.toFixed(2)};
// The swirl of an existing smoke sheet, twice over at two sizes, the one sliding across the other:
// thick smoke has billows within its billows.
float swirl(vec2 at) {
  float broad = texture2D(tMap, at).r;
  float fine = texture2D(tMap, at * 1.9 + vec2(0.37 - uDrift * 0.03, 0.11 + uDrift * 0.07)).r;
  // (the sheet's own smoke may be any thickness: here it is only a pattern, brought to between 0 and 1)
  float both = broad * (0.55 + 0.9 * fine);
  return both / (both + 0.45);
}
void main() {
  // A breath of cigarette smoke, let out into a room with one hard light in it, is not a haze. It is
  // a solid-looking thing: white where the light is on it, nothing to be seen through the middle of
  // it, a ragged edge and not a faded one, and each billow dark on the side away from the light,
  // where it is in the shadow of the smoke in front of it.
  vec2 c = vUv * 2.0 - 1.0;
  vec2 at = vUv * 0.45 + vec2(0.2 + uDrift * 0.05, 0.3 - uDrift * 0.12);
  float d = swirl(at);
  // (a round cloud, gone altogether before the edge of its sheet)
  float body = smoothstep(1.0, 0.25, length(c * vec2(1.15, 1.0)));
  float thick = body * uAmount * (0.6 + 0.5 * d) + 0.4 * (d - 0.5) * body;
  float alpha = min(smoothstep(0.16, 0.6, thick), PUFF_HIDES);
  // (the window is up and to the left of it: is there more smoke that way than here?)
  float toward = swirl(at + vec2(-0.03, 0.026));
  float facing = clamp(0.62 + 2.4 * (d - toward), 0.12, 1.0);
  vec3 col = mix(vec3(0.60, 0.58, 0.58), vec3(1.9, 1.76, 1.48), facing) * (0.8 + 0.3 * d);
  // (and where it thins at the edge the light comes through it toward the lens, and it is brighter still)
  col += vec3(0.75, 0.68, 0.55) * alpha * (1.0 - alpha) * 2.2;
  gl_FragColor = vec4(col, alpha);
}
`;

/**
 * A breath of cigarette smoke from the subject, who sits out of view to the right: it drifts
 * into the picture from that side, slowly, losing way as it comes, rising and thinning.
 */
/** How far the breath travels across the room before it is gone. */
export const PUFF_DRIFT = 4.7;
/** How long it hangs in the air, in seconds, and how thick it is when it is let out. */
export const PUFF_LASTS = 20;
export const PUFF_THICK = 1.7;

export class SmokePuff {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private age = 99;
  private held?: number;

  constructor(
    source: SmokeLayer,
    private readonly origin: [number, number, number],
  ) {
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(4.5, 4.5),
      new THREE.ShaderMaterial({
        vertexShader: sheetVertex,
        fragmentShader: puffFragment,
        transparent: true,
        depthWrite: false,
        uniforms: { tMap: { value: source.density }, uAmount: { value: 0 }, uDrift: { value: 0 } },
      }),
    );
    this.mesh.position.set(...origin);
    this.mesh.visible = false;
  }

  emit(): void {
    this.age = 0;
    this.held = undefined;
    this.mesh.visible = true;
  }

  /** For building: a breath that hangs there at this age (seconds) and does not go. */
  hold(age: number): void {
    this.held = age;
    this.mesh.visible = true;
  }

  update(dt: number): void {
    if (!this.mesh.visible) return;
    this.age = this.held ?? this.age + dt;
    const life = PUFF_LASTS;
    if (this.age > life) {
      this.mesh.visible = false;
      return;
    }
    const u = this.age / life;
    const m = this.mesh;
    // blown toward the machine, it covers most of its ground early and then hangs
    // (the subject is out of the picture to the right: it has to come well in while it is still thick, to be seen at all)
    const come = 1 - Math.pow(1 - u, 4);
    m.position.set(this.origin[0] - PUFF_DRIFT * come, this.origin[1] + 0.5 * u + 1.6 * u * u, this.origin[2]);
    m.scale.setScalar(0.75 + 1.2 * u);
    // (it is thick within a second of leaving the mouth, stays so for a third of its life, and is a long time going)
    const going = THREE.MathUtils.smoothstep(u, 0.35, 1);
    m.material.uniforms.uAmount.value = Math.min(1, this.age / 0.9) * (1 - going) * PUFF_THICK;
    m.material.uniforms.uDrift.value = this.age;
  }
}
