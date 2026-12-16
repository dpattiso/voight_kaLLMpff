import { generateSubject, questionBudget, type Nature, type SubjectProfile } from '../sim/model';
import { askSubject, fetchCharacters, fetchDebrief, rateQuestion } from './api';
import { scoreVerdict, type ScoreResult } from './scoring';
import { dealQuestions, type PresetQuestion } from './questions';
import type { AskEvent, AskRequest, Debrief, Exchange, PublicCharacter } from './types';
import { cueLabel, takeSegments, type Cue } from './cues';
import { UNAWARE_CHANCE, pickManner, type Manner } from './manner';
import { Patience, type Composure } from './patience';
import { takeSentences } from '../voice/sentences';
import { StateReader, formatState, steady, type SubjectState } from '../sim/state';
import { EXAMINER_VOICE, wait, type Clip, type VoiceEngine } from '../voice/types';

/** What the interview needs from the scene and the screen. */
export interface InterviewHooks {
  /** Put a new subject in the chair. */
  seat(profile: SubjectProfile, character: PublicCharacter, smoker: boolean): void;
  /** Act out a stage cue. Resolves when speech may continue. */
  perform(cue: Cue, signal: AbortSignal): Promise<void>;
  /** The subject draws breath to answer. */
  onAnswerStart(): void;
  /**
   * The provoking phrase has landed: fire the stimulus at the machine. felt: what the subject felt as it
   * did, where whoever is playing them has said in time (state.ts); otherwise the body goes by the question alone.
   */
  stimulate(intensity: number, felt?: SubjectState): void;
  /** The subject has said how they are bearing up (how wound up, how angry): with every answer that says. */
  onState?(state: SubjectState): void;
  onRound(state: RoundState): void;
  onQuestion(text: string): void;
  onAnswer(textSoFar: string, done: boolean): void;
  onBusy(busy: boolean): void;
  onNotice(message: string): void;
  /** The subject has got up and gone. The chair is empty. */
  onWalkout(): void;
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
  /** How they took being questioned, and (for a replicant) whether they knew what they were. */
  manner: Manner;
  unaware: boolean;
  /** They got up and left before the examiner was done. */
  walkedOut: boolean;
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
  /** The subject has a cigarette going this round. */
  smoker: boolean;
  /** How the subject is bearing up: anyone across the table could see it. */
  composure: Composure;
  /** They have got up and gone: no more questions. */
  walkedOut: boolean;
}

/** An answer as it arrives from the model. */
interface Reply {
  /** What is said aloud: the reply, without its state line. */
  answer: string;
  /** What the subject reported of themselves at the head of it, once that has been read. */
  state?: SubjectState;
  finished: boolean;
  failed?: string;
}

/** A reply that was written out beforehand, as it would come from the model: in a few pieces. */
async function* written(reply: string): AsyncGenerator<AskEvent> {
  for (let i = 0; i < reply.length; i += 48) yield { type: 'delta', text: reply.slice(i, i + 48) };
  yield { type: 'done', offline: false };
}

/**
 * How long after the question has been heard the body waits to be told what the subject felt. The reply
 * is asked for as the question starts to be read out, and its first line says, so it is nearly always
 * there already. If it is not there by then, the body answers to the question as it stands.
 */
export const STATE_WAITS = 900;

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
  // Hidden from the examiner until the case is closed.
  private manner: Manner = 'cooperative';
  private unaware = false;
  private patience = new Patience('cooperative', 'calm', 1);
  private offlineNoticed = false;
  /** Which playing of a written-out conversation is going on (see play): another, or none, once this has moved on. */
  private playingNow = 0;
  /** What the subject last reported of themselves (nothing yet, at the start of a case). */
  private state: SubjectState | undefined;

  constructor(
    private readonly hooks: InterviewHooks,
    private readonly voice: VoiceEngine,
  ) {}

  get isBusy(): boolean {
    return this.busy;
  }

  /** How the subject is bearing up just now, as anyone across the table could see. */
  get composure(): Composure {
    return this.round?.composure ?? 'settled';
  }

  /** What the subject last said of their own state, if they have said. Hidden from the examiner: for the developer's panel. */
  get stateNow(): SubjectState | undefined {
    return this.state;
  }

  /** The manner they have taken with the examiner this round. */
  get mannerNow(): Manner {
    return this.manner;
  }

  /** The hidden truth about the current subject. For the verdict and the debug panel. */
  get truth(): SubjectProfile {
    return this.profile;
  }

  async init(): Promise<void> {
    this.characters = await fetchCharacters();
  }

  /**
   * Bring in the next subject and start their case from nothing: a new person,
   * a new file, new questions, a clean transcript. forced: anything about what
   * the subject is that has been fixed in advance (from the developer console);
   * the rest is rolled as usual. False if there is nobody to bring in yet.
   */
  newRound(difficulty: number, forced: Partial<SubjectProfile> = {}): boolean {
    if (!this.characters.length) return false;
    this.playingNow++;
    this.abort?.abort();
    this.voice.stop();
    this.setBusy(false);
    const pool = this.characters.filter((c) => c.id !== this.lastCharacterId);
    const character = pool[Math.floor(Math.random() * pool.length)] ?? this.characters[0];
    this.lastCharacterId = character.id;
    // the character brings their own temperament; difficulty decides the rest
    this.profile = {
      ...generateSubject(difficulty, Math.random, forced.nature),
      temperament: character.temperament,
      ...forced,
    };
    const temperament = this.profile.temperament;
    this.history = [];
    this.offlineNoticed = false;
    this.state = undefined;
    // how they take being questioned comes from temperament and chance, never from what they are
    this.manner = pickManner(temperament, Math.random);
    this.unaware = this.profile.nature === 'replicant' && Math.random() < UNAWARE_CHANCE;
    this.patience = new Patience(this.manner, temperament, difficulty, Math.random);
    const smoker = Math.random() < character.smokeChance;
    this.round = {
      character,
      questions: dealQuestions(Math.random, 10, character.interview),
      asked: new Set(),
      count: 0,
      budget: questionBudget(difficulty),
      difficulty,
      over: false,
      smoker,
      composure: this.patience.composure,
      walkedOut: false,
    };
    this.hooks.seat(this.profile, character, smoker);
    this.hooks.onRound(this.round);
    return true;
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
   * scripted: the reply, written out beforehand (see play): no model is asked, and it wears nobody's patience.
   */
  async ask(text: string, presetIntensity?: number, spokenByPlayer = false, scripted?: string): Promise<void> {
    const round = this.round;
    const question = text.trim();
    if (!round || round.over || this.busy || !question) return;
    if (round.walkedOut) {
      this.hooks.onNotice('The chair is empty. Call it on what you have.');
      return;
    }
    if (round.count >= round.budget) {
      this.hooks.onNotice('Question budget spent. Call it.');
      return;
    }
    this.setBusy(true);
    round.count++;
    this.hooks.onRound(round);
    this.hooks.onQuestion(question);
    const abort = (this.abort = new AbortController());

    const rating =
      presetIntensity !== undefined
        ? Promise.resolve(presetIntensity)
        : rateQuestion(question)
            .then((r) => r.intensity)
            .catch(() => 0.4);

    // Start the subject thinking now; hold the words until the question has been read.
    const { reply, done, stated } = this.hear(
      { ...this.request(round), question, composure: this.patience.composure },
      abort.signal,
      scripted,
    );

    // The stimulus lands when the question has been heard in full.
    // A prepared question is sent whole: the server keeps those as audio, so it comes
    // back at once. One the examiner typed is new, so it is spoken a sentence at a
    // time and the first sentence can start while the rest is being made.
    const pieces = presetIntensity !== undefined ? [question] : takeSentences(question, true).chunks;
    const clips = spokenByPlayer ? [] : pieces.map((piece) => this.voice.prepare(piece, EXAMINER_VOICE));
    const heard = spokenByPlayer
      ? wait(400, abort.signal)
      : (async () => {
          for (const clip of clips) await clip.play(undefined, abort.signal);
        })();
    const [intensity] = await Promise.all([rating, heard]);
    if (abort.signal.aborted) return;
    // What they felt as it landed, if they have said by now (or say within a moment).
    const felt = await Promise.race([stated, wait(STATE_WAITS, abort.signal).then(() => undefined)]);
    if (abort.signal.aborted) return;
    this.hooks.stimulate(intensity, felt);
    this.hooks.onAnswerStart();
    await wait(550, abort.signal);

    const shown = await this.act(round, reply, abort.signal);
    await done;
    if (abort.signal.aborted) return;

    if (reply.failed !== undefined && !reply.answer) {
      this.hooks.onNotice(reply.failed);
      round.count--;
      this.hooks.onRound(round);
    } else {
      this.hooks.onAnswer(shown.trim(), true);
      // (what they reported goes on the record with what they said: the model reads its own last state
      // line back, and carries on from it)
      this.history.push({
        question,
        answer: reply.state ? `${formatState(reply.state)}\n${reply.answer}` : reply.answer,
      });
      // every hard question wears at them; a plain one lets them settle
      // (not in a conversation that was written out beforehand: that goes as it was written)
      if (scripted === undefined) round.composure = this.patience.take(intensity);
      this.hooks.onRound(round);
      if (round.composure === 'gone') await this.walkOut(round, abort.signal);
      if (abort.signal.aborted) return;
    }
    this.setBusy(false);
  }

  /**
   * Play a conversation that was written out beforehand (sim/conversations.ts) to whoever is in the chair:
   * each question read out and shown as the examiner's own are, each reply spoken, shown and acted as one
   * from the model is, its state line moving the body. No model is asked anything. It stops if the case is
   * closed or another subject is brought in, or when stopPlaying is called.
   */
  async play(turns: ReadonlyArray<{ question: string; intensity: number; reply: string }>): Promise<void> {
    const round = this.round;
    if (!round || round.over || this.busy) return;
    const mine = ++this.playingNow;
    for (const turn of turns) {
      if (this.round !== round || round.over || round.walkedOut || this.playingNow !== mine) break;
      await this.ask(turn.question, turn.intensity, false, turn.reply);
      if (this.round !== round || this.playingNow !== mine) break;
      // (a moment between one answer and the next question, as an examiner leaves)
      await wait(1200);
    }
  }

  /** Stop a written-out conversation that is being played: what is being said is finished, and no more is asked. */
  stopPlaying(): void {
    this.playingNow++;
  }

  /** What every request about this subject carries. */
  private request(round: RoundState): Omit<AskRequest, 'question'> {
    return {
      characterId: round.character.id,
      nature: this.profile.nature,
      sophistication: this.profile.sophistication,
      history: this.history,
      smoker: round.smoker,
      manner: this.manner,
      unaware: this.unaware,
    };
  }

  /**
   * Put a request to the model. The reply fills in as it arrives: what is to be said, and (stated) what
   * the subject reported of themselves at the head of it, as soon as that is known, or nothing if the
   * reply had no such line.
   */
  private hear(
    request: AskRequest,
    signal: AbortSignal,
    scripted?: string,
  ): { reply: Reply; done: Promise<void>; stated: Promise<SubjectState | undefined> } {
    const reply: Reply = { answer: '', finished: false };
    const reader = new StateReader();
    let say: (state: SubjectState | undefined) => void = () => {};
    const stated = new Promise<SubjectState | undefined>((resolve) => (say = resolve));
    const settle = () => {
      if (!reader.settled || reply.state) return;
      if (reader.state) {
        // (nerves and anger are held to what a person's could have come to since the last question)
        reply.state = this.state = steady(this.state, reader.state);
        this.hooks.onState?.(reply.state);
      }
      say(reply.state);
    };
    const done = (async () => {
      try {
        for await (const event of scripted === undefined ? askSubject(request, signal) : written(scripted)) {
          if (event.type === 'delta') {
            reply.answer += reader.push(event.text);
            settle();
          } else if (event.type === 'error') reply.failed = event.message;
          else if (event.offline && !this.offlineNoticed) {
            this.offlineNoticed = true;
            this.hooks.onNotice(`Offline stand-in subject: ${event.reason ?? 'no model'}. Answers are canned.`);
          }
        }
      } catch (err) {
        if (!signal.aborted) reply.failed = err instanceof Error ? err.message : 'The subject could not answer.';
      }
      reply.answer += reader.end();
      settle();
      say(reply.state);
      reply.finished = true;
    })();
    return { reply, done, stated };
  }

  /**
   * Perform a reply as it arrives: speech is spoken sentence by sentence with
   * the transcript revealed in step, and stage cues are acted out in between.
   * Later sentences are prepared while earlier ones play. Returns what was shown.
   */
  private async act(round: RoundState, reply: Reply, signal: AbortSignal): Promise<string> {
    const spec = round.character.voice;
    type Item = { kind: 'speech'; text: string; clip: Clip } | { kind: 'cue'; cue: Cue };
    const items: Item[] = [];
    let consumed = 0;
    const feed = () => {
      // until the first words are out, take an opening clause rather than wait for a full sentence
      const { segments, consumed: used } = takeSegments(
        reply.answer.slice(consumed),
        reply.finished,
        !items.some((i) => i.kind === 'speech'),
      );
      for (const seg of segments) {
        if (seg.kind === 'speech')
          items.push({ kind: 'speech', text: seg.text, clip: this.voice.prepare(seg.text, spec) });
        // cues the subject cannot perform are dropped; without a cigarette a drag is just a pause
        else if (seg.cue) items.push({ kind: 'cue', cue: seg.cue === 'drag' && !round.smoker ? 'pause' : seg.cue });
      }
      consumed += used;
    };
    const feeder = setInterval(feed, 60);
    let shown = '';
    for (let next = 0; !signal.aborted;) {
      feed();
      if (next < items.length) {
        const item = items[next++];
        const before = shown;
        if (item.kind === 'speech') {
          const { text, clip } = item;
          await clip.play(
            (f) => this.hooks.onAnswer(before + text.slice(0, Math.ceil(f * text.length)), false),
            signal,
          );
          shown += text;
        } else {
          shown += `${shown && !shown.endsWith(' ') ? ' ' : ''}${cueLabel(item.cue)} `;
          this.hooks.onAnswer(shown, false);
          await this.hooks.perform(item.cue, signal);
        }
      } else if (reply.finished && consumed >= reply.answer.length) {
        break;
      } else {
        await wait(40, signal);
      }
    }
    clearInterval(feeder);
    return shown;
  }

  /**
   * The subject has had enough. They say so, get up and go; the interview is
   * over, and the examiner has to call it on what there is.
   */
  private async walkOut(round: RoundState, signal: AbortSignal): Promise<void> {
    await wait(700, signal);
    if (signal.aborted) return;
    const { reply, done } = this.hear({ ...this.request(round), question: '', leaving: true }, signal);
    const shown = await this.act(round, reply, signal);
    await done;
    if (signal.aborted) return;
    // whatever was or was not said, they go
    if (!/\(starts to get up\)\s*$/.test(shown)) await this.hooks.perform('stand', signal);
    if (signal.aborted) return;
    if (shown.trim()) this.hooks.onAnswer(shown.trim(), true);
    round.walkedOut = true;
    this.hooks.onWalkout();
    this.hooks.onRound(round);
    this.hooks.onNotice('The subject has walked out. Call it on what you have.');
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
      truth: truth.nature,
      call,
      difficulty: round.difficulty,
      asked: round.count,
      budget: round.budget,
      walkedOut: round.walkedOut,
    });
    const debrief = await fetchDebrief(round.character.id, truth.nature).catch((): Debrief => ({
      headline: `${round.character.name} was ${truth.nature === 'human' ? 'human' : 'a replicant'}.`,
      detail: 'The case file could not be retrieved.',
    }));
    this.hooks.onVerdict({
      call,
      truth,
      character: round.character,
      score,
      debrief,
      asked: round.count,
      budget: round.budget,
      difficulty: round.difficulty,
      manner: this.manner,
      unaware: this.unaware,
      walkedOut: round.walkedOut,
    });
  }

  private setBusy(busy: boolean): void {
    this.busy = busy;
    this.hooks.onBusy(busy);
  }
}
