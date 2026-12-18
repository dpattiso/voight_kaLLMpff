import { describe, expect, it } from 'vitest';
import { buildModel } from '../sim/model';
import { SubjectSim } from '../sim/SubjectSim';
import { JUDGED_AFTER, TraceLog } from './devTrace';

const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

/** Sit somebody down, ask them some hard questions with a gap between, and keep the trace of it. */
function run(nature: 'human' | 'replicant', seed: number, questions = 6): { log: TraceLog; sim: SubjectSim } {
  const random = rng(seed);
  const sim = new SubjectSim(buildModel({ nature, sophistication: 0.2, temperament: 'calm' }, random), random);
  const log = new TraceLog();
  log.reset({ name: 'somebody', nature, temperament: 'calm', about: '' });
  const step = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 30) {
      sim.update(1 / 30);
      const mood = sim.moodNow;
      log.sample({ t: sim.time, pupil: sim.bio.pupil, bpm: sim.bio.bpm, blush: sim.bio.blush, ...mood });
    }
  };
  step(3);
  for (let i = 0; i < questions; i++) {
    const record = sim.stimulate(0.85);
    log.mark({ t: record.time, kind: 'landed', text: `question ${i}`, intensity: 0.85, record });
    step(7);
  }
  return { log, sim };
}

describe("the developer's trace", () => {
  it('reads a person as a person and a crude replicant as a replicant, over a few hard questions', () => {
    let people = 0,
      made = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const person = run('human', seed);
      const a = person.log.tally(person.sim.expression.log, person.sim.time);
      if (a.human > a.replicant) people++;
      const replicant = run('replicant', seed);
      const b = replicant.log.tally(replicant.sim.expression.log, replicant.sim.time);
      if (b.replicant > b.human) made++;
    }
    expect(people).toBeGreaterThanOrEqual(10);
    expect(made).toBeGreaterThanOrEqual(10);
  });

  it('marks where a person would have answered, and where this one did', () => {
    const { log, sim } = run('human', 3, 2);
    const [first] = log.verdicts(sim.expression.log, sim.time);
    expect(first.expected[0]).toBeGreaterThan(first.at);
    expect(first.expected[1]).toBeGreaterThan(first.expected[0]);
    expect(first.onset).toBeGreaterThan(first.at);
    expect(first.open).toBe(false);
  });

  it('does not judge a response that is still being measured', () => {
    const { log, sim } = run('replicant', 5, 1);
    const record = sim.stimulate(0.9);
    log.mark({ t: record.time, kind: 'landed', text: 'one more', intensity: 0.9, record });
    const last = log.verdicts(sim.expression.log, sim.time).at(-1)!;
    expect(last.open).toBe(true);
    expect(last.flush.points).toBe('neither');
    expect(last.pupil.label).toBe('measuring…');
    // (and it is, once the time is up)
    expect(log.verdicts(sim.expression.log, sim.time + JUDGED_AFTER + 1).at(-1)!.open).toBe(false);
  });

  it('keeps its readings sparse, and tears the paper off for a new subject', () => {
    const { log } = run('human', 2, 1);
    expect(log.samples.length).toBeLessThan(10 * 16);
    expect(log.samples.length).toBeGreaterThan(10 * 10);
    log.reset(undefined);
    expect(log.samples).toHaveLength(0);
    expect(log.events).toHaveLength(0);
  });
});
