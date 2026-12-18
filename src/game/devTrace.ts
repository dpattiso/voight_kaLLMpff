import { normFor } from '../sim/examiner';
import type { Nature, Temperament } from '../sim/model';
import type { StimulusRecord } from '../sim/SubjectSim';
import { reviewInterview, shorten, type Flicker, type Sign } from './debrief';

// The developer's trace: the interview and the subject's body on one strip of paper.
//
// Playing the game, it is hard to say whether a response was a person's or a replicant's. The answer
// is spoken some seconds after the question landed, the picture may be a little behind, and what
// matters happens in half a second. So this draws it all against one clock, as a chart recorder
// would: who was speaking and what they said, when the question landed, what the subject said they
// felt, and the pupil, the flush, the heart and the nerves as lines under it. Each response is marked
// with where a person's would have come, and judged by the same rules the case file uses afterwards
// (debrief.ts): green for what a person gives, red for what a replicant gives.
//
// It shows what the subject is. It is for building the game, and is reached only from the console.

/** One reading of the body, at a moment on the subject's own clock. */
export interface TraceSample {
  t: number;
  pupil: number;
  bpm: number;
  blush: number;
  /** How wound up and how angry the body has got to (it lags what is reported). */
  nerves: number;
  anger: number;
  /** And what whoever plays them last reported, if they have. */
  saidNerves?: number;
  saidAnger?: number;
}

/** Something that happened, at a moment on the same clock. */
export type TraceEvent =
  | { t: number; kind: 'asked'; text: string }
  | { t: number; kind: 'landed'; text: string; intensity: number; record: StimulusRecord }
  | { t: number; kind: 'felt'; text: string }
  | { t: number; kind: 'answer' }
  | { t: number; kind: 'answered'; text: string }
  | { t: number; kind: 'note'; text: string };

/** Who is in the chair: what the trace is free to say, and the examiner is not. */
export interface TraceSubject {
  name: string;
  nature: Nature;
  temperament: Temperament;
  /** The rest of it, in a few words: how advanced, whether it knows, its manner. */
  about: string;
}

/** A response, judged: what each reading did and which way it points. */
export interface TraceVerdict {
  at: number;
  question: string;
  intensity: number;
  /** Still being measured: too soon to say. */
  open: boolean;
  /** Where a person's pupil would have begun to answer: from, and to (seconds on the clock). */
  expected: [number, number];
  /** Where this one's did, if it did. */
  onset?: number;
  pupil: Sign;
  flush: Sign;
  flicker: Sign;
  /** The flicker that went with it, if there was one. */
  flick?: Flicker;
}

/** How long after a question a response is still being measured, in seconds: after this it is judged. */
export const JUDGED_AFTER = 3.5;
/** How many readings a second are kept, and for how long. */
const KEEPS = { aSecond: 15, seconds: 30 * 60 };

/** The record itself: what has been read and what has happened, and what to make of each response. */
export class TraceLog {
  readonly samples: TraceSample[] = [];
  readonly events: TraceEvent[] = [];
  subject: TraceSubject | undefined;
  private last = -Infinity;

  /** A new subject: the paper is torn off. */
  reset(subject: TraceSubject | undefined): void {
    this.samples.length = 0;
    this.events.length = 0;
    this.subject = subject;
    this.last = -Infinity;
  }

  /** A reading. Taken as often as it is offered, and kept only as often as is needed. */
  sample(s: TraceSample): void {
    if (s.t - this.last < 1 / KEEPS.aSecond) return;
    this.last = s.t;
    this.samples.push({ ...s });
    if (this.samples.length > KEEPS.aSecond * KEEPS.seconds) this.samples.shift();
  }

  mark(event: TraceEvent): void {
    this.events.push(event);
  }

  /**
   * Each response so far, judged as the case file judges it (debrief.ts): against what a person of this
   * temperament gives. One that is still being measured is given as open, and judged no further.
   * flickers: the face's flickers, as the simulation has logged them. now: the clock.
   */
  verdicts(flickers: readonly Flicker[], now: number): TraceVerdict[] {
    const subject = this.subject;
    if (!subject) return [];
    const norm = normFor(subject.temperament);
    const landed = this.events.filter((e): e is Extract<TraceEvent, { kind: 'landed' }> => e.kind === 'landed');
    const asked = landed.map((e) => ({ text: e.text, intensity: e.intensity, record: e.record }));
    const rows = reviewInterview(asked, [...flickers], subject.nature, subject.temperament).rows;
    return landed.map((e, i) => {
      const next = landed[i + 1]?.t ?? Infinity;
      const until = Math.min(e.t + JUDGED_AFTER, next);
      const flick = flickers.find((f) => f.start > e.t && f.start <= until);
      const open = !e.record.done && now < e.t + JUDGED_AFTER;
      const wait: Sign = { label: 'measuring…', points: 'neither' };
      return {
        at: e.t,
        question: e.text,
        intensity: e.intensity,
        open,
        // (a person's begins about here: a little before their usual time, to the latest that still counts as prompt)
        expected: [e.t + Math.max(0.12, norm.latency - 0.2), e.t + norm.latency + 0.3],
        onset: e.record.latency === null ? undefined : e.t + e.record.latency,
        pupil: open && e.record.latency === null ? wait : rows[i].pupil,
        flush: open ? wait : rows[i].flush,
        flicker: open && !flick ? wait : rows[i].flicker,
        flick,
      };
    });
  }

  /** How many of the judged readings point each way, over the questions that were meant to provoke. */
  tally(flickers: readonly Flicker[], now: number): { human: number; replicant: number } {
    const count = { human: 0, replicant: 0 };
    for (const v of this.verdicts(flickers, now))
      if (!v.open)
        for (const sign of [v.pupil, v.flush, v.flicker]) if (sign.points !== 'neither') count[sign.points]++;
    return count;
  }
}

const INK = { human: '#6fe08a', replicant: '#ff6a55', neither: '#8fa3a8' } as const;
const LANES = [
  { key: 'talk', title: 'CONVERSATION', tall: 58 },
  { key: 'pupil', title: 'PUPIL', tall: 62 },
  { key: 'blush', title: 'FLUSH', tall: 42 },
  { key: 'bpm', title: 'HEART', tall: 42 },
  { key: 'mood', title: 'NERVES · ANGER  (solid: the body · dashed: as reported)', tall: 50 },
] as const;
const HEAD = 22;
/** The panel's height, for whoever lays the page out. */
export const TRACE_TALL = HEAD + LANES.reduce((sum, lane) => sum + lane.tall, 0) + 8;

/** The trace, drawn: a strip that runs from right to left, with the present at its right-hand edge. */
export class TraceView {
  readonly element = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  /** How many seconds the strip shows, and how far back from the present its right-hand edge is. */
  seconds = 40;
  back = 0;
  private drawn = -Infinity;

  constructor(private readonly log: TraceLog) {
    this.element.id = 'trace';
    this.element.hidden = true;
    this.element.title =
      'The developer’s trace. Wheel: more or less time. Drag: back and forward. Double click: back to the present.';
    this.element.append(this.canvas);
    document.body.append(this.element);
    this.element.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.seconds = Math.min(300, Math.max(8, this.seconds * Math.exp(e.deltaY * 0.0015)));
        this.drawn = -Infinity;
      },
      { passive: false },
    );
    let from: number | undefined;
    this.element.addEventListener('pointerdown', (e) => {
      from = e.clientX;
      this.element.setPointerCapture(e.pointerId);
    });
    this.element.addEventListener('pointermove', (e) => {
      if (from === undefined) return;
      this.back = Math.max(0, this.back + ((e.clientX - from) / this.canvas.clientWidth) * this.seconds);
      from = e.clientX;
      this.drawn = -Infinity;
    });
    this.element.addEventListener('pointerup', () => (from = undefined));
    this.element.addEventListener('dblclick', () => {
      this.back = 0;
      this.drawn = -Infinity;
    });
  }

  get shown(): boolean {
    return !this.element.hidden;
  }
  set shown(on: boolean) {
    this.element.hidden = !on;
    this.drawn = -Infinity;
  }

  /** Draw it as it stands (no more than a dozen times a second). now: the subject's clock. */
  draw(now: number, flickers: readonly Flicker[], wallClock = performance.now()): void {
    if (!this.shown || wallClock - this.drawn < 80) return;
    this.drawn = wallClock;
    const wide = this.element.clientWidth,
      tall = TRACE_TALL;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (this.canvas.width !== Math.round(wide * ratio) || this.canvas.height !== Math.round(tall * ratio)) {
      this.canvas.width = Math.round(wide * ratio);
      this.canvas.height = Math.round(tall * ratio);
      this.canvas.style.height = `${tall}px`;
    }
    const g = this.canvas.getContext('2d');
    if (!g || wide < 50) return;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, wide, tall);
    g.font = '10px "Courier New", monospace';
    g.textBaseline = 'middle';

    const left = 8,
      right = wide - 8;
    const to = now - this.back,
      from = to - this.seconds;
    const x = (t: number) => left + ((t - from) / this.seconds) * (right - left);
    const log = this.log;
    const verdicts = log.verdicts(flickers, now);

    // who it is, and how the readings stand so far
    const who = log.subject;
    const tally = log.tally(flickers, now);
    g.fillStyle = who ? INK[who.nature] : INK.neither;
    g.font = 'bold 11px "Courier New", monospace';
    const head = who ? `${who.nature.toUpperCase()} · ${who.name} · ${who.about}` : 'nobody in the chair';
    g.fillText(head, left, HEAD / 2);
    g.font = '10px "Courier New", monospace';
    const looking = this.back > 0 ? `   (looking ${this.back.toFixed(0)} s back: double click for now)` : '';
    const long = `readings so far: ${tally.human} as a person · ${tally.replicant} as a replicant${looking}`;
    const headEnds = left + g.measureText(head).width * 1.15 + 16;
    // (said in full where there is the room, and in short where there is not)
    const score =
      right - g.measureText(long).width >= headEnds ? long : `person ${tally.human} · replicant ${tally.replicant}`;
    g.fillStyle = 'rgba(4,10,12,0.9)';
    g.fillRect(right - g.measureText(score).width - 8, 0, g.measureText(score).width + 8, HEAD);
    g.fillStyle = INK.neither;
    g.fillText(score, right - g.measureText(score).width, HEAD / 2);

    // the seconds, ruled
    const every = this.seconds > 120 ? 30 : this.seconds > 45 ? 10 : this.seconds > 20 ? 5 : 1;
    g.strokeStyle = 'rgba(143,230,238,0.09)';
    g.lineWidth = 1;
    g.beginPath();
    for (let t = Math.ceil(from / every) * every; t <= to; t += every) {
      g.moveTo(x(t), HEAD);
      g.lineTo(x(t), tall - 4);
    }
    g.stroke();

    const seen = log.samples.filter((s) => s.t >= from - 1 && s.t <= to + 1);
    let top = HEAD;
    for (const lane of LANES) {
      const y0 = top,
        y1 = top + lane.tall - 4;
      top += lane.tall;
      g.fillStyle = 'rgba(143,230,238,0.45)';
      g.fillText(lane.title, left, y0 + 6);
      g.strokeStyle = 'rgba(143,230,238,0.16)';
      g.beginPath();
      g.moveTo(left, y1 + 2);
      g.lineTo(right, y1 + 2);
      g.stroke();

      if (lane.key === 'talk') {
        this.talk(g, x, y0 + 13, y1, from, to, now);
        continue;
      }
      // where each question landed, on every line
      for (const v of verdicts) {
        if (v.at < from || v.at > to) continue;
        g.strokeStyle = `rgba(255,176,64,${0.35 + 0.5 * v.intensity})`;
        g.beginPath();
        g.moveTo(x(v.at), y0 + 2);
        g.lineTo(x(v.at), y1 + 2);
        g.stroke();
      }
      const line = (
        of: (s: TraceSample) => number | undefined,
        lo: number,
        hi: number,
        ink: string,
        dashed = false,
      ) => {
        g.strokeStyle = ink;
        g.lineWidth = dashed ? 1 : 1.4;
        g.setLineDash(dashed ? [3, 3] : []);
        g.beginPath();
        let pen = false;
        for (const s of seen) {
          const value = of(s);
          if (value === undefined) {
            pen = false;
            continue;
          }
          const y = y1 - ((Math.min(hi, Math.max(lo, value)) - lo) / (hi - lo)) * (y1 - y0 - 12);
          if (pen) g.lineTo(x(s.t), y);
          else g.moveTo(x(s.t), y);
          pen = true;
        }
        g.stroke();
        g.setLineDash([]);
        g.lineWidth = 1;
      };
      const range = (of: (s: TraceSample) => number, least: number): [number, number] => {
        let lo = Infinity,
          hi = -Infinity;
        for (const s of seen) {
          lo = Math.min(lo, of(s));
          hi = Math.max(hi, of(s));
        }
        if (!(hi > lo)) return [0, 1];
        const pad = Math.max(least - (hi - lo), 0) / 2 + (hi - lo) * 0.1;
        return [lo - pad, hi + pad];
      };
      // (a label has the room up to the next question, and no more: two never run into each other)
      const label = (v: TraceVerdict, sign: Sign, at: number) => {
        if (!sign.label || v.at < from || v.at > to) return;
        const next = verdicts[verdicts.indexOf(v) + 1]?.at ?? Infinity;
        const room = Math.min(x(next), right) - x(v.at) - 8;
        const fits = Math.floor(room / 6.1);
        if (fits < 3) return;
        g.fillStyle = INK[sign.points];
        g.fillText(shorten(sign.label, fits), x(v.at) + 4, at);
      };

      if (lane.key === 'pupil') {
        for (const v of verdicts) {
          if (v.at < from - 4 || v.at > to || v.intensity < 0.3) continue;
          // where a person's would have begun
          g.fillStyle = 'rgba(111,224,138,0.16)';
          g.fillRect(x(v.expected[0]), y0 + 12, x(v.expected[1]) - x(v.expected[0]), y1 - y0 - 10);
          // and where this one's did
          if (v.onset !== undefined) {
            g.fillStyle = INK[v.pupil.points];
            g.beginPath();
            g.moveTo(x(v.onset), y1 + 1);
            g.lineTo(x(v.onset) - 4, y1 - 7);
            g.lineTo(x(v.onset) + 4, y1 - 7);
            g.fill();
          }
          // the flicker of the face that went with it: as long as it was held
          if (v.flick) {
            g.fillStyle = INK[v.flicker.points];
            g.fillRect(x(v.flick.start), y0 + 13, Math.max(2, x(v.flick.start + v.flick.hold) - x(v.flick.start)), 4);
          }
        }
        const [lo, hi] = range((s) => s.pupil, 0.08);
        line((s) => s.pupil, lo, hi, '#8fe6ee');
        for (const v of verdicts) {
          label(v, v.pupil, y0 + 24);
          if (v.flicker.label) label(v, { ...v.flicker, label: `flicker ${v.flicker.label}` }, y0 + 36);
        }
      } else if (lane.key === 'blush') {
        const [lo, hi] = range((s) => s.blush, 0.15);
        line((s) => s.blush, lo, hi, '#ff9a8a');
        for (const v of verdicts) label(v, v.flush, y0 + 20);
      } else if (lane.key === 'bpm') {
        const [lo, hi] = range((s) => s.bpm, 12);
        line((s) => s.bpm, lo, hi, '#ffb040');
        const lastSeen = seen[seen.length - 1];
        if (lastSeen) {
          g.fillStyle = '#ffb040';
          const text = `${Math.round(lastSeen.bpm)} bpm`;
          g.fillText(text, right - g.measureText(text).width, y0 + 6);
        }
      } else {
        line((s) => s.nerves, 0, 1, '#8fe6ee');
        line((s) => s.saidNerves, 0, 1, '#8fe6ee', true);
        line((s) => s.anger, 0, 1, '#ff6a55');
        line((s) => s.saidAnger, 0, 1, '#ff6a55', true);
      }
    }
  }

  /** The conversation: who was speaking, what they said, and what the subject said they felt. */
  private talk(
    g: CanvasRenderingContext2D,
    x: (t: number) => number,
    y0: number,
    y1: number,
    from: number,
    to: number,
    now: number,
  ): void {
    const events = this.log.events;
    const bar = (start: number, end: number, row: number, ink: string, text: string) => {
      if (end < from || start > to) return;
      const a = Math.max(x(start), x(from)),
        b = Math.min(x(end), x(to));
      const y = y0 + row * 15;
      g.fillStyle = ink;
      g.globalAlpha = 0.22;
      g.fillRect(a, y - 6, Math.max(2, b - a), 12);
      g.globalAlpha = 1;
      g.fillRect(a, y - 6, 2, 12);
      const room = Math.max(0, b - a - 6);
      const fits = Math.floor(room / 6.1);
      if (fits > 3) g.fillText(shorten(text, fits), a + 5, y);
    };
    let asked: Extract<TraceEvent, { kind: 'asked' }> | undefined;
    let answering: number | undefined;
    for (const e of events) {
      if (e.kind === 'asked') asked = e;
      else if (e.kind === 'landed') {
        // the examiner's question: from when it began to be said to when it had landed
        bar(asked && e.t - asked.t < 60 ? asked.t : e.t - 0.3, e.t, 0, '#8fe6ee', e.text);
        asked = undefined;
      } else if (e.kind === 'answer') answering = e.t;
      else if (e.kind === 'answered') {
        bar(answering ?? e.t - 0.5, e.t, 1, '#ffb040', e.text);
        answering = undefined;
      } else if (e.kind === 'felt' || e.kind === 'note') {
        if (e.t < from || e.t > to) continue;
        // (as much of it as there is room for before the next one)
        const next = events.find((o) => (o.kind === 'felt' || o.kind === 'note') && o.t > e.t)?.t ?? Infinity;
        const fits = Math.floor((Math.min(x(next), x(to)) - x(e.t) - 6) / 6.1);
        g.fillStyle = e.kind === 'felt' ? '#d8c8ff' : INK.neither;
        g.fillRect(x(e.t), y0 + 23, 1, y1 - y0 - 22);
        if (fits > 3) g.fillText(shorten(e.text, fits), x(e.t) + 3, y0 + 31);
      }
    }
    // (whoever is speaking now: their bar runs up to the present)
    if (asked) bar(asked.t, now, 0, '#8fe6ee', asked.text);
    if (answering !== undefined) bar(answering, now, 1, '#ffb040', '…');
  }
}
