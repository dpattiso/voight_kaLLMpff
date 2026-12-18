import { DAWNS, DOUBT, doubtStage, pickManner, unawareChance, worksOnExaminer, type Manner } from '../game/manner';
import { rises, settles, type Stance } from '../game/escalation';
import { keepable } from '../game/houseRules';
import { Patience } from '../game/patience';
import type { AskRequest, Exchange, PublicCharacter } from '../game/types';
import { EXAMINER_QUESTIONS, type Conversation, type ConversationTurn } from './conversations';
import { SUSPICION_THRESHOLD, scopeSuspicion, summarizeFlickers, suspicion, type FlickerSummary } from './examiner';
import { generateSubject, type Nature, type SubjectProfile } from './model';
import { seededRng } from './rng';
import { replayConversation, summarize } from './scripted';
import { formatState, readReply, steady, type SubjectState } from './state';

// The scripted examiner, and what it takes down.
//
// Whether a person and a replicant can still be told apart at a given level is the whole game, and it
// rests on two things that were tuned apart: the body (model.ts), and whoever plays the subject, who
// says at the head of every reply how hard the question landed (state.ts). The body was tuned against
// questions alone (examiner.ts). What the model says of itself moves it too, and nothing checked that.
//
// So: an examiner that asks the same questions of everybody, in the same order, and writes down every
// reply exactly as it came. That is done against the real model, seldom, and costs money (recordCase;
// scripts/record-interviews.mjs). What it takes down is kept (sim/recordings), and from then on costs
// nothing: it is put through the body as often as is wanted (separation), played in the room from the
// developer's console, and held to account by the tests.

/** An interview taken down from the real model: a written conversation, and who it was and when. */
export interface Recording extends Conversation {
  /** Which of the cast was in the chair, by the name on their file. */
  who: string;
  difficulty: number;
  manner: Manner;
  /** A replicant that did not know it was one; and whether it was one that comes to see it. */
  unaware: boolean;
  dawning: boolean;
  /** A replicant that knew, and worked on the examiner as one of its own. */
  familiar: boolean;
  /** They went before the questions were done: the turns stop where they did. */
  walkedOut: boolean;
  /** Which model played them, and the day it was taken. */
  model: string;
  taken: string;
}

/** Somebody to be brought in and questioned: everything that is rolled when a subject is seated. */
export interface Case {
  who: string;
  difficulty: number;
  subject: SubjectProfile;
  manner: Manner;
  unaware: boolean;
  dawning: boolean;
  familiar: boolean;
  smokes: boolean;
  /** What the rest of the luck in their interview goes by. */
  seed: number;
}

/**
 * Who is to be questioned: at each level, so many of the cast, and each of them twice over, once as a
 * person and once as a replicant. The same face both ways means that whatever tells them apart is what
 * they are and not who they are. Everything else is rolled as the game rolls it (Interview.newRound),
 * from the seed: the same seed is the same list.
 */
export function planCases(cast: readonly PublicCharacter[], levels: readonly number[], each: number, seed = 1): Case[] {
  const order = seededRng(seed * 7919 + 13);
  const shuffled = [...cast]
    .map((c) => ({ c, at: order() }))
    .sort((a, b) => a.at - b.at)
    .map((x) => x.c);
  const cases: Case[] = [];
  let next = 0;
  for (const difficulty of levels)
    for (let k = 0; k < each; k++) {
      const character = shuffled[next++ % shuffled.length];
      for (const nature of ['human', 'replicant'] as Nature[]) {
        const own = seed * 100003 + difficulty * 1009 + k * 31 + (nature === 'human' ? 0 : 1);
        const rng = seededRng(own);
        const subject = { ...generateSubject(difficulty, rng, nature), temperament: character.temperament };
        const made = nature === 'replicant';
        const manner = pickManner(subject.temperament, rng);
        const unaware = made && rng() < unawareChance(difficulty);
        const dawning = unaware && rng() < DAWNS;
        const familiar = made && !unaware && rng() < worksOnExaminer(subject.sophistication);
        const smokes = rng() < character.smokeChance;
        cases.push({ who: character.id, difficulty, subject, manner, unaware, dawning, familiar, smokes, seed: own });
      }
    }
  return cases;
}

/** Whoever plays the subject: given what the game would send, the whole reply, state line and all. */
export type Asks = (request: AskRequest) => Promise<string>;

/** A reply that cannot be kept (game/houseRules.ts) is asked for again, up to this many times. */
export const RETAKES = 3;

/** A take that can be kept: something was said (a reply that came to nothing is a spoiled take), and the house would print it. */
export const goodTake = (spoken: string): boolean => /[a-z]/i.test(spoken) && keepable(spoken);

/** About how long a question and its answer take, in seconds: the subject is told the time. */
const A_TURN_TAKES = 20;

/**
 * Put the examiner's questions to one subject, and take down what is said. It goes as an interview in
 * the game goes: the record of what has been said so far is sent with each question; what they report
 * of themselves is held to what a person's state could have come to since the last (state.ts); each
 * hard question wears at their patience, and brings one that is coming to see what it is a little
 * nearer. One who says they are going, or runs out of patience, goes, and the questions stop there.
 * Nobody here is armed and nobody gets up: that is escalation's business, and has its own scenarios.
 * A reply the house would not print is taken again, as a spoiled take is: what is kept goes in the repository.
 */
export async function recordCase(
  c: Case,
  ask: Asks,
  questions: ReadonlyArray<readonly [string, number]> = EXAMINER_QUESTIONS,
): Promise<{ turns: ConversationTurn[]; walkedOut: boolean }> {
  const patience = new Patience(c.manner, c.subject.temperament, c.difficulty, seededRng(c.seed + 5));
  const history: Exchange[] = [];
  const turns: ConversationTurn[] = [];
  let composure = patience.composure;
  let stance: Stance = 'seated';
  let state: SubjectState | undefined;
  let doubt = 0;
  for (const [i, [question, intensity]] of questions.entries()) {
    const request: AskRequest = {
      characterId: c.who,
      nature: c.subject.nature,
      sophistication: c.subject.sophistication,
      history: [...history],
      question,
      smoker: c.smokes,
      manner: c.manner,
      unaware: c.unaware,
      familiar: c.familiar,
      ...(c.dawning ? { doubt: doubtStage(doubt) } : {}),
      elapsed: i * A_TURN_TAKES,
      composure,
      limit: 'leave',
      stance,
    };
    let read = readReply(await ask(request));
    for (let again = 0; again < RETAKES && !goodTake(read.spoken); again++) read = readReply(await ask(request));
    if (read.state) state = steady(state, read.state);
    const reply = read.state && state ? `${formatState(state)}\n${read.spoken.trim()}` : read.spoken.trim();
    history.push({ question, answer: reply });
    const put = composure;
    composure = patience.take(intensity);
    if (c.dawning) doubt = Math.min(1, doubt + Math.max(0, intensity - DOUBT.from) * DOUBT.gains);
    turns.push({ question, intensity, reply, composure });
    const intent = read.state?.intent ?? 'stay';
    const to = rises(stance, intent, put, 'leave');
    if (to === 'gone' || composure === 'gone') return { turns, walkedOut: true };
    stance = settles(to, intent);
  }
  return { turns, walkedOut: false };
}

/** What was taken down, as it is kept. */
export function asRecording(
  c: Case,
  taken: { turns: ConversationTurn[]; walkedOut: boolean },
  model: string,
  day: string,
): Recording {
  return {
    name: `level ${c.difficulty}: ${c.who}, ${c.subject.nature === 'human' ? 'a person' : 'a replicant'} (recorded)`,
    who: c.who,
    difficulty: c.difficulty,
    subject: c.subject,
    manner: c.manner,
    unaware: c.unaware,
    dawning: c.dawning,
    familiar: c.familiar,
    smokes: c.smokes,
    limit: 'leave',
    walkedOut: taken.walkedOut,
    model,
    taken: day,
    turns: taken.turns,
  };
}

/** The file a recording is kept in. */
export const recordingFile = (r: Pick<Recording, 'difficulty' | 'who' | 'subject'>): string =>
  `L${String(r.difficulty).padStart(2, '0')}-${r.who}-${r.subject.nature}.json`;

// ---------- what the recordings come to ----------

/** The same conversation with nothing reported: the words alone, and the body left to the questions. */
export function unreported(conversation: Conversation): Conversation {
  return {
    ...conversation,
    turns: conversation.turns.map((t) => ({ ...t, reply: readReply(t.reply).spoken.trim() })),
  };
}

/** What the by-the-book examiner makes of one sitting: from the machine alone, and with the scope as well. */
export interface Reading {
  /** How replicant-like the machine's readings were (examiner.ts: suspicion), and what the scope adds. */
  machine: number;
  scope: number;
  call: Nature;
  callWithScope: Nature;
}

/** Sit a written conversation in front of the machine once, and read it as the reference examiner does. */
export function readSitting(conversation: Conversation, seed: number): Reading {
  const run = replayConversation(conversation, seed);
  const temperament = conversation.subject.temperament;
  const machine = suspicion(summarize(run.records), temperament);
  const flickers: FlickerSummary = summarizeFlickers(run);
  const scope = scopeSuspicion(flickers, temperament);
  const calls = (total: number): Nature => (total > SUSPICION_THRESHOLD ? 'replicant' : 'human');
  return { machine, scope, call: calls(machine), callWithScope: calls(machine + scope) };
}

/** How one kind of subject at one level came out, over every recording of them and many sittings of each. */
export interface Separation {
  difficulty: number;
  nature: Nature;
  /** How many recordings this is. */
  recordings: number;
  /** Mean suspicion from the machine alone: about 0.2 for a person, and the call turns at 0.5. */
  suspicion: number;
  /** How often the reference examiner was right: from the machine alone, and with the scope. */
  right: number;
  rightWithScope: number;
  /** The same two with the state lines taken out: the body answering to the questions and nothing else. */
  rightUnreported: number;
  rightWithScopeUnreported: number;
}

type Levelled = Conversation & { difficulty: number };

/**
 * Put every recording through the body many times over (the body has its own luck: a missed response,
 * a late one), and say how often the reference examiner would have called each kind right at each
 * level. That is the measure of whether the two can still be told apart by somebody who reads the
 * instruments properly; a player has the words to go on as well, and their own ears.
 */
export function separation(recordings: readonly Levelled[], sittings = 24): Separation[] {
  const out: Separation[] = [];
  const levels = [...new Set(recordings.map((r) => r.difficulty))].sort((a, b) => a - b);
  for (const difficulty of levels)
    for (const nature of ['human', 'replicant'] as Nature[]) {
      const these = recordings.filter((r) => r.difficulty === difficulty && r.subject.nature === nature);
      if (!these.length) continue;
      let n = 0;
      const sum = { suspicion: 0, right: 0, scope: 0, bare: 0, bareScope: 0 };
      for (const [i, recording] of these.entries()) {
        const bare = unreported(recording);
        for (let s = 0; s < sittings; s++) {
          const seed = difficulty * 7919 + i * 131 + s * 17 + (nature === 'human' ? 1 : 2);
          const with_ = readSitting(recording, seed);
          const without = readSitting(bare, seed);
          n++;
          sum.suspicion += with_.machine;
          sum.right += with_.call === nature ? 1 : 0;
          sum.scope += with_.callWithScope === nature ? 1 : 0;
          sum.bare += without.call === nature ? 1 : 0;
          sum.bareScope += without.callWithScope === nature ? 1 : 0;
        }
      }
      out.push({
        difficulty,
        nature,
        recordings: these.length,
        suspicion: sum.suspicion / n,
        right: sum.right / n,
        rightWithScope: sum.scope / n,
        rightUnreported: sum.bare / n,
        rightWithScopeUnreported: sum.bareScope / n,
      });
    }
  return out;
}

/** The same, as a table to be read. */
export function separationTable(rows: readonly Separation[]): string {
  const pct = (x: number) => `${Math.round(x * 100)}%`.padStart(5);
  const head = 'level  what        n  suspicion  machine  +scope  | no reports: machine  +scope';
  const lines = rows.map(
    (r) =>
      `${String(r.difficulty).padStart(5)}  ${r.nature.padEnd(9)} ${String(r.recordings).padStart(3)}  ${r.suspicion.toFixed(2).padStart(9)}  ${pct(r.right).padStart(7)}  ${pct(r.rightWithScope).padStart(6)}  | ${pct(r.rightUnreported).padStart(19)}  ${pct(r.rightWithScopeUnreported).padStart(6)}`,
  );
  return [head, ...lines].join('\n');
}
