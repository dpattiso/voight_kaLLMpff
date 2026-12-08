import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { ADVERT_LINES, ADVERT_VOICE } from '../src/audio/adverts';
import { QUESTION_BANK } from '../src/game/questions';
import { EXAMINER_VOICE } from '../src/voice/types';
import { CHARACTERS } from './characters';
import { log } from './log';

// The neural voice runs in the game's server, not in the browser, on a worker
// thread of its own (see tts-worker.mjs).
//
// Speech is the most expensive thing the game does, and on a laptop that is
// also drawing the scene it can run slower than real time. So the lines that
// never change, the examiner's prepared questions, are kept as audio files
// once spoken and never synthesised again; `npm run voices` makes them all
// ahead of time.

/**
 * Full precision by default (about 325 MB, downloaded once on first use). The
 * small quantised version, 'q8', is a quarter the download but ran over three
 * times slower when measured.
 */
const dtype = () => process.env.VK_VOICE_DTYPE || 'fp32';

/**
 * CPU threads the voice model may use: two, unless VK_VOICE_THREADS says
 * otherwise. More is quicker for a sentence or two and slower over an
 * interview. Measured on the laptop this was written on, with the game
 * running: two threads make speech in a steady 0.55 of the time it takes to
 * say, indefinitely. Four manage 0.4 for half a minute, by which time the heat
 * of them on top of the game has the machine slowing its processor to a third
 * of its speed to protect itself, and speech then takes one and a half times
 * as long to make as to say. (node scripts/voice-bench.mjs measures it.)
 */
export const voiceThreads = () => {
  const asked = Number(process.env.VK_VOICE_THREADS);
  if (asked >= 1) return Math.floor(asked);
  return Math.min(2, os.cpus().length);
};

export type VoiceState = 'idle' | 'loading' | 'ready' | 'failed';

export interface Speech {
  wav: Buffer;
  /** Length of the speech. */
  seconds: number;
  /** How long it took to produce. 0 when it came from the saved files. */
  synthMs: number;
  cached: boolean;
}

interface Job {
  id: number;
  text: string;
  voice: string;
  speed: number;
  /** Speech someone is waiting to hear goes ahead of speech being made in advance. */
  urgent: boolean;
  resolve: (s: Speech) => void;
  reject: (e: Error) => void;
}

let state: VoiceState = 'idle';
let failure = '';
let worker: Worker | undefined;
let voices = new Set<string>();
let nextId = 1;
let running: Job | undefined;
const waiting: Job[] = [];

// ---------- saved audio for the lines that never change ----------
const CACHE_DIR = path.resolve('voice-cache');

/** Every prepared question the examiner can ask: the bank, and each subject's own. */
export const PREPARED_LINES: string[] = [
  ...QUESTION_BANK.map((q) => q.text),
  ...CHARACTERS.flatMap((c) => c.interview),
];
const prepared = new Set(PREPARED_LINES);

const cacheFile = (text: string, voice: string, speed: number) =>
  path.join(
    CACHE_DIR,
    `${createHash('sha1')
      .update(`${dtype()}|${voice}|${speed.toFixed(2)}|${text}`)
      .digest('hex')}.wav`,
  );

/**
 * A saved line is worth keeping only if it will be asked for again: prepared
 * questions in the examiner's voice, and what the advertising barge announces.
 */
const isKept = (text: string, voice: string) =>
  (prepared.has(text) && voice === EXAMINER_VOICE.kokoro) ||
  (ADVERT_LINES.includes(text) && voice === ADVERT_VOICE.kokoro);

/** Length of a 16-bit mono WAV, from its header. */
const wavSeconds = (wav: Buffer) => (wav.length - 44) / 2 / wav.readUInt32LE(24);

// ---------- the worker ----------
export const voiceStatus = () => ({ state, error: failure, precompute: { ...precompute } });
export const isVoice = (voice: string): boolean => voices.has(voice);

/** Start loading the model if it is not loaded already. Returns at once. */
export function loadVoice(): void {
  if (state === 'loading' || state === 'ready') return;
  state = 'loading';
  failure = '';
  const threads = voiceThreads();
  const startedAt = performance.now();
  log('server', 'voice-loading', { dtype: dtype(), threads });
  const w = (worker = new Worker(path.resolve('server/tts-worker.mjs'), { workerData: { dtype: dtype(), threads } }));
  const fail = (message: string) => {
    failure = message;
    state = 'failed';
    worker = undefined;
    log('server', 'voice-failed', { message });
    console.error('[vk] voice model failed:', message);
    for (const job of [running, ...waiting.splice(0)]) job?.reject(new Error(message));
    running = undefined;
  };
  w.on(
    'message',
    (msg: {
      type: string;
      id?: number;
      voices?: string[];
      message?: string;
      wav?: ArrayBuffer;
      seconds?: number;
      synthMs?: number;
    }) => {
      if (msg.type === 'ready') {
        voices = new Set(msg.voices);
        state = 'ready';
        log('server', 'voice-ready', { seconds: Number(((performance.now() - startedAt) / 1000).toFixed(1)) });
        pump();
      } else if (msg.type === 'failed') {
        fail(msg.message ?? 'the voice model failed to load');
      } else if (running && msg.id === running.id) {
        const job = running;
        running = undefined;
        if (msg.type === 'spoken' && msg.wav) {
          const wav = Buffer.from(msg.wav);
          const seconds = msg.seconds ?? wavSeconds(wav);
          const synthMs = msg.synthMs ?? 0;
          log('server', 'speak', {
            voice: job.voice,
            chars: job.text.length,
            audioS: Number(seconds.toFixed(1)),
            synthMs: Math.round(synthMs),
            urgent: job.urgent,
            waiting: waiting.length,
          });
          if (isKept(job.text, job.voice)) {
            try {
              mkdirSync(CACHE_DIR, { recursive: true });
              writeFileSync(cacheFile(job.text, job.voice, job.speed), wav);
            } catch (err) {
              console.warn('[vk] could not save speech:', err);
            }
          }
          job.resolve({ wav, seconds, synthMs, cached: false });
        } else {
          job.reject(new Error(msg.message ?? 'speech failed'));
        }
        pump();
      }
    },
  );
  w.on('error', (err: Error) => fail(err.message));
  w.on('exit', (code) => {
    if (state !== 'failed' && code !== 0) fail(`the voice thread stopped (code ${code})`);
  });
}

function pump(): void {
  if (running || state !== 'ready' || !worker) return;
  const next = waiting.findIndex((j) => j.urgent);
  const job = waiting.splice(next >= 0 ? next : 0, 1)[0];
  if (!job) return;
  running = job;
  worker.postMessage({ id: job.id, text: job.text, voice: job.voice, speed: job.speed });
}

/**
 * Speak a line. A prepared question that has been spoken before comes straight
 * from its saved file. Otherwise requests are answered one at a time, those
 * someone is waiting for first.
 */
export function synthesize(text: string, voice: string, speed: number, urgent = true): Promise<Speech> {
  if (isKept(text, voice)) {
    const file = cacheFile(text, voice, speed);
    if (existsSync(file)) {
      const wav = readFileSync(file);
      log('server', 'speak-saved', { voice, chars: text.length });
      return Promise.resolve({ wav, seconds: wavSeconds(wav), synthMs: 0, cached: true });
    }
  }
  return new Promise<Speech>((resolve, reject) => {
    waiting.push({ id: nextId++, text, voice, speed, urgent, resolve, reject });
    pump();
  });
}

// ---------- making the prepared questions ahead of time ----------
/** Every line made ahead: the questions in the examiner's voice, then the barge's announcements. */
const AHEAD: Array<{ text: string; voice: string; speed: number }> = [
  ...PREPARED_LINES.map((text) => ({ text, voice: EXAMINER_VOICE.kokoro, speed: EXAMINER_VOICE.rate })),
  ...ADVERT_LINES.map((text) => ({ text, voice: ADVERT_VOICE.kokoro, speed: ADVERT_VOICE.rate })),
];
const precompute = { running: false, total: AHEAD.length, done: 0, made: 0 };

/** Speak and save every prepared question not saved already. Yields to speech someone is waiting for. */
export function precomputePrepared(): void {
  if (precompute.running) return;
  loadVoice();
  precompute.running = true;
  precompute.done = 0;
  precompute.made = 0;
  const startedAt = performance.now();
  log('server', 'precompute-start', { lines: AHEAD.length });
  (async () => {
    // wait for the model
    while (state === 'loading') await new Promise((r) => setTimeout(r, 300));
    for (const line of AHEAD) {
      if (state !== 'ready') break;
      try {
        const speech = await synthesize(line.text, line.voice, line.speed, false);
        if (!speech.cached) precompute.made++;
      } catch (err) {
        console.warn('[vk] could not prepare a question:', err);
      }
      precompute.done++;
    }
    precompute.running = false;
    log('server', 'precompute-done', {
      made: precompute.made,
      seconds: Math.round((performance.now() - startedAt) / 1000),
    });
  })();
}
