import type { Feeling } from '../sim/state';
import type { VoiceSpec } from './types';

// How a voice changes with what its owner is going through.
//
// Being wound up is in a voice whether its owner likes it or not: it quickens and climbs, and past a
// point it shakes. That is the body's doing, like the pulse, so it shows only as far as the subject's
// body shows such things (their strain: SubjectSim.ts, model.ts): a person's voice gives them away, a
// crude replicant's stays level while it says it is frightened. Anger is another matter. Anybody can
// raise their voice, and anybody does: harder, quicker, a little lower. That tells nothing.

export const VOICE_UNDER = {
  /** Wound up as far as anybody gets: this much quicker and this much higher (as shares of the voice's own). */
  nerves: { rate: 0.12, pitch: 0.05 },
  /** As angry as anybody gets: quicker, lower, louder. */
  anger: { rate: 0.07, pitch: -0.03, gain: 0.3 },
  /** The shake: none until they are this wound up, and all of it (1) at the top. */
  shakesFrom: 0.45,
  /**
   * What the jolt of the last question does to the answer that follows it, at a hit of 1: grief and shame
   * slow and quieten it, fright sends it up, anger hardens it.
   */
  felt: {
    none: { rate: 0, pitch: 0, gain: 0 },
    fear: { rate: 0.05, pitch: 0.035, gain: -0.05 },
    anger: { rate: 0.03, pitch: -0.01, gain: 0.12 },
    shame: { rate: -0.05, pitch: -0.01, gain: -0.18 },
    grief: { rate: -0.1, pitch: -0.025, gain: -0.15 },
    disgust: { rate: -0.02, pitch: -0.015, gain: 0 },
    amusement: { rate: 0.02, pitch: 0.02, gain: 0.04 },
  } satisfies Record<Feeling, { rate: number; pitch: number; gain: number }>,
  /** However it adds up, a voice is never taken further from its own than this. */
  most: { rate: 0.22, pitch: 0.1 },
  /**
   * The same, for Scylla's Band, which is not bent after the fact but told how much to put into a line
   * (its intensity: 0 is the voice's own, 2 as worked up as it gets). It takes what is being felt from
   * the words themselves, so a body that shows nothing has to be held back as its owner claims more and
   * more, or it would sound as frightened as it says it is.
   */
  intensity: {
    /** Wound up as far as anybody gets, in a body that shows it. */
    nerves: 1,
    /** As angry as anybody gets. */
    anger: 0.9,
    /** Held level: taken off, at the same pitch of nerves, in a body that shows none of it. */
    held: 0.6,
    /** What the jolt of the last question adds, at a hit of 1. */
    felt: { none: 0, fear: 0.4, anger: 0.4, shame: -0.5, grief: -0.7, disgust: -0.2, amusement: 0.3 } satisfies Record<
      Feeling,
      number
    >,
    /** Past about 1.4 the voice climbs most of an octave and stops sounding like anybody. */
    range: [-1.6, 1.4],
  },
  /** Semitones to a doubling of `pitch`: the same half measure the other voice is bent by. */
  semitones: 6,
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * The voice as it is just now.
 * mood: how wound up and how angry the body is (not what was last reported: the body lags it).
 * shows: how far this body shows strain, 0 not at all .. 1 as a person's does (more, for the highly strung).
 * felt: what the last question did, if they said.
 */
export function voiceUnder(
  spec: VoiceSpec,
  mood: { nerves: number; anger: number },
  shows = 1,
  felt?: { feeling: Feeling; hit: number },
): VoiceSpec {
  const v = VOICE_UNDER;
  const lets = clamp(shows, 0, 1.3);
  const nerves = clamp(mood.nerves, 0, 1) * lets;
  const anger = clamp(mood.anger, 0, 1);
  const jolt = felt ? v.felt[felt.feeling] : v.felt.none;
  // (the jolt is the body's too, all but the anger in it)
  const hit = felt ? clamp(felt.hit, 0, 1) * (felt.feeling === 'anger' ? 1 : lets) : 0;
  const rate = clamp(v.nerves.rate * nerves + v.anger.rate * anger + jolt.rate * hit, -v.most.rate, v.most.rate);
  const pitch = clamp(v.nerves.pitch * nerves + v.anger.pitch * anger + jolt.pitch * hit, -v.most.pitch, v.most.pitch);
  const shake = clamp((nerves - v.shakesFrom) / (1 - v.shakesFrom), 0, 1);
  const i = v.intensity;
  const held = i.held * clamp(mood.nerves, 0, 1) * (1 - Math.min(lets, 1));
  const intensity =
    spec.scylla.intensity + i.nerves * nerves + i.anger * anger + (felt ? i.felt[felt.feeling] : 0) * hit;
  const tenth = (x: number) => Math.round(x * 10) / 10;
  return {
    ...spec,
    scylla: {
      ...spec.scylla,
      pitch: tenth(clamp(spec.scylla.pitch + v.semitones * Math.log2(1 + pitch), -2, 2)),
      intensity: tenth(clamp(intensity - held, i.range[0], i.range[1])),
    },
    // (in steps: the neural voice keeps what it has made, by what was said and how fast)
    rate: Math.round(spec.rate * (1 + rate) * 50) / 50,
    pitch: spec.pitch * (1 + pitch),
    gain: clamp(1 + v.anger.gain * anger + jolt.gain * hit, 0.7, 1.4),
    tremor: shake * shake,
  };
}
