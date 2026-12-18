import { saysFreeToGo } from '../src/game/release';
import type { QuestionCategory, Rating } from '../src/game/types';

const STRONG =
  /\b(suffer|pain|hurt|cruel|bleed|wound|trap|drown|burn|starv|beat|whip|scream|cry|cries|crying|beg|retire|kill|dead|dying|die|death|betray|humiliat|asham|guilt|afraid|terrif|replicant|not human|lie to|lying)/i;
const MILD =
  /\b(remember|memory|mother|father|child|young|dream|love|alone|lonely|lost|secret|afraid|sorry|friend|animal|dog|cat|bird|horse|owl|insect|moth|beetle|spider|fish|photograph|letter|gift)/i;
const NEUTRAL =
  /\b(name|address|live|job|work|occupation|weather|eat|ate|breakfast|travel|room|age|old are you|how are you)\b/i;
const CATEGORY: Array<[RegExp, QuestionCategory]> = [
  [/\b(animal|dog|cat|bird|horse|owl|insect|moth|beetle|spider|fish|butterfly|wasp|tortoise)\b/i, 'animal'],
  [/\b(remember|memory|mother|father|child|young|dream|grew up)\b/i, 'memory'],
  [/\b(photograph|letter|watch|toy|piano|gift|keepsake)\b/i, 'object'],
  [/\b(friend|stranger|laugh|praise|party|colleague|neighbour|neighbor)\b/i, 'social'],
];

/**
 * Rough offline rating from keywords. Used when the model is unreachable, so
 * the instruments still react; the model's rating is far better.
 */
export function heuristicRating(question: string): Rating {
  const strong = (question.match(new RegExp(STRONG.source, 'gi')) ?? []).length;
  const mild = (question.match(new RegExp(MILD.source, 'gi')) ?? []).length;
  let intensity: number;
  if (strong === 0 && mild === 0) intensity = NEUTRAL.test(question) ? 0.05 : 0.2;
  else intensity = Math.min(0.9, 0.3 + 0.22 * strong + 0.08 * mild);
  const category = CATEGORY.find(([re]) => re.test(question))?.[1] ?? (intensity < 0.15 ? 'calibration' : 'moral');
  return { intensity, category, source: 'heuristic', release: saysFreeToGo(question) };
}
