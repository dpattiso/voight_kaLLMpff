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
    if (on) this.puffAfter(8, 25);
    else this.nextPuff = Infinity;
  }

  /** Take a pull. The exhale follows DRAG_SECONDS later: let out in their own manner, unless another is asked for. */
  drag(kind?: Puff): void {
    if (this.lit && this.dragLeft <= 0) {
      this.pending = kind ?? this.manner;
      this.dragLeft = DRAG_SECONDS;
      // (a pull taken for any reason puts the next one off)
      const waits = this.manner === 'nervous' ? NERVOUS_WAITS : 1;
      this.puffAfter(waits * PUFF_EVERY[0], waits * PUFF_EVERY[1]);
    }
  }

  /** free: whether they are at leisure to smoke just now (not in the middle of an answer). */
  update(dt: number, free = true): void {
    this.t += dt;
    if (this.lit && free && this.dragLeft <= 0 && this.t > this.nextPuff) {
      // (left to themselves they sometimes let it down through the nose: when speaking, it comes out with the words)
      this.drag(this.nose && this.rng() < THROUGH_NOSE ? 'nose' : undefined);
      this.onDrag();
    }
    let target = 0;
    if (this.lit) {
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
    }
    this.ember = approach(this.ember, target, target > this.ember ? 0.35 : 0.6, dt);
    // A breath of smoke does not arrive all at once. It drifts up from below and takes a
    // second or two to reach the eye, thickening as it comes, and then thins away over several.
    this.breathAge += dt;
    const a = this.breathAge;
    // (This is for the classic eye, which paints its smoke, and is as it was. The cinematic eye is given
    // the smoke itself, worked out as a fluid: see EyeSmoke.ts.)
    this.smoke = 1.55 * (1 - Math.exp(-a / 1.0)) * Math.exp(-a / 4.4);
    this.smokeRise = 1 - Math.exp(-a / 1.5);
  }
}
