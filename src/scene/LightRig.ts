import type { Rng } from '../sim/rng';

/** The room's lighting at one moment. Shared by the scene and the subject's eye. */
export interface LightState {
  /** Window light level. 1 is normal. */
  key: number;
  /** A passing flyer's lights: 0 none .. about 1 at closest approach. */
  sweep: number;
  /** Where the flyer's light comes from, -1 (one side) to 1 (the other). */
  sweepX: number;
  /** How far the blind-slat shadows have slid. */
  blinds: number;
  /** A speeder crossing in front of the window: 0 clear .. 1 fully in the way. */
  occlude: number;
  /** Where its shadow is across the window, -1 (left) to 1 (right). */
  occludeX: number;
  /** Street glow tinted by neon, linear RGB. */
  ambient: [number, number, number];
  /** Overall brightness reaching the subject's eye, about 1 at rest. Drives the pupil's light reflex. */
  level: number;
}

interface Flyby {
  elapsed: number;
  duration: number;
  from: number;
  strength: number;
}

interface Speeder {
  elapsed: number;
  duration: number;
  /** -1 starts on the left and crosses to the right; 1 the other way. */
  from: number;
}

const TEAL: [number, number, number] = [0.1, 0.2, 0.22];
const MAGENTA: [number, number, number] = [0.24, 0.1, 0.19];

/**
 * The light outside the window. Speeders cross close by, left to right or
 * right to left, and for a moment each one stands between the window and the
 * light. Less often a flyer goes over with its lights on, sweeping them
 * through the blinds. A neon sign across the street drifts between two colours
 * and stutters now and then.
 */
export class LightRig {
  readonly state: LightState = {
    key: 1,
    sweep: 0,
    sweepX: 0,
    blinds: 0,
    occlude: 0,
    occludeX: 0,
    ambient: [...TEAL],
    level: 1,
  };
  /** Called when a flyer starts its pass: how long it takes, and which side it comes from (-1 left, 1 right). */
  onFlyby: (duration: number, from: number) => void = () => {};
  /** Called when a speeder starts across the window. */
  onSpeeder: (duration: number, from: number) => void = () => {};
  /** Scales how often traffic passes. 0 turns it off. */
  traffic = 1;
  private t = 0;
  private flyby: Flyby | undefined;
  private nextFlyby: number;
  private speeder: Speeder | undefined;
  private nextSpeeder: number;
  private flicker = 1;
  private nextFlicker = 6;
  private flickerUntil = 0;

  constructor(private readonly rng: Rng = Math.random) {
    this.nextFlyby = 25 + 30 * rng();
    this.nextSpeeder = 5 + 6 * rng();
  }

  /** Send a flyer past now. */
  trigger(): void {
    if (this.flyby) return;
    const duration = 2.6 + 2.2 * this.rng();
    this.flyby = { elapsed: 0, duration, from: this.rng() < 0.5 ? -1 : 1, strength: 0.7 + 0.5 * this.rng() };
    this.onFlyby(duration, this.flyby.from);
  }

  /** Send a speeder across the window now. */
  passSpeeder(): void {
    if (this.speeder) return;
    const duration = 0.9 + 1.1 * this.rng();
    this.speeder = { elapsed: 0, duration, from: this.rng() < 0.5 ? -1 : 1 };
    this.onSpeeder(duration, this.speeder.from);
  }

  update(dt: number): void {
    const rng = this.rng;
    const s = this.state;
    this.t += dt;

    if (!this.flyby && this.traffic > 0 && this.t > this.nextFlyby) this.trigger();
    if (this.flyby) {
      const f = this.flyby;
      f.elapsed += dt;
      const u = f.elapsed / f.duration;
      if (u >= 1) {
        this.flyby = undefined;
        this.nextFlyby = this.t + (45 + 60 * rng()) / Math.max(this.traffic, 0.05);
        s.sweep = 0;
      } else {
        // brightest at closest approach, with the beam crossing from one side to the other
        const near = Math.sin(Math.PI * u);
        s.sweep = f.strength * near * near;
        s.sweepX = f.from * (1 - 2 * u);
        s.blinds = u * 1.6;
      }
    }

    if (!this.speeder && this.traffic > 0 && this.t > this.nextSpeeder) this.passSpeeder();
    s.occlude = 0;
    if (this.speeder) {
      const sp = this.speeder;
      sp.elapsed += dt;
      const u = sp.elapsed / sp.duration;
      if (u >= 1) {
        this.speeder = undefined;
        // they come singly, and now and then a few close together
        this.nextSpeeder = this.t + (rng() < 0.25 ? 1.2 + 2 * rng() : 8 + 16 * rng()) / Math.max(this.traffic, 0.05);
      } else {
        // the shadow enters at one edge of the window, crosses, and leaves at the other
        s.occludeX = sp.from * (1.5 - 3 * u);
        s.occlude = Math.min(1, Math.min(u, 1 - u) * 8);
      }
    }

    // neon: a slow drift between two colours, and the occasional stutter
    if (this.t > this.nextFlicker) {
      this.nextFlicker = this.t + 7 + 20 * rng();
      this.flickerUntil = this.t + 0.25 + 0.5 * rng();
    }
    const target = this.t < this.flickerUntil ? (rng() < 0.5 ? 0.35 : 1) : 1;
    this.flicker += (target - this.flicker) * Math.min(1, dt * 30);
    const mix = 0.5 + 0.5 * Math.sin(this.t * 0.13) * Math.sin(this.t * 0.031 + 1.2);
    for (let i = 0; i < 3; i++) s.ambient[i] = (TEAL[i] + (MAGENTA[i] - TEAL[i]) * mix) * (0.75 + 0.25 * this.flicker);

    // how much of the window the speeder covers: most when its shadow is mid-window
    const covered = s.occlude * Math.max(0, 1 - 0.45 * s.occludeX * s.occludeX);
    s.key = 1 - 0.5 * covered;
    s.level = s.key + 1.6 * s.sweep;
  }
}
