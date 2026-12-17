import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

// Scylla's Band (https://github.com/lowkeytea/scyllasband) is the voice the game
// would rather use: on a laptop's processor it makes speech in about a tenth of
// the time it takes to say, where Kokoro takes over half, and it can be told how
// much to put into a line. Its runtime is Python, so it runs as a helper
// process (scylla-voice.py) that this talks to over pipes. `npm run voice:setup`
// installs it under .voice/; where it is not installed the game uses Kokoro.

/** The Python that has the runtime installed, and the model beside it. */
export const scyllaPython = () =>
  process.env.VK_SCYLLA_PYTHON ||
  path.resolve('.voice/venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
export const scyllaBundle = () => process.env.VK_SCYLLA_BUNDLE || path.resolve('.voice/models/litert');
export const scyllaInstalled = () =>
  existsSync(scyllaPython()) && existsSync(path.join(scyllaBundle(), 'manifest.json'));

export type VoiceEngineName = 'scylla' | 'kokoro';

/** Which voice to load: what VK_VOICE_ENGINE says, or Scylla's Band where it is installed. */
export function wantedEngine(): VoiceEngineName {
  const asked = (process.env.VK_VOICE_ENGINE || '').toLowerCase();
  if (asked === 'kokoro' || asked === 'scylla') return asked;
  return scyllaInstalled() ? 'scylla' : 'kokoro';
}

/** What the helper says: a line of JSON, and with some of them the sound that follows. */
export interface ScyllaSays {
  type: 'ready' | 'failed' | 'spoken' | 'error';
  id?: number;
  voices?: string[];
  message?: string;
  seconds?: number;
  synthMs?: number;
  wav?: Buffer;
}

/**
 * Takes the helper's output as it arrives, in pieces of any size, and hands
 * back each whole message: a JSON line and, where the line gives a number of
 * bytes, that many bytes of sound after it.
 */
export class ScyllaFrames {
  private held: Buffer = Buffer.alloc(0);
  private header: (ScyllaSays & { bytes?: number }) | undefined;

  constructor(private readonly onMessage: (msg: ScyllaSays) => void) {}

  push(chunk: Buffer): void {
    this.held = this.held.length ? Buffer.concat([this.held, chunk]) : chunk;
    for (;;) {
      if (!this.header) {
        const end = this.held.indexOf(0x0a);
        if (end < 0) return;
        const line = this.held.subarray(0, end).toString('utf8').trim();
        this.held = this.held.subarray(end + 1);
        if (!line) continue;
        try {
          this.header = JSON.parse(line) as ScyllaSays & { bytes?: number };
        } catch {
          continue; // not ours: something else wrote to the pipe
        }
      }
      const bytes = this.header.bytes ?? 0;
      if (this.held.length < bytes) return;
      const { bytes: _bytes, ...msg } = this.header;
      if (bytes > 0) msg.wav = Buffer.from(this.held.subarray(0, bytes));
      this.held = this.held.subarray(bytes);
      this.header = undefined;
      this.onMessage(msg);
    }
  }
}

export interface ScyllaAsk {
  id: number;
  text: string;
  voice: string;
  speed: number;
  /** Semitones above or below the voice's own. */
  pitch: number;
  /** How much the voice puts into it: -2 calm .. 2 intense. */
  intensity: number;
  /** The accent, if not the voice's own (src/voice/types.ts: SCYLLA_SOUNDS). */
  sound?: string;
}

/** Start the helper. onMessage hears everything it says; onGone, that it has stopped and why. */
export function startScylla(
  threads: number,
  onMessage: (msg: ScyllaSays) => void,
  onGone: (why: string) => void,
): { ask: (a: ScyllaAsk) => void; stop: () => void } {
  let child: ChildProcess;
  let trouble = '';
  // (the dev server reloads this file when it changes, and a helper started by the old copy would be left behind)
  const kept = globalThis as { vkScyllaStop?: () => void };
  kept.vkScyllaStop?.();
  try {
    // (-I: the helper sees only its own installation, not whatever Python is set up for elsewhere)
    child = spawn(scyllaPython(), ['-I', path.resolve('server/scylla-voice.py'), scyllaBundle(), String(threads)], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
  } catch (err) {
    onGone(err instanceof Error ? err.message : String(err));
    return { ask: () => {}, stop: () => {} };
  }
  const frames = new ScyllaFrames(onMessage);
  child.stdout?.on('data', (chunk: Buffer) => frames.push(chunk));
  // (what its libraries print as they load is of no interest unless it dies: keep the end of it)
  child.stderr?.on('data', (chunk: Buffer) => {
    trouble = (trouble + chunk.toString('utf8')).slice(-600);
  });
  child.on('error', (err) => onGone(err.message));
  child.on('exit', (code) => onGone(`the voice helper stopped (code ${code})${trouble ? `: ${trouble.trim()}` : ''}`));
  const stop = () => {
    if (!child.killed) child.kill();
  };
  // (never leave it running behind a server that has gone)
  process.once('exit', stop);
  kept.vkScyllaStop = stop;
  return {
    ask: (a) => child.stdin?.write(`${JSON.stringify(a)}\n`),
    stop,
  };
}
