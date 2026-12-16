import { describe, expect, it } from 'vitest';
import { QUESTION_BANK, dealQuestions } from '../src/game/questions';
import { TEMPERAMENTS } from '../src/sim/model';
import { seededRng } from '../src/sim/rng';
import { CHARACTERS, toPublic } from './characters';
import { debrief, toMessages } from './api';
import { buildSubjectPrompt, composureNote, leavingNote } from './prompts';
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
    expect(smoking).toContain('smoking a cigarette');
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
      expect(readReply(`${example}\nYes.`)).toEqual({
        state: { hit: 0.6, feeling: 'fear', nerves: 0.4, anger: 0.1, lying: false },
        spoken: 'Yes.',
      });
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
