import { describe, expect, it } from 'vitest';
import { keepable } from '../game/houseRules';
import type { AskRequest, PublicCharacter } from '../game/types';
import { CONVERSATIONS, CRUDE_REPLICANT, EXAMINER_QUESTIONS, HUMAN_PORTER } from './conversations';
import {
  RETAKES,
  goodTake,
  asRecording,
  planCases,
  readSitting,
  recordCase,
  recordingFile,
  separation,
  separationTable,
  unreported,
  type Case,
} from './recorder';
import { RECORDINGS } from './recordings';
import { readReply } from './state';

const person = (id: string, temperament: PublicCharacter['temperament'], smokeChance = 0): PublicCharacter =>
  ({ id, name: id, temperament, smokeChance }) as unknown as PublicCharacter;

const CAST = [person('ada', 'calm'), person('bo', 'nervous', 1), person('cy', 'guarded'), person('di', 'sedated')];

const someone = (more: Partial<Case> = {}): Case => ({
  who: 'ada',
  difficulty: 3,
  subject: { nature: 'human', sophistication: 0, temperament: 'calm' },
  manner: 'cooperative',
  unaware: false,
  dawning: false,
  familiar: false,
  smokes: false,
  seed: 4,
  ...more,
});

describe('who the scripted examiner questions', () => {
  it('is each of them twice, once as a person and once as a replicant, at every level asked for', () => {
    const cases = planCases(CAST, [1, 5, 10], 2, 3);
    expect(cases).toHaveLength(12);
    for (let i = 0; i < cases.length; i += 2) {
      const [a, b] = [cases[i], cases[i + 1]];
      expect(a.who).toBe(b.who);
      expect(a.difficulty).toBe(b.difficulty);
      expect(a.subject.nature).toBe('human');
      expect(b.subject.nature).toBe('replicant');
      // (whoever they are, they have the temperament that is on their file)
      expect(a.subject.temperament).toBe(CAST.find((c) => c.id === a.who)?.temperament);
      expect(b.subject.temperament).toBe(a.subject.temperament);
      // a person is none of the things a replicant can be
      expect(a.unaware || a.dawning || a.familiar).toBe(false);
      expect(a.subject.sophistication).toBe(0);
      // and one that does not know what it is has nothing to work on the examiner with
      if (b.unaware) expect(b.familiar).toBe(false);
      if (b.dawning) expect(b.unaware).toBe(true);
    }
    // nobody is brought in twice while there are others to bring
    expect(new Set(cases.slice(0, 8).map((c) => c.who)).size).toBe(4);
    // the make goes by the level
    const make = (level: number) => cases.find((c) => c.difficulty === level && c.subject.nature === 'replicant');
    expect(make(1)?.subject.sophistication).toBeLessThan(0.2);
    expect(make(10)?.subject.sophistication).toBeGreaterThan(0.85);
  });

  it('is the same list for the same seed, and another for another', () => {
    expect(planCases(CAST, [2, 6], 2, 9)).toEqual(planCases(CAST, [2, 6], 2, 9));
    expect(planCases(CAST, [2, 6], 2, 9)).not.toEqual(planCases(CAST, [2, 6], 2, 10));
  });
});

describe('taking an interview down', () => {
  it('puts every question, with what has been said so far and who they are told they are', async () => {
    const asked: AskRequest[] = [];
    const c = someone({
      subject: { nature: 'replicant', sophistication: 0.9, temperament: 'calm' },
      unaware: true,
      dawning: true,
      smokes: true,
    });
    const taken = await recordCase(c, async (request) => {
      asked.push(request);
      return `<<hit 0.2 | feeling none | nerves 0.2 | anger 0.0 | lying no>>\nAnswer ${asked.length}.`;
    });
    expect(taken.walkedOut).toBe(false);
    expect(taken.turns.map((t) => t.question)).toEqual(EXAMINER_QUESTIONS.map(([q]) => q));
    expect(taken.turns.map((t) => t.intensity)).toEqual(EXAMINER_QUESTIONS.map(([, i]) => i));
    expect(asked).toHaveLength(EXAMINER_QUESTIONS.length);
    for (const [i, request] of asked.entries()) {
      expect(request).toMatchObject({
        characterId: 'ada',
        nature: 'replicant',
        sophistication: 0.9,
        unaware: true,
        smoker: true,
        limit: 'leave',
        stance: 'seated',
      });
      expect(request.history).toHaveLength(i);
      if (i) expect(request.history[i - 1].answer).toContain(`Answer ${i}.`);
      // (the model reads its own last state line back)
      if (i) expect(request.history[i - 1].answer.startsWith('<<hit 0.2')).toBe(true);
    }
    // the time goes on, and one that is coming to see what it is comes nearer with each hard question
    expect(asked[3].elapsed).toBeGreaterThan(asked[1].elapsed ?? 0);
    expect(asked[0].doubt).toBe(0);
    expect(asked[asked.length - 1].doubt).toBeGreaterThan(0);
    // (one that is not of that kind is told nothing about it)
    const plain: AskRequest[] = [];
    await recordCase(someone(), async (request) => (plain.push(request), 'Yes.'));
    expect(plain.every((r) => r.doubt === undefined)).toBe(true);
  });

  it('holds what they report to what a state could have come to, and takes a reply with no report as it is', async () => {
    const replies = [
      '<<hit 0.0 | feeling none | nerves 0.1 | anger 0.0 | lying no>>\nFine.',
      '<<hit 0.9 | feeling fear | nerves 1.0 | anger 1.0 | lying no>>\n  Not fine.  ',
      'Nothing to report.',
    ];
    let n = 0;
    const taken = await recordCase(someone(), async () => replies[n++], EXAMINER_QUESTIONS.slice(0, 3));
    const second = readReply(taken.turns[1].reply);
    expect(second.state?.nerves).toBeLessThan(0.6);
    expect(second.spoken.trim()).toBe('Not fine.');
    expect(taken.turns[2].reply).toBe('Nothing to report.');
  });

  it('stops where they go: when their patience is gone, or when they say they are going with it nearly gone', async () => {
    const hard: Array<[string, number]> = Array.from({ length: 30 }, (_, i) => [`Hard question ${i + 1}.`, 0.9]);
    const short = someone({
      manner: 'combative',
      subject: { nature: 'human', sophistication: 0, temperament: 'nervous' },
    });
    const worn = await recordCase(short, async () => '<<hit 0.8 | feeling anger | intent stay>>\nNo.', hard);
    expect(worn.walkedOut).toBe(true);
    expect(worn.turns.length).toBeLessThan(hard.length);
    expect(worn.turns[worn.turns.length - 1].composure).toBe('gone');
    // (said while they are still settled, it is only said)
    const leaves = '<<hit 0.8 | feeling anger | intent leave>>\nI am going.';
    const early = await recordCase(someone(), async () => leaves, EXAMINER_QUESTIONS.slice(0, 2));
    expect(early.walkedOut).toBe(false);
    // (said on edge, it is done: and that is sooner than their patience would have run out by itself)
    let n = 0;
    const stay = '<<hit 0.8 | feeling anger | intent stay>>\nNo.';
    const going = await recordCase(short, async () => (++n >= worn.turns.length - 1 ? leaves : stay), hard);
    expect(going.walkedOut).toBe(true);
    expect(going.turns.length).toBeLessThanOrEqual(worn.turns.length);
  });

  it('takes a reply again if it is one the house would not print, and gives up after a few goes', async () => {
    expect(keepable('Got stung on the eyelid when I was a kid.')).toBe(true);
    expect(keepable('A dead tree by the fence.')).toBe(false);
    // (and a reply that came to nothing at all is a spoiled take too)
    expect(goodTake('<')).toBe(false);
    expect(goodTake('[silence]')).toBe(true);
    const takes = ['A dead tree by the fence.', 'It could die out there.', 'A bare tree by the fence.'];
    let n = 0;
    const taken = await recordCase(someone(), async () => takes[n++], EXAMINER_QUESTIONS.slice(0, 1));
    expect(taken.turns[0].reply).toBe('A bare tree by the fence.');
    expect(n).toBe(3);
    // (one that never comes right is kept as it last came: and the tests on what is kept will say so)
    let asked = 0;
    await recordCase(someone(), async () => (asked++, 'Dead.'), EXAMINER_QUESTIONS.slice(0, 1));
    expect(asked).toBe(RETAKES + 1);
  });

  it('is kept under a name that says who it was, and as a conversation that can be played', async () => {
    const c = someone({ difficulty: 7, who: 'bo' });
    const taken = await recordCase(c, async () => 'Yes.', EXAMINER_QUESTIONS.slice(0, 2));
    const recording = asRecording(c, taken, 'a-model', '2049-11-15');
    expect(recordingFile(recording)).toBe('L07-bo-human.json');
    expect(recording).toMatchObject({ who: 'bo', difficulty: 7, limit: 'leave', model: 'a-model', walkedOut: false });
    expect(recording.turns).toHaveLength(2);
    expect(recording.name).toContain('level 7');
  });
});

describe('what the reference examiner makes of a written conversation', () => {
  it('calls the porter a person and the crude replicant a replicant, nearly every sitting', () => {
    const written = CONVERSATIONS.map((c) => ({ ...c, difficulty: c.subject.sophistication >= 1 ? 10 : 1 }));
    const rows = separation(written, 30);
    const row = (difficulty: number, nature: string) =>
      rows.find((r) => r.difficulty === difficulty && r.nature === nature);
    expect(row(1, 'human')?.rightWithScope).toBeGreaterThan(0.85);
    expect(row(1, 'replicant')?.rightWithScope).toBeGreaterThan(0.85);
    expect(row(1, 'replicant')?.suspicion).toBeGreaterThan((row(1, 'human')?.suspicion ?? 0) + 0.3);
    // (the best make is the hard one: it is not held to anything here, only reported)
    expect(row(10, 'replicant')).toBeDefined();
    expect(separationTable(rows).split('\n')).toHaveLength(rows.length + 1);
  });

  it('is the same for the same sitting, and has the state lines to thank for some of it', () => {
    expect(readSitting(HUMAN_PORTER, 5)).toEqual(readSitting(HUMAN_PORTER, 5));
    const bare = unreported(CRUDE_REPLICANT);
    expect(bare.turns.every((t) => !t.reply.includes('<<'))).toBe(true);
    expect(bare.turns[0].reply).toBe('Night porter at the Calloway hotel. Eleven years.');
  });
});

describe('the recordings that are kept', () => {
  it('are whole: who it was, the examiner’s own questions in order, and a reply to each', () => {
    for (const r of RECORDINGS) {
      expect(r.who, r.name).toBeTruthy();
      expect(r.turns.length, r.name).toBeGreaterThan(0);
      if (!r.walkedOut) expect(r.turns, r.name).toHaveLength(EXAMINER_QUESTIONS.length);
      for (const [i, turn] of r.turns.entries()) {
        expect(turn.question, r.name).toBe(EXAMINER_QUESTIONS[i][0]);
        expect(turn.intensity, r.name).toBe(EXAMINER_QUESTIONS[i][1]);
        expect(goodTake(readReply(turn.reply).spoken), `${r.name}, answer ${i + 1}`).toBe(true);
      }
      expect(recordingFile(r)).toMatch(/^L\d\d-[a-z-]+-(human|replicant)\.json$/);
    }
  });

  it('say nothing the house rules would not have said', () => {
    for (const r of RECORDINGS)
      for (const [i, turn] of r.turns.entries()) expect(keepable(turn.reply), `${r.name}, answer ${i + 1}`).toBe(true);
  });

  it('still tell the two apart: widely up to the middle levels, and by less and less after', () => {
    const rows = separation(RECORDINGS, 16);
    const of = (level: number, nature: string) => rows.find((r) => r.difficulty === level && r.nature === nature);
    const levels = [...new Set(rows.map((r) => r.difficulty))].filter((l) => of(l, 'human') && of(l, 'replicant'));
    const gap = (level: number) => (of(level, 'replicant')?.suspicion ?? 0) - (of(level, 'human')?.suspicion ?? 0);
    for (const level of levels) {
      // (a replicant always reads the more like one, taken together)
      expect(gap(level), `level ${level}`).toBeGreaterThan(0.1);
      if (level > 7) continue;
      expect(gap(level), `level ${level}`).toBeGreaterThan(0.3);
      expect(of(level, 'replicant')?.rightWithScope, `level ${level}`).toBeGreaterThan(0.9);
    }
    // and the gap closes as the make improves, which is the whole of the difficulty
    if (levels.length >= 2) expect(gap(levels[0])).toBeGreaterThan(gap(levels[levels.length - 1]) * 2);
  });

  it('are hard at the top, and not a coin toss: the examiner by the book is right about two times in three', () => {
    const top = separation(RECORDINGS, 16).filter((r) => r.difficulty >= 9);
    if (top.length < 4) return;
    const mean = (pick: (r: (typeof top)[number]) => number) =>
      top.reduce((n, r) => n + pick(r) * r.recordings, 0) / top.reduce((n, r) => n + r.recordings, 0);
    expect(mean((r) => r.right)).toBeGreaterThan(0.55);
    expect(mean((r) => r.right)).toBeLessThan(0.85);
    expect(mean((r) => r.rightWithScope)).toBeGreaterThan(0.58);
    expect(mean((r) => r.rightWithScope)).toBeLessThan(0.88);
  });

  it('read a person as a person more often than not, at every level taken', () => {
    // (what the model reports of itself runs low, and is brought up to the questions' scale: SubjectSim.ts, REPORT_SCALE)
    for (const row of separation(RECORDINGS, 16).filter((r) => r.nature === 'human'))
      expect(row.right, `level ${row.difficulty}`).toBeGreaterThan(0.6);
  });

  it('nearly all say how the question landed, as whoever plays the subject is asked to', () => {
    const replies = RECORDINGS.flatMap((r) => r.turns);
    if (!replies.length) return;
    const reported = replies.filter((t) => readReply(t.reply).state).length;
    expect(reported / replies.length).toBeGreaterThan(0.9);
  });
});
