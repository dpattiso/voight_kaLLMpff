import { describe, expect, it } from 'vitest';
import { QUESTION_BANK, dealQuestions } from '../src/game/questions';
import { TEMPERAMENTS } from '../src/sim/model';
import { seededRng } from '../src/sim/rng';
import { CHARACTERS, toPublic } from './characters';
import { debrief, toMessages } from './api';
import { ADVERTS, BLIMP } from '../src/audio/adverts';
import type { Noticed } from '../src/game/outside';
import { aroundNote, buildSubjectPrompt, composureNote, leavingNote } from './prompts';
import { heuristicRating } from './rate';

// House rule from the project owner: no harm to children, nothing we would
// not want quoted in a screenshot.
const BANNED =
  /\b(kill\w*|murder\w*|dead|die[sd]?|dying|death|blood\w*|tortur\w*|suicid\w*|rape\w*|abus\w*|bab(y|ies)|infant\w*|toddler\w*|kids?|corpse\w*)\b/i;

describe('characters', () => {
  it('each have three baseline questions about their own life, within the house rules', () => {
    for (const c of CHARACTERS) {
      expect(c.interview, c.id).toHaveLength(3);
      for (const q of c.interview) {
        expect(q, c.id).not.toMatch(BANNED);
        expect(q.toLowerCase(), c.id).not.toContain('replicant');
        expect(q.trim().endsWith('?') || q.trim().endsWith('.'), c.id).toBe(true);
      }
    }
  });

  it('each have their own way of blinking', () => {
    for (const c of CHARACTERS) {
      expect(c.blink.rate).toBeGreaterThan(0.4);
      expect(c.blink.rate).toBeLessThan(1.8);
    }
    expect(new Set(CHARACTERS.map((c) => c.blink.rate)).size).toBeGreaterThan(6);
  });

  it('each have a look and a smoking habit', () => {
    for (const c of CHARACTERS) {
      expect(c.look.skin).toHaveLength(3);
      expect(c.smokeChance).toBeGreaterThanOrEqual(0);
      expect(c.smokeChance).toBeLessThanOrEqual(1);
    }
    expect(new Set(CHARACTERS.map((c) => c.look.skin.join())).size).toBeGreaterThan(4);
  });

  it('have eyes of different shapes, and heavier lashes where there is eye shadow', () => {
    expect(
      new Set(CHARACTERS.map((c) => `${c.look.tilt}/${c.look.openness}/${c.look.roundness}/${c.look.hooded}`)).size,
    ).toBeGreaterThan(12);
    const made = CHARACTERS.filter((c) => c.look.shadow >= 0.5);
    const bare = CHARACTERS.filter((c) => c.look.shadow === 0);
    expect(made.length).toBeGreaterThanOrEqual(3);
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(mean(made.map((c) => c.look.lashes))).toBeGreaterThan(mean(bare.map((c) => c.look.lashes)) + 0.4);
    for (const c of CHARACTERS) {
      expect(c.look.shadowColor).toHaveLength(3);
      expect(c.look.openness).toBeGreaterThan(0.75);
      expect(c.look.openness).toBeLessThan(1.2);
    }
  });

  it('have unique ids and valid temperaments', () => {
    expect(new Set(CHARACTERS.map((c) => c.id)).size).toBe(CHARACTERS.length);
    for (const c of CHARACTERS) expect(TEMPERAMENTS).toContain(c.temperament);
  });

  it('expose nothing that gives the answer away', () => {
    for (const c of CHARACTERS) {
      const text = JSON.stringify(toPublic(c)).toLowerCase();
      expect(text).not.toContain(c.replicant.model.toLowerCase());
      expect(Object.keys(toPublic(c))).not.toContain('replicant');
      expect(text).not.toContain(c.replicant.secret.toLowerCase());
      expect(Object.keys(toPublic(c))).not.toContain('backstory');
    }
  });
});

describe('subject prompt', () => {
  const c = CHARACTERS[0];

  it('tells a human nothing about the replicant overlay', () => {
    const prompt = buildSubjectPrompt(c, 'human', 0);
    expect(prompt).toContain('You are human.');
    expect(prompt).not.toContain(c.replicant.secret);
    expect(prompt).not.toContain(c.replicant.model);
  });

  it('gives a replicant its cover story and its secret', () => {
    const prompt = buildSubjectPrompt(c, 'replicant', 0.5);
    expect(prompt).toContain(c.replicant.model);
    expect(prompt).toContain(c.replicant.secret);
    expect(prompt).toContain('Never admit');
  });

  it('offers the drag cue only to a smoker', () => {
    expect(buildSubjectPrompt(c, 'human', 0, false)).not.toContain('[drag]');
    const smoking = buildSubjectPrompt(c, 'human', 0, true);
    expect(smoking).toContain('[drag]');
    expect(smoking).toContain('came in with a cigarette alight');
  });

  it('changes the conversational tells with sophistication', () => {
    const tiers = [0.1, 0.5, 0.95].map((s) => buildSubjectPrompt(c, 'replicant', s));
    expect(new Set(tiers).size).toBe(3);
    expect(tiers[0]).toContain('crude');
    expect(tiers[2]).toContain('nearly perfect');
  });
  it('gives each manner its own way of pushing back, whatever the subject is', () => {
    const prompts = (['cooperative', 'combative', 'evasive', 'legalistic', 'frightened'] as const).map((manner) =>
      buildSubjectPrompt(c, 'human', 0, false, manner),
    );
    expect(new Set(prompts).size).toBe(5);
    expect(prompts[1]).toContain('turn the question on the examiner');
    expect(prompts[2]).toContain('[silence]');
    expect(prompts[3]).toContain('[stand]');
    expect(prompts[4]).toContain('[lean back]');
    // the same manner reads the same for a replicant: it is not a clue
    const line = (p: string) => p.split('\n').find((l) => l.startsWith('How you take being questioned'));
    expect(line(buildSubjectPrompt(c, 'replicant', 0.5, false, 'combative'))).toBe(line(prompts[1]));
  });

  it('tells the actor when patience is wearing through, and never says what the subject is', () => {
    const manners = ['cooperative', 'combative', 'evasive', 'legalistic', 'frightened'] as const;
    for (const manner of manners) {
      expect(composureNote(manner, 'settled')).toBe('');
      expect(composureNote(manner, undefined)).toBe('');
      const restless = composureNote(manner, 'restless');
      const edge = composureNote(manner, 'on edge');
      expect(restless.length).toBeGreaterThan(20);
      expect(edge).not.toBe(restless);
      expect(edge).toContain('still give some kind of answer');
      expect(leavingNote(manner)).toContain('[stand]');
      for (const note of [restless, edge, leavingNote(manner)]) expect(note).not.toMatch(/replicant|human|implant/i);
    }
    expect(new Set(manners.map(leavingNote)).size).toBe(5);
  });

  it('puts the note on the latest question only, so the character prompt stays cached', () => {
    const base = {
      characterId: c.id,
      nature: 'human' as const,
      sophistication: 0,
      history: [{ question: 'Name?', answer: 'Mara.' }],
      question: 'And the dog?',
      manner: 'legalistic' as const,
    };
    const plain = toMessages(base);
    expect(plain.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(plain[2].content).toBe('And the dog?');
    const edge = toMessages({ ...base, composure: 'on edge' });
    expect(edge[0].content).toBe('Name?');
    expect(edge[2].content).toContain('And the dog?');
    expect(edge[2].content).toContain('Direction for you, not spoken by the examiner');
    // leaving: there is no question, only the direction
    const leaving = toMessages({ ...base, question: '', leaving: true });
    expect(leaving[2].content).toContain('ending this interview now');
    expect(leaving[2].content).not.toContain('And the dog?');
    expect(buildSubjectPrompt(c, 'human', 0)).toContain('Direction for you');
  });

  it('lets a replicant not know what it is, with nothing to hide but the same gaps', () => {
    const knows = buildSubjectPrompt(c, 'replicant', 0.2, false, 'cooperative', false);
    const unaware = buildSubjectPrompt(c, 'replicant', 0.2, false, 'cooperative', true);
    expect(knows).toContain('and you know it');
    expect(unaware).toContain('you do not know it');
    expect(unaware).not.toContain('What you are hiding');
    expect(unaware).not.toContain(c.replicant.secret);
    expect(unaware).toContain('Asked to repeat a memory, you repeat it almost word for word');
    // a person is told how people retell things
    expect(buildSubjectPrompt(c, 'human', 0)).toContain('the gist the same, the words different');
  });
});

describe('debrief', () => {
  it('reveals the replicant file only for a replicant', () => {
    const c = CHARACTERS[2];
    expect(debrief(c, 'human').headline).toContain('was human');
    expect(debrief(c, 'human').detail).not.toContain(c.replicant.secret);
    expect(debrief(c, 'replicant').headline).toContain(c.replicant.model);
    expect(debrief(c, 'replicant').detail).toContain(c.replicant.secret);
  });
});

describe('question bank', () => {
  it('contains no banned content', () => {
    for (const q of QUESTION_BANK) expect(q.text, q.id).not.toMatch(BANNED);
  });

  it('never puts a child in a harmful scenario', () => {
    const mentionsChild = QUESTION_BANK.filter((q) => /\bchild(ren)?\b/i.test(q.text));
    for (const q of mentionsChild) expect(q.category, q.id).toBe('memory'); // only "when you were a child"
  });

  it('keeps calibration questions neutral and the rest provoking', () => {
    for (const q of QUESTION_BANK) {
      if (q.category === 'calibration') expect(q.intensity).toBeLessThan(0.1);
      else expect(q.intensity).toBeGreaterThanOrEqual(0.4);
    }
  });

  it("deals a baseline first, from the subject's own file, then a varied hand without repeats", () => {
    const personal = ['What time do you open?', 'Who are your regulars?', 'Where do you sleep?'];
    const hand = dealQuestions(seededRng(3), 10, personal);
    expect(hand).toHaveLength(10);
    expect(hand[0].id).toBe('cal-name');
    expect(hand.slice(1, 4).map((q) => q.text)).toEqual(personal);
    expect(hand.slice(0, 4).every((q) => q.category === 'calibration' && q.intensity < 0.1)).toBe(true);
    expect(hand.slice(4).some((q) => q.category === 'calibration')).toBe(false);
    expect(new Set(hand.map((q) => q.id)).size).toBe(10);
    expect(new Set(hand.slice(4).map((q) => q.category)).size).toBeGreaterThanOrEqual(4);
  });

  it('falls back to general baseline questions when a file has none', () => {
    const hand = dealQuestions(seededRng(5), 10);
    expect(hand.slice(0, 4).every((q) => q.category === 'calibration')).toBe(true);
  });
});

describe('offline rating', () => {
  it('scores neutral questions low and loaded ones high', () => {
    expect(heuristicRating('What is your name?').intensity).toBeLessThan(0.1);
    expect(heuristicRating('The dog is trapped and crying in pain. You walk away.').intensity).toBeGreaterThan(0.6);
  });
});

describe('the state line, in the brief the model is given', () => {
  const c = CHARACTERS[0];
  it('is asked of everybody, in the form the game reads', async () => {
    const { readReply } = await import('../src/sim/state');
    for (const prompt of [
      buildSubjectPrompt(c, 'human', 0),
      buildSubjectPrompt(c, 'replicant', 0.1),
      buildSubjectPrompt(c, 'replicant', 0.9, true, 'combative', true),
    ]) {
      expect(prompt).toContain('Every reply begins with a state line');
      // the example it is shown is one the game can read
      const example = prompt.match(/<<[^>]+>>/)?.[0] ?? '';
      const read = readReply(`${example}\nYes.`);
      expect(read.state).toMatchObject({ hit: 0.6, feeling: 'fear', nerves: 0.4, anger: 0.1, lying: false });
      expect(read.spoken).toBe('Yes.');
      for (const word of ['hit:', 'feeling:', 'nerves:', 'anger:', 'lying:']) expect(prompt).toContain(word);
      expect(prompt).toContain('the examiner cannot see it');
    }
  });

  it('says what registers in a replicant, by its make, and nothing of the kind to a person', () => {
    const person = buildSubjectPrompt(c, 'human', 0);
    expect(person).not.toContain('registers in you');
    const [crude, mid, best] = [0.1, 0.5, 0.95].map((s) => buildSubjectPrompt(c, 'replicant', s));
    expect(crude).toContain('hardly lands at all');
    expect(mid).toContain('about two thirds');
    expect(best).toContain('There is nothing in it that differs');
    // one that knows what it is: the state line is not part of the act, and its cover is not a lie for the purpose
    expect(crude).toContain('it has to be true');
    expect(crude).toContain('only when you make up something false on the spot');
    // one that does not know reports what it finds, and thinks nothing of it
    const unaware = buildSubjectPrompt(c, 'replicant', 0.1, false, 'cooperative', true);
    expect(unaware).toContain('hardly lands at all');
    expect(unaware).toContain('you have no idea it is unusual');
    expect(unaware).not.toContain('it has to be true');
  });

  it('asks one who smokes what they do with the cigarette, and how much they are at it: and nobody else', async () => {
    const { readReply, SMOKES } = await import('../src/sim/state');
    const { CARRIES_FROM } = await import('../src/game/types');
    const never = CHARACTERS.find((x) => x.smokeChance < CARRIES_FROM)!;
    const often = CHARACTERS.find((x) => x.smokeChance >= CARRIES_FROM && !x.smoking)!;
    // one who has none on them is asked nothing about it
    const without = buildSubjectPrompt(never, 'human', 0, false);
    for (const word of ['smoke:', 'urge:', '[drag]', 'packet']) expect(without).not.toContain(word);
    expect(readReply(`${without.match(/<<[^>]+>>/)?.[0]}\nYes.`).state).toEqual({
      hit: 0.6,
      feeling: 'fear',
      nerves: 0.4,
      anger: 0.1,
      lying: false,
      intent: 'stay',
    });
    // one who came in with one alight, and one with a packet in a pocket, are: in the form the game reads
    const alight = buildSubjectPrompt(often, 'human', 0, true);
    const pocket = buildSubjectPrompt(often, 'replicant', 0.9, false);
    for (const prompt of [alight, pocket]) {
      const example = readReply(`${prompt.match(/<<[^>]+>>/)?.[0]}\nYes.`).state;
      expect(example?.smoke).toBe('long');
      expect(example?.urge).toBe(0.5);
      for (const word of ['smoke:', 'urge:', '[drag]', ...SMOKES.map((s) => `${s} (`)]) expect(prompt).toContain(word);
      // how they smoke is theirs to settle, and it is no sign of anything
      expect(prompt).toContain('yours to settle from who they are');
      expect(prompt).toContain('no sign of what anybody is');
    }
    expect(alight).toContain('came in with a cigarette alight');
    expect(pocket).toContain('has a packet in a pocket');
    expect(pocket).toContain('smoke light');
    // (anybody who came in smoking has them, whatever their file says of how often)
    expect(buildSubjectPrompt(never, 'human', 0, true)).toContain('urge:');
    // what their file says of how they smoke is passed on
    const insolent = CHARACTERS.find((x) => x.smoking?.atLens)!;
    expect(buildSubjectPrompt(insolent, 'human', 0, true)).toContain('the sort to blow it at the machine');
    const idle = CHARACTERS.find((x) => x.smoking?.manner === 'idle')!;
    expect(buildSubjectPrompt(idle, 'human', 0, true)).toContain('hardly blows the smoke out');
  });

  it('goes back to the model with each answer already given', () => {
    const answer = '<<hit 0.2 | feeling none | nerves 0.2 | anger 0.0 | lying no>>\nTen.';
    const messages = toMessages({
      characterId: c.id,
      nature: 'human',
      sophistication: 0,
      history: [{ question: 'When does your shift start?', answer }],
      question: 'And when does it end?',
    });
    expect(messages[1]).toEqual({ role: 'assistant', content: answer });
  });
});

describe('where the subject is, and what goes on round them', () => {
  const c = CHARACTERS[0];

  it('tells every subject where they are sitting and what is outside', () => {
    for (const who of CHARACTERS) {
      const prompt = buildSubjectPrompt(who, 'human', 0);
      expect(prompt, who.id).toContain('Where you are:');
      for (const part of [
        'police tower',
        'the only door',
        'two barred windows',
        'municipal hauler',
        'advertising barge',
      ])
        expect(prompt, who.id).toContain(part);
      expect(prompt, who.id).toContain('"Around you"');
      // (the description of the place is the game's own writing, and held to what its questions are)
      expect(prompt.slice(prompt.indexOf('Where you are:'), prompt.indexOf('The interview opens'))).not.toMatch(BANNED);
    }
    // (the examiner smokes, and the ashtray is in reach of one who might use it too)
    expect(buildSubjectPrompt(c, 'human', 0)).toContain('The examiner smokes');
    expect(buildSubjectPrompt(c, 'human', 0)).not.toContain('in reach of you both');
    expect(buildSubjectPrompt(c, 'human', 0, true)).toContain('in reach of you both');
    // (and it is the same room whatever they are, so it tells nothing)
    const where = (p: string) => p.slice(p.indexOf('Where you are:'), p.indexOf('The interview opens'));
    expect(where(buildSubjectPrompt(c, 'replicant', 0.9, false, 'combative', true))).toBe(
      where(buildSubjectPrompt(c, 'human', 0)),
    );
  });

  it('says in full what they have not been told, and in a few words what they have', () => {
    expect(aroundNote([])).toBe('');
    const barge: Noticed = { kind: 'barge', ago: 4, lasts: 30, adverts: [0, 1], fresh: true };
    const now = aroundNote([barge]);
    expect(now).toMatch(/^\(Around you, not spoken by the examiner: Right now an advertising barge is drifting/);
    expect(now).toContain(ADVERTS[0].brand!);
    expect(now).toContain(ADVERTS[0].slogan!);
    expect(now).toContain('announced in Mandarin');
    expect(now).not.toContain(ADVERTS[2].brand!);
    const after = aroundNote([{ ...barge, ago: 100 }]);
    expect(after).toContain('A couple of minutes ago an advertising barge drifted past');
    const old = aroundNote([{ ...barge, ago: 200, fresh: false }]);
    expect(old).toContain(
      'Earlier, as you already know: the advertising barge (Somna, Vera Optics), about 3 minutes ago.',
    );
    expect(old).not.toContain('slogan');
    expect(old).not.toContain(ADVERTS[0].slogan!);
  });

  it('has something true to say of everything that can be noticed, and nothing grim', () => {
    const all: Noticed[] = [
      { kind: 'hauler', ago: 3, lasts: 30, fresh: true },
      { kind: 'police', ago: 30, lasts: 6, fresh: true },
      { kind: 'voices', ago: 2, lasts: 5, fresh: true },
      ...BLIMP.map((_, i): Noticed => ({ kind: 'blimp', ago: 1, lasts: 9, adverts: [i], fresh: true })),
      { kind: 'blimp', ago: 400, lasts: 9, adverts: [0], fresh: false },
      { kind: 'hauler', ago: 500, lasts: 30, fresh: false },
    ];
    const note = aroundNote(all);
    expect(note).toContain('municipal hauler has come down outside');
    expect(note).toContain('A minute ago one of the police went past');
    expect(note).toContain('voices in the corridor');
    for (const line of BLIMP) expect(note).toContain(line.says);
    expect(note).toContain('the airship selling passage off-world, about 7 minutes ago');
    expect(note).not.toMatch(/undefined|NaN/);
    expect(note).not.toMatch(BANNED);
    for (const a of [...ADVERTS, ...BLIMP]) expect(a.says).not.toMatch(BANNED);
  });

  it('rides on the question as a note does, after it, and is not kept in the history', () => {
    const base = {
      characterId: c.id,
      nature: 'human' as const,
      sophistication: 0,
      history: [{ question: 'State your name.', answer: 'Mara Voss.' }],
      question: 'What time do you start work?',
    };
    const outside: Noticed[] = [{ kind: 'hauler', ago: 2, lasts: 30, fresh: true }];
    const messages = toMessages({ ...base, outside });
    expect(messages).toHaveLength(3);
    expect(messages[0].content).toBe('State your name.');
    const last = messages[2].content as string;
    expect(last.startsWith('What time do you start work?\n\n(Around you, not spoken by the examiner:')).toBe(true);
    // (with a direction as well, the direction comes first: it is about the answer, this is only about the room)
    const both = toMessages({ ...base, outside, composure: 'on edge' }).at(-1)!.content as string;
    expect(both.indexOf('Direction for you')).toBeGreaterThan(0);
    expect(both.indexOf('Around you')).toBeGreaterThan(both.indexOf('Direction for you'));
    expect(toMessages(base).at(-1)!.content).toBe('What time do you start work?');
    // (one who is leaving is told nothing of the traffic)
    expect(toMessages({ ...base, question: '', leaving: true, outside }).at(-1)!.content).not.toContain('Around you');
  });
});

describe('an interview that goes wrong', () => {
  const NATURE = /replicant|human|implant/i;

  it('every subject has a background for it, and what they carry is kept from the examiner', () => {
    for (const c of CHARACTERS) {
      expect(c.violence, c.id).toBeDefined();
      for (const odds of [c.violence!.volatility, c.violence!.armed]) {
        expect(odds, c.id).toBeGreaterThanOrEqual(0);
        expect(odds, c.id).toBeLessThanOrEqual(1);
      }
      if (c.weapon) expect(c.weapon, c.id).not.toMatch(BANNED);
      const shown = toPublic(c);
      expect(shown.violence).toEqual(c.violence);
      expect(Object.keys(shown)).not.toContain('weapon');
    }
    // it goes by who they are: the suspended guard is the readiest, the clockmaker the least
    const by = (id: string) => CHARACTERS.find((c) => c.id === id)!.violence!.volatility;
    expect(by('hector-lund')).toBeGreaterThan(by('toby-krane'));
    expect(by('toby-krane')).toBeGreaterThan(by('mara-voss'));
    expect(by('mara-voss')).toBeGreaterThan(by('edgar-whitlow'));
  });

  it('tells whoever plays them how far they will go, and only one who is armed that they are', () => {
    const c = CHARACTERS.find((x) => x.weapon)!;
    const prompt = (limit: 'leave' | 'threaten' | 'attack', nature: 'human' | 'replicant' = 'human') =>
      buildSubjectPrompt(c, nature, 0.5, false, 'cooperative', false, limit);
    const part = (text: string) => text.slice(text.indexOf('has it in them to do:'), text.indexOf('Where you are:'));
    expect(part(prompt('leave'))).toContain('does not come to violence');
    expect(part(prompt('threaten'))).toContain('has nothing on them');
    expect(part(prompt('attack'))).toContain(c.weapon!);
    expect(part(prompt('attack'))).toContain('never mention it');
    for (const limit of ['leave', 'threaten'] as const) expect(prompt(limit)).not.toContain(c.weapon!);
    // (left unsaid, they are somebody who only goes)
    expect(buildSubjectPrompt(c, 'human', 0.5)).toContain('does not come to violence');
    // it is the same whatever they are: nothing in it says
    for (const limit of ['leave', 'threaten', 'attack'] as const) {
      expect(part(prompt(limit))).toBe(part(prompt(limit, 'replicant')));
      expect(part(prompt(limit))).not.toMatch(NATURE);
      expect(part(prompt(limit))).not.toMatch(BANNED);
    }
    // and everybody is asked what they mean to do, in the form the game reads
    expect(prompt('leave')).toContain('intent: what');
    expect(prompt('leave')).toMatch(/<<hit [^>]*\| intent stay>>/);
  });

  it('tells them where they are, when it is not in the chair, and what the examiner did, when it was not to ask', async () => {
    const { actNote, endingNote, stanceNote } = await import('./prompts');
    expect(stanceNote('seated')).toBe('');
    expect(stanceNote(undefined)).toBe('');
    expect(stanceNote('refusing')).toContain('answer nothing more');
    expect(stanceNote('standing')).toContain('on your feet');
    expect(stanceNote('reaching')).toContain('You have given your last warning');
    expect(actNote('wait')).toContain('letting the silence run');
    expect(actNote('sit')).toContain('sit down');
    expect(actNote('release')).toContain('You get up and go.');
    expect(actNote('release', 'drawn')).toContain('back out of the door with it');
    expect(endingNote('threaten')).toContain('on your feet');
    expect(endingNote('draw')).toContain('You have not fired');
    for (const note of [
      stanceNote('refusing'),
      stanceNote('standing'),
      stanceNote('reaching'),
      actNote('wait'),
      actNote('sit'),
      actNote('release', 'drawn'),
      endingNote('threaten'),
      endingNote('draw'),
    ]) {
      expect(note).not.toMatch(NATURE);
      expect(note).not.toMatch(BANNED);
    }
  });

  it('puts all of that with the question, or in place of it', () => {
    const base = {
      characterId: CHARACTERS[0].id,
      nature: 'human' as const,
      sophistication: 0,
      history: [{ question: 'Name?', answer: 'Mara.' }],
      question: 'And the dog?',
    };
    const last = (body: Parameters<typeof toMessages>[0]) => toMessages(body).at(-1)!.content as string;
    // on their feet, and asked something: the question, and where they are
    const standing = last({ ...base, stance: 'standing', composure: 'on edge' });
    expect(standing).toContain('And the dog?');
    expect(standing).toContain('on your feet');
    expect(standing).toContain('yours to decide, with intent');
    // a silence: no question at all
    const waited = last({ ...base, question: '', act: 'wait' });
    expect(waited).toContain('letting the silence run');
    expect(waited).not.toContain('And the dog?');
    // an order is said aloud, and is what they are answering
    const ordered = last({ ...base, question: '', act: 'sit', stance: 'standing' });
    expect(ordered.startsWith('Sit down.')).toBe(true);
    expect(ordered).toContain('told you, flatly, to sit down');
    // and the three things that are done with nothing asked
    expect(last({ ...base, question: '', ending: 'threaten' })).toContain('before you have decided to be');
    expect(last({ ...base, question: '', ending: 'draw' })).toContain('You have not fired');
    expect(last({ ...base, question: '', act: 'release', stance: 'drawn' })).toContain('back out of the door');
    for (const body of [
      { ...base, question: '', ending: 'draw' as const },
      { ...base, question: '', act: 'release' as const },
    ])
      expect(last(body)).not.toContain('Around you');
  });
});

describe('the interviews that go wrong, written out', () => {
  it('are each written for one of the cast, in words that are within the house rules', async () => {
    const { SCENARIOS } = await import('../src/game/scenarios');
    for (const s of SCENARIOS) {
      expect(
        CHARACTERS.map((c) => c.id),
        s.name,
      ).toContain(s.who);
      for (const step of s.steps)
        expect(`${step.question} ${step.reply} ${step.ending ?? ''}`, s.name).not.toMatch(BANNED);
    }
    // one that ends with a weapon is written for somebody whose file has one
    for (const s of SCENARIOS.filter((x) => x.limit === 'attack'))
      expect(CHARACTERS.find((c) => c.id === s.who)!.weapon, s.name).toBeDefined();
  });
});

describe('what every subject knows of the night, the room and the examiner', () => {
  const c = CHARACTERS[0];
  const where = (p: string) => p.slice(p.indexOf('Where you are:'), p.indexOf('The interview opens'));

  it('is the city, the date and the weather; the machine and its lens; and who is asking', () => {
    for (const who of CHARACTERS) {
      const told = where(buildSubjectPrompt(who, 'human', 0));
      for (const part of [
        'Los Angeles',
        'Monday the 15th of November 2049',
        'It is raining',
        'Voight-Kampff',
        'black bellows',
        'That lens is a camera',
        'a small whirr',
        'it follows your eye',
        'long brown trench coat',
        'dark red-brown wood',
        'red and blue come round the room',
        'too far off to be seen from this window',
      ])
        expect(told, `${who.id}: ${part}`).toContain(part);
      // how they were brought in is their own, and is in it
      expect(who.arrival.length, who.id).toBeGreaterThan(60);
      expect(told, who.id).toContain(who.arrival);
      expect(who.arrival, who.id).not.toMatch(BANNED);
      expect(who.arrival, who.id).not.toMatch(/replicant|human|implant/i);
    }
    // (and nobody's is anybody else's)
    expect(new Set(CHARACTERS.map((x) => x.arrival)).size).toBe(CHARACTERS.length);
    // they are told it is what they know, and not something to recite
    expect(buildSubjectPrompt(c, 'human', 0)).toContain('Do not volunteer it or describe it unprompted');
    // and none of it reaches the examiner's side
    expect(Object.keys(toPublic(c))).not.toContain('arrival');
  });

  it('has a replicant that knows what it is work on the examiner: often and badly if it is crude, once and deniably if it is the best', () => {
    const WORKS = 'that this one is of your batch';
    const prompt = (nature: 'human' | 'replicant', sophistication: number, unaware: boolean, familiar: boolean) =>
      buildSubjectPrompt(c, nature, sophistication, false, 'cooperative', unaware, 'leave', familiar);
    const crude = prompt('replicant', 0.1, false, true);
    const middling = prompt('replicant', 0.5, false, true);
    const best = prompt('replicant', 0.95, false, true);
    // a crude one is easily heard doing it
    expect(crude).toContain(WORKS);
    expect(crude).toContain('How you do it: badly');
    expect(crude).toContain('In about every other answer');
    // a middling one builds it
    expect(middling).toContain(WORKS);
    expect(middling).toContain('a step at a time');
    // the best is a Nexus-6, and says one thing, once, that could be anything
    expect(best).toContain('You are a Nexus-6');
    expect(best).toContain('only once');
    expect(best).toContain('could be taken two ways');
    expect(best).not.toContain('every other answer');
    // none of them ever uses the word, of either of them
    for (const told of [crude, middling, best]) expect(told).toContain('the word is not used');
    // (it is in what they are, and not in the room: the room is the same for everybody)
    expect(where(best)).toBe(where(prompt('human', 0, false, false)));
    // not unless it was rolled; not one that does not know; never a person
    expect(prompt('replicant', 0.95, false, false)).not.toContain('Nexus-6');
    expect(prompt('replicant', 0.1, true, true)).not.toContain(WORKS);
    expect(prompt('human', 0.5, false, true)).not.toContain(WORKS);
    // and any replicant that knows has a reason to be sitting in a police building at all
    expect(prompt('replicant', 0.5, false, false)).toContain('no way of refusing that would not have marked you');
    // (a person in a temper may turn the test on the examiner too: so that alone proves nothing)
    expect(buildSubjectPrompt(c, 'human', 0, false, 'combative')).toContain('turn the test on the examiner');
  });

  it('brings one that does not know what it is to see it, a step at a time, when it is one that will', async () => {
    const { doubtNote } = await import('./prompts');
    expect(doubtNote(0)).toBe('');
    expect(doubtNote(undefined)).toBe('');
    const steps = [1, 2, 3, 4].map(doubtNote);
    expect(new Set(steps).size).toBe(4);
    expect(steps[0]).toContain('a small wrongness');
    expect(steps[1]).toContain('ask one back');
    expect(steps[2]).toContain('frightened');
    expect(steps[3]).toContain('You know.');
    for (const step of steps) expect(step).not.toMatch(BANNED);
    // it goes with the question, and only to one that does not know
    const base = { characterId: c.id, sophistication: 0.5, history: [], question: 'And the dog?' };
    const sent = (more: object) =>
      toMessages({ ...base, nature: 'replicant', ...more } as never).at(-1)!.content as string;
    expect(sent({ unaware: true, doubt: 3 })).toContain('photographs of somebody else');
    expect(sent({ unaware: true, doubt: 0 })).toBe('And the dog?');
    expect(sent({ unaware: false, doubt: 3 })).toBe('And the dog?');
    expect(toMessages({ ...base, nature: 'human', doubt: 3 } as never).at(-1)!.content).toBe('And the dog?');
    // and it is told that how far it goes is not its own to settle
    expect(buildSubjectPrompt(c, 'replicant', 0.5, false, 'cooperative', true)).toContain(
      'How far that goes is not yours to decide',
    );
  });

  it('makes the first step toward a weapon a warning that is said aloud', () => {
    const armed = CHARACTERS.find((x) => x.weapon)!;
    const told = buildSubjectPrompt(armed, 'human', 0, false, 'cooperative', false, 'attack');
    expect(told).toContain('the first is a warning');
    expect(told).toContain('you tell the examiner to stop');
    expect(told).toContain('it goes flat and quiet');
    expect(told).not.toContain('nobody is the wiser');
  });

  it('gives everybody the things a person carries about, and a replicant only as much of them as its make has', () => {
    const person = buildSubjectPrompt(c, 'human', 0);
    for (const part of [
      'The years.',
      'A body with a past.',
      'Other people.',
      'Money and paper.',
      'An opinion.',
      'The chair.',
    ])
      expect(person, part).toContain(part);
    expect(person).toContain('is all there for you, as it is for anybody');
    expect(buildSubjectPrompt(c, 'replicant', 0.1)).toContain('you have the facts and not the years');
    expect(buildSubjectPrompt(c, 'replicant', 0.5)).toContain('one layer deep');
    expect(buildSubjectPrompt(c, 'replicant', 0.95)).toContain('you have all of it');
    expect(buildSubjectPrompt(c, 'replicant', 0.1, false, 'cooperative', true)).toContain(
      'the facts and not the years',
    );
    expect(person).not.toContain('the facts and not the years');
  });

  it('tells them the time with every question, and one with somewhere to be how much of it is left', async () => {
    const { timeNote } = await import('./prompts');
    const anybody = CHARACTERS.find((x) => !x.deadline)!;
    const hurried = CHARACTERS.find((x) => x.deadline)!;
    expect(CHARACTERS.filter((x) => x.deadline)).toHaveLength(1);
    expect(hurried.deadline!.minutes).toBe(15);
    // (with no time sent, nothing is said of it)
    expect(timeNote(anybody, undefined)).toBe('');
    expect(timeNote(anybody, 20)).toContain('it is about 9:10 at night. The questions have only just begun.');
    expect(timeNote(anybody, 6 * 60 + 30)).toContain('it is about 9:16 at night. The questions began 6 minutes ago.');
    expect(timeNote(anybody, 6 * 60)).not.toContain('left');
    // five minutes in, ten are left; and so on down, and past it
    expect(timeNote(hurried, 5 * 60)).toContain('You have about 10 minutes left of the 15');
    expect(timeNote(hurried, 14 * 60)).toContain('You have about 1 minute left');
    expect(timeNote(hurried, 14 * 60 + 30)).toContain('less than a minute left');
    expect(timeNote(hurried, 15 * 60 + 20)).toContain('Your 15 minutes are up');
    expect(timeNote(hurried, 18 * 60)).toContain('You should have gone 3 minutes ago');
    // they are told what it is for, and how it gets into what they say
    const told = buildSubjectPrompt(hurried, 'human', 0);
    expect(told).toContain('You have somewhere to be');
    expect(told).toContain(hurried.deadline!.why);
    expect(buildSubjectPrompt(anybody, 'human', 0)).not.toContain('You have somewhere to be');
    // the examiner's file says so, and the game is told how long
    expect(hurried.dossier).toContain('fifteen minutes');
    expect(toPublic(hurried).deadline).toEqual(hurried.deadline);
    // and it rides with the question, set apart from it
    const base = {
      characterId: hurried.id,
      nature: 'human' as const,
      sophistication: 0,
      history: [],
      question: 'And the dog?',
    };
    const sent = toMessages({ ...base, elapsed: 12 * 60 }).at(-1)!.content as string;
    expect(sent.startsWith('And the dog?')).toBe(true);
    expect(sent).toContain('(Time, not spoken by the examiner: it is about 9:22 at night.');
    expect(sent).toContain('about 3 minutes left');
    expect(toMessages(base).at(-1)!.content).toBe('And the dog?');
  });

  it('has them speak without being asked, when nobody has: of what is going on, or of the time', async () => {
    const { asideNote } = await import('./prompts');
    expect(asideNote('around')).toContain('you pass a remark on it, unasked');
    expect(asideNote('around')).toContain('reply with [silence] and nothing else');
    expect(asideNote('time')).toContain('the time is going');
    for (const why of ['around', 'time'] as const) {
      expect(asideNote(why)).not.toMatch(/replicant|human|implant/i);
      expect(asideNote(why)).not.toMatch(BANNED);
    }
    const base = { characterId: c.id, nature: 'human' as const, sophistication: 0, history: [], question: '' };
    const said = toMessages({
      ...base,
      aside: 'around',
      elapsed: 200,
      outside: [{ kind: 'police', ago: 2, lasts: 6, fresh: true }],
    }).at(-1)!.content as string;
    expect(said).toContain('Nobody has spoken for a little while');
    expect(said).toContain('Around you');
    expect(said).toContain('Time, not spoken by the examiner');
    expect(buildSubjectPrompt(c, 'human', 0)).toContain('speaks unasked');
  });
});
