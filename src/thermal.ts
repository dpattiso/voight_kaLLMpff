// What the game does when the computer overheats. The server measures how fast
// the processor is really running (see server/clock.ts) and reports it with
// every exchange. When it has been slowed to protect itself, the game eases
// off (the caller halves the frame rate and lowers the sharpness) so that the
// machine can cool, and says so; when it has recovered, the game goes back to
// normal.

/** Below this the processor is being held back. */
const HOT_BELOW = 0.5;
/** It has recovered when it is back above this... */
const COOL_ABOVE = 0.8;
/** ...for this many reports in a row (they come about ten seconds apart). */
const COOL_REPORTS = 2;

export class ThermalGuard {
  /** True while the game is easing off. */
  hot = false;
  private cool = 0;

  /**
   * Take a report of the processor's speed, 0..1 of its best. Returns 'hot' at
   * the moment the game should ease off, 'cool' at the moment it may stop, and
   * nothing otherwise.
   */
  report(speed: number): 'hot' | 'cool' | undefined {
    if (!Number.isFinite(speed)) return undefined;
    if (!this.hot) {
      if (speed >= HOT_BELOW) return undefined;
      this.hot = true;
      this.cool = 0;
      return 'hot';
    }
    this.cool = speed > COOL_ABOVE ? this.cool + 1 : 0;
    if (this.cool < COOL_REPORTS) return undefined;
    this.hot = false;
    return 'cool';
  }
}
