import os from 'node:os';
import { AutoTokenizer, StyleTextToSpeech2Model } from '@huggingface/transformers';
import { KokoroTTS } from 'kokoro-js';
import { log } from './log';

// The neural voice runs here, in the game's own server process, not in the
// browser. Natively the model speaks about four times faster than real time
// on an ordinary laptop CPU; inside a browser tab the same model was several
// times slower than real time, which is useless for conversation.

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
/**
 * Full precision by default (about 325 MB, downloaded once on first use). The
 * small quantised version, 'q8', is a quarter the download but ran over three
 * times slower when measured.
 */
const dtype = () => (process.env.VK_VOICE_DTYPE || 'fp32') as 'fp32' | 'fp16' | 'q8' | 'q4' | 'q4f16';

/**
 * CPU threads the voice model may use. Left alone it takes every core, flat
 * out, for each sentence, alongside a game that is already working the
 * graphics chip hard. On a thin laptop that is a lot of heat for a small gain,
 * so by default it gets a quarter of the cores (at least two, at most four).
 */
export const voiceThreads = () => {
  const asked = Number(process.env.VK_VOICE_THREADS);
  if (asked >= 1) return Math.floor(asked);
  return Math.max(2, Math.min(4, Math.floor(os.cpus().length / 4)));
};

export type VoiceState = 'idle' | 'loading' | 'ready' | 'failed';

let state: VoiceState = 'idle';
let failure = '';
let tts: KokoroTTS | undefined;
let queue: Promise<unknown> = Promise.resolve();

export const voiceStatus = () => ({ state, error: failure });

/** Start loading the model if it is not loaded already. Returns at once. */
export function loadVoice(): void {
  if (state === 'loading' || state === 'ready') return;
  state = 'loading';
  failure = '';
  const threads = voiceThreads();
  const startedAt = performance.now();
  log('server', 'voice-loading', { dtype: dtype(), threads });
  // built by hand rather than with KokoroTTS.from_pretrained, which offers no way to limit threads
  Promise.all([
    StyleTextToSpeech2Model.from_pretrained(MODEL, {
      dtype: dtype(), device: 'cpu', session_options: { intraOpNumThreads: threads, interOpNumThreads: 1 },
    }),
    AutoTokenizer.from_pretrained(MODEL),
  ])
    .then(async ([net, tokenizer]) => {
      const model = new KokoroTTS(net as StyleTextToSpeech2Model, tokenizer);
      await model.generate('Ready.', { voice: 'af_heart' });   // the first run is slow: get it out of the way
      tts = model;
      state = 'ready';
      log('server', 'voice-ready', { seconds: Number(((performance.now() - startedAt) / 1000).toFixed(1)) });
    })
    .catch((err: unknown) => {
      failure = err instanceof Error ? err.message : String(err);
      state = 'failed';
      log('server', 'voice-failed', { message: failure });
      console.error('[vk] voice model failed to load:', err);
    });
}

export interface Speech {
  wav: Buffer;
  /** Length of the speech. */
  seconds: number;
  /** How long it took to produce. */
  synthMs: number;
}

/** 16-bit mono WAV. */
function toWav(samples: Float32Array, rate: number): Buffer {
  const out = Buffer.alloc(44 + samples.length * 2);
  out.write('RIFF', 0);
  out.writeUInt32LE(36 + samples.length * 2, 4);
  out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);          // PCM
  out.writeUInt16LE(1, 22);          // mono
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36);
  out.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    out.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return out;
}

export const isVoice = (voice: string): boolean => !!tts && voice in tts.voices;

/** Speak a line. Requests are answered one at a time, in the order they arrive. */
export function synthesize(text: string, voice: string, speed: number): Promise<Speech> {
  const job = queue.then(async () => {
    if (!tts) throw new Error('voice model not loaded');
    const started = performance.now();
    const audio = await tts.generate(text, { voice: voice as never, speed });
    const samples = audio.audio as Float32Array;
    const seconds = samples.length / audio.sampling_rate;
    const synthMs = performance.now() - started;
    log('server', 'speak', { voice, chars: text.length, audioS: Number(seconds.toFixed(1)), synthMs: Math.round(synthMs) });
    return { wav: toWav(samples, audio.sampling_rate), seconds, synthMs };
  });
  queue = job.catch(() => {});
  return job;
}
