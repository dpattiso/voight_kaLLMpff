const STORAGE_KEY = 'vk-pixel-ratio';
const WINDOW = 20; // frames per measurement
const MIN_RATIO = 0.6;
/** How many pictures the card has to have timed before its word is gone by. */
const CARD_WINDOW = 20;
/** Where the card's load is brought to when the sharpness is changed, as a share of what it is allowed. */
const CARD_AIM = 0.88;

/**
 * Chooses the sharpest pixel ratio the GPU can hold at the display's full
 * refresh rate.
 *
 * A frame that takes slightly too long does not arrive slightly late: it waits
 * for the next refresh, so 17 ms of work on a 60 Hz screen shows at 30 fps. So
 * the measure here is not average frame time but how many frames missed their
 * refresh. The refresh interval itself is learned from the shortest gaps seen,
 * which is why the session starts at a low ratio: at least some frames must be
 * on time for the true rate to show.
 *
 * Frames can also be late for reasons that have nothing to do with resolution:
 * the browser stalling on something else, or the display path itself. Lowering
 * the resolution then only blurs the picture. So if two steps down have not
 * reduced the misses, the ratio is put back and left alone for a while.
 *
 * Where the card will say how long it spends on each picture (GpuTimer.ts), that is gone by instead
 * (card). Pictures arriving on time says only that the card can keep up: it can keep up and still be
 * working flat out, which on a laptop is heat, and a hot laptop slows its processor to a crawl. So the
 * card is given a budget, a share of the time between one picture and the next, and the sharpness is
 * whatever keeps it inside that.
 */
export class AdaptiveResolution {
  enabled = true;
  ratio: number;
  private readonly gaps: number[] = [];
  private last: number;
  private refresh = Infinity; // ms between display refreshes, as far as we have seen
  private settle = 3; // windows to ignore after a change (resizing hitches)
  private clean = 0; // consecutive windows with no missed frames
  private ceiling: number;
  private ceilingUntil = 0;
  private holdMs = 60_000;
  private lastMove = 0;
  private everMissed = false;
  /** Where a run of step-downs began, and how bad the misses were then. 0 when not stepping down. */
  private descentFrom = 0;
  private descentMissed = 0;
  private leaveAloneUntil = 0;
  private stallHoldMs = 120_000;
  /** Times the misses turned out not to be about resolution. For the log. */
  stalls = 0;
  /** How long the card has taken over each of the last pictures it has timed (ms), and what it is allowed. */
  private timed: number[] = [];
  private allowed = Infinity;
  /** What the card last came to, as a share of what it is allowed (1: all of it). For the log. Nothing, where it will not say. */
  load: number | undefined;

  /** now: the clock to use, in milliseconds. Tests pass their own. */
  constructor(
    private maxRatio: number,
    private readonly apply: (ratio: number) => void,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.last = now();
    this.ceiling = maxRatio;
    // start a little under what worked last time, or low if this is the first visit
    const saved =
      Number(
        (() => {
          try {
            return localStorage.getItem(STORAGE_KEY);
          } catch {
            return null;
          }
        })(),
      ) || 0;
    this.ratio = Math.min(maxRatio, saved > 0 ? Math.max(MIN_RATIO, saved * 0.85) : MIN_RATIO);
  }

  /** Change the highest ratio allowed, for instance when the machine goes onto battery. */
  setMax(maxRatio: number): void {
    this.maxRatio = maxRatio;
    this.ceiling = Math.min(this.ceiling, maxRatio);
    if (this.ratio > maxRatio + 0.005) this.set(maxRatio);
  }

  get max(): number {
    return this.maxRatio;
  }

  /** Force a ratio (from the debug panel). */
  set(ratio: number): void {
    this.ratio = ratio;
    this.settle = 2;
    this.apply(ratio);
  }

  /**
   * The card has said how long it took over a picture (ms). budget: how long it is allowed for one, which
   * is a share of the time between pictures (so: less, for more pictures a second).
   */
  card(ms: number, budget: number): void {
    this.allowed = budget;
    if (ms > 0 && Number.isFinite(ms)) this.timed.push(ms);
    if (this.timed.length > 4 * CARD_WINDOW) this.timed.shift();
  }

  /**
   * Go by what the card says it is spending. Over what it is allowed: less sharp, by as much as should
   * bring it back inside (the work goes with the number of points drawn, which is the square of the
   * sharpness). Well under: a little sharper, toward most of what it is allowed and no closer, so that
   * it does not hunt. True if the card's word was enough to go on.
   */
  private byCard(now: number): boolean {
    if (this.timed.length < CARD_WINDOW) return this.load !== undefined;
    const took = this.timed.splice(0).sort((a, b) => a - b);
    const typical = took[Math.floor(took.length / 2)];
    const load = (this.load = typical / this.allowed);
    if (now > this.ceilingUntil) this.ceiling = this.maxRatio;
    const limit = Math.min(this.maxRatio, this.ceiling);
    let next = this.ratio;
    if (load > 1.02) next = Math.max(MIN_RATIO, this.ratio * Math.min(0.97, Math.max(0.8, Math.sqrt(CARD_AIM / load))));
    else if (load < 0.72 && this.ratio < limit - 0.01)
      next = Math.min(limit, this.ratio * Math.min(1.1, Math.sqrt(CARD_AIM / Math.max(load, 0.2))));
    else if (++this.clean >= 6) {
      this.clean = 0;
      try {
        localStorage.setItem(STORAGE_KEY, this.ratio.toFixed(2));
      } catch {
        /* not persisted */
      }
    }
    // (the last step down goes all the way down)
    if (next < MIN_RATIO + 0.02) next = MIN_RATIO;
    if (Math.abs(next - this.ratio) > 0.005) {
      this.clean = 0;
      this.ratio = next;
      this.settle = 2;
      this.apply(next);
    }
    return true;
  }

  /** Call once per frame. */
  frame(): void {
    const now = this.now();
    this.gaps.push(Math.min(now - this.last, 250));
    this.last = now;
    if (this.gaps.length < WINDOW) return;
    const gaps = this.gaps.splice(0).sort((a, b) => a - b);
    if (!this.enabled || (typeof document !== 'undefined' && document.hidden)) {
      this.timed.length = 0;
      return;
    }
    if (this.settle > 0) {
      this.settle--;
      // (what the card took over pictures of the old size says nothing of the new)
      this.timed.length = 0;
      return;
    }
    if (this.byCard(now)) return;

    // the display's pace: the quickest frames we have managed (ignoring flukes)
    const quick = gaps[Math.floor(gaps.length * 0.2)];
    if (quick > 4) this.refresh = Math.min(this.refresh, quick);
    const missed = gaps.filter((g) => g > this.refresh * 1.5).length / gaps.length;
    if (now > this.ceilingUntil) this.ceiling = this.maxRatio;

    let next = this.ratio;
    if (missed > 0.15) {
      this.clean = 0;
      this.everMissed = true;
      if (now < this.leaveAloneUntil) {
        // already established that resolution is not what is making frames late
      } else if (
        this.descentFrom > 0 &&
        missed >= this.descentMissed * 0.7 &&
        // A few late frames mean the GPU is at most just over its limit, so two steps down
        // (a third fewer pixels) must cure it if resolution is the cause. When most frames
        // are late the GPU may be far out of its depth, and only the floor settles it.
        (this.descentMissed > 0.5 ? this.ratio <= MIN_RATIO + 0.01 : this.ratio <= this.descentFrom * 0.82)
      ) {
        // lower resolution and no better: something else is stalling the frames
        next = this.descentFrom;
        this.descentFrom = 0;
        this.leaveAloneUntil = now + this.stallHoldMs;
        this.stallHoldMs = Math.min(this.stallHoldMs * 2, 600_000); // check again later, less and less often
        this.stalls++;
        this.lastMove = 0;
      } else {
        if (this.descentFrom === 0) {
          this.descentFrom = this.ratio;
          this.descentMissed = missed;
        }
        if (this.lastMove > 0) {
          // that step up was too much: stay below it for a while, longer each time it happens
          this.ceiling = this.ratio * 0.92;
          this.ceilingUntil = now + this.holdMs;
          this.holdMs = Math.min(this.holdMs * 2, 600_000);
        }
        next = Math.max(MIN_RATIO, this.ratio * (missed > 0.6 ? 0.8 : 0.9));
        this.lastMove = -1;
      }
    } else if (missed === 0) {
      this.clean++;
      this.descentFrom = 0;
      // climb quickly until the first miss, cautiously after
      const needed = this.everMissed ? 3 : 1;
      const limit = Math.min(this.maxRatio, this.ceiling);
      if (this.clean >= needed && this.ratio < limit - 0.01) {
        next = Math.min(limit, this.ratio * (this.everMissed ? 1.08 : 1.22));
        this.clean = 0;
        this.lastMove = 1;
      } else if (this.clean >= 6) {
        this.lastMove = 0;
        try {
          localStorage.setItem(STORAGE_KEY, this.ratio.toFixed(2));
        } catch {
          /* not persisted */
        }
      }
    } else {
      this.clean = 0;
    }
    if (Math.abs(next - this.ratio) > 0.005) {
      this.ratio = next;
      this.settle = 1;
      this.apply(next);
    }
  }
}
