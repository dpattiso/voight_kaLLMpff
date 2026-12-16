import { clamp, gaussian, lerp, type Rng } from './rng';

export type Nature = 'human' | 'replicant';

/**
 * How the subject carries themselves. Temperament shifts baselines and adds
 * noise for humans and replicants alike, so on its own it is never a tell:
 * it is what makes the real tells harder to read.
 */
export type Temperament = 'calm' | 'nervous' | 'sedated' | 'guarded';
export const TEMPERAMENTS: Temperament[] = ['calm', 'nervous', 'sedated', 'guarded'];

export interface SubjectProfile {
  nature: Nature;
  /** Replicants only. 0 = crude early model, 1 = the most advanced. Ignored for humans. */
  sophistication: number;
  temperament: Temperament;
}

/** The involuntary-response traits the Voight-Kampff test reads. */
export interface ResponseTraits {
  /** Seconds from the provoking phrase to the start of pupil dilation. */
  latency: number;
  latencyJitter: number;
  /** Extra pupil radius (fraction of iris) at a full-strength response. */
  dilationGain: number;
  /** Capillary flush added at a full-strength response. */
  blushGain: number;
  /** Seconds for the flush to develop. */
  blushTau: number;
  bpmGain: number;
  /** Seconds for the heart rate to settle again. */
  bpmRecovery: number;
  /** Amplitude of the idle iris oscillation. */
  flutter: number;
  /** 1 = response scales with how provoking the question is; 0 = same canned response to everything. */
  proportionality: number;
  /** Chance of producing no response at all. */
  missChance: number;
  /**
   * How much blinking answers to pressure. A person blinks more, and less
   * evenly, when rattled; a crude replicant blinks like a metronome whatever
   * is asked.
   */
  blinkReactivity: number;
  /**
   * Chance that a fully provoking phrase draws an involuntary flicker of
   * expression: a flinch of the lower lid, a flash of the brow. Too slight to
   * read on the machine's screen; the scope shows it.
   */
  microChance: number;
  /** Seconds from the phrase to that flicker. */
  microDelay: number;
  /** Seconds it is held. A real one is gone in a fifth of a second; one that is produced lingers. */
  microHold: number;
  /** How readily sustained pressure sets the lower lid trembling and brings out sweat. */
  strain: number;
  /**
   * How much the effort of saying something they know to be untrue opens the pupil, over and above what
   * the question did (as a share of a full response). A person's does, whatever the lie is about; a crude
   * replicant's does not, since nothing in it is working any harder.
   */
  lieLoad: number;
}

/** A person's own way of blinking, whatever they are feeling. */
export interface BlinkStyle {
  /** How often they blink at rest. 1 is average. */
  rate: number;
  /** 0..1: how readily one blink becomes a flurry of two or three. */
  flutter: number;
  /** 0..1: slow, heavy-lidded closures. */
  heavy: number;
}

export const DEFAULT_BLINK: BlinkStyle = { rate: 1, flutter: 0.12, heavy: 0.1 };

export interface ResponseModel extends ResponseTraits {
  profile: SubjectProfile;
  baseline: { pupil: number; blush: number; bpm: number; resp: number };
  gazeWander: number;
  blinkRate: number;
  /** How much the subject fidgets: head sway, resettling, glances. 1 is average. */
  restlessness: number;
  /** Unprompted arousal blips per second (nervous subjects). */
  spontaneousRate: number;
  blinkFlutter: number;
  blinkHeavy: number;
}

export const HUMAN_TRAITS: ResponseTraits = {
  latency: 0.3,
  latencyJitter: 0.05,
  dilationGain: 0.2,
  blushGain: 0.5,
  blushTau: 2.2,
  bpmGain: 26,
  bpmRecovery: 4,
  flutter: 0.012,
  proportionality: 1,
  missChance: 0,
  blinkReactivity: 1,
  microChance: 0.9,
  microDelay: 0.4,
  microHold: 0.13,
  strain: 1,
  lieLoad: 0.3,
};

/** The crudest replicant: slow, flat and rigid. */
export const BASIC_REPLICANT_TRAITS: ResponseTraits = {
  latency: 1.35,
  latencyJitter: 0.25,
  dilationGain: 0.07,
  blushGain: 0.05,
  blushTau: 5.5,
  bpmGain: 6,
  bpmRecovery: 14,
  flutter: 0.002,
  proportionality: 0.15,
  missChance: 0.3,
  blinkReactivity: 0.08,
  microChance: 0.1,
  microDelay: 1.5,
  microHold: 0.8,
  strain: 0.08,
  lieLoad: 0.03,
};

/**
 * Even the most advanced replicant closes only this much of the gap to human,
 * so a patient examiner can still find the tell.
 */
export const MAX_CONVERGENCE = 0.94;

/**
 * How much one person's flicker of expression differs from the next person's
 * (standard deviation, as a fraction). With the response run back at quarter
 * speed the examiner can time a flicker closely, so it is this spread, not the
 * difficulty of seeing it, that an advanced replicant hides in.
 */
export const MICRO_SPREAD = { delay: 0.16, hold: 0.28, chance: 0.1 };

const TRAIT_KEYS = Object.keys(HUMAN_TRAITS) as Array<keyof ResponseTraits>;

/** The difficulty curve: as sophistication rises, every tell converges on the human value. */
export function replicantTraits(sophistication: number): ResponseTraits {
  const k = clamp(sophistication, 0, 1) * MAX_CONVERGENCE;
  const out = {} as ResponseTraits;
  for (const key of TRAIT_KEYS) out[key] = lerp(BASIC_REPLICANT_TRAITS[key], HUMAN_TRAITS[key], k);
  return out;
}

export function buildModel(
  profile: SubjectProfile,
  rng: Rng = Math.random,
  blink: BlinkStyle = DEFAULT_BLINK,
): ResponseModel {
  const traits = profile.nature === 'human' ? { ...HUMAN_TRAITS } : replicantTraits(profile.sophistication);
  // No two people respond alike. This spread is what lets an advanced replicant
  // hide: its small remaining gap sits inside ordinary human variation.
  const vary = (sd: number) => clamp(1 + gaussian(rng) * sd, 0.55, 1.6);
  traits.latency *= vary(0.14);
  traits.dilationGain *= vary(0.15);
  traits.blushGain *= vary(0.22);
  traits.bpmGain *= vary(0.2);
  const m: ResponseModel = {
    ...traits,
    profile,
    baseline: {
      pupil: 0.36 + gaussian(rng) * 0.025,
      blush: clamp(0.18 + gaussian(rng) * 0.03, 0.05, 0.4),
      bpm: 68 + gaussian(rng) * 5,
      resp: 14 + gaussian(rng) * 1.5,
    },
    gazeWander: 0.035,
    blinkRate: blink.rate,
    restlessness: 1,
    spontaneousRate: 0,
    blinkFlutter: blink.flutter,
    blinkHeavy: blink.heavy,
  };
  // Faces differ as much as pulses do. Drawn after everything else so the
  // readings above come out the same as they always did for a given seed.
  m.microDelay *= vary(MICRO_SPREAD.delay);
  m.microHold *= vary(MICRO_SPREAD.hold);
  m.microChance = clamp(m.microChance * vary(MICRO_SPREAD.chance), 0, 1);
  switch (profile.temperament) {
    case 'nervous':
      m.baseline.bpm += 18;
      m.baseline.blush += 0.08;
      m.baseline.resp += 4;
      m.flutter *= 1.6;
      m.latencyJitter *= 1.5;
      m.gazeWander *= 2;
      m.blinkRate *= 1.6;
      m.blinkFlutter = Math.min(1, m.blinkFlutter + 0.2);
      m.restlessness = 1.8;
      m.spontaneousRate = 0.07;
      m.strain *= 1.6;
      break;
    case 'sedated':
      m.baseline.bpm -= 8;
      m.dilationGain *= 0.55;
      m.blushGain *= 0.55;
      m.bpmGain *= 0.55;
      m.latency += 0.22;
      m.flutter *= 0.6;
      m.blinkRate *= 0.65;
      m.blinkHeavy = Math.min(1, m.blinkHeavy + 0.45);
      m.restlessness = 0.55;
      m.microChance *= 0.6;
      m.microDelay += 0.15;
      m.strain *= 0.4;
      break;
    case 'guarded':
      m.blushGain *= 0.7;
      m.dilationGain *= 0.85;
      m.gazeWander *= 0.5;
      m.blinkRate *= 0.75;
      m.restlessness = 0.65;
      // a guarded face gives less away, but cannot hold back what it does not know it is doing
      m.microChance *= 0.75;
      m.strain *= 0.7;
      break;
    case 'calm':
      break;
  }
  return m;
}

export const MIN_DIFFICULTY = 1;
export const MAX_DIFFICULTY = 10;
const difficultyT = (d: number) => clamp((d - MIN_DIFFICULTY) / (MAX_DIFFICULTY - MIN_DIFFICULTY), 0, 1);

/**
 * Replicant sophistication fielded at difficulty 1..10. It climbs fast and then
 * flattens: crude models are so obvious that a straight line would leave most
 * levels easy and put the whole challenge into the last step. These values were
 * tuned against the reference examiner (see examiner.ts) so that reading the
 * instruments alone gets steadily less reliable from about level 6 upward.
 */
export const SOPHISTICATION_BY_DIFFICULTY = [0, 0.3, 0.5, 0.64, 0.74, 0.81, 0.87, 0.92, 0.96, 1];

/** Difficulty 1 fields crude replicants; difficulty 10 fields the most advanced. */
export function sophisticationForDifficulty(difficulty: number, rng: Rng = Math.random): number {
  const x = clamp(difficulty, MIN_DIFFICULTY, MAX_DIFFICULTY) - MIN_DIFFICULTY;
  const i = Math.min(SOPHISTICATION_BY_DIFFICULTY.length - 2, Math.floor(x));
  const base = lerp(SOPHISTICATION_BY_DIFFICULTY[i], SOPHISTICATION_BY_DIFFICULTY[i + 1], x - i);
  return clamp(base + gaussian(rng) * 0.03, 0, 1);
}

/** Roll a subject for a round. Harder rounds also bring more confounding temperaments. */
export function generateSubject(difficulty: number, rng: Rng = Math.random, nature?: Nature): SubjectProfile {
  const t = difficultyT(difficulty);
  const rolledNature: Nature = nature ?? (rng() < 0.5 ? 'human' : 'replicant');
  let temperament: Temperament = 'calm';
  if (rng() < 0.1 + 0.6 * t) temperament = TEMPERAMENTS[1 + Math.floor(rng() * 3)];
  return {
    nature: rolledNature,
    sophistication: rolledNature === 'replicant' ? sophisticationForDifficulty(difficulty, rng) : 0,
    temperament,
  };
}

/**
 * How much the instruments help the examiner.
 * 2: latency readout and response deltas. 1: latency readout only. 0: raw traces.
 */
export type AidLevel = 0 | 1 | 2;
export function aidLevelForDifficulty(difficulty: number): AidLevel {
  if (difficulty <= 3) return 2;
  if (difficulty <= 7) return 1;
  return 0;
}

/** Questions the examiner may ask before a verdict is forced. */
export function questionBudget(difficulty: number): number {
  return Math.round(lerp(30, 12, difficultyT(difficulty)));
}
