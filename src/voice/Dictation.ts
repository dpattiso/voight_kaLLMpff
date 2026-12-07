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

  static get supported(): boolean {
    return typeof window !== 'undefined' && !!ctor();
  }

  get listening(): boolean {
    return !!this.rec;
  }

  start(handlers: DictationHandlers): void {
    const Ctor = ctor();
    if (!Ctor || this.rec) return;
    const rec = this.rec = new Ctor();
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
    };
    rec.onerror = (e) => { error = e.error; };
    rec.onend = () => {
      this.rec = undefined;
      handlers.onEnd(finalText.trim(), error);
    };
    rec.start();
  }

  stop(): void {
    this.rec?.stop();
  }
}
