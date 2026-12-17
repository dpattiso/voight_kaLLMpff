// How many pictures a second are drawn. The browser offers one for every refresh of the screen (sixty a
// second, or more), and drawing them all keeps the graphics card working flat out: which, on a laptop,
// is heat and power that the processor then pays for (it is slowed to a crawl, and everything stutters).
// A room in which very little moves does not need them all. So the game draws thirty a second unless it
// is told otherwise, and leaves the rest of the screen's refreshes alone.

/** Pictures a second: thirty, sixty, or every one the screen offers (0). */
export type FrameCap = 30 | 60 | 0;
export const FRAME_CAPS: FrameCap[] = [30, 60, 0];
export const DEFAULT_FRAME_CAP: FrameCap = 30;
const KEY = 'vk-frames';

/** The saved choice; thirty, unless the player picked otherwise. */
export function loadFrameCap(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): FrameCap {
  let saved: string | null = null;
  try {
    saved = storage?.getItem(KEY) ?? null;
  } catch {
    // storage is unavailable: the usual
  }
  const cap = Number(saved);
  return saved !== null && (FRAME_CAPS as number[]).includes(cap) ? (cap as FrameCap) : DEFAULT_FRAME_CAP;
}

export function saveFrameCap(
  cap: FrameCap,
  storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage,
): void {
  try {
    storage?.setItem(KEY, String(cap));
  } catch {
    // not saved: the choice lasts for this visit only
  }
}

/**
 * How far short of its time a picture may be and still be drawn, in milliseconds: the screen's refreshes
 * do not arrive to the microsecond, and one that came a hair early must not be passed over for the next.
 */
const EARLY = 2;

/** Says, at each refresh of the screen, whether a picture is due. */
export class FramePacer {
  private last = -Infinity;

  constructor(public cap: FrameCap = DEFAULT_FRAME_CAP) {}

  /**
   * A refresh has come (now: milliseconds). True if a picture is to be drawn at it.
   * atMost: no more than this many a second for the time being, whatever the cap (a machine that is overheating).
   */
  due(now: number, atMost = Infinity): boolean {
    const rate = Math.min(this.cap || Infinity, atMost);
    if (Number.isFinite(rate) && now - this.last < 1000 / rate - EARLY) return false;
    this.last = now;
    return true;
  }
}
