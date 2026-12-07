import { generateSubject, questionBudget, type SubjectProfile } from '../sim/model';
import { askSubject, fetchCharacters, rateQuestion } from './api';
import { dealQuestions, type PresetQuestion } from './questions';
import type { Exchange, PublicCharacter } from './types';

/** What the interview needs from the scene and the screen. */
export interface InterviewHooks {
  /** Put a new subject in the chair. */
  seat(profile: SubjectProfile, character: PublicCharacter): void;
  /** The provoking phrase has landed: fire the stimulus at the machine. */
  stimulate(intensity: number): void;
  onRound(state: RoundState): void;
  onQuestion(text: string): void;
  onAnswer(textSoFar: string, done: boolean): void;
  onBusy(busy: boolean): void;
  onNotice(message: string): void;
}

export interface RoundState {
  character: PublicCharacter;
  questions: PresetQuestion[];
  asked: Set<string>;
  count: number;
  budget: number;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Time for the examiner to read a question aloud. */
export const readingTime = (text: string) => Math.min(4000, Math.max(900, text.length * 30));

/**
 * Runs one interview: picks a subject, relays questions to the model, and
 * times the stimulus so the machine reacts as the question lands.
 */
export class Interview {
  private characters: PublicCharacter[] = [];
  private profile!: SubjectProfile;
  private history: Exchange[] = [];
  private round: RoundState | undefined;
  private busy = false;
  private abort: AbortController | undefined;
  private lastCharacterId = '';
  private offlineNoticed = false;

  constructor(private readonly hooks: InterviewHooks) {}

  get isBusy(): boolean {
    return this.busy;
  }

  /** The hidden truth about the current subject. For the verdict and the debug panel. */
  get truth(): SubjectProfile {
    return this.profile;
  }

  async init(): Promise<void> {
    this.characters = await fetchCharacters();
  }

  newRound(difficulty: number): void {
    if (!this.characters.length) return;
    this.abort?.abort();
    this.setBusy(false);
    const pool = this.characters.filter((c) => c.id !== this.lastCharacterId);
    const character = pool[Math.floor(Math.random() * pool.length)] ?? this.characters[0];
    this.lastCharacterId = character.id;
    // the character brings their own temperament; difficulty decides the rest
    this.profile = { ...generateSubject(difficulty, Math.random), temperament: character.temperament };
    this.history = [];
    this.offlineNoticed = false;
    this.round = {
      character,
      questions: dealQuestions(Math.random),
      asked: new Set(),
      count: 0,
      budget: questionBudget(difficulty),
    };
    this.hooks.seat(this.profile, character);
    this.hooks.onRound(this.round);
  }

  askPreset(id: string): Promise<void> {
    const q = this.round?.questions.find((x) => x.id === id);
    if (!q || !this.round || this.round.asked.has(id)) return Promise.resolve();
    this.round.asked.add(id);
    return this.ask(q.text, q.intensity);
  }

  /** Ask anything. Without a preset intensity the question is rated by the model. */
  async ask(text: string, presetIntensity?: number): Promise<void> {
    const round = this.round;
    const question = text.trim();
    if (!round || this.busy || !question) return;
    if (round.count >= round.budget) {
      this.hooks.onNotice('Question budget spent. Call it.');
      return;
    }
    this.setBusy(true);
    round.count++;
    this.hooks.onRound(round);
    this.hooks.onQuestion(question);
    const abort = this.abort = new AbortController();

    const rating = presetIntensity !== undefined
      ? Promise.resolve(presetIntensity)
      : rateQuestion(question).then((r) => r.intensity).catch(() => 0.4);

    // Start the subject thinking now; hold the words until the question has been read.
    let answer = '';
    let finished = false;
    let failed: string | undefined;
    const stream = (async () => {
      try {
        const request = {
          characterId: round.character.id,
          nature: this.profile.nature,
          sophistication: this.profile.sophistication,
          history: this.history,
          question,
        };
        for await (const event of askSubject(request, abort.signal)) {
          if (event.type === 'delta') answer += event.text;
          else if (event.type === 'error') failed = event.message;
          else if (event.offline && !this.offlineNoticed) {
            this.offlineNoticed = true;
            this.hooks.onNotice(`Offline stand-in subject: ${event.reason ?? 'no model'}. Answers are canned.`);
          }
        }
      } catch (err) {
        if (!abort.signal.aborted) failed = err instanceof Error ? err.message : 'The subject could not answer.';
      }
      finished = true;
    })();

    const [intensity] = await Promise.all([rating, sleep(readingTime(question))]);
    if (abort.signal.aborted) return;
    this.hooks.stimulate(intensity);

    // Reveal the answer at speaking pace, never ahead of what has arrived.
    await sleep(650);
    let shown = 0;
    while (!abort.signal.aborted && (!finished || shown < answer.length)) {
      if (shown < answer.length) {
        shown = Math.min(answer.length, shown + 2);
        this.hooks.onAnswer(answer.slice(0, shown), false);
      }
      await sleep(28);
    }
    await stream;
    if (abort.signal.aborted) return;

    if (failed !== undefined && !answer) {
      this.hooks.onNotice(failed);
      round.count--;
      this.hooks.onRound(round);
    } else {
      this.hooks.onAnswer(answer, true);
      this.history.push({ question, answer });
    }
    this.setBusy(false);
  }

  private setBusy(busy: boolean): void {
    this.busy = busy;
    this.hooks.onBusy(busy);
  }
}
