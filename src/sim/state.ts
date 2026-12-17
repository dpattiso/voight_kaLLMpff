import { clamp } from './rng';

// What the subject feels, as whoever is playing them reports it.
//
// Every reply from the model begins with a line the game reads and never shows or speaks:
//
//   <<hit 0.6 | feeling fear | nerves 0.4 | anger 0.1 | lying no>>
//
// It is the subject's inside: how hard the question landed, what the jolt was, how wound up and how
// angry they are by now, and whether what they are about to say is something they know to be untrue.
// The model owns that. What the body does with it is the simulation's (SubjectSim.ts): a replicant
// that reports being shaken still answers late and flat, as far as its make allows. So what gives a
// subject away stays where it was, in the body, and nothing written here can leak it or fake it.
//
// One who smokes has two more things on the line:
//
//   <<hit 0.6 | feeling fear | nerves 0.4 | anger 0.1 | lying no | smoke long | urge 0.7>>
//
// what they do with the cigarette as the question lands, and how much they are at it by now. Those are
// theirs to do as they please, like the words: a habit, and no sign of what anybody is.
//
// And everybody has one thing more, which is what they mean to do about being questioned:
//
//   <<hit 0.9 | feeling anger | nerves 0.7 | anger 0.8 | lying no | intent threaten>>
//
// That is theirs to decide as well. How far it is allowed to go is the game's (game/escalation.ts):
// it goes by how worn down they are, and by what somebody of their background has it in them to do.

/** The main thing in the jolt a question gives. */
export type Feeling = 'none' | 'fear' | 'anger' | 'shame' | 'grief' | 'disgust' | 'amusement';
export const FEELINGS: Feeling[] = ['none', 'fear', 'anger', 'shame', 'grief', 'disgust', 'amusement'];

/**
 * What a smoker does with the cigarette as a question lands: nothing; a pull (an ordinary one, a long
 * slow one, or short hard ones); a pull, and the smoke sent at the machine's lens; puts it out; lights one.
 */
export type Smoke = 'no' | 'drag' | 'long' | 'quick' | 'lens' | 'stub' | 'light';
export const SMOKES: Smoke[] = ['no', 'drag', 'long', 'quick', 'lens', 'stub', 'light'];

/**
 * What they mean to do about being questioned: go on answering; answer nothing more; get up and go;
 * get up and threaten the examiner; go for a weapon.
 */
export type Intent = 'stay' | 'refuse' | 'leave' | 'threaten' | 'attack';
export const INTENTS: Intent[] = ['stay', 'refuse', 'leave', 'threaten', 'attack'];

export interface SubjectState {
  /** How hard this question landed, in the instant before they decided what to say: 0 not at all .. 1 as hard as anything could. */
  hit: number;
  feeling: Feeling;
  /** How wound up they are by now: 0 calm .. 1 barely holding together. Carries from one question to the next. */
  nerves: number;
  /** How angry they are with the examiner and the test, the same way. */
  anger: number;
  /** What they are about to say is something they know to be untrue. */
  lying: boolean;
  /** A smoker only: what they do with the cigarette now, before the words. */
  smoke?: Smoke;
  /** A smoker only: how much they are at the cigarette by now, 0 forgotten between the fingers .. 1 hardly out of the mouth. Carries like nerves. */
  urge?: number;
  /** What they mean to do about being questioned (left out: go on answering). */
  intent?: Intent;
}

/** The marks a state line is written between. */
export const STATE_OPEN = '<<';
export const STATE_CLOSE = '>>';
/** A state line is never longer than this: one that has not closed by then is not one. */
export const STATE_LONGEST = 160;
/** How far nerves and anger can move from one question to the next, whatever is reported. */
export const MOST_PER_TURN = 0.35;

/** Other words the model reaches for. */
const FEELING_ALIASES: Record<string, Feeling> = {
  neutral: 'none',
  nothing: 'none',
  calm: 'none',
  afraid: 'fear',
  scared: 'fear',
  dread: 'fear',
  panic: 'fear',
  anxiety: 'fear',
  angry: 'anger',
  rage: 'anger',
  irritation: 'anger',
  resentment: 'anger',
  contempt: 'anger',
  guilt: 'shame',
  embarrassment: 'shame',
  humiliation: 'shame',
  sadness: 'grief',
  sorrow: 'grief',
  loss: 'grief',
  pity: 'grief',
  revulsion: 'disgust',
  horror: 'disgust',
  amused: 'amusement',
  humour: 'amusement',
  humor: 'amusement',
};

const SMOKE_ALIASES: Record<string, Smoke> = {
  none: 'no',
  nothing: 'no',
  leave: 'no',
  leaves: 'no',
  yes: 'drag',
  pull: 'drag',
  puff: 'drag',
  slow: 'long',
  deep: 'long',
  hold: 'long',
  short: 'quick',
  hard: 'quick',
  fast: 'quick',
  nervous: 'quick',
  machine: 'lens',
  blow: 'lens',
  out: 'stub',
  crush: 'stub',
  extinguish: 'stub',
  lights: 'light',
  another: 'light',
  new: 'light',
};

const INTENT_ALIASES: Record<string, Intent> = {
  none: 'stay',
  no: 'stay',
  sit: 'stay',
  sits: 'stay',
  answer: 'stay',
  comply: 'stay',
  calm: 'stay',
  stall: 'refuse',
  silent: 'refuse',
  silence: 'refuse',
  lawyer: 'refuse',
  go: 'leave',
  walk: 'leave',
  out: 'leave',
  exit: 'leave',
  stand: 'threaten',
  threat: 'threaten',
  menace: 'threaten',
  draw: 'attack',
  weapon: 'attack',
  gun: 'attack',
  shoot: 'attack',
  fight: 'attack',
};

const YES = new Set(['yes', 'true', 'y', '1']);

/**
 * Read what is between the marks. Forgiving about how it is set out (a colon or an equals sign, commas
 * or bars or nothing between the parts, the parts in any order, words it does not know); but there has
 * to be a hit in it, since that is what it is for. Null if it is not a state line at all.
 */
export function parseState(inner: string): SubjectState | null {
  const found: Record<string, string> = {};
  for (const part of inner.matchAll(/([a-z]+)\s*[:=]?\s*(-?\d*\.?\d+|[a-z]+)/gi))
    found[part[1].toLowerCase()] ??= part[2].toLowerCase();
  const number = (key: string, otherwise: number): number => {
    const value = Number(found[key]);
    return Number.isFinite(value) ? clamp(value, 0, 1) : otherwise;
  };
  if (found.hit === undefined || !Number.isFinite(Number(found.hit))) return null;
  const named = found.feeling ?? 'none';
  const feeling = (FEELINGS as string[]).includes(named) ? (named as Feeling) : (FEELING_ALIASES[named] ?? 'none');
  const state: SubjectState = {
    hit: number('hit', 0),
    feeling,
    nerves: number('nerves', 0),
    anger: number('anger', 0),
    lying: YES.has(found.lying ?? 'no'),
  };
  // (the cigarette, where they have said: a word that is not one of the ways is no way)
  if (found.smoke !== undefined)
    state.smoke = (SMOKES as string[]).includes(found.smoke)
      ? (found.smoke as Smoke)
      : (SMOKE_ALIASES[found.smoke] ?? 'no');
  if (found.urge !== undefined && Number.isFinite(Number(found.urge))) state.urge = number('urge', 0);
  // (and what they mean to do: a word that is not one of the things there are to do is to go on as they were)
  if (found.intent !== undefined)
    state.intent = (INTENTS as string[]).includes(found.intent)
      ? (found.intent as Intent)
      : (INTENT_ALIASES[found.intent] ?? 'stay');
  return state;
}

/** A state line, as it is written. For the record of what was said, and for scripts. */
export function formatState(s: SubjectState): string {
  const n = (v: number) => clamp(v, 0, 1).toFixed(1);
  const smoking = `${s.smoke === undefined ? '' : ` | smoke ${s.smoke}`}${s.urge === undefined ? '' : ` | urge ${n(s.urge)}`}`;
  const means = s.intent === undefined ? '' : ` | intent ${s.intent}`;
  return `${STATE_OPEN}hit ${n(s.hit)} | feeling ${s.feeling} | nerves ${n(s.nerves)} | anger ${n(s.anger)} | lying ${s.lying ? 'yes' : 'no'}${smoking}${means}${STATE_CLOSE}`;
}

/**
 * Nerves and anger do not jump. Whatever is reported, they move no further from where they were than
 * MOST_PER_TURN: nobody goes from calm to barely holding together between one question and the next,
 * and a model that says so has lost its place.
 */
export function steady(was: SubjectState | undefined, now: SubjectState): SubjectState {
  const from = was ?? { nerves: 0.15, anger: 0 };
  const held = (before: number, after: number) => clamp(after, before - MOST_PER_TURN, before + MOST_PER_TURN);
  const next: SubjectState = { ...now, nerves: held(from.nerves, now.nerves), anger: held(from.anger, now.anger) };
  // (nor does anybody go from leaving it alone to one pull after another: where they have said before, it is held the same way)
  if (now.urge !== undefined && was?.urge !== undefined) next.urge = held(was.urge, now.urge);
  return next;
}

/**
 * Takes a reply as it arrives, a piece at a time, and gives back what of it is to be spoken: all of it
 * but the state line. The line is expected first, but is taken out wherever it is, and a second one is
 * taken out too (the first is the one that counts). Text is held back only while it might be the start
 * of a state line.
 */
export class StateReader {
  /** What the subject reported, once it has been read. */
  state: SubjectState | undefined;
  /** True once it is known whether this reply began with a state line: one was read, or words came first. */
  settled = false;
  private held = '';
  private spoke = false;

  /** More of the reply. Returns what can be spoken of it so far. */
  push(text: string): string {
    this.held += text;
    return this.take(false);
  }

  /** The reply is over. Returns whatever was still being held back. */
  end(): string {
    const out = this.take(true);
    this.settled = true;
    return out;
  }

  private take(final: boolean): string {
    let out = '';
    for (;;) {
      const open = this.held.indexOf(STATE_OPEN);
      if (open === -1) {
        // (a lone "<" at the very end may be the first half of the mark)
        const keep = !final && this.held.endsWith(STATE_OPEN[0]) ? 1 : 0;
        out += this.held.slice(0, this.held.length - keep);
        this.held = this.held.slice(this.held.length - keep);
        break;
      }
      out += this.held.slice(0, open);
      const rest = this.held.slice(open + STATE_OPEN.length);
      const close = rest.indexOf(STATE_CLOSE);
      const line = rest.indexOf('\n');
      // it ends at its closing mark; or, left unclosed, at the end of its line, or where it has run on too long
      const ends =
        close !== -1 && (line === -1 || close < line)
          ? { at: close, skip: STATE_CLOSE.length }
          : line !== -1
            ? { at: line, skip: 1 }
            : rest.length > STATE_LONGEST || final
              ? { at: rest.length, skip: 0 }
              : null;
      if (!ends) {
        this.held = this.held.slice(open);
        break;
      }
      const read = parseState(rest.slice(0, ends.at));
      if (read && !this.state) this.state = read;
      // (what was between the marks is never spoken, whether or not it could be read)
      this.held = rest.slice(ends.at + ends.skip);
      if (read) this.settled = true;
    }
    // the line is on a line of its own: what follows it begins with the words
    if (!this.spoke) out = out.replace(/^\s+/, '');
    if (out) {
      this.spoke = true;
      this.settled = true;
    }
    return out;
  }
}

/** A whole reply, taken apart: what was reported and what was said. */
export function readReply(reply: string): { state: SubjectState | undefined; spoken: string } {
  const reader = new StateReader();
  const spoken = reader.push(reply) + reader.end();
  return { state: reader.state, spoken };
}
