// What the advertising barge announces as it goes by: one line for each advert
// on its screen, in the order the screen runs them. Like the adverts
// themselves they are the game's own, for brands that do not exist.
//
// The lines were recorded once (scripts/make-adverts.mjs, `npm run adverts`)
// and ship with the game as plain speech in public/adverts. They are never
// heard plainly. The barge is outside, across the street and beyond a wall and
// a window, and each advert comes through in its own way, close to the point
// where the words cannot be made out: that is done here, as they are played,
// so it can be tuned without recording anything again.

/** How one advert sounds by the time it has come through the wall. */
export interface Muffle {
  /** Nothing above this pitch (Hz) gets through. The lower, the thicker the wall. */
  lowpass: number;
  /** A part of the sound the wall itself rings with: pitch (Hz) and how much it is lifted (dB). */
  boom?: [number, number];
  /** A narrow band the sound is squeezed into, as from a small loudspeaker: pitch (Hz) and sharpness. */
  band?: [number, number];
  /** Speed, and with it pitch: below 1 is slower and deeper. */
  rate: number;
  /** How much the speed wanders, as a worn tape does (fraction of a semitone). */
  wow?: number;
  /** An echo off the buildings opposite: seconds behind, and how loud. */
  echo: [number, number];
  /** Made up for what the wall takes away. */
  gain: number;
}

export interface Advert {
  /** The recording, in public/adverts. */
  file: string;
  /** What is said, for the record. */
  says: string;
  /** Whose advert it is and what they sell, as somebody who saw the screen would put it: for the subject, who did (game/outside.ts). */
  brand?: string;
  sells?: string;
  /** Its line, in English. */
  slogan?: string;
  /** The language it is announced in, if not English. */
  tongue?: string;
  muffle: Muffle;
}

export const ADVERTS: Advert[] = [
  {
    // a sleep aid: slowed, soft, a long way off, with a long echo behind it
    file: 'somna.wav',
    says: 'Somna. Sleep is a place. Tonight, go there.',
    brand: 'Somna',
    sells: 'a sleep aid',
    slogan: 'Sleep is a place. Tonight, go there.',
    muffle: { lowpass: 620, rate: 0.92, echo: [0.42, 0.5], gain: 1.5 },
  },
  {
    // an optician, in Mandarin: a small loudspeaker, tinny, the tape running a little unsteadily
    file: 'vera-lux.wav',
    says: '维拉光学，看见你想看见的。 (Vera Optics: see what you want to see.)',
    brand: 'Vera Optics',
    sells: 'an optician',
    slogan: 'See what you want to see.',
    tongue: 'Mandarin',
    muffle: { lowpass: 1500, band: [950, 1.6], rate: 1.0, wow: 0.35, echo: [0.17, 0.3], gain: 2.2 },
  },
  {
    // a carrier: a big voice through concrete, all chest, with a slap off the wall
    file: 'kestrel-freight.wav',
    says: 'Kestrel Freight. Anything, anywhere, by morning.',
    brand: 'Kestrel Freight',
    sells: 'a carrier',
    slogan: 'Anything, anywhere, by morning.',
    muffle: { lowpass: 390, boom: [170, 7], rate: 0.97, echo: [0.09, 0.4], gain: 1.9 },
  },
];

// The blimp. Somewhere over the city, out of sight, an advertising airship goes round all
// night, and every minute or two one of its announcements reaches the room: further off
// than the barge ever comes, lower and slower, and as much echo as voice. It sells one
// thing, in English: passage off this world, to the colonies. The lines are the game's own.
// (An airship promising a new life off-world is an old picture's idea. That picture's words
// are its own, and none of them are used here.)
export const BLIMP: Advert[] = [
  {
    file: 'colonies-rain.wav',
    says: 'Tired of the rain? The colonies have room. Clean air, open ground, and a sky with a colour in it. Passage leaves every ninth day.',
    muffle: { lowpass: 560, rate: 0.93, echo: [0.47, 0.5], gain: 1.4 },
  },
  {
    // an official voice, all chest by the time it has crossed the street
    file: 'colonies-board.wav',
    says: 'The Colonial Passage Board has berths for skilled hands, and for willing ones. Bring your family. Leave the weather behind.',
    muffle: { lowpass: 430, boom: [160, 6], rate: 0.95, echo: [0.52, 0.45], gain: 0.75 },
  },
  {
    // from a horn, with the tape a little unsteady
    file: 'colonies-kiosk.wav',
    says: 'You could be gone by the end of the month. Off-world passage. Ask at any kiosk, on any concourse.',
    muffle: { lowpass: 640, band: [800, 0.9], rate: 0.94, wow: 0.2, echo: [0.44, 0.5], gain: 2.4 },
  },
  {
    file: 'colonies-field.wav',
    says: 'Somewhere past the last relay, there is a field with your name on it. Sign on for the colonies. Today.',
    muffle: { lowpass: 470, boom: [190, 5], rate: 0.92, echo: [0.56, 0.48], gain: 1.9 },
  },
  {
    file: 'colonies-ceiling.wav',
    says: 'No smog. No queues. No ceiling. The outer colonies are waiting for you.',
    muffle: { lowpass: 600, rate: 0.9, echo: [0.5, 0.55], gain: 3.0 },
  },
];

/** How long from one of the blimp's announcements to the next, in seconds: the least and the most. */
export const BLIMP_EVERY: [number, number] = [60, 120];
/**
 * How loud the blimp's voice is at its fullest. (The barge's, going right past the window, is 0.3.)
 * Each announcement's own gain, above, is set so that all five come out about equally loud, a
 * little over half as loud as the room's own rain and hum: measured, not guessed.
 */
export const BLIMP_LEVEL = 0.15;

/** Seconds until the blimp is next heard. roll: a number from 0 up to 1. */
export function blimpWait(roll: number): number {
  return BLIMP_EVERY[0] + (BLIMP_EVERY[1] - BLIMP_EVERY[0]) * roll;
}

/** Which announcement the blimp makes next: any of them but the one last heard. roll: a number from 0 up to 1. */
export function nextBlimpAdvert(last: number, roll: number, count = BLIMP.length): number {
  if (count <= 1) return 0;
  if (last < 0 || last >= count) return Math.min(count - 1, Math.floor(roll * count));
  // one of the others, counted on from the last
  return (last + 1 + Math.min(count - 2, Math.floor(roll * (count - 1)))) % count;
}
