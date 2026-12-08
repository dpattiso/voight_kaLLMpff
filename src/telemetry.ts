// Sends a record of what the page is doing to the server's log file every few
// seconds, so that if the tab, the browser or the whole machine goes down, the
// log shows the state just before: frame rate, resolution, memory, power.

type Fields = Record<string, number | string | boolean | number[]>;

interface BatteryLike extends EventTarget {
  charging: boolean;
  level: number;
}

const HEARTBEAT_MS = 10_000;

export class Telemetry {
  /** True when the machine is running on battery. Undefined if the browser will not say. */
  onBattery: boolean | undefined;
  /** Called when the power source changes. */
  onPowerChange: () => void = () => {};
  /** The server's report of how fast the processor is really running, 0..1 of its best. Arrives with each exchange. */
  onClock: (speed: number) => void = () => {};
  private queue: Array<{ event: string } & Fields> = [];
  private gaps: number[] = [];
  private work: number[] = [];
  private last = performance.now();
  private battery: BatteryLike | undefined;
  private flushTimer: ReturnType<typeof setTimeout> | undefined;

  /** sample: the game's own numbers to include in every heartbeat. */
  constructor(private readonly sample: () => Fields) {}

  start(startFields: Fields): void {
    this.event('start', {
      ...startFields,
      agent: navigator.userAgent.slice(0, 160),
      cores: navigator.hardwareConcurrency ?? 0,
      dpr: window.devicePixelRatio,
      screen: `${window.screen.width}x${window.screen.height}`,
    });
    setInterval(() => this.heartbeat(), HEARTBEAT_MS);
    window.addEventListener('error', (e) =>
      this.event('error', { message: String(e.message), at: `${e.filename}:${e.lineno}` }),
    );
    window.addEventListener('unhandledrejection', (e) =>
      this.event('unhandled-rejection', { message: String(e.reason?.message ?? e.reason) }),
    );
    document.addEventListener('visibilitychange', () => this.event('visibility', { state: document.visibilityState }));
    window.addEventListener('pagehide', () => {
      this.event('page-closing', {});
      this.flush(true);
    });

    const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryLike> };
    nav
      .getBattery?.()
      .then((battery) => {
        this.battery = battery;
        const update = () => {
          const was = this.onBattery;
          this.onBattery = !battery.charging;
          if (was !== this.onBattery) {
            this.event('power', { onBattery: this.onBattery, level: Math.round(battery.level * 100) });
            this.onPowerChange();
          }
        };
        battery.addEventListener('chargingchange', update);
        update();
      })
      .catch(() => {
        /* not available: carry on without it */
      });
  }

  /** Call once per animation frame. */
  frame(): void {
    const now = performance.now();
    this.gaps.push(now - this.last);
    this.last = now;
  }

  /**
   * Call at the end of each frame with the time the page's own code took. If
   * frames are late while this is small, the delay is in the browser or the
   * graphics path; if it is large, it is ours.
   */
  frameWork(ms: number): void {
    this.work.push(ms);
  }

  /** Record something that happened. Sent within a second. */
  event(event: string, fields: Fields): void {
    this.queue.push({ event, ...fields });
    this.flushTimer ??= setTimeout(() => this.flush(), 1000);
  }

  private heartbeat(): void {
    const gaps = this.gaps.splice(0).sort((a, b) => a - b);
    const pick = (xs: number[], p: number) =>
      xs.length ? Math.round(xs[Math.min(xs.length - 1, Math.floor(xs.length * p))]) : 0;
    const at = (p: number) => pick(gaps, p);
    const work = this.work.splice(0).sort((a, b) => a - b);
    const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    this.event('heartbeat', {
      fps: Math.round(gaps.length / (HEARTBEAT_MS / 1000)),
      frameMs: [at(0.5), at(0.95), at(1)], // median, 95th percentile, worst
      workMs: [pick(work, 0.5), pick(work, 0.95), pick(work, 1)], // the page's own code per frame
      late: gaps.filter((g) => g > 25).length, // frames that took more than a 60 Hz refresh and a half
      heapMb: memory ? Math.round(memory.usedJSHeapSize / 1048576) : -1,
      visible: document.visibilityState === 'visible',
      battery: this.battery ? Math.round(this.battery.level * 100) : -1,
      onBattery: this.onBattery ?? false,
      ...this.sample(),
    });
  }

  private flush(closing = false): void {
    clearTimeout(this.flushTimer);
    this.flushTimer = undefined;
    if (!this.queue.length) return;
    const body = JSON.stringify({ events: this.queue.splice(0) });
    if (closing && navigator.sendBeacon) {
      navigator.sendBeacon('/api/log', new Blob([body], { type: 'application/json' }));
      return;
    }
    fetch('/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true })
      .then((reply) => reply.json())
      .then((reply: { clock?: unknown }) => {
        if (typeof reply.clock === 'number') this.onClock(reply.clock);
      })
      .catch(() => {
        /* the server is gone: nothing to be done from here */
      });
  }
}
