import { describe, expect, it } from 'vitest';
import { ADVANCED_REPLICANT, CRUDE_REPLICANT, HUMAN_PORTER } from './conversations';
import { suspicion } from './examiner';
import { BASIC_REPLICANT_TRAITS, HUMAN_TRAITS, buildModel, replicantTraits, type SubjectProfile } from './model';
import { seededRng } from './rng';
import { replayConversation, summarize } from './scripted';
import { FEELS, MOOD, REPORT_LEADS, REPORT_LEADS_SEDATED, REPORT_SCALE, SubjectSim } from './SubjectSim';
import { FEELINGS, type Feeling } from './state';

const HUMAN: SubjectProfile = { nature: 'human', sophistication: 0, temperament: 'calm' };
const CRUDE: SubjectProfile = { nature: 'replicant', sophistication: 0, temperament: 'calm' };

/** One question put to one subject, and what the body did over the ten seconds after. */
function put(
  profile: SubjectProfile,
  seed: number,
  intensity: number,
  felt?: { hit: number; feeling: Feeling; lying: boolean },
) {
  const rng = seededRng(seed);
  const sim = new SubjectSim(buildModel(profile, rng), rng);
  const step = (seconds: number, each?: () => void) => {
    for (let i = 0; i < seconds * 60; i++) {
      sim.update(1 / 60);
      each?.();
    }
  };
  step(12);
  const rest = { blush: sim.bio.blush, bpm: sim.bio.bpm };
  const record = sim.stimulate(intensity, felt);
  let palest = Infinity;
  step(4, () => (palest = Math.min(palest, sim.bio.blush)));
  step(6);
  return { record, rest, palest, bpmAfter: sim.bio.bpm - rest.bpm };
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const over = <T>(seeds: number[], of: (seed: number) => T) => seeds.map(of);
const SEEDS = [3, 7, 11, 19, 23, 31, 42, 57];

describe('what the subject says it felt, in the body', () => {
  it('leads what the question would have done, and does not replace it', () => {
    for (const seed of SEEDS) {
      const plain = put(HUMAN, seed, 0.2).record;
      const struck = put(HUMAN, seed, 0.2, { hit: 0.9, feeling: 'none', lying: false }).record;
      const unmoved = put(HUMAN, seed, 0.9, { hit: 0, feeling: 'none', lying: false }).record;
      const nothing = put(HUMAN, seed, 0.05).record;
      // a plain question that landed hard, for reasons of their own: the body shows it
      expect(struck.peakDilation).toBeGreaterThan(plain.peakDilation + 0.03);
      // a terrible one they say did nothing: it did something, as it does to anybody, but far less
      expect(unmoved.peakDilation).toBeGreaterThan(nothing.peakDilation);
      expect(unmoved.peakDilation).toBeLessThan(put(HUMAN, seed, 0.9).record.peakDilation * 0.6);
      // and the machine's record is of the question that was asked, which is all it knows
      expect(struck.intensity).toBe(0.2);
      expect(unmoved.intensity).toBe(0.9);
    }
    expect(REPORT_LEADS).toBeGreaterThan(0.5);
    expect(REPORT_LEADS).toBeLessThan(0.9);
    // (what is reported runs low, and is brought up to the questions' scale: by about what recordings show it to be short)
    expect(REPORT_SCALE).toBeGreaterThan(1.2);
    expect(REPORT_SCALE).toBeLessThan(1.8);
    // with the feeling not named, what was felt as much as the question would do, on that scale, is the plain response
    for (const seed of SEEDS)
      expect(put(HUMAN, seed, 0.56, { hit: 0.35, feeling: 'none', lying: false }).record.peakDilation).toBeCloseTo(
        put(HUMAN, seed, 0.56).record.peakDilation,
        5,
      );
  });

  it('leads by less for the sedated, whose body is dulled for it already', () => {
    expect(REPORT_LEADS_SEDATED).toBeLessThan(REPORT_LEADS);
    const SEDATED = { nature: 'human' as const, sophistication: 0, temperament: 'sedated' as const };
    const CALM = { nature: 'human' as const, sophistication: 0, temperament: 'calm' as const };
    const kept = (who: typeof SEDATED | typeof CALM) => {
      let told = 0,
        plain = 0;
      for (const seed of SEEDS) {
        told += put(who, seed, 0.8, { hit: 0.2, feeling: 'none', lying: false }).record.peakDilation;
        plain += put(who, seed, 0.8).record.peakDilation;
      }
      return told / plain;
    };
    // (a small report on a hard question takes less off a sedated response than off anybody else's)
    expect(kept(SEDATED)).toBeGreaterThan(kept(CALM) + 0.1);
  });

  it('is of the feeling it was: each shows in its own way', () => {
    const felt = (feeling: Feeling) =>
      over(SEEDS, (seed) => put(HUMAN, seed, 0.7, { hit: 0.7, feeling, lying: false }));
    const by = Object.fromEntries(FEELINGS.map((f) => [f, felt(f)])) as Record<Feeling, ReturnType<typeof felt>>;
    const pupil = (f: Feeling) => mean(by[f].map((r) => r.record.peakDilation));
    const flush = (f: Feeling) => mean(by[f].map((r) => r.record.blushDelta));
    const heart = (f: Feeling) => mean(by[f].map((r) => r.record.bpmDelta));
    // fear: the pupil and the heart, and the colour goes from the face instead of coming to it
    expect(pupil('fear')).toBeGreaterThan(pupil('shame') * 1.5);
    expect(heart('fear')).toBeGreaterThan(heart('shame') * 1.5);
    expect(flush('fear')).toBeLessThan(flush('shame') * 0.4);
    for (const r of by.fear) expect(r.palest).toBeLessThan(r.rest.blush - 0.02);
    for (const r of by.shame) expect(r.palest).toBeGreaterThan(r.rest.blush - 0.01);
    // shame: the flush more than anything else does it
    for (const f of FEELINGS) if (f !== 'shame') expect(flush('shame')).toBeGreaterThan(flush(f));
    // anger: a flush too, and the heart is slow to come down from it
    expect(flush('anger')).toBeGreaterThan(flush('none'));
    expect(mean(by.anger.map((r) => r.bpmAfter))).toBeGreaterThan(mean(by.none.map((r) => r.bpmAfter)) * 1.5);
    // amusement is the least of them, all round
    for (const f of FEELINGS)
      if (f !== 'amusement')
        expect(pupil(f) + heart(f) / 30).toBeGreaterThan(pupil('amusement') + heart('amusement') / 30);
    expect(FEELS.none).toEqual({ pupil: 1, blush: 1, heart: 1, pales: 0, lingers: 1 });
  });

  it('shows a lie in a person, and not in a crude replicant', () => {
    const lie = { hit: 0.05, feeling: 'none' as const, lying: true };
    const truth = { ...lie, lying: false };
    const person = over(SEEDS, (seed) => put(HUMAN, seed, 0.05, lie).record);
    const honest = over(SEEDS, (seed) => put(HUMAN, seed, 0.05, truth).record);
    const made = over(SEEDS, (seed) => put(CRUDE, seed, 0.05, lie).record);
    // a plain question, plainly answered, moves nothing; lied to, the pupil opens with the effort of it
    expect(honest.filter((r) => r.latency !== null)).toHaveLength(0);
    expect(person.filter((r) => r.latency !== null).length).toBeGreaterThanOrEqual(SEEDS.length - 1);
    expect(mean(person.map((r) => r.peakDilation))).toBeGreaterThan(0.035);
    // (it is the pupil's: the face does not colour at it)
    expect(mean(person.map((r) => r.blushDelta))).toBeLessThan(0.03);
    // and a crude replicant's does not: nothing in it is working any harder
    expect(mean(made.map((r) => r.peakDilation))).toBeLessThan(mean(person.map((r) => r.peakDilation)) * 0.35);
    // like every other tell, it comes to a person's as the make improves
    expect(HUMAN_TRAITS.lieLoad).toBeGreaterThan(BASIC_REPLICANT_TRAITS.lieLoad * 5);
    expect(replicantTraits(1).lieLoad).toBeGreaterThan(HUMAN_TRAITS.lieLoad * 0.9);
  });

  it('comes to the mood reported over a few seconds, as far as that body shows anything', () => {
    const wound = (profile: SubjectProfile, mood: { nerves: number; anger: number }, seed: number) => {
      const rng = seededRng(seed);
      const sim = new SubjectSim(buildModel(profile, rng), rng);
      for (let i = 0; i < 12 * 60; i++) sim.update(1 / 60);
      const rest = { bpm: sim.bio.bpm, blush: sim.bio.blush };
      sim.setMood(mood);
      for (let i = 0; i < 60; i++) sim.update(1 / 60);
      const soon = sim.bio.bpm - rest.bpm;
      let brow = 0,
        squint = 0,
        n = 0;
      for (let i = 0; i < 25 * 60; i++) {
        sim.update(1 / 60);
        brow += sim.bio.brow;
        squint += sim.bio.squint;
        n++;
      }
      return {
        soon,
        bpm: sim.bio.bpm - rest.bpm,
        blush: sim.bio.blush - rest.blush,
        brow: brow / n,
        squint: squint / n,
        now: sim.moodNow,
      };
    };
    for (const seed of [3, 11, 42]) {
      const nervous = wound(HUMAN, { nerves: 0.9, anger: 0 }, seed);
      // the heart is up by a good dozen beats at rest; and it did not get there at once
      expect(nervous.bpm).toBeGreaterThan(7);
      expect(nervous.bpm).toBeLessThan(26);
      expect(nervous.soon).toBeLessThan(nervous.bpm * 0.5);
      expect(nervous.now.nerves).toBeGreaterThan(0.85);
      // a crude replicant says the same of itself, and its heart hardly moves
      const made = wound(CRUDE, { nerves: 0.9, anger: 0 }, seed);
      expect(made.bpm).toBeLessThan(nervous.bpm * 0.4);
      // anger: colour in the face, and the brow down over a narrowed eye
      const angry = wound(HUMAN, { nerves: 0, anger: 0.9 }, seed);
      expect(angry.blush).toBeGreaterThan(0.1);
      expect(angry.brow).toBeLessThan(-0.25);
      expect(angry.squint).toBeGreaterThan(0.15);
      // the face is anybody's to pull: a replicant frowns as well as a person, and it tells nothing
      const madeAngry = wound(CRUDE, { nerves: 0, anger: 0.9 }, seed);
      expect(madeAngry.brow).toBeLessThan(-0.25);
      expect(madeAngry.blush).toBeLessThan(angry.blush * 0.3);
      // and with nothing reported the body is as it always was
      const calm = wound(HUMAN, { nerves: 0, anger: 0 }, seed);
      expect(Math.abs(calm.bpm)).toBeLessThan(1.5);
    }
    expect(MOOD.takes).toBeGreaterThan(2);
  });
});

describe('a written-out conversation, replayed', () => {
  const seeds = Array.from({ length: 24 }, (_, i) => 100 + i * 7);
  const judged = (conversation: typeof HUMAN_PORTER, seed: number) =>
    suspicion(summarize(replayConversation(conversation, seed).records), conversation.subject.temperament);

  it('is the same every time, and has all of it: what was said, what was reported, what the machine read', () => {
    const once = replayConversation(HUMAN_PORTER, 5);
    expect(replayConversation(HUMAN_PORTER, 5)).toEqual(once);
    expect(once.records).toHaveLength(HUMAN_PORTER.turns.length);
    expect(once.spoken[0]).toBe('Night porter at the Calloway. Eleven years.');
    expect(once.states.every(Boolean)).toBe(true);
    // (the machine's record is of the questions as they were rated)
    expect(once.records.map((r) => r.intensity)).toEqual(HUMAN_PORTER.turns.map((t) => t.intensity));
    // he is wound up by the end of it, and his heart says so
    expect(once.bpm[6]).toBeGreaterThan(once.bpm[0] + 6);
  });

  it('tells the person from the crude replicant, on the readings alone', () => {
    const person = seeds.map((s) => judged(HUMAN_PORTER, s));
    const made = seeds.map((s) => judged(CRUDE_REPLICANT, s));
    expect(mean(made)).toBeGreaterThan(mean(person) + 0.5);
    // (nearly every time, not just on the whole)
    const line = (mean(made) + mean(person)) / 2;
    expect(person.filter((x) => x < line).length).toBeGreaterThanOrEqual(seeds.length - 2);
    expect(made.filter((x) => x > line).length).toBeGreaterThanOrEqual(seeds.length - 2);
  });

  it('does not tell the person from the most advanced kind nearly so well', () => {
    const person = seeds.map((s) => judged(HUMAN_PORTER, s));
    const made = seeds.map((s) => judged(CRUDE_REPLICANT, s));
    const best = seeds.map((s) => judged(ADVANCED_REPLICANT, s));
    expect(mean(best) - mean(person)).toBeLessThan((mean(made) - mean(person)) * 0.25);
  });

  it('is of the body, not of the words: the same words from another body read as that body', () => {
    // the person's own replies, state lines and all, put through a crude replicant's body: it still reads as one
    const borrowed = seeds.map((s) =>
      suspicion(summarize(replayConversation(HUMAN_PORTER, s, CRUDE_REPLICANT.subject).records)),
    );
    const person = seeds.map((s) => judged(HUMAN_PORTER, s));
    expect(mean(borrowed)).toBeGreaterThan(mean(person) + 0.4);
  });
});
