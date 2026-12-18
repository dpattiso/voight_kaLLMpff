import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VoiceEngine, VoiceSpec } from '../voice/types';
import type { SubjectProfile } from '../sim/model';
import { Interview, type InterviewHooks, type RoundState, type Shot, type Verdict } from './Interview';
import type { AskRequest, PublicCharacter } from './types';
import {
  CORNERED,
  DRAWN_SECONDS,
  LIMITS,
  STANCES,
  limitFor,
  open,
  rises,
  runsOut,
  settles,
  within,
  type Limit,
  type Stance,
} from './escalation';
import { COMPOSURES, Patience } from './patience';
import { INTENTS, formatState, parseState } from '../sim/state';
import { BACKS_OFF, GETS_UP, SCENARIOS, SITS_THERE, playScenario } from './scenarios';

/** As far as the weapon coming out, and no further: what the examiner then does is each test's own. */
const TO_A_WEAPON = SITS_THERE.steps.slice(0, 5);
/** Driven to her feet and then to a weapon, saying nothing of either. */
const PUSHED = BACKS_OFF.steps.slice(0, 4);
import { scoreVerdict } from './scoring';

/** Chance, as it is told to come out: each number in turn. */
const rolls = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length];
};

describe('what somebody means to do, on their state line', () => {
  it('is read, and written back as it was read', () => {
    for (const intent of INTENTS) {
      const line = formatState({ hit: 0.5, feeling: 'anger', nerves: 0.4, anger: 0.6, lying: false, intent });
      expect(line).toContain(`intent ${intent}`);
      expect(parseState(line.slice(2, -2))?.intent).toBe(intent);
    }
    // left out, it is left out: and that is to go on as they were
    expect(parseState('hit 0.2 | feeling none')?.intent).toBeUndefined();
    expect(formatState({ hit: 0, feeling: 'none', nerves: 0, anger: 0, lying: false })).not.toContain('intent');
    // other words for the same things, and a word that is none of them
    expect(parseState('hit 0.9 | intent gun')?.intent).toBe('attack');
    expect(parseState('hit 0.9 | intent stand')?.intent).toBe('threaten');
    expect(parseState('hit 0.9 | intent walk')?.intent).toBe('leave');
    expect(parseState('hit 0.9 | intent juggle')?.intent).toBe('stay');
  });
});

describe('how far somebody will go', () => {
  const person = { nature: 'human' as const, sophistication: 0 };

  it('comes from their background: most only go, some get up, and a few of those are armed', () => {
    const file = { volatility: 0.5, armed: 0.3 };
    expect(limitFor(file, person, rolls(0.6))).toBe('leave');
    expect(limitFor(file, person, rolls(0.4, 0.5))).toBe('threaten');
    expect(limitFor(file, person, rolls(0.4, 0.2))).toBe('attack');
    // and somebody whose file says nothing is as likely as anybody
    expect(limitFor(undefined, person, rolls(0.5))).toBe('leave');
    expect(limitFor({ volatility: 0, armed: 1 }, person, rolls(0))).toBe('leave');
    expect(limitFor({ volatility: 1, armed: 1 }, person, rolls(0.99))).toBe('attack');
  });

  it('is the same for a person and for the best of replicants: only a crude one that knows has more to fight for', () => {
    const file = { volatility: 0.1, armed: 0.5 };
    const roll = () => rolls(0.1 + CORNERED * 0.5, 0.9);
    expect(limitFor(file, person, roll())).toBe('leave');
    expect(limitFor(file, { nature: 'replicant', sophistication: 1 }, roll())).toBe('leave');
    expect(limitFor(file, { nature: 'replicant', sophistication: 0, unaware: true }, roll())).toBe('leave');
    expect(limitFor(file, { nature: 'replicant', sophistication: 0 }, roll())).toBe('threaten');
    // (and it closes as the make improves)
    expect(limitFor(file, { nature: 'replicant', sophistication: 0.8 }, roll())).toBe('leave');
  });

  it('holds what they mean to do to what they have in them', () => {
    expect(within('attack', 'attack')).toBe('attack');
    expect(within('attack', 'threaten')).toBe('threaten');
    expect(within('attack', 'leave')).toBe('leave');
    expect(within('threaten', 'leave')).toBe('leave');
    for (const limit of LIMITS)
      for (const intent of ['stay', 'refuse', 'leave'] as const) expect(within(intent, limit)).toBe(intent);
  });
});

describe('what comes of what they mean to do', () => {
  it('is nothing, while they are not yet at the end of their patience: except to say no', () => {
    for (const composure of ['settled', 'restless'] as const) {
      for (const intent of ['leave', 'threaten', 'attack'] as const)
        expect(rises('seated', intent, composure, 'attack')).toBe('seated');
      expect(rises('seated', 'refuse', composure, 'leave')).toBe('refusing');
    }
  });

  it('is done once they are on edge, as far as they have it in them', () => {
    expect(rises('seated', 'leave', 'on edge', 'leave')).toBe('gone');
    expect(rises('seated', 'threaten', 'on edge', 'threaten')).toBe('standing');
    expect(rises('refusing', 'threaten', 'on edge', 'threaten')).toBe('standing');
    // one with nothing on them gets up, and one who is not that person goes
    expect(rises('seated', 'attack', 'on edge', 'threaten')).toBe('standing');
    expect(rises('seated', 'threaten', 'on edge', 'leave')).toBe('gone');
    // a weapon is never the first thing: the hand goes to it, and only then does it come out
    expect(rises('seated', 'attack', 'on edge', 'attack')).toBe('reaching');
    expect(rises('reaching', 'attack', 'on edge', 'attack')).toBe('drawn');
    expect(rises('standing', 'attack', 'on edge', 'attack')).toBe('drawn');
    expect(rises('standing', 'attack', 'on edge', 'threaten')).toBe('standing');
    expect(rises('standing', 'leave', 'settled', 'threaten')).toBe('gone');
    // and from every place, to go on with it is to stay where they are until the question has been borne
    for (const stance of STANCES)
      for (const composure of COMPOSURES) expect(rises(stance, 'stay', composure, 'attack')).toBe(stance);
  });

  it('comes back down when they mean to go on with it', () => {
    expect(settles('standing', 'stay')).toBe('seated');
    expect(settles('reaching', 'stay')).toBe('seated');
    expect(settles('refusing', 'stay')).toBe('seated');
    expect(settles('standing', 'threaten')).toBe('standing');
    expect(settles('refusing', 'refuse')).toBe('refusing');
    expect(settles('drawn', 'stay')).toBe('drawn');
  });

  it('is the next thing somebody like them does, when their patience runs out and they have said nothing', () => {
    expect(runsOut('seated', 'leave')).toBe('gone');
    expect(runsOut('refusing', 'leave')).toBe('gone');
    expect(runsOut('seated', 'threaten')).toBe('standing');
    expect(runsOut('standing', 'threaten')).toBe('gone');
    expect(runsOut('seated', 'attack')).toBe('standing');
    expect(runsOut('standing', 'attack')).toBe('drawn');
    expect(runsOut('reaching', 'attack')).toBe('drawn');
    // nobody is shot by a question: that takes the examiner sitting there with a weapon on them
    for (const stance of STANCES.filter((s) => s !== 'fired'))
      for (const limit of LIMITS) expect(runsOut(stance, limit)).not.toBe('fired');
  });

  it('leaves the examiner something to do but ask, where there is any sense in it', () => {
    expect(open('wait', 'seated')).toBe(true);
    expect(open('wait', 'drawn')).toBe(false);
    expect(open('sit', 'seated')).toBe(false);
    expect(open('sit', 'standing')).toBe(true);
    expect(open('release', 'seated')).toBe(false);
    expect(open('release', 'standing')).toBe(true);
    expect(open('release', 'drawn')).toBe(true);
    for (const act of ['wait', 'sit', 'release'] as const)
      for (const stance of ['gone', 'fired'] as const) expect(open(act, stance)).toBe(false);
  });
});

describe('patience, at the end of it', () => {
  const worn = () => {
    const p = new Patience('combative', 'calm', 5, () => 0.5);
    for (let i = 0; i < 60 && p.composure !== 'gone'; i++) p.take(1);
    expect(p.composure).toBe('gone');
    return p;
  };

  it('hangs by a thread once they have done something about it: one more hard question breaks it', () => {
    const p = worn();
    expect(p.brace()).toBe('on edge');
    expect(p.braced).toBe(true);
    // (a question that is neither one thing nor the other leaves it hanging)
    expect(p.take(0.25)).toBe('on edge');
    expect(p.take(0.35)).toBe('gone');
  });

  it('is mended a little by an easy question, and then takes more than one to break again', () => {
    const p = worn();
    p.brace();
    expect(p.take(0.05)).toBe('on edge');
    expect(p.braced).toBe(false);
    expect(p.take(0.35)).toBe('on edge');
  });

  it('is given a little back by being let alone: once', () => {
    const settled = new Patience('cooperative', 'calm', 5, () => 0.5);
    for (let i = 0; i < 8; i++) settled.take(1);
    const twice = new Patience('cooperative', 'calm', 5, () => 0.5);
    for (let i = 0; i < 8; i++) twice.take(1);
    const once = new Patience('cooperative', 'calm', 5, () => 0.5);
    for (let i = 0; i < 8; i++) once.take(1);
    once.leave();
    twice.leave();
    twice.leave();
    // (how much is left is told by how many more hard questions each then takes)
    const lasts = (p: Patience) => {
      let n = 0;
      while (p.take(1) !== 'gone' && n < 200) n++;
      return n;
    };
    const [none, one, two] = [lasts(settled), lasts(once), lasts(twice)];
    expect(one).toBeGreaterThan(none);
    expect(two).toBe(one);
  });
});

// ---------- the interview itself ----------
const script = vi.hoisted(() => ({ reply: '', requests: [] as unknown[] }));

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
  askSubject: async function* (request: unknown) {
    script.requests.push(JSON.parse(JSON.stringify(request)));
    yield { type: 'delta', text: script.reply };
    yield { type: 'done', offline: false };
  },
  fetchDebrief: async () => ({ headline: 'Ada was what she was.', detail: '' }),
  rateQuestion: async () => ({ intensity: 0.5, category: 'moral', source: 'model' }),
}));

async function setUp(limit: Limit, subject: Partial<SubjectProfile> = { nature: 'human' }) {
  const stances: Stance[] = [];
  const shown: string[] = [];
  const asked: string[] = [];
  const spoken: string[] = [];
  const notices: string[] = [];
  const shots: Shot[] = [];
  const verdicts: Verdict[] = [];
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
    onStance: (to: Stance) => {
      stances.push(to);
    },
    onShot: (end: Shot) => shots.push(end),
    onVerdict: (v: Verdict) => verdicts.push(v),
  } as unknown as InterviewHooks;
  const voice = {
    prepare: (text: string, spec: VoiceSpec) => ({
      play: async () => {
        spoken.push(`${spec.kokoro === 'am_michael' ? 'EXAMINER' : 'SUBJECT'}: ${text.trim()}`);
      },
    }),
    stop: () => {},
  } as unknown as VoiceEngine;
  const interview = new Interview(hooks, voice);
  await interview.init();
  interview.newRound(1, subject, false, limit);
  return {
    interview,
    stances,
    shown,
    asked,
    spoken,
    notices,
    shots,
    verdicts,
    walkouts: () => walkouts,
    round: () => round!,
  };
}

/** Let a thing that waits on the clock run to its end, with the clock run on for it. */
async function through<T>(doing: Promise<T>, seconds = 120): Promise<T> {
  let over = false;
  void doing.finally(() => (over = true));
  for (let t = 0; t < seconds * 1000 && !over; t += 100) await vi.advanceTimersByTimeAsync(100);
  return doing;
}

describe('an interview that goes wrong', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    script.reply = '';
    script.requests = [];
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('written out: he gets to his feet, is told to sit, and sits', async () => {
    const t = await setUp(GETS_UP.limit);
    await through(t.interview.play(GETS_UP.steps));
    expect(t.stances).toEqual(['standing', 'seated']);
    expect(t.shown.join('\n')).toContain('(gets up) Say that again.');
    expect(t.shown).toContain('(sits down)');
    // the order is given aloud, in the examiner's voice, and is not counted as a question
    expect(t.spoken).toContain('EXAMINER: Sit down.');
    expect(t.round().count).toBe(GETS_UP.steps.filter((step) => !step.act && step.hold === undefined).length);
    // he is still there, and the interview goes on
    expect(t.round().walkedOut).toBe(false);
    expect(t.interview.stance).toBe('seated');
    expect(t.asked.at(-1)).toBe('What time does your shift start?');
    // and no model was asked anything
    expect(script.requests).toHaveLength(0);
    expect(t.shots).toHaveLength(0);
  });

  it('written out: a hand goes under the table and nothing says so; pressed again, it comes out', async () => {
    const t = await setUp(SITS_THERE.limit);
    await through(t.interview.play(TO_A_WEAPON), 60);
    expect(t.stances).toEqual(['reaching', 'drawn']);
    // (the transcript has the words of the answer the hand went under the table at, and no more)
    expect(t.shown).toContain('Do not ask me that again. I am telling you now. Ask me something else.');
    expect(t.shown.at(-1)).toBe('(brings out a weapon) No. I do not think I will.');
    expect(t.notices.at(-1)).toContain('weapon on you');
    expect(t.interview.isBusy).toBe(false);
    // there is nothing more to be asked
    const count = t.round().count;
    await through(t.interview.ask('And the wall?', 0.2, false, { reply: 'No.' }), 1);
    expect(t.round().count).toBe(count);
    expect(t.notices.at(-1)).toContain('Call it, or back off');
    await through(t.interview.do('wait', { reply: '[silence]' }), 1);
    expect(t.stances).toEqual(['reaching', 'drawn']);
  });

  it('ends with the examiner shot, if they sit there', async () => {
    const t = await setUp('attack');
    await through(t.interview.play(TO_A_WEAPON), 60);
    expect(t.shots).toHaveLength(0);
    // (a second or so of it has gone by the time the last of the conversation is over)
    await vi.advanceTimersByTimeAsync(DRAWN_SECONDS * 1000 - 2500);
    expect(t.shots).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(3000);
    expect(t.stances.at(-1)).toBe('fired');
    expect(t.shots).toHaveLength(1);
    expect(t.shots[0].truth.nature).toBe('human');
    expect(t.round().over).toBe(true);
    expect(t.round().shot).toBe(true);
    // and there is no verdict to give after it
    await t.interview.callVerdict('replicant');
    expect(t.verdicts).toHaveLength(0);
  });

  it('does not, if they call it in time: and it is on the score that it came to a weapon', async () => {
    const t = await setUp('attack');
    await through(t.interview.play(TO_A_WEAPON), 60);
    await vi.advanceTimersByTimeAsync(3000);
    await t.interview.callVerdict('human');
    await vi.advanceTimersByTimeAsync(DRAWN_SECONDS * 2000);
    expect(t.shots).toHaveLength(0);
    expect(t.verdicts).toHaveLength(1);
    expect(t.verdicts[0].drew).toBe(true);
    expect(t.verdicts[0].score.breakdown.map((b) => b.label)).toContain('Subject drew a weapon');
  });

  it('does not, if they back off: the subject goes, weapon and all, and it is called on what there is', async () => {
    const t = await setUp('attack');
    await through(t.interview.play(TO_A_WEAPON), 60);
    await through(t.interview.do('release', { reply: '<<hit 0.2 | feeling none>>\nStay in your chair.' }), 20);
    expect(t.stances.at(-1)).toBe('gone');
    expect(t.walkouts()).toBe(1);
    expect(t.round().walkedOut).toBe(true);
    expect(t.shown.at(-1)).toBe('Stay in your chair.');
    await vi.advanceTimersByTimeAsync(DRAWN_SECONDS * 2000);
    expect(t.shots).toHaveLength(0);
    await t.interview.callVerdict('replicant');
    const labels = t.verdicts[0].score.breakdown.map((b) => b.label);
    expect(labels).toContain('Subject walked out');
    expect(labels).toContain('Subject drew a weapon');
  });

  it('written out: one who says nothing of it is pushed to her feet, and then to a weapon', async () => {
    const t = await setUp(BACKS_OFF.limit);
    await through(t.interview.play(PUSHED), 60);
    expect(t.stances).toEqual(['standing', 'drawn']);
    expect(t.shown).toContain('(gets up) You do not get to say that. Not to me. Not in here.');
    expect(t.shown.at(-1)).toBe('(brings out a weapon) Now you take your hands off that machine.');
    expect(script.requests).toHaveLength(0);
  });

  it('the same pushing only sees off somebody who is not that person', async () => {
    const t = await setUp('leave');
    await through(t.interview.play(PUSHED), 60);
    expect(t.stances).toEqual(['gone']);
    expect(t.walkouts()).toBe(1);
    expect(t.shots).toHaveLength(0);
  });

  it('and one with nothing on them gets up, and then goes', async () => {
    const t = await setUp('threaten');
    await through(t.interview.play(PUSHED), 60);
    expect(t.stances).toEqual(['standing', 'gone']);
    expect(t.verdicts).toHaveLength(0);
    await t.interview.callVerdict('human');
    expect(t.verdicts[0].drew).toBe(false);
    expect(t.verdicts[0].walkedOut).toBe(true);
  });

  it('every one of them is within the house rules', () => {
    const banned =
      /\b(kill\w*|murder\w*|dead|die[sd]?|dying|death|blood\w*|tortur\w*|suicid\w*|rape\w*|abus\w*|bab(y|ies)|infant\w*|toddler\w*|kids?|corpse\w*)\b/i;
    for (const c of SCENARIOS)
      for (const turn of c.steps)
        expect(`${turn.question} ${turn.reply} ${turn.ending ?? ''}`, c.name).not.toMatch(banned);
  });
});

describe('every scenario, played from its first question to the last thing the examiner does', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    script.reply = '';
    script.requests = [];
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  for (const scenario of SCENARIOS)
    it(`comes out as written: ${scenario.name}`, async () => {
      const t = await setUp(scenario.limit, scenario.subject);
      const watched: number[] = [];
      const result = await through(
        playScenario(t.interview, scenario, (_, index) => watched.push(index)),
        300,
      );
      expect(result.problems).toEqual([]);
      expect(result.ok).toBe(true);
      expect(result.stances).toEqual(scenario.steps.map((step) => step.leaves));
      expect(result.ended).toBe(scenario.ends);
      // whoever is watching was told of every step, in order
      expect(watched).toEqual(scenario.steps.map((_, i) => i));
      // nothing was asked of any model, and nothing but what was written happened
      expect(script.requests).toHaveLength(0);
      expect(t.shots).toHaveLength(scenario.ends === 'shot' ? 1 : 0);
      expect(t.verdicts).toHaveLength(scenario.ends === 'verdict' ? 1 : 0);
      expect(t.walkouts()).toBe(scenario.steps.some((step) => step.leaves === 'gone') ? 1 : 0);
      // (and a weapon that was out is on the score, where there is one)
      if (scenario.ends === 'verdict')
        expect(t.verdicts[0].drew).toBe(scenario.steps.some((step) => step.leaves === 'drawn'));
      // and nothing is left running that could go off later
      await vi.advanceTimersByTimeAsync(DRAWN_SECONDS * 3000);
      expect(t.shots).toHaveLength(scenario.ends === 'shot' ? 1 : 0);
      expect(t.interview.isBusy).toBe(false);
    });

  it('says when one does not come out as written', async () => {
    const t = await setUp('leave', GETS_UP.subject);
    // (somebody who only ever goes, played a scenario written for one who gets up)
    const result = await through(playScenario(t.interview, GETS_UP), 300);
    expect(result.ok).toBe(false);
    expect(result.problems.join(' ')).toContain('should leave them standing');
    expect(result.problems.join(' ')).toContain('should end "goes on"');
  });

  it('between them cover everything that can happen', () => {
    const steps = SCENARIOS.flatMap((s) => s.steps);
    // every way things can stand across the table, and every way a case can end
    for (const stance of STANCES)
      expect(
        steps.some((step) => step.leaves === stance),
        stance,
      ).toBe(true);
    for (const ending of ['goes on', 'walked out', 'verdict', 'shot'] as const)
      expect(
        SCENARIOS.some((s) => s.ends === ending),
        ending,
      ).toBe(true);
    // everything the examiner can do besides ask
    for (const act of ['wait', 'sit', 'release'] as const)
      expect(
        steps.some((step) => step.act === act),
        act,
      ).toBe(true);
    // every limit, and every thing a subject can mean to do
    for (const limit of LIMITS)
      expect(
        SCENARIOS.some((s) => s.limit === limit),
        limit,
      ).toBe(true);
    for (const intent of INTENTS)
      expect(
        steps.some((step) => `${step.reply}${step.ending ?? ''}`.includes(`intent ${intent}`)),
        intent,
      ).toBe(true);
    // being driven to each thing, as well as choosing it
    for (const to of ['gone', 'standing', 'drawn'] as const)
      expect(
        steps.some((step) => step.composure === 'gone' && step.leaves === to),
        `driven: ${to}`,
      ).toBe(true);
    // an order taken, and one that is not; a weapon backed off from, and somebody only on their feet
    const after = (act: string, leaves: Stance) => steps.some((step) => step.act === act && step.leaves === leaves);
    expect(after('sit', 'seated')).toBe(true);
    expect(after('sit', 'standing')).toBe(true);
    expect(
      SCENARIOS.some((s) => s.steps.some((x, i) => x.act === 'release' && s.steps[i - 1]?.leaves === 'drawn')),
    ).toBe(true);
    expect(
      SCENARIOS.some((s) => s.steps.some((x, i) => x.act === 'release' && s.steps[i - 1]?.leaves === 'standing')),
    ).toBe(true);
    // a hand that comes back empty
    expect(
      SCENARIOS.some((s) => s.steps.some((x, i) => x.leaves === 'seated' && s.steps[i - 1]?.leaves === 'reaching')),
    ).toBe(true);
    // and each has a name of its own, says what it shows, and tells whoever is watching what to look for
    expect(new Set(SCENARIOS.map((s) => s.name)).size).toBe(SCENARIOS.length);
    for (const s of SCENARIOS) {
      expect(s.shows.length, s.name).toBeGreaterThan(20);
      expect(s.steps.filter((step) => step.watch).length, s.name).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('with a model in the chair', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    script.reply = '';
    script.requests = [];
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is told how far they will go and how things stand; and nothing comes of a threat from somebody still settled', async () => {
    const t = await setUp('attack');
    script.reply =
      '<<hit 0.9 | feeling anger | nerves 0.3 | anger 0.3 | lying no | intent attack>>\nI will not have it.';
    await through(t.interview.ask('And the dog?', 0.4));
    const first = script.requests[0] as AskRequest;
    expect(first.limit).toBe('attack');
    expect(first.stance).toBe('seated');
    expect(t.stances).toEqual([]);
    expect(t.interview.stance).toBe('seated');
    // to answer nothing more is open to them at any time, and is seen; and they can think better of it
    script.reply =
      '<<hit 0.4 | feeling anger | nerves 0.3 | anger 0.4 | lying no | intent refuse>>\nI am done talking.';
    await through(t.interview.ask('And the cat?', 0.4));
    expect(t.interview.stance).toBe('refusing');
    script.reply = '<<hit 0.1 | feeling none | nerves 0.3 | anger 0.3 | lying no | intent stay>>\nTen.';
    await through(t.interview.ask('What time does your shift start?', 0.05));
    expect((script.requests[2] as AskRequest).stance).toBe('refusing');
    expect(t.interview.stance).toBe('seated');
  });

  it('a silence is put to them as one, is not counted, and goes on the record as what it was', async () => {
    const t = await setUp('leave');
    script.reply =
      '<<hit 0.2 | feeling fear | nerves 0.4 | anger 0.1 | lying no | intent stay>>\nWhat? What are you waiting for?';
    await through(t.interview.do('wait'));
    const sent = script.requests[0] as AskRequest;
    expect(sent.act).toBe('wait');
    expect(sent.question).toBe('');
    expect(t.round().count).toBe(0);
    expect(t.asked).toEqual(['(You say nothing, and wait.)']);
    expect(t.shown).toEqual(['What? What are you waiting for?']);
    script.reply = '<<hit 0.0 | feeling none | nerves 0.3 | anger 0.1 | lying no | intent stay>>\nTen.';
    await through(t.interview.ask('What time does your shift start?', 0.05));
    expect((script.requests[1] as AskRequest).history[0].question).toBe('(The examiner said nothing, and waited.)');
    // (and there is nobody to order back into a chair they are sitting in)
    await through(t.interview.do('sit'), 1);
    expect(script.requests).toHaveLength(2);
    expect(t.notices.at(-1)).toContain('in the chair already');
  });
});

describe('what it costs', () => {
  it('is something for pressing a subject until a weapon is out, on top of anything else', () => {
    const base = { truth: 'human', call: 'human', difficulty: 1, asked: 6, budget: 30 } as const;
    const plain = scoreVerdict(base).points;
    const drew = scoreVerdict({ ...base, drew: true }).points;
    const both = scoreVerdict({ ...base, drew: true, walkedOut: true }).points;
    expect(drew).toBeLessThan(plain);
    expect(both).toBeLessThan(drew);
    expect(scoreVerdict({ ...base, walkedOut: true }).points).toBeGreaterThan(both);
  });
});
