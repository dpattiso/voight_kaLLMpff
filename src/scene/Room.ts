import * as THREE from 'three';
import { fuseWithin } from './fuse';
import { CITY_WINDOW } from './layout';
import { makeSurroundings } from './Surroundings';
import type { LightState } from './LightRig';
import { EYE, SKY } from './Traffic';
import { BLIND, CORDS, OUTSIDE_LAYER, SLAT_SOLID, WALL, WINDOW, WINDOW_SLATS } from './windowPattern';

export { SLAT_SOLID };
import { Table } from './Table';

// The blind. Its slats are solid; between them the outside shows through: the
// glow of the city, and whatever is flying past in front of it (Traffic.ts).
export const windowFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uSweep;
uniform float uSweepX;
uniform float uTime;
uniform vec2 uBlind[${WINDOW_SLATS + 1}];   // each slat, from the bottom: how much of its pitch it covers, and how far it sags
float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
// how brightly a drop on the glass shows against the street's glow with no light turned on it
const float RAIN_GLINTS = 0.55;
// Rain on the glass. The pane is divided into narrow columns; down each one a
// drop runs in fits and starts, leaving a trail that thins out behind it, and
// between the runs small beads sit where they landed. Returns how much light
// the water at this point throws toward the room.
float rain(vec2 uv, float t) {
  float lit = 0.0;
  for (int layer = 0; layer < 2; layer++) {
    // (broad enough to be seen from across the room, through a lens that is focused on the machine)
    float cols = layer == 0 ? 23.0 : 35.0;
    float gx = uv.x * cols + float(layer) * 0.37;
    float col = floor(gx);
    float h = hash1(col + float(layer) * 91.0);
    // it does not run true: the drop wanders a little as it goes
    float x = fract(gx) - 0.5 - (h - 0.5) * 0.5 - 0.12 * sin(uv.y * 23.0 + h * 40.0);
    // most of the time it creeps, then it lets go
    float run = t * (0.05 + 0.09 * h) + 0.06 * sin(t * (0.5 + h) + h * 30.0) + h * 13.0;
    float behind = fract(uv.y + run);                        // 0 at the drop, rising up its trail
    // (a drop on a pane is a millimetre or two: a point of light with a hair of a trail, not a bead)
    // (Round: it has a foot as well as a head. It was cut off square below, and showed as a triangle.)
    float below = behind < 0.5 ? behind : behind - 1.0;      // how far above the drop's own middle this is (below it: negative)
    float head = exp(-x * x * 40.0 - below * below * 2600.0);
    float trail = exp(-x * x * 80.0) * exp(-behind * 5.0) * (0.5 + 0.5 * hash1(floor(uv.y * 60.0) + col)) * smoothstep(0.0, 0.012, behind);
    // only some columns have a drop on them at any time
    float live = step(0.45, hash1(col * 3.1 + floor(run) * 7.0 + float(layer)));
    lit += (head * 1.6 + trail * 0.8) * live;
  }
  // beads that have not started to run
  vec2 cell = floor(uv * vec2(56.0, 45.0));
  float bh = hash1(cell.x * 1.7 + cell.y * 57.0);
  vec2 bp = fract(uv * vec2(56.0, 45.0)) - 0.5 - (vec2(hash1(bh * 11.0), hash1(bh * 23.0)) - 0.5) * 0.5;
  lit += step(0.8, bh) * exp(-dot(bp, bp) * 80.0) * 0.8;
  return lit;
}
void main() {
  vec2 c = vUv * 2.0 - 1.0;
  // The blind as it hangs (windowPattern.ts): which slat is nearest, how far this point is
  // from its middle line (which sags between the cords), and whether that is within it.
  float up = vUv.y * ${WINDOW_SLATS.toFixed(1)};
  float nearest = floor(up + 0.5);
  vec2 own = uBlind[int(clamp(nearest, 0.0, ${WINDOW_SLATS.toFixed(1)}))];
  float span = abs(fract(c.x * 0.9 + 0.5) - 0.5) * 2.0;
  float hang = own.y * (1.0 - span * span);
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
  float fromBeam = (c.x - uSweepX) / 0.45;
  float beam = exp(-fromBeam * fromBeam);
  col += vec3(0.75, 0.86, 1.0) * uSweep * beam * 0.4 * edge;
  // Rain on the glass. Against the glow of the street water shows dark: each
  // drop bends the light away. Only when a searchlight crosses does it blaze.
  float wet = min(1.0, rain(vUv, uTime));
  // (Dark enough to show: the glow behind the glass is many times brighter than the picture can hold, and
  // a drop that kept back only most of it was still as white as the rest.)
  // A drop is clear water, and a lens: what is seen through it is what is behind it, turned over. So
  // the upper part of a drop shows what is low outside (the street: dark) and its lower part what is
  // high (the sky, or the lamp: bright), brighter than the glass beside it. It does not stop the light;
  // it bends it. (under: the water just below this point. Where there is more below than above, this
  // is the upper part of a drop.)
  float under = min(1.0, rain(vUv - vec2(0.0, 0.006), uTime));
  float over = min(1.0, rain(vUv + vec2(0.0, 0.006), uTime));
  float upper = clamp((under - over) * 2.2, -1.0, 1.0);        // 1 the top of a drop .. -1 its foot
  open *= 1.0 - wet * clamp(0.45 + 0.5 * upper, 0.0, 0.95);
  open = min(open + 0.5 * wet * max(-upper, 0.0) * (1.0 - slat) * edge, 1.0);
  col += wet * (1.0 - slat) * edge * vec3(0.75, 0.86, 1.0) * uSweep * beam * 2.5;
  // And at any time each drop is a small lens with the city behind it: it gathers the glow of the
  // street into a bright point at its foot. Faint, but it is what shows that the glass is wet when
  // no searchlight is on it. (Between the slats only: there is no light on the room's side of a slat.)
  float bead = over;
  col += vec3(1.0, 0.88, 0.7) * RAIN_GLINTS * max(wet - 0.55 * bead, 0.0) * (1.0 - slat) * edge;
  // (the colour is added to whatever is behind, which shows through by 'open')
  gl_FragColor = vec4(col, 1.0 - open);
}
`;
const basicVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

export const flareFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uLevel;
void main() {
  // the horizontal streak an anamorphic lens draws through a bright source
  vec2 c = vUv * 2.0 - 1.0;
  float streak = exp(-25.0 * c.y * c.y) * exp(-abs(c.x) * 2.6);
  float core = exp(-dot(c * vec2(6.0, 14.0), c * vec2(6.0, 14.0)));
  gl_FragColor = vec4(vec3(0.35, 0.55, 1.0) * (streak + 0.6 * core) * uLevel, 1.0);
}
`;

// A flyer's lights, flooding the haze a long way out: a band of lit air that crosses the
// window as the flyer passes. It lies beyond everything that flies close, so a craft in
// front of the window stands dark against it.
export const floodFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uFlood;
uniform float uSweepX;
void main() {
  vec2 c = (vUv * 2.0 - 1.0) * FLOOD_SPAN;                // the window's own coordinates, -1..1 at its edges
  float fromBeam = (c.x - uSweepX) / 0.45;
  float beam = exp(-fromBeam * fromBeam);
  float within = smoothstep(FLOOD_SPAN, FLOOD_SPAN - 0.3, abs(c.y)) * smoothstep(FLOOD_SPAN, FLOOD_SPAN - 0.3, abs(c.x));
  gl_FragColor = vec4(vec3(0.75, 0.86, 1.0) * uFlood * beam * within * 9.0, 1.0);
}
`;
/**
 * How the window is made: how thick the wall it is set in is (deep), how wide the frame round
 * it, how far the sill comes into the room, how thick its glazing bars are, and where they
 * cross the opening (-1..1 across it and up it).
 */
/**
 * The lamp outside the first window, and the lit air it is seen as: how far beyond the glass each
 * sheet of that air hangs (in front of the city, and behind whatever flies close; the furthest
 * first), how far it spreads as the examiner sees it (in the window's half-widths: it is gone before
 * the second window), how much of what is behind them the sheets hide between them, and how bright
 * the lit air is beside the lamp's own glow.
 */
export const LAMP_OUTSIDE = { beyond: [44, 31, 19], span: 2.7, hides: 0.9, bright: 0.5 };

/**
 * The bars outside each window, which are round steel. How thick (of WINDOW_FIT.bar); how far into the
 * wall's thickness their ends are let in (of the wall's depth); how far out from there they stand where
 * they go straight across; and how long the bend is that takes them out to it.
 */
export const WINDOW_BARS = { round: 0.6, seated: 0.22, stands: 0.46, bend: 0.55 };
/**
 * What lights them, and how much: the street's glow at the second window; the lights of what flies by; the
 * police's lamps; and the room's own light, on the side of them that is toward the room.
 */
export const BARS_LIT = { street: 5, passing: 1.2, police: 2.4, room: 1.6 };
/** A bar's way from one side of the opening to the other: out from the lining in a bend, straight across, and in again. */
export function barWay(from: THREE.Vector3, to: THREE.Vector3): THREE.CurvePath<THREE.Vector3> {
  const along = to.clone().sub(from).normalize().multiplyScalar(WINDOW_BARS.bend);
  const out = new THREE.Vector3(0, 0, -WINDOW_BARS.stands);
  const a = from.clone().add(out),
    b = to.clone().add(out);
  const way = new THREE.CurvePath<THREE.Vector3>();
  way.add(new THREE.QuadraticBezierCurve3(from.clone(), a, a.clone().add(along)));
  way.add(new THREE.LineCurve3(a.clone().add(along), b.clone().sub(along)));
  way.add(new THREE.QuadraticBezierCurve3(b.clone().sub(along), b, to.clone()));
  return way;
}
/** The steel they are made of: lit by what applyLight gives it (see there), and by nothing else. city: at the second window. */
function barSteel(city: boolean): THREE.ShaderMaterial {
  const steel = new THREE.ShaderMaterial({
    uniforms: {
      uOutside: { value: new THREE.Color(0, 0, 0) },
      uOutsideFrom: { value: new THREE.Vector3(0, 0, -1) },
      uPolice: { value: new THREE.Color(0, 0, 0) },
      uPoliceAt: { value: new THREE.Vector3(0, 0, -30) },
      uRoom: { value: new THREE.Color(0, 0, 0) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vAt;
      void main() {
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 at = modelMatrix * vec4(position, 1.0);
        vAt = at.xyz;
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uOutside;
      uniform vec3 uOutsideFrom;
      uniform vec3 uPolice;
      uniform vec3 uPoliceAt;
      uniform vec3 uRoom;
      varying vec3 vN;
      varying vec3 vAt;
      const vec3 STEEL = vec3(0.15, 0.16, 0.17);
      // what one light does to it: dull where it faces the light, and a line of shine along it
      vec3 litBy(vec3 n, vec3 v, vec3 to, vec3 light) {
        float facing = max(dot(n, to), 0.0);
        float shine = pow(max(dot(n, normalize(to + v)), 0.0), 28.0) * step(0.0, dot(n, to));
        return light * (STEEL * facing + 0.3 * shine);
      }
      void main() {
        vec3 n = normalize(vN);
        vec3 v = normalize(cameraPosition - vAt);
        vec3 col = litBy(n, v, normalize(uOutsideFrom), uOutside);
        col += litBy(n, v, normalize(uPoliceAt - vAt), uPolice);
        // (the room's light is on the side of it that is toward the room)
        col += uRoom * STEEL * (0.25 + 0.75 * smoothstep(-0.3, 1.0, n.z));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  steel.userData.city = city;
  return steel;
}
export const WINDOW_FIT = { deep: WALL.deep, frame: 0.34, sill: 0.72, bar: 0.11, upright: 0.08, across: 0.3 };

/**
 * The far wall's paint, which is years old: uneven, darker in drifts, streaked where water has
 * run down from the corners of the window, cracked here and there.
 */
function wallPicture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const g = canvas.getContext('2d')!;
  // the wall runs from x -40 to 40 and y -10 to 30: so many pixels to a unit
  const unit = 1024 / 80;
  const px = (x: number) => (x + 40) * unit,
    py = (y: number) => (30 - y) * unit;
  let seed = 811;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  g.fillStyle = '#9a9a9a';
  g.fillRect(0, 0, 1024, 512);
  // drifts of darker and lighter
  for (let i = 0; i < 260; i++) {
    const x = random() * 1024,
      y = random() * 512,
      r = 20 + 90 * random();
    const tone = random() < 0.6 ? 0 : 255;
    const drift = g.createRadialGradient(x, y, 0, x, y, r);
    drift.addColorStop(0, `rgba(${tone},${tone},${tone},${(0.05 + 0.1 * random()).toFixed(3)})`);
    drift.addColorStop(1, `rgba(${tone},${tone},${tone},0)`);
    g.fillStyle = drift;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  // water has run down the wall from the window's sill and its corners
  const edge = WINDOW.half - 0.2;
  for (let i = 0; i < 46; i++) {
    const x = WINDOW.x + (random() < 0.5 ? -1 : 1) * edge * (0.75 + 0.4 * random()) + (random() - 0.5) * 2;
    const top = WINDOW.y - edge - 0.2 * random();
    const run = 1.5 + 6 * random();
    const stain = g.createLinearGradient(0, py(top), 0, py(top - run));
    stain.addColorStop(0, `rgba(0,0,0,${(0.12 + 0.25 * random()).toFixed(2)})`);
    stain.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = stain;
    g.fillRect(px(x), py(top), (0.04 + 0.22 * random()) * unit, run * unit);
  }
  // cracks in the plaster
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 0.7;
  for (let i = 0; i < 14; i++) {
    let x = px(-12 + 30 * random()),
      y = py(1 + 9 * random());
    g.beginPath();
    g.moveTo(x, y);
    for (let step = 0; step < 14; step++) {
      x += (random() - 0.5) * 9;
      y += 2 + random() * 7;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  // (the wall's own measure runs in the room's units, not from 0 to 1)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1 / 80, 1 / 40);
  texture.offset.set(0.5, 0.25);
  return texture;
}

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

/** How bright the police's beams are in the room beside the window's own light (which is 1). */
export const POLICE_IN_ROOM = 4.5;
/** How much of that is left while the flyer is behind the wall, beside a window or between the two. */
export const POLICE_BEHIND_THE_WALL = 0.2;
/**
 * The lamp that is the police's beams in the room: what it is turned toward (the middle of the
 * office, at about the height of the table: it is moved across with the flyer), and how wide it
 * throws (the half-angle of its cone, in radians: wide enough to take in the room from just outside).
 */
export const POLICE_LAMP = { aim: [0, 1.5, 4] as [number, number, number], spread: 1.1 };
/**
 * What the police's lamp works its shadows out over, for a lamp so far from the middle of the room: how
 * wide it throws (no wider than takes in the room: `takesIn` is how far from its middle the room goes),
 * and from how near to how far (`deep` to either side of the room's middle). A flyer coming out of the
 * distance has its lamp eighty and more beyond the glass. Its shadows were worked out to ninety from the
 * lamp, and as wide as for a lamp at the glass: so from far off the machine was past the end of them, or a
 * few blocks of them across, and threw no shadow. The lamp shone on the table in front of the machine,
 * straight through it, and its glint lay in the wood at the machine's foot.
 */
// (And `slack`: how far behind a thing its shadow begins, in the room's own measure, at the middle of the room.
// A shadow is told by depths from the lamp, and those are not evenly spread: with the shadows begun a
// unit from the lamp, as they were, the slack that was allowed came to a unit or two of the room at the
// table. So the lamp shone that far in under the front of the machine, and of everything else on the table.
// The shadows begin now as far from the lamp as they can, which is some way short of the wall (toWall: how
// far the lamp is beyond the wall's outer face), and the slack is reckoned for the depths as they are.)
export const POLICE_SHADOWS = { takesIn: 26, deep: 34, slack: 0.1 };
export function policeShadows(far: number, toWall = 0): { spread: number; near: number; far: number; bias: number } {
  const near = Math.max(0.5, 0.5 * toWall, far - POLICE_SHADOWS.deep);
  const end = far + POLICE_SHADOWS.deep;
  const at = Math.max(far, near + 1);
  return {
    spread: Math.min(POLICE_LAMP.spread, Math.atan(POLICE_SHADOWS.takesIn / Math.max(far, 1))),
    near,
    far: end,
    // (how much of the whole depth a unit of the room is, at the middle of the room)
    bias: (-POLICE_SHADOWS.slack * near * end) / ((end - near) * at * at),
  };
}
/** How far out from the second window, toward the first window's lamp, the thing that keeps that lamp out of it stands. */
const SHUT_OUT = 24;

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
  // (and the second window, to the left of the machine, which looks out over the city)
  const cityGapX = CITY_WINDOW.halfWide - 0.2,
    cityGapY = CITY_WINDOW.halfTall - 0.2;
  wallShape.holes.push(
    new THREE.Path()
      .moveTo(CITY_WINDOW.x - cityGapX, CITY_WINDOW.y - cityGapY)
      .lineTo(CITY_WINDOW.x - cityGapX, CITY_WINDOW.y + cityGapY)
      .lineTo(CITY_WINDOW.x + cityGapX, CITY_WINDOW.y + cityGapY)
      .lineTo(CITY_WINDOW.x + cityGapX, CITY_WINDOW.y - cityGapY)
      .closePath(),
  );
  const wall = new THREE.Mesh(
    new THREE.ShapeGeometry(wallShape),
    new THREE.MeshStandardMaterial({ color: 0x131f22, roughness: 0.95, map: wallPicture() }),
  );
  wall.position.set(0, 0, WALL.at);
  // (the wall is what keeps the window's light to the window)
  wall.castShadow = true;
  scene.add(wall);

  // The blind's slats, as things that stand in the light. They are not seen (the blind that
  // is seen is drawn on the pane, below): they are here to throw their shadows, so that the
  // light comes into the room in stripes.
  const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  // (What is fixed about the windows is gathered here as it is made, and made into a few pieces at the
  // end: fuse.ts. The slats alone were thirty drawings for every picture, and thirty more for every shadow.)
  const fixed = new THREE.Group();
  scene.add(fixed);
  const pitch = (2 * WINDOW.half) / WINDOW_SLATS;
  // (Both windows' blinds: a police flyer's lamps shine in at either.)
  for (const at of [WINDOW.x, CITY_WINDOW.x])
    BLIND.forEach((hangs, k) => {
      // (each is as much shut as that slat is, and hangs as low as it does on the whole)
      const slat = new THREE.Mesh(new THREE.BoxGeometry(2 * WINDOW.half, hangs.solid * pitch, 0.03), unseen);
      slat.position.set(at, WINDOW.y - WINDOW.half + (k - 0.6 * hangs.sag) * pitch, WINDOW.z);
      slat.castShadow = true;
      fixed.add(slat);
    });
  // The window as a made thing: an opening through a thick wall, lined; a frame round it on
  // the room's side; a sill; glazing bars; and the rail the blind hangs from. All of it stands
  // in the window's light where it comes in, and throws its own shadows into the room: the
  // bars' most of all, a cross laid over the stripes.
  const joinery = new THREE.MeshStandardMaterial({ color: 0x1b2224, roughness: 0.5, metalness: 0.05 });
  // What is in the thickness of the wall at the second window (the lining of the opening, and the
  // glazing bars): seen from the room it is outside the blind, against the city, and it is dark. It is
  // not lit by anything: the first window's lamp does not reach it (though it lay outside what that
  // lamp's shadows are worked out for, and so stood in its full light: a bright strip down one side of
  // the opening, like a gap), and a police flyer behind the wall beside it does not light it up either.
  const inTheDark = new THREE.MeshBasicMaterial({ color: 0x07090a });
  const fitted = (w: number, h: number, d: number, x: number, y: number, z: number, of: THREE.Material = joinery) => {
    const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), of);
    part.position.set(x, y, z);
    part.castShadow = part.receiveShadow = true;
    fixed.add(part);
  };
  const wallAt = WALL.at;
  const { deep, frame, sill, bar } = WINDOW_FIT;
  const barSteels: THREE.ShaderMaterial[] = [];
  // (Both windows are made so: the one with the lamp outside it, and the one that looks over the city.)
  for (const at of [WINDOW.x, CITY_WINDOW.x]) {
    const inWall = at === CITY_WINDOW.x ? inTheDark : joinery;
    // the lining of the opening, through the wall's thickness
    for (const side of [-1, 1]) {
      fitted(2 * gap + 0.2, 0.1, deep, at, WINDOW.y + side * (gap + 0.05), wallAt - deep / 2, inWall);
      fitted(0.1, 2 * gap, deep, at + side * (gap + 0.05), WINDOW.y, wallAt - deep / 2, inWall);
      // the frame round it, standing a little proud of the wall
      fitted(2 * gap + 2 * frame, frame, 0.16, at, WINDOW.y + side * (gap + frame / 2), wallAt + 0.08);
      fitted(frame, 2 * gap, 0.16, at + side * (gap + frame / 2), WINDOW.y, wallAt + 0.08);
    }
    // the sill, out into the room under the blind
    fitted(2 * gap + 2 * frame + 0.5, 0.16, sill, at, WINDOW.y - gap - 0.08, wallAt + sill / 2 - 0.02);
    // The bars: one upright, one across, above the middle. They are outside the glass (this is a police
    // station): round steel, let into the opening's lining at each end, coming out from it in a bend and
    // then going straight across, standing clear of the pane. So the rain on the glass is in front of
    // them and has nothing to do with them. (They were flat glazing bars, and the drops ran over them.)
    const steel = barSteel(at === CITY_WINDOW.x);
    barSteels.push(steel);
    const seat = wallAt - deep * WINDOW_BARS.seated;
    const barX = at + WINDOW_FIT.upright * gap,
      barY = WINDOW.y + WINDOW_FIT.across * gap;
    for (const [from, to] of [
      [new THREE.Vector3(barX, WINDOW.y - gap, seat), new THREE.Vector3(barX, WINDOW.y + gap, seat)],
      [new THREE.Vector3(at - gap, barY, seat), new THREE.Vector3(at + gap, barY, seat)],
    ]) {
      const rod = new THREE.Mesh(new THREE.TubeGeometry(barWay(from, to), 72, bar * WINDOW_BARS.round, 10), steel);
      rod.castShadow = true;
      fixed.add(rod);
    }
    // the rail the blind hangs from
    fitted(2 * WINDOW.half + 0.25, 0.24, 0.3, at, WINDOW.y + WINDOW.half + 0.04, WINDOW.z);
  }
  // And the lamp outside the first window does not shine in at the second: something that is not
  // seen stands in the lamp's way to that opening and keeps its light out. It stands well out from
  // the wall, on the lamp's own line to the window (see applyLight, which keeps it there): so that
  // whatever flies between it and the glass, and has lamps of its own, shines in unhindered.
  const shut = new THREE.Mesh(
    new THREE.BoxGeometry(2 * CITY_WINDOW.halfWide + 1.5, 2 * CITY_WINDOW.halfTall + 1.5, 0.03),
    unseen,
  );
  shut.position.set(CITY_WINDOW.x, CITY_WINDOW.y, WINDOW.z - 0.2);
  shut.castShadow = true;
  shut.frustumCulled = false;
  scene.add(shut);

  for (const at of CORDS.at) {
    const cord = new THREE.Mesh(new THREE.BoxGeometry(2 * CORDS.width * WINDOW.half, 2 * WINDOW.half, 0.03), unseen);
    cord.position.set(WINDOW.x + at * WINDOW.half, WINDOW.y, WINDOW.z + 0.02);
    cord.castShadow = true;
    fixed.add(cord);
  }
  fuseWithin(fixed);

  // Outside the first window: a lamp, and the wet air it shines through. The city is out there, as
  // it is outside the second window; but a great lamp is turned on this window from above and a
  // little to one side, and the air between is thick with rain and smoke, and it is the lit air that
  // is seen: sheets of it, one behind another, brightest toward the lamp and streaming from it, and
  // moving. Together they hide nine parts in ten of what is behind them. (It was a bright disc.)
  const lampSheets: THREE.ShaderMaterial[] = [];
  const through = 1 - Math.pow(1 - LAMP_OUTSIDE.hides, 1 / LAMP_OUTSIDE.beyond.length); // what each sheet hides
  LAMP_OUTSIDE.beyond.forEach((beyond, k) => {
    const lampOut = (EYE.z - (WINDOW.z - beyond)) / (EYE.z - WINDOW.z);
    const material = new THREE.ShaderMaterial({
      vertexShader: basicVertex,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        uniform vec3 uLamp;
        uniform float uTime, uSeed, uHides, uSpan;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float soft(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
        }
        float cloud(vec2 p) { return 0.55 * soft(p) + 0.3 * soft(p * 2.1 + 7.0) + 0.15 * soft(p * 4.3 + 19.0); }
        void main() {
          // (in the window's own half-widths from its middle, as the examiner sees it)
          vec2 c = (vUv * 2.0 - 1.0) * uSpan;
          // the lamp itself: above the window and a little to one side, out of sight
          vec2 from = c - vec2(0.5, 1.7);
          float far = length(from);
          // its light in the air: strongest toward it, and in shafts that stream from it and slowly shift
          float shafts = cloud(vec2(atan(from.x, -from.y) * 7.0 + uSeed, uTime * 0.05 + uSeed));
          float drift = cloud(c * 1.3 + vec2(uTime * 0.03, -uTime * 0.02) + uSeed * 3.0);
          float lit = (0.5 + 1.1 * exp(-far * far * 0.22)) * (0.72 + 0.56 * shafts) * (0.8 + 0.4 * drift);
          // (it is the first window's, and thins away to nothing before the second)
          float edge = smoothstep(uSpan, 0.5 * uSpan, length(c));
          gl_FragColor = vec4(uLamp * lit, edge * uHides * (0.9 + 0.2 * drift));
        }`,
      uniforms: {
        uLamp: { value: new THREE.Vector3(SKY.r, SKY.g, SKY.b).multiplyScalar(LAMP_OUTSIDE.bright) },
        uTime: { value: 0 },
        uSeed: { value: 3.7 * k + 1.3 },
        uHides: { value: through },
        uSpan: { value: LAMP_OUTSIDE.span },
      },
      transparent: true,
      depthWrite: false,
    });
    const sheet = new THREE.Mesh(
      new THREE.PlaneGeometry(
        2 * WINDOW.half * lampOut * LAMP_OUTSIDE.span,
        2 * WINDOW.half * lampOut * LAMP_OUTSIDE.span,
      ),
      material,
    );
    sheet.position.set(EYE.x + (WINDOW.x - EYE.x) * lampOut, EYE.y + (WINDOW.y - EYE.y) * lampOut, WINDOW.z - beyond);
    // (before the pane, which has the blind on it; after the city, which is behind it; the furthest first)
    sheet.renderOrder = -5 - (LAMP_OUTSIDE.beyond.length - k) * 0.1;
    sheet.layers.enable(OUTSIDE_LAYER);
    scene.add(sheet);
    lampSheets.push(material);
  });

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
  // (and the same pane, with the same blind down over it, in the second window: the city is seen between its slats)
  const cityWin = new THREE.Mesh(win.geometry, win.material);
  cityWin.position.set(CITY_WINDOW.x, CITY_WINDOW.y, WINDOW.z);
  scene.add(cityWin);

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

  // The police's lamp: see applyLight. (Always there, and dark until one of them is passing: a light
  // that came and went would have every material in the room made over each time.)
  const policeLamp = new THREE.SpotLight(0xffffff, 0, 0, POLICE_LAMP.spread, 0.5, 0);
  policeLamp.position.set(0, WINDOW.y, WINDOW.z - 10);
  policeLamp.target.position.set(...POLICE_LAMP.aim);
  policeLamp.castShadow = true;
  policeLamp.shadow.mapSize.set(1024, 1024);
  policeLamp.shadow.camera.near = 1;
  policeLamp.shadow.camera.far = 90;
  policeLamp.shadow.bias = -0.002;
  policeLamp.shadow.normalBias = 0.05;
  policeLamp.shadow.radius = 3;
  policeLamp.shadow.autoUpdate = false;
  scene.add(policeLamp, policeLamp.target);
  // Every lamp is on the layer of what is outside, as well as its own. The picture of the window that the
  // eye mirrors (WindowView.ts) is drawn of that layer alone, and nothing in it is lit by a lamp: but a
  // drawing with no lamps in it at all had the renderer take the room's lighting to have changed, twice in
  // every picture (to none, and back), and look up the shader of every lit thing in the room afresh each
  // time. With the lamps there in both drawings nothing changes, and nothing is looked up.
  for (const lamp of [key, hemi, fill, policeLamp]) lamp.layers.enable(OUTSIDE_LAYER);

  const applyLight = (light: LightState, time = 0) => {
    // A passing flyer rides on the window light rather than adding a light of its
    // own: brighter, cooler, and coming from wherever the flyer is.
    const near = Math.min(1, light.sweep * 1.5);
    key.intensity = 4.2 * (light.key + 1.3 * light.sweep);
    key.color.copy(WARM).lerp(COOL, near);
    // The police's beams are a lamp of their own, where the flyer's roof lamps are, turned into the
    // office: so their light comes from where the flyer is and goes along with it, in at whichever
    // window it is passing, between the slats in stripes, and across the room as it crosses. (They
    // rode on the window's own light, which comes always from the one place.)
    const police = light.police;
    const flash = Math.max(police[0], police[1], police[2]);
    // (Most of it only while the flyer is before a window. Behind the wall beside one, its lamps can
    // still find a way in at a slant, on to the frame and across the table: which is how light goes,
    // and looked like light coming through the wall. A fifth of it is left there.)
    const inSight = POLICE_BEHIND_THE_WALL + (1 - POLICE_BEHIND_THE_WALL) * light.policeOpen;
    policeLamp.intensity = flash > 1e-3 ? 4.2 * POLICE_IN_ROOM * flash * inSight : 0;
    // (its shadows are only worked out while it is lit)
    policeLamp.shadow.autoUpdate = flash > 1e-3;
    if (flash > 1e-3) {
      policeLamp.color.setRGB(police[0] / flash, police[1] / flash, police[2] / flash);
      policeLamp.position.set(light.policeFrom[0], light.policeFrom[1], light.policeFrom[2]);
      // Turned into the office, whichever way the flyer is going: at the middle of the room, by way of
      // whichever part of the windows it is nearest. What it lights is in here, not across the street.
      policeLamp.target.position.set(
        THREE.MathUtils.clamp(light.policeFrom[0], CITY_WINDOW.x, WINDOW.x) * 0.5,
        POLICE_LAMP.aim[1],
        POLICE_LAMP.aim[2],
      );
      // (its shadows: over the room and no more, however far off it is. See POLICE_SHADOWS.)
      const over = policeShadows(
        policeLamp.position.distanceTo(policeLamp.target.position),
        WALL.at - WALL.deep - policeLamp.position.z,
      );
      policeLamp.shadow.bias = over.bias;
      policeLamp.angle = over.spread;
      policeLamp.shadow.camera.near = over.near;
      policeLamp.shadow.camera.far = over.far;
      policeLamp.shadow.camera.updateProjectionMatrix();
    }
    // a searchlight is somewhere off to one side out there, and its light comes in from that side
    toLight.set(KEY.across + KEY.swing * light.sweepX * near, KEY.down, -1).normalize();
    key.position.copy(KEY.aim).addScaledVector(toLight, KEY.from);
    shut.position.set(CITY_WINDOW.x, CITY_WINDOW.y, WINDOW.z).addScaledVector(toLight, SHUT_OUT);
    for (const sheet of lampSheets) sheet.uniforms.uTime.value = time;
    // the sky's light is broad and its stripes are soft; a searchlight's are hard
    key.shadow.radius = 6 - 4 * near;
    // (and what they light, lights the rest of the room a little)
    hemi.color.setRGB(
      light.ambient[0] * 1.6 + 0.5 * police[0] * inSight,
      light.ambient[1] * 1.6 + 0.5 * police[1] * inSight,
      light.ambient[2] * 1.6 + 0.5 * police[2] * inSight,
    );
    // The bars outside the windows stand in all of it: the lamp outside the first (and whatever is going by
    // with its lights on), the street's glow at the second, the police's lamps from wherever they are (the
    // wall is not in the way of those, out there), and on their inner side what light the room has.
    for (const steel of barSteels) {
      const u = steel.uniforms;
      const outside = u.uOutside.value as THREE.Color;
      if (steel.userData.city) {
        outside.setRGB(light.ambient[0], light.ambient[1], light.ambient[2]).multiplyScalar(BARS_LIT.street);
        (u.uOutsideFrom.value as THREE.Vector3).set(0.25, 0.3, -1).normalize();
      } else {
        outside.copy(key.color).multiplyScalar(key.intensity / Math.PI);
        (u.uOutsideFrom.value as THREE.Vector3).copy(toLight);
      }
      outside.r += BARS_LIT.passing * light.flood * COOL.r;
      outside.g += BARS_LIT.passing * light.flood * COOL.g;
      outside.b += BARS_LIT.passing * light.flood * COOL.b;
      (u.uPolice.value as THREE.Color).setRGB(police[0], police[1], police[2]).multiplyScalar(BARS_LIT.police);
      (u.uPoliceAt.value as THREE.Vector3).set(light.policeFrom[0], light.policeFrom[1], light.policeFrom[2]);
      (u.uRoom.value as THREE.Color).copy(hemi.color).multiplyScalar(hemi.intensity * BARS_LIT.room);
    }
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
