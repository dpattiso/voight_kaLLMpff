import { describe, expect, it } from 'vitest';
import { advertTimes } from '../audio/Ambience';
import { existsSync, readFileSync } from 'node:fs';
import { ADVERTS } from '../audio/adverts';
import type { StimulusRecord } from '../sim/SubjectSim';
import { seededRng } from '../sim/rng';
import { TEMPERAMENTS, questionBudget } from '../sim/model';
import { normalizeCue, cueLabel, CUES, takeSegments } from './cues';
import { reviewInterview, type AskedQuestion } from './debrief';
import { MANNERS, pickManner } from './manner';
import { PANELS, loadMinimised, saveMinimised, toggleMinimised } from './panels';
import { Patience } from './patience';
import { scoreVerdict, WALKOUT_PENALTY } from './scoring';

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

  it('sets aside a pupil reading that the light in the room spoiled, and says why', () => {
    const asked = [
      ask('The dog is drowning.', 0.8, record(10, { latency: null, disturbed: true })),
      ask('You find a wallet.', 0.6, record(20, {})),
    ];
    const review = reviewInterview(asked, [{ start: 10.4, hold: 0.13 }], 'human', 'calm');
    // the missing response is not held against them...
    expect(review.rows[0].pupil).toEqual({ label: 'spoiled by the light', points: 'neither' });
    // ...but what the face and the skin did still counts
    expect(review.rows[0].flicker.points).toBe('human');
    expect(review.rows[0].flush.points).toBe('human');
    expect(review.hindsight.join(' ')).toContain(
      'One hard question was asked while the light in the room was changing',
    );
    expect(reviewInterview([asked[1]], [], 'human', 'calm').hindsight.join(' ')).not.toContain('light in the room');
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

describe('patience', () => {
  const lasts = (p: Patience, intensities: (i: number) => number, limit = 60): number => {
    for (let i = 0; i < limit; i++) if (p.take(intensities(i)) === 'gone') return i + 1;
    return Infinity;
  };
  const fixed = () => 0.5; // a subject of exactly average patience

  it('runs out under hard questions with no let-up, soonest for the frightened and the legalistic', () => {
    const hammered = (manner: (typeof MANNERS)[number]) => lasts(new Patience(manner, 'calm', 5, fixed), () => 0.8);
    expect(hammered('frightened')).toBeGreaterThanOrEqual(5);
    expect(hammered('frightened')).toBeLessThanOrEqual(9);
    expect(hammered('legalistic')).toBeLessThanOrEqual(10);
    expect(hammered('combative')).toBeGreaterThan(hammered('frightened'));
    expect(hammered('cooperative')).toBeGreaterThan(14);
  });

  it('lasts the interview if the subject is given room to breathe', () => {
    // two hard questions, then a plain one, over and over
    // (the least patient subject there is, at every difficulty, for the whole question budget and a quarter as much again)
    for (const d of [1, 5, 10]) {
      const paced = lasts(new Patience('frightened', 'nervous', d, fixed), (i) => (i % 3 === 2 ? 0.05 : 0.8));
      expect(paced).toBeGreaterThan(questionBudget(d) * 1.25);
    }
    // baseline questions alone never wear anyone down
    expect(lasts(new Patience('frightened', 'nervous', 10, fixed), () => 0.1)).toBe(Infinity);
  });

  it('shows on the way down: settled, restless, on edge, gone', () => {
    const p = new Patience('legalistic', 'guarded', 5, fixed);
    const seen: string[] = [p.composure];
    for (let i = 0; i < 20 && seen[seen.length - 1] !== 'gone'; i++) {
      const now = p.take(0.75);
      if (now !== seen[seen.length - 1]) seen.push(now);
    }
    expect(seen).toEqual(['settled', 'restless', 'on edge', 'gone']);
  });

  it('counts the cost of each hard question straight after another, and forgets it after a plain one', () => {
    const p = new Patience('combative', 'calm', 5, fixed);
    p.take(0.8);
    p.take(0.8);
    expect(p.unbroken).toBe(2);
    p.take(0.25); // neither wears nor settles
    expect(p.unbroken).toBe(2);
    p.take(0.1);
    expect(p.unbroken).toBe(0);
  });

  it('is shorter for harder cases and for the nervous, longer for the sedated', () => {
    const hammered = (t: 'calm' | 'nervous' | 'sedated', d: number) =>
      lasts(new Patience('combative', t, d, fixed), () => 0.8);
    expect(hammered('calm', 10)).toBeLessThan(hammered('calm', 1));
    expect(hammered('nervous', 5)).toBeLessThanOrEqual(hammered('calm', 5));
    expect(hammered('sedated', 5)).toBeGreaterThan(hammered('calm', 5));
  });

  it('costs the examiner whatever the verdict', () => {
    const base = { truth: 'human' as const, difficulty: 5, asked: 8, budget: 20 };
    const kept = scoreVerdict({ ...base, call: 'human' });
    const lost = scoreVerdict({ ...base, call: 'human', walkedOut: true });
    expect(lost.points).toBe(kept.points - WALKOUT_PENALTY * 2);
    expect(lost.breakdown[lost.breakdown.length - 1].label).toBe('Subject walked out');
    expect(lost.correct).toBe(true);
    const wrong = scoreVerdict({ ...base, call: 'replicant', walkedOut: true });
    expect(wrong.points).toBe(scoreVerdict({ ...base, call: 'replicant' }).points - WALKOUT_PENALTY * 2);
  });

  it('is explained afterwards', () => {
    const r = (time: number): StimulusRecord => ({
      time,
      intensity: 0.8,
      latency: 0.4,
      peakDilation: 0.1,
      blushDelta: 0.2,
      bpmDelta: 8,
      done: true,
    });
    const asked: AskedQuestion[] = [0.05, 0.8, 0.1, 0.8, 0.7, 0.9].map((intensity, i) => ({
      text: `q${i}`,
      intensity,
      record: { ...r(i * 10), intensity },
    }));
    const review = reviewInterview(asked, [], 'human', 'nervous', 'frightened');
    expect(review.hindsight[0]).toContain('walked out after 3 hard questions');
    expect(review.hindsight[0]).toContain('frightened');
    expect(reviewInterview(asked, [], 'human', 'nervous').hindsight.join(' ')).not.toContain('walked out');
  });
});

describe("the advertising barge's announcer", () => {
  it('names each advert as it takes the screen, and stops before the barge has gone', () => {
    // 20 s of barge; advert 1 is showing with 2 s left; each is held 4.5 s
    const times = advertTimes(20, 1, 2, 4.5, 3);
    expect(times.map(([, advert]) => advert)).toEqual([2, 0, 1, 2]);
    expect(times[0][0]).toBeCloseTo(2.3);
    expect(times[1][0] - times[0][0]).toBeCloseTo(4.5);
    expect(times[times.length - 1][0]).toBeLessThanOrEqual(20 - 3.6);
  });

  it('names the one already showing only if there is time to say it', () => {
    expect(advertTimes(20, 0, 4.2, 4.5, 3)[0]).toEqual([0.3, 0]);
    expect(advertTimes(20, 0, 3, 4.5, 3)[0][1]).toBe(1);
    expect(advertTimes(2, 0, 4.2, 4.5, 3)).toEqual([]);
  });

  it('has a recording for every advert, short enough to say while it is on the screen', () => {
    expect(ADVERTS).toHaveLength(3);
    for (const advert of ADVERTS) {
      const file = `public/adverts/${advert.file}`;
      expect(existsSync(file), file).toBe(true);
      const wav = readFileSync(file);
      expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
      const seconds = (wav.length - 44) / 2 / wav.readUInt32LE(24);
      // (slowed down as it is played, it still has to fit the 4.5 s the advert is on the screen)
      expect(seconds / advert.muffle.rate).toBeGreaterThan(1.5);
      expect(seconds / advert.muffle.rate).toBeLessThan(3.6);
    }
    expect(ADVERTS.map((a) => a.says).join(' ')).toMatch(/Somna.*维拉光学.*Kestrel/);
  });

  it('muffles each one in its own way, well below where speech is clear', () => {
    const walls = ADVERTS.map((a) => a.muffle);
    // consonants live above 2 kHz: nothing up there gets through
    for (const m of walls) expect(m.lowpass).toBeLessThanOrEqual(1500);
    expect(new Set(walls.map((m) => m.lowpass)).size).toBe(3);
    expect(new Set(walls.map((m) => m.echo[0])).size).toBe(3);
    expect(walls.filter((m) => m.boom).length).toBe(1);
    expect(walls.filter((m) => m.band).length).toBe(1);
  });
});

describe('panels that fold away', () => {
  const store = () => {
    const kept = new Map<string, string>();
    return {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
    };
  };

  it('start open, and stay as they were left', () => {
    const storage = store();
    const panels = loadMinimised(storage);
    expect(panels.size).toBe(0);
    expect(toggleMinimised(panels, 'cards')).toBe(true);
    expect(toggleMinimised(panels, 'dossier')).toBe(true);
    expect(toggleMinimised(panels, 'cards')).toBe(false);
    saveMinimised(panels, storage);
    expect([...loadMinimised(storage)]).toEqual(['dossier']);
  });

  it('ignore anything saved that makes no sense', () => {
    for (const junk of ['not json', '{"dossier":true}', '["nonsense", 3, "talk"]', 'null']) {
      const storage = store();
      storage.setItem('vk-panels', junk);
      const panels = loadMinimised(storage);
      for (const id of panels) expect(PANELS).toContain(id);
      expect(panels.size).toBeLessThanOrEqual(1);
    }
    // and manage without anywhere to save
    const broken = {
      getItem: () => {
        throw new Error('no storage');
      },
      setItem: () => {
        throw new Error('no storage');
      },
    };
    expect(loadMinimised(broken).size).toBe(0);
    expect(() => saveMinimised(new Set(['talk']), broken)).not.toThrow();
  });
});
