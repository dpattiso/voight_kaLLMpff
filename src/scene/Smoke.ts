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
uniform vec3 uLightPos2;  // a second, fainter light on the sheet: where (xy), and how strong (z: 0 none)
uniform vec3 uColLit2;
// The fan of light from a slatted window: x how far behind the window its sheets would meet if they
// were carried back (in the sheet's own measure: the less, the wider they open); y how many sheets
// to a unit of their spread; z how far up and down they spread at most.
const vec3 SLAT_FAN = vec3(0.19, 47.0, 1.0);
// (and how much they open to either side: 0 not at all, level bars; 1 as the spokes of a wheel)
const float SLAT_OPENS = 0.22;
uniform vec4 uOcclude;    // a craft at the window: x how much it blocks, y where across the window (-1..1), z how high, w how large
uniform vec3 uColLit;
uniform vec3 uColShade;
${NOISE}
void main() {
  float d = texture2D(tMap, vUv + uShift).r;
  vec2 lp = (vUv - uLightPos) * vec2(uAspect, 1.0);
  float ld = length(lp);
  float lit = exp(-ld * 1.5);
  // The light comes in between the slats of a blind, and the slats lie level: so it comes in as
  // sheets, one to each gap, every one of them level from side to side and each leaving the window a
  // little steeper or shallower than the next. In the smoke that is not a star of rays about the
  // window. It is bars: level and close together at the window, and opening out like the leaves of
  // a fan the further to either side they are seen. (leaf: which sheet a place in the smoke is in.
  // Straight above the window and straight below it there are none: no gap sends its light there.)
  // (They open only a little: on a sheet of smoke hung square to the window they would not open at
  // all, and would be level bars from side to side. It is the depth of the smoke that fans them.)
  float leaf = lp.y / (SLAT_FAN.x + SLAT_OPENS * sqrt(lp.x * lp.x + 0.01));
  float bars = 0.5 + 0.5 * cos(leaf * SLAT_FAN.y + 1.3 * sin(leaf * 5.0));
  bars = bars * bars * (0.6 + 0.4 * noise(vec2(leaf * 14.0, uNow * 0.4)));
  // (they are the window's height where they leave it, and no sheet leaves steeper than its top and bottom gaps do)
  bars *= smoothstep(SLAT_FAN.z + 0.25, SLAT_FAN.z - 0.1, abs(leaf));
  float shafts = bars * exp(-ld * 0.9) * uShafts;
  // (They are the first window's, and are in the smoke before it and beside it: they do not go on across
  // the second window, where they were bars of light hung in the air with nothing to throw them.)
  float second = (uLightPos2.x - uLightPos.x) * uAspect;
  if (uLightPos2.z > 0.0) shafts *= smoothstep(second + 0.2, second + 0.5, lp.x);
  // And where the sheet of smoke is told of another light (the second window, which has the city
  // outside it and no lamp), the smoke before that is lit too: faintly, with no shafts in it, and
  // in that light's own colour.
  vec2 lp2 = (vUv - uLightPos2.xy) * vec2(uAspect, 1.0);
  float ld2 = length(lp2);
  // (and the smoke itself is there to be seen before that window as it is before the first: as wide a patch of it)
  float lit2 = uLightPos2.z * exp(-ld2 * ld2 * 3.2);
  // (That window has no blind, and what comes in at it is the city's glow, not a lamp's beam: so its
  // light in the smoke is a few broad soft rays about it, a small part of the first window's, and no bars.)
  float ang2 = atan(lp2.y, lp2.x);
  float rays2 = 0.5 + 0.5 * sin(ang2 * 7.0 + 1.6 * sin(ang2 * 3.0) + 0.6 * noise(vec2(ang2 * 2.0, uNow * 0.15)));
  lit2 += uLightPos2.z * 0.2 * rays2 * rays2 * exp(-ld2 * 3.2);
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
  col += uColLit2 * lit2;
  float alpha = d * uDensity * (0.22 + 0.9 * lit + 0.6 * shafts + 0.5 * lit2);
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
  /** A second, fainter light on the sheet (another window): where on it (0..1 across and up), how strong, and its colour. */
  light2?: { at: [number, number]; strength: number; color: [number, number, number] };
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
      uLightPos2: { value: new THREE.Vector3(o.light2?.at[0] ?? 0, o.light2?.at[1] ?? 0, o.light2?.strength ?? 0) },
      uColLit2: { value: new THREE.Color(...(o.light2?.color ?? [0, 0, 0])) },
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
          uLightPos2: u.uLightPos2,
          uColLit2: u.uColLit2,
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

// ---------- a breath of smoke ----------
// Smoke let out of a mouth is not a round haze. It is a ragged, folded thing: a few dense hearts,
// drawn out into tongues and threads, with clear air in the notches between them; and no two
// breaths are alike. Its shapes are worked out once, before anything is drawn (four of them, kept
// side by side in one picture), and a breath is then made of a dozen pieces, each one of those
// shapes, let go one after another along the way the subject blows and left to slow, spread, rise
// and thin on their own. The pieces overlap, turn a little and are pulled about by the air, so
// that what is seen is one plume that changes as it goes, and not a shape sliding across the room.

/** How many shapes there are to make a breath of, and how big each is drawn (pixels across). */
export const SMOKE_SHAPES = 4;
export const SMOKE_SHAPE_SIZE = 256;

/** Smooth noise that is the same every time for the same seed. */
function lattice(seed: number): (x: number, y: number) => number {
  const at = (ix: number, iy: number) => {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  return (x, y) => {
    const ix = Math.floor(x),
      iy = Math.floor(y);
    const fx = x - ix,
      fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx),
      uy = fy * fy * (3 - 2 * fy);
    const a = at(ix, iy),
      b = at(ix + 1, iy),
      c = at(ix, iy + 1),
      d = at(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
}

/**
 * The shapes a breath of smoke is made of: SMOKE_SHAPES of them, two by two in one picture of
 * 2 x size pixels square, four numbers to a pixel. The first is how thick the smoke is there (0
 * none .. 255), the second how much of the window's light gets to it through the smoke on its lit
 * side (the window is to the right, high, and behind: so the right and upper edges of every fold
 * are bright, and what lies behind a thick part is in its shade). Each shape has gone to nothing
 * before the edge of its own quarter.
 */
export function smokeShapes(size = SMOKE_SHAPE_SIZE, seed = 11): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(4 * 4 * size * size));
  const thick = new Float32Array(size * size);
  for (let k = 0; k < SMOKE_SHAPES; k++) {
    const noise = lattice(seed * 31 + k * 7 + 1);
    const layered = (x: number, y: number, layers: number) => {
      let sum = 0,
        amp = 0.5,
        all = 0;
      for (let i = 0; i < layers; i++) {
        sum += amp * noise(x, y);
        all += amp;
        x = x * 2.03 + 17.1;
        y = y * 2.03 + 9.7;
        amp *= 0.5;
      }
      return sum / all;
    };
    // (each shape is longer one way than the other, and lies at its own slant)
    const slant = 0.5 * (k - 1.5);
    const cs = Math.cos(slant),
      sn = Math.sin(slant);
    // Smoke curls. Wherever the air has turned on itself the smoke in it is wound round, the more
    // tightly the nearer the middle of the turn: two or three such turns in each shape, of either hand.
    const turns = [0, 1, 2].map((n) => ({
      x: 1.1 * (noise(n * 7.3 + 0.5, k * 3.1 + 0.5) - 0.5),
      y: 1.1 * (noise(n * 5.9 + 20.5, k * 4.7 + 0.5) - 0.5),
      by: (n % 2 ? -1 : 1) * (1.1 + 1.2 * noise(n * 3.3 + 40.5, k * 2.9 + 0.5)),
      wide: 0.3 + 0.25 * noise(n * 9.1 + 60.5, k * 6.1 + 0.5),
    }));
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        const x = (2 * (i + 0.5)) / size - 1,
          y = (2 * (j + 0.5)) / size - 1;
        let px = x,
          py = y;
        for (const turn of turns) {
          const dx = px - turn.x,
            dy = py - turn.y;
          const round = turn.by * Math.exp(-(dx * dx + dy * dy) / (turn.wide * turn.wide));
          const c = Math.cos(round),
            sv = Math.sin(round);
          px = turn.x + dx * c - dy * sv;
          py = turn.y + dx * sv + dy * c;
        }
        // the air folds it: where it is looked up is pushed about, and pushed about again more finely
        const ax = px + 0.7 * (layered(px * 1.3 + 3, py * 1.3 + 1, 3) - 0.5),
          ay = py + 0.7 * (layered(px * 1.3 + 11, py * 1.3 + 7, 3) - 0.5);
        const bx = ax + 0.36 * (layered(ax * 3.1 + 5, ay * 3.1 + 2, 3) - 0.5),
          by = ay + 0.36 * (layered(ax * 3.1 + 13, ay * 3.1 + 19, 3) - 0.5);
        const body = layered(bx * 1.9 + 23, by * 1.9 + 29, 4);
        // tongues and threads: the crests of a second, finer field, drawn out along the shape
        const crest = 1 - Math.abs(2 * layered(bx * 2.6 + 41, by * 4.4 + 37, 3) - 1);
        // its outline: long, lopsided and notched, and gone well before the picture's own edge
        const lx = (px * cs + py * sn) * 0.78,
          ly = (-px * sn + py * cs) * 1.25;
        const reach = Math.hypot(lx, ly) + 0.5 * (layered(px * 1.6 + 51, py * 1.6 + 53, 3) - 0.5);
        const inside = 1 - Math.min(1, Math.max(0, (reach - 0.34) / 0.5));
        const edge = Math.min(1, Math.max(0, (0.97 - Math.max(Math.abs(x), Math.abs(y))) / 0.16));
        // (mostly thread and fold, with a few thick hearts: and clear air wherever it is thin)
        const raw = inside * inside * (3 - 2 * inside) * (0.1 + 1.25 * body) * Math.pow(crest, 1.6) * 1.55;
        const d = Math.min(1, Math.max(0, (raw - 0.1) / 0.85));
        thick[j * size + i] = d * d * (3 - 2 * d) * edge;
      }
    const lookUp = (u: number, v: number) => {
      const iu = Math.min(size - 2, Math.max(0, Math.floor(u))),
        iv = Math.min(size - 2, Math.max(0, Math.floor(v)));
      const fu = Math.min(1, Math.max(0, u - iu)),
        fv = Math.min(1, Math.max(0, v - iv));
      const at = iv * size + iu;
      return (
        (thick[at] * (1 - fu) + thick[at + 1] * fu) * (1 - fv) +
        (thick[at + size] * (1 - fu) + thick[at + size + 1] * fu) * fv
      );
    };
    const ox = (k % 2) * size,
      oy = Math.floor(k / 2) * size;
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        // how much smoke lies between here and the window: a few steps that way through the shape
        let between = 0;
        for (let step = 1; step <= 9; step++)
          between += lookUp(i + step * 0.02 * size * 0.83, j + step * 0.02 * size * 0.55);
        const at = 4 * ((oy + j) * 2 * size + ox + i);
        out[at] = Math.round(255 * thick[j * size + i]);
        out[at + 1] = Math.round(255 * Math.exp(-0.13 * between));
        out[at + 2] = 0;
        out[at + 3] = 255;
      }
  }
  return out;
}

const puffFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tShapes;   // the shapes: r how thick, g how much of the window's light reaches it
uniform sampler2D tMap;      // a smoke sheet's own swirl, for the fine grain and for the air's pull
uniform vec2 uShape;         // which of the shapes this piece is (0 or 1, each way)
uniform float uAmount;
uniform float uAge;
uniform float uOwn;
const float PUFF_HIDES = ${PUFF_HIDES.toFixed(2)};
float swirl(vec2 at) {
  float a = texture2D(tMap, at).r;
  return a / (a + 0.45);
}
void main() {
  // the air pulls its shape about as it goes: slowly, and further the longer it has been out
  vec2 drift = vec2(1.7 * uOwn + 0.013 * uAge, 2.3 * uOwn - 0.02 * uAge);
  vec2 pulled = vUv + (vec2(swirl(vUv * 0.33 + drift), swirl(vUv * 0.33 + drift + 0.37)) - 0.5) * (0.05 + 0.012 * uAge);
  vec4 shape = texture2D(tShapes, (uShape + clamp(pulled, 0.004, 0.996)) * 0.5);
  float grain = swirl(vUv * 1.3 + 2.0 * drift);
  // (thick in its hearts, and as it thins it is the threads and edges that go first)
  float thick = shape.r * (0.4 + 1.1 * grain) * uAmount;
  // (and nothing of it at the edge of the sheet it is drawn on, however the air has pulled it)
  vec2 fromEdge = min(vUv, 1.0 - vUv);
  float alpha = min(smoothstep(0.05, 0.6, thick), PUFF_HIDES) * smoothstep(0.0, 0.14, min(fromEdge.x, fromEdge.y));
  // white where the window's light is on it, grey in its own shade
  // (it is pale even there: the room's light is in it from every side)
  vec3 col = mix(vec3(0.40, 0.39, 0.41), vec3(1.55, 1.44, 1.22), shape.g * shape.g) * (0.75 + 0.5 * grain);
  // (and where it is thin the light comes through it toward the lens, and it is brighter still)
  col += vec3(0.6, 0.55, 0.45) * alpha * (1.0 - alpha) * 2.0;
  gl_FragColor = vec4(col, alpha);
}
`;

/** How far a breath carries before it is spent, in the room's units, least and most, and how long it hangs (seconds). */
export const PUFF_CARRIES = [6.2, 9.0];
export const PUFF_LASTS = [10, 15];
/** How many pieces a breath is let out in, over how long (seconds), and how many of them go the near side of the machine. */
export const PUFF_PIECES = 12;
export const PUFF_OVER = 1.3;
export const PUFF_NEAR_SIDE = 2;
/** How thick a piece is when it is let out. */
export const PUFF_THICK = 1.7;

interface Piece {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  born: number;
  lasts: number;
  from: THREE.Vector3;
  way: THREE.Vector3;
  carries: number;
  rises: number;
  grows: number;
  thick: number;
  turns: number;
}

/**
 * A breath of cigarette smoke from the subject, who sits out of view to the right and faces the
 * machine's lens. It is blown that way: across behind the machine, where most of it is hidden by
 * the machine itself and is seen rising over the top of it against the window; a little of it
 * strays the near side and crosses in front.
 */
export class SmokePuff {
  /** Everything of it that is drawn. */
  readonly group = new THREE.Group();
  readonly shapes: THREE.DataTexture;
  private readonly pieces: Piece[] = [];
  private next = 0;
  private clock = 0;
  private held?: number;

  /**
   * mouth: where the smoke leaves the subject. toward: the point behind the machine it is blown
   * at. near: the point in front of the machine that the few pieces that stray go toward.
   */
  constructor(
    source: SmokeLayer,
    private readonly mouth: THREE.Vector3,
    private readonly toward: THREE.Vector3,
    private readonly near: THREE.Vector3,
    private readonly rng: () => number = Math.random,
    shapeSize = SMOKE_SHAPE_SIZE,
  ) {
    this.shapes = new THREE.DataTexture(smokeShapes(shapeSize), 2 * shapeSize, 2 * shapeSize, THREE.RGBAFormat);
    this.shapes.minFilter = THREE.LinearMipmapLinearFilter;
    this.shapes.magFilter = THREE.LinearFilter;
    this.shapes.generateMipmaps = true;
    this.shapes.needsUpdate = true;
    const geometry = new THREE.PlaneGeometry(1, 1);
    // (enough for two breaths at once: a second may be let out before the first has gone)
    for (let i = 0; i < 2 * PUFF_PIECES; i++) {
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.ShaderMaterial({
          vertexShader: sheetVertex,
          fragmentShader: puffFragment,
          transparent: true,
          depthWrite: false,
          uniforms: {
            tShapes: { value: this.shapes },
            tMap: { value: source.density },
            uShape: { value: new THREE.Vector2() },
            uAmount: { value: 0 },
            uAge: { value: 0 },
            uOwn: { value: 0 },
          },
        }),
      );
      mesh.visible = false;
      this.group.add(mesh);
      this.pieces.push({
        mesh,
        born: -999,
        lasts: 1,
        from: new THREE.Vector3(),
        way: new THREE.Vector3(1, 0, 0),
        carries: 1,
        rises: 0,
        grows: 1,
        thick: 0,
        turns: 0,
      });
    }
  }

  /** Let a breath out. */
  emit(): void {
    this.held = undefined;
    this.breathe(this.clock);
  }

  /** For building: a breath that hangs there at this age (seconds) and does not go. */
  hold(age: number): void {
    this.held = age;
    this.clock = age;
    this.breathe(0);
  }

  private breathe(at: number): void {
    const rng = this.rng;
    const between = (lo: number, hi: number) => lo + (hi - lo) * rng();
    for (let i = 0; i < PUFF_PIECES; i++) {
      const piece = this.pieces[this.next];
      this.next = (this.next + 1) % this.pieces.length;
      // (the first out go furthest; the last of the breath has little behind it)
      const early = 1 - i / (PUFF_PIECES - 1);
      const strays = i % Math.round(PUFF_PIECES / PUFF_NEAR_SIDE) === 2;
      piece.born = at + (i / (PUFF_PIECES - 1)) * PUFF_OVER;
      piece.lasts = between(PUFF_LASTS[0], PUFF_LASTS[1]) * (strays ? 0.7 : 1);
      piece.from.copy(this.mouth).add(new THREE.Vector3(between(-0.1, 0.1), between(-0.1, 0.1), between(-0.1, 0.1)));
      piece.way
        .copy(strays ? this.near : this.toward)
        .sub(this.mouth)
        .normalize()
        .add(new THREE.Vector3(between(-0.14, 0.14), between(-0.1, 0.16), between(-0.14, 0.14)))
        .normalize();
      piece.carries = between(PUFF_CARRIES[0], PUFF_CARRIES[1]) * (0.55 + 0.45 * early) * (strays ? 0.75 : 1);
      piece.rises = between(0.05, 0.13);
      piece.grows = between(2.6, 3.9) * (strays ? 0.75 : 1);
      // (what strays the near side is the thin edge of the breath, not the body of it)
      piece.thick = PUFF_THICK * between(0.8, 1.1) * (strays ? 0.45 : 1);
      piece.turns = between(-0.25, 0.25);
      const u = piece.mesh.material.uniforms;
      const shape = Math.floor(rng() * SMOKE_SHAPES) % SMOKE_SHAPES;
      (u.uShape.value as THREE.Vector2).set(shape % 2, Math.floor(shape / 2));
      u.uOwn.value = rng();
    }
  }

  update(dt: number): void {
    if (this.held === undefined) this.clock += dt;
    for (const piece of this.pieces) {
      const age = this.clock - piece.born;
      const mesh = piece.mesh;
      if (age < 0 || age > piece.lasts) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      // blown, it covers most of its ground in the first second or two; after that it only drifts, and rises
      const gone = 1 - Math.exp(-age / 1.3);
      mesh.position
        .copy(piece.from)
        .addScaledVector(piece.way, piece.carries * gone)
        // (the room's air takes it on to the left, slowly, and it climbs as warm smoke does)
        .add(new THREE.Vector3(-0.22 * age, piece.rises * age + 0.005 * age * age, -0.03 * age));
      const size = 0.5 + (piece.grows - 0.5) * (1 - Math.exp(-age / 2.6)) + 0.09 * age;
      mesh.scale.set(size * 1.15, size, 1);
      mesh.rotation.z = piece.turns * (0.4 + 0.08 * age);
      // (thick within a third of a second, so for the first third of its life, and a long time going)
      const u = age / piece.lasts;
      const going = THREE.MathUtils.smoothstep(u, 0.3, 1);
      mesh.material.uniforms.uAmount.value = Math.min(1, age / 0.35) * (1 - going) * piece.thick;
      mesh.material.uniforms.uAge.value = age;
    }
  }

  /** How many pieces of smoke are in the air just now. */
  get inTheAir(): number {
    return this.pieces.filter((piece) => piece.mesh.visible).length;
  }
}
