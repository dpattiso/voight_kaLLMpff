import type { Biometrics } from '../sim/SubjectSim';
import { ADVERTS, type Muffle } from './adverts';

const STORAGE_KEY = 'vk-sound';

/**
 * When the barge's announcer speaks, and which advert each time: [seconds from
 * now, advert]. The one on the screen now is named if there is time left to
 * say it, then each as it takes the screen, stopping before the barge is gone.
 */
export function advertTimes(
  seconds: number,
  showing: number,
  untilNext: number,
  each: number,
  adverts: number,
): Array<[number, number]> {
  const times: Array<[number, number]> = [];
  const lead = 0.3; // the picture changes, then the voice
  const room = 3.6; // a line takes a little under this long to say
  if (untilNext >= room + lead && seconds >= room + lead) times.push([lead, showing % adverts]);
  for (let at = untilNext + lead, i = showing + 1; at <= seconds - room; at += each, i++) times.push([at, i % adverts]);
  return times;
}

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
  /** Seconds until the machine next makes a noise of its own. */
  private nextWhirr = 4 + 6 * Math.random();
  /** What the advertising barge announces, one recording for each advert on its screen. Empty until loaded. */
  private adverts: AudioBuffer[] = [];
  private advertsAsked = false;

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
    void this.loadAdverts();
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
    const lead = 0.9; // heard coming before it is seen, and for a while after
    const total = duration + 2 * lead;
    const mid = t + total / 2;
    const pan = ctx.createStereoPanner();
    pan.pan.setValueAtTime(from * 0.95, t);
    pan.pan.linearRampToValueAtTime(-from * 0.95, t + total);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.085, mid);
    env.gain.exponentialRampToValueAtTime(0.0001, t + total);
    env.connect(pan).connect(this.master);
    const pitch = 0.85 + 0.4 * Math.random(); // no two sound quite alike
    for (const [base, type, level] of [
      [168, 'triangle', 0.5],
      [251, 'sine', 0.12],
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
      band.frequency.value = 520;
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
    air.frequency.exponentialRampToValueAtTime(950, mid);
    air.frequency.exponentialRampToValueAtTime(380, t + total);
    const airGain = ctx.createGain();
    airGain.gain.value = 0.6;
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

  /**
   * A small motor somewhere in the machine: the lens hunting for focus, the
   * sensor arm tracking, a drive spinning up. It runs up to speed, holds, and
   * runs down, with the chatter of its gears over the top.
   * kind: a quick zip of the focus motor, or a longer run.
   */
  whirr(kind: 'zip' | 'run' = Math.random() < 0.55 ? 'zip' : 'run'): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const long = kind === 'run';
    const length = long ? 0.7 + 0.9 * Math.random() : 0.18 + 0.2 * Math.random();
    const up = long ? 0.16 : 0.05; // time to come up to speed
    const down = long ? 0.3 : 0.09;
    const speed = (long ? 150 : 250) * (0.8 + 0.5 * Math.random());
    const pan = ctx.createStereoPanner();
    pan.pan.value = -0.25 + 0.5 * Math.random();
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(long ? 0.03 : 0.024, t + up);
    env.gain.setValueAtTime(long ? 0.03 : 0.024, t + length - down);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    env.connect(pan).connect(this.master);
    // the motor: a buzz that climbs as it spins up and falls as it stops, heard through the casing
    const casing = ctx.createBiquadFilter();
    casing.type = 'bandpass';
    casing.frequency.value = speed * 3.2;
    casing.Q.value = 1.6;
    casing.connect(env);
    for (const [ratio, level] of [
      [1, 0.8],
      [2.02, 0.35],
    ]) {
      const motor = ctx.createOscillator();
      motor.type = 'sawtooth';
      motor.frequency.setValueAtTime(speed * ratio * 0.45, t);
      motor.frequency.exponentialRampToValueAtTime(speed * ratio, t + up);
      motor.frequency.setValueAtTime(speed * ratio, t + length - down);
      motor.frequency.exponentialRampToValueAtTime(speed * ratio * 0.5, t + length);
      const g = ctx.createGain();
      g.gain.value = level;
      motor.connect(g).connect(casing);
      motor.start(t);
      motor.stop(t + length + 0.05);
    }
    // the gears: a thin hiss, chopped at the rate the teeth pass
    const hiss = this.noise(1, false);
    const teeth = ctx.createBiquadFilter();
    teeth.type = 'bandpass';
    teeth.frequency.value = 2600 + 900 * Math.random();
    teeth.Q.value = 3;
    const chop = ctx.createGain();
    chop.gain.value = 0.2;
    const rate = ctx.createOscillator();
    rate.type = 'square';
    rate.frequency.setValueAtTime(speed * 0.2, t);
    rate.frequency.exponentialRampToValueAtTime(speed * 0.42, t + up);
    const depth = ctx.createGain();
    depth.gain.value = 0.16;
    rate.connect(depth).connect(chop.gain);
    hiss.connect(teeth).connect(chop).connect(env);
    rate.start(t);
    rate.stop(t + length + 0.05);
    hiss.stop(t + length + 0.05);
  }

  /**
   * Fetch the barge's announcements. They are recordings that ship with the
   * game, the one sound here that is not synthesised in the browser. Until
   * they have arrived (or if they cannot be had) the barge plays its jingle alone.
   */
  async loadAdverts(): Promise<void> {
    if (this.advertsAsked || this.adverts.length || !this.ctx) return;
    this.advertsAsked = true;
    const ctx = this.ctx;
    try {
      this.adverts = await Promise.all(
        ADVERTS.map(async (advert) => {
          const res = await fetch(`${import.meta.env.BASE_URL}adverts/${advert.file}`);
          if (!res.ok) throw new Error(`advert not found (${res.status})`);
          return ctx.decodeAudioData(await res.arrayBuffer());
        }),
      );
    } catch {
      this.adverts = [];
      this.advertsAsked = false; // ask again another time
    }
  }

  /**
   * Play one announcement as it sounds from in here: through a wall, each in
   * its own way, and not far off unintelligible.
   */
  private muffled(buffer: AudioBuffer, m: Muffle, out: AudioNode, at: number): void {
    const ctx = this.ctx!;
    const line = ctx.createBufferSource();
    line.buffer = buffer;
    line.playbackRate.value = m.rate;
    const length = buffer.duration / m.rate;
    if (m.wow) {
      // the speed wanders, slowly and a little, like a tape that has been played too often
      const wander = ctx.createOscillator();
      wander.frequency.value = 0.9;
      const depth = ctx.createGain();
      depth.gain.value = m.wow * 100; // cents
      wander.connect(depth).connect(line.detune);
      wander.start(at);
      wander.stop(at + length + 0.1);
    }
    let node: AudioNode = line;
    const through = (filter: BiquadFilterNode) => {
      node.connect(filter);
      node = filter;
    };
    if (m.band) {
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = m.band[0];
      band.Q.value = m.band[1];
      through(band);
    }
    // a wall takes the top off steeply: two filters, one after the other
    for (let i = 0; i < 2; i++) {
      const wall = ctx.createBiquadFilter();
      wall.type = 'lowpass';
      wall.frequency.value = m.lowpass;
      wall.Q.value = 0.6;
      through(wall);
    }
    if (m.boom) {
      const boom = ctx.createBiquadFilter();
      boom.type = 'peaking';
      boom.frequency.value = m.boom[0];
      boom.Q.value = 1.2;
      boom.gain.value = m.boom[1];
      through(boom);
    }
    const level = ctx.createGain();
    level.gain.value = m.gain;
    node.connect(level);
    level.connect(out);
    const echo = ctx.createDelay(1);
    echo.delayTime.value = m.echo[0];
    const echoLevel = ctx.createGain();
    echoLevel.gain.value = m.echo[1];
    level.connect(echo).connect(echoLevel).connect(out);
    line.start(at);
  }

  /**
   * The advertising barge going by: the drone of its lift, and over it the
   * jingle it plays to the street, thin and echoing as if from a tannoy a long
   * way off, and a voice naming what is on its screen, which comes through the
   * wall as little more than a murmur. Tune, voices and brands are this game's own.
   * from: -1 it comes from the left, 1 from the right.
   * showing, untilNext, each: which advert is on the screen now, how many
   * seconds until the next, and how long each is held.
   */
  barge(seconds: number, from: number, showing = 0, untilNext = 0, each = 4.5): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    this.flyby(seconds * 0.8, from);
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const pan = ctx.createStereoPanner();
    pan.pan.setValueAtTime(from * 0.8, t);
    pan.pan.linearRampToValueAtTime(-from * 0.8, t + seconds);
    // heard through the glass, from a horn: no bass, no top
    const horn = ctx.createBiquadFilter();
    horn.type = 'bandpass';
    horn.frequency.value = 1500;
    horn.Q.value = 1.1;
    const loudness = ctx.createGain();
    loudness.gain.setValueAtTime(0.0001, t);
    loudness.gain.exponentialRampToValueAtTime(0.05, t + seconds * 0.45);
    loudness.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    // one echo off the buildings opposite
    const echo = ctx.createDelay(1);
    echo.delayTime.value = 0.31;
    const echoLevel = ctx.createGain();
    echoLevel.gain.value = 0.35;
    horn.connect(loudness).connect(pan).connect(this.master);
    horn.connect(echo).connect(echoLevel).connect(loudness);
    // the announcer: each advert is named as it comes up on the screen
    const spoken = this.adverts.length === ADVERTS.length;
    if (spoken) {
      // the voice swells and dies away with the barge, on its own path: it has its own wall to come through
      const voice = ctx.createGain();
      voice.gain.setValueAtTime(0.0001, t);
      voice.gain.exponentialRampToValueAtTime(0.3, t + seconds * 0.45);
      voice.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
      voice.connect(pan);
      for (const [at, advert] of advertTimes(seconds, showing, untilNext, each, this.adverts.length))
        this.muffled(this.adverts[advert], ADVERTS[advert].muffle, voice, t + at);
    }
    // a rising five-note phrase and its answer, over and over (kept under the voice when there is one)
    const tune = spoken ? 0.45 : 1;
    const phrase = [392, 494, 587, 740, 659, 0, 587, 494, 440, 392, 0, 0];
    const beat = 0.34;
    for (let at = 0.6, i = 0; at < seconds - 0.5; at += beat, i++) {
      const freq = phrase[i % phrase.length];
      if (!freq) continue;
      for (const [ratio, type, level] of [
        [1, 'triangle', 1],
        [2, 'sine', 0.35],
      ] as const) {
        const note = ctx.createOscillator();
        note.type = type;
        note.frequency.value = freq * ratio;
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, t + at);
        env.gain.exponentialRampToValueAtTime(level * tune, t + at + 0.015);
        env.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.5);
        note.connect(env).connect(horn);
        note.start(t + at);
        note.stop(t + at + 0.55);
      }
    }
  }

  /** The subject's chair, as they shift their weight in it or start to get up. */
  creak(): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    // a short groan of wood under load: a low tone that slides, through a narrow filter
    const tone = ctx.createOscillator();
    tone.type = 'sawtooth';
    tone.frequency.setValueAtTime(92, t);
    tone.frequency.linearRampToValueAtTime(128, t + 0.16);
    tone.frequency.linearRampToValueAtTime(84, t + 0.42);
    const body = ctx.createBiquadFilter();
    body.type = 'bandpass';
    body.frequency.value = 420;
    body.Q.value = 5;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.05, t + 0.05);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    tone.connect(body).connect(env).connect(this.master);
    tone.start(t);
    tone.stop(t + 0.5);
  }

  /** The subject gets up and goes: the chair, their steps across the floor, the door. */
  leave(): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    this.creak();
    const steps = 6;
    for (let i = 0; i < steps; i++) {
      const at = 0.75 + i * 0.5 + (i % 2) * 0.05;
      const near = 1 - i * 0.13; // each one further off
      this.blip(68, 0.1, 0.1 * near, 'sine', at);
      this.blip(900, 0.02, 0.012 * near, 'square', at); // the heel
    }
    const door = 0.75 + steps * 0.5 + 0.3;
    this.blip(1400, 0.03, 0.018, 'square', door); // the latch
    this.blip(52, 0.4, 0.14, 'sine', door + 0.5); // and it shuts
    this.blip(150, 0.1, 0.05, 'triangle', door + 0.5);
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
    // now and then the machine does something of its own accord; sometimes twice in quick succession
    this.nextWhirr -= dt;
    if (this.nextWhirr <= 0) {
      this.whirr();
      this.nextWhirr = Math.random() < 0.25 ? 0.5 + 0.6 * Math.random() : 7 + 16 * Math.random();
    }
  }
}
