import { closeSync, fsyncSync, mkdirSync, openSync, readdirSync, unlinkSync, writeSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { THROTTLED_BELOW, clockSpeed, startClockWatch } from './clock';

// A log that survives the machine dying. Each line is written and forced to
// disk before the call returns, so after a crash or a power cut the file holds
// everything up to the last few seconds: what the game was doing, how hard the
// machine was working, how much memory was in use.
//
// One file per day in logs/, one JSON object per line. Old files are removed.

const DIR = path.resolve('logs');
const KEEP_DAYS = 7;
const HEARTBEAT_MS = 10_000;

let fd: number | undefined;
let day = '';
let started = false;

function open(): number | undefined {
  const today = new Date().toISOString().slice(0, 10);
  if (fd !== undefined && today === day) return fd;
  try {
    if (fd !== undefined) closeSync(fd);
    mkdirSync(DIR, { recursive: true });
    fd = openSync(path.join(DIR, `vk-${today}.log`), 'a');
    day = today;
    for (const old of readdirSync(DIR)
      .filter((f) => /^vk-\d{4}-\d\d-\d\d\.log$/.test(f))
      .sort()
      .slice(0, -KEEP_DAYS)) {
      unlinkSync(path.join(DIR, old));
    }
  } catch (err) {
    fd = undefined;
    console.warn('[vk] cannot write logs:', err);
  }
  return fd;
}

/** Record one event. Never throws: logging must not be what breaks the game. */
export function log(source: 'server' | 'client', event: string, data: Record<string, unknown> = {}): void {
  const handle = open();
  if (handle === undefined) return;
  try {
    writeSync(handle, `${JSON.stringify({ t: new Date().toISOString(), source, event, ...data })}\n`);
    fsyncSync(handle);
  } catch {
    // disk full or file gone: carry on without it
  }
}

// ---------- how hard the machine is working ----------
let lastCpu = os.cpus().map((c) => ({ ...c.times }));
let lastProcess = process.cpuUsage();
let lastAt = performance.now();

/** Share of all CPU capacity in use since the last call, 0..1, for the whole machine and for this process. */
function cpuLoad(): { machine: number; process: number } {
  const now = os.cpus().map((c) => ({ ...c.times }));
  let busy = 0,
    total = 0;
  now.forEach((t, i) => {
    const p = lastCpu[i] ?? t;
    const idle = t.idle - p.idle;
    const all = t.user - p.user + (t.nice - p.nice) + (t.sys - p.sys) + (t.irq - p.irq) + idle;
    busy += all - idle;
    total += all;
  });
  lastCpu = now;
  const usage = process.cpuUsage(lastProcess);
  lastProcess = process.cpuUsage();
  const elapsedMs = performance.now() - lastAt;
  lastAt = performance.now();
  return {
    machine: total > 0 ? busy / total : 0,
    process: (usage.user + usage.system) / 1000 / (elapsedMs * now.length),
  };
}

const MB = 1024 * 1024;
const round = (n: number, places = 2) => Number(n.toFixed(places));

/** Start the server's own heartbeat and catch anything that would otherwise die silently. Safe to call twice. */
export function startLogging(): void {
  if (started) return;
  started = true;
  log('server', 'start', {
    node: process.version,
    pid: process.pid,
    cpus: os.cpus().length,
    cpu: os.cpus()[0]?.model.trim(),
    ramGb: round(os.totalmem() / MB / 1024, 1),
    platform: `${os.platform()} ${os.release()}`,
  });
  startClockWatch();
  let throttled = false;
  const timer = setInterval(() => {
    const mem = process.memoryUsage();
    const cpu = cpuLoad();
    // say so, once, when the machine starts holding its processor back, and again when it stops
    const clock = clockSpeed();
    if (clock < THROTTLED_BELOW !== throttled) {
      throttled = clock < THROTTLED_BELOW;
      log('server', throttled ? 'processor-throttled' : 'processor-recovered', { clock });
    }
    log('server', 'heartbeat', {
      cpuMachine: round(cpu.machine),
      cpuServer: round(cpu.process),
      clock, // the processor's real speed, 0..1 of its best: well under 1 means it is overheating
      rssMb: Math.round(mem.rss / MB),
      heapMb: Math.round(mem.heapUsed / MB),
      externalMb: Math.round(mem.external / MB),
      freeRamGb: round(os.freemem() / MB / 1024, 1),
    });
  }, HEARTBEAT_MS);
  timer.unref();
  process.on('uncaughtException', (err) => {
    log('server', 'uncaught-exception', {
      message: err.message,
      stack: err.stack?.split('\n').slice(0, 6).join(' | '),
    });
    console.error('[vk] uncaught exception:', err);
  });
  process.on('unhandledRejection', (reason) => {
    log('server', 'unhandled-rejection', { message: reason instanceof Error ? reason.message : String(reason) });
    console.error('[vk] unhandled rejection:', reason);
  });
}

/** Events sent up from the browser. Each is trimmed so a bad page cannot fill the disk. */
export function logClientEvents(events: unknown): number {
  if (!Array.isArray(events)) return 0;
  let n = 0;
  for (const raw of events.slice(0, 40)) {
    if (typeof raw !== 'object' || raw === null) continue;
    const { event, ...data } = raw as Record<string, unknown>;
    if (typeof event !== 'string' || !/^[a-z][a-z0-9-]{0,40}$/.test(event)) continue;
    const clean: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data).slice(0, 30)) {
      if (typeof value === 'number' || typeof value === 'boolean') clean[key] = value;
      else if (typeof value === 'string') clean[key] = value.slice(0, 300);
      else if (Array.isArray(value))
        clean[key] = value.slice(0, 8).map((v) => (typeof v === 'number' ? v : String(v).slice(0, 40)));
    }
    log('client', event, clean);
    n++;
  }
  return n;
}
