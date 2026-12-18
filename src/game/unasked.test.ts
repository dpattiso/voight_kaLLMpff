import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VoiceEngine } from '../voice/types';
import { ASIDES, HURRY, Interview, QUIET_FOR, type InterviewHooks, type RoundState } from './Interview';
import type { OutsideKind } from './outside';
import type { AskRequest, PublicCharacter } from './types';

// What the model sends back, and how long it takes over it; and everything it was asked.
const script = vi.hoisted(() => ({ reply: '', takes: 0, requests: [] as unknown[] }));

const person = (id: string, more: Partial<PublicCharacter> = {}): PublicCharacter =>
  ({
    id,
    name: id,
    age: 30,
    occupation: 'singer',
    dossier: '',
    temperament: 'calm',
    iris: 'brown',
    irisSeed: 1,
    smokeChance: 0,
    voice: {},
    interview: ['Where do you work?'],
    ...more,
  }) as unknown as PublicCharacter;

vi.mock('./api', () => ({
  fetchCharacters: async () => [person('ada'), person('lil', { deadline: { minutes: 15, why: 'a second set' } })],
  askSubject: async function* (request: unknown, signal?: AbortSignal) {
    script.requests.push(JSON.parse(JSON.stringify(request)));
    if (script.takes) await new Promise((r) => setTimeout(r, script.takes));
    if (signal?.aborted) return;
    yield { type: 'delta', text: script.reply };
    yield { type: 'done', offline: false };
  },
  fetchDebrief: async () => ({ headline: '', detail: '' }),
  rateQuestion: async () => ({ intensity: 0.5, category: 'moral', source: 'model' }),
}));

async function setUp(who: 'ada' | 'lil') {
  const shown: string[] = [];
  const asked: string[] = [];
  const heard: Array<OutsideKind | undefined> = [];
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
    onNotice: () => {},
    onWalkout: () => walkouts++,
    onVerdict: () => {},
    // (what is going on outside, as the test says: each thing is offered once)
    overheard: () => heard.shift(),
  } as unknown as InterviewHooks;
  const voice = { prepare: () => ({ play: async () => {} }), stop: () => {} } as unknown as VoiceEngine;
  const interview = new Interview(hooks, voice);
  await interview.init();
  interview.newRound(1, { nature: 'human' }, false, 'leave', who);
  return { interview, shown, asked, heard, round: () => round!, walkouts: () => walkouts };
}

const LINE = '<<hit 0.1 | feeling none | nerves 0.2 | anger 0.2 | lying no | intent stay>>\n';
const sent = () => script.requests as AskRequest[];
/** Let so much time go by, with the interview looked in on every second as the game does. */
async function pass(interview: Interview, ms: number, mic = false): Promise<void> {
  for (let t = 0; t < ms; t += 1000) {
    await vi.advanceTimersByTimeAsync(Math.min(1000, ms - t));
    interview.tick(mic);
  }
  await vi.advanceTimersByTimeAsync(0);
}

describe('a subject who speaks without being asked', () => {
  let chance: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.useFakeTimers();
    script.reply = `${LINE}Busy night for you people.`;
    script.takes = 0;
    script.requests = [];
    // (chance comes out their way: they are the sort to say it)
    chance = vi.spyOn(Math, 'random').mockReturnValue(0);
  });
  afterEach(() => {
    chance.mockRestore();
    vi.useRealTimers();
  });

  it('passes a remark on what is going on outside, in a quiet moment, and it is not a question', async () => {
    const t = await setUp('ada');
    t.heard.push('police');
    // (not at once: nobody has been quiet for long enough yet)
    await pass(t.interview, QUIET_FOR - 1000);
    expect(sent()).toHaveLength(0);
    await pass(t.interview, 3000);
    expect(sent()).toHaveLength(1);
    expect(sent()[0].aside).toBe('around');
    expect(sent()[0].question).toBe('');
    await pass(t.interview, 3000);
    expect(t.shown).toEqual(['Busy night for you people.']);
    // nothing was put to them, and nothing is counted
    expect(t.asked).toEqual([]);
    expect(t.round().count).toBe(0);
    expect(t.interview.isBusy).toBe(false);
    // and what they said is on the record that whoever plays them is shown
    script.reply = `${LINE}Ten.`;
    const asking = t.interview.ask('What time does your shift start?', 0.05, true);
    await vi.advanceTimersByTimeAsync(5000);
    await asking;
    expect(sent()[1].history[0].question).toContain('Nothing was asked');
    expect(sent()[1].history[0].answer).toContain('Busy night for you people.');
  });

  it('does not, while the examiner is at the microphone; nor when chance is against it; nor too often', async () => {
    const t = await setUp('ada');
    t.heard.push('police');
    await pass(t.interview, 20_000, true);
    expect(sent()).toHaveLength(0);
    // (the microphone is put down: but this time they are not in the mood)
    chance.mockReturnValue(0.99);
    await pass(t.interview, 10_000);
    expect(sent()).toHaveLength(0);
    // each thing is offered once, and it has been
    chance.mockReturnValue(0);
    await pass(t.interview, 10_000);
    expect(sent()).toHaveLength(0);
    // with something new every few seconds, they still say something only now and then, and only so many times
    for (let i = 0; i < 40; i++) {
      t.heard.push('hauler');
      await pass(t.interview, 10_000);
    }
    expect(sent()).toHaveLength(ASIDES.most);
    const at = t.shown.length;
    expect(at).toBe(ASIDES.most);
    expect(ASIDES.apart).toBeGreaterThanOrEqual(30_000);
  });

  it('says nothing, and is put down as saying nothing, if there is nothing they would say', async () => {
    const t = await setUp('ada');
    script.reply = `${LINE}[silence]`;
    t.heard.push('blimp');
    await pass(t.interview, 15_000);
    expect(sent()).toHaveLength(1);
    expect(t.shown).toEqual([]);
    expect(t.interview.isBusy).toBe(false);
  });

  it('gives way to a question put while they were still thinking of it', async () => {
    const t = await setUp('ada');
    script.takes = 3000;
    t.heard.push('police');
    await pass(t.interview, QUIET_FOR + 1000);
    expect(sent()).toHaveLength(1);
    // (the examiner is not kept waiting on it: the question goes straight in)
    expect(t.interview.isBusy).toBe(false);
    script.takes = 0;
    script.reply = `${LINE}Ten.`;
    const asking = t.interview.ask('What time does your shift start?', 0.05, true);
    await vi.advanceTimersByTimeAsync(8000);
    await asking;
    expect(t.shown).toEqual(['Ten.']);
    expect(t.round().count).toBe(1);
  });
});

describe('a subject with somewhere to be', () => {
  let chance: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.useFakeTimers();
    script.reply = `${LINE}How much longer is this going to take?`;
    script.takes = 0;
    script.requests = [];
    chance = vi.spyOn(Math, 'random').mockReturnValue(0.99);
  });
  afterEach(() => {
    chance.mockRestore();
    vi.useRealTimers();
  });

  it('knows the time at every question, like anybody', async () => {
    const t = await setUp('ada');
    await vi.advanceTimersByTimeAsync(4 * 60_000);
    script.reply = `${LINE}Ten.`;
    const asking = t.interview.ask('What time does your shift start?', 0.05, true);
    await vi.advanceTimersByTimeAsync(5000);
    await asking;
    expect(sent()[0].elapsed).toBe(240);
    expect(t.interview.timeLeft).toBeUndefined();
  });

  it('is easy for ten minutes, and then the clock tells on them more and more', async () => {
    const t = await setUp('lil');
    expect(t.interview.timeLeft).toBe(15 * 60);
    await pass(t.interview, 9 * 60_000);
    expect(t.round().composure).toBe('settled');
    expect(sent()).toHaveLength(0);
    // five minutes left: they say so, unasked, and are no longer easy
    await pass(t.interview, 70_000);
    expect(sent()).toHaveLength(1);
    expect(sent()[0].aside).toBe('time');
    expect(sent()[0].elapsed).toBeGreaterThanOrEqual(10 * 60);
    expect(t.round().composure).toBe('restless');
    // and again at three, two and one; and by then they are on edge
    await pass(t.interview, 4 * 60_000);
    expect(sent().filter((r) => r.aside === 'time').length).toBe(4);
    expect(t.round().composure).toBe('on edge');
    expect(t.shown.length).toBe(4);
    expect(t.walkouts()).toBe(0);
    // none of it was a question, and none of it was counted
    expect(t.asked).toEqual([]);
    expect(t.round().count).toBe(0);
    expect(HURRY.marks).toEqual([5, 3, 2, 1, 0]);
  });

  it('keeps saying so once the time is gone, and then goes', async () => {
    const t = await setUp('lil');
    await pass(t.interview, 15 * 60_000 + 5000);
    const before = sent().filter((r) => r.aside === 'time').length;
    expect(before).toBe(5);
    // (past it: every half minute or so, for as long as they are kept)
    await pass(t.interview, HURRY.gives - 10_000);
    expect(sent().filter((r) => r.aside === 'time').length).toBeGreaterThan(before);
    expect(t.walkouts()).toBe(0);
    await pass(t.interview, 30_000);
    expect(sent().at(-1)!.leaving).toBe(true);
    expect(t.walkouts()).toBe(1);
    expect(t.round().walkedOut).toBe(true);
    // and with the chair empty there is nothing more to be said
    const asked = sent().length;
    await pass(t.interview, 120_000);
    expect(sent()).toHaveLength(asked);
  });

  it('is one hard question from going, once the time is up', async () => {
    const t = await setUp('lil');
    await pass(t.interview, 15 * 60_000 + 2000);
    script.reply = `${LINE}I am not doing this now.`;
    const asking = t.interview.ask('You find a wallet on the stairs.', 0.6, true);
    await vi.advanceTimersByTimeAsync(20_000);
    await asking;
    expect(t.walkouts()).toBe(1);
  });
});

describe('a replicant that does not know what it is, and comes to', () => {
  let chance: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.useFakeTimers();
    script.reply = `${LINE}I do not know.`;
    script.takes = 0;
    script.requests = [];
    // (chance comes out low: it does not know, and it is one that will come to see it)
    chance = vi.spyOn(Math, 'random').mockReturnValue(0.1);
  });
  afterEach(() => {
    chance.mockRestore();
    vi.useRealTimers();
  });

  it('is told how far it has come with each question, and gets there under hard ones', async () => {
    const t = await setUp('ada');
    t.interview.newRound(10, { nature: 'replicant', sophistication: 1 }, false, 'leave', 'ada');
    // (and it says nothing unasked, for this)
    chance.mockReturnValue(0.99);
    const stages: Array<number | undefined> = [];
    for (let i = 0; i < 8; i++) {
      // easy questions first, which bring it no nearer; then hard ones
      const asking = t.interview.ask(`Question ${i}.`, i < 2 ? 0.1 : 0.85, true);
      await vi.advanceTimersByTimeAsync(6000);
      await asking;
      stages.push(sent().at(-1)!.doubt);
    }
    expect(sent()[0].unaware).toBe(true);
    expect(stages.slice(0, 3)).toEqual([0, 0, 0]);
    for (let i = 1; i < stages.length; i++) expect(stages[i]!).toBeGreaterThanOrEqual(stages[i - 1]!);
    expect(stages.at(-1)).toBeGreaterThanOrEqual(3);
    expect(t.interview.doubtNow).toBe(4);
  });

  it('is told nothing of the kind if it is one that never will, or knows already, or is a person', async () => {
    const t = await setUp('ada');
    // (it does not know, and chance has it that it never will)
    chance.mockReturnValueOnce(0.1).mockReturnValue(0.9);
    t.interview.newRound(10, { nature: 'replicant', sophistication: 1 }, false, 'leave', 'ada');
    const asking = t.interview.ask('Tell me about your mother.', 0.9, true);
    await vi.advanceTimersByTimeAsync(6000);
    await asking;
    expect(sent().at(-1)!.doubt).toBeUndefined();
    expect(t.interview.doubtNow).toBe(0);
  });
});
