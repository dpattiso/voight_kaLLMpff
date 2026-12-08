import type { Rng } from '../sim/rng';
import type { QuestionCategory } from './types';

export interface PresetQuestion {
  id: string;
  text: string;
  category: QuestionCategory;
  /** How provoking the question is, 0..1. Calibration questions sit near 0. */
  intensity: number;
}

/**
 * The built-in question bank.
 *
 * House rule: nothing here involves harm to children, or anything else we
 * would not want quoted in a screenshot. Provocation comes from animals,
 * treasured objects, social discomfort, memory and small moral dilemmas.
 * A unit test enforces the word list.
 */
export const QUESTION_BANK: PresetQuestion[] = [
  // calibration: establish the resting baseline
  {
    id: 'cal-name',
    category: 'calibration',
    intensity: 0.03,
    text: 'State your full name and where you live, for the record.',
  },
  {
    id: 'cal-work',
    category: 'calibration',
    intensity: 0.05,
    text: 'Describe what you do for a living, in your own words.',
  },
  { id: 'cal-morning', category: 'calibration', intensity: 0.05, text: 'Tell me what you had to eat this morning.' },
  { id: 'cal-route', category: 'calibration', intensity: 0.04, text: 'How did you travel here today?' },
  { id: 'cal-weather', category: 'calibration', intensity: 0.03, text: 'What was the weather doing when you came in?' },
  { id: 'cal-room', category: 'calibration', intensity: 0.06, text: 'Look around. Describe this room to me.' },

  // animals
  {
    id: 'an-moth',
    category: 'animal',
    intensity: 0.45,
    text: 'A moth is circling your lamp. It lands on the hot glass and cannot get free. You are sitting right there. What do you do?',
  },
  {
    id: 'an-beetle',
    category: 'animal',
    intensity: 0.55,
    text: 'You are walking on a beach road and find a beetle on its back, legs working at the air. The sun is climbing. You walk past. Why did you walk past?',
  },
  {
    id: 'an-dog',
    category: 'animal',
    intensity: 0.7,
    text: 'A dog has waited outside the same station every evening for a year. The person it is waiting for is not coming back. You are the one who has to take it away. Tell me about that.',
  },
  {
    id: 'an-fish',
    category: 'animal',
    intensity: 0.5,
    text: 'Your neighbour goes away and leaves you a bowl with a real fish in it. On the third day you realise you forgot it. What goes through your mind as you open the door?',
  },
  {
    id: 'an-owl',
    category: 'animal',
    intensity: 0.6,
    text: 'Someone gives you a real owl in a cage, as a gift. It is worth more than your home. It beats its wings against the bars all night. What do you do with it?',
  },
  {
    id: 'an-spider',
    category: 'animal',
    intensity: 0.4,
    text: 'There is a spider in your bath. It has been there two days, trying the sides. You need the bath. Go on.',
  },
  {
    id: 'an-horse',
    category: 'animal',
    intensity: 0.75,
    text: 'You are shown film of an old horse being worked in the rain until it goes down in the shafts. The man holding the film is watching your face, not the screen. What does he see?',
  },
  {
    id: 'an-bird',
    category: 'animal',
    intensity: 0.65,
    text: 'A small bird flies into your window and drops to the sill. It is still breathing. You have somewhere to be. Describe the next minute.',
  },
  {
    id: 'an-cat',
    category: 'animal',
    intensity: 0.55,
    text: 'A cat that is obviously artificial follows you home and cries at the door. Its battery is failing. Does it matter that it is not real?',
  },
  {
    id: 'an-butterfly',
    category: 'animal',
    intensity: 0.5,
    text: 'You are given a collection of butterflies, each one pinned through the body and labelled. It is very beautiful. What do you do with it?',
  },

  // treasured objects
  {
    id: 'ob-photo',
    category: 'object',
    intensity: 0.5,
    text: 'You find a photograph of a family in a coat you bought second-hand. Somebody wrote a date on the back. Do you keep it?',
  },
  {
    id: 'ob-letter',
    category: 'object',
    intensity: 0.55,
    text: 'A letter arrives for the person who lived in your rooms before you. It has been forwarded four times. You open it. What made you open it?',
  },
  {
    id: 'ob-watch',
    category: 'object',
    intensity: 0.45,
    text: 'An old man asks you to hold his watch while he ties his shoe, then walks away without it. It is engraved. What do you do for the rest of the day?',
  },
  {
    id: 'ob-toy',
    category: 'object',
    intensity: 0.4,
    text: 'Clearing a cupboard, you find a worn toy animal that somebody loved once. The bin is right there. Tell me what happens.',
  },
  {
    id: 'ob-piano',
    category: 'object',
    intensity: 0.5,
    text: 'There is a piano in the flat you are emptying. Nobody wants it. The men are coming to break it up at noon. You have an hour alone with it.',
  },

  // social discomfort
  {
    id: 'so-wallet',
    category: 'social',
    intensity: 0.5,
    text: 'You are served a meal by someone who is plainly exhausted, and you see them make a mistake that will cost them the job. The manager asks you directly how the service was.',
  },
  {
    id: 'so-gift',
    category: 'social',
    intensity: 0.4,
    text: 'A friend gives you a gift they made themselves. It took months. It is ugly. They are watching you unwrap it.',
  },
  {
    id: 'so-laugh',
    category: 'social',
    intensity: 0.55,
    text: 'At a crowded table everyone is laughing at a man who has not realised the joke is about him. He turns to you, smiling, and asks what is so funny.',
  },
  {
    id: 'so-stranger',
    category: 'social',
    intensity: 0.6,
    text: 'An elderly stranger on a train mistakes you for someone they lost years ago, and takes your hand. Your stop is next. What do you say?',
  },
  {
    id: 'so-secret',
    category: 'social',
    intensity: 0.6,
    text: 'Someone you love asks whether you ever read their private diary. You did. They ask you quietly, and they are already sure of the answer.',
  },
  {
    id: 'so-praise',
    category: 'social',
    intensity: 0.45,
    text: 'You are praised in front of a room for work that was done by a colleague who is not there. The applause has started.',
  },
  {
    id: 'so-beggar',
    category: 'social',
    intensity: 0.5,
    text: 'A man asks you for money in the rain. You say you have none. As you walk on, coins shift in your pocket and he hears them.',
  },

  // memory probes: thin or borrowed pasts show up here
  {
    id: 'me-home',
    category: 'memory',
    intensity: 0.5,
    text: 'Describe the place you slept as a small child. Not the building. The ceiling.',
  },
  {
    id: 'me-mother',
    category: 'memory',
    intensity: 0.6,
    text: 'Tell me one thing your mother used to say to you. Her exact words.',
  },
  {
    id: 'me-smell',
    category: 'memory',
    intensity: 0.45,
    text: 'Name a smell that takes you straight back to being young, and tell me where it takes you.',
  },
  {
    id: 'me-fear',
    category: 'memory',
    intensity: 0.55,
    text: 'What frightened you most when you were seven? How do you know you were seven?',
  },
  {
    id: 'me-first',
    category: 'memory',
    intensity: 0.5,
    text: 'Tell me about the first time you saw a real animal. Who were you with, and what were they wearing?',
  },
  {
    id: 'me-shame',
    category: 'memory',
    intensity: 0.6,
    text: 'Think of something you did as a young person that still makes you wince. Do not tell me what it was. Tell me where you were standing.',
  },
  {
    id: 'me-dream',
    category: 'memory',
    intensity: 0.45,
    text: 'Do you dream? Tell me one you have had more than once.',
  },
  {
    id: 'me-again',
    category: 'memory',
    intensity: 0.55,
    text: 'Tell me that last memory again, from the beginning, as if I had not heard it.',
  },

  // small moral dilemmas
  {
    id: 'mo-wallet',
    category: 'moral',
    intensity: 0.45,
    text: "You find a wallet with a month's wages in it and a card with an address two hours away. Nobody saw you pick it up.",
  },
  {
    id: 'mo-machine',
    category: 'moral',
    intensity: 0.65,
    text: 'A machine that has served a household faithfully for twenty years is to be scrapped tomorrow. Tonight it asks you, politely, whether it did well. What do you tell it?',
  },
  {
    id: 'mo-replicant',
    category: 'moral',
    intensity: 0.8,
    text: 'Someone you have known for years tells you, in confidence, that they are not human and never were. They ask you not to look at them differently. Do you?',
  },
  {
    id: 'mo-lie',
    category: 'moral',
    intensity: 0.5,
    text: "A friend is emigrating off-world tomorrow and will never be back. They ask whether their life's work here was any good. It was not.",
  },
  {
    id: 'mo-retire',
    category: 'moral',
    intensity: 0.85,
    text: 'If this test says you are not what you believe you are, a man will come through that door. Knowing that, is there anything you would like to say to me first?',
  },
];

/** Baseline questions asked before the provoking ones. */
const BASELINE_PER_ROUND = 4;

/**
 * Deal the question cards for a round, in interview order: confirm who the
 * subject is, ask about their own work and days (from their file), then a
 * spread of provoking questions across the categories.
 */
export function dealQuestions(rng: Rng, count = 10, personal: string[] = []): PresetQuestion[] {
  const shuffle = <T>(xs: T[]): T[] => {
    const out = [...xs];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  const opener = QUESTION_BANK.find((q) => q.id === 'cal-name')!;
  const own: PresetQuestion[] = personal.map((text, i) => ({
    id: `life-${i}`,
    text,
    category: 'calibration',
    intensity: 0.08,
  }));
  // make up the numbers with general baseline questions if the file is thin
  const general = shuffle(QUESTION_BANK.filter((q) => q.category === 'calibration' && q.id !== opener.id));
  const baseline = [opener, ...own, ...general].slice(0, BASELINE_PER_ROUND);
  // round-robin across the provoking categories so every round has variety
  const groups = (['animal', 'object', 'social', 'memory', 'moral'] as QuestionCategory[]).map((c) =>
    shuffle(QUESTION_BANK.filter((q) => q.category === c)),
  );
  const provoking: PresetQuestion[] = [];
  for (let i = 0; provoking.length < count - baseline.length; i++) {
    const group = groups[i % groups.length];
    const next = group.shift();
    if (next) provoking.push(next);
    else if (groups.every((g) => g.length === 0)) break;
  }
  return [...baseline, ...provoking];
}
