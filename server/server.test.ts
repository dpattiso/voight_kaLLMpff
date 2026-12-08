import { describe, expect, it } from 'vitest';
import { QUESTION_BANK, dealQuestions } from '../src/game/questions';
import { TEMPERAMENTS } from '../src/sim/model';
import { seededRng } from '../src/sim/rng';
import { CHARACTERS, toPublic } from './characters';
import { debrief } from './api';
import { buildSubjectPrompt } from './prompts';
import { heuristicRating } from './rate';

describe('characters', () => {
  it('each have a look and a smoking habit', () => {
    for (const c of CHARACTERS) {
      expect(c.look.skin).toHaveLength(3);
      expect(c.smokeChance).toBeGreaterThanOrEqual(0);
      expect(c.smokeChance).toBeLessThanOrEqual(1);
    }
    expect(new Set(CHARACTERS.map((c) => c.look.skin.join())).size).toBeGreaterThan(4);
  });

  it('have eyes of different shapes, and heavier lashes where there is eye shadow', () => {
    expect(new Set(CHARACTERS.map((c) => `${c.look.tilt}/${c.look.openness}/${c.look.roundness}/${c.look.hooded}`)).size).toBeGreaterThan(12);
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
  // House rule from the project owner: no harm to children, nothing we would
  // not want quoted in a screenshot.
  const BANNED = /\b(kill\w*|murder\w*|dead|die[sd]?|dying|death|blood\w*|tortur\w*|suicid\w*|rape\w*|abus\w*|bab(y|ies)|infant\w*|toddler\w*|kids?|corpse\w*)\b/i;

  it('contains no banned content', () => {
    for (const q of QUESTION_BANK) expect(q.text, q.id).not.toMatch(BANNED);
  });

  it('never puts a child in a harmful scenario', () => {
    const mentionsChild = QUESTION_BANK.filter((q) => /\bchild(ren)?\b/i.test(q.text));
    for (const q of mentionsChild) expect(q.category, q.id).toBe('memory');   // only "when you were a child"
  });

  it('keeps calibration questions neutral and the rest provoking', () => {
    for (const q of QUESTION_BANK) {
      if (q.category === 'calibration') expect(q.intensity).toBeLessThan(0.1);
      else expect(q.intensity).toBeGreaterThanOrEqual(0.4);
    }
  });

  it('deals two calibration questions first, then a varied hand without repeats', () => {
    const hand = dealQuestions(seededRng(3), 9);
    expect(hand).toHaveLength(9);
    expect(hand.slice(0, 2).every((q) => q.category === 'calibration')).toBe(true);
    expect(hand.slice(2).some((q) => q.category === 'calibration')).toBe(false);
    expect(new Set(hand.map((q) => q.id)).size).toBe(9);
    expect(new Set(hand.slice(2).map((q) => q.category)).size).toBeGreaterThanOrEqual(4);
  });
});

describe('offline rating', () => {
  it('scores neutral questions low and loaded ones high', () => {
    expect(heuristicRating('What is your name?').intensity).toBeLessThan(0.1);
    expect(heuristicRating('The dog is trapped and crying in pain. You walk away.').intensity).toBeGreaterThan(0.6);
  });
});
