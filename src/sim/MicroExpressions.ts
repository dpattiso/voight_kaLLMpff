import { clamp, type Rng } from './rng';

// The small things a face does before its owner can stop it. They are too
// slight and too quick to read on the machine's screen; the scope shows them.
//
//   A flicker of expression: a flinch of the lower lid, or a flash of the
//   brow, a fraction of a second after a provoking phrase lands and gone in a
//   fifth of a second. A person cannot hold one back. A replicant has to
//   produce it, so it comes late and stays too long, if it comes at all.
//
//   Strain: under sustained pressure a person's lower lid starts to tremble in
//   short bursts, and a sheen of sweat comes out on the skin.

/** What the face around the eye is doing at one moment. */
export interface Expression {
  /** 0 .. 1: the lower lid drawn up and the skin under it bunched. */
  squint: number;
  /** -1 .. 1: the brow pulled down (a frown) or thrown up (a flash). */
  brow: number;
  /** 0 .. 1: how hard the lower lid is trembling. */
  tremor: number;
  /** 0 .. 1: sweat on the skin. */
  sweat: number;
}

/** The subject's own way with these, from the response model. */
export interface ExpressionTraits {
  microChance: number;
  microDelay: number;
  microHold: number;
  strain: number;
}

interface Flicker {
  start: number;
  attack: number;
  hold: number;
  release: number;
  squint: number;
  brow: number;
}

const smooth = (x: number) => {
  const k = clamp(x, 0, 1);
  return k * k * (3 - 2 * k);
};

/** Pressure below this draws no strain at all. */
const STRAIN_THRESHOLD = 0.3;

export class MicroExpressions {
  readonly out: Expression = { squint: 0, brow: 0, tremor: 0, sweat: 0 };
  /** Every flicker so far: when it began and how long it was held. For tests and tuning. */
  readonly log: Array<{ start: number; hold: number }> = [];
  private t = 0;
  private flickers: Flicker[] = [];
  private tremorUntil = 0;
  private tremorSize = 0;

  constructor(private readonly rng: Rng) {}

  reset(): void {
    this.flickers = [];
    this.log.length = 0;
    this.tremorUntil = 0;
    this.out.squint = this.out.brow = this.out.tremor = this.out.sweat = 0;
  }

  /**
   * A phrase has landed. felt is how provoking it was to this subject, 0..1.
   * Whether a flicker follows, when, and for how long is the subject's own.
   */
  cue(felt: number, traits: ExpressionTraits): void {
    // neutral questions draw nothing; the chance climbs with how hard the phrase hits
    const chance = traits.microChance * smooth((felt - 0.2) / 0.45);
    if (this.rng() >= chance) return;
    this.flicker(felt, traits, traits.microDelay * (0.8 + 0.4 * this.rng()));
  }

  /** An unprompted twitch, as a nervous subject has. */
  twitch(traits: ExpressionTraits): void {
    this.flicker(0.25 + 0.3 * this.rng(), traits, 0);
  }

  private flicker(size: number, traits: ExpressionTraits, delay: number): void {
    const hold = traits.microHold * (0.7 + 0.6 * this.rng());
    const strength = clamp(size, 0, 1) * (0.6 + 0.4 * this.rng());
    const kind = this.rng();
    this.flickers.push({
      start: this.t + delay,
      // a real one snaps on and off; one that is held is also slow to arrive and to leave
      attack: 0.05 + 0.15 * hold,
      hold,
      release: 0.12 + 0.3 * hold,
      // most are a flinch of the lower lid; some a flash of the brow; a few a frown, which narrows the eye too
      squint: kind < 0.55 ? strength : kind < 0.85 ? 0 : 0.4 * strength,
      brow: kind < 0.55 ? 0 : kind < 0.85 ? strength : -0.8 * strength,
    });
    this.log.push({ start: this.t + delay, hold });
  }

  /** pressure: how worked up the subject is right now, 0 at rest to about 1.5. */
  update(dt: number, pressure: number, traits: ExpressionTraits): void {
    this.t += dt;
    const out = this.out;
    let squint = 0,
      brow = 0;
    for (const f of this.flickers) {
      const age = this.t - f.start;
      if (age <= 0) continue;
      const level = smooth(age / f.attack) * (1 - smooth((age - f.attack - f.hold) / f.release));
      squint += f.squint * level;
      brow += f.brow * level;
    }
    this.flickers = this.flickers.filter((f) => this.t - f.start < f.attack + f.hold + f.release);
    out.squint = clamp(squint, 0, 1);
    out.brow = clamp(brow, -1, 1);

    // strain: the lid trembles in bursts, more often the harder the subject is pressed
    const strained = Math.max(0, traits.strain * pressure - STRAIN_THRESHOLD);
    if (this.t >= this.tremorUntil && this.rng() < 1.4 * strained * dt) {
      this.tremorUntil = this.t + 0.4 + 1.2 * this.rng();
      this.tremorSize = clamp(0.45 + strained, 0, 1);
    }
    const trembling = this.t < this.tremorUntil ? this.tremorSize : 0;
    out.tremor += (trembling - out.tremor) * (1 - Math.exp(-dt / 0.12));

    // sweat comes out over ten seconds or so, and takes much longer to dry
    const wet = clamp(1.1 * strained, 0, 1);
    out.sweat += (wet - out.sweat) * (1 - Math.exp(-dt / (wet > out.sweat ? 10 : 40)));
  }
}
