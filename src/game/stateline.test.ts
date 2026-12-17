import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Smoke, SubjectState } from '../sim/state';
import type { VoiceEngine, VoiceSpec } from '../voice/types';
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

async function setUp(smokes?: boolean) {
  const stimuli: Array<{ intensity: number; felt: SubjectState | undefined }> = [];
  const states: SubjectState[] = [];
  const shown: string[] = [];
  const spoken: string[] = [];
  const asked: string[] = [];
  /** What was done, in order: each thing with the cigarette, each cue acted, each piece of speech begun. */
  const done: string[] = [];
  const voices: VoiceSpec[] = [];
  const hooks = {
    seat: () => {},
    perform: async (cue: string) => {
      done.push(`cue ${cue}`);
    },
    smoke: async (what: Smoke) => {
      done.push(`smoke ${what}`);
    },
    // (their voice as it is just now: here, simply quicker the more wound up they last said they were)
    voiced: (spec: VoiceSpec) => ({ ...spec, rate: 1 + (states.at(-1)?.nerves ?? 0) }),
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
    prepare: (text: string, spec: VoiceSpec) => ({
      play: async () => {
        spoken.push(text);
        if (spec.kokoro !== 'am_michael') {
          done.push(`says ${text.trim()}`);
          voices.push(spec);
        }
      },
    }),
    stop: () => {},
  } as unknown as VoiceEngine;
  const interview = new Interview(hooks, voice);
  await interview.init();
  interview.newRound(1, { nature: 'human' }, smokes);
  return { interview, stimuli, states, shown, spoken, asked, done, voices };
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

describe('what a smoker says they do with the cigarette', () => {
  beforeEach(() => {
    script.pieces = [];
    script.requests = [];
  });

  it('is done before the words, shown, and never spoken', async () => {
    script.pieces = [
      [0, '<<hit 0.5 | feeling fear | nerves 0.4 | anger 0.1 | lying no | smo'],
      [0, 'ke long | urge 0.7>>\nI keep still.'],
      [0, ' [drag] Very still.'],
    ];
    const { interview, states, shown, spoken, done } = await setUp(true);
    await interview.ask('A wasp is crawling up your arm.', 0.5);
    // the long pull first; then the words, with the pull that was written into them where it was written
    expect(done).toEqual(['smoke long', 'says I keep still.', 'cue drag', 'says Very still.']);
    expect(shown.at(-1)).toBe('(takes a long drag) I keep still. (takes a drag) Very still.');
    for (const said of spoken) expect(said).not.toMatch(/drag|smoke|urge/);
    // and how much they are at it goes with the rest of their state, to whoever keeps the cigarette
    expect(states[0]).toMatchObject({ smoke: 'long', urge: 0.7 });
    expect(interview.stateNow?.urge).toBe(0.7);
  });

  it('is each thing there is to do with one, and nothing when they leave it alone', async () => {
    const labels: Record<string, string> = {
      drag: '(takes a drag)',
      quick: '(pulls hard at the cigarette)',
      lens: '(blows smoke at the machine)',
      stub: '(puts out the cigarette)',
      light: '(lights a cigarette)',
    };
    const { interview, shown, done } = await setUp(true);
    for (const [smoke, label] of Object.entries(labels)) {
      script.pieces = [
        [0, `<<hit 0.1 | feeling none | nerves 0.2 | anger 0.0 | lying no | smoke ${smoke} | urge 0.5>>\nTen.`],
      ];
      await interview.ask('What time does your shift start?', 0.05);
      expect(done.at(-2)).toBe(`smoke ${smoke}`);
      expect(shown.at(-1)).toBe(`${label} Ten.`);
    }
    script.pieces = [[0, '<<hit 0.1 | feeling none | nerves 0.2 | anger 0.0 | lying no | smoke no | urge 0.5>>\nTen.']];
    const before = done.length;
    await interview.ask('And when does it end?', 0.05);
    expect(done.slice(before)).toEqual(['says Ten.']);
    expect(shown.at(-1)).toBe('Ten.');
  });

  it('is nothing to one who has no cigarettes, whatever the model writes: and a drag is only a pause', async () => {
    script.pieces = [
      [0, '<<hit 0.5 | feeling fear | nerves 0.4 | anger 0.1 | lying no | smoke quick | urge 0.9>>\nNo. [drag] No.'],
    ];
    const { interview, shown, done } = await setUp();
    await interview.ask('A wasp is crawling up your arm.', 0.5);
    expect(done).toEqual(['says No.', 'cue pause', 'says No.']);
    expect(shown.at(-1)).toBe('No. (pause) No.');
  });

  it('goes back to the model on the record, so that it can keep to its own habit', async () => {
    script.pieces = [
      [0, '<<hit 0.5 | feeling fear | nerves 0.4 | anger 0.1 | lying no | smoke quick | urge 0.6>>\nI keep still.'],
    ];
    const { interview } = await setUp(true);
    await interview.ask('A wasp is crawling up your arm.', 0.5);
    script.pieces = [[0, '<<hit 0.0 | feeling none | nerves 0.3 | anger 0.0 | lying no | smoke no | urge 0.6>>\nTen.']];
    await interview.ask('What time does your shift start?', 0.05);
    const second = script.requests[1] as AskRequest;
    expect(second.smoker).toBe(true);
    expect(second.history[0].answer).toBe(
      '<<hit 0.5 | feeling fear | nerves 0.4 | anger 0.1 | lying no | smoke quick | urge 0.6>>\nI keep still.',
    );
  });
});

describe('how the subject sounds', () => {
  it('goes by how they are when each sentence is made ready, and the examiner sounds as ever', async () => {
    script.pieces = [[0, '<<hit 0.8 | feeling fear | nerves 0.5 | anger 0.1 | lying no>>\nI was there. All night.']];
    const { interview, voices } = await setUp();
    await interview.ask('Where were you on the ninth?', 0.8);
    expect(voices.length).toBeGreaterThan(0);
    // (their state was read before any of the reply was made ready to speak: so the first words have it)
    for (const v of voices) expect(v.rate).toBeCloseTo(1.5);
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
