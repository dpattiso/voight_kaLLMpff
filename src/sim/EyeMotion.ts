import { clamp, gaussian, type Rng } from './rng';

/** Where the eye and the head are, as the camera on the machine sees them. */
export interface EyePose {
  /** Eye rotation relative to the head, in screen units (the iris is about 0.9 across its radius). */
  gazeX: number;
  gazeY: number;
  /** Head position relative to the camera, same units. Moves the whole picture: lids, skin and eye. */
  headX: number;
  headY: number;
  /** Head distance as a zoom factor around 1. */
  headScale: number;
  /** Head tilt in radians. */
  headRoll: number;
  /** 0 open .. 1 closed. */
  blink: number;
}

export interface EyeMotionParams {
  /** Typical size of a glance away from the examiner. */
  gazeWander: number;
  /** 1 is average. */
  blinkRate: number;
  /** How much the subject fidgets. 1 is average; nervous subjects run high, sedated ones low. */
  restlessness: number;
  /** Pressure the subject is under right now, 0 calm .. about 1.5. Makes them blink more. */
  stress: number;
  /** 0 blinks at perfectly even intervals .. 1 as unevenly as a person. */
  blinkJitter: number;
  /** 0..1: how readily one blink becomes a flurry. */
  blinkFlutter: number;
  /** 0..1: slow, heavy-lidded closures. */
  blinkHeavy: number;
}

/** Minimum-jerk easing: how a limb or an eye actually travels between two points. */
const minJerk = (u: number) => u * u * u * (10 + u * (-15 + 6 * u));

/** A value that wanders randomly around zero with a given spread and memory (Ornstein-Uhlenbeck). */
class Wander {
  value = 0;
  step(dt: number, sigma: number, tau: number, rng: Rng): number {
    this.value += (-this.value / tau) * dt + sigma * Math.sqrt((2 * dt) / tau) * gaussian(rng);
    return this.value;
  }
}

/** A damped spring: follows a moving target smoothly, with a little overshoot. */
class Spring {
  value: number;
  velocity = 0;
  constructor(initial = 0) {
    this.value = initial;
  }
  step(dt: number, target: number, omega: number, damping: number): number {
    const accel = omega * omega * (target - this.value) - 2 * damping * omega * this.velocity;
    this.velocity += accel * dt;
    this.value += this.velocity * dt;
    return this.value;
  }
}

interface Saccade {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  elapsed: number;
  duration: number;
}

/**
 * Humanlike movement of a head and eye held in front of a fixed camera.
 *
 * The head is never still: it rises and falls with breathing, sways slowly and
 * unpredictably, and every so often resettles. All of that passes through a
 * damped spring, so nothing starts or stops abruptly.
 *
 * The eye holds a fixation with slow drift and tiny corrective microsaccades,
 * and now and then jumps to a new point: mostly small re-fixations near the
 * examiner, sometimes a glance away followed by a return. Jumps follow a
 * minimum-jerk path whose duration grows with distance, overshoot slightly and
 * settle. The eye also counter-rotates against quick head movement, as it does
 * when a person keeps looking at one thing while shifting in their seat.
 *
 * Blinking builds like an urge: it fills at the person's own rate, faster
 * under stress, and a blink comes when it passes a threshold that is redrawn
 * each time. A wide spread in that threshold gives a person's uneven rhythm;
 * a narrow one gives the even tick of something imitating a blink.
 */
/** The most of its travel the lid is shown to cover in one frame, coming down and going up. */
/**
 * How far the head goes after eyes that have gone to something off to one side, as a part of how far
 * they went, across and up. Nobody looks out of a window with their eyes alone: the head starts after
 * them a moment later and turns a little of the way, and the eyes give back what it has turned.
 */
export const HEAD_GOES = [0.26, 0.18];
/** A blink's three parts, in seconds: each the least it takes, and how much longer it may. */
export const BLINK = { close: [0.034, 0.014], hold: [0.008, 0.014], open: [0.072, 0.036] };
const LID_DOWN = 0.62;
const LID_UP = 0.4;

export class EyeMotion {
  readonly pose: EyePose = { gazeX: 0, gazeY: 0, headX: 0, headY: 0, headScale: 1, headRoll: 0, blink: 0 };
  autoBlink = true;

  private t = 0;
  // head
  private readonly swayX = new Wander();
  private readonly swayY = new Wander();
  private readonly swayZ = new Wander();
  private readonly swayRoll = new Wander();
  private readonly headX = new Spring();
  private readonly headY = new Spring();
  private readonly headZ = new Spring();
  private readonly headRoll = new Spring();
  private postureX = 0;
  private postureY = 0;
  private postureRoll = 0;
  private nextPosture = 4;
  private headSlowX = 0;
  private headSlowY = 0;
  // eye
  private fixX = 0;
  private fixY = 0;
  private eyeX = 0;
  private eyeY = 0;
  private readonly driftX = new Wander();
  private readonly driftY = new Wander();
  private saccade: Saccade | undefined;
  private away = false;
  private nextSaccade = 0.8;
  private nextMicro = 0.5;
  // blink
  private blinkT = -1;
  /** The lid as it is shown: see update. And how far down it has been without having been shown there yet. */
  private lidShown = 0;
  private lidOwed = 0;
  private blinkDepth = 1;
  private blinkClose = 0.08;
  private blinkHold = 0.03;
  private blinkOpen = 0.19;
  private blinkUrge = 0.4;
  private blinkAt = 1;
  private blinkHoldUntil = 0;
  private flurry = 0;
  private flurryIn = 0;
  private heavy = 0;

  private leanZ = 0;
  private leanY = 0;
  private leanUntil = 0;
  /** Following something off to one side with the eyes, the head turned part of the way after them. */
  private following = false;
  private turnX = 0;
  private turnY = 0;
  private jitter = 1;
  /** Where the eyes rest when it is not on the lens (see regard): where that is, and how far they have gone over to it. */
  private restX = 0;
  private restY = 0;
  private restAtX = 0;
  private restAtY = 0;

  constructor(private readonly rng: Rng = Math.random) {}

  /**
   * Somebody in the chair rests their eyes on the lens, having been told to. One who has got to their
   * feet has them on the examiner, and everything else the eyes do (the small shifts, the glances
   * away and back) is done from there. x, y: where that is in the lens's picture; nothing: on the lens again.
   */
  regard(x = 0, y = 0): void {
    this.restX = x;
    this.restY = y;
  }

  blinkNow(): void {
    if (this.blinkT < 0) this.startBlink(1);
  }

  /** Look off to one side, or down, for a moment, then come back. */
  glance(kind: 'away' | 'down', hold = 1.1): void {
    const side = this.rng() < 0.5 ? -1 : 1;
    const [x, y] =
      kind === 'away' ? [side * (0.09 + 0.04 * this.rng()), -0.015] : [side * 0.03, -0.085 - 0.03 * this.rng()];
    this.startSaccade(x, y);
    this.away = true;
    this.following = false;
    this.nextSaccade = this.t + hold;
    this.nextMicro = this.t + 0.4;
  }

  /**
   * Turn the eyes to something well off to one side (x, y: where the gaze goes)
   * and keep them on it for up to hold seconds, the head going a little of the
   * way after them; then come back. While it lasts, follow() keeps the eyes on
   * the thing as it moves.
   */
  watch(x: number, y: number, hold = 1): void {
    const dist = this.startSaccade(x, y);
    // something has caught the eye, and it goes to it as fast as an eye can: a tenth of a second for a long look aside
    if (this.saccade) this.saccade.duration = 0.028 + 0.16 * dist;
    this.away = true;
    this.following = true;
    this.turnX = HEAD_GOES[0] * x;
    this.turnY = HEAD_GOES[1] * y;
    this.nextSaccade = this.t + hold;
    this.nextMicro = this.t + 0.4;
    // people often blink as they make a large eye movement (see moveEye)
    if (
      dist > 0.05 &&
      this.blinkT < 0 &&
      this.autoBlink &&
      this.t > this.blinkHoldUntil &&
      this.rng() < 0.35 * this.jitter
    ) {
      this.startBlink(0.85 + 0.15 * this.rng());
      this.blinkUrge = 0;
    }
  }

  /** Keep the eyes on what watch() turned them to, now that it is here. */
  follow(x: number, y: number): void {
    if (!this.following) return;
    this.fixX = x;
    this.fixY = y;
    this.turnX = HEAD_GOES[0] * x;
    this.turnY = HEAD_GOES[1] * y;
  }

  /** Whether the eyes are off the lens, on something else. */
  get lookingAway(): boolean {
    return this.away;
  }

  /**
   * Come toward the lens or pull away from it, and hold there for a while
   * before settling back. toward: how much closer (negative is further); rise:
   * how far the head lifts.
   */
  lean(toward: number, rise: number, seconds = 3): void {
    this.leanZ = toward;
    this.leanY = rise;
    this.leanUntil = this.t + seconds;
  }

  /** Fix on the examiner and hold it, unblinking. */
  stare(seconds = 3.5): void {
    this.startSaccade(0, 0.004);
    this.away = false;
    this.following = false;
    this.nextSaccade = this.t + seconds;
    this.blinkHoldUntil = this.t + seconds;
  }

  /** breath: 0 exhaled .. 1 inhaled. */
  update(dt: number, p: EyeMotionParams, breath: number): void {
    // fixed small steps keep the springs stable and the motion identical at any frame rate
    let remaining = Math.min(dt, 0.25);
    let shut = 0;
    while (remaining > 1e-6) {
      const h = Math.min(remaining, 1 / 120);
      this.step(h, p, breath);
      remaining -= h;
      shut = Math.max(shut, this.pose.blink);
    }
    // A blink is over in a fifth of a second, and a game drawn slowly (30 frames a second, when the
    // machine is running hot) saw the lid shut within a single frame, or never saw it shut at all:
    // the eye's outline jumped, and it read as a spasm and not as a blink. So what is shown of the
    // lid is held to what a frame can carry: it comes down over two frames at least, it is always
    // seen as far down as it went, and it goes back up over three. At 60 frames a second a blink
    // moves less than this in a frame anyway, and nothing is changed.
    this.lidOwed = Math.max(this.lidOwed, shut);
    if (this.lidShown < this.lidOwed) {
      this.lidShown = Math.min(this.lidOwed, this.lidShown + LID_DOWN);
      if (this.lidShown >= this.lidOwed) this.lidOwed = 0;
    } else {
      this.lidOwed = 0;
      this.lidShown = Math.max(this.pose.blink, this.lidShown - LID_UP);
    }
    this.pose.blink = this.lidShown;
  }

  private step(dt: number, p: EyeMotionParams, breath: number): void {
    this.t += dt;
    this.jitter = p.blinkJitter;
    this.moveHead(dt, p, breath);
    this.moveEye(dt, p);
    this.moveLids(dt, p);
  }

  private moveHead(dt: number, p: EyeMotionParams, breath: number): void {
    const rng = this.rng;
    const r = p.restlessness;
    // slow, aimless postural sway
    const sx = this.swayX.step(dt, 0.016 * r, 3.2, rng);
    const sy = this.swayY.step(dt, 0.009 * r, 2.6, rng);
    const sz = this.swayZ.step(dt, 0.006 * r, 4.5, rng);
    const sr = this.swayRoll.step(dt, 0.004 * r, 3.8, rng);
    // every so often the subject resettles in the chair
    if (this.t > this.nextPosture) {
      this.nextPosture = this.t + (5 + 11 * rng()) / Math.sqrt(r);
      this.postureX = clamp(this.postureX * 0.4 + gaussian(rng) * 0.035 * r, -0.09, 0.09);
      this.postureY = clamp(this.postureY * 0.4 + gaussian(rng) * 0.02 * r, -0.05, 0.05);
      this.postureRoll = clamp(gaussian(rng) * 0.01 * r, -0.03, 0.03);
    }
    // breathing lifts the head on the inhale and brings it a touch closer
    const lift = 0.014 * (breath - 0.5);
    // a deliberate lean, for as long as it is held
    const leaning = this.t < this.leanUntil ? 1 : 0;
    const pose = this.pose;
    // and the head goes a little of the way after eyes that are on something off to one side
    const turned = this.following ? 1 : 0;
    pose.headX = this.headX.step(dt, sx + this.postureX + turned * this.turnX, 4.2, 0.78);
    pose.headY = this.headY.step(dt, sy + this.postureY + lift + leaning * this.leanY + turned * this.turnY, 4.6, 0.8);
    pose.headScale = 1 + this.headZ.step(dt, sz + 0.005 * (breath - 0.5) + leaning * this.leanZ, 3.5, 0.85);
    pose.headRoll = this.headRoll.step(dt, sr + this.postureRoll, 3.6, 0.85);
    // remember where the head has been lately, for the eye's counter-rotation
    const k = 1 - Math.exp(-dt / 0.45);
    this.headSlowX += (pose.headX - this.headSlowX) * k;
    this.headSlowY += (pose.headY - this.headSlowY) * k;
  }

  private startSaccade(toX: number, toY: number): number {
    const dist = Math.hypot(toX - this.eyeX, toY - this.eyeY);
    // overshoot a little along the direction of travel; the settle afterwards corrects it
    const over = 1 + 0.06 * Math.min(1, dist / 0.05);
    this.saccade = {
      fromX: this.eyeX,
      fromY: this.eyeY,
      toX: this.eyeX + (toX - this.eyeX) * over,
      toY: this.eyeY + (toY - this.eyeY) * over,
      elapsed: 0,
      duration: 0.026 + 0.38 * dist, // bigger jumps take longer
    };
    this.fixX = toX;
    this.fixY = toY;
    this.driftX.value = 0;
    this.driftY.value = 0;
    return dist;
  }

  private moveEye(dt: number, p: EyeMotionParams): void {
    const rng = this.rng;
    const r = p.restlessness;
    const w = p.gazeWander;

    if (!this.saccade && this.t > this.nextSaccade) {
      let tx: number, ty: number;
      if (this.away) {
        // come back to the examiner
        this.away = false;
        this.following = false;
        tx = gaussian(rng) * 0.3 * w;
        ty = gaussian(rng) * 0.2 * w;
        this.nextSaccade = this.t + 0.5 - (1.1 * Math.log(1 - rng())) / Math.sqrt(r);
      } else if (rng() < Math.min(0.5, 0.2 * r)) {
        // glance away: more often down and to the side than up
        this.away = true;
        const angle = rng() * Math.PI * 2;
        const size = w * (1.3 + 1.5 * rng());
        tx = Math.cos(angle) * size;
        ty = Math.sin(angle) * size * 0.6 - 0.35 * size;
        this.nextSaccade = this.t + 0.3 + 0.9 * rng();
      } else {
        // small re-fixation near where they were looking
        tx = this.fixX * 0.3 + gaussian(rng) * 0.4 * w;
        ty = this.fixY * 0.3 + gaussian(rng) * 0.25 * w;
        this.nextSaccade = this.t + 0.45 - (1.2 * Math.log(1 - rng())) / Math.sqrt(r);
      }
      const dist = this.startSaccade(tx, ty);
      // people often blink as they make a large eye movement
      // (something only imitating a blink does not: its lids keep their own time)
      if (
        dist > 0.05 &&
        this.blinkT < 0 &&
        this.autoBlink &&
        this.t > this.blinkHoldUntil &&
        rng() < 0.35 * p.blinkJitter
      ) {
        this.startBlink(0.85 + 0.15 * rng());
        this.blinkUrge = 0;
      }
      this.nextMicro = this.t + 0.3 + 0.8 * rng();
    }

    // microsaccades: tiny corrections that pull the drifting eye back onto its target
    // (not while the eye is following something: it is carried along smoothly then)
    if (!this.saccade && !this.following && this.t > this.nextMicro) {
      this.nextMicro = this.t + 0.35 + 1.1 * rng();
      this.startSaccade(this.fixX + gaussian(rng) * 0.004, this.fixY + gaussian(rng) * 0.003);
    }

    if (this.saccade) {
      const s = this.saccade;
      s.elapsed += dt;
      const u = Math.min(1, s.elapsed / s.duration);
      const e = minJerk(u);
      this.eyeX = s.fromX + (s.toX - s.fromX) * e;
      this.eyeY = s.fromY + (s.toY - s.fromY) * e;
      if (u >= 1) this.saccade = undefined;
    } else {
      // hold fixation: slow drift, and a quick settle after any overshoot
      const dx = this.driftX.step(dt, 0.0035, 0.7, rng);
      const dy = this.driftY.step(dt, 0.0028, 0.7, rng);
      const k = 1 - Math.exp(-dt / 0.05);
      this.eyeX += (this.fixX + dx - this.eyeX) * k;
      this.eyeY += (this.fixY + dy - this.eyeY) * k;
    }

    // keep looking at the same thing while the head moves
    const pose = this.pose;
    const tremor = 0.00012;
    // (and all of it about where they are resting their eyes, which they go over to as quickly as to anything)
    const over = 1 - Math.exp(-dt / 0.07);
    this.restAtX += (this.restX - this.restAtX) * over;
    this.restAtY += (this.restY - this.restAtY) * over;
    pose.gazeX = this.restAtX + this.eyeX - 0.5 * (pose.headX - this.headSlowX) + gaussian(rng) * tremor;
    pose.gazeY = this.restAtY + this.eyeY - 0.5 * (pose.headY - this.headSlowY) + gaussian(rng) * tremor;
  }

  private startBlink(depth: number): void {
    const rng = this.rng;
    // A blink is quick. Measured, the lid is down in about a twenty-fifth of a second and up again in
    // under a tenth: an eighth to a sixth of a second in all (the figure usually given is 100 to 150
    // thousandths, and up to 400 for a slow one). Heavy lids take longer over it, but not twice as long.
    const slow = 1 + 0.55 * this.heavy;
    this.blinkT = 0;
    this.blinkDepth = depth;
    this.blinkClose = (BLINK.close[0] + BLINK.close[1] * rng()) * slow;
    this.blinkHold = (BLINK.hold[0] + BLINK.hold[1] * rng()) * (1 + 1.5 * this.heavy);
    this.blinkOpen = (BLINK.open[0] + BLINK.open[1] * rng()) * slow;
  }

  private moveLids(dt: number, p: EyeMotionParams): void {
    const rng = this.rng;
    this.heavy = p.blinkHeavy;
    const resting = this.blinkT < 0;
    if (resting) {
      // the urge to blink fills at the person's own rate, and faster under pressure
      this.blinkUrge += (dt * p.blinkRate * (1 + 1.4 * p.stress)) / 4.2;
      this.flurryIn -= dt;
    }
    if (this.autoBlink && resting && this.t > this.blinkHoldUntil) {
      if (this.flurry > 0 && this.flurryIn <= 0) {
        this.flurry--;
        this.startBlink(0.8 + 0.2 * rng());
      } else if (this.blinkUrge >= this.blinkAt) {
        // most blinks are full; some are lazy half-blinks
        this.startBlink(rng() < 0.15 ? 0.55 + 0.25 * rng() : 1);
        this.blinkUrge = 0;
        this.blinkAt = 1 + p.blinkJitter * (1.5 * rng() - 0.75);
        // a flurry of blinks: some people do it anyway, most do it when rattled
        const chance = p.blinkFlutter * (0.6 + 0.9 * p.stress);
        this.flurry = rng() < chance ? (rng() < 0.3 ? 2 : 1) : 0;
      }
    }
    let blink = 0;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const t = this.blinkT;
      if (t < this.blinkClose) {
        const u = t / this.blinkClose;
        blink = u * u; // the lid accelerates shut
      } else if (t < this.blinkClose + this.blinkHold) {
        blink = 1;
      } else if (t < this.blinkClose + this.blinkHold + this.blinkOpen) {
        const u = (t - this.blinkClose - this.blinkHold) / this.blinkOpen;
        blink = 1 - minJerk(u); // and reopens more gently
      } else {
        this.blinkT = -1;
        this.flurryIn = 0.1 + 0.12 * rng();
      }
      blink *= this.blinkDepth;
    }
    this.pose.blink = blink;
  }
}
