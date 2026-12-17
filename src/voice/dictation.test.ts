import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Dictation, NOTHING_HEARD, PAUSE_ENDS } from './Dictation';

/** The browser's listening, as far as the game uses it: made to hear what a test says it hears. */
class FakeRecognition {
  static made: FakeRecognition[] = [];
  /** If set, starting to listen fails at once with this (a microphone that was refused, say). */
  static refuses: string | undefined;
  lang = '';
  interimResults = false;
  continuous = false;
  onresult: ((e: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  private settled: string[] = [];
  stopped = false;
  constructor() {
    FakeRecognition.made.push(this);
  }
  start(): void {
    const refuses = FakeRecognition.refuses;
    if (refuses)
      queueMicrotask(() => {
        this.onerror?.({ error: refuses });
        this.end();
      });
  }
  stop(): void {
    this.end();
  }
  abort(): void {
    this.end();
  }
  /** It hears this: settled, or still being made out. */
  hears(text: string, final = true): void {
    const results = [...this.settled, text].map((transcript, i, all) =>
      Object.assign([{ transcript }], { isFinal: final || i < all.length - 1 }),
    );
    if (final) this.settled.push(text);
    this.onresult?.({ resultIndex: results.length - 1, results });
  }
  /** It stops listening of its own accord. */
  end(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.onend?.();
  }
}
const latest = () => FakeRecognition.made[FakeRecognition.made.length - 1];

function listening() {
  const shown: string[] = [];
  const ended: Array<{ text: string; error?: string }> = [];
  const dictation = new Dictation();
  dictation.start({ onText: (text) => shown.push(text), onEnd: (text, error) => ended.push({ text, error }) });
  return { dictation, shown, ended };
}

describe('asking a question aloud', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeRecognition.made = [];
    FakeRecognition.refuses = undefined;
    vi.stubGlobal('window', { SpeechRecognition: FakeRecognition });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('is not over at the first pause: only when nothing has been heard for a good while', () => {
    const { dictation, shown, ended } = listening();
    expect(latest().continuous).toBe(true);
    latest().hears('You find a wallet on the stairs');
    // (a breath, and a look for the next word: a second and a half)
    vi.advanceTimersByTime(1500);
    expect(ended).toHaveLength(0);
    expect(dictation.listening).toBe(true);
    latest().hears(' with a month of pay in it', false);
    latest().hears(' with a month of pay in it. What do you do?');
    vi.advanceTimersByTime(PAUSE_ENDS - 100);
    expect(ended).toHaveLength(0);
    vi.advanceTimersByTime(200);
    expect(ended).toEqual([
      { text: 'You find a wallet on the stairs with a month of pay in it. What do you do?', error: undefined },
    ]);
    expect(shown.at(-1)).toBe(ended[0].text);
    expect(dictation.listening).toBe(false);
    expect(PAUSE_ENDS).toBeGreaterThanOrEqual(2000);
  });

  it('listens again when the browser stops at a pause of its own accord, and keeps what was heard', () => {
    const { ended } = listening();
    const first = latest();
    first.hears('Tell me about the street you grew up on');
    first.end();
    expect(ended).toHaveLength(0);
    expect(latest()).not.toBe(first);
    vi.advanceTimersByTime(1200);
    latest().hears('and what you could see from the door');
    vi.advanceTimersByTime(PAUSE_ENDS + 50);
    expect(ended).toEqual([
      { text: 'Tell me about the street you grew up on and what you could see from the door', error: undefined },
    ]);
  });

  it('gives up when nothing is heard at all, and says so', () => {
    const { ended } = listening();
    vi.advanceTimersByTime(NOTHING_HEARD - 100);
    expect(ended).toHaveLength(0);
    vi.advanceTimersByTime(200);
    expect(ended).toEqual([{ text: '', error: 'no-speech' }]);
  });

  it('ends at once when there is no microphone to be had, and does not ask again', async () => {
    FakeRecognition.refuses = 'not-allowed';
    const { ended } = listening();
    await vi.advanceTimersByTimeAsync(10);
    expect(ended).toEqual([{ text: '', error: 'not-allowed' }]);
    expect(FakeRecognition.made).toHaveLength(1);
  });

  it('does not go on for ever asking a browser that will not listen', async () => {
    FakeRecognition.refuses = 'aborted';
    const { ended } = listening();
    await vi.advanceTimersByTimeAsync(50);
    expect(ended).toHaveLength(1);
    expect(ended[0].text).toBe('');
    expect(FakeRecognition.made.length).toBeLessThan(8);
  });

  it('can be cancelled, and then nothing that was heard is used', () => {
    const { dictation, ended } = listening();
    latest().hears('You find a');
    dictation.cancel();
    expect(ended).toEqual([{ text: '', error: 'cancelled' }]);
    vi.advanceTimersByTime(PAUSE_ENDS * 2);
    expect(ended).toHaveLength(1);
  });
});
