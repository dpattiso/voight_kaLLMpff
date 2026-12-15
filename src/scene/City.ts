import * as THREE from 'three';
import { designs } from './craft';
import { CITY_WINDOW, EXAMINER, cityEdge } from './layout';
import { WALL } from './windowPattern';

// The city, out of the second window: the one in the far wall to the left of the machine.
//
// The first window has a lamp outside it and is all light. This one is the other kind: it looks out
// over the city at night, in the rain. From it, going outward:
//
//   the street         a canyon between towers, and traffic in it at several depths, going both ways
//   a tower opposite   close and vast: a dark wall of small lights, in districts, some floors black
//   a gap              and through it the city going back: a tower with a great lit hoarding on it,
//                      a face ten storeys tall; a flying highway beyond that, strung with lamps, with
//                      what is on it going both ways, and now and then one of the police; and a very
//                      long way off the city's floor, lights to the horizon, with the stacks standing
//                      up out of it and burning off their gas
//   another tower      on the other side of the gap, with a sign down its corner
//
// Rain comes down through all of it in sheets, one behind another: each a veil with its own gusts
// crossing it, thin close to and thicker with distance. And the air has a haze in it, which takes
// every colour toward the glow of the sky the further off a thing is: but not so much that the far
// city is lost. It is seen, small and clear, under the weather.
//
// Lengths are the room's. The city is a model of itself, as cities in films are: a storey is
// CITY.storey, a little over a tenth of its true height, and everything is that much nearer than it
// would be. So the tower opposite is a hundred and fifty of the room's units off and reads as a
// hundred and more metres, and all of it is within what the camera draws.

export const CITY = {
  /** How tall a storey is out there, and how long a craft. */
  storey: 4,
  craftLong: 6,
  /** How far out from the window each thing is, along the way the examiner looks through it: the tower opposite, the one beyond the gap, the hoarding, the highway, the far city, the sky. */
  opposite: 150,
  next: 188,
  hoarding: 300,
  highway: 365,
  far: 540,
  sky: 585,
  /** The gap between the two towers, across the view (0 is straight out along it; the more, the further left). */
  gap: [-16, 22] as const,
  /** How far out each sheet of rain hangs, and how much of what is behind it each hides at its thickest. */
  rain: [
    [14, 0.035],
    [45, 0.05],
    [95, 0.07],
    [170, 0.1],
    [260, 0.13],
    [350, 0.16],
    [470, 0.2],
  ] as ReadonlyArray<readonly [number, number]>,
  /** The haze: how far off a thing is half lost in it. */
  hazeHalf: 620,
  /** The colour everything goes toward with distance: the glow of the sky over the city, which is cold. */
  glow: [0.1, 0.14, 0.2] as const,
  /** How many craft are in the street, and how many lights are on the highway (cars, and its own lamps). */
  // (None of its own, now: what flies past the first window flies on past this one, in the one lane.
  // It had a street full of its own, which were never seen at the first window and were too many.)
  craft: 0,
  cars: 150,
  lamps: 44,
  /** How often one of the police goes along the highway with its lamps going, in seconds: least and most. */
  police: [90, 120] as const,
  /** How often something leaves the highway and goes down into the city, least and most; and how many can be doing it at once. */
  leaves: [5, 16] as const,
  leaving: 6,
};

/** The hoarding: how many storeys tall, how wide for its height, how high its foot is, and how long its picture takes to come round. */
export const HOARDING = {
  storeys: 10,
  shape: 0.44,
  foot: 7,
  loop: 20,
  /**
   * The photographs it shows, one for each time round and then the other (see public/city/CREDITS.txt
   * for whose they are): the file, and where in the picture the face is and the neck under it (0..1
   * across, and up from its foot), which is what the picture is closed in on and tipped about.
   */
  photos: [
    { file: 'city/hoarding.jpg', face: [0.48, 0.74], neck: [0.53, 0.56] },
    { file: 'city/hoarding-2.jpg', face: [0.49, 0.81], neck: [0.5, 0.71] },
    { file: 'city/hoarding-3.jpg', face: [0.5, 0.59], neck: [0.51, 0.45] },
  ] as ReadonlyArray<{ file: string; face: readonly [number, number]; neck: readonly [number, number] }>,
};

/**
 * The stacks in the far city that burn off gas: where each is across that picture (the room's units,
 * from its middle: the more, the further right) and how tall it stands above the horizon.
 */
export const FLARES: ReadonlyArray<readonly [number, number, number]> = [
  // (and how near each is, of those there are: 1 the nearest .. the less, the further off and the smaller)
  // (A row of them, along one line of ground a long way behind the nearer pyramid, from one side of
  // the view to the other: none stands higher than the pyramid, so those behind it are hidden by it,
  // and the rest are seen to either side of it and over its low wings.)
  [-15, 9.4, 0.7],
  [-5, 11.5, 1.0],
  [5, 8.2, 0.55],
  [14, 10.4, 0.85],
  [24, 7.4, 0.45],
  [33, 9.9, 0.75],
  [43, 8.6, 0.6],
  [52, 11, 0.95],
  [62, 7.8, 0.5],
  [72, 9, 0.65],
];
/**
 * How the stacks flare: how big a flame is on the nearest of them (least and most, in the room's
 * units: under a metre of the city's model, a long way off), how often each one flares (least and
 * most, in seconds), and for how long at the least and the most.
 */
export const FLARE = { big: [0.55, 0.85] as const, every: [10, 20] as const, lasts: [2, 4.5] as const };
/**
 * The nearer of the two pyramids in the far city: where its middle is across that picture, how tall
 * it stands above the horizon, and how wide it is to either side of its middle at its foot and at
 * its flat top. (The further one is the same, smaller, and off to the right.) It is a long way
 * back: beyond the far city's own towers, and well into the haze.
 */
export const PYRAMID = { x: 30, tall: 17, foot: 27, top: 7.5 };
/** How much of the far city the haze takes, over and above what it takes of nearer things: a quarter and more. */
export const FAR_HAZE = 0.3;
/**
 * How far above the horizon the pyramids and the stacks stand (on a plinth, and on high ground): they
 * were on the horizon itself, which from the examiner's seat is low in the window, behind a bar of it.
 */
export const FAR_RISE = 15;
/** The blocks of the far city: how many rows, how much smaller each is drawn than the one in front, how far under the horizon the nearest stands, and how wide a plot is. */
export const BLOCKS = { rows: 13, nearer: 0.74, foot: 96, wide: 21 };

/**
 * The neon advert on the tower beyond the gap. A made-up tea house: its name (Lucky Rabbit Tea), the
 * same in Roman letters for the foot of the sign, how big the sign along the wall is and the blade
 * that stands out from it (wide and tall, in the room's units), how high their middles are, how
 * bright the tubes are, and how long each of its two pictures is lit.
 */
export const NEON = {
  name: '幸運兔茶',
  latin: 'XINGYUN TU CHA',
  wall: [56, 21] as const,
  blade: [5.4, 16.2] as const,
  high: 19,
  bright: 2.4,
  beat: 0.85,
};

/**
 * One of the advert's two pictures, as a sheet of lit tubes on black: the mascot (a rabbit with a cup
 * of tea, which winks and drops an ear in the second picture, while the steam off its cup changes
 * sides), the name, and a tube round the edge. wall: laid out along a wall, the rabbit first; blade:
 * stood on end, the rabbit at the top.
 */
function neonSign(layout: 'wall' | 'blade', frame: 0 | 1): THREE.Texture {
  const canvas = document.createElement('canvas');
  const [w, h] = layout === 'wall' ? [2048, 768] : [384, 1152];
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  g.lineCap = g.lineJoin = 'round';
  /** A tube: its glow, the tube, and the hot line down the middle of it. */
  const tube = (colour: string, thick: number, path: () => void) => {
    for (const [width, alpha, blur, ink] of [
      [thick * 2.4, 0.35, thick * 3, colour],
      [thick, 1, thick * 1.2, colour],
      [thick * 0.35, 0.9, 0, '#ffffff'],
    ] as const) {
      g.save();
      g.globalAlpha = alpha;
      g.strokeStyle = ink;
      g.shadowColor = colour;
      g.shadowBlur = blur;
      g.lineWidth = width;
      g.beginPath();
      path();
      g.stroke();
      g.restore();
    }
  };
  const PINK = '#ff3fa0',
    CYAN = '#3fe8ff',
    GOLD = '#ffd23f',
    WHITE = '#fff2e0';
  // the tube round the edge: lit in alternate lengths, which change places
  const inset = 26;
  const lengths = 28;
  for (let i = 0; i < lengths; i++) {
    if ((i + frame) % 2) continue;
    const around = (k: number): [number, number] => {
      const along = ((k % 1) + 1) % 1,
        edge = 2 * (w - 2 * inset) + 2 * (h - 2 * inset);
      let at = along * edge;
      if (at < w - 2 * inset) return [inset + at, inset];
      at -= w - 2 * inset;
      if (at < h - 2 * inset) return [w - inset, inset + at];
      at -= h - 2 * inset;
      if (at < w - 2 * inset) return [w - inset - at, h - inset];
      return [inset, h - inset - (at - (w - 2 * inset))];
    };
    tube(CYAN, 9, () => {
      for (let k = 0; k <= 8; k++) {
        const [x, y] = around((i + (0.85 * k) / 8) / lengths);
        if (k === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
    });
  }
  // the rabbit
  const rabbit = (cx: number, cy: number, r: number) => {
    const thick = r * 0.075;
    // its ears: up, and in the second picture one of them dropped over
    tube(WHITE, thick, () => g.ellipse(cx - r * 0.42, cy - r * 1.45, r * 0.2, r * 0.62, -0.12, 0, 7));
    if (frame === 0) tube(WHITE, thick, () => g.ellipse(cx + r * 0.42, cy - r * 1.45, r * 0.2, r * 0.62, 0.12, 0, 7));
    else tube(WHITE, thick, () => g.ellipse(cx + r * 0.78, cy - r * 1.05, r * 0.2, r * 0.6, 1.05, 0, 7));
    tube(PINK, thick * 0.7, () => g.ellipse(cx - r * 0.42, cy - r * 1.4, r * 0.07, r * 0.36, -0.12, 0, 7));
    // its head: wider than it is tall
    tube(WHITE, thick, () => g.ellipse(cx, cy, r, r * 0.86, 0, 0, 7));
    // its eyes: two round ones, and in the second picture one of them a wink
    tube(GOLD, thick * 1.5, () => g.arc(cx - r * 0.4, cy - r * 0.08, r * 0.045, 0, 7));
    if (frame === 0) tube(GOLD, thick * 1.5, () => g.arc(cx + r * 0.4, cy - r * 0.08, r * 0.045, 0, 7));
    else
      tube(GOLD, thick, () => {
        g.moveTo(cx + r * 0.27, cy - r * 0.02);
        g.lineTo(cx + r * 0.4, cy - r * 0.16);
        g.lineTo(cx + r * 0.53, cy - r * 0.02);
      });
    // its cheeks, its nose, and its mouth
    for (const side of [-1, 1])
      tube(PINK, thick * 0.8, () => g.ellipse(cx + side * r * 0.62, cy + r * 0.22, r * 0.13, r * 0.07, 0, 0, 7));
    tube(PINK, thick * 0.8, () => {
      g.moveTo(cx - r * 0.16, cy + r * 0.2);
      g.quadraticCurveTo(cx - r * 0.08, cy + r * 0.36, cx, cy + r * 0.2);
      g.quadraticCurveTo(cx + r * 0.08, cy + r * 0.36, cx + r * 0.16, cy + r * 0.2);
    });
    // its cup of tea, and the steam off it, which changes sides
    const cupX = cx,
      cupY = cy + r * 1.22;
    tube(CYAN, thick, () => {
      g.moveTo(cupX - r * 0.36, cupY - r * 0.14);
      g.lineTo(cupX - r * 0.28, cupY + r * 0.22);
      g.lineTo(cupX + r * 0.28, cupY + r * 0.22);
      g.lineTo(cupX + r * 0.36, cupY - r * 0.14);
      g.closePath();
    });
    for (const k of [-1, 0, 1]) {
      const lean = (frame ? 1 : -1) * r * 0.07;
      tube(GOLD, thick * 0.6, () => {
        g.moveTo(cupX + k * r * 0.17, cupY - r * 0.2);
        g.quadraticCurveTo(cupX + k * r * 0.17 + lean, cupY - r * 0.3, cupX + k * r * 0.17, cupY - r * 0.38);
      });
    }
  };
  // the name: each character a tube round its strokes
  const lettering =
    "'Microsoft JhengHei', 'PingFang TC', 'Noto Sans TC', 'Noto Sans CJK TC', 'Microsoft YaHei', sans-serif";
  const character = (text: string, x: number, y: number, size: number, colour: string) => {
    g.save();
    g.font = `900 ${size}px ${lettering}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const [width, alpha, blur, ink] of [
      [size * 0.09, 0.4, size * 0.16, colour],
      [size * 0.04, 1, size * 0.06, colour],
      [size * 0.012, 0.9, 0, '#ffffff'],
    ] as const) {
      g.globalAlpha = alpha;
      g.strokeStyle = ink;
      g.shadowColor = colour;
      g.shadowBlur = blur;
      g.lineWidth = width;
      g.strokeText(text, x, y);
    }
    g.restore();
  };
  const name = [...NEON.name];
  if (layout === 'wall') {
    rabbit(330, 372, 150);
    name.forEach((c, i) => character(c, 800 + i * 330, 330, 300, i % 2 ? GOLD : PINK));
    g.save();
    g.font = `700 74px ${lettering}`;
    g.textAlign = 'center';
    g.fillStyle = CYAN;
    g.shadowColor = CYAN;
    g.shadowBlur = 18;
    g.globalAlpha = frame ? 1 : 0.75;
    g.fillText(NEON.latin.split('').join(' '), 1295, 640);
    g.restore();
  } else {
    rabbit(192, 250, 92);
    name.forEach((c, i) => character(c, 192, 500 + i * 172, 168, i % 2 ? GOLD : PINK));
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** How much of a thing so far off is lost in the haze: 0 none .. 1 all of it. */
export function hazeAt(far: number): number {
  // (little of it close to, and then it gathers: the near tower is dark and sharp, the far ones are pale shapes)
  return 1 - Math.exp(-Math.LN2 * (Math.max(far, 0) / CITY.hazeHalf) ** 1.7);
}

const vertex = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
uniform mat4 uCity;       // from the room's measure to the city's own (in which it is built square: out along -x, and z across)
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = (uCity * world).xyz;
  vNormal = normalize(mat3(uCity) * mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const noise = /* glsl */ `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hash1(float p) { return fract(sin(p * 91.345) * 47453.5453); }
float soft(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
`;

// A tower's face. It is a dark mass, and what is seen of it is its lights: small, most of them a cold
// white and some warm, never evenly spread. Whole districts of the face are lit and whole districts
// dark; a floor in every so many is plant, black but for a sodium lamp or two; piers run up it between
// the bays, and nothing is lit on a pier. Seen from far off, where a window is smaller than the
// picture can draw, it is a glimmer with a few bright points left in it.
const towerFragment = /* glsl */ `
precision highp float;
${noise}
uniform float uSeed;
uniform vec2 uCell;       // a window's bay: how wide, and a storey
uniform float uLit;       // how many of its windows are lit, where it is lit at all
uniform vec3 uBody;
uniform vec3 uWarm;
uniform vec3 uCool;
uniform vec3 uNeon;
uniform float uBands;     // a line of neon every so many storeys (0 none)
uniform vec2 uFrame;      // a pier every so many bays, and a floor of plant every so many storeys
uniform vec4 uSign;       // a sign down its face: where along it, its foot, how wide and how tall (nothing, if no width)
uniform vec3 uSignCol;
uniform float uTime;
uniform float uHaze;
uniform vec3 uGlow;
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  if (abs(vNormal.y) > 0.5) {
    // a roof: dark, with a rim of lamps round its edge
    vec2 r = vec2(vWorld.x, vWorld.z);
    float rim = step(0.86, hash(floor(r * 0.5))) * step(0.5, soft(r * 0.02));
    gl_FragColor = vec4(mix(uBody * 0.6 + rim * uWarm * 0.4, uGlow, uHaze), 1.0);
    return;
  }
  // along the face, and up it
  vec2 f = vec2(abs(vNormal.x) > 0.5 ? vWorld.z : vWorld.x, vWorld.y);
  vec2 bay = f / uCell;
  vec2 cell = floor(bay), in_ = fract(bay);
  float small = max(fwidth(bay.x), fwidth(bay.y));            // how much of a bay a pixel takes in
  // its frame: the piers, and the floors of plant
  float pier = step(abs(fract(cell.x / uFrame.x) - 0.5), 0.5 / uFrame.x);
  float plant = step(fract((cell.y + floor(uSeed)) / uFrame.y), 0.99 / uFrame.y);
  // where it is lit: in districts, a few tens of bays across
  float district = smoothstep(0.34, 0.72, soft(cell * vec2(0.045, 0.03) + uSeed) * 0.7 + 0.3 * soft(cell * vec2(0.19, 0.11) + 3.0 * uSeed));
  float lit = step(1.0 - uLit * (0.12 + 1.5 * district), hash(cell + uSeed)) * (1.0 - pier) * (1.0 - plant);
  // (a strip of window, not the whole bay; and most are dim, a few bright)
  float pane = smoothstep(0.18, 0.26, in_.x) * smoothstep(0.82, 0.74, in_.x) * smoothstep(0.3, 0.38, in_.y) * smoothstep(0.7, 0.62, in_.y);
  float bright = hash(cell * 3.1 + 2.0);
  vec3 lamp = mix(uCool, uWarm, step(0.74, hash(cell * 1.7 + uSeed))) * (0.25 + 2.6 * bright * bright * bright);
  // (a few flicker: a screen on in a dark room)
  lamp *= 1.0 - 0.6 * step(0.95, hash(cell + 9.0)) * step(0.5, soft(vec2(uTime * 6.0, cell.x + cell.y * 7.0)));
  // What is at the window. A third have curtains, drawn part of the way from either side: the light
  // comes between them and, dimmer and warmer, through them. Some have a blind, and are lit in
  // stripes; some a shade pulled part of the way down; a few are a screen's blue and nothing else;
  // and the rest are bare.
  vec2 inPane = (in_ - vec2(0.5, 0.5)) / vec2(0.3, 0.18);     // -1..1 across the pane, and up it
  float dressed = hash(cell * 5.3 + 17.0);
  float drawn = 0.15 + 0.7 * hash(cell + 41.0);               // how far the curtains are drawn, or the shade is down
  float curtain = step(dressed, 0.34) * smoothstep(1.0 - drawn - 0.08, 1.0 - drawn + 0.08, abs(inPane.x));
  lamp = mix(lamp, lamp * vec3(0.42, 0.3, 0.2) * (0.8 + 0.2 * sin(inPane.x * 40.0)), curtain);
  float blind = step(0.34, dressed) * step(dressed, 0.54);
  lamp *= mix(1.0, 0.3 + 0.7 * smoothstep(-0.2, 0.5, sin(inPane.y * 16.0)), blind);
  float shade = step(0.54, dressed) * step(dressed, 0.7) * smoothstep(-0.08, 0.08, inPane.y - (1.0 - 2.0 * drawn));
  lamp = mix(lamp, lamp * vec3(0.5, 0.42, 0.3), shade);
  float screen = step(0.93, dressed);
  lamp = mix(lamp, vec3(0.3, 0.5, 1.0) * (0.5 + 0.7 * soft(vec2(uTime * 3.0 + cell.x, cell.y))), screen);
  // (and there is somebody standing at one window in a hundred)
  float somebody = step(0.99, hash(cell * 2.1 + 3.0)) * smoothstep(0.34, 0.26, length(vec2(inPane.x * 1.6, inPane.y + 0.55)));
  lamp *= 1.0 - 0.85 * somebody;
  // the plant floors have a lamp here and there, sodium yellow, and are otherwise the darkest thing on it
  float sodium = plant * step(0.9, hash(cell + 31.0)) * smoothstep(0.42, 0.3, length(in_ - 0.5));
  // the wet stone itself: darker on the piers, and streaked
  vec3 stone = uBody * (0.55 + 0.6 * soft(vec2(f.x * 0.9, f.y * 0.05) + uSeed)) * (1.0 - 0.45 * pier) * (1.0 - 0.6 * plant);
  // Its skin: the slab of each floor shows as a paler line across the bays, the sill under each window
  // as a darker one; it is cast in panels, some of them a shade off the rest; rain has run down it
  // from every ledge and left it streaked; and it is wet, and holds a little of the sky's glow.
  stone *= 1.0 + 0.9 * step(in_.y, 0.1) - 0.35 * step(0.1, in_.y) * step(in_.y, 0.26);
  stone *= 0.8 + 0.4 * hash(floor(bay / vec2(4.0, 3.0)) + uSeed);
  stone *= 1.0 - 0.5 * smoothstep(0.55, 0.85, soft(vec2(f.x * 1.3 + uSeed, f.y * 0.09))) * soft(vec2(f.x * 5.0, f.y * 0.3));
  stone += uGlow * 0.05 * (0.4 + 0.6 * soft(vec2(f.x * 0.25, f.y * 0.6 + uSeed))) * (1.0 - pier);
  vec3 close = stone + pane * lit * lamp + sodium * vec3(1.0, 0.62, 0.2) * 1.6;
  // too far off for windows: their glimmer, and the brightest of them still points
  vec2 block = floor(bay / 3.0);
  float point = step(0.965 - 0.05 * uLit * district, hash(block + uSeed)) * smoothstep(0.75, 0.2, length(fract(bay / 3.0) - 0.5));
  vec3 far = uBody * 0.8 + 0.05 * uLit * (0.2 + district) * mix(uCool, uWarm, 0.3) + point * mix(uCool, uWarm, step(0.7, hash(block))) * 0.9;
  vec3 col = mix(close, far, smoothstep(0.35, 1.2, small));
  if (uBands > 0.5) {
    // (a line of it, a hand's breadth of tube, at the foot of that storey)
    float storey = f.y / (uCell.y * uBands);
    float band = smoothstep(0.02, 0.008, abs(fract(storey) - 0.5)) * step(0.45, hash1(floor(storey) + uSeed));
    col += band * uNeon * (0.5 + 0.15 * sin(uTime * 1.7 + floor(storey))) * (1.0 - smoothstep(0.6, 2.0, small));
  }
  if (uSign.z > 0.0 && abs(vNormal.x) > 0.5) {
    vec2 s = (f - uSign.xy) / uSign.zw;
    if (s.x > 0.0 && s.x < 1.0 && s.y > 0.0 && s.y < 1.0) {
      // a sign of nobody's: blocks of light that crawl down it, a column at a time
      float column = floor(s.x * 4.0);
      float crawl = s.y * 26.0 + uTime * (0.6 + 0.5 * hash1(column));
      vec2 inBlock = fract(vec2(s.x * 4.0, crawl));
      float on = step(0.42, hash(vec2(column, floor(crawl)) + uSeed)) * step(0.12, inBlock.x) * step(inBlock.x, 0.88) * step(0.18, inBlock.y) * step(inBlock.y, 0.82);
      col = mix(col * 0.3, uSignCol * (0.2 + 1.5 * on), 0.92);
    }
  }
  gl_FragColor = vec4(mix(col, uGlow, uHaze), 1.0);
}
`;

// The hoarding: a wall of lamps ten storeys tall, in rows, with a picture on it that moves. The
// picture is a photograph (one of two, turn about: see public/city/CREDITS.txt), and what moves is
// the camera on it and the air in it: see photograph(), below. Until the photograph has been
// fetched, and wherever there is none to fetch, there is a drawn face in its place: somebody of no
// particular name, who looks along the street one way and then the other, smiles, lets their eyes
// close and open. Either comes round every twenty seconds. Under
// the face a bar of the advertiser's colour goes across, with the maker's mark on it (a mark of
// nobody's). The lamps are a warm white and the lips are red, as such lamps do it; and round its
// edge a row of bulbs is always lit.
const hoardingFragment = /* glsl */ `
precision highp float;
${noise}
uniform float uTime;
uniform float uLoop;
uniform float uShape;     // its width over its height
uniform float uHaze;
uniform vec3 uGlow;
uniform sampler2D tPhoto; // the photographs it shows, when it has them (and until they have come, a drawn face)
uniform sampler2D tPhoto2;
uniform sampler2D tPhoto3;
uniform float uPhoto;
uniform vec4 uFaces[3];   // where the face is in each photograph (xy), and the neck under it (zw)
varying vec2 vUv;
float oval(vec2 p, vec2 r) { return length(p / r) - 1.0; }
// The photograph, as the hoarding shows it. A still picture on a wall that size would be a poster:
// so the camera on it moves. It closes in on the face and backs off again, drifting as it goes; the
// head tips a little one way and the other, about the neck; and the hair, which was blowing when the
// picture was taken, blows. Nothing of the face itself is altered. t: 0..1 through its loop.
vec3 photograph(vec2 uv, float t, float which) {
  vec4 faceIs = which < 0.5 ? uFaces[0] : which < 1.5 ? uFaces[1] : uFaces[2];
  vec2 FACE = faceIs.xy, NECK = faceIs.zw;
  float closer = 1.0 + 0.2 * (0.5 - 0.5 * cos(6.2832 * t));
  vec2 p = FACE + (uv - FACE) / closer + vec2(0.012 * sin(6.2832 * 2.0 * t), 0.008 * sin(6.2832 * 3.0 * t + 1.0));
  // (the tip of the head: nothing below the neck goes with it)
  float tip = 0.028 * sin(6.2832 * t + 0.7) * smoothstep(-0.02, 0.2, p.y - NECK.y);
  vec2 d = p - NECK;
  p = NECK + vec2(cos(tip) * d.x - sin(tip) * d.y / uShape, sin(tip) * d.x * uShape + cos(tip) * d.y);
  // (the hair: the further out from the face, the more it moves)
  float out_ = smoothstep(0.15, 0.4, length((p - FACE) * vec2(uShape, 1.0))) * smoothstep(0.38, 0.5, p.y);
  p += out_ * vec2(0.016, 0.006) * vec2(sin(p.y * 21.0 + 6.2832 * 5.0 * t), cos(p.x * 17.0 - 6.2832 * 4.0 * t));
  p = clamp(p, 0.002, 0.998);
  return which < 0.5 ? texture2D(tPhoto, p).rgb : which < 1.5 ? texture2D(tPhoto2, p).rgb : texture2D(tPhoto3, p).rgb;
}
// How bright the picture is at a place (x), and how red (y: the lips). t: 0..1 through its loop.
vec2 picture(vec2 uv, float t) {
  // the head: it turns a little one way and the other, and tips
  float turn = 0.5 * sin(6.2832 * t) + 0.22 * sin(6.2832 * 3.0 * t + 1.0);
  float tip = 0.03 * sin(6.2832 * 2.0 * t + 0.7);
  vec2 p = (uv - vec2(0.5 + 0.03 * turn, 0.56 + tip)) * vec2(uShape, 1.0) / 0.6;   // the face fills most of it
  // (features slide across the head as it turns, the nearer ones further)
  vec2 q = vec2(p.x - 0.07 * turn, p.y);
  float shade = 0.07;                                                             // the dark behind
  // hair: a dark mass round the head, cut straight at the jaw
  float hair = smoothstep(0.05, -0.02, oval(p - vec2(0.0, 0.05), vec2(0.46, 0.56))) * step(-0.36, p.y);
  shade = mix(shade, 0.12 + 0.05 * soft(p * vec2(30.0, 4.0)), hair);
  // neck and shoulders
  float neck = smoothstep(0.02, -0.02, abs(p.x + 0.02 * turn) - 0.13) * step(p.y, -0.3);
  shade = mix(shade, 0.42, neck);
  float shoulders = smoothstep(0.03, -0.03, oval(p - vec2(0.0, -0.9), vec2(0.62, 0.3)));
  shade = mix(shade, 0.2, shoulders);
  // the face, lit from one side: it is brighter toward the light and falls away round the cheek
  float skin = smoothstep(0.03, -0.02, oval(p - vec2(0.0, -0.02), vec2(0.34, 0.43)));
  float round_ = 0.62 + 0.26 * (0.5 - (p.x - 0.2 * turn) * 1.1) - 0.5 * pow(max(oval(p, vec2(0.34, 0.43)) + 1.0, 0.0), 6.0);
  shade = mix(shade, clamp(round_, 0.25, 0.95), skin);
  // a fringe across the brow
  float fringe = skin * smoothstep(0.24, 0.3, p.y + 0.03 * sin(p.x * 26.0));
  shade = mix(shade, 0.13, fringe);
  // the eyes: they shut and open (twice in the loop, and once slowly), and look along the street
  float shut = max(max(smoothstep(0.04, 0.0, abs(t - 0.18)), smoothstep(0.04, 0.0, abs(t - 0.62))), smoothstep(0.1, 0.0, abs(t - 0.86)));
  float glance = 0.5 * sin(6.2832 * t + 0.6) + 0.3 * sin(6.2832 * 4.0 * t);
  float red = 0.0;
  for (int i = 0; i < 2; i++) {
    float side = i == 0 ? -1.0 : 1.0;
    vec2 e = q - vec2(side * 0.135, 0.07);
    float open = mix(0.045, 0.004, shut);
    float lids = oval(e, vec2(0.085, open));
    float eye = smoothstep(0.08, -0.08, lids);
    shade = mix(shade, 0.92, eye * skin);
    float iris = smoothstep(0.034, 0.026, length(e - vec2(0.03 * glance, 0.0))) * step(lids, 0.0);
    shade = mix(shade, 0.1, iris);
    // the lid's line over it, the lashes, and the brow
    shade = mix(shade, 0.1, skin * smoothstep(0.012, 0.004, abs(e.y - open * sqrt(max(1.0 - e.x * e.x / 0.0072, 0.0)) - 0.004)) * step(abs(e.x), 0.09));
    shade = mix(shade, 0.16, skin * smoothstep(0.014, 0.006, abs(e.y - 0.1 + 0.6 * e.x * e.x * 3.0 - 0.02 * side * e.x)) * step(abs(e.x), 0.1));
  }
  // the nose: a shadow down one side of it, and under it
  shade -= 0.16 * skin * smoothstep(0.03, 0.0, abs(q.x - 0.02 - 0.03 * turn)) * smoothstep(0.06, -0.05, q.y) * smoothstep(-0.16, -0.09, q.y);
  shade -= 0.2 * skin * smoothstep(0.03, 0.0, length((q - vec2(0.0, -0.125)) * vec2(0.5, 1.0)));
  // the mouth: it smiles for a part of the loop, and parts
  float smile = smoothstep(0.3, 0.42, t) * smoothstep(0.62, 0.5, t);
  vec2 m = q - vec2(0.0, -0.225);
  m.y += 0.9 * smile * m.x * m.x;
  float lips = smoothstep(0.012, -0.008, oval(m, vec2(0.095 + 0.02 * smile, 0.036)));
  float parted = smoothstep(0.006, -0.004, oval(m + vec2(0.0, 0.002), vec2(0.07, 0.006 + 0.012 * smile)));
  red = lips * skin * (1.0 - parted);
  shade = mix(shade, 0.62, lips * skin);
  shade = mix(shade, 0.9 * smile + 0.08, parted * skin);
  // the advertiser's bar across the foot of it, and the mark on that: a ring, and three bars beside it
  float bar = step(uv.y, 0.13) * step(0.03, uv.y);
  vec2 b = (uv - vec2(0.24, 0.08)) * vec2(uShape, 1.0);
  float mark = smoothstep(0.006, 0.0, abs(length(b) - 0.022));
  for (int i = 0; i < 3; i++) mark = max(mark, step(abs(b.x - 0.07 - 0.04 * float(i)), 0.012) * step(abs(b.y), 0.022 - 0.006 * float(i)));
  float sweep = 0.5 + 0.5 * sin(uv.x * 9.0 - 6.2832 * 3.0 * t);
  shade = mix(shade, mix(0.2 + 0.25 * sweep, 1.0, mark), bar);
  red *= 1.0 - bar;
  return vec2(clamp(shade, 0.0, 1.0), red);
}
void main() {
  float t = fract(uTime / uLoop);
  // it is made of lamps, in rows: so many across, and the picture is no finer than they are
  vec2 lamps = vec2(72.0, floor(72.0 / uShape));
  vec2 at = vUv * lamps;
  vec2 lampAt = (floor(at) + 0.5) / lamps;
  vec2 seen = picture(lampAt, t);
  // (one photograph for a loop, the other for the next, and so on: and between them the lamps go dark for a moment)
  float which = mod(floor(uTime / uLoop), 3.0);
  vec3 photo = uPhoto > 0.5 ? photograph(lampAt, t, which) : vec3(0.0);
  float changing = smoothstep(0.0, 0.025, t) * smoothstep(1.0, 0.975, t);
  vec2 in_ = fract(at) - 0.5;
  float small = max(fwidth(at.x), fwidth(at.y));
  // each lamp a short bar of light, with dark between the rows (and, too far off to draw them, their sum)
  float lamp = mix(smoothstep(0.5, 0.32, abs(in_.x)) * smoothstep(0.34, 0.2, abs(in_.y)), 0.42, smoothstep(0.3, 1.0, small));
  vec3 col = mix(vec3(1.0, 0.82, 0.52), vec3(1.0, 0.16, 0.1), seen.y) * seen.x * seen.x * lamp * 3.4;
  if (uPhoto > 0.5) {
    // Its lamps are warm, and it shows a photograph as such a wall does: mostly by how bright each lamp
    // is, with what colour the lamps can give laid over that (the reds best). And under the picture the
    // advertiser's bar goes across as before, with the mark on it.
    float tone = dot(photo, vec3(0.3, 0.55, 0.15));
    vec3 shown = mix(vec3(1.0, 0.84, 0.58) * tone, photo * vec3(1.05, 0.9, 0.72), 0.5);
    shown *= 0.25 + 0.75 * tone;
    float bar = step(lampAt.y, 0.13) * step(0.03, lampAt.y);
    col = mix(shown * lamp * 3.0 * changing, col, bar);
  }
  // it is hung in panels: a dark seam between them
  vec2 panel = abs(fract(vUv * vec2(3.0, 5.0)) - 0.5);
  col *= 1.0 - 0.5 * smoothstep(0.492, 0.498, max(panel.x, panel.y));
  // and the bulbs round its edge
  vec2 border = min(vUv, 1.0 - vUv) * vec2(uShape, 1.0);
  float along = border.x < border.y ? vUv.y : vUv.x * uShape;
  float bulb = smoothstep(0.012, 0.004, min(border.x, border.y) - 0.006) * smoothstep(0.35, 0.15, abs(fract(along * 46.0) - 0.5));
  col += bulb * vec3(1.0, 0.86, 0.6) * 2.2;
  gl_FragColor = vec4(mix(col, uGlow, uHaze * 0.6), 1.0);
}
`;

// The far city, as one picture a long way back. The examiner's eye is level with its horizon. Below
// that line is the city's floor seen from this height: lights, thousands, in the streets' own
// rows, smaller and closer together the further off until they are a glow along the horizon. On the
// horizon and standing up out of it: the dark shapes of the furthest towers; the stacks, each with
// a red lamp, and some of them burning off gas in a flame that comes and goes; and two great
// terraced blocks, each sending a beam of light up into the weather. Above it the sky, which is
// cloud lit from below, and dark overhead.
const farFragment = /* glsl */ `
precision highp float;
${noise}
uniform float uTime;
uniform vec3 uGlow;
uniform float uHorizon;   // how far up the picture the horizon is
uniform vec2 uSize;       // how wide and tall the picture is, in the room's units
varying vec2 vUv;
// The stacks that burn off gas: where each is across the picture, how tall it stands above the
// horizon, and its own number (which settles its size, its time and its way of burning). They are
// behind everything, at ten different distances (FLARE_NEAR: 1 the nearest), and none of them stands
// where the pyramid is: the first four are in what the examiner sees between the towers, beside it.
#define FLARES ${FLARES.length}
// (how big a flame is, least and most; how often a stack flares, least and most, in seconds; and for how long)
const vec2 FLARE_BIG = vec2(${FLARE.big[0].toFixed(2)}, ${FLARE.big[1].toFixed(2)});
const vec2 FLARE_EVERY = vec2(${FLARE.every[0].toFixed(1)}, ${FLARE.every[1].toFixed(1)});
const vec2 FLARE_LASTS = vec2(${FLARE.lasts[0].toFixed(1)}, ${FLARE.lasts[1].toFixed(1)});
// The nearer pyramid: where its middle is across the picture, how tall it is, and how wide to either side at its foot and at its top.
const vec4 PYRAMID = vec4(${PYRAMID.x.toFixed(1)}, ${PYRAMID.tall.toFixed(1)}, ${PYRAMID.foot.toFixed(1)}, ${PYRAMID.top.toFixed(1)});
const vec3 FLARE_AT[FLARES] = vec3[FLARES](${FLARES.map(([x, y], n) => `vec3(${x.toFixed(1)}, ${y.toFixed(1)}, ${(n * 7.3 + 1.9).toFixed(1)})`).join(', ')});
const float FLARE_NEAR[FLARES] = float[FLARES](${FLARES.map(([, , near]) => near.toFixed(2)).join(', ')});
// The city's blocks: how many rows of them, how much smaller each row is drawn than the one in
// front of it, how far under the horizon the nearest stands, and how wide a block's plot is.
#define BLOCK_ROWS ${BLOCKS.rows}
const float BLOCK_NEARER = ${BLOCKS.nearer.toFixed(3)};
const float BLOCK_FOOT = ${BLOCKS.foot.toFixed(1)};
const float BLOCK_WIDE = ${BLOCKS.wide.toFixed(1)};
// How much of the far view the haze takes.
const float FAR_HAZE = ${FAR_HAZE.toFixed(2)};
// How far above the horizon the pyramids and the stacks are lifted, to be seen over what is in front of them.
const float FAR_RISE = ${FAR_RISE.toFixed(1)};
void main() {
  vec2 p = vec2((vUv.x - 0.5) * uSize.x, (vUv.y - uHorizon) * uSize.y);   // across, and above the horizon
  // the sky: cold cloud, lit warm from under along the horizon
  float low = exp(-max(p.y, 0.0) / 34.0);
  float cloud = 0.55 + 0.6 * soft(vec2(p.x * 0.006 + uTime * 0.003, p.y * 0.03));
  vec3 col = uGlow * (0.22 + 0.9 * low * cloud) + vec3(0.2, 0.1, 0.045) * exp(-max(p.y, 0.0) / 9.0);
  if (p.y < 0.0) {
    // Under the horizon: the ground between the city's blocks, which is dark, with the glow of its
    // streets in it where they are too far off to be told apart.
    float away = 900.0 / max(-p.y, 0.05);
    float lit = 0.35 + 0.65 * smoothstep(0.3, 0.7, soft(vec2(p.x * away / 700.0, away * 0.07)));
    vec3 ground = vec3(0.004, 0.006, 0.01) + vec3(0.5, 0.4, 0.26) * 0.22 * lit * exp(p.y / 10.0);
    col = mix(ground, col, exp(p.y / 2.2));
  }
  // The stacks, and the gas they burn off. They are the furthest things there are: ten of them, each
  // at its own distance, so that one is a plain dark line with a red lamp at its head and another is
  // a hair, low on the horizon and half lost in the haze. Each flares in its own time, every ten to
  // twenty seconds, and in its own way: one stands a flame up for a few seconds and lets it go; one
  // keeps a small flame always and now and then feeds it; one flares twice, quickly. The flame never
  // leaves its stack. They are small and, while they last, very bright.
  for (int i = 0; i < FLARES; i++) {
    vec3 stackIs = FLARE_AT[i];                         // where across, how tall, and its own number
    float near = FLARE_NEAR[i];
    float mine = stackIs.z;
    vec2 head = p - stackIs.xy - vec2(0.0, FAR_RISE);
    float seenThrough = 0.35 + 0.65 * near;             // (the further, the more haze it is seen through)
    float stack = smoothstep(0.3 * near, 0.1 * near, abs(head.x)) * step(head.y, 0.0) * step(-4.0, p.y);
    col = mix(col, mix(uGlow * 0.5, vec3(0.006, 0.008, 0.012), near), stack * 0.9);
    col += seenThrough * vec3(1.8, 0.14, 0.06) * smoothstep(0.5 * near, 0.13 * near, length(head)) * step(0.0, sin(uTime * 2.0 + mine * 2.3));
    float big = near * (FLARE_BIG.x + (FLARE_BIG.y - FLARE_BIG.x) * hash1(mine + 3.0));    // how big its flame is
    // (when it flares: once in its own ten to twenty seconds, for its own two to four)
    float every = mix(FLARE_EVERY.x, FLARE_EVERY.y, hash1(mine + 5.0));
    float lasts = mix(FLARE_LASTS.x, FLARE_LASTS.y, hash1(mine + 11.0));
    float into = fract(uTime / every + hash1(mine + 7.0)) * every;                // seconds since it last began to
    float burning = smoothstep(0.0, 0.35, into) * smoothstep(lasts, lasts - 1.0, into);
    float kind = hash1(mine + 9.0);
    // (the one that flares twice: a gap in the middle of it)
    if (kind > 0.66) burning *= 1.0 - smoothstep(0.12, 0.0, abs(into / lasts - 0.5));
    // (the one that always has a small flame, guttering)
    if (kind < 0.33) burning = max(burning, 0.22 + 0.12 * soft(vec2(uTime * 1.3, mine)));
    vec2 flame = (head - vec2(0.0, 0.3 * near)) / big;
    flame.x += 0.7 * (soft(vec2(flame.y * 0.9 - uTime * 3.0, mine)) - 0.5) * (0.4 + 0.3 * flame.y);
    float body = smoothstep(1.0, 0.0, length(flame * vec2(1.25, 0.5) - vec2(0.0, 1.1)) / (0.5 + 0.9 * burning));
    body *= 0.6 + 0.6 * soft(vec2(flame.x * 2.0, flame.y * 1.3 - uTime * 4.0));
    col += seenThrough * burning * body * vec3(9.0, 5.0, 1.7);
    // (and its light on the weather)
    col += seenThrough * burning * exp(-dot(head, head) / (60.0 * big * big)) * vec3(1.3, 0.62, 0.2) * 0.45;
  }
  // The pyramids: two of them, one nearer and one further off, each the biggest thing in the city
  // and a very long way back. Their sides slope in to a flat top; a spine runs up the middle of the
  // face; to either side of that the face is in great panels, each a field of small lights, as any
  // tower's is; lower wings lean against its flanks; and from its top two beams go up into the cloud.
  for (int i = 0; i < 2; i++) {
    float scale = i == 0 ? 1.0 : 0.62;
    // (it stands on a great plinth, which lifts it clear of everything in front of it)
    vec2 g = (p - vec2(i == 0 ? PYRAMID.x : PYRAMID.x + 96.0, FAR_RISE)) / scale;
    float up = clamp(g.y / PYRAMID.y, 0.0, 1.0);                       // how far up it: 0 its foot .. 1 its top
    float half_ = mix(PYRAMID.z, PYRAMID.w, up);                      // how wide it is at this height, to either side
    float inside = step(abs(g.x), half_) * step(g.y, PYRAMID.y) * step(-(4.0 + FAR_RISE) / scale, g.y);
    // (the wings: half its height, leaning in against its flanks)
    float wingHalf = mix(PYRAMID.z * 1.28, PYRAMID.z * 0.86, clamp(g.y / (0.52 * PYRAMID.y), 0.0, 1.0));
    float wing = step(abs(g.x), wingHalf) * step(g.y, 0.52 * PYRAMID.y) * step(-(4.0 + FAR_RISE) / scale, g.y) * (1.0 - inside);
    vec3 stone = uGlow * 0.3;
    vec2 face = vec2(g.x / max(half_, 1e-3), up);                     // -1..1 across the face at this height, and up it
    // the panels: three to a side and two up, with dark seams between, and the spine
    float spine = step(abs(face.x), 0.075);
    vec2 panel = vec2(abs(face.x) * 3.0, up * 2.3);
    float seam = max(smoothstep(0.44, 0.49, abs(fract(panel.x) - 0.5)), smoothstep(0.45, 0.49, abs(fract(panel.y) - 0.5)));
    // the lights in them: a great many, small: a cold white, and one in four warm, as on the towers
    vec2 lampAt = floor(vec2(g.x * 3.4, g.y * 2.6));
    float fine = fwidth(g.y * 2.6);
    float lampOn = step(0.58, hash(lampAt + float(i) * 9.0)) * (0.25 + 1.1 * pow(hash(lampAt * 1.7 + 3.0), 2.0));
    vec3 lamps = mix(vec3(0.75, 0.89, 1.0), vec3(1.0, 0.69, 0.38), step(0.74, hash(lampAt + 5.0))) * mix(lampOn, 0.42, smoothstep(0.5, 1.6, fine));
    vec3 body = stone + (1.0 - seam) * (1.0 - spine) * lamps * 0.6;
    body += spine * vec3(0.3, 0.16, 0.08) * (0.5 + 0.5 * step(0.5, fract(g.x * 3.0)));
    // (it is a long way off: a good part of it is lost in the haze)
    body = mix(body, uGlow * 0.85, 0.42);
    col = mix(col, body, inside * 0.97);
    col = mix(col, mix(stone * 0.7 + vec3(0.75, 0.85, 1.0) * 0.4 * step(0.9, hash(floor(vec2(g.x * 1.3, g.y * 1.1)) + 2.0)), uGlow * 0.85, 0.42), wing * 0.95);
    // (the beams: one from each shoulder of its top, narrow where it leaves, opening as it rises, lost in the cloud)
    for (int b = 0; b < 2; b++) {
      float side = b == 0 ? -1.0 : 1.0;
      float rise = max(g.y - PYRAMID.y, 0.0);
      float lean = side * (0.55 * PYRAMID.w + 0.1 * rise) + 0.05 * rise * sin(uTime * 0.05 + float(i + b));
      float wide = 1.2 + 0.2 * rise;
      float beam = exp(-pow((g.x - lean) / wide, 2.0)) * exp(-rise / 60.0) * step(PYRAMID.y, g.y);
      col += beam * vec3(0.5, 0.68, 0.85) * (0.4 / (1.0 + 0.03 * rise));
    }
  }
  // The far city's own towers, in front of all that: two ranks of them along the horizon, of every
  // height and width, shoulder to shoulder, with a few lights in each. They fill it: there is no
  // empty horizon anywhere, and the pyramid is seen over them and between them.
  for (int rank = 0; rank < 2; rank++) {
    float plot = rank == 0 ? 6.5 : 10.0;
    float at = p.x / plot + 17.0 * float(rank);
    float towerAt = floor(at) + 31.0 * float(rank);
    float towerTop = (rank == 0 ? 2.5 : 1.5) + (rank == 0 ? 15.0 : 11.0) * pow(hash1(towerAt + 3.0), 2.0);
    float tower = step(abs(fract(at) - 0.5), 0.22 + 0.26 * hash1(towerAt * 3.0)) * step(p.y, towerTop) * step(-5.0, p.y);
    col = mix(col, uGlow * (rank == 0 ? 0.5 : 0.36), tower * 0.9);
    vec2 pane = floor(vec2(p.x * 1.9, p.y * 1.3));
    col += tower * step(0.86, hash(pane + towerAt)) * mix(vec3(0.75, 0.89, 1.0), vec3(1.0, 0.7, 0.4), step(0.7, hash(pane + 3.0))) * (rank == 0 ? 0.4 : 0.6);
    // (a red lamp on the head of the tallest of them)
    // (Red lamps on their heads: on two in three of them, some steady and some going on and off; and the
    // taller have one at each corner of the roof as well.)
    float redAt = (fract(at) - 0.5) * plot;
    float halfRoof = (0.22 + 0.26 * hash1(towerAt * 3.0)) * plot;
    float goes = max(step(0.5, hash1(towerAt + 21.0)), step(0.0, sin(uTime * 2.3 + towerAt)));
    float red = step(0.33, hash1(towerAt + 17.0)) * smoothstep(0.5, 0.12, length(vec2(redAt, p.y - towerTop - 0.4)));
    red += step(0.45, hash1(towerAt + 3.0)) * smoothstep(0.4, 0.1, length(vec2(abs(redAt) - halfRoof, p.y - towerTop - 0.2)));
    col += vec3(1.7, 0.12, 0.06) * red * goes;
  }
  // The city between here and them: blocks, row behind row, each row smaller and nearer the horizon
  // than the one in front of it. No two blocks are alike: wide and narrow, a few storeys and a great
  // many, some dark and some lit from top to bottom; and here and there one has a lamp on its roof
  // far brighter than any window. (Drawn from the furthest row to the nearest, each over the last.)
  for (int k = BLOCK_ROWS - 1; k >= 0; k--) {
    float size = pow(BLOCK_NEARER, float(k));          // how big this row is drawn, for its distance
    float foot = -BLOCK_FOOT * size;                    // where it stands, under the horizon
    float across = p.x / size + 37.0 * float(k);
    float blockAt = floor(across / BLOCK_WIDE);
    float inBlock = fract(across / BLOCK_WIDE) - 0.5;
    float mine = blockAt * 1.7 + float(k) * 13.1;
    float wide = 0.5 + 0.42 * hash1(mine + 1.0);
    float tall = (5.0 + 34.0 * pow(hash1(mine + 2.0), 2.2)) * size;
    float top = foot + tall;
    if (abs(inBlock) < 0.5 * wide && p.y < top) {
      float far = float(k) / float(BLOCK_ROWS - 1);
      vec3 block = mix(vec3(0.005, 0.007, 0.011), uGlow * 0.42, 0.75 * far);
      // its windows: a face of them, lit by floors and by chance, warm in some blocks and cold in others
      vec2 at = vec2(inBlock * BLOCK_WIDE / 0.85, (p.y - foot) / (size * 1.25));
      vec2 pane = floor(at), inPane = fract(at) - 0.5;
      float fine = fwidth(at.y);
      float busy = 0.2 + 0.7 * hash1(mine + 4.0);
      float lit = step(1.0 - 0.5 * busy, hash(pane + mine)) * step(0.25, hash(vec2(pane.y, mine)));
      vec3 lamp = mix(vec3(1.0, 0.82, 0.55), vec3(0.65, 0.85, 1.0), step(0.55, hash1(mine + 6.0)));
      float window = smoothstep(0.42, 0.2, max(abs(inPane.x), abs(inPane.y) * 1.4));
      block += lit * lamp * (0.3 + 1.6 * pow(hash(pane * 3.0 + mine), 3.0)) * mix(window, 0.3, smoothstep(0.5, 1.5, fine)) * (1.0 - 0.5 * far);
      // the wet roof catches the sky along its edge
      block += uGlow * 0.35 * smoothstep(0.35 * size, 0.0, top - p.y);
      col = block;
    }
    // (and red lamps on the roofs, as the law has it for anything tall: on most of them, at one corner or both)
    if (hash1(mine + 14.0) > 0.3) {
      float cornerAt = (blockAt + 0.5) * BLOCK_WIDE;
      float halfRoof = 0.46 * wide * BLOCK_WIDE;
      vec2 fromRoof = vec2(abs((p.x / size + 37.0 * float(k)) - cornerAt) - halfRoof * step(0.5, hash1(mine + 15.0)), (p.y - top) / size - 0.45);
      float goes = max(step(0.6, hash1(mine + 16.0)), step(0.0, sin(uTime * 2.1 + mine)));
      col += vec3(1.0, 0.07, 0.04) * goes * (2.6 * exp(-dot(fromRoof, fromRoof) * 7.0) + 0.3 * exp(-dot(fromRoof, fromRoof) * 0.6));
    }
    // the lamp on its roof, where it has one: white, or sodium, or red, and seen from a long way off
    if (hash1(mine + 8.0) > 0.78) {
      float lampAcross = (blockAt + 0.5 + 0.6 * wide * (hash1(mine + 9.0) - 0.5)) * BLOCK_WIDE;
      vec2 lampAt = vec2((lampAcross - 37.0 * float(k)) * size, top + 0.5 * size);
      float which = hash1(mine + 10.0);
      vec3 lampCol = which < 0.45 ? vec3(1.0, 0.95, 0.85) : which < 0.8 ? vec3(1.0, 0.62, 0.2) : vec3(1.0, 0.12, 0.06);
      vec2 off = (p - lampAt) / size;
      col += lampCol * (4.0 * exp(-dot(off, off) * 5.0) + 0.5 * exp(-dot(off, off) * 0.35));
    }
  }
  // And all of it is a long way off, in wet air: the haze takes a good part of it, most along the horizon.
  col = mix(col, uGlow * (0.75 + 0.5 * exp(-abs(p.y) / 30.0)), FAR_HAZE * (0.6 + 0.4 * exp(-abs(p.y) / 40.0)));
  gl_FragColor = vec4(col, 1.0);
}
`;

const skyFragment = /* glsl */ `
precision highp float;
uniform vec3 uGlow;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(uGlow * (0.16 + 0.25 * exp(-vUv.y * 4.0)), 1.0);
}
`;

// A sheet of rain: streaks coming down, each sheet's as fine as it is far; and across the sheet,
// slowly, the gusts: curtains of heavier rain with lighter between them, leaning as they go.
const rainFragment = /* glsl */ `
precision highp float;
${noise}
uniform float uTime;
uniform float uThick;     // how much it hides at its thickest
uniform float uFine;      // how many streaks to its width
uniform float uLong;      // and how many of their lengths to its height
uniform float uSeed;
uniform vec3 uGlow;
varying vec2 vUv;
void main() {
  // (it leans a little, with the wind)
  vec2 p = vec2(vUv.x + 0.06 * vUv.y, vUv.y);
  float column = floor(p.x * uFine);
  float fall = fract(p.y * uLong * (0.7 + 0.6 * hash1(column + uSeed)) + uTime * (9.0 + 5.0 * hash1(column * 1.7 + uSeed)) + hash1(column + 5.0));
  float streak = smoothstep(0.0, 0.25, fall) * smoothstep(0.55, 0.3, fall) * step(0.45, hash1(column * 3.1 + uSeed));
  float thin = smoothstep(0.5, 0.2, abs(fract(p.x * uFine) - 0.5));
  // (finer than the picture can draw, a streak is only its share of the veil)
  thin *= 1.0 - smoothstep(0.4, 1.4, fwidth(p.x * uFine));
  // the gusts: wide, slow, crossing the sheet
  float gust = soft(vec2(p.x * 5.0 - uTime * 0.11 + uSeed, p.y * 1.3 + uTime * 0.05));
  gust = smoothstep(0.25, 0.8, gust);
  float veil = uThick * (0.35 + 0.65 * gust);
  float alpha = clamp(veil * (0.7 + 0.6 * streak * thin), 0.0, 0.9);
  // (soft at its edges: it does not end in a line)
  alpha *= smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.94, vUv.x);
  // (rain is grey, and lit by everything: a little of the sky's glow in it, no more)
  vec3 wet = uGlow * 0.6 + vec3(0.03, 0.035, 0.045);
  gl_FragColor = vec4(wet * (0.75 + 0.55 * streak * thin * gust), alpha);
}
`;

// A beam of light standing up out of the street: a searchlight somewhere below, on the weather.
const beamVertex = /* glsl */ `
varying vec2 vUv;
varying float vFacing;
void main() {
  vUv = uv;
  vec4 seen = modelViewMatrix * vec4(position, 1.0);
  vFacing = abs(normalize(normalMatrix * normal).z);
  gl_Position = projectionMatrix * seen;
}
`;
const beamFragment = /* glsl */ `
precision highp float;
uniform vec3 uColor;
varying vec2 vUv;
varying float vFacing;
void main() {
  // brightest where it leaves the lamp, thinning as it rises; and soft at its sides
  float along = pow(1.0 - vUv.y, 1.6) * smoothstep(0.0, 0.04, vUv.y);
  gl_FragColor = vec4(uColor * along * vFacing * vFacing, 1.0);
}
`;

// The highway: points of light on a road that hangs in the air a long way off. Its own lamps stand
// still along it, amber; what is on it goes along it, white coming and red going.
const highwayVertex = /* glsl */ `
attribute vec3 aCar;        // where along it (0..1), which way it goes (-1, 0 for a lamp, 1), and its own number
uniform float uTime;
uniform vec3 uFrom;
uniform vec3 uTo;
uniform float uSags;
uniform float uSize;
varying vec3 vLight;
void main() {
  float u = fract(aCar.x + aCar.y * uTime * (0.012 + 0.006 * aCar.z));
  // (it rises over the middle of its span, and the two ways are a little apart)
  vec3 at = mix(uFrom, uTo, u) + vec3(aCar.y * 1.2, uSags * sin(u * 3.14159) + (aCar.y == 0.0 ? 1.6 : 0.0), 0.0);
  vLight = aCar.y == 0.0 ? vec3(1.0, 0.62, 0.22) * 0.8 : aCar.y > 0.0 ? vec3(1.0, 0.94, 0.82) : vec3(1.0, 0.1, 0.06);
  vLight *= 0.6 + 0.8 * aCar.z;
  vec4 seen = viewMatrix * vec4(at, 1.0);
  gl_Position = projectionMatrix * seen;
  gl_PointSize = max(uSize * (aCar.y == 0.0 ? 1.3 : 1.0) / max(-seen.z, 1.0), 1.4);
}
`;
const highwayFragment = /* glsl */ `
precision highp float;
uniform float uHaze;
uniform vec3 uGlow;
varying vec3 vLight;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float glow = exp(-dot(c, c) * 3.5);
  gl_FragColor = vec4(mix(vLight * 3.0, uGlow, uHaze * 0.4) * glow, 1.0);
}
`;
// (and the lights that are placed one by one: the police on the highway, and what leaves it)
const strayVertex = /* glsl */ `
attribute vec4 aLight;      // its colour, and how big
uniform float uSize;
varying vec3 vLight;
void main() {
  vLight = aLight.rgb;
  vec4 seen = viewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * seen;
  gl_PointSize = max(uSize * aLight.a / max(-seen.z, 1.0), 1.4);
}
`;

interface Flyer {
  root: THREE.Group;
  /** How fast and which way it goes along the street, and how far each way it runs before it comes round again. */
  speed: number;
  from: number;
  to: number;
  lamps: Array<{ mesh: THREE.Mesh; flash: number; phase: number }>;
}

/** Something that has left the highway: where along it it left, which way it was going, how long ago, and how it goes down. */
export interface Leaver {
  since: number;
  at: number;
  way: number;
  lasts: number;
  swings: number;
}

export class City {
  readonly group = new THREE.Group();
  /** The highway's lights, which are placed in the room's own measure: to be added to the scene beside the group. */
  highway!: THREE.Points;
  /** And the few that are placed one by one: the police on it, and what is leaving it. */
  strays!: THREE.Points;
  /** The hoarding, for looking at. */
  hoarding!: THREE.Mesh;
  private readonly clocks: Array<{ value: number }> = [];
  private readonly flyers: Flyer[] = [];
  private readonly beams: THREE.Mesh[] = [];
  private readonly beacons: Array<{ lamp: THREE.Mesh; phase: number }> = [];
  private readonly at = new THREE.Vector3();
  /** The neon advert: its two signs, and the two pictures each goes between (it is lit one way, then the other). */
  private readonly neon: {
    frames?: Record<'wall' | 'blade', [THREE.Texture, THREE.Texture]>;
    signs?: Record<'wall' | 'blade', THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>>;
  } = {};
  private time = 0;
  /** The highway's two ends and how high it rises between them, in the room's measure. */
  private readonly road = { from: new THREE.Vector3(), to: new THREE.Vector3(), sags: 0 };
  /** The police on the highway: when the next sets out, and how far along the one that is out has got (past 1: none). */
  private readonly police = { next: 0, at: 2, way: 1 };
  private readonly leavers: Leaver[] = [];
  private nextLeaves = 0;

  constructor(private readonly rng: () => number = Math.random) {
    const glow = new THREE.Vector3(...CITY.glow);
    const clock = () => {
      const u = { value: 0 };
      this.clocks.push(u);
      return u;
    };
    // The city is built square to itself, in its own measure: the window's middle at the origin, out
    // along -x, and z across the view (the more, the further left). And then the whole of it is turned
    // to lie along the way the examiner looks out of that window: from their seat through its middle,
    // which is some twenty degrees to the left of square to the wall. So what was composed to be
    // looked at down its middle is looked at down its middle.
    const out = (far: number) => -far;
    const along = new THREE.Vector3(CITY_WINDOW.x - EXAMINER.x, 0, WALL.at - EXAMINER.z).normalize();
    this.group.position.set(CITY_WINDOW.x, 0, WALL.at);
    this.group.rotation.y = Math.atan2(along.z, -along.x);
    this.group.updateMatrixWorld(true);
    const toCity = { value: this.group.matrixWorld.clone().invert() };
    // What is outside is shared with the first window (layout.ts): nothing of the city that is nearer
    // than that window's lit haze may stand on that window's side of the line between them. rightmost:
    // how far to the right (the less, the further right) a thing so far out may reach.
    const leftOf = new THREE.Vector3(along.z, 0, -along.x); // (across the view, toward its left)
    const rightmost = (far: number): number => {
      // (found by trying: the place across the view, at that distance out, which is on the line)
      let lo = -600,
        hi = 0;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        const x = CITY_WINDOW.x + along.x * far + leftOf.x * mid,
          z = WALL.at + along.z * far + leftOf.z * mid;
        if (x > cityEdge(z)) lo = mid;
        else hi = mid;
      }
      return hi + 8;
    };
    /** How far out the first window's lit haze hangs, along this view: beyond it the city is behind that haze, and may stand anywhere. */
    // (None of it has to keep clear of the first window any more: the city is out of both, and what makes
    // the first window white is a lamp in front of the city, not a haze in place of it.)
    const hazeAtFar = 0;
    const fromRight = (far: number, asked: number) => (far < hazeAtFar ? Math.max(asked, rightmost(far)) : asked);
    /** (and to the left a thing runs into this building's own wall, if it goes on far enough) */
    const toLeft = (far: number, asked: number) => Math.min(asked, 2.4 * far + 8);

    // ---- the towers ----
    interface Look {
      seed: number;
      cell: [number, number];
      lit: number;
      body?: number;
      warm?: number;
      cool?: number;
      neon?: number;
      bands?: number;
      frame?: [number, number];
      sign?: [number, number, number, number];
      signCol?: number;
    }
    const tower = (
      box: { far: number; deep: number; from: number; to: number; foot: number; top: number },
      look: Look,
    ) => {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(box.deep, box.top - box.foot, box.to - box.from),
        new THREE.ShaderMaterial({
          vertexShader: vertex,
          fragmentShader: towerFragment,
          uniforms: {
            uCity: toCity,
            uSeed: { value: look.seed },
            uCell: { value: new THREE.Vector2(...look.cell) },
            uLit: { value: look.lit },
            uBody: { value: new THREE.Color(look.body ?? 0x04060a) },
            uWarm: { value: new THREE.Color(look.warm ?? 0xffb060) },
            uCool: { value: new THREE.Color(look.cool ?? 0xbfe4ff) },
            uNeon: { value: new THREE.Color(look.neon ?? 0) },
            uBands: { value: look.bands ?? 0 },
            uFrame: { value: new THREE.Vector2(...(look.frame ?? [8, 14])) },
            uSign: { value: new THREE.Vector4(...(look.sign ?? [0, 0, 0, 0])) },
            uSignCol: { value: new THREE.Color(look.signCol ?? 0) },
            uTime: clock(),
            uHaze: { value: hazeAt(box.far) },
            uGlow: { value: glow },
          },
        }),
      );
      mesh.position.set(out(box.far) - box.deep / 2, (box.top + box.foot) / 2, (box.from + box.to) / 2);
      this.group.add(mesh);
      return mesh;
    };
    /** A mast on a roof, with a red lamp at its head that goes on and off. */
    const mast = (far: number, across: number, foot: number, tall: number) => {
      const pole = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, tall, 0.5),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(...CITY.glow).multiplyScalar(0.5 * hazeAt(far)) }),
      );
      pole.position.set(out(far), foot + tall / 2, across);
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.75, 10, 8),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 0.5, 0.25) }),
      );
      lamp.position.set(out(far), foot + tall + 0.6, across);
      this.group.add(pole, lamp);
      this.beacons.push({ lamp, phase: rng() * 6.283 });
    };
    const s = CITY.storey;
    const [gapFrom, gapTo] = CITY.gap;
    // The tower opposite: a shaft of narrow bays, cold lights, with a thinner shaft standing on it higher up.
    const oppositeFrom = fromRight(CITY.opposite, -120);
    tower(
      { far: CITY.opposite, deep: 90, from: oppositeFrom, to: gapFrom, foot: -900, top: 300 },
      { seed: 11.3, cell: [1.7, s], lit: 0.42, neon: 0x18c8e8, bands: 22, frame: [7, 16] },
    );
    tower(
      { far: CITY.opposite + 16, deep: 58, from: oppositeFrom + 10, to: gapFrom - 12, foot: 300, top: 620 },
      { seed: 12.1, cell: [1.7, s], lit: 0.3, frame: [5, 12] },
    );
    mast(CITY.opposite + 40, gapFrom - 26, 620, 60);
    // It is not a plain box. Ledges run across its face every dozen storeys or so, each with its own
    // row of working lamps; fins stand out from it from top to bottom, between groups of bays; a
    // block of larger rooms is built out from it at one height, and a duct runs down beside that.
    const ledge = { cell: [1.7, 1.2] as [number, number], lit: 0, body: 0x0a0d12, frame: [3, 1] as [number, number] };
    // (None of them at the height the examiner looks across at: there one was a dark bar right across the
    // second window, as thick as a slat of the blind and hung in the middle of it. And they are slim.)
    for (const high of [-64, -20, 46, 82, 118, 166, 214, 262])
      tower(
        { far: CITY.opposite - 2.2, deep: 2.2, from: oppositeFrom, to: gapFrom + 1.2, foot: high, top: high + 0.7 },
        { seed: 13.3 + high, ...ledge },
      );
    for (const across of [gapFrom - 0.4, gapFrom - 14, gapFrom - 28, gapFrom - 41])
      tower(
        { far: CITY.opposite - 1.3, deep: 1.3, from: across - 1.6, to: across, foot: -900, top: 300 },
        { seed: 14.7 + across, cell: [1.6, s], lit: 0, body: 0x080b0f, frame: [1, 40] },
      );
    tower(
      { far: CITY.opposite - 5, deep: 5, from: gapFrom - 15.6, to: gapFrom - 2.4, foot: 30, top: 58 },
      { seed: 15.9, cell: [2.2, s * 1.4], lit: 0.75, body: 0x0b0d10, warm: 0xffc880, frame: [3, 30] },
    );
    tower(
      { far: CITY.opposite - 1.6, deep: 1.6, from: gapFrom - 24, to: gapFrom - 22.2, foot: -900, top: 44 },
      { seed: 16.4, cell: [1.8, 9], lit: 0, body: 0x0c1014, frame: [1, 3] },
    );
    // The next one, beyond the gap: another maker's. Wider bays, warmer; magenta at its bands; a sign down its corner.
    tower(
      { far: CITY.next, deep: 120, from: gapTo, to: gapTo + 220, foot: -900, top: 250 },
      {
        seed: 29.7,
        cell: [2.3, s * 1.15],
        lit: 0.5,
        body: 0x070605,
        warm: 0xffc070,
        cool: 0xffd9b0,
        neon: 0xff2f8f,
        bands: 18,
        frame: [10, 20],
        sign: [gapTo + 3, -30, 7, 80],
        signCol: 0x39ffd0,
      },
    );
    tower(
      { far: CITY.next + 24, deep: 70, from: gapTo + 30, to: gapTo + 170, foot: 250, top: 330 },
      { seed: 31.2, cell: [2.3, s * 1.15], lit: 0.3, body: 0x070605, warm: 0xffc070, neon: 0xff2f8f, bands: 9 },
    );
    mast(CITY.next + 50, gapTo + 90, 330, 46);
    // This one is built up too, in its own way: balconies across its face and down its side, storey
    // after storey in groups; a heavy cornice where it steps back; and a tank and a cabin on that step.
    const balcony = { cell: [2.3, 1.1] as [number, number], lit: 0, body: 0x100d0a, frame: [4, 1] as [number, number] };
    for (let high = -70; high < 246; high += 4.6 * 3)
      tower(
        { far: CITY.next - 1.5, deep: 123, from: gapTo - 1.5, to: gapTo + 221.5, foot: high, top: high + 0.7 },
        { seed: 33.1 + high, ...balcony, warm: 0xffc070 },
      );
    tower(
      { far: CITY.next - 3, deep: 126, from: gapTo - 3, to: gapTo + 223, foot: 246, top: 252 },
      { seed: 34.6, cell: [2.3, 2], lit: 0.2, body: 0x130f0b, warm: 0xffc070, frame: [2, 9] },
    );
    tower(
      { far: CITY.next + 4, deep: 14, from: gapTo + 4, to: gapTo + 18, foot: 252, top: 262 },
      { seed: 35.2, cell: [2.0, s], lit: 0.5, body: 0x0b0907, warm: 0xffc070 },
    );
    // The tower with the hoarding on it: in the gap, on its right-hand side, not so tall that its roof is out of sight.
    const hoardTall = HOARDING.storeys * s,
      hoardWide = hoardTall * HOARDING.shape;
    const hoardFrom = -31;
    const hoardTop = HOARDING.foot + hoardTall + 5;
    tower(
      { far: CITY.hoarding, deep: 50, from: hoardFrom - 3, to: hoardFrom + hoardWide + 3, foot: -900, top: hoardTop },
      { seed: 37.4, cell: [1.9, s], lit: 0.3, frame: [6, 11] },
    );
    // its aerials: a clump of them on the roof, of several heights, each with its red lamp
    for (const [back, across, tall] of [
      [8, 3, 13],
      [14, 8, 8],
      [22, 13, 17],
      [30, 5, 6],
      [36, 16, 11],
    ])
      mast(CITY.hoarding + back, hoardFrom + across, hoardTop, tall);
    {
      const hoarding = new THREE.Mesh(
        new THREE.PlaneGeometry(hoardWide, hoardTall),
        new THREE.ShaderMaterial({
          vertexShader: vertex,
          fragmentShader: hoardingFragment,
          uniforms: {
            uCity: toCity,
            uTime: clock(),
            uLoop: { value: HOARDING.loop },
            uShape: { value: HOARDING.shape },
            uHaze: { value: hazeAt(CITY.hoarding) },
            uGlow: { value: glow },
            tPhoto: { value: null as THREE.Texture | null },
            tPhoto2: { value: null as THREE.Texture | null },
            tPhoto3: { value: null as THREE.Texture | null },
            uPhoto: { value: 0 },
            uFaces: { value: HOARDING.photos.map((photo) => new THREE.Vector4(...photo.face, ...photo.neck)) },
          },
        }),
      );
      // (the photograph: fetched where there is a page to fetch it for, and shown once it has come)
      if (typeof document !== 'undefined') {
        const shows = hoarding.material.uniforms;
        let come = 0;
        HOARDING.photos.forEach((photo, n) =>
          new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}${photo.file}`, (picture) => {
            picture.colorSpace = THREE.SRGBColorSpace;
            picture.wrapS = picture.wrapT = THREE.ClampToEdgeWrapping;
            shows[['tPhoto', 'tPhoto2', 'tPhoto3'][n]].value = picture;
            // (it shows them once it has them all)
            if (++come === HOARDING.photos.length) shows.uPhoto.value = 1;
          }),
        );
      }
      hoarding.rotation.y = Math.PI / 2; // (it faces the window)
      hoarding.position.set(out(CITY.hoarding) + 0.6, HOARDING.foot + hoardTall / 2, hoardFrom + hoardWide / 2);
      this.group.add(hoarding);
      this.hoarding = hoarding;
    }
    // The neon on the tower beyond the gap: a big advert along the side of it that faces the gap (the
    // side the examiner looks down), and a blade of the same standing out from that side over the
    // street, square to whoever looks along it. A tea house of nobody's, with a rabbit for its mascot.
    // (Drawn with the page's own lettering: where there is no page, there is no sign.)
    if (typeof document !== 'undefined') {
      const tubes = (map: THREE.Texture) =>
        new THREE.MeshBasicMaterial({
          map,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
      const board = new THREE.MeshBasicMaterial({ color: 0x020304 });
      this.neon.frames = {
        wall: [neonSign('wall', 0), neonSign('wall', 1)],
        blade: [neonSign('blade', 0), neonSign('blade', 1)],
      };
      // along the side of the tower: it faces the gap, and reads from the near end of the wall to the far
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(NEON.wall[0], NEON.wall[1]), tubes(this.neon.frames.wall[0]));
      wall.rotation.y = Math.PI;
      wall.position.set(out(CITY.next + 8 + NEON.wall[0] / 2), NEON.high, gapTo - 0.5);
      const wallBoard = new THREE.Mesh(new THREE.PlaneGeometry(NEON.wall[0] + 3, NEON.wall[1] + 3), board);
      wallBoard.rotation.y = Math.PI;
      wallBoard.position.copy(wall.position).setZ(gapTo - 0.2);
      // the blade: out from the wall over the street, facing the window
      const blade = new THREE.Mesh(
        new THREE.PlaneGeometry(NEON.blade[0], NEON.blade[1]),
        tubes(this.neon.frames.blade[0]),
      );
      blade.rotation.y = Math.PI / 2;
      blade.position.set(out(CITY.next + 4), NEON.high, gapTo - 1 - NEON.blade[0] / 2);
      const bladeBoard = new THREE.Mesh(new THREE.BoxGeometry(0.5, NEON.blade[1] + 1.5, NEON.blade[0] + 1.5), board);
      bladeBoard.position.copy(blade.position).setX(blade.position.x - 0.4);
      wall.renderOrder = blade.renderOrder = -11;
      this.group.add(wallBoard, wall, bladeBoard, blade);
      this.neon.signs = { wall, blade };
    }
    // Beyond and to either side, more of them: none in the middle of the gap, which is left open all the way back.
    const behind: Array<[number, number, number, number, number]> = [
      // how far, from, to, top, seed
      [262, -70, -40, 250, 41.5],
      [318, 38, 86, 470, 43.5],
      [410, -120, -64, 380, 53.5],
      [440, 84, 150, 520, 59.5],
      // (and in the gap itself, further back: lower ones, of all heights, which the far city is seen over and between)
      [372, -10, 3, 13, 71.5],
      [386, 9, 21, 7, 73.5],
      [398, 27, 40, 24, 77.5],
      [424, -2, 9, 5, 79.5],
      [446, 14, 27, 10, 83.5],
      [462, 33, 47, 17, 87.5],
      [478, 49, 66, 31, 89.5],
      [494, -6, 6, 9, 91.5],
    ];
    for (const [far, from, to, top, seed] of behind) {
      const kind = Math.floor(seed);
      // (each with a red lamp or two on its roof, on a short mast)
      mast(far + 4, from + 2, top, 2 + (kind % 3));
      if (kind % 2) mast(far + 4, to - 2, top, 1.5 + (kind % 4));
      tower(
        { far, deep: 60, from, to, foot: -900, top },
        {
          seed,
          cell: [1.6 + 0.2 * (kind % 4), s * (1 + (kind % 3) * 0.1)],
          lit: 0.3 + 0.04 * (kind % 5),
          cool: kind % 2 ? 0xbfe4ff : 0xffe0c0,
          neon: kind % 2 ? 0x20b0e0 : 0xe04090,
          bands: 16 + (kind % 9),
        },
      );
      mast(far + 20, (from + to) / 2, top, top > 100 ? 30 : 5);
    }
    // (and one lower than the rest, off to the left, with a pitched roof and lit lights in it: for whoever walks round to look)
    tower(
      { far: 232, deep: 46, from: 46, to: 92, foot: -900, top: 34 },
      { seed: 67.5, cell: [1.8, s], lit: 0.45, frame: [6, 9] },
    );
    {
      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(50, 3, 30),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(...CITY.glow).multiplyScalar(0.35) }),
      );
      roof.position.set(out(232) - 23, 40, 69);
      roof.rotation.z = -0.34;
      this.group.add(roof);
      for (const across of [58, 66, 74, 82]) {
        const light = new THREE.Mesh(
          new THREE.BoxGeometry(5, 0.4, 4.5),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.7, 1.5) }),
        );
        light.position.set(out(232) - 10, 37.2, across);
        light.rotation.z = -0.34;
        this.group.add(light);
      }
    }

    // ---- the far city and the sky ----
    const sheet = (
      far: number,
      [from, to]: readonly [number, number],
      tall: number,
      midY: number,
      fragmentShader: string,
      uniforms: Record<string, { value: unknown }>,
      veil = false,
    ) => {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(to - from, tall),
        new THREE.ShaderMaterial({
          vertexShader: vertex,
          fragmentShader,
          uniforms: { ...uniforms, uCity: toCity },
          transparent: veil,
          depthWrite: !veil,
        }),
      );
      mesh.rotation.y = Math.PI / 2; // (it faces the window)
      mesh.position.set(out(far), midY, (from + to) / 2);
      this.group.add(mesh);
      return mesh;
    };
    sheet(CITY.sky, [-1160, 1240], 1500, 250, skyFragment, { uGlow: { value: glow } });
    {
      // (its horizon is level with the examiner's eye: that is what a horizon is)
      const tall = 440,
        midY = 120;
      sheet(CITY.far, [-910, 990], tall, midY, farFragment, {
        uGlow: { value: glow },
        uTime: clock(),
        uHorizon: { value: (EXAMINER.y - (midY - tall / 2)) / tall },
        uSize: { value: new THREE.Vector2(1900, tall) },
      });
    }

    // ---- the rain ----
    CITY.rain.forEach(([far, thick], i) => {
      const across: [number, number] = [fromRight(far, -410 - 1.5 * far), toLeft(far, 490 + 1.5 * far)];
      const veil = sheet(
        far,
        across,
        900 + 2 * far,
        -80,
        rainFragment,
        {
          uTime: clock(),
          uThick: { value: thick },
          // (a streak is half a centimetre across and a hand or two long, as far as the picture can show it)
          uFine: { value: (across[1] - across[0]) / (0.05 + 0.0012 * far) },
          uLong: { value: (900 + 2 * far) / (16 + 0.05 * far) },
          uSeed: { value: 3.7 * (i + 1) },
          uGlow: { value: glow },
        },
        true,
      );
      // (All of the city that is drawn as light or as a veil is drawn before the windows' own panes, which have
      // the blinds on them: it is outside, and the blind is in front of it. The furthest first.)
      veil.renderOrder = -20 - i;
    });

    // ---- searchlights standing up out of the street ----
    for (const [far, across, lean, turn] of [
      [226, 8, 0.2, 0.0],
      [120, 52, -0.16, 2.1],
    ]) {
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(30, 2.5, 620, 24, 1, true).translate(0, 310, 0),
        new THREE.ShaderMaterial({
          vertexShader: beamVertex,
          fragmentShader: beamFragment,
          uniforms: { uColor: { value: new THREE.Color(0.1, 0.24, 0.3) } },
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      beam.position.set(out(far), -330, across);
      beam.userData = { lean, turn };
      beam.renderOrder = -12;
      this.group.add(beam);
      this.beams.push(beam);
    }

    // ---- the highway ----
    {
      const count = CITY.cars + CITY.lamps;
      const cars = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const lamp = i >= CITY.cars;
        cars[3 * i] = lamp ? (i - CITY.cars) / CITY.lamps : rng();
        cars[3 * i + 1] = lamp ? 0 : rng() < 0.5 ? -1 : 1;
        cars[3 * i + 2] = rng();
      }
      // (its two ends, in the city's measure and then in the room's, which is what its lights are placed in)
      this.road.from.set(out(CITY.highway) + 60, -22, -380).applyMatrix4(this.group.matrixWorld);
      this.road.to.set(out(CITY.highway) - 90, -4, 420).applyMatrix4(this.group.matrixWorld);
      this.road.sags = 26;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      geometry.setAttribute('aCar', new THREE.BufferAttribute(cars, 3));
      const uniforms = {
        uTime: clock(),
        uFrom: { value: this.road.from },
        uTo: { value: this.road.to },
        uSags: { value: this.road.sags },
        uSize: { value: 1500 },
        uHaze: { value: hazeAt(CITY.highway) },
        uGlow: { value: glow },
      };
      const lit = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
      this.highway = new THREE.Points(
        geometry,
        new THREE.ShaderMaterial({ vertexShader: highwayVertex, fragmentShader: highwayFragment, uniforms, ...lit }),
      );
      // (its lights are put along it as they are drawn: there is nowhere to judge it out of sight from)
      this.highway.frustumCulled = false;
      this.highway.renderOrder = -29;
      // the police (three lamps), and whatever is leaving the road (a head lamp and a tail lamp each)
      const strays = new THREE.BufferGeometry();
      const places = 3 + 2 * CITY.leaving;
      strays.setAttribute('position', new THREE.BufferAttribute(new Float32Array(places * 3), 3));
      strays.setAttribute('aLight', new THREE.BufferAttribute(new Float32Array(places * 4), 4));
      this.strays = new THREE.Points(
        strays,
        new THREE.ShaderMaterial({
          vertexShader: strayVertex,
          fragmentShader: highwayFragment,
          uniforms: { uSize: uniforms.uSize, uHaze: uniforms.uHaze, uGlow: uniforms.uGlow },
          ...lit,
        }),
      );
      this.strays.frustumCulled = false;
      this.strays.renderOrder = -28;
      this.police.next = CITY.police[0] * rng();
      this.nextLeaves = CITY.leaves[0];
    }

    // ---- the street's own traffic ----
    // Craft of the same makes as go past the other window, in the canyon between this building and the
    // towers: at all heights, both ways, each going the length of the street and coming round again.
    const makes = designs();
    for (let i = 0; i < CITY.craft; i++) {
      const design = makes[Math.floor(rng() * makes.length)];
      // (none of them hard up against the window: the nearest is a street's width off)
      const far = 40 + rng() * (CITY.opposite - 52);
      const hull = new THREE.Color(...CITY.glow).multiplyScalar(0.9 * hazeAt(far));
      const root = new THREE.Group();
      const body = new THREE.Mesh(design.body, new THREE.MeshBasicMaterial({ color: hull }));
      root.add(body);
      const lamps: Flyer['lamps'] = [];
      for (const lamp of design.lamps) {
        for (const side of lamp.at[2] === 0 ? [1] : [1, -1]) {
          const mesh = new THREE.Mesh(
            new THREE.SphereGeometry(1, 8, 6),
            new THREE.MeshBasicMaterial({ color: new THREE.Color(...lamp.color).multiplyScalar(0.5) }),
          );
          mesh.scale.setScalar(lamp.size * 1.6);
          mesh.position.set(lamp.at[0], lamp.at[1], lamp.at[2] * side);
          root.add(mesh);
          lamps.push({ mesh, flash: lamp.flash ?? 0, phase: lamp.phase ?? rng() * 6.283 });
        }
      }
      const way = rng() < 0.5 ? 1 : -1;
      root.scale.setScalar(CITY.craftLong / design.length);
      root.rotation.y = way > 0 ? -Math.PI / 2 : Math.PI / 2; // (built nose toward +x: turned to go along the street)
      // (its own length short of the line, so that none of it is ever across it)
      const from = fromRight(far, -360) + 2 * CITY.craftLong,
        to = toLeft(far, 560);
      root.position.set(out(far), -26 + rng() * 70, from + rng() * (to - from));
      this.group.add(root);
      this.flyers.push({ root, speed: way * (16 + 22 * rng()), from, to, lamps });
    }
  }

  /** Where on the highway something so far along it is, in the room's measure. way: which side of it (-1, 1). */
  roadAt(u: number, way = 0, into = new THREE.Vector3()): THREE.Vector3 {
    into.lerpVectors(this.road.from, this.road.to, u);
    into.x += way * 1.2;
    into.y += this.road.sags * Math.sin(Math.PI * u);
    return into;
  }

  /**
   * Where something that has left the highway is, so long after it left: it goes on the way it was
   * going, slower, and down, and round toward the street. And how much of it is still to be seen (it
   * goes into the weather below).
   */
  leaverAt(l: Leaver, into = new THREE.Vector3()): { at: THREE.Vector3; seen: number } {
    const k = THREE.MathUtils.clamp(l.since / l.lasts, 0, 1);
    this.roadAt(l.at + l.way * 0.013 * l.since * (1 - 0.45 * k), l.way, into);
    into.y -= 95 * k * k;
    into.z += l.swings * 60 * k * k;
    return { at: into, seen: 1 - k * k * k };
  }

  /** Take the city on by so long: its rain, its signs, its traffic. */
  update(dt: number): void {
    this.time += dt;
    for (const clock of this.clocks) clock.value = this.time;
    for (const f of this.flyers) {
      let z = f.root.position.z + f.speed * dt;
      const span = f.to - f.from;
      if (z > f.to) z -= span;
      if (z < f.from) z += span;
      f.root.position.z = z;
      for (const lamp of f.lamps)
        lamp.mesh.visible = lamp.flash === 0 || Math.sin(this.time * lamp.flash * 6.283 + lamp.phase) > 0.2;
    }
    for (const b of this.beacons) b.lamp.visible = Math.sin(this.time * 2.4 + b.phase) > 0.3;
    // the neon goes between its two pictures, as neon that moves does; and its tubes are never quite steady
    if (this.neon.signs && this.neon.frames) {
      const frame = Math.floor(this.time / NEON.beat) % 2;
      for (const which of ['wall', 'blade'] as const) {
        const sign = this.neon.signs[which];
        sign.material.map = this.neon.frames[which][frame];
        const buzz = Math.sin(this.time * 37 + (which === 'wall' ? 0 : 2)) > 0.985 ? 0.55 : 1;
        sign.material.color.setScalar(NEON.bright * buzz * (0.93 + 0.07 * Math.sin(this.time * 11)));
      }
    }
    for (const beam of this.beams) {
      const { lean, turn } = beam.userData as { lean: number; turn: number };
      beam.rotation.z = lean + 0.12 * Math.sin(this.time * 0.11 + turn);
      beam.rotation.x = 0.1 * Math.sin(this.time * 0.07 + 2 * turn);
    }

    // the police on the highway: every minute and a half or two, one goes its length with its lamps going
    const rng = this.rng;
    if (this.police.at > 1 && this.time >= this.police.next) {
      this.police.way = rng() < 0.5 ? -1 : 1;
      this.police.at = 0;
      this.police.next = this.time + CITY.police[0] + (CITY.police[1] - CITY.police[0]) * rng();
    }
    if (this.police.at <= 1) this.police.at += 0.05 * dt; // (twenty seconds end to end: three times what the rest are doing)
    // what leaves the road: now and then, somewhere along the part of it that is seen through the gap
    if (this.time >= this.nextLeaves && this.leavers.length < CITY.leaving) {
      this.leavers.push({
        since: 0,
        at: 0.4 + 0.2 * rng(),
        way: rng() < 0.5 ? -1 : 1,
        lasts: 7 + 5 * rng(),
        swings: (rng() < 0.5 ? -1 : 1) * (0.4 + 0.6 * rng()),
      });
      this.nextLeaves = this.time + CITY.leaves[0] + (CITY.leaves[1] - CITY.leaves[0]) * rng();
    }
    for (let i = this.leavers.length - 1; i >= 0; i--) {
      this.leavers[i].since += dt;
      if (this.leavers[i].since >= this.leavers[i].lasts) this.leavers.splice(i, 1);
    }
    const place = this.strays.geometry.getAttribute('position') as THREE.BufferAttribute;
    const light = this.strays.geometry.getAttribute('aLight') as THREE.BufferAttribute;
    const at = this.at;
    const none = this.police.at > 1;
    const u = this.police.way > 0 ? this.police.at : 1 - this.police.at;
    // (red and blue by turns, twice a second and more, and a white one between them that is always lit)
    const red = !none && Math.sin(this.time * 16) > 0 ? 1 : 0;
    const blue = !none && !red ? 1 : 0;
    this.roadAt(THREE.MathUtils.clamp(u, 0, 1), this.police.way, at);
    place.setXYZ(0, at.x - 0.5, at.y + 0.9, at.z);
    light.setXYZW(0, 4 * red, 0.2 * red, 0.1 * red, red ? 1.7 : 0);
    place.setXYZ(1, at.x + 0.5, at.y + 0.9, at.z);
    light.setXYZW(1, 0.2 * blue, 0.7 * blue, 4 * blue, blue ? 1.7 : 0);
    place.setXYZ(2, at.x, at.y + 1.0, at.z);
    light.setXYZW(2, 1.2, 1.0, 0.7, none ? 0 : 1.1);
    for (let i = 0; i < CITY.leaving; i++) {
      const l = this.leavers[i];
      for (let k = 0; k < 2; k++) {
        const slot = 3 + 2 * i + k;
        if (!l) {
          light.setXYZW(slot, 0, 0, 0, 0);
          continue;
        }
        const { seen } = this.leaverAt(l, at);
        place.setXYZ(slot, at.x, at.y - 0.2 * k, at.z);
        // (its head lamp and its tail lamp: one seen coming, the other going)
        if (k === 0) light.setXYZW(slot, 1.0 * seen, 0.94 * seen, 0.82 * seen, 0.9);
        else light.setXYZW(slot, 0.8 * seen, 0.08 * seen, 0.05 * seen, 0.7);
      }
    }
    place.needsUpdate = light.needsUpdate = true;
  }

  /** For tests: how far along the highway the police are (past 1: none out), when the next sets out, and what has left it. */
  get onTheRoad(): { police: number; nextPolice: number; leaving: readonly Leaver[] } {
    return { police: this.police.at, nextPolice: this.police.next, leaving: this.leavers };
  }
}
