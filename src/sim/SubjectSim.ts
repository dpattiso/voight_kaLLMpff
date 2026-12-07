/**
 * Placeholder subject for milestone 1. It turns a handful of debug parameters into
 * live biometrics so the scene can be tuned. Milestone 2 replaces the parameter
 * source with the real simulation (human vs replicant, difficulty curve).
 */
export interface SubjectParams {
  pupilBase: number;     // resting pupil radius, fraction of iris
  dilationGain: number;  // extra dilation at full arousal
  latency: number;       // seconds between stimulus and involuntary response
  flutter: number;       // amplitude of the idle iris oscillation
  blushBase: number;
  blushGain: number;
  bpmBase: number;
  bpmGain: number;
  respRate: number;      // breaths per minute
  gazeWander: number;
  autoBlink: boolean;
}

export interface Biometrics {
  pupil: number;
  gazeX: number;
  gazeY: number;
  blink: number;
  blush: number;
  bpm: number;
  heartPhase: number;
  breath: number;        // 0 exhaled .. 1 inhaled
  respRate: number;
  arousal: number;
  lastLatency: number | null;
}

export const defaultParams = (): SubjectParams => ({
  pupilBase: 0.36,
  dilationGain: 0.2,
  latency: 0.3,
  flutter: 0.012,
  blushBase: 0.18,
  blushGain: 0.55,
  bpmBase: 72,
  bpmGain: 28,
  respRate: 14,
  gazeWander: 0.035,
  autoBlink: true,
});

const approach = (cur: number, target: number, tau: number, dt: number) =>
  cur + (target - cur) * (1 - Math.exp(-dt / tau));

export class SubjectSim {
  params = defaultParams();
  readonly bio: Biometrics = {
    pupil: 0.36, gazeX: 0, gazeY: 0, blink: 0, blush: 0.18, bpm: 72,
    heartPhase: 0, breath: 0, respRate: 14, arousal: 0, lastLatency: null,
  };
  private t = 0;
  private pending: number[] = [];
  private pupilResp = 0;
  private breathPhase = 0;
  private gazeTX = 0;
  private gazeTY = 0;
  private nextSaccade = 1;
  private nextBlink = 2.5;
  private blinkT = -1;
  private manualBlink = 0;

  /** Present an emotional stimulus; the involuntary response fires after the latency. */
  stimulate(): void {
    this.pending.push(this.t + this.params.latency);
    this.bio.lastLatency = this.params.latency;
  }

  blinkNow(): void {
    if (this.blinkT < 0) this.blinkT = 0;
  }

  setManualBlink(v: number): void {
    this.manualBlink = v;
  }

  update(dt: number): void {
    const p = this.params;
    const b = this.bio;
    this.t += dt;
    const t = this.t;

    while (this.pending.length && this.pending[0] <= t) {
      this.pending.shift();
      b.arousal = Math.min(1.5, b.arousal + 1);
    }
    b.arousal *= Math.exp(-dt / 3.5);

    // pupil: quick involuntary dilation plus idle flutter (hippus)
    this.pupilResp = approach(this.pupilResp, b.arousal, 0.22, dt);
    const hippus = Math.sin(t * 1.9) * 0.55 + Math.sin(t * 4.3 + 1.3) * 0.3 + Math.sin(t * 9.1 + 0.4) * 0.15;
    b.pupil = Math.min(0.82, Math.max(0.14, p.pupilBase + p.dilationGain * this.pupilResp + p.flutter * hippus));

    // blush is slow, heart rate in between
    b.blush = approach(b.blush, Math.min(1, p.blushBase + p.blushGain * b.arousal), 2.2, dt);
    b.bpm = approach(b.bpm, p.bpmBase + p.bpmGain * b.arousal, 1.4, dt);
    b.heartPhase = (b.heartPhase + (dt * b.bpm) / 60) % 1;

    b.respRate = p.respRate * (1 + 0.5 * b.arousal);
    this.breathPhase += (dt * b.respRate) / 60;
    b.breath = 0.5 - 0.5 * Math.cos(this.breathPhase * Math.PI * 2);

    // saccades and tremor
    if (t > this.nextSaccade) {
      this.nextSaccade = t + 0.5 + Math.random() * 2.6;
      this.gazeTX = (Math.random() * 2 - 1) * p.gazeWander;
      this.gazeTY = (Math.random() * 2 - 1) * p.gazeWander * 0.6;
    }
    const tremor = 0.0012;
    b.gazeX = approach(b.gazeX, this.gazeTX, 0.035, dt) + (Math.random() - 0.5) * tremor;
    b.gazeY = approach(b.gazeY, this.gazeTY, 0.035, dt) + (Math.random() - 0.5) * tremor;

    // blinks
    if (p.autoBlink && this.blinkT < 0 && t > this.nextBlink) this.blinkT = 0;
    let blink = 0;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const close = 0.085, open = 0.2;
      if (this.blinkT < close) blink = this.blinkT / close;
      else if (this.blinkT < close + open) blink = 1 - (this.blinkT - close) / open;
      else {
        this.blinkT = -1;
        this.nextBlink = t + 2.5 + Math.random() * 5;
      }
    }
    b.blink = Math.max(blink, this.manualBlink);
  }
}
