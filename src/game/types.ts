import type { Noticed } from './outside';
import type { Manner } from './manner';
import type { Composure } from './patience';
import type { Act, Limit, Stance, Violence } from './escalation';
import type { BlinkStyle, Nature, Temperament } from '../sim/model';
import type { EyeLook } from '../eye/EyeRenderer';
import type { VoiceSpec } from '../voice/types';

/** The ways of letting smoke out of the mouth (see Breath.ts). */
export type SmokingManner = 'plain' | 'nervous' | 'idle';

/**
 * Somebody whose file has them smoking at least this often has cigarettes on them, whether or not they
 * came in with one alight: and may light one, if the interview brings them to it.
 */
export const CARRIES_FROM = 0.3;
export const carriesCigarettes = (smokeChance: number, alight: boolean): boolean =>
  alight || smokeChance >= CARRIES_FROM;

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
   * What their background gives for how this ends if they are pressed too far: how likely they are to come
   * at the examiner and not simply go, and how likely one who would is to have a weapon on them (escalation.ts).
   * Left unsaid, they are as likely as anybody.
   */
  violence?: Violence;
  /**
   * They have somewhere to be: how many minutes of questions they have said they can give, and what for.
   * They know how much of it is left at every question, say so more as it goes, and go when it is gone.
   */
  deadline?: { minutes: number; why: string };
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
  /** The subject came in with a cigarette going. */
  smoker?: boolean;
  /** How they take being questioned. */
  manner?: Manner;
  /** A replicant that does not know it is one. */
  unaware?: boolean;
  /** A replicant that knows what it is, and works on the examiner as one of its own: how well goes by its make (manner.ts). */
  familiar?: boolean;
  /**
   * A replicant that did not know what it was, and is coming to: how far it has come, 0 (not at all)
   * .. 4 (it knows). manner.ts: DOUBT.
   */
  doubt?: number;
  /** Seconds since the questions began: they know the time, as anybody does. */
  elapsed?: number;
  /**
   * Nothing was asked: they speak of their own accord, in a quiet moment. Of what is going on round them
   * (around), or of the time, which is running out on them (time).
   */
  aside?: 'around' | 'time';
  /** How they are bearing up as this question is put. */
  composure?: Composure;
  /** They have had enough: no question, they end the interview and go. */
  leaving?: boolean;
  /** The furthest they will go, this time (escalation.ts): it is part of who they are told they are. */
  limit?: Limit;
  /** How things stand across the table as this is put: in the chair, on their feet, and so on. */
  stance?: Stance;
  /** The examiner asked nothing, and did this: said nothing and waited, ordered them to sit, or gave it up and let them go. */
  act?: Act;
  /** They have had enough and do this about it, as leaving: no question. They get to their feet; or bring out what they have. */
  ending?: 'threaten' | 'draw';
  /** What has gone on round the interview that they would have noticed (outside.ts). */
  outside?: Noticed[];
}

export type QuestionCategory = 'calibration' | 'animal' | 'object' | 'social' | 'memory' | 'moral';

export interface Rating {
  /** 0 = neutral calibration question, 1 = as provoking as the test gets. */
  intensity: number;
  category: QuestionCategory;
  /** 'model' when Claude rated it, 'heuristic' when the offline fallback did. */
  source: 'model' | 'heuristic' | 'preset';
  /** It is no question: the examiner is telling the subject they are free to go (release.ts). */
  release?: boolean;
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
