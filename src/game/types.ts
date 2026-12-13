import type { Manner } from './manner';
import type { Composure } from './patience';
import type { BlinkStyle, Nature, Temperament } from '../sim/model';
import type { EyeLook } from '../eye/EyeRenderer';
import type { VoiceSpec } from '../voice/types';

/** The ways of letting smoke out of the mouth (see Breath.ts). */
export type SmokingManner = 'plain' | 'nervous' | 'idle';

/** What the examiner is shown about a subject. Shared by client and server. */
export interface PublicCharacter {
  id: string;
  name: string;
  age: number;
  occupation: string;
  /** Why this person is in the chair. */
  dossier: string;
  temperament: Temperament;
  iris: string;
  irisSeed: number;
  voice: VoiceSpec;
  /** Skin, age and make-up around the eye. */
  look: EyeLook;
  /** How likely this person is to be smoking during the interview, 0..1. */
  smokeChance: number;
  /**
   * How they smoke, where their file says: the way they let the smoke out (a nervous one in short hard puffs,
   * an idle one not blowing at all), whether they ever let it down through the nose, and whether they are the
   * sort to blow it at the machine's lens (the arrogant are: anybody will who is annoyed enough). Left unsaid, it
   * goes by their temperament, they do, and they are not.
   */
  smoking?: { manner?: SmokingManner; nose?: boolean; atLens?: boolean };
  /** Their own way of blinking. */
  blink: BlinkStyle;
  /**
   * Opening questions drawn from the subject's file: their work and their days.
   * They set the baseline, and give the examiner facts to check later.
   */
  interview: string[];
}

export interface Exchange {
  question: string;
  answer: string;
}

export interface AskRequest {
  characterId: string;
  nature: Nature;
  sophistication: number;
  history: Exchange[];
  question: string;
  /** The subject has a cigarette going. */
  smoker?: boolean;
  /** How they take being questioned. */
  manner?: Manner;
  /** A replicant that does not know it is one. */
  unaware?: boolean;
  /** How they are bearing up as this question is put. */
  composure?: Composure;
  /** They have had enough: no question, they end the interview and go. */
  leaving?: boolean;
}

export type QuestionCategory = 'calibration' | 'animal' | 'object' | 'social' | 'memory' | 'moral';

export interface Rating {
  /** 0 = neutral calibration question, 1 = as provoking as the test gets. */
  intensity: number;
  category: QuestionCategory;
  /** 'model' when Claude rated it, 'heuristic' when the offline fallback did. */
  source: 'model' | 'heuristic' | 'preset';
}

/** One line of the newline-delimited JSON stream from /api/ask. */
export type AskEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; offline: boolean; reason?: string }
  | { type: 'error'; message: string };

/** What the case file says once the verdict is in. */
export interface Debrief {
  headline: string;
  detail: string;
}

export const MAX_QUESTION_LENGTH = 400;
export const MAX_HISTORY = 40;
