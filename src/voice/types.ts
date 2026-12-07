/** How one speaker should sound. */
export interface VoiceSpec {
  gender: 'f' | 'm';
  /** 1 is neutral. */
  pitch: number;
  rate: number;
  /** Voice id for the neural engine. */
  kokoro: string;
}

/** One piece of speech, prepared ahead so playback can start without a gap. */
export interface Clip {
  /**
   * Speak it. onProgress reports how far through the text the speech is (0..1),
   * so the transcript can be revealed in step. Resolves when finished or aborted.
   */
  play(onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<void>;
}

export interface VoiceEngine {
  prepare(text: string, spec: VoiceSpec): Clip;
  /** Silence anything playing. */
  stop(): void;
}

export const EXAMINER_VOICE: VoiceSpec = { gender: 'm', pitch: 0.92, rate: 1.02, kokoro: 'am_michael' };

/** Resolves after ms, or at once when the signal aborts. */
export function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const id = setTimeout(done, ms);
    function done(): void {
      clearTimeout(id);
      signal?.removeEventListener('abort', done);
      resolve();
    }
    signal?.addEventListener('abort', done);
  });
}
