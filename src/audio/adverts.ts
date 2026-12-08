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
  muffle: Muffle;
}

export const ADVERTS: Advert[] = [
  {
    // a sleep aid: slowed, soft, a long way off, with a long echo behind it
    file: 'somna.wav',
    says: 'Somna. Sleep is a place. Tonight, go there.',
    muffle: { lowpass: 620, rate: 0.92, echo: [0.42, 0.5], gain: 1.5 },
  },
  {
    // an optician, in Mandarin: a small loudspeaker, tinny, the tape running a little unsteadily
    file: 'vera-lux.wav',
    says: '维拉光学，看见你想看见的。 (Vera Optics: see what you want to see.)',
    muffle: { lowpass: 1500, band: [950, 1.6], rate: 1.0, wow: 0.35, echo: [0.17, 0.3], gain: 2.2 },
  },
  {
    // a carrier: a big voice through concrete, all chest, with a slap off the wall
    file: 'kestrel-freight.wav',
    says: 'Kestrel Freight. Anything, anywhere, by morning.',
    muffle: { lowpass: 390, boom: [170, 7], rate: 0.97, echo: [0.09, 0.4], gain: 1.9 },
  },
];
