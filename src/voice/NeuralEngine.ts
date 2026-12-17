import { EXAMINER_VOICE, TREMOR, wait, type Clip, type VoiceEngine, type VoiceSpec } from './types';

/** Which of the server's two voices made a piece of speech. */
export type NeuralVoice = 'scylla' | 'kokoro';

/**
 * Neural voice. The speech is synthesised by the game's server and sent back
 * as audio; this side only asks for it and plays it. The server has one of two
 * voices loaded (server/tts.ts): Scylla's Band, which is told how high and how
 * hard to say a line and does it, or Kokoro, which is not, so its pitch is
 * bent and its loudness set here as it plays.
 */
export class NeuralEngine implements VoiceEngine {
  /** Synthesis time divided by audio length for the most recent line. Below 1 keeps up with speech. */
  realTimeFactor = 0;
  /** The voice the server has loaded, once it has said. */
  voice: NeuralVoice = 'kokoro';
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
        const status = (await res.json()) as { state: string; error: string; engine?: NeuralVoice };
        if (status.engine) this.voice = status.engine;
        if (status.state === 'ready') break;
        if (status.state === 'failed') throw new Error(status.error || 'the voice model failed to load');
        onWait((performance.now() - started) / 1000);
        await wait(800);
      }
      await this.fetchSpeech('The quick test of a waiting voice.', EXAMINER_VOICE);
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

  private async fetchSpeech(text: string, spec: VoiceSpec): Promise<{ buffer: AudioBuffer; by: NeuralVoice }> {
    const res = await fetch('/api/speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // (how the line goes in each voice: the server uses the one it has loaded)
      body: JSON.stringify({ text, voice: spec.kokoro, speed: spec.rate, scylla: spec.scylla }),
    });
    if (!res.ok) throw new Error(`speech request failed (${res.status})`);
    const seconds = Number(res.headers.get('X-Audio-Seconds'));
    const synthMs = Number(res.headers.get('X-Synth-Ms'));
    if (seconds > 0) this.realTimeFactor = synthMs / (seconds * 1000);
    const by: NeuralVoice = res.headers.get('X-Voice-Engine') === 'scylla' ? 'scylla' : 'kokoro';
    this.voice = by;
    this.ctx ??= new AudioContext();
    return { buffer: await this.ctx.decodeAudioData(await res.arrayBuffer()), by };
  }

  prepare(text: string, spec: VoiceSpec): Clip {
    const spoken = text.trim();
    // the request goes out now, so the audio is usually back by the time it is played
    const audio = spoken ? this.fetchSpeech(spoken, spec) : Promise.reject(new Error('nothing to say'));
    audio.catch(() => {}); // handled in play()

    return {
      play: async (onProgress, signal) => {
        let buffer: AudioBuffer;
        let directed: boolean;
        try {
          const made = await audio;
          buffer = made.buffer;
          // (Scylla's Band was told how to say it, and has: nothing is left to do to it here but the shake)
          directed = made.by === 'scylla';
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
        source.detune.value = directed ? 0 : 600 * Math.log2(spec.pitch);
        // (how loud they are just now; and, wound up far enough, the shake in it: the pitch wavering, and the breath under it)
        const level = ctx.createGain();
        level.gain.value = directed ? 1 : (spec.gain ?? 1);
        source.connect(level).connect(ctx.destination);
        const tremor = spec.tremor ?? 0;
        let shake: OscillatorNode | undefined;
        if (tremor > 0.02) {
          shake = ctx.createOscillator();
          shake.frequency.value = TREMOR.hz * (0.92 + 0.16 * Math.random());
          const waver = ctx.createGain();
          waver.gain.value = TREMOR.cents * tremor;
          const swell = ctx.createGain();
          swell.gain.value = TREMOR.loud * tremor * level.gain.value;
          shake.connect(waver).connect(source.detune);
          shake.connect(swell).connect(level.gain);
          shake.start();
        }
        const duration = buffer.duration / Math.pow(2, source.detune.value / 1200);
        await new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            clearInterval(timer);
            signal?.removeEventListener('abort', abort);
            this.playing.delete(source);
            try {
              shake?.stop();
            } catch {
              /* never started */
            }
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
