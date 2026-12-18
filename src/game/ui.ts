import './ui.css';
import { MAX_DIFFICULTY, MIN_DIFFICULTY, type Nature } from '../sim/model';
import { HUMAN_NORM } from '../sim/examiner';
import type { ResponseSummary } from '../sim/scripted';
import type { RoundState, Shot, Verdict } from './Interview';
import { open, STANCE_READS, type Act } from './escalation';
import { cueLabel, CUES } from './cues';
import { shorten, type InterviewReview, type Sign } from './debrief';
import { MANUAL, MANUAL_INTRO } from './manual';
import { loadMinimised, saveMinimised, toggleMinimised, type PanelId } from './panels';
import { rankFor, type Career, type Outcome } from './scoring';
import { MAX_QUESTION_LENGTH } from './types';
import { Dictation } from '../voice/Dictation';
import type { VoiceMode } from '../voice/Voice';
import type { MusicLevel } from '../audio/Music';
import type { TubeStyle } from '../crt/crtMaterial';
import type { Graphics } from '../scene/graphics';
import type { FrameCap } from '../scene/frameRate';

export interface HudActions {
  askPreset(id: string): void;
  /** spoken: the question was dictated, so it should not be read out again. */
  askFree(text: string, spoken?: boolean): void;
  /** Something other than a question: say nothing and wait, order them to sit down, or give it up and let them go. */
  act(act: Act): void;
  /** The examiner was shot, and another takes the desk: nothing on file. */
  startOver(): void;
  setVoiceMode(mode: VoiceMode): void;
  setSound(on: boolean): void;
  setMusic(level: MusicLevel): void;
  setTubeStyle(style: TubeStyle): void;
  setGraphics(level: Graphics): void;
  /** How many pictures a second are drawn (scene/frameRate.ts). */
  setFrames(cap: FrameCap): void;
  setView(view: View): void;
  /** Take the whole screen, or give it back. */
  toggleFullscreen(): void;
  /** Run the last response back in the scope, slowly (or stop doing so). */
  /** A user gesture happened: audio may now be started. */
  activateAudio(): void;
  newSubject(difficulty: number): void;
  verdict(call: Nature): void;
  /** A panel was folded down or opened: the part of the window left clear has changed. */
  layoutChanged(): void;
}

/** What the examiner is looking at: the whole room, the machine's screen close up, or the eye itself through the lens. */
export type View = 'room' | 'monitor' | 'scope';

type Child = Node | string;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const OUTCOME_TITLE: Record<Outcome, string> = {
  'human-cleared': 'Human. Cleared.',
  'replicant-retired': 'Replicant. Retired.',
  'human-retired': 'You retired a human.',
  'replicant-escaped': 'A replicant walked out.',
};

/** And where no verdict was given, and they were told they were free to go. */
const RELEASED_TITLE: Record<Nature, string> = {
  human: 'Human. Released.',
  replicant: 'You let a replicant go.',
};

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** The examiner's interface: dossier, question cards, transcript, verdict, and the modal screens. */
export class Hud {
  private readonly name = el('h1');
  private readonly meta = el('div', { className: 'meta' });
  private readonly blurb = el('p');
  private readonly count = el('span', { className: 'count' });
  // how the subject is bearing up: what anyone across the table could see
  private readonly composure = el('span', {
    className: 'count',
    title: 'Hard questions one after another wear a subject down. A plain question lets them settle.',
  });
  private readonly careerLine = el('span', { className: 'count' });
  private readonly cards = el('div', { className: 'list' });
  // Panels folded down to their title bars, and what the dossier's bar says while it is folded.
  private readonly minimised = loadMinimised();
  private readonly brief = el('span', { className: 'brief' });
  private readonly transcript = el('div', { id: 'transcript' });
  private readonly input = el('input', {
    type: 'text',
    maxLength: MAX_QUESTION_LENGTH,
    placeholder: 'Ask anything…',
    ariaLabel: 'Your question',
  });
  private readonly askButton = el('button', { type: 'submit' }, 'Ask');
  // what there is to do other than ask
  private readonly waitButton = el(
    'button',
    {
      type: 'button',
      title:
        'Ask nothing, and let the silence sit. It is not counted as a question. Some subjects fill a silence; most are the calmer for it, once.',
    },
    'Say nothing',
  );
  private readonly sitButton = el(
    'button',
    {
      type: 'button',
      hidden: true,
      title: 'Order them back into the chair. Some sit. Some take it badly.',
    },
    'Sit down',
  );
  private readonly releaseButton = el(
    'button',
    {
      type: 'button',
      hidden: true,
      title: 'Take your hands off the machine and let them go. You lose the subject, and call it on what you have.',
    },
    'Back off',
  );
  private readonly humanButton = el('button', { type: 'button', className: 'verdict human' }, 'Human');
  private readonly replicantButton = el('button', { type: 'button', className: 'verdict replicant' }, 'Replicant');
  private readonly micButton = el(
    'button',
    { type: 'button', className: 'mic', ariaLabel: 'Ask by voice', title: 'Ask by voice' },
    'Mic',
  );
  private readonly voiceSelect = el(
    'select',
    { ariaLabel: 'Voice' },
    el('option', { value: 'neural' }, 'Voice: neural'),
    el('option', { value: 'browser' }, 'Voice: browser'),
    el('option', { value: 'off' }, 'Voice: off'),
  );
  private readonly voiceStatus = el('span', { className: 'count' });
  private readonly soundSelect = el(
    'select',
    { ariaLabel: 'Sound' },
    el('option', { value: 'on' }, 'Sound: on'),
    el('option', { value: 'off' }, 'Sound: off'),
  );
  private readonly viewSelect = el(
    'select',
    {
      ariaLabel: 'View',
      title:
        'Room (1): the whole machine. Monitor (2): its screen, close up. Scope (3): the eye itself. Scroll to zoom, and on through to the next view; drag to move about.',
    },
    el('option', { value: 'room' }, 'View: room'),
    el('option', { value: 'monitor' }, 'View: monitor'),
    el('option', { value: 'scope' }, 'View: scope'),
  );
  private readonly musicSelect = el(
    'select',
    {
      ariaLabel: 'Music',
      title: 'An optional score for synthesiser, played here as you work. Off unless you ask for it.',
    },
    el('option', { value: 'off' }, 'Music: off'),
    el('option', { value: 'soft' }, 'Music: soft'),
    el('option', { value: 'on' }, 'Music: on'),
  );
  private readonly graphicsSelect = el(
    'select',
    {
      ariaLabel: 'Picture',
      title:
        'Film: the room as a film camera has it (light in the smoke, a lens with a depth of field, grain). Plain: without, for a slower graphics card.',
    },
    el('option', { value: 'film' }, 'Picture: film'),
    el('option', { value: 'plain' }, 'Picture: plain'),
  );
  private readonly framesSelect = el(
    'select',
    {
      ariaLabel: 'Frames',
      title:
        'How many pictures a second are drawn. Thirty is easy on a laptop, which slows its processor when the graphics card runs hot. Sixty, or every one the screen offers, is smoother and costs more.',
    },
    el('option', { value: '30' }, 'Frames: 30'),
    el('option', { value: '60' }, 'Frames: 60'),
    el('option', { value: '0' }, 'Frames: all'),
  );
  private readonly tubeSelect = el(
    'select',
    {
      ariaLabel: 'Screens',
      title:
        'CRT: the monitors as real tubes, a broadcast picture on stripes of coloured phosphor. Sharp: ideal screens.',
    },
    el('option', { value: 'crt' }, 'Screens: CRT'),
    el('option', { value: 'sharp' }, 'Screens: sharp'),
  );
  private readonly fullscreenButton = el(
    'button',
    { type: 'button', title: 'Fill the whole screen (F)' },
    'Full screen',
  );
  /** The game's settings, kept out of the way until asked for. */
  private readonly options = el('div', { id: 'options', hidden: true });
  private readonly optionsButton = el(
    'button',
    { type: 'button', title: 'Voice, sound, picture, view and the rest' },
    'Options',
  );
  // What the examiner has pinned from the subject's answers, to put back to them later.
  private readonly notesBox = el('div', { id: 'notes', hidden: true });
  private notes: string[] = [];
  private readonly dictation = new Dictation();
  private readonly nextButton = el('button', { type: 'button', hidden: true }, 'Next subject');
  private readonly modal = el('div', { id: 'modal', hidden: true });
  private readonly root: HTMLElement;
  private answerLine: HTMLElement | undefined;
  private busy = false;
  /** Whether there is a connection to put questions over. */
  private online = true;
  private round: RoundState | undefined;
  private difficulty = MIN_DIFFICULTY;
  private armed: Nature | undefined;
  private armTimer = 0;

  constructor(private readonly actions: HudActions) {
    this.humanButton.addEventListener('click', () => this.pressVerdict('human'));
    this.replicantButton.addEventListener('click', () => this.pressVerdict('replicant'));
    const manual = el('button', { type: 'button' }, 'Manual');
    manual.addEventListener('click', () => this.showManual());
    this.nextButton.addEventListener('click', () => this.actions.newSubject(this.difficulty));

    const dossier = this.panel(
      'dossier',
      'Subject',
      this.brief,
      this.name,
      this.meta,
      this.blurb,
      el('div', { className: 'label' }, 'Verdict'),
      el('div', { className: 'row verdicts' }, this.humanButton, this.replicantButton),
      el('div', { className: 'row spaced' }, this.count, el('span', { className: 'row' }, this.optionsButton, manual)),
      el('div', { className: 'row spaced' }, this.composure),
      el('div', { className: 'row spaced' }, this.careerLine, this.nextButton),
      this.options,
      el('div', { className: 'row spaced' }, this.voiceStatus),
    );
    this.options.append(
      el('div', { className: 'row spaced' }, this.viewSelect, this.fullscreenButton),
      el('div', { className: 'row spaced' }, this.voiceSelect, this.soundSelect),
      el('div', { className: 'row spaced' }, this.musicSelect),
      el('div', { className: 'row spaced' }, this.graphicsSelect, this.tubeSelect),
      el('div', { className: 'row spaced' }, this.framesSelect),
      el('div', { className: 'count keys' }, '1 room · 2 monitor · 3 scope · scroll to zoom through · F full screen'),
    );
    this.optionsButton.setAttribute('aria-expanded', 'false');
    this.optionsButton.addEventListener('click', () => {
      this.options.hidden = !this.options.hidden;
      this.optionsButton.classList.toggle('on', !this.options.hidden);
      this.optionsButton.setAttribute('aria-expanded', String(!this.options.hidden));
      this.optionsButton.blur(); // so the keys go back to the game
      this.actions.layoutChanged();
    });
    this.fullscreenButton.hidden = !document.documentElement.requestFullscreen;
    this.fullscreenButton.addEventListener('click', () => {
      this.actions.toggleFullscreen();
      this.fullscreenButton.blur();
    });
    const cards = this.panel('cards', 'Questions', undefined, this.cards);
    this.framesSelect.addEventListener('change', () => {
      this.actions.setFrames(Number(this.framesSelect.value) as FrameCap);
      this.framesSelect.blur();
    });
    this.graphicsSelect.addEventListener('change', () => {
      this.actions.setGraphics(this.graphicsSelect.value as Graphics);
      this.graphicsSelect.blur();
    });
    this.tubeSelect.addEventListener('change', () => {
      this.actions.setTubeStyle(this.tubeSelect.value as TubeStyle);
      this.tubeSelect.blur();
    });
    this.viewSelect.addEventListener('change', () => {
      this.actions.setView(this.viewSelect.value as View);
      this.viewSelect.blur(); // so the keys go back to the game
    });
    this.musicSelect.addEventListener('change', () => {
      this.actions.activateAudio();
      this.actions.setMusic(this.musicSelect.value as MusicLevel);
      this.musicSelect.blur();
    });
    this.soundSelect.addEventListener('change', () => {
      this.actions.activateAudio();
      this.actions.setSound(this.soundSelect.value === 'on');
    });
    this.voiceSelect.addEventListener('change', () => {
      this.actions.activateAudio();
      this.actions.setVoiceMode(this.voiceSelect.value as VoiceMode);
    });
    this.micButton.hidden = !Dictation.supported;
    this.micButton.addEventListener('click', () => this.toggleMic());

    const form = el('form', { id: 'ask' }, this.input, this.micButton, this.askButton);
    for (const [button, act] of [
      [this.waitButton, 'wait'],
      [this.sitButton, 'sit'],
      [this.releaseButton, 'release'],
    ] as const)
      button.addEventListener('click', () => {
        button.blur(); // so the keys go back to the game
        this.actions.act(act);
      });
    const acts = el('div', { id: 'acts' }, this.waitButton, this.sitButton, this.releaseButton);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = this.input.value.trim();
      if (!text || this.busy || this.round?.over) return;
      this.input.value = '';
      this.actions.askFree(text);
    });
    // (the line for asking stays when the transcript is folded away, so the interview can go on)
    const talk = this.panel('talk', 'Interview', undefined, this.transcript, this.notesBox);
    talk.append(acts, form);
    this.root = el('div', { id: 'hud' }, dossier, el('div', { id: 'console' }, cards, talk), this.modal);
    document.body.append(this.root);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.modal.dataset.dismissable === 'true') this.closeModal();
    });
  }

  /**
   * A windowed section: a title bar with a button that folds the rest away,
   * and the rest. brief: something for the bar to say while it is folded.
   */
  private panel(id: PanelId, title: string, brief: HTMLElement | undefined, ...body: Node[]): HTMLElement {
    const button = el('button', { type: 'button', className: 'min' });
    const section = el(
      'section',
      { id, className: 'panel' },
      el('div', { className: 'bar' }, el('span', { className: 'label' }, title), brief ?? el('span'), button),
      el('div', { className: 'body' }, ...body),
    );
    const apply = () => {
      const folded = this.minimised.has(id);
      section.classList.toggle('min', folded);
      button.textContent = folded ? '+' : '–';
      button.title = folded ? `Show ${title.toLowerCase()}` : `Minimise ${title.toLowerCase()}`;
      button.setAttribute('aria-expanded', String(!folded));
    };
    button.addEventListener('click', () => {
      toggleMinimised(this.minimised, id);
      saveMinimised(this.minimised);
      apply();
      button.blur(); // so the keys go back to the game
      this.actions.layoutChanged();
    });
    apply();
    return section;
  }

  // ---------- interview panels ----------
  setRound(round: RoundState): void {
    const fresh = round.count === 0 && !round.over;
    this.round = round;
    const c = round.character;
    this.name.textContent = c.name;
    this.meta.textContent = `${c.age} · ${c.occupation}${round.smoker ? ' · smoking' : ''}`;
    this.blurb.textContent = c.dossier;
    const left = round.budget - round.count;
    this.count.textContent = `Questions ${String(round.count).padStart(2, '0')} / ${round.budget}`;
    this.count.classList.toggle('warn', left <= 3);
    // (what anyone across the table could see: how they are bearing up, or what they have done about it)
    const reads = STANCE_READS[round.stance] || (round.walkedOut ? 'walked out' : '');
    this.composure.textContent = `Subject: ${reads || round.composure}`;
    this.composure.classList.toggle('warn', !!reads || round.composure === 'on edge');
    this.brief.textContent = `${c.name} · ${round.count}/${round.budget}${reads ? ` · ${reads}` : round.composure === 'settled' ? '' : ` · ${round.composure}`}`;
    if (fresh) {
      // (a new case can begin while the last one's result is still up: it does not stay up)
      if (this.modal.dataset.kind === 'result' || this.modal.dataset.kind === 'shot') this.closeModal();
      this.transcript.replaceChildren();
      this.answerLine = undefined;
      this.notes = [];
      this.renderNotes();
      this.disarm();
    }
    this.refreshControls();
    this.renderCards();
  }

  setCareer(career: Career): void {
    this.careerLine.textContent = `${rankFor(career.score)} · ${career.score} pts · ${career.correct}/${career.cases}`;
  }

  private refreshControls(): void {
    const over = this.round?.over ?? true;
    const gone = !!this.round?.walkedOut;
    const spent = gone || (!!this.round && this.round.count >= this.round.budget);
    // (with no connection a question would go nowhere: the box, the button and the microphone are shut)
    const cut = !this.online;
    // (and with a weapon on the examiner there is nothing more to be asked)
    const held = this.round?.stance === 'drawn';
    // (While the subject is speaking the examiner can go on writing the next question: it cannot be sent
    // until they have finished, which is the Ask button's and the microphone's to say.)
    this.input.disabled = over || spent || cut || held;
    this.askButton.disabled = this.busy || over || spent || cut || held;
    this.micButton.disabled = this.busy || over || spent || cut || held;
    const stance = this.round?.stance ?? 'gone';
    for (const [button, act] of [
      [this.waitButton, 'wait'],
      [this.sitButton, 'sit'],
      [this.releaseButton, 'release'],
    ] as const) {
      const can = !over && open(act, stance);
      // (to say nothing is always there to be done; the others only when there is something to do them about)
      if (act !== 'wait') button.hidden = !can;
      button.disabled = this.busy || cut || !can;
    }
    this.releaseButton.classList.toggle('urgent', held && !over);
    this.humanButton.disabled = over;
    this.replicantButton.disabled = over;
    this.nextButton.hidden = !this.round?.over;
    this.input.placeholder =
      cut && !over && !spent
        ? 'No connection. Questions are off until it is back.'
        : gone && !over
          ? 'The chair is empty. Give your verdict.'
          : held && !over
            ? 'They have a weapon on you. Call it, or back off.'
            : spent && !over
              ? 'No questions left. Give your verdict.'
              : 'Ask anything…';
  }

  private renderCards(): void {
    const round = this.round;
    if (!round) return;
    const locked =
      this.busy ||
      round.over ||
      round.walkedOut ||
      round.stance === 'drawn' ||
      round.count >= round.budget ||
      !this.online;
    // the cards follow the order of an interview: settle the subject and take a baseline, then press
    const nodes: Node[] = [];
    let section = '';
    for (const q of round.questions) {
      const heading = q.category === 'calibration' ? 'Establish baseline' : 'Provoke';
      if (heading !== section) {
        section = heading;
        nodes.push(el('div', { className: 'label' }, heading));
      }
      const used = round.asked.has(q.id);
      const card = el(
        'button',
        { type: 'button', className: used ? 'card used' : 'card', disabled: used || locked },
        el(
          'span',
          { className: 'tag' },
          q.category === 'calibration' ? (q.id.startsWith('life-') ? 'their file' : 'record') : q.category,
        ),
        el('span', {}, q.text),
      );
      card.addEventListener('click', () => this.actions.askPreset(q.id));
      nodes.push(card);
    }
    this.cards.replaceChildren(...nodes);
  }

  private addLine(who: string, cls: string, text: string): HTMLElement {
    const body = el('span', { className: cls }, text);
    this.transcript.append(el('p', { className: 'line' }, el('span', { className: 'who' }, who), body));
    this.transcript.scrollTop = this.transcript.scrollHeight;
    return body;
  }

  showQuestion(text: string): void {
    this.addLine('EXAMINER', 'q', text);
    this.answerLine = undefined;
  }

  showAnswer(text: string, done: boolean): void {
    this.answerLine ??= this.addLine((this.round?.character.name ?? 'SUBJECT').toUpperCase(), 'a caret', '');
    this.answerLine.textContent = text;
    if (done) {
      this.answerLine.classList.remove('caret');
      this.offerPin(this.answerLine);
      // anything they say after this is a new line
      this.answerLine = undefined;
    }
    this.transcript.scrollTop = this.transcript.scrollHeight;
  }

  // ---------- notes: what the subject said, kept to put back to them ----------
  /** Give a finished answer a button that pins it (or the part of it that is selected) to the notes. */
  private offerPin(answer: HTMLElement): void {
    const pin = el(
      'button',
      { type: 'button', className: 'pin', title: 'Keep this. Select part of the answer first to keep only that.' },
      'Pin',
    );
    pin.addEventListener('click', () => {
      const selection = window.getSelection();
      const picked =
        selection && !selection.isCollapsed && answer.contains(selection.anchorNode) ? selection.toString() : '';
      this.pin(picked || answer.textContent || '');
      selection?.removeAllRanges();
    });
    answer.parentElement?.append(' ', pin);
  }

  private pin(raw: string): void {
    // what they said, without the stage directions
    let text = raw;
    for (const cue of CUES) text = text.split(cueLabel(cue)).join(' ');
    text = shorten(text.replace(/\s+/g, ' ').trim(), 150);
    if (!text || this.notes.includes(text)) return;
    this.notes.push(text);
    this.renderNotes();
  }

  private renderNotes(): void {
    this.notesBox.hidden = this.notes.length === 0;
    const locked =
      this.busy ||
      !this.online ||
      (this.round?.over ?? true) ||
      (!!this.round &&
        (this.round.walkedOut || this.round.stance === 'drawn' || this.round.count >= this.round.budget));
    this.notesBox.replaceChildren(
      el('div', { className: 'label' }, 'Pinned'),
      ...this.notes.map((note) => {
        const again = el(
          'button',
          { type: 'button', disabled: locked, title: 'Ask for it again, as a question' },
          'Ask again',
        );
        again.addEventListener('click', () =>
          this.actions.askFree(`Earlier you told me: "${note}" Tell me that again.`),
        );
        const quote = el(
          'button',
          { type: 'button', disabled: locked, title: 'Put their words in your next question' },
          'Quote',
        );
        quote.addEventListener('click', () => {
          this.input.value = `You told me: "${note}" `;
          this.input.focus();
        });
        const drop = el('button', { type: 'button', ariaLabel: 'Remove this note', title: 'Remove' }, '×');
        drop.addEventListener('click', () => {
          this.notes = this.notes.filter((n) => n !== note);
          this.renderNotes();
        });
        return el('div', { className: 'note' }, el('span', {}, `“${note}”`), again, quote, drop);
      }),
    );
  }

  showNotice(message: string): void {
    this.addLine('SYSTEM', 'notice', message);
  }

  setBusy(busy: boolean): void {
    this.busy = busy;
    this.renderNotes();
    this.refreshControls();
    this.renderCards();
    if (!busy && this.modal.hidden && !this.input.disabled) this.input.focus({ preventScroll: true });
  }

  // ---------- voice ----------
  /** warn: what is being heard is not the voice that was chosen. */
  setVoice(mode: VoiceMode, status: string, warn = false): void {
    this.voiceSelect.value = mode;
    this.voiceStatus.textContent = status;
    this.voiceStatus.classList.toggle('warn', warn);
  }

  setSound(on: boolean): void {
    this.soundSelect.value = on ? 'on' : 'off';
  }

  setMusic(level: MusicLevel): void {
    this.musicSelect.value = level;
  }

  /**
   * Say whether there is a connection to put questions over. Without one the cards, the box
   * and the microphone are shut; a verdict can still be given on what has been heard.
   */
  setOnline(online: boolean): void {
    if (online === this.online) return;
    this.online = online;
    this.refreshControls();
    this.renderCards();
    this.renderNotes();
    this.showNotice(
      online
        ? 'Connection restored. Questions are open again.'
        : 'No connection. Questions are off until it is back; you can still give your verdict.',
    );
  }

  setFrames(cap: FrameCap): void {
    this.framesSelect.value = String(cap);
  }

  setGraphics(level: Graphics): void {
    this.graphicsSelect.value = level;
  }

  setTube(style: TubeStyle): void {
    this.tubeSelect.value = style;
  }

  /** Whether the game has the whole screen. */
  setFullscreen(on: boolean): void {
    this.fullscreenButton.textContent = on ? 'Leave full screen' : 'Full screen';
    this.fullscreenButton.classList.toggle('on', on);
  }

  setView(view: View): void {
    this.viewSelect.value = view;
    this.root.dataset.view = view;
  }

  /** The part of the window the panels leave clear, in CSS pixels: where a close-up should sit. */
  get clearArea(): { left: number; top: number; right: number; bottom: number } {
    // (a panel that is not on screen has no size, and takes up no room)
    const shown = (id: string) => {
      const box = this.root.querySelector(id)?.getBoundingClientRect();
      return box && box.width > 0 && box.height > 0 ? box : undefined;
    };
    // a panel folded down to its title bar is out of the way: the dossier's bar sits
    // in the corner, and the lower panels take only as much height as they are showing
    const tops = ['#cards', '#talk'].map((id) => shown(id)?.top ?? window.innerHeight);
    return {
      left: this.minimised.has('dossier') ? 0 : (shown('#dossier')?.right ?? 0),
      top: 0,
      right: window.innerWidth,
      bottom: Math.min(...tops),
    };
  }

  get modalOpen(): boolean {
    return !this.modal.hidden;
  }

  /** The examiner is speaking into the microphone. */
  get micLive(): boolean {
    return this.dictation.listening;
  }

  private toggleMic(): void {
    // a second press always gets out, even if the microphone never answered
    if (this.dictation.listening) return this.dictation.cancel();
    this.actions.activateAudio();
    this.micButton.classList.add('live');
    this.micButton.textContent = 'Stop';
    this.dictation.start({
      onText: (text) => {
        this.input.value = text.slice(0, MAX_QUESTION_LENGTH);
      },
      onEnd: (finalText, error) => {
        this.micButton.classList.remove('live');
        this.micButton.textContent = 'Mic';
        if (error === 'cancelled') return;
        if (error === 'not-allowed' || error === 'service-not-allowed') {
          this.showNotice('Microphone access was refused. Type the question instead.');
        } else if (error === 'no-speech' && !finalText) {
          this.showNotice('Heard nothing. Check the microphone, or type the question.');
        } else if (error && error !== 'no-speech' && error !== 'aborted') {
          this.showNotice(`Could not hear the question (${error}).`);
        }
        const text = finalText.slice(0, MAX_QUESTION_LENGTH);
        if (!text || this.busy || this.round?.over) return;
        this.input.value = '';
        this.actions.askFree(text, true);
      },
    });
  }

  // ---------- verdict: press once to arm, again to commit ----------
  private pressVerdict(call: Nature): void {
    if (this.armed === call) {
      this.disarm();
      this.actions.verdict(call);
      return;
    }
    this.disarm();
    this.armed = call;
    const button = call === 'human' ? this.humanButton : this.replicantButton;
    button.classList.add('armed');
    button.textContent = call === 'human' ? 'Confirm: release' : 'Confirm: retire';
    this.armTimer = window.setTimeout(() => this.disarm(), 4000);
  }

  private disarm(): void {
    window.clearTimeout(this.armTimer);
    this.armed = undefined;
    this.humanButton.classList.remove('armed');
    this.replicantButton.classList.remove('armed');
    this.humanButton.textContent = 'Human';
    this.replicantButton.textContent = 'Replicant';
  }

  // ---------- modal screens ----------
  private openModal(dismissable: boolean, ...content: Child[]): void {
    const box = el('div', { className: 'panel sheet', role: 'dialog', ariaModal: 'true' }, ...content);
    this.modal.replaceChildren(box);
    this.modal.dataset.dismissable = String(dismissable);
    this.modal.dataset.kind = '';
    this.modal.hidden = false;
    box.querySelector<HTMLElement>('[data-primary]')?.focus();
  }

  private closeModal(): void {
    this.modal.hidden = true;
    this.modal.replaceChildren();
    if (!this.input.disabled) this.input.focus({ preventScroll: true });
  }

  private difficultyControl(): HTMLElement {
    const value = el('strong', {}, String(this.difficulty));
    const hint = el('span', { className: 'hint' }, this.difficultyHint());
    const slider = el('input', {
      type: 'range',
      min: String(MIN_DIFFICULTY),
      max: String(MAX_DIFFICULTY),
      step: '1',
      value: String(this.difficulty),
      ariaLabel: 'Difficulty',
    });
    slider.addEventListener('input', () => {
      this.difficulty = Number(slider.value);
      value.textContent = slider.value;
      hint.textContent = this.difficultyHint();
    });
    return el('div', { className: 'difficulty' }, el('label', {}, 'Difficulty ', value), slider, hint);
  }

  private difficultyHint(): string {
    if (this.difficulty <= 3) return 'Crude replicants. The machine reads out latency and deltas.';
    if (this.difficulty <= 7) return 'Better replicants. Latency readout only.';
    return 'The most advanced models. Raw traces, fewer questions.';
  }

  private manualBody(): HTMLElement {
    const body = el('div', { className: 'manual' }, el('p', {}, MANUAL_INTRO));
    for (const s of MANUAL) {
      body.append(el('h3', {}, s.title), el('ul', {}, ...s.points.map((p) => el('li', {}, p))));
    }
    return body;
  }

  showStart(career: Career): void {
    const begin = el('button', { type: 'button', className: 'primary' }, 'Begin');
    begin.dataset.primary = '';
    begin.addEventListener('click', () => {
      this.actions.activateAudio();
      this.closeModal();
      this.actions.newSubject(this.difficulty);
    });
    const manual = el('button', { type: 'button' }, 'Field manual');
    manual.addEventListener('click', () => this.showManual(() => this.showStart(career)));
    this.openModal(
      false,
      el('div', { className: 'label' }, 'Rep-detect unit'),
      el(
        'h2',
        { className: 'title', ariaLabel: 'Voight-KaLLMpff' },
        'Voight-Ka',
        el('span', { className: 'llm' }, 'LLM'),
        'pff',
      ),
      el(
        'p',
        {},
        'A subject is waiting. Ask your questions, watch the eye, and decide what is sitting across from you.',
      ),
      this.difficultyControl(),
      el(
        'p',
        { className: 'hint' },
        career.cases
          ? `${rankFor(career.score)} · ${career.score} pts · ${career.correct} of ${career.cases} correct`
          : 'No cases on file.',
      ),
      el('div', { className: 'row actions' }, manual, begin),
    );
  }

  showManual(onClose?: () => void): void {
    const close = el('button', { type: 'button', className: 'primary' }, 'Close');
    close.dataset.primary = '';
    close.addEventListener('click', () => (onClose ? onClose() : this.closeModal()));
    this.openModal(
      !onClose,
      el('div', { className: 'label' }, 'Field manual'),
      el('h2', {}, 'Reading the machine'),
      this.manualBody(),
      el('div', { className: 'row actions' }, close),
    );
  }

  showResult(v: Verdict, readings: ResponseSummary, career: Career, interview?: InterviewReview): void {
    const next = el('button', { type: 'button', className: 'primary' }, 'Next subject');
    next.dataset.primary = '';
    next.addEventListener('click', () => {
      this.closeModal();
      this.actions.newSubject(this.difficulty);
    });
    const review = el('button', { type: 'button' }, 'Review transcript');
    review.addEventListener('click', () => this.closeModal());

    const latency = Number.isNaN(readings.meanLatency) ? 'no response' : `${readings.meanLatency.toFixed(2)} s`;
    const table = el(
      'table',
      { className: 'readings' },
      el('tr', {}, el('th', {}, 'Reading'), el('th', {}, 'Subject'), el('th', {}, 'Typical human')),
      el(
        'tr',
        {},
        el('td', {}, 'Response latency'),
        el('td', {}, latency),
        el('td', {}, `${HUMAN_NORM.latency.toFixed(2)} s`),
      ),
      el(
        'tr',
        {},
        el('td', {}, 'Flush rise'),
        el('td', {}, Number.isNaN(readings.meanBlush) ? '–' : `+${readings.meanBlush.toFixed(2)}`),
        el('td', {}, `+${HUMAN_NORM.flush.toFixed(2)}`),
      ),
      el(
        'tr',
        {},
        el('td', {}, 'Questions with no response'),
        el('td', {}, `${Math.round(readings.missRate * 100)}%`),
        el('td', {}, '0%'),
      ),
    );
    const points = el(
      'ul',
      { className: 'points' },
      ...v.score.breakdown.map((b) => el('li', {}, el('span', {}, b.label), el('strong', {}, signed(b.points)))),
      el('li', { className: 'total' }, el('span', {}, 'Career'), el('strong', {}, `${career.score} pts`)),
    );
    // the interview again, question by question, with what each response meant
    const cell = (sign: Sign) =>
      el(
        'td',
        { className: sign.points === 'human' ? 'h' : sign.points === 'replicant' ? 'r' : '' },
        sign.label || '·',
      );
    const reviewTable =
      interview && interview.rows.length
        ? el(
            'table',
            { className: 'review' },
            el(
              'tr',
              {},
              el('th', {}, ''),
              el('th', {}, 'Question'),
              el('th', {}, 'Pupil'),
              el('th', {}, 'Flush'),
              el('th', {}, 'Flicker'),
            ),
            ...interview.rows.map((row, i) =>
              el(
                'tr',
                { className: row.provoking ? '' : 'baseline' },
                el('td', {}, String(i + 1)),
                el('td', { title: row.question }, shorten(row.question, 54)),
                cell(row.pupil),
                cell(row.flush),
                cell(row.flicker),
              ),
            ),
          )
        : undefined;
    const hindsight = interview?.hindsight.length
      ? el('ul', { className: 'hindsight' }, ...interview.hindsight.map((line) => el('li', {}, line)))
      : undefined;
    const key = el(
      'p',
      { className: 'hint key' },
      el('span', { className: 'h' }, 'what a person gives'),
      ' · ',
      el('span', { className: 'r' }, 'what a replicant gives'),
      ' · dimmed rows are baseline questions',
    );

    const truth = [
      ...(v.truth.nature === 'replicant'
        ? [
            `Sophistication ${Math.round(v.truth.sophistication * 100)}%`,
            v.unaware
              ? v.doubt >= 3
                ? 'did not know what it was, and came to see it'
                : 'did not know what it was'
              : 'knew what it was',
            ...(v.familiar ? ['worked on you as one of its own'] : []),
          ]
        : []),
      v.truth.temperament,
      `${v.manner}${v.drew ? ', drew a weapon' : ''}${v.walkedOut ? ', walked out' : ''}`,
      `difficulty ${v.difficulty}`,
    ].join(' · ');

    this.openModal(
      false,
      el(
        'div',
        { className: 'label' },
        v.released ? 'Case closed · you let them go' : `Case closed · you called ${v.call}`,
      ),
      el(
        'h2',
        { className: v.score.correct ? 'good' : 'bad' },
        v.released ? RELEASED_TITLE[v.truth.nature] : OUTCOME_TITLE[v.score.outcome],
      ),
      el('p', { className: 'headline' }, v.debrief.headline),
      el('p', {}, v.debrief.detail),
      el('p', { className: 'hint' }, truth),
      el('div', { className: 'label' }, 'What the machine saw (provoking questions)'),
      readings.missRate === 0 && Number.isNaN(readings.meanBlush)
        ? el('p', { className: 'hint' }, 'No provoking questions were asked.')
        : table,
      ...(reviewTable
        ? [el('div', { className: 'label' }, 'The interview, question by question'), reviewTable, key]
        : []),
      ...(hindsight ? [el('div', { className: 'label' }, 'In hindsight'), hindsight] : []),
      points,
      el(
        'p',
        { className: 'hint' },
        `${rankFor(career.score)} · ${career.correct} of ${career.cases} correct · best streak ${career.bestStreak}`,
      ),
      this.difficultyControl(),
      el('div', { className: 'row actions' }, review, next),
    );
    this.modal.dataset.kind = 'result';
  }

  /**
   * The examiner sat too long with a weapon on them. There is no verdict and no score for it: what is
   * shown is who it was, what the career came to, and a way to begin again with nothing on file.
   */
  showShot(end: Shot, career: Career): void {
    const again = el('button', { type: 'button', className: 'primary' }, 'A new examiner');
    again.dataset.primary = '';
    again.addEventListener('click', () => {
      this.closeModal();
      this.actions.startOver();
    });
    const truth = [
      ...(end.truth.nature === 'replicant'
        ? [
            `Sophistication ${Math.round(end.truth.sophistication * 100)}%`,
            end.unaware
              ? end.doubt >= 3
                ? 'did not know what it was, and came to see it'
                : 'did not know what it was'
              : 'knew what it was',
            ...(end.familiar ? ['worked on you as one of its own'] : []),
          ]
        : []),
      end.truth.temperament,
      `${end.manner}, drew a weapon`,
      `difficulty ${end.difficulty}`,
    ].join(' · ');
    this.openModal(
      false,
      el('div', { className: 'label' }, 'Case not closed'),
      el('h2', { className: 'bad' }, 'You were shot.'),
      el(
        'p',
        {},
        `${end.character.name} had a weapon on you, and you sat there. The officers on the door were in the room four seconds later, which was three too many.`,
      ),
      el('p', { className: 'headline' }, end.debrief.headline),
      el('p', {}, end.debrief.detail),
      el('p', { className: 'hint' }, truth),
      el('div', { className: 'label' }, 'Your file'),
      el(
        'ul',
        { className: 'points' },
        el('li', {}, el('span', {}, 'Cases'), el('strong', {}, String(career.cases))),
        el('li', {}, el('span', {}, 'Called correctly'), el('strong', {}, String(career.correct))),
        el('li', {}, el('span', {}, 'Best streak'), el('strong', {}, String(career.bestStreak))),
        el(
          'li',
          { className: 'total' },
          el('span', {}, rankFor(career.score)),
          el('strong', {}, `${career.score} pts`),
        ),
      ),
      el(
        'p',
        { className: 'hint' },
        'A subject who is on edge has told you so. One who is on their feet has told you again. With a weapon out there are two things left to do: call it, or back off.',
      ),
      el('div', { className: 'row actions' }, again),
    );
    this.modal.dataset.kind = 'shot';
  }
}
