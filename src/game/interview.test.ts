import { describe, expect, it, vi } from 'vitest';
import type { SubjectProfile } from '../sim/model';
import type { VoiceEngine } from '../voice/types';
import { Interview, type InterviewHooks, type RoundState } from './Interview';
import type { PublicCharacter } from './types';
import { DAWNS, DOUBT, UNAWARE, doubtStage, unawareChance, worksOnExaminer } from './manner';

const person = (id: string, temperament: PublicCharacter['temperament']): PublicCharacter =>
  ({
    id,
    name: id,
    age: 40,
    occupation: 'clerk',
    dossier: '',
    temperament,
    iris: 'brown',
    irisSeed: 1,
    smokeChance: 0,
    interview: ['Where do you work?', 'Where do you live?'],
  }) as unknown as PublicCharacter;

vi.mock('./api', () => ({
  fetchCharacters: async () => [person('ada', 'calm'), person('bo', 'nervous'), person('cy', 'guarded')],
  askSubject: async function* () {},
  fetchDebrief: async () => ({ headline: '', detail: '' }),
  rateQuestion: async () => ({ intensity: 0.5, category: 'moral', source: 'preset' }),
}));

function setUp() {
  const seated: Array<{ profile: SubjectProfile; character: PublicCharacter }> = [];
  const rounds: RoundState[] = [];
  const hooks = {
    seat: (profile: SubjectProfile, character: PublicCharacter) => seated.push({ profile, character }),
    onRound: (round: RoundState) => rounds.push({ ...round, asked: new Set(round.asked) }),
    onBusy: () => {},
  } as unknown as InterviewHooks;
  const voice = { prepare: () => ({ play: async () => {} }), stop: () => {} } as unknown as VoiceEngine;
  return { interview: new Interview(hooks, voice), seated, rounds };
}

describe('calling for the next subject', () => {
  it('cannot be done before there is anybody to bring in', () => {
    const { interview, seated } = setUp();
    expect(interview.newRound(3)).toBe(false);
    expect(seated).toHaveLength(0);
  });

  it('starts a whole new case: a different person, their own questions, nothing asked', async () => {
    const { interview, seated, rounds } = setUp();
    await interview.init();
    expect(interview.newRound(3)).toBe(true);
    expect(interview.newRound(3)).toBe(true);
    expect(seated).toHaveLength(2);
    expect(seated[1].character.id).not.toBe(seated[0].character.id);
    const round = rounds[rounds.length - 1];
    expect(round.character).toBe(seated[1].character);
    expect(round.count).toBe(0);
    expect(round.asked.size).toBe(0);
    expect(round.over).toBe(false);
    expect(round.walkedOut).toBe(false);
    expect(round.composure).toBe('settled');
    // the questions are dealt afresh, the subject's own among them
    expect(round.questions.length).toBeGreaterThan(5);
    expect(round.questions.some((q) => q.text === 'Where do you work?')).toBe(true);
  });

  it('keeps whatever has been fixed about the subject in advance, and rolls the rest', async () => {
    const { interview, seated } = setUp();
    await interview.init();
    for (let i = 0; i < 12; i++) {
      interview.newRound(9, { nature: 'replicant', temperament: 'sedated' });
      const { profile } = seated[seated.length - 1];
      expect(profile.nature).toBe('replicant');
      expect(profile.temperament).toBe('sedated');
      // (how advanced a replicant is still goes by the difficulty)
      expect(profile.sophistication).toBeGreaterThan(0.8);
      expect(interview.truth).toBe(profile);
    }
    // a subject laid down in full is taken exactly
    interview.newRound(1, { nature: 'replicant', sophistication: 1, temperament: 'nervous' });
    expect(seated[seated.length - 1].profile).toEqual({
      nature: 'replicant',
      sophistication: 1,
      temperament: 'nervous',
    });
    // and with nothing fixed, the person's own temperament stands
    interview.newRound(1);
    const last = seated[seated.length - 1];
    expect(last.profile.temperament).toBe(last.character.temperament);
  });
});

describe('what a replicant knows of itself', () => {
  it('is less, the harder the level: few do not know at the bottom, most at the top', () => {
    expect(unawareChance(1)).toBeCloseTo(UNAWARE.easiest);
    expect(unawareChance(10)).toBeCloseTo(UNAWARE.hardest);
    for (let level = 2; level <= 10; level++) expect(unawareChance(level)).toBeGreaterThan(unawareChance(level - 1));
    expect(UNAWARE.hardest).toBeGreaterThan(0.5);
    expect(UNAWARE.easiest).toBeLessThan(0.25);
    // and of those that do know, the crude ones mostly work on the examiner and the best seldom do
    expect(worksOnExaminer(0)).toBeGreaterThan(0.6);
    expect(worksOnExaminer(1)).toBeLessThan(0.35);
    expect(worksOnExaminer(0.5)).toBeLessThan(worksOnExaminer(0.2));
  });

  it('is rolled when they are brought in: and a person is none of these things', async () => {
    const { interview } = setUp();
    await interview.init();
    const chance = vi.spyOn(Math, 'random');
    try {
      // (chance comes out high: it knows what it is, and keeps its counsel)
      chance.mockReturnValue(0.95);
      interview.newRound(10, { nature: 'replicant', sophistication: 1 });
      expect(interview.familiarNow).toBe(false);
      // (lower, at an easy level: it knows, and it works on the examiner)
      chance.mockReturnValue(0.4);
      interview.newRound(1, { nature: 'replicant', sophistication: 0 });
      expect(interview.familiarNow).toBe(true);
      // (the same roll at the hardest level: it does not know what it is, and so has nothing to work at)
      interview.newRound(10, { nature: 'replicant', sophistication: 1 });
      expect(interview.familiarNow).toBe(false);
      // a person never is
      chance.mockReturnValue(0);
      interview.newRound(10, { nature: 'human', sophistication: 0 });
      expect(interview.familiarNow).toBe(false);
      expect(interview.doubtNow).toBe(0);
    } finally {
      chance.mockRestore();
    }
  });

  it('comes to one that will see it by steps, and is there after about six hard questions', () => {
    expect(doubtStage(0)).toBe(0);
    expect(doubtStage(0.26)).toBe(1);
    expect(doubtStage(0.5)).toBe(2);
    expect(doubtStage(0.99)).toBe(3);
    expect(doubtStage(1)).toBe(4);
    const each = (0.8 - DOUBT.from) * DOUBT.gains;
    expect(Math.ceil(1 / each)).toBeGreaterThanOrEqual(4);
    expect(Math.ceil(1 / each)).toBeLessThanOrEqual(7);
    // (a question that does not land adds nothing)
    expect(Math.max(0, 0.1 - DOUBT.from)).toBe(0);
    expect(DAWNS).toBeGreaterThan(0.2);
    expect(DAWNS).toBeLessThan(0.7);
  });
});
