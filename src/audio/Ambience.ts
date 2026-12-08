import type { Biometrics } from '../sim/SubjectSim';

const STORAGE_KEY = 'vk-sound';

/**
 * The sound of the room, synthesised in the browser so there are no audio
 * files to ship: rain on the window, room tone, the machine's hum, the bellows
 * breathing with the subject, a soft pulse, and cues for questions and verdicts.
 */
export class Ambience {
  enabled: boolean;
  private ctx: AudioContext | undefined;
  private master: GainNode | undefined;
  private bellows: GainNode | undefined;
  private lastBreath = 0;
  private lastHeartPhase = 0;

  constructor() {
    const saved = (() => {
      try {
        return localStorage.getItem(STORAGE_KEY);
      } catch {
        return null;
      }
    })();
    this.enabled = saved !== 'off';
  }

  /** Call from a user gesture. Builds the sound graph on first use. */
  start(): void {
    if (!this.ctx) this.build();
    void this.ctx!.resume();
    this.applyEnabled();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    try {
      localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
    } catch {
      /* not persisted */
    }
    this.applyEnabled();
  }

  private applyEnabled(): void {
    if (!this.ctx || !this.master) return;
    this.master.gain.setTargetAtTime(this.enabled ? 0.8 : 0, this.ctx.currentTime, 0.25);
  }

  private noise(seconds: number, brown: boolean): AudioBufferSourceNode {
    const ctx = this.ctx!;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.5;
      } else {
        data[i] = white;
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.start();
    return src;
  }

  private build(): void {
    const ctx = (this.ctx = new AudioContext());
    const master = (this.master = ctx.createGain());
    master.gain.value = 0;
    master.connect(ctx.destination);
    const filter = (type: BiquadFilterType, frequency: number, q = 0.7) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = frequency;
      f.Q.value = q;
      return f;
    };
    const gain = (value: number) => {
      const g = ctx.createGain();
      g.gain.value = value;
      return g;
    };

    // rain: hiss through the glass, swelling slowly
    // kept low and with the top rolled off: bright noise at any real level reads as tape hiss, not rain
    const rainGain = gain(0.011);
    this.noise(4, false)
      .connect(filter('highpass', 700))
      .connect(filter('lowpass', 2800))
      .connect(rainGain)
      .connect(master);
    const swell = ctx.createOscillator();
    swell.frequency.value = 0.07;
    const swellDepth = gain(0.004);
    swell.connect(swellDepth).connect(rainGain.gain);
    swell.start();
    // heavier drops on the sill
    this.noise(3, false)
      .connect(filter('bandpass', 320, 0.9))
      .connect(gain(0.014))
      .connect(master);

    // room tone: the building, the traffic far below
    this.noise(6, true).connect(filter('lowpass', 160)).connect(gain(0.5)).connect(master);

    // the machine: mains hum with a slow beat between two close tones
    for (const [freq, level] of [
      [50, 0.022],
      [100.4, 0.01],
      [150.2, 0.004],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.connect(gain(level)).connect(master);
      osc.start();
    }

    // bellows: air moving, driven by the subject's breathing in update()
    this.bellows = gain(0);
    this.noise(3, false)
      .connect(filter('bandpass', 520, 1.2))
      .connect(this.bellows)
      .connect(master);
  }

  /** A short tone or thump with a quick attack and exponential decay. */
  private blip(freq: number, duration: number, level: number, type: OscillatorType = 'sine', delay = 0): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  /** A breath, heard close: in before speaking, a sigh out, or a pull on a cigarette. */
  breath(kind: 'in' | 'out' | 'drag'): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const [freq, q, duration, level, peakAt] =
      kind === 'in'
        ? [1900, 0.9, 0.5, 0.05, 0.7]
        : kind === 'out'
          ? [750, 0.7, 1.0, 0.06, 0.2]
          : [3200, 0.6, 1.2, 0.045, 0.6];
    const src = this.noise(2, false);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = freq;
    band.Q.value = q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(level, t + duration * peakAt);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(band).connect(env).connect(this.master);
    src.stop(t + duration + 0.1);
    // burning paper crackles as the ember is drawn
    if (kind === 'drag')
      for (let i = 0; i < 7; i++)
        this.blip(2400 + 2600 * Math.random(), 0.02, 0.012, 'square', 0.1 + Math.random() * 0.9);
  }

  /**
   * A speeder crossing close outside: a turbine whine that drops in pitch as it
   * passes, and the air it pushes, moving from one ear to the other.
   * from: -1 starts on the left, 1 on the right.
   */
  speeder(duration: number, from: number): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const lead = 0.5; // heard coming before it is seen
    const total = duration + 2 * lead;
    const mid = t + total / 2;
    const pan = ctx.createStereoPanner();
    pan.pan.setValueAtTime(from * 0.95, t);
    pan.pan.linearRampToValueAtTime(-from * 0.95, t + total);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.2, mid);
    env.gain.exponentialRampToValueAtTime(0.0001, t + total);
    env.connect(pan).connect(this.master);
    const pitch = 0.85 + 0.4 * Math.random(); // no two sound quite alike
    for (const [base, type, level] of [
      [168, 'sawtooth', 0.5],
      [251, 'square', 0.16],
      [84, 'sine', 0.6],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      const f = base * pitch;
      // Doppler: high on the approach, sliding down through the pass
      osc.frequency.setValueAtTime(f * 1.16, t);
      osc.frequency.setValueAtTime(f * 1.16, mid - total * 0.12);
      osc.frequency.exponentialRampToValueAtTime(f * 0.86, mid + total * 0.12);
      const band = ctx.createBiquadFilter();
      band.type = 'lowpass';
      band.frequency.value = 1400;
      const g = ctx.createGain();
      g.gain.value = level;
      osc.connect(band).connect(g).connect(env);
      osc.start(t);
      osc.stop(t + total + 0.05);
    }
    const rush = this.noise(2, false);
    const air = ctx.createBiquadFilter();
    air.type = 'bandpass';
    air.Q.value = 0.7;
    air.frequency.setValueAtTime(500, t);
    air.frequency.exponentialRampToValueAtTime(1900, mid);
    air.frequency.exponentialRampToValueAtTime(380, t + total);
    const airGain = ctx.createGain();
    airGain.gain.value = 0.85;
    rush.connect(air).connect(airGain).connect(env);
    rush.stop(t + total + 0.05);
  }

  /** A flyer passing overhead with its lights on: a deeper engine drone falling in pitch, and the rush of air. */
  flyby(duration: number, from = 0): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const pan = ctx.createStereoPanner();
    pan.pan.setValueAtTime(from * 0.7, t);
    pan.pan.linearRampToValueAtTime(-from * 0.7, t + duration * 1.2);
    pan.connect(this.master);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.16, t + duration * 0.45);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration * 1.25);
    env.connect(pan);
    for (const [start, end, type] of [
      [92, 58, 'sawtooth'],
      [138, 86, 'triangle'],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(start, t);
      osc.frequency.exponentialRampToValueAtTime(end, t + duration * 1.2);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 420;
      osc.connect(lp).connect(env);
      osc.start(t);
      osc.stop(t + duration * 1.3);
    }
    const rush = this.noise(2, false);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 0.8;
    band.frequency.setValueAtTime(300, t);
    band.frequency.exponentialRampToValueAtTime(1100, t + duration * 0.45);
    band.frequency.exponentialRampToValueAtTime(260, t + duration * 1.2);
    const rushGain = ctx.createGain();
    rushGain.gain.value = 0.5;
    rush.connect(band).connect(rushGain).connect(env);
    rush.stop(t + duration * 1.3);
  }

  /** The relay click as a question lands. */
  questionCue(): void {
    this.blip(1800, 0.05, 0.05, 'square');
    this.blip(90, 0.22, 0.12);
  }

  verdictCue(correct: boolean): void {
    if (correct) {
      this.blip(392, 0.9, 0.07, 'triangle');
      this.blip(587, 1.4, 0.06, 'triangle', 0.18);
    } else {
      this.blip(110, 1.8, 0.1, 'sawtooth');
      this.blip(116.5, 1.8, 0.08, 'sawtooth', 0.05);
    }
  }

  /** Call every frame with the live biometrics. */
  update(dt: number, bio: Biometrics): void {
    if (!this.ctx || !this.bellows || dt <= 0) return;
    // air moves fastest mid-breath
    const flow = Math.min(1, Math.abs(bio.breath - this.lastBreath) / dt / 1.6);
    this.lastBreath = bio.breath;
    this.bellows.gain.setTargetAtTime(0.003 + 0.028 * flow, this.ctx.currentTime, 0.12);
    // a soft pulse on each heartbeat, so the rate can be heard as well as read
    if (this.lastHeartPhase < 0.29 && bio.heartPhase >= 0.29) {
      this.blip(62, 0.16, 0.07);
      this.blip(48, 0.2, 0.05, 'sine', 0.11);
    }
    this.lastHeartPhase = bio.heartPhase;
  }
}
