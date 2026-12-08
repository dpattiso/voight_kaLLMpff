import { wait, type Clip, type VoiceEngine, type VoiceSpec } from './types';

/**
 * Neural voice (Kokoro). The speech is synthesised by the game's server and
 * sent back as audio; this side only asks for it and plays it.
 */
export class KokoroEngine implements VoiceEngine {
  /** Synthesis time divided by audio length for the most recent line. Below 1 keeps up with speech. */
  realTimeFactor = 0;
  private ctx: AudioContext | undefined;
  private readonly playing = new Set<AudioBufferSourceNode>();
  private loading: Promise<void> | undefined;

  /**
   * Ask the server to load the voice model and wait until it is ready, then
   * speak one test line to see how fast it runs here. onWait reports the
   * seconds waited so far. Rejects if the model cannot be loaded.
   */
  load(onWait: (seconds: number) => void): Promise<void> {
    this.loading ??= (async () => {
      const started = performance.now();
      await fetch('/api/voice', { method: 'POST' });
      for (;;) {
        const res = await fetch('/api/voice');
        if (!res.ok) throw new Error(`voice status ${res.status}`);
        const status = (await res.json()) as { state: string; error: string };
        if (status.state === 'ready') break;
        if (status.state === 'failed') throw new Error(status.error || 'the voice model failed to load');
        onWait((performance.now() - started) / 1000);
        await wait(800);
      }
      await this.fetchSpeech('The quick test of a waiting voice.', 'af_heart', 1);
    })();
    // a failed load may be retried
    this.loading.catch(() => {
      this.loading = undefined;
    });
    return this.loading;
  }

  /** Browsers only allow audio after a user gesture: call this from a click. */
  unlock(): void {
    this.ctx ??= new AudioContext();
    void this.ctx.resume();
  }

  private async fetchSpeech(text: string, voice: string, speed: number): Promise<AudioBuffer> {
    const res = await fetch('/api/speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voice, speed }),
    });
    if (!res.ok) throw new Error(`speech request failed (${res.status})`);
    const seconds = Number(res.headers.get('X-Audio-Seconds'));
    const synthMs = Number(res.headers.get('X-Synth-Ms'));
    if (seconds > 0) this.realTimeFactor = synthMs / (seconds * 1000);
    this.ctx ??= new AudioContext();
    return this.ctx.decodeAudioData(await res.arrayBuffer());
  }

  prepare(text: string, spec: VoiceSpec): Clip {
    const spoken = text.trim();
    // the request goes out now, so the audio is usually back by the time it is played
    const audio = spoken
      ? this.fetchSpeech(spoken, spec.kokoro, spec.rate)
      : Promise.reject(new Error('nothing to say'));
    audio.catch(() => {}); // handled in play()

    return {
      play: async (onProgress, signal) => {
        let buffer: AudioBuffer;
        try {
          buffer = await audio;
        } catch {
          // no audio: keep the transcript moving without sound
          const ms = Math.max(450, text.length * 20);
          const t0 = performance.now();
          while (!signal?.aborted && performance.now() - t0 < ms) {
            onProgress?.((performance.now() - t0) / ms);
            await wait(30, signal);
          }
          onProgress?.(1);
          return;
        }
        if (signal?.aborted) return;
        this.unlock();
        const ctx = this.ctx!;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        // a little pitch character per speaker (also shifts tempo slightly)
        source.detune.value = 600 * Math.log2(spec.pitch);
        source.connect(ctx.destination);
        const duration = buffer.duration / Math.pow(2, source.detune.value / 1200);
        await new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            clearInterval(timer);
            signal?.removeEventListener('abort', abort);
            this.playing.delete(source);
            onProgress?.(1);
            resolve();
          };
          const abort = () => {
            try {
              source.stop();
            } catch {
              /* not started */
            }
            finish();
          };
          const startedAt = ctx.currentTime;
          const timer = setInterval(() => onProgress?.(Math.min(1, (ctx.currentTime - startedAt) / duration)), 40);
          source.onended = finish;
          signal?.addEventListener('abort', abort);
          this.playing.add(source);
          source.start();
        });
      },
    };
  }

  stop(): void {
    for (const s of this.playing) {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
    }
    this.playing.clear();
  }
}
