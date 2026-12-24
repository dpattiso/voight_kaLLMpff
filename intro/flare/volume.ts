import * as THREE from 'three';
import type { FlareKind } from '../city';

// The fire a tall stack throws up, followed as a solid of burning gas: worked out as a fluid in three
// dimensions when the page starts, on the graphics card, and kept as a run of solids, one for each moment
// of its life, which every such fire then looks through in its own time and from its own side.
// (?flares=volume in the address.)
//
// A box that has to hold the whole plume at its tallest is nearly all empty air for most of the fire's
// life. So the box the gas is followed in is not a fixed one: it grows with the plume, about the burner,
// and its cells grow with it. The first puff out of the burner is followed as finely, for its size, as the
// great ball is at the end, and the same few cells are always enough. It helps the playing back as well:
// from one kept moment to the next the gas hardly moves in a box that is growing with it, so one moment
// can be faded into the next with no doubling of its edges.
//
// The shape of the fire and the whole of its life are the fluid's doing. The burner throws a short hard
// puff of fuel from a wide mouth, turning as it throws, so that the fuel is flung out into a ball and not
// shot up as a column; feeds a thin stem of gas up under the ball for a while; and shuts. The ball goes on
// up of its own heat. Then the fire burns out from the foot: the stem first, and the ball last, and that
// toward its own heart, high up. How high the plume stands is found on the card as it goes, so the burning
// out knows where the top is without being told.
//
// Cells so few cannot hold the fine billows of a fireball, so those are a grain laid on as the fire is
// drawn. But the grain is fixed to the gas, not to the air: the fluid carries, with everything else, where
// each bit of gas was when the grain was last begun, and the grain is looked up there. So it travels with
// the gas. Grain that the gas has pulled too far out of shape is of less use, so it is kept in several
// lots, each begun afresh in its turn, and as one lot's heads sink back the next lot's swell up through
// them.
//
// The fire's light is its own. What is hot glows, by how hot it is. But a fireball is a round thing, and
// is seen to be one: the gas that has come up through its middle and over its crown is its freshest and
// brightest, and what has rolled down its flanks and under its lumps is older, cooler and sootier. So the
// skin is lit by which way it faces, up or down, as well as by the heads of its grain; soot gathers in the
// creases and under the overhangs first, and spreads from there as the fire ages; and the glow in the air
// round the fire is the fire's own picture, spread out.
//
// Several bursts are followed, each blown out of the burner in its own way and into its own wind, so that
// two stacks side by side need not throw up the same fire. The wind blows the one way over the whole city,
// and each fire is seen from the side the eye is really on, turned a little by its own number besides.

/** The box the gas is followed in, in cells; and how its layers are laid out as tiles in a flat sheet. */
const CELLS = { x: 48, y: 64, z: 48 };
const TILES = { x: 8, y: 6 };
const SHEET = { x: CELLS.x * TILES.x, y: CELLS.y * TILES.y };
/** The same at half the fineness, which is enough for the things that are smooth. */
const HALF = { x: 24, y: 32, z: 24 };
const HALF_TILES = { x: 8, y: 3 };
const HALF_SHEET = { x: HALF.x * HALF_TILES.x, y: HALF.y * HALF_TILES.y };
/** And at a quarter of it, which is enough for the gas's broad motion, and for the grain's place, which is carried by that and is as smooth. */
const QUARTER = { x: 12, y: 16, z: 12 };
const QUARTER_TILES = { x: 6, y: 2 };
const QUARTER_SHEET = { x: QUARTER.x * QUARTER_TILES.x, y: QUARTER.y * QUARTER_TILES.y };
/**
 * Where the burner's tip most often is in the box, in cells: to the windward side of its middle, since the
 * plume is blown the other way. (A burst whose ball is flung well to one side has its burner further from
 * that side, so that the ball is not cut off at the box's wall: see `mx` and `mz` below.)
 */
const MOUTH = { x: 21, y: 5, z: 25 };
/** How many moments of a life are kept; how long a life is as the gas is followed, in seconds; and how much closer together the early ones are. */
const FRAMES = 40;
const LASTS = 5.2;
const EARLY = 1.5;
/** How much of the keeping is closer still about the first instants, when the fire changes fastest of all: there the kept moments are a screen's frame or so apart. */
const SOON = 0.25;
/** Which kept moment (and between) a fire so far through its life is at; and, the other way about, how far through a life a kept moment is. */
const keptAt = (through: number): number =>
  (FRAMES - 1) * ((1 - SOON) * Math.pow(through, 1 / EARLY) + SOON * Math.pow(through, 1 / (2 * EARLY)));
const throughAt = (frame: number): number => {
  if (frame >= FRAMES - 1) return 1;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 40; i++) {
    const mid = 0.5 * (low + high);
    if (keptAt(mid) < frame) low = mid;
    else high = mid;
  }
  return 0.5 * (low + high);
};
/**
 * The burner. The gas leaves it as a jet. The jet's first stretch is laid down, not followed: a cone
 * standing on the tip, `foot` wide (its radius, in the fire's own sizes) where it leaves the burner and `tall`
 * high, as wide at its top as the burst then blowing has it, and the gas is let go at the cone's top. So the
 * fire is no wider than the burner where it leaves it, however coarse the cells have grown. The mouth takes
 * `opens` seconds to open wide, and for its first `rounds` seconds the jet's top is round and not cut off
 * flat: so the fire leaves the burner as a bud that swells, not as a plug or a funnel.
 */
const BURNER = { foot: 0.045, tall: 0.3, opens: 0.06, rounds: 0.1 };
/**
 * The bursts that are followed, and how each differs from the others: the wind it is blown into (the fire's own
 * sizes a second); how fast the gas is thrown out at first, from how wide a mouth, for how long (seconds) and
 * how long that takes to die away; how far to the side the throw is flung as it turns about the stack (`spray`,
 * as a share of its speed: it is this that makes a ball of it and not a column); how fast and from how wide a
 * mouth the stem of gas that follows is fed, how much of that gas is fuel (the rest is air mixed into it
 * already, so that it burns at once and the stem is a thin one), and when the burner shuts; how hard a second
 * puff follows the first, and when; where its wavering begins; where its burner is in the box, across and
 * deep (`mx`, `mz`); and how the box grows about it: the box is as many cells as it `HOLDS` from the burner up
 * to a height that begins at `GROWS.first`, shoots up by `GROWS.jump` in the first fifth of a second as the
 * jet does, and climbs by `more` besides, ever more slowly, as the plume does (most of that in `slowly`
 * seconds). (How the box grows is fitted to how each plume climbs: its top is kept some forty to fifty cells
 * above the burner, the widest of them the lowest, so that their sides clear the box's walls.)
 */
interface Burst {
  wind: number;
  fast: number;
  mouth: number;
  hard: number;
  fades: number;
  spray: number;
  stem: number;
  bore: number;
  fuel: number;
  shuts: number;
  again: number;
  when: number;
  wavers: number;
  mx: number;
  mz: number;
  more: number;
  slowly: number;
}
const BURSTS: Burst[] = [
  // a ball on a thin stem, leaning
  {
    wind: 0.08,
    fast: 6.3,
    mouth: 0.17,
    hard: 0.26,
    fades: 0.064,
    spray: 0.4,
    stem: 1.4,
    bore: 0.05,
    fuel: 0.15,
    shuts: 1.2,
    again: 0,
    when: 0.9,
    wavers: 4,
    mx: 15,
    mz: MOUTH.z,
    more: 6.2,
    slowly: 3.0,
  },
  // a tall column of lumps, with a knob on it
  {
    wind: 0.1,
    fast: 7.0,
    mouth: 0.12,
    hard: 0.13,
    fades: 0.2,
    spray: 0,
    stem: 1.8,
    bore: 0.08,
    fuel: 0.5,
    shuts: 2.2,
    again: 0.3,
    when: 0.9,
    wavers: 2.4,
    mx: MOUTH.x,
    mz: MOUTH.z,
    more: 5.2,
    slowly: 2.6,
  },
  // a round ball on a stem, as a mushroom is
  {
    wind: 0.12,
    fast: 6.3,
    mouth: 0.17,
    hard: 0.26,
    fades: 0.064,
    spray: 0.45,
    stem: 1.4,
    bore: 0.05,
    fuel: 0.15,
    shuts: 1.2,
    again: 0,
    when: 0.8,
    wavers: 10.5,
    mx: MOUTH.x,
    mz: 20,
    more: 5.7,
    slowly: 3.4,
  },
  // a ball of lumps on a thin stem, which lets go of the burner early
  {
    wind: 0.16,
    fast: 6.3,
    mouth: 0.17,
    hard: 0.26,
    fades: 0.064,
    spray: 0.45,
    stem: 1.4,
    bore: 0.05,
    fuel: 0.15,
    shuts: 1.2,
    again: 0,
    when: 1.5,
    wavers: 8.3,
    mx: MOUTH.x,
    mz: MOUTH.z,
    more: 5.7,
    slowly: 3.4,
  },
];
/** How many cells there are from the burner up to the height the box is grown to hold; and how every burst's box begins. */
const HOLDS = 54;
const GROWS = { first: 0.6, jump: 0.5 };
/** How fast the throw's spray turns about the stack: some five times round in a second. */
const TURNS = 30;
const cellAt = (burst: Burst, t: number): number =>
  (GROWS.first + GROWS.jump * (1 - Math.exp(-t / 0.2)) + burst.more * (1 - Math.exp(-t / burst.slowly))) / HOLDS;
/**
 * The dying. From `from` of the life on (or from when the burner shuts, if that is later) the fire burns out
 * from the foot up: a line climbs the plume, the gas under it stops burning and cools, and `lag` cells further
 * down (give or take `band`) it thins away to nothing. The line starts `under` the burner, and by `by` of the
 * life it would be `over` cells above the plume's top, wherever that has got to: the top is found on the card,
 * as the gas is followed. It is a ragged line, `ragged` cells out either way, and the plume's thick heart
 * counts as standing as much as `core` cells higher than it does: so the ball is eaten from below and from
 * its edges at once, cools to an ember before it goes, and what is left last is its heart, high up.
 */
const DIES = { from: 0.45, by: 1.02, under: -12.4, over: 19.4, lag: 6, band: 5, ragged: 7, core: 12 };
/** The way the wind blows over the city, as the fire's own shader has it for the flames that are always there: a thrown fire is blown the same way. */
const WIND = { x: 0.26 / Math.hypot(0.26, 0.12), z: -0.12 / Math.hypot(0.26, 0.12) };
/** How many times over the air's pressure is settled, each step; and the longest a step may be, in seconds. */
const SETTLES = 16;
const LONGEST = 1 / 30;
/**
 * The grain is kept in lots, each begun afresh every so many kept moments, turn about: how many lots, and how
 * many moments one lives.
 */
const LOTS = 3;
const LIVES = 12;
/**
 * How far off, in cells a quarter as fine, the gas's motion is smoothed each time over (the first time, not at
 * all). What it is after the second time over is kept by as well: that is where the gas lies, near enough, and
 * the plume's top is found from it.
 */
const CALMS = [0, 1.5, 2.5, 1.5];
/** How much sooner or later than its turn (in kept moments) a lot gives way to the next, from one part of the fire to another. */
const SWAYS = 0.75;
/**
 * How far the gas may pull a lot out of shape before it is no longer to be trusted: drawn out to this many
 * times its length along the gas's skin, or squeezed up to this many times as close.
 */
const PULLS = { drawn: 1.9, squeezed: 2.2 };
/** The hottest and the sootiest the gas is kept as being. */
const HOTTEST = 1.25;
const SOOTIEST = 2.0;
/** The grain's own solid: how many cells across (it is the same again beyond), and how many of the fire's own sizes that is. */
const GRAIN = 96;
const GRAIN_SPANS = 1.5;
/** How many times finer the smallest heads of all are: the grain looked up again, so many times as close. */
const FINER = 2.7;
/** How many dots of the small pictures of the life go to a cell. */
const PRINT = 1.5;
/** How many strides the line of sight is followed through the gas in, at the most. */
const STRIDES = 24;

const one = (n: number): string => (Number.isInteger(n) ? `${n}.0` : `${n}`);
const lots = Array.from({ length: LOTS }, (_, lot) => lot);

const fullVertex = /* glsl */ `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// What both the following of the gas and the drawing of it know: how the box is laid out, how big its
// cells are at a time, and how bright soot of a given heat glows.
const plan = /* glsl */ `
const vec3 VOL_CELLS = vec3(${one(CELLS.x)}, ${one(CELLS.y)}, ${one(CELLS.z)});
const vec2 VOL_TILES = vec2(${one(TILES.x)}, ${one(TILES.y)});
const vec2 VOL_SHEET = vec2(${one(SHEET.x)}, ${one(SHEET.y)});
const vec3 VOL_HALF = vec3(${one(HALF.x)}, ${one(HALF.y)}, ${one(HALF.z)});
const vec2 VOL_HALF_TILES = vec2(${one(HALF_TILES.x)}, ${one(HALF_TILES.y)});
const vec2 VOL_HALF_SHEET = vec2(${one(HALF_SHEET.x)}, ${one(HALF_SHEET.y)});
const vec3 VOL_QUARTER = vec3(${one(QUARTER.x)}, ${one(QUARTER.y)}, ${one(QUARTER.z)});
const vec2 VOL_QUARTER_TILES = vec2(${one(QUARTER_TILES.x)}, ${one(QUARTER_TILES.y)});
const vec2 VOL_QUARTER_SHEET = vec2(${one(QUARTER_SHEET.x)}, ${one(QUARTER_SHEET.y)});
// (where each burst's burner is in the box, and where most are)
const vec3 VOL_HOME = vec3(${one(MOUTH.x)}, ${one(MOUTH.y)}, ${one(MOUTH.z)});
const vec3 VOL_MOUTHS[${BURSTS.length}] = vec3[${BURSTS.length}](${BURSTS.map((b) => `vec3(${one(b.mx)}, ${one(MOUTH.y)}, ${one(b.mz)})`).join(', ')});
const float VOL_HOTTEST = ${one(HOTTEST)};
const float VOL_SOOTIEST = ${one(SOOTIEST)};
const vec2 VOL_GROWS[${BURSTS.length}] = vec2[${BURSTS.length}](${BURSTS.map((b) => `vec2(${one(b.more)}, ${one(b.slowly)})`).join(', ')});
float volCell(float t, float burst) {
  vec2 grows = VOL_GROWS[int(burst)];
  return (${one(GROWS.first)} + ${one(GROWS.jump)} * (1.0 - exp(-t / 0.2)) + grows.x * (1.0 - exp(-t / grows.y))) / ${one(HOLDS)};
}
vec2 volTile(float layer) { return vec2(mod(layer, VOL_TILES.x), floor(layer / VOL_TILES.x)) * VOL_CELLS.xy; }
vec2 volHalfTile(float layer) { return vec2(mod(layer, VOL_HALF_TILES.x), floor(layer / VOL_HALF_TILES.x)) * VOL_HALF.xy; }
vec2 volQuarterTile(float layer) { return vec2(mod(layer, VOL_QUARTER_TILES.x), floor(layer / VOL_QUARTER_TILES.x)) * VOL_QUARTER.xy; }
// (Nothing to speak of until it is well alight; then it doubles and doubles again for every little more heat.)
float volShine(float heat) { return max(0.75 * exp(5.0 * (min(heat, 0.9) - 0.9)) - 0.01, 0.0); }
`;

// What every pass over the box knows: which cell it is at, and how to read the box at a cell or between cells.
const box = /* glsl */ `
${plan}
uniform vec3 uMouth;      // where the burner's tip is in the box, for the burst being followed
#define VOL_MOUTH uMouth
uniform float uDt;
uniform float uCell;      // how big a cell is now
uniform float uCellWas;   // and how big it was a step ago
uniform float uBore;      // how wide the top of the burner's jet is now
uniform float uTall;      // and how tall the jet has got
uniform float uRounds;    // and how round its top still is
uniform vec3 uWind;
// The burning itself: how much air a measure of fuel needs, how fast it burns once it has it (slowly: a ball
// of fuel goes on burning at its skin for a second or more), what heat and what soot come of it, how much
// more soot when it burns short of air, how much the burnt gas swells, how fast heat is lost, and how much
// hotter than gas that is burnt the gas that is burning still is taken to be.
const float NEEDS = 4.0;
const float BURNS = 0.8;
const float HEATS = 20.0;
const float SOOTS = 20.0;
const float RICH = 0.7;
const float SWELLS = 15.0;
const float COOLS = 0.12;
const float FLAMES = 3.0;

vec3 here() {
  vec2 tile = floor(gl_FragCoord.xy / VOL_CELLS.xy);
  return vec3(gl_FragCoord.xy - tile * VOL_CELLS.xy, tile.x + tile.y * VOL_TILES.x + 0.5);
}
vec3 hereHalf() {
  vec2 tile = floor(gl_FragCoord.xy / VOL_HALF.xy);
  return vec3(gl_FragCoord.xy - tile * VOL_HALF.xy, tile.x + tile.y * VOL_HALF_TILES.x + 0.5);
}
vec3 hereQuarter() {
  vec2 tile = floor(gl_FragCoord.xy / VOL_QUARTER.xy);
  return vec3(gl_FragCoord.xy - tile * VOL_QUARTER.xy, tile.x + tile.y * VOL_QUARTER_TILES.x + 0.5);
}
bool outside(vec3 c) { return any(lessThan(c, vec3(0.0))) || any(greaterThan(c, VOL_CELLS)); }
// (exactly the cell, for looking at a cell's neighbours)
vec4 cell(highp sampler2D block, vec3 c) {
  c = clamp(c, vec3(0.5), VOL_CELLS - 0.5);
  return texelFetch(block, ivec2(volTile(floor(c.z)) + floor(c.xy)), 0);
}
vec4 halfCell(highp sampler2D kept, vec3 c) {
  c = clamp(c, vec3(0.5), VOL_HALF - 0.5);
  return texelFetch(kept, ivec2(volHalfTile(floor(c.z)) + floor(c.xy)), 0);
}
// (between cells, smoothly: two layers, and never over a tile's edge into the next)
vec4 blockAt(highp sampler2D block, vec3 p) {
  p = clamp(p, vec3(0.5), VOL_CELLS - 0.5);
  float z = p.z - 0.5;
  float below = floor(z);
  float above = min(below + 1.0, VOL_CELLS.z - 1.0);
  return mix(textureLod(block, (volTile(below) + p.xy) / VOL_SHEET, 0.0), textureLod(block, (volTile(above) + p.xy) / VOL_SHEET, 0.0), z - below);
}
// (and something kept at half the fineness, between its cells)
vec4 halfAt(highp sampler2D kept, vec3 p) {
  p = clamp(0.5 * p, vec3(0.5), VOL_HALF - 0.5);
  float z = p.z - 0.5;
  float below = floor(z);
  float above = min(below + 1.0, VOL_HALF.z - 1.0);
  return mix(textureLod(kept, (volHalfTile(below) + p.xy) / VOL_HALF_SHEET, 0.0), textureLod(kept, (volHalfTile(above) + p.xy) / VOL_HALF_SHEET, 0.0), z - below);
}
// (and something kept at a quarter of the fineness: at a place given in its own cells)
vec4 quarterAt(highp sampler2D kept, vec3 q) {
  q = clamp(q, vec3(0.5), VOL_QUARTER - 0.5);
  float z = q.z - 0.5;
  float below = floor(z);
  float above = min(below + 1.0, VOL_QUARTER.z - 1.0);
  return mix(textureLod(kept, (volQuarterTile(below) + q.xy) / VOL_QUARTER_SHEET, 0.0), textureLod(kept, (volQuarterTile(above) + q.xy) / VOL_QUARTER_SHEET, 0.0), z - below);
}
// Where the gas now at a cell was a step ago, in the cells as they were then: the air has carried it, and
// the box has grown about the burner meanwhile.
vec3 cameFrom(highp sampler2D air, vec3 c) {
  vec3 was = VOL_MOUTH + (c - VOL_MOUTH) * (uCell / uCellWas);
  return was - uDt * blockAt(air, was).xyz / uCellWas;
}
// How much a cell is in the burner's jet: a cone standing on the tip, no wider there than the burner is,
// and soft at its edge.
float mouthAt(vec3 c) {
  vec3 off = (c - VOL_MOUTH) * uCell;
  float soft = max(0.8 * uCell, 0.012);
  float wide = mix(${one(BURNER.foot)}, uBore, clamp(off.y / ${one(BURNER.tall)}, 0.0, 1.0));
  // (and while it is growing out of the burner it is round at its top, as a bud of flame is: not cut off flat)
  wide *= mix(1.0, sqrt(clamp((uTall - off.y) / max(uBore, soft), 0.0, 1.0)), uRounds);
  return (1.0 - smoothstep(wide - soft, wide + soft, length(off.xz))) * smoothstep(-soft, 0.0, off.y) * (1.0 - smoothstep(uTall - soft, uTall + soft, off.y));
}
// A smooth unevenness, from one part of the box to another: between a half less and a half more.
float knot(vec3 id) {
  id = fract(id * vec3(0.1031, 0.1130, 0.0973) + 0.137);
  id += dot(id, id.yzx + 31.32);
  return fract((id.x + id.y) * id.z) - 0.5;
}
float lump(vec3 q) {
  vec3 i = floor(q), f = fract(q);
  f = f * f * (3.0 - 2.0 * f);
  float sum = 0.0;
  for (int k = 0; k < 8; k++) {
    vec3 g = vec3(float(k & 1), float((k >> 1) & 1), float(k >> 2));
    vec3 w = mix(1.0 - f, f, g);
    sum += w.x * w.y * w.z * knot(i + g);
  }
  return sum;
}
// (fuel that has the air to burn with)
float canBurn(vec4 gas) { return min(gas.b, max(1.0 - gas.a, 0.0) / NEEDS); }
// How much of it burns in a step: no more than the air about it can make room for.
float burnsNow(vec4 gas) {
  return min(canBurn(gas) * (1.0 - exp(-BURNS * uDt)), 0.25 / SWELLS);
}
`;

// A sheet filled with one thing all over: the air as the wind has it, before any fire; or nothing.
const fillFragment = /* glsl */ `
uniform vec4 uFill;
void main() {
  gl_FragColor = uFill;
}
`;

// Carrying, done sharply. Something carried by the air is first carried forward, then that is carried back
// again: what comes back is not quite what set out, since each carrying blurs a little, and half the
// difference is how much the first carrying was out by. Put right by that (and kept within what was there
// to be carried), the thing holds its edges, where carried plainly it would be mush within a second.
const thereFragment = /* glsl */ `
${box}
uniform highp sampler2D tAir;
uniform highp sampler2D tWas;
void main() {
  gl_FragColor = blockAt(tWas, cameFrom(tAir, here()));
}
`;
const backFragment = /* glsl */ `
${box}
uniform highp sampler2D tAir;
uniform highp sampler2D tThere;
void main() {
  vec3 c = here();
  gl_FragColor = blockAt(tThere, VOL_MOUTH + ((c - VOL_MOUTH) * uCellWas + uDt * cell(tAir, c).xyz) / uCell);
}
`;
const sharp = /* glsl */ `
uniform highp sampler2D tAir;
uniform highp sampler2D tWas;
uniform highp sampler2D tThere;
uniform highp sampler2D tBack;
vec4 carried(vec3 c) {
  vec3 was = VOL_MOUTH + (c - VOL_MOUTH) * (uCell / uCellWas);
  vec3 from = was - uDt * blockAt(tAir, was).xyz / uCellWas;
  // (what comes in over the box's walls is the wind)
  if (outside(from)) return vec4(uWind, 0.0);
  vec4 better = cell(tThere, c) + 0.5 * (blockAt(tWas, was) - blockAt(tBack, was));
  vec3 corner = floor(from - 0.5) + 0.5;
  vec4 least = vec4(1e9), most = vec4(-1e9);
  for (int k = 0; k < 8; k++) {
    vec4 one = cell(tWas, corner + vec3(float(k & 1), float((k >> 1) & 1), float(k >> 2)));
    least = min(least, one);
    most = max(most, one);
  }
  return clamp(better, least, most);
}
`;

// The gas: heat, soot, fuel not yet burnt, and how much of the air is used up. It is carried by the air,
// the burner puts fuel in, and the fuel burns where it has met air enough.
const gasFragment = /* glsl */ `
${box}
uniform highp sampler2D tAir;
uniform highp sampler2D tGas;
uniform highp sampler2D tCalm;
uniform highp sampler2D tTops;
uniform float uFeeds;
uniform float uRich;
uniform float uDies;
void main() {
  vec3 c = here();
  // (Carried plainly, not sharply as the air is: the blurring of that is the mixing of fuel and air into
  // one another, which cells so coarse cannot show, and without it the fuel would never meet the air it
  // burns in. Carried sharply, the gas breaks up into flat-sided scraps besides.)
  vec3 from = cameFrom(tAir, c);
  vec4 gas = outside(from) ? vec4(0.0) : blockAt(tGas, from);
  // (the jet is fuel, or fuel and air together, alight from the burner's tip up)
  float mouth = mouthAt(c) * uFeeds;
  gas.b = mix(gas.b, uRich, mouth);
  gas.a = mix(gas.a, 0.9 * uRich, mouth);
  gas.r = max(gas.r, 0.5 * mouth);
  gas.g = max(gas.g, 0.4 * mouth);
  // (Burnt gas is hot, and takes up several times the room it did: so what is in the cell is thinned by
  // as much, the new burnt gas with it.)
  float burned = burnsNow(gas);
  float thinned = 1.0 + SWELLS * burned;
  gas.b = (gas.b - burned) / thinned;
  gas.a = 1.0 - (1.0 - gas.a - NEEDS * burned) / thinned;
  gas.r = min((gas.r + HEATS * burned) / thinned, VOL_HOTTEST);
  gas.g = min((gas.g + SOOTS * burned * (1.0 + RICH * gas.b)) / thinned, VOL_SOOTIEST);
  // (The hotter, the faster it cools: white heat is gone in a moment, and a dull red lingers. And it is the
  // burnt gas that is hot, however much air it is spread through: so it is by its own heat that it cools,
  // not by the heat of the air and gas together.)
  float own = gas.r / max(gas.g, 0.05);
  float o2 = own * own;
  gas.r -= uDt * (COOLS * o2 * o2 + 0.03 * own) * min(gas.g, 1.0);
  // It burns out from the foot up, at the last: under a ragged line that climbs the plume the fuel is spent
  // and the gas cools, and a little further down the gas thins away to nothing, not all at once. The line
  // makes for the plume's top, which is known from the card (how high the gas has stood, in the fire's own
  // sizes). And the plume's thick heart, going by where its gas lies broadly, counts as standing higher than
  // it does, and so outlasts the thin gas round it. So the stem goes first, and the ball at the plume's top
  // last, and that from below and from its edges, as an ember, toward its own heart.
  if (uDies > 0.0) {
    vec4 tops = texelFetch(tTops, ivec2(0), 0);
    float heart = smoothstep(0.15, 0.85, quarterAt(tCalm, 0.25 * c).a / max(tops.g, 1e-3));
    float high = c.y - VOL_MOUTH.y + ${one(1.5 * DIES.ragged)} * lump((c - VOL_MOUTH) / 12.0 + 3.7) + ${one(0.9 * DIES.ragged)} * lump((c - VOL_MOUTH) / 5.0 + 11.3) + ${one(DIES.core)} * heart;
    float out_ = mix(${one(DIES.under)}, tops.r / uCell + ${one(DIES.over)}, uDies);
    float spent = smoothstep(out_ + 2.0, out_ - 2.0, high);
    float went = smoothstep(out_ - ${one(DIES.lag - DIES.band)}, out_ - ${one(DIES.lag + DIES.band)}, high);
    gas.b *= exp(-8.0 * uDt * spent);
    gas.rg *= exp(-vec2(3.5 * spent + 6.0 * went, 6.0 * went) * uDt);
  }
  gl_FragColor = max(gas, 0.0);
}
`;

// How the body of the gas is moving, broadly: the air's motion, counted only for as much gas as it carries,
// and smoothed over about the width of the plume, at a quarter of the fineness. (First the sixty-four cells
// that go to one are taken together, each for the gas in it; and then each of those with those round it,
// several times over and a good way off.) The rush up the middle of the plume is lost in it, and the still
// air beside the plume does not slow it: it is how the ball and the stem are travelling, as bodies.
const calmFragment = /* glsl */ `
${box}
uniform highp sampler2D tAir;
uniform highp sampler2D tGas;
uniform highp sampler2D tCalm;
uniform float uFirst;
uniform float uWide;
void main() {
  vec3 q = hereQuarter();
  vec4 sum = vec4(0.0);
  if (uFirst > 0.5) {
    for (int k = 0; k < 16; k++) {
      float layer = floor(4.0 * q.z) - 2.0 + float(k >> 2);
      vec2 at = (volTile(layer) + 4.0 * q.xy + 2.0 * vec2(float(k & 1), float((k >> 1) & 1)) - 1.0) / VOL_SHEET;
      float weighs = textureLod(tGas, at, 0.0).g + 0.002;
      sum += vec4(textureLod(tAir, at, 0.0).xyz * weighs, weighs) / 16.0;
    }
  } else {
    vec3 e = vec3(uWide, 0.0, 0.0);
    sum = (2.0 * quarterAt(tCalm, q) + quarterAt(tCalm, q + e.xyy) + quarterAt(tCalm, q - e.xyy) + quarterAt(tCalm, q + e.yxy) + quarterAt(tCalm, q - e.yxy) + quarterAt(tCalm, q + e.yyx) + quarterAt(tCalm, q - e.yyx)) / 8.0;
  }
  gl_FragColor = sum;
}
`;

// How high the plume stands, how fast its top is climbing, and how thick its heart is: found on the card at
// each kept moment, from where the gas lies broadly, a column of the sheet at a time and then all of those
// together. Nothing is read back for it: what is found is put in a sheet of one dot, for the gas and the
// grain to look at. (The top is kept as a height in the fire's own sizes, and never comes down: the box's
// cells grow, and the dying must not lose its mark as the top is eaten.)
const rowsFragment = /* glsl */ `
${box}
uniform highp sampler2D tNarrow;
uniform highp sampler2D tCalm;
uniform highp sampler2D tTops;
void main() {
  int x = int(gl_FragCoord.x);
  // (the plume's top is where its gas thins to a share of what it was at its thickest, a moment ago)
  float thin = max(0.3 * texelFetch(tTops, ivec2(0), 0).a, 0.004);
  float top = 0.0, most = 0.0, thickest = 0.0;
  for (int k = 0; k < ${QUARTER_SHEET.y}; k++) {
    float gas = texelFetch(tNarrow, ivec2(x, k), 0).a;
    // (and between one cell and the next above it, as far up as the gas would thin to that)
    float above = k % ${QUARTER.y} == ${QUARTER.y - 1} ? 0.0 : texelFetch(tNarrow, ivec2(x, k + 1), 0).a;
    if (gas > thin) top = max(top, 4.0 * (float(k % ${QUARTER.y}) + clamp((gas - thin) / max(gas - above, 1e-5), 0.0, 1.0)) + 2.0 - VOL_MOUTH.y);
    thickest = max(thickest, gas);
    most = max(most, texelFetch(tCalm, ivec2(x, k), 0).a);
  }
  gl_FragColor = vec4(top, most, thickest, 0.0);
}
`;
const topsFragment = /* glsl */ `
${box}
uniform highp sampler2D tRows;
uniform highp sampler2D tTops;
uniform float uSince;
void main() {
  float top = 0.0, most = 0.0, thickest = 0.0;
  for (int k = 0; k < ${QUARTER_SHEET.x}; k++) {
    vec4 row = texelFetch(tRows, ivec2(k, 0), 0);
    top = max(top, row.r);
    most = max(most, row.g);
    thickest = max(thickest, row.b);
  }
  // (and how fast the top is climbing: by how much it is higher than it was, a kept moment ago)
  float was = texelFetch(tTops, ivec2(0), 0).r;
  float now = max(was, top * uCell);
  gl_FragColor = vec4(now, most, min((now - was) / max(uSince, 1e-4), 8.0), thickest);
}
`;

// The grain's own place: how far, in cells, the gas at a cell has come since the grain was last begun.
// (It is smooth enough to be followed at half the fineness.) The grain is carried by the gas's broad motion.
// Carried by the air itself it would be wound up into streaks in a moment, and would be thrown up the middle
// of the plume while the plume's skin, which is what is seen, climbs at its own pace. Carried so, it travels
// with the ball and the stem as they travel, and the small eddies knead the gas under it.
const restFragment = /* glsl */ `
${box}
uniform highp sampler2D tCalm;
uniform highp sampler2D tRest;
uniform highp sampler2D tTops;
void main() {
  vec3 c = 2.0 * hereHalf();
  vec3 was = VOL_MOUTH + (c - VOL_MOUTH) * (uCell / uCellWas);
  vec4 calm = quarterAt(tCalm, 0.25 * was);
  vec3 going = calm.xyz / max(calm.a, 1e-6);
  // (But the plume's top climbs faster than its gas does, taken broadly: a fire grows at its skin, where what
  // was fuel becomes flame, and it swells as it burns. So that the grain keeps up with the skin it is seen
  // on, it is carried up no slower than its share of the top's climbing, by how high up the plume it is,
  // and the top fifth of the plume all but as fast as the top itself. (Not quite as fast: the top's climbing
  // is reckoned a kept moment late, and grain that outran the skin would be seen streaming up through it.))
  vec4 tops = texelFetch(tTops, ivec2(0), 0);
  float share = 0.9 * tops.b * clamp(1.25 * (was.y - VOL_MOUTH.y) * uCellWas / max(tops.r, 1e-3), 0.0, 1.0);
  // (the greater of the two, but with no sudden turn from the one to the other: that would be a seam in the grain)
  going.y = 0.5 * (going.y + share + sqrt((going.y - share) * (going.y - share) + 0.16));
  vec3 from = was - uDt * going / uCellWas;
  gl_FragColor = vec4((from - VOL_MOUTH + halfAt(tRest, from).xyz) * (uCellWas / uCell) - (c - VOL_MOUTH), 0.0);
}
`;

// The air carries itself.
const carryFragment = /* glsl */ `
${box}
${sharp}
void main() {
  gl_FragColor = vec4(mix(uWind, carried(here()).xyz, 0.999), 0.0);
}
`;

// How the air is turning, at each cell.
const curlFragment = /* glsl */ `
${box}
uniform highp sampler2D tAir;
void main() {
  vec3 c = here();
  vec3 e = vec3(1.0, 0.0, 0.0);
  vec3 dx = cell(tAir, c + e.xyy).xyz - cell(tAir, c - e.xyy).xyz;
  vec3 dy = cell(tAir, c + e.yxy).xyz - cell(tAir, c - e.yxy).xyz;
  vec3 dz = cell(tAir, c + e.yyx).xyz - cell(tAir, c - e.yyx).xyz;
  vec3 turn = 0.5 * vec3(dy.z - dz.y, dz.x - dx.z, dx.y - dy.x);
  gl_FragColor = vec4(turn, length(turn));
}
`;

// What pushes the air: hot gas rises, the burner blows, the turning there is is kept up (the cells are too
// coarse to keep it of themselves), and the hot gas is jostled a little so that no two sides of it go alike.
const pushFragment = /* glsl */ `
${box}
uniform highp sampler2D tAir;
uniform highp sampler2D tCurl;
uniform highp sampler2D tGas;
uniform vec3 uJet;
uniform float uFeeds;
uniform float uBeat;
const float LIFTS = 1.2;
const float SINKS = 0.05;
const float CURLS = 5.0;
const float JOSTLES = 2.5;
vec3 jostle(vec3 c) {
  vec3 q = c / 5.0 + uBeat * vec3(7.0, 3.0, 5.0);
  vec3 i = floor(q), f = fract(q);
  f = f * f * (3.0 - 2.0 * f);
  vec3 sum = vec3(0.0);
  for (int k = 0; k < 8; k++) {
    vec3 g = vec3(float(k & 1), float((k >> 1) & 1), float(k >> 2));
    vec3 w = mix(1.0 - f, f, g);
    vec3 id = i + g;
    sum += w.x * w.y * w.z * vec3(knot(id), knot(id + 17.0), knot(id + 41.0));
  }
  return sum;
}
void main() {
  vec3 c = here();
  vec3 going = cell(tAir, c).xyz;
  vec4 gas = cell(tGas, c);
  going.y += uDt * (LIFTS * mix(gas.r, 0.9 * gas.g, 0.0) - SINKS * gas.g);
  vec3 e = vec3(1.0, 0.0, 0.0);
  vec3 toMore = vec3(cell(tCurl, c + e.xyy).a - cell(tCurl, c - e.xyy).a, cell(tCurl, c + e.yxy).a - cell(tCurl, c - e.yxy).a, cell(tCurl, c + e.yyx).a - cell(tCurl, c - e.yyx).a);
  float steep = length(toMore);
  float warm = smoothstep(0.02, 0.2, gas.r + gas.g);
  if (steep > 1e-5) going += min(uDt * CURLS, 0.25) * warm * cross(toMore / steep, cell(tCurl, c).xyz);
  going += uDt * JOSTLES * warm * jostle(c - VOL_MOUTH + VOL_HOME);
  going = mix(going, uJet, mouthAt(c) * uFeeds);
  going *= min(1.0, 14.0 / max(length(going), 1e-4));
  gl_FragColor = vec4(going, 0.0);
}
`;

// How much more air leaves each cell than comes into it; less what the burning gas there swells by.
const gatherFragment = /* glsl */ `
${box}
uniform highp sampler2D tAir;
uniform highp sampler2D tGas;
void main() {
  vec3 c = here();
  vec3 e = vec3(1.0, 0.0, 0.0);
  float spread = 0.5 * (cell(tAir, c + e.xyy).x - cell(tAir, c - e.xyy).x + cell(tAir, c + e.yxy).y - cell(tAir, c - e.yxy).y + cell(tAir, c + e.yyx).z - cell(tAir, c - e.yyx).z);
  gl_FragColor = vec4(spread - SWELLS * burnsNow(cell(tGas, c)) / uDt * uCell, 0.0, 0.0, 0.0);
}
`;

// The pressure that would undo it, settled a little further each time. (Beyond the box the air is free.)
const pressFragment = /* glsl */ `
${box}
uniform highp sampler2D tPressure;
uniform highp sampler2D tGathers;
float pressureAt(vec3 c) { return outside(c) ? 0.0 : cell(tPressure, c).r; }
void main() {
  vec3 c = here();
  vec3 e = vec3(1.0, 0.0, 0.0);
  float round_ = pressureAt(c + e.xyy) + pressureAt(c - e.xyy) + pressureAt(c + e.yxy) + pressureAt(c - e.yxy) + pressureAt(c + e.yyx) + pressureAt(c - e.yyx);
  gl_FragColor = vec4((round_ - cell(tGathers, c).r) / 6.0, 0.0, 0.0, 0.0);
}
`;

// And the air gives way to it.
const yieldFragment = /* glsl */ `
${box}
uniform highp sampler2D tAir;
uniform highp sampler2D tPressure;
float pressureAt(vec3 c) { return outside(c) ? 0.0 : cell(tPressure, c).r; }
void main() {
  vec3 c = here();
  vec3 e = vec3(1.0, 0.0, 0.0);
  vec3 slope = 0.5 * vec3(pressureAt(c + e.xyy) - pressureAt(c - e.xyy), pressureAt(c + e.yxy) - pressureAt(c - e.yxy), pressureAt(c + e.yyx) - pressureAt(c - e.yyx));
  gl_FragColor = vec4(cell(tAir, c).xyz - slope, 0.0);
}
`;

// A moment of the gas, put by, in a form that takes little room: how much soot there is in each cell (as a
// square root: what is thin is then kept as finely as what is not).
const keepGasFragment = /* glsl */ `
${box}
uniform highp sampler2D tGas;
void main() {
  gl_FragColor = vec4(sqrt(cell(tGas, here()).g / VOL_SOOTIEST), 0.0, 0.0, 1.0);
}
`;

// A lot's place, put by at a quarter of the fineness; and with it how far the lot is still to be trusted
// there (1 wholly .. 0 not at all), which is less the further the gas has pulled it out of shape. It is the
// gas's skin that is seen, so it is along the skin that the pulling counts: how far the grain is drawn out
// along it one way, or squeezed up the other.
const keepRestFragment = /* glsl */ `
${box}
uniform highp sampler2D tGas;
uniform highp sampler2D tRest;
void main() {
  vec3 q = hereQuarter();
  vec3 c = 4.0 * q;
  vec3 came = vec3(0.0);
  for (int k = 0; k < 8; k++) came += halfCell(tRest, 2.0 * q + vec3(float(k & 1), float((k >> 1) & 1), float(k >> 2)) - 0.5).xyz / 8.0;
  vec3 e = vec3(2.0, 0.0, 0.0);
  // (which way the gas's skin faces, there: the way its soot thins)
  vec3 slope = vec3(blockAt(tGas, c + e.xyy).g - blockAt(tGas, c - e.xyy).g, blockAt(tGas, c + e.yxy).g - blockAt(tGas, c - e.yxy).g, blockAt(tGas, c + e.yyx).g - blockAt(tGas, c - e.yyx).g);
  float steep = length(slope);
  vec3 n = steep > 1e-4 ? slope / steep : vec3(0.0, 1.0, 0.0);
  vec3 t1 = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  vec3 t2 = cross(n, t1);
  // (how the place the gas came from changes from a cell to the next: along each of the three ways)
  mat3 back = mat3(1.0) + 0.25 * mat3(halfAt(tRest, c + e.xyy).xyz - halfAt(tRest, c - e.xyy).xyz, halfAt(tRest, c + e.yxy).xyz - halfAt(tRest, c - e.yxy).xyz, halfAt(tRest, c + e.yyx).xyz - halfAt(tRest, c - e.yyx).xyz);
  vec3 r1 = back * t1, r2 = back * t2;
  float a = dot(r1, r1), b = dot(r2, r2), d = dot(r1, r2);
  float mid = 0.5 * (a + b), out_ = sqrt(0.25 * (a - b) * (a - b) + d * d);
  float pulled = max((inversesqrt(max(mid - out_, 1e-3)) - 1.0) / ${one(PULLS.drawn - 1)}, (sqrt(mid + out_) - 1.0) / ${one(PULLS.squeezed - 1)});
  gl_FragColor = vec4(came, 1.0 - smoothstep(0.6, 1.4, pulled));
}
`;

// What is wanted of the gas at half the fineness: the most soot there is in any of the eight cells that go
// to one; how steeply the soot thins out there, from one cell to the next; how much light the gas there
// gives; and how much soot there is in all.
const mostFragment = /* glsl */ `
${box}
uniform highp sampler2D tGas;
void main() {
  vec3 c = 2.0 * hereHalf();
  float most = 0.0, soot = 0.0, shines = 0.0;
  for (int k = 0; k < 8; k++) {
    vec4 gas = cell(tGas, c + vec3(float(k & 1), float((k >> 1) & 1), float(k >> 2)) - 0.5);
    most = max(most, gas.g);
    soot += gas.g / 8.0;
    shines += min(4.0 * gas.g, 1.0) * volShine(gas.r / max(gas.g, 0.05)) / 8.0;
  }
  vec3 e = vec3(1.0, 0.0, 0.0);
  vec3 slope = 0.5 * vec3(blockAt(tGas, c + e.xyy).g - blockAt(tGas, c - e.xyy).g, blockAt(tGas, c + e.yxy).g - blockAt(tGas, c - e.yxy).g, blockAt(tGas, c + e.yyx).g - blockAt(tGas, c - e.yyx).g);
  gl_FragColor = vec4(most, length(slope), shines, soot);
}
`;

// How far it is from each cell (at half the fineness) to the nearest that has any gas to speak of, counted
// in cells, as far as five. The gas is let spread a cell at a time, along one way and then the next and
// then the third, and each cell counts the times round it was still waiting for the gas to reach it.
const spreadFragment = /* glsl */ `
${box}
uniform highp sampler2D tHalved;
uniform highp sampler2D tFar;
uniform vec3 uAlong;
uniform float uFirst;
uniform float uCounts;
vec2 farAt(vec3 c) { return uFirst > 0.5 ? vec2(step(0.035, halfCell(tHalved, c).r), 0.0) : halfCell(tFar, c).rg; }
void main() {
  vec3 c = hereHalf();
  vec2 at = farAt(c);
  gl_FragColor = vec4(max(at.r, max(farAt(c + uAlong).r, farAt(c - uAlong).r)), at.g + uCounts * (1.0 - at.r), 0.0, 0.0);
}
`;

// The fire's own light, as it gets about: each cell (at half the fineness) has the light of the cells round
// it, less what its own soot stops, and its own besides. Done a few times over, the light of the gas that
// is burning is on the gas beside it that is not, and thick soot stands dark in the middle of it.
const lightFragment = /* glsl */ `
${box}
uniform highp sampler2D tHalved;
uniform highp sampler2D tLight;
uniform float uLast;
void main() {
  vec3 c = hereHalf();
  vec3 e = vec3(1.0, 0.0, 0.0);
  float round_ = (halfCell(tLight, c + e.xyy).r + halfCell(tLight, c - e.xyy).r + halfCell(tLight, c + e.yxy).r + halfCell(tLight, c - e.yxy).r + halfCell(tLight, c + e.yyx).r + halfCell(tLight, c - e.yyx).r) / 6.0;
  vec4 own = halfCell(tHalved, c);
  // (the last time over, it is the light that comes to the cell that is wanted, whatever its soot then stops)
  gl_FragColor = vec4(uLast > 0.5 ? round_ : round_ * exp(-1.5 * own.a) + own.b, 0.0, 0.0, 0.0);
}
`;

// And those, put by: so that whoever looks through the solid can stride over the empty air, knows where
// the gas's edge is when it comes to it, and knows how much of the fire's light is on the gas there. With
// them goes how hot the burnt gas there is of itself, however thinly it is spread, and hotter where it is
// burning still: that is smooth, and half the fineness is enough for it. It is taken over the cells round
// about as well, so that it is told for the cells just beyond the gas as that of the gas beside them, and
// does not fall away toward the gas's edge.
const keepNearFragment = /* glsl */ `
${box}
uniform highp sampler2D tGas;
uniform highp sampler2D tHalved;
uniform highp sampler2D tFar;
uniform highp sampler2D tLight;
void main() {
  vec3 h = hereHalf();
  vec2 sum = vec2(0.0);
  for (int k = 0; k < 16; k++) {
    float layer = clamp(floor(2.0 * h.z) - 2.0 + float(k >> 2), 0.0, VOL_CELLS.z - 1.0);
    vec2 by = clamp(2.0 * h.xy + 2.0 * vec2(float(k & 1), float((k >> 1) & 1)) - 1.0, vec2(0.5), VOL_CELLS.xy - 0.5);
    vec4 gas = textureLod(tGas, (volTile(layer) + by) / VOL_SHEET, 0.0);
    sum += vec2(gas.r + FLAMES * canBurn(gas), gas.g);
  }
  ivec2 at = ivec2(gl_FragCoord.xy);
  gl_FragColor = vec4(texelFetch(tFar, at, 0).g / 5.0, texelFetch(tHalved, at, 0).g, sqrt(0.5 * texelFetch(tLight, at, 0).r), min(sum.r / max(sum.g, 1e-4), VOL_HOTTEST) / VOL_HOTTEST);
}
`;

// The grain: round heads packed against one another, in a solid that is the same again beyond each of its
// faces. Three sizes of them are kept apart (large, middling and small), so that whoever draws with them
// can have more of the one or of the other; and with them a smooth unevenness, much larger than any head,
// for whole patches of the gas to differ by.
const grainFragment = /* glsl */ `
uniform float uLayer;
float hashOf(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1130, 0.0973) + 0.071);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float heads(vec3 p, float again) {
  vec3 i = floor(p), f = fract(p);
  float nearest = 9.0;
  for (int k = 0; k < 27; k++) {
    vec3 g = vec3(float(k % 3), float((k / 3) % 3), float(k / 9)) - 1.0;
    vec3 id = mod(i + g, again);
    vec3 heart = g + vec3(hashOf(id), hashOf(id + 11.3), hashOf(id + 23.7));
    nearest = min(nearest, length(f - heart));
  }
  // (round on top, and a sharp crease where it meets the next)
  nearest = min(nearest / 0.8, 1.0);
  return 1.0 - nearest * nearest;
}
float soft(vec3 p, float again) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float sum = 0.0;
  for (int k = 0; k < 8; k++) {
    vec3 g = vec3(float(k & 1), float((k >> 1) & 1), float(k >> 2));
    vec3 w = mix(1.0 - f, f, g);
    sum += w.x * w.y * w.z * hashOf(mod(i + g, again) + 57.0);
  }
  return sum;
}
void main() {
  vec3 p = vec3(gl_FragCoord.xy, uLayer + 0.5) / ${one(GRAIN)};
  gl_FragColor = vec4(heads(p * 4.0, 4.0), heads(p * 8.0 + 3.0, 8.0), heads(p * 16.0 + 7.0, 16.0), 0.6 * soft(p * 3.0, 3.0) + 0.4 * soft(p * 6.0 + 1.7, 6.0));
}
`;

// How the gas is seen, from what was kept: this is the heart of the drawing. It is used twice over. Each
// fire the flier sees large is looked at through it, as it is drawn; and when the page starts, the whole
// life is looked at through it once, small, and the pictures kept, for the fires that are small in the
// flier's picture and those laid over an eye.
const seen = /* glsl */ `
uniform highp sampler3D tVolGas;
${lots.map((lot) => `uniform highp sampler3D tVolRest${lot};`).join('\n')}
uniform highp sampler3D tVolNear;
uniform highp sampler3D tVolGrain;
${plan}
const float VOL_FRAMES = ${one(FRAMES)};
const float VOL_BURSTS = ${one(BURSTS.length)};
const float VOL_LAYERS = ${one(FRAMES * BURSTS.length)};
const float VOL_LASTS = ${one(LASTS)};
const float VOL_EARLY = ${one(EARLY)};
const float VOL_LIVES = ${one(LIVES)};
// (how much a full thickness of gas hides, for each of the fire's own sizes it is looked through)
const float VOL_HIDES = 45.0;
// (the grain where there is none: its middle)
const float VOL_PLAIN = 0.6;
// (the light on gas that is not alight: what the burning gas beside it lends it, and a little from the city under it)
const vec3 VOL_LENT = vec3(0.06, 0.026, 0.009);
const vec3 VOL_CITY = vec3(0.007, 0.0045, 0.0035);

// Which of the kept moments a fire so far through its life is at (and between).
float volFrame(float through) { return (VOL_FRAMES - 1.0) * (${one(1 - SOON)} * pow(through, 1.0 / VOL_EARLY) + ${one(SOON)} * pow(through, 0.5 / VOL_EARLY)); }
// The gas at a place in the box at a moment: how much soot there is.
float volGas(vec3 c, float when) {
  c = clamp(c, vec3(0.5), VOL_CELLS - 0.5);
  float z = c.z - 0.5;
  float below = floor(z);
  float above = min(below + 1.0, VOL_CELLS.z - 1.0);
  float gas = mix(textureLod(tVolGas, vec3((volTile(below) + c.xy) / VOL_SHEET, when), 0.0).r, textureLod(tVolGas, vec3((volTile(above) + c.xy) / VOL_SHEET, when), 0.0).r, z - below);
  return gas * gas * VOL_SOOTIEST;
}
// Something kept at half the fineness, at a place in the box at a moment.
vec4 volHalf(highp sampler3D kept, vec3 c, float when) {
  c = clamp(0.5 * c, vec3(0.5), VOL_HALF - 0.5);
  float z = c.z - 0.5;
  float below = floor(z);
  float above = min(below + 1.0, VOL_HALF.z - 1.0);
  return mix(textureLod(kept, vec3((volHalfTile(below) + c.xy) / VOL_HALF_SHEET, when), 0.0), textureLod(kept, vec3((volHalfTile(above) + c.xy) / VOL_HALF_SHEET, when), 0.0), z - below);
}
// The grain's place, kept at a quarter of the fineness, at a place in the box at a moment: how far the gas
// there has come since the lot was begun (in cells), and how far the lot is still to be trusted there.
vec4 volRest(highp sampler3D kept, vec3 c, float when) {
  c = clamp(0.25 * c, vec3(0.5), VOL_QUARTER - 0.5);
  float z = c.z - 0.5;
  float below = floor(z);
  float above = min(below + 1.0, VOL_QUARTER.z - 1.0);
  return mix(textureLod(kept, vec3((volQuarterTile(below) + c.xy) / VOL_QUARTER_SHEET, when), 0.0), textureLod(kept, vec3((volQuarterTile(above) + c.xy) / VOL_QUARTER_SHEET, when), 0.0), z - below);
}
// The light hot soot gives: a brown where it is only just alight, tan, and at the hottest a pale cream. (A
// fireball of burning fuel is pale: it is its brightness that changes from place to place, far more than
// its colour.)
vec3 volGlow(float heat) {
  float r = volShine(heat);
  float pale = smoothstep(0.03, 0.6, r);
  return vec3(r, r * mix(0.44, 0.535, pale), r * mix(0.17, 0.31, pale));
}
// How far inside the gas a place is, in cells (less than nothing: outside it), going by what was kept: the
// gas is taken to end where the soot thins to a certain amount, and how steeply the soot is thinning there
// tells how far off that is. (What was kept is soft at its edges, as anything is that is followed in cells
// so coarse. This gives it a firm one.)
float volWithin(float soot, float steep, float level) {
  return clamp((soot - level) / max(steep, 0.015), -4.0, 3.0);
}
// How much a lot of the grain counts for: nothing when it is begun, most half way through its time, and
// nothing again by the time it is begun afresh. (The moment before a lot is begun again and the moment
// after have nothing to do with one another, so between those two it must count for nothing.) aged: how
// many kept moments it is since the lot was begun, a little more in one part of the fire and a little
// less in another, so that the lots do not give way to one another all over the fire at once.
float volLot(float aged) {
  float w = clamp(1.0 - abs(2.0 * (aged - ${one(SWAYS)}) / ${one(LIVES - 1 - 2 * SWAYS)} - 1.0), 0.0, 1.0);
  return w * (2.0 - w);
}
// How much finer than its usual the grain is for a fire whose cells are so big.
float volFiner(float size) { return clamp(sqrt(0.085 / size), 1.0, 2.4); }
// How thick the gas is, so far inside it: none outside, full a little way in. And two sums of that from far
// outside up to so far in (of the thickness, and of the thickness times how far in), which are what tell
// how thick a stretch is that goes evenly from one depth to another, wherever in it the gas begins, and
// where in the stretch the middle of its gas is.
const float VOL_EDGE = 0.25;
float volThick(float body) { return clamp(0.5 + 0.5 * body / VOL_EDGE, 0.0, 1.0); }
float volSum(float body) {
  float x = volThick(body);
  return VOL_EDGE * x * x + max(body - VOL_EDGE, 0.0);
}
float volSumFar(float body) {
  float b = clamp(body, -VOL_EDGE, VOL_EDGE);
  float top = max(body, VOL_EDGE);
  return (b * b * b / 3.0 + VOL_EDGE * b * b / 2.0 - VOL_EDGE * VOL_EDGE * VOL_EDGE / 6.0) / (2.0 * VOL_EDGE) + 0.5 * (top * top - VOL_EDGE * VOL_EDGE);
}
// One stretch of the line of sight, between two places: what light it adds, and how much it leaves clear.
// At each place: how far inside the gas it is, how hot it is seen as, how much it stands out to be lit by the
// rest, and how much of the fire's light comes to it. (The stretch's light is that of the middle of its gas: so
// nothing jumps as the places stepped on slide through the gas's edge. That is what lets the steps be few
// with no speckling of them to hide them.)
void volStretch(vec4 was, vec4 now, float far, inout vec3 lit, inout float clear) {
  float change = now.x - was.x;
  float sum = volSum(now.x) - volSum(was.x);
  float even = abs(change) > 1e-3 ? 1.0 : 0.0;
  float thick = even > 0.5 ? sum / change : volThick(now.x);
  if (thick <= 1e-5) return;
  float middle = even > 0.5 ? clamp((volSumFar(now.x) - volSumFar(was.x) - was.x * sum) / (change * sum), 0.0, 1.0) : 0.5;
  float hides = 1.0 - exp(-thick * far * VOL_HIDES);
  vec3 there = mix(was.yzw, now.yzw, middle);
  // (Soot that is not alight is black, but for what light is on it: and less of that gets down into the
  // creases between its heads than on to their crowns.)
  lit += clear * hides * (volGlow(there.x) + (VOL_LENT * there.z + VOL_CITY) * (0.3 + 0.7 * there.y));
  clear *= 1.0 - hides;
}

// The gas as it is seen at a place on the fire's card (f, across and up from the burner): its light, and
// how much it hides. through: how far through its life. side: the cosine and sine of which side it is seen
// from. hand: which hand it is of (1, or -1 for the same fire with its two sides changed over, across the
// wind). burst: which of the bursts it is. own: the fire's own number, for its grain to differ by. dots: how
// much of the card one dot of the picture covers, so that grain too fine to be drawn is left out and does
// not sparkle. warmer: how much hotter than most this fire burns.
vec4 volSeen(vec2 f, float through, vec2 side, float hand, float burst, float own, float dots, float warmer) {
  float frame = volFrame(through);
  // (In its first instants the fire changes so fast that one kept moment faded into the next would show the
  // two at once: there it goes from one to the next briskly instead.)
  float between = fract(frame);
  float timed = floor(frame) + mix(smoothstep(0.3, 0.7, between), between, smoothstep(3.0, 5.0, frame));
  float when = (burst * VOL_FRAMES + clamp(timed, 0.0, VOL_FRAMES - 1.0) + 0.5) / VOL_LAYERS;
  float size = volCell(through * VOL_LASTS, burst);
  float a = f.x / size;
  float up = f.y / size;
  vec3 mouth = VOL_MOUTHS[int(burst)];
  float top = VOL_CELLS.y - mouth.y - 1.5;
  if (f.y < -0.04 || up > top) return vec4(0.0);
  // (where the line of sight goes into the box, and where it comes out of it again)
  vec2 lo = vec2(1.5) - mouth.xz, hi = VOL_CELLS.xz - 1.5 - mouth.xz;
  // (a fire of the other hand is the same fire with its two sides changed over, across the wind)
  if (hand < 0.0) {
    float other = lo.y;
    lo.y = -hi.y;
    hi.y = -other;
  }
  vec2 from = vec2(a * side.x, -a * side.y);
  vec2 along = vec2(abs(side.y) < 1e-4 ? 1e-4 : side.y, abs(side.x) < 1e-4 ? 1e-4 : side.x);
  vec2 t0 = (lo - from) / along, t1 = (hi - from) / along;
  float u = max(min(t0.x, t1.x), min(t0.y, t1.y));
  float end = min(max(t0.x, t1.x), max(t0.y, t1.y));
  if (u >= end) return vec4(0.0);
  // (How far out from the stack's axis the gas may be at this height, in cells: no wider than the burner
  // at its tip, and nothing under it. It is a guard for the foot only: it opens out fast, and a little way
  // up the stem is as thin as the fluid has it.)
  float cone = (${one(BURNER.foot)} + (f.y > 0.0 ? 0.2 * f.y + 1.5 * f.y * f.y : 1.2 * f.y)) / size;
  // (How much soot there is at the gas's edge: less as the fire grows old and its smoke spreads thin, so
  // that the top of the plume, which is the thinnest of it by then, is still there to be the last to go.)
  float level = mix(0.14, 0.05, smoothstep(0.45, 0.95, through));
  // (Soot shows dark on it: none while it is a young flame; then in the creases between its heads, here
  // and there; and in whole ragged patches as it grows old.)
  float sooty = 0.5 * smoothstep(0.03, 0.07, size);
  float sootier = 0.14 * smoothstep(0.2, 0.9, through);
  // (how far the grain's heads stand out of the gas, in cells)
  float stands = mix(4.0, 5.0, clamp((0.085 - size) / 0.06, 0.0, 1.0));
  // The grain is in lots, each begun afresh in its turn. Each is the same grain, laid on the gas where
  // the gas was when the lot was begun: so where the gas is still, one lot's heads are the next lot's too,
  // and where it is rolling over, a lot's heads go round with it, sink back as the lot grows old, and the
  // next lot's swell up through them.
  float fine = size / ${one(GRAIN_SPANS)};
${lots.map((lot) => `  float aged${lot} = fract((frame + 1e-3) / VOL_LIVES + ${one(lot / LOTS)}) * VOL_LIVES;`).join('\n')}
  float rough = log2(max(dots * ${one(GRAIN / GRAIN_SPANS)} * volFiner(size), 1.0));
  vec3 place = vec3(0.37, 0.71, 0.13) + own * vec3(0.173, 0.291, 0.117);
  // (while the fire is small its heads are the smaller ones)
  vec3 sizes = mix(vec3(0.34, 0.36, 0.3), vec3(0.1, 0.45, 0.45), clamp((0.085 - size) / 0.06, 0.0, 1.0));
  // (And the grain is finer while the fire is small: each lot keeps, all its time, what suited the
  // fire's size when it was begun.)
${lots.map((lot) => `  float fines${lot} = fine * volFiner(volCell(VOL_LASTS * pow(max(frame - aged${lot}, 0.0) / (VOL_FRAMES - 1.0), VOL_EARLY), burst));`).join('\n')}
  // (the smallest heads of all are looked for only where a dot of the picture is small enough to show them,
  // and come in by degrees as a fire comes nearer)
  float finest = 0.3 * smoothstep(0.025, 0.015, dots);

  vec3 lit = vec3(0.0);
  float clear = 1.0;
  float strode = 0.0;
  float inGas = 0.0;
  bool found = false;
  // (how far inside the gas the last place was, how hot it was seen as there, how it stood out, and how lit; and the same for this one)
  vec4 was = vec4(-4.0, 0.0, 0.5, 0.0);
  for (int i = 0; i < ${STRIDES}; i++) {
    vec3 off = vec3(from.x + u * side.y, up, from.y + u * side.x);
    vec3 real = vec3(off.xy, hand * off.z);
    vec3 c = mouth + real;
    vec4 by = volHalf(tVolNear, c, when);
    // (how far it is, at the least, to anywhere the grain's heads could reach, in cells)
    float far = 10.0 * by.r - 3.0 - 0.4 * stands;
    vec4 now = vec4(-4.0, was.yzw);
    if (far < 0.5) {
      float soot = volGas(c, when);
      // (the young flame's heat is taken as no more than a full one: so that its creases still show in it,
      // and it is not all one white)
      float heat = min(by.a * VOL_HOTTEST, 1.0);
      // (nothing of it is drawn right at the box's walls)
      vec2 wall = min(off.xz - lo, hi - off.xz);
      float room = smoothstep(0.0, 3.0, min(min(wall.x, wall.y), top - up));
      // (and it comes to a point at the burner: it does not sit on the stack like a lid)
      float within = min(volWithin(soot * room, by.g, level), cone - length(off.xz));
      float grain = VOL_PLAIN;
      float patchy = 0.5;
      float lobe = 0.5;
      float faces = 0.0;
      // (the grain can only matter near the gas's edge and inside it)
      if (within > -0.4 * stands - 0.3) {
        float all = 0.0, patches = 0.0;
        grain = 0.0;
        lobe = 0.0;
        // (which way the gas's skin faces there, up or down: by whether there is more gas a little way
        // above it, or less)
        faces = clamp((soot - volGas(c + vec3(0.0, 3.0, 0.0), when)) / (3.0 * max(by.g, 0.02)), -0.7, 1.0);
        float sway = ${one(SWAYS)} * sin(dot(off, vec3(0.19, 0.13, 0.23)) + 1.7 * sin(dot(off, vec3(-0.11, 0.17, 0.07))));
        // (How much each lot counts for, there: less the further the gas has pulled it out of shape, but
        // never nothing, since a lot pulled out of shape still travels with the gas, which is more than
        // any grain does that is not carried. And those made such that the lots' heads together are as
        // bright, by and large, when one lot is giving way to the next as when one is there alone.)
${lots
  .map(
    (lot) => `        vec4 rest${lot} = vec4(0.0);
        float counts${lot} = volLot(aged${lot} + sway);
        // (a lot that is only just begun, or all but done, is not looked up at all)
        if (counts${lot} > 0.02) {
          rest${lot} = volRest(tVolRest${lot}, c, when);
          counts${lot} *= max(rest${lot}.a, 0.06);
        } else {
          counts${lot} = 0.0;
        }`,
  )
  .join('\n')}
        float even = pow(${lots.map((lot) => `pow(counts${lot}, 8.0)`).join(' + ')} + 1e-12, -1.0 / 8.0);
${lots
  .map(
    (lot) => `        // (nor is one that counts for next to nothing there)
        if (counts${lot} * even > 0.08) {
          float counts = counts${lot} * even;
          vec3 at = (real + rest${lot}.xyz) * fines${lot} + place;
          vec4 heads = textureLod(tVolGrain, at, rough);
          float stood = dot(heads.rgb, sizes);
          // (small heads stand on the large ones, as on a cauliflower)
          if (finest > 0.0) stood += finest * (dot(textureLod(tVolGrain, at * ${one(FINER)} + 0.31, rough + ${one(Math.log2(FINER))}).gb, vec2(0.5)) - 0.55);
          grain = max(grain, stood * counts);
          lobe = max(lobe, heads.r * counts);
          all += counts;
          patches += counts * heads.a;
        }`,
  )
  .join('\n')}
        patchy = patches / max(all, 1e-4);
        // (and from here on it is the heads' own skin that is made for)
        far = -0.8 * (within + stands * (grain - VOL_PLAIN));
      } else {
        far = -within - 0.4 * stands;
      }
      // (the heads stand out of the gas there is: they do not float off beside it as crumbs)
      float body = within + stands * (grain - VOL_PLAIN) * clamp(1.0 + within / (0.4 * stands), 0.5, 1.0);
      // (nor do they stand out beyond the burner's width, where it sits on the burner)
      body = min(body, cone - length(off.xz) + 0.6);
      // The fire is seen as a round thing, lit of itself. The round heads of the grain are the gas's
      // hottest and the creases between them are cooler, the great heads more than the small ones on
      // them. What faces up is the freshest of it, come up through the middle and over the top; what faces
      // down, under a lump or under the cap, is older and cooler, and stands dark against the rest. And
      // soot shows dark in patches, which begin in the creases: so a patch's edge is the heads' own, ragged,
      // and never a round hole.
      float crown = smoothstep(0.34, 0.9, grain);
      float form = smoothstep(0.2, 0.8, lobe);
      float dark = smoothstep(0.55 - sootier, 0.73 - sootier, patchy + 0.3 * (0.5 - crown));
      float glows = heat * (0.5 + 0.42 * crown + 0.15 * form + 0.25 * faces) + warmer - sooty * dark;
      now = vec4(body, glows, crown, 2.0 * by.b * by.b);
    }
    // (Where a stride has gone from clear air to well inside the gas, it is taken again, only as far as
    // the gas's skin: so that what is seen is always the skin itself, and not a place a little way in
    // that is further in for one dot of the picture than for the next.)
    if (!found && was.x < -VOL_EDGE && now.x > VOL_EDGE && strode > 0.2) {
      float over = strode * now.x / (now.x - was.x);
      u -= over;
      strode -= over;
      found = true;
      continue;
    }
    found = false;
    // (A place with no gas at it has no heat of its own: a stretch that goes from clear air into the gas
    // is lit as the gas is that it comes to, and not as a mixture of that with nothing, which showed as a
    // dark line wherever one lump of the fire stood in front of another.)
    if (was.x <= -VOL_EDGE) was.yzw = now.yzw;
    volStretch(was, now, strode * size, lit, clear);
    was = now;
    // (As long a stride as is sure not to step over any gas: long ones over empty air, short ones at the
    // gas's edge, and then lengthening the deeper into it. And lengthening with every stride taken, besides:
    // a line of sight that skims along the edge of one lump would else spend all its strides there, and never
    // come to the lump behind, and the night would show through between the two as a thin dark line.)
    strode = clamp(far, min(0.25 + 0.1 * inGas + 0.04 * float(i), 2.5), 7.0);
    inGas += volThick(now.x) * strode;
    u += strode;
    if (u > end + 2.5 || clear < 0.02) break;
  }
  return vec4(lit, 1.0 - clear);
}
`;

// The whole life seen small, a moment at a time: one of the pictures that are kept for the fires that are too
// small or too far off to be worth looking through, and for those laid over an eye.
const printFragment = /* glsl */ `
${seen}
uniform float uThrough;
uniform float uBurst;
uniform vec2 uSide;
uniform float uMouth;
void main() {
  float size = volCell(uThrough * VOL_LASTS, uBurst);
  vec2 f = (gl_FragCoord.xy / ${one(PRINT)} - vec2(uMouth, ${one(MOUTH.y)})) * size;
  vec4 gas = volSeen(f, uThrough, uSide, 1.0, uBurst, 0.0, size / ${one(PRINT)}, 0.0);
  gl_FragColor = vec4(sqrt(gas.rgb), gas.a);
}
`;

// The fire's light in the air round it: the small picture of it, spread out a good way, first across and
// then up and down, and brought to nothing before the picture's edge. (It is smooth, and is kept at half the
// fineness of the cells.)
const glowAcrossFragment = /* glsl */ `
${plan}
uniform highp sampler3D tVolPrint;
uniform float uWhen;
void main() {
  vec3 sum = vec3(0.0);
  float all = 0.0;
  for (int k = 0; k < 13; k++) {
    float by = float(k) - 6.0;
    float w = exp(-by * by / 14.0);
    vec3 small = textureLod(tVolPrint, vec3((2.0 * gl_FragCoord.xy + vec2(1.5 * by, 0.0)) / VOL_CELLS.xy, uWhen), 0.0).rgb;
    sum += w * small * small;
    all += w;
  }
  gl_FragColor = vec4(sum / all, 1.0);
}
`;
const glowUpFragment = /* glsl */ `
${plan}
uniform highp sampler2D tAcross;
void main() {
  vec3 sum = vec3(0.0);
  float all = 0.0;
  for (int k = 0; k < 13; k++) {
    float by = float(k) - 6.0;
    float w = exp(-by * by / 14.0);
    sum += w * textureLod(tAcross, (gl_FragCoord.xy + vec2(0.0, 0.75 * by)) / VOL_HALF.xy, 0.0).rgb;
    all += w;
  }
  vec2 in_ = min(gl_FragCoord.xy, VOL_HALF.xy - gl_FragCoord.xy);
  gl_FragColor = vec4(sqrt(sum / all) * smoothstep(0.5, 4.0, in_.x) * smoothstep(0.5, 4.0, in_.y), 1.0);
}
`;

// How a fire is drawn from what was kept.
const thrownOfVolume = /* glsl */ `
uniform highp sampler3D tVolPrint;
uniform highp sampler3D tVolGlow;
${seen}
// (the way the wind blows over the city, as the standing flames lean in it; and the way across it)
const vec2 VOL_WIND = vec2(${one(WIND.x)}, ${one(WIND.z)});
const vec2 VOL_ACROSS = vec2(${one(WIND.z)}, ${one(-WIND.x)});
// (how many dots of the picture one of the fire's own sizes must cover for the fire to be looked through,
// and not laid on as the small picture that was kept of it)
const float VOL_NEAR = 14.0;
// A small picture that was kept (of the fire, or of its light in the air), at a place given in cells across and
// up from the burner. There are two for every moment: one from across the wind, and one from along it. From the
// other two sides each is the same picture the other way round, near enough; and the one gives way to the other
// over a narrow turn of the eye about the stack, so that the two outlines are seldom seen at once.
vec4 volKept(highp sampler3D kept, vec3 mouth, vec2 cells, float layer, vec2 side, float hand) {
  float y = (mouth.y + cells.y) / VOL_CELLS.y;
  vec3 front = vec3((mouth.x + (side.x < 0.0 ? -1.0 : 1.0) * cells.x) / VOL_CELLS.x, y, layer / (2.0 * VOL_LAYERS));
  vec3 along = vec3((VOL_CELLS.z - mouth.z + (side.y * hand < 0.0 ? -1.0 : 1.0) * cells.x) / VOL_CELLS.z, y, (VOL_LAYERS + layer) / (2.0 * VOL_LAYERS));
  // (most often the eye is squarely on one side or the other, and only the one picture is looked up)
  float turned = smoothstep(0.42, 0.58, side.x * side.x);
  vec4 got = vec4(0.0);
  if (turned < 1.0) got += (1.0 - turned) * textureLod(kept, along, 0.0) * step(abs(along.x - 0.5), 0.5);
  if (turned > 0.0) got += turned * textureLod(kept, front, 0.0) * step(abs(front.x - 0.5), 0.5);
  return got * step(abs(y - 0.5), 0.5);
}
vec4 thrown(vec2 at, float seed, float through, float _burn) {
  if (through <= 0.0 || through >= 1.0) return vec4(0.0);
  // No two are alike: each is one burst or another, of one hand or the other (the same fire with its two
  // sides changed over, across the wind), with its own height and girth, and its own heat. And each is seen
  // from the side the eye is really on: the wind that leans them all blows the one way over the whole city.
  float hand = hash1(seed * 5.9) < 0.5 ? -1.0 : 1.0;
  float burst = min(floor(hash1(seed * 8.3) * VOL_BURSTS), VOL_BURSTS - 1.0);
  vec2 f = at / vec2(0.78 + 0.44 * hash1(seed * 2.1), 0.84 + 0.36 * hash1(seed * 3.3));
  vec2 toward = normalize(vToward.xz + vec2(1e-5, 0.0));
  vec2 side = vec2(dot(toward, VOL_ACROSS), dot(toward, VOL_WIND));
  // (And each is turned about its own stack besides, anywhere at all round it: so that two of one burst,
  // seen from the one place, show different sides of it, and are not known for the same fire. The wind that
  // leans them is another matter, and leans them all the one way still.)
  float turn = (hash1(seed * 4.7) - 0.5) * 6.2832;
  side = vec2(side.x * cos(turn) - side.y * sin(turn), side.x * sin(turn) + side.y * cos(turn));
  // (and it is gone before its time is up: it does not go out all at once)
  float last = 1.0 - smoothstep(0.96, 0.99, through);
  // (nor do any two keep the same time: one is quick at first and lingers, another slow to get going)
  through = pow(through, 0.82 + 0.4 * hash1(seed * 9.7));
  float size = volCell(through * VOL_LASTS, burst);
  float layer = burst * VOL_FRAMES + clamp(volFrame(through), 0.0, VOL_FRAMES - 1.0) + 0.5;
  vec2 cells = f / size;
  // Its light in the air round it is its own: the small picture of it, spread out. So it is where the
  // burning gas is, drawn out along a young flame, and gone when the gas has cooled.
  vec3 air = volKept(tVolGlow, VOL_MOUTHS[int(burst)], cells, layer, side, hand).rgb;
  air *= air * 0.25;
  // (and none of that light reaches the edge of the card it is drawn on)
  air *= smoothstep(4.0, 2.8, abs(at.x)) * smoothstep(-0.6, 0.1, at.y) * smoothstep(6.6, 5.3, at.y);
  // A fire that is large in the picture is looked through, a stride at a time. One that is small in it, or
  // laid over an eye, is the picture that was kept of it, and nothing to follow: at that size the two are
  // not to be told apart. (Between the two, for a fire coming nearer, the one gives way to the other.)
  float near = uFlier > 0.5 ? smoothstep(VOL_NEAR, 1.3 * VOL_NEAR, vDots) : 0.0;
  vec4 gas = vec4(0.0);
  if (near < 1.0) {
    gas = volKept(tVolPrint, VOL_MOUTHS[int(burst)], cells, layer, side, hand);
    // (over an eye, its light a little stronger than the flier sees it: the eye takes a good deal of it away)
    gas.rgb *= gas.rgb * (uFlier > 0.5 ? 1.0 : 1.5);
  }
  if (near > 0.0) gas = mix(gas, volSeen(f, through, side, hand, burst, seed, 1.0 / vDots, 0.06 * (hash1(seed * 6.1) - 0.5)), near);
  return vec4(gas.rgb + air * (1.0 - gas.a), gas.a) * last;
}
`;

/** Draws a shader over the whole of a target (or of one layer of a solid one). */
class Stage {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: THREE.Mesh<THREE.PlaneGeometry, THREE.Material>;
  private readonly plain = new THREE.MeshBasicMaterial();

  constructor() {
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.plain);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  draw(renderer: THREE.WebGLRenderer, material: THREE.Material, target: THREE.WebGLRenderTarget, layer = 0): void {
    this.quad.material = material;
    renderer.setRenderTarget(target, layer);
    renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.quad.geometry.dispose();
    this.plain.dispose();
  }
}

const sheet = (wide: number, high: number): THREE.WebGLRenderTarget =>
  new THREE.WebGLRenderTarget(wide, high, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    generateMipmaps: false,
  });

const solid = (
  wide: number,
  high: number,
  deep: number,
  format: THREE.PixelFormat,
  type: THREE.TextureDataType = THREE.UnsignedByteType,
): THREE.WebGL3DRenderTarget => {
  const made = new THREE.WebGL3DRenderTarget(wide, high, deep, { depthBuffer: false });
  made.texture.format = format;
  made.texture.type = type;
  made.texture.minFilter = THREE.LinearFilter;
  made.texture.magFilter = THREE.LinearFilter;
  made.texture.generateMipmaps = false;
  return made;
};

const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({ vertexShader: fullVertex, fragmentShader, depthTest: false, depthWrite: false, uniforms });

/**
 * How the burner blows at a time: how fast the gas leaves it, from how wide a mouth, how much of it is fuel,
 * and how much of a hard throw it is (1 wholly .. 0 not at all). A hard throw from a mouth that opens wide
 * (and in some a second puff after it); then a stem of gas from a narrow one, which tapers and shuts; then
 * nothing.
 */
const blowsAt = (burst: Burst, t: number): { fast: number; wide: number; rich: number; hard: number } => {
  const up = Math.min(t / 0.04, 1);
  const thrown = Math.exp(-Math.max(t - burst.hard, 0) / burst.fades);
  const puff = burst.again * Math.exp(-(((t - burst.when) / 0.14) ** 2));
  const hard = Math.max(thrown, puff);
  const open = 1 - Math.min(Math.max((t - 0.6 * burst.shuts) / (0.4 * burst.shuts), 0), 1);
  return {
    fast: t < burst.shuts ? up * (burst.fast * hard + burst.stem * (1 - hard) * Math.sqrt(open)) : 0,
    wide: burst.bore * (0.5 + 0.5 * open) + (burst.mouth - burst.bore) * hard * Math.min((t + 0.02) / BURNER.opens, 1),
    rich: burst.fuel + (1 - burst.fuel) * hard,
    hard,
  };
};
/** How far up the plume the burning has gone out at a time: 0 not begun, 1 at the plume's very top, and more than 1 to be sure of it. */
const diesAt = (burst: Burst, t: number): number => {
  const from = Math.max(DIES.from, burst.shuts / LASTS);
  const p = (t / LASTS - from) / (DIES.by - from);
  return p <= 0 ? 0 : p < 1 ? p : 1 + 3 * (p - 1);
};

export async function makeFlare(renderer: THREE.WebGLRenderer): Promise<FlareKind> {
  // (a card that cannot hold solids this size is left with the fire as the noise draws it)
  const gl = renderer.getContext() as WebGL2RenderingContext;
  if ((gl.getParameter(gl.MAX_3D_TEXTURE_SIZE) as number) < Math.max(SHEET.x, SHEET.y, 2 * FRAMES * BURSTS.length))
    throw new Error('solids this size cannot be kept');
  const began = performance.now();
  const stage = new Stage();
  const was = renderer.getRenderTarget();
  // (A shader that will not build says so only in the log, and the solids it was to fill are left empty. It
  // is heard here instead, so that the page can be left with the fire as the noise draws it.)
  const heard = renderer.debug.onShaderError;
  let broken = '';
  renderer.debug.onShaderError = (context, program, _vertex, fragment) => {
    broken ||= `${context.getProgramInfoLog(program) ?? ''} ${context.getShaderInfoLog(fragment) ?? ''}`.trim();
    broken ||= 'a shader would not build';
  };
  const working: THREE.WebGLRenderTarget[] = [];
  const kept: THREE.WebGLRenderTarget[] = [];
  const passes: THREE.ShaderMaterial[] = [];
  const work = (wide: number, high: number): THREE.WebGLRenderTarget => {
    const made = sheet(wide, high);
    working.push(made);
    return made;
  };
  const keeps = (
    wide: number,
    high: number,
    deep: number,
    format: THREE.PixelFormat,
    type?: THREE.TextureDataType,
  ): THREE.WebGL3DRenderTarget => {
    const made = solid(wide, high, deep, format, type);
    kept.push(made);
    return made;
  };
  const does = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial => {
    const made = pass(fragmentShader, uniforms);
    passes.push(made);
    return made;
  };
  let steps = 0;

  try {
    // the grain, made once
    const grain = keeps(GRAIN, GRAIN, GRAIN, THREE.RGBAFormat);
    grain.texture.wrapS = grain.texture.wrapT = grain.texture.wrapR = THREE.RepeatWrapping;
    grain.texture.minFilter = THREE.LinearMipmapLinearFilter;
    const grainPass = does(grainFragment, { uLayer: { value: 0 } });
    for (let layer = 0; layer < GRAIN; layer++) {
      // (its smaller copies, for when it is seen from far off, are made once, as its last layer goes in:
      // not once for every layer)
      if (layer === GRAIN - 1) grain.texture.generateMipmaps = true;
      grainPass.uniforms.uLayer.value = layer;
      stage.draw(renderer, grainPass, grain, layer);
    }
    // what is kept of the lives
    const layers = FRAMES * BURSTS.length;
    const keptGas = keeps(SHEET.x, SHEET.y, layers, THREE.RedFormat);
    const keptRest = lots.map(() =>
      keeps(QUARTER_SHEET.x, QUARTER_SHEET.y, layers, THREE.RGBAFormat, THREE.HalfFloatType),
    );
    const keptNear = keeps(HALF_SHEET.x, HALF_SHEET.y, layers, THREE.RGBAFormat);
    const keptPrint = keeps(CELLS.x * PRINT, CELLS.y * PRINT, 2 * layers, THREE.RGBAFormat);
    const keptGlow = keeps(HALF.x, HALF.y, 2 * layers, THREE.RGBAFormat);

    // what the gas is followed in
    const air = [work(SHEET.x, SHEET.y), work(SHEET.x, SHEET.y)];
    const gas = [work(SHEET.x, SHEET.y), work(SHEET.x, SHEET.y)];
    const rest = lots.map(() => [work(HALF_SHEET.x, HALF_SHEET.y), work(HALF_SHEET.x, HALF_SHEET.y)]);
    const pressure = [work(SHEET.x, SHEET.y), work(SHEET.x, SHEET.y)];
    const there = work(SHEET.x, SHEET.y);
    const back = work(SHEET.x, SHEET.y);
    const curl = work(SHEET.x, SHEET.y);
    const gathers = work(SHEET.x, SHEET.y);
    const halved = work(HALF_SHEET.x, HALF_SHEET.y);
    const far = [work(HALF_SHEET.x, HALF_SHEET.y), work(HALF_SHEET.x, HALF_SHEET.y)];
    const light = [work(HALF_SHEET.x, HALF_SHEET.y), work(HALF_SHEET.x, HALF_SHEET.y)];
    const across = work(HALF.x, HALF.y);
    const calm = [work(QUARTER_SHEET.x, QUARTER_SHEET.y), work(QUARTER_SHEET.x, QUARTER_SHEET.y)];
    const narrow = work(QUARTER_SHEET.x, QUARTER_SHEET.y);
    const rows = work(QUARTER_SHEET.x, 1);
    const tops = [work(1, 1), work(1, 1)];

    const shared = {
      uDt: { value: 0 },
      uCell: { value: 0 },
      uCellWas: { value: 0 },
      uBore: { value: 0 },
      uTall: { value: 0 },
      uRounds: { value: 0 },
      uWind: { value: new THREE.Vector3() },
      uMouth: { value: new THREE.Vector3() },
    };
    const feeds = { value: 0 };
    const fillPass = does(fillFragment, { uFill: { value: new THREE.Vector4() } });
    const therePass = does(thereFragment, { ...shared, tAir: { value: null }, tWas: { value: null } });
    const backPass = does(backFragment, { ...shared, tAir: { value: null }, tThere: { value: null } });
    const gasPass = does(gasFragment, {
      ...shared,
      tAir: { value: null },
      tGas: { value: null },
      uFeeds: feeds,
      uRich: { value: 1 },
      uDies: { value: 0 },
      tCalm: { value: null },
      tTops: { value: null },
    });
    const calmPass = does(calmFragment, {
      ...shared,
      tAir: { value: null },
      tGas: { value: null },
      tCalm: { value: null },
      uFirst: { value: 1 },
      uWide: { value: 1 },
    });
    const restPass = does(restFragment, {
      ...shared,
      tCalm: { value: null },
      tRest: { value: null },
      tTops: { value: null },
    });
    const rowsPass = does(rowsFragment, {
      ...shared,
      tNarrow: { value: narrow.texture },
      tCalm: { value: null },
      tTops: { value: null },
    });
    const topsPass = does(topsFragment, {
      ...shared,
      tRows: { value: rows.texture },
      tTops: { value: null },
      uSince: { value: 0 },
    });
    const carryPass = does(carryFragment, {
      ...shared,
      tAir: { value: null },
      tWas: { value: null },
      tThere: { value: null },
      tBack: { value: null },
    });
    const curlPass = does(curlFragment, { ...shared, tAir: { value: null } });
    const pushPass = does(pushFragment, {
      ...shared,
      tAir: { value: null },
      tCurl: { value: curl.texture },
      tGas: { value: null },
      uJet: { value: new THREE.Vector3() },
      uFeeds: feeds,
      uBeat: { value: 0 },
    });
    const gatherPass = does(gatherFragment, { ...shared, tAir: { value: null }, tGas: { value: null } });
    const pressPass = does(pressFragment, {
      ...shared,
      tPressure: { value: null },
      tGathers: { value: gathers.texture },
    });
    const yieldPass = does(yieldFragment, { ...shared, tAir: { value: null }, tPressure: { value: null } });
    const keepGasPass = does(keepGasFragment, { ...shared, tGas: { value: null } });
    const keepRestPass = does(keepRestFragment, { ...shared, tGas: { value: null }, tRest: { value: null } });
    const mostPass = does(mostFragment, { ...shared, tGas: { value: null } });
    const spreadPass = does(spreadFragment, {
      ...shared,
      tHalved: { value: halved.texture },
      tFar: { value: null },
      uAlong: { value: new THREE.Vector3() },
      uFirst: { value: 1 },
      uCounts: { value: 0 },
    });
    const lightPass = does(lightFragment, {
      ...shared,
      tHalved: { value: halved.texture },
      tLight: { value: null },
      uLast: { value: 0 },
    });
    const keepNearPass = does(keepNearFragment, {
      ...shared,
      tGas: { value: null },
      tHalved: { value: halved.texture },
      tFar: { value: null },
      tLight: { value: null },
    });

    const fill = (target: THREE.WebGLRenderTarget, x = 0, y = 0, z = 0): void => {
      (fillPass.uniforms.uFill.value as THREE.Vector4).set(x, y, z, 0);
      stage.draw(renderer, fillPass, target);
    };

    // (something carried sharply by the air as it was: there, back, and put right)
    const carry = (from: THREE.WebGLRenderTarget, last: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget): void => {
      therePass.uniforms.tAir.value = air[0].texture;
      therePass.uniforms.tWas.value = from.texture;
      stage.draw(renderer, therePass, there);
      backPass.uniforms.tAir.value = air[0].texture;
      backPass.uniforms.tThere.value = there.texture;
      stage.draw(renderer, backPass, back);
      last.uniforms.tAir.value = air[0].texture;
      last.uniforms.tWas.value = from.texture;
      last.uniforms.tThere.value = there.texture;
      last.uniforms.tBack.value = back.texture;
      stage.draw(renderer, last, to);
    };

    for (let which = 0; which < BURSTS.length; which++) {
      const burst = BURSTS[which];
      shared.uWind.value.set(burst.wind, 0, 0);
      shared.uMouth.value.set(burst.mx, MOUTH.y, burst.mz);
      // (Each burst begins from still air and nothing else: nothing of the burst before it is left for it
      // to find, least of all where that one's gas lay, or its top would be taken for this one's.)
      fill(air[0], burst.wind, 0, 0);
      for (const target of [gas[0], pressure[0], tops[0], calm[0], narrow, ...rest.map((lot) => lot[0])]) fill(target);
      shared.uCell.value = shared.uCellWas.value = cellAt(burst, 0);

      let time = 0;
      let keptLast = 0;
      const step = (dt: number): void => {
        shared.uDt.value = dt;
        shared.uCellWas.value = cellAt(burst, time);
        time += dt;
        shared.uCell.value = cellAt(burst, time);
        const blows = blowsAt(burst, time);
        shared.uBore.value = blows.wide;
        // (the jet grows out of the burner's tip: it is not there all at once)
        shared.uTall.value = Math.min(BURNER.tall, 8 * time);
        // (and while it does, its top is round)
        shared.uRounds.value = Math.max(1 - time / BURNER.rounds, 0);
        feeds.value = blows.fast > 0 ? 1 : 0;
        gasPass.uniforms.uRich.value = blows.rich;
        gasPass.uniforms.uDies.value = diesAt(burst, time);
        gasPass.uniforms.tCalm.value = calm[0].texture;
        gasPass.uniforms.tTops.value = tops[0].texture;
        // the gas, and the grain's place in it, carried by the air as it was
        gasPass.uniforms.tAir.value = air[0].texture;
        gasPass.uniforms.tGas.value = gas[0].texture;
        stage.draw(renderer, gasPass, gas[1]);
        gas.reverse();
        // (how the gas is moving, broadly: smoothed several times over, and what it is after the second
        // time kept by, for the plume's top to be found from)
        for (let i = 0; i < CALMS.length; i++) {
          calmPass.uniforms.uFirst.value = i === 0 ? 1 : 0;
          calmPass.uniforms.uWide.value = CALMS[i];
          calmPass.uniforms.tAir.value = air[0].texture;
          calmPass.uniforms.tGas.value = gas[0].texture;
          calmPass.uniforms.tCalm.value = i === 2 ? narrow.texture : calm[0].texture;
          stage.draw(renderer, calmPass, i === 1 ? narrow : calm[1]);
          if (i !== 1) calm.reverse();
        }
        for (const lot of rest) {
          restPass.uniforms.tCalm.value = calm[0].texture;
          restPass.uniforms.tTops.value = tops[0].texture;
          restPass.uniforms.tRest.value = lot[0].texture;
          stage.draw(renderer, restPass, lot[1]);
          lot.reverse();
        }
        // the air: carried, pushed, and made to keep its room
        carry(air[0], carryPass, air[1]);
        curlPass.uniforms.tAir.value = air[1].texture;
        stage.draw(renderer, curlPass, curl);
        pushPass.uniforms.tAir.value = air[1].texture;
        pushPass.uniforms.tGas.value = gas[0].texture;
        // (The burner does not blow quite straight, nor quite steadily. And its hard throw is flung to the
        // side besides, turning about the stack as it goes: fuel thrown straight up goes up as a column,
        // and fuel flung out so rolls up into a ball.)
        const wavers = time + burst.wavers;
        const spray = burst.spray * blows.hard;
        const turned = TURNS * time + burst.wavers;
        (pushPass.uniforms.uJet.value as THREE.Vector3)
          .set(
            0.16 * Math.sin(9.1 * wavers + 1.3) + 0.1 * Math.sin(23 * wavers) + spray * Math.cos(turned),
            1 + 0.2 * Math.sin(31 * wavers + 0.7),
            0.16 * Math.sin(7.3 * wavers + 4.1) + 0.1 * Math.sin(19 * wavers + 2) + spray * Math.sin(turned),
          )
          .multiplyScalar(blows.fast);
        pushPass.uniforms.uBeat.value = Math.floor(time * 7) + 13 * which;
        stage.draw(renderer, pushPass, air[0]);
        gatherPass.uniforms.tAir.value = air[0].texture;
        gatherPass.uniforms.tGas.value = gas[0].texture;
        stage.draw(renderer, gatherPass, gathers);
        for (let i = 0; i < SETTLES; i++) {
          pressPass.uniforms.tPressure.value = pressure[0].texture;
          stage.draw(renderer, pressPass, pressure[1]);
          pressure.reverse();
        }
        yieldPass.uniforms.tAir.value = air[0].texture;
        yieldPass.uniforms.tPressure.value = pressure[0].texture;
        stage.draw(renderer, yieldPass, air[1]);
        air.reverse();
      };

      const keep = (frame: number): void => {
        const layer = which * FRAMES + frame;
        // (how high the plume stands by now and how fast it is climbing, for its dying and its grain to go by)
        rowsPass.uniforms.tCalm.value = calm[0].texture;
        rowsPass.uniforms.tTops.value = tops[0].texture;
        stage.draw(renderer, rowsPass, rows);
        topsPass.uniforms.tTops.value = tops[0].texture;
        topsPass.uniforms.uSince.value = time - keptLast;
        keptLast = time;
        stage.draw(renderer, topsPass, tops[1]);
        tops.reverse();
        keepGasPass.uniforms.tGas.value = gas[0].texture;
        stage.draw(renderer, keepGasPass, keptGas, layer);
        rest.forEach((lot, k) => {
          // (each lot of the grain is begun afresh when its turn comes)
          if ((frame + (k * LIVES) / LOTS) % LIVES === 0) fill(lot[0]);
          keepRestPass.uniforms.tGas.value = gas[0].texture;
          keepRestPass.uniforms.tRest.value = lot[0].texture;
          stage.draw(renderer, keepRestPass, keptRest[k], layer);
        });
        mostPass.uniforms.tGas.value = gas[0].texture;
        stage.draw(renderer, mostPass, halved);
        for (let i = 0; i < 15; i++) {
          (spreadPass.uniforms.uAlong.value as THREE.Vector3).set(
            i % 3 === 0 ? 1 : 0,
            i % 3 === 1 ? 1 : 0,
            i % 3 === 2 ? 1 : 0,
          );
          spreadPass.uniforms.uFirst.value = i === 0 ? 1 : 0;
          spreadPass.uniforms.uCounts.value = i % 3 === 0 ? 1 : 0;
          spreadPass.uniforms.tFar.value = far[0].texture;
          stage.draw(renderer, spreadPass, far[1]);
          far.reverse();
        }
        fill(light[0]);
        for (let i = 0; i < 7; i++) {
          lightPass.uniforms.uLast.value = i === 6 ? 1 : 0;
          lightPass.uniforms.tLight.value = light[0].texture;
          stage.draw(renderer, lightPass, light[1]);
          light.reverse();
        }
        keepNearPass.uniforms.tGas.value = gas[0].texture;
        keepNearPass.uniforms.tFar.value = far[0].texture;
        keepNearPass.uniforms.tLight.value = light[0].texture;
        stage.draw(renderer, keepNearPass, keptNear, layer);
      };

      keep(0);
      for (let frame = 1; frame < FRAMES; frame++) {
        const until = LASTS * throughAt(frame);
        // (no step so long that the gas crosses more than a cell or two in it)
        const briskest = Math.max(blowsAt(burst, time + 0.02).fast, 1.2);
        const most = Math.min(LONGEST, (1.5 * cellAt(burst, time)) / briskest);
        const count = Math.ceil((until - time) / most);
        const dt = (until - time) / count;
        for (let i = 0; i < count; i++) step(dt);
        steps += count;
        time = until;
        keep(frame);
        if (frame % 8 === 0) await new Promise((go) => setTimeout(go, 0));
      }
    }

    // the whole of each life seen small, from across the wind and from along it, for the fires that are small
    // in the picture and those laid over an eye; and from those, each fire's light in the air round it
    const drawn = {
      tVolGas: { value: keptGas.texture },
      ...Object.fromEntries(keptRest.map((lot, k) => [`tVolRest${k}`, { value: lot.texture }])),
      tVolNear: { value: keptNear.texture },
      tVolGrain: { value: grain.texture },
    };
    const printPass = does(printFragment, {
      ...drawn,
      uThrough: { value: 0 },
      uBurst: { value: 0 },
      uSide: { value: new THREE.Vector2() },
      uMouth: { value: 0 },
    });
    const glowAcrossPass = does(glowAcrossFragment, { tVolPrint: { value: keptPrint.texture }, uWhen: { value: 0 } });
    const glowUpPass = does(glowUpFragment, { tAcross: { value: across.texture } });
    for (let which = 0; which < BURSTS.length; which++) {
      for (let frame = 0; frame < FRAMES; frame++) {
        printPass.uniforms.uThrough.value = throughAt(frame);
        printPass.uniforms.uBurst.value = which;
        for (let view = 0; view < 2; view++) {
          const layer = view * layers + which * FRAMES + frame;
          (printPass.uniforms.uSide.value as THREE.Vector2).set(view ? 0 : 1, view ? 1 : 0);
          // (seen from along the wind, the burner is as far from the box's other wall)
          printPass.uniforms.uMouth.value = view ? CELLS.z - BURSTS[which].mz : BURSTS[which].mx;
          stage.draw(renderer, printPass, keptPrint, layer);
          glowAcrossPass.uniforms.uWhen.value = (layer + 0.5) / (2 * layers);
          stage.draw(renderer, glowAcrossPass, across);
          stage.draw(renderer, glowUpPass, keptGlow, layer);
        }
      }
      await new Promise((go) => setTimeout(go, 0));
    }
    if (broken) throw new Error(broken);

    performance.measure('volume flare bake', { start: began, duration: performance.now() - began, detail: steps });
    return {
      uniforms: {
        ...drawn,
        tVolPrint: { value: keptPrint.texture },
        tVolGlow: { value: keptGlow.texture },
      },
      glsl: thrownOfVolume,
      ownSmoke: true,
    };
  } catch (wrong) {
    for (const target of kept) target.dispose();
    throw wrong;
  } finally {
    renderer.debug.onShaderError = heard;
    renderer.setRenderTarget(was);
    for (const target of working) target.dispose();
    for (const made of passes) made.dispose();
    stage.dispose();
  }
}
