import { WindowWatcher, type Passing } from './WindowWatcher';
import { buildModel, type ResponseModel } from './model';
import { EyeMotion } from './EyeMotion';
import { MicroExpressions } from './MicroExpressions';
import { clamp, gaussian, lerp, seededRng, type Rng } from './rng';
import type { Feeling, SubjectState } from './state';

/**
 * What the subject felt as a question landed, where whoever is playing them has said (state.ts). The
 * question's own weight still counts for something: what they report leads, by this much, and the
 * rest is what such a question does to anybody. (So a question about cruelty is never nothing to the
 * body, and a plain one never everything, whatever is reported: the readings stay readings of the
 * question that was asked.)
 */
export const REPORT_LEADS = 0.7;

/**
 * Whoever plays the subject says how hard a question landed on a scale of their own, and it runs low:
 * taken down from real interviews (recorder.ts), a person reports a question of a given weight at a
 * little over six tenths of it. Left at that, a person's body answers less than it was tuned to and
 * reads like a replicant's. So what is reported is brought up by this much before the body goes by
 * it, which puts a person's reports about where the questions' own weights are.
 */
export const REPORT_SCALE = 1.6;

/**
 * For one who is sedated the report leads by less, and the question by more. Whoever plays them plays
 * them dulled, and reports little; the body is slowed and flattened for the sedative already
 * (model.ts), and has little left to lose before a response is too small to be measured at all. Going
 * by the report as far as for anybody else counts the sedative twice: a sedated person was then called
 * a replicant more often than not. (Telling the model not to bring the number down changed nothing.)
 */
export const REPORT_LEADS_SEDATED = 0.4;

/**
 * What each feeling does to the body: how much of the jolt goes to the pupil, how much to the flush
 * and how much to the heart (1 each is the plain response a question with no feeling named draws);
 * how much it drains the face instead (fear does: the blood goes from it); and how much longer than
 * usual the heart is in settling.
 *   fear       the pupil wide and the heart hard, and the face pale
 *   anger      the heart, and a flush that stays; the pupil less
 *   shame      the flush most of all, with little else
 *   grief      a moderate response all round (and the tears that come with a flush)
 *   disgust    the pupil and the heart, the face hardly
 *   amusement  not much of anything
 */
export const FEELS: Record<Feeling, { pupil: number; blush: number; heart: number; pales: number; lingers: number }> = {
  none: { pupil: 1, blush: 1, heart: 1, pales: 0, lingers: 1 },
  fear: { pupil: 1.25, blush: 0.05, heart: 1.25, pales: 1, lingers: 1 },
  anger: { pupil: 0.7, blush: 1.3, heart: 1.2, pales: 0, lingers: 1.8 },
  shame: { pupil: 0.6, blush: 1.5, heart: 0.5, pales: 0, lingers: 1 },
  grief: { pupil: 0.85, blush: 0.95, heart: 0.65, pales: 0, lingers: 1.3 },
  disgust: { pupil: 0.95, blush: 0.45, heart: 0.8, pales: 0.2, lingers: 1 },
  amusement: { pupil: 0.5, blush: 0.6, heart: 0.4, pales: 0, lingers: 0.7 },
};

/**
 * What being wound up, and being angry, do to the body between questions: to the heart's resting rate
 * (as a share of what a full response adds), the face's resting colour, the pupil's resting size, and
 * how much they blink, look about and shift. And how long the body takes to come to a new state.
 */
export const MOOD = {
  heart: { nerves: 0.65, anger: 0.4 },
  blush: { nerves: 0.08, anger: 0.4 },
  pupil: { nerves: 0.15 },
  blinks: 0.8,
  wanders: 1,
  shifts: { nerves: 0.6, anger: 0.3 },
  presses: 0.5,
  // (the face: the brow comes down and the eye narrows, as far as this, when they are as angry as they get)
  frowns: 0.4,
  narrows: 0.25,
  takes: 5,
};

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
  private pending: Array<{ at: number; magnitude: number; felt?: Feeling; lie?: number }> = [];
  /** How wound up and how angry they are (see setMood): where they are heading, and where the body has got to. */
  private moodWanted = { nerves: 0, anger: 0 };
  private mood = { nerves: 0, anger: 0 };
  private pallorDrive = 0;
  private heartLingers = 1;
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
    this.moodWanted = { nerves: 0, anger: 0 };
    this.mood = { nerves: 0, anger: 0 };
    this.pallorDrive = 0;
    this.heartLingers = 1;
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
   * felt: what the subject felt as it landed, where that has been reported (state.ts). The body answers
   * to that, mostly (REPORT_LEADS), in the way of the feeling it was (FEELS); the record still says how
   * loaded the question was, which is all the machine knows.
   */
  stimulate(intensity = 0.7, felt?: Pick<SubjectState, 'hit' | 'feeling' | 'lying'>): StimulusRecord {
    const m = this.model;
    const strength = clamp(intensity, 0, 1);
    const leads = m.profile.temperament === 'sedated' ? REPORT_LEADS_SEDATED : REPORT_LEADS;
    const landed = felt ? lerp(strength, clamp(felt.hit * REPORT_SCALE, 0, 1), leads) : strength;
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
    const shaped = (1 - m.proportionality) * 0.5 + m.proportionality * landed;
    this.expression.cue(shaped, m);
    // (the effort of a lie: it shows in the pupil as far as this subject's does, whether or not the question landed)
    const lie = felt?.lying ? m.lieLoad : 0;
    if (this.rng() >= m.missChance) {
      const magnitude = shaped * (0.85 + 0.3 * this.rng());
      const delay = Math.max(0.12, m.latency + gaussian(this.rng) * m.latencyJitter);
      this.pending.push({ at: this.t + delay, magnitude, felt: felt?.feeling, lie });
      this.pending.sort((a, b) => a.at - b.at);
    } else if (lie > 0) {
      this.pending.push({ at: this.t + Math.max(0.12, m.latency), magnitude: 0, lie });
      this.pending.sort((a, b) => a.at - b.at);
    }
    return record;
  }

  /**
   * How wound up the subject is by now, and how angry (each 0..1): as whoever is playing them reports
   * it, from one question to the next. The body comes to it over a few seconds, and shows it as far as
   * this subject's body shows anything: a faster heart at rest, more colour, more blinking and shifting
   * about. The face shows anger whoever it is: that is not involuntary, and tells nothing.
   */
  setMood(mood: Pick<SubjectState, 'nerves' | 'anger'>): void {
    this.moodWanted = { nerves: clamp(mood.nerves, 0, 1), anger: clamp(mood.anger, 0, 1) };
  }

  /** How wound up and how angry the body is at this moment (it lags what was last reported). */
  get moodNow(): { nerves: number; anger: number } {
    return { ...this.mood };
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

  /** Rest the eyes somewhere other than on the lens (where, in its picture), or on it again (nothing): see EyeMotion.regard. */
  regard(x?: number, y?: number): void {
    this.motion.regard(x, y);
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

    while (this.pending.length && this.pending[0].at <= t) {
      const due = this.pending.shift()!;
      this.excite(due.magnitude, due.felt, due.lie);
    }
    const mood = this.mood;
    mood.nerves = approach(mood.nerves, this.moodWanted.nerves, MOOD.takes, dt);
    mood.anger = approach(mood.anger, this.moodWanted.anger, MOOD.takes, dt);
    if (m.spontaneousRate > 0 && this.rng() < m.spontaneousRate * dt) {
      this.excite(0.12 + 0.2 * this.rng());
      this.expression.twitch(m);
    }

    this.pupilDrive *= Math.exp(-dt / 2.5);
    this.blushDrive *= Math.exp(-dt / 6);
    this.heartDrive *= Math.exp(-dt / (m.bpmRecovery * this.heartLingers));
    this.pallorDrive *= Math.exp(-dt / 5);
    if (this.heartDrive < 0.02) this.heartLingers = 1;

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
      m.baseline.pupil +
        m.dilationGain * (this.pupilResp + MOOD.pupil.nerves * mood.nerves) +
        m.flutter * hippus -
        this.constriction,
      0.14,
      0.82,
    );

    // blush is slow, heart rate in between
    // (what they are wound up to, and how angry, is there all the time under what each question does;
    // and fright takes the colour out of a face as fast as anything puts it in)
    const colour =
      m.baseline.blush * (1 - 0.8 * Math.min(1, this.pallorDrive)) +
      m.blushGain * (this.blushDrive + MOOD.blush.nerves * mood.nerves + MOOD.blush.anger * mood.anger);
    b.blush = approach(b.blush, clamp(colour, 0, 1), m.blushTau, dt);
    const heart = this.heartDrive + MOOD.heart.nerves * mood.nerves + MOOD.heart.anger * mood.anger;
    b.bpm = approach(b.bpm, m.baseline.bpm + m.bpmGain * heart, 1.4, dt);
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
        gazeWander: m.gazeWander * (1 + MOOD.wanders * mood.nerves),
        blinkRate: m.blinkRate * (1 + MOOD.blinks * m.blinkReactivity * mood.nerves),
        restlessness: m.restlessness * (1 + MOOD.shifts.nerves * mood.nerves + MOOD.shifts.anger * mood.anger),
        // pressure shows in the blinking only as far as this subject's blinking answers to it
        stress: m.blinkReactivity * Math.min(1.5, this.heartDrive + MOOD.presses * mood.nerves),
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

    this.expression.update(dt, Math.min(1.5, this.heartDrive + MOOD.presses * mood.nerves), m);
    // A light shone in the eye: the lids come part of the way down against it at once, with
    // a blink as often as not, and ease open again as it passes (or as the eye gets used to it).
    const dazzle = clamp((this.lightFelt - 1.35) / 0.95, 0, 1);
    if (dazzle > 0.4 && b.wince < 0.15 && this.rng() < 0.6) this.motion.blinkNow();
    b.wince = approach(b.wince, dazzle * dazzle * (3 - 2 * dazzle), dazzle > b.wince ? 0.1 : 0.7, dt);
    const face = this.expression.out;
    b.squint = clamp(face.squint + MOOD.narrows * mood.anger, 0, 1);
    b.brow = clamp(face.brow - MOOD.frowns * mood.anger, -1, 1);
    b.tremor = face.tremor;
    b.sweat = face.sweat;
  }

  private excite(magnitude: number, felt: Feeling = 'none', lie = 0): void {
    const does = FEELS[felt];
    this.pupilDrive = Math.min(1.5, this.pupilDrive + magnitude * does.pupil + lie);
    this.blushDrive = Math.min(1.5, this.blushDrive + magnitude * does.blush);
    this.heartDrive = Math.min(1.5, this.heartDrive + magnitude * does.heart + 0.3 * lie);
    this.pallorDrive = Math.min(1, this.pallorDrive + magnitude * does.pales);
    if (magnitude > 0.05) this.heartLingers = does.lingers;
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
