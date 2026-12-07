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

const TEAL: [number, number, number] = [0.1, 0.2, 0.22];
const MAGENTA: [number, number, number] = [0.24, 0.1, 0.19];

/**
 * The light outside the window. Flyers pass every so often, their lights
 * sweeping through the blinds; a neon sign across the street drifts between
 * two colours and stutters now and then.
 */
export class LightRig {
  readonly state: LightState = { key: 1, sweep: 0, sweepX: 0, blinds: 0, ambient: [...TEAL], level: 1 };
  /** Called when a flyer starts its pass, with the pass duration in seconds. */
  onFlyby: (duration: number) => void = () => {};
  /** Scales how often flyers pass. 0 turns them off. */
  traffic = 1;
  private t = 0;
  private flyby: Flyby | undefined;
  private nextFlyby: number;
  private flicker = 1;
  private nextFlicker = 6;
  private flickerUntil = 0;

  constructor(private readonly rng: Rng = Math.random) {
    this.nextFlyby = 9 + 10 * rng();
  }

  /** Send a flyer past now. */
  trigger(): void {
    if (this.flyby) return;
    const duration = 2.6 + 2.2 * this.rng();
    this.flyby = { elapsed: 0, duration, from: this.rng() < 0.5 ? -1 : 1, strength: 0.7 + 0.5 * this.rng() };
    this.onFlyby(duration);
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
        this.nextFlyby = this.t + (18 + 34 * rng()) / Math.max(this.traffic, 0.05);
        s.sweep = 0;
      } else {
        // brightest at closest approach, with the beam crossing from one side to the other
        const near = Math.sin(Math.PI * u);
        s.sweep = f.strength * near * near;
        s.sweepX = f.from * (1 - 2 * u);
        s.blinds = u * 1.6;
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

    s.key = 1;
    s.level = s.key + 1.6 * s.sweep;
  }
}
