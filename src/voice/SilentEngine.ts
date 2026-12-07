import { wait, type Clip, type VoiceEngine } from './types';

const MS_PER_CHAR = 20;

/** No sound: paces the transcript as if the words were being spoken. */
export class SilentEngine implements VoiceEngine {
  prepare(text: string): Clip {
    return {
      async play(onProgress, signal) {
        const duration = Math.max(450, text.length * MS_PER_CHAR);
        const started = performance.now();
        while (!signal?.aborted) {
          const f = Math.min(1, (performance.now() - started) / duration);
          onProgress?.(f);
          if (f >= 1) break;
          await wait(30, signal);
        }
      },
    };
  }

  stop(): void {}
}
