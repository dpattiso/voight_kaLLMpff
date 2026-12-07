import { generateSubject, questionBudget, type Nature, type SubjectProfile } from '../sim/model';
import { askSubject, fetchCharacters, fetchDebrief, rateQuestion } from './api';
import { scoreVerdict, type ScoreResult } from './scoring';
import { dealQuestions, type PresetQuestion } from './questions';
import type { Debrief, Exchange, PublicCharacter } from './types';
import { takeSentences } from '../voice/sentences';
import { EXAMINER_VOICE, wait, type Clip, type VoiceEngine } from '../voice/types';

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
  onVerdict(verdict: Verdict): void;
}

export interface Verdict {
  call: Nature;
  truth: SubjectProfile;
  character: PublicCharacter;
  score: ScoreResult;
  debrief: Debrief;
  asked: number;
  budget: number;
  difficulty: number;
}

export interface RoundState {
  character: PublicCharacter;
  questions: PresetQuestion[];
  asked: Set<string>;
  count: number;
  budget: number;
  difficulty: number;
  /** True once a verdict has been given. */
  over: boolean;
}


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

  constructor(private readonly hooks: InterviewHooks, private readonly voice: VoiceEngine) {}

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
    this.voice.stop();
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
      difficulty,
      over: false,
    };
    this.hooks.seat(this.profile, character);
    this.hooks.onRound(this.round);
  }

  askPreset(id: string): Promise<void> {
    const q = this.round?.questions.find((x) => x.id === id);
    if (!q || !this.round || this.round.over || this.busy || this.round.asked.has(id)) return Promise.resolve();
    this.round.asked.add(id);
    return this.ask(q.text, q.intensity);
  }

  /**
   * Ask anything. Without a preset intensity the question is rated by the model.
   * spokenByPlayer: the examiner said it into the microphone, so it is not read out again.
   */
  async ask(text: string, presetIntensity?: number, spokenByPlayer = false): Promise<void> {
    const round = this.round;
    const question = text.trim();
    if (!round || round.over || this.busy || !question) return;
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

    // The stimulus lands when the question has been heard in full.
    const heard = spokenByPlayer
      ? wait(400, abort.signal)
      : this.voice.prepare(question, EXAMINER_VOICE).play(undefined, abort.signal);
    const [intensity] = await Promise.all([rating, heard]);
    if (abort.signal.aborted) return;
    this.hooks.stimulate(intensity);
    await wait(550, abort.signal);

    // Speak the answer sentence by sentence as it arrives, revealing the
    // transcript in step. Later sentences are prepared while earlier ones play.
    const spec = round.character.voice;
    const prepared: Array<{ text: string; clip: Clip }> = [];
    let consumed = 0;
    const feed = () => {
      const { chunks, consumed: used } = takeSentences(answer.slice(consumed), finished);
      for (const text of chunks) prepared.push({ text, clip: this.voice.prepare(text, spec) });
      consumed += used;
    };
    const feeder = setInterval(feed, 60);
    let spoken = '';
    for (let next = 0; !abort.signal.aborted;) {
      feed();
      if (next < prepared.length) {
        const { text, clip } = prepared[next++];
        const before = spoken;
        await clip.play((f) => this.hooks.onAnswer(before + text.slice(0, Math.ceil(f * text.length)), false), abort.signal);
        spoken += text;
      } else if (finished && consumed >= answer.length) {
        break;
      } else {
        await wait(40, abort.signal);
      }
    }
    clearInterval(feeder);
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

  /** Close the case. The call is final; the truth comes back with the score. */
  async callVerdict(call: Nature): Promise<void> {
    const round = this.round;
    if (!round || round.over) return;
    this.abort?.abort();
    this.voice.stop();
    round.over = true;
    this.setBusy(false);
    this.hooks.onRound(round);
    const truth = this.profile;
    const score = scoreVerdict({
      truth: truth.nature, call, difficulty: round.difficulty, asked: round.count, budget: round.budget,
    });
    const debrief = await fetchDebrief(round.character.id, truth.nature).catch((): Debrief => ({
      headline: `${round.character.name} was ${truth.nature === 'human' ? 'human' : 'a replicant'}.`,
      detail: 'The case file could not be retrieved.',
    }));
    this.hooks.onVerdict({
      call, truth, character: round.character, score, debrief,
      asked: round.count, budget: round.budget, difficulty: round.difficulty,
    });
  }

  private setBusy(busy: boolean): void {
    this.busy = busy;
    this.hooks.onBusy(busy);
  }
}
