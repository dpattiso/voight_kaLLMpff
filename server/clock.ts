// How fast the processor is actually running, as a fraction of the fastest it
// has been seen to run. A laptop that gets too hot protects itself by slowing
// its processor to a crawl (this one drops to about a third of its rated
// speed), and everything on it slows with it: the voice most of all. Nothing in
// Node says outright that this is happening, so it is measured: a fixed small
// piece of arithmetic is timed every few seconds, and compared with the best
// time it has ever taken.

/** Keeps the best rate seen and says how the present one compares. */
export class ClockWatch {
  private best = 0;
  private recent: number[] = [];

  /** Note a measurement (work done per millisecond, in any unit). Returns the present speed, 0..1 of the best seen. */
  note(rate: number): number {
    if (!(rate > 0)) return this.speed;
    this.best = Math.max(this.best, rate);
    this.recent.push(rate);
    if (this.recent.length > 3) this.recent.shift();
    return this.speed;
  }

  /**
   * The present speed as a fraction of the best seen. It is the best of the
   * last few measurements, so that one measurement spoiled by something else
   * using the processor at that instant does not read as a slowdown.
   */
  get speed(): number {
    return this.best > 0 && this.recent.length ? Math.max(...this.recent) / this.best : 1;
  }
}

/** Below this the processor is being held back: nothing ordinary slows it this much. */
export const THROTTLED_BELOW = 0.5;

/** Time a fixed piece of arithmetic. Returns loops per millisecond. Takes about three milliseconds. */
function measure(): number {
  const started = performance.now();
  let x = 0,
    loops = 0;
  while (performance.now() - started < 3) {
    for (let i = 0; i < 2000; i++) x += Math.sqrt(x + i);
    loops++;
  }
  return loops / (performance.now() - started);
}

const watch = new ClockWatch();
let timer: ReturnType<typeof setInterval> | undefined;

/** Start measuring. Safe to call twice. */
export function startClockWatch(): void {
  if (timer) return;
  watch.note(measure());
  timer = setInterval(() => watch.note(measure()), 4000);
  timer.unref();
}

/** The processor's present speed, 0..1 of the best seen since the server started. */
export const clockSpeed = (): number => Number(watch.speed.toFixed(2));
