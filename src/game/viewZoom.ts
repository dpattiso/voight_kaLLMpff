import type { View } from './ui';

// Zooming through from one view to the next.
//
// The three views are one move in and out: the room, then the machine's screen close up,
// then the eye itself through the scope. The wheel zooms within a view as far as that view
// goes; keep turning it against the stop and, after a definite push, it goes through to the
// next view in (or back to the one before). A push, and not a touch: so that zooming to the
// end of a view does not tip over into the next by accident, and one long spin of the wheel
// does not run through all three.

/** The views, from furthest out to closest in. */
export const VIEWS: readonly View[] = ['room', 'monitor', 'scope'];
/** How hard the wheel has to be turned against a view's stop to go through it: as a zoom, about half as much again. */
export const PUSH = Math.log(1.5);
/** After going through, the wheel does nothing more for this long (ms): the same spin is not counted twice. */
export const SETTLE = 450;

export interface Zoomed {
  /** The zoom to use in the view it ends up in. */
  zoom: number;
  /** The view it has gone through to, if it has. */
  to?: View;
}

export class ZoomThrough {
  private pushed = 0;
  private quietUntil = 0;

  /**
   * view, zoom: where the picture is. most: the closest that view zooms (1 for a view that
   * does not zoom at all). by: what the wheel asks the zoom to be multiplied by. now: the
   * time, ms. enter: the closest each view zooms, for coming back into one from further in.
   * start: how far in each view is when it is come into from further out (1, where it does not say).
   * least: the widest the view zooms (1, as a rule: wider only with the limits taken off, when building).
   */
  turn(
    view: View,
    zoom: number,
    most: number,
    by: number,
    now: number,
    enter: Record<View, number>,
    start: Partial<Record<View, number>> = {},
    least = 1,
  ): Zoomed {
    if (now < this.quietUntil) return { zoom };
    const wanted = zoom * by;
    const next = Math.min(most, Math.max(least, wanted));
    // what the stop took off the turn, in or out
    const against = Math.log(wanted / next);
    if (Math.abs(against) < 1e-9 || Math.sign(against) !== Math.sign(this.pushed)) this.pushed = 0;
    this.pushed += against;
    const at = VIEWS.indexOf(view);
    const to = this.pushed > PUSH ? VIEWS[at + 1] : this.pushed < -PUSH ? VIEWS[at - 1] : undefined;
    if (Math.abs(this.pushed) > PUSH) this.pushed = 0;
    if (!to) return { zoom: next };
    this.quietUntil = now + SETTLE;
    // going in, the next view starts wide; coming out, the one before is found as close as it goes
    return { zoom: VIEWS.indexOf(to) > at ? (start[to] ?? 1) : enter[to], to };
  }

  /** The view was changed some other way: what was pushed against the old one counts for nothing. */
  reset(): void {
    this.pushed = 0;
  }
}
