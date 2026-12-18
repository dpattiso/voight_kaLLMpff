import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { heuristicRating } from '../../server/rate';
import { actNote, RATER_PROMPT } from '../../server/prompts';
import type { SubjectProfile } from '../sim/model';
import type { VoiceEngine } from '../voice/types';
import { DRAWN_SECONDS } from './escalation';
import { Interview, type InterviewHooks, type RoundState, type Verdict } from './Interview';
import { mightFree, saysFreeToGo } from './release';
import { FREED } from './scenarios';
import { scoreVerdict } from './scoring';
import type { PublicCharacter, Rating } from './types';

// Letting somebody go by saying so (release.ts).

const model = vi.hoisted(() => ({
  reply: '',
  requests: [] as Array<Record<string, unknown>>,
  rated: [] as string[],
  /** What the rater says of the next thing put to it: or that it cannot be reached. */
  release: false as boolean | 'down',
}));

vi.mock('./api', () => ({
  fetchCharacters: async () => [
    {
      id: 'ada',
      name: 'Ada',
      age: 40,
      occupation: 'clerk',
      dossier: '',
      temperament: 'calm',
      iris: 'brown',
      irisSeed: 1,
      smokeChance: 0,
      voice: {},
      interview: ['Where do you work?'],
    } as unknown as PublicCharacter,
  ],
  askSubject: async function* (request: Record<string, unknown>) {
    model.requests.push(JSON.parse(JSON.stringify(request)));
    yield { type: 'delta', text: model.reply };
    yield { type: 'done', offline: false };
  },
  fetchDebrief: async () => ({ headline: '', detail: '' }),
  rateQuestion: async (question: string): Promise<Rating> => {
    model.rated.push(question);
    if (model.release === 'down') throw new Error('no rater');
    return { intensity: 0.5, category: 'moral', source: 'model', release: model.release };
  },
}));

const STAYS = '<<hit 0.2 | feeling none | nerves 0.2 | anger 0.1 | lying no | intent stay>>\n';

async function setUp(subject: Partial<SubjectProfile> = { nature: 'human' }, limit: 'leave' | 'attack' = 'leave') {
  const verdicts: Verdict[] = [];
  const notices: string[] = [];
  const asked: string[] = [];
  const shown: string[] = [];
  let walkouts = 0;
  let round: RoundState | undefined;
  const hooks = {
    seat: () => {},
    perform: async () => {},
    onAnswerStart: () => {},
    stimulate: () => {},
    onRound: (r: RoundState) => (round = r),
    onQuestion: (text: string) => asked.push(text),
    onAnswer: (text: string, done: boolean) => {
      if (done) shown.push(text);
    },
    onBusy: () => {},
    onNotice: (text: string) => notices.push(text),
    onWalkout: () => walkouts++,
    onStance: () => {},
    onShot: () => {},
    onVerdict: (v: Verdict) => verdicts.push(v),
  } as unknown as InterviewHooks;
  const voice = { prepare: () => ({ play: async () => {} }), stop: () => {} } as unknown as VoiceEngine;
  const interview = new Interview(hooks, voice);
  await interview.init();
  interview.newRound(1, subject, false, limit);
  return { interview, verdicts, notices, asked, shown, walkouts: () => walkouts, round: () => round! };
}

async function through<T>(doing: Promise<T>, seconds = 120): Promise<T> {
  let over = false;
  void doing.finally(() => (over = true));
  for (let t = 0; t < seconds * 1000 && !over; t += 100) await vi.advanceTimersByTimeAsync(100);
  return doing;
}

describe('reading what the examiner says for a release', () => {
  const lets = [
    'You are free to go.',
    "All right, that's all I need. You're free to go.",
    'You can go now.',
    'You may leave.',
    "We're done here. Go home.",
    "I'm letting you go.",
    'Off you go.',
  ];
  const doesNot = [
    'State your name and where you work.',
    'Would you feel free to go if I opened the door?',
    'If I told you that you can go, where would you go?',
    'When can you go home, do you think?',
    'You are not free to go.',
    "You can't go until this is finished.",
    'A tortoise is on its back in the sun. You are not helping it.',
    'Do you ever dream of letting go?',
  ];

  it('knows a plain release, where it has to decide alone', () => {
    for (const said of lets) expect(saysFreeToGo(said), said).toBe(true);
    for (const said of doesNot) expect(saysFreeToGo(said), said).toBe(false);
  });

  it('lets through to the rater everything that is one, and little that is not', () => {
    for (const said of lets) expect(mightFree(said), said).toBe(true);
    expect(mightFree('State your name and where you work.')).toBe(false);
    expect(mightFree('A tortoise is on its back in the sun. You are not helping it.')).toBe(false);
    expect(mightFree('Tell me about your mother.')).toBe(false);
  });

  it('is said by the stand-in rater, and asked of the real one', () => {
    expect(heuristicRating('You are free to go.').release).toBe(true);
    expect(heuristicRating('What is your name?').release).toBe(false);
    expect(RATER_PROMPT).toContain('release: true only if');
    expect(actNote('release')).toContain('free to go');
    expect(actNote('release', 'drawn')).toContain('weapon');
  });
});

describe('telling a subject they are free to go', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    model.reply = `${STAYS}Thank you. Goodnight.`;
    model.requests = [];
    model.rated = [];
    model.release = true;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('lets a person go: they leave, the case closes with no verdict asked, and it is the right end of it', async () => {
    const t = await setUp({ nature: 'human' });
    await through(t.interview.ask('That is all. You are free to go.'));
    expect(t.walkouts()).toBe(1);
    expect(t.verdicts).toHaveLength(1);
    const v = t.verdicts[0];
    expect(v.released).toBe(true);
    expect(v.call).toBe('human');
    expect(v.score.correct).toBe(true);
    expect(v.score.breakdown[0].label).toBe('Released a human');
    // (it was no walkout, and is not held against the examiner as one)
    expect(v.walkedOut).toBe(false);
    expect(v.score.breakdown.some((b) => b.label.includes('walked out'))).toBe(false);
    // it was not counted as a question, and nothing is left to call
    expect(v.asked).toBe(0);
    expect(t.notices).toEqual([]);
    expect(t.interview.ending).toBe('verdict');
    expect(t.interview.isBusy).toBe(false);
    // they were told they had been let go, and asked nothing
    expect(model.requests).toHaveLength(1);
    expect(model.requests[0]).toMatchObject({ act: 'release', question: '' });
    expect(t.shown.join(' ')).toContain('Goodnight');
  });

  it('lets a replicant go just the same, and that is one out of the door', async () => {
    const t = await setUp({ nature: 'replicant', sophistication: 0.2 });
    await through(t.interview.ask('You can go.'));
    const v = t.verdicts[0];
    expect(v.released).toBe(true);
    expect(v.score.correct).toBe(false);
    expect(v.score.outcome).toBe('replicant-escaped');
    expect(v.score.breakdown[0].label).toBe('Released a replicant');
    expect(v.score.points).toBeLessThan(0);
  });

  it('goes on as a question where the rater says it was one', async () => {
    model.release = false;
    const t = await setUp();
    await through(t.interview.ask('Would you say you can go where you like in this city?'));
    expect(t.verdicts).toHaveLength(0);
    expect(t.walkouts()).toBe(0);
    expect(t.round().count).toBe(1);
    // (and it was rated once, not twice)
    expect(model.rated).toHaveLength(1);
    expect(model.requests[0]).toMatchObject({ question: 'Would you say you can go where you like in this city?' });
  });

  it('does not put an ordinary question to the rater first', async () => {
    const t = await setUp();
    await through(t.interview.ask('Tell me about your mother.'));
    expect(t.verdicts).toHaveLength(0);
    expect(t.round().count).toBe(1);
  });

  it('never takes a prepared question for one', async () => {
    const t = await setUp();
    await through(t.interview.ask('You are free to go.', 0.1));
    expect(t.verdicts).toHaveLength(0);
    expect(model.rated).toHaveLength(0);
  });

  it('decides alone where there is no rater', async () => {
    model.release = 'down';
    const t = await setUp();
    await through(t.interview.ask('If I said you can go, would you?'));
    expect(t.verdicts).toHaveLength(0);
    await through(t.interview.ask('You are free to go.'));
    expect(t.verdicts).toHaveLength(1);
    expect(t.verdicts[0].released).toBe(true);
  });

  it('can be said with the questions spent', async () => {
    const t = await setUp();
    t.round().count = t.round().budget;
    await through(t.interview.ask('You are free to go.'));
    expect(t.verdicts[0]?.released).toBe(true);
  });

  it('can be said with a weapon on the table, and nobody is shot afterwards', async () => {
    const t = await setUp({ nature: 'human' }, 'attack');
    const shots: unknown[] = [];
    (t.interview as unknown as { hooks: InterviewHooks }).hooks.onShot = (s) => void shots.push(s);
    model.release = false;
    const line = (intent: string) =>
      `<<hit 0.9 | feeling anger | nerves 0.7 | anger 0.9 | lying no | intent ${intent}>>\nNo.`;
    await through(t.interview.ask('One.', 0.9, false, { reply: line('stay'), composure: 'on edge' }));
    await through(t.interview.ask('Two.', 0.9, false, { reply: line('attack') }));
    await through(t.interview.ask('Three.', 0.9, false, { reply: line('attack') }));
    expect(t.interview.stance).toBe('drawn');
    model.release = true;
    await through(t.interview.ask('All right. You are free to go.'));
    expect(t.verdicts).toHaveLength(1);
    expect(t.verdicts[0]).toMatchObject({ released: true, drew: true });
    expect(model.requests.at(-1)).toMatchObject({ act: 'release', stance: 'drawn' });
    await vi.advanceTimersByTimeAsync(DRAWN_SECONDS * 3000);
    expect(shots).toHaveLength(0);
  });

  it('is nothing to an empty chair, or a closed file', async () => {
    const t = await setUp();
    await through(t.interview.ask('You are free to go.'));
    await through(t.interview.ask('You are free to go.'));
    await through(t.interview.free('Go.'));
    expect(t.verdicts).toHaveLength(1);
  });

  it('is written out as a scenario that lets a replicant go', () => {
    expect(FREED.subject.nature).toBe('replicant');
    expect(FREED.steps.at(-1)).toMatchObject({ frees: true, leaves: 'gone' });
    expect(saysFreeToGo(FREED.steps.at(-1)!.question)).toBe(true);
  });
});

describe('the score for a release', () => {
  it('is the score for calling them human, under its own name', () => {
    const base = { difficulty: 3, asked: 5, budget: 20 };
    for (const truth of ['human', 'replicant'] as const) {
      const called = scoreVerdict({ ...base, truth, call: 'human' });
      const released = scoreVerdict({ ...base, truth, call: 'human', released: true });
      expect(released.points).toBe(called.points);
      expect(released.outcome).toBe(called.outcome);
      expect(released.breakdown[0].label).toMatch(/^Released a /);
    }
  });
});
