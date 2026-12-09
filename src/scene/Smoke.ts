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

const puffFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tMap;
uniform float uAmount;
uniform float uDrift;
void main() {
  // borrow the swirling structure of an existing smoke sheet and shape it into a rising cloud
  vec2 c = vUv * 2.0 - 1.0;
  float d = texture2D(tMap, vUv * 0.45 + vec2(0.2 + uDrift * 0.05, 0.3 - uDrift * 0.12)).r;
  float body = exp(-dot(c * vec2(1.25, 1.0), c * vec2(1.25, 1.0)) * 2.0);
  float alpha = clamp((d * 1.5 + 0.25) * body * uAmount, 0.0, 0.85);
  gl_FragColor = vec4(vec3(0.80, 0.76, 0.68) * (0.55 + 0.6 * d), alpha);
}
`;

/**
 * A breath of cigarette smoke from the subject, who sits out of view to the right: it drifts
 * into the picture from that side, slowly, losing way as it comes, rising and thinning.
 */
/** How far the breath travels across the room before it is gone. */
export const PUFF_DRIFT = 4.4;

export class SmokePuff {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private age = 99;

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
    this.mesh.visible = true;
  }

  update(dt: number): void {
    if (!this.mesh.visible) return;
    this.age += dt;
    const life = 16;
    if (this.age > life) {
      this.mesh.visible = false;
      return;
    }
    const u = this.age / life;
    const m = this.mesh;
    // blown toward the machine, it covers most of its ground early and then hangs
    const come = 1 - (1 - u) * (1 - u);
    m.position.set(this.origin[0] - PUFF_DRIFT * come, this.origin[1] + 0.5 * u + 1.6 * u * u, this.origin[2]);
    m.scale.setScalar(0.6 + 1.5 * u);
    m.material.uniforms.uAmount.value = Math.min(1, this.age / 2.2) * (1 - u) * (1 - u) * 0.9;
    m.material.uniforms.uDrift.value = this.age;
  }
}
