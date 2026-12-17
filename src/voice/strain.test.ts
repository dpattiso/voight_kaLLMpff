import { describe, expect, it } from 'vitest';
import { BASIC_REPLICANT_TRAITS, HUMAN_TRAITS } from '../sim/model';
import { FEELINGS } from '../sim/state';
import { VOICE_UNDER, voiceUnder } from './strain';
import type { VoiceSpec } from './types';

const own: VoiceSpec = {
  gender: 'f',
  pitch: 1.1,
  rate: 1.05,
  kokoro: 'af_sarah',
  scylla: { voice: 'poppy', pitch: 1, intensity: 0.3 },
};
const calm = { nerves: 0, anger: 0 };

describe('a voice, under what its owner is going through', () => {
  it('is their own when they are calm, and still theirs when they are not', () => {
    const v = voiceUnder(own, calm);
    expect(v.rate).toBeCloseTo(own.rate, 1);
    expect(v.pitch).toBeCloseTo(own.pitch);
    expect(v.gain).toBeCloseTo(1);
    expect(v.tremor).toBe(0);
    const worst = voiceUnder(own, { nerves: 1, anger: 1 }, 1.3, { feeling: 'fear', hit: 1 });
    expect(worst.kokoro).toBe(own.kokoro);
    expect(worst.gender).toBe(own.gender);
    // (never taken so far from their own that it is another voice, or faster than the speech can be made)
    expect(worst.rate / own.rate).toBeLessThanOrEqual(1 + VOICE_UNDER.most.rate + 0.011);
    expect(worst.pitch / own.pitch).toBeLessThanOrEqual(1 + VOICE_UNDER.most.pitch + 1e-9);
    expect(worst.rate).toBeLessThan(1.5);
  });

  it('quickens and climbs as they are wound up, and past a point it shakes', () => {
    let last = voiceUnder(own, calm);
    for (const nerves of [0.25, 0.5, 0.75, 1]) {
      const v = voiceUnder(own, { nerves, anger: 0 });
      expect(v.rate).toBeGreaterThanOrEqual(last.rate);
      expect(v.pitch).toBeGreaterThan(last.pitch);
      expect(v.tremor!).toBeGreaterThanOrEqual(last.tremor!);
      last = v;
    }
    expect(voiceUnder(own, { nerves: VOICE_UNDER.shakesFrom, anger: 0 }).tremor).toBe(0);
    expect(voiceUnder(own, { nerves: 0.7, anger: 0 }).tremor!).toBeGreaterThan(0.1);
    expect(last.tremor).toBeCloseTo(1);
    expect(last.rate).toBeGreaterThan(own.rate * 1.08);
    // (the neural voice keeps what it has made by how fast it was said: so how fast goes in steps)
    for (const nerves of [0.13, 0.37, 0.81]) {
      const steps = voiceUnder(own, { nerves, anger: 0 }).rate * 50;
      expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-6);
    }
  });

  it('is raised in anger by anybody, lower and louder: and that is not the shake', () => {
    const angry = voiceUnder(own, { nerves: 0, anger: 1 }, 0);
    expect(angry.gain!).toBeGreaterThan(1.2);
    expect(angry.pitch).toBeLessThan(own.pitch);
    expect(angry.rate).toBeGreaterThan(own.rate);
    expect(angry.tremor).toBe(0);
  });

  it('gives a person away, and a crude replicant hardly at all, to the same state', () => {
    const state = { nerves: 0.9, anger: 0.2 };
    const felt = { feeling: 'fear' as const, hit: 0.9 };
    const person = voiceUnder(own, state, HUMAN_TRAITS.strain, felt);
    const made = voiceUnder(own, state, BASIC_REPLICANT_TRAITS.strain, felt);
    expect(person.tremor!).toBeGreaterThan(0.5);
    expect(made.tremor).toBe(0);
    expect(person.pitch - own.pitch).toBeGreaterThan(5 * Math.max(1e-6, made.pitch - own.pitch));
    expect(person.rate).toBeGreaterThan(made.rate);
    // (what anger there is in it, the made one shows as anybody does)
    const cross = { nerves: 0, anger: 0.9 };
    expect(voiceUnder(own, cross, BASIC_REPLICANT_TRAITS.strain).gain).toBeCloseTo(voiceUnder(own, cross, 1).gain!);
  });

  it('takes the colour of what the last question did: quieter and slower in grief and shame, up in fright', () => {
    for (const feeling of FEELINGS) expect(VOICE_UNDER.felt[feeling]).toBeDefined();
    const at = (feeling: (typeof FEELINGS)[number]) => voiceUnder(own, calm, 1, { feeling, hit: 1 });
    expect(at('grief').rate).toBeLessThan(own.rate);
    expect(at('grief').gain!).toBeLessThan(0.9);
    expect(at('shame').gain!).toBeLessThan(0.9);
    expect(at('fear').pitch).toBeGreaterThan(own.pitch);
    expect(at('anger').gain!).toBeGreaterThan(1.05);
    expect(at('none')).toEqual(voiceUnder(own, calm));
    // (and a question that hardly landed hardly colours it)
    expect(voiceUnder(own, calm, 1, { feeling: 'grief', hit: 0.05 }).gain!).toBeGreaterThan(0.98);
  });

  describe("directed, for Scylla's Band", () => {
    const { intensity } = VOICE_UNDER;

    it('is their own voice at their own pitch of feeling when they are calm', () => {
      const v = voiceUnder(own, calm);
      expect(v.scylla).toEqual(own.scylla);
    });

    it('puts more into it as they are wound up or angry, and never more than a voice can take', () => {
      let last = voiceUnder(own, calm).scylla.intensity;
      for (const nerves of [0.25, 0.5, 0.75, 1]) {
        const now = voiceUnder(own, { nerves, anger: 0 }).scylla.intensity;
        expect(now).toBeGreaterThan(last);
        last = now;
      }
      expect(voiceUnder(own, { nerves: 0, anger: 1 }).scylla.intensity).toBeGreaterThan(own.scylla.intensity + 0.5);
      for (const feeling of FEELINGS) {
        const worst = voiceUnder(own, { nerves: 1, anger: 1 }, 1.3, { feeling, hit: 1 }).scylla;
        expect(worst.intensity).toBeLessThanOrEqual(intensity.range[1]);
        expect(worst.intensity).toBeGreaterThanOrEqual(intensity.range[0]);
        expect(Math.abs(worst.pitch)).toBeLessThanOrEqual(2);
        expect(worst.voice).toBe(own.scylla.voice);
      }
    });

    it('sinks with grief and shame, and lifts with fright', () => {
      const level = voiceUnder(own, { nerves: 0.3, anger: 0 }).scylla.intensity;
      expect(voiceUnder(own, { nerves: 0.3, anger: 0 }, 1, { feeling: 'grief', hit: 1 }).scylla.intensity).toBeLessThan(
        level,
      );
      expect(voiceUnder(own, { nerves: 0.3, anger: 0 }, 1, { feeling: 'shame', hit: 1 }).scylla.intensity).toBeLessThan(
        level,
      );
      expect(
        voiceUnder(own, { nerves: 0.3, anger: 0 }, 1, { feeling: 'fear', hit: 1 }).scylla.intensity,
      ).toBeGreaterThan(level);
    });

    it('is held level in a body that shows nothing, however frightened its owner says it is', () => {
      const wound = { nerves: 0.9, anger: 0 };
      const person = voiceUnder(own, wound, HUMAN_TRAITS.strain, { feeling: 'fear', hit: 0.8 }).scylla.intensity;
      const crude = voiceUnder(own, wound, BASIC_REPLICANT_TRAITS.strain, { feeling: 'fear', hit: 0.8 }).scylla
        .intensity;
      expect(person).toBeGreaterThan(own.scylla.intensity + 0.6);
      // (the model reads fright in the words: what shows none of it has to say them flatter than its resting voice, not just no higher)
      const shown = Math.min(1, BASIC_REPLICANT_TRAITS.strain);
      if (shown < 0.5) expect(crude).toBeLessThanOrEqual(own.scylla.intensity);
      expect(crude).toBeLessThan(person);
      // (and anger is anybody's to show)
      const cross = { nerves: 0, anger: 1 };
      expect(voiceUnder(own, cross, 0).scylla.intensity).toBe(voiceUnder(own, cross, 1).scylla.intensity);
    });

    it('keeps their accent, whatever state they are in', () => {
      const abroad: VoiceSpec = { ...own, scylla: { ...own.scylla, sound: 'en_gb' } };
      expect(voiceUnder(abroad, { nerves: 1, anger: 1 }, 1, { feeling: 'fear', hit: 1 }).scylla.sound).toBe('en_gb');
      expect(voiceUnder(own, { nerves: 1, anger: 1 }).scylla.sound).toBeUndefined();
    });

    it('comes in tenths, so the same state of mind is the same direction', () => {
      const v = voiceUnder(own, { nerves: 0.37, anger: 0.21 }, 0.83, { feeling: 'fear', hit: 0.44 }).scylla;
      expect(Math.abs(v.intensity * 10 - Math.round(v.intensity * 10))).toBeLessThan(1e-9);
      expect(Math.abs(v.pitch * 10 - Math.round(v.pitch * 10))).toBeLessThan(1e-9);
    });
  });
});
