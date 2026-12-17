/** Minimal typing for the Web Speech recognition API, which TypeScript's DOM library omits. */
interface RecognitionResultEvent {
  resultIndex: number;
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

function ctor(): RecognitionCtor | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export interface DictationHandlers {
  /** Words heard so far, including unconfirmed ones. */
  onText(text: string): void;
  /** Listening has stopped. finalText is empty if nothing was heard. */
  onEnd(finalText: string, error?: string): void;
}

/**
 * How long nothing has to be heard, once something has been, before the question is taken to be over:
 * in milliseconds. Long enough to draw breath in, or to look for a word. (Left to itself the browser
 * calls it over after well under a second, and a question asked at a natural pace was cut off in the
 * middle and sent as it stood.)
 */
export const PAUSE_ENDS = 2600;
/** How long it listens for a first word before giving up. */
export const NOTHING_HEARD = 9000;
/** What cannot be got round by listening again: there is no microphone to be had. */
const FATAL = new Set(['not-allowed', 'service-not-allowed', 'audio-capture', 'network', 'language-not-supported']);

/** Ask a question by voice, using the browser's speech recognition (Chrome and Edge). */
export class Dictation {
  private rec: Recognition | undefined;
  private giveUp: ReturnType<typeof setTimeout> | undefined;
  private finishNow: (() => void) | undefined;
  private useNow: (() => void) | undefined;

  static get supported(): boolean {
    return typeof window !== 'undefined' && !!ctor();
  }

  get listening(): boolean {
    return !!this.rec;
  }

  start(handlers: DictationHandlers): void {
    const Ctor = ctor();
    if (!Ctor || this.rec) return;
    // The browser does not always say when listening has failed: a microphone
    // that is missing, muted or waiting on a permission prompt can leave it
    // silent for good. So this ends the session itself, once, however it ends.
    let ended = false;
    /** What has been heard and settled, over however many times the browser has had to be set listening again. */
    let heard = '';
    /** What is being heard now and may yet change. */
    let hearing = '';
    const said = () => `${heard} ${hearing}`.replace(/\s+/g, ' ').trim();
    const finish = (text: string, reason?: string) => {
      if (ended) return;
      ended = true;
      clearTimeout(this.giveUp);
      const rec = this.rec;
      this.rec = undefined;
      this.finishNow = this.useNow = undefined;
      try {
        rec?.abort();
      } catch {
        /* already gone */
      }
      handlers.onEnd(text, reason);
    };
    this.finishNow = () => finish('', 'cancelled');
    this.useNow = () => finish(said());
    // It is over when nothing has been heard for a while: a long while before the first word, and a
    // pause's length after it. (It is this that says so, and not the browser: see PAUSE_ENDS.)
    const wait = () => {
      clearTimeout(this.giveUp);
      const anything = said();
      this.giveUp = setTimeout(
        () => finish(said(), said() ? undefined : 'no-speech'),
        anything ? PAUSE_ENDS : NOTHING_HEARD,
      );
    };
    /** Times running the browser has stopped listening as soon as it was set to, having heard nothing. */
    let balked = 0;
    const listen = () => {
      const rec = (this.rec = new Ctor());
      const began = Date.now();
      const had = said();
      rec.lang = 'en-US';
      rec.interimResults = true;
      // (it goes on listening through a pause, and is stopped from here when the pause has been long enough)
      rec.continuous = true;
      let error: string | undefined;
      rec.onresult = (e) => {
        hearing = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) heard += ` ${r[0].transcript}`;
          else hearing += r[0].transcript;
        }
        handlers.onText(said());
        wait(); // still hearing something: keep going
      };
      rec.onerror = (e) => {
        error = e.error;
      };
      rec.onend = () => {
        if (ended || this.rec !== rec) return;
        // (what was being heard when it stopped is as settled as it will get)
        heard = said();
        hearing = '';
        if (error && FATAL.has(error)) return finish(heard, error);
        // (one that will not listen at all is not asked for ever)
        balked = heard === had && Date.now() - began < 300 ? balked + 1 : 0;
        if (balked >= 4) return finish(heard, heard ? undefined : (error ?? 'failed'));
        // The browser has stopped listening of its own accord, as some do at the first pause whatever they
        // are told. The question is not over until the pause has been long enough: listen again.
        try {
          listen();
        } catch {
          finish(heard, heard ? undefined : (error ?? 'failed'));
        }
      };
      rec.start();
    };
    wait();
    try {
      listen();
    } catch {
      finish('', 'failed');
    }
  }

  /** Stop listening and use whatever was heard. */
  stop(): void {
    this.useNow?.();
  }

  /** Give up at once, whether or not the browser ever answers. Nothing heard is used. */
  cancel(): void {
    this.finishNow?.();
  }
}
