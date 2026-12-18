import { MAX_DIFFICULTY, MIN_DIFFICULTY, type Nature } from '../sim/model';

export type Outcome = 'human-cleared' | 'replicant-retired' | 'human-retired' | 'replicant-escaped';

export interface ScoreInput {
  truth: Nature;
  call: Nature;
  difficulty: number;
  asked: number;
  budget: number;
  /** The subject got up and left before the examiner was done. */
  walkedOut?: boolean;
  /** The subject brought out a weapon before it was over. */
  drew?: boolean;
  /** No verdict was given: the examiner told them they were free to go, and they went. (The call is then human.) */
  released?: boolean;
}

export interface ScoreResult {
  outcome: Outcome;
  correct: boolean;
  points: number;
  /** Line items that add up to points. */
  breakdown: Array<{ label: string; points: number }>;
}

/** Harder cases are worth more, in both directions. */
export const difficultyMultiplier = (difficulty: number) =>
  1 + (Math.min(MAX_DIFFICULTY, Math.max(MIN_DIFFICULTY, difficulty)) - 1) * 0.25;

/** What it costs, before the difficulty multiplier, to press a subject until they leave. */
export const WALKOUT_PENALTY = 40;
/** And to press one until they bring out a weapon, whether or not they then go. */
export const DREW_PENALTY = 20;

/**
 * Score a verdict. A correct call earns more the fewer questions it took; a
 * wrong call costs more than a right one earns, so guessing loses on average.
 * Retiring a human is the worst outcome.
 */
export function scoreVerdict({
  truth,
  call,
  difficulty,
  asked,
  budget,
  walkedOut,
  drew,
  released,
}: ScoreInput): ScoreResult {
  const mult = difficultyMultiplier(difficulty);
  const correct = truth === call;
  const outcome: Outcome =
    truth === 'human'
      ? correct
        ? 'human-cleared'
        : 'human-retired'
      : correct
        ? 'replicant-retired'
        : 'replicant-escaped';
  const breakdown: ScoreResult['breakdown'] = [];
  if (correct) {
    breakdown.push({ label: released ? 'Released a human' : 'Correct verdict', points: Math.round(100 * mult) });
    const unused = Math.max(0, 1 - asked / Math.max(1, budget));
    const efficiency = Math.round(50 * mult * unused);
    if (efficiency > 0) breakdown.push({ label: `Efficiency (${asked} of ${budget} questions)`, points: efficiency });
  } else if (outcome === 'human-retired') {
    breakdown.push({ label: 'Retired a human', points: -Math.round(200 * mult) });
  } else {
    breakdown.push({
      label: released ? 'Released a replicant' : 'Replicant walked free',
      points: -Math.round(160 * mult),
    });
  }
  // losing the subject is the examiner's failure, whatever the call
  if (walkedOut) breakdown.push({ label: 'Subject walked out', points: -Math.round(WALKOUT_PENALTY * mult) });
  // and so is an interview that ends with a weapon on the table
  if (drew) breakdown.push({ label: 'Subject drew a weapon', points: -Math.round(DREW_PENALTY * mult) });
  return { outcome, correct, points: breakdown.reduce((sum, b) => sum + b.points, 0), breakdown };
}

export interface Career {
  cases: number;
  correct: number;
  score: number;
  streak: number;
  bestStreak: number;
  humansRetired: number;
  replicantsEscaped: number;
}

export const emptyCareer = (): Career => ({
  cases: 0,
  correct: 0,
  score: 0,
  streak: 0,
  bestStreak: 0,
  humansRetired: 0,
  replicantsEscaped: 0,
});

export function applyResult(career: Career, result: ScoreResult): Career {
  const streak = result.correct ? career.streak + 1 : 0;
  return {
    cases: career.cases + 1,
    correct: career.correct + (result.correct ? 1 : 0),
    score: career.score + result.points,
    streak,
    bestStreak: Math.max(career.bestStreak, streak),
    humansRetired: career.humansRetired + (result.outcome === 'human-retired' ? 1 : 0),
    replicantsEscaped: career.replicantsEscaped + (result.outcome === 'replicant-escaped' ? 1 : 0),
  };
}

const RANKS: Array<[number, string]> = [
  [3000, 'Blade Runner, first grade'],
  [1500, 'Blade Runner'],
  [600, 'Senior examiner'],
  [150, 'Examiner'],
  [0, 'Probationer'],
  [-Infinity, 'Under review'],
];
export const rankFor = (score: number): string => RANKS.find(([min]) => score >= min)![1];

const STORAGE_KEY = 'vk-career';

export function loadCareer(storage: Pick<Storage, 'getItem'> = localStorage): Career {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    return raw ? { ...emptyCareer(), ...(JSON.parse(raw) as Partial<Career>) } : emptyCareer();
  } catch {
    return emptyCareer();
  }
}

export function saveCareer(career: Career, storage: Pick<Storage, 'setItem'> = localStorage): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(career));
  } catch {
    // storage unavailable (private mode): the career simply does not persist
  }
}
