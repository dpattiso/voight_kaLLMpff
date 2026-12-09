/** How long a pull on the cigarette takes before the smoke comes out. */
export const DRAG_SECONDS = 1.5;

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
   * How far the last breath of smoke has climbed past the eye: 0 still below
   * the picture, 1 over the whole of it. It comes up from the cigarette, so it
   * reaches the lower lid first.
   */
  smokeRise = 1;
  /** Seconds since the last breath out. */
  private breathAge = 99;
  /** Called at the moment the smoke is breathed out. */
  onExhale: () => void = () => {};
  private dragLeft = 0;
  private t = 0;

  light(on: boolean): void {
    this.lit = on;
    this.dragLeft = 0;
    this.breathAge = 99;
    this.smoke = 0;
  }

  /** Take a pull. The exhale follows DRAG_SECONDS later. */
  drag(): void {
    if (this.lit && this.dragLeft <= 0) this.dragLeft = DRAG_SECONDS;
  }

  update(dt: number): void {
    this.t += dt;
    let target = 0;
    if (this.lit) {
      // at rest the ember smoulders unevenly; drawing on it makes it flare
      target = 0.07 + 0.03 * Math.sin(this.t * 2.3) * Math.sin(this.t * 0.7);
      if (this.dragLeft > 0) {
        target = 1;
        this.dragLeft -= dt;
        if (this.dragLeft <= 0) {
          this.breathAge = 0;
          this.onExhale();
        }
      }
    }
    this.ember = approach(this.ember, target, target > this.ember ? 0.35 : 0.6, dt);
    // A breath of smoke does not arrive all at once. It drifts up from below and takes a
    // second or two to reach the eye, thickening as it comes, and then thins away over several.
    this.breathAge += dt;
    const a = this.breathAge;
    this.smoke = 1.55 * (1 - Math.exp(-a / 1.0)) * Math.exp(-a / 4.4);
    this.smokeRise = 1 - Math.exp(-a / 1.5);
  }
}
