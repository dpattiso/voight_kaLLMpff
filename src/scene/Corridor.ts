import type { Rng } from '../sim/rng';

// The door, and who goes past it.
//
// The room has one door, in the side wall behind the examiner's left shoulder: nobody at the
// table is looking at it. Its upper half is a pane of frosted glass with the corridor's light
// behind it, and a shade drawn most of the way down over that: a thin shade, which glows with
// about a third of the light and shows nothing of what is behind it. Under its hem a slit of
// the glass is bare, a hand's breadth and no more. Now and then somebody walks along the corridor, and in that strip they are
// seen: no more than a shape going by, the swing of an arm and the middle of a body, blurred by
// the frosting. And they are heard: footsteps through the door, coming and going. Sometimes two
// people meet out there, or come along together, and then there are voices too, with no words.
//
// Why there. The subject sits turned toward the machine with the examiner well round to their
// left, past the corner of their eye. A door straight behind the examiner would be behind the
// subject's head as well, and an eye cannot mirror what is behind it. In the side wall, back
// from the table, it is about seventy degrees round to the subject's left: so it lies in the
// eye's picture as a small upright light on the far side of the cornea from the window, the
// side away from the nose, and whoever passes it passes across that.
//
// Lengths are the room's own (a tenth of a metre), and heights are above the table top, as
// everything else in the room is measured: the corridor's floor is well below that.

/**
 * The door's pane of glass, in the room: the wall it is in (x), how far back from the table it
 * runs (near to far, along z, which is the way the corridor runs), and its foot and top. hem:
 * how far up the pane the shade's hem hangs, as a share of the pane's height: below it the glass
 * is bare. floor: the corridor's floor, which those who walk it stand on.
 */
export const DOOR = { x: -28, near: 12.5, far: 20.5, bottom: 2.5, top: 12.5, hem: 0.115, floor: -7.5 };
/** How much of the corridor's light the shade lets through. Nothing behind it shows. */
export const SHADE_LETS = 0.3;
/** The corridor's light through frosted glass: what the bare pane gives off, as the room's other glowing things are measured (the window is 13). */
export const PANE_GLOW: [number, number, number] = [5.2, 6.4, 5.6];

/** How far along the corridor, either side of the door, somebody can be heard: twelve metres. */
export const HEARD = 120;
/** How often somebody comes along, in seconds, least and most. */
export const EVERY: [number, number] = [22, 80];
/** Of those, how many are two people: who pass each other by the door, or who come along together. */
export const PAIRS = { meet: 0.2, together: 0.14 };

/** Somebody in the corridor. */
export interface Walker {
  /** Where they are along the corridor, from the middle of the pane: negative is toward the examiner's left. */
  x: number;
  /** Which way they are going, and how fast (a walk: 1.1 to 1.6 metres a second). */
  going: -1 | 1;
  speed: number;
  /** How high the top of their head is, and how broad they are across the shoulders (half of it). */
  top: number;
  broad: number;
  /** How they are built: how stout (about 0.85 slight to 1.5 stout; 1 is ordinary), and whether they have a long coat on. */
  stout: number;
  coat: boolean;
  /** How many steps a second they take, and how far through the present step they are. */
  pace: number;
  step: number;
  /** How many steps they have taken: a stride is two of them, a left and a right. */
  strides: number;
  /** How much quicker or slower than their usual this step is being taken. */
  hurry: number;
  /** Who they are with, if anybody: 'meet' is somebody coming the other way. */
  company?: 'meet' | 'together';
}

/** Something heard from the corridor. loud: 0..1, as it is at the door. pan: -1 the examiner's left .. 1 their right (the door is behind them, on the left). */
export type Heard =
  | { kind: 'step'; loud: number; pan: number; heavy: number }
  | { kind: 'talk'; loud: number; pan: number; seconds: number; voices: 1 | 2 };

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** How loud something that far along the corridor is at the door: full by the door, nothing at the end. */
export function fromAlong(x: number): number {
  const k = Math.max(0, 1 - Math.abs(x) / HEARD);
  return k * k * (0.25 + 0.75 * k);
}

/**
 * Which ear it comes to: the corridor is behind the wall on the examiner's left, and whatever is in it is heard
 * from that side, a little more to the front or the back as it goes along.
 */
export function heardFrom(x: number): number {
  return -0.6 + 0.2 * Math.max(-1, Math.min(1, x / HEARD));
}

/**
 * A walk is not a glide. With each step the walker is checked as the heel comes down and goes on
 * again as they push off (surge: how much their speed swings either side of its mean within one
 * step); they sink as the weight comes on to the new foot and rise over it (dip: how far, in the
 * room's lengths); and no two steps are quite the same length (uneven: how much the time a step
 * takes varies from one to the next).
 */
export const GAIT = { surge: 0.34, dip: 0.5, uneven: 0.09 };

export class Corridor {
  readonly walkers: Walker[] = [];
  private next: number;
  /** When the two who are out there next say something, if they are two. */
  private talkIn = Infinity;
  /** How many have gone past since the room was opened. For tests and tuning. */
  passed = 0;

  constructor(private readonly rng: Rng) {
    // (nobody in the first few seconds: the room is found quiet)
    this.next = mix(8, 30, rng());
  }

  private walker(going: -1 | 1, startAt: number): Walker {
    const rng = this.rng;
    return {
      x: startAt,
      going,
      speed: mix(11, 16, rng()),
      top: mix(8.0, 10.6, rng()),
      broad: mix(1.9, 2.6, rng()),
      // (most people are ordinary, some are slight, and a few are a good deal more than that)
      stout: rng() < 0.25 ? mix(1.2, 1.5, rng()) : mix(0.85, 1.12, rng()),
      // (it is always raining out there: about half of them have a long coat on)
      coat: rng() < 0.5,
      pace: mix(1.65, 2.05, rng()),
      step: rng(),
      strides: 0,
      hurry: 1,
    };
  }

  /** Send somebody along now: for the debug panel, and for tests. */
  send(company?: 'meet' | 'together'): void {
    const going: -1 | 1 = this.rng() < 0.5 ? -1 : 1;
    const first = this.walker(going, -going * HEARD);
    this.walkers.push(first);
    if (company === 'meet') {
      // somebody from the other end, timed to meet the first within a few steps of the door
      const other = this.walker(going === 1 ? -1 : 1, 0);
      const meetAt = mix(-14, 14, this.rng());
      const until = (meetAt - first.x) / (first.going * first.speed);
      other.x = meetAt - other.going * other.speed * until;
      first.company = other.company = 'meet';
      this.walkers.push(other);
      this.talkIn = Math.max(0, until - 0.4);
    } else if (company === 'together') {
      // somebody beside them, keeping step near enough, talking as they come
      const other = this.walker(going, first.x - going * mix(4, 7, this.rng()));
      other.speed = first.speed;
      first.company = other.company = 'together';
      this.walkers.push(other);
      this.talkIn = mix(1.5, 3.5, this.rng());
    }
  }

  /** Move everybody on by dt seconds. Returns what was heard in that time. */
  update(dt: number): Heard[] {
    const heard: Heard[] = [];
    const rng = this.rng;
    this.next -= dt;
    if (this.next <= 0 && this.walkers.length === 0) {
      const which = rng();
      this.send(which < PAIRS.meet ? 'meet' : which < PAIRS.meet + PAIRS.together ? 'together' : undefined);
      this.next = mix(EVERY[0], EVERY[1], rng());
    }
    for (const w of this.walkers) {
      // (slowest just after the heel comes down, quickest at the push off)
      w.x += w.going * w.speed * (1 + GAIT.surge * Math.sin(2 * Math.PI * (w.step - 0.2))) * dt;
      w.step += w.pace * w.hurry * dt;
      if (w.step >= 1) {
        w.step -= 1;
        w.strides++;
        w.hurry = 1 + GAIT.uneven * (2 * rng() - 1);
        const loud = fromAlong(w.x);
        if (loud > 0.004)
          heard.push({
            kind: 'step',
            loud: loud * mix(0.75, 1, rng()),
            pan: heardFrom(w.x),
            // (a heavier tread from a broader walker)
            heavy: (w.broad - 1.9) / 0.7,
          });
      }
    }
    // two out there: they speak. Passing, a word or two as they meet; together, on and off the whole way.
    if (this.walkers.length >= 2) {
      this.talkIn -= dt;
      if (this.talkIn <= 0) {
        const [a, b] = this.walkers;
        const at = (a.x + b.x) / 2;
        const meeting = a.company === 'meet';
        const seconds = meeting ? mix(1.0, 2.2, rng()) : mix(1.2, 3.0, rng());
        const loud = fromAlong(at);
        if (loud > 0.01)
          heard.push({
            kind: 'talk',
            loud,
            pan: heardFrom(at),
            seconds,
            voices: rng() < 0.7 ? 2 : 1,
          });
        // (two who only pass say their word and no more)
        this.talkIn = meeting ? Infinity : seconds + mix(0.4, 2.2, rng());
      }
    }
    for (let i = this.walkers.length - 1; i >= 0; i--)
      // (gone when they have walked out of hearing at the far end: not while they are still coming from the near one)
      if (this.walkers[i].x * this.walkers[i].going > HEARD + 1) {
        this.walkers.splice(i, 1);
        this.passed++;
      }
    if (this.walkers.length < 2) this.talkIn = Infinity;
    return heard;
  }

  /**
   * Who is by the pane just now, for whatever draws it: for each of up to two, how far along the
   * corridor from the middle of the pane, how high the top of their head, how far through their
   * stride (0..1: two steps to a stride), which way they are going (-1 or 1; 0 when there is
   * nobody), how stout they are, and whether they have a long coat on (1 or 0).
   */
  inThePane(): number[][] {
    const half = (DOOR.far - DOOR.near) / 2;
    const seen: number[][] = [];
    for (const w of this.walkers) {
      if (Math.abs(w.x) > half + 6) continue;
      seen.push([
        w.x,
        // (down as the heel lands, up over the standing leg: twice to a stride)
        w.top - GAIT.dip * (1 - Math.sin(Math.PI * w.step)),
        ((w.strides + w.step) % 2) / 2,
        w.going,
        w.stout,
        w.coat ? 1 : 0,
      ]);
    }
    while (seen.length < 2) seen.push([0, 0, 0, 0, 1, 0]);
    return seen.slice(0, 2);
  }
}
