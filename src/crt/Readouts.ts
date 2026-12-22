import * as THREE from 'three';
import type { AidLevel } from '../sim/model';
import type { Biometrics, StimulusRecord } from '../sim/SubjectSim';

const BG_TOP = '#b9f3f5';
const BG_BOT = '#6fd0d8';
const INK = '#06323c';
const INK_SOFT = 'rgba(6,50,60,0.28)';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D, THREE.CanvasTexture] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  // willReadFrequently keeps the canvas in ordinary memory. These canvases are copied into
  // textures many times a second, and pulling a GPU-backed canvas back for that is slow in
  // some browsers.
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return [c, ctx, tex];
}

/** ECG-like waveform for one heartbeat, phase 0..1. */
function ecg(ph: number): number {
  const g = (c: number, w: number, a: number) => a * Math.exp(-(((ph - c) / w) ** 2));
  return (
    g(0.18, 0.03, 0.12) - g(0.265, 0.012, 0.18) + g(0.29, 0.014, 1.0) - g(0.315, 0.013, 0.28) + g(0.52, 0.055, 0.24)
  );
}

const HISTORY = 140; // samples kept in the strip charts
const HISTORY_RATE = 10; // samples per second

/** The 2D instrument displays: cardiac/pupil monitor, capillary monitor and the red LED readout. */
export class Readouts {
  readonly pulseTexture: THREE.CanvasTexture;
  readonly blushTexture: THREE.CanvasTexture;
  readonly ledTexture: THREE.CanvasTexture;
  /** 2: latency readout and response deltas. 1: latency readout only. 0: raw traces. */
  aidLevel: AidLevel = 2;
  /**
   * Whether the lens has the eye: it has, while the subject sits with their eye at it. One who has got up
   * has taken it away, and so has one who has blown smoke across the lens, for as long as the smoke hides
   * the pupil. The machine says so: its red display reads LOST, and the pupil's strip drops to nothing and
   * runs flat along the bottom, marked as no reading at all, until it has the pupil again.
   */
  lock = true;
  private readonly pulse: CanvasRenderingContext2D;
  private readonly blush: CanvasRenderingContext2D;
  private readonly led: CanvasRenderingContext2D;
  private readonly trace = new Float32Array(240);
  private readonly blushHist = new Float32Array(HISTORY);
  private readonly pupilHist = new Float32Array(HISTORY);
  private readonly markHist = new Uint8Array(HISTORY);
  private readonly glareHist = new Uint8Array(HISTORY);
  private head = 0;
  private sampleAcc = 0;
  private histAcc = 0;
  private pendingMark = false;
  private redrawAcc = 0;
  private pulseTurn = true;
  private lastLed = '';

  constructor() {
    [, this.pulse, this.pulseTexture] = makeCanvas(512, 400);
    [, this.blush, this.blushTexture] = makeCanvas(512, 400);
    [, this.led, this.ledTexture] = makeCanvas(384, 128);
  }

  /** Put a tick on the strip charts at the moment a question lands. */
  markStimulus(): void {
    this.pendingMark = true;
  }

  /** Clear the charts for a new subject. */
  reset(bio: Biometrics): void {
    this.blushHist.fill(bio.blush);
    this.pupilHist.fill(bio.pupil);
    this.markHist.fill(0);
    this.glareHist.fill(0);
    this.trace.fill(0);
  }

  update(dt: number, bio: Biometrics, records: readonly StimulusRecord[]): void {
    this.sampleAcc += dt;
    while (this.sampleAcc > 1 / 90) {
      this.sampleAcc -= 1 / 90;
      this.trace[this.head] = ecg(bio.heartPhase) + (Math.random() - 0.5) * 0.02;
      this.head = (this.head + 1) % this.trace.length;
    }
    this.histAcc += dt;
    if (this.histAcc > 1 / HISTORY_RATE) {
      this.histAcc = 0;
      this.blushHist.copyWithin(0, 1);
      this.pupilHist.copyWithin(0, 1);
      this.markHist.copyWithin(0, 1);
      this.glareHist.copyWithin(0, 1);
      // (a flyer's beam, not a passing shadow: and no reading is a spoiled one too)
      this.glareHist[HISTORY - 1] = bio.glare > 0.6 || !this.lock ? 1 : 0;
      this.blushHist[HISTORY - 1] = bio.blush;
      // (no reading is not a number: the strip draws it flat along its floor)
      this.pupilHist[HISTORY - 1] = this.lock ? bio.pupil : NaN;
      this.markHist[HISTORY - 1] = this.pendingMark ? 1 : 0;
      this.pendingMark = false;
    }
    const last = records.length ? records[records.length - 1] : undefined;
    // Redrawing a monitor means drawing its canvas and copying it to the GPU. Twenty
    // times a second each is plenty for a strip chart, and taking turns keeps it to
    // one copy in any frame.
    this.redrawAcc += dt;
    if (this.redrawAcc >= 1 / 40) {
      this.redrawAcc = Math.min(this.redrawAcc - 1 / 40, 1 / 40);
      if (this.pulseTurn) this.drawPulse(bio, last);
      else this.drawBlush(bio, last);
      this.pulseTurn = !this.pulseTurn;
    }
    this.drawLed(records.length, last);
  }

  private frame(ctx: CanvasRenderingContext2D, title: string): void {
    const { width: w, height: h } = ctx.canvas;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, BG_TOP);
    g.addColorStop(1, BG_BOT);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = INK_SOFT;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 32; x < w; x += 32) {
      ctx.moveTo(x, 56);
      ctx.lineTo(x, h - 20);
    }
    for (let y = 56; y < h - 16; y += 32) {
      ctx.moveTo(20, y);
      ctx.lineTo(w - 20, y);
    }
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = 'bold 22px "Courier New", monospace';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(title, 24, 20);
    ctx.fillRect(24, 46, w - 48, 3);
  }

  /** Strip chart with a tick wherever a question landed. */
  private strip(
    ctx: CanvasRenderingContext2D,
    data: Float32Array,
    lo: number,
    hi: number,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    // with aids on, shade the moments when outside light hit the eye: dips there are not feeling
    if (this.aidLevel >= 1) {
      ctx.fillStyle = INK_SOFT;
      const step = w / (HISTORY - 1);
      for (let i = 0; i < HISTORY; i++) if (this.glareHist[i]) ctx.fillRect(x + step * i - step / 2, y, step + 1, h);
    }
    ctx.fillStyle = INK;
    for (let i = 0; i < HISTORY; i++) {
      if (!this.markHist[i]) continue;
      const mx = x + (w * i) / (HISTORY - 1);
      ctx.fillRect(mx - 1.5, y, 3, h);
      ctx.beginPath();
      ctx.moveTo(mx - 7, y);
      ctx.lineTo(mx + 7, y);
      ctx.lineTo(mx, y + 10);
      ctx.fill();
    }
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < HISTORY; i++) {
      const px = x + (w * i) / (HISTORY - 1);
      const v = Number.isNaN(data[i]) ? 0 : Math.min(1, Math.max(0, (data[i] - lo) / (hi - lo)));
      const py = y + h - 3 - v * (h - 6);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  private drawPulse(bio: Biometrics, last: StimulusRecord | undefined): void {
    const ctx = this.pulse;
    const { width: w } = ctx.canvas;
    this.frame(ctx, 'CARDIAC / PUPIL');
    const n = this.trace.length;
    const x0 = 24,
      x1 = w - 24,
      base = 150,
      amp = 78;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      // sweep display: the write head leaves a small gap ahead of it
      const age = (this.head - i + n) % n;
      const x = x0 + ((x1 - x0) * i) / (n - 1);
      const y = base - this.trace[i] * amp;
      if (age > n - 8 || i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // pupil diameter strip: the gap between a tick and the rise is the latency
    ctx.fillStyle = INK;
    ctx.font = 'bold 16px "Courier New", monospace';
    ctx.fillText('PUPIL DIA.', 24, 190);
    this.strip(ctx, this.pupilHist, 0.2, 0.7, 24, 210, w - 48, 96);

    ctx.fillStyle = INK;
    ctx.font = 'bold 44px "Courier New", monospace';
    ctx.fillText(String(Math.round(bio.bpm)).padStart(3, '0'), 24, 326);
    ctx.font = 'bold 20px "Courier New", monospace';
    ctx.fillText('BPM', 112, 346);
    if (this.aidLevel >= 2 && last) {
      ctx.fillText(`Δ +${Math.max(0, last.bpmDelta).toFixed(0).padStart(2, '0')}`, 180, 346);
    }
    ctx.fillText(`RESP ${bio.respRate.toFixed(0).padStart(2, '0')}`, 380, 346);
    if (bio.heartPhase > 0.27 && bio.heartPhase < 0.42) {
      ctx.beginPath();
      ctx.arc(w - 40, 32, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    this.pulseTexture.needsUpdate = true;
  }

  private drawBlush(bio: Biometrics, last: StimulusRecord | undefined): void {
    const ctx = this.blush;
    const { width: w } = ctx.canvas;
    this.frame(ctx, 'CAPILLARY DIL.');
    // schematic face with flush zones
    const cx = 130,
      cy = 205;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      ctx.globalAlpha = 1 - i * 0.22;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 86 - i * 14, 124 - i * 20, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const zone = (x: number, y: number, r: number, k: number) => {
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      const a = Math.min(1, bio.blush * k);
      g.addColorStop(0, `rgba(6,50,60,${a.toFixed(3)})`);
      g.addColorStop(1, 'rgba(6,50,60,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    zone(cx - 42, cy + 26, 42, 1.3);
    zone(cx + 42, cy + 26, 42, 1.3);
    zone(cx, cy - 70, 38, 0.7);
    zone(cx, cy + 20, 22, 0.9);
    ctx.fillStyle = INK;
    ctx.fillRect(cx - 48, cy - 30, 28, 5);
    ctx.fillRect(cx + 20, cy - 30, 28, 5);
    ctx.fillRect(cx - 20, cy + 68, 40, 4);

    const gx = 250;
    this.strip(ctx, this.blushHist, 0, 0.8, gx, 76, w - gx - 24, 196);
    ctx.fillStyle = INK;
    ctx.font = 'bold 44px "Courier New", monospace';
    ctx.fillText(bio.blush.toFixed(2), gx, 290);
    ctx.font = 'bold 20px "Courier New", monospace';
    if (this.aidLevel >= 2 && last) ctx.fillText(`Δ +${Math.max(0, last.blushDelta).toFixed(2)}`, gx + 136, 310);
    ctx.font = 'bold 18px "Courier New", monospace';
    ctx.fillText('FLUSH INDEX', gx, 346);
    this.blushTexture.needsUpdate = true;
  }

  private drawLed(count: number, last: StimulusRecord | undefined): void {
    // With aids on the LED reads out the measured latency; without, only the question count.
    let text = '--.--';
    if (!this.lock) text = 'LOST ';
    else if (this.aidLevel === 0) text = `Q-${String(count).padStart(2, '0')}`;
    else if (last && last.latency !== null) text = last.latency.toFixed(2).padStart(5, ' ');
    if (text === this.lastLed) return;
    this.lastLed = text;
    const ctx = this.led;
    const { width: w, height: h } = ctx.canvas;
    ctx.fillStyle = '#120000';
    ctx.fillRect(0, 0, w, h);
    ctx.font = 'bold 84px "Courier New", monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,40,20,0.10)';
    ctx.fillText('88.88', w / 2, h / 2 + 4);
    ctx.shadowColor = '#ff2a10';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#ff3a22';
    ctx.fillText(text, w / 2, h / 2 + 4);
    ctx.shadowBlur = 0;
    this.ledTexture.needsUpdate = true;
  }
}
