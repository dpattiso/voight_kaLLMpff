import { seededRng } from '../sim/rng';
import type { EyeLook, EyeType, Heritage } from './EyeRenderer';

// No two eyes are alike, and not only in the iris. A subject's file says the
// things about their eye that belong to who they are: their skin and age, the
// cut of their lids, what they have painted on. Everything else that makes an
// eye one person's (the colour and thickness of the lashes, the flesh of the
// inner corner, the grain and oil of the skin, the shadows under the eye, the
// cast of the white) is settled here, from the subject's own number: always
// the same for the same subject, different for the next. What the file does
// say is kept; and what is settled here leans the way the file points (the old
// go grey and their whites yellow, the tired are dark under the eye).

/** A look with nothing left out. */
export type FullLook = Required<Omit<EyeLook, 'heritage' | 'sex' | 'glasses'>> &
  Pick<EyeLook, 'heritage' | 'sex' | 'glasses'>;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
/** When a man's eyebrows begin to grow bushy, and when they are as bushy as they get: ages as a look has them (0.5 is about fifty). */
export const BROWS_THICKEN = { from: 0.5, full: 0.9 };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
type Rgb = [number, number, number];
const blend = (a: Rgb, b: Rgb, k: number): Rgb => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

/** Lash colours as they grow, darkest first, and how common each is among the fair-skinned. */
const LASHES: Array<[Rgb, number]> = [
  [[0.022, 0.016, 0.013], 0.34], // black
  [[0.04, 0.026, 0.018], 0.3], // dark brown
  [[0.085, 0.052, 0.03], 0.16], // brown
  [[0.13, 0.055, 0.028], 0.07], // auburn
  [[0.2, 0.14, 0.075], 0.13], // fair
];
const GREY: Rgb = [0.3, 0.29, 0.27];
const BLACK_MASCARA: Rgb = [0.008, 0.006, 0.006];
/** Mascara that is not black: this is a city of neon, and some wear it on their lashes. */
const COLOURED_MASCARA: Rgb[] = [
  // (mascara is dark whatever its colour: these are a cast on near-black, not paint)
  [0.012, 0.05, 0.17], // electric blue
  [0.08, 0.016, 0.12], // violet
  [0.008, 0.1, 0.095], // teal
  [0.12, 0.012, 0.055], // magenta
  [0.12, 0.05, 0.012], // copper
];

/**
 * The cut of an eye runs in families. Each of these says what the eyes of one part of the world
 * tend to: how far a fold of skin from the upper lid comes over the inner corner, how plain the
 * crease above the lid is and how high it stands, how deep the lower lid's curve is; and with what
 * chance the upper lid is a single one, with no crease at all. They are tendencies and wide ones:
 * within any family the eyes differ more than the families do from each other, and every figure
 * here is a range that one subject's eye is drawn from by their own number.
 */
type Range = [number, number];
export interface EyeFamily {
  fold: Range;
  crease: Range;
  creaseHeight: Range;
  lowerCurve: Range;
  /** How many in a hundred of the family have each kind of eye (what is left over is almond). */
  kinds: Partial<Record<EyeType, number>>;
  /** Darker round the eye than the rest of the face, by this much more. */
  shadowed?: number;
  /** The lashes are black or nearly, whatever the skin. */
  darkLashes?: boolean;
  /** The white is a shade warmer and less bright. */
  warmWhite?: boolean;
}
export const EYE_FAMILIES: Record<Heritage, EyeFamily> = {
  'northern-european': {
    kinds: { round: 12, upturned: 9, downturned: 15, hooded: 18, 'deep-set': 16, prominent: 6 },
    fold: [0, 0.08],
    crease: [0.85, 1],
    creaseHeight: [1.0, 1.4],
    lowerCurve: [0.9, 1.05],
  },
  mediterranean: {
    kinds: { round: 14, upturned: 12, downturned: 12, hooded: 12, 'deep-set': 14, prominent: 8 },
    fold: [0, 0.1],
    crease: [0.85, 1],
    creaseHeight: [0.95, 1.3],
    lowerCurve: [0.95, 1.08],
  },
  'middle-eastern': {
    kinds: { round: 16, upturned: 14, downturned: 10, hooded: 10, 'deep-set': 16, prominent: 10 },
    fold: [0, 0.1],
    crease: [0.9, 1],
    creaseHeight: [1.05, 1.4],
    lowerCurve: [0.98, 1.1],
    shadowed: 0.15,
    darkLashes: true,
  },
  'south-asian': {
    kinds: { round: 20, upturned: 12, downturned: 10, hooded: 8, 'deep-set': 12, prominent: 14 },
    fold: [0, 0.15],
    crease: [0.9, 1],
    creaseHeight: [1.05, 1.4],
    lowerCurve: [1.0, 1.1],
    shadowed: 0.25,
    darkLashes: true,
    warmWhite: true,
  },
  'east-asian': {
    kinds: { monolid: 45, upturned: 18, hooded: 12, round: 5, downturned: 5 },
    fold: [0.3, 0.7],
    crease: [0.45, 0.85],
    creaseHeight: [0.55, 0.8],
    lowerCurve: [0.85, 1.0],
    darkLashes: true,
  },
  'southeast-asian': {
    kinds: { monolid: 18, upturned: 16, hooded: 14, round: 12, downturned: 6, prominent: 6 },
    fold: [0.2, 0.6],
    crease: [0.5, 0.95],
    creaseHeight: [0.65, 0.95],
    lowerCurve: [0.92, 1.05],
    darkLashes: true,
  },
  african: {
    kinds: { round: 20, upturned: 14, downturned: 8, hooded: 8, 'deep-set': 8, prominent: 16 },
    fold: [0, 0.25],
    crease: [0.8, 1],
    creaseHeight: [0.9, 1.25],
    lowerCurve: [1.0, 1.12],
    darkLashes: true,
    warmWhite: true,
  },
  'latin-american': {
    kinds: { round: 14, upturned: 14, downturned: 10, hooded: 14, 'deep-set': 10, prominent: 8, monolid: 3 },
    fold: [0, 0.3],
    crease: [0.75, 1],
    creaseHeight: [0.85, 1.2],
    lowerCurve: [0.95, 1.08],
  },
};
/**
 * The measurements of an eye, in millimetres, as they are found on the whole in each part of the
 * world: the iris from side to side (what clinics call the horizontal visible iris diameter, or
 * white to white), and the opening between the lids, its length from corner to corner and its
 * height. From published surveys where there are any (see MEASURES_FROM), and from the nearest
 * there are where there are not: they are averages, and people differ from them by more than the
 * averages differ from each other, which is allowed for when one subject's eye is settled.
 *
 * The eye that is drawn is all in proportion to its iris, so what is taken from these is two
 * ratios: the eye's length to its iris, and its height to its iris.
 */
export interface EyeMeasures {
  iris: number;
  length: number;
  height: number;
}
export const EYE_MEASURES: Record<Heritage, EyeMeasures> = {
  'northern-european': { iris: 11.75, length: 28.6, height: 10.4 },
  mediterranean: { iris: 11.75, length: 29.0, height: 10.5 },
  'middle-eastern': { iris: 11.85, length: 29.4, height: 10.7 },
  'south-asian': { iris: 11.7, length: 30.4, height: 11.4 },
  'east-asian': { iris: 11.55, length: 27.6, height: 9.4 },
  'southeast-asian': { iris: 11.6, length: 28.2, height: 9.8 },
  african: { iris: 11.58, length: 30.4, height: 10.6 },
  'latin-american': { iris: 11.7, length: 29.0, height: 10.3 },
};
/** With no family named: the first of them, which is what the eye was drawn to before any were. */
const NO_MEASURES: EyeMeasures = { iris: 11.7, length: 29.25, height: 10.4 };
/** What the figures above rest on. */
export const MEASURES_FROM = [
  'Iris: white-to-white about 11.6 to 12.1 mm in adults, a little more in men in most surveys (Iran 11.65 to 11.80, Saudi Arabia 11.84 women and 12.12 men), 11.58 in a Black South African sample, smaller in Chinese than in white adults; about 0.013 mm less for each year past forty.',
  'Opening: South Indian adults 31.1 mm long in men and 29.9 in women, 11.3 and 11.6 high; longer in men than women everywhere it has been measured; longer in African American than in white adults; lower in Chinese than in white men; highest between twenty and forty and lower after.',
  'Pupil: about 0.4 mm smaller in the same light for each ten years past twenty.',
  'The ball itself (cornea 7.5 to 7.8 mm in radius on a ball of 12, standing 2.5 to 3 mm proud of it) is one size in everybody, near enough, and is drawn so: see eyeShader.',
];
/** A man's eye beside a woman's: the iris this much wider, the opening this much longer, in millimetres. */
const MANS = { iris: 0.14, length: 1.1 };
/** The drawn eye's own proportions, with every setting at 1: its length is two and a half irises. */
const DRAWN_LENGTH = 2.5;

/** With nothing said of where a subject's people are from: an eye with a plain crease and no fold, varying a little. */
const NO_FAMILY: EyeFamily = {
  kinds: {},
  fold: [0, 0],
  crease: [1, 1],
  creaseHeight: [0.9, 1.15],
  lowerCurve: [0.94, 1.06],
};

/**
 * What each kind of eye does to an eye of its family. The file's own figures for the tilt of the
 * corners, how wide the lids part, how round they are and how hooded, are moved by so much (add);
 * and the cut is held to at least or at most what the kind needs.
 */
interface Kind {
  add?: {
    tilt?: number;
    openness?: number;
    roundness?: number;
    hooded?: number;
    lowerCurve?: number;
    underEye?: number;
  };
  atLeast?: { hooded?: number; fold?: number; creaseHeight?: number; crease?: number };
  atMost?: { hooded?: number; crease?: number; creaseHeight?: number; fold?: number };
}
export const EYE_KINDS: Record<EyeType, Kind> = {
  almond: {},
  // wide open, the lids well rounded, the lower one low
  round: { add: { roundness: 0.5, openness: 0.09, lowerCurve: 0.14 } },
  // the outer corner well above the inner
  upturned: { add: { tilt: 0.1, roundness: -0.1 } },
  // and below it: the lids slope away toward the temple
  downturned: { add: { tilt: -0.24, lowerCurve: 0.06 } },
  // a fold of the brow's skin lies on the lid and all but hides it
  hooded: { add: { openness: -0.05 }, atLeast: { hooded: 0.8 }, atMost: { creaseHeight: 0.9 } },
  // one lid, with no crease, and a fold over the inner corner
  // (and the lid, with no crease to gather it, lies lower on the eye: the opening is narrower, and slants)
  monolid: {
    add: { tilt: 0.06, openness: -0.06 },
    atLeast: { fold: 0.55 },
    atMost: { crease: 0.15, creaseHeight: 0.65 },
  },
  // set back under the brow: the crease high, the lid below it in shadow
  'deep-set': {
    add: { openness: -0.03, underEye: 0.12 },
    atLeast: { creaseHeight: 1.4, crease: 0.9 },
    atMost: { hooded: 0.25, fold: 0.1 },
  },
  // standing forward: wide open, a good deal of lid showing above, white showing below
  prominent: {
    add: { openness: 0.13, roundness: 0.3, lowerCurve: 0.28 },
    atLeast: { creaseHeight: 1.15, crease: 0.85 },
    atMost: { hooded: 0.15 },
  },
};

/** Fill in everything about an eye that the subject's file leaves unsaid. seed: the subject's own number. */
export function individualLook(look: EyeLook, seed: number): FullLook {
  const rng = seededRng(Math.round(seed * 1000) + 7919);
  const spread = (lo: number, hi: number) => mix(lo, hi, rng());
  // how light the skin is, 0 the darkest in the cast .. 1 the lightest
  const fair = clamp((look.skin[0] - 0.27) / 0.43, 0, 1);

  // No two people of one complexion are one colour: a little lighter or darker, a little ruddier or sallower.
  const tone = spread(0.92, 1.08),
    ruddy = spread(-0.035, 0.035);
  const skin: Rgb = [
    clamp(look.skin[0] * tone * (1 + ruddy), 0, 1),
    clamp(look.skin[1] * tone, 0, 1),
    clamp(look.skin[2] * tone * (1 - ruddy), 0, 1),
  ];

  // Lashes: the darker the skin, the surer they are black; and they grey and thin with age.
  let pick = rng() * (0.25 + 0.75 * fair);
  let colour = LASHES[0][0];
  for (const [rgb, share] of LASHES) {
    colour = rgb;
    if ((pick -= share) < 0) break;
  }
  const greying = clamp((look.age - 0.5) * 2, 0, 1) * spread(0.2, 1);
  const lashColor = blend(colour, GREY, 0.75 * greying);

  // The flesh of the inner corner runs from pale pink to a deep red, deeper in a reddened eye.
  const fleshDepth = clamp(spread(0.2, 0.7) + 0.3 * look.bloodshot, 0, 1);

  // The white is faintly blue in the young and yellows with the years.
  const yellowed = clamp(look.age * spread(0.5, 1.1) - 0.15, 0, 1);
  const whiteTone: Rgb = [1, mix(1.0, 0.955, yellowed), mix(1.035, 0.85, yellowed)];

  const settled = {
    skin,
    lashColor,
    lashDensity: clamp(spread(0.75, 1.3) - 0.3 * Math.max(0, look.age - 0.45), 0.55, 1.35),
    lashLength: spread(0.85, 1.2),
    lowerLashes: spread(0.45, 1.25),
    caruncleSize: spread(0.82, 1.2),
    fleshDepth,
    fleshGrain: spread(0.55, 1.45),
    pores: clamp(spread(0.7, 1.25) + 0.35 * look.age, 0.6, 1.6),
    sheen: spread(0.55, 1.45),
    underEye: clamp(spread(0, 0.35) + 0.45 * look.bloodshot + 0.25 * Math.max(0, look.age - 0.4), 0, 1),
    // most people have next to none; some, mostly the fair, a good many
    freckles: rng() < 0.12 + 0.2 * fair ? spread(0.4, 0.95) : spread(0, 0.18),
    whiteTone,
    veinReach: 0.3,
    // those who wear a good deal of mascara sometimes wear it coloured
    mascaraColor:
      look.lashes >= 0.5 && rng() < 0.35
        ? COLOURED_MASCARA[Math.floor(rng() * COLOURED_MASCARA.length)]
        : BLACK_MASCARA,
    // and those who line the upper lid usually run some along the lower one too
    lowerLiner: look.liner > 0.25 ? clamp(look.liner * spread(0.35, 0.85), 0, 1) : 0,
    linerColor: [0.02, 0.018, 0.02] as Rgb,
    // A man's eyebrows thicken as he gets on: from his early fifties they are heavier each year, and an old
    // man's are a thatch. (A woman's do not, as a rule, or are not let.)
    brows:
      look.sex === 'm' ? clamp((look.age - BROWS_THICKEN.from) / (BROWS_THICKEN.full - BROWS_THICKEN.from), 0, 1) : 0,
  };
  // The cut of the lids, from the family the file names. (Drawn last of all, so that an eye keeps
  // everything else it had before the families were told apart.)
  const family = look.heritage ? EYE_FAMILIES[look.heritage] : NO_FAMILY;
  const within = ([lo, hi]: Range) => spread(lo, hi);
  const cut = {
    fold: within(family.fold),
    crease: within(family.crease),
    creaseHeight: within(family.creaseHeight),
    lowerCurve: within(family.lowerCurve),
  };
  // Where the lower lid lies against the iris differs from one eye to the next more than any family
  // settles. In most it touches the iris or covers the foot of it. In some it rides higher and hides
  // more; and in about one in seven it hangs clear, with a sliver of white showing under the iris.
  const lies = rng();
  if (lies < 0.14) cut.lowerCurve += spread(0.45, 0.7);
  else if (lies > 0.8) cut.lowerCurve -= spread(0.06, 0.14);
  // The kind of eye: the file's, or one drawn from the family.
  let type: EyeType = 'almond';
  let drawn = rng() * 100;
  for (const [kind, share] of Object.entries(family.kinds) as Array<[EyeType, number]>) {
    if ((drawn -= share) < 0) {
      type = kind;
      break;
    }
  }
  type = look.type ?? type;
  if (family.shadowed) settled.underEye = clamp(settled.underEye + family.shadowed * spread(0.5, 1.2), 0, 1);
  if (family.darkLashes) settled.lashColor = blend(LASHES[rng() < 0.75 ? 0 : 1][0], GREY, 0.75 * greying);
  if (family.warmWhite) settled.whiteTone = [0.97 * whiteTone[0], 0.95 * whiteTone[1], 0.9 * whiteTone[2]];
  // The measurements: the family's, then the subject's sex and age, then their own.
  const typical = look.heritage ? EYE_MEASURES[look.heritage] : NO_MEASURES;
  const years = 100 * look.age;
  const mans = look.sex === 'm' ? 0.5 : look.sex === 'f' ? -0.5 : 0;
  const iris = typical.iris + mans * MANS.iris - 0.013 * Math.max(0, years - 40) + spread(-0.45, 0.45);
  const length = typical.length + mans * MANS.length + spread(-2.0, 2.0);
  const height = typical.height - 0.018 * Math.max(0, years - 40) + spread(-0.9, 0.9);
  const measured = {
    eyeLength: clamp(length / iris / DRAWN_LENGTH, 0.86, 1.14),
    pupilScale: clamp(1 - 0.0089 * (years - 20), 0.6, 1.02),
  };
  // (as tall for its iris as the family's eyes are, beside the first family's, on top of what the file says of this one)
  const opens = clamp(
    height / iris / (EYE_MEASURES['northern-european'].height / EYE_MEASURES['northern-european'].iris),
    0.84,
    1.16,
  );
  // Under the eye. Dark circles come of sleep lost, and most of all of nights worked; bags and
  // creases come with the years (and a little of the bag with the nights). Make-up hides the colour,
  // and none of the shape: a model's eye has no marks under it, and at fifty has the bags all the same.
  const nights = look.nights ?? 0,
    concealer = look.concealer ?? 0;
  const under = {
    circles: clamp(
      (spread(0, 0.16) + 0.9 * nights * spread(0.75, 1.05) + 0.2 * look.bloodshot) * (1 - 0.92 * concealer),
      0,
      1,
    ),
    bags: clamp(clamp((years - 40) / 30, 0, 1) * spread(0.75, 1.1) + 0.22 * nights, 0, 1),
    creases: clamp(clamp((years - 36) / 32, 0, 1) * spread(0.8, 1.1), 0, 1),
  };
  settled.underEye *= 1 - 0.85 * concealer;
  // (what the file says outright always stands, the skin's small variation apart; and then the kind of eye has its say)
  const whole: FullLook = { nights, concealer, ...settled, ...cut, ...measured, ...under, ...look, skin, type };
  if (look.heritage) whole.openness *= opens;
  const kind = EYE_KINDS[type];
  whole.tilt += kind.add?.tilt ?? 0;
  whole.openness = clamp(whole.openness + (kind.add?.openness ?? 0), 0.78, 1.22);
  whole.roundness = clamp(whole.roundness + (kind.add?.roundness ?? 0), -1, 1);
  whole.hooded = clamp(whole.hooded + (kind.add?.hooded ?? 0), 0, 1);
  whole.lowerCurve = clamp(whole.lowerCurve + (kind.add?.lowerCurve ?? 0), 0.7, 1.8);
  whole.underEye = clamp(whole.underEye + (kind.add?.underEye ?? 0), 0, 1);
  for (const key of ['hooded', 'fold', 'creaseHeight', 'crease'] as const) {
    const least = kind.atLeast?.[key],
      most = kind.atMost?.[key];
    if (least !== undefined) whole[key] = Math.max(whole[key], least);
    if (most !== undefined) whole[key] = Math.min(whole[key], most);
  }
  // (what the file says of the brows is kept; if it says nothing, they are as settled)
  whole.brows = look.brows ?? settled.brows;
  return whole;
}
