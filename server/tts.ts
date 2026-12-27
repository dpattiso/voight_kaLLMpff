import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { QUESTION_BANK } from '../src/game/questions';
import { EXAMINER_VOICE, SCYLLA_SOUNDS, type ScyllaSound } from '../src/voice/types';
import { CHARACTERS } from './characters';
import { ORDER_TO_SIT } from '../src/game/escalation';
import { SCENARIOS } from '../src/game/scenarios';
import { CONVERSATIONS } from '../src/sim/conversations';
import { log } from './log';
import { aloud } from './aloud';
import { startScylla, wantedEngine, type ScyllaSays, type VoiceEngineName } from './scylla';

// The neural voice runs in the game's server, not in the browser. There are two
// of them. Scylla's Band is the better and much the faster, and is used where
// it has been installed (npm run voice:setup; see scylla.ts): it runs as a
// helper process. Otherwise, or if that will not start, it is Kokoro, on a
// worker thread (see tts-worker.mjs).
//
// Speech is the most expensive thing the game does, and on a laptop that is
// also drawing the scene it can run slower than real time. So the lines that
// never change, the examiner's prepared questions, are kept as audio files
// once spoken and never synthesised again; `npm run voices` makes them all
// ahead of time.

/**
 * Kokoro's precision: full by default (about 325 MB, downloaded once on first use). The
 * small quantised version, 'q8', is a quarter the download but ran over three
 * times slower when measured.
 */
const dtype = () => process.env.VK_VOICE_DTYPE || 'fp32';

/**
 * CPU threads the voice model may use: two, unless VK_VOICE_THREADS says
 * otherwise. More is quicker for a sentence or two and slower over an
 * interview. Measured on the laptop this was written on, with the game
 * running, Kokoro on two threads makes speech in a steady 0.55 of the time it
 * takes to say, indefinitely. Four manage 0.4 for half a minute, by which time
 * the heat of them on top of the game has the machine slowing its processor to
 * a third of its speed to protect itself, and speech then takes one and a half
 * times as long to make as to say. (node scripts/voice-bench.mjs measures it.)
 * Scylla's Band on the same two threads takes about 0.1.
 */
export const voiceThreads = (forEngine: VoiceEngineName = 'kokoro') => {
  const asked = Number(process.env.VK_VOICE_THREADS);
  if (asked >= 1) return Math.floor(asked);
  // (Scylla's Band is quick enough on one. On two it was done sooner, but a burst of two busy cores on top
  // of a graphics card that is drawing the game was what tipped a laptop into slowing its processor: and
  // then every line took five times as long, and the picture and the sound stuttered while it was made.)
  return forEngine === 'scylla' ? 1 : Math.min(2, os.cpus().length);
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

/** How a line is to be said. Kokoro goes by the voice and the speed alone. */
export interface Sound {
  voice: string;
  speed: number;
  /** Semitones from the voice's own (Scylla's Band). */
  pitch?: number;
  /** How much is put into it, -2 .. 2 (Scylla's Band). */
  intensity?: number;
  /** The accent, if not the voice's own (Scylla's Band). */
  sound?: ScyllaSound;
}

interface Job extends Sound {
  id: number;
  text: string;
  /** Speech someone is waiting to hear goes ahead of speech being made in advance. */
  urgent: boolean;
  resolve: (s: Speech) => void;
  reject: (e: Error) => void;
}

let state: VoiceState = 'idle';
let failure = '';
/** The voice loaded, or being loaded. */
let engine: VoiceEngineName = 'kokoro';
/** Whichever is doing the speaking: hand it a job, or tell it to stop. */
let backend: { ask: (job: Job) => void; stop: () => void } | undefined;
let voices = new Set<string>();
let nextId = 1;
let running: Job | undefined;
const waiting: Job[] = [];

// ---------- saved audio for the lines that never change ----------
const CACHE_DIR = path.resolve('voice-cache');

/**
 * Every line of the examiner's that is known beforehand: the bank of questions, each subject's own, and
 * the order to sit; and, so that playing one of them makes no speech of the examiner's either, the
 * questions of the conversations and scenarios that are written out (sim/conversations.ts, game/scenarios.ts).
 * Each once, however many places it turns up in.
 */
export const PREPARED_LINES: string[] = [
  ...new Set([
    ...QUESTION_BANK.map((q) => q.text),
    ...CHARACTERS.flatMap((c) => c.interview),
    ORDER_TO_SIT,
    ...CONVERSATIONS.flatMap((c) => c.turns.map((turn) => turn.question)),
    ...SCENARIOS.flatMap((s) => s.steps.map((step) => step.question)),
  ]),
].filter((line) => line.trim());
const prepared = new Set(PREPARED_LINES);

/** How the examiner sounds in the voice that is loaded. */
export const examinerSound = (): Sound =>
  engine === 'scylla'
    ? { voice: EXAMINER_VOICE.scylla.voice, speed: EXAMINER_VOICE.rate, ...scyllaDirection(EXAMINER_VOICE.scylla) }
    : { voice: EXAMINER_VOICE.kokoro, speed: EXAMINER_VOICE.rate };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Direction for Scylla's Band, within what it takes and in steps (so that a line said the same way twice is the same line). */
export const scyllaDirection = (d: { pitch?: unknown; intensity?: unknown; sound?: unknown }) => ({
  pitch: typeof d.pitch === 'number' && Number.isFinite(d.pitch) ? Math.round(clamp(d.pitch, -2, 2) * 10) / 10 : 0,
  intensity:
    typeof d.intensity === 'number' && Number.isFinite(d.intensity)
      ? Math.round(clamp(d.intensity, -2, 2) * 10) / 10
      : 0,
  ...(SCYLLA_SOUNDS.includes(d.sound as ScyllaSound) ? { sound: d.sound as ScyllaSound } : {}),
});

/** What makes one piece of speech the same as another: who by, how, and the words (as the voice is given them). */
const soundKey = (text: string, how: Sound) =>
  engine === 'scylla'
    ? `scylla|${how.voice}${how.sound ? `:${how.sound}` : ''}|${how.speed.toFixed(2)}|${(how.pitch ?? 0).toFixed(1)}|${(how.intensity ?? 0).toFixed(1)}|${aloud(text)}`
    : `${dtype()}|${how.voice}|${how.speed.toFixed(2)}|${text}`;

const cacheFile = (text: string, how: Sound) =>
  path.join(CACHE_DIR, `${createHash('sha1').update(soundKey(text, how)).digest('hex')}.wav`);

/** A saved line is worth keeping only if it will be asked for again: prepared questions in the examiner's voice. */
const isKept = (text: string, how: Sound) => prepared.has(text) && how.voice === examinerSound().voice;

/** Length of a 16-bit mono WAV, from its header. */
const wavSeconds = (wav: Buffer) => (wav.length - 44) / 2 / wav.readUInt32LE(24);

// ---------- the worker ----------
export const voiceStatus = () => ({ state, engine, error: failure, precompute: { ...precompute } });
export const voiceEngine = (): VoiceEngineName => engine;
export const isVoice = (voice: string): boolean => voices.has(voice);

/** Start loading the model if it is not loaded already. Returns at once. */
export function loadVoice(): void {
  if (state === 'loading' || state === 'ready') return;
  state = 'loading';
  failure = '';
  engine = wantedEngine();
  if (engine === 'scylla') loadScylla();
  else loadKokoro();
}

let startedAt = 0;

/** The voice cannot be used: say so to everyone waiting on it. */
function fail(message: string): void {
  failure = message;
  state = 'failed';
  backend?.stop();
  backend = undefined;
  log('server', 'voice-failed', { engine, message });
  console.error('[vk] voice model failed:', message);
  for (const job of [running, ...waiting.splice(0)]) job?.reject(new Error(message));
  running = undefined;
}

/** What either voice says back: that it is ready, that it could not start, or how a job went. */
function heard(msg: {
  type: string;
  id?: number;
  voices?: string[];
  message?: string;
  wav?: Buffer;
  seconds?: number;
  synthMs?: number;
}): void {
  if (msg.type === 'ready') {
    voices = new Set(msg.voices);
    state = 'ready';
    log('server', 'voice-ready', { engine, seconds: Number(((performance.now() - startedAt) / 1000).toFixed(1)) });
    pump();
  } else if (msg.type === 'failed') {
    fail(msg.message ?? 'the voice model failed to load');
  } else if (running && msg.id === running.id) {
    const job = running;
    running = undefined;
    if (msg.type === 'spoken' && msg.wav) {
      const wav = msg.wav;
      const seconds = msg.seconds ?? wavSeconds(wav);
      const synthMs = msg.synthMs ?? 0;
      log('server', 'speak', {
        engine,
        voice: job.voice,
        chars: job.text.length,
        audioS: Number(seconds.toFixed(1)),
        synthMs: Math.round(synthMs),
        urgent: job.urgent,
        waiting: waiting.length,
      });
      if (isKept(job.text, job)) {
        try {
          mkdirSync(CACHE_DIR, { recursive: true });
          writeFileSync(cacheFile(job.text, job), wav);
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
}

function loadKokoro(): void {
  const threads = voiceThreads();
  startedAt = performance.now();
  log('server', 'voice-loading', { engine: 'kokoro', dtype: dtype(), threads });
  const w = new Worker(path.resolve('server/tts-worker.mjs'), { workerData: { dtype: dtype(), threads } });
  backend = {
    ask: (job) => w.postMessage({ id: job.id, text: job.text, voice: job.voice, speed: job.speed }),
    stop: () => void w.terminate(),
  };
  w.on('message', (msg: { type: string; id?: number; voices?: string[]; message?: string; wav?: ArrayBuffer }) =>
    heard({ ...msg, wav: msg.wav ? Buffer.from(msg.wav) : undefined }),
  );
  w.on('error', (err: Error) => fail(err.message));
  w.on('exit', (code) => {
    if (state !== 'failed' && code !== 0) fail(`the voice thread stopped (code ${code})`);
  });
}

function loadScylla(): void {
  const threads = voiceThreads('scylla');
  startedAt = performance.now();
  log('server', 'voice-loading', { engine: 'scylla', threads });
  let gone = false;
  const helper = startScylla(
    threads,
    (msg: ScyllaSays) => {
      // (it could not start: the other voice can)
      if (msg.type === 'failed') return other(msg.message ?? 'it failed to load');
      heard(msg);
    },
    (why) => {
      if (gone) return;
      gone = true;
      if (state === 'loading' && engine === 'scylla') other(why);
      else if (state === 'ready' && engine === 'scylla') fail(why);
    },
  );
  backend = {
    ask: (job) =>
      helper.ask({
        id: job.id,
        text: aloud(job.text),
        voice: job.voice,
        speed: job.speed,
        pitch: job.pitch ?? 0,
        intensity: job.intensity ?? 0,
        ...(job.sound ? { sound: job.sound } : {}),
      }),
    stop: () => {
      gone = true;
      helper.stop();
    },
  };
  /** Scylla's Band will not start here: say why, and load Kokoro in its place. */
  function other(why: string): void {
    gone = true;
    helper.stop();
    log('server', 'voice-fallback', { from: 'scylla', to: 'kokoro', why });
    console.warn(`[vk] Scylla's Band would not start (${why}); using Kokoro.`);
    engine = 'kokoro';
    loadKokoro();
  }
}

function pump(): void {
  if (running || state !== 'ready' || !backend) return;
  const next = waiting.findIndex((j) => j.urgent);
  const job = waiting.splice(next >= 0 ? next : 0, 1)[0];
  if (!job) return;
  running = job;
  backend.ask(job);
}

/**
 * Speak a line. A prepared question that has been spoken before comes straight
 * from its saved file. Otherwise requests are answered one at a time, those
 * someone is waiting for first.
 */
export function synthesize(text: string, how: Sound, urgent = true): Promise<Speech> {
  if (isKept(text, how)) {
    const file = cacheFile(text, how);
    if (existsSync(file)) {
      const wav = readFileSync(file);
      log('server', 'speak-saved', { voice: how.voice, chars: text.length });
      return Promise.resolve({ wav, seconds: wavSeconds(wav), synthMs: 0, cached: true });
    }
  }
  return new Promise<Speech>((resolve, reject) => {
    waiting.push({ ...how, id: nextId++, text, urgent, resolve, reject });
    pump();
  });
}

// ---------- making the prepared questions ahead of time ----------
const precompute = { running: false, total: PREPARED_LINES.length, done: 0, made: 0 };

/** Speak and save every prepared question not saved already. Yields to speech someone is waiting for. */
export function precomputePrepared(): void {
  if (precompute.running) return;
  loadVoice();
  precompute.running = true;
  precompute.done = 0;
  precompute.made = 0;
  const startedAt = performance.now();
  log('server', 'precompute-start', { lines: PREPARED_LINES.length });
  (async () => {
    // wait for the model
    while (state === 'loading') await new Promise((r) => setTimeout(r, 300));
    for (const text of PREPARED_LINES) {
      if (state !== 'ready') break;
      try {
        const speech = await synthesize(text, examinerSound(), false);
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
