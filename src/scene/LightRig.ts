import type { Rng } from '../sim/rng';

/** The room's lighting at one moment. Shared by the scene and the subject's eye. */
export interface LightState {
  /** Window light level. 1 is normal. */
  key: number;
  /**
   * Light pouring in through the window from outside: 0 none .. about 1 at its
   * height. It is whatever a passing flyer's lights and any searchlight playing
   * on the window come to, as far as they reach the room: a craft standing in
   * the window keeps a flyer's light off it.
   */
  sweep: number;
  /**
   * A passing flyer's lights alone, as they light the haze outside, whatever
   * is or is not standing in front of them: 0 none .. about 1 at closest approach.
   */
  flood: number;
  /** Where the flyer's light comes from, -1 (one side) to 1 (the other). */
  sweepX: number;
  /**
   * The beams of a police flyer's roof lamps, as they come into the room: their light at this moment
   * (red, or blue, or nothing between the two), linear RGB, about 1 at its brightest; and where in
   * the room's measure they are coming from.
   */
  police: [number, number, number];
  policeFrom: [number, number, number];
  /** How much of that is from a flyer that is before a window (1), and not behind the wall beside one (0). */
  policeOpen: number;
  /** How far the blind-slat shadows have slid. */
  blinds: number;
  /** A speeder crossing in front of the window: 0 clear .. 1 fully in the way. */
  occlude: number;
  /** Where its shadow is across the window, -1 (left) to 1 (right). */
  occludeX: number;
  /** Which way it is heading: 1 to the right, -1 to the left. */
  occludeDir: number;
  /** How high it is flying, as a shift up or down the window (the window is 2 tall). */
  occludeY: number;
  /** How large it looms (1 an ordinary speeder close to), and what it is (0 a speeder .. 1 a slab of a hauler). */
  occludeSize: number;
  occludeBoxy: number;
  /** The fraction of the window that craft actually stands in front of, 0 none .. 1 all of it. */
  cover: number;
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
 * The light outside the window. Whatever flies past (see Traffic.ts) stands
 * for a moment between the window and the light. Now and then a flyer goes
 * over, out of sight, with its lights on, sweeping them through the blinds. A neon sign across the street drifts between two colours
 * and stutters now and then.
 */
export class LightRig {
  readonly state: LightState = {
    key: 1,
    sweep: 0,
    flood: 0,
    sweepX: 0,
    police: [0, 0, 0],
    policeFrom: [0, 0, -30],
    policeOpen: 1,
    blinds: 0,
    occlude: 0,
    occludeX: 0,
    occludeDir: 1,
    occludeY: 0,
    occludeSize: 1,
    occludeBoxy: 0,
    cover: 0,
    ambient: [...TEAL],
    level: 1,
  };
  /** Called when a flyer starts its pass: how long it takes, and which side it comes from (-1 left, 1 right). */
  onFlyby: (duration: number, from: number) => void = () => {};
  /** Scales how often traffic passes. 0 turns it off. */
  traffic = 1;
  private t = 0;
  private flyby: Flyby | undefined;
  private nextFlyby: number;
  /** What the traffic outside is doing to the window's light this frame (see setTraffic). */
  /** The police's beams in the room this frame, and where from (see Traffic.police). */
  setPolice(light: { r: number; g: number; b: number }, from: { x: number; y: number; z: number }, open = 1): void {
    this.state.policeOpen = open;
    // (a craft standing in the window keeps them out as it keeps out everything else)
    const lets = 1 - Math.min(0.9, this.state.cover);
    this.state.police = [light.r * lets, light.g * lets, light.b * lets];
    this.state.policeFrom = [from.x, from.y, from.z];
  }

  private outside = { amount: 0, x: 0, y: 0, dir: 1, size: 1, boxy: 0, cover: 0, beam: 0, beamX: 0, glow: [0, 0, 0] };
  private flicker = 1;
  private nextFlicker = 6;
  private flickerUntil = 0;

  constructor(private readonly rng: Rng = Math.random) {
    this.nextFlyby = 25 + 30 * rng();
  }

  /** Send a flyer past now. */
  trigger(): void {
    if (this.flyby) return;
    const duration = 2.6 + 2.2 * this.rng();
    this.flyby = { elapsed: 0, duration, from: this.rng() < 0.5 ? -1 : 1, strength: 0.7 + 0.5 * this.rng() };
    this.onFlyby(duration, this.flyby.from);
  }

  /**
   * What is outside the window this frame: the craft standing most in its
   * light, and any searchlight playing on it. Call before update().
   */
  setTraffic(
    shadow: { amount: number; x: number; y: number; dir: number; size: number; boxy: number; cover?: number },
    beam: { level: number; x: number },
    /** Coloured light thrown in from outside (an advertising screen going by), linear RGB. */
    glow?: { r: number; g: number; b: number },
  ): void {
    Object.assign(this.outside, { cover: 0 }, shadow, { beam: beam.level, beamX: beam.x });
    this.outside.glow = glow ? [glow.r, glow.g, glow.b] : [0, 0, 0];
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
        s.flood = 0;
      } else {
        // brightest at closest approach, with the beam crossing from one side to the other
        const near = Math.sin(Math.PI * u);
        s.flood = f.strength * near * near;
        s.sweepX = f.from * (1 - 2 * u);
        s.blinds = u * 1.6;
      }
    }

    // whatever is flying past outside stands between the window and its light
    const out = this.outside;
    s.occlude = out.amount;
    s.occludeX = out.x;
    s.occludeY = out.y;
    s.occludeDir = out.dir;
    s.occludeSize = out.size;
    s.occludeBoxy = out.boxy;
    // neon: a slow drift between two colours, and the occasional stutter
    if (this.t > this.nextFlicker) {
      this.nextFlicker = this.t + 7 + 20 * rng();
      this.flickerUntil = this.t + 0.25 + 0.5 * rng();
    }
    const target = this.t < this.flickerUntil ? (rng() < 0.5 ? 0.35 : 1) : 1;
    this.flicker += (target - this.flicker) * Math.min(1, dt * 30);
    const mix = 0.5 + 0.5 * Math.sin(this.t * 0.13) * Math.sin(this.t * 0.031 + 1.2);
    // (and whatever colour is coming in from a screen outside lies over the neon)
    for (let i = 0; i < 3; i++)
      s.ambient[i] = (TEAL[i] + (MAGENTA[i] - TEAL[i]) * mix) * (0.75 + 0.25 * this.flicker) + this.outside.glow[i];

    // how much of the window it covers: most when it is mid-window, and more the larger it looms
    const covered =
      s.occlude * Math.max(0, 1 - 0.45 * s.occludeX * s.occludeX) * Math.min(1.7, 0.4 + 0.6 * s.occludeSize);
    // (the light comes mostly through the middle of the window: a craft that hides two thirds of it hides nearly all the light)
    s.cover = Math.min(1, out.cover * 1.45);
    // (a craft that stands in front of the whole window cuts its light off outright, the moment it does)
    s.key = 1 - Math.min(0.85, Math.max(0.5 * covered, 0.85 * s.cover));
    // A flyer's lights are out beyond the traffic: whatever stands in the window stands in
    // their way too. A searchlight is on the craft itself, turned on the window, and nothing
    // is in its way. Whichever is the stronger is what pours in.
    const flyer = s.flood * (1 - Math.min(0.95, Math.max(0.6 * covered, s.cover)));
    const searchlight = 1.15 * out.beam;
    s.sweep = Math.max(flyer, searchlight);
    if (searchlight > flyer && out.beam > 0.02) s.sweepX = out.beamX;
    // everything that reaches the eye: the window, a beam through it, and the glare of a lit screen outside
    const glow = this.outside.glow;
    s.level = s.key + 1.6 * s.sweep + 1.1 * (0.2126 * glow[0] + 0.7152 * glow[1] + 0.0722 * glow[2]);
  }
}
