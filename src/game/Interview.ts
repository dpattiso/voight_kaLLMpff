import type { Noticed } from './outside';
import { generateSubject, questionBudget, type Nature, type SubjectProfile } from '../sim/model';
import { askSubject, fetchCharacters, fetchDebrief, rateQuestion } from './api';
import { mightFree, saysFreeToGo } from './release';
import { scoreVerdict, type ScoreResult } from './scoring';
import { dealQuestions, type PresetQuestion } from './questions';
import {
  carriesCigarettes,
  type AskEvent,
  type AskRequest,
  type Debrief,
  type Exchange,
  type PublicCharacter,
  type Rating,
} from './types';
import { cueLabel, takeSegments, type Cue } from './cues';
import { DAWNS, DOUBT, REMARKS, doubtStage, pickManner, unawareChance, worksOnExaminer, type Manner } from './manner';
import type { OutsideKind } from './outside';
import { Patience, type Composure } from './patience';
import {
  DRAWN_SECONDS,
  ORDER_TO_SIT,
  limitFor,
  open,
  rises,
  runsOut,
  settles,
  type Act,
  type Limit,
  type Stance,
} from './escalation';
import { takeSentences } from '../voice/sentences';
import type { ConversationTurn } from '../sim/conversations';
import { recordingFile, type Recording } from '../sim/recorder';
import { StateReader, formatState, steady, type Smoke, type SubjectState } from '../sim/state';
import { EXAMINER_VOICE, wait, type Clip, type VoiceEngine, type VoiceSpec } from '../voice/types';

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
  /** The subject has said how they are bearing up (how wound up, how angry, how much at the cigarette): with every answer that says. */
  onState?(state: SubjectState): void;
  /** One who has cigarettes does this with one, before they answer. Resolves when speech may begin. */
  smoke?(what: Smoke, signal: AbortSignal): Promise<void>;
  /** The subject's voice, as it is just now: what their state has done to how they sound. */
  voiced?(spec: VoiceSpec): VoiceSpec;
  /** What has gone on round the interview since they were brought in, for whoever plays them to be told (outside.ts). */
  noticed?(): Noticed[];
  /**
   * Something is going on round the interview, or was a moment ago, that they have not been told of and
   * might pass a remark on unasked: what kind of thing. It is offered once (outside.ts: Witness.offer).
   */
  overheard?(): OutsideKind | undefined;
  onRound(state: RoundState): void;
  onQuestion(text: string): void;
  onAnswer(textSoFar: string, done: boolean): void;
  onBusy(busy: boolean): void;
  onNotice(message: string): void;
  /** The subject has got up and gone. The chair is empty. */
  onWalkout(): void;
  /**
   * How things stand across the table has changed (escalation.ts): they have got to their feet, or sat
   * down again; a hand has gone inside the coat, or come back out; a weapon is out. Resolves when it has
   * been done, and what they say next may be said.
   */
  onStance?(stance: Stance, was: Stance, signal: AbortSignal): Promise<void> | void;
  /** The weapon has been used. There is no verdict, and nothing after. */
  onShot?(end: Shot): void;
  onVerdict(verdict: Verdict): void;
}

/** How an interview ends when the examiner is shot: what there is to be told about who did it. */
export interface Shot {
  truth: SubjectProfile;
  character: PublicCharacter;
  debrief: Debrief;
  asked: number;
  difficulty: number;
  manner: Manner;
  unaware: boolean;
  /** It knew what it was, and worked on the examiner as one of its own (manner.ts). */
  familiar: boolean;
  /** It did not know what it was, and came to see it: how far, 0 .. 4 (manner.ts: DOUBT). */
  doubt: number;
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
  /** It knew what it was, and worked on the examiner as one of its own (manner.ts). */
  familiar: boolean;
  /** It did not know what it was, and came to see it: how far, 0 .. 4 (manner.ts: DOUBT). */
  doubt: number;
  /** They got up and left before the examiner was done. */
  walkedOut: boolean;
  /** They brought out a weapon before it was over. */
  drew: boolean;
  /** No verdict was given: the examiner told them they were free to go, and they went (release.ts). */
  released: boolean;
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
  /** The subject came in with a cigarette going this round. */
  smoker: boolean;
  /** They have cigarettes on them: that one, or a packet in a pocket they may yet take out. */
  carries: boolean;
  /** How the subject is bearing up: anyone across the table could see it. */
  composure: Composure;
  /** They have got up and gone: no more questions. */
  walkedOut: boolean;
  /** How things stand across the table (escalation.ts). */
  stance: Stance;
  /** The examiner was shot: the case is over, and so is the rest. */
  shot: boolean;
}

/** A reply written out beforehand, and how it leaves them (see Interview.play). */
export interface Written {
  reply: string;
  /** How they are bearing up once it has been said (left out: as they were). */
  composure?: Composure;
  /** What is said if this is one question too many, as they do what they then do (left out: nothing). */
  ending?: string;
}

/**
 * A turn of a conversation that was written out beforehand: a question, or something done in place of one.
 * Two of the things done in place of one have nothing said to them, and so no reply: to sit there and do
 * nothing for a while (hold, in seconds), and to give the verdict (call).
 */
export interface WrittenTurn extends Written {
  question: string;
  intensity: number;
  act?: Act;
  hold?: number;
  call?: Nature;
  /** The question is no question: it is the examiner telling them they are free to go (release.ts). */
  frees?: boolean;
}

/** How a case stands, or stood at the end of it: still going, the chair empty, a verdict given, the examiner shot. */
export type Ending = 'goes on' | 'walked out' | 'verdict' | 'shot';

/** How a change in how things stand reads in the transcript. A hand under the table is not in it: that has to be seen. */
const stanceLabel = (to: Stance, was: Stance): string =>
  to === 'standing'
    ? '(gets up)'
    : to === 'drawn'
      ? '(brings out a weapon)'
      : to === 'seated' && was === 'standing'
        ? '(sits down)'
        : '';

/** What the examiner is put down as having done, when it was not a question. */
const ACT_READS: Record<Act, string> = {
  wait: '(You say nothing, and wait.)',
  sit: ORDER_TO_SIT,
  release: '(You take your hands off the machine, and tell them they can go.)',
};

/** And as it goes on the record that whoever plays them is shown: it is them it is said to. */
const ACT_RECORDED: Record<Act, string> = {
  wait: '(The examiner said nothing, and waited.)',
  sit: ORDER_TO_SIT,
  release: '(The examiner let you go.)',
};

/** Whose patience an order wears, as a hard question does: the ones who came in spoiling for it. */
const BRISTLES_AT_ORDERS: Manner[] = ['combative'];
/** What being ordered about costs them, as a question of this strength would. */
const AN_ORDER = 0.6;
/** How long nobody has to have said anything before a subject will speak of their own accord, in milliseconds. */
export const QUIET_FOR = 5000;
/** Remarks on what is going on round them: no more than this many in an interview, and at least this long between any two (ms). */
export const ASIDES = { most: 3, apart: 40_000 };
/**
 * One with somewhere to be (types.ts: deadline). from: how many minutes before it the time begins to tell
 * on them. marks: with so many minutes left, each once, they say so unasked. nags: and once it is gone,
 * again this often (ms). gives: how long past it they will sit waiting on the examiner before they simply go (ms).
 */
export const HURRY = { from: 5, marks: [5, 3, 2, 1, 0], nags: 35_000, gives: 75_000 };
/** What the record has, for whoever plays them, where they spoke without being asked anything. */
const UNASKED = '(Nothing was asked. You spoke of your own accord.)';

/** How long the examiner's silence is let run before anybody fills it, in milliseconds. */
export const SILENCE_RUNS = 2600;

/** What came of acting a reply out: what was shown of it, and what they did about being asked. */
interface Acted {
  shown: string;
  /** They took it further of their own accord, before the words: got up, went for something, brought it out. */
  rose: boolean;
  /** They said they were going: once the words are out, they go. */
  going: boolean;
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

/** How what a smoker does with the cigarette reads in the transcript. */
const SMOKES_AS: Record<Smoke, string> = {
  no: '',
  drag: '(takes a drag)',
  long: '(takes a long drag)',
  quick: '(pulls hard at the cigarette)',
  lens: '(blows smoke at the machine)',
  stub: '(puts out the cigarette)',
  light: '(lights a cigarette)',
};

/** A reply that was written out beforehand, as it would come from the model: in a few pieces. */
async function* writtenOut(reply: string): AsyncGenerator<AskEvent> {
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
  private familiar = false;
  /** One that does not know what it is, and will come to: and how far it has come, 0 .. 1 (manner.ts: DOUBT). */
  private dawning = false;
  private doubt = 0;
  private patience = new Patience('cooperative', 'calm', 1);
  private offlineNoticed = false;
  /** Which playing of a written-out conversation is going on (see play): another, or none, once this has moved on. */
  private playingNow = 0;
  /** What the subject last reported of themselves (nothing yet, at the start of a case). */
  private state: SubjectState | undefined;
  /** The furthest whoever is in the chair will go, this time. Hidden from the examiner. */
  private limit: Limit = 'leave';
  /** They have had a weapon out at some point in this case. */
  private drew = false;
  /** Running while a weapon is on the examiner: when it runs out, it is used. */
  private drawnTimer: ReturnType<typeof setTimeout> | undefined;

  /** When the questions began, and when anybody last finished saying anything: by the clock. */
  private began = 0;
  private lastSpoke = 0;
  /** Remarks of their own on what is going on round them, so far; and when they last spoke unasked of anything. */
  private asides = 0;
  private lastAside = -Infinity;
  /** Which of the marks of their time running out they have spoken at already (HURRY.marks). */
  private marked = new Set<number>();
  /** Something they are about to say unasked, still being thought of: a question put meanwhile comes first. */
  private musing: AbortController | undefined;
  /** A conversation written out beforehand is being played: nothing is said that was not written. */
  private scripted = false;
  /** The questions put in this case and the replies as they came, state line and all: to be kept (takenDown). */
  private taken: ConversationTurn[] = [];

  /** clock: the time, in milliseconds, from anywhere. Tests pass their own. */
  constructor(
    private readonly hooks: InterviewHooks,
    private readonly voice: VoiceEngine,
    private readonly clock: () => number = () => Date.now(),
  ) {}

  /** Seconds since the questions began. */
  get elapsed(): number {
    return Math.max(0, Math.round((this.clock() - this.began) / 1000));
  }

  /** Seconds they have left, if they have somewhere to be (less than nothing: they should have gone). */
  get timeLeft(): number | undefined {
    const deadline = this.round?.character.deadline;
    return deadline ? deadline.minutes * 60 - this.elapsed : undefined;
  }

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

  /** Whether whoever is in the chair finds the examiner familiar (manner.ts). Hidden from the examiner: for the developer's panel. */
  get familiarNow(): boolean {
    return this.familiar;
  }

  /** Whether whoever is in the chair is a replicant that does not know it. Hidden from the examiner: for the developer's trace. */
  get unawareNow(): boolean {
    return this.unaware;
  }

  /** How far one that did not know what it was has come to seeing it: 0 (not at all, or it is not one that will) .. 4 (it knows). */
  get doubtNow(): number {
    return this.dawning ? doubtStage(this.doubt) : 0;
  }

  /** How things stand across the table just now. */
  get stance(): Stance {
    return this.round?.stance ?? 'seated';
  }

  /** How the case stands: still going, the chair empty and no verdict yet, a verdict given, or the examiner shot. */
  get ending(): Ending {
    const round = this.round;
    if (!round) return 'goes on';
    return round.shot ? 'shot' : round.over ? 'verdict' : round.walkedOut ? 'walked out' : 'goes on';
  }

  /** How far whoever is in the chair will go, this time. Hidden from the examiner: for the developer's panel. */
  get limitNow(): Limit {
    return this.limit;
  }

  async init(): Promise<void> {
    this.characters = await fetchCharacters();
  }

  /**
   * Bring in the next subject and start their case from nothing: a new person,
   * a new file, new questions, a clean transcript. forced: anything about what
   * the subject is that has been fixed in advance (from the developer console);
   * the rest is rolled as usual. smokes: whether they come in smoking, where that is fixed too (and then
   * one who does not has no cigarettes on them either). limit: how far they will go if they are pressed too
   * far, where that is fixed as well. who: which of them it is to be, by the name on their file, where that
   * is fixed (and they are on the list). False if there is nobody to bring in yet.
   */
  newRound(
    difficulty: number,
    forced: Partial<SubjectProfile> = {},
    smokes?: boolean,
    limit?: Limit,
    who?: string,
  ): boolean {
    if (!this.characters.length) return false;
    this.playingNow++;
    this.abort?.abort();
    this.disarm();
    this.voice.stop();
    this.setBusy(false);
    const pool = this.characters.filter((c) => c.id !== this.lastCharacterId);
    const character =
      this.characters.find((c) => c.id === who) ?? pool[Math.floor(Math.random() * pool.length)] ?? this.characters[0];
    this.lastCharacterId = character.id;
    // the character brings their own temperament; difficulty decides the rest
    this.profile = {
      ...generateSubject(difficulty, Math.random, forced.nature),
      temperament: character.temperament,
      ...forced,
    };
    const temperament = this.profile.temperament;
    this.history = [];
    this.taken = [];
    this.offlineNoticed = false;
    this.state = undefined;
    // how they take being questioned comes from temperament and chance, never from what they are
    this.manner = pickManner(temperament, Math.random);
    const made = this.profile.nature === 'replicant';
    // (the harder the level, the more of them do not know what they are; and some of those come to see it)
    this.unaware = made && Math.random() < unawareChance(difficulty);
    this.dawning = this.unaware && Math.random() < DAWNS;
    this.doubt = 0;
    // (one that does know may work on the examiner as one of its own: the crude ones mostly, the best seldom)
    this.familiar = made && !this.unaware && Math.random() < worksOnExaminer(this.profile.sophistication);
    this.began = this.lastSpoke = this.clock();
    this.asides = 0;
    this.lastAside = -Infinity;
    this.marked.clear();
    this.musing?.abort();
    this.musing = undefined;
    this.patience = new Patience(this.manner, temperament, difficulty, Math.random);
    // how far they will go comes from their background (and, a little, from having something to lose)
    this.limit = limit ?? limitFor(character.violence, { ...this.profile, unaware: this.unaware }, Math.random);
    this.drew = false;
    const smoker = smokes ?? Math.random() < character.smokeChance;
    this.round = {
      character,
      questions: dealQuestions(Math.random, 10, character.interview),
      asked: new Set(),
      count: 0,
      budget: questionBudget(difficulty),
      difficulty,
      over: false,
      smoker,
      carries: smokes ?? carriesCigarettes(character.smokeChance, smoker),
      composure: this.patience.composure,
      walkedOut: false,
      stance: 'seated',
      shot: false,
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
   * scripted: the reply, written out beforehand (see play): no model is asked, and it wears nobody's patience
   * (they are left as the writing says they are).
   */
  async ask(
    text: string,
    presetIntensity?: number,
    spokenByPlayer = false,
    scripted?: string | Written,
  ): Promise<void> {
    const round = this.round;
    const question = text.trim();
    const script = typeof scripted === 'string' ? { reply: scripted } : scripted;
    if (!round || round.over || this.busy || !question) return;
    if (round.walkedOut) {
      this.hooks.onNotice('The chair is empty. Call it on what you have.');
      return;
    }
    // Anything the examiner says may be them letting the subject go (release.ts): and that can be said
    // at any time, with the questions spent or a weapon on the table. What could be one is put to the
    // rater before anything else is done with it.
    let rated: Promise<number> | undefined;
    if (!script && presetIntensity === undefined && mightFree(question)) {
      this.musing?.abort();
      this.setBusy(true);
      const rating = await rateQuestion(question).catch((): Rating => ({
        intensity: 0.2,
        category: 'moral',
        source: 'heuristic',
        release: saysFreeToGo(question),
      }));
      this.setBusy(false);
      if (this.round !== round || round.over || round.walkedOut) return;
      if (rating.release) return this.free(question, spokenByPlayer);
      rated = Promise.resolve(rating.intensity);
    }
    if (round.stance === 'drawn') {
      this.hooks.onNotice('They have a weapon on you. Call it, or back off.');
      return;
    }
    if (round.count >= round.budget) {
      this.hooks.onNotice('Question budget spent. Call it.');
      return;
    }
    // (whatever they were about to say unasked, a question comes first)
    this.musing?.abort();
    if (!script) this.hurried(round);
    this.setBusy(true);
    round.count++;
    this.hooks.onRound(round);
    this.hooks.onQuestion(question);
    const abort = (this.abort = new AbortController());

    const rating =
      presetIntensity !== undefined
        ? Promise.resolve(presetIntensity)
        : (rated ??
          rateQuestion(question)
            .then((r) => r.intensity)
            .catch(() => 0.4));

    // Start the subject thinking now; hold the words until the question has been read.
    const put = round.composure;
    const { reply, done, stated } = this.hear(
      { ...this.request(round), question, composure: put, outside: this.hooks.noticed?.() },
      abort.signal,
      script?.reply,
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

    const acted = await this.act(round, reply, abort.signal, put);
    await done;
    if (abort.signal.aborted) return;

    if (reply.failed !== undefined && !reply.answer) {
      this.hooks.onNotice(reply.failed);
      round.count--;
      this.hooks.onRound(round);
    } else {
      // every hard question wears at them; a plain one lets them settle
      // (not in a conversation that was written out beforehand: that goes as it was written)
      await this.borne(round, question, reply, acted, abort.signal, script, () => this.patience.take(intensity));
      this.taken.push({
        question,
        intensity,
        reply: reply.state ? `${formatState(reply.state)}\n${reply.answer.trim()}` : reply.answer.trim(),
        composure: round.composure,
      });
      // (and each hard question brings one that is coming to see what it is a little nearer to seeing it)
      if (this.dawning && !script)
        this.doubt = Math.min(1, this.doubt + Math.max(0, intensity - DOUBT.from) * DOUBT.gains);
      if (abort.signal.aborted) return;
    }
    this.setBusy(false);
  }

  /**
   * The examiner tells them they are free to go (release.ts), in whatever words: and whoever they
   * are, they get up and go. It is not a question and is not counted as one. Nothing more is asked
   * and no verdict is given: the case is closed as a release, which is to have let a person go, or a
   * replicant.
   * said: the examiner's words. scripted: what the subject says on the way, written out beforehand.
   */
  async free(said: string, spokenByPlayer = false, scripted?: Written): Promise<void> {
    const round = this.round;
    if (!round || round.over || round.walkedOut || this.busy) return;
    this.disarm();
    this.musing?.abort();
    this.setBusy(true);
    const abort = (this.abort = new AbortController());
    this.hooks.onQuestion(said);
    // (it is said aloud, like anything else the examiner says)
    if (spokenByPlayer) await wait(400, abort.signal);
    else
      for (const piece of takeSentences(said, true).chunks)
        await this.voice.prepare(piece, EXAMINER_VOICE).play(undefined, abort.signal);
    if (abort.signal.aborted) return;
    await this.walkOut(round, abort.signal, { released: true, final: true, line: scripted?.reply });
    if (abort.signal.aborted) return;
    // (a moment with the chair empty, before the file is closed)
    await wait(1500, abort.signal);
    if (abort.signal.aborted) return;
    await this.callVerdict('human', true);
  }

  /**
   * The examiner does something other than ask (escalation.ts): says nothing, and lets the silence
   * sit; orders one who is on their feet to sit down; or gives it up, takes their hands off the
   * machine and lets them go. None of them is a question, and none is counted as one. What comes of
   * it is the subject's to say: a silence may be filled or not, an order obeyed or not.
   * scripted: what they say to it, written out beforehand (see play).
   */
  async do(act: Act, scripted?: Written): Promise<void> {
    const round = this.round;
    if (!round || round.over || this.busy) return;
    if (!open(act, round.stance)) {
      this.hooks.onNotice(
        act === 'sit'
          ? 'They are in the chair already.'
          : act === 'wait'
            ? 'There is no time for that.'
            : 'There is nothing to back off from.',
      );
      return;
    }
    this.disarm();
    this.musing?.abort();
    this.setBusy(true);
    const abort = (this.abort = new AbortController());
    this.hooks.onQuestion(ACT_READS[act]);
    if (act === 'release') {
      // (whoever they were, they are let go: and they go)
      await this.walkOut(round, abort.signal, { released: true, line: scripted?.reply });
      if (!abort.signal.aborted) this.setBusy(false);
      return;
    }
    const put = round.composure;
    const { reply, done } = this.hear(
      { ...this.request(round), question: '', act, composure: put, outside: this.hooks.noticed?.() },
      abort.signal,
      scripted?.reply,
    );
    // an order is given aloud; a silence is simply left
    if (act === 'sit') await this.voice.prepare(ACT_READS.sit, EXAMINER_VOICE).play(undefined, abort.signal);
    else await wait(SILENCE_RUNS, abort.signal);
    if (abort.signal.aborted) return;
    const acted = await this.act(round, reply, abort.signal, put);
    await done;
    if (abort.signal.aborted) return;
    if (reply.failed !== undefined && !reply.answer) this.hooks.onNotice(reply.failed);
    else {
      // being let alone gives a little back; being ordered about costs the ones who were spoiling for it
      const wears = () =>
        act === 'wait'
          ? this.patience.leave()
          : BRISTLES_AT_ORDERS.includes(this.manner)
            ? this.patience.take(AN_ORDER)
            : this.patience.composure;
      await this.borne(round, ACT_RECORDED[act], reply, acted, abort.signal, scripted, wears);
      if (abort.signal.aborted) return;
    }
    this.setBusy(false);
  }

  /**
   * A reply has been given and heard. It goes on the record; what was put to them is counted against
   * their patience (wears); and what they then do about it, if anything, is done (escalation.ts).
   */
  private async borne(
    round: RoundState,
    question: string,
    reply: Reply,
    acted: Acted,
    signal: AbortSignal,
    script: Written | undefined,
    wears: () => Composure,
  ): Promise<void> {
    // (one who was left a silence and did not fill it is put down as having said nothing)
    this.hooks.onAnswer(acted.shown.trim() || (reply.answer.trim() ? '' : '(says nothing)'), true);
    // (what they reported goes on the record with what they said: the model reads its own last state
    // line back, and carries on from it)
    this.history.push({
      question,
      answer: reply.state ? `${formatState(reply.state)}\n${reply.answer}` : reply.answer,
    });
    round.composure = script ? (script.composure ?? round.composure) : wears();
    this.hooks.onRound(round);
    if (acted.going) {
      // they said they were going, and they go
      await this.walkOut(round, signal, { said: true });
    } else if (round.composure === 'gone') {
      // One question too many. If they have just done something about it of their own accord, that was
      // it, and they are left hanging by a thread; otherwise they do the next thing somebody like them does.
      if (acted.rose) round.composure = script ? 'on edge' : this.patience.brace();
      else await this.runOut(round, signal, script ? (script.ending ?? '') : undefined);
    } else {
      const to = settles(round.stance, reply.state?.intent ?? 'stay');
      if (to !== round.stance) {
        const label = stanceLabel(to, round.stance);
        if (label) this.hooks.onAnswer(label, true);
        await this.move(round, to, signal);
      }
    }
    if (signal.aborted) return;
    this.hooks.onRound(round);
    if (round.stance === 'drawn') this.arm(round);
  }

  /** How things stand across the table changes, and is seen to. */
  private async move(round: RoundState, to: Stance, signal: AbortSignal): Promise<void> {
    const was = round.stance;
    if (to === was) return;
    round.stance = to;
    if (to === 'drawn') this.drew = true;
    this.hooks.onRound(round);
    await this.hooks.onStance?.(to, was, signal);
  }

  /**
   * One question too many, and they had not already done something about it: they do the next thing
   * (escalation.ts). One who goes, goes as before. One who gets up, or brings out what they have, says
   * something as they do, and is then still there, by a thread.
   * line: what they say, where that was written out beforehand (and then no model is asked).
   */
  private async runOut(round: RoundState, signal: AbortSignal, line?: string): Promise<void> {
    const to = runsOut(round.stance, this.limit);
    if (to === round.stance) return;
    if (to === 'gone') return this.walkOut(round, signal, { line });
    await wait(700, signal);
    if (signal.aborted) return;
    const { reply, done } = this.hear(
      { ...this.request(round), question: '', ending: to === 'drawn' ? 'draw' : 'threaten' },
      signal,
      line,
    );
    const label = stanceLabel(to, round.stance);
    if (label) this.hooks.onAnswer(`${label} `, false);
    await this.move(round, to, signal);
    if (signal.aborted) return;
    const acted = await this.act(round, reply, signal);
    await done;
    if (signal.aborted) return;
    this.hooks.onAnswer(`${label} ${acted.shown}`.trim(), true);
    this.history.push({
      question:
        to === 'drawn' ? '(No question. You brought out what you had.)' : '(No question. You got to your feet.)',
      answer: reply.state ? `${formatState(reply.state)}\n${reply.answer}` : reply.answer,
    });
    round.composure = line === undefined ? this.patience.brace() : 'on edge';
  }

  /** A weapon is on the examiner. They have a few seconds to call it or to back off; then it is used. */
  private arm(round: RoundState): void {
    if (this.drawnTimer !== undefined) return;
    this.hooks.onNotice('They have a weapon on you. Call it now, or back off.');
    this.drawnTimer = setTimeout(() => void this.shoot(round), DRAWN_SECONDS * 1000);
  }

  private disarm(): void {
    if (this.drawnTimer !== undefined) clearTimeout(this.drawnTimer);
    this.drawnTimer = undefined;
  }

  /** The examiner sat there too long with a weapon on them. That is the end of it. */
  private async shoot(round: RoundState): Promise<void> {
    this.drawnTimer = undefined;
    if (this.round !== round || round.over || round.stance !== 'drawn') return;
    this.playingNow++;
    this.abort?.abort();
    this.voice.stop();
    const abort = (this.abort = new AbortController());
    round.over = true;
    round.shot = true;
    await this.move(round, 'fired', abort.signal);
    this.setBusy(false);
    const truth = this.profile;
    const debrief = await fetchDebrief(round.character.id, truth.nature).catch((): Debrief => ({
      headline: `${round.character.name} was ${truth.nature === 'human' ? 'human' : 'a replicant'}.`,
      detail: 'The case file could not be retrieved.',
    }));
    this.hooks.onShot?.({
      truth,
      character: round.character,
      debrief,
      asked: round.count,
      difficulty: round.difficulty,
      manner: this.manner,
      unaware: this.unaware,
      familiar: this.familiar,
      doubt: this.doubtNow,
    });
  }

  /**
   * Play a conversation that was written out beforehand (sim/conversations.ts) to whoever is in the chair:
   * each question read out and shown as the examiner's own are, each reply spoken, shown and acted as one
   * from the model is, its state line moving the body. No model is asked anything. It stops if the case is
   * closed or another subject is brought in, or when stopPlaying is called.
   * each: told of every turn as it is about to be played, and again once it is over (for whoever is watching).
   */
  async play<T extends WrittenTurn>(
    turns: ReadonlyArray<T>,
    each?: { before?(turn: T, index: number): void; after?(turn: T, index: number): void },
  ): Promise<void> {
    const round = this.round;
    if (!round || round.over || this.busy) return;
    const mine = ++this.playingNow;
    this.scripted = true;
    try {
      await this.playTurns(round, mine, turns, each);
    } finally {
      if (this.playingNow === mine) this.scripted = false;
    }
  }

  private async playTurns<T extends WrittenTurn>(
    round: RoundState,
    mine: number,
    turns: ReadonlyArray<T>,
    each?: { before?(turn: T, index: number): void; after?(turn: T, index: number): void },
  ): Promise<void> {
    for (const [index, turn] of turns.entries()) {
      if (this.round !== round || round.over || this.playingNow !== mine) break;
      // (to an empty chair there is nothing to be said, and with a weapon on the examiner nothing more to be
      // asked: the one can only be called, and the other called, backed off from, or left to run out)
      const quiet = turn.call !== undefined || turn.hold !== undefined;
      if (round.walkedOut && !quiet) break;
      if (round.stance === 'drawn' && !quiet && turn.act !== 'release') break;
      each?.before?.(turn, index);
      if (turn.call !== undefined) await this.callVerdict(turn.call);
      else if (turn.hold !== undefined) await wait(turn.hold * 1000);
      else if (turn.frees) await this.free(turn.question, false, turn);
      else if (turn.act) await this.do(turn.act, turn);
      else await this.ask(turn.question, turn.intensity, false, turn);
      if (this.round !== round || this.playingNow !== mine) break;
      each?.after?.(turn, index);
      // (a moment between one answer and the next question, as an examiner leaves)
      await wait(1200);
    }
  }

  /**
   * This case as far as it has gone, in the form the scripted examiner keeps its own (sim/recorder.ts):
   * so that an interview worth keeping can be saved, and played again or put through the body with no
   * model asked. Only the questions are in it: what the examiner did in place of asking is left out.
   * Nothing, if nothing has been asked yet.
   */
  takenDown(model = 'a live interview'): (Recording & { file: string }) | undefined {
    const round = this.round;
    if (!round || !this.taken.length) return undefined;
    const recording: Recording = {
      name: `level ${round.difficulty}: ${round.character.id}, ${this.profile.nature === 'human' ? 'a person' : 'a replicant'} (taken down)`,
      who: round.character.id,
      difficulty: round.difficulty,
      subject: { ...this.profile },
      manner: this.manner,
      unaware: this.unaware,
      dawning: this.dawning,
      familiar: this.familiar,
      smokes: round.smoker,
      limit: this.limit,
      walkedOut: round.walkedOut,
      model,
      taken: new Date().toISOString().slice(0, 10),
      turns: this.taken.map((t) => ({ ...t })),
    };
    return { ...recording, file: recordingFile(recording) };
  }

  /** Stop a written-out conversation that is being played: what is being said is finished, and no more is asked. */
  stopPlaying(): void {
    this.playingNow++;
    this.scripted = false;
  }

  // ---------- the time, and what a subject says without being asked ----------

  /**
   * One with somewhere to be is no easier in their mind than the time they have left allows: from five
   * minutes before it, their patience is held down to what is left of it, whatever they have been asked.
   */
  private hurried(round: RoundState): void {
    const left = this.timeLeft;
    if (left === undefined || left >= HURRY.from * 60) return;
    const composure = this.patience.hurry((0.6 * Math.max(0, left)) / (HURRY.from * 60));
    if (composure === round.composure || composure === 'gone') return;
    round.composure = composure;
    this.hooks.onRound(round);
  }

  /**
   * Call this every second or so. In a quiet moment (nobody has said anything for a while, and the
   * examiner is not at the microphone) the subject may speak without being asked: a remark on something
   * going on round them, if they are the sort, and not often; or, if they have somewhere to be, that the
   * time is going, more and more as it does. One who is kept past their time and still not spoken to
   * gets up and goes. Typing does not stop any of it: the examiner can go on writing while they speak.
   * mic: the examiner is speaking into the microphone.
   */
  tick(mic = false): void {
    const round = this.round;
    if (!round || round.over || round.walkedOut || this.busy || this.scripted || this.musing) return;
    this.hurried(round);
    const now = this.clock();
    if (mic || now - this.lastSpoke < QUIET_FOR) return;
    if (round.stance !== 'seated' && round.stance !== 'refusing') return;
    const left = this.timeLeft;
    if (left !== undefined) {
      if (left * 1000 < -HURRY.gives) return void this.outOfTime(round);
      const passed = HURRY.marks.filter((m) => left <= m * 60 && !this.marked.has(m));
      if (passed.length) {
        for (const m of passed) this.marked.add(m);
        return void this.remark(round, 'time');
      }
      if (left <= 0 && now - this.lastAside >= HURRY.nags) return void this.remark(round, 'time');
    }
    if (this.asides >= ASIDES.most || now - this.lastAside < ASIDES.apart) return;
    // (what is going on is offered them once: whether they speak of it is their manner, and chance)
    if (this.hooks.overheard?.() && Math.random() < REMARKS[this.manner]) {
      this.asides++;
      void this.remark(round, 'around');
    }
  }

  /**
   * They say something without having been asked. It is thought of first and said after: until there
   * are words the examiner is not kept waiting, and a question put in the meantime is answered instead.
   * One who, asked what they would say, would say nothing, says nothing.
   */
  private async remark(round: RoundState, why: 'around' | 'time'): Promise<void> {
    this.lastAside = this.clock();
    const musing = (this.musing = new AbortController());
    const { reply, done } = this.hear(
      { ...this.request(round), question: '', aside: why, composure: round.composure, outside: this.hooks.noticed?.() },
      musing.signal,
    );
    await done;
    if (this.musing === musing) this.musing = undefined;
    const words = reply.answer.replace(/\[[^\]]*\]/g, '').trim();
    if (musing.signal.aborted || this.round !== round || round.over || this.busy || !words) return;
    this.setBusy(true);
    const abort = (this.abort = new AbortController());
    const acted = await this.act(round, reply, abort.signal);
    if (abort.signal.aborted) return;
    this.hooks.onAnswer(acted.shown.trim(), true);
    this.history.push({
      question: UNASKED,
      answer: reply.state ? `${formatState(reply.state)}\n${reply.answer}` : reply.answer,
    });
    this.setBusy(false);
  }

  /** They have waited past their time, and nobody has spoken to them. They go. */
  private async outOfTime(round: RoundState): Promise<void> {
    this.setBusy(true);
    const abort = (this.abort = new AbortController());
    await this.walkOut(round, abort.signal);
    if (!abort.signal.aborted) this.setBusy(false);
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
      familiar: this.familiar,
      ...(this.dawning ? { doubt: doubtStage(this.doubt) } : {}),
      elapsed: this.elapsed,
      limit: this.limit,
      stance: round.stance,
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
        for await (const event of scripted === undefined ? askSubject(request, signal) : writtenOut(scripted)) {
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
   * put: how they were bearing up as this was put to them. Where it is given, what they mean to do
   * about it (the intent on their state line) is done, as far as it is allowed (escalation.ts): before
   * the words, if it is to get up or to go for something; after them, if it is to go.
   */
  private async act(round: RoundState, reply: Reply, signal: AbortSignal, put?: Composure): Promise<Acted> {
    // (how they sound goes by how they are as each sentence is made ready)
    const spec = () => this.hooks.voiced?.(round.character.voice) ?? round.character.voice;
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
          items.push({ kind: 'speech', text: seg.text, clip: this.voice.prepare(seg.text, spec()) });
        // cues the subject cannot perform are dropped; without a cigarette a drag is just a pause
        else if (seg.cue) items.push({ kind: 'cue', cue: seg.cue === 'drag' && !round.carries ? 'pause' : seg.cue });
      }
      consumed += used;
    };
    const feeder = setInterval(feed, 60);
    let shown = '';
    let smoked = false;
    let rose = false;
    let going = false;
    for (let next = 0; !signal.aborted;) {
      feed();
      if (!smoked && (reply.state || next < items.length || reply.finished)) {
        // What they do with the cigarette comes before the words (the state line is at the head of the
        // reply, so by the time there is anything to say it is known, if it is there at all).
        smoked = true;
        const what = round.carries ? reply.state?.smoke : undefined;
        if (what && what !== 'no' && this.hooks.smoke) {
          shown += `${SMOKES_AS[what]} `;
          this.hooks.onAnswer(shown, false);
          await this.hooks.smoke(what, signal);
        }
        // And so does what they mean to do about being asked, where it takes things further.
        const to = put ? rises(round.stance, reply.state?.intent ?? 'stay', put, this.limit) : round.stance;
        if (to === 'gone') going = true;
        else if (to !== round.stance) {
          // (to answer nothing more is said in the words: there is nothing to get up for)
          rose = to !== 'refusing';
          const label = stanceLabel(to, round.stance);
          if (label) {
            shown += `${label} `;
            this.hooks.onAnswer(shown, false);
          }
          await this.move(round, to, signal);
        }
      } else if (next < items.length) {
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
    return { shown, rose, going };
  }

  /**
   * The subject has had enough. They say so, get up and go; the interview is
   * over, and the examiner has to call it on what there is.
   * how.said: they have said so already, in the reply that has just been heard. how.released: it is the
   * examiner who has ended it, and let them go. how.line: what they say, where that was written out
   * beforehand (and then no model is asked).
   */
  private async walkOut(
    round: RoundState,
    signal: AbortSignal,
    how: { said?: boolean; released?: boolean; final?: boolean; line?: string } = {},
  ): Promise<void> {
    this.disarm();
    let shown = '';
    if (!how.said) {
      await wait(700, signal);
      if (signal.aborted) return;
      const { reply, done } = this.hear(
        { ...this.request(round), question: '', ...(how.released ? { act: 'release' as const } : { leaving: true }) },
        signal,
        how.line,
      );
      shown = (await this.act(round, reply, signal)).shown;
      await done;
      if (signal.aborted) return;
    }
    // whatever was or was not said, they go (one on their feet already has no getting up to do)
    if (round.stance !== 'standing' && round.stance !== 'drawn' && !/\(starts to get up\)\s*$/.test(shown))
      await this.hooks.perform('stand', signal);
    if (signal.aborted) return;
    if (shown.trim()) this.hooks.onAnswer(shown.trim(), true);
    round.walkedOut = true;
    await this.move(round, 'gone', signal);
    this.hooks.onWalkout();
    this.hooks.onRound(round);
    // (one who was told they were free to go leaves nothing to call: release.ts)
    if (how.final) return;
    this.hooks.onNotice(
      how.released
        ? 'The subject has gone. Call it on what you have.'
        : 'The subject has walked out. Call it on what you have.',
    );
  }

  /** Close the case. The call is final; the truth comes back with the score. */
  async callVerdict(call: Nature, released = false): Promise<void> {
    const round = this.round;
    if (!round || round.over) return;
    this.disarm();
    this.musing?.abort();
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
      // (one who was let go did not walk out on anybody)
      walkedOut: round.walkedOut && !released,
      drew: this.drew,
      released,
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
      familiar: this.familiar,
      doubt: this.doubtNow,
      walkedOut: round.walkedOut && !released,
      drew: this.drew,
      released,
    });
  }

  private setBusy(busy: boolean): void {
    if (this.busy && !busy) this.lastSpoke = this.clock();
    this.busy = busy;
    this.hooks.onBusy(busy);
  }
}
