import * as THREE from 'three';

const vertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const fragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uDensity;
uniform float uSpeed;
uniform float uScale;
uniform float uShafts;
uniform float uAspect;
uniform float uOffset;
uniform vec2 uLightPos;
uniform vec3 uColLit;
uniform vec3 uColShade;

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

  vec2 lp = (vUv - uLightPos) * vec2(uAspect, 1.0);
  float ld = length(lp);
  float lit = exp(-ld * 1.5);
  float ang = atan(lp.y, lp.x);
  float rays = 0.5 + 0.5 * sin(ang * 44.0 + 2.0 * sin(ang * 7.0));
  rays = rays * rays * (0.6 + 0.4 * noise(vec2(ang * 9.0, t * 0.4)));
  float shafts = rays * exp(-ld * 0.9) * uShafts;

  vec3 col = mix(uColShade, uColLit, clamp(lit * 1.3 + shafts, 0.0, 1.0));
  col *= 0.4 + 2.2 * lit + 1.4 * shafts;
  float alpha = d * uDensity * (0.22 + 0.9 * lit + 0.6 * shafts);
  alpha += shafts * uDensity * 0.10;
  alpha *= smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x)
         * smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`;

const blitFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tMap;
uniform vec2 uShift;
void main() { gl_FragColor = texture2D(tMap, vUv + uShift); }
`;
const quadVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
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

/**
 * One drifting sheet of smoke. The expensive noise runs in a small off-screen
 * texture; the sheet in the scene only samples it, which keeps full-resolution
 * frames cheap.
 */
export class SmokeLayer {
  readonly mesh: THREE.Mesh;
  readonly uniforms: Record<string, THREE.IUniform>;
  private readonly target: THREE.WebGLRenderTarget;
  private readonly simScene = new THREE.Scene();
  private readonly simCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly shift: THREE.Vector2;
  private simulatedAt = 0;

  constructor(o: SmokeOptions) {
    const aspect = o.width / o.height;
    const resY = o.resolution ?? 288;
    this.target = new THREE.WebGLRenderTarget(Math.round(resY * aspect), resY, {
      type: THREE.HalfFloatType, depthBuffer: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    });
    const sim = new THREE.ShaderMaterial({
      vertexShader: quadVertex,
      fragmentShader: fragment,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uDensity: { value: o.density },
        uSpeed: { value: 1 },
        uScale: { value: o.scale },
        uShafts: { value: o.shafts },
        uAspect: { value: aspect },
        uOffset: { value: o.offset },
        uLightPos: { value: new THREE.Vector2(...o.lightPos) },
        uColLit: { value: new THREE.Color(1.0, 0.9, 0.74) },
        uColShade: { value: new THREE.Color(0.07, 0.12, 0.14) },
      },
    });
    this.uniforms = sim.uniforms;
    this.simScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), sim));

    const mat = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: blitFragment,
      transparent: true,
      depthWrite: false,
      uniforms: { tMap: { value: this.target.texture }, uShift: { value: new THREE.Vector2() } },
    });
    this.shift = mat.uniforms.uShift.value as THREE.Vector2;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(o.width, o.height), mat);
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
   * Call every frame. Between simulations the sheet keeps drifting at the
   * smoke's own speed, so the motion stays smooth while the costly swirling
   * is only recomputed every few frames.
   */
  present(time: number): void {
    const since = (time - this.simulatedAt) * (this.uniforms.uSpeed.value as number);
    const aspect = this.uniforms.uAspect.value as number;
    const scale = this.uniforms.uScale.value as number;
    this.shift.set((since * 0.3) / (aspect * scale), (-since * 0.05) / scale);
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
  vec4 t = texture2D(tMap, vUv * 0.45 + vec2(0.2 + uDrift * 0.05, 0.3 - uDrift * 0.12));
  float body = exp(-dot(c * vec2(1.25, 1.0), c * vec2(1.25, 1.0)) * 2.0);
  float alpha = clamp((t.a * 3.0 + 0.3) * body * uAmount, 0.0, 0.85);
  gl_FragColor = vec4(t.rgb * 1.25 + 0.06, alpha);
}
`;

/** A breath of cigarette smoke rising from the subject's side of the table. */
export class SmokePuff {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private age = 99;

  constructor(source: SmokeLayer, private readonly origin: [number, number, number]) {
    const texture = (source.mesh.material as THREE.ShaderMaterial).uniforms.tMap.value as THREE.Texture;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 4.5), new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: puffFragment,
      transparent: true,
      depthWrite: false,
      uniforms: { tMap: { value: texture }, uAmount: { value: 0 }, uDrift: { value: 0 } },
    }));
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
    const life = 9;
    if (this.age > life) {
      this.mesh.visible = false;
      return;
    }
    const u = this.age / life;
    const m = this.mesh;
    m.position.set(this.origin[0] - 0.9 * u, this.origin[1] + 2.6 * u, this.origin[2]);
    m.scale.setScalar(0.55 + 1.3 * u);
    m.material.uniforms.uAmount.value = Math.min(1, this.age / 0.6) * (1 - u) * (1 - u) * 0.9;
    m.material.uniforms.uDrift.value = this.age;
  }
}
