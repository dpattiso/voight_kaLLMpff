import { BrowserEngine } from './BrowserEngine';
import { NeuralEngine } from './NeuralEngine';
import { SilentEngine } from './SilentEngine';
import type { Clip, VoiceEngine, VoiceSpec } from './types';

export type VoiceMode = 'off' | 'browser' | 'neural';
export const VOICE_MODES: VoiceMode[] = ['off', 'browser', 'neural'];

const STORAGE_KEY = 'vk-voice';

/** Slower than this and speech would lag the conversation, so the browser voice is used instead. */
const MAX_REAL_TIME_FACTOR = 0.9;

/**
 * Chooses which engine speaks. In neural mode the browser voice covers for the
 * model while it loads, and takes over, saying so, if the model cannot be used.
 */
export class Voice implements VoiceEngine {
  mode: VoiceMode;
  /** Short description of what is happening, for the interface. */
  status = '';
  /** True when the voice being heard is not the one that was asked for. */
  fallback = false;
  onStatus: (status: string) => void = () => {};
  private readonly silent = new SilentEngine();
  private readonly browser = BrowserEngine.supported ? new BrowserEngine() : undefined;
  private readonly neural = new NeuralEngine();
  private neuralReady = false;
  private neuralFailed = '';
  private activated = false;

  constructor() {
    const saved = (() => {
      try {
        return localStorage.getItem(STORAGE_KEY);
      } catch {
        return null;
      }
    })();
    this.mode = VOICE_MODES.includes(saved as VoiceMode) ? (saved as VoiceMode) : 'neural';
  }

  /** Call from a user gesture: lets audio play and starts loading the neural voice if it is wanted. */
  activate(): void {
    this.neural.unlock();
    if (this.activated) return;
    this.activated = true;
    this.setMode(this.mode);
  }

  /** explicit: the user picked this mode just now, so try the neural voice again even if it failed before. */
  setMode(mode: VoiceMode, explicit = false): void {
    this.mode = mode;
    if (explicit && mode === 'neural' && !this.neuralReady) this.neuralFailed = '';
    try {
      localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      /* not persisted */
    }
    this.stop();
    if (mode === 'off') return this.report('Voice off');
    if (mode === 'browser')
      return this.report(this.browser ? 'Browser voice' : 'No browser voice available', !this.browser);
    if (this.neuralReady) return this.report(this.named());
    if (this.neuralFailed)
      return this.report(`NOT the neural voice: ${this.neuralFailed}. Using the browser voice.`, true);
    this.report('Neural voice loading; browser voice until then', true);
    this.neural
      .load((seconds) => {
        if (this.mode !== 'neural' || this.neuralReady) return;
        // (only Kokoro fetches itself on first use: Scylla's Band was fetched when it was installed)
        const first = seconds > 20 && this.neural.voice === 'kokoro' ? ' (first use downloads about 325 MB)' : '';
        this.report(`Neural voice loading, ${Math.round(seconds)} s${first}; browser voice until then`, true);
      })
      .then(() => {
        if (this.neural.realTimeFactor > MAX_REAL_TIME_FACTOR) {
          this.neuralFailed = `it runs at ${this.neural.realTimeFactor.toFixed(1)}x real time here, too slow to converse`;
          if (this.mode === 'neural')
            this.report(`NOT the neural voice: ${this.neuralFailed}. Using the browser voice.`, true);
          return;
        }
        this.neuralReady = true;
        if (this.mode === 'neural') this.report(this.named());
      })
      .catch((err: unknown) => {
        this.neuralFailed = err instanceof Error ? err.message : 'it could not be loaded';
        console.warn('[vk] neural voice failed to load:', err);
        if (this.mode === 'neural')
          this.report(`NOT the neural voice: ${this.neuralFailed}. Using the browser voice.`, true);
      });
  }

  /** The neural voice by name, since there are two and they are not alike. */
  private named(): string {
    return this.neural.voice === 'scylla' ? "Neural voice (Scylla's Band)" : 'Neural voice (Kokoro)';
  }

  private report(status: string, fallback = false): void {
    this.status = status;
    this.fallback = fallback;
    this.onStatus(status);
  }

  private get engine(): VoiceEngine {
    if (this.mode === 'off') return this.silent;
    if (this.mode === 'neural' && this.neuralReady) return this.neural;
    return this.browser ?? this.silent;
  }

  prepare(text: string, spec: VoiceSpec): Clip {
    return this.engine.prepare(text, spec);
  }

  stop(): void {
    this.browser?.stop();
    this.neural.stop();
  }
}
