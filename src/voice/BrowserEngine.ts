import { wait, type Clip, type VoiceEngine, type VoiceSpec } from './types';

const FEMALE =
  /female|zira|aria|jenny|samantha|susan|hazel|sonia|libby|michelle|emma|ava|allison|karen|moira|tessa|victoria|fiona|catherine|linda|heather/i;
const MALE =
  /\bmale|david|mark|guy|george|ryan|daniel|alex|fred|tom|brian|eric|james|richard|sean|thomas|christopher|roger|oliver|arthur/i;

/** The browser's built-in speech synthesis. Instant and free; quality depends on the system voices. */
export class BrowserEngine implements VoiceEngine {
  private voices: SpeechSynthesisVoice[] = [];

  static get supported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  constructor() {
    const load = () => {
      this.voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en'));
    };
    load();
    speechSynthesis.addEventListener('voiceschanged', load);
  }

  /** Pick a system voice of the right gender, varied by the speaker so characters differ. */
  private pick(spec: VoiceSpec): SpeechSynthesisVoice | undefined {
    const wanted = this.voices.filter((v) => (spec.gender === 'f' ? FEMALE : MALE).test(v.name));
    const pool = wanted.length ? wanted : this.voices;
    if (!pool.length) return undefined;
    let h = 0;
    for (const ch of spec.kokoro) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return pool[h % pool.length];
  }

  prepare(text: string, spec: VoiceSpec): Clip {
    const voice = this.pick(spec);
    return {
      play: (onProgress, signal) =>
        new Promise<void>((resolve) => {
          if (signal?.aborted || !text.trim()) return resolve();
          const u = new SpeechSynthesisUtterance(text);
          if (voice) u.voice = voice;
          u.lang = voice?.lang ?? 'en-US';
          u.pitch = Math.min(2, Math.max(0, spec.pitch));
          u.rate = Math.min(2, Math.max(0.5, spec.rate));
          // (the browser's own voices are at full volume as they come: louder is not to be had, quieter is)
          u.volume = Math.min(1, Math.max(0.3, (spec.gain ?? 1) / 1.4 + 0.29));
          let finished = false;
          let sawBoundary = false;
          const finish = () => {
            if (finished) return;
            finished = true;
            signal?.removeEventListener('abort', cancel);
            onProgress?.(1);
            resolve();
          };
          const cancel = () => {
            speechSynthesis.cancel();
            finish();
          };
          u.onboundary = (e) => {
            sawBoundary = true;
            onProgress?.(Math.min(1, (e.charIndex + (e.charLength || 0)) / text.length));
          };
          u.onend = finish;
          u.onerror = finish;
          signal?.addEventListener('abort', cancel);
          speechSynthesis.speak(u);
          // Some voices never report word boundaries: estimate progress from time instead.
          void (async () => {
            const estimate = (text.length / (15 * u.rate)) * 1000;
            const started = performance.now();
            while (!finished) {
              if (!sawBoundary) onProgress?.(Math.min(0.97, (performance.now() - started) / estimate));
              await wait(60);
              // safety net for engines that drop the end event
              if (performance.now() - started > estimate * 3 + 4000) finish();
            }
          })();
        }),
    };
  }

  stop(): void {
    speechSynthesis.cancel();
  }
}
