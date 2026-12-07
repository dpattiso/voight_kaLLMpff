import * as THREE from 'three';
import type { Biometrics } from '../sim/SubjectSim';

const BG_TOP = '#b9f3f5';
const BG_BOT = '#6fd0d8';
const INK = '#06323c';
const INK_SOFT = 'rgba(6,50,60,0.28)';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D, THREE.CanvasTexture] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return [c, ctx, tex];
}

/** ECG-like waveform for one heartbeat, phase 0..1. */
function ecg(ph: number): number {
  const g = (c: number, w: number, a: number) => a * Math.exp(-(((ph - c) / w) ** 2));
  return g(0.18, 0.03, 0.12) - g(0.265, 0.012, 0.18) + g(0.29, 0.014, 1.0) - g(0.315, 0.013, 0.28) + g(0.52, 0.055, 0.24);
}

/** The 2D instrument displays: pulse monitor, capillary monitor and the red LED readout. */
export class Readouts {
  readonly pulseTexture: THREE.CanvasTexture;
  readonly blushTexture: THREE.CanvasTexture;
  readonly ledTexture: THREE.CanvasTexture;
  private readonly pulse: CanvasRenderingContext2D;
  private readonly blush: CanvasRenderingContext2D;
  private readonly led: CanvasRenderingContext2D;
  private readonly trace = new Float32Array(240);
  private readonly blushHist = new Float32Array(120);
  private head = 0;
  private sampleAcc = 0;
  private histAcc = 0;
  private lastLed = '';

  constructor() {
    [, this.pulse, this.pulseTexture] = makeCanvas(512, 400);
    [, this.blush, this.blushTexture] = makeCanvas(512, 400);
    [, this.led, this.ledTexture] = makeCanvas(384, 128);
  }

  update(dt: number, bio: Biometrics): void {
    this.sampleAcc += dt;
    while (this.sampleAcc > 1 / 90) {
      this.sampleAcc -= 1 / 90;
      this.trace[this.head] = ecg(bio.heartPhase) + (Math.random() - 0.5) * 0.02;
      this.head = (this.head + 1) % this.trace.length;
    }
    this.histAcc += dt;
    if (this.histAcc > 0.1) {
      this.histAcc = 0;
      this.blushHist.copyWithin(0, 1);
      this.blushHist[this.blushHist.length - 1] = bio.blush;
    }
    this.drawPulse(bio);
    this.drawBlush(bio);
    this.drawLed(bio);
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
    for (let x = 32; x < w; x += 32) { ctx.moveTo(x, 56); ctx.lineTo(x, h - 20); }
    for (let y = 56; y < h - 16; y += 32) { ctx.moveTo(20, y); ctx.lineTo(w - 20, y); }
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = 'bold 22px "Courier New", monospace';
    ctx.textBaseline = 'top';
    ctx.fillText(title, 24, 20);
    ctx.fillRect(24, 46, w - 48, 3);
  }

  private drawPulse(bio: Biometrics): void {
    const ctx = this.pulse;
    const { width: w, height: h } = ctx.canvas;
    this.frame(ctx, 'CARDIAC / RESP');
    const n = this.trace.length;
    const x0 = 24, x1 = w - 24, base = 232, amp = 120;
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
    // respiration bar
    ctx.fillStyle = INK_SOFT;
    ctx.fillRect(24, 300, w - 48, 14);
    ctx.fillStyle = INK;
    ctx.fillRect(24, 300, (w - 48) * (0.15 + 0.85 * bio.breath), 14);
    ctx.font = 'bold 44px "Courier New", monospace';
    ctx.fillText(String(Math.round(bio.bpm)).padStart(3, '0'), 24, 330);
    ctx.font = 'bold 20px "Courier New", monospace';
    ctx.fillText('BPM', 112, 350);
    ctx.fillText(`RESP ${bio.respRate.toFixed(0).padStart(2, '0')}/M`, 330, 350);
    if (bio.heartPhase > 0.27 && bio.heartPhase < 0.42) {
      ctx.beginPath();
      ctx.arc(w - 40, 32, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    void h;
    this.pulseTexture.needsUpdate = true;
  }

  private drawBlush(bio: Biometrics): void {
    const ctx = this.blush;
    const { width: w } = ctx.canvas;
    this.frame(ctx, 'CAPILLARY DIL.');
    // schematic face with flush zones
    const cx = 150, cy = 205;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      ctx.globalAlpha = 1 - i * 0.22;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 96 - i * 16, 128 - i * 20, 0, 0, Math.PI * 2);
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
    zone(cx - 46, cy + 26, 44, 1.3);
    zone(cx + 46, cy + 26, 44, 1.3);
    zone(cx, cy - 72, 40, 0.7);
    zone(cx, cy + 20, 22, 0.9);
    ctx.fillStyle = INK;
    ctx.fillRect(cx - 52, cy - 30, 30, 5);
    ctx.fillRect(cx + 22, cy - 30, 30, 5);
    ctx.fillRect(cx - 22, cy + 70, 44, 4);
    // history trace
    const gx = 290, gy = 80, gw = w - gx - 24, gh = 190;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.strokeRect(gx, gy, gw, gh);
    ctx.lineWidth = 3;
    ctx.beginPath();
    const n = this.blushHist.length;
    for (let i = 0; i < n; i++) {
      const x = gx + (gw * i) / (n - 1);
      const y = gy + gh - Math.min(1, this.blushHist[i]) * gh;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.font = 'bold 44px "Courier New", monospace';
    ctx.fillText(bio.blush.toFixed(2), gx, 300);
    ctx.font = 'bold 18px "Courier New", monospace';
    ctx.fillText('FLUSH INDEX', gx, 350);
    this.blushTexture.needsUpdate = true;
  }

  private drawLed(bio: Biometrics): void {
    const text = bio.lastLatency == null ? '--.--' : bio.lastLatency.toFixed(2).padStart(5, ' ');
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
