import { describe, expect, it } from 'vitest';
import type { EyeFrame } from '../eye/EyeRenderer';
import type { StimulusRecord } from '../sim/SubjectSim';
import { seededRng } from '../sim/rng';
import { TEMPERAMENTS } from '../sim/model';
import { normalizeCue, cueLabel, CUES, takeSegments } from './cues';
import { reviewInterview, type AskedQuestion } from './debrief';
import { MANNERS, pickManner } from './manner';
import { REPLAY, Tape, blend } from './Tape';

const frame = (time: number, pupil: number): EyeFrame =>
  ({
    time,
    bio: { pupil, gazeX: time, blink: 0 },
    lights: { key: 1, sweep: 0, ambient: [0.1, 0.2, 0.3], occludeDir: 1 },
    ember: 0,
    smoke: 0,
  }) as unknown as EyeFrame;

describe('the response tape', () => {
  const recorded = () => {
    const tape = new Tape();
    for (let i = 0; i <= 600; i++) {
      const at = i / 60;
      if (i === 300) tape.markQuestion(at); // a question lands at 5 s
      tape.record(at, frame(at, 0.3 + at / 100));
    }
    return tape;
  };

  it('has nothing to replay before a question, or before the subject has had time to react', () => {
    const tape = new Tape();
    for (let i = 0; i < 120; i++) tape.record(i / 60, frame(i / 60, 0.3));
    expect(tape.replay()).toBe(false);
    tape.markQuestion(2);
    expect(tape.replay()).toBe(false);
    for (let i = 120; i < 170; i++) tape.record(i / 60, frame(i / 60, 0.3));
    expect(tape.replay()).toBe(true);
  });

  it('runs the response back at a quarter speed, from just before the question', () => {
    const tape = recorded();
    expect(tape.replay()).toBe(true);
    const first = tape.step(1 / 60)!;
    expect(first.time).toBeCloseTo(5 - REPLAY.before, 1);
    expect(tape.sinceQuestion).toBeCloseTo(-REPLAY.before, 1);
    // four seconds of watching is one second of what happened
    let last = first;
    for (let i = 0; i < 240; i++) last = tape.step(1 / 60) ?? last;
    expect(last.time - first.time).toBeCloseTo(1, 1);
    expect(tape.playing).toBe(true);
  });

  it('ends when the response has been shown, and can be stopped early', () => {
    const tape = recorded();
    tape.replay();
    let shown = 0;
    while (tape.step(1 / 30)) shown++;
    expect(shown).toBeGreaterThan(((REPLAY.before + REPLAY.after) / REPLAY.rate) * 30 * 0.9);
    expect(tape.playing).toBe(false);
    tape.replay();
    tape.stop();
    expect(tape.step(1 / 60)).toBeUndefined();
  });

  it('keeps its own copy of each moment, and glides between them', () => {
    const tape = new Tape();
    const live = frame(0, 0.3);
    tape.record(0, live);
    live.bio.pupil = 0.9; // the live readings move on
    tape.markQuestion(0);
    tape.record(1, frame(1, 0.5));
    expect(tape.replay()).toBe(true);
    const shown = tape.step(2)!; // half a second in
    expect(shown.bio.pupil).toBeCloseTo(0.4, 2);
    const mid = blend(frame(0, 0.2), frame(1, 0.4), 0.25);
    expect(mid.bio.pupil).toBeCloseTo(0.25);
    expect(mid.lights.ambient[2]).toBeCloseTo(0.3);
  });

  it('still has the response after a long answer, until the next question', () => {
    const tape = new Tape();
    tape.record(9.9, frame(9.9, 0.3));
    tape.markQuestion(10);
    // the subject talks for a minute and a half
    for (let i = 0; i <= 5400; i++) tape.record(10 + i / 60, frame(10 + i / 60, 0.3));
    expect(tape.replay()).toBe(true);
    expect(tape.step(1 / 60)!.time).toBeCloseTo(9.9, 1);
    let shown = 0;
    while (tape.step(1 / 30)) shown++;
    // no more than the few seconds around the question
    expect(shown).toBeLessThan(((REPLAY.before + REPLAY.after) / REPLAY.rate) * 30 + 2);
    // the next question replaces it
    tape.markQuestion(100.1);
    expect(tape.replay()).toBe(false);
  });

  it('forgets the last subject', () => {
    const tape = recorded();
    tape.clear();
    expect(tape.replay()).toBe(false);
  });
});

describe('the interview reviewed', () => {
  const record = (time: number, over: Partial<StimulusRecord>): StimulusRecord => ({
    time,
    intensity: 0.7,
    latency: 0.4,
    peakDilation: 0.12,
    blushDelta: 0.25,
    bpmDelta: 10,
    done: true,
    ...over,
  });
  const ask = (text: string, intensity: number, r: StimulusRecord): AskedQuestion => ({
    text,
    intensity,
    record: { ...r, intensity },
  });

  it('reads a person: prompt, flushed, with a flicker that is gone at once', () => {
    const asked = [
      ask('What is your name?', 0.05, record(0, { latency: null, peakDilation: 0, blushDelta: 0 })),
      ask('The dog is drowning.', 0.8, record(10, {})),
    ];
    const review = reviewInterview(asked, [{ start: 10.4, hold: 0.13 }], 'human', 'calm');
    expect(review.rows[0].provoking).toBe(false);
    expect(review.rows[0].pupil.points).toBe('neither');
    const hard = review.rows[1];
    expect([hard.pupil.points, hard.flush.points, hard.flicker.points]).toEqual(['human', 'human', 'human']);
    expect(hard.flicker.label).toContain('0.4');
    expect(review.hindsight[0]).toContain('3 readings pointed to a person');
    expect(review.hindsight.join(' ')).toContain('The dog is drowning.');
  });

  it('reads a crude replicant: late or absent, flat, and a flicker that is performed or missing', () => {
    const asked = [
      ask('The dog is drowning.', 0.8, record(10, { latency: 1.4, blushDelta: 0.02 })),
      ask('You find a wallet.', 0.6, record(20, { latency: null, blushDelta: 0.01, peakDilation: 0 })),
    ];
    const review = reviewInterview(asked, [{ start: 11.6, hold: 0.8 }], 'replicant', 'calm');
    expect(review.rows[0].pupil).toEqual({ label: 'late, 1.40 s', points: 'replicant' });
    expect(review.rows[0].flush.points).toBe('replicant');
    expect(review.rows[0].flicker.label).toContain('late and held');
    expect(review.rows[1].pupil.label).toBe('no response');
    expect(review.rows[1].flicker).toEqual({ label: 'none', points: 'replicant' });
    expect(review.hindsight[0]).toContain('pointed to a replicant');
  });

  it('allows for temperament, and says so when the readings misled', () => {
    // a sedated person is slow and flat: that is not held against them...
    const slow = record(10, { latency: 0.8, blushDelta: 0.1 });
    expect(reviewInterview([ask('q', 0.7, slow)], [], 'human', 'sedated').rows[0].pupil.points).toBe('human');
    expect(reviewInterview([ask('q', 0.7, slow)], [], 'human', 'calm').rows[0].pupil.points).toBe('replicant');
    // ...and when most readings point the wrong way, the review explains why
    const flat = [
      ask('a', 0.7, record(10, { latency: 1.3, blushDelta: 0.03 })),
      ask('b', 0.8, record(20, { latency: 1.2, blushDelta: 0.02 })),
    ];
    const review = reviewInterview(flat, [], 'human', 'sedated');
    expect(review.hindsight.join(' ')).toContain('sedated subject reads slow and flat');
  });

  it('notices whether the response grows with the question', () => {
    const grows = [0.35, 0.6, 0.9].map((i, n) => ask(`q${n}`, i, record(n * 10, { peakDilation: i * 0.2 })));
    expect(reviewInterview(grows, [], 'human', 'calm').hindsight.join(' ')).toContain('The harder the question');
    const same = [0.35, 0.6, 0.9].map((i, n) =>
      ask(`q${n}`, i, record(n * 10, { peakDilation: 0.05 + (n === 1 ? 0.004 : 0) })),
    );
    expect(reviewInterview(same, [], 'replicant', 'calm').hindsight.join(' ')).toContain(
      'much the same whatever was asked',
    );
  });

  it('says so when only baseline questions were asked', () => {
    const review = reviewInterview([ask('Name?', 0.05, record(0, { latency: null }))], [], 'human', 'calm');
    expect(review.hindsight[0]).toContain('No provoking question');
  });
});

describe('manner', () => {
  it('comes from temperament and chance alone', () => {
    for (const temperament of TEMPERAMENTS) {
      const rng = seededRng(7);
      const seen = new Set(Array.from({ length: 200 }, () => pickManner(temperament, rng)));
      expect(seen.size).toBeGreaterThan(1);
      for (const manner of seen) expect(MANNERS).toContain(manner);
    }
    // the nervous are mostly frightened; the guarded never are
    const rng = seededRng(3);
    const nervous = Array.from({ length: 400 }, () => pickManner('nervous', rng));
    expect(nervous.filter((m) => m === 'frightened').length).toBeGreaterThan(150);
    expect(Array.from({ length: 400 }, () => pickManner('guarded', rng))).not.toContain('frightened');
  });
});

describe('cues for pushing back', () => {
  it('are understood however the model writes them', () => {
    expect(normalizeCue('silence')).toBe('silence');
    expect(normalizeCue('Says nothing.')).toBe('silence');
    expect(normalizeCue('leans forward')).toBe('lean in');
    expect(normalizeCue('sits back')).toBe('lean back');
    expect(normalizeCue('starts to rise')).toBe('stand');
    for (const cue of CUES) expect(cueLabel(cue)).toMatch(/^\(.+\)$/);
  });

  it('are performed, not spoken', () => {
    const { segments } = takeSegments('[silence] I want someone here with me. [stand]', true);
    expect(segments).toEqual([
      { kind: 'cue', cue: 'silence' },
      { kind: 'speech', text: 'I want someone here with me. ' },
      { kind: 'cue', cue: 'stand' },
    ]);
  });
});
