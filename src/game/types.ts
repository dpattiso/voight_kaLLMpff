import type { Nature, Temperament } from '../sim/model';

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
  /** Speech settings for the voice milestone. 1 is neutral. */
  voice: { pitch: number; rate: number };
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
