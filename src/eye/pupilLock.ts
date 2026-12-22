// The machine's hold on the pupil.
//
// The machine measures a pupil it can see. It finds the dark round thing in the middle of its picture,
// closes its caliper on that, and reads off how wide it is. Take the eye out of the picture (the subject
// gets up), or put a breath of smoke between the eye and the lens, and there is no dark round thing to
// find: the machine has nothing to measure, and says so. Its strip of the pupil's width goes flat, and
// in the scope its caliper, which has to be on something, goes hunting: it closes on whatever shape in
// the picture looks most like a pupil for a moment (a knot of smoke, a shadow), reads nothing off it,
// and jumps to the next. When the smoke has cleared, or the eye is back, it must see the pupil steadily
// for a moment before it will say it has it again.

export const PUPIL_LOCK = {
  /** How much of the pupil must be hidden before the machine loses it, and how little before it can find it again. */
  losesAt: 0.5,
  findsAt: 0.3,
  /** How long it must have been without the pupil before it lets go (seconds), and how long it must see it again before it has it. */
  letsGo: 0.15,
  finds: 0.6,
  /** With nothing to hold: how long it stays on each thing it takes for a pupil, at the least and the most (seconds). */
  stays: [0.12, 0.55] as const,
  /** How far from the middle of the eyepiece it will go looking, in half-heights of the picture. */
  reach: 0.55,
  /** How small and how large a thing it will take for a pupil (its radius, in half-heights of the picture). */
  sizes: [0.03, 0.2] as const,
  /** How fast what it has hold of drifts while it is on it, in half-heights a second: smoke moves. */
  drifts: 0.12,
};

export class PupilLock {
  /** Whether the machine has the pupil. */
  locked = true;
  /**
   * With nothing to hold: what it has taken for a pupil instead. Where that is, from the middle of the
   * eyepiece (x, y), and how big (r): all in half-heights of the picture.
   */
  readonly taken = { x: 0, y: 0, r: 0.1 };
  private without = 0;
  private seen = 0;
  private stay = 0;
  private readonly drift = { x: 0, y: 0 };

  /** random: the dice it hunts by. */
  constructor(private readonly random: () => number = Math.random) {}

  /**
   * Take it on by so long.
   * hidden: how much of the pupil is hidden from the lens by what is in front of it, 0 none .. 1 all.
   * inShot: whether the eye is where the lens is looking at all.
   */
  update(dt: number, hidden: number, inShot: boolean): void {
    const sees = inShot && hidden < (this.locked ? PUPIL_LOCK.losesAt : PUPIL_LOCK.findsAt);
    if (this.locked) {
      this.without = sees ? 0 : this.without + dt;
      if (this.without < PUPIL_LOCK.letsGo) return;
      this.locked = false;
      this.seen = 0;
      this.stay = 0;
    } else {
      this.seen = sees ? this.seen + dt : 0;
      if (this.seen >= PUPIL_LOCK.finds) {
        this.locked = true;
        this.without = 0;
        return;
      }
    }
    this.stay -= dt;
    if (this.stay > 0) {
      this.taken.x += this.drift.x * dt;
      this.taken.y += this.drift.y * dt;
      return;
    }
    // on to the next thing that might be one
    const [briefest, longest] = PUPIL_LOCK.stays;
    const [smallest, largest] = PUPIL_LOCK.sizes;
    const way = 2 * Math.PI * this.random();
    const out = PUPIL_LOCK.reach * Math.sqrt(this.random());
    this.taken.x = out * Math.cos(way);
    this.taken.y = out * Math.sin(way);
    // (small things oftener than large)
    const size = this.random();
    this.taken.r = smallest + (largest - smallest) * size * size;
    this.stay = briefest + (longest - briefest) * this.random();
    const goes = 2 * Math.PI * this.random();
    this.drift.x = PUPIL_LOCK.drifts * Math.cos(goes);
    this.drift.y = PUPIL_LOCK.drifts * Math.sin(goes);
  }

  /** A new subject, with their eye at the lens: the machine has it. */
  reset(): void {
    this.locked = true;
    this.without = this.seen = this.stay = 0;
  }
}
