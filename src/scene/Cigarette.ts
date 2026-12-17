import type { SmokingManner } from '../game/types';
import type { Puff } from './Breath';

/** How long a pull on the cigarette takes before the smoke comes out. */
export const DRAG_SECONDS = 1.5;
/**
 * A smoker smokes. Left alone, they take a pull of their own accord every so often: this many
 * seconds after the last, least and most (and the first one sooner, having just lit it). Not often:
 * a room where somebody is always blowing smoke is soon nothing but smoke.
 */
export const PUFF_EVERY = [40, 95];
/** A nervous smoker is at it more often than that: this much of the wait. */
export const NERVOUS_WAITS = 0.5;
/** How often a pull taken of their own accord is let down through the nose, by those who do that. */
export const THROUGH_NOSE = 0.3;
/**
 * The ways of taking a pull that whoever plays the subject can ask for (sim/state.ts): how long the pull
 * is, and how the smoke is then let out (in their own way, where it does not say). The last way asked
 * for is the way they go on smoking between questions, until another is.
 */
export type Pull = 'drag' | 'long' | 'quick';
export const PULLS: Record<Pull, { takes: number; out?: Puff }> = {
  drag: { takes: DRAG_SECONDS },
  long: { takes: 2.6, out: 'long' },
  quick: { takes: 0.8, out: 'nervous' },
};
/**
 * How much they are at the cigarette, as whoever plays them says (0 forgotten between the fingers .. 1
 * hardly out of the mouth), and what it does to the wait between pulls taken of their own accord: at a
 * half it is the wait above; at 1 it is that divided by span, at 0 multiplied by it. Below forgets they
 * all but leave it alone. And when one has burnt down, they light another if they are at it this much.
 */
export const URGE = { span: 2.7, forgets: 0.08, forgotten: 8, another: 0.3 };
export function urgeWaits(urge: number): number {
  return urge < URGE.forgets ? URGE.forgotten : Math.pow(URGE.span, 1 - 2 * Math.min(1, urge));
}
/**
 * A cigarette burns down: this much of it a second left to itself (eight minutes, start to finish), and
 * this much more a second while it is being pulled on (a dozen pulls or so). Then it is out.
 */
export const BURNS = { resting: 1 / 480, pulled: 0.045 };
/** Lighting one: how long the flame is at the end of it, under the face. */
export const FLAME_SECONDS = 0.8;

/** How a smoker of each temperament lets the smoke out, where their file does not say. */
export function mannerOf(temperament: string): SmokingManner {
  return temperament === 'nervous' ? 'nervous' : temperament === 'sedated' ? 'idle' : 'plain';
}

const approach = (cur: number, target: number, tau: number, dt: number) =>
  cur + (target - cur) * (1 - Math.exp(-dt / tau));

/**
 * The subject's cigarette, as far as the camera on their eye is concerned: an
 * ember that glows from below and flares on a drag, and smoke that drifts
 * across the lens after each exhale and stings the eye.
 */
export class Cigarette {
  lit = false;
  /** 0 dark .. 1 at full draw. Lights the eye from below. */
  ember = 0;
  /** The flame it is lit with: 1 as it is struck, gone in under a second. Lights the eye from below too, and more. */
  flame = 0;
  /** How much of this one is left to smoke: 1 just lit .. 0 burnt down. */
  left = 1;
  /** How much they are at it, where whoever plays them has said (see URGE): otherwise it goes by their manner. */
  urge: number | undefined;
  /** The way they are taking their pulls just now (see PULLS). */
  way: Pull = 'drag';
  /** Called when one is lit during the interview, and when one goes out (burnt down, or put out: true). */
  onLight: () => void = () => {};
  onOut: (putOut: boolean) => void = () => {};
  /** The last one burnt down (and was not put out): the next time they reach for it, they may light another. */
  private finished = false;
  /** 0 clear .. 1 thick. Smoke between the eye and the lens. */
  smoke = 0;
  /**
   * How far the last breath has carried its smoke across the lens: 0 just let
   * out, 1 spent, and the smoke only drifting. It is blown, so it covers most
   * of its ground at once and then slows.
   */
  smokeRise = 1;
  /** Seconds since the last breath out. */
  private breathAge = 99;
  /** Called at the moment the smoke is breathed out, with the way it is let out. */
  onExhale: (kind: Puff) => void = () => {};
  /** How this smoker lets smoke out of the mouth, and whether they ever let it down through the nose. */
  manner: SmokingManner = 'plain';
  nose = true;
  /** Whether they are the sort to blow it at the machine's lens. */
  atLens = false;
  private pending: Puff = 'plain';
  /** Called when they take a pull of their own accord (one asked for with drag() is the asker's to announce). */
  onDrag: () => void = () => {};
  private dragLeft = 0;
  private t = 0;
  private nextPuff = Infinity;

  constructor(private readonly rng: () => number = Math.random) {}

  private puffAfter(lo: number, hi: number): void {
    this.nextPuff = this.t + lo + (hi - lo) * this.rng();
  }

  light(on: boolean, manner: SmokingManner = 'plain', nose = true, atLens = false): void {
    this.manner = manner;
    this.nose = nose;
    this.atLens = atLens;
    this.lit = on;
    this.dragLeft = 0;
    this.breathAge = 99;
    this.smoke = 0;
    this.flame = 0;
    this.urge = undefined;
    this.way = 'drag';
    this.finished = false;
    // (one that is alight as they sit down has been alight a while: but how long is not asked of the dice,
    // which are the pulls' to throw)
    this.left = on ? 0.7 : 1;
    if (on) this.puffAfter(8, 25);
    else this.nextPuff = Infinity;
  }

  /** How long they wait between pulls of their own accord, beside the usual: by how much they are at it, or failing that by their manner. */
  private get waits(): number {
    if (this.urge !== undefined) return urgeWaits(this.urge);
    return this.manner === 'nervous' ? NERVOUS_WAITS : 1;
  }

  /** How much they are at the cigarette by now, as whoever plays them says (nothing: by their manner, as before). The pull they were waiting to take comes sooner, or later. */
  setUrge(urge: number | undefined): void {
    const before = this.waits;
    this.urge = urge;
    if (this.nextPuff === Infinity) return;
    this.nextPuff = this.t + (Math.max(0, this.nextPuff - this.t) * this.waits) / before;
  }

  /** Take a pull. The exhale follows when it is over (DRAG_SECONDS, unless told): let out in their own manner, unless another is asked for. */
  drag(kind?: Puff, takes = DRAG_SECONDS): void {
    if (this.lit && this.dragLeft <= 0) {
      this.pending = kind ?? this.manner;
      this.dragLeft = takes;
      // (a pull taken for any reason puts the next one off)
      this.puffAfter(this.waits * PUFF_EVERY[0], this.waits * PUFF_EVERY[1]);
    }
  }

  /**
   * Take a pull in one of the ways there are (PULLS), and go on smoking that way. With none alight, one is
   * lit first, and the lighting of it is the pull. Returns how long before the smoke comes out.
   */
  pull(how: Pull): number {
    this.way = how;
    if (!this.lit) return this.strike();
    this.drag(PULLS[how].out, PULLS[how].takes);
    return PULLS[how].takes;
  }

  /** Light one (a new one, if one is alight already it is left as it is). It is drawn on as it is lit. Returns how long before the smoke comes out. */
  strike(): number {
    if (this.lit) return 0;
    this.lit = true;
    this.finished = false;
    this.left = 1;
    this.flame = 1;
    this.dragLeft = 0;
    this.onLight();
    // (the smoke of that first pull comes out the way they are smoking just now)
    this.drag(PULLS[this.way].out);
    return DRAG_SECONDS;
  }

  /** Put it out. It stays out until they are told to light one, or to take a pull. */
  stub(): void {
    if (!this.lit) return;
    this.lit = false;
    this.finished = false;
    this.dragLeft = 0;
    this.nextPuff = Infinity;
    this.onOut(true);
  }

  /** free: whether they are at leisure to smoke just now (not in the middle of an answer). */
  update(dt: number, free = true): void {
    this.t += dt;
    if (this.lit && free && this.dragLeft <= 0 && this.t > this.nextPuff) {
      // (left to themselves they sometimes let it down through the nose: when speaking, it comes out with the words)
      const { out, takes } = PULLS[this.way];
      this.drag(this.nose && this.rng() < THROUGH_NOSE ? 'nose' : out, takes);
      this.onDrag();
    } else if (this.finished && free && this.t > this.nextPuff) {
      // (they reach for it, and it is burnt down: one who is still at it lights another; one who is not, leaves it)
      if ((this.urge ?? 0.5) >= URGE.another) {
        this.strike();
        this.onDrag();
      } else this.puffAfter(this.waits * PUFF_EVERY[0], this.waits * PUFF_EVERY[1]);
    }
    this.flame = Math.max(0, this.flame - dt / FLAME_SECONDS);
    let target = 0;
    if (this.lit) {
      this.left -= dt * (BURNS.resting + (this.dragLeft > 0 ? BURNS.pulled : 0));
      // at rest the ember smoulders unevenly; drawing on it makes it flare
      target = 0.07 + 0.03 * Math.sin(this.t * 2.3) * Math.sin(this.t * 0.7);
      if (this.dragLeft > 0) {
        target = 1;
        this.dragLeft -= dt;
        if (this.dragLeft <= 0) {
          this.breathAge = 0;
          this.onExhale(this.pending);
        }
      }
      // (burnt down to the end: it is out, once the smoke of the last pull is on its way)
      if (this.left <= 0 && this.dragLeft <= 0) {
        this.lit = false;
        this.finished = true;
        this.onOut(false);
      }
    }
    this.ember = approach(this.ember, target, target > this.ember ? 0.35 : 0.6, dt);
    // A breath of smoke does not arrive all at once. It drifts up from below and takes a
    // second or two to reach the eye, thickening as it comes, and then thins away over several.
    this.breathAge += dt;
    const a = this.breathAge;
    // (This is how much smoke the eye feels, for its lids to narrow against. The smoke that is seen
    // is the smoke itself, worked out as a fluid: see EyeSmoke.ts.)
    this.smoke = 1.55 * (1 - Math.exp(-a / 1.0)) * Math.exp(-a / 4.4);
    this.smokeRise = 1 - Math.exp(-a / 1.5);
  }
}
