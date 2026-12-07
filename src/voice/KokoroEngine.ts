import type { WorkerRequest, WorkerResponse } from './kokoro.worker';
import { wait, type Clip, type VoiceEngine, type VoiceSpec } from './types';

interface Audio {
  samples: Float32Array;
  rate: number;
  synthMs: number;
}

/**
 * Neural voice (Kokoro, 82M parameters) running locally in a worker. The model
 * is a one-time download of roughly 90 MB, cached by the browser afterwards.
 */
export class KokoroEngine implements VoiceEngine {
  /** Synthesis time divided by audio length for the most recent clip. Below 1 keeps up with speech. */
  realTimeFactor = 0;
  /** CPU threads the model is using. */
  threads = 1;
  private worker: Worker | undefined;
  private ctx: AudioContext | undefined;
  private nextId = 1;
  private readonly jobs = new Map<number, { resolve: (a: Audio) => void; reject: (e: Error) => void }>();
  private readonly playing = new Set<AudioBufferSourceNode>();
  private loading: Promise<void> | undefined;

  /** Start (or join) the model download. onProgress gets 0..1. */
  load(onProgress: (fraction: number) => void): Promise<void> {
    this.loading ??= new Promise<void>((resolve, reject) => {
      const worker = new Worker(new URL('./kokoro.worker.ts', import.meta.url), { type: 'module' });
      this.worker = worker;
      worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
        const msg = e.data;
        if (msg.type === 'progress') onProgress(msg.fraction);
        else if (msg.type === 'ready') {
          this.realTimeFactor = msg.realTimeFactor;
          this.threads = msg.threads;
          resolve();
        }
        else if (msg.type === 'error') reject(new Error(msg.message));
        else if (msg.type === 'audio') {
          this.realTimeFactor = msg.synthMs / ((msg.samples.length / msg.rate) * 1000);
          this.jobs.get(msg.id)?.resolve(msg);
          this.jobs.delete(msg.id);
        } else {
          this.jobs.get(msg.id)?.reject(new Error(msg.message));
          this.jobs.delete(msg.id);
        }
      };
      worker.onerror = (e) => reject(new Error(e.message || 'voice worker failed'));
      worker.postMessage({ type: 'load' } satisfies WorkerRequest);
    });
    return this.loading;
  }

  /** Browsers only allow audio after a user gesture: call this from a click. */
  unlock(): void {
    this.ctx ??= new AudioContext();
    void this.ctx.resume();
  }

  prepare(text: string, spec: VoiceSpec): Clip {
    const spoken = text.trim();
    // synthesis starts now, so the clip is usually ready by the time it is played
    const audio = spoken && this.worker
      ? new Promise<Audio>((resolve, reject) => {
        const id = this.nextId++;
        this.jobs.set(id, { resolve, reject });
        this.worker!.postMessage({ type: 'generate', id, text: spoken, voice: spec.kokoro, speed: spec.rate } satisfies WorkerRequest);
      })
      : Promise.reject(new Error('nothing to say'));
    audio.catch(() => {});   // handled in play()

    return {
      play: async (onProgress, signal) => {
        let clip: Audio;
        try {
          clip = await audio;
        } catch {
          // synthesis failed: keep the transcript moving without sound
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
        const buffer = ctx.createBuffer(1, clip.samples.length, clip.rate);
        buffer.copyToChannel(clip.samples as Float32Array<ArrayBuffer>, 0);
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
          const abort = () => { try { source.stop(); } catch { /* not started */ } finish(); };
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
    for (const s of this.playing) { try { s.stop(); } catch { /* already stopped */ } }
    this.playing.clear();
  }
}
