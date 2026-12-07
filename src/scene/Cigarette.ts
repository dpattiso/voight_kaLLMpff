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
  /** Called at the moment the smoke is breathed out. */
  onExhale: () => void = () => {};
  private dragLeft = 0;
  private t = 0;

  light(on: boolean): void {
    this.lit = on;
    this.dragLeft = 0;
    if (!on) this.smoke = 0;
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
          this.smoke = 1;
          this.onExhale();
        }
      }
    }
    this.ember = approach(this.ember, target, target > this.ember ? 0.35 : 0.6, dt);
    this.smoke *= Math.exp(-dt / 4.2);
  }
}
