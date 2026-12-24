import * as THREE from 'three';
import type { FlareKind } from '../city';

// The fire a tall stack throws up, as burning gas really goes: worked out as a fluid when the page starts,
// on the graphics card, and kept as pictures of its whole life, which every such fire then plays back in
// its own time. (?flares=sheet in the address.)
//
// The gas is followed in a flat sheet stood upright through the middle of the fire, seen from the side:
// that way it can be followed finely, which a solid of the same cost could not come near. Air and burning
// gas are moved about as a fluid is: the burner throws the gas up, its heat lifts it, it swells where it
// burns and rolls over on itself, the air is drawn in under it, and at the last it is used up from the foot
// and from its flanks, closing on the crest of it, which goes last. Five bursts are followed at once, side by
// side in the one sheet, each blown differently, so that neighbours are not alike.
//
// What is kept is not a painting of the fire but what the gas is, picture by picture: how hot, how much
// of it, which way it is going, its soot, its light in the air. The fire's shader makes the light from those.
//
// Two things a flat sheet of fluid does not give of itself, and both are seen to here.
//
// A fireball is a heap of round heads, and a sheet of fluid makes silk. So the heads are a grain that the gas
// carries. Marks are kept in the gas that say where each bit of it was a little while ago; the heads are laid
// out by those marks, so they go wherever the gas goes and turn over with it. Each is born, swells and is
// swallowed by its neighbours within a second or so. (Where the gas is rushing, and marks in it say nothing,
// heads laid out about the crest of the plume stand instead, and climb with it.) The simulation swells the gas
// by them, and the shader draws the very same ones, as finely as the screen is: the fire's light, its soot, its
// smoke and its outline are all shaped by the one set of heads, so that it is one stuff throughout.
//
// And a sheet is a cut through the middle of the fire, where a fire is seen from outside. A cut shows the gaps
// between its rolls and the hollow under its cap; the near side of the fire covers those. So wherever there is
// gas on every side of a place, the place is taken as covered by gas like the gas about it. And a cut is flat,
// where a fire is a round body: so with each picture is kept the fire's form, how deep within the whole of it
// each place lies and which way its skin faces there, and the light is made by that: a hot heart, a cooler
// limb, and every head lit on the side it turns to the eye.

/** How many bursts are followed, side by side. */
const BURSTS = 5;
/** The box each is followed in: cells across and up, and how many cells go to one of the fire's own sizes. */
const ACROSS = 256;
const UP = 352;
const PER = 52;
/** Where the box's lower left corner is, in the fire's own sizes from the burner. */
const LEFT = -2.25;
const FOOT = -0.25;
/** How many pictures are kept of a burst's life, and how many steps the gas is moved on between one and the next. */
const FRAMES = 44;
const STEPS = 6;
/** How many times over the air's pressure is settled, each step. */
const SETTLES = 24;
/** How long a life is, in seconds, as the gas is followed; and how much closer together the early pictures are. */
const LASTS = 4.6;
const EARLY = 1.45;
/**
 * How much faster than its own time a burst is played at the first of a fire's life, and so how much slower at
 * the last: a fireball is thrown up fast and slows as it climbs.
 */
const RUSH = 0.8;
/** The fastest the gas is kept as going, in the fire's own sizes a second; and the hottest it is kept as being. */
const FASTEST = 12;
const HOTTEST = 1.3;
/** How hot burning gas is. */
const FLAME = 1.25;
/** How much smaller than the gas's own sheet the pictures kept of it are, each way. */
const KEPT = 0.625;
/** How much smaller than the gas's own sheet the sheet of its light in the air is. */
const AURA = 4;
/** How many times over that light is spread a little further, each step. */
const SPREADS = 4;
/**
 * How widely the fire's form is spread, to say how deep within the whole body of it a place is: how many times
 * over, and how far that comes to at the last, in cells of the small sheets. (Less at first, when the fire is
 * small: see reachAt.)
 */
const FORM_SPREADS = 10;
const FORM_WIDE = 6;
/**
 * How often a lot of heads begins afresh, and the marks they are laid out by with it: how many lots have begun
 * by one second, and how that count grows with time (as time to this power). The lots are short at first, when
 * the gas is rushing and is soon drawn out of all shape, and come to last a second or more.
 */
const TURNS = 1.5;
const SLOWS = 0.75;
/** The sizes of head: how many go to one of the fire's own sizes, and which way each size's rows run. */
const GRAINS = [
  [3.0, 0.3],
  [7.3, 1.1],
  [17, 2.0],
  [40, 0.7],
] as const;

/** How far the form is spread at a time in a burst's life, as a share of the widest: the fire is small at first. */
const reachAt = (seconds: number): number => Math.min(0.15 + 0.3 * seconds, 1);
const one = (n: number): string => (Number.isInteger(n) ? `${n}.0` : `${n}`);
const lay = (k: number): string => {
  const [grain, turned] = GRAINS[k] ?? [1, 0];
  const c = (grain * Math.cos(turned)).toFixed(5);
  const s = (grain * Math.sin(turned)).toFixed(5);
  return `mat2(${c}, ${s}, -${s}, ${c})`;
};

// What the bursts are told apart by, and the numbers that are drawn by lot: wanted by every pass over the sheet
// and by the fire's own shader alike.
const knots = /* glsl */ `
// How far to one side of its burner each burst's box is set: toward the side its wind blows it. And the wind
// each stands in, in the fire's own sizes a second. (All the winds blow the one way: neighbours lean together.)
float sheetAside(float burst) { return burst < 0.5 ? 0.35 : burst < 1.5 ? 0.0 : burst < 2.5 ? 0.05 : burst < 3.5 ? 0.25 : 0.0; }
float sheetWind(float burst) { return burst < 0.5 ? 0.07 : burst < 1.5 ? 0.0 : burst < 2.5 ? 0.13 : burst < 3.5 ? 0.04 : 0.0; }
uint sheetStir(uint n) {
  n = (n ^ (n >> 15)) * 2654435769u;
  n ^= n >> 13;
  return n;
}
uint sheetKey(vec2 id) {
  uvec2 q = uvec2(ivec2(id) + 16384);
  return sheetStir(q.x * 2971215073u + q.y * 433494437u);
}
// A number of its own for each knot of a net: 0..1.
float sheetKnot(vec2 p) { return float(sheetKey(floor(p)) >> 8) / 16777216.0; }
`;

// The heads of the gas. All through it, pockets of it flare up, each for a second or so, swell, and are
// spent, and then others do beside them: each is a round head, packed against its neighbours with a crease
// between. They are laid out in rows, each row set half a head along from the one under it, as round things
// pack.
//
// The simulation uses this to say where the gas swells; and the fire's own shader uses the very same, so that
// the heads it draws are the ones the gas was pushed about by, and are drawn as finely as the screen is, not
// as coarsely as the pictures were kept.
const heads = /* glsl */ `
const float SHEET_SHARP = 30.0;
// (how many times smaller than the common run the heads of a fire's very first lots are, less one)
const float SHEET_FINER = 1.6;
// (how far the gas may be drawn out before the heads laid out in it begin to sink, and by when they have sunk:
// see sheetRound)
const vec2 SHEET_SINKS = vec2(1.3, 2.2);
// How many lots of heads have begun by a time, in seconds (see TURNS).
float sheetClock(float t) { return ${one(TURNS)} * pow(max(t, 0.0), ${one(SLOWS)}); }
// A young fire is a small one, and heads of the size that suit a great ball are too few and too large on it: so
// the lots that begin in a fire's first second are of smaller heads, the earlier the smaller. (How many times
// smaller the heads of a lot are that began when so many lots had begun.)
float sheetFine(float begun) { return 1.0 + SHEET_FINER * exp(-pow(max(begun, 0.0) / ${one(TURNS)}, ${one(1 / SLOWS)}) / 0.35); }
// (which lot the first is and how far through its time, and the same for the second)
vec4 sheetTurns(float clock) { return vec4(floor(clock), fract(clock), floor(clock + 0.5), fract(clock + 0.5)); }
// One head. It is born small and swells, stands a while, and then sinks back; and some stand higher than
// others. (Between the two lots there is always about as much standing, so that the fire does not breathe.)
// (sum: how high all the heads about a place stand, gathered so that the highest counts for nearly all and yet
// none takes over from another at a stroke; and their slopes likewise. round_: how far it is from a place to a
// head's heart, as the gas now lies: see sheetRound.)
void sheetHead(vec2 q, float col, float row, float aside, vec2 lot, float part, float lives, mat3 round_, inout vec4 sum) {
  uint n = sheetKey(vec2(col, row) + lot);
  uint m = sheetStir(n + 2891336453u);
  vec3 own = vec3(float(n & 1023u), float((n >> 10) & 1023u), float((n >> 20) & 1023u)) / 1023.0;
  vec2 more = vec2(float(m & 1023u), float((m >> 10) & 1023u)) / 1023.0;
  vec2 heart = vec2(col + aside + 0.5 + 0.6 * (own.x - 0.5), (row + 0.5 + 0.6 * (own.y - 0.5)) * 0.866);
  // (each begins in its own time within its lot's, so that a lot is never all at one moment of its life)
  float spent = clamp((part - more.x * (1.0 - lives)) / lives, 0.0, 1.0);
  // (and all of a lot stand lower where the lot is sinking: but not much lower until it is well on the way, or
  // where one lot gives place to another both would be half sunk, and the fire smooth there)
  float on = smoothstep(0.0, 0.8, round_[2][2]) * (0.45 + 0.55 * more.y) * smoothstep(0.0, 0.25, spent) * smoothstep(1.0, 0.75, spent);
  float wide = (0.54 + 0.16 * own.z) * (0.55 + 0.45 * smoothstep(0.0, 0.3, spent));
  // (and none is quite round: each is a little longer one way than the other, its own way)
  vec2 along = normalize(vec2(float((m >> 20) & 63u), float(m >> 26)) - 31.3);
  float long_ = 0.093 * float(n >> 30);
  vec2 off = q - heart;
  vec2 far = off + long_ * (2.0 * along * dot(along, off) - off);
  far = mat2(round_) * far / (wide * wide);
  far += long_ * (2.0 * along * dot(along, far) - far);
  float out_ = min(dot(off, far), 2.0);
  float e = exp(SHEET_SHARP * on * (1.0 - out_));
  sum += e * vec4(1.0, out_ < 2.0 ? -2.0 * on * far : vec2(0.0), float((n >> 5) & 255u) / 255.0);
}
// One lot of heads, about a place (q: in heads' widths): the nine nearest, three in each of three rows. (They are
// gone through by turns and not written out one after another: written out, the fire's shader was three times
// as long, and the road by which the owner's browser builds its shaders took four seconds over it.)
vec4 sheetLot(vec2 q, vec2 lot, float part, float lives, mat3 round_) {
  vec4 sum = vec4(0.0);
  float low = floor(q.y / 0.866);
  for (int j = -1; j <= 1; j++) {
    float row = low + float(j);
    // (each row is set half a head along from the one under it, as round things pack)
    float aside = 0.5 * mod(row, 2.0);
    float col = floor(q.x - aside);
    for (int i = -1; i <= 1; i++) sheetHead(q, col + float(i), row, aside, lot, part, lives, round_, sum);
  }
  return sum;
}
// The heads are laid out by where the gas was when their lot began, and the gas has been drawn out since: long
// one way, narrow the other. A head is not drawn out with it. It is a thing that is always turning over and
// making itself round again, so it stays round and only goes where the gas takes it. This is what undoes the
// drawing out: from how the marks change from a place to the next (grew: across, then up), how far apart two
// places truly are now, for all that the marks say. (Only so far: a head is looked for among the nine nearest.
// Where the gas has been drawn out beyond two to one or so its heads are left a little long; and where it has
// been drawn out further, as in the rush up out of the burner and up the throat of the ball, they sink back
// into it, before they can be seen as streaks: that is the number handed back in the corner, 1 where the heads
// stand .. 0 where they have sunk. The lot laid out on the card stands in their place: see sheetHeads.)
mat3 sheetRound(mat2 grew) {
  float both = max(grew[0][0] * grew[1][1] - grew[0][1] * grew[1][0], 0.15);
  mat2 back = mat2(grew[1][1], -grew[0][1], -grew[1][0], grew[0][0]) / both;
  mat2 apart = transpose(back) * back * both;
  float mean_ = 0.5 * (apart[0][0] + apart[1][1]);
  float skew = sqrt(max(0.25 * (apart[0][0] - apart[1][1]) * (apart[0][0] - apart[1][1]) + apart[0][1] * apart[0][1], 1e-8));
  float kept = min(mean_, 1.28);
  mat3 round_ = mat3(mat2(kept) + (sqrt(max(kept * kept - 1.0, 0.0)) / skew) * (apart - mat2(mean_)));
  round_[2][2] = 1.0 - smoothstep(SHEET_SINKS.x, SHEET_SINKS.y, mean_);
  return round_;
}
// The heads of one size at a place in the gas: how high they stand there (x: 0 in a crease .. 0.8 or so on a
// crown), which way the skin slopes (yz), and a number of its own for the head that stands highest there (w:
// 0..1). There are always two lots of them, one half way through its time as the other begins; each is laid
// out by where the gas was when that lot began (wasA, wasB), so it rides on the gas; and a third stands in for
// them where they cannot stand (see sheetLots). (turns: which lot the first is and how far through its time,
// and the same for the second. grewA, grewB: how the marks of each lot change from a place to the next; roundA,
// roundB: sheetRound of those. at, lots: the place from the plume's crest, for the lot that is laid out on the
// card, and sheetLots.)
vec4 sheetHeads(vec2 wasA, vec2 wasB, vec2 at, vec4 lots, vec4 turns, mat2 grewA, mat2 grewB, mat3 roundA, mat3 roundB, mat2 lay, float lives, float salt) {
  float grain = length(lay[0]);
  vec4 all = vec4(0.0);
  for (int l = 0; l < 3; l++) {
    bool first = l == 0, card = l == 2;
    if (card && lots.w <= 0.0) break;
    float turn = first ? turns.x : card ? 0.0 : turns.z;
    // (each lot's rows run their own way, so that no two lots lie in step and the rows are never seen as rows)
    float spin = 2.4 * turn + 0.37 * salt + (first ? 0.0 : card ? 4.1 : 1.3);
    float fine = first ? lots.x : card ? 1.0 : lots.y;
    mat2 laid = lay * fine * mat2(cos(spin), sin(spin), -sin(spin), cos(spin));
    mat3 turned = mat3(laid / (grain * fine));
    // (the lot on the card rises out of the gas by as much as it counts for: it does not come all at once)
    mat3 round_ = card ? mat3(1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, lots.w) : turned * (first ? roundA : roundB) * transpose(turned);
    vec2 was = laid * (first ? wasA : card ? at * lots.z : wasB);
    vec4 lot = sheetLot(was, vec2(turn * 127.0 + salt, turn * 53.0) + (first ? vec2(0.0) : card ? vec2(17.0, 91.0) : vec2(61.0, 29.0)), first ? turns.y : card ? 0.5 : turns.w, lives, round_);
    mat2 slopes = laid * (first ? grewA : card ? mat2(lots.z) : grewB);
    all += (card ? lots.w : 1.0) * vec4(lot.x, lot.yz * slopes, lot.w);
  }
  return vec4(log(all.x / (18.0 + 9.0 * lots.w)) / SHEET_SHARP, all.yzw / all.x);
}
// The first of a fire is a rush: the gas is drawn out of all shape as fast as it comes, and marks carried in it
// say nothing of where a head should be; and so it is afterwards wherever the gas is rushing, as up the throat
// of the ball. So there is a third lot of heads, laid out not by the gas but on the fire's own card: about the
// crest of the plume, so that they climb with it, and, while the fire is young, growing as the fire grows, so
// that a head keeps its place in the plume. It stands where the other two have sunk.
// (What is handed back is what sheetHeads asks of the lots: x, y: how many times smaller than the common run the
// heads of the first lot are, and of the second; z: how much larger a place is taken as being than it is, for
// the lot on the card; w: how much that lot counts for, which is wholly while the fire is young, and after that
// wherever neither of the other two is standing: where the one has sunk, and the other is only now beginning
// or is all but over. top: how high the plume has got. seconds: how old the fire is.)
vec4 sheetLots(float top, float seconds, vec4 turns, mat3 roundA, mat3 roundB) {
  // (how far each of the two has got with its rising, or its sinking: one or other of them is always all but
  // standing)
  vec2 grown = smoothstep(0.0, 0.4, turns.yw) * (1.0 - smoothstep(0.75, 1.0, turns.yw));
  float stays = max(1.0 - smoothstep(0.3, 0.7, seconds), 1.0 - max(roundA[2][2] * grown.x, roundB[2][2] * grown.y));
  // (a little counts for nothing: so that where the gas is not drawn out this lot is not reckoned at all)
  stays = max(stays - 0.2, 0.0) / 0.8;
  return vec4(sheetFine(turns.x), sheetFine(turns.z - 0.5), 2.6 / clamp(top + 0.3, 0.5, 2.6), stays);
}
const mat2 SHEET_GREAT = ${lay(0)};
const mat2 SHEET_LESS = ${lay(1)};
const mat2 SHEET_LEAST = ${lay(2)};
const mat2 SHEET_MOTE = ${lay(3)};
`;

const fullVertex = /* glsl */ `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// What every pass over the sheet knows: where a cell is, which burst it belongs to, and how to read the
// sheet at a place without one burst's box running into the next.
const box = /* glsl */ `
const vec2 BOX = vec2(${one(ACROSS)}, ${one(UP)});
const float BURSTS = ${one(BURSTS)};
const float PER = ${one(PER)};
const vec2 CORNER = vec2(${one(LEFT)}, ${one(FOOT)});
uniform float uDt;
uniform float uTime;
${knots}
float burstOf(vec2 c) { return floor(c.x / BOX.x); }
// (where a place in a burst's box is, in the fire's own sizes from its burner)
vec2 placeAt(vec2 p, float burst) { return CORNER + vec2(sheetAside(burst), 0.0) + p / PER; }
// (exactly the cell, for looking at a cell's neighbours)
vec4 cell(highp sampler2D field, vec2 p, float burst) {
  p = clamp(p, vec2(0.5), BOX - 0.5);
  return texelFetch(field, ivec2(p.x + burst * BOX.x, p.y), 0);
}
// (between cells, smoothly)
vec4 smoothAt(highp sampler2D field, vec2 p, float burst) {
  p = clamp(p, vec2(0.5), BOX - 0.5);
  return textureLod(field, vec2(p.x + burst * BOX.x, p.y) / (BOX * vec2(BURSTS, 1.0)), 0.0);
}
// Between cells, sharply: a curve through the sixteen cells about the place, and kept within what the four
// nearest hold, so that it cannot overshoot. (Read smoothly instead, a billow is smeared away within a second
// of being carried about.) It is written out a row at a time, with nothing gone round and round: the owner's
// browser builds its shaders by a road that is slow over anything that is.
vec4 sharpRow(highp sampler2D field, vec2 from, float burst, vec4 w, out vec4 least, out vec4 most) {
  vec4 a = cell(field, from, burst), b = cell(field, from + vec2(1.0, 0.0), burst);
  vec4 c = cell(field, from + vec2(2.0, 0.0), burst), d = cell(field, from + vec2(3.0, 0.0), burst);
  least = min(b, c);
  most = max(b, c);
  return w.x * a + w.y * b + w.z * c + w.w * d;
}
vec4 sharpAt(highp sampler2D field, vec2 p, float burst) {
  p = clamp(p, vec2(0.5), BOX - 0.5);
  vec2 corner = floor(p - 0.5) + 0.5;
  vec2 f = p - corner;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec4 across = vec4(w0.x, w1.x, w2.x, w3.x);
  vec4 lo, hi, lowA, highA, lowB, highB;
  vec4 sum = w0.y * sharpRow(field, corner + vec2(-1.0, -1.0), burst, across, lo, hi);
  sum += w1.y * sharpRow(field, corner + vec2(-1.0, 0.0), burst, across, lowA, highA);
  sum += w2.y * sharpRow(field, corner + vec2(-1.0, 1.0), burst, across, lowB, highB);
  sum += w3.y * sharpRow(field, corner + vec2(-1.0, 2.0), burst, across, lo, hi);
  return clamp(sum, min(lowA, lowB), max(highA, highB));
}

float lumps(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(sheetKnot(i), sheetKnot(i + vec2(1.0, 0.0)), f.x), mix(sheetKnot(i + vec2(0.0, 1.0)), sheetKnot(i + vec2(1.0, 1.0)), f.x), f.y);
}

// The wind each burst stands in: steady, across, and stronger higher up. In cells a second.
float windAt(float up, float burst) {
  return PER * sheetWind(burst) * (0.35 + 0.65 * smoothstep(0.0, 5.0, up));
}
// The air's going is kept on the walls between cells, not at their middles: how fast it goes across (x) on a
// cell's left wall, how fast up (y) on its floor. (Kept at the middles, neighbouring cells come to disagree,
// odd with even, wherever the burning gas swells, and the gas is drawn out into squares.) So the going at
// any place is read in two parts, each from where it is kept. In cells a second, and with the wind.
vec2 goingAt(highp sampler2D air, vec2 p, float burst) {
  return vec2(smoothAt(air, p + vec2(0.5, 0.0), burst).x + windAt(CORNER.y + p.y / PER, burst), smoothAt(air, p + vec2(0.0, 0.5), burst).y);
}
// Where the gas now at a place was, a step ago.
vec2 cameFrom(highp sampler2D air, vec2 p, float burst) {
  return p - uDt * goingAt(air, p - 0.5 * uDt * goingAt(air, p, burst), burst);
}

// The small sheets, a quarter the size each way: the fire's light in the air, the gas at large, and the marks.
const vec2 SMALL = BOX / ${one(AURA)};
vec4 auraAt(highp sampler2D aura, vec2 q, float burst) {
  q = clamp(q, vec2(0.5), SMALL - 0.5);
  return textureLod(aura, vec2(q.x + burst * SMALL.x, q.y) / (SMALL * vec2(BURSTS, 1.0)), 0.0);
}
// The going of the gas itself at large about a place (q: on the small sheet), its small eddies smoothed away:
// in the fire's own sizes a second. It is the gas's going that is asked, not the air's beside it: in the thin
// stem the gas goes many times faster than the air a little way off. (Where there is no gas, the air's.)
vec2 driftAt(highp sampler2D drift, highp sampler2D air, vec2 q, float burst) {
  vec4 about = auraAt(drift, q, burst);
  vec2 loose = goingAt(air, q * ${one(AURA)}, burst) / PER;
  return mix(loose, about.rg / max(about.b, 1e-5), smoothstep(2e-4, 2e-3, about.b));
}

// How hard the burner blows at a time: a hard burst that dies away over the first second, so that the top of
// the fire is thrown up fast and slows as it climbs; a long tail after it; and then it shuts. Each burst is
// blown in its own way. Most cough again once or twice after the first burst, each cough throwing a lesser
// head up after the first; one is fed long and by fits, and comes up as a column.
const float SHUTS = 3.0;
float coughAt(float t, float when, float hard) { return hard * exp(-(t - when) * (t - when) / 0.04); }
float blowsAt(float t, float burst) {
  // (how long the hard burst lasts, how hard it is, and how hard the tail)
  vec3 way = burst < 0.5 ? vec3(0.28, 1.3, 0.2) : burst < 1.5 ? vec3(0.28, 1.2, 0.22) : burst < 2.5 ? vec3(0.3, 1.4, 0.2) : burst < 3.5 ? vec3(0.2, 0.95, 0.5) : vec3(0.3, 1.45, 0.13);
  float hard = way.y * exp(-t / way.x);
  if (burst < 0.5) hard += coughAt(t, 0.7, 0.6) + coughAt(t, 1.5, 0.4);
  else if (burst < 1.5) hard += coughAt(t, 0.95, 0.8);
  else if (burst < 2.5) hard += coughAt(t, 1.1, 0.5);
  else if (burst < 3.5) hard += 0.3 * smoothstep(0.55, 0.8, lumps(vec2(t * 2.6, 5.0)));
  else hard += coughAt(t, 1.3, 0.9);
  float flutter = 1.0 + 0.22 * sin(t * (19.0 + 5.0 * burst) + burst * 2.4) + 0.12 * sin(t * 41.0 + burst);
  return smoothstep(0.0, 0.03, t) * (hard + way.z) * flutter * (1.0 - smoothstep(SHUTS - 0.9, SHUTS, t));
}
// The burner's mouth: 1 inside it, nought outside. It is a narrow jet standing on the tip, no wider there than
// the cup on the stack and widening a little as it goes up; and it grows out of the tip in the first instants,
// alight from the first. (A jet as tall as this throws the gas up hard: the push is given to a column of it, and
// not to a thin slot that the still air stops at once.)
float mouthAt(vec2 at, float t) {
  float tall = min(0.34, 0.02 + 7.0 * t);
  // (and it comes to a blunt point at its top: a tongue of flame, not a block of it)
  float wide = mix(0.03, 0.07, clamp(at.y / 0.34, 0.0, 1.0)) * (1.0 - 0.7 * smoothstep(0.5, 1.0, at.y / tall));
  return (1.0 - smoothstep(wide, wide + 0.03, abs(at.x))) * step(0.0, at.y) * (1.0 - smoothstep(tall - 0.05, tall, at.y));
}

// How the gas at a place is burning, as it was last reckoned (see catchFragment): read from a sheet half the size.
vec4 howAt(highp sampler2D how, vec2 p, float burst) {
  p = clamp(p, vec2(1.0), BOX - 1.0);
  return textureLod(how, vec2(p.x + burst * BOX.x, p.y) / (BOX * vec2(BURSTS, 1.0)), 0.0);
}
// How high a burst's gas has got, and where the middle of its upper part is: in the fire's own sizes from the
// burner. (Every bit of gas is counted by its height, the higher the more by far, and the counts are added up:
// see topsFragment.)
vec2 crestAt(highp sampler2D tops, float burst) { return texelFetch(tops, ivec2(int(burst), 0), 0).rg; }
float topAt(highp sampler2D tops, float burst) { return crestAt(tops, burst).x; }
`;

// The marks the gas carries: for each of the two lots of heads, how far the gas now at a place has come since
// that lot began (xy the first, zw the second). They are carried along with the gas's own going, and set back
// to nought each time their lot begins again.
const marksFragment = /* glsl */ `
uniform highp sampler2D tMarks;
uniform highp sampler2D tDrift;
uniform highp sampler2D tAir;
uniform float uBefore;
${box}
${heads}
void main() {
  vec2 c = gl_FragCoord.xy;
  float burst = floor(c.x / SMALL.x);
  vec2 q = vec2(c.x - burst * SMALL.x, c.y);
  float cells = PER / ${one(AURA)};
  vec2 half_ = q - 0.5 * uDt * cells * driftAt(tDrift, tAir, q, burst);
  vec2 from = q - uDt * cells * driftAt(tDrift, tAir, half_, burst);
  vec4 came = auraAt(tMarks, from, burst) + ((from - q) / cells).xyxy;
  // (The gas in the burner's mouth has come up the stack: its marks say so, and so the heads come out of the
  // mouth with the gas, one after another, and are not all drawn out from the one that stood there.)
  vec2 at = placeAt(q * ${one(AURA)}, burst);
  float pipe = (1.0 - smoothstep(0.1, 0.2, abs(at.x))) * (1.0 - smoothstep(0.04, 0.14, at.y));
  vec4 inPipe = texelFetch(tMarks, ivec2(c), 0) - vec2(0.0, uDt * JET * blowsAt(uTime, burst)).xyxy;
  came = mix(came, inPipe, pipe);
  // (and a lot's marks are set back to nought as the lot begins again)
  vec4 was = sheetTurns(sheetClock(uBefore)), now = sheetTurns(sheetClock(uTime));
  if (now.x != was.x) came.xy = vec2(0.0);
  if (now.z != was.z) came.zw = vec2(0.0);
  gl_FragColor = came;
}
`;

// How the gas is burning, everywhere, reckoned once a step on a sheet half the size: how strongly it is
// catching (r: its heads, 0 in a crease .. 1 on a crown), how well it can burn at all (g), and how far gone it
// is (b: 0 not yet .. 1 being eaten away).
//
// How well it can burn goes by how much of the gas is still fuel, which is to say by how long ago it left the
// burner and how rich it was then; thin wisps of it do not burn at all, nor does what is soot. (All of this is
// taken at large about the place, not at the very spot: the fuel is drawn out by the air into threads finer
// than a flame is.)
//
// And it is used up from the foot, and ends at its crest. Once the burner shuts, the cold air drawn in under
// and about the fire puts it out from outside: what is furthest from the crest of the plume stops burning
// first and is soon gone, the foot and the stem quickly, then the underside of the ball and its flanks, so
// that what is left is always a ball about the crest, growing smaller, and the last of it is an ember there.
// What is thick outlasts what is thin, so the edge of it is ragged.
const catchFragment = /* glsl */ `
uniform highp sampler2D tAura;
uniform highp sampler2D tFuel;
uniform highp sampler2D tMarks;
uniform highp sampler2D tTops;
${box}
${heads}
void main() {
  vec2 c = gl_FragCoord.xy * 2.0;
  float burst = burstOf(c);
  vec2 p = vec2(c.x - burst * BOX.x, c.y);
  vec2 at = placeAt(p, burst);
  vec4 aura = auraAt(tAura, p / ${one(AURA)}, burst);
  vec4 fuel = auraAt(tFuel, p / ${one(AURA)}, burst);
  vec4 marks = auraAt(tMarks, p / ${one(AURA)}, burst);
  vec4 across = (auraAt(tMarks, p / ${one(AURA)} + vec2(0.5, 0.0), burst) - auraAt(tMarks, p / ${one(AURA)} - vec2(0.5, 0.0), burst)) * PER / ${one(AURA)};
  vec4 up = (auraAt(tMarks, p / ${one(AURA)} + vec2(0.0, 0.5), burst) - auraAt(tMarks, p / ${one(AURA)} - vec2(0.0, 0.5), burst)) * PER / ${one(AURA)};
  mat2 grewA = mat2(1.0 + across.x, across.y, up.x, 1.0 + up.y), grewB = mat2(1.0 + across.z, across.w, up.z, 1.0 + up.w);
  mat3 roundA = sheetRound(grewA), roundB = sheetRound(grewB);
  vec2 crest = crestAt(tTops, burst);
  vec4 turns = sheetTurns(sheetClock(uTime));
  vec4 lots = sheetLots(crest.x, uTime, turns, roundA, roundB);
  float great = sheetHeads(at + marks.xy, at + marks.zw, at - crest.yx, lots, turns, grewA, grewB, roundA, roundB, SHEET_GREAT, 0.8, burst * 57.0).x;
  float less = sheetHeads(at + marks.xy, at + marks.zw, at - crest.yx, lots, turns, grewA, grewB, roundA, roundB, SHEET_LESS, 0.74, burst * 57.0 + 300.0).x;
  float catches = smoothstep(0.15, 0.6, 0.75 * great + 0.25 * less);

  float body = aura.g;
  vec2 share = fuel.rg / max(body, 0.02);
  float top = crest.x;
  // (how far a place is from where the last of the fire will be: just under the top of the plume, at its middle)
  float out_ = length(vec2(1.5 * (at.x - crest.y), at.y - top));
  // (how far from there the fire still burns: closing steadily, faster at first while it is the stem that
  // goes, and fastest in the last instants, so that the ember is put out and does not linger)
  float early = STEM_GONE - uTime;
  float reach = CLOSES * (GONE - uTime) + 0.5 * STEM_CLOSES * (sqrt(early * early + 0.01) + early) - 8.0 * max(uTime - GONE + 0.115, 0.0);
  // (and it comes apart by its great heads, each of them going on a little after the creases round it: less
  // raggedly as it closes, so that the last of it is one ember and not a scatter of them)
  float rough = clamp(reach / 1.5, 0.3, 1.0);
  float ragged = out_ - rough * (0.7 * (body - 0.5) + 0.5 * (lumps(vec2(at.x * 2.3 + burst * 7.0, at.y * 1.1 - uTime * 0.8)) - 0.5) + 0.6 * (great - 0.3));
  float above = 1.0 - smoothstep(reach - 0.3, reach + 0.1, ragged);
  float gone = smoothstep(reach - 0.05, reach + 0.4, ragged);
  // (the crown keeps alight whatever came up into it)
  float crown = smoothstep(top - 1.7, top - 0.2, at.y);
  float fuelled = smoothstep(0.0, 0.2, share.x + 0.5 * crown);
  // (and what is rich burns hotter than what is lean)
  float can = fuelled * (0.86 + 0.14 * smoothstep(0.15, 0.6, share.x + 0.25 * crown)) * smoothstep(0.03, 0.2, body) * (1.0 - smoothstep(0.2, 0.55, share.y)) * above;
  gl_FragColor = vec4(catches, can, gone, 0.0);
}
`;

// The air carries itself, and is pushed: by the heat of the gas in it, which lifts; by its own turning,
// kept up where it turns; by a stirring in the hot gas; and by the burner.
const moveFragment = /* glsl */ `
uniform highp sampler2D tAir;
uniform highp sampler2D tGas;
${box}
float churn(vec2 at, float burst) {
  float slot = floor(uTime * 3.0), part = fract(uTime * 3.0);
  vec2 q = at * 7.0 + burst * 31.7;
  return mix(lumps(q + slot * 17.3), lumps(q + (slot + 1.0) * 17.3), part * part * (3.0 - 2.0 * part));
}
float turnsAt(vec2 corner, float burst) { return abs(cell(tAir, corner, burst).z); }
void main() {
  vec2 c = gl_FragCoord.xy;
  float burst = burstOf(c);
  vec2 p = vec2(c.x - burst * BOX.x, c.y);
  // (the two walls this cell keeps: its left, and its floor)
  vec2 left = p - vec2(0.5, 0.0), floor_ = p - vec2(0.0, 0.5);
  vec2 going = vec2(sharpAt(tAir, cameFrom(tAir, left, burst) + vec2(0.5, 0.0), burst).x,
                    sharpAt(tAir, cameFrom(tAir, floor_, burst) + vec2(0.0, 0.5), burst).y);
  // (heat lifts; soot weighs a little)
  vec4 under = smoothAt(tGas, floor_, burst);
  going.y += uDt * PER * (LIFTS * under.g - 0.2 * under.a);
  // Where it turns, it is kept turning: pushed at right angles to where the turning is strongest. (The
  // turning is kept at the cells' corners: this cell's own is its lower left.)
  float here = cell(tAir, p, burst).z, north = cell(tAir, p + vec2(0.0, 1.0), burst).z, east = cell(tAir, p + vec2(1.0, 0.0), burst).z;
  float inGas = smoothstep(0.02, 0.2, cell(tGas, p, burst).b);
  vec2 onLeft = vec2(0.25 * (turnsAt(p + vec2(1.0, 0.0), burst) - turnsAt(p - vec2(1.0, 0.0), burst) + turnsAt(p + vec2(1.0, 1.0), burst) - turnsAt(p + vec2(-1.0, 1.0), burst)), abs(north) - abs(here));
  vec2 onFloor = vec2(abs(east) - abs(here), 0.25 * (turnsAt(p + vec2(0.0, 1.0), burst) - turnsAt(p - vec2(0.0, 1.0), burst) + turnsAt(p + vec2(1.0, 1.0), burst) - turnsAt(p + vec2(1.0, -1.0), burst)));
  going.x += uDt * CURLS * inGas * 0.5 * (here + north) * onLeft.y / max(length(onLeft), 1e-4);
  going.y -= uDt * CURLS * inGas * 0.5 * (here + east) * onFloor.x / max(length(onFloor), 1e-4);
  // (and the hot gas is stirred, so that it never settles into one smooth roll)
  vec2 corner = placeAt(p - 0.5, burst);
  float mine = churn(corner, burst);
  going += uDt * PER * STIRS * inGas * vec2(churn(corner + vec2(0.0, 1.0 / PER), burst) - mine, mine - churn(corner + vec2(1.0 / PER, 0.0), burst)) * PER;
  // the burner
  float push = blowsAt(uTime, burst);
  float sway = 0.16 * sin(uTime * (7.0 + 2.0 * burst) + burst * 1.9) + 0.1 * sin(uTime * 17.0 + burst * 4.0);
  vec2 jet = PER * JET * push * vec2(sway, 1.0);
  float on = smoothstep(0.0, 0.05, push);
  going.x = mix(going.x, jet.x - windAt(CORNER.y + left.y / PER, burst), on * mouthAt(placeAt(left, burst), uTime));
  going.y = mix(going.y, jet.y, on * mouthAt(placeAt(floor_, burst), uTime));
  gl_FragColor = vec4(going, 0.0, 0.0);
}
`;

// The gas is carried by the air, and burns. What is kept of it: its fuel (r), which is used up as it burns,
// so that what was thrown up lean, or has been thinned most by the air, is the first to stop; its heat (g),
// which burning keeps up, and which is lost fastest where it is hottest; how much gas there is (b); and how
// much of it is soot (a).
const burnFragment = /* glsl */ `
uniform highp sampler2D tAir;
uniform highp sampler2D tGas;
uniform highp sampler2D tHow;
uniform highp sampler2D tTops;
${box}
void main() {
  vec2 c = gl_FragCoord.xy;
  float burst = burstOf(c);
  vec2 p = vec2(c.x - burst * BOX.x, c.y);
  vec2 at = placeAt(p, burst);
  vec2 from = cameFrom(tAir, p, burst);
  vec4 gas = max(sharpAt(tGas, from, burst), 0.0);
  // (what comes in over the box's edge is clean air)
  if (any(lessThan(from, vec2(0.0))) || any(greaterThan(from, BOX))) gas = vec4(0.0);
  vec4 how = howAt(tHow, p, burst);
  // (Where it is burning it is as hot as its burning makes it, no cooler and soon no hotter. And the whole
  // fire burns cooler as it ages: pale at first, and orange by the end.)
  float flame = FLAME * how.g * (1.0 - AGES * smoothstep(0.4, 0.95, uTime / ${one(LASTS)}));
  gas.g = mix(max(gas.g, flame), flame, how.g * (1.0 - exp(-uDt * CATCH_HEATS)));
  gas.r = max(gas.r - uDt * (FUEL_GOES + FUEL_CAUGHT * how.r), 0.0);
  gas.g -= uDt * (COOLS * gas.g * gas.g * gas.g * gas.g + 0.45 * gas.g);
  // Soot. Whole patches of the gas do not burn but turn to soot, black, and are rolled into the fire with the
  // rest: more of them as it ages. (Where they come is settled by where the gas is in the plume, counted down
  // from its top, so that the patches rise with it.)
  float top = topAt(tTops, burst);
  float patch_ = lumps(vec2(at.x * 3.3 + burst * 13.0, (at.y - top + 0.4) * 3.3 + uTime * 0.25));
  float sooting = smoothstep(0.7 - 0.12 * smoothstep(0.5, 0.95, uTime / ${one(LASTS)}), 0.84, patch_) * smoothstep(0.4, 0.7, uTime / ${one(LASTS)});
  gas.a = min(gas.a + uDt * SOOTS * sooting * gas.b, gas.b);
  // (and what the fire has done with is eaten away: the thin of it at once, the thick of it a little after;
  // and all of it sooner at the very last, when there is little time left for it to go in)
  float late = 1.0 + 4.0 * smoothstep(4.2, 4.5, uTime);
  float left = max(gas.b * exp(-uDt * 8.0 * late * how.b) - uDt * 1.2 * late * how.b, 0.0);
  gas.ra *= left / max(gas.b, 1e-4);
  gas.b = left;
  // the burner: rich at the burst, leaner after, and richer by fits
  float push = blowsAt(uTime, burst);
  float mouth = mouthAt(at, uTime) * smoothstep(0.0, 0.05, push);
  float rich = (0.6 + 0.4 * lumps(vec2(uTime * 4.0, burst * 9.1 + 3.0))) * (0.32 + 0.68 * exp(-uTime / 0.8));
  gas = mix(gas, vec4(rich, FLAME, 1.0, 0.0), mouth);
  gl_FragColor = gas;
}
`;

// How much the air is gathering at each cell, or spreading (g): less what the burning there swells it by.
// (And the pressure of the step before is handed on beside it (r), to begin the settling from.)
const gatherFragment = /* glsl */ `
uniform highp sampler2D tAir;
uniform highp sampler2D tHow;
uniform highp sampler2D tPress;
${box}
void main() {
  vec2 c = gl_FragCoord.xy;
  float burst = burstOf(c);
  vec2 p = vec2(c.x - burst * BOX.x, c.y);
  vec2 here = cell(tAir, p, burst).xy;
  float gathers = cell(tAir, p + vec2(1.0, 0.0), burst).x - here.x + cell(tAir, p + vec2(0.0, 1.0), burst).y - here.y;
  vec4 how = howAt(tHow, p, burst);
  // (it swells little in the first rush out of the burner: it is a tongue of flame before it is a ball)
  gl_FragColor = vec4(cell(tPress, p, burst).r, gathers - SWELLS * how.r * how.g * (0.25 + 0.75 * smoothstep(0.15, 0.7, uTime)), 0.0, 0.0);
}
`;

// The pressure, settled a little further. (Outside the box there is none: every edge is open, and the air
// comes and goes through it freely.)
const pressFragment = /* glsl */ `
uniform highp sampler2D tPress;
${box}
float pressAt(vec2 p, float burst) {
  if (any(lessThan(p, vec2(0.0))) || any(greaterThan(p, BOX))) return 0.0;
  return texelFetch(tPress, ivec2(p.x + burst * BOX.x, p.y), 0).r;
}
void main() {
  vec2 c = gl_FragCoord.xy;
  float burst = burstOf(c);
  vec2 p = vec2(c.x - burst * BOX.x, c.y);
  float gathers = texelFetch(tPress, ivec2(c), 0).g;
  float round_ = pressAt(p + vec2(1.0, 0.0), burst) + pressAt(p - vec2(1.0, 0.0), burst) + pressAt(p + vec2(0.0, 1.0), burst) + pressAt(p - vec2(0.0, 1.0), burst);
  gl_FragColor = vec4((round_ - gathers) * 0.25, gathers, 0.0, 0.0);
}
`;

// The air gives way to the pressure, and so neither gathers nor spreads but where the gas swells. Its
// turning is worked out here as well (b), for the next step to keep up.
const yieldFragment = /* glsl */ `
uniform highp sampler2D tAir;
uniform highp sampler2D tPress;
${box}
float pressAt(vec2 p, float burst) {
  if (any(lessThan(p, vec2(0.0))) || any(greaterThan(p, BOX))) return 0.0;
  return texelFetch(tPress, ivec2(p.x + burst * BOX.x, p.y), 0).r;
}
void main() {
  vec2 c = gl_FragCoord.xy;
  float burst = burstOf(c);
  vec2 p = vec2(c.x - burst * BOX.x, c.y);
  vec2 here = cell(tAir, p, burst).xy, west = cell(tAir, p - vec2(1.0, 0.0), burst).xy, south = cell(tAir, p - vec2(0.0, 1.0), burst).xy;
  float mine = pressAt(p, burst);
  vec2 going = here - vec2(mine - pressAt(p - vec2(1.0, 0.0), burst), mine - pressAt(p - vec2(0.0, 1.0), burst));
  float turning = (here.y - west.y) - (here.x - south.x);
  // (near the box's edge the air is stilled, so that nothing wild comes of the edge)
  vec2 in_ = min(p, BOX - p);
  going *= 0.7 + 0.3 * smoothstep(0.0, 8.0, min(in_.x, in_.y));
  going *= min(1.0, PER * 13.0 / max(length(going), 1e-4));
  gl_FragColor = vec4(going, turning, 0.0);
}
`;

// The fire's light, spread into the air about it (r); and the gas, spread into a body (g). On a sheet a quarter
// the size, each step a little further, so that the light goes out a long way without ever being looked at
// widely.
const auraFragment = /* glsl */ `
uniform highp sampler2D tAura;
uniform highp sampler2D tGas;
${box}
void main() {
  vec2 c = gl_FragCoord.xy;
  float burst = floor(c.x / SMALL.x);
  vec2 q = vec2(c.x - burst * SMALL.x, c.y);
  float wide = 0.25 * (auraAt(tAura, q + vec2(1.5, 0.5), burst).r + auraAt(tAura, q + vec2(-0.5, 1.5), burst).r + auraAt(tAura, q + vec2(-1.5, -0.5), burst).r + auraAt(tAura, q + vec2(0.5, -1.5), burst).r);
  vec4 near = 0.25 * (auraAt(tAura, q + vec2(0.5, 0.5), burst) + auraAt(tAura, q + vec2(-0.5, 0.5), burst) + auraAt(tAura, q + vec2(-0.5, -0.5), burst) + auraAt(tAura, q + vec2(0.5, -0.5), burst));
  vec2 p = q * ${one(AURA)};
  vec4 gas = 0.25 * (smoothAt(tGas, p + vec2(1.0, 1.0), burst) + smoothAt(tGas, p + vec2(-1.0, 1.0), burst) + smoothAt(tGas, p + vec2(-1.0, -1.0), burst) + smoothAt(tGas, p + vec2(1.0, -1.0), burst));
  float shines = gas.b * (1.0 - 0.8 * gas.a / max(gas.b, 0.05)) * smoothstep(0.7, 1.2, gas.g);
  gl_FragColor = vec4(mix(shines, wide, 0.9), mix(gas.b, near.g, 0.7), 0.0, 0.0);
}
`;

// The going of the gas at large: how much gas there is times how fast it goes (r, g), and how much gas (b),
// both spread wide, so that the one over the other is the going of the whole body of gas about a place, with
// the rushing up its middle and the rolling at its rim smoothed away. It is what the heads ride on. (What is
// seen of a fireball is its skin, which goes up with the ball and slowly over its crown and down its sides. A
// cut through the middle of it shows the inside, where the gas goes many times faster and is drawn out long:
// heads carried by that would be drawn out to streaks in a moment.)
const driftFragment = /* glsl */ `
uniform highp sampler2D tDrift;
uniform highp sampler2D tGas;
uniform highp sampler2D tAir;
${box}
void main() {
  vec2 c = gl_FragCoord.xy;
  float burst = floor(c.x / SMALL.x);
  vec2 q = vec2(c.x - burst * SMALL.x, c.y);
  vec4 wide = 0.25 * (auraAt(tDrift, q + vec2(1.5, 0.5), burst) + auraAt(tDrift, q + vec2(-0.5, 1.5), burst) + auraAt(tDrift, q + vec2(-1.5, -0.5), burst) + auraAt(tDrift, q + vec2(0.5, -1.5), burst));
  vec2 p = q * ${one(AURA)};
  float gas = 0.25 * (smoothAt(tGas, p + vec2(1.0, 1.0), burst).b + smoothAt(tGas, p + vec2(-1.0, 1.0), burst).b + smoothAt(tGas, p + vec2(-1.0, -1.0), burst).b + smoothAt(tGas, p + vec2(1.0, -1.0), burst).b);
  vec2 going = 0.5 * (goingAt(tAir, p + vec2(1.0, 1.0), burst) + goingAt(tAir, p - vec2(1.0, 1.0), burst)) / PER;
  gl_FragColor = vec4(mix(vec3(gas * going, gas), wide.rgb, WIDENS), 0.0);
}
`;

// The fuel, spread likewise (r), and the soot (g), on a small sheet of their own.
const fuelFragment = /* glsl */ `
uniform highp sampler2D tFuel;
uniform highp sampler2D tGas;
${box}
void main() {
  vec2 c = gl_FragCoord.xy;
  float burst = floor(c.x / SMALL.x);
  vec2 q = vec2(c.x - burst * SMALL.x, c.y);
  vec4 near = 0.25 * (auraAt(tFuel, q + vec2(0.5, 0.5), burst) + auraAt(tFuel, q + vec2(-0.5, 0.5), burst) + auraAt(tFuel, q + vec2(-0.5, -0.5), burst) + auraAt(tFuel, q + vec2(0.5, -0.5), burst));
  vec2 p = q * ${one(AURA)};
  vec4 gas = 0.25 * (smoothAt(tGas, p + vec2(1.0, 1.0), burst) + smoothAt(tGas, p + vec2(-1.0, 1.0), burst) + smoothAt(tGas, p + vec2(-1.0, -1.0), burst) + smoothAt(tGas, p + vec2(1.0, -1.0), burst));
  gl_FragColor = vec4(mix(gas.ra, near.rg, 0.7), 0.0, 0.0);
}
`;

// The gas in the bulk: how much of it there is, counted by how hot it is (r), that times how hot it is again
// (g), how sooty (b), and whether there is any (a), all spread wide. (The one over the other is how hot the hot
// gas about a place is: cold smoke beside it does not bring the answer down.) It is for seeing the fire from
// outside. The sheet is a cut
// through the middle of the fire, and shows the gaps between its rolls, and the hollow under its cap where the
// air is drawn in; what is seen of a fire is its near side, which covers those. So wherever there is gas on
// every side of a place, the place is taken as covered by gas, as hot as the gas about it is.
const bulkFragment = /* glsl */ `
uniform highp sampler2D tBulk;
uniform highp sampler2D tAura;
uniform highp sampler2D tGas;
${box}
void main() {
  vec2 c = gl_FragCoord.xy;
  float burst = floor(c.x / SMALL.x);
  vec2 q = vec2(c.x - burst * SMALL.x, c.y);
  vec4 wide = 0.25 * (auraAt(tBulk, q + vec2(1.5, 0.5), burst) + auraAt(tBulk, q + vec2(-0.5, 1.5), burst) + auraAt(tBulk, q + vec2(-1.5, -0.5), burst) + auraAt(tBulk, q + vec2(0.5, -1.5), burst));
  vec2 p = q * ${one(AURA)};
  vec4 gas = 0.25 * (smoothAt(tGas, p + vec2(1.0, 1.0), burst) + smoothAt(tGas, p + vec2(-1.0, 1.0), burst) + smoothAt(tGas, p + vec2(-1.0, -1.0), burst) + smoothAt(tGas, p + vec2(1.0, -1.0), burst));
  gl_FragColor = mix(vec4(gas.b * gas.g, gas.b * gas.g * gas.g, gas.a, smoothstep(0.03, 0.2, auraAt(tAura, q, burst).g)), wide, BULKS);
}
`;

// How high each burst's gas has got (r), and where the middle of its upper part is (g): in the fire's own sizes
// from the burner, one dot a burst. The whole of the burst's body is added up, every bit of it counted by its
// height, the higher the more by far: so the answer is a height in the upper part of the plume, well above its
// middle and a little under its very top.
const topsFragment = /* glsl */ `
uniform highp sampler2D tAura;
${box}
void main() {
  float burst = floor(gl_FragCoord.x);
  vec3 sum = vec3(0.0);
  for (int j = 0; j < ${UP / AURA / 2}; j++) {
    for (int i = 0; i < ${ACROSS / AURA / 2}; i++) {
      // (read between four cells, which gives the four together)
      vec2 q = 2.0 * vec2(float(i), float(j)) + 1.0;
      float body = auraAt(tAura, q, burst).g;
      float counts = body * exp(TOP_SHARP * q.y / SMALL.y);
      sum += vec3(body, counts, counts * q.x / SMALL.x);
    }
  }
  gl_FragColor = vec4(CORNER.y + (BOX.y / PER) * log(max(sum.g, 1e-6) / max(sum.r, 1e-6)) / TOP_SHARP, CORNER.x + sheetAside(burst) + (BOX.x / PER) * sum.b / max(sum.g, 1e-6), 0.0, 0.0);
}
`;
// And that kept, for each picture kept: how high the burst's gas had got by then, and where the middle of its
// upper part was (in the fire's own sizes from the burner).
const crestFragment = /* glsl */ `
uniform highp sampler2D tTops;
void main() {
  gl_FragColor = texelFetch(tTops, ivec2(int(gl_FragCoord.y), 0), 0);
}
`;

// A picture of one burst as it stands: how hot (r), and how much gas (g).
const keepFragment = /* glsl */ `
uniform highp sampler2D tGas;
uniform float uBurst;
${box}
void main() {
  vec2 p = gl_FragCoord.xy / ${one(KEPT)};
  vec4 gas = 0.25 * (smoothAt(tGas, p + vec2(0.33, 0.33), uBurst) + smoothAt(tGas, p + vec2(-0.33, 0.33), uBurst) + smoothAt(tGas, p + vec2(-0.33, -0.33), uBurst) + smoothAt(tGas, p + vec2(0.33, -0.33), uBurst));
  gl_FragColor = vec4(gas.g / ${one(HOTTEST)}, gas.b, 0.0, 0.0);
}
`;
// Beside it, at a quarter the size: which way the air is going there and how fast (r, g), and which way the gas
// at large is (b, a), which is what the heads go along with.
const flowFragment = /* glsl */ `
uniform highp sampler2D tAir;
uniform highp sampler2D tDrift;
uniform float uBurst;
${box}
void main() {
  vec2 p = gl_FragCoord.xy * ${one(AURA)};
  vec2 going = 0.25 * (goingAt(tAir, p + vec2(1.0, 1.0), uBurst) + goingAt(tAir, p + vec2(-1.0, 1.0), uBurst) + goingAt(tAir, p + vec2(-1.0, -1.0), uBurst) + goingAt(tAir, p + vec2(1.0, -1.0), uBurst));
  gl_FragColor = 0.5 + 0.5 * vec4(going / PER, driftAt(tDrift, tAir, gl_FragCoord.xy, uBurst)) / ${one(FASTEST)};
}
`;
// And at a quarter the size: the light in the air about it (r), how far a place is within the bulk of the gas
// (g: a half at its edge), how hot the gas in the bulk is (b), and how sooty the gas about the place (a).
const aboutFragment = /* glsl */ `
uniform highp sampler2D tAura;
uniform highp sampler2D tBulk;
uniform highp sampler2D tFuel;
uniform float uBurst;
${box}
void main() {
  vec4 aura = texelFetch(tAura, ivec2(gl_FragCoord.x + uBurst * SMALL.x, gl_FragCoord.y), 0);
  vec4 bulk = texelFetch(tBulk, ivec2(gl_FragCoord.x + uBurst * SMALL.x, gl_FragCoord.y), 0);
  float soot = texelFetch(tFuel, ivec2(gl_FragCoord.x + uBurst * SMALL.x, gl_FragCoord.y), 0).g / max(aura.g, 0.02);
  gl_FragColor = vec4(sqrt(clamp(aura.r, 0.0, 1.0)), bulk.a, clamp(bulk.g / max(bulk.r, 0.004) / ${one(HOTTEST)}, 0.0, 1.0), clamp(soot, 0.0, 1.0));
}
`;
// And the fire's form, for seeing it as a round body and not as a cut-out. Twice over the pictures are
// spread: how much of the place round about is gas (r), and how much light the gas round about is giving (g).
// Spread wide, the first says how deep within the whole body of the fire a place lies, and so how thick the
// fire is there to look through; and its slope says which way the body's skin faces. The second is where the
// fire's light is gathered: its heart. (They are spread afresh for each picture kept, and not carried from step
// to step: carried, a thing spread so wide trails behind a plume that is climbing.)
const formFromFragment = /* glsl */ `
uniform highp sampler2D tAura;
uniform highp sampler2D tBulk;
${box}
void main() {
  gl_FragColor = vec4(texelFetch(tBulk, ivec2(gl_FragCoord.xy), 0).a, texelFetch(tAura, ivec2(gl_FragCoord.xy), 0).r, 0.0, 0.0);
}
`;
const formSpreadFragment = /* glsl */ `
uniform highp sampler2D tForm;
uniform float uReach;
${box}
void main() {
  vec2 c = gl_FragCoord.xy;
  float burst = floor(c.x / SMALL.x);
  vec2 q = vec2(c.x - burst * SMALL.x, c.y);
  gl_FragColor = 0.25 * (auraAt(tForm, q + uReach * vec2(2.5, 1.0), burst) + auraAt(tForm, q + uReach * vec2(-1.0, 2.5), burst) + auraAt(tForm, q + uReach * vec2(-2.5, -1.0), burst) + auraAt(tForm, q + uReach * vec2(1.0, -2.5), burst));
}
`;
// What is kept of it: how deep within the body (r), which way the skin faces there (g, b: the slope of the
// first, across and up, a half being level), and the light gathered about the place (a).
const formFragment = /* glsl */ `
uniform highp sampler2D tForm;
uniform float uBurst;
uniform float uReach;
${box}
void main() {
  vec2 q = gl_FragCoord.xy;
  vec4 here = auraAt(tForm, q, uBurst);
  vec2 slope = 0.5 * vec2(auraAt(tForm, q + vec2(1.0, 0.0), uBurst).r - auraAt(tForm, q - vec2(1.0, 0.0), uBurst).r, auraAt(tForm, q + vec2(0.0, 1.0), uBurst).r - auraAt(tForm, q - vec2(0.0, 1.0), uBurst).r);
  gl_FragColor = vec4(here.r, 0.5 + 1.2 * slope * ${one(FORM_WIDE)} * uReach, sqrt(clamp(here.g, 0.0, 1.0)));
}
`;
// And the marks, as they stand.
const tracesFragment = /* glsl */ `
uniform highp sampler2D tMarks;
uniform float uBurst;
${box}
void main() {
  gl_FragColor = texelFetch(tMarks, ivec2(gl_FragCoord.x + uBurst * SMALL.x, gl_FragCoord.y), 0);
}
`;

// What the simulation's own numbers are. (All of them were found by trying, against photographs.)
const numbers = /* glsl */ `
#define FLAME ${one(FLAME)}
// how hard its heat lifts the gas; how hard the burner throws it up, in the fire's own sizes a second
#define LIFTS 0.32
#define JET 5.2
// how strongly the air's turning is kept up; and how hard the hot gas is stirred
#define CURLS 5.0
#define STIRS 0.35
// how quickly burning gas comes to the heat of its burning; how quickly hot gas cools; how much cooler it burns by the end
#define CATCH_HEATS 15.0
#define COOLS 1.15
#define AGES 0.24
// how fast the fuel goes, of itself and where a head has caught: a share of the richest gas a second
#define FUEL_GOES 0.02
#define FUEL_CAUGHT 0.08
// how much the gas swells where it catches, a second; and how fast soot comes where it comes
#define SWELLS 0.75
#define SOOTS 0.5
// how widely the going of the gas is smoothed, for the heads to ride on
#define WIDENS 0.97
// and how widely the gas is, for covering the gaps a cut through it shows
#define BULKS 0.9
// when the burning out has come up the stem to the ball, and when the last of the ball has gone: seconds
#define STEM_GONE 3.75
#define GONE 4.615
// how fast the burning out closes on the last of the fire, in the fire's own sizes a second; and how much faster
// than that it comes up the stem
#define CLOSES 2.6
#define STEM_CLOSES 5.0
// how sharply the upper part of a plume is told from the rest of it, in finding its height
#define TOP_SHARP 30.0
`;

// How a fire is drawn from the pictures.
const thrown = /* glsl */ `
uniform highp sampler2DArray tSheet;
uniform highp sampler2DArray tSheetFlow;
uniform highp sampler2DArray tSheetAbout;
uniform highp sampler2DArray tSheetMarks;
uniform highp sampler2DArray tSheetForm;
uniform highp sampler2D tSheetCrest;
const float SHEET_FRAMES = ${one(FRAMES)};
// (which way the city's wind blows, over the ground: east, and north)
const vec2 SHEET_WIND = vec2(0.908, -0.419);
const vec2 SHEET_CORNER = vec2(${one(LEFT)}, ${one(FOOT)});
const vec2 SHEET_SPAN = vec2(${one(ACROSS / PER)}, ${one(UP / PER)});
${knots}
${heads}
// When a picture was taken, in seconds of the burst's life. (The early ones are closer together: the gas
// is going fastest then.)
float sheetTime(float n) { return ${one(LASTS)} * pow(n / (SHEET_FRAMES - 1.0), ${one(EARLY)}); }
// How far through the burst's own time a fire is, that is so far through its life (0..1): see RUSH.
float sheetAge(float through) {
  float t = clamp(through, 0.0, 1.0);
  return t * ${one(1 + RUSH)} / (1.0 + ${one(RUSH)} * t);
}

// Heat to light. Soot glows by how hot it is, and steeply: twice as bright for every seventh part of the way
// from cold to hottest. So the crease between two heads of the fire is a deal darker and redder than their
// crowns, and what has stopped burning is soon dark. (And as film takes it, what is brightest is palest: but
// no paler than a peach cream, as the fireballs of the film are, with tan in their creases.)
vec3 sheetGlow(float heat) {
  float raw = 0.6 * exp2((heat - 1.0) * 7.0) * smoothstep(0.4, 0.8, heat);
  float bright = 0.85 * (1.0 - exp(-raw / 0.85));
  float pale = 1.0 - exp(-2.2 * bright);
  return bright * vec3(1.0, mix(0.4, 0.6, pale), mix(0.13, 0.33, pale));
}

// One picture at one place, as the light it sends and how much it hides. (kept: how hot the gas in the sheet
// is there, and how much of it there is. about: the fire's light in the air, how far within the bulk of the gas
// the place is, and how hot that gas is. heads: how high the heads stand there, how much cooler the creases
// between them make it, whether the skin there faces the eye and the sky or is turned from them, and how much
// of the fire is to be seen at this place at all. black: how far the place is given over to soot. round_: how
// much hotter or cooler the place is for where it lies on the whole body of the fire, and hottest: the hottest
// it may be taken as being: see thrown.)
//
// The sheet is a cut through the middle of the fire, and what is seen of a fire is its near side. So where the
// cut shows a gap between two rolls, with gas all round it, the gap is taken as covered by the gas this side
// of it, as hot as the gas at large about it is: but a little cooler, for it lies deeper than the rolls either
// side of it and they stand over it. (That is what gives the fire its great hollows, which the gas itself made.)
vec4 sheetSeen(vec2 kept, vec4 about, vec4 heads, float black, float cooler, float round_, float hottest) {
  float heat = kept.r * ${one(HOTTEST)}, gas = kept.g;
  float glow = about.r * about.r, body = about.g;
  // (And at its edge the heads stand out from it: it ends in round heads, not in a smooth line.)
  float fill = smoothstep(0.5, 0.62, body + 0.5 * (heads.x - 0.42));
  float within = smoothstep(0.1, 0.5, gas);
  float skin = mix(about.b * ${one(HOTTEST)}, heat, within);
  float hides = smoothstep(0.2, 0.45, gas + fill) * heads.w;
  // (No hotter than so hot, however deep in the fire's heart: hotter, and crown and crease alike would come out
  // of the ramp at its brightest, and the heart be one blank white with no heads in it.)
  skin *= round_;
  skin /= pow(1.0 + pow(skin / hottest, 8.0), 0.125);
  // (cooler in the creases and in the hollows between the rolls; at its rim, where it is thin and the air has
  // got at it; and on the side of a head that is turned away)
  float burning = skin * heads.y - 0.15 * (1.0 - within) * smoothstep(0.5, 0.75, body) + 0.12 * heads.z - cooler - 0.04 * (1.0 - smoothstep(0.15, 0.8, gas + fill));
  vec3 own = sheetGlow(burning) * (1.0 - 0.92 * black);
  // (and what is not burning is lit by what is: the smoke beside the fire and the soot within it, on their
  // crowns and their upper faces, so that a sooty head is a dark head and not a hole)
  vec3 lent = vec3(1.0, 0.6, 0.36) * 0.22 * glow * glow * (0.2 + 0.8 * smoothstep(0.0, 0.45, heads.x)) * (0.55 + 0.45 * heads.z) * (1.0 + 0.3 * black);
  return vec4((own + lent) * hides, hides);
}

vec4 thrown(vec2 at, float seed, float through, float burn) {
  // (how much of the fire one dot of the screen covers, in the fire's own sizes)
  float dot_ = 1.0 / max(vDots, 1.0);
  // Which of the bursts it is. (Only a burst that stood in still air may be turned about to make another.)
  float which = min(floor(hash1(seed * 7.3) * ${one(BURSTS)}), ${one(BURSTS - 1)});
  float hand = sheetWind(which) < 0.01 && hash1(seed * 5.9) < 0.5 ? -1.0 : 1.0;
  // (The wind blows one way in the world, the same that leans the flames that are always there: so how far a
  // fire leans across its card, and which way, goes by the side it is seen from. A burst that stood in a wind
  // leans as it was followed when the wind blows across the card as it did across the sheet, and is drawn over
  // the other way as the wind comes round; and every fire has a little lean of its own besides.)
  float blown = dot(SHEET_WIND, normalize(vec2(-vToward.z, vToward.x) + 1e-5));
  float leans = (0.025 + 0.05 * hash1(seed * 1.3)) * blown + 0.03 * (hash1(seed * 2.9) - 0.5) + 0.45 * sheetWind(which) * (blown - 1.0);
  vec2 p = vec2(hand * (at.x - leans * max(at.y, 0.0)), at.y);
  vec2 uv = (p - SHEET_CORNER - vec2(sheetAside(which), 0.0)) / SHEET_SPAN;
  if (uv.x <= 0.0 || uv.x >= 1.0 || uv.y <= 0.0 || uv.y >= 1.0) return vec4(0.0);
  // (it is gone before its time is up; and nothing of it is drawn at the very edge of the box the gas was
  // followed in)
  float alive = (1.0 - smoothstep(0.965, 0.997, through)) * smoothstep(0.0, 0.045, min(uv.x, 1.0 - uv.x)) * smoothstep(0.0, 0.05, 1.0 - uv.y) * smoothstep(0.0, 0.03, uv.y);
  float age = sheetAge(through);
  float n = (SHEET_FRAMES - 1.0) * pow(age, 1.0 / ${one(EARLY)});
  float first = min(floor(n), SHEET_FRAMES - 2.0), part = n - first;
  float layer = which * SHEET_FRAMES + first;
  vec2 crest = textureLod(tSheetCrest, vec2((n + 0.5) / SHEET_FRAMES, (which + 0.5) / ${one(BURSTS)}), 0.0).xy;
  // (seen small, the pictures are read coarsely, so that they do not glitter)
  float coarse = clamp(log2(dot_ * ${one(PER * KEPT)}), 0.0, 5.0);
  float coarser = max(coarse - 1.6, 0.0);
  // The fire's form: how deep within the whole body of it this place lies, which way the body's skin faces
  // here, and the light gathered about the place. That last is its light in the air round it, while it burns:
  // it is brightest about the fire's heart and not along its outline, and it dies as the fire cools.
  vec4 form = mix(textureLod(tSheetForm, vec3(uv, layer), 0.0), textureLod(tSheetForm, vec3(uv, layer + 1.0), 0.0), part);
  // (nowhere near it: nothing to draw)
  if (form.r + form.a < 0.006) return vec4(0.0);
  // (and none of that light reaches the edge of the box: it falls away well short of the sides and the top,
  // and is not cut off short by the foot)
  float lit = (1.0 - smoothstep(0.965, 0.997, through)) * smoothstep(0.0, 0.24, min(uv.x, 1.0 - uv.x)) * smoothstep(0.0, 0.2, 1.0 - uv.y) * smoothstep(0.0, 0.08, uv.y);
  vec3 air = vec3(1.0, 0.46, 0.17) * 0.25 * form.a * form.a * lit;
  vec4 about = mix(textureLod(tSheetAbout, vec3(uv, layer), coarser), textureLod(tSheetAbout, vec3(uv, layer + 1.0), coarser), part);
  if (about.r + about.g < 0.004) return vec4(air, 0.0);
  // The fire as a round body, and not a cut-out. Where its skin faces the eye it is hottest, and toward its
  // limb, where the skin turns away, it is cooler; its heart, where it is thick to look through, is hotter
  // still, and so is the middle of each great lump of it; and its upper faces are hotter than those that face
  // down. (All as heat, so that it goes through the one ramp with everything else: a little cooler is a deal
  // darker and redder.)
  vec2 faces = (form.gb - 0.5) / 0.6;
  float limb = smoothstep(0.05, 0.42, length(faces));
  float round_ = 1.1 + 0.4 * (0.45 - limb) + 0.15 * (smoothstep(0.3, 0.9, form.r) - 0.5) + 0.12 * (smoothstep(0.5, 1.0, about.g) - 0.6) - 0.2 * faces.y;
  // (how much cooler than the common run this one fire burns)
  float cooler = 0.1 * (hash1(seed * 9.1) - 0.5);
  // (and a fire is hottest when it is first thrown up: its heart is paler then than it will be again)
  float fresh = 1.0 - smoothstep(0.08, 0.4, through);
  round_ += 0.1 * fresh;
  float hottest = 1.32 + 0.08 * fresh;
  // (While it is on the burner it comes to a point there, no wider than the burner is, and nothing of it hangs
  // below the burner it came out of: it does not sit on the stack like a lid.)
  float shown = alive * smoothstep(-0.03, 0.03, p.y) * (1.0 - (1.0 - smoothstep(0.0, 0.3, p.y)) * smoothstep(0.03, 0.07, abs(p.x) - 0.3 * max(p.y, 0.0)));
  // (A thin thing has no heads to speak of: the stem, and the first tongue of flame, are smoother than the ball.)
  float bulk = smoothstep(0.1, 0.5, form.r);

  // The heads. The marks of the two pictures say where the gas now here was when each lot of heads began; a
  // lot that began between the two pictures is known only to the later of them. (turns: which lot the first is
  // and how far through its time, and the same for the second. keeps: how much of each lot's marks to take from
  // the later picture.)
  vec4 turns = sheetTurns(sheetClock(${one(LASTS)} * age));
  vec2 taken = vec2(sheetClock(sheetTime(first)), sheetClock(sheetTime(first + 1.0)));
  vec2 lotA = floor(taken), lotB = floor(taken + 0.5);
  vec2 keeps = vec2(lotA.x != turns.x ? 1.0 : lotA.y != turns.x ? 0.0 : part, lotB.x != turns.z ? 1.0 : lotB.y != turns.z ? 0.0 : part);
  vec2 wasA, wasB, moved = vec2(0.0);
  mat2 grewA = mat2(1.0), grewB = mat2(1.0);
  mat3 roundA = mat3(1.0), roundB = mat3(1.0);
  if (uFlier > 0.5) {
    // Each of the two pictures is carried along the gas's own going to the moment between them, and only then
    // are they mixed: so the edge of the gas is in one place, and is not seen twice over, fading from where it
    // was to where it will be. And their marks likewise, along the going of the gas at large.
    vec4 flow = (mix(textureLod(tSheetFlow, vec3(uv, layer), coarser), textureLod(tSheetFlow, vec3(uv, layer + 1.0), coarser), part) * 2.0 - 1.0) * ${one(FASTEST)};
    float gap = sheetTime(first + 1.0) - sheetTime(first);
    moved = flow.xy * gap / SHEET_SPAN;
    vec2 drifted = flow.zw * gap;
    vec3 before = vec3(uv - part * drifted / SHEET_SPAN, layer), after = vec3(uv + (1.0 - part) * drifted / SHEET_SPAN, layer + 1.0);
    vec4 early = textureLod(tSheetMarks, before, 0.0), late = textureLod(tSheetMarks, after, 0.0);
    wasA = mix(p - part * drifted + early.xy, p + (1.0 - part) * drifted + late.xy, keeps.x);
    wasB = mix(p - part * drifted + early.zw, p + (1.0 - part) * drifted + late.zw, keeps.y);
    // (and how the marks change from here to the next place over, and the next place up: for keeping the heads round)
    vec3 over = vec3(${one(AURA / ACROSS)}, 0.0, 0.0), higher = vec3(0.0, ${one(AURA / UP)}, 0.0);
    vec4 across = mix(textureLod(tSheetMarks, before + over, 0.0) - early, textureLod(tSheetMarks, after + over, 0.0) - late, keeps.xxyy) * ${one(PER / AURA)};
    vec4 up = mix(textureLod(tSheetMarks, before + higher, 0.0) - early, textureLod(tSheetMarks, after + higher, 0.0) - late, keeps.xxyy) * ${one(PER / AURA)};
    grewA = mat2(1.0 + across.x, across.y, up.x, 1.0 + up.y);
    grewB = mat2(1.0 + across.z, across.w, up.z, 1.0 + up.w);
    roundA = sheetRound(grewA);
    roundB = sheetRound(grewB);
  } else {
    // (small, in the picture round the eye: the marks as they were kept, and the heads left as the gas has drawn them)
    vec4 early = textureLod(tSheetMarks, vec3(uv, layer), 0.0), late = textureLod(tSheetMarks, vec3(uv, layer + 1.0), 0.0);
    wasA = p + mix(early.xy, late.xy, keeps.x);
    wasB = p + mix(early.zw, late.zw, keeps.y);
  }
  // Great ones, lesser ones on them, and the least on those. (Each size is left out as it comes to be smaller
  // than the dots of the screen. The great and the lesser are the burst's own, the ones its gas swelled by; the
  // two least sizes are each fire's own: the simulation never knew of them.)
  float mine = which * 57.0, own = floor(hash1(seed * 3.7) * 64.0) * 7.0;
  vec4 lots = sheetLots(crest.x, ${one(LASTS)} * age, turns, roundA, roundB);
  // (the heads of a young fire's lots are smaller than the common run, and are left out the sooner)
  dot_ *= max(max(lots.x, lots.y), lots.z * lots.w);
  float greater = 1.0 - smoothstep(0.1, 0.3, dot_ * ${one(GRAINS[0][0])}), lesser = 1.0 - smoothstep(0.1, 0.3, dot_ * ${one(GRAINS[1][0])});
  float least = 1.0 - smoothstep(0.1, 0.3, dot_ * ${one(GRAINS[2][0])}), last = 1.0 - smoothstep(0.1, 0.3, dot_ * ${one(GRAINS[3][0])});
  vec4 none = vec4(0.3, 0.0, 0.0, 0.5);
  vec4 great = none, less = none, small = none, mote = none;
  // (The four sizes are written out, where the heads of each are gone through by turns: gone through by turns
  // as well, the sizes built a little faster on the owner's road and drew a quarter slower. Small, in the picture
  // round the eye, only the great heads are looked for.)
  if (greater > 0.0) great = mix(none, sheetHeads(wasA, wasB, p - crest.yx, lots, turns, grewA, grewB, roundA, roundB, SHEET_GREAT, 0.8, mine), greater);
  if (uFlier > 0.5) {
    if (lesser > 0.0) less = mix(none, sheetHeads(wasA, wasB, p - crest.yx, lots, turns, grewA, grewB, roundA, roundB, SHEET_LESS, 0.74, mine + 300.0), lesser);
    // (In a thin thing, as the stem is, the gas goes by too fast and too unevenly for small heads to be carried
    // in it: carried, they are drawn out aslant, this way and that, and the stem is a plaited rope. So there the
    // two least sizes are those laid out on the card.)
    roundA[2][2] *= bulk;
    roundB[2][2] *= bulk;
    lots.w = max(lots.w, 1.0 - bulk);
    if (least > 0.0) small = mix(none, sheetHeads(wasA, wasB, p - crest.yx, lots, turns, grewA, grewB, roundA, roundB, SHEET_LEAST, 0.68, own + 600.0), least);
    if (last > 0.0) mote = mix(none, sheetHeads(wasA, wasB, p - crest.yx, lots, turns, grewA, grewB, roundA, roundB, SHEET_MOTE, 0.62, own + 900.0), last);
  }
  // (x: how high the heads of all sizes stand; y: how much cooler the creases make it; z: which way the skin
  // faces; w: how much of the fire is to be seen here at all)
  vec4 heads;
  vec2 early, late;
  if (uFlier > 0.5) {
    // (A crease between two heads does not run smooth: the lesser heads that stand along it notch it. So each
    // size's creases are found with the next sizes down counted in, and a head of the fire is a heap of lesser
    // heads and not a ball.)
    vec4 deep = vec4(great.x + 0.3 * (less.x - 0.3) + 0.12 * (small.x - 0.3), less.x + 0.3 * (small.x - 0.3) + 0.12 * (mote.x - 0.3), small.x + 0.3 * (mote.x - 0.3), mote.x);
    deep = pow(clamp(1.0 - deep / 0.62, 0.0, 1.0), vec4(1.2));
    heads.x = 0.5 * great.x + 0.27 * less.x + 0.15 * small.x + 0.08 * mote.x;
    heads.y = (1.0 - 0.32 * bulk * mix(0.6, deep.x, greater)) * (1.0 - 0.075 * mix(0.6, 1.0, bulk) * mix(0.6, deep.y, lesser)) * (1.0 - 0.08 * mix(0.6, deep.z, least)) * (1.0 - 0.04 * mix(0.6, deep.w, last));
    heads.z = clamp(-0.5 * (0.5 * great.z / ${one(GRAINS[0][0])} + 0.3 * less.z / ${one(GRAINS[1][0])} + 0.14 * small.z / ${one(GRAINS[2][0])} + 0.06 * mote.z / ${one(GRAINS[3][0])}), -1.0, 1.0);
    // (And the side of a great head or a lesser one that is turned toward the middle of the fire is turned
    // toward the eye, and the side turned toward the fire's limb is turned away and is the darker: so each
    // stands before the one beyond it.)
    heads.z += clamp(dot(0.65 * great.yz / ${one(GRAINS[0][0])} + 0.35 * less.yz / ${one(GRAINS[1][0])}, -faces / 0.4), -1.0, 1.0);
    // (but little is made of either in a thin thing, where the greater heads are drawn out along it: lit by
    // their sides, they would show as the strands of a rope)
    heads.z *= mix(0.3, 1.0, bulk);
    // (the pictures are never read at their very finest: an edge a cell wide, drawn large, shows the cells)
    float soft = max(coarse, 0.34);
    early = textureLod(tSheet, vec3(uv - part * moved, layer), soft).rg;
    late = textureLod(tSheet, vec3(uv + (1.0 - part) * moved, layer + 1.0), soft).rg;
  } else {
    // (small, in the picture round the eye: only the great heads, which are all that could be told there)
    heads.x = 0.5 * great.x + 0.15;
    // (What is seen there has been through a mirror and a lens, which draw the heads out long: so the creases
    // are cut shallow and the lit side of each head made little of, that it may be a fire of lumps and not of
    // scales; and the whole burns a little cooler, that it may not all come out one white.)
    heads.y = 1.0 - 0.2 * bulk * mix(0.6, pow(clamp(1.0 - great.x / 0.62, 0.0, 1.0), 1.2), greater);
    heads.z = 0.5 * clamp(dot(great.yz / ${one(GRAINS[0][0])}, -faces / 0.4), -1.0, 1.0);
    cooler += 0.03;
    early = textureLod(tSheet, vec3(uv, layer), coarse).rg;
    late = textureLod(tSheet, vec3(uv, layer + 1.0), coarse).rg;
  }
  heads.w = shown;
  // Soot. It lies in the creases first, between the heads, and as there comes to be more of it it climbs
  // them and takes them whole, some sooner than others: so that a patch of soot is black between burning heads
  // at its edge and black heads within, and has no outline of its own but theirs. And it lies within the fire,
  // not along its outline, where against the night it would read as a bite out of the ball. (Where the patches
  // come differs from one fire to the next, though they be of the one burst.)
  float sooty = about.a * (0.5 + pn(p * 0.9 + seed * vec2(3.1, 1.7)));
  float black = smoothstep(0.27, 0.43, 2.4 * sooty + 1.1 * (0.3 - heads.x) + 0.22 * (0.5 - great.w)) * mix(0.3, 1.0, smoothstep(0.55, 0.85, about.g));
  // (each picture is made into light before the two are mixed: half way between a hot place and a cold one is
  // not a warm one, by a long way)
  vec4 seen = mix(sheetSeen(early, about, heads, black, cooler, round_, hottest), sheetSeen(late, about, heads, black, cooler, round_, hottest), part);
  // (This fire says for itself how its smoke is lit: its soot is black, but for what light the fire lends it.)
  return vec4(seen.rgb + air * (1.0 - seen.a), seen.a);
}
`;

/** One sheet the size of the pass's target, drawn with whatever is handed to it. */
class Bench {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly sheet: THREE.Mesh<THREE.PlaneGeometry, THREE.Material>;
  constructor() {
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial());
    this.sheet.frustumCulled = false;
    this.scene.add(this.sheet);
  }
  draw(renderer: THREE.WebGLRenderer, with_: THREE.Material, on: THREE.WebGLRenderTarget, layer = 0): void {
    this.sheet.material = with_;
    renderer.setRenderTarget(on, layer);
    renderer.render(this.scene, this.camera);
  }
  dispose(): void {
    this.sheet.geometry.dispose();
  }
}

const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({
    vertexShader: fullVertex,
    fragmentShader: numbers + fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
  });

/** What a bake has made so far: so that whatever becomes of it, what it no longer needs can be let go. */
interface Made {
  /** The sheets the gas is worked out on, and the passes over them: done with once the pictures are kept. */
  working: THREE.WebGLRenderTarget[];
  passes: THREE.ShaderMaterial[];
  /** The pictures kept, and the crests kept with them: done with only if the bake failed. */
  kept: THREE.WebGLRenderTarget[];
}

export async function makeFlare(renderer: THREE.WebGLRenderer): Promise<FlareKind> {
  // (a card that cannot hold pictures of this size, or cannot draw into ones this fine, is left with the fire as
  // the noise draws it: to throw is to be left so)
  const gl = renderer.getContext() as WebGL2RenderingContext;
  if ((gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) < BURSTS * ACROSS)
    throw new Error('sheets this wide cannot be kept');
  if ((gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS) as number) < BURSTS * FRAMES)
    throw new Error('stacks this deep cannot be kept');
  if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float'))
    throw new Error('fine numbers cannot be drawn');
  const was = renderer.getRenderTarget();
  // (A shader that will not build says so only in the log, and the pictures it was to fill are left empty. It is
  // heard here instead, so that the page can be left with the fire as the noise draws it.)
  const heard = renderer.debug.onShaderError;
  let broken = '';
  renderer.debug.onShaderError = (context, program, _vertex, fragment) => {
    broken ||= `${context.getProgramInfoLog(program) ?? ''} ${context.getShaderInfoLog(fragment) ?? ''}`.trim();
    broken ||= 'a shader would not build';
  };
  const made: Made = { working: [], passes: [], kept: [] };
  const bench = new Bench();
  let whole = false;
  try {
    const flare = await bake(renderer, bench, made, () => {
      if (broken) throw new Error(broken);
    });
    whole = true;
    return flare;
  } finally {
    renderer.setRenderTarget(was);
    renderer.debug.onShaderError = heard;
    for (const target of made.working) target.dispose();
    for (const one_ of made.passes) one_.dispose();
    if (!whole) for (const stack of made.kept) stack.dispose();
    bench.dispose();
  }
}

/**
 * The gas followed through its life, and the pictures of it kept. (sound: throws if a shader has been heard to
 * fail.)
 */
async function bake(renderer: THREE.WebGLRenderer, bench: Bench, made: Made, sound: () => void): Promise<FlareKind> {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const was = renderer.getRenderTarget();
  const working = (
    across: number,
    up: number,
    format: THREE.PixelFormat = THREE.RGBAFormat,
  ): THREE.WebGLRenderTarget => {
    const sheet = new THREE.WebGLRenderTarget(across, up, {
      type: THREE.HalfFloatType,
      format,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      generateMipmaps: false,
    });
    made.working.push(sheet);
    return sheet;
  };
  const does = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial => {
    const one_ = pass(fragmentShader, uniforms);
    made.passes.push(one_);
    return one_;
  };
  const wide = BURSTS * ACROSS;
  const air = [working(wide, UP), working(wide, UP)];
  const gas = [working(wide, UP), working(wide, UP)];
  const press = [working(wide, UP, THREE.RGFormat), working(wide, UP, THREE.RGFormat)];
  const aura = [working(wide / AURA, UP / AURA), working(wide / AURA, UP / AURA)];
  const fuel = [working(wide / AURA, UP / AURA), working(wide / AURA, UP / AURA)];
  const marks = [working(wide / AURA, UP / AURA), working(wide / AURA, UP / AURA)];
  const drift = [working(wide / AURA, UP / AURA), working(wide / AURA, UP / AURA)];
  const bulk = [working(wide / AURA, UP / AURA), working(wide / AURA, UP / AURA)];
  const form = [working(wide / AURA, UP / AURA), working(wide / AURA, UP / AURA)];
  const how = working(wide / 2, UP / 2);
  const tops = working(BURSTS, 1);
  // (and how high each burst had got at each picture kept, and where its crest was: a dot to each)
  const crests = new THREE.WebGLRenderTarget(FRAMES, BURSTS, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    generateMipmaps: false,
  });
  crests.scissorTest = true;
  made.kept.push(crests);
  // the pictures that are kept: a stack of them, a layer to each
  const kept = (
    across: number,
    up: number,
    format: THREE.PixelFormat,
    type: THREE.TextureDataType = THREE.UnsignedByteType,
  ): THREE.WebGLArrayRenderTarget => {
    const stack = new THREE.WebGLArrayRenderTarget(across, up, BURSTS * FRAMES, { depthBuffer: false });
    stack.texture.format = format;
    stack.texture.type = type;
    // (Smaller copies of every picture are made at the end, once, for when a fire is seen small.)
    stack.texture.minFilter = type === THREE.UnsignedByteType ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    stack.texture.magFilter = THREE.LinearFilter;
    stack.texture.generateMipmaps = false;
    made.kept.push(stack);
    return stack;
  };
  const sheets = kept(ACROSS * KEPT, UP * KEPT, THREE.RGFormat);
  const flows = kept(ACROSS / AURA, UP / AURA, THREE.RGBAFormat);
  const abouts = kept(ACROSS / AURA, UP / AURA, THREE.RGBAFormat);
  // (the marks are kept finely in their numbers though coarsely in their places: a head is laid out by them)
  const traces = kept(ACROSS / AURA, UP / AURA, THREE.RGBAFormat, THREE.HalfFloatType);
  // (the form is smooth, and is never read but as it was kept)
  const forms = kept(ACROSS / AURA, UP / AURA, THREE.RGBAFormat);
  forms.texture.minFilter = THREE.LinearFilter;

  const time = { value: 0 };
  const dt = { value: 0 };
  const burst = { value: 0 };
  const shared = { uTime: time, uDt: dt };
  const none = (): THREE.IUniform => ({ value: null });
  const mark = does(marksFragment, {
    ...shared,
    tMarks: none(),
    tDrift: none(),
    tAir: none(),
    uBefore: { value: 0 },
  });
  const catches = does(catchFragment, {
    ...shared,
    tAura: none(),
    tFuel: none(),
    tMarks: none(),
    tTops: { value: tops.texture },
  });
  const move = does(moveFragment, { ...shared, tAir: none(), tGas: none() });
  const burn = does(burnFragment, {
    ...shared,
    tAir: none(),
    tGas: none(),
    tHow: { value: how.texture },
    tTops: { value: tops.texture },
  });
  const gather = does(gatherFragment, { ...shared, tAir: none(), tHow: { value: how.texture }, tPress: none() });
  const settle = does(pressFragment, { ...shared, tPress: none() });
  const yields = does(yieldFragment, { ...shared, tAir: none(), tPress: none() });
  const spread = does(auraFragment, { ...shared, tAura: none(), tGas: none() });
  const drifts = does(driftFragment, { ...shared, tDrift: none(), tGas: none(), tAir: none() });
  const fuels = does(fuelFragment, { ...shared, tFuel: none(), tGas: none() });
  const bulks = does(bulkFragment, { ...shared, tBulk: none(), tAura: none(), tGas: none() });
  const heights = does(topsFragment, { ...shared, tAura: none() });
  const keep = does(keepFragment, { ...shared, uBurst: burst, tGas: none() });
  const flow = does(flowFragment, { ...shared, uBurst: burst, tAir: none(), tDrift: none() });
  const about = does(aboutFragment, { ...shared, uBurst: burst, tAura: none(), tBulk: none(), tFuel: none() });
  const trace = does(tracesFragment, { ...shared, uBurst: burst, tMarks: none() });
  const reach = { value: 1 };
  const formFrom = does(formFromFragment, { ...shared, tAura: none(), tBulk: none() });
  const formSpread = does(formSpreadFragment, { ...shared, uReach: reach, tForm: none() });
  const formKeep = does(formFragment, { ...shared, uBurst: burst, uReach: reach, tForm: none() });
  const crestKeep = does(crestFragment, { ...shared, tTops: { value: tops.texture } });
  // (And a card may say it can draw into such pictures and yet not be able to: each kind is tried before any
  // work is put into it.)
  for (const tried of [air[0], press[0], sheets, flows, traces, forms]) {
    renderer.setRenderTarget(tried, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw new Error('pictures of this kind cannot be drawn into');
  }

  const whenAt = (n: number): number => LASTS * Math.pow(n / (FRAMES - 1), EARLY);
  let before = 0;

  // One step: the marks are carried, the burning reckoned, the air moved and pushed, the gas carried and
  // burned, and the air made to give way.
  const step = (): void => {
    mark.uniforms.uBefore.value = before;
    before = time.value;
    mark.uniforms.tMarks.value = marks[0].texture;
    mark.uniforms.tDrift.value = drift[0].texture;
    mark.uniforms.tAir.value = air[0].texture;
    bench.draw(renderer, mark, marks[1]);
    marks.reverse();
    catches.uniforms.tAura.value = aura[0].texture;
    catches.uniforms.tFuel.value = fuel[0].texture;
    catches.uniforms.tMarks.value = marks[0].texture;
    bench.draw(renderer, catches, how);
    move.uniforms.tAir.value = air[0].texture;
    move.uniforms.tGas.value = gas[0].texture;
    bench.draw(renderer, move, air[1]);
    burn.uniforms.tAir.value = air[0].texture;
    burn.uniforms.tGas.value = gas[0].texture;
    bench.draw(renderer, burn, gas[1]);
    gas.reverse();
    gather.uniforms.tAir.value = air[1].texture;
    gather.uniforms.tPress.value = press[0].texture;
    bench.draw(renderer, gather, press[1]);
    press.reverse();
    for (let i = 0; i < SETTLES; i++) {
      settle.uniforms.tPress.value = press[0].texture;
      bench.draw(renderer, settle, press[1]);
      press.reverse();
    }
    yields.uniforms.tAir.value = air[1].texture;
    yields.uniforms.tPress.value = press[0].texture;
    bench.draw(renderer, yields, air[0]);
    spread.uniforms.tGas.value = gas[0].texture;
    drifts.uniforms.tGas.value = gas[0].texture;
    drifts.uniforms.tAir.value = air[0].texture;
    bulks.uniforms.tGas.value = gas[0].texture;
    for (let i = 0; i < SPREADS; i++) {
      spread.uniforms.tAura.value = aura[0].texture;
      bench.draw(renderer, spread, aura[1]);
      aura.reverse();
      drifts.uniforms.tDrift.value = drift[0].texture;
      bench.draw(renderer, drifts, drift[1]);
      drift.reverse();
      bulks.uniforms.tBulk.value = bulk[0].texture;
      bulks.uniforms.tAura.value = aura[0].texture;
      bench.draw(renderer, bulks, bulk[1]);
      bulk.reverse();
    }
    fuels.uniforms.tFuel.value = fuel[0].texture;
    fuels.uniforms.tGas.value = gas[0].texture;
    bench.draw(renderer, fuels, fuel[1]);
    fuel.reverse();
    heights.uniforms.tAura.value = aura[0].texture;
    bench.draw(renderer, heights, tops);
  };

  const stacks = [sheets, flows, abouts];
  for (let n = 0; n < FRAMES; n++) {
    keep.uniforms.tGas.value = gas[0].texture;
    flow.uniforms.tAir.value = air[0].texture;
    flow.uniforms.tDrift.value = drift[0].texture;
    about.uniforms.tAura.value = aura[0].texture;
    about.uniforms.tBulk.value = bulk[0].texture;
    about.uniforms.tFuel.value = fuel[0].texture;
    trace.uniforms.tMarks.value = marks[0].texture;
    // (the form of each burst as it now stands, spread wide)
    reach.value = reachAt(whenAt(n));
    formFrom.uniforms.tAura.value = aura[0].texture;
    formFrom.uniforms.tBulk.value = bulk[0].texture;
    bench.draw(renderer, formFrom, form[0]);
    for (let i = 0; i < FORM_SPREADS; i++) {
      formSpread.uniforms.tForm.value = form[0].texture;
      bench.draw(renderer, formSpread, form[1]);
      form.reverse();
    }
    formKeep.uniforms.tForm.value = form[0].texture;
    // (only this picture's own column of the crests is drawn into)
    crests.viewport.set(n, 0, 1, BURSTS);
    crests.scissor.set(n, 0, 1, BURSTS);
    bench.draw(renderer, crestKeep, crests);
    for (let b = 0; b < BURSTS; b++) {
      burst.value = b;
      // (the smaller copies of all the pictures are made as the last of them is drawn)
      const last = n === FRAMES - 1 && b === BURSTS - 1;
      for (const stack of stacks) stack.texture.generateMipmaps = last;
      bench.draw(renderer, keep, sheets, b * FRAMES + n);
      bench.draw(renderer, flow, flows, b * FRAMES + n);
      bench.draw(renderer, about, abouts, b * FRAMES + n);
      bench.draw(renderer, trace, traces, b * FRAMES + n);
      bench.draw(renderer, formKeep, forms, b * FRAMES + n);
    }
    if (n === FRAMES - 1) break;
    dt.value = (whenAt(n + 1) - whenAt(n)) / STEPS;
    for (let s = 0; s < STEPS; s++) {
      time.value = whenAt(n) + (s + 1) * dt.value;
      step();
    }
    // (every pass has been drawn with by now: if one of them would not build, there is no use going on)
    if (n < 2) sound();
    // (the page is let breathe every so often, so that its bar can be seen to move)
    if (n % 8 === 7) {
      renderer.setRenderTarget(was);
      await new Promise((go) => setTimeout(go, 0));
    }
  }
  sound();

  return {
    uniforms: {
      tSheet: { value: sheets.texture },
      tSheetFlow: { value: flows.texture },
      tSheetAbout: { value: abouts.texture },
      tSheetMarks: { value: traces.texture },
      tSheetForm: { value: forms.texture },
      tSheetCrest: { value: crests.texture },
    },
    ownSmoke: true,
    glsl: thrown,
  };
}
