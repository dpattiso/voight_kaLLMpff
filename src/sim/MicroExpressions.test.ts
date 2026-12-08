import { describe, expect, it } from 'vitest';
import { buildModel, type SubjectProfile, type Temperament } from './model';
import { seededRng } from './rng';
import { SubjectSim } from './SubjectSim';

const human = (temperament: Temperament = 'calm'): SubjectProfile => ({
  nature: 'human',
  sophistication: 0,
  temperament,
});
const replicant = (sophistication: number): SubjectProfile => ({
  nature: 'replicant',
  sophistication,
  temperament: 'calm',
});

interface Watched {
  /** Share of questions followed by a flicker of expression. */
  rate: number;
  /** Mean seconds from question to flicker, and mean seconds it was held. */
  delay: number;
  hold: number;
  peakTremor: number;
  peakSweat: number;
  squint: [number, number];
  brow: [number, number];
}

/** Put a run of questions to a subject, a few seconds apart, and watch the face. */
function watch(profile: SubjectProfile, intensity: number, seeds = 12, questions = 12): Watched {
  let asked = 0,
    flickers = 0,
    delay = 0,
    hold = 0,
    peakTremor = 0,
    peakSweat = 0;
  const squint: [number, number] = [0, 0],
    brow: [number, number] = [0, 0];
  for (let seed = 1; seed <= seeds; seed++) {
    const rng = seededRng(seed * 7919);
    const sim = new SubjectSim(buildModel(profile, rng), rng);
    const times: number[] = [];
    for (let q = 0; q < questions; q++) {
      times.push(sim.time);
      sim.stimulate(intensity);
      for (let i = 0; i < 6 * 60; i++) {
        sim.update(1 / 60);
        peakTremor = Math.max(peakTremor, sim.bio.tremor);
        peakSweat = Math.max(peakSweat, sim.bio.sweat);
        squint[0] = Math.min(squint[0], sim.bio.squint);
        squint[1] = Math.max(squint[1], sim.bio.squint);
        brow[0] = Math.min(brow[0], sim.bio.brow);
        brow[1] = Math.max(brow[1], sim.bio.brow);
      }
    }
    asked += questions;
    for (const f of sim.expression.log) {
      const asked = times.filter((t) => t <= f.start).pop() ?? 0;
      flickers++;
      delay += f.start - asked;
      hold += f.hold;
    }
  }
  return {
    rate: flickers / asked,
    delay: delay / flickers,
    hold: hold / flickers,
    peakTremor,
    peakSweat,
    squint,
    brow,
  };
}

describe('flickers of expression', () => {
  it('cross a human face quickly after a hard question, and are gone at once', () => {
    const seen = watch(human(), 0.9);
    expect(seen.rate).toBeGreaterThan(0.75);
    expect(seen.delay).toBeGreaterThan(0.3);
    expect(seen.delay).toBeLessThan(0.5);
    expect(seen.hold).toBeLessThan(0.2);
  });

  it('are rare in a crude replicant, and late and lingering when they come', () => {
    const seen = watch(replicant(0), 0.9);
    expect(seen.rate).toBeLessThan(0.2);
    expect(seen.delay).toBeGreaterThan(1.1);
    expect(seen.hold).toBeGreaterThan(0.5);
  });

  it('converge on the human pattern as the replicant gets more advanced', () => {
    const person = watch(human(), 0.9);
    const gaps = [0, 0.5, 1].map((s) => {
      const seen = watch(replicant(s), 0.9);
      return { rate: person.rate - seen.rate, delay: seen.delay - person.delay, hold: seen.hold - person.hold };
    });
    for (let i = 1; i < gaps.length; i++) {
      expect(gaps[i].rate).toBeLessThan(gaps[i - 1].rate);
      expect(gaps[i].delay).toBeLessThan(gaps[i - 1].delay);
      expect(gaps[i].hold).toBeLessThan(gaps[i - 1].hold);
    }
    // the most advanced model is close, and still not quite there
    expect(gaps[2].delay).toBeLessThan(0.15);
    expect(gaps[2].delay).toBeGreaterThan(0);
  });

  it('are not drawn from a human by calibration questions', () => {
    expect(watch(human(), 0.1).rate).toBe(0);
  });

  it('stay within what a face can do', () => {
    for (const profile of [human(), human('nervous'), replicant(0), replicant(1)]) {
      const seen = watch(profile, 1, 4);
      expect(seen.squint[0]).toBeGreaterThanOrEqual(0);
      expect(seen.squint[1]).toBeLessThanOrEqual(1);
      expect(seen.brow[0]).toBeGreaterThanOrEqual(-1);
      expect(seen.brow[1]).toBeLessThanOrEqual(1);
    }
  });
});

describe('strain', () => {
  it('sets a pressed human trembling and sweating, and leaves a crude replicant dry and still', () => {
    const person = watch(human(), 0.95);
    expect(person.peakTremor).toBeGreaterThan(0.4);
    expect(person.peakSweat).toBeGreaterThan(0.25);
    const machine = watch(replicant(0), 0.95);
    expect(machine.peakTremor).toBeLessThan(0.05);
    expect(machine.peakSweat).toBeLessThan(0.05);
  });

  it('does not show on a human asked only easy questions', () => {
    const seen = watch(human(), 0.1);
    expect(seen.peakTremor).toBeLessThan(0.05);
    expect(seen.peakSweat).toBeLessThan(0.05);
  });

  it('is a matter of temperament as well as nature', () => {
    // a sedated human shows less of it than a calm one; a nervous one twitches unasked
    expect(watch(human('sedated'), 0.95).peakSweat).toBeLessThan(watch(human(), 0.95).peakSweat);
    expect(watch(human('nervous'), 0.1, 12, 20).rate).toBeGreaterThan(0);
  });
});
