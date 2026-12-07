/// <reference lib="webworker" />
import { env } from '@huggingface/transformers';
import { KokoroTTS } from 'kokoro-js';

// Runs the neural voice off the main thread so synthesis never stalls rendering.

export type WorkerRequest =
  | { type: 'load' }
  | { type: 'generate'; id: number; text: string; voice: string; speed: number };

export type WorkerResponse =
  | { type: 'progress'; fraction: number }
  | { type: 'ready'; realTimeFactor: number; threads: number }
  | { type: 'error'; message: string }
  | { type: 'audio'; id: number; samples: Float32Array; rate: number; synthMs: number }
  | { type: 'failed'; id: number; message: string };

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const post = (msg: WorkerResponse, transfer: Transferable[] = []) => (self as DedicatedWorkerGlobalScope).postMessage(msg, transfer);

let tts: KokoroTTS | undefined;
let benchmark = { realTimeFactor: 0, threads: 1 };

/** Synthesis time over audio length for a short phrase, after one warm-up run. */
async function measure(model: KokoroTTS): Promise<number> {
  const phrase = 'The quick test of a waiting voice.';
  await model.generate(phrase, { voice: 'af_heart' });
  const started = performance.now();
  const audio = await model.generate(phrase, { voice: 'af_heart' });
  return (performance.now() - started) / ((audio.audio.length / audio.sampling_rate) * 1000);
}
let chain: Promise<unknown> = Promise.resolve();

async function load(): Promise<void> {
  if (tts) return post({ type: 'ready', ...benchmark });
  // Threads need a cross-origin isolated page; without it the model runs on one.
  const threads = self.crossOriginIsolated ? Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 2)) : 1;
  const wasm = env.backends.onnx.wasm;
  if (wasm) wasm.numThreads = threads;
  const files = new Map<string, { loaded: number; total: number }>();
  try {
    tts = await KokoroTTS.from_pretrained(MODEL, {
      dtype: 'q8',
      device: 'wasm',     // the GPU is busy drawing the scene
      progress_callback: (p) => {
        if (p.status !== 'progress') return;
        files.set(p.file, { loaded: p.loaded, total: p.total });
        let loaded = 0, total = 0;
        for (const f of files.values()) { loaded += f.loaded; total += f.total; }
        if (total > 0) post({ type: 'progress', fraction: loaded / total });
      },
    });
    benchmark = { realTimeFactor: await measure(tts), threads };
    post({ type: 'ready', ...benchmark });
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
}

async function generate(id: number, text: string, voice: string, speed: number): Promise<void> {
  if (!tts) return post({ type: 'failed', id, message: 'voice model not loaded' });
  try {
    const started = performance.now();
    const audio = await tts.generate(text, { voice: voice as never, speed });
    const samples = audio.audio as Float32Array;
    post({ type: 'audio', id, samples, rate: audio.sampling_rate, synthMs: performance.now() - started }, [samples.buffer]);
  } catch (err) {
    post({ type: 'failed', id, message: err instanceof Error ? err.message : String(err) });
  }
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  // one job at a time, in order
  chain = chain.then(() => (msg.type === 'load' ? load() : generate(msg.id, msg.text, msg.voice, msg.speed)));
};
