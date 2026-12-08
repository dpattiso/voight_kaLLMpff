import type { EyeFrame } from '../eye/EyeRenderer';

// The machine keeps what its lens saw as the last question landed. The
// examiner can run that response back in the scope at a quarter of the speed
// it happened: the flicker of expression that separates a person from a
// replicant is over in an eighth of a second, and at full speed there is one
// chance to see it.
//
// An answer can take a minute to give, and the examiner asks for the replay
// once it is over. So the response is set aside when the question lands and
// kept until the next one, however long the subject talks.

/** How much of the moment before a question the machine always has to hand, in seconds. */
const LENGTH = 2;
/** What a replay shows: from a little before the question landed to well after. */
export const REPLAY = { before: 0.4, after: 3.2, rate: 0.25 };

interface Entry {
  at: number;
  frame: EyeFrame;
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** The frame part-way between two. Every reading is a number, so every reading is blended. */
export function blend(a: EyeFrame, b: EyeFrame, k: number): EyeFrame {
  const bio = { ...a.bio };
  for (const key of Object.keys(bio) as Array<keyof typeof bio>) bio[key] = mix(a.bio[key], b.bio[key], k);
  const lights = { ...a.lights, ambient: [...a.lights.ambient] as [number, number, number] };
  for (const key of Object.keys(lights) as Array<keyof typeof lights>) {
    const from = a.lights[key],
      to = b.lights[key];
    if (typeof from === 'number' && typeof to === 'number') (lights[key] as number) = mix(from, to, k);
  }
  lights.ambient = a.lights.ambient.map((v, i) => mix(v, b.lights.ambient[i], k)) as [number, number, number];
  // which way a craft outside is heading is one thing or the other, never between
  lights.occludeDir = k < 0.5 ? a.lights.occludeDir : b.lights.occludeDir;
  return {
    time: mix(a.time, b.time, k),
    bio,
    lights,
    ember: mix(a.ember, b.ember, k),
    smoke: mix(a.smoke, b.smoke, k),
  };
}

export class Tape {
  private entries: Entry[] = [];
  private mark: number | undefined;
  // the response to the last question, set aside
  private kept: Entry[] = [];
  // a replay plays its own copy, so the tape can go on recording underneath it
  private reel: Entry[] = [];
  private cursor = 0;
  private reelMark = 0;
  private rate = REPLAY.rate;

  /** Keep this moment. at: seconds on the subject's own clock. The frame is copied. */
  record(at: number, frame: EyeFrame): void {
    const entry = {
      at,
      frame: {
        ...frame,
        bio: { ...frame.bio },
        lights: { ...frame.lights, ambient: [...frame.lights.ambient] as [number, number, number] },
      },
    };
    this.entries.push(entry);
    if (this.mark !== undefined && at <= this.mark + REPLAY.after) this.kept.push(entry);
    while (this.entries.length && this.entries[0].at < at - LENGTH) this.entries.shift();
  }

  /** A question has just landed. */
  markQuestion(at: number): void {
    this.mark = at;
    this.kept = this.entries.filter((e) => e.at >= at - REPLAY.before);
  }

  /** Wipe it: a new subject is in the chair. */
  clear(): void {
    this.entries = [];
    this.kept = [];
    this.reel = [];
    this.mark = undefined;
  }

  get playing(): boolean {
    return this.reel.length > 0;
  }

  /** Seconds since the question landed, at the point the replay has reached. Negative before it. */
  get sinceQuestion(): number {
    return this.cursor - this.reelMark;
  }

  /** Start replaying the response to the last question. False if there is nothing on the tape to show. */
  replay(): boolean {
    if (this.mark === undefined) return false;
    const reel = [...this.kept];
    // the response has to have had time to happen
    if (reel.length < 2 || reel[reel.length - 1].at - this.mark < 0.5) return false;
    this.reel = reel;
    this.reelMark = this.mark;
    this.cursor = reel[0].at;
    this.rate = REPLAY.rate;
    return true;
  }

  stop(): void {
    this.reel = [];
  }

  /**
   * Run the replay on by dt seconds of the examiner's time. Returns the frame
   * to show, or nothing once it has run out (and the replay is then over).
   */
  step(dt: number): EyeFrame | undefined {
    const reel = this.reel;
    if (!reel.length) return undefined;
    this.cursor += dt * this.rate;
    if (this.cursor >= reel[reel.length - 1].at) {
      this.stop();
      return undefined;
    }
    let i = 0;
    while (i < reel.length - 2 && reel[i + 1].at <= this.cursor) i++;
    const a = reel[i],
      b = reel[i + 1];
    return blend(a.frame, b.frame, Math.min(1, Math.max(0, (this.cursor - a.at) / Math.max(b.at - a.at, 1e-6))));
  }
}
