import { BrowserEngine } from './BrowserEngine';
import { KokoroEngine } from './KokoroEngine';
import { SilentEngine } from './SilentEngine';
import type { Clip, VoiceEngine, VoiceSpec } from './types';

export type VoiceMode = 'off' | 'browser' | 'neural';
export const VOICE_MODES: VoiceMode[] = ['off', 'browser', 'neural'];

const STORAGE_KEY = 'vk-voice';
/** Remembers that the neural voice was too slow on this device, to skip the download and test next time. */
const SLOW_KEY = 'vk-voice-neural-slow';

/** Slower than this and speech would lag the conversation, so the browser voice is used instead. */
const MAX_REAL_TIME_FACTOR = 0.9;

/**
 * Chooses which engine speaks. In neural mode the browser voice covers for the
 * model while it downloads, and takes over again if the model cannot load.
 */
export class Voice implements VoiceEngine {
  mode: VoiceMode;
  /** Short description of what is happening, for the interface. */
  status = '';
  onStatus: (status: string) => void = () => {};
  private readonly silent = new SilentEngine();
  private readonly browser = BrowserEngine.supported ? new BrowserEngine() : undefined;
  private readonly kokoro = new KokoroEngine();
  private neuralReady = false;
  private neuralFailed = false;
  private activated = false;

  constructor() {
    const saved = (() => { try { return localStorage.getItem(STORAGE_KEY); } catch { return null; } })();
    this.mode = VOICE_MODES.includes(saved as VoiceMode) ? (saved as VoiceMode) : 'neural';
  }

  /** Call from a user gesture: lets audio play and starts any model download. */
  activate(): void {
    this.kokoro.unlock();
    if (this.activated) return;
    this.activated = true;
    this.setMode(this.mode);
  }

  /** explicit: the user picked this mode just now, so retry the neural voice even if it was slow before. */
  setMode(mode: VoiceMode, explicit = false): void {
    this.mode = mode;
    if (explicit && mode === 'neural' && !this.neuralReady) {
      this.neuralFailed = false;
      try { localStorage.removeItem(SLOW_KEY); } catch { /* ignore */ }
    } else if (mode === 'neural' && !this.neuralReady && !this.neuralFailed) {
      try { this.neuralFailed = localStorage.getItem(SLOW_KEY) === '1'; } catch { /* ignore */ }
    }
    try { localStorage.setItem(STORAGE_KEY, mode); } catch { /* not persisted */ }
    this.stop();
    if (mode === 'off') return this.report('Voice off');
    if (mode === 'browser') return this.report(this.browser ? 'Browser voice' : 'No browser voice available');
    if (this.neuralReady) return this.report('Neural voice ready');
    if (this.neuralFailed) return this.report('Neural voice too slow here, using browser voice. Pick it again to retry.');
    this.report('Neural voice: loading…');
    this.kokoro.load((f) => { if (this.mode === 'neural' && !this.neuralReady) this.report(f < 0.995 ? `Neural voice: downloading ${Math.round(f * 100)}%` : 'Neural voice: checking speed…'); })
      .then(() => {
        if (this.kokoro.realTimeFactor > MAX_REAL_TIME_FACTOR) {
          this.neuralFailed = true;
          try { localStorage.setItem(SLOW_KEY, '1'); } catch { /* ignore */ }
          console.warn(`[vk] neural voice too slow here: ${this.kokoro.realTimeFactor.toFixed(1)}x real time on ${this.kokoro.threads} thread(s)`);
          if (this.mode === 'neural') this.report('Neural voice too slow on this device, using browser voice');
          return;
        }
        this.neuralReady = true;
        if (this.mode === 'neural') this.report('Neural voice ready');
      })
      .catch((err: unknown) => {
        this.neuralFailed = true;
        console.warn('[vk] neural voice failed to load:', err);
        if (this.mode === 'neural') this.report('Neural voice unavailable, using browser voice');
      });
  }

  private report(status: string): void {
    this.status = status;
    this.onStatus(status);
  }

  private get engine(): VoiceEngine {
    if (this.mode === 'off') return this.silent;
    if (this.mode === 'neural' && this.neuralReady) return this.kokoro;
    return this.browser ?? this.silent;
  }

  prepare(text: string, spec: VoiceSpec): Clip {
    return this.engine.prepare(text, spec);
  }

  stop(): void {
    this.browser?.stop();
    this.kokoro.stop();
  }
}
