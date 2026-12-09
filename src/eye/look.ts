import { seededRng } from '../sim/rng';
import type { EyeLook } from './EyeRenderer';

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
export type FullLook = Required<EyeLook>;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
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
  };
  // (what the file says outright always stands, the skin's small variation apart)
  return { ...settled, ...look, skin };
}
