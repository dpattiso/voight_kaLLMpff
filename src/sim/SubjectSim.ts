import { WindowWatcher, type Passing } from './WindowWatcher';
import { buildModel, type ResponseModel } from './model';
import { EyeMotion } from './EyeMotion';
import { MicroExpressions } from './MicroExpressions';
import { clamp, gaussian, seededRng, type Rng } from './rng';

/** Live signals the machine displays. */
export interface Biometrics {
  pupil: number;
  gazeX: number;
  gazeY: number;
  /** Head position, zoom and tilt relative to the camera. */
  headX: number;
  headY: number;
  headScale: number;
  headRoll: number;
  blink: number;
  blush: number;
  bpm: number;
  heartPhase: number;
  breath: number; // 0 exhaled .. 1 inhaled
  respRate: number;
  /** Measured pupil response above resting level, 0..1. Drives the bar gauge. */
  response: number;
  /** 1 at the moment a stimulus is delivered, fading over half a second. */
  stimulusFlash: number;
  /** 0 dry .. 1 welling up. */
  tears: number;
  /** How far the light on the eye is from the room's normal level: a flyer's beam, or a speeder's shadow. */
  glare: number;
  /** The face around the eye: flickers of expression, and the signs of strain. Read by eye, through the scope. */
  squint: number;
  /**
   * 0 .. 1: how far the lids have closed against a light shone in the eye. A
   * reflex like the pupil's, and like it the same in everyone: it is no sign of
   * anything but the light.
   */
  wince: number;
  brow: number;
  tremor: number;
  sweat: number;
}

/** What the instruments measured for one stimulus. */
export interface StimulusRecord {
  time: number;
  intensity: number;
  /** Seconds to the onset of dilation, or null if the pupil never responded. */
  latency: number | null;
  peakDilation: number;
  blushDelta: number;
  bpmDelta: number;
  /** True once the measurement window has closed. */
  done: boolean;
  /**
   * The light in the room changed while the pupil was being read, enough to
   * move it by itself: what the pupil did after this question says nothing
   * about the subject.
   */
  disturbed?: boolean;
}

/**
 * The pupil's answer to light. It is a reflex and has nothing to do with
 * feeling: everyone has it, person or replicant, and it is far stronger than
 * anything a question does. The pupil closes by so much for each doubling of
 * the light and opens by rather less for each halving. It starts to close a
 * fifth of a second after the light arrives and is most of the way there in
 * half a second; it takes several seconds to open again. Left in a changed
 * light, the eye gets used to it and the pupil drifts part of the way back.
 */
export const LIGHT_REFLEX = {
  /** Pupil radius (as a fraction of the iris) lost for each doubling of the light. */
  bright: 0.095,
  /** And gained for each halving. */
  dark: 0.035,
  /** Seconds before it begins to answer at all. */
  onset: 0.18,
  /** Seconds to close, and to open again. */
  close: 0.2,
  open: 1.7,
  /** How far the eye gets used to a light it is left in (0 not at all .. 1 entirely), and how long that takes. */
  adapts: 0.35,
  adaptsOver: 14,
};

/** How far a steady light closes the pupil (1 is the room as usual; a negative answer is the pupil opening). */
export function reflexFor(level: number): number {
  const doublings = Math.log2(Math.max(level, 0.05));
  return doublings * (doublings >= 0 ? LIGHT_REFLEX.bright : LIGHT_REFLEX.dark);
}

/** A light reflex larger than this spoils a reading of the pupil: it is as big as a faint response. */
const DISTURBING = 0.022;

const ONSET_THRESHOLD = 0.03; // dilation above resting level that counts as a response
const ONSET_WINDOW = 3.5; // seconds in which an onset is accepted
const RECORD_WINDOW = 8; // seconds until a record is closed

const approach = (cur: number, target: number, tau: number, dt: number) =>
  cur + (target - cur) * (1 - Math.exp(-dt / tau));

/**
 * Turns a response model into live biometrics, and measures each response the
 * way the VK machine would: from the signals alone, never from the hidden model.
 */
/** For this long after a question the subject's eyes are on the matter in hand, and nothing outside draws them. */
export const QUESTION_HOLDS = 4;

export class SubjectSim {
  model: ResponseModel;
  readonly bio: Biometrics;
  readonly records: StimulusRecord[] = [];
  manualBlink = 0;
  private readonly motion: EyeMotion;
  /** Flickers of expression and signs of strain. Public so tests and tuning can read its log. */
  readonly expression: MicroExpressions;

  private t = 0;
  private pending: Array<{ at: number; magnitude: number }> = [];
  private pupilDrive = 0;
  private pupilResp = 0;
  private blushDrive = 0;
  private heartDrive = 0;
  private pupilSmooth: number;
  private pupilRest: number;
  private blushRest: number;
  private bpmRest: number;
  private lastStimulus = -Infinity;
  private watcher: WindowWatcher;
  private passing: readonly Passing[] = [];
  private across: { x: number; y: number } | undefined;
  private breathPhase = 0;
  private lightLevel = 1;
  /** The light as the eye has registered it (a moment behind the light itself), and what it has got used to. */
  private lightFelt = 1;
  private accustomed = 1;
  /** The light over the last moment, as [when, how bright]: the eye answers to what it was a fifth of a second ago. */
  private lightTrail: Array<[number, number]> = [];
  private constriction = 0;
  private glareHold = 0;

  constructor(
    model?: ResponseModel,
    private readonly rng: Rng = Math.random,
  ) {
    this.model = model ?? buildModel({ nature: 'human', sophistication: 0, temperament: 'calm' }, rng);
    this.watcher = new WindowWatcher(rng, 1);
    const b = this.model.baseline;
    this.bio = {
      pupil: b.pupil,
      gazeX: 0,
      gazeY: 0,
      headX: 0,
      headY: 0,
      headScale: 1,
      headRoll: 0,
      blink: 0,
      blush: b.blush,
      bpm: b.bpm,
      heartPhase: 0,
      breath: 0,
      respRate: b.resp,
      response: 0,
      stimulusFlash: 0,
      tears: 0,
      glare: 0,
      squint: 0,
      wince: 0,
      brow: 0,
      tremor: 0,
      sweat: 0,
    };
    this.pupilSmooth = this.pupilRest = b.pupil;
    this.blushRest = b.blush;
    this.bpmRest = b.bpm;
    // movement and expression get their own random streams so they never disturb the response measurements
    const seed = Math.floor(rng() * 0xffffffff);
    this.motion = new EyeMotion(seededRng(seed));
    this.expression = new MicroExpressions(seededRng((seed ^ 0x5bd1e995) >>> 0));
  }

  get autoBlink(): boolean {
    return this.motion.autoBlink;
  }
  set autoBlink(on: boolean) {
    this.motion.autoBlink = on;
  }

  /** Seat a new subject. Clears every measurement. */
  setModel(model: ResponseModel): void {
    this.model = model;
    const b = model.baseline;
    this.pending = [];
    this.records.length = 0;
    this.pupilDrive = this.pupilResp = this.blushDrive = this.heartDrive = 0;
    this.pupilSmooth = this.pupilRest = this.bio.pupil = b.pupil;
    this.blushRest = this.bio.blush = b.blush;
    this.bpmRest = this.bio.bpm = b.bpm;
    this.bio.response = 0;
    this.lastStimulus = -Infinity;
    this.lightFelt = this.accustomed = Math.max(this.lightLevel, 0.05);
    this.lightTrail.length = 0;
    this.constriction = 0;
    this.expression.reset();
    // how readily the eye is drawn is the person's own, and nothing to do with what they are
    this.watcher = new WindowWatcher(this.rng, 0.6 + 0.9 * this.rng());
  }

  get time(): number {
    return this.t;
  }

  /**
   * Deliver a provoking phrase. intensity 0..1 is how emotionally loaded it is:
   * near 0 for calibration questions, near 1 for the strongest scenarios.
   */
  stimulate(intensity = 0.7): StimulusRecord {
    const m = this.model;
    const strength = clamp(intensity, 0, 1);
    const prev = this.records[this.records.length - 1];
    if (prev) prev.done = true;
    const record: StimulusRecord = {
      time: this.t,
      intensity: strength,
      latency: null,
      peakDilation: 0,
      blushDelta: 0,
      bpmDelta: 0,
      done: false,
    };
    this.records.push(record);
    this.lastStimulus = this.t;
    this.bio.stimulusFlash = 1;

    // humans respond in proportion to the content; crude replicants play back a canned response
    const shaped = (1 - m.proportionality) * 0.5 + m.proportionality * strength;
    this.expression.cue(shaped, m);
    if (this.rng() >= m.missChance) {
      const magnitude = shaped * (0.85 + 0.3 * this.rng());
      const delay = Math.max(0.12, m.latency + gaussian(this.rng) * m.latencyJitter);
      this.pending.push({ at: this.t + delay, magnitude });
      this.pending.sort((a, b) => a.at - b.at);
    }
    return record;
  }

  /**
   * Tell the subject what is going past outside the window, as they see it from
   * where they sit. Now and then one of them takes their eye (WindowWatcher.ts).
   * across: where their gaze goes to look to the other side of the room from the window, which
   * they also do now and then, if it is given.
   */
  see(passing: readonly Passing[], across?: { x: number; y: number }): void {
    this.passing = passing;
    this.across = across;
  }

  /** How many times this subject has looked the other way, across the room. */
  get looksAcross(): number {
    return this.watcher.asides;
  }

  /** How many times this subject has looked out of the window. */
  get looksOutside(): number {
    return this.watcher.looks;
  }

  /** Tell the subject how bright the room is (1 is normal). The pupil reacts to light as well as feeling. */
  setLight(level: number): void {
    this.lightLevel = level;
  }

  blinkNow(): void {
    this.motion.blinkNow();
  }

  glance(kind: 'away' | 'down', hold?: number): void {
    this.motion.glance(kind, hold);
  }

  stare(seconds?: number): void {
    this.motion.stare(seconds);
  }

  /** Come toward the lens (or away), lifting by rise, and hold for a while. */
  lean(toward: number, rise: number, seconds?: number): void {
    this.motion.lean(toward, rise, seconds);
  }

  update(dt: number): void {
    const m = this.model;
    const b = this.bio;
    this.t += dt;
    const t = this.t;

    while (this.pending.length && this.pending[0].at <= t) this.excite(this.pending.shift()!.magnitude);
    if (m.spontaneousRate > 0 && this.rng() < m.spontaneousRate * dt) {
      this.excite(0.12 + 0.2 * this.rng());
      this.expression.twitch(m);
    }

    this.pupilDrive *= Math.exp(-dt / 2.5);
    this.blushDrive *= Math.exp(-dt / 6);
    this.heartDrive *= Math.exp(-dt / m.bpmRecovery);

    // pupil: quick involuntary dilation plus idle flutter (hippus)
    this.pupilResp = approach(this.pupilResp, this.pupilDrive, 0.22, dt);
    const hippus = Math.sin(t * 1.9) * 0.55 + Math.sin(t * 4.3 + 1.3) * 0.3 + Math.sin(t * 9.1 + 0.4) * 0.15;
    // The light reflex (see LIGHT_REFLEX): the same for everyone, and nothing to do with feeling.
    const glare = Math.max(0, this.lightLevel - 1);
    const gloom = Math.max(0, 1 - this.lightLevel);
    b.glare = glare + gloom;
    // what the eye has got used to creeps toward what it is getting, and takes some of the edge off it
    this.accustomed = approach(this.accustomed, this.lightLevel, LIGHT_REFLEX.adaptsOver, dt);
    const seen = this.lightLevel / Math.pow(Math.max(this.accustomed, 0.05), LIGHT_REFLEX.adapts);
    // it registers a moment late (nothing at all happens until then), and then the iris moves:
    // quickly to close, slowly to open
    this.lightTrail.push([t, seen]);
    while (this.lightTrail.length > 1 && this.lightTrail[1][0] <= t - LIGHT_REFLEX.onset) this.lightTrail.shift();
    this.lightFelt = approach(this.lightFelt, this.lightTrail[0][1], 0.05, dt);
    const wanted = reflexFor(this.lightFelt);
    this.constriction = approach(
      this.constriction,
      wanted,
      wanted > this.constriction ? LIGHT_REFLEX.close : LIGHT_REFLEX.open,
      dt,
    );
    b.pupil = clamp(
      m.baseline.pupil + m.dilationGain * this.pupilResp + m.flutter * hippus - this.constriction,
      0.14,
      0.82,
    );

    // blush is slow, heart rate in between
    b.blush = approach(b.blush, clamp(m.baseline.blush + m.blushGain * this.blushDrive, 0, 1), m.blushTau, dt);
    b.bpm = approach(b.bpm, m.baseline.bpm + m.bpmGain * this.heartDrive, 1.4, dt);
    // strong feeling brings tears along with the flush
    b.tears = approach(b.tears, clamp(1.7 * m.blushGain * this.blushDrive - 0.4, 0, 1), 2.5, dt);
    b.heartPhase = (b.heartPhase + (dt * b.bpm) / 60) % 1;

    b.respRate = m.baseline.resp * (1 + 0.5 * Math.min(1, this.heartDrive));
    this.breathPhase += (dt * b.respRate) / 60;
    b.breath = 0.5 - 0.5 * Math.cos(this.breathPhase * Math.PI * 2);

    b.stimulusFlash = Math.max(0, b.stimulusFlash - dt / 0.5);
    this.measure(dt);
    this.motion.update(
      dt,
      {
        gazeWander: m.gazeWander,
        blinkRate: m.blinkRate,
        restlessness: m.restlessness,
        // pressure shows in the blinking only as far as this subject's blinking answers to it
        stress: m.blinkReactivity * Math.min(1.5, this.heartDrive),
        blinkJitter: 0.12 + 0.88 * m.blinkReactivity,
        blinkFlutter: m.blinkFlutter,
        blinkHeavy: m.blinkHeavy,
      },
      b.breath,
    );
    const pose = this.motion.pose;
    b.gazeX = pose.gazeX;
    b.gazeY = pose.gazeY;
    b.headX = pose.headX;
    b.headY = pose.headY;
    b.headScale = pose.headScale;
    b.headRoll = pose.headRoll;
    b.blink = Math.max(pose.blink, this.manualBlink);

    // Something outside the window may take their eye: but not in the moments after a
    // question, when they are occupied with it, nor while they are flinching from a light.
    const free = this.t - this.lastStimulus > QUESTION_HOLDS && b.wince < 0.2;
    const looking = this.watcher.step(dt, this.passing, free, this.across);
    if (looking?.kind === 'turn') this.motion.watch(looking.x, looking.y, looking.hold);
    else if (looking?.kind === 'follow') this.motion.follow(looking.x, looking.y);

    this.expression.update(dt, Math.min(1.5, this.heartDrive), m);
    // A light shone in the eye: the lids come part of the way down against it at once, with
    // a blink as often as not, and ease open again as it passes (or as the eye gets used to it).
    const dazzle = clamp((this.lightFelt - 1.35) / 0.95, 0, 1);
    if (dazzle > 0.4 && b.wince < 0.15 && this.rng() < 0.6) this.motion.blinkNow();
    b.wince = approach(b.wince, dazzle * dazzle * (3 - 2 * dazzle), dazzle > b.wince ? 0.1 : 0.7, dt);
    const face = this.expression.out;
    b.squint = face.squint;
    b.brow = face.brow;
    b.tremor = face.tremor;
    b.sweat = face.sweat;
  }

  private excite(magnitude: number): void {
    this.pupilDrive = Math.min(1.5, this.pupilDrive + magnitude);
    this.blushDrive = Math.min(1.5, this.blushDrive + magnitude);
    this.heartDrive = Math.min(1.5, this.heartDrive + magnitude);
  }

  /** The machine's own reading of the signals. It knows when it asked, nothing else. */
  private measure(dt: number): void {
    const b = this.bio;
    const since = this.t - this.lastStimulus;
    this.pupilSmooth = approach(this.pupilSmooth, b.pupil, 0.08, dt);
    // The machine has a light sensor: while glare is constricting the pupil, and
    // for a moment after, it stops updating what it considers the resting size.
    this.glareHold = b.glare > 0.05 ? 2.5 : Math.max(0, this.glareHold - dt);
    // resting levels are only tracked while no response is being measured
    if (since > RECORD_WINDOW && this.glareHold <= 0) {
      this.pupilRest = approach(this.pupilRest, this.pupilSmooth, 1.5, dt);
      this.blushRest = approach(this.blushRest, b.blush, 3, dt);
      this.bpmRest = approach(this.bpmRest, b.bpm, 3, dt);
    }
    const dilation = this.pupilSmooth - this.pupilRest;
    b.response = clamp(dilation / 0.18, 0, 1);

    const rec = this.records[this.records.length - 1];
    if (!rec || rec.done) return;
    // if the light moved the pupil while it was being watched for a response, the reading is spoiled
    if (since <= ONSET_WINDOW + 1 && Math.abs(this.constriction) > DISTURBING) rec.disturbed = true;
    if (rec.latency === null && since <= ONSET_WINDOW && dilation > ONSET_THRESHOLD) rec.latency = since;
    rec.peakDilation = Math.max(rec.peakDilation, dilation);
    rec.blushDelta = Math.max(rec.blushDelta, b.blush - this.blushRest);
    rec.bpmDelta = Math.max(rec.bpmDelta, b.bpm - this.bpmRest);
    if (since > RECORD_WINDOW) rec.done = true;
  }
}
