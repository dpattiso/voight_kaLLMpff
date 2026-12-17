// The picture looking at itself.
//
// The film picture is built up in several passes, and a fault in one of them (on
// one browser, one graphics card, one driver) can black most of the picture out.
// That has been reported, from a browser where it could not afterwards be made to
// happen again on the bench. So the picture checks itself: a couple of times a
// second it reads back a few lines of what it has just drawn, and what it finds
// goes in the log. When the picture has gone, it is drawn with each of its parts
// left out in turn to find the one that does it; the finding goes in the log, and
// the game carries on without that part.
//
// How it tells. A picture that has gone is not black: with the fault before the
// last passes, the haze in the air, the film print and the grain are still laid
// over the black, which comes out a dark grey that flickers. What it has lost is
// everything bright. The room always has its screens and its window in it, and
// measured (the room as it stands, a barge across the window, the hauler across
// it, close up on the monitor) at least 19 points in 100 along the lines read are
// brightly lit; with a pass putting out nothing, 8 at the most.

/** One part of the picture that can be left out. */
export interface Part {
  /** What it is called in the log. */
  name: string;
  /** What to call it to the player: "…so the game is drawing it without <this>". */
  plainly: string;
  /** Leave it out, or put it back. */
  set(out: boolean): void;
}

export interface Finding {
  /** The part that was blacking the picture out, if one was found; 'none' if the black had gone by the time it was looked for. */
  cause: Part | 'none' | 'unknown';
  /** The least of the picture seen lit with nothing left out, and then with each part left out in turn. */
  readings: Array<{ without: string; lit: number }>;
}

/** Frames between one look at the picture and the next... */
const EVERY = 30;
/**
 * ...until it has been looked at this many times and found sound, and after that this many frames. (To read
 * the picture back, the page has to stop and wait for the graphics card to finish it. Every second, for the
 * whole of an interview, that was a hitch every second: and a picture that has been sound for half a minute
 * is in no hurry to be looked at again.)
 */
const SOUND_AFTER = 20;
const EVERY_ONCE_SOUND = 450;
/** How many looks are kept. */
const KEPT = 12;
/** What a look at the picture finds: shares of the points looked at, 0..1, and a level 0..255. */
export interface Look {
  /** The share that is brightly lit. */
  lit: number;
  /** The share that is black, or as near as makes no difference. */
  black: number;
  /** The level half of them are under. */
  median: number;
}

/** A picture with less of it lit than this has gone (8 in 100 has been seen lit in one that had)... */
export const GONE = 0.11;
/** ...and when this many of the looks kept say so, the cause is looked for. */
const ENOUGH = 3;
/** Looking for it: frames let go by after a part is left out, and frames then looked at. */
const SETTLE = 6;
const LOOK = 8;
/** With the faulty part out, at least this much of the picture should be lit again. */
export const SOUND = 0.14;
/** How many times in one sitting the cause is looked for. */
const TRIES = 3;

export class PictureCheck {
  private readonly looks: number[] = [];
  private readonly out = new Set<Part>();
  private frames = 0;
  /** Looks running that have found the picture sound. */
  private sound = 0;
  private tries = 0;
  private worst: Look | undefined;
  /** The search, while one is going on: which part is out (-1: none yet), how far into its frames, and the least seen lit. */
  private search: { at: number; frame: number; lit: number; readings: Finding['readings'] } | undefined;

  constructor(
    private readonly parts: Part[],
    private readonly found: (finding: Finding) => void,
  ) {}

  /** True while parts are being left out in turn to find a fault. */
  get searching(): boolean {
    return this.search !== undefined;
  }

  /** The parts the picture is being drawn without. */
  get leftOut(): string[] {
    return [...this.out].map((part) => part.name);
  }

  /** The worst seen since this was last asked (the least lit, the most black, the lowest level), if anything was. For the log. */
  takeWorst(): Look | undefined {
    const worst = this.worst;
    this.worst = undefined;
    return worst;
  }

  /**
   * Call once for each frame drawn.
   * watching: whether this is a picture that can be judged (the film picture, of the room).
   * look: reads back the frame just drawn. Only called on the frames looked at.
   */
  frame(watching: boolean, look: () => Look): void {
    if (!watching) {
      this.abandon();
      this.looks.length = 0;
      return;
    }
    if (this.search) {
      this.step(look);
      return;
    }
    if (++this.frames % (this.sound >= SOUND_AFTER ? EVERY_ONCE_SOUND : EVERY) !== 0) return;
    const seen = look();
    this.sound = seen.lit < GONE ? 0 : this.sound + 1;
    this.worst = this.worst
      ? {
          lit: Math.min(this.worst.lit, seen.lit),
          black: Math.max(this.worst.black, seen.black),
          median: Math.min(this.worst.median, seen.median),
        }
      : seen;
    this.looks.push(seen.lit);
    if (this.looks.length > KEPT) this.looks.shift();
    if (this.tries < TRIES && this.looks.filter((lit) => lit < GONE).length >= ENOUGH) {
      this.tries++;
      this.looks.length = 0;
      this.search = { at: -1, frame: 0, lit: 1, readings: [] };
    }
  }

  /** Put back everything left out and start again: for when the player chooses the picture by hand. */
  reset(): void {
    this.abandon();
    for (const part of this.out) part.set(false);
    this.out.clear();
    this.looks.length = 0;
  }

  /** One frame of the search. */
  private step(look: () => Look): void {
    const search = this.search!;
    if (++search.frame <= SETTLE) return;
    search.lit = Math.min(search.lit, look().lit);
    if (search.frame < SETTLE + LOOK) return;
    // that part has been looked at: put it back, and leave the next one out
    search.readings.push({ without: search.at < 0 ? 'nothing' : this.parts[search.at].name, lit: search.lit });
    this.restore(search.at);
    // (the black had gone by the time it was looked for; or this was the part that did it)
    const cause =
      search.at < 0
        ? search.lit >= GONE
          ? 'none'
          : undefined
        : search.lit >= SOUND
          ? this.parts[search.at]
          : undefined;
    if (cause) {
      this.conclude(cause);
      return;
    }
    do search.at++;
    while (search.at < this.parts.length && this.out.has(this.parts[search.at]));
    if (search.at >= this.parts.length) {
      this.conclude('unknown');
      return;
    }
    this.parts[search.at].set(true);
    search.frame = 0;
    search.lit = 1;
  }

  private conclude(cause: Finding['cause']): void {
    const readings = this.search!.readings;
    this.search = undefined;
    if (typeof cause === 'object') {
      this.out.add(cause);
      cause.set(true);
    }
    // (if nothing left out makes any difference, there is no use in trying again)
    if (cause === 'unknown') this.tries = TRIES;
    this.found({ cause, readings });
  }

  /** Put a part back after trying without it, and whatever that undid of what is being left out for good. */
  private restore(at: number): void {
    if (at < 0) return;
    this.parts[at].set(false);
    for (const part of this.out) part.set(true);
  }

  private abandon(): void {
    if (!this.search) return;
    this.restore(this.search.at);
    this.search = undefined;
  }
}

/** The lines of the picture that are read back, as heights up it. */
const LINES = [0.22, 0.5, 0.78];
/** A point at or above this level (of 255) is brightly lit; at or below this one, black. */
const LIT = 96;
const BLACK = 6;
let line: Uint8Array | undefined;
const levels = new Uint32Array(256);

/**
 * Looks at what has just been drawn to the screen. Call it straight after drawing, in the
 * same frame, with the screen (and not a target) being drawn to.
 */
export function lookAtPicture(
  gl: Pick<
    WebGLRenderingContext,
    'drawingBufferWidth' | 'drawingBufferHeight' | 'readPixels' | 'RGBA' | 'UNSIGNED_BYTE'
  >,
): Look {
  const width = gl.drawingBufferWidth,
    height = gl.drawingBufferHeight;
  if (width < 8 || height < 8) return { lit: 1, black: 0, median: 255 };
  if (!line || line.length !== width * 4) line = new Uint8Array(width * 4);
  levels.fill(0);
  let seen = 0;
  for (const up of LINES) {
    gl.readPixels(0, Math.floor(up * height), width, 1, gl.RGBA, gl.UNSIGNED_BYTE, line);
    // (every fourth point is plenty)
    for (let i = 0; i < line.length; i += 16) {
      levels[Math.max(line[i], line[i + 1], line[i + 2])]++;
      seen++;
    }
  }
  let lit = 0,
    black = 0,
    under = 0,
    median = 255;
  for (let level = 255; level >= LIT; level--) lit += levels[level];
  for (let level = 0; level <= BLACK; level++) black += levels[level];
  for (let level = 0; level < 256; level++) {
    under += levels[level];
    if (under * 2 >= seen) {
      median = level;
      break;
    }
  }
  return { lit: lit / seen, black: black / seen, median };
}
