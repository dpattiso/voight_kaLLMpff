import './ui.css';
import { MAX_DIFFICULTY, MIN_DIFFICULTY } from '../sim/model';
import type { RoundState } from './Interview';
import { MAX_QUESTION_LENGTH } from './types';

export interface HudActions {
  askPreset(id: string): void;
  askFree(text: string): void;
  newSubject(difficulty: number): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: Array<Node | string>): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/** The examiner's panels: dossier, question cards, transcript and the question box. */
export class Hud {
  private readonly name = el('h1');
  private readonly meta = el('div', { className: 'meta' });
  private readonly blurb = el('p');
  private readonly count = el('span', { className: 'count' });
  private readonly difficulty = el('select', { ariaLabel: 'Difficulty' });
  private readonly cards = el('div', { id: 'cards', className: 'panel' });
  private readonly transcript = el('div', { id: 'transcript' });
  private readonly input = el('input', { type: 'text', maxLength: MAX_QUESTION_LENGTH, placeholder: 'Ask anything…', ariaLabel: 'Your question' });
  private readonly askButton = el('button', { type: 'submit' }, 'Ask');
  private answerLine: HTMLElement | undefined;
  private busy = false;
  private round: RoundState | undefined;

  constructor(private readonly actions: HudActions) {
    for (let d = MIN_DIFFICULTY; d <= MAX_DIFFICULTY; d++) this.difficulty.append(el('option', { value: String(d) }, `Difficulty ${d}`));
    const next = el('button', { type: 'button' }, 'Next subject');
    next.addEventListener('click', () => this.actions.newSubject(this.difficultyValue));

    const dossier = el('section', { id: 'dossier', className: 'panel' },
      el('div', { className: 'label' }, 'Subject'),
      this.name, this.meta, this.blurb,
      el('div', { className: 'row' }, this.difficulty, next),
      el('div', { className: 'row spaced' }, this.count),
    );

    const form = el('form', { id: 'ask' }, this.input, this.askButton);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = this.input.value.trim();
      if (!text || this.busy) return;
      this.input.value = '';
      this.actions.askFree(text);
    });
    const talk = el('section', { id: 'talk', className: 'panel' }, this.transcript, form);
    const consoleEl = el('div', { id: 'console' }, this.cards, talk);
    document.body.append(el('div', { id: 'hud' }, dossier, consoleEl));
  }

  get difficultyValue(): number {
    return Number(this.difficulty.value);
  }

  setRound(round: RoundState): void {
    const fresh = this.round?.character.id !== round.character.id || round.count === 0;
    this.round = round;
    const c = round.character;
    this.name.textContent = c.name;
    this.meta.textContent = `${c.age} · ${c.occupation}`;
    this.blurb.textContent = c.dossier;
    this.count.textContent = `Questions ${String(round.count).padStart(2, '0')} / ${round.budget}`;
    if (fresh && round.count === 0) {
      this.transcript.replaceChildren();
      this.answerLine = undefined;
    }
    this.renderCards();
  }

  private renderCards(): void {
    const round = this.round;
    if (!round) return;
    const nodes: Node[] = [el('div', { className: 'label' }, 'Prepared questions')];
    for (const q of round.questions) {
      const used = round.asked.has(q.id);
      const card = el('button', { type: 'button', className: used ? 'card used' : 'card', disabled: used || this.busy },
        el('span', { className: 'tag' }, q.category), el('span', {}, q.text));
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
    if (done) this.answerLine.classList.remove('caret');
    this.transcript.scrollTop = this.transcript.scrollHeight;
  }

  showNotice(message: string): void {
    this.addLine('SYSTEM', 'notice', message);
  }

  setBusy(busy: boolean): void {
    this.busy = busy;
    this.input.disabled = busy;
    this.askButton.disabled = busy;
    this.renderCards();
    if (!busy) this.input.focus({ preventScroll: true });
  }
}
