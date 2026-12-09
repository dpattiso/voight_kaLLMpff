import * as THREE from 'three';
import { makeSurroundings } from './Surroundings';
import type { LightState } from './LightRig';
import { EYE, SKY } from './Traffic';
import { BLIND, CORDS, OUTSIDE_LAYER, SLAT_SOLID, WINDOW, WINDOW_SLATS } from './windowPattern';

export { SLAT_SOLID };
import { Table } from './Table';

// The blind. Its slats are solid; between them the outside shows through: the
// glow of the city, and whatever is flying past in front of it (Traffic.ts).
const windowFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uSweep;
uniform float uSweepX;
uniform float uTime;
uniform vec2 uBlind[${WINDOW_SLATS + 1}];   // each slat, from the bottom: how much of its pitch it covers, and how far it sags
float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
// Rain on the glass. The pane is divided into narrow columns; down each one a
// drop runs in fits and starts, leaving a trail that thins out behind it, and
// between the runs small beads sit where they landed. Returns how much light
// the water at this point throws toward the room.
float rain(vec2 uv, float t) {
  float lit = 0.0;
  for (int layer = 0; layer < 2; layer++) {
    float cols = layer == 0 ? 30.0 : 47.0;
    float gx = uv.x * cols + float(layer) * 0.37;
    float col = floor(gx);
    float h = hash1(col + float(layer) * 91.0);
    // it does not run true: the drop wanders a little as it goes
    float x = fract(gx) - 0.5 - (h - 0.5) * 0.5 - 0.12 * sin(uv.y * 23.0 + h * 40.0);
    // most of the time it creeps, then it lets go
    float run = t * (0.05 + 0.09 * h) + 0.06 * sin(t * (0.5 + h) + h * 30.0) + h * 13.0;
    float behind = fract(uv.y + run);                        // 0 at the drop, rising up its trail
    float head = exp(-x * x * 40.0) * exp(-behind * behind * 2600.0);
    float trail = exp(-x * x * 160.0) * exp(-behind * 6.0) * (0.5 + 0.5 * hash1(floor(uv.y * 90.0) + col));
    // only some columns have a drop on them at any time
    float live = step(0.45, hash1(col * 3.1 + floor(run) * 7.0 + float(layer)));
    lit += (head * 1.6 + trail * 0.8) * live;
  }
  // beads that have not started to run
  vec2 cell = floor(uv * vec2(70.0, 56.0));
  float bh = hash1(cell.x * 1.7 + cell.y * 57.0);
  vec2 bp = fract(uv * vec2(70.0, 56.0)) - 0.5 - (vec2(hash1(bh * 11.0), hash1(bh * 23.0)) - 0.5) * 0.5;
  lit += step(0.8, bh) * exp(-dot(bp, bp) * 22.0) * 0.8;
  return lit;
}
void main() {
  vec2 c = vUv * 2.0 - 1.0;
  // The blind as it hangs (windowPattern.ts): which slat is nearest, how far this point is
  // from its middle line (which sags between the cords), and whether that is within it.
  float up = vUv.y * ${WINDOW_SLATS.toFixed(1)};
  float nearest = floor(up + 0.5);
  vec2 own = uBlind[int(clamp(nearest, 0.0, ${WINDOW_SLATS.toFixed(1)}))];
  float hang = own.y * (1.0 - pow(abs(fract(c.x * 0.9 + 0.5) - 0.5) * 2.0, 2.0));
  float off = abs(up - nearest + hang);
  float slat = 1.0 - smoothstep(0.5 * own.x - 0.06, 0.5 * own.x + 0.06, off);
  // (and the cords it hangs by)
  float cord = max(
    smoothstep(${(CORDS.width * 1.6).toFixed(4)}, ${(CORDS.width * 0.6).toFixed(4)}, abs(c.x - ${CORDS.at[0].toFixed(2)})),
    smoothstep(${(CORDS.width * 1.6).toFixed(4)}, ${(CORDS.width * 0.6).toFixed(4)}, abs(c.x - ${CORDS.at[1].toFixed(2)})));
  slat = max(slat, cord);
  // the glass is clearest in the middle and dirty toward its frame
  float edge = smoothstep(1.0, 0.75, abs(c.x)) * smoothstep(1.0, 0.8, abs(c.y));
  float open = (1.0 - slat) * edge;                      // how much of the outside shows at this point
  vec3 col = vec3(1.0, 0.86, 0.66) * 0.12 * edge;        // light leaking round the slats
  // a flyer's lights, or a searchlight, flooding the haze outside
  // Light from outside catches the slats' edges. (The light itself is not drawn here: it is
  // out there, behind or on whatever is flying past, and shows between the slats with the rest.)
  float beam = exp(-pow((c.x - uSweepX) / 0.45, 2.0));
  col += vec3(0.75, 0.86, 1.0) * uSweep * beam * 0.4 * edge;
  // Rain on the glass. Against the glow of the street water shows dark: each
  // drop bends the light away. Only when a searchlight crosses does it blaze.
  float wet = min(1.0, rain(vUv, uTime));
  open *= 1.0 - 0.7 * wet;
  col += wet * (1.0 - slat) * edge * vec3(0.75, 0.86, 1.0) * uSweep * beam * 2.5;
  // (the colour is added to whatever is behind, which shows through by 'open')
  gl_FragColor = vec4(col, 1.0 - open);
}
`;
const basicVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

const flareFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uLevel;
void main() {
  // the horizontal streak an anamorphic lens draws through a bright source
  vec2 c = vUv * 2.0 - 1.0;
  float streak = exp(-pow(c.y * 5.0, 2.0)) * exp(-abs(c.x) * 2.6);
  float core = exp(-dot(c * vec2(6.0, 14.0), c * vec2(6.0, 14.0)));
  gl_FragColor = vec4(vec3(0.35, 0.55, 1.0) * (streak + 0.6 * core) * uLevel, 1.0);
}
`;

// A flyer's lights, flooding the haze a long way out: a band of lit air that crosses the
// window as the flyer passes. It lies beyond everything that flies close, so a craft in
// front of the window stands dark against it.
const floodFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uFlood;
uniform float uSweepX;
void main() {
  vec2 c = (vUv * 2.0 - 1.0) * FLOOD_SPAN;                // the window's own coordinates, -1..1 at its edges
  float beam = exp(-pow((c.x - uSweepX) / 0.45, 2.0));
  float within = smoothstep(FLOOD_SPAN, FLOOD_SPAN - 0.3, abs(c.y)) * smoothstep(FLOOD_SPAN, FLOOD_SPAN - 0.3, abs(c.x));
  gl_FragColor = vec4(vec3(0.75, 0.86, 1.0) * uFlood * beam * within * 9.0, 1.0);
}
`;
/** How strongly the room shows in the things that mirror it, in ordinary light. */
const SURROUNDINGS = 1;

/** How far beyond the glass that lit haze lies, and how much more than the window it spans. */
export const FLOOD = { beyond: 55, span: 1.7 };

/**
 * The window's hard light. It comes from outside, through the window and between the blind's
 * slats, and so it falls in stripes, lights only what the window can see, and shows in the
 * smoke as shafts (Shafts.ts). It travels toward the examiner and a little to their left,
 * coming down as it goes: across and down are how far, for each unit it comes forward.
 * It is aimed at aim from a distance of from; reach is how far to either side of that line
 * its shadows are worked out. A searchlight swings it sideways by up to swing.
 */
export const KEY = { across: 0.15, down: 0.25, swing: 0.45, from: 44, reach: 12, aim: new THREE.Vector3(2.4, 1.6, 0) };

const WARM = new THREE.Color(0xffe2b8);
const COOL = new THREE.Color(0xdfeaff);

/** The room, once built: its table, and the means to apply the current lighting. */
export interface Room {
  table: Table;
  /** Apply this moment's lighting. time: seconds, for the rain running down the window. */
  light: (light: LightState, time?: number) => void;
  /** The window's hard light: its shadow map is also where the shafts in the smoke come from. */
  key: THREE.DirectionalLight;
  /** The four corners of the opening that light comes in by. */
  opening: THREE.Vector3[];
}

/** Table, back wall, window and lighting for the interview room. */
export function buildRoom(scene: THREE.Scene, renderer: THREE.WebGLRenderer): Room {
  scene.background = new THREE.Color(0x020405);
  // what the room's shiny things reflect is this room (Surroundings.ts)
  scene.environment = makeSurroundings(renderer);
  scene.environmentIntensity = SURROUNDINGS;

  // The table: polished mahogany, the grain running across the room (see Table.ts).
  const table = new Table(renderer);
  scene.add(table.mesh);

  // The back wall, with an opening where the window is. The opening is a
  // little smaller than the blind that hangs in front of it, so that nothing
  // shows round the blind's edges.
  const wallShape = new THREE.Shape().moveTo(-40, -10).lineTo(40, -10).lineTo(40, 30).lineTo(-40, 30).closePath();
  const gap = WINDOW.half - 0.2;
  wallShape.holes.push(
    new THREE.Path()
      .moveTo(WINDOW.x - gap, WINDOW.y - gap)
      .lineTo(WINDOW.x - gap, WINDOW.y + gap)
      .lineTo(WINDOW.x + gap, WINDOW.y + gap)
      .lineTo(WINDOW.x + gap, WINDOW.y - gap)
      .closePath(),
  );
  const wall = new THREE.Mesh(
    new THREE.ShapeGeometry(wallShape),
    new THREE.MeshStandardMaterial({ color: 0x0a1113, roughness: 0.95 }),
  );
  wall.position.set(0, 0, -12);
  // (the wall is what keeps the window's light to the window)
  wall.castShadow = true;
  scene.add(wall);

  // The blind's slats, as things that stand in the light. They are not seen (the blind that
  // is seen is drawn on the pane, below): they are here to throw their shadows, so that the
  // light comes into the room in stripes.
  const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const pitch = (2 * WINDOW.half) / WINDOW_SLATS;
  BLIND.forEach((hangs, k) => {
    // (each is as much shut as that slat is, and hangs as low as it does on the whole)
    const slat = new THREE.Mesh(new THREE.BoxGeometry(2 * WINDOW.half, hangs.solid * pitch, 0.03), unseen);
    slat.position.set(WINDOW.x, WINDOW.y - WINDOW.half + (k - 0.6 * hangs.sag) * pitch, WINDOW.z);
    slat.castShadow = true;
    scene.add(slat);
  });
  for (const at of CORDS.at) {
    const cord = new THREE.Mesh(new THREE.BoxGeometry(2 * CORDS.width * WINDOW.half, 2 * WINDOW.half, 0.03), unseen);
    cord.position.set(WINDOW.x + at * WINDOW.half, WINDOW.y, WINDOW.z + 0.02);
    cord.castShadow = true;
    scene.add(cord);
  }

  // Outside: the glow of the city, a long way behind anything that flies past.
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(900, 600), new THREE.MeshBasicMaterial({ color: SKY }));
  sky.position.set(60, 20, -260);
  sky.layers.enable(OUTSIDE_LAYER);
  scene.add(sky);

  // (placed and sized so that, seen from the examiner's seat, it lies behind the window with room to spare)
  const out = (EYE.z - (WINDOW.z - FLOOD.beyond)) / (EYE.z - WINDOW.z);
  const flood = new THREE.Mesh(
    new THREE.PlaneGeometry(2 * WINDOW.half * out * FLOOD.span, 2 * WINDOW.half * out * FLOOD.span),
    new THREE.ShaderMaterial({
      vertexShader: basicVertex,
      fragmentShader: floodFragment.replace(/FLOOD_SPAN/g, FLOOD.span.toFixed(2)),
      uniforms: { uFlood: { value: 0 }, uSweepX: { value: 0 } },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  flood.position.set(EYE.x + (WINDOW.x - EYE.x) * out, EYE.y + (WINDOW.y - EYE.y) * out, WINDOW.z - FLOOD.beyond);
  flood.layers.enable(OUTSIDE_LAYER);
  scene.add(flood);

  const win = new THREE.Mesh(
    new THREE.PlaneGeometry(WINDOW.half * 2, WINDOW.half * 2),
    new THREE.ShaderMaterial({
      vertexShader: basicVertex,
      fragmentShader: windowFragment,
      uniforms: {
        uSweep: { value: 0 },
        uSweepX: { value: 0 },
        uTime: { value: 0 },
        uBlind: { value: BLIND.map((slat) => new THREE.Vector2(slat.solid, slat.sag)) },
      },
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
    }),
  );
  win.position.set(WINDOW.x, WINDOW.y, WINDOW.z);
  scene.add(win);

  const flare = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 2.4),
    new THREE.ShaderMaterial({
      vertexShader: basicVertex,
      fragmentShader: flareFragment,
      uniforms: { uLevel: { value: 0.3 } },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    }),
  );
  flare.position.set(6.4, 4.4, -3.0);
  flare.renderOrder = 10;
  scene.add(flare);
  table.unreflected.push(flare);

  // window light: a hard warm backlight from outside, through the blind (see KEY)
  const key = new THREE.DirectionalLight(0xffe2b8, 4.2);
  const toLight = new THREE.Vector3(KEY.across, KEY.down, -1).normalize();
  key.target.position.copy(KEY.aim);
  key.position.copy(KEY.aim).addScaledVector(toLight, KEY.from);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -KEY.reach;
  key.shadow.camera.right = KEY.reach;
  key.shadow.camera.top = KEY.reach;
  key.shadow.camera.bottom = -KEY.reach;
  key.shadow.camera.near = 6;
  key.shadow.camera.far = KEY.from + 22;
  key.shadow.bias = -0.0009;
  key.shadow.normalBias = 0.03;
  scene.add(key, key.target);

  const hemi = new THREE.HemisphereLight(0x29444b, 0x050505, 0.55);
  scene.add(hemi);

  const fill = new THREE.DirectionalLight(0x7fb6c4, 0.5); // cool front fill so the fascia reads
  fill.position.set(-5, 5, 9);
  scene.add(fill);

  const applyLight = (light: LightState, time = 0) => {
    // A passing flyer rides on the window light rather than adding a light of its
    // own: brighter, cooler, and coming from wherever the flyer is.
    const near = Math.min(1, light.sweep * 1.5);
    key.intensity = 4.2 * (light.key + 1.3 * light.sweep);
    key.color.copy(WARM).lerp(COOL, near);
    // a searchlight is somewhere off to one side out there, and its light comes in from that side
    toLight.set(KEY.across + KEY.swing * light.sweepX * near, KEY.down, -1).normalize();
    key.position.copy(KEY.aim).addScaledVector(toLight, KEY.from);
    // the sky's light is broad and its stripes are soft; a searchlight's are hard
    key.shadow.radius = 6 - 4 * near;
    hemi.color.setRGB(light.ambient[0] * 1.6, light.ambient[1] * 1.6, light.ambient[2] * 1.6);
    const wu = (win.material as THREE.ShaderMaterial).uniforms;
    wu.uTime.value = time;
    wu.uSweep.value = light.sweep;
    wu.uSweepX.value = light.sweepX;
    const fu = flood.material.uniforms;
    fu.uFlood.value = light.flood;
    fu.uSweepX.value = light.sweepX;
    flood.visible = light.flood > 0.002;
    (flare.material as THREE.ShaderMaterial).uniforms.uLevel.value = (0.22 + 1.5 * light.sweep) * light.key;
    // the window is most of what the room's shiny things mirror: as its light goes, so do they
    scene.environmentIntensity = SURROUNDINGS * (0.25 + 0.75 * light.key + 1.2 * light.sweep);
  };
  const opening = [-1, 1].flatMap((sx) =>
    [-1, 1].map((sy) => new THREE.Vector3(WINDOW.x + sx * gap, WINDOW.y + sy * gap, WINDOW.z)),
  );
  return { table, light: applyLight, key, opening };
}
