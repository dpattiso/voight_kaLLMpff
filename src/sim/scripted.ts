import { buildModel, type ResponseModel, type SubjectProfile } from './model';
import { seededRng } from './rng';
import { SubjectSim, type StimulusRecord } from './SubjectSim';
import { readReply, steady, type SubjectState } from './state';
import type { Conversation } from './conversations';

/** Fixed subjects for tuning and tests. The game rolls its own with generateSubject. */
export const SCRIPTED_SUBJECTS: Record<string, SubjectProfile> = {
  'human, calm': { nature: 'human', sophistication: 0, temperament: 'calm' },
  'human, nervous': { nature: 'human', sophistication: 0, temperament: 'nervous' },
  'human, sedated': { nature: 'human', sophistication: 0, temperament: 'sedated' },
  'replicant, basic': { nature: 'replicant', sophistication: 0, temperament: 'calm' },
  'replicant, mid': { nature: 'replicant', sophistication: 0.5, temperament: 'calm' },
  'replicant, advanced': { nature: 'replicant', sophistication: 1, temperament: 'calm' },
  'replicant, advanced, nervous': { nature: 'replicant', sophistication: 1, temperament: 'nervous' },
};

export interface ScriptStep {
  /** Seconds after the previous step. */
  wait: number;
  intensity: number;
  label: string;
}

/** A short interview: two calibration questions, then four provoking ones. */
export const STANDARD_SCRIPT: ScriptStep[] = [
  { wait: 2, intensity: 0.05, label: 'calibration' },
  { wait: 7, intensity: 0.08, label: 'calibration' },
  { wait: 7, intensity: 0.5, label: 'provoke: moderate' },
  { wait: 9, intensity: 0.7, label: 'provoke: strong' },
  { wait: 9, intensity: 0.9, label: 'provoke: severe' },
  { wait: 9, intensity: 0.6, label: 'provoke: moderate' },
];

/** Plays a script against a live simulation, one step at a time. */
export class ScriptRunner {
  private index = 0;
  private timer = 0;
  private active = false;

  constructor(
    private readonly script: ScriptStep[],
    private readonly onStep: (step: ScriptStep, index: number) => void,
  ) {}

  get running(): boolean {
    return this.active;
  }

  start(): void {
    this.index = 0;
    this.timer = 0;
    this.active = true;
  }

  stop(): void {
    this.active = false;
  }

  update(dt: number): void {
    if (!this.active) return;
    this.timer += dt;
    const step = this.script[this.index];
    if (this.timer < step.wait) return;
    this.timer = 0;
    this.onStep(step, this.index);
    if (++this.index >= this.script.length) this.active = false;
  }
}

/** Everything an examiner could have seen in an interview: the machine's readings and the face. */
export interface InterviewRun {
  records: StimulusRecord[];
  /** Every flicker of expression: when it began and how long it was held. */
  flickers: Array<{ start: number; hold: number }>;
}

/** Run a whole interview without rendering. Deterministic for a given seed. */
export function runHeadless(
  subject: SubjectProfile | ResponseModel,
  seed: number,
  script: ScriptStep[] = STANDARD_SCRIPT,
): StimulusRecord[] {
  return runInterview(subject, seed, script).records;
}

/** As runHeadless, and also what the scope would have shown. */
export function runInterview(
  subject: SubjectProfile | ResponseModel,
  seed: number,
  script: ScriptStep[] = STANDARD_SCRIPT,
): InterviewRun {
  const rng = seededRng(seed);
  const model = 'profile' in subject ? subject : buildModel(subject, rng);
  const sim = new SubjectSim(model, rng);
  const dt = 1 / 60;
  const advance = (seconds: number) => {
    for (let i = 0, n = Math.round(seconds / dt); i < n; i++) sim.update(dt);
  };
  advance(12); // let resting levels settle before the first question
  for (const step of script) {
    advance(step.wait);
    sim.stimulate(step.intensity);
  }
  advance(9);
  return { records: sim.records.map((r) => ({ ...r })), flickers: sim.expression.log.map((f) => ({ ...f })) };
}

/** What came of replaying a conversation: the readings, the face, and what was reported and said at each turn. */
export interface ConversationRun extends InterviewRun {
  states: Array<SubjectState | undefined>;
  spoken: string[];
  /** The heart's rate, and the face's colour, at the end of each turn: what being wound up does shows here. */
  bpm: number[];
  blush: number[];
}

/**
 * Put a written-out conversation (conversations.ts) through the body, with nothing asked of any model:
 * each reply's state line is read as the game reads it, the body is told what was felt as the question
 * lands, and comes to the mood reported. Deterministic for a given seed. subject: who to seat, if not
 * whoever the conversation says was in the chair.
 */
export function replayConversation(
  conversation: Conversation,
  seed: number,
  subject: SubjectProfile | ResponseModel = conversation.subject,
): ConversationRun {
  const rng = seededRng(seed);
  const model = 'profile' in subject ? subject : buildModel(subject, rng);
  const sim = new SubjectSim(model, rng);
  const dt = 1 / 60;
  const advance = (seconds: number) => {
    for (let i = 0, n = Math.round(seconds / dt); i < n; i++) sim.update(dt);
  };
  const run: ConversationRun = { records: [], flickers: [], states: [], spoken: [], bpm: [], blush: [] };
  let state: SubjectState | undefined;
  advance(12);
  for (const turn of conversation.turns) {
    const { state: reported, spoken } = readReply(turn.reply);
    if (reported) state = steady(state, reported);
    sim.stimulate(turn.intensity, reported ? state : undefined);
    if (reported && state) sim.setMood(state);
    advance(turn.wait ?? 9);
    run.states.push(reported ? state : undefined);
    run.spoken.push(spoken);
    run.bpm.push(sim.bio.bpm);
    run.blush.push(sim.bio.blush);
  }
  run.records = sim.records.map((r) => ({ ...r }));
  run.flickers = sim.expression.log.map((f) => ({ ...f }));
  return run;
}

export interface ResponseSummary {
  /** Mean latency over the responses that happened. NaN if there were none. */
  meanLatency: number;
  /** Fraction of stimuli that drew no measurable pupil response. */
  missRate: number;
  meanDilation: number;
  meanBlush: number;
  meanBpm: number;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

/** Aggregate the provoking questions (calibration ones are expected to draw nothing). */
export function summarize(records: StimulusRecord[], minIntensity = 0.3): ResponseSummary {
  // (a reading taken while the light in the room was changing is no reading: the machine discards it)
  const provoking = records.filter((r) => r.intensity >= minIntensity && !r.disturbed);
  const hits = provoking.filter((r) => r.latency !== null);
  return {
    meanLatency: mean(hits.map((r) => r.latency as number)),
    missRate: provoking.length ? 1 - hits.length / provoking.length : 0,
    meanDilation: mean(provoking.map((r) => r.peakDilation)),
    meanBlush: mean(provoking.map((r) => r.blushDelta)),
    meanBpm: mean(provoking.map((r) => r.bpmDelta)),
  };
}
