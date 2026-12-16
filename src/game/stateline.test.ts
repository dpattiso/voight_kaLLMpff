import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SubjectState } from '../sim/state';
import type { VoiceEngine } from '../voice/types';
import { Interview, STATE_WAITS, type InterviewHooks } from './Interview';
import type { AskRequest, PublicCharacter } from './types';
import { HUMAN_PORTER } from '../sim/conversations';

// What the model sends, a piece at a time: [after so many milliseconds, this text].
const script = vi.hoisted(() => ({ pieces: [] as Array<[number, string]>, requests: [] as unknown[] }));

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
    for (const [after, text] of script.pieces) {
      if (after) await new Promise((r) => setTimeout(r, after));
      yield { type: 'delta', text };
    }
    yield { type: 'done', offline: false };
  },
  fetchDebrief: async () => ({ headline: '', detail: '' }),
  rateQuestion: async () => ({ intensity: 0.5, category: 'moral', source: 'model' }),
}));

async function setUp() {
  const stimuli: Array<{ intensity: number; felt: SubjectState | undefined }> = [];
  const states: SubjectState[] = [];
  const shown: string[] = [];
  const spoken: string[] = [];
  const asked: string[] = [];
  const hooks = {
    seat: () => {},
    perform: async () => {},
    onAnswerStart: () => {},
    stimulate: (intensity: number, felt?: SubjectState) => stimuli.push({ intensity, felt }),
    onState: (state: SubjectState) => states.push(state),
    onRound: () => {},
    onQuestion: (text: string) => asked.push(text),
    onAnswer: (text: string, done: boolean) => {
      if (done) shown.push(text);
    },
    onBusy: () => {},
    onNotice: () => {},
    onWalkout: () => {},
    onVerdict: () => {},
  } as unknown as InterviewHooks;
  const voice = {
    prepare: (text: string) => ({
      play: async () => {
        spoken.push(text);
      },
    }),
    stop: () => {},
  } as unknown as VoiceEngine;
  const interview = new Interview(hooks, voice);
  await interview.init();
  interview.newRound(1, { nature: 'human' });
  return { interview, stimuli, states, shown, spoken, asked };
}

const LINE = '<<hit 0.8 | feeling shame | nerves 0.4 | anger 0.1 | lying no>>';

describe('an answer that says what the subject felt', () => {
  beforeEach(() => {
    script.pieces = [];
    script.requests = [];
  });

  it('moves the body by it, and neither shows nor speaks it', async () => {
    script.pieces = [
      [0, '<<hit 0.8 | feel'],
      [0, 'ing shame | nerves 0.4 | anger 0.1 | lying no>>\nI would'],
      [0, ' hand it in. [pause] Eventually.'],
    ];
    const { interview, stimuli, states, shown, spoken } = await setUp();
    await interview.ask('You find a wallet. What do you do?', 0.4);
    // the body is told what was felt, with the question's own weight
    expect(stimuli).toHaveLength(1);
    expect(stimuli[0].intensity).toBe(0.4);
    expect(stimuli[0].felt).toMatchObject({ hit: 0.8, feeling: 'shame', lying: false });
    // (and how wound up they are, held to what could have come about since the start)
    expect(states).toHaveLength(1);
    expect(states[0].nerves).toBeCloseTo(0.4);
    expect(interview.stateNow).toEqual(states[0]);
    // none of it reaches the transcript or the voice
    expect(shown[shown.length - 1]).toBe('I would hand it in. (pause) Eventually.');
    for (const said of spoken) expect(said).not.toMatch(/<<|>>|hit|nerves/);
    expect(spoken.join(' ')).toContain('I would hand it in.');
  });

  it('is kept on the record with its state line, for the model to carry on from', async () => {
    script.pieces = [[0, `${LINE}\nI would hand it in.`]];
    const { interview } = await setUp();
    await interview.ask('You find a wallet. What do you do?', 0.4);
    script.pieces = [[0, '<<hit 0.1 | feeling none | nerves 1.0 | anger 0.0 | lying no>>\nTen.']];
    await interview.ask('What time does your shift start?', 0.05);
    const second = script.requests[1] as AskRequest;
    expect(second.history).toEqual([
      {
        question: 'You find a wallet. What do you do?',
        answer: `${LINE}\nI would hand it in.`,
      },
    ]);
    // (nerves cannot have gone from 0.4 to 1.0 in one plain question: held)
    expect(interview.stateNow?.nerves).toBeCloseTo(0.75);
  });

  it('with no state line is an answer like any other, and the body goes by the question', async () => {
    script.pieces = [
      [0, 'I would '],
      [0, 'hand it in.'],
    ];
    const { interview, stimuli, states, shown } = await setUp();
    await interview.ask('You find a wallet. What do you do?', 0.4);
    expect(stimuli).toEqual([{ intensity: 0.4, felt: undefined }]);
    expect(states).toHaveLength(0);
    expect(shown[shown.length - 1]).toBe('I would hand it in.');
    expect(interview.stateNow).toBeUndefined();
  });

  it('that is slow to say is not waited for long: the body answers to the question, and the mood is taken when it comes', async () => {
    script.pieces = [
      [STATE_WAITS + 500, LINE],
      [0, '\nI would hand it in.'],
    ];
    const { interview, stimuli, states, shown } = await setUp();
    const began = Date.now();
    await interview.ask('You find a wallet. What do you do?', 0.4);
    expect(stimuli).toEqual([{ intensity: 0.4, felt: undefined }]);
    // (it waited about as long as it says, and no longer)
    expect(Date.now() - began).toBeGreaterThanOrEqual(STATE_WAITS - 50);
    expect(states).toHaveLength(1);
    expect(states[0].feeling).toBe('shame');
    expect(shown[shown.length - 1]).toBe('I would hand it in.');
    expect(STATE_WAITS).toBeLessThanOrEqual(1500);
  });
});

describe('a conversation written out beforehand, played', () => {
  beforeEach(() => {
    script.pieces = [];
    script.requests = [];
  });

  it('is heard and seen like any other, and asks no model anything', async () => {
    const { interview, stimuli, states, shown, spoken, asked } = await setUp();
    const turns = HUMAN_PORTER.turns.slice(0, 3);
    await interview.play(turns);
    // each question is put as the examiner's own are: shown, and read out
    expect(asked).toEqual(turns.map((t) => t.question));
    for (const turn of turns) expect(spoken.join(' ')).toContain(turn.question.split('. ')[0]);
    // each reply is shown and spoken, without its state line, and its cues acted
    expect(shown).toHaveLength(3);
    expect(shown[0]).toBe('Night porter at the Calloway. Eleven years.');
    expect(shown[2]).toContain('(pause) Hand it in.');
    for (const said of spoken) expect(said).not.toMatch(/<<|>>|\[/);
    // the body is told what was felt at each, with the question's own weight
    expect(stimuli.map((x) => x.intensity)).toEqual(turns.map((t) => t.intensity));
    expect(stimuli[2].felt).toMatchObject({ hit: 0.4, feeling: 'shame' });
    expect(states).toHaveLength(3);
    // and nothing was asked of the model
    expect(script.requests).toHaveLength(0);
    // (nor does a written conversation wear anybody's patience: it goes as it was written)
    expect(interview.composure).toBe('settled');
    expect(interview.isBusy).toBe(false);
  }, 30000);

  it('stops when it is told to, and when another subject is brought in', async () => {
    const { interview, asked } = await setUp();
    const playing = interview.play(HUMAN_PORTER.turns);
    await new Promise((r) => setTimeout(r, 200));
    interview.stopPlaying();
    await playing;
    // (what was being said was finished; no more was asked)
    expect(asked).toHaveLength(1);
    const again = interview.play(HUMAN_PORTER.turns);
    await new Promise((r) => setTimeout(r, 200));
    interview.newRound(1, { nature: 'human' });
    await again;
    expect(asked).toHaveLength(2);
    expect(interview.isBusy).toBe(false);
  }, 30000);
});
