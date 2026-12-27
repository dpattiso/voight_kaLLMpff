import { EXAMINER, cityShare, CITY_WINDOW } from './layout';
import { CITY } from './City';
import * as THREE from 'three';
import { type Rng, seededRng } from '../sim/rng';
import { AMBER, HEAD, PATROL_LAMPS, TAIL, bargeBody, designs, haulerBody, patrol, type Design } from './craft';
import { OUTSIDE_LAYER, WALL, WINDOW } from './windowPattern';

// The traffic outside the window. Every craft is a real object flying a path
// through the air beyond the glass, seen through the slats of the blind:
//
//   near lanes    speeders tearing past just outside, left to right or right
//                 to left, some peeling away upward as they go;
//   the police    every couple of minutes a police flyer: slower than the rest and
//                 never in a straight line. It swings in past the window and out
//                 again; or comes on out of the distance, head on, and turns
//                 across the glass at the last; or goes by and away into the city
//                 until it is a point. On a call, the lamps on its roof are going,
//                 red and blue by turns;
//   middle air    others crossing further off, smaller and slower to the eye;
//   far lanes     a steady stream a long way out, mostly lights;
//   the hauler    rarely, something very large and very slow: a municipal
//                 hauler that comes into view, hangs in front of the building
//                 for a few seconds turning to look it over, beacons flashing
//                 and searchlights playing over the windows, then comes round
//                 to some other heading and moves off nose first;
//   the barge     rarer still, an advertising barge: a long hull carrying a
//                 great lit screen that runs one advert after another and
//                 washes the room in its colours as it drifts by.
//
// They are solid things, not cut-outs: each is a rounded hull with fittings on
// it (craft.ts, hulls.ts), set on its path nose first, pitching as the path
// climbs or falls and banking into its turns, with lamps on both flanks. And
// they keep out of each other's way: no craft sets out on a flight that would
// bring it within reach of another (see "Keeping them apart" below).
//
// Distance takes the colour out of things: a craft far off is pale against
// the glow of the city, one close to is black.

/** Where the examiner sits, near enough. Paths are laid out as seen from here through the window. */
export const EYE = EXAMINER;
/** The glow of the city behind everything, as the blind lets it through. */
export const SKY = new THREE.Color(1.0, 0.86, 0.66).multiplyScalar(4.5);

/**
 * A point outside, given as where it appears in the window (u across, v up,
 * each -1..1 at the window's edges) and how far beyond the glass it is.
 */
function outside(u: number, v: number, beyond: number): THREE.Vector3 {
  const k = (EYE.z - (WINDOW.z - beyond)) / (EYE.z - WINDOW.z);
  return new THREE.Vector3(
    EYE.x + (WINDOW.x + u * WINDOW.half - EYE.x) * k,
    EYE.y + (WINDOW.y + v * WINDOW.half - EYE.y) * k,
    WINDOW.z - beyond,
  );
}

/** Where a point outside appears in the window, and how far beyond the glass it is: outside() the other way about. */
function seenOutside(p: THREE.Vector3): { u: number; v: number; beyond: number } {
  const beyond = WINDOW.z - p.z;
  const k = (EYE.z - (WINDOW.z - beyond)) / (EYE.z - WINDOW.z);
  return {
    u: (EYE.x + (p.x - EYE.x) / k - WINDOW.x) / WINDOW.half,
    v: (EYE.y + (p.y - EYE.y) / k - WINDOW.y) / WINDOW.half,
    beyond,
  };
}

/**
 * There is a second window in the wall, to the left of the first (layout.ts), and a craft that goes
 * off to the left of the first goes across the second. Its way was laid to begin and end just out
 * of sight of the first window: which is in the middle of the second, where it was seen to come
 * from nowhere and go nowhere. So a way that begins or ends there is carried on, as it was going,
 * until it is out of sight of the second window as well. PAST_BOTH: how far across (in the first
 * window's own half-widths from its middle) that is.
 */
export const PAST_BOTH = (CITY_WINDOW.x - CITY_WINDOW.halfWide - WINDOW.x) / WINDOW.half - 2.6;
export function pastBothWindows(points: THREE.Vector3[]): THREE.Vector3[] {
  if (points.length < 2) return points;
  const carriedOn = (end: THREE.Vector3, before: THREE.Vector3): THREE.Vector3 | undefined => {
    const at = seenOutside(end),
      was = seenOutside(before);
    // (only an end that is off to the left of the first window, and not yet past the second; and not one
    // that is a long way off down the street, which has gone where it was going)
    if (at.u > -1.5 || at.u <= PAST_BOTH || at.beyond > 200) return undefined;
    // as it was going, where it was going outward; and where it was not, straight on out
    const going = at.u < was.u - 1e-3 ? Math.min((PAST_BOTH - at.u) / (at.u - was.u), 2.5) : 0;
    return outside(
      PAST_BOTH,
      THREE.MathUtils.clamp(at.v + (at.v - was.v) * going, at.v - 1.2, at.v + 1.2),
      at.beyond + THREE.MathUtils.clamp((at.beyond - was.beyond) * going, 0, 14) + (going === 0 ? 4 : 0),
    );
  };
  const first = carriedOn(points[0], points[1]),
    last = carriedOn(points[points.length - 1], points[points.length - 2]);
  return [...(first ? [first] : []), ...points, ...(last ? [last] : [])];
}

/**
 * A place in the city that is seen out of the second window, in the room's measure. The city is laid
 * out along the examiner's line of sight through that window (City.ts): far is how far out along that
 * line from the wall, across how far to the left of it (to the right, if less than nothing), and
 * high how high.
 */
export function inTheCity(far: number, across: number, high: number): THREE.Vector3 {
  const alongX = CITY_WINDOW.x - EYE.x,
    alongZ = WALL.at - EYE.z;
  const long = Math.hypot(alongX, alongZ);
  return new THREE.Vector3(
    CITY_WINDOW.x + (alongX * far + alongZ * across) / long,
    high,
    WALL.at + (alongZ * far - alongX * across) / long,
  );
}
/** The same the other way about: how far out a place in the room's measure is, and how far across. */
export function fromTheCity(at: THREE.Vector3): { far: number; across: number } {
  const alongX = CITY_WINDOW.x - EYE.x,
    alongZ = WALL.at - EYE.z;
  const long = Math.hypot(alongX, alongZ);
  const x = at.x - CITY_WINDOW.x,
    z = at.z - WALL.at;
  return { far: (x * alongX + z * alongZ) / long, across: (x * alongZ - z * alongX) / long };
}
/**
 * The way a great craft goes when it goes off into the city: down the street that the second window
 * looks along, between the tower opposite and the next one, keeping the middle of it; on past the
 * tower with the hoarding, which stands in the right-hand side of the street further out; and then
 * bearing away to the left, over the low roofs there, behind the tall tower that stands beyond the
 * next one: where it is lost to sight. Each place is how far out, how far across, and how
 * high: it climbs as it goes, a little under the middle of the window's view all the way, so that it
 * is seen the whole way out, growing small. (The first few are close together: it sets off slowly.)
 *   often  how often a great craft that might go this way does (the hauler when it leaves for the
 *          distance, the barge when it is going by toward that side)
 */
export const STREET = {
  way: [
    [14, 5, 6],
    [32, 5, 7.2],
    [62, 5, 9.3],
    [110, 4, 12.7],
    [180, 4, 17.6],
    [260, 5, 23.2],
    [328, 6, 28],
    [366, 14, 31.5],
    [400, 34, 35],
    [428, 60, 38],
  ] as ReadonlyArray<readonly [number, number, number]>,
  often: 0.5,
};
/** That way, in the room's measure; wander: how far to the left of it (or the right), all the way along, this time. */
export function downTheStreet(wander = 0): THREE.Vector3[] {
  // (it keeps its own line down the street, and comes back to the one place to go behind the tower)
  return STREET.way.map(([far, across, high], i) =>
    inTheCity(far, across + (i < STREET.way.length - 2 ? wander : 0), high),
  );
}

/**
 * The streets of the city that is seen out of the second window, for the ordinary craft that go
 * along them now and then. They are the open air between its towers (City.ts), in the city's own
 * measure (how far out, how far across to the left, how high):
 *   line     where across the main street a craft keeps (the street the window looks down, between
 *            the tower opposite and the next one): clear of both, and of the tower with the hoarding
 *   high     how high it flies in the nearer part of that street, and rise: how much higher it is
 *            by the far end of it
 *   near     the street's near end, by this building: a craft comes up into it from below the
 *            window's sill, or down into it from over the window's head (how far out, and how high
 *            below and above: both out of the window's view)
 *   over     its far end, for one that climbs out over the top of the view: how far out, how high
 *   side     the cross street that comes in from the right, behind the tower opposite: how far out
 *            it runs, how far across it begins (behind that tower, as the examiner looks), and how high
 *   beyond   the cross street beyond the tower with the hoarding, which runs right across the view
 *            from behind one near tower to behind the other, over the low roofs there: how far out,
 *            how far across it ends to either side, and how high (above those roofs and their masts)
 *   speed    how fast they go, in the room's units a second
 *   routes   how often each kind of trip is made, out of all of them
 */
export const STREETS = {
  line: [-3, 12],
  high: [5, 18],
  rise: [3, 16],
  near: { far: 20, below: -14, above: 30 },
  over: { far: 440, high: 132 },
  side: { far: 251, from: -72, high: [8, 36] },
  beyond: { far: 392, reach: 105, high: [34, 52] },
  speed: [20, 36],
  routes: { street: 0.34, cross: 0.26, corner: 0.4 },
} as const;
/** The kinds of trip: along the main street; across the view on the cross street beyond; or one that turns a corner. */
export type StreetRoute = 'street' | 'cross' | 'corner';
/**
 * One trip along the city's streets, as the places it goes through in the city's own measure (how
 * far out, how far across, how high). No two are alike: which way it goes, where across the street
 * it keeps, how high it flies and whether it climbs or sinks, and which corner it turns (if it
 * turns one), are all drawn for the trip. It begins and ends out of sight: behind a tower, below
 * the window's sill or over its head. draw: where its numbers come from. Also says which corner.
 */
export function streetWay(
  route: StreetRoute,
  draw: () => number,
): { way: Array<[number, number, number]>; turns: string } {
  const r = (lo: number, hi: number) => lo + (hi - lo) * draw();
  const line = r(STREETS.line[0], STREETS.line[1]);
  const high = r(STREETS.high[0], STREETS.high[1]);
  const rise = r(STREETS.rise[0], STREETS.rise[1]);
  /** (a place is never quite on its line) */
  const about = (far: number, across: number, up: number): [number, number, number] => [
    far,
    across + r(-1.2, 1.2),
    up + r(-0.8, 0.8),
  ];
  // The main street's near end, coming away from this building: up from below the sill, or down from overhead.
  const nearEnd = (): Array<[number, number, number]> =>
    draw() < 0.5
      ? [[STREETS.near.far, line + r(-2, 2), STREETS.near.below], [34, line, -3], about(70, line, high)]
      : [
          [STREETS.near.far - 2, line + r(-2, 2), STREETS.near.above],
          [36, line, 17 + 0.3 * high],
          about(74, line, high),
        ];
  /** the main street, from a place by this building to the far end of it, where the tower with the hoarding is passed */
  const street = (): Array<[number, number, number]> => [
    about(150, line, high + 0.35 * rise),
    about(235, line, high + 0.75 * rise),
    about(300, Math.max(line, -1), high + rise),
  ];
  // (over the low roofs beyond the hoarding, and their masts)
  const overRoofs = Math.max(high + rise, r(STREETS.beyond.high[0], STREETS.beyond.high[1]));
  const beyondAt = STREETS.beyond.far + r(-5, 5);
  /** from the far end of the main street, off along the cross street beyond: to the left (1) or the right (-1) */
  const turnBeyond = (side: number): Array<[number, number, number]> =>
    side > 0
      ? [
          [334, Math.max(line, -1), overRoofs],
          [372, Math.max(line, -1) + 4, overRoofs + 0.5],
          [beyondAt, 30, overRoofs + 1],
          [beyondAt + 2, 62, overRoofs + r(0, 4)],
          [beyondAt, STREETS.beyond.reach, overRoofs + r(0, 6)],
        ]
      : [
          [334, Math.max(line, -1), overRoofs],
          [366, Math.max(line, -1) - 2, overRoofs + 0.5],
          [beyondAt - 2, -22, overRoofs + 1],
          [beyondAt, -60, overRoofs + r(0, 4)],
          [beyondAt - 1, -STREETS.beyond.reach, overRoofs + r(0, 6)],
        ];
  /** or up and out over the top of the view */
  const climbOut = (): Array<[number, number, number]> => [
    [345, Math.max(line, -1), Math.max(high + rise, 30) + 18],
    [392, line + r(-4, 4), 86],
    [STREETS.over.far, line + r(-4, 4), STREETS.over.high],
  ];
  /** the cross street that comes in from the right behind the tower opposite, as far as the main street's edge */
  const sideAt = STREETS.side.far + r(-2, 2);
  const sideHigh = r(STREETS.side.high[0], STREETS.side.high[1]);
  const fromSide = (): Array<[number, number, number]> => [
    [sideAt, STREETS.side.from, sideHigh],
    [sideAt, -48, sideHigh + r(-1, 1)],
  ];
  let way: Array<[number, number, number]>;
  let turns = '';
  if (route === 'street') way = [...nearEnd(), ...street(), ...climbOut()];
  else if (route === 'cross') {
    // right across the view, from behind one near tower to behind the other, bowing a little as it goes
    const up = r(STREETS.beyond.high[0], STREETS.beyond.high[1]);
    const tilt = r(-5, 5);
    way = [
      [beyondAt - 1, -STREETS.beyond.reach, up - tilt],
      [beyondAt + r(-2, 2), -58, up - 0.5 * tilt + r(-1, 1)],
      [beyondAt + r(-3, 3), -8, up + r(-1.5, 1.5)],
      [beyondAt + r(-2, 2), 50, up + 0.5 * tilt + r(-1, 1)],
      [beyondAt, STREETS.beyond.reach, up + tilt],
    ];
  } else {
    const which = draw();
    if (which < 0.3) {
      // down the main street from this building, and off along the cross street beyond
      const side = draw() < 0.5 ? 1 : -1;
      turns = side > 0 ? 'beyond-left' : 'beyond-right';
      way = [...nearEnd(), ...street(), ...turnBeyond(side)];
    } else if (which < 0.65) {
      // in from the right behind the tower opposite, round its far corner, and up the main street toward this building
      turns = 'side-toward';
      way = [
        ...fromSide(),
        [sideAt + 1, -27, sideHigh],
        [245, -9, 0.6 * sideHigh + 0.4 * (high + 0.75 * rise)],
        about(224, Math.max(line, 0), high + 0.7 * rise),
        about(150, line, high + 0.35 * rise),
        ...nearEnd().reverse(),
      ];
    } else {
      // in from the right the same way, and round the other way: off down the main street, and out
      turns = 'side-away';
      const out = draw() < 0.5 ? climbOut() : turnBeyond(1);
      way = [
        ...fromSide(),
        [sideAt + 3, -26, sideHigh],
        [266, -9, 0.5 * (sideHigh + high + rise)],
        [288, Math.max(line, 0), high + rise],
        ...out,
      ];
    }
  }
  // (and any of them is as often flown the other way)
  if (draw() < 0.5) way.reverse();
  return { way, turns };
}

/** What the largest craft now in front of the window is doing to its light. */
export interface TrafficShadow {
  /** 0 nothing in the way .. 1 squarely in front. */
  amount: number;
  /** Where it is across the window and up it (-1..1), and which way it is heading (1 right, -1 left). */
  x: number;
  y: number;
  dir: number;
  /** How large it looms, against an ordinary speeder close to (1). */
  size: number;
  /** 0 a speeder's sleek outline .. 1 a slab. */
  boxy: number;
  /** The fraction of the window it stands in front of, 0 none .. 1 all of it. */
  cover: number;
}

// ---------- the craft ----------

// The hulls are dark against the sky, but they are not cut-outs: the glow of
// the street comes up under them and the haze catches their edges, faintly,
// so that a rounded hull reads as round and a turn shows as more than a
// change of outline.
const hullVertex = /* glsl */ `
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vNormal = normalize(mat3(modelMatrix) * normal);
  vView = cameraPosition - world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;
export const hullFragment = /* glsl */ `
precision highp float;
uniform vec3 uColor;     // the hull in shadow, already paled by distance
uniform vec3 uGlow;      // what there is to light it: the glow of the city
uniform float uOpacity;
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vec3 n = normalize(vNormal);
  float under = max(-n.y, 0.0);                                   // the street, from below
  float over = max(n.y, 0.0);                                     // the overcast, from above
  float edge = pow(clamp(1.0 - abs(dot(n, normalize(vView))), 0.0, 1.0), 3.0);     // haze, where the surface turns away
  vec3 col = uColor + uGlow * (0.035 * under + 0.01 * over + 0.05 * edge);
  gl_FragColor = vec4(col, uOpacity);
}
`;

/** The adverts the barge runs: for each, the colour it throws into the room. Their artwork is drawn in adArtwork(). */
const ADVERTS: Array<[number, number, number]> = [
  [1.0, 0.32, 0.62],
  [0.18, 0.9, 0.86],
  [1.0, 0.66, 0.16],
];
/** How long the barge's screen holds each advert. */
export const ADVERT_SECONDS = 4.5;

/**
 * The barge's adverts, drawn one above another on a single sheet. They are
 * this game's own: three invented brands, nothing taken from anywhere.
 */
function adArtwork(): THREE.Texture {
  if (typeof document === 'undefined') {
    // nowhere to draw (a test, say): a plain white sheet
    const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    blank.needsUpdate = true;
    return blank;
  }
  const w = 512,
    h = 288;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h * ADVERTS.length;
  const ctx = c.getContext('2d')!;
  ctx.textAlign = 'center';
  const title = (text: string, y: number, size: number, color: string, spacing = '0.12em') => {
    ctx.font = `700 ${size}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
    ctx.letterSpacing = spacing;
    ctx.fillStyle = color;
    ctx.fillText(text, w / 2, y);
  };

  // 1. SOMNA, a sleep aid: a banded moon going down behind a dusk sky
  const dusk = ctx.createLinearGradient(0, 0, 0, h);
  dusk.addColorStop(0, '#2a0a4a');
  dusk.addColorStop(0.6, '#c2185b');
  dusk.addColorStop(1, '#ff8a3c');
  ctx.fillStyle = dusk;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffe9c4';
  ctx.beginPath();
  ctx.arc(w / 2, 150, 92, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c2185b';
  for (let i = 0; i < 6; i++) ctx.fillRect(w / 2 - 100, 150 + i * 16 + i * i, 200, 3 + i * 1.6);
  title('SOMNA', 92, 76, '#ffffff', '0.22em');
  title('SLEEP IS A PLACE', 268, 22, '#ffe9c4', '0.3em');

  // 2. VERA LUX, an optician: rings like an iris
  ctx.translate(0, h);
  ctx.fillStyle = '#03201f';
  ctx.fillRect(0, 0, w, h);
  for (let i = 9; i > 0; i--) {
    ctx.strokeStyle = i % 2 ? '#35f0e0' : '#0d7f7a';
    ctx.lineWidth = i % 3 === 0 ? 7 : 3;
    ctx.beginPath();
    ctx.arc(128, h / 2, i * 13, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.arc(128, h / 2, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.font = '700 64px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  ctx.letterSpacing = '0.1em';
  ctx.fillStyle = '#e8fffd';
  ctx.fillText('VERA', 262, 132);
  ctx.fillStyle = '#35f0e0';
  ctx.fillText('LUX', 262, 200);
  ctx.font = '700 18px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  ctx.letterSpacing = '0.26em';
  ctx.fillStyle = '#9fded9';
  ctx.fillText('SEE WHAT YOU WANT', 262, 240);
  ctx.textAlign = 'center';

  // 3. KESTREL FREIGHT, a carrier: hazard stripes along the bottom
  ctx.translate(0, h);
  ctx.fillStyle = '#ffa41c';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#17110a';
  for (let i = -6; i < 16; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 48, h);
    ctx.lineTo(i * 48 + 24, h);
    ctx.lineTo(i * 48 + 24 + 70, h - 70);
    ctx.lineTo(i * 48 + 70, h - 70);
    ctx.fill();
  }
  ctx.fillRect(0, 0, w, 30);
  title('KESTREL', 118, 82, '#17110a', '0.14em');
  title('FREIGHT  /  ANYWHERE BY MORNING', 172, 22, '#17110a', '0.2em');

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

const screenVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
// A searchlight turned on the window is seen as what it is: a lamp, on the craft, pointed
// at you. A hard bright core and a wide halo round it, where the lamp is.
//
// Where the lamp is seen to be, that is; the glare is not drawn there. Glare is not a thing
// out by the lamp, it is what the lamp's light does on its way into the eye, and a flat disc
// of it stood in the air beside the craft is cut into by the craft's own hull as soon as the
// hull turns. So it is drawn on a sheet of air just outside the wall, at the point where the
// line from the eye to the lamp goes through that sheet, and smaller by as much as it is
// nearer, so that it covers exactly what it would have covered out at the lamp. Nothing that
// flies comes as near as the sheet, so nothing cuts it; the wall, the lining of the opening,
// the glazing bars and the blind are all nearer still, and hide it exactly as they hide the
// lamp. The place depends on where the eye is, so it is worked out for each eye that looks:
// the examiner's, the table's reflection, the view the subject's eye mirrors.
//
// Outside the WALL, and not merely beyond the blind. The blind hangs in the room, half a unit
// this side of the wall, and a sheet put just beyond the blind was in the room with it: in
// front of the wall, where nothing hid it, so that a lamp's glare was seen sliding along the
// wall before its craft had come to the window at all.

/** Where that sheet lies (z): a hair beyond the far face of the wall. */
export const GLARE_SHEET = { z: WALL.at - WALL.deep - 0.05 };

/**
 * Where a lamp's glare is drawn for an eye at a given place, and how much smaller than it
 * would be at the lamp. The same sum as glareVertex does.
 */
export function glareSeenFrom(
  eye: THREE.Vector3,
  lamp: THREE.Vector3,
  into = new THREE.Vector3(),
): { at: THREE.Vector3; shrink: number } {
  const sheet = GLARE_SHEET.z;
  const shrink = Math.min(1, Math.max(0, (eye.z - sheet) / Math.max(eye.z - lamp.z, 1e-3)));
  return { at: into.lerpVectors(eye, lamp, shrink), shrink };
}

export const glareVertex = /* glsl */ `
uniform float uSheet;      // where the sheet of air is that the glare is drawn on (z, in the room's own measure)
varying vec2 vUv;
void main() {
  vUv = uv;
  // the mesh stands at the lamp, and is as big as the glare would be there
  vec3 lamp = modelMatrix[3].xyz;
  float size = length(modelMatrix[0].xyz);
  // where the line from this eye to the lamp goes through the sheet, and how much nearer that is
  float shrink = clamp((cameraPosition.z - uSheet) / max(cameraPosition.z - lamp.z, 1e-3), 0.0, 1.0);
  vec4 seen = viewMatrix * vec4(mix(cameraPosition, lamp, shrink), 1.0);
  // drawn square on to the eye, and smaller by as much as it is nearer
  seen.xy += position.xy * size * shrink;
  gl_Position = projectionMatrix * seen;
}
`;
export const glareFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uLevel;
void main() {
  vec2 c = vUv * 2.0 - 1.0;
  float r2 = dot(c, c);
  float light = 16.0 * exp(-r2 * 46.0) + 3.4 * exp(-r2 * 3.6);
  gl_FragColor = vec4(vec3(0.75, 0.86, 1.0) * uLevel * light * smoothstep(1.0, 0.6, r2), 1.0);
}
`;
const glareGeometry = new THREE.PlaneGeometry(1, 1);

// A searchlight's beam is seen too, as a cone of lit air. That is a shape out in the scene, hung
// on the lamp, and the hull it hangs from cuts into it just as it cut into the glare. So the cone
// is drawn the same way: every point of it where the line from the eye to that point goes through
// the sheet at the window. From that eye it is the same cone, in the same place; it is only
// nearer, where nothing that flies can stand in front of it. (Where the cone itself would come
// through the wall into the room it is not drawn: uCut is how far beyond the sheet that is.)
export const beamVertex = /* glsl */ `
uniform float uSheet;
varying float vBeyond;     // how far beyond the sheet this point of the beam really is
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vBeyond = uSheet - world.z;
  float shrink = (cameraPosition.z - uSheet) / max(cameraPosition.z - world.z, 0.5);
  gl_Position = projectionMatrix * viewMatrix * vec4(mix(cameraPosition, world.xyz, shrink), 1.0);
}
`;
export const beamFragment = /* glsl */ `
precision highp float;
uniform float uCut;
varying float vBeyond;
void main() {
  if (vBeyond < uCut) discard;
  gl_FragColor = vec4(vec3(0.5, 0.62, 0.8) * 0.13, 1.0);
}
`;

// Every other lamp has its glare too: the running lights, the beacons, the head and tail
// lamps of whatever goes past. Small ones, each no more than a soft bright point with a
// little halo round it, and all of them drawn on the same sheet of air at the window, in
// line with their lamps from whichever eye is looking, and never out in the scene where a
// hull could cut into them. There are a great many, so they are drawn as one thing.

/**
 * How far a lamp's glare reaches, as so many times the lamp's own size; how bright it is
 * beside the lamp itself; and the most that are drawn at once.
 */
/** How far a craft rolls, pitches and yaws about the way it is going, in radians: a few degrees, gently. */
export const SWAYS = {
  roll: THREE.MathUtils.degToRad(4),
  pitch: THREE.MathUtils.degToRad(2.2),
  yaw: THREE.MathUtils.degToRad(2.6),
};
/** And the advertising barge: it is big and slow, and wallows rather than twitches. */
export const BARGE_SWAYS = {
  roll: THREE.MathUtils.degToRad(1.8),
  pitch: THREE.MathUtils.degToRad(1.0),
  yaw: THREE.MathUtils.degToRad(1.5),
};

// (inVarnish: the most light a lamp's glare has in the table's reflection: see LampGlares)
export const LAMP_GLARE = { reach: 7, strength: 0.34, most: 640, inVarnish: 1.6 };
/**
 * A lamp with a halo: how many times wider its glare is drawn to hold the ring, where in that the
 * ring lies (0 the lamp .. 1 the edge), how fine it is, and how bright beside the lamp's own glare.
 */
// (strength 0: the ring is not drawn here any more. It was drawn on the sheet at the window with the lamp's
// glare, and the wall cut it: with the lamp gone behind the wall, half a ring was left in the window. The
// lens's own halo, LENS_HALO, is the ring that is seen.)
export const LAMP_HALO = { wider: 4.5, at: 0.74, fine: 0.04, strength: 0 };
/**
 * The beams of a police flyer's roof lamps: a red one and a blue, opposite each other, going
 * round. They are too faint in the air outside to be drawn there: but each time one comes round to
 * the window it comes into the room, and the room is red for a moment, and then blue.
 *   turns     how many times a second they go round
 *   narrow    how narrow a beam is (the higher, the shorter its flash in the room)
 *   reach     how far from the window (in the room's units) a flyer's beams are half what they are close to:
 *             a metre and a half. Light falls off as the square of the distance, and a flyer two hundred
 *             metres off lights nobody's face.
 *   strength  how bright they are in the room, close to
 *   within, past  how far up or down the windows (1 their edge) a flyer is still wholly in them, and where it is wholly out
 *   lead      how far short of the windows, across (in window half-widths), its beams begin to be seen in the room,
 *             and how far past them they are still seen: its light comes before it does, and goes after
 */
export const POLICE_BEAMS = { turns: 1.15, narrow: 5, reach: 14, strength: 1.5, within: 0.9, past: 1.2, lead: 2.2 };
const CITY_SKY = new THREE.Color(...CITY.glow);
const POLICE_RED = new THREE.Color(1, 0.05, 0.03),
  POLICE_BLUE = new THREE.Color(0.05, 0.2, 1);

/**
 * From how far round a lamp's glare is seen. A lamp is on a hull, and the hull is in the way of it from
 * the other side: but the glare is drawn at the window, over the picture, where nothing is in the way
 * of anything, and has to be told. Each lamp has a way it faces off its hull (lampFacing), and its
 * glare goes out as the eye goes round behind that: between the two cosines given here, of the angle
 * between that way and the way to the eye.
 *   flank   a lamp let into a flank: seen from its own side, and gone as soon as the eye is level with the hull's skin
 *   set     a lamp set on the nose, the tail, the roof or the belly: seen from square on to the side as well
 *           as it ever was, and gone a little way round behind
 *   proud   a lamp that stands up off the hull to be seen from all round (a roof lamp on its bar, a lamp on
 *           a post): seen from level all the way round, and gone only from well under it, through the hull
 * The three are told apart by how long the way is (1, 2 and 3; nothing at all: seen from everywhere).
 */
export const LAMP_SEEN = {
  flank: [-0.04, 0.2],
  set: [-0.3, 0],
  proud: [-0.75, -0.4],
} as const;
/** How far along a hull from its middle (1: its very end) a lamp has to be to count as at its nose or its tail. */
export const LAMP_AT_AN_END = 0.6;
/** How much of a lamp's glare an eye sees: what the glare's shader works out (lampGlareVertex), for anything else that needs it. */
export function lampSeen(out: THREE.Vector3, at: THREE.Vector3, eye: THREE.Vector3): number {
  const kind = out.lengthSq();
  if (kind < 0.25) return 1;
  const turned = out.dot(SEEN_FROM.copy(eye).sub(at).normalize()) / Math.sqrt(kind);
  const [lo, hi] = kind < 2.25 ? LAMP_SEEN.flank : kind < 6.25 ? LAMP_SEEN.set : LAMP_SEEN.proud;
  return THREE.MathUtils.smoothstep(turned, lo, hi);
}
const SEEN_FROM = new THREE.Vector3();
/**
 * Which way a lamp faces off its hull, from where it is on it (both in the craft's own measure: x
 * forward, y up, z to one flank). box: the hull's own extent. flank: for a lamp let into a flank, which
 * one (1 or -1). round: it is one that stands proud, to be seen from all round. The way's length says
 * which kind it is (LAMP_SEEN).
 */
export function lampFacing(at: THREE.Vector3, box: THREE.Box3, flank: number, round: boolean): THREE.Vector3 {
  // where it is on the hull, from the hull's middle, in halves of the hull's own length, height and width
  const middle = box.getCenter(new THREE.Vector3());
  const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const on = new THREE.Vector3(
    (at.x - middle.x) / Math.max(half.x, 1e-3),
    (at.y - middle.y) / Math.max(half.y, 1e-3),
    (at.z - middle.z) / Math.max(half.z, 1e-3),
  );
  // (One let into a flank, along the hull's length, faces off that flank and is seen from that side. But
  // one at a corner of the nose or the tail is seen from ahead or astern as well: a head lamp is. That was
  // not so: a craft coming straight on had no glare on its head lamps, which were taken for flank lamps.)
  if (flank !== 0 && Math.abs(on.x) < LAMP_AT_AN_END) return new THREE.Vector3(0, 0, flank);
  // (One that stands up off the roof, or hangs under the belly, faces up or down and nothing else: it is seen
  // from level whichever side it is toward.)
  if (round && Math.abs(on.y) > 0.5 && Math.abs(on.y) >= 0.8 * Math.max(Math.abs(on.x), Math.abs(on.z)))
    return new THREE.Vector3(0, Math.sign(on.y) * 3, 0);
  // (It faces the way it is furthest out: at the nose, forward; at a corner, between the two.)
  const way = new THREE.Vector3(on.x * Math.abs(on.x), on.y * Math.abs(on.y), on.z * Math.abs(on.z));
  if (way.lengthSq() < 1e-6) return new THREE.Vector3();
  return way.normalize().multiplyScalar(2);
}

export const lampGlareVertex = /* glsl */ `
attribute vec3 aLamp;      // where the lamp is
attribute vec4 aGlow;      // its light, and how far across its glare is out at the lamp
attribute vec3 aOut;       // which way it faces off its hull, and (by how long this is) how far round it is seen from: see LAMP_SEEN
attribute float aHalo;     // 1 for a lamp with a ring round its glare
uniform float uSheet;      // where the sheet of air is that the glare is drawn on (z, in the room's own measure)
varying vec2 vUv;
varying vec3 vGlow;
varying float vHalo;
void main() {
  vUv = uv;
  vHalo = aHalo;
  // a lamp on the far flank of its hull is hidden by the hull from this eye, and its glare goes with it
  // (and so is any lamp, by the hull it is on: a tail lamp from ahead, a head lamp from astern, one underneath from above)
  float kind = dot(aOut, aOut);
  float turned = dot(aOut / max(sqrt(kind), 1e-4), normalize(cameraPosition - aLamp));
  float faces = kind < 0.25 ? 1.0
    : kind < 2.25 ? smoothstep(-0.04, 0.2, turned)
    : kind < 6.25 ? smoothstep(${LAMP_SEEN.set[0].toFixed(2)}, ${LAMP_SEEN.set[1].toFixed(2)}, turned)
    : smoothstep(${LAMP_SEEN.proud[0].toFixed(2)}, ${LAMP_SEEN.proud[1].toFixed(2)}, turned);
  vGlow = aGlow.rgb * faces;
  // where the line from this eye to the lamp goes through the sheet, and how much nearer that is (as glareVertex)
  float shrink = clamp((cameraPosition.z - uSheet) / max(cameraPosition.z - aLamp.z, 1e-3), 0.0, 1.0);
  vec4 seen = viewMatrix * vec4(mix(cameraPosition, aLamp, shrink), 1.0);
  // (a lamp with a halo is drawn that much wider, to hold the ring)
  seen.xy += position.xy * aGlow.a * shrink * step(0.001, faces) * mix(1.0, HALO_WIDER, aHalo);
  gl_Position = projectionMatrix * seen;
}
`;
export const lampGlareFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying vec3 vGlow;
varying float vHalo;
uniform float uMost;       // the most light it may have (see LampGlares)
void main() {
  vec2 c = vUv * 2.0 - 1.0;
  float r2 = dot(c, c);
  // a bright middle over the lamp itself, and a faint wide skirt
  // (drawn wider, for a ring: the glare itself is where it was, and as wide as it was)
  float wider = mix(1.0, HALO_WIDER, vHalo);
  float g2 = r2 * wider * wider;
  float light = exp(-g2 * 30.0) + 0.16 * exp(-g2 * 4.0);
  vec3 col = vGlow * light * smoothstep(1.0, 0.5, g2);
  // The halo: a fine ring round the lamp, a long way out from it, red at its outer edge and paler
  // within, as a lens makes round a light too bright for it. It is the lamp's own light, and comes and
  // goes as the lamp flashes.
  if (vHalo > 0.5) {
    float r = sqrt(r2);
    float ring = exp(-pow((r - HALO_AT) / HALO_FINE, 2.0));
    float within = exp(-pow((r - HALO_AT + 2.2 * HALO_FINE) / (2.5 * HALO_FINE), 2.0));
    float lum = dot(vGlow, vec3(0.3, 0.5, 0.2));
    col += HALO_STRENGTH * lum * (ring * vec3(1.0, 0.16, 0.10) + 0.35 * within * vec3(0.9, 0.75, 0.6));
    // (and the air inside the ring is a little lit)
    col += 0.012 * step(0.0001, HALO_STRENGTH) * vGlow * smoothstep(HALO_AT, 0.0, r);
  }
  gl_FragColor = vec4(min(col, vec3(uMost)), 1.0);
}
`;

const HALO_DEFINES = `
#define HALO_WIDER ${LAMP_HALO.wider.toFixed(3)}
#define HALO_AT ${LAMP_HALO.at.toFixed(3)}
#define HALO_FINE ${LAMP_HALO.fine.toFixed(4)}
#define HALO_STRENGTH ${LAMP_HALO.strength.toFixed(4)}
`;
/**
 * The halo itself, as the camera has it. A halo is not out in the air round the lamp: it is made in
 * the lens that is looking at the lamp, and lies over the picture, round wherever the lamp is in it.
 * So it is drawn there, over the wall and the blind and everything else, for as long as the lamp is
 * lit and is to be seen through the window's opening.
 *   radius    how big the ring is, as a share of the picture's height
 *   fine      how fine its line is, as a share of its radius
 *   strength  how bright it is, for a lamp as bright as the police's roof light
 */
export const LENS_HALO = {
  radius: 0.2,
  fine: 0.045,
  strength: 0.05,
  from: 0.2,
  whole: 0.75,
  // how much wider than tall the ring is
  wide: 1.9,
  // how far beyond the glass the lamp is when its halo begins to go, and when it has gone: it fades as the
  // flyer goes off into the distance, and is not there one moment and gone the next
  // (far enough out that one coming in from the distance has it for most of its way)
  fades: [110, 230] as const,
  // an end of a flyer's way that is further beyond the glass than this is a far one: the halo comes up or goes there
  farEnd: 40,
  // how many lamps can have one at once: each flyer with such a lamp has its own
  most: 4,
};
class LensHalo {
  /** Where the lamp is, and its light (nothing, when it is dark). */
  readonly at = new THREE.Vector3();
  readonly light = new THREE.Color(0, 0, 0);
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  /**
   * What in the room can stand between the eye and the lamp: the machine, and whoever is at the
   * table. A lens makes a halo round a light it can see. With the lamp behind the machine there is no
   * light in the lens to make one of, and none is drawn.
   */
  readonly occluders: THREE.Object3D[];
  private readonly ray = new THREE.Raycaster();
  private readonly toLamp = new THREE.Vector3();
  private readonly inPicture = new THREE.Vector3();
  /** occluders: given, when there are several halos and what stands in the way is the same for all of them. */
  constructor(occluders: THREE.Object3D[] = []) {
    this.occluders = occluders;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: {
          uAt: { value: this.at },
          uLight: { value: new THREE.Vector3() },
          uRadius: { value: LENS_HALO.radius },
        },
        vertexShader: /* glsl */ `
          uniform vec3 uAt;
          uniform float uRadius;
          varying vec2 vC;
          void main() {
            vC = position.xy;
            vec4 lamp = projectionMatrix * viewMatrix * vec4(uAt, 1.0);
            // (a square about the lamp, a fixed size in the picture whatever the lamp's distance)
            // (wider than it is tall: the lens that makes it squeezes the picture, and its rings are ovals)
            vec2 half_ = 1.25 * uRadius * 2.0 * vec2(${LENS_HALO.wide.toFixed(2)} * projectionMatrix[0][0] / projectionMatrix[1][1], 1.0);
            gl_Position = vec4(lamp.xy / lamp.w + position.xy * half_, 0.0, 1.0);
            if (lamp.w <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          precision highp float;
          uniform vec3 uLight;
          varying vec2 vC;
          void main() {
            float r = length(vC) * 1.25;                       // 1 at the ring
            float ring = exp(-pow((r - 1.0) / ${LENS_HALO.fine.toFixed(4)}, 2.0));
            float within = exp(-pow((r - 0.9) / ${(LENS_HALO.fine * 2.6).toFixed(4)}, 2.0));
            float lum = dot(uLight, vec3(0.3, 0.5, 0.2));
            // red at its outer edge and paler within, and the air inside it a little lit
            vec3 col = lum * (ring * vec3(1.0, 0.14, 0.08) + 0.3 * within * vec3(0.95, 0.7, 0.5));
            col += 0.035 * uLight * smoothstep(1.0, 0.0, r);
            gl_FragColor = vec4(col, 1.0);
          }`,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 50;
    // How much of the lamp this eye can see: it has to be looking at it through the window's opening.
    this.mesh.onBeforeRender = (_renderer, _scene, camera) => {
      const eye = camera.position;
      const light = this.mesh.material.uniforms.uLight.value as THREE.Vector3;
      const beyond = eye.z - this.at.z;
      const k = beyond > 1e-3 ? (eye.z - WINDOW.z) / beyond : -1;
      let seen = 0;
      if (k > 0 && k < 1 && this.light.r + this.light.g + this.light.b > 0) {
        const x = eye.x + (this.at.x - eye.x) * k,
          y = eye.y + (this.at.y - eye.y) * k;
        // (through either window)
        const inside = Math.max(
          Math.min(WINDOW.half - Math.abs(x - WINDOW.x), WINDOW.half - Math.abs(y - WINDOW.y)),
          Math.min(
            CITY_WINDOW.halfWide - Math.abs(x - CITY_WINDOW.x),
            CITY_WINDOW.halfTall - Math.abs(y - CITY_WINDOW.y),
          ),
        );
        // (It comes up as the lamp itself comes into the opening, and is whole only once the lamp is well
        // inside it: the opening in the wall is a little smaller than the window, and the frame stands in
        // it. It was whole while the lamp was still behind the frame, and the ring was seen with no lamp.)
        seen = THREE.MathUtils.smoothstep(inside, LENS_HALO.from, LENS_HALO.whole);
        // (and the lamp has to be in the picture: a lens has no halo for a light it is not looking at)
        this.inPicture.copy(this.at).project(camera);
        seen *=
          this.inPicture.z < 1
            ? 1 -
              THREE.MathUtils.smoothstep(Math.max(Math.abs(this.inPicture.x), Math.abs(this.inPicture.y)), 0.9, 1.02)
            : 0;
        // (and with nothing in the room in the way of it)
        if (seen > 0 && this.occluders.length) {
          this.toLamp.copy(this.at).sub(eye);
          const far = this.toLamp.length() * k;
          this.ray.set(eye, this.toLamp.normalize());
          this.ray.far = far;
          if (this.ray.intersectObjects(this.occluders, true).length) seen = 0;
        }
      }
      light.set(this.light.r, this.light.g, this.light.b).multiplyScalar(seen * LENS_HALO.strength);
    };
  }
}

/**
 * How much of a police flyer's red beam, and of its blue, is in the room: for a flyer here, at this
 * time. The two are opposite each other and go round together, so the room has one, then nothing,
 * then the other; and the nearer the window the flyer is, the more of each.
 */
/**
 * How much of a police flyer's beams gets into the room, for where it is as the examiner sees it
 * (u across and v up, in the first window's own half-widths from its middle). All of them while it
 * is anywhere before either window or the wall between them: the same from one end of its way to
 * the other. And they come in before the flyer is seen and go on after it has gone: a beam is long,
 * and swings into the window ahead of the craft that carries it.
 */
/** Where on a police flyer its roof lamps are (the middle of the row), in its own frame. */
export const POLICE_ROOF: [number, number, number] = [PATROL_LAMPS.bar, 0.68, 0];

export function policeInWindows(u: number, v: number): number {
  const left = (CITY_WINDOW.x - CITY_WINDOW.halfWide - WINDOW.x) / WINDOW.half; // the second window's far edge
  const across =
    THREE.MathUtils.smoothstep(u, left - POLICE_BEAMS.lead, left) *
    (1 - THREE.MathUtils.smoothstep(u, 1, 1 + POLICE_BEAMS.lead));
  return across * (1 - THREE.MathUtils.smoothstep(Math.abs(v), POLICE_BEAMS.within, POLICE_BEAMS.past + 0.6));
}

/**
 * Whether a police flyer is before one of the two openings (1) or behind the wall: beside them, or
 * between them (0). u across and v up as for policeInWindows. A lamp behind the wall is not seen from
 * the room, and what is mirrored in an eye is what is seen: so the eye has most of its light only
 * while it is before a window (EyeRenderer.setLights).
 */
export function policeAtOpening(u: number, v: number): number {
  const second = (CITY_WINDOW.x - WINDOW.x) / WINDOW.half;
  const before = (middle: number) => 1 - THREE.MathUtils.smoothstep(Math.abs(u - middle), 1, 1.3);
  return Math.max(before(0), before(second)) * (1 - THREE.MathUtils.smoothstep(Math.abs(v), 1, 1.3));
}

export function policeBeams(at: THREE.Vector3, time: number): { red: number; blue: number } {
  // (The room has two windows, side by side: its nearest way in is whichever part of that stretch of
  // wall the flyer is in front of. It was the first window's middle only, and a flyer before the
  // second was reckoned a window's width further off than it was, and lit nothing.)
  const nearestX = THREE.MathUtils.clamp(at.x, CITY_WINDOW.x, WINDOW.x);
  const toRoomX = nearestX - at.x,
    toRoomZ = WINDOW.z - at.z;
  const far = Math.hypot(toRoomX, WINDOW.y - at.y, toRoomZ);
  const level = Math.hypot(toRoomX, toRoomZ);
  const turn = time * POLICE_BEAMS.turns * 2 * Math.PI;
  // (how nearly the red beam points at the window: 1 straight at it, -1 straight away, when the blue does)
  const points = level < 1e-6 ? 1 : (Math.cos(turn) * toRoomX + Math.sin(turn) * toRoomZ) / level;
  const near = POLICE_BEAMS.strength / (1 + (far / POLICE_BEAMS.reach) ** 2);
  return {
    red: near * Math.max(points, 0) ** POLICE_BEAMS.narrow,
    blue: near * Math.max(-points, 0) ** POLICE_BEAMS.narrow,
  };
}
/** The glare of every lamp there is, drawn in one go. Filled afresh each frame. */
class LampGlares {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly lamp = new THREE.InstancedBufferAttribute(new Float32Array(LAMP_GLARE.most * 3), 3);
  private readonly glow = new THREE.InstancedBufferAttribute(new Float32Array(LAMP_GLARE.most * 4), 4);
  private readonly out = new THREE.InstancedBufferAttribute(new Float32Array(LAMP_GLARE.most * 3), 3);
  private readonly halo = new THREE.InstancedBufferAttribute(new Float32Array(LAMP_GLARE.most), 1);
  /** How many are being drawn. */
  count = 0;
  /** The camera the table's reflection is drawn with (Table.mirrorCamera), if there is one. */
  mirrored?: THREE.Camera;

  constructor() {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = glareGeometry.index;
    geometry.setAttribute('position', glareGeometry.getAttribute('position'));
    geometry.setAttribute('uv', glareGeometry.getAttribute('uv'));
    for (const [name, attribute] of [
      ['aLamp', this.lamp],
      ['aGlow', this.glow],
      ['aOut', this.out],
      ['aHalo', this.halo],
    ] as const) {
      attribute.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(name, attribute);
    }
    geometry.instanceCount = 0;
    this.mesh = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        vertexShader: HALO_DEFINES + lampGlareVertex,
        fragmentShader: HALO_DEFINES + lampGlareFragment,
        uniforms: { uSheet: { value: GLARE_SHEET.z }, uMost: { value: 1e6 } },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    // In the table's varnish a lamp is held down to what a dull mirror can show of it. The table's picture
    // of the room is blurred, more the further off a thing is, and a lamp is many times brighter than
    // anything round it: blurred, its light spread into the reflection of whatever stood beside it, and
    // was seen in the wood under the machine, which is in the way of it.
    this.mesh.onBeforeRender = (_renderer, _scene, camera) => {
      this.mesh.material.uniforms.uMost.value = camera === this.mirrored ? LAMP_GLARE.inVarnish : 1e6;
    };
    // (they are wherever their lamps are, which is not where this stands)
    this.mesh.frustumCulled = false;
    // before the window's own sheet, which has the blind painted on it: the blind is in front of them
    this.mesh.renderOrder = -1;
    this.mesh.layers.enable(OUTSIDE_LAYER);
  }

  clear(): void {
    this.count = 0;
  }

  /** at: where the lamp is; light: its colour; size: its own size; out: which way it faces off its hull, if it faces any one way. */
  add(at: THREE.Vector3, light: THREE.Color, size: number, out?: THREE.Vector3, halo = false): void {
    if (this.count >= LAMP_GLARE.most) return;
    const i = this.count++;
    this.lamp.setXYZ(i, at.x, at.y, at.z);
    const k = LAMP_GLARE.strength;
    this.glow.setXYZW(i, light.r * k, light.g * k, light.b * k, 2 * LAMP_GLARE.reach * size);
    this.out.setXYZ(i, out?.x ?? 0, out?.y ?? 0, out?.z ?? 0);
    this.halo.setX(i, halo ? 1 : 0);
  }

  /** Where one of them is, how far across, and which way it faces. For tests. */
  read(i: number): { at: THREE.Vector3; across: number; out: THREE.Vector3; light: THREE.Color; halo: boolean } {
    return {
      halo: this.halo.getX(i) > 0.5,
      at: new THREE.Vector3().fromBufferAttribute(this.lamp, i),
      across: this.glow.getW(i),
      out: new THREE.Vector3().fromBufferAttribute(this.out, i),
      light: new THREE.Color(this.glow.getX(i), this.glow.getY(i), this.glow.getZ(i)),
    };
  }

  done(): void {
    this.mesh.geometry.instanceCount = this.count;
    this.lamp.needsUpdate = this.glow.needsUpdate = this.out.needsUpdate = this.halo.needsUpdate = true;
  }
}
export const screenFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tAds;
uniform float uTime;
float hash(float n) { return fract(sin(n * 91.345) * 47453.5453); }
void main() {
  float turn = uTime / ${ADVERT_SECONDS.toFixed(1)};
  float which = mod(floor(turn), ${ADVERTS.length.toFixed(1)});
  // the picture tears for a moment as one advert gives way to the next
  float tear = step(fract(turn), 0.05) * (hash(floor(vUv.y * 22.0) + floor(turn)) - 0.5) * 0.3;
  vec2 uv = vec2(vUv.x + tear, (vUv.y + ${(ADVERTS.length - 1).toFixed(1)} - which) / ${ADVERTS.length.toFixed(1)});
  vec3 col = texture2D(tAds, uv).rgb;
  col *= 0.74 + 0.26 * sin(vUv.y * 260.0);          // the screen is made of rows of lamps
  col *= 0.92 + 0.08 * sin(uTime * 37.0);
  gl_FragColor = vec4(col * 3.4, 1.0);   // bright enough to glow, not so bright that its colours wash out
}
`;

// ---------- flying them ----------

interface Craft {
  root: THREE.Group;
  /** It is behind one of the city's towers just now, as the examiner sees it: its lamps' glare is not drawn. */
  behind?: boolean;
  /** Whether its way begins, and ends, a long way off: where its halo (if it has one) comes up, and goes. */
  haloEnds?: [boolean, boolean];
  /** Which of the halos is its own, this frame (see Traffic.halos). */
  haloIs?: number;
  bodies: THREE.ShaderMaterial[];
  ghosts: THREE.Mesh[];
  /**
   * faces: which flank a lamp is let into (1 or -1 along the craft's width), or 0 for one that is not. out: which
   * way it faces off the hull, in the craft's own measure, and from how far round it is seen (lampFacing).
   */
  lamps: Array<{ mesh: THREE.Mesh; flash: number; phase: number; faces: number; halo: boolean; out: THREE.Vector3 }>;
  path: THREE.CatmullRomCurve3;
  t: number;
  duration: number;
  length: number;
  near: boolean;
  /** One of the two great slow craft (the hauler or the barge). */
  hauler: boolean;
  /** The barge's screen, if this is the barge. */
  screen: THREE.ShaderMaterial | undefined;
  /** 1 heading right, -1 left. Only kept for the great craft. */
  heading: number;
  heard: boolean;
  /** A police flyer with its roof lamps going (found out the first time it is asked). */
  onCall?: boolean;
  /** Seconds it takes to cross the window itself. */
  cross: number;
  /** For the hauler: its searchlights, and the angle each is turned to. */
  beams: Array<{
    pivot: THREE.Group;
    rate: number;
    phase: number;
    glare: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  }>;
  /** A far lane's craft goes round again when it runs out of sky. */
  loops: boolean;
  /** For the hauler: its call at the building. */
  visit?: Visit;
  /** How steeply it leans into a turn (0 for the great craft, which stay level). */
  bank: number;
  /** The room it needs about its centre: half its reach across, up and through, with something to spare. */
  room: THREE.Vector3;
  /** Its own timing for the small rocking of a thing in the air. */
  rock: number;
  /** A number of its own, for telling it from the others. */
  serial: number;
}

/** A craft that can be seen through the window from somewhere in the room. */
/** How much of the window's half-width a craft must fill, in the opening, to be seen at all. */
export const SIGHT_SHOWS = 0.3;

export interface Sight {
  id: number;
  kind: 'car' | 'hauler' | 'barge';
  near: boolean;
  /** Where to look to look at it: the middle of as much of it as shows in the window. */
  at: THREE.Vector3;
  /** Where that stands in the window from there, -1..1 across and up. */
  u: number;
  v: number;
}

const lampGeometry = new THREE.SphereGeometry(1, 10, 8);

/**
 * A searchlight's beam is drawn as a cone of faint light. Swung toward the
 * building it would reach in through the wall and hang in the room as a solid
 * shape, so it is cut off at the outside face of the wall: all that is ever
 * seen of it is what shows through the window. What it does inside (flooding
 * the room) is the light rig's doing.
 */
export const OUTSIDE_THE_WALL = new THREE.Plane(new THREE.Vector3(0, 0, -1), WALL.at - WALL.deep);

/**
 * The hauler does not simply go by. It comes slowly into view, stops and
 * hangs there for a few seconds working its lights over the building, then
 * moves off, in whatever direction its next call lies.
 */
interface Visit {
  /** The way in, ending where it stops, and the way out, starting there. */
  arrive: THREE.CatmullRomCurve3;
  leave: THREE.CatmullRomCurve3;
  /** Where it comes to rest, and where it has drifted to by the time it goes: it does not hang on one spot. */
  stop: THREE.Vector3;
  rest: THREE.Vector3;
  /** How many times it swings its nose across the building while it looks it over. */
  sweeps: number;
  /** Seconds spent on each part. */
  arriveFor: number;
  hoverFor: number;
  leaveFor: number;
  /** Seconds since it set out. */
  clock: number;
  /** Its own timing for the way it bobs about, so no two visits float alike. */
  phase: number;
  /** Which way its nose points, as an angle round from +x toward the building (+z), and how fast that is changing. */
  yaw: number;
  yawRate: number;
  /** Nose up (positive) or down, in radians. */
  pitch: number;
  /** How far it swings its nose to either side as it looks the building over, and how far it turns in toward it. */
  scan: number;
  turnIn: number;
}

/** The hauler calls at the building about this often, in seconds: once in five minutes. */
export const HAULER_EVERY = 300;
/**
 * How far beyond the glass the hauler hangs: where it comes to rest (least and most), and the nearest it
 * may have drifted by the time it goes. It swings right round where it hangs, and it is nearly ten long:
 * any nearer than this and its tail, coming round, went into the wall of the building, lamps and all.
 */
export const HAULER_STANDS = { off: [9.2, 13], least: 8.8 };
/**
 * How long between one craft and the next, in seconds, when the air is as busy as it usually is.
 * It is a back street's air, not a highway's: a speeder most of a minute after the last (though
 * one time in four another comes hard behind it), something in the middle air every half minute
 * or so, and a couple of lights in the lanes far out.
 */
export const BETWEEN_CRAFT = {
  near: [28, 88],
  bunched: [0.8, 2.6],
  bunches: 0.25,
  middle: [12, 40],
  farLanes: 2,
  // (and down in the city's streets, as the second window has them, one in a minute or so)
  street: [40, 100],
};

/** How much the barge moves as it rides the air: how far it heaves (in the scene's units), and how far it rolls and pitches (radians). */
export const BARGE_RIDE = { heave: 0.07, roll: 0.006, pitch: 0.004 };

/** The part of its time at the window that the hauler spends looking the building over; the rest it spends turning to go. */
const SCANNING = 0.6;
const UP = new THREE.Vector3(0, 1, 0);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

// Keeping them apart. Nothing out there steers: every craft's whole flight is
// laid down before it sets out. So nothing is allowed to set out on a flight
// that would bring it within reach of anything already in the air, at any
// moment from then until it is gone. A flight that would is thrown away and
// another drawn, at a different depth and height; if none will do, it waits.
// Depth does most of the work: the near lane, the hauler's station, the
// middle air and the far lanes are each a different distance from the glass.

/** The room a craft needs about its centre, by kind. */
function roomFor(design: Design | 'hauler' | 'barge'): THREE.Vector3 {
  // the hauler swings right round where it hangs, so it needs its own length every way
  if (design === 'hauler') return new THREE.Vector3(5.4, 3.8, 5.4);
  // the barge never turns: it is long, tall and thin
  if (design === 'barge') return new THREE.Vector3(6.7, 3.9, 2.4);
  const reach = design.length / 2 + 0.3;
  return new THREE.Vector3(reach, 1.1, reach);
}

/** How far apart two craft are, as a multiple of the least they may be: under 1, they are within each other's room. */
const apart = (a: THREE.Vector3, roomA: THREE.Vector3, b: THREE.Vector3, roomB: THREE.Vector3): number =>
  Math.hypot((a.x - b.x) / (roomA.x + roomB.x), (a.y - b.y) / (roomA.y + roomB.y), (a.z - b.z) / (roomA.z + roomB.z));

/** A change from 0 to 1 that starts and ends at rest, with no jolt at either end. */
const eased = (k: number) => {
  const t = Math.min(1, Math.max(0, k));
  return t * t * t * (t * (6 * t - 15) + 10);
};
/** How far along its way out the hauler is, a part k of the way through its leaving: it gathers way slowly, as a heavy thing does. */
const underWay = (k: number) => k * k * k * (2.2 - 1.2 * k);

/** Where the hauler is on its call, so many seconds into it (leaving out the way it rides the air). */
function visitPoint(visit: Visit, clock: number, into: THREE.Vector3): THREE.Vector3 {
  if (clock < visit.arriveFor) {
    const k = 1 - clock / visit.arriveFor;
    // (measured along the curve itself, so its pace does not jump where one stretch of the curve meets the next)
    return visit.arrive.getPointAt(1 - k * k * k, into);
  }
  if (clock < visit.arriveFor + visit.hoverFor) {
    // while it hangs there it shifts its ground, slowly, and is still again before it goes
    const hover = (clock - visit.arriveFor) / visit.hoverFor;
    return into.lerpVectors(visit.stop, visit.rest, eased((hover - 0.08) / 0.8));
  }
  const k = Math.min(1, (clock - visit.arriveFor - visit.hoverFor) / visit.leaveFor);
  return visit.leave.getPointAt(underWay(k), into);
}

/** How many flights are drawn before giving up for now. */
const TRIES = { near: 6, middle: 6, far: 40, great: 12, patrol: 10 };

/** How a police flyer goes by: past the window; out of the distance to it; or from it away into the distance. */
export type PatrolFlight = 'pass' | 'arrive' | 'depart' | 'street';
/**
 * The police: how long between one and the next (seconds, at the usual density of traffic); how many
 * of them have their roof lamps going; how many go past, and how many come on out of the distance
 * (the rest go away into it); and how long a pass takes from end to end, and a flight to or from far off.
 * And some go by the window and off down the street of the city, the way the hauler and the barge go
 * (STREET), or come up it and go by: `street` is how many, `streetStretch` how long one is over each
 * stretch of that way, and `streetBeyond` how far out from the glass it goes by.
 */
export const PATROLS = {
  every: [70, 170],
  onCall: 0.45,
  pass: 0.4,
  arrives: 0.22,
  street: 0.18,
  passes: [8, 11],
  farFlight: [12, 16],
  streetStretch: [1.7, 2.2],
  // where round the corner into the street its way is laid (0 the last of the pass .. 1 the street's second place)
  streetCorner: [0.2, 0.38, 0.56, 0.76],
  streetBeyond: [4.2, 6],
};

/** How far beyond the glass a craft has to be before it is asked whether a building hides it: nothing stands nearer. */
export const HIDDEN_BEYOND = 60;

export class Traffic {
  /**
   * Whether something out there is hidden from an eye by what stands in the city (City.hides): given
   * by whoever builds both. Without it nothing is.
   */
  hidden?: (from: THREE.Vector3, at: THREE.Vector3) => boolean;
  readonly group = new THREE.Group();
  readonly shadow: TrafficShadow = { amount: 0, x: 0, y: 0, dir: 1, size: 1, boxy: 0, cover: 0 };
  /** A searchlight playing on the window: how bright in the room, and from which side. */
  readonly beam = { level: 0, x: 0 };
  /** How busy the air is. 0 clears it (the far lanes carry on). */
  density = 1;
  /** A speeder is about to pass close: how long it will take to cross, and the side it comes from (-1 left). */
  onPass: (seconds: number, from: number) => void = () => {};
  /** The hauler has come into hearing. */
  onHauler: (seconds: number, from: number) => void = () => {};
  /**
   * The advertising barge has come into hearing. showing: which advert is on
   * its screen; untilNext: seconds before the screen moves on to the next.
   */
  onBarge: (seconds: number, from: number, showing: number, untilNext: number) => void = () => {};
  /** The colour the barge's screen is throwing into the room this frame (black when there is no barge). */
  readonly glow = new THREE.Color(0, 0, 0);

  private readonly designs = designs();
  private readonly haulerGeometry = haulerBody();
  private readonly bargeGeometry = bargeBody();
  private adverts: THREE.Texture | undefined;
  private readonly craft: Craft[] = [];
  private time = 0;
  private nextNear: number;
  private nextMiddle: number;
  private nextHauler: number;
  private nextBarge: number;
  private readonly tangent = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly lift = new THREE.Vector3();
  private readonly basis = new THREE.Matrix4();
  private readonly sway = new THREE.Euler();
  private readonly before = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3();
  private readonly aim = new THREE.Quaternion();
  private readonly unturn = new THREE.Quaternion();
  private readonly mine = new THREE.Vector3();
  private readonly theirs = new THREE.Vector3();
  /** A great craft has been called for and is waiting for the air to clear. */
  private waiting: 'hauler' | 'barge' | undefined;
  private tryAgainAt = 0;
  private readonly seen = new THREE.Vector3();
  private readonly lampAt = new THREE.Vector3();
  private readonly lampOut = new THREE.Vector3();
  /** The glare of every lamp on every craft: see LampGlares. */
  readonly glares = new LampGlares();
  private readonly hazed = new THREE.Color();
  /** The ring a lens makes round the police's roof light (see LensHalo). Not to be mirrored in anything: it is in the lens. */
  readonly halo = new LensHalo();
  /**
   * The halos, one for each flyer that has a lamp to make one: `halo` is the first of them. (There was the
   * one, and it went to the brightest lamp: with two police flyers in sight only one had a halo, and it
   * jumped to the other when the first had gone.)
   */
  readonly halos: LensHalo[] = [
    this.halo,
    ...Array.from({ length: LENS_HALO.most - 1 }, () => new LensHalo(this.halo.occluders)),
  ];
  /**
   * The police's beams in the room at this moment: their light (red, or blue, or between flashes
   * nothing), and where in the room's measure it is coming from (the flyer it belongs to).
   */
  readonly police = { light: new THREE.Color(0, 0, 0), from: new THREE.Vector3(), open: 1 };
  private policeOpen = 0;
  private policeWeight = 0;
  /**
   * Whether the great craft that has been called for is to go off down the street of the city (see
   * STREET): told so, or told not, or (left unsaid) as it falls out.
   */
  private intoTheCity: boolean | undefined;

  private serials = 1;
  private readonly sights: Sight[] = [];

  /**
   * What can be seen through the window from a place in the room: every craft some real part
   * of which shows in the opening in the wall from there. A great craft is long, and is seen
   * while only its nose or its tail is in the window; what is looked at then is the part that
   * shows, never its middle, which is still behind the wall. (The list is reused from call to call.)
   */
  sightsFrom(from: THREE.Vector3): readonly Sight[] {
    this.sights.length = 0;
    for (const c of this.craft) {
      if (!c.root.visible || c.root.position.z >= WALL.at - WALL.deep) continue;
      const at = c.root.position;
      // where it stands in the opening (measured at the wall, which is what hides it), and how much of the opening's width it spans
      const k = (from.z - WALL.at) / (from.z - at.z);
      const u = (from.x + (at.x - from.x) * k - WINDOW.x) / WINDOW.half,
        v = (from.y + (at.y - from.y) * k - WINDOW.y) / WINDOW.half;
      // (turned end-on it is no wider than its beam)
      this.lampOut.set(1, 0, 0).applyQuaternion(c.root.quaternion);
      const across = (Math.abs(this.lampOut.x) * c.length) / 2 + Math.abs(this.lampOut.z) * Math.min(1.5, c.length / 4);
      const span = (across * k) / WINDOW.half;
      const left = Math.max(-1, u - span),
        right = Math.min(1, u + span);
      // enough of it in the opening to be a thing seen, and not a sliver at the frame
      if (right - left < Math.min(SIGHT_SHOWS, 1.6 * span) || Math.abs(v) > 0.92) continue;
      // the middle of what shows, out where the craft is
      const seen = (this.sightAt[this.sights.length] ??= new THREE.Vector3());
      const mid = WINDOW.x + 0.5 * (left + right) * WINDOW.half;
      seen.set(from.x + (mid - from.x) / k, at.y, at.z);
      this.sights.push({
        id: c.serial,
        kind: c.screen ? 'barge' : c.hauler ? 'hauler' : 'car',
        near: c.near || c.hauler,
        at: seen,
        u: 0.5 * (left + right),
        v,
      });
    }
    return this.sights;
  }
  private readonly sightAt: THREE.Vector3[] = [];

  constructor(private rng: Rng = Math.random) {
    this.nextNear = 4 + 5 * rng();
    this.nextMiddle = 2 + 4 * rng();
    this.nextHauler = HAULER_EVERY * (0.7 + 0.3 * rng());
    this.nextBarge = 220 + 260 * rng();
    // (a seeded sky has seeded police; any other has whatever comes)
    this.policeRng = rng === Math.random ? Math.random : seededRng(40991);
    this.nextPatrol = PATROLS.every[0] * (0.3 + 0.7 * this.policeRng());
    // (and the streets' own traffic has its own numbers too: what goes by this building is as it was without it)
    this.streetRng = rng === Math.random ? Math.random : seededRng(77213);
    this.nextStreet = 12 + 40 * this.streetRng();
    this.group.add(this.glares.mesh);
    // the far lanes are never empty
    for (let i = 0; i < BETWEEN_CRAFT.farLanes; i++) this.launchFar(rng());
  }

  private between(lo: number, hi: number): number {
    return lo + (hi - lo) * this.rng();
  }

  private launch(
    design: Design | 'hauler' | 'barge',
    points: THREE.Vector3[],
    duration: number,
    opts: { near?: boolean; loops?: boolean; start?: number; cross?: number; heading?: number } = {},
  ): Craft {
    const hauler = design === 'hauler' || design === 'barge';
    const root = new THREE.Group();
    const geometry = design === 'hauler' ? this.haulerGeometry : design === 'barge' ? this.bargeGeometry : design.body;
    // The great craft carry their lamps and lights on the side that faces the
    // building, whichever way they are going: +1 or -1 along their own width.
    const face = (opts.heading ?? 1) >= 0 ? 1 : -1;
    const bodies: THREE.ShaderMaterial[] = [];
    const ghosts: THREE.Mesh[] = [];
    // A craft close to and going fast is never seen sharp: it is drawn several
    // times along its path, each faint, so that it smears.
    const copies = opts.near && !hauler ? 7 : 1;
    for (let i = 0; i < copies; i++) {
      const material = new THREE.ShaderMaterial({
        vertexShader: hullVertex,
        fragmentShader: hullFragment,
        uniforms: {
          uColor: { value: new THREE.Color(0, 0, 0) },
          uGlow: { value: new THREE.Color(0, 0, 0) },
          uOpacity: { value: copies > 1 ? 0.3 : 1 },
        },
        transparent: copies > 1,
        depthWrite: copies === 1,
      });
      bodies.push(material);
      const mesh = new THREE.Mesh(geometry, material);
      if (i === 0) root.add(mesh);
      else {
        ghosts.push(mesh);
        this.group.add(mesh);
      }
    }
    // (the hull's own extent: what its lamps are on, and face off)
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const hullBox = geometry.boundingBox!;
    const lamps: Craft['lamps'] = [];
    const lamp = (
      at: [number, number, number],
      size: number,
      color: [number, number, number],
      flash = 0,
      phase?: number,
      round = false,
      halo = false,
    ) => {
      const mesh = new THREE.Mesh(lampGeometry, new THREE.MeshBasicMaterial({ color: new THREE.Color(...color) }));
      mesh.position.set(...at);
      mesh.scale.setScalar(size);
      root.add(mesh);
      // (each begins its flashing where it likes, unless it has been told when: lamps that take turns have)
      const faces = !round && Math.abs(at[2]) > 0.02 ? Math.sign(at[2]) : 0;
      lamps.push({
        mesh,
        flash,
        phase: phase ?? this.rng() * 6.283,
        faces,
        halo,
        out: lampFacing(mesh.position, hullBox, faces, round),
      });
    };
    /** The same lamp on both flanks: these are solid craft, and are seen from every side. */
    const pair = (
      at: [number, number, number],
      size: number,
      color: [number, number, number],
      flash = 0,
      phase?: number,
      round = false,
      halo = false,
    ) => {
      lamp(at, size, color, flash, phase, round, halo);
      if (at[2] !== 0) lamp([at[0], at[1], -at[2]], size, color, flash, phase, round, halo);
    };
    const beams: Craft['beams'] = [];
    let screen: THREE.ShaderMaterial | undefined;
    const searchlight = (x: number, y: number, z: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, z * face);
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(1.5, 8, 20, 1, true),
        // (drawn on the sheet of air at the window, like the glare, and not out where the hull could cut it: see beamVertex)
        new THREE.ShaderMaterial({
          vertexShader: beamVertex,
          fragmentShader: beamFragment,
          uniforms: {
            uSheet: { value: GLARE_SHEET.z },
            // (the wall's own plane, as so far beyond the sheet)
            uCut: { value: GLARE_SHEET.z - OUTSIDE_THE_WALL.constant },
          },
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      // (it is where its lamp is, as far as anything that asks is concerned; where it is drawn is another matter)
      cone.frustumCulled = false;
      // (Not drawn: a cone of lit air hung on each lamp was too much, seen whole against the city in the
      // second window. The lamp, its glare at the glass and its light in the room are as they were.)
      cone.visible = false;
      // the cone's point at the lamp, opening out along the mounting's own forward (+z): the
      // mounting is turned, every frame, to point at the building whichever way the craft is facing
      cone.geometry.translate(0, -4, 0);
      cone.rotation.x = -Math.PI / 2;
      pivot.add(cone);
      root.add(pivot);
      lamp([x, y, (z + (z === 0 ? 0 : 0.05)) * face], 0.2, [9, 10, 12]);
      // its glare, as seen from the building: drawn on a sheet of air at the window, in line with the lamp (see glareVertex)
      const glare = new THREE.Mesh(
        glareGeometry,
        new THREE.ShaderMaterial({
          vertexShader: glareVertex,
          fragmentShader: glareFragment,
          uniforms: { uLevel: { value: 0 }, uSheet: { value: GLARE_SHEET.z } },
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      glare.visible = false;
      glare.layers.enable(OUTSIDE_LAYER);
      this.group.add(glare);
      beams.push({ pivot, rate: this.between(0.5, 0.9), phase: this.rng() * 6.283, glare });
    };
    if (design === 'barge') {
      // the screen, facing the building, with a row of bulbs along its top and bottom
      this.adverts ??= adArtwork();
      screen = new THREE.ShaderMaterial({
        vertexShader: screenVertex,
        fragmentShader: screenFragment,
        uniforms: { tAds: { value: this.adverts }, uTime: { value: 0 } },
      });
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 3.7), screen);
      panel.position.set(0.7, 1.0, 0.17 * face);
      if (face < 0) panel.rotation.y = Math.PI;
      root.add(panel);
      for (let i = 0; i < 10; i++)
        for (const y of [-1.0, 3.0]) lamp([-2.6 + i * 0.73, y, 0.2 * face], 0.055, [10, 7, 3], 0.8 + 0.25 * (i % 3));
      for (const x of [-4.2, -1.4, 1.4, 4.2]) pair([x, -3.03, 0.9], 0.2, [3, 6, 10]); // the glow under the lift pods
      lamp([-5.0, 2.8, 0], 0.09, [10, 1, 1], 0.9);
      lamp([6.72, -1.6, 0], 0.13, HEAD);
      // running lights along the hull, following it in where it narrows to the bow
      for (let i = 0; i < 8; i++) {
        const x = -5.2 + i * 1.4;
        const forward = Math.max(0, (x - 0.5) / 6.3);
        const beam = 1.6 * (0.12 + 0.88 * Math.sqrt(1 - Math.pow(forward, 2.2)));
        pair([x, -1.95, beam + 0.03], 0.06, i % 2 ? [9, 1.2, 0.6] : [2, 9, 6]);
      }
      searchlight(-4.4, -0.2, 1.3);
      searchlight(3.9, -1.25, 1.32);
    } else if (hauler) {
      // beacons at the corners, a row of running lights down the flank, the glow of the lift pods
      for (const [x, y, z] of [
        [-4.6, 2.0, 1.45],
        [1.6, 2.0, 1.45],
        [3.5, 0.98, 1.0],
      ])
        pair([x, y, z], 0.16, AMBER, 1.6);
      // (above the tanks that run along the foot of each flank)
      for (let i = 0; i < 9; i++) pair([-4.4 + i * 0.85, -0.95, 1.8], 0.07, i % 3 === 0 ? [9, 1.2, 0.6] : [2, 9, 6]);
      for (const x of [-3.4, -1.1, 1.2]) pair([x, -2.36, 0.85], 0.22, [3, 6, 10]); // the glow under each nozzle
      lamp([-3.9, 3.38, 0], 0.09, [10, 1, 1], 0.9);
      pair([4.74, -0.95, 1.05], 0.14, HEAD);
      pair([-5.66, 0.35, 1.2], 0.12, TAIL);
      // searchlights, slung under the belly between the lift pods so that they
      // can be brought to bear whichever way the hull is turned: cones of light
      // swung slowly over the face of the building
      searchlight(-2.25, -2.25, 0);
      searchlight(0.05, -2.25, 0);
      searchlight(2.6, -2.0, 0);
    } else for (const l of design.lamps) pair(l.at, l.size, l.color, l.flash ?? 0, l.phase, l.round, l.halo);

    this.group.add(root);
    // everything of it is outside, and belongs in the view out of the window that the eye reflects
    for (const part of [root, ...ghosts]) part.traverse((o) => o.layers.enable(OUTSIDE_LAYER));
    const craft: Craft = {
      root,
      bodies,
      ghosts,
      lamps,
      path: new THREE.CatmullRomCurve3(points, false, 'centripetal'),
      t: opts.start ?? 0,
      duration,
      length: design === 'hauler' ? 9.6 : design === 'barge' ? 11.6 : design.length,
      near: opts.near ?? false,
      hauler,
      screen,
      heading: face,
      heard: false,
      cross: opts.cross ?? duration / 4,
      beams,
      loops: opts.loops ?? false,
      serial: this.serials++,
      bank: hauler ? 0 : 7,
      room: roomFor(design),
      rock: this.rng() * 6.283,
    };
    this.craft.push(craft);
    return craft;
  }

  private pick(): Design {
    return this.designs[Math.floor(this.rng() * this.designs.length)];
  }

  // ---------- the police ----------
  private readonly patrolQuiet = patrol(false);
  private readonly patrolOnCall = patrol(true);
  /**
   * The police keep their own counsel: when the next of them comes, and how, is drawn from numbers of
   * their own, so that nothing else out there is laid out differently for their being about.
   */
  private readonly policeRng: Rng;
  private nextPatrol: number;

  /**
   * Send a police flyer now. onCall: its roof lamps going. flight: how it goes (left out, it chooses).
   * False if there is no room in the air for it just yet.
   */
  sendPatrol(onCall = true, flight?: PatrolFlight): boolean {
    for (let i = 0; i < TRIES.patrol; i++) if (this.tryPatrol(onCall, flight)) return true;
    return false;
  }

  private tryPatrol(onCall: boolean, asked?: PatrolFlight): boolean {
    const rng = this.policeRng;
    const between = (lo: number, hi: number) => lo + (hi - lo) * rng();
    const dir = rng() < 0.5 ? -1 : 1;
    const v = between(-0.3, 0.3);
    const drawn = rng();
    const flight =
      asked ??
      (drawn < PATROLS.pass
        ? 'pass'
        : drawn < PATROLS.pass + PATROLS.arrives
          ? 'arrive'
          : drawn < PATROLS.pass + PATROLS.arrives + PATROLS.street
            ? 'street'
            : 'depart');
    // (one going away into the distance has its lamps going: that is what is watched of it)
    const design = onCall || flight === 'depart' ? this.patrolOnCall : this.patrolQuiet;
    // Each of these is laid through places that are not evenly spaced, and the craft takes as long
    // between any two of them as between any other two: so where they are far apart it is going
    // fast, and where they are close, slowly. It is slowest in front of the window.
    if (flight === 'pass') {
      // in from one side and some way off, round in a slow curve to pass close by the glass, and out and up on the other
      const beyond = between(3.4, 5.0);
      return !!this.launchIfClear(
        design,
        [
          outside(-4.8 * dir, v - 0.3, beyond + 7),
          outside(-2.3 * dir, v - 0.1, beyond + 2.0),
          outside(-0.7 * dir, v - 0.02, beyond + 0.25),
          outside(0.7 * dir, v + 0.03, beyond + 0.3),
          outside(2.3 * dir, v + 0.16, beyond + 2.2),
          outside(4.8 * dir, v + 0.5, beyond + 8),
        ],
        between(PATROLS.passes[0], PATROLS.passes[1]),
      );
    }
    if (flight === 'street') {
      // By the first window toward the second, close to, and then out from the building and away down the
      // street the second window looks along, the way the great craft go: watched from that window, growing
      // small, until it goes behind the tower. Or (half of them) the same way the other way about: up the
      // street out of the city, and by. (Laid as the barge's is: short stretches before the window, where
      // it goes slowly, and longer and longer ones down the street.)
      const beyond = between(PATROLS.streetBeyond[0], PATROLS.streetBeyond[1]);
      const street = downTheStreet(between(-3, 3));
      const last = outside(-1.8, v + 0.05, beyond + 0.6);
      // The corner, from along the building into the street: half a right angle and more. It is taken wide and
      // slowly: round a curve from the last of the pass to the second place in the street, by way of the first
      // (which is the corner itself, and is not gone through), in short stretches; and then it picks up speed
      // by degrees, the stretches lengthening. (It went straight to the street's first place and turned there,
      // at the pace it had: fifty degrees in a couple of seconds, which a thing that size does not do.)
      const round = (t: number) =>
        last
          .clone()
          .multiplyScalar((1 - t) * (1 - t))
          .addScaledVector(street[0], 2 * t * (1 - t))
          .addScaledVector(street[1], t * t);
      const way = [
        outside(3.6, v - 0.05, beyond + 2.5),
        outside(1.8, v, beyond + 0.4),
        outside(0, v + 0.02, beyond),
        last,
        ...PATROLS.streetCorner.map(round),
        street[1],
        street[1].clone().lerp(street[2], 0.35),
        ...street.slice(2),
      ];
      if (dir > 0) way.reverse();
      return !!this.launchIfClear(
        design,
        way,
        between(PATROLS.streetStretch[0], PATROLS.streetStretch[1]) * (way.length - 1),
      );
    }
    // out of the distance, head on (all that is seen of it for a long while is its lamps), slowing as it
    // comes, and round across the glass at the last; or the same the other way about, and away
    const far = [
      // (far off it keeps one place in the window, which is to come straight at whoever is looking out of it)
      outside(0.3 * dir, v + 0.4, between(66, 80)),
      outside(0.3 * dir, v + 0.4, 36),
      outside(0.2 * dir, v + 0.18, 15),
      outside(-0.45 * dir, v + 0.02, 7.2),
      outside(-2.2 * dir, v - 0.1, between(4.0, 4.8)),
      outside(-4.9 * dir, v - 0.32, 5.8),
    ];
    return !!this.launchIfClear(
      design,
      flight === 'arrive' ? far : far.reverse(),
      between(PATROLS.farFlight[0], PATROLS.farFlight[1]),
    );
  }

  /** Send a speeder past close to the window now. False if there is no room for one just yet. */
  sendSpeeder(): boolean {
    for (let i = 0; i < TRIES.near; i++) if (this.trySpeeder()) return true;
    return false;
  }

  private trySpeeder(): boolean {
    const dir = this.rng() < 0.5 ? -1 : 1;
    const v = this.between(-0.55, 0.5);
    const beyond = this.between(2.6, 5.5);
    // some dawdle and some tear by: from a little over half the usual speed to nearly twice it
    const pace = 0.6 * Math.pow(3.1, this.rng());
    const cross = this.between(0.38, 0.78) / pace; // seconds to cross the window itself
    if (this.rng() < 0.3) {
      // one that comes in level and peels away upward and outward as it passes
      return !!this.launchIfClear(
        this.pick(),
        [
          outside(-4.4 * dir, v - 0.15, beyond),
          outside(-1.6 * dir, v - 0.05, beyond + 0.3),
          outside(0.1 * dir, v + 0.35, beyond + 2.5),
          outside(0.9 * dir, v + 1.5, beyond + 10),
          outside(1.3 * dir, v + 3.6, beyond + 26),
        ],
        cross * 3.6,
        { near: true, cross },
      );
    } else {
      return !!this.launchIfClear(
        this.pick(),
        [
          outside(-4.4 * dir, v + this.between(-0.1, 0.1), beyond),
          outside(0, v, beyond + this.between(-0.4, 0.4)),
          outside(4.4 * dir, v + this.between(-0.15, 0.15), beyond),
        ],
        cross * 4.4,
        { near: true, cross },
      );
    }
  }

  // ---------- the city's streets ----------
  private readonly streetRng: Rng;
  private nextStreet: number;
  /** How many craft have been sent along the city's streets, of each kind of trip. */
  readonly streetTrips: Record<StreetRoute, number> = { street: 0, cross: 0, corner: 0 };

  /**
   * Send an ordinary craft along one of the city's streets (STREETS), where the second window sees
   * it: this kind of trip, or whichever falls out. Says whether one went (there may be no room).
   */
  sendStreetCar(route?: StreetRoute): boolean {
    // (everything about it is drawn from the streets' own numbers)
    const main = this.rng;
    this.rng = this.streetRng;
    try {
      const drawn = this.rng();
      const kind: StreetRoute =
        route ??
        (drawn < STREETS.routes.street
          ? 'street'
          : drawn < STREETS.routes.street + STREETS.routes.cross
            ? 'cross'
            : 'corner');
      const points = streetWay(kind, this.rng).way.map(([far, across, high]) => inTheCity(far, across, high));
      const long = new THREE.CatmullRomCurve3(points, false, 'centripetal').getLength();
      const craft = this.launchIfClear(this.pick(), points, long / this.between(STREETS.speed[0], STREETS.speed[1]), {
        asLaid: true,
      });
      if (craft) this.streetTrips[kind]++;
      return !!craft;
    } finally {
      this.rng = main;
    }
  }

  private launchMiddle(): boolean {
    for (let i = 0; i < TRIES.middle; i++) if (this.tryMiddle()) return true;
    return false;
  }

  private tryMiddle(): boolean {
    const dir = this.rng() < 0.5 ? -1 : 1;
    const beyond = this.between(16, 48);
    const v = this.between(-0.7, 0.8);
    const kind = this.rng();
    if (kind >= 0.8) {
      // coming in out of the distance, swinging round in front of the building in one long
      // banked turn, and away again the way it came
      return !!this.launchIfClear(
        this.pick(),
        [
          outside(-1.9 * dir, v, beyond + 40),
          outside(-0.3 * dir, v, beyond + 22),
          outside(0.6 * dir, v + 0.05, beyond + 6),
          outside(0.5 * dir, v + 0.1, beyond - 4),
          outside(-0.4 * dir, v + 0.2, beyond + 2),
          outside(-1.9 * dir, v + 0.35, beyond + 14),
        ],
        this.between(4.5, 7.5) * (0.6 + beyond / 40),
      );
    }
    const points =
      kind < 0.4
        ? // straight across, drifting a little up or down
          [
            outside(-1.9 * dir, v, beyond),
            outside(0, v + this.between(-0.1, 0.1), beyond),
            outside(1.9 * dir, v + this.between(-0.3, 0.3), beyond),
          ]
        : kind < 0.6
          ? // coming down out of the murk and across, closing all the while
            [
              outside(1.5 * dir, 1.7, beyond + 38),
              outside(0.7 * dir, 0.8, beyond + 22),
              outside(-0.4 * dir, 0.1, beyond + 6),
              outside(-1.9 * dir, -0.5, beyond),
            ]
          : // climbing away up and out
            [
              outside(-1.9 * dir, v - 0.3, beyond),
              outside(-0.5 * dir, v, beyond + 4),
              outside(0.4 * dir, v + 0.8, beyond + 18),
              outside(0.8 * dir, 1.9, beyond + 38),
            ];
    return !!this.launchIfClear(this.pick(), points, this.between(2.2, 5) * (0.6 + beyond / 40));
  }

  private launchFar(start = 0): boolean {
    for (let i = 0; i < TRIES.far; i++) if (this.tryFar(start)) return true;
    return false;
  }

  private tryFar(start: number): boolean {
    // two lanes a long way out, slanting across the sky in opposite directions
    const lane = this.rng() < 0.5 ? 0 : 1;
    const dir = lane === 0 ? 1 : -1;
    const beyond = lane === 0 ? this.between(90, 120) : this.between(140, 190);
    const v0 = lane === 0 ? 0.55 : -0.1;
    const wobble = this.between(-0.06, 0.06);
    return !!this.launchIfClear(
      this.pick(),
      [
        outside(-1.5 * dir, v0 - 0.25 + wobble, beyond),
        outside(0, v0 + wobble, beyond + 8),
        outside(1.5 * dir, v0 + 0.3 + wobble, beyond),
      ],
      this.between(14, 24),
      { loops: true, start },
    );
  }

  /** Empty the sky of everything that was only passing (for filming: src/demo/director.ts). What goes round and round stays. */
  clearSky(): void {
    for (const c of this.craft) if (!c.loops) c.t = 1;
  }

  /**
   * Bring the hauler to the window now. It arrives along one curve, hangs in
   * front of the building, and leaves along another: from the side, from
   * below or out of the murk, and off to either side, up, down or away.
   */
  sendHauler(intoTheCity?: boolean): void {
    if (this.craft.some((c) => c.hauler)) return; // one great craft at a time
    this.intoTheCity = intoTheCity;
    this.waiting = 'hauler';
    this.tryAgainAt = this.time;
    this.callWaiting();
  }

  private tryHauler(): boolean {
    const dir = this.rng() < 0.5 ? -1 : 1;
    // No two calls are alike: where it stops, how far out, the way it comes and the way it
    // goes, and every bend on the way are drawn afresh.
    // Where it stops: somewhere in front of the window, a length or so out (HAULER_STANDS).
    const u = this.between(-0.45, 0.45),
      v = this.between(-0.3, 0.2),
      beyond = this.between(HAULER_STANDS.off[0], HAULER_STANDS.off[1]);
    const stop = outside(u, v, beyond);
    // and where it has drifted to by the time it leaves
    const u2 = u + this.between(-0.3, 0.3),
      v2 = v + this.between(-0.15, 0.15),
      beyond2 = Math.max(HAULER_STANDS.least, beyond + this.between(-1.2, 1.6));
    const rest = outside(u2, v2, beyond2);

    const from = this.rng();
    const far = from >= 0.8;
    const arrive =
      from < 0.42
        ? // in from the side, nose first, settling as it comes, by a way that bows in or out
          [
            outside(-3.6 * dir, v + this.between(-0.7, 0.7), beyond + this.between(1, 7)),
            outside(-2.1 * dir, v + this.between(-0.4, 0.5), beyond + this.between(0.5, 4)),
            outside(u - this.between(0.7, 1.1) * dir, v + this.between(-0.15, 0.3), beyond + this.between(0.2, 1.5)),
            stop,
          ]
        : from < 0.62
          ? // rising from the street
            [
              outside(u - this.between(0.5, 1.6) * dir, -2.9, beyond + this.between(2, 6)),
              outside(u - this.between(0.2, 0.8) * dir, -1.3, beyond + this.between(0.8, 2.5)),
              stop,
            ]
          : !far
            ? // coming down from over the roofs
              [
                outside(u - this.between(0.5, 1.8) * dir, 3.0, beyond + this.between(3, 8)),
                outside(u - this.between(0.2, 0.7) * dir, 1.3, beyond + this.between(1, 3)),
                stop,
              ]
            : // out of the murk, growing as it closes
              [
                outside(u - this.between(0.6, 2.0) * dir, v + this.between(0.3, 1.4), beyond + this.between(60, 85)),
                outside(u - this.between(0.3, 0.9) * dir, v + this.between(0.1, 0.6), beyond + this.between(18, 30)),
                stop,
              ];

    // off again: which way is anyone's guess
    const side = this.rng() < 0.5 ? -1 : 1;
    const to = this.rng();
    const away = to >= 0.74;
    // (When it leaves for the distance, as often as not the distance is the city: it goes round the
    // corner of the building and off down the street that the second window looks along.)
    const street = this.intoTheCity ?? (away && this.rng() < STREET.often);
    const leave = street
      ? [rest, ...downTheStreet(this.between(-3, 3))]
      : to < 0.36
        ? [
            rest,
            outside(u2 + this.between(1.1, 1.6) * side, v2 + this.between(-0.25, 0.3), beyond2 + this.between(0.3, 2)),
            outside(3.8 * side, v2 + this.between(-0.6, 0.7), beyond2 + this.between(1.5, 6)),
          ]
        : to < 0.56
          ? [
              rest,
              outside(u2 + this.between(0.1, 0.6) * side, v2 + 1.2, beyond2 + this.between(0.8, 2.5)),
              outside(u2 + this.between(0.5, 1.6) * side, 3.1, beyond2 + this.between(3, 7)),
            ]
          : !away
            ? [
                rest,
                outside(u2 + this.between(0.1, 0.6) * side, v2 - 1.1, beyond2 + this.between(0.5, 2)),
                outside(u2 + this.between(0.4, 1.4) * side, -3.0, beyond2 + this.between(2, 5)),
              ]
            : [
                rest,
                outside(
                  u2 + this.between(0.3, 0.8) * side,
                  v2 + this.between(0.2, 0.6),
                  beyond2 + this.between(16, 26),
                ),
                outside(this.between(1.5, 3.0) * side, v2 + this.between(0.5, 1.5), beyond2 + this.between(65, 85)),
              ];

    // (A way in or out that begins or ends off to the left of the first window does so in the middle of
    // the second, where the hauler was seen to come from nowhere, or to vanish: it is carried on until
    // it is out of sight of that one too, and given that much longer to do it in.)
    const length = (points: THREE.Vector3[]) =>
      points.reduce((sum, p, i) => (i === 0 ? 0 : sum + p.distanceTo(points[i - 1])), 0);
    const arriveShort = length(arrive),
      leaveShort = length(leave);
    // (Only an end that is in sight there: one that is far out in the murk, or above the windows or
    // below them, is out of sight already.)
    const inSight = (end: THREE.Vector3) => {
      const seen = seenOutside(end);
      return Math.abs(seen.v) < 1.7 && seen.beyond < 30;
    };
    if (inSight(arrive[0])) arrive.splice(0, arrive.length, ...pastBothWindows(arrive));
    if (inSight(leave[leave.length - 1])) leave.splice(0, leave.length, ...pastBothWindows(leave));
    const visit: Visit = {
      arrive: new THREE.CatmullRomCurve3(arrive, false, 'centripetal'),
      leave: new THREE.CatmullRomCurve3(leave, false, 'centripetal'),
      stop,
      rest,
      sweeps: this.rng() < 0.3 ? 2 : 1,
      arriveFor: (far ? this.between(10, 14) : this.between(6.5, 11)) * (length(arrive) / arriveShort),
      hoverFor: this.between(6.5, 11),
      // (down the street it is a long way, and it is watched going)
      leaveFor:
        (street ? this.between(19, 25) : away ? this.between(9, 13) : this.between(6, 10)) *
        (length(leave) / leaveShort),
      clock: 0,
      phase: this.rng() * 6.283,
      yaw: 0,
      yawRate: 0,
      pitch: 0,
      scan: this.between(0.5, 0.95) * (this.rng() < 0.5 ? -1 : 1),
      turnIn: this.between(0.2, 0.65),
    };
    // Its pace along each way is read off a table of the way's length. The table must be fine,
    // and must have an entry exactly where one stretch of the way meets the next (the stretches
    // are not paced alike): or for one frame there the craft is thrown forward or held back.
    visit.arrive.arcLengthDivisions = 300 * (arrive.length - 1);
    visit.leave.arcLengthDivisions = 300 * (leave.length - 1);
    // it sets out already pointing the way it is going
    visit.arrive.getTangentAt(0, this.tangent);
    visit.yaw = Math.atan2(this.tangent.z, this.tangent.x);
    const whole = visit.arriveFor + visit.hoverFor + visit.leaveFor;
    if (!this.clear((seconds, into) => visitPoint(visit, seconds, into), whole, roomFor('hauler'))) return false;
    const craft = this.launch('hauler', arrive, whole, { heading: dir });
    craft.visit = visit;
    return true;
  }

  /** Bring the advertising barge past now. */
  sendBarge(intoTheCity?: boolean): void {
    if (this.craft.some((c) => c.hauler)) return;
    this.intoTheCity = intoTheCity;
    this.waiting = 'barge';
    this.tryAgainAt = this.time;
    this.callWaiting();
  }

  private tryBarge(): boolean {
    let dir = this.rng() < 0.5 ? -1 : 1;
    // No two passes are at one height, or quite level: it comes by a little higher or lower,
    // and climbs or sinks a shade on the way across.
    const v = this.between(-0.26, 0.18);
    const slope = this.between(-0.07, 0.07);
    const from = this.between(10.5, 12),
      middle = outside(this.between(-0.2, 0.2), v + this.between(-0.04, 0.04), this.between(10, 11)),
      to = this.between(10.5, 12),
      takes = this.between(18, 24);
    // Going by toward the second window, as often as not it does not go on along the building: it
    // turns out from it and off down the street of the city, and is watched from that window until the
    // tower with the hoarding hides it.
    const street = this.intoTheCity ?? (dir < 0 && this.rng() < STREET.often);
    if (street) {
      dir = -1;
      // (A craft is as long over each stretch of its way as over any other. So before the window, where it
      // goes at its usual pace, the way is laid in short stretches; and down the street in longer and longer.)
      const middleOut = WINDOW.z - middle.z;
      const pass = [3.5, 1.75, 0, -1.75].map((u) =>
        u === 0 ? middle : outside(u, v + (slope * u) / 3.5, THREE.MathUtils.lerp(middleOut, from, Math.abs(u) / 3.5)),
      );
      const way = [...pass, ...downTheStreet(this.between(-3, 3))];
      return !!this.launchIfClear('barge', way, (takes / 4) * (way.length - 1), { heading: dir });
    }
    return !!this.launchIfClear(
      'barge',
      [outside(-3.5 * dir, v - slope, from), middle, outside(3.5 * dir, v + slope, to)],
      takes,
      {
        heading: dir,
      },
    );
  }

  /** If a great craft has been called for, send it as soon as there is a clear way in and out for it. */
  private callWaiting(): void {
    if (!this.waiting || this.time < this.tryAgainAt) return;
    if (this.craft.some((c) => c.hauler)) {
      this.waiting = undefined;
      return;
    }
    const attempt = this.waiting === 'hauler' ? () => this.tryHauler() : () => this.tryBarge();
    for (let i = 0; i < TRIES.great; i++)
      if (attempt()) {
        this.waiting = undefined;
        return;
      }
    this.tryAgainAt = this.time + 0.5;
  }

  /** Where a craft will be so many seconds from now. False if it will have gone by then. */
  private whereAt(c: Craft, ahead: number, into: THREE.Vector3): boolean {
    if (c.visit) {
      if (c.visit.clock + ahead > c.duration) return false;
      visitPoint(c.visit, c.visit.clock + ahead, into);
      return true;
    }
    let t = c.t + ahead / c.duration;
    if (t > 1) {
      if (!c.loops) return false;
      t -= Math.floor(t);
    }
    c.path.getPoint(t, into);
    return true;
  }

  /**
   * Whether a flight would keep clear of everything now in the air, from the
   * moment it set out until it was over. at: where it would be, so many
   * seconds in.
   */
  private clear(at: (seconds: number, into: THREE.Vector3) => void, seconds: number, room: THREE.Vector3): boolean {
    // (often enough that two craft closing on each other cannot pass between one look and the next)
    const step = seconds > 12 ? 0.1 : 0.05;
    for (let ahead = 0; ahead <= seconds; ahead += step) {
      at(ahead, this.mine);
      for (const c of this.craft)
        if (this.whereAt(c, ahead, this.theirs) && apart(this.mine, room, this.theirs, c.room) < 1) return false;
    }
    return true;
  }

  /**
   * Set a craft off, but only on a flight that keeps clear of all the others.
   * Those that go round and round for ever are also kept off each other's
   * tracks altogether, since sooner or later they would meet.
   */
  private launchIfClear(
    design: Design | 'hauler' | 'barge',
    points: THREE.Vector3[],
    duration: number,
    opts: { near?: boolean; loops?: boolean; start?: number; cross?: number; heading?: number; asLaid?: boolean } = {},
  ): Craft | undefined {
    // (a way that begins or ends in the second window's view is carried on past it; and since a craft
    // takes as long over each stretch of its way as over any other, it is given that much longer for it.
    // A way through the city's streets is laid from end to end already, and is left as it is.)
    if (!opts.loops && opts.start === undefined && !opts.asLaid) {
      const longer = pastBothWindows(points);
      duration *= (longer.length - 1) / (points.length - 1);
      points = longer;
    }
    const path = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    const room = roomFor(design);
    const start = opts.start ?? 0;
    if (opts.loops)
      for (const c of this.craft) {
        if (!c.loops) continue;
        for (let i = 0; i <= 40; i++) {
          path.getPoint(i / 40, this.mine);
          for (let k = 0; k <= 40; k++)
            if (apart(this.mine, room, c.path.getPoint(k / 40, this.theirs), c.room) < 1) return undefined;
        }
      }
    const at = (seconds: number, into: THREE.Vector3) => {
      let t = start + seconds / duration;
      if (opts.loops) t -= Math.floor(t);
      path.getPoint(Math.min(1, t), into);
    };
    if (!this.clear(at, opts.loops ? Math.min(duration, 30) : duration * (1 - start), room)) return undefined;
    return this.launch(design, points, duration, opts);
  }

  /**
   * How close the two nearest craft are to each other at this moment, as a
   * multiple of the least they may be: it should never fall below 1 (or far
   * below it: the hauler rides the air a little about its station).
   */
  get separation(): number {
    let least = Infinity;
    for (let i = 0; i < this.craft.length; i++)
      for (let k = i + 1; k < this.craft.length; k++) {
        const a = this.craft[i],
          b = this.craft[k];
        least = Math.min(least, apart(a.root.position, a.room, b.root.position, b.room));
      }
    return least;
  }

  update(dt: number): void {
    this.time += dt;
    const busy = Math.max(this.density, 0.05);
    if (this.density > 0) {
      // (one that finds no room to set out tries again in a moment)
      if (this.time > this.nextNear) {
        // they come singly, and now and then a few close together
        this.nextNear =
          this.time +
          (this.sendSpeeder()
            ? (this.rng() < BETWEEN_CRAFT.bunches
                ? this.between(BETWEEN_CRAFT.bunched[0], BETWEEN_CRAFT.bunched[1])
                : this.between(BETWEEN_CRAFT.near[0], BETWEEN_CRAFT.near[1])) / busy
            : 0.7);
      }
      if (this.time > this.nextMiddle)
        this.nextMiddle =
          this.time +
          (this.launchMiddle() ? this.between(BETWEEN_CRAFT.middle[0], BETWEEN_CRAFT.middle[1]) / busy : 0.7);
      // (and now and then something goes along one of the city's streets, out of the second window)
      if (this.time > this.nextStreet)
        this.nextStreet =
          this.time +
          (this.sendStreetCar()
            ? (BETWEEN_CRAFT.street[0] + (BETWEEN_CRAFT.street[1] - BETWEEN_CRAFT.street[0]) * this.streetRng()) / busy
            : 2);
      if (this.time > this.nextHauler) {
        if (this.craft.some((c) => c.hauler)) {
          // (a barge is going by: the hauler holds off until it has gone, and does not miss its round for it)
          this.nextHauler = this.time + 5;
        } else {
          this.sendHauler();
          // (it keeps its own round, however busy the sky is)
          this.nextHauler = this.time + HAULER_EVERY * this.between(0.95, 1.05);
        }
      }
      if (this.time > this.nextBarge) {
        // (if the hauler is in the way, it waits its turn)
        const free = !this.craft.some((c) => c.hauler) && !this.waiting;
        if (free) this.sendBarge();
        this.nextBarge = this.time + (free ? this.between(260, 520) / busy : 25);
      }
      if (this.time > this.nextPatrol) {
        const p = this.policeRng;
        this.nextPatrol =
          this.time +
          (this.sendPatrol(p() < PATROLS.onCall)
            ? (PATROLS.every[0] + (PATROLS.every[1] - PATROLS.every[0]) * p()) / busy
            : 2.5);
      }
    }
    this.callWaiting();

    const shadow = this.shadow;
    shadow.amount = 0;
    shadow.cover = 0;
    this.beam.level = 0;
    this.glow.setRGB(0, 0, 0);
    this.police.light.setRGB(0, 0, 0);
    for (const halo of this.halos) halo.light.setRGB(0, 0, 0);
    let haloed = 0;
    this.police.from.set(0, 0, 0);
    this.policeWeight = 0;
    this.policeOpen = 0;
    this.glares.clear();
    for (let i = this.craft.length - 1; i >= 0; i--) {
      const c = this.craft[i];
      if (c.visit) c.visit.clock += dt;
      c.t += dt / c.duration;
      if (c.t >= 1) {
        if (c.loops) c.t -= 1;
        else {
          this.retire(c);
          this.craft.splice(i, 1);
          continue;
        }
      }
      if (c.visit) this.float(c, c.visit, dt);
      else {
        this.place(c.root, c, c.t);
        if (c.screen) this.ride(c);
      }
      // the smear: copies trailing back along the path, fainter the further back
      c.ghosts.forEach((ghost, k) => {
        this.place(ghost, c, Math.max(0, c.t - ((k + 1) * 0.016) / c.duration));
        c.bodies[k + 1].uniforms.uOpacity.value = 0.26 * (1 - k / c.ghosts.length);
      });

      // distance takes the black out of it
      const beyond = WINDOW.z - c.root.position.z;
      const haze = 1 - Math.exp(-beyond / 75);
      // (What it is lost in, and lit by, depends on which window it is outside of: before the first
      // it is the lamp's lit haze, and before the second the glow of the city, which is far dimmer.)
      const hazed = this.hazed.copy(SKY).lerp(CITY_SKY, cityShare(c.root.position.x, c.root.position.z));
      for (const body of c.bodies) {
        (body.uniforms.uColor.value as THREE.Color).copy(hazed).multiplyScalar(0.9 * haze * haze);
        // (far off there is no telling the lit side from the dark: it is all haze)
        (body.uniforms.uGlow.value as THREE.Color).copy(hazed).multiplyScalar(1 - haze * haze);
      }
      // (A craft that has gone off among the city's towers is behind one of them sooner or later. The
      // craft itself is hidden by the tower, as anything is; but its lamps' glare is drawn at the window,
      // over the picture, and has to be told.)
      c.haloIs = undefined;
      c.behind = !!this.hidden && c.root.position.z < WINDOW.z - HIDDEN_BEYOND && this.hidden(EYE, c.root.position);
      for (const lamp of c.lamps) {
        lamp.mesh.visible = lamp.flash === 0 || Math.sin(this.time * lamp.flash * 6.283 + lamp.phase) > 0.2;
        if (!lamp.mesh.visible || c.behind) continue;
        // its glare, at the window (see lampGlareVertex)
        this.lampAt.copy(lamp.mesh.position).applyQuaternion(c.root.quaternion).add(c.root.position);
        this.glares.add(
          this.lampAt,
          (lamp.mesh.material as THREE.MeshBasicMaterial).color,
          lamp.mesh.scale.x,
          this.lampOut.copy(lamp.out).applyQuaternion(c.root.quaternion),
          lamp.halo,
        );
        // (the brightest such lamp that is lit has the lens's halo)
        if (lamp.halo) {
          const light = (lamp.mesh.material as THREE.MeshBasicMaterial).color;
          // (as much of it as this eye sees of the lamp: a lamp that the hull hides has no halo either)
          c.haloEnds ??= [
            WINDOW.z - c.path.getPoint(0).z > LENS_HALO.farEnd,
            WINDOW.z - c.path.getPoint(1).z > LENS_HALO.farEnd,
          ];
          const seen =
            lampSeen(this.lampOut, this.lampAt, EYE) *
            (1 - THREE.MathUtils.smoothstep(WINDOW.z - this.lampAt.z, LENS_HALO.fades[0], LENS_HALO.fades[1])) *
            // (And where its way begins or ends a long way off, it comes up over the first of it and goes
            // over the last: it is not there one moment and gone the next. One that comes in out of the
            // distance and ends at the building has its halo all the way in.)
            (c.haloEnds[0] ? THREE.MathUtils.smoothstep(c.t, 0.0, 0.1) : 1) *
            (c.haloEnds[1] ? 1 - THREE.MathUtils.smoothstep(c.t, 0.88, 0.99) : 1);
          // (each flyer's own halo: round the brightest of its lamps that make one)
          const mine = this.halos[c.haloIs ?? haloed];
          if (mine && (light.r + light.g + light.b) * seen > mine.light.r + mine.light.g + mine.light.b) {
            if (c.haloIs === undefined) c.haloIs = haloed++;
            mine.light.copy(light).multiplyScalar(seen);
            mine.at.copy(this.lampAt);
          }
        }
      }
      // where it stands in the window, as the examiner sees it
      const k = (EYE.z - WINDOW.z) / (EYE.z - c.root.position.z);
      this.seen.copy(c.root.position).sub(EYE).multiplyScalar(k).add(EYE);
      const u = (this.seen.x - WINDOW.x) / WINDOW.half;
      const v = (this.seen.y - WINDOW.y) / WINDOW.half;
      const looms = ((c.length / 3.25) * k) / (c.hauler ? 2.2 : 1);
      // A police flyer on a call: its red beam and its blue, going round, and what of each is in the room
      // just now: all the while it is crossing the two windows, and for a little before and after.
      c.onCall ??= c.lamps.some((lamp) => lamp.halo);
      if (c.onCall && c.root.position.z < WINDOW.z) {
        const inWindow = policeInWindows(u, v);
        const beams = policeBeams(c.root.position, this.time + 0.37 * c.serial);
        const red = beams.red * inWindow,
          blue = beams.blue * inWindow;
        const light = this.police.light;
        light.r += POLICE_RED.r * red + POLICE_BLUE.r * blue;
        light.g += POLICE_RED.g * red + POLICE_BLUE.g * blue;
        light.b += POLICE_RED.b * red + POLICE_BLUE.b * blue;
        const much = red + blue;
        // (from the lamps themselves, on its roof: where they are this frame, as it rolls and turns)
        this.lampAt
          .set(...POLICE_ROOF)
          .applyQuaternion(c.root.quaternion)
          .add(c.root.position);
        this.police.from.addScaledVector(this.lampAt, much);
        this.policeWeight += much;
        this.policeOpen += much * policeAtOpening(u, v);
      }

      if (c.near || c.hauler) {
        // How much of the window it actually stands in front of, from its own outline as the
        // examiner sees it: this is what cuts the light off, at once and by exactly that much.
        const size = k / WINDOW.half;
        const turned = c.visit ? Math.abs(Math.cos(c.visit.yaw)) : 1;
        const halfWide = (c.hauler ? mix(1.7, c.length / 2, turned) : c.length / 2) * size;
        const halfHigh = (c.screen ? 3.0 : c.hauler ? 2.4 : 0.4) * size;
        const lap = (at: number, half: number) => Math.max(0, Math.min(1, at + half) - Math.max(-1, at - half)) / 2;
        shadow.cover = Math.max(shadow.cover, lap(u, halfWide) * lap(v + (c.screen ? 0.5 * size : 0), halfHigh));
        const reach = c.hauler ? 2.4 : 1.6;
        const amount =
          Math.min(1, Math.max(0, (reach - Math.abs(u)) * 3)) * Math.min(1, Math.max(0, (1.5 - Math.abs(v)) * 3));
        if (amount * looms > shadow.amount * shadow.size || shadow.amount === 0) {
          this.path(c, Math.min(1, c.t + 0.01), this.tangent);
          shadow.amount = amount;
          shadow.x = u;
          shadow.y = v;
          // (the hauler keeps its nose the way it came, whichever way it is drifting)
          shadow.dir = c.visit
            ? Math.cos(c.visit.yaw) >= 0
              ? 1
              : -1
            : this.tangent.x - c.root.position.x >= 0
              ? 1
              : -1;
          shadow.size = c.hauler ? 2.6 : looms;
          shadow.boxy = c.hauler ? 1 : 0;
        }
        // heard a moment before it is seen
        if (!c.heard && Math.abs(u) < (c.hauler ? 3.2 : 3.4)) {
          c.heard = true;
          const from = u < 0 ? -1 : 1;
          if (c.screen) {
            const turn = this.time / ADVERT_SECONDS;
            this.onBarge(
              c.duration * (1 - c.t),
              from,
              Math.floor(turn) % ADVERTS.length,
              (1 - (turn - Math.floor(turn))) * ADVERT_SECONDS,
            );
          } else if (c.hauler) this.onHauler(c.duration * (1 - c.t), from);
          else this.onPass(c.cross, from);
        }
      }

      // the barge's screen throws its colour into the room while it is in the window
      if (c.screen) {
        c.screen.uniforms.uTime.value = this.time;
        const showing = ADVERTS[Math.floor(this.time / ADVERT_SECONDS) % ADVERTS.length];
        const inView = Math.min(1, Math.max(0, (2.3 - Math.abs(u)) * 1.1));
        this.glow
          .setRGB(showing[0], showing[1], showing[2])
          .multiplyScalar(0.2 * inView * (0.92 + 0.08 * Math.sin(this.time * 37)));
      }

      // the hauler's searchlights swing to and fro; when one comes round onto this window the room is flooded
      for (const b of c.beams) {
        const swing = 0.75 * Math.sin(this.time * b.rate + b.phase);
        const tilt = 0.3 * Math.sin(this.time * b.rate * 0.63 + b.phase * 1.7);
        // the mounting is aimed at the building (swing and tilt are measured from square-on to
        // its wall), so the craft's own turning has to be taken back out of it
        this.sway.set(tilt, swing, 0);
        b.pivot.quaternion
          .copy(this.unturn.copy(c.root.quaternion).invert())
          .multiply(this.aim.setFromEuler(this.sway));
        // the angle from this lamp to the window, set against where the lamp is pointing
        this.ahead.copy(b.pivot.position).applyQuaternion(c.root.quaternion).add(c.root.position);
        const toWindow = Math.atan2(WINDOW.x - this.ahead.x, WINDOW.z - this.ahead.z);
        const off = swing - toWindow;
        const hit = Math.exp(-(off * off) / 0.035) * Math.exp(-(tilt * tilt) / 0.12);
        // the glare is the lamp's own (it stands where the lamp is, and is drawn in line with it at the window:
        // see glareVertex), and swells as the beam comes round
        b.glare.visible = hit > 0.01 && !c.behind;
        b.glare.position.copy(this.ahead);
        b.glare.scale.setScalar(2.5 + 15.0 * hit);
        b.glare.material.uniforms.uLevel.value = hit;
        if (hit > this.beam.level) {
          this.beam.level = hit;
          this.beam.x = Math.max(-1, Math.min(1, -u * 0.6));
        }
      }
    }
    if (this.policeWeight > 1e-6) {
      this.police.from.multiplyScalar(1 / this.policeWeight);
      this.police.open = this.policeOpen / this.policeWeight;
    } else this.police.from.set(WINDOW.x, WINDOW.y, WINDOW.z - 10);
    this.glares.done();
  }

  private path(c: Craft, t: number, into: THREE.Vector3): THREE.Vector3 {
    return c.path.getPoint(Math.min(1, Math.max(0, t)), into);
  }

  /**
   * Put a body on its path at t, nose along the direction of travel, and
   * leaning into whatever turn it is making: its top tips toward the inside
   * of the curve, the more steeply the tighter it turns, as anything that
   * flies does. It also rocks a little, each in its own time.
   */
  /**
   * The barge is a big slow thing in moving air, and is never dead steady: it heaves a hand's
   * breadth, and its nose and one side rise and fall by a fraction of a degree. Very little.
   * Enough that it is seen to be afloat.
   */
  private ride(c: Craft): void {
    const t = this.time,
      p = c.rock;
    const root = c.root;
    root.position.y += BARGE_RIDE.heave * (Math.sin(t * 0.41 + p) + 0.4 * Math.sin(t * 0.97 + 2.1 * p));
    root.position.z += 0.5 * BARGE_RIDE.heave * Math.sin(t * 0.29 + 1.7 * p);
    this.rideTurn.set(
      BARGE_RIDE.roll * Math.sin(t * 0.53 + 0.6 * p),
      0,
      BARGE_RIDE.pitch * Math.sin(t * 0.37 + 1.3 * p),
    );
    root.quaternion.multiply(this.rideQuat.setFromEuler(this.rideTurn));
  }
  private readonly rideTurn = new THREE.Euler();
  private readonly rideQuat = new THREE.Quaternion();

  private place(object: THREE.Object3D, c: Craft, t: number): void {
    const u = Math.min(1, Math.max(0, t));
    this.path(c, u, object.position);
    c.path.getTangent(u, this.tangent);
    this.side.crossVectors(this.tangent, UP).normalize();
    this.lift.crossVectors(this.side, this.tangent).normalize();
    if (c.bank > 0) {
      // how its heading changes over the next stretch of path: that points to the inside of the turn
      const to = Math.min(1, u + 0.04);
      c.path.getTangent(to, this.ahead);
      c.path.getTangent(to - 0.04, this.before);
      this.ahead.sub(this.before);
      this.ahead.y = 0; // pulling up is not banking
      this.ahead.addScaledVector(this.tangent, -this.ahead.dot(this.tangent));
      const lean = Math.min(1.2, this.ahead.length() * c.bank);
      if (lean > 1e-4) this.lift.addScaledVector(this.ahead.normalize(), lean);
      this.lift.addScaledVector(this.side, 0.05 * Math.sin(this.time * 1.3 + c.rock)).normalize();
      this.side.crossVectors(this.tangent, this.lift).normalize();
    }
    this.basis.makeBasis(this.tangent, this.lift, this.side);
    object.quaternion.setFromRotationMatrix(this.basis);
    // Nothing that flies is held dead level on a dead straight line: whoever has the stick is always
    // correcting. It rolls a few degrees one way and back, noses up and down a little, and wanders
    // off its heading and returns, each at its own slow pace and each craft out of step with the rest.
    if (!c.hauler) {
      const own = c.rock + 0.7 * c.serial;
      object.rotateX(SWAYS.roll * Math.sin(this.time * 0.9 + own));
      object.rotateZ(SWAYS.pitch * Math.sin(this.time * 0.63 + 1.7 * own));
      object.rotateY(SWAYS.yaw * Math.sin(this.time * 0.47 + 2.3 * own));
    } else if (c.screen) {
      // (the barge too, as a big slow thing does it: less, and more slowly)
      object.rotateX(BARGE_SWAYS.roll * Math.sin(this.time * 0.31 + c.rock));
      object.rotateZ(BARGE_SWAYS.pitch * Math.sin(this.time * 0.23 + 1.7 * c.rock));
      object.rotateY(BARGE_SWAYS.yaw * Math.sin(this.time * 0.17 + 2.3 * c.rock));
    }
  }

  /**
   * Put the hauler where its call at the building has got to. It slows to a
   * stop on the way in and gathers way slowly on the way out, always nose
   * first. While it hangs there it is never quite still: it rides the air,
   * and it works: it turns in toward the building and swings its nose slowly
   * from side to side, looking it over, then comes round to the way it means
   * to go before it moves off.
   */
  private float(c: Craft, visit: Visit, dt: number): void {
    const root = c.root;
    const t = visit.clock;
    // where it is, and which way its nose should be pointing
    let want = visit.yaw,
      climb = 0;
    const facing = (curve: THREE.CatmullRomCurve3, at: number) => {
      curve.getTangentAt(Math.min(1, Math.max(0, at)), this.tangent);
      climb = Math.asin(Math.max(-1, Math.min(1, this.tangent.y)));
      // (going nearly straight up or down, it keeps the heading it has)
      if (Math.hypot(this.tangent.x, this.tangent.z) > 0.15) want = Math.atan2(this.tangent.z, this.tangent.x);
    };
    visitPoint(visit, t, root.position);
    if (t < visit.arriveFor) {
      const k = 1 - t / visit.arriveFor;
      facing(visit.arrive, 1 - k * k * k);
      climb *= k; // levelling out as it comes to rest
    } else if (t < visit.arriveFor + visit.hoverFor) {
      const hover = (t - visit.arriveFor) / visit.hoverFor;
      // Looking the building over: in toward it, and a slow swing to one side and then the
      // other. Every part of that begins and ends gently, and before it is quite done the nose
      // is already coming round, as gently, to the way it will go: there is no moment at which
      // it is told to be pointing somewhere else.
      facing(visit.leave, 0.12);
      const going = want;
      facing(visit.arrive, 1);
      const s = Math.min(1, hover / SCANNING);
      const swing = Math.sin(Math.PI * s) ** 2;
      const toBuilding = Math.sin(Math.PI / 2 - want) >= 0 ? 1 : -1;
      want += swing * (toBuilding * visit.turnIn + visit.scan * Math.sin(2 * Math.PI * visit.sweeps * s));
      want += Math.atan2(Math.sin(going - want), Math.cos(going - want)) * eased((hover - 0.5) / 0.47);
      climb = 0;
    } else {
      const k = Math.min(1, (t - visit.arriveFor - visit.hoverFor) / visit.leaveFor);
      facing(visit.leave, Math.max(0.12, underWay(k)));
      climb *= Math.min(1, k * 3);
    }
    // riding the air: a slow heave, and a slower wander from side to side and to and fro
    const p = visit.phase;
    root.position.x += 0.16 * Math.sin(t * 0.47 + p * 1.3);
    root.position.y += 0.22 * Math.sin(t * 0.83 + p) + 0.09 * Math.sin(t * 1.9 + p * 2.1);
    root.position.z += 0.12 * Math.sin(t * 0.36 + p * 0.7);

    // It comes round to that heading as something heavy does: gathering the
    // turn, then checking it, by the shorter way.
    const off = Math.atan2(Math.sin(want - visit.yaw), Math.cos(want - visit.yaw));
    const quick = 1.25; // how briskly it answers its helm
    visit.yawRate += (quick * quick * off - 2 * quick * visit.yawRate) * dt;
    visit.yawRate = Math.max(-0.8, Math.min(0.8, visit.yawRate));
    visit.yaw += visit.yawRate * dt;
    // nose up to climb and down to sink, but only by so much: it is a lorry, not a fighter
    const nose = Math.max(-0.28, Math.min(0.28, climb * 0.55));
    visit.pitch += (nose - visit.pitch) * (1 - Math.exp(-dt / 1.1));

    this.tangent.set(
      Math.cos(visit.pitch) * Math.cos(visit.yaw),
      Math.sin(visit.pitch),
      Math.cos(visit.pitch) * Math.sin(visit.yaw),
    );
    this.side.crossVectors(this.tangent, UP).normalize();
    this.lift.crossVectors(this.side, this.tangent).normalize();
    // banking into its own turn, and the small rolling of a thing hung in the air
    const roll = Math.max(-0.16, Math.min(0.16, 0.24 * visit.yawRate)) + 0.02 * Math.sin(t * 0.61 + p * 1.9);
    this.lift.addScaledVector(this.side, Math.tan(roll)).normalize();
    this.side.crossVectors(this.tangent, this.lift).normalize();
    this.basis.makeBasis(this.tangent, this.lift, this.side);
    root.quaternion.setFromRotationMatrix(this.basis);
  }

  private retire(c: Craft): void {
    this.group.remove(c.root, ...c.ghosts);
    for (const m of c.bodies) m.dispose();
    for (const l of c.lamps) (l.mesh.material as THREE.Material).dispose();
    c.screen?.dispose();
    for (const b of c.beams) {
      this.group.remove(b.glare);
      b.glare.material.dispose();
    }
    for (const b of c.beams)
      b.pivot.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
        }
      });
  }
}
