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

/** Ask a question by voice, using the browser's speech recognition (Chrome and Edge). */
export class Dictation {
  private rec: Recognition | undefined;
  private giveUp: ReturnType<typeof setTimeout> | undefined;
  private finishNow: (() => void) | undefined;

  static get supported(): boolean {
    return typeof window !== 'undefined' && !!ctor();
  }

  get listening(): boolean {
    return !!this.rec;
  }

  start(handlers: DictationHandlers): void {
    const Ctor = ctor();
    if (!Ctor || this.rec) return;
    const rec = (this.rec = new Ctor());
    // The browser does not always say when listening has failed: a microphone
    // that is missing, muted or waiting on a permission prompt can leave it
    // silent for good. So this ends the session itself, once, however it ends.
    let ended = false;
    const finish = (text: string, reason?: string) => {
      if (ended) return;
      ended = true;
      clearTimeout(this.giveUp);
      if (this.rec === rec) this.rec = undefined;
      this.finishNow = undefined;
      handlers.onEnd(text, reason);
    };
    this.finishNow = () => finish('', 'cancelled');
    const armGiveUp = () => {
      clearTimeout(this.giveUp);
      this.giveUp = setTimeout(() => {
        rec.abort();
        finish(finalText.trim(), finalText ? undefined : 'no-speech');
      }, 9000);
    };
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.continuous = false;
    let finalText = '';
    let error: string | undefined;
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else interim += r[0].transcript;
      }
      handlers.onText((finalText + interim).trim());
      armGiveUp(); // still hearing something: keep going
    };
    rec.onerror = (e) => {
      error = e.error;
    };
    rec.onend = () => finish(finalText.trim(), error);
    armGiveUp();
    try {
      rec.start();
    } catch {
      finish('', 'failed');
    }
  }

  /** Stop listening and use whatever was heard. */
  stop(): void {
    this.rec?.stop();
  }

  /** Give up at once, whether or not the browser ever answers. Nothing heard is used. */
  cancel(): void {
    const rec = this.rec;
    this.finishNow?.();
    try {
      rec?.abort();
    } catch {
      /* already gone */
    }
  }
}
