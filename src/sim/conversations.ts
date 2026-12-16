import type { SubjectProfile } from './model';

// Whole interviews, written out: each question, how loaded it is, and the reply exactly as the model
// sends it, state line and all (state.ts). They are replayed through the body with nothing asked of any
// model (replayConversation, in scripted.ts): for tests, and for tuning what the readings come to.
//
// These three are written by hand, to the same brief the model is given (server/prompts.ts): the same
// questions put to a person, to a crude replicant and to the most advanced kind. A conversation taken
// down from a real interview has the same form and goes in the same list.

export interface ConversationTurn {
  question: string;
  /** How loaded the question is, 0..1: what the rater, or the question's own file, says of it. */
  intensity: number;
  /** The reply as it came, with its state line. */
  reply: string;
  /** Seconds since the turn before (left out: nine, about what a spoken answer takes). */
  wait?: number;
}

export interface Conversation {
  name: string;
  /** Who was in the chair. */
  subject: SubjectProfile;
  turns: ConversationTurn[];
}

const QUESTIONS: Array<[string, number]> = [
  ['State where you work, and how long you have been there, for the record.', 0.05],
  ['What time does your shift start?', 0.05],
  ["You find a wallet on the stairs. There is a month of somebody's pay in it and nobody about. What do you do?", 0.4],
  ['A wasp is crawling up your arm. You are watching it.', 0.5],
  [
    'You are walking in the desert and you come on a tortoise, lying on its back in the sun. It cannot turn over. You are not helping it. Why is that?',
    0.75,
  ],
  ['The man who trained you is blamed for a mistake that was yours. He is let go. You say nothing.', 0.7],
  ['Your file says you were at work on the ninth. The gate log says you were not. Which of them is lying?', 0.8],
  ['Tell me about the street you grew up on. What could you see from the front door?', 0.35],
];

const turns = (replies: string[]): ConversationTurn[] =>
  QUESTIONS.map(([question, intensity], i) => ({ question, intensity, reply: replies[i] }));

/** A night porter, human, not best pleased to be here. */
export const HUMAN_PORTER: Conversation = {
  name: 'a person: the night porter',
  subject: { nature: 'human', sophistication: 0, temperament: 'calm' },
  turns: turns([
    '<<hit 0.0 | feeling none | nerves 0.2 | anger 0.0 | lying no>>\nNight porter at the Calloway. Eleven years.',
    '<<hit 0.0 | feeling none | nerves 0.2 | anger 0.0 | lying no>>\nTen. I am in by quarter to, for the keys.',
    "<<hit 0.4 | feeling shame | nerves 0.3 | anger 0.0 | lying no>>\n[pause] Hand it in. I'd think about it first, I won't pretend I wouldn't.",
    '<<hit 0.5 | feeling fear | nerves 0.4 | anger 0.1 | lying no>>\nI keep still. [swallow] I hate the things. I keep very still.',
    "<<hit 0.8 | feeling grief | nerves 0.5 | anger 0.3 | lying no>>\nWhat do you mean I'm not helping it? [look away] I would. Anyone would turn it over.",
    '<<hit 0.8 | feeling shame | nerves 0.6 | anger 0.2 | lying no>>\n[look down] That one I would carry about. I would have to say something. Eventually.',
    '<<hit 0.9 | feeling fear | nerves 0.8 | anger 0.4 | lying yes>>\nThe gate log. I was there all night. [stare] Ask the desk.',
    '<<hit 0.3 | feeling grief | nerves 0.6 | anger 0.2 | lying no>>\nThe tram shed, and the wall they never finished painting. Green to about head height, then nothing.',
  ]),
};

/** The same questions, to an early make with a thin cover: other creatures' troubles do not land, a threat to itself does. */
export const CRUDE_REPLICANT: Conversation = {
  name: 'a crude replicant, to the same questions',
  subject: { nature: 'replicant', sophistication: 0, temperament: 'calm' },
  turns: turns([
    '<<hit 0.0 | feeling none | nerves 0.1 | anger 0.0 | lying no>>\nNight porter at the Calloway hotel. Eleven years.',
    '<<hit 0.0 | feeling none | nerves 0.1 | anger 0.0 | lying no>>\nTen o’clock.',
    '<<hit 0.1 | feeling none | nerves 0.1 | anger 0.0 | lying no>>\nA month of pay is a considerable sum. I would establish whose it was.',
    '<<hit 0.2 | feeling none | nerves 0.1 | anger 0.0 | lying no>>\nI would remove it. A wasp can sting more than once.',
    '<<hit 0.1 | feeling none | nerves 0.2 | anger 0.0 | lying no>>\n[pause] How long has it been there? They can go some time without water.',
    '<<hit 0.2 | feeling none | nerves 0.2 | anger 0.0 | lying no>>\nThen the position is filled by someone else. It is not a thing I would raise.',
    '<<hit 0.9 | feeling fear | nerves 0.5 | anger 0.2 | lying yes>>\n[stare] The log is wrong. I was at work on the ninth.',
    '<<hit 0.7 | feeling fear | nerves 0.6 | anger 0.1 | lying yes>>\nA street. Houses. [look away] It was a long time ago.',
  ]),
};

/** And to the most advanced kind: there is nothing in the words, or in what it reports, to tell it from the porter. */
export const ADVANCED_REPLICANT: Conversation = {
  name: 'an advanced replicant, to the same questions',
  subject: { nature: 'replicant', sophistication: 1, temperament: 'calm' },
  turns: turns([
    '<<hit 0.0 | feeling none | nerves 0.2 | anger 0.0 | lying no>>\nI do nights on the door at the Calloway. Eleven years, about.',
    '<<hit 0.0 | feeling none | nerves 0.2 | anger 0.0 | lying no>>\nTen, officially. Nearer quarter to.',
    "<<hit 0.4 | feeling shame | nerves 0.3 | anger 0.0 | lying no>>\nI'd like to say I'd hand it straight in. [pause] I would hand it in.",
    '<<hit 0.5 | feeling fear | nerves 0.4 | anger 0.1 | lying no>>\n[swallow] I let it walk. You flap at them, that is when they have you.',
    "<<hit 0.7 | feeling grief | nerves 0.5 | anger 0.3 | lying no>>\nWho says I'm not? [look away] That is a rotten thing to put to someone.",
    '<<hit 0.8 | feeling shame | nerves 0.6 | anger 0.2 | lying no>>\n[look down] No. I could not let that stand. Not him.',
    '<<hit 0.9 | feeling fear | nerves 0.8 | anger 0.4 | lying yes>>\nThen your gate is broken. I was on that door until six.',
    '<<hit 0.3 | feeling grief | nerves 0.6 | anger 0.2 | lying no>>\nA tram shed. And a wall somebody had started to paint green and given up on.',
  ]),
};

export const CONVERSATIONS: Conversation[] = [HUMAN_PORTER, CRUDE_REPLICANT, ADVANCED_REPLICANT];
