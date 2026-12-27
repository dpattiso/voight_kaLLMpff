import { SERIAL_SPANS, serialLine, serialTexture, type SerialMark } from './serial';
import * as THREE from 'three';
import { MAIN_SCREEN } from '../machine/body';
import { individualLook } from './look';
import type { LightState } from '../scene/LightRig';
import { DOOR, PANE_GLOW, SHADE_LETS } from '../scene/Corridor';
import {
  WINDOW_CENTRE,
  asTheLensHasIt,
  inTheEyesPicture,
  placeInTheEyesPicture,
  wayInTheEyesPicture,
} from '../scene/layout';
import type { Biometrics } from '../sim/SubjectSim';
import {
  FIBRE_SIZE,
  LID_VEIN_SIZE,
  SKIN_SIZE,
  VEIN_SIZE,
  bakeVertex,
  fibreFloorFragment,
  fibreFragment,
  fibreVertex,
  makeNoiseTexture,
  scleraBakeFragment,
  skinBakeFragment,
  veinFragment,
  veinVertex,
} from './eyeBake';
import { VEIN_SPAN, growLidVeins, growVeins } from './eyeVeins';
import { EYE_AIR } from './EyeSmoke';
import { type Cord, growIris } from './irisFibres';
import { IRIS_RADIUS, WINDOW_SPAN, ownNumbers, eyeFragment, eyeVertex } from './eyeShader';
import { flareFragment, scopeFragment } from './scopeShader';
import { ShutterBudget, between, drawingsFor, moments, travel, type Pose } from './shutter';

/** How many millimetres one of the eye's units is (its iris, 0.78 across the radius, is 11.7 mm wide). */
export const MM_PER_UNIT = 7.5;
/**
 * The reticle's rings ride on the iris and the pupil as the lens sees them, which is not quite where
 * they are. The cornea is a lens too, and through it the pupil looks a seventh wider than it is; and
 * the iris's edge is lost under the white's own rim a little short of where the iris ends. (Measured
 * off the scope's picture: the pupil's edge at 1.15 of its true radius, the last of the iris at 0.90.)
 */
export const RETICLE = { iris: 0.94, pupil: 1.15 };

/** The depth the scope's lens is held on: the iris, where the reflections in the cornea also come to a focus. */
const FOCUS_DEPTH = 1.25;
/** How often the scope looks to see how far off the middle of its picture is (seconds), and how long its focus takes to get there. */
const FOCUS_LOOKS = 0.12;
export const FOCUS_FOLLOWS = 0.3;
/** How quickly things soften away from that depth: blur radius, in picture units, per unit of depth. */
const APERTURE = 0.022;

/**
 * The way to the window's light, in the eye's picture: x to the picture's right, y up, z out
 * toward the lens. It comes from the picture's left, the side the nose is on, because that is
 * where the window is from the subject's seat (layout.ts); and from above, because it is the
 * sky's light, coming down through the blind.
 */
export const WINDOW_LIGHT = new THREE.Vector3(-0.447, 0.616, 0.648);

export { WINDOW_SPAN };

/**
 * The way to the middle of the window, in the eye's picture: where its reflection lies in the eye.
 * The window is well round to the subject's right, so it is mirrored on the nose's side; and the
 * subject sits lower than the middle of it, with their eye about level with its sill. So the foot
 * of the reflection is level with the pupil (nine o'clock, if the eye were a clock's face) and the
 * rest of it stands above that. (Its light comes down from the sky, steeper still.)
 */
export const WINDOW_SEEN = (() => {
  const level = inTheEyesPicture(WINDOW_CENTRE).setY(0).normalize();
  return level.setY(WINDOW_SPAN).normalize();
})();

/** How bright the police's beams are on the face, beside a passing flyer's light at its height (which is 1). */
/** How much wider everyone's lids part than their own look has it: a tenth. (They were all a little heavy-lidded.) */
export const LIDS_OPEN = 1.1;
/** How far the upper lashes stand out toward the lens for each unit they climb. */
export const LASHES_STAND_OUT = 0.85;

export const POLICE_ON_FACE = 1.4;
/** How much of that is left while the flyer is behind the wall, beside a window or between the two: three parts in ten. */
export const POLICE_BEHIND_WALL = 0.3;

/** How far the iris travels in the eye's picture to look at the middle of the window: the eye makes about half the turn, and the head the rest. */
const WINDOW_GAZE = 0.69;

/**
 * Where the subject's gaze goes, in the eye's picture, to look at something seen in the window:
 * across and up are where it stands in the opening, -1..1 each way, as the room has it. It is
 * worked out from where that point of the window is mirrored in the eye, so that the pupil turns
 * toward the thing's own reflection: up and to the nose's side for the middle of the window, and
 * across the reflection as the thing crosses the glass.
 */
export function gazeIntoWindow(across: number, up: number): { x: number; y: number } {
  const wx = new THREE.Vector3(0, 1, 0).cross(WINDOW_SEEN).normalize();
  const wy = new THREE.Vector3().crossVectors(WINDOW_SEEN, wx);
  // (a point of the window is mirrored the other way round: see roomSeenByEye)
  const to = WINDOW_SEEN.clone()
    .addScaledVector(wx, -across * WINDOW_SPAN)
    .addScaledVector(wy, up * WINDOW_SPAN)
    .normalize();
  return { x: WINDOW_GAZE * to.x, y: WINDOW_GAZE * to.y };
}

/**
 * The way to the machine's own lamp, in the eye's picture (as WINDOW_LIGHT): it stands beside
 * the lens, below it and to the nose's side: if the eye were a clock's face the lamp would be
 * between seven and eight. And it stands very low: its light only rakes across the eye, six
 * degrees off its face. That is what shows an iris best. Nothing of it falls flat on the iris:
 * it goes in through the near flank of the cornea and is thrown across on to the far side, which
 * glows from within, while the near side lies in the shade of the eye's own rim; and every
 * strand and hollow on the way is picked out by a light going across it. (Found by trying it:
 * the lamp can be moved about in the debug panel.)
 */
/**
 * The way to the light over the subject's head, in the eye's picture: high, and a little in front
 * and to the window's side. Steep, so that the upper lid and the brow are in its way.
 */
export const LIGHT_OVERHEAD = new THREE.Vector3(-0.1, 0.95, 0.28).normalize();
/**
 * Where the light on the eye comes from, in the eye's own picture: from above and well round to the
 * picture's right, a little in front. It is not where any lamp in the room stands. The eye is lit to be
 * looked at: so that the lid and the brow shade the top of it, the lower lid is lit, and one side of it
 * falls away into shade.
 */
export const EYE_LIGHT = new THREE.Vector3(
  Math.sin((50 * Math.PI) / 180) * Math.cos((25 * Math.PI) / 180),
  Math.sin((25 * Math.PI) / 180),
  Math.cos((50 * Math.PI) / 180) * Math.cos((25 * Math.PI) / 180),
).normalize();
/** And where what little light there is on its other side comes from: low on the picture's left. */
const EYE_FILL_FROM = new THREE.Vector3(-0.85, 0.28, 0.6).normalize();

/**
 * How much the scope takes in at its widest (zoom 1): at most this much up and down (half the
 * picture's height, in the eye's units), and at most SCOPE_ACROSS to either side of its middle
 * on a wide screen. Nothing beyond that is ever shown.
 */
export const SCOPE_WIDE = 0.95;
const SCOPE_ACROSS = 1.72;
/**
 * Where the widest view stops on the nose's side, across the picture: at the inner corner of
 * the eye, with the caruncle just inside it. There is no going past that.
 */
export const SCOPE_STOPS = -1.81;
/**
 * How much further up than its widest view the scope can be moved: far enough to bring the under edge of
 * the brow into the top of the picture, and no further. (Up, and toward the nose as far as SCOPE_STOPS: there
 * is nothing more below, or to the other side.) It was 0.5 when the widest view was aimed below the eye; the
 * top of the picture gets as high as it did then.
 */
export const SCOPE_UP = 0.215;
/**
 * The machine's own screen: how much of the eye its picture takes in (1 was the whole opening, lids and all,
 * with a good deal of bare brow over it; 0.77 was the iris with white to either side and the lids over and
 * under it, on a wide screen; now the screen is all but square, and it is the whole iris with a margin of
 * white round it and the lids just in at the top and the bottom), how high it is aimed (at the pupil: no higher and no lower), and how
 * much of the way it goes after the iris.
 */
export const MONITOR_TAKES_IN = 0.72;
/** The shape of the machine's screen, and so of its picture: its width over its height. All but square. */
export const MONITOR_ASPECT = MAIN_SCREEN.wide / MAIN_SCREEN.tall;
export const MONITOR_AIM_Y = 0;
/** Where the pupil is across the picture, with the head at rest and the eye on the lens: what the lens is pointed at. */
export const PUPIL_AT = 0.16;
export const MONITOR_FOLLOWS = 0.6;
/**
 * How far in the scope is when it is first put to the eye: at its widest, which shows the eye about as large as the
 * machine's screen had it, close up. (It began closer in, at 1.7: the picture jumped on the way through from the
 * screen, and had to be backed out again before the whole eye could be seen.)
 */
export const SCOPE_STARTS = 1;
/** The middle of the eye from corner to corner, across the picture: where the scope looks with its limits off. */
const EYE_MIDDLE = 0.19;
/** How high the widest view is aimed, in the eye's units. */
const SCOPE_AIM_Y = 0;

/** Half the height of the scope's widest view, for a picture of this shape. */
export function scopeWide(aspect: number): number {
  return Math.min(SCOPE_WIDE, SCOPE_ACROSS / aspect);
}

/**
 * Where the scope's picture is centred and how much it takes in.
 *   zoom    1 the whole eye; higher closes in
 *   aspect  the picture's width over its height
 *   iris    where the iris is
 *   pan     how far the examiner has moved the picture, in the eye's units
 * At its widest the iris is in the middle of the picture. Close in, the lens follows the iris, and the
 * examiner may move it about from there: but only within what the widest view takes in (and, toward the
 * nose and upward, a little beyond it). The pan that could be
 * used is given back, so that one that could not does not build up.
 */
export function scopeFraming(
  zoom: number,
  aspect: number,
  iris: { x: number; y: number },
  pan: { x: number; y: number } = { x: 0, y: 0 },
  free = false,
): { x: number; y: number; scale: number; panX: number; panY: number } {
  // (With the limits off, when building: as far out as is asked, and the picture moved wherever it is put.)
  if (free) {
    const scale = scopeWide(aspect) / Math.max(zoom, 0.05);
    const follow = THREE.MathUtils.clamp((zoom - 1) / 1.5, 0, 1);
    const x = THREE.MathUtils.lerp(EYE_MIDDLE, iris.x, follow) + pan.x;
    const y = THREE.MathUtils.lerp(0, iris.y, follow) + pan.y;
    return { x, y, scale, panX: pan.x, panY: pan.y };
  }
  const z = Math.max(zoom, 1);
  const wide = scopeWide(aspect);
  const scale = wide / z;
  const follow = THREE.MathUtils.clamp((z - 1) / 1.5, 0, 1);
  // The widest view, which is what the scope starts at: the iris in the middle of the picture, as it is with
  // the head at rest and the eye on the lens. (It was aimed lower and further toward the nose, to keep the eye
  // clear of the examiner's panels, and so showed a good deal of the lower lid and cut the top of the iris off.)
  const wideX = PUPIL_AT,
    wideY = SCOPE_AIM_Y;
  const baseX = THREE.MathUtils.lerp(wideX, iris.x, follow);
  const baseY = THREE.MathUtils.lerp(wideY, iris.y, follow);
  const roomX = (wide - scale) * aspect,
    roomY = wide - scale;
  // (toward the nose it goes a little further than its widest view, at any zoom: as far as the inner corner of
  // the eye, where its edge stops, whatever the picture's shape)
  const x = THREE.MathUtils.clamp(baseX + pan.x, SCOPE_STOPS + scale * aspect, wideX + roomX);
  const y = THREE.MathUtils.clamp(baseY + pan.y, wideY - roomY, wideY + roomY + SCOPE_UP);
  return { x, y, scale, panX: x - baseX, panY: y - baseY };
}

/** How the scope's camera is set for one frame. */
export interface ScopeShot {
  /** 1 shows the whole eye; higher closes in on the iris and follows it. */
  zoom: number;
  /** How far the examiner has moved the picture about, in the eye's units (see scopeFraming). */
  pan?: { x: number; y: number };
  /** The limits off, for building: any zoom, and the picture moved anywhere (see scopeFraming). */
  free?: boolean;
  exposure: number;
  /** How far the focus is off the iris, in depth units: the lens catching up after the subject leans in or back. */
  defocus: number;
  /**
   * How soft the lens is away from the iris and off its plane of focus: 1 as soft as it goes, 0 not at all.
   * Left out, it is as soft as it goes with the scope at its widest and not at all by the time it is closed
   * well in (see SOFT_UNTIL): the examiner closes in to look for things, and must be able to see them.
   */
  soft?: number;
  /**
   * For filming: a lens that is really there, this far from the iris (in the eye's units), and that takes in this
   * much to either side of the middle for each unit it is off. It looks straight at the iris, and closes in by
   * coming nearer, not by magnifying. eyepiece: how much of the scope's dark surround is left (1: all of it). Left out, the scope is as it always is, and closes in with its zoom.
   */
  lens?: { off: number; wide: number; eyepiece: number };
}
/** How far in the scope is when the last of its softness has gone (it has all of it at 1). */
export const SOFT_UNTIL = 2.5;
/** How soft the scope's lens is, left to itself, so far in. */
export function scopeSoftness(zoom: number): number {
  const out = Math.min(Math.max((SOFT_UNTIL - zoom) / (SOFT_UNTIL - 1), 0), 1);
  return out * out * (3 - 2 * out);
}

/** Everything the eye needs to know about one moment. */
export interface EyeFrame {
  time: number;
  bio: Biometrics;
  lights: LightState;
  /** 0..1 glow of the subject's cigarette. */
  ember: number;
  /** 0..1 smoke drifting past the eye. */
  smoke: number;
  /** How far up the picture that smoke has climbed, 0 below it .. 1 all of it. Taken as all of it if not given. */
  smokeRise?: number;
}

export interface IrisPreset {
  inner: [number, number, number];
  outer: [number, number, number];
  rim: [number, number, number];
  /**
   * An implant, and not an iris anybody was born with: how much light it gives off of itself, 0 (or left
   * out) none .. 1 a sign in a window. It is dressing and nothing else: an implant is bought, by people and
   * by replicants alike, and says nothing about which its owner is.
   */
  glow?: number;
}

export const IRIS_PRESETS: Record<string, IrisPreset> = {
  hazel: { inner: [0.85, 0.48, 0.1], outer: [0.36, 0.42, 0.16], rim: [0.03, 0.05, 0.035] },
  green: { inner: [0.62, 0.4, 0.12], outer: [0.1, 0.4, 0.32], rim: [0.01, 0.05, 0.05] },
  blue: { inner: [0.62, 0.5, 0.3], outer: [0.14, 0.32, 0.58], rim: [0.01, 0.03, 0.08] },
  grey: { inner: [0.55, 0.45, 0.3], outer: [0.34, 0.4, 0.44], rim: [0.03, 0.04, 0.05] },
  brown: { inner: [0.5, 0.22, 0.06], outer: [0.24, 0.11, 0.04], rim: [0.02, 0.012, 0.008] },
  // (two more that people are born with: a brown so dark the pupil is hard to find in it, and the yellow-brown of a cat's)
  dark: { inner: [0.26, 0.11, 0.035], outer: [0.1, 0.045, 0.018], rim: [0.008, 0.005, 0.004] },
  amber: { inner: [0.95, 0.56, 0.1], outer: [0.62, 0.34, 0.06], rim: [0.06, 0.03, 0.008] },
  // (and one that comes in a bottle: tinted lenses, worn for a stage)
  violet: { inner: [0.56, 0.36, 0.62], outer: [0.3, 0.16, 0.6], rim: [0.04, 0.01, 0.09] },
  // Implants. This is a city of signs, and some of the people who work under them have had their eyes done
  // to match: named, in the trade, for the gas that burns that colour in a tube.
  neon: { inner: [1.0, 0.52, 0.12], outer: [1.0, 0.13, 0.04], rim: [0.3, 0.01, 0.0], glow: 0.55 },
  argon: { inner: [0.28, 0.7, 0.98], outer: [0.04, 0.3, 0.95], rim: [0.0, 0.03, 0.3], glow: 0.32 },
  krypton: { inner: [0.6, 0.95, 0.22], outer: [0.1, 0.85, 0.26], rim: [0.0, 0.2, 0.05], glow: 0.3 },
  xenon: { inner: [0.95, 0.32, 0.8], outer: [0.9, 0.07, 0.56], rim: [0.25, 0.0, 0.14], glow: 0.32 },
  // (and the expensive kind, which does not light up: a leaf of metal, for people whose employers are paying)
  gilt: { inner: [1.0, 0.82, 0.4], outer: [0.8, 0.52, 0.14], rim: [0.1, 0.05, 0.01], glow: 0.12 },
};

/** The irises people are born with: what somebody with no file is given. */
export const NATURAL_IRISES = ['hazel', 'green', 'blue', 'grey', 'brown', 'dark', 'amber'] as const;

/** What distinguishes one subject's eye area from another's. */
/** The families of eye the cast is drawn from: see look.ts for what each tends to. */
export type Heritage =
  | 'northern-european'
  | 'mediterranean'
  | 'middle-eastern'
  | 'south-asian'
  | 'east-asian'
  | 'southeast-asian'
  | 'african'
  | 'latin-american';

/**
 * The kinds of eye a face chart tells apart. Every family has all of them, in its own proportions
 * (look.ts): which one a subject has is drawn from their family by their own number, unless their
 * file says.
 */
export type EyeType = 'almond' | 'round' | 'upturned' | 'downturned' | 'hooded' | 'monolid' | 'deep-set' | 'prominent';

/** The kinds of spectacles a subject may wear (see the shader, which draws them). */
export type GlassesKind = 'round-wire' | 'horn' | 'cut' | 'square-wire';
export const GLASSES_KINDS: readonly GlassesKind[] = ['round-wire', 'horn', 'cut', 'square-wire'];
export interface Glasses {
  kind: GlassesKind;
  /** The frame's colour: the tint of its metal, or the dark of its horn. */
  colour?: [number, number, number];
  /**
   * How much smaller the lens shows what is behind it, as a part of the whole (below 0: larger). The glass is
   * clear and the lenses are weak: never more than a few parts in a hundred either way.
   */
  power?: number;
}
/** What each kind is like, where a file does not say: its colour, and how dark its shadow lies on the face. */
export const GLASSES_ARE: Record<GlassesKind, { colour: [number, number, number]; shadow: number }> = {
  'round-wire': { colour: [1.0, 0.78, 0.42], shadow: 0.16 },
  horn: { colour: [0.085, 0.045, 0.024], shadow: 0.42 },
  cut: { colour: [0.3, 0.32, 0.36], shadow: 0.34 },
  'square-wire': { colour: [0.86, 0.88, 0.92], shadow: 0.16 },
};
/** The most a lens may shrink or swell what is behind it. */
export const LENS_POWER_MOST = 0.045;

export interface EyeLook {
  /** Skin colour, linear RGB. */
  skin: [number, number, number];
  /** 0 young .. 1 old: deeper lines and a heavier upper lid. */
  age: number;
  /** 0 none .. 1 heavy eyeliner and mascara. */
  liner: number;
  /** 0 clear .. 1 tired and red. */
  bloodshot: number;
  /** How much higher the outer corner sits than the inner: about -0.03 (downturned) to 0.12 (upswept). */
  tilt: number;
  /** How wide the lids part: about 0.82 (narrow, heavy) to 1.12 (wide). */
  openness: number;
  /** -1 narrow and pointed at the corners .. 1 round. */
  roundness: number;
  /** 0 open crease .. 1 hooded: the fold sits right down on the lashes. */
  hooded: number;
  /** 0 none .. 1 heavy eye shadow. */
  shadow: number;
  /** Eye shadow colour, linear RGB. */
  shadowColor: [number, number, number];
  /** 0 natural .. 1 thick, long, mascaraed lashes. */
  lashes: number;
  /**
   * How bushy the eyebrows are: 0 the usual kind .. 1 broad, thick, long in the hair and unruly. Left
   * out, it goes by the subject: a man's grow so from his middle fifties on (look.ts).
   */
  brows?: number;
  /**
   * How far in toward the iris the blood vessels in the white of the eye run:
   * 0 they keep to the corners .. 1 right up to the iris. A reddened eye pushes
   * them further in whatever this says. Left out, the eye is ordinary.
   */
  veinReach?: number;
  /**
   * Where the subject's people come from, as far as it shows in the cut of an eye. A file gives this
   * and no more; the cut itself (below) is settled from it and from the subject's own number, since
   * no family's eyes are all alike. Left out, the eye is cut as the files' own figures say and no more.
   */
  heritage?: Heritage;
  /** The subject's sex, as far as it bears on the measurements of an eye (look.ts). */
  sex?: 'f' | 'm';
  /**
   * How long the eye is from corner to corner, beside its iris: 1 is two and a half irises. Settled
   * from the measurements of the subject's family, sex and age unless the file says.
   */
  eyeLength?: number;
  /** How large the pupil is beside a twenty-year-old's in the same light: it shrinks with age. */
  pupilScale?: number;
  /**
   * How much of their life the subject spends awake at night, or short of sleep: 0 none .. 1 they work nights.
   * And how much they paint over what that leaves: 0 none .. 1 a model's make-up. A file gives these; what they
   * come to under the eye (below) is settled from them and from the subject's age.
   */
  nights?: number;
  concealer?: number;
  /** Spectacles, if they wear them. */
  glasses?: Glasses;
  /** 0 none .. 1 heavy dark circles under the eye: blue, purple and smoky brown, in patches. */
  circles?: number;
  /** 0 none .. 1 a full bag under the eye: a pouch with a fold at its foot. */
  bags?: number;
  /** 0 none .. 1 deep creases under the eye: lines cut in the skin, following the lid round. */
  creases?: number;
  /** The kind of eye it is. It moves the file's own figures for tilt, openness, roundness and hooding, and sets the cut below. */
  type?: EyeType;
  /** 0 none .. 1: a fold of skin from the upper lid comes down over the inner corner and hides its flesh. */
  fold?: number;
  /** How plain the crease above the upper lid is: 0 a single lid with no crease .. 1 a clear one. */
  crease?: number;
  /** How high that crease stands above the lashes: about 0.55 (low, close to them) to 1.45 (high, a deep-set eye). 1 is ordinary. */
  creaseHeight?: number;
  /** How deep the lower lid's curve is: about 0.7 (nearly straight, riding up over the foot of the iris) to 1.8 (hanging clear of it, with white showing underneath). 1 is ordinary: it touches the iris. */
  lowerCurve?: number;
  // What follows is left out of most files and settled from the subject's own
  // number instead (see look.ts): a file gives one only where it matters to
  // who the subject is.
  /** The lashes' own colour, before any mascara, linear RGB. */
  lashColor?: [number, number, number];
  /** How thickly the lashes grow: about 0.6 (sparse) to 1.35 (thick). 1 is ordinary. */
  lashDensity?: number;
  /** How long they are: about 0.85 to 1.2. */
  lashLength?: number;
  /** How much there is of the lower lashes: about 0.45 (hardly any) to 1.25. */
  lowerLashes?: number;
  /** The caruncle's size: about 0.8 to 1.2. */
  caruncleSize?: number;
  /** How deep the colour of the flesh in the inner corner is: 0 pale pink .. 1 red. */
  fleshDepth?: number;
  /** How lumpy and grainy that flesh is: about 0.55 (smooth) to 1.45. */
  fleshGrain?: number;
  /** How coarse the skin's grain is: about 0.6 (fine) to 1.6 (coarse, open-pored). */
  pores?: number;
  /** How oily the skin is: about 0.55 (matt) to 1.45 (shiny). */
  sheen?: number;
  /** 0 none .. 1 deep shadows under the eye. */
  underEye?: number;
  /** 0 clear skin .. 1 heavily freckled, with more moles. */
  freckles?: number;
  /** The cast of the white of the eye, as a tint: bluish in the young, yellowed in the old. */
  whiteTone?: [number, number, number];
  /** The colour of the mascara, linear RGB: black unless something else is worn. It shows only as far as `lashes` puts mascara on. */
  mascaraColor?: [number, number, number];
  /** 0 none .. 1 heavy liner along the lower lid. */
  lowerLiner?: number;
  /** That liner's colour, linear RGB. */
  linerColor?: [number, number, number];
}

export const DEFAULT_LOOK: EyeLook = {
  skin: [0.62, 0.45, 0.37],
  age: 0.35,
  liner: 0,
  bloodshot: 0.1,
  tilt: 0.04,
  openness: 1,
  roundness: 0,
  hooded: 0.2,
  shadow: 0,
  shadowColor: [0.1, 0.09, 0.1],
  lashes: 0.15,
};

/** A view out of the window with nothing in it: the glow of the city and no more. */
function clearSky(): THREE.DataTexture {
  const sky = new THREE.DataTexture(new Float32Array([4.5, 3.87, 2.97, 1]), 1, 1, THREE.RGBAFormat, THREE.FloatType);
  sky.needsUpdate = true;
  return sky;
}

/** Renders the procedural eye into a texture that the CRT screen samples. */
/** How long the lids take to come after the eye when it looks up or down, in seconds. */
export const LIDS_FOLLOW = 0.16;

export class EyeRenderer {
  readonly target: THREE.WebGLRenderTarget;
  /** Shared by both versions of the eye, so switching between them carries everything over. */
  readonly uniforms: Record<string, THREE.IUniform>;
  /** The eye's own material: the one shader that draws it. */
  readonly material: THREE.ShaderMaterial;
  // The scope: the eye drawn straight to the screen at full sharpness, through a lens.
  private readonly scopeTarget = new THREE.WebGLRenderTarget(16, 16, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: true,
    depthBuffer: false,
  });
  // The flare is smooth along its length, so it is worked out small and stretched.
  private readonly flareTarget = new THREE.WebGLRenderTarget(16, 16, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });
  private readonly flareMaterial = new THREE.ShaderMaterial({
    vertexShader: eyeVertex,
    fragmentShader: flareFragment,
    depthTest: false,
    depthWrite: false,
    uniforms: { tEye: { value: this.scopeTarget.texture }, uTexel: { value: new THREE.Vector2() } },
  });
  private readonly scopeMaterial = new THREE.ShaderMaterial({
    vertexShader: eyeVertex,
    fragmentShader: scopeFragment,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tEye: { value: this.scopeTarget.texture },
      tFlare: { value: this.flareTarget.texture },
      uAspect: { value: 1 },
      uTime: { value: 0 },
      uExposure: { value: 1 },
      uCentre: { value: new THREE.Vector2() },
      uTexel: { value: new THREE.Vector2() },
      uFocus: { value: FOCUS_DEPTH },
      uEyepiece: { value: 1 },
      uBlur: { value: 0 },
      uFlare: { value: 1 },
      uSideSoft: { value: new THREE.Vector4(11, 1.0, 1.6, 2.5) },
      uSoftens: { value: 1 },
      uPrintFlesh: { value: 0.5 },
      uPrintCast: { value: new THREE.Vector4(0.6, 1.0, 0.93, 0.5) },
      uPrintWash: { value: 0 },
      uTaps: { value: 18 },
      uReticle: { value: 1 },
      uIrisAt: { value: new THREE.Vector3() },
      uPupilR: { value: 0 },
      uPupilMm: { value: 0 },
      uMm: { value: 0 },
      uSharp: { value: 1 },
      uLidsShut: { value: 0 },
      uLock: { value: 1 },
      uTaken: { value: new THREE.Vector3(0, 0, 0.1) },
    },
  });
  /** Whether the scope's reticle is drawn (see scopeShader). */
  reticle = true;
  /**
   * Whether the machine has the pupil (pupilLock.ts), and if it has not, what its caliper has closed on
   * instead: where, from the middle of the eyepiece (x, y), and how big (r), in half-heights of the picture.
   */
  tracking = { locked: true, x: 0, y: 0, r: 0.1 };
  private reticleShown = 1;
  /** The most moments the scope may draw into one frame for motion blur. Lower it on slow graphics hardware. */
  motionSamples = 6;
  /** How many samples the scope's out-of-focus blur is built from. Fewer is cheaper and a little grainier. */
  focusSamples = 18;
  private lastPose: Pose | undefined;
  private lastScopeTime = -1;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  // Baked detail: redrawn only when the subject's iris or pattern changes.
  private readonly scleraBake = new THREE.WebGLRenderTarget(512, 512, {
    depthBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  private readonly scleraBakeMaterial = new THREE.ShaderMaterial({
    vertexShader: bakeVertex,
    fragmentShader: scleraBakeFragment,
    depthTest: false,
    depthWrite: false,
    uniforms: { uSeed: { value: 1 } },
  });
  // The cinematic eye's iris: strands grown as geometry and drawn into colour and height.
  private readonly fibreBake = new THREE.WebGLRenderTarget(FIBRE_SIZE.width, FIBRE_SIZE.height, {
    type: THREE.HalfFloatType,
    depthBuffer: true,
    samples: 4,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: true,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
  });
  private readonly fibreMaterial = new THREE.ShaderMaterial({
    vertexShader: fibreVertex,
    fragmentShader: fibreFragment,
    side: THREE.DoubleSide,
    uniforms: {
      uSeed: { value: 1 },
      uShift: { value: 0 },
      uColInner: { value: new THREE.Vector3() },
      uColOuter: { value: new THREE.Vector3() },
      uPigment: { value: 0 },
    },
  });
  private readonly fibreFloorMaterial = new THREE.ShaderMaterial({
    vertexShader: bakeVertex,
    fragmentShader: fibreFloorFragment,
    depthFunc: THREE.AlwaysDepth,
    uniforms: { uSeed: { value: 1 }, uColOuter: { value: new THREE.Vector3() }, uPigment: { value: 0 } },
  });
  // The cinematic eye's skin: fine relief (furrows, pores) that tiles. The same for every subject.
  private readonly skinBake = new THREE.WebGLRenderTarget(SKIN_SIZE, SKIN_SIZE, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: true,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
  });
  private readonly skinBakeMaterial = new THREE.ShaderMaterial({
    vertexShader: bakeVertex,
    fragmentShader: skinBakeFragment,
    depthTest: false,
    depthWrite: false,
  });
  // The cinematic eye's blood vessels: grown as geometry and drawn where the stronger shows through.
  private readonly veinBake = new THREE.WebGLRenderTarget(VEIN_SIZE, VEIN_SIZE, {
    format: THREE.RGBAFormat,
    depthBuffer: false,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: true,
  });
  /** The upper lid's veins, drawn the same way into a picture of their own. */
  private readonly lidVeinBake = new THREE.WebGLRenderTarget(LID_VEIN_SIZE, LID_VEIN_SIZE, {
    format: THREE.RGBAFormat,
    depthBuffer: false,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: true,
  });
  private readonly veinMaterial = new THREE.ShaderMaterial({
    vertexShader: veinVertex,
    fragmentShader: veinFragment,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.MaxEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    uniforms: { uSpan: { value: VEIN_SPAN } },
  });
  private readonly veinScene = new THREE.Scene();
  private readonly veinMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.veinMaterial);
  private readonly fibreScene = new THREE.Scene();
  private readonly fibreMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.fibreMaterial);
  private grownSeed = NaN;
  private readonly quad: THREE.Mesh;
  // Which baked textures are out of date. Each version of the eye bakes only what it uses.
  private readonly stale = { fibres: true, sclera: true, skin: true };

  /** The smoke before the eye, as it now lies (EyeSmoke.ts), or none. */
  setSmoke(sheet: THREE.Texture | null): void {
    this.uniforms.tEyeSmoke.value = sheet;
    this.uniforms.uEyeSmokeOn.value = sheet ? 1 : 0;
  }

  /** Put spectacles on the subject, or take them off. */
  setGlasses(glasses?: Glasses): void {
    const kind = glasses ? GLASSES_KINDS.indexOf(glasses.kind) + 1 : 0;
    const are = glasses && GLASSES_ARE[glasses.kind];
    const power = THREE.MathUtils.clamp(glasses?.power ?? 0.03, -LENS_POWER_MOST, LENS_POWER_MOST);
    (this.uniforms.uGlasses.value as THREE.Vector4).set(kind, kind ? power : 0, are?.shadow ?? 0, 0);
    (this.uniforms.uGlassCol.value as THREE.Vector3).fromArray(glasses?.colour ?? are?.colour ?? [1, 1, 1]);
  }

  constructor(width = 1280, height = 960) {
    this.target = new THREE.WebGLRenderTarget(width, height, {
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: true,
      depthBuffer: false,
    });
    this.target.texture.anisotropy = 8;
    this.uniforms = {
      uTime: { value: 0 },
      uAspect: { value: width / height },
      uPupil: { value: 0.38 },
      uBlink: { value: 0 },
      uSeed: { value: 1.0 },
      uOwn: { value: new THREE.Vector4().fromArray(ownNumbers(1).own) },
      uLoose: { value: ownNumbers(1).loose },
      uStray: { value: ownNumbers(1).stray.map((strand) => new THREE.Vector3().fromArray(strand)) },
      uBlush: { value: 0.2 },
      uPx: { value: 2 / (height * IRIS_RADIUS) },
      uGaze: { value: new THREE.Vector2() },
      uLidFollow: { value: 0 },
      uHead: { value: new THREE.Vector2() },
      uHeadScale: { value: 1 },
      uHeadRoll: { value: 0 },
      uLidLift: { value: 0 },
      uColInner: { value: new THREE.Vector3() },
      uColOuter: { value: new THREE.Vector3() },
      uColRim: { value: new THREE.Vector3() },
      uIrisGlow: { value: 0 },
      // (the room's lights are given as the head has them; the lens looks up at the eye from a little below)
      uKeyDir: { value: asTheLensHasIt(WINDOW_LIGHT.clone()) },
      FROM_BELOW: { value: new THREE.Vector2(0.9, 1.16) },
      uCam: { value: new THREE.Matrix3() },
      uLensNear: { value: 0 },
      uWindowDir: { value: asTheLensHasIt(WINDOW_SEEN.clone()) },
      uKeyCol: { value: new THREE.Vector3(1.3, 1.22, 1.1) },
      uSweepDir: { value: new THREE.Vector3(0.6, 0.3, 0.74) },
      uSweepCol: { value: new THREE.Vector3() },
      uAmbient: { value: new THREE.Vector3(0.15, 0.19, 0.21) },
      uEmberCol: { value: new THREE.Vector3() },
      uLampDir: { value: EYE_LIGHT.clone() },
      uLampCol: { value: new THREE.Vector3() },
      uTopDir: { value: asTheLensHasIt(LIGHT_OVERHEAD.clone()) },
      uTopCol: { value: new THREE.Vector3() },
      uBlinds: { value: 0 },
      uSkin: { value: new THREE.Vector3() },
      uAge: { value: 0 },
      uLiner: { value: 0 },
      uBloodshot: { value: 0 },
      uTears: { value: 0 },
      uLashCol: { value: new THREE.Vector3(0.04, 0.026, 0.018) },
      uLashForm: { value: new THREE.Vector3(1, 1, 1) },
      uFlesh: { value: new THREE.Vector3(1, 0.45, 1) },
      tSerial: { value: null as THREE.Texture | null },
      uSerial: { value: new THREE.Vector3(0, 0, 0) },
      uSerialRuns: { value: new Array<number>(SERIAL_SPANS + 1).fill(0) },
      uSerialOn: { value: new THREE.Vector4(0, 0, 0, 0) },
      uSkinForm: { value: new THREE.Vector4(1, 1, 0.1, 0.05) },
      uWhite: { value: new THREE.Vector3(1, 1, 1) },
      uMascara: { value: new THREE.Vector3(0.008, 0.006, 0.006) },
      uLowerLine: { value: new THREE.Vector4(0.02, 0.018, 0.02, 0) },
      uSmoke: { value: 0 },
      uSmokeRise: { value: 1 },
      uTilt: { value: 0.04 },
      uOpen: { value: 1 },
      uBrowBush: { value: 0 },
      uLidCut: { value: new THREE.Vector4(0, 1, 1, 1) },
      // the door behind the examiner's left shoulder, where the eye has it (see the shader, and Corridor.ts)
      uDoorAt: {
        value: placeInTheEyesPicture(
          new THREE.Vector3(DOOR.x, (DOOR.bottom + DOOR.top) / 2, (DOOR.near + DOOR.far) / 2),
        ),
      },
      uDoorAcross: { value: wayInTheEyesPicture(new THREE.Vector3(0, 0, 1)) },
      uDoorUp: { value: wayInTheEyesPicture(new THREE.Vector3(0, 1, 0)) },
      uDoorPane: {
        value: new THREE.Vector4(
          (DOOR.far - DOOR.near) / 2,
          (DOOR.top - DOOR.bottom) / 2,
          (DOOR.bottom + DOOR.top) / 2,
          DOOR.floor,
        ),
      },
      uDoorShade: { value: new THREE.Vector2(DOOR.hem, SHADE_LETS) },
      // (as much brighter in the eye than in the room's own picture of itself as the window is: 34 to 13)
      uDoorGlow: { value: new THREE.Vector3(...PANE_GLOW).multiplyScalar(34 / 13) },
      uPassing: { value: [new THREE.Vector4(), new THREE.Vector4()] },
      uBuilds: { value: [new THREE.Vector2(1, 0), new THREE.Vector2(1, 0)] },
      uEyeLong: { value: 1 },
      uUnder: { value: new THREE.Vector3(0, 0, 0) },
      uGlasses: { value: new THREE.Vector4(0, 0, 0, 0) },
      uGlassCol: { value: new THREE.Vector3(1, 1, 1) },
      uRound: { value: 0 },
      uHood: { value: 0.2 },
      uShadow: { value: 0 },
      uShadowCol: { value: new THREE.Vector3() },
      uLash: { value: 0.15 },
      uLashCurl: { value: 0.15 },
      uLidRoll: { value: new THREE.Vector3(0.06, 0.14, 0.09) },
      uLidDrops: { value: [new THREE.Vector3(0.5, 0.035, 1.2), new THREE.Vector3(0.98, 0.022, 0.6)] },
      uDropLight: { value: new THREE.Vector3(-1, -1, -1) },
      uRimWet: { value: new THREE.Vector3(0.55, 0.25, 0.3) },
      uPupilLip: { value: new THREE.Vector2(0.13, 0.6) },
      uIrisSoft: { value: 0.6 },
      tWindow: { value: clearSky() },
      uSweepX: { value: 0 },
      uFrame: { value: new THREE.Vector3(0, 0, 1) },
      uWeight: { value: 1 },
      uSquint: { value: 0 },
      uBrow: { value: 0 },
      uTremor: { value: 0 },
      uSweat: { value: 0 },
      uPulse: { value: 0 },
      tFibre: { value: this.fibreBake.texture },
      tSkin: { value: this.skinBake.texture },
      tVeins: { value: this.veinBake.texture },
      tLidVeins: { value: this.lidVeinBake.texture },
      tEyeSmoke: { value: null },
      uEyeAir: { value: new THREE.Vector4(EYE_AIR.min.x, EYE_AIR.min.y, EYE_AIR.size.x, EYE_AIR.size.y) },
      uEyeSmokeOn: { value: 0 },
      uVeinReach: { value: 0.3 },
      tSclera: { value: this.scleraBake.texture },
      tNoise: { value: makeNoiseTexture() },
    };
    this.material = new THREE.ShaderMaterial({
      vertexShader: eyeVertex,
      fragmentShader: eyeFragment,
      depthTest: false,
      depthWrite: false,
      uniforms: this.uniforms,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.scene.add(this.quad);
    this.fibreMesh.frustumCulled = false;
    this.fibreScene.add(this.fibreMesh);
    this.veinMesh.frustumCulled = false;
    this.veinScene.add(this.veinMesh);
    this.veinBake.texture.anisotropy = 8;
    this.fibreBake.texture.anisotropy = 8;
    this.skinBake.texture.anisotropy = 8;
    this.scopeTarget.texture.anisotropy = 8; // the scope's flare reads long thin slivers of the picture
    this.setPreset('hazel');
    this.setLook(DEFAULT_LOOK);
  }

  /**
   * The camera that films the eye, as it is set now: how far up it looks at the eye and how far round
   * to the side it stands (degrees, from where it has always been: 0 and 0 is the picture as it was),
   * and its framing on the machine's screen (how much it takes in, where across and how high it is
   * aimed, and how much of the way it goes after the iris). For trying angles out: see setEyeCamera.
   *
   * The ball of the eye is a real one, and the camera's rays are turned to meet it from where the
   * camera is. The eye is taken to be on the lens still, so the ball itself looks much the same from
   * anywhere: what an angle changes is where the lids and the skin stand round it. Those are drawn
   * flat, on the ball; they are moved to where they would be seen, and squeezed as they would be, but
   * nothing of them stands out toward the camera, so a large angle shows them up.
   */
  readonly eyeCamera = {
    up: 0,
    round: 0,
    takesIn: MONITOR_TAKES_IN,
    across: PUPIL_AT,
    high: MONITOR_AIM_Y,
    follows: MONITOR_FOLLOWS,
  };

  /**
   * How much further up at the eye the lens is looking, and how much further round, than where it was
   * set (eyeCamera), because the eye has left its place and the arm has gone after it: in degrees.
   */
  private readonly after = { up: 0, round: 0 };

  /** The eye has left its place, and the lens looks at it from this much further below and to one side (degrees). */
  setFollowing(up: number, round: number): void {
    if (Math.abs(up - this.after.up) < 0.01 && Math.abs(round - this.after.round) < 0.01) return;
    this.after.up = up;
    this.after.round = round;
    this.setEyeCamera();
  }

  /**
   * How far the lens's framing goes after the iris when the eye turns: all the way it ordinarily does (1),
   * for a subject sitting with their eye on the lens as they were told; not at all (0) for one who has got
   * up and is looking somewhere else. (Followed, a turned eye is put back in the middle of the picture, and
   * an eye in the middle of the picture is looking at whoever is looking at the picture. Left where it has
   * gone, the pupil stands off to one side with the white showing, and is plainly on something else.)
   */
  onLens = 1;

  /** Put the eye's camera at an angle (and framing): any of eyeCamera's figures. */
  setEyeCamera(to: Partial<EyeRenderer['eyeCamera']> = {}): void {
    Object.assign(this.eyeCamera, to);
    const u = this.uniforms;
    const looksUp = this.eyeCamera.up + this.after.up;
    // (from below: it looks up. From round to one side: it looks back across.)
    const turn = new THREE.Matrix4()
      .makeRotationY(THREE.MathUtils.degToRad(this.eyeCamera.round + this.after.round))
      .multiply(new THREE.Matrix4().makeRotationX(THREE.MathUtils.degToRad(looksUp)));
    (u.uCam.value as THREE.Matrix3).setFromMatrix4(turn);
    // (The upper lashes stand out toward the lens as they climb: about as far out as up. So from below
    // more of their length is seen, and from above less. 1.16 is what it has always been, square on.)
    const up = THREE.MathUtils.degToRad(looksUp);
    (u.FROM_BELOW.value as THREE.Vector2).y = 1.16 * Math.max(0.4, Math.cos(up) + LASHES_STAND_OUT * Math.sin(up));
    // (the light on the eye goes where the lens goes: it is the picture's light, not the room's)
    (u.uLampDir.value as THREE.Vector3).copy(EYE_LIGHT).applyMatrix3(u.uCam.value as THREE.Matrix3);
  }

  /** Match the texture to how large the screen appears, so no pixels are wasted. */
  setHeight(height: number): void {
    const h = Math.max(256, Math.round(height / 64) * 64);
    if (h === this.target.height) return;
    this.target.setSize(Math.round(h * MONITOR_ASPECT), h);
  }

  /** Bring the eye up to date with the subject and the room. */
  update(frame: EyeFrame): void {
    const u = this.uniforms;
    const { bio, lights, smoke } = frame;
    // The lids go up and down with the eye, but not as fast: the eye is where it is going in a
    // fortieth of a second, and lids that went with it jumped with every glance, so that the whole
    // opening was seen to twitch. They come after it over a sixth of a second or so.
    const since = Math.min(Math.max(frame.time - (u.uTime.value as number), 0), 0.25);
    u.uLidFollow.value += (bio.gazeY - (u.uLidFollow.value as number)) * (1 - Math.exp(-since / LIDS_FOLLOW));
    u.uTime.value = frame.time;
    // (drawn as large as it is at this subject's age: the instruments read the response, which is the sim's own)
    u.uPupil.value = bio.pupil * this.pupilScale;
    u.uBlink.value = bio.blink;
    u.uBlush.value = bio.blush;
    (u.uGaze.value as THREE.Vector2).set(bio.gazeX, bio.gazeY);
    (u.uHead.value as THREE.Vector2).set(bio.headX, bio.headY);
    u.uHeadScale.value = bio.headScale;
    u.uHeadRoll.value = bio.headRoll;
    // the eyes widen a touch as the response peaks, and narrow against smoke
    // (and they close a good way against a light shone in them)
    u.uLidLift.value = 0.035 * bio.response - 0.05 * smoke - 0.2 * bio.wince;
    u.uTears.value = Math.min(1, bio.tears + 0.3 * smoke);
    u.uSmoke.value = smoke;
    u.uSmokeRise.value = frame.smokeRise ?? 1;
    // the face around the eye: smoke makes anyone squint
    u.uSquint.value = Math.min(1, bio.squint + 0.5 * smoke + 0.8 * bio.wince);
    u.uBrow.value = bio.brow;
    u.uTremor.value = bio.tremor;
    u.uSweat.value = bio.sweat;
    // each beat arrives as a quick swell and a slower ebb
    u.uPulse.value = Math.exp(-6 * bio.heartPhase) * (1 - Math.exp(-40 * bio.heartPhase));
    // (A shut lid faces the light square on, as the wet ball under it did not, and would flash out pale
    // against the skin round it: the light is held down for the moment it is shut.)
    const shut = Math.min(Math.max(bio.blink, 0), 1);
    this.lidDims = 1 - 0.5 * shut * shut * (3 - 2 * shut);
    this.setLights(lights, frame.ember);
  }

  get texture(): THREE.Texture {
    return this.target.texture;
  }

  setPreset(name: string): void {
    const p = IRIS_PRESETS[name] ?? IRIS_PRESETS.hazel;
    const u = this.uniforms;
    (u.uColInner.value as THREE.Vector3).fromArray(p.inner);
    (u.uColOuter.value as THREE.Vector3).fromArray(p.outer);
    (u.uColRim.value as THREE.Vector3).fromArray(p.rim);
    u.uIrisGlow.value = p.glow ?? 0;
    this.stale.fibres = this.stale.sclera = true;
  }

  /** The pattern of this particular eye: fibres, flecks, veins. */
  setSeed(seed: number): void {
    this.uniforms.uSeed.value = seed;
    const { own, loose, stray } = ownNumbers(seed);
    (this.uniforms.uOwn.value as THREE.Vector4).fromArray(own);
    this.uniforms.uLoose.value = loose;
    (this.uniforms.uStray.value as THREE.Vector3[]).forEach((strand, i) => strand.fromArray(stray[i]));
    this.stale.fibres = this.stale.sclera = true;
  }

  /** Redraw whichever baked textures the current eye needs and does not have. */
  private bake(renderer: THREE.WebGLRenderer): void {
    if (!this.stale.sclera && !this.stale.fibres && !this.stale.skin) return;
    const u = this.uniforms;
    const prev = renderer.getRenderTarget();
    const draw = (material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget) => {
      this.quad.material = material;
      renderer.setRenderTarget(target);
      renderer.render(this.scene, this.camera);
    };
    if (this.stale.sclera) {
      this.scleraBakeMaterial.uniforms.uSeed.value = u.uSeed.value;
      draw(this.scleraBakeMaterial, this.scleraBake);
      this.stale.sclera = false;
    }
    if (this.stale.skin) {
      draw(this.skinBakeMaterial, this.skinBake);
      this.stale.skin = false;
    }
    if (this.stale.fibres) {
      this.bakeFibres(renderer);
      this.stale.fibres = false;
    }
    this.quad.material = this.material;
    renderer.setRenderTarget(prev);
  }

  /** Grow this subject's iris if it has not been grown yet, and draw it into the fibre texture. */
  private bakeFibres(renderer: THREE.WebGLRenderer): void {
    const u = this.uniforms;
    const seed = u.uSeed.value as number;
    if (seed !== this.grownSeed) {
      // the vessels in the white of the eye belong to the same eye, and are grown with it
      const veins = growVeins(seed);
      const vessels = new THREE.BufferGeometry();
      vessels.setAttribute('position', new THREE.BufferAttribute(veins.position, 2));
      vessels.setAttribute('aShape', new THREE.BufferAttribute(veins.shape, 3));
      vessels.setIndex(new THREE.BufferAttribute(veins.index, 1));
      vessels.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
      this.veinMesh.geometry.dispose();
      this.veinMesh.geometry = vessels;
      const clear = { color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() };
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(this.veinBake);
      renderer.clear();
      renderer.render(this.veinScene, this.camera);
      // and the veins of the lid over it
      const lid = growLidVeins(seed);
      const lidVessels = new THREE.BufferGeometry();
      lidVessels.setAttribute('position', new THREE.BufferAttribute(lid.position, 2));
      lidVessels.setAttribute('aShape', new THREE.BufferAttribute(lid.shape, 3));
      lidVessels.setIndex(new THREE.BufferAttribute(lid.index, 1));
      lidVessels.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
      this.veinMesh.geometry = lidVessels;
      renderer.setRenderTarget(this.lidVeinBake);
      renderer.clear();
      renderer.render(this.veinScene, this.camera);
      lidVessels.dispose();
      this.veinMesh.geometry = vessels;
      renderer.setClearColor(clear.color, clear.alpha);

      const grown = growIris(seed);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(grown.position, 2));
      geometry.setAttribute('aShape', new THREE.BufferAttribute(grown.shape, 3));
      geometry.setAttribute('aTint', new THREE.BufferAttribute(grown.tint, 4));
      geometry.setIndex(new THREE.BufferAttribute(grown.index, 1));
      // positions are pairs, not triples, so three.js cannot work out the bounds for itself
      geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.5, 0.5, 0), 2);
      this.fibreMesh.geometry.dispose();
      this.fibreMesh.geometry = geometry;
      this.grownSeed = seed;
      this.cords = grown.cords;
      this.placeSerial();
    }
    const fu = this.fibreMaterial.uniforms;
    fu.uSeed.value = seed;
    (fu.uColInner.value as THREE.Vector3).copy(u.uColInner.value as THREE.Vector3);
    (fu.uColOuter.value as THREE.Vector3).copy(u.uColOuter.value as THREE.Vector3);
    const floor = this.fibreFloorMaterial.uniforms;
    floor.uSeed.value = seed;
    (floor.uColOuter.value as THREE.Vector3).copy(u.uColOuter.value as THREE.Vector3);
    // (How much pigment lies over the strands is told from the eye's own colour: it is a brown eye by as
    // much as it is redder than it is blue. A light iris is bare strands; a brown one has pigment over them
    // like felt.)
    const outer = u.uColOuter.value as THREE.Vector3;
    fu.uPigment.value = floor.uPigment.value = THREE.MathUtils.clamp(
      (outer.x - outer.z) / Math.max(outer.x, outer.y, outer.z, 1e-3),
      0,
      1,
    );

    const autoClear = renderer.autoClear;
    renderer.setRenderTarget(this.fibreBake);
    renderer.autoClear = true;
    this.quad.material = this.fibreFloorMaterial;
    renderer.render(this.scene, this.camera); // clears, then lays the floor
    renderer.autoClear = false;
    for (const shift of [-1, 0, 1]) {
      fu.uShift.value = shift;
      renderer.render(this.fibreScene, this.camera);
    }
    renderer.autoClear = autoClear;
  }

  /** seed: the subject's own number, from which everything their file leaves unsaid is settled. */
  /** Give this eye a maker's serial number to carry (serial.ts), or none. show: paint where it is in bright pink, for finding it when building. */
  setSerial(mark: SerialMark | undefined, show = false): void {
    const u = this.uniforms;
    (u.tSerial.value as THREE.Texture | null)?.dispose();
    u.tSerial.value = mark ? serialTexture(mark.text) : null;
    (u.uSerial.value as THREE.Vector3).set(mark ? (mark.where === 'iris' ? 1 : 2) : 0, mark?.at ?? 0, show ? 1 : 0);
    this.serialMark = mark;
    this.placeSerial();
  }

  /** Where in the iris the middle of its serial number is, from the middle of the pupil (nowhere, if it has none, or is not grown yet). */
  serialAt(): { x: number; y: number } | undefined {
    const on = this.uniforms.uSerialOn.value as THREE.Vector4;
    if (!on.y) return undefined;
    const runs = this.uniforms.uSerialRuns.value as number[];
    const pupil = this.uniforms.uPupil.value as number;
    const angle = (runs[runs.length >> 1] - 0.5) * 2 * Math.PI,
      out = (pupil + (on.x + on.y / 2) * (1 - pupil)) * IRIS_RADIUS;
    return { x: out * Math.cos(angle), y: out * Math.sin(angle) };
  }

  private serialMark: SerialMark | undefined;
  private cords: readonly Cord[] = [];
  /**
   * Find the strand of this iris that its serial number is written along (if it has one, and it is in
   * the iris). The iris has to have been grown first: until it is, there is nowhere to write, and
   * nothing is written.
   */
  private placeSerial(): void {
    const u = this.uniforms;
    const line =
      this.serialMark?.where === 'iris' && this.grownSeed === (u.uSeed.value as number)
        ? serialLine(this.cords, this.serialMark.at)
        : undefined;
    const on = u.uSerialOn.value as THREE.Vector4;
    if (!line) {
      on.set(0, 0, 0, 0);
      return;
    }
    on.set(line.from, line.long, line.half, line.height);
    const runs = u.uSerialRuns.value as number[];
    line.runs.forEach((at, i) => (runs[i] = at));
  }

  /** Who is passing the door just now, and how each is built, for its reflection in the eye: see Corridor.inThePane. */
  setPassing(passing: ReadonlyArray<readonly number[]>): void {
    const held = this.uniforms.uPassing.value as THREE.Vector4[];
    const builds = this.uniforms.uBuilds.value as THREE.Vector2[];
    held.forEach((who, i) => {
      const [x = 0, top = 0, stride = 0, going = 0, stout = 1, coat = 0] = passing[i] ?? [];
      who.set(x, top, stride, going);
      builds[i].set(stout, coat);
    });
  }

  /** How large this subject's pupil is drawn beside the sim's figure: see EyeLook.pupilScale. */
  private pupilScale = 1;

  setLook(given: EyeLook, seed = 0): void {
    const look = individualLook(given, seed);
    const u = this.uniforms;
    (u.uSkin.value as THREE.Vector3).fromArray(look.skin);
    u.uAge.value = look.age;
    u.uLiner.value = look.liner;
    u.uBloodshot.value = look.bloodshot;
    u.uTilt.value = look.tilt;
    u.uOpen.value = look.openness * LIDS_OPEN;
    u.uBrowBush.value = look.brows;
    u.uRound.value = look.roundness;
    u.uHood.value = look.hooded;
    (u.uLidCut.value as THREE.Vector4).set(look.fold, look.crease, look.creaseHeight, look.lowerCurve);
    u.uEyeLong.value = look.eyeLength;
    (u.uUnder.value as THREE.Vector3).set(look.circles, look.bags, look.creases);
    this.setGlasses(look.glasses);
    this.pupilScale = look.pupilScale;
    u.uShadow.value = look.shadow;
    (u.uShadowCol.value as THREE.Vector3).fromArray(look.shadowColor);
    u.uLash.value = look.lashes;
    // (lashes are drawn as they grow; and by as much as they are painted, curled)
    u.uLashCurl.value = look.lashes;
    u.uVeinReach.value = look.veinReach;
    (u.uLashCol.value as THREE.Vector3).fromArray(look.lashColor);
    (u.uLashForm.value as THREE.Vector3).set(look.lashDensity, look.lashLength, look.lowerLashes);
    (u.uFlesh.value as THREE.Vector3).set(look.caruncleSize, look.fleshDepth, look.fleshGrain);
    (u.uSkinForm.value as THREE.Vector4).set(look.pores, look.sheen, look.underEye, look.freckles);
    (u.uWhite.value as THREE.Vector3).fromArray(look.whiteTone);
    (u.uMascara.value as THREE.Vector3).fromArray(look.mascaraColor);
    (u.uLowerLine.value as THREE.Vector4).set(...look.linerColor, look.lowerLiner);
  }

  /**
   * Give the eye the view out of the window to reflect: a picture of what is
   * outside at this moment, clear sky the colour of the city's glow (see
   * WindowView.ts). Until it is given one it reflects an empty sky.
   */
  setWindowView(view: THREE.Texture): void {
    this.uniforms.tWindow.value = view;
  }

  /** Light the eye from the room's current lighting. ember: 0..1 glow of a cigarette. */
  setLights(light: LightState, ember: number): void {
    const u = this.uniforms;
    // The cinematic eye is lit by its own soft light first (see EYE_LIGHT), and the room only fills in its
    // shadows: the window is a long way off. (The window is as bright
    // as ever where the eye mirrors it; it is what it sheds on the face that is little.)
    const fill = this.fill;
    (u.uKeyCol.value as THREE.Vector3).set(1.3, 1.22, 1.1).multiplyScalar(light.key * fill);
    const sweepDir = (u.uSweepDir.value as THREE.Vector3).set(light.sweepX * 0.85, 0.28, 0.6).normalize();
    const sweepCol = (u.uSweepCol.value as THREE.Vector3).set(0.95, 1.02, 1.12).multiplyScalar(light.sweep);
    // The police's beams, when one is in the room: red or blue on the face, from where the flyer is
    // (the way to it from the eye, as the lens has that). They share the passing flyer's light, which
    // is seldom there at the same moment: the two are added, and come from between the two.
    const police = light.police;
    const flash = Math.max(police[0], police[1], police[2]);
    if (flash > 1e-3) {
      const from = asTheLensHasIt(inTheEyesPicture(this.policeFrom.fromArray(light.policeFrom)));
      // (never from behind the face: a flyer far round to one side still lights the side of it)
      from.z = Math.max(from.z, 0.15);
      from.normalize();
      const was = 0.3 * sweepCol.x + 0.5 * sweepCol.y + 0.2 * sweepCol.z;
      // (less of it while the flyer is behind the wall: what is mirrored in an eye is what can be seen)
      const onFace = POLICE_ON_FACE * (POLICE_BEHIND_WALL + (1 - POLICE_BEHIND_WALL) * light.policeOpen);
      const is = onFace * (0.3 * police[0] + 0.5 * police[1] + 0.2 * police[2]);
      sweepDir.multiplyScalar(was).addScaledVector(from, Math.max(is, 1e-4)).normalize();
      sweepCol.x += onFace * police[0];
      sweepCol.y += onFace * police[1];
      sweepCol.z += onFace * police[2];
    }
    // And on the side the light does not reach, a very little green-blue, steadily: it is all there is on that
    // side of the eye. (It shares the passing flyer's light, as the police's beams do: the two are added,
    // and come from between the two.)
    if (this.softFill > 0) {
      const was = 0.3 * sweepCol.x + 0.5 * sweepCol.y + 0.2 * sweepCol.z;
      const is = this.softFill * (0.3 * 0.3 + 0.5 * 0.6 + 0.2 * 0.52);
      sweepDir.multiplyScalar(was).addScaledVector(EYE_FILL_FROM, Math.max(is, 1e-4)).normalize();
      sweepCol.x += 0.3 * this.softFill;
      sweepCol.y += 0.6 * this.softFill;
      sweepCol.z += 0.52 * this.softFill;
    }
    (u.uAmbient.value as THREE.Vector3).fromArray(light.ambient).multiplyScalar(fill);
    (u.uEmberCol.value as THREE.Vector3).set(1.6, 0.62, 0.2).multiplyScalar(ember);
    // (a cool light, white with blue in it; and the light overhead, much the same, and steady)
    (u.uLampCol.value as THREE.Vector3).set(0.8, 0.92, 1.0).multiplyScalar(this.lamp * this.lidDims);
    (u.uTopCol.value as THREE.Vector3).set(0.82, 0.89, 1.0).multiplyScalar(this.overhead * this.lidDims);
    u.uBlinds.value = light.blinds;
    u.uSweepX.value = light.sweepX;
  }

  /** Point the eye's camera: the picture's centre and how much it takes in (1 is the machine's own framing). */
  private aim(width: number, height: number, x: number, y: number, scale: number): void {
    const u = this.uniforms;
    u.uAspect.value = width / height;
    u.uPx.value = (2 * scale) / (height * IRIS_RADIUS);
    (u.uFrame.value as THREE.Vector3).set(x, y, scale);
  }

  private readonly policeFrom = new THREE.Vector3();

  private pose(): Pose {
    const u = this.uniforms;
    const gaze = u.uGaze.value as THREE.Vector2;
    const head = u.uHead.value as THREE.Vector2;
    return {
      gazeX: gaze.x,
      gazeY: gaze.y,
      headX: head.x,
      headY: head.y,
      headScale: u.uHeadScale.value as number,
      headRoll: u.uHeadRoll.value as number,
      blink: u.uBlink.value as number,
      pupil: u.uPupil.value as number,
      lidLift: u.uLidLift.value as number,
    };
  }

  private setPose(p: Pose): void {
    const u = this.uniforms;
    (u.uGaze.value as THREE.Vector2).set(p.gazeX, p.gazeY);
    (u.uHead.value as THREE.Vector2).set(p.headX, p.headY);
    u.uHeadScale.value = p.headScale;
    u.uHeadRoll.value = p.headRoll;
    u.uBlink.value = p.blink;
    u.uPupil.value = p.pupil;
    u.uLidLift.value = p.lidLift;
  }

  /**
   * The scope: the eye alone, filling the canvas, as seen through the machine's
   * lens rather than on its screen, and filmed: the shutter is open for half of
   * each frame, so a darting eye or a blink is smeared; the lens is sharp at
   * one depth only; bright points flare.
   */
  /**
   * How bright the light on the eye is (see EYE_LIGHT): 0 off. It is a dim one. The eye is not lit hard from
   * close by: most of what is on it comes down from overhead, soft, and this gives it its lit side.
   */
  lamp = 0.4;
  /** How bright the light over the subject's head is on the eye: 0 off. It is what throws the upper lid's shadow down the eye. */
  overhead = 1;
  /** How much green-blue light there is on the eye's other side, from low on the picture's left: 0 none. */
  softFill = 0.07;
  /** How much of the light is kept while the lid is shut (set each frame, from the blink). */
  private lidDims = 1;
  /**
   * How much of the room's own light (the window's, and the glow of the room) falls on the
   * cinematic eye beside the lamp's: 1 as much as the room has, less to leave the lamp the
   * main light. A searchlight in the window is not held back: that floods everything.
   */
  fill = 0.065;

  /** How much of the pan last asked of the scope it could use. */
  readonly scopePan = { x: 0, y: 0 };

  // The scope's focus. The lens is focused on whatever is in the middle of the eyepiece: put a lash
  // there, or the corner of the eye, and that is what comes sharp, and the iris behind it goes soft.
  // It does not do it at once. The depth in the middle of the picture is looked up a few times a
  // second, and the focus goes after it over most of a second, as a hand on a focus ring would.
  private focusFound = FOCUS_DEPTH;
  private focusAt = FOCUS_DEPTH;
  private focusAsked = -1;
  private focusPending = false;
  private readonly focusPixel = new Uint16Array(4);

  /** Where the scope's focus has got to, having looked (now and then) at how far off the middle of its picture is. */
  private focusOn(renderer: THREE.WebGLRenderer, size: THREE.Vector2, time: number, dt: number): number {
    if (!this.focusPending && Math.abs(time - this.focusAsked) > FOCUS_LOOKS) {
      this.focusAsked = time;
      this.focusPending = true;
      // (the eyepiece is centred in the picture)
      const x = Math.round(size.x * 0.5);
      const y = Math.round(size.y * 0.5);
      void renderer
        .readRenderTargetPixelsAsync(this.scopeTarget, x, y, 1, 1, this.focusPixel)
        .then(() => {
          const depth = THREE.DataUtils.fromHalfFloat(this.focusPixel[3]);
          if (Number.isFinite(depth) && depth > 0.2) this.focusFound = THREE.MathUtils.clamp(depth, 0.5, 3.5);
        })
        .catch(() => undefined)
        .finally(() => (this.focusPending = false));
    }
    this.focusAt += (this.focusFound - this.focusAt) * (1 - Math.exp(-dt / FOCUS_FOLLOWS));
    return this.focusAt;
  }

  /** How many drawings of the eye the scope's pictures may have, by how well it has been keeping up (shutter.ts). */
  private readonly shutter = new ShutterBudget(6);
  /** How many drawings of the eye were in the scope's last picture. */
  scopeDrew = 1;

  /**
   * The scope's last picture came so long after the one before (took, ms) when it was meant to come after
   * so long (meant): so that the next is given no more drawings of the eye than there is time for.
   * now: the time, in seconds. rested: this is the first picture since the scope was taken up.
   */
  scopeTook(took: number, meant: number, now: number, rested = false): void {
    if (rested) this.shutter.rest();
    else this.shutter.frame(took, meant, this.scopeDrew, now);
  }

  /** How many drawings of the eye the scope may have at the moment (for looking at). */
  get scopeDrawings(): number {
    return Math.min(this.motionSamples, this.shutter.allowed);
  }

  /**
   * Where the pupil is in the eye's picture just now, and how big, in the picture's own units; and where
   * the middle of that picture is. (For asking what stands between it and the lens: see EyeSmoke.hides.)
   */
  pupilSeen(): { at: { x: number; y: number }; radius: number; frame: { x: number; y: number } } {
    const now = this.pose();
    const frame = this.uniforms.uFrame.value as THREE.Vector3;
    return {
      at: {
        x: now.headX + (PUPIL_AT + now.gazeX * this.onLens) * now.headScale,
        y: now.headY + now.gazeY * this.onLens * now.headScale,
      },
      radius: now.pupil * IRIS_RADIUS * now.headScale,
      frame: { x: frame.x, y: frame.y },
    };
  }

  renderScope(renderer: THREE.WebGLRenderer, shot: ScopeShot): void {
    this.bake(renderer);
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    if (this.scopeTarget.width !== size.x || this.scopeTarget.height !== size.y) {
      this.scopeTarget.setSize(size.x, size.y);
      this.flareTarget.setSize(Math.ceil(size.x / 8), Math.ceil(size.y / 3));
    }
    const u = this.uniforms;
    const now = this.pose();
    // Wide, the whole eye sits clear of the examiner's panels. Close in, the lens follows the iris,
    // and the examiner can move it about within what the wide view takes in.
    // (the lens goes after the iris only while the eye is on it: see onLens)
    const irisX = now.headX + (PUPIL_AT + now.gazeX * this.onLens) * now.headScale;
    const irisY = now.headY + now.gazeY * this.onLens * now.headScale;
    const framed = scopeFraming(shot.zoom, size.x / size.y, { x: irisX, y: irisY }, shot.pan, shot.free);
    this.scopePan.x = framed.panX;
    this.scopePan.y = framed.panY;
    const { x, y, scale } = shot.lens ? { x: irisX, y: irisY, scale: shot.lens.off * shot.lens.wide } : framed;
    this.aim(size.x, size.y, x, y, scale);
    u.uLensNear.value = shot.lens ? 1 / shot.lens.off : 0;
    const pixelsPerUnit = size.y / (2 * scale);

    // The shutter: draw the eye at each of several moments since the last frame, and add them up.
    const time = u.uTime.value as number;
    const sinceLast = THREE.MathUtils.clamp(time - this.lastScopeTime, 0, 0.1);
    const from = this.lastPose !== undefined && time - this.lastScopeTime < 0.1 ? this.lastPose : now;
    // (as many drawings as the movement wants, and no more than the machine has been keeping up with: see scopeTook)
    const steps = moments(
      drawingsFor(travel(from, now, pixelsPerUnit), Math.min(this.motionSamples, this.shutter.allowed)),
    );
    this.scopeDrew = steps.length;
    const material = this.material;
    const previous = {
      target: renderer.getRenderTarget(),
      autoClear: renderer.autoClear,
      clearColor: renderer.getClearColor(new THREE.Color()),
      clearAlpha: renderer.getClearAlpha(),
    };
    material.blending = THREE.CustomBlending;
    material.blendEquation = THREE.AddEquation;
    material.blendSrc = material.blendDst = THREE.OneFactor;
    material.blendSrcAlpha = material.blendDstAlpha = THREE.OneFactor;
    renderer.setRenderTarget(this.scopeTarget);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.autoClear = false;
    u.uWeight.value = 1 / steps.length;
    for (const t of steps) {
      this.setPose(between(from, now, t));
      renderer.render(this.scene, this.camera);
    }
    this.setPose(now);
    u.uLensNear.value = 0;
    u.uWeight.value = 1;
    material.blending = THREE.NormalBlending;
    renderer.autoClear = previous.autoClear;
    renderer.setClearColor(previous.clearColor, previous.clearAlpha);
    this.lastPose = now;
    this.lastScopeTime = time;

    // The lens and the film. Only the cinematic eye records depth, so only it has a plane of focus.
    const su = this.scopeMaterial.uniforms;
    su.uAspect.value = size.x / size.y;
    su.uTime.value = time;
    su.uExposure.value = shot.exposure;
    su.uEyepiece.value = shot.lens?.eyepiece ?? 1;
    (su.uTexel.value as THREE.Vector2).set(1 / size.x, 1 / size.y);
    su.uFocus.value = this.focusOn(renderer, size, time, sinceLast) + shot.defocus;
    // The reticle: where the iris and the pupil are in the picture, as the lens has them, and how
    // big; how sharp the picture is; and whether the lid is in the way.
    this.reticleShown += ((this.reticle ? 1 : 0) - this.reticleShown) * (1 - Math.exp(-sinceLast / 0.12));
    su.uReticle.value = this.reticleShown;
    const irisSeen = (RETICLE.iris * IRIS_RADIUS * now.headScale) / scale;
    (su.uIrisAt.value as THREE.Vector3).set((irisX - x) / scale, (irisY - y) / scale, irisSeen);
    su.uPupilR.value = (RETICLE.pupil * now.pupil * IRIS_RADIUS * now.headScale) / scale;
    su.uPupilMm.value = 2 * now.pupil * IRIS_RADIUS * MM_PER_UNIT;
    su.uMm.value = now.headScale / (MM_PER_UNIT * scale);
    const offFocus = Math.abs(this.focusFound - (su.uFocus.value as number));
    su.uSharp.value = 1 - THREE.MathUtils.smoothstep(offFocus, 0.04, 0.3);
    su.uLidsShut.value = now.blink;
    su.uLock.value = this.tracking.locked ? 1 : 0;
    (su.uTaken.value as THREE.Vector3).set(this.tracking.x, this.tracking.y, this.tracking.r);
    su.uBlur.value = APERTURE * pixelsPerUnit;
    su.uSoftens.value = shot.soft ?? scopeSoftness(shot.zoom);
    su.uTaps.value = this.focusSamples;
    (this.flareMaterial.uniforms.uTexel.value as THREE.Vector2).set(1 / size.x, 1 / size.y);
    this.quad.material = this.flareMaterial;
    renderer.setRenderTarget(this.flareTarget);
    renderer.render(this.scene, this.camera);
    this.quad.material = this.scopeMaterial;
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
    this.quad.material = this.material;
    renderer.setRenderTarget(previous.target);
  }

  /** Draw the eye straight to the canvas, bypassing the scene. For inspecting the shader. */
  renderToScreen(renderer: THREE.WebGLRenderer, takesIn = 1, at?: { x: number; y: number }): void {
    this.bake(renderer);
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    // (takesIn: more than 1 stands back, to show the whole eye from corner to corner)
    // (at: where to look, for a close look at one part of it)
    this.aim(size.x, size.y, at?.x ?? (takesIn > 1 ? 0.16 : 0), at?.y ?? 0, takesIn);
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.bake(renderer);
    // The machine's screen is closer in than the lids need: the iris nearly fills it, and the bare
    // skin where a brow would be is out of the picture. So that a glance aside does not take the iris
    // off the screen, the picture goes half of the way after it.
    const now = this.pose();
    this.aim(
      this.target.width,
      this.target.height,
      this.eyeCamera.across * now.headScale +
        this.eyeCamera.follows * (now.headX + now.gazeX * this.onLens * now.headScale),
      this.eyeCamera.follows * (now.headY + now.gazeY * this.onLens * now.headScale) + this.eyeCamera.high,
      this.eyeCamera.takesIn,
    );
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(prev);
  }
}
