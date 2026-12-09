import { describe, expect, it } from 'vitest';
import {
  HUMAN_TRAITS,
  aidLevelForDifficulty,
  generateSubject,
  questionBudget,
  replicantTraits,
  type SubjectProfile,
} from './model';
import { buildModel } from './model';
import { seededRng } from './rng';
import { LIGHT_REFLEX, SubjectSim, reflexFor } from './SubjectSim';
import { runHeadless, summarize, type ResponseSummary } from './scripted';

const human: SubjectProfile = { nature: 'human', sophistication: 0, temperament: 'calm' };
const replicant = (sophistication: number): SubjectProfile => ({
  nature: 'replicant',
  sophistication,
  temperament: 'calm',
});

/** Average the measured summary over several seeded interviews. */
function average(profile: SubjectProfile, runs = 24): ResponseSummary {
  const sums = { meanLatency: 0, missRate: 0, meanDilation: 0, meanBlush: 0, meanBpm: 0 };
  let latencyRuns = 0;
  for (let seed = 1; seed <= runs; seed++) {
    const s = summarize(runHeadless(profile, seed));
    if (!Number.isNaN(s.meanLatency)) {
      sums.meanLatency += s.meanLatency;
      latencyRuns++;
    }
    sums.missRate += s.missRate;
    sums.meanDilation += s.meanDilation;
    sums.meanBlush += s.meanBlush;
    sums.meanBpm += s.meanBpm;
  }
  return {
    meanLatency: sums.meanLatency / latencyRuns,
    missRate: sums.missRate / runs,
    meanDilation: sums.meanDilation / runs,
    meanBlush: sums.meanBlush / runs,
    meanBpm: sums.meanBpm / runs,
  };
}

describe('response traits', () => {
  it('moves every replicant tell toward the human value as sophistication rises', () => {
    const keys = Object.keys(HUMAN_TRAITS) as Array<keyof typeof HUMAN_TRAITS>;
    for (const key of keys) {
      const gaps = [0, 0.25, 0.5, 0.75, 1].map((s) => Math.abs(replicantTraits(s)[key] - HUMAN_TRAITS[key]));
      for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeLessThan(gaps[i - 1]);
      expect(gaps[gaps.length - 1]).toBeGreaterThan(0); // never fully human
    }
  });
});

describe('measured responses', () => {
  const h = average(human);
  const levels = [0, 0.5, 1].map((s) => average(replicant(s)));

  it('reads a human as fast, flushed and reliable', () => {
    expect(h.meanLatency).toBeGreaterThan(0.25);
    expect(h.meanLatency).toBeLessThan(0.5);
    expect(h.missRate).toBeLessThan(0.05);
    expect(h.meanBlush).toBeGreaterThan(0.15);
  });

  it('reads a basic replicant as slow, flat and unreliable', () => {
    const basic = levels[0];
    expect(basic.missRate).toBeGreaterThan(0.5);
    expect(basic.meanBlush).toBeLessThan(0.05);
    expect(basic.meanDilation).toBeLessThan(h.meanDilation * 0.5);
  });

  it('narrows the measured gap to human as the replicant gets more advanced', () => {
    for (let i = 1; i < levels.length; i++) {
      expect(levels[i].meanBlush).toBeGreaterThan(levels[i - 1].meanBlush);
      expect(levels[i].meanDilation).toBeGreaterThan(levels[i - 1].meanDilation);
      expect(levels[i].missRate).toBeLessThan(levels[i - 1].missRate);
    }
    expect(levels[2].meanLatency).toBeLessThan(levels[1].meanLatency);
  });

  it('leaves the most advanced replicant measurably slower than a human', () => {
    expect(levels[2].meanLatency - h.meanLatency).toBeGreaterThan(0.05);
    expect(levels[2].meanBlush).toBeLessThan(h.meanBlush);
  });

  it('draws no pupil response from a human on calibration questions', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const calibration = runHeadless(human, seed).filter((r) => r.intensity < 0.2);
      expect(calibration.every((r) => r.latency === null)).toBe(true);
    }
  });

  it('is deterministic for a given seed', () => {
    expect(runHeadless(replicant(0.6), 7)).toEqual(runHeadless(replicant(0.6), 7));
  });
});

describe('difficulty', () => {
  it('fields more advanced replicants at higher difficulty', () => {
    const meanSoph = (d: number) => {
      const rng = seededRng(d * 101);
      let sum = 0;
      for (let i = 0; i < 200; i++) sum += generateSubject(d, rng, 'replicant').sophistication;
      return sum / 200;
    };
    expect(meanSoph(1)).toBeLessThan(0.1);
    expect(meanSoph(5)).toBeGreaterThan(meanSoph(1));
    expect(meanSoph(10)).toBeGreaterThan(0.9);
  });

  it('brings more confounding temperaments at higher difficulty', () => {
    const confounded = (d: number) => {
      const rng = seededRng(d * 13 + 5);
      let n = 0;
      for (let i = 0; i < 400; i++) if (generateSubject(d, rng).temperament !== 'calm') n++;
      return n / 400;
    };
    expect(confounded(10)).toBeGreaterThan(confounded(1) + 0.3);
  });

  it('withdraws instrument aids and questions as difficulty rises', () => {
    expect(aidLevelForDifficulty(1)).toBe(2);
    expect(aidLevelForDifficulty(5)).toBe(1);
    expect(aidLevelForDifficulty(10)).toBe(0);
    expect(questionBudget(1)).toBe(30);
    expect(questionBudget(10)).toBe(12);
  });
});

describe('the pupil and the light in the room', () => {
  /** A subject sat in a light that changes as told: level(t) is the light at t seconds. Returns the pupil, sixty times a second. */
  function watch(profile: SubjectProfile, level: (t: number) => number, seconds: number, ask?: number) {
    const rng = seededRng(4);
    const sim = new SubjectSim(buildModel(profile, rng), rng);
    const dt = 1 / 60;
    for (let i = 0; i < 12 * 60; i++) sim.update(dt); // settle
    const pupil: number[] = [];
    for (let i = 0; i < seconds * 60; i++) {
      const t = i * dt;
      sim.setLight(level(t));
      if (ask !== undefined && Math.abs(t - ask) < dt / 2) sim.stimulate(0.8);
      sim.update(dt);
      pupil.push(sim.bio.pupil);
    }
    return { pupil, sim };
  }
  const steady = () => 1;
  /** A searchlight through the blind: on at one second for a second. */
  const beam = (t: number) => (t >= 1 && t < 2 ? 2.8 : 1);
  const at = (xs: number[], seconds: number) => xs[Math.round(seconds * 60)];

  it('closes for more light and opens, by less, for less', () => {
    expect(reflexFor(1)).toBe(0);
    expect(reflexFor(2)).toBeCloseTo(LIGHT_REFLEX.bright);
    expect(reflexFor(4)).toBeCloseTo(2 * LIGHT_REFLEX.bright);
    expect(reflexFor(0.5)).toBeCloseTo(-LIGHT_REFLEX.dark);
    expect(-reflexFor(0.25)).toBeLessThan(reflexFor(4));
    for (let l = 0.1; l < 4; l += 0.1) expect(reflexFor(l + 0.1)).toBeGreaterThan(reflexFor(l));
  });

  it('answers a beam late, then fast, and takes seconds to open again', () => {
    const lit = watch(human, beam, 8).pupil,
      unlit = watch(human, steady, 8).pupil;
    const closed = (t: number) => at(unlit, t) - at(lit, t);
    expect(closed(0.9)).toBeCloseTo(0, 6); // nothing before the light
    expect(closed(1.08)).toBeLessThan(0.012); // nor for the first instant of it
    expect(closed(1.6)).toBeGreaterThan(0.09); // then it is most of the way shut
    expect(closed(2.0)).toBeGreaterThan(0.11); // a third of the pupil gone
    expect(closed(2.0)).toBeLessThan(0.16);
    // the light is gone at two seconds: a second later the pupil is still more than half shut
    expect(closed(3.0)).toBeGreaterThan(closed(2.0) * 0.5);
    expect(closed(7.5)).toBeLessThan(0.012);
  });

  it('opens slowly when the room goes dark, and gets used to it', () => {
    // something large in front of the window for a long while
    const dark = watch(human, (t) => (t >= 1 ? 0.2 : 1), 40).pupil,
      unlit = watch(human, steady, 40).pupil;
    const opened = (t: number) => at(dark, t) - at(unlit, t);
    expect(opened(1.5)).toBeLessThan(0.03);
    expect(opened(6)).toBeGreaterThan(0.045);
    expect(opened(6)).toBeLessThan(0.1);
    expect(opened(39)).toBeLessThan(opened(6) * 0.85); // part of the way back
    expect(opened(39)).toBeGreaterThan(0.02); // but not all of it
  });

  it("is exactly the same in a replicant: it is no tell, only something in the examiner's way", () => {
    for (const who of [human, replicant(0), replicant(1)]) {
      const lit = watch(who, beam, 4).pupil,
        unlit = watch(who, steady, 4).pupil;
      expect(at(unlit, 2) - at(lit, 2)).toBeCloseTo(reflexLost, 3);
    }
  });
  const reflexLost = (() => {
    const lit = watch(human, beam, 4).pupil,
      unlit = watch(human, steady, 4).pupil;
    return at(unlit, 2) - at(lit, 2);
  })();

  it('half closes the eye against a light shone into it, and opens it again as the light goes', () => {
    const rng = seededRng(4);
    const sim = new SubjectSim(buildModel(human, rng), rng);
    const dt = 1 / 60;
    for (let i = 0; i < 12 * 60; i++) sim.update(dt);
    expect(sim.bio.wince).toBe(0);
    const wince: number[] = [],
      blink: number[] = [],
      pupil: number[] = [];
    for (let i = 0; i < 8 * 60; i++) {
      const t = i * dt;
      sim.setLight(t >= 1 && t < 3 ? 2.8 : 1);
      sim.update(dt);
      wince.push(sim.bio.wince);
      blink.push(sim.bio.blink);
      pupil.push(sim.bio.pupil);
    }
    // nothing for the first instant (it is a reflex, with a reflex's delay), then quickly most of the way
    expect(at(wince, 1.1)).toBeLessThan(0.1);
    expect(at(wince, 1.6)).toBeGreaterThan(0.7);
    // held while the light is on it, and the pupil goes on answering to the light all the while
    expect(at(wince, 2.9)).toBeGreaterThan(0.6);
    expect(at(pupil, 2.9)).toBeLessThan(at(pupil, 0.9) - 0.1);
    // and it eases open again afterwards
    expect(at(wince, 4.2)).toBeLessThan(at(wince, 2.9) * 0.6);
    expect(at(wince, 7.5)).toBeLessThan(0.05);
    // as often as not it blinks as the light arrives
    const blinked = (seed: number) => {
      const r = seededRng(seed);
      const s2 = new SubjectSim(buildModel(human, r), r);
      (s2 as unknown as { motion: { autoBlink: boolean } }).motion.autoBlink = false;
      for (let i = 0; i < 6 * 60; i++) s2.update(dt);
      s2.setLight(2.8);
      let most = 0;
      for (let i = 0; i < 60; i++) {
        s2.update(dt);
        most = Math.max(most, s2.bio.blink);
      }
      return most > 0.5;
    };
    const times = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter(blinked).length;
    expect(times).toBeGreaterThanOrEqual(3);
    // a room that only brightens a little, or darkens, draws no wince at all
    const mild = new SubjectSim(buildModel(human, seededRng(2)), seededRng(2));
    for (const level of [1.25, 0.2]) {
      mild.setLight(level);
      for (let i = 0; i < 4 * 60; i++) mild.update(dt);
      expect(mild.bio.wince).toBeLessThan(0.02);
    }
  });

  it('hides a response that arrives under a beam, and the machine knows the reading is spoiled', () => {
    // asked in a steady light: a person's pupil opens, and the machine times it
    const clean = watch(human, steady, 12, 1).sim.records[0];
    expect(clean.latency).not.toBeNull();
    expect(clean.disturbed).toBeFalsy();
    // the same question as a searchlight comes through the blind
    const spoiled = watch(human, (t) => (t >= 0.9 && t < 2.6 ? 2.8 : 1), 12, 1).sim.records[0];
    expect(spoiled.disturbed).toBe(true);
    expect(spoiled.latency).toBeNull(); // it looked like no response at all
    // a room that goes dark looks like a response, to a subject who gave none
    const flat = { ...replicant(0), temperament: 'calm' as const };
    const fooled = watch(flat, (t) => (t >= 1 ? 0.15 : 1), 12, 1).sim.records[0];
    expect(fooled.disturbed).toBe(true);
    // either way the machine throws the reading out of its summary
    expect(summarize([spoiled]).missRate).toBe(0);
    expect(Number.isNaN(summarize([spoiled]).meanLatency)).toBe(true);
    expect(summarize([clean, spoiled]).meanLatency).toBeCloseTo(clean.latency!);
    // a speeder's shadow is over too quickly to spoil anything
    const shadow = watch(human, (t) => (t >= 1.2 && t < 1.7 ? 0.6 : 1), 12, 1).sim.records[0];
    expect(shadow.disturbed).toBeFalsy();
    expect(shadow.latency).not.toBeNull();
  });
});
