import { describe, expect, it } from 'vitest';
import { QUESTION_BANK, dealQuestions } from '../src/game/questions';
import { TEMPERAMENTS } from '../src/sim/model';
import { seededRng } from '../src/sim/rng';
import { CHARACTERS, toPublic } from './characters';
import { debrief } from './api';
import { buildSubjectPrompt } from './prompts';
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
