import { describe, expect, it, vi } from 'vitest';
import type { SubjectProfile } from '../sim/model';
import type { VoiceEngine } from '../voice/types';
import { Interview, type InterviewHooks, type RoundState } from './Interview';
import type { PublicCharacter } from './types';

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

describe('a Nexus-6', () => {
  it('is what a replicant that knows what it is turns out to be from level eight up, and nobody else', async () => {
    const { interview } = setUp();
    await interview.init();
    const chance = vi.spyOn(Math, 'random');
    try {
      // (chance comes out high: it knows what it is)
      chance.mockReturnValue(0.9);
      for (const level of [8, 9, 10]) {
        interview.newRound(level, { nature: 'replicant', sophistication: 1 });
        expect(interview.familiarNow, `${level}`).toBe(true);
      }
      // below that it is some lesser make, however it was set up
      for (const level of [1, 5, 7]) {
        interview.newRound(level, { nature: 'replicant', sophistication: 1 });
        expect(interview.familiarNow, `${level}`).toBe(false);
      }
      // a person never is
      interview.newRound(10, { nature: 'human', sophistication: 0 });
      expect(interview.familiarNow).toBe(false);
      // nor one that does not know what it is: that one came in believing it was a person
      chance.mockReturnValue(0.1);
      interview.newRound(10, { nature: 'replicant', sophistication: 1 });
      expect(interview.familiarNow).toBe(false);
    } finally {
      chance.mockRestore();
    }
  });
});
