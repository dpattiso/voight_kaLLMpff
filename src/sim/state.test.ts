import { describe, expect, it } from 'vitest';
import { CONVERSATIONS } from './conversations';
import {
  FEELINGS,
  MOST_PER_TURN,
  SMOKES,
  STATE_LONGEST,
  StateReader,
  formatState,
  parseState,
  readReply,
  steady,
  type SubjectState,
} from './state';

const state: SubjectState = { hit: 0.6, feeling: 'fear', nerves: 0.4, anger: 0.1, lying: false };

describe('the state line', () => {
  it('is read back as it was written', () => {
    for (const feeling of FEELINGS)
      for (const lying of [true, false]) {
        const s = { ...state, feeling, lying };
        expect(parseState(formatState(s).slice(2, -2))).toEqual(s);
      }
    expect(formatState(state)).toBe('<<hit 0.6 | feeling fear | nerves 0.4 | anger 0.1 | lying no>>');
  });

  it('is read however the model sets it out, and held to its range', () => {
    expect(parseState('hit: 0.7, feeling: anger, nerves: 0.5, anger: 0.9, lying: yes')).toEqual({
      hit: 0.7,
      feeling: 'anger',
      nerves: 0.5,
      anger: 0.9,
      lying: true,
    });
    expect(parseState('HIT=.3 FEELING=Shame NERVES=1.4 ANGER=-2 LYING=true')).toEqual({
      hit: 0.3,
      feeling: 'shame',
      nerves: 1,
      anger: 0,
      lying: true,
    });
    // the parts in another order, a word for the feeling that is not on the list, and something it was not asked for
    expect(parseState('nerves 0.2 | hit 0.9 | feeling scared | mood sour')).toEqual({
      hit: 0.9,
      feeling: 'fear',
      nerves: 0.2,
      anger: 0,
      lying: false,
    });
    expect(parseState('hit 0.4 | feeling wistful')?.feeling).toBe('none');
    // with no hit in it, it is not a state line
    expect(parseState('feeling fear | nerves 0.4')).toBeNull();
    expect(parseState('hit high')).toBeNull();
    expect(parseState('')).toBeNull();
  });

  it('holds nerves and anger to what could have come about since the last question', () => {
    const calm: SubjectState = { hit: 0, feeling: 'none', nerves: 0.1, anger: 0, lying: false };
    const wild = steady(calm, { ...state, nerves: 1, anger: 1 });
    expect(wild.nerves).toBeCloseTo(0.1 + MOST_PER_TURN);
    expect(wild.anger).toBeCloseTo(MOST_PER_TURN);
    // (what the question did is not held: that is of the moment)
    expect(steady(calm, { ...state, hit: 1 }).hit).toBe(1);
    // down as well as up, and a small move is taken as it is
    expect(steady({ ...calm, nerves: 0.9 }, { ...calm, nerves: 0 }).nerves).toBeCloseTo(0.9 - MOST_PER_TURN);
    expect(steady(calm, { ...calm, nerves: 0.3 }).nerves).toBe(0.3);
    // the first of an interview is held to somewhere near calm
    expect(steady(undefined, { ...state, nerves: 1 }).nerves).toBeLessThan(0.6);
    expect(MOST_PER_TURN).toBeGreaterThan(0.15);
    expect(MOST_PER_TURN).toBeLessThan(0.5);
  });
});

describe('a reply, as it arrives', () => {
  const reply = `${formatState(state)}\n[pause] I keep still. I hate the things.`;

  it('gives up its state line and speaks the rest, however it is cut into pieces', () => {
    const whole = readReply(reply);
    expect(whole.state).toEqual(state);
    expect(whole.spoken).toBe('[pause] I keep still. I hate the things.');
    for (let size = 1; size <= 9; size++) {
      const reader = new StateReader();
      let spoken = '';
      for (let i = 0; i < reply.length; i += size) {
        spoken += reader.push(reply.slice(i, i + size));
        // nothing of the line is ever let out to be spoken
        expect(spoken).not.toMatch(/[<>|]|hit|nerves/);
      }
      spoken += reader.end();
      expect(spoken).toBe(whole.spoken);
      expect(reader.state).toEqual(state);
    }
  });

  it('says what was reported as soon as the line is closed, before any of the words', () => {
    const reader = new StateReader();
    expect(reader.push('<<hit 0.6 | feeling fear | ner')).toBe('');
    expect(reader.settled).toBe(false);
    expect(reader.push('ves 0.4 | anger 0.1 | lying no>>')).toBe('');
    expect(reader.settled).toBe(true);
    expect(reader.state).toEqual(state);
    expect(reader.push('\nI keep ')).toBe('I keep ');
  });

  it('with no state line is spoken as it is, and is known to have none at its first word', () => {
    const reader = new StateReader();
    expect(reader.push('I would ')).toBe('I would ');
    expect(reader.settled).toBe(true);
    expect(reader.state).toBeUndefined();
    expect(reader.push('hand it in.') + reader.end()).toBe('hand it in.');
    // (nothing at all is nothing, and is settled when it ends)
    const empty = new StateReader();
    expect(empty.push('')).toBe('');
    expect(empty.settled).toBe(false);
    expect(empty.end()).toBe('');
    expect(empty.settled).toBe(true);
    // a lone angle bracket in the words is only held while it might be the first of two
    expect(readReply('It cost < ten. I think.').spoken).toBe('It cost < ten. I think.');
    const held = new StateReader();
    expect(held.push('less than <')).toBe('less than ');
    expect(held.push(' ten')).toBe('< ten');
  });

  it('never speaks a state line, wherever it is and however badly made', () => {
    // after the words, where it should not be: taken out, and still read
    const late = readReply(`I was there all night. ${formatState(state)}`);
    expect(late.spoken).toBe('I was there all night. ');
    expect(late.state).toEqual(state);
    // two of them: the first counts
    const twice = readReply(`${formatState(state)}\nNo. ${formatState({ ...state, hit: 0.1 })} Never.`);
    expect(twice.state?.hit).toBe(0.6);
    expect(twice.spoken).toBe('No.  Never.');
    // never closed: it ends with its line
    const open = readReply('<<hit 0.5 | feeling shame | nerves 0.3\nI would hand it in.');
    expect(open.spoken).toBe('I would hand it in.');
    expect(open.state?.feeling).toBe('shame');
    // not a state line at all, between the marks: dropped, and nothing reported
    const junk = readReply('<<thinking about it>>\nGive me a second.');
    expect(junk.spoken).toBe('Give me a second.');
    expect(junk.state).toBeUndefined();
    // and one that runs on for ever is given up on, without holding the words back for good
    const reader = new StateReader();
    expect(reader.push(`<<${'x'.repeat(STATE_LONGEST - 10)}`)).toBe('');
    expect(reader.settled).toBe(false);
    // (past its longest: whatever that was, it is dropped, and what comes after is words)
    expect(reader.push('y'.repeat(20))).toBe('');
    expect(reader.push(' And then words.')).toBe('And then words.');
    expect(reader.state).toBeUndefined();
  });

  it('carries what a smoker does with the cigarette, and how much they are at it: for those who say', () => {
    // nobody who does not smoke has either on the line, and nothing is made up for them
    expect(parseState('hit 0.2 | feeling none | nerves 0.1 | anger 0.0 | lying no')).toEqual({
      hit: 0.2,
      feeling: 'none',
      nerves: 0.1,
      anger: 0,
      lying: false,
    });
    for (const smoke of SMOKES) {
      const s: SubjectState = { ...state, smoke, urge: 0.7 };
      expect(parseState(formatState(s).slice(2, -2))).toEqual(s);
    }
    expect(formatState({ ...state, smoke: 'long', urge: 0.7 })).toBe(
      '<<hit 0.6 | feeling fear | nerves 0.4 | anger 0.1 | lying no | smoke long | urge 0.7>>',
    );
    // however it is put: two words where one was asked, another word for the same thing, a number out of range
    const read = (smoking: string) => parseState(`hit 0.5, feeling none, nerves 0.2, anger 0, lying no, ${smoking}`);
    expect(read('smoke: long drag, urge: 0.6')).toMatchObject({ smoke: 'long', urge: 0.6 });
    expect(read('smoke none | urge 0')).toMatchObject({ smoke: 'no', urge: 0 });
    expect(read('smoke stub out | urge 3')).toMatchObject({ smoke: 'stub', urge: 1 });
    expect(read('smoke = another | urge = 0.9')).toMatchObject({ smoke: 'light', urge: 0.9 });
    expect(read('smoke quick')).toMatchObject({ smoke: 'quick' });
    expect(read('smoke quick')?.urge).toBeUndefined();
    // (a word that is not one of the ways is no way, and the rest of the line still counts)
    expect(read('smoke juggles | urge 0.4')).toMatchObject({ hit: 0.5, smoke: 'no', urge: 0.4 });
    // and the feeling is not mistaken for it, nor it for the feeling
    expect(parseState('hit 0.5 | feeling none | smoke drag')).toMatchObject({ feeling: 'none', smoke: 'drag' });
  });

  it('holds how much they are at it to what could have come about, as it does their nerves', () => {
    const was: SubjectState = { ...state, smoke: 'no', urge: 0.2 };
    expect(steady(was, { ...state, smoke: 'quick', urge: 1 }).urge).toBeCloseTo(0.2 + MOST_PER_TURN);
    expect(steady(was, { ...state, smoke: 'quick', urge: 0.4 }).urge).toBeCloseTo(0.4);
    // (the first they say of it is taken as said; and what they do with it now is never altered)
    expect(steady(undefined, { ...state, smoke: 'quick', urge: 0.9 })).toMatchObject({ smoke: 'quick', urge: 0.9 });
    expect(steady(was, state).urge).toBeUndefined();
  });

  it('is so for every reply in the written-out conversations', () => {
    for (const conversation of CONVERSATIONS) {
      // (the shortest are the ones that go wrong)
      expect(conversation.turns.length).toBeGreaterThan(3);
      for (const turn of conversation.turns) {
        const { state: reported, spoken } = readReply(turn.reply);
        expect(reported).toBeDefined();
        // (one who came in smoking says what they do with it at every turn; one who did not, never)
        expect(reported?.smoke !== undefined).toBe(conversation.smokes === true);
        expect(reported?.urge !== undefined).toBe(conversation.smokes === true);
        expect(spoken.length).toBeGreaterThan(3);
        expect(spoken).not.toMatch(/<<|>>|\n/);
        // (what the model is asked for: short)
        expect(spoken.split(/[.?!]+\s/).length).toBeLessThanOrEqual(4);
      }
    }
  });
});
