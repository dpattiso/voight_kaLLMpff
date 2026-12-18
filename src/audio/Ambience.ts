import type { Biometrics } from '../sim/SubjectSim';
import { ADVERTS, BLIMP, BLIMP_LEVEL, blimpWait, nextBlimpAdvert, type Muffle } from './adverts';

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
/**
 * The rain, as it is heard: a light shower. wash: the level of the steady sound of it falling outside
 * (next to nothing: at any level that could be noticed it is only hiss). The rest is single drops:
 * how many a second on the whole, how many of those fall on the sill and not the glass, and how
 * loud a drop of each kind is at its loudest.
 */
export const RAIN = { wash: 0.003, aSecond: 11, onSill: 0.13, glass: 0.03, sill: 0.022 };

/**
 * The hum of the main screen's tube: how loud it is at its loudest (which is not loud), and how fast it
 * falls away as the examiner draws back from the glass. It falls away very fast: at nine tenths of
 * the way in it is a third of what it is right up against the glass, at three quarters a tenth, and
 * at half way in it is not there to be heard.
 */
export const TUBE_HUM = { loudest: 0.02, falls: 10 };
export function tubeHum(near: number): number {
  const n = Math.min(1, Math.max(0, near));
  return n <= 0 ? 0 : TUBE_HUM.loudest * Math.exp(-TUBE_HUM.falls * (1 - n));
}

/** How loud the corridor is in the room at its loudest: behind a shut door, it is never loud. */
export const CORRIDOR_LEVEL = 0.11;
/** What a door lets through, in hertz: the thump of a footstep and little of its scuff; the hum of a voice and none of its consonants. */
export const FOOTSTEP_THROUGH_DOOR = 420;
export const VOICE_THROUGH_DOOR = 560;

export class Ambience {
  enabled: boolean;
  private ctx: AudioContext | undefined;
  private master: GainNode | undefined;
  private bellows: GainNode | undefined;
  private tube: GainNode | undefined;
  private lastBreath = 0;
  private lastHeartPhase = 0;
  /** Seconds until the machine next makes a noise of its own. */
  private nextWhirr = 4 + 6 * Math.random();
  private nextDrop = 0.5;
  /** What the advertising barge announces, one recording for each advert on its screen. Empty until loaded. */
  private adverts: AudioBuffer[] = [];
  private advertsAsked = false;
  /** The blimp is being heard: which of its announcements, and for how many seconds. */
  onBlimp: (which: number, seconds: number) => void = () => {};
  /** What the blimp announces, somewhere out over the city. Empty until loaded. */
  private blimpAdverts: AudioBuffer[] = [];
  private blimpAsked = false;
  /** Seconds until the blimp is next heard (the first time soon, so that it is heard at all in a short sitting). */
  private nextBlimp = 25 + 30 * Math.random();
  private lastBlimp = -1;
  /** Until when (on the sound's own clock) the barge is going by, with its own announcer. */
  private bargeUntil = 0;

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
    // (played from a little way ahead, so that a busy moment on the page does not break the sound up)
    const ctx = (this.ctx = new AudioContext({ latencyHint: 'playback' }));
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

    // Rain: a light shower, and heard as one. Under it all there is the faintest wash of it falling
    // outside, far too quiet to be taken for the hiss of a tape; what is heard is the drops, one at a
    // time, on the glass and on the sill (update lets them fall: see drop).
    const rainGain = gain(RAIN.wash);
    this.noise(4, false)
      .connect(filter('highpass', 500))
      .connect(filter('lowpass', 1900))
      .connect(rainGain)
      .connect(master);
    const swell = ctx.createOscillator();
    swell.frequency.value = 0.07;
    const swellDepth = gain(RAIN.wash * 0.35);
    swell.connect(swellDepth).connect(rainGain.gain);
    swell.start();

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

    // The main screen's tube, which sings to anybody who puts their head right up to it: the whine of
    // its line scan, up at the top of hearing; the buzz of its coils under that; and the hiss of the
    // charge on its face. Silent from where the examiner sits: see setTubeNear.
    const tube = (this.tube = gain(0));
    tube.connect(master);
    const whine = ctx.createOscillator();
    whine.type = 'sine';
    whine.frequency.value = 15625;
    whine.connect(gain(0.5)).connect(tube);
    whine.start();
    const coils = ctx.createOscillator();
    coils.type = 'sawtooth';
    coils.frequency.value = 100;
    coils
      .connect(filter('bandpass', 2300, 1.6))
      .connect(gain(0.55))
      .connect(tube);
    coils.start();
    const low = ctx.createOscillator();
    low.type = 'sine';
    low.frequency.value = 50;
    low.connect(gain(0.6)).connect(tube);
    low.start();
    this.noise(2, false).connect(filter('highpass', 6500)).connect(gain(0.16)).connect(tube);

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

  /**
   * How near the examiner's head is to the main screen: 0 where they sit, or anywhere but at the screen
   * .. 1 as close in as it goes. The tube's hum is heard only at the last: see tubeHum.
   */
  setTubeNear(near: number): void {
    if (!this.ctx || !this.tube) return;
    this.tube.gain.setTargetAtTime(this.enabled ? tubeHum(near) : 0, this.ctx.currentTime, 0.12);
  }

  /** A short length of hiss, made once: the stuff a footstep's scuff is cut from, and a raindrop's tick. */
  private scuffStuff: AudioBuffer | undefined;
  private hiss(): AudioBuffer {
    const ctx = this.ctx!;
    if (!this.scuffStuff) {
      this.scuffStuff = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
      const data = this.scuffStuff.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return this.scuffStuff;
  }

  /**
   * One raindrop. On the glass it is a tick: a few thousandths of a second of nothing much, each
   * at its own pitch, no two alike. On the sill, where the water gathers and falls in bigger
   * drops, it is a plink with a note to it. The window is ahead and to the right.
   */
  private drop(onSill: boolean): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.02 * Math.random();
    const side = ctx.createStereoPanner();
    side.pan.value = 0.25 + 0.45 * Math.random();
    const level = ctx.createGain();
    side.connect(level).connect(this.master);
    if (onSill) {
      const loud = RAIN.sill * (0.4 + 0.6 * Math.random());
      const note = ctx.createOscillator();
      note.type = 'sine';
      const pitch = 520 + 900 * Math.random();
      note.frequency.setValueAtTime(pitch * 1.5, t);
      note.frequency.exponentialRampToValueAtTime(pitch, t + 0.02);
      level.gain.setValueAtTime(0.0001, t);
      level.gain.exponentialRampToValueAtTime(loud, t + 0.003);
      level.gain.exponentialRampToValueAtTime(0.0001, t + 0.05 + 0.05 * Math.random());
      note.connect(side);
      note.start(t);
      note.stop(t + 0.12);
      return;
    }
    const loud = RAIN.glass * (0.25 + 0.75 * Math.random() * Math.random());
    const tick = ctx.createBufferSource();
    tick.buffer = this.hiss();
    const pane = ctx.createBiquadFilter();
    pane.type = 'bandpass';
    pane.frequency.value = 1400 + 3200 * Math.random();
    pane.Q.value = 2.5;
    level.gain.setValueAtTime(0.0001, t);
    level.gain.exponentialRampToValueAtTime(loud, t + 0.001);
    level.gain.exponentialRampToValueAtTime(0.0001, t + 0.008 + 0.014 * Math.random());
    tick.connect(pane).connect(side);
    tick.start(t, Math.random() * 0.2);
    tick.stop(t + 0.03);
  }

  /**
   * A footstep out in the corridor, heard through the door behind the examiner: the dull thud the
   * floor makes of it, and as much of the sole's scuff as a door lets through, which is not much.
   * loud: 0..1, as it is at the door. pan: -1 to the examiner's left .. 1 to their right.
   * heavy: 0 a light tread .. 1 a heavy one.
   */
  footstep(loud: number, pan = 0, heavy = 0.5): void {
    if (!this.ctx || !this.master || !this.enabled || loud <= 0) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const side = ctx.createStereoPanner();
    side.pan.value = pan;
    const level = ctx.createGain();
    level.gain.value = CORRIDOR_LEVEL * loud;
    side.connect(level).connect(this.master);
    const thud = ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(96 - 26 * heavy + 8 * Math.random(), t);
    thud.frequency.exponentialRampToValueAtTime(50 - 8 * heavy, t + 0.09);
    const body = ctx.createGain();
    body.gain.setValueAtTime(0.0001, t);
    body.gain.exponentialRampToValueAtTime(0.9 + 0.3 * heavy, t + 0.01);
    body.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
    thud.connect(body).connect(side);
    thud.start(t);
    thud.stop(t + 0.2);
    const scuff = ctx.createBufferSource();
    scuff.buffer = this.hiss();
    const door = ctx.createBiquadFilter();
    door.type = 'lowpass';
    door.frequency.value = FOOTSTEP_THROUGH_DOOR;
    door.Q.value = 0.5;
    const brush = ctx.createGain();
    brush.gain.setValueAtTime(0.0001, t);
    brush.gain.exponentialRampToValueAtTime(0.5, t + 0.012);
    brush.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    scuff.connect(door).connect(brush).connect(side);
    scuff.start(t, Math.random() * 0.1);
    scuff.stop(t + 0.14);
  }

  /**
   * Voices in the corridor, through the door: the rise and fall of somebody talking, a syllable at
   * a time, and none of the words. Made here, not recorded: a buzz at a voice's pitch, shaped as
   * a mouth shapes it, with everything above a few hundred hertz left on the other side of the
   * door. voices: one speaks, or two, the second answering the first.
   */
  murmur(seconds: number, loud: number, pan = 0, voices: 1 | 2 = 2): void {
    if (!this.ctx || !this.master || !this.enabled || loud <= 0) return;
    const ctx = this.ctx;
    const side = ctx.createStereoPanner();
    side.pan.value = pan;
    const door = ctx.createBiquadFilter();
    door.type = 'lowpass';
    door.frequency.value = VOICE_THROUGH_DOOR;
    door.Q.value = 0.6;
    const level = ctx.createGain();
    level.gain.value = CORRIDOR_LEVEL * 0.8 * loud;
    door.connect(side).connect(level).connect(this.master);
    const speak = (from: number, lasts: number, pitch: number) => {
      const voice = ctx.createOscillator();
      voice.type = 'sawtooth';
      const mouth = ctx.createBiquadFilter();
      mouth.type = 'bandpass';
      mouth.Q.value = 1.1;
      const said = ctx.createGain();
      said.gain.setValueAtTime(0.0001, from);
      // one syllable after another: each a little swell, at its own pitch and with its own vowel, with a gap now and then
      let at = from;
      voice.frequency.setValueAtTime(pitch, from);
      mouth.frequency.setValueAtTime(420, from);
      while (at < from + lasts - 0.12) {
        const long = 0.13 + 0.17 * Math.random();
        const stress = 0.35 + 0.65 * Math.random();
        said.gain.exponentialRampToValueAtTime(stress, at + 0.35 * long);
        said.gain.exponentialRampToValueAtTime(0.03, at + long);
        // (a voice falls over a phrase, and wanders as it goes)
        const through = (at - from) / lasts;
        voice.frequency.linearRampToValueAtTime(
          pitch * (1.08 - 0.2 * through + 0.12 * (Math.random() - 0.5)),
          at + long,
        );
        mouth.frequency.linearRampToValueAtTime(300 + 420 * Math.random(), at + long);
        at += long + (Math.random() < 0.14 ? 0.12 + 0.2 * Math.random() : 0);
      }
      said.gain.exponentialRampToValueAtTime(0.0001, at + 0.08);
      voice.connect(mouth).connect(said).connect(door);
      voice.start(from);
      voice.stop(at + 0.12);
    };
    const t = ctx.currentTime;
    // (a low voice or a high one; and if there are two, they are not alike, and the second waits for the first)
    const first = Math.random() < 0.5 ? 100 + 30 * Math.random() : 175 + 45 * Math.random();
    if (voices === 1) speak(t, seconds, first);
    else {
      const share = 0.4 + 0.2 * Math.random();
      speak(t, seconds * share, first);
      speak(
        t + seconds * share + 0.1,
        seconds * (1 - share),
        first > 150 ? 105 + 25 * Math.random() : 180 + 40 * Math.random(),
      );
    }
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
    void this.loadBlimp();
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

  /** Fetch the blimp's announcements: recordings too, and kept apart from the barge's, so that neither waits on the other. */
  private async loadBlimp(): Promise<void> {
    if (this.blimpAsked || this.blimpAdverts.length || !this.ctx) return;
    this.blimpAsked = true;
    const ctx = this.ctx;
    try {
      this.blimpAdverts = await Promise.all(
        BLIMP.map(async (advert) => {
          const res = await fetch(`${import.meta.env.BASE_URL}adverts/${advert.file}`);
          if (!res.ok) throw new Error(`advert not found (${res.status})`);
          return ctx.decodeAudioData(await res.arrayBuffer());
        }),
      );
    } catch {
      this.blimpAdverts = [];
      this.blimpAsked = false;
    }
  }

  /**
   * One announcement from the advertising blimp, which is never seen: it is somewhere out
   * over the city, and what reaches the room is a voice a long way off, low, slowed, and as
   * much echo as voice, selling passage to the colonies. It comes up out of the rain, says
   * its piece and is gone. Returns which announcement it was (-1 if it could not be played).
   * which: the announcement to make (by default any but the last one made).
   */
  blimp(which = nextBlimpAdvert(this.lastBlimp, Math.random())): number {
    if (!this.ctx || !this.master || !this.enabled) return -1;
    const buffer = this.blimpAdverts[which];
    if (!buffer) return -1;
    this.lastBlimp = which;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.05;
    const muffle = BLIMP[which].muffle;
    const length = buffer.duration / muffle.rate;
    this.onBlimp(which, length);
    // off to one side, and drifting a little as it goes round
    const from = Math.random() < 0.5 ? -1 : 1;
    const pan = ctx.createStereoPanner();
    pan.pan.setValueAtTime(from * 0.55, t);
    pan.pan.linearRampToValueAtTime(from * 0.15, t + length + 3);
    // it swells in, holds for as long as the words last, and dies away with its echoes
    const level = ctx.createGain();
    level.gain.setValueAtTime(0.0001, t);
    level.gain.exponentialRampToValueAtTime(BLIMP_LEVEL, t + 1.4);
    level.gain.setValueAtTime(BLIMP_LEVEL, t + Math.max(1.5, length));
    level.gain.exponentialRampToValueAtTime(0.0001, t + length + 3);
    level.connect(pan).connect(this.master);
    // the streets are a canyon: besides each advert's own echo, a later and fainter one from further down it
    const far = ctx.createDelay(2);
    far.delayTime.value = 0.93;
    const farLevel = ctx.createGain();
    farLevel.gain.value = 0.3;
    level.connect(far).connect(farLevel).connect(pan);
    this.muffled(buffer, muffle, level, t + 0.3);
    return which;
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
    this.bargeUntil = t + seconds;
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

  /** A lighter, across the table: the wheel rasped, and the flame taking. */
  strike(): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const part = (from: number, lasts: number, freq: number, q: number, level: number, type: BiquadFilterType) => {
      const src = this.noise(from + lasts + 0.1, false);
      const band = ctx.createBiquadFilter();
      band.type = type;
      band.frequency.value = freq;
      band.Q.value = q;
      const env = ctx.createGain();
      // (shut until its moment: the noise is running from now, and a gain that has been told nothing lets it all through)
      env.gain.setValueAtTime(0.0001, t);
      env.gain.setValueAtTime(0.0001, t + from);
      env.gain.exponentialRampToValueAtTime(level, t + from + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, t + from + lasts);
      src.connect(band).connect(env).connect(this.master!);
      src.stop(t + from + lasts + 0.05);
    };
    // (the wheel, twice as often as not; then the soft rush of the flame)
    part(0, 0.05, 4200, 1.2, 0.05, 'bandpass');
    if (Math.random() < 0.6) part(0.16, 0.05, 4600, 1.2, 0.055, 'bandpass');
    part(0.2, 0.55, 520, 0.5, 0.022, 'lowpass');
    this.blip(2100, 0.02, 0.02, 'square', 0.02);
  }

  /** A cigarette ground out in the ashtray. */
  stub(): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    for (const from of [0, 0.19, 0.34]) {
      const src = this.noise(from + 0.25, true);
      const low = ctx.createBiquadFilter();
      low.type = 'lowpass';
      low.frequency.value = 1400;
      const env = ctx.createGain();
      // (shut until its moment, as in strike)
      env.gain.setValueAtTime(0.0001, t);
      env.gain.setValueAtTime(0.0001, t + from);
      env.gain.exponentialRampToValueAtTime(0.05, t + from + 0.03);
      env.gain.exponentialRampToValueAtTime(0.0001, t + from + 0.14);
      src.connect(low).connect(env).connect(this.master);
      src.stop(t + from + 0.2);
    }
  }

  /** The relay click as a question lands. */
  /** A burst of noise through a filter, with a sharp start: the makings of a scrape, a rustle or a shot. */
  private burst(
    from: number,
    lasts: number,
    freq: number,
    q: number,
    level: number,
    type: BiquadFilterType = 'bandpass',
    brown = false,
  ): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + from;
    const src = this.noise(lasts + 0.1, brown);
    const band = ctx.createBiquadFilter();
    band.type = type;
    band.frequency.value = freq;
    band.Q.value = q;
    const env = ctx.createGain();
    // (shut until its moment: the noise is running from now, and a gain that has been told nothing lets it all through)
    env.gain.setValueAtTime(0.0001, ctx.currentTime);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(level, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t + lasts);
    src.connect(band).connect(env).connect(this.master);
    src.stop(t + lasts + 0.05);
  }

  /** A chair pushed back across the boards by somebody getting up out of it in a hurry. */
  scrape(): void {
    this.creak();
    this.burst(0.05, 0.38, 310, 3, 0.09);
    this.burst(0.09, 0.3, 1250, 5, 0.022);
    this.blip(58, 0.16, 0.09, 'sine', 0.36); // its legs come down again
  }

  /** Cloth: a hand going inside a coat. It is not loud. */
  rustle(): void {
    this.burst(0, 0.22, 2600, 0.8, 0.012);
    this.burst(0.2, 0.3, 1900, 0.8, 0.009);
  }

  /** A pistol brought out and levelled: the small sounds of it. */
  cock(): void {
    this.burst(0, 0.16, 2400, 0.9, 0.014);
    this.blip(1900, 0.018, 0.03, 'square', 0.22);
    this.blip(1250, 0.03, 0.035, 'square', 0.3);
  }

  /** What a small hard room does to a loud noise: made once, and kept. */
  private roomRing: AudioBuffer | undefined;

  /**
   * A shot, in a small room. Four things, as a shot is: the crack (a few thousandths of a second of every
   * pitch at once, as loud as there is), the body of it (noise that starts bright and goes dull within a
   * tenth of a second), the thump in the chest (a low note falling), and the room, which throws all of it
   * back off its walls for a second and more. It is held under what the sound can carry without breaking
   * up, and what an ear does afterwards is left ringing.
   */
  shot(): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.02;
    // (held together: it is many times louder than anything else here)
    const hold = ctx.createDynamicsCompressor();
    hold.threshold.value = -10;
    hold.knee.value = 6;
    hold.ratio.value = 12;
    hold.attack.value = 0.001;
    hold.release.value = 0.25;
    const out = ctx.createGain();
    out.gain.value = 1.6;
    hold.connect(out).connect(this.master);
    // the room: a second and a bit of noise dying away, duller as it goes, early and uneven at the start
    if (!this.roomRing) {
      const rate = ctx.sampleRate,
        long = Math.floor(1.3 * rate);
      const ring = (this.roomRing = ctx.createBuffer(2, long, rate));
      for (let ch = 0; ch < 2; ch++) {
        const data = ring.getChannelData(ch);
        let dull = 0;
        for (let i = 0; i < long; i++) {
          const at = i / rate;
          const smooth = Math.min(0.9, 0.15 + at * 0.9);
          dull = dull * smooth + (Math.random() * 2 - 1) * (1 - smooth);
          // (the first walls come back as separate slaps, a few hundredths of a second apart)
          const slaps = at < 0.09 ? 1 + 2.5 * Math.max(0, Math.sin(at * 310 + ch * 1.7)) ** 8 : 1;
          data[i] = dull * slaps * Math.exp(-at / 0.28) * 1.8;
        }
      }
    }
    const room = ctx.createConvolver();
    room.buffer = this.roomRing;
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    room.connect(wet).connect(hold);
    const dry = ctx.createGain();
    dry.connect(hold);
    dry.connect(room);
    // the crack
    const crack = this.noise(0.2, false);
    const crackEnv = ctx.createGain();
    crackEnv.gain.setValueAtTime(0.0001, ctx.currentTime);
    crackEnv.gain.setValueAtTime(1.6, t);
    crackEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
    const crackTop = ctx.createBiquadFilter();
    crackTop.type = 'highpass';
    crackTop.frequency.value = 900;
    crack.connect(crackTop).connect(crackEnv).connect(dry);
    crack.stop(t + 0.1);
    // its body: bright, then dull, in a tenth of a second
    const body = this.noise(0.5, false);
    const bodyTone = ctx.createBiquadFilter();
    bodyTone.type = 'lowpass';
    bodyTone.Q.value = 0.8;
    bodyTone.frequency.setValueAtTime(7000, t);
    bodyTone.frequency.exponentialRampToValueAtTime(260, t + 0.14);
    const bodyEnv = ctx.createGain();
    bodyEnv.gain.setValueAtTime(0.0001, ctx.currentTime);
    bodyEnv.gain.setValueAtTime(1.3, t);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    body.connect(bodyTone).connect(bodyEnv).connect(dry);
    body.stop(t + 0.4);
    // the thump
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(140, t);
    thump.frequency.exponentialRampToValueAtTime(38, t + 0.22);
    const thumpEnv = ctx.createGain();
    thumpEnv.gain.setValueAtTime(0.0001, ctx.currentTime);
    thumpEnv.gain.setValueAtTime(1.2, t);
    thumpEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    thump.connect(thumpEnv).connect(hold);
    thump.start(t);
    thump.stop(t + 0.45);
    // (and what an ear does after it)
    this.blip(4100, 3.2, 0.014, 'sine', 0.15);
    this.blip(3650, 2.4, 0.008, 'sine', 0.15);
  }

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
    // the rain: drops as they come, in no order, thicker and thinner as the shower gusts
    const gust = 0.65 + 0.35 * Math.sin(this.ctx.currentTime * 0.44) * Math.sin(this.ctx.currentTime * 0.13 + 1);
    this.nextDrop -= dt;
    for (let fell = 0; this.nextDrop <= 0 && fell < 6; fell++) {
      this.drop(Math.random() < RAIN.onSill);
      this.nextDrop += -Math.log(1 - Math.random()) / (RAIN.aSecond * gust);
    }
    // now and then the machine does something of its own accord; sometimes twice in quick succession
    this.nextWhirr -= dt;
    if (this.nextWhirr <= 0) {
      this.whirr();
      this.nextWhirr = Math.random() < 0.25 ? 0.5 + 0.6 * Math.random() : 7 + 16 * Math.random();
    }
    // every minute or two the blimp is heard, out over the city (but not over the barge's own announcer)
    this.nextBlimp -= dt;
    if (this.nextBlimp <= 0) {
      const heard = this.ctx.currentTime > this.bargeUntil + 4 && this.blimp() >= 0;
      // (if it could not be played just now, it is tried again shortly)
      this.nextBlimp = heard ? blimpWait(Math.random()) : 12;
    }
  }
}
