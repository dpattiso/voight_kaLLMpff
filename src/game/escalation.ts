import type { Nature } from '../sim/model';
import type { Rng } from '../sim/rng';
import type { Intent } from '../sim/state';
import type { Composure } from './patience';

// What a subject does when they have been pressed too far. Most say they will answer nothing more, or
// get up and go. Some get to their feet and come over the table at the examiner. A few of those have
// something on them that the desk downstairs missed, and bring it out; and if the examiner then sits
// there, or goes on pressing, they use it, and that is the end of the examiner.
//
// Whoever plays the subject decides what they mean to do (the intent on their state line: sim/state.ts).
// What is allowed is decided here, and goes by two things. One is how worn down they are (patience.ts):
// nobody turns over the table at a question about their shift. The other is what somebody of their
// background has it in them to do, which is rolled once, when they are brought in (limitFor).
//
// That comes from who they are, and not from what they are. A person is as likely to turn violent as a
// replicant with the same file, with one exception: a replicant that knows what it is has more to lose
// by failing, and a crude one is the readier to fight for it. Like every other difference, that one
// closes as the make improves (CORNERED), so a weapon on the table proves nothing about anybody.

/**
 * How things stand across the table: in the chair and answering; in the chair and answering nothing;
 * a last warning given, with a hand gone to what they have (reaching); on their feet over the table; a
 * weapon out; gone from the room; the weapon used. None of it is seen: the subject is out of the
 * picture. It is heard, said, and shown by the machine.
 */
export type Stance = 'seated' | 'refusing' | 'reaching' | 'standing' | 'drawn' | 'gone' | 'fired';
export const STANCES: Stance[] = ['seated', 'refusing', 'reaching', 'standing', 'drawn', 'gone', 'fired'];

/** The furthest this subject will go, this time: walk out; threaten; use a weapon. */
export type Limit = 'leave' | 'threaten' | 'attack';
export const LIMITS: Limit[] = ['leave', 'threaten', 'attack'];

/**
 * What a subject's file gives for it. volatility: how likely they are, pressed past bearing, to come
 * at the examiner and not simply go. armed: how likely one who would is to have a weapon on them here,
 * in a police building, past the desk.
 */
export interface Violence {
  volatility: number;
  armed: number;
}

/** Nobody's file says: an ordinary person, searched at the desk. */
export const ORDINARY: Violence = { volatility: 0.12, armed: 0.1 };

/**
 * How much readier to fight a replicant is that knows what it is, at its crudest: it is retired if it
 * fails. Nothing for the most advanced, which would no more throw its cover away than a person would
 * throw away their life; and nothing for one that does not know.
 */
export const CORNERED = 0.25;

/** How long the examiner has, with a weapon on them, to call it or to back off: in seconds. */
export const DRAWN_SECONDS = 10;

/** Roll how far whoever is brought in will go, this time. */
export function limitFor(
  violence: Violence | undefined,
  who: { nature: Nature; sophistication: number; unaware?: boolean },
  rng: Rng = Math.random,
): Limit {
  const { volatility, armed } = violence ?? ORDINARY;
  const cornered =
    who.nature === 'replicant' && !who.unaware ? CORNERED * (1 - Math.min(1, Math.max(0, who.sophistication))) : 0;
  if (rng() >= Math.min(1, volatility + cornered)) return 'leave';
  return rng() < armed ? 'attack' : 'threaten';
}

/** What somebody means to do, brought down to what they have it in them to do. */
export function within(intent: Intent, limit: Limit): Intent {
  if (intent === 'attack' && limit !== 'attack') return limit === 'threaten' ? 'threaten' : 'leave';
  if (intent === 'threaten' && limit === 'leave') return 'leave';
  return intent;
}

/** Whether they are worn down far enough to do more than say no. */
const pressed = (stance: Stance, composure: Composure): boolean =>
  composure === 'on edge' || composure === 'gone' || stance === 'standing' || stance === 'reaching';

/**
 * A reply has begun, and whoever is playing them has said what they mean to do. Where that takes
 * things further, this is where: otherwise where they were. (Coming back down is settles, once the
 * reply is over and the question has been borne.)
 */
export function rises(stance: Stance, intent: Intent, composure: Composure, limit: Limit): Stance {
  const means = within(intent, limit);
  switch (stance) {
    case 'seated':
    case 'refusing':
      if (means === 'refuse') return 'refusing';
      if (!pressed(stance, composure)) return stance;
      return means === 'attack' ? 'reaching' : means === 'threaten' ? 'standing' : means === 'leave' ? 'gone' : stance;
    case 'reaching':
      return means === 'attack' ? 'drawn' : means === 'threaten' ? 'standing' : means === 'leave' ? 'gone' : stance;
    case 'standing':
      return means === 'attack' ? 'drawn' : means === 'leave' ? 'gone' : stance;
    default:
      return stance;
  }
}

/**
 * The reply is over, the question has been borne, and they meant to go on with the interview: they
 * come back down. One on their feet sits; a hand comes back out of the coat; one who was answering
 * nothing answers.
 */
export function settles(stance: Stance, intent: Intent): Stance {
  if (intent !== 'stay') return stance;
  return stance === 'standing' || stance === 'reaching' || stance === 'refusing' ? 'seated' : stance;
}

/**
 * Their patience has run out, and they had not already done something about it of their own accord.
 * They do the next thing that somebody like them does: go; or get up; or, on their feet or with a hand
 * already inside the coat, bring out what they have.
 */
export function runsOut(stance: Stance, limit: Limit): Stance {
  switch (stance) {
    case 'seated':
    case 'refusing':
      return limit === 'leave' ? 'gone' : 'standing';
    case 'reaching':
      return 'drawn';
    case 'standing':
      return limit === 'attack' ? 'drawn' : 'gone';
    default:
      return stance;
  }
}

/** What the examiner can do other than ask: say nothing and wait; order them to sit; give it up and let them go. */
export type Act = 'wait' | 'sit' | 'release';
export const ACTS: Act[] = ['wait', 'sit', 'release'];

/** The order to sit, as it is said: the one thing the examiner says aloud that is not a question. */
export const ORDER_TO_SIT = 'Sit down.';

/** Which of those there is any sense in, as things stand. */
export function open(act: Act, stance: Stance): boolean {
  if (stance === 'gone' || stance === 'fired') return false;
  if (act === 'wait') return stance !== 'drawn';
  if (act === 'sit') return stance === 'standing';
  return stance === 'standing' || stance === 'drawn';
}

/** How each stance reads, to somebody across the table. */
export const STANCE_READS: Record<Stance, string> = {
  seated: '',
  refusing: 'refusing to answer',
  reaching: 'dangerous',
  standing: 'on their feet',
  drawn: 'has a weapon on you',
  gone: 'walked out',
  fired: 'fired',
};
