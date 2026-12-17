import { MOVEMENT_STARTS, movementAt, planBar, type Note } from './score';

// The game's music, played by a small synthesiser built in the browser. It is
// entirely optional and off unless asked for. What it plays is decided in
// score.ts; this is the instrument: a brass pad of detuned sawtooths behind a
// filter that opens slowly, a lead that bends up into each note and finds its
// vibrato late, a bell, a bass, wind, and a hall for all of it to ring in.

export type MusicLevel = 'off' | 'soft' | 'on';
export const MUSIC_LEVELS: MusicLevel[] = ['off', 'soft', 'on'];
const LOUDNESS: Record<MusicLevel, number> = { off: 0, soft: 0.4, on: 0.85 };

const STORAGE_KEY = 'vk-music';
/** How far ahead of the bar line a bar is written out, in seconds. */
const AHEAD = 2;

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

export class Music {
  level: MusicLevel;
  /** The movement being played, for the interface. Empty when silent. */
  playing = '';
  private ctx: AudioContext | undefined;
  private master: GainNode | undefined;
  private dry: GainNode | undefined;
  private hall: GainNode | undefined;
  private echoes: GainNode | undefined;
  private noise: AudioBuffer | undefined;
  private timer = 0;
  private bar = 0;
  private nextBarAt = 0;

  constructor() {
    const saved = (() => {
      try {
        return localStorage.getItem(STORAGE_KEY);
      } catch {
        return null;
      }
    })();
    this.level = MUSIC_LEVELS.includes(saved as MusicLevel) ? (saved as MusicLevel) : 'off';
  }

  /** Call from a user gesture: browsers only allow sound after one. Does nothing while the music is off. */
  start(): void {
    if (this.level === 'off') return;
    if (!this.ctx) this.build();
    const ctx = this.ctx!;
    void ctx.resume();
    this.master!.gain.setTargetAtTime(LOUDNESS[this.level], ctx.currentTime, 1.5);
    if (this.timer) return;
    // begin the suite at a movement chosen by chance, from its first bar
    this.bar = MOVEMENT_STARTS[Math.floor(Math.random() * MOVEMENT_STARTS.length)];
    this.nextBarAt = ctx.currentTime + 0.4;
    this.timer = window.setInterval(() => this.write(), 400);
    this.write();
  }

  setLevel(level: MusicLevel): void {
    this.level = level;
    try {
      localStorage.setItem(STORAGE_KEY, level);
    } catch {
      /* not persisted */
    }
    if (level !== 'off') return this.start();
    // fade out, stop writing new bars, and let what is sounding die away in the hall
    window.clearInterval(this.timer);
    this.timer = 0;
    this.playing = '';
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.8);
    // then put the instrument away altogether: turned on again, it starts clean
    window.setTimeout(() => {
      if (this.level !== 'off' || this.ctx !== ctx) return;
      void ctx.close();
      this.ctx = undefined;
    }, 5000);
  }

  // ---------- the room it plays in ----------
  private build(): void {
    // (Played from a good way ahead: it costs a tenth of a second that nobody will notice in music, and it is
    // the difference between a score that plays through a busy moment on the page and one that breaks up.)
    const ctx = (this.ctx = new AudioContext({ latencyHint: 'playback' }));
    const out = ctx.createDynamicsCompressor();
    out.threshold.value = -20;
    out.ratio.value = 3;
    out.attack.value = 0.05;
    out.release.value = 0.6;
    out.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(out);

    this.dry = ctx.createGain();
    this.dry.gain.value = 0.55;
    this.dry.connect(this.master);

    // The hall: a long, dark reverberation, made rather than sampled. Noise that
    // dies away over several seconds, losing its top as it goes.
    const seconds = 6.5,
      rate = ctx.sampleRate;
    const impulse = ctx.createBuffer(2, Math.floor(seconds * rate), rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let held = 0;
      for (let i = Math.floor(0.03 * rate); i < data.length; i++) {
        const t = i / rate;
        // the smoothing grows with time: the tail is all low
        const smooth = Math.min(0.96, 0.35 + t * 0.14);
        held = held * smooth + (Math.random() * 2 - 1) * (1 - smooth);
        data[i] = held * Math.exp(-t / 1.5) * 2.4;
      }
    }
    const convolver = ctx.createConvolver();
    convolver.buffer = impulse;
    this.hall = ctx.createGain();
    this.hall.gain.value = 0.8;
    this.hall.connect(convolver).connect(this.master);

    // Echoes for the bells: one to each side, each feeding the other.
    this.echoes = ctx.createGain();
    const left = ctx.createDelay(2),
      right = ctx.createDelay(2);
    left.delayTime.value = 0.47;
    right.delayTime.value = 0.71;
    const back = ctx.createGain();
    back.gain.value = 0.42;
    const panL = ctx.createStereoPanner(),
      panR = ctx.createStereoPanner();
    panL.pan.value = -0.7;
    panR.pan.value = 0.7;
    this.echoes.connect(left).connect(panL).connect(this.dry);
    left.connect(right).connect(panR).connect(this.dry);
    right.connect(back).connect(left);
    panL.connect(this.hall);
    panR.connect(this.hall);

    this.noise = ctx.createBuffer(1, rate * 4, rate);
    const n = this.noise.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
  }

  // ---------- writing out the next bar ----------
  private write(): void {
    const ctx = this.ctx;
    if (!ctx || this.level === 'off') return;
    // a tab left in the background may wake late: pick up from now rather than play catch-up
    if (this.nextBarAt < ctx.currentTime - 0.5) this.nextBarAt = ctx.currentTime + 0.2;
    while (this.nextBarAt < ctx.currentTime + AHEAD) {
      const { movement, bar } = movementAt(this.bar);
      this.playing = movement.name;
      for (const note of planBar(movement, bar, Math.random)) this.play(note, this.nextBarAt, movement.brightness);
      this.nextBarAt += movement.barSeconds;
      this.bar++;
    }
  }

  private play(note: Note, barAt: number, brightness: number): void {
    const at = barAt + note.at;
    switch (note.part) {
      case 'pad':
        return this.pad(hz(note.midi), at, note.length, 0.09 * note.level, brightness);
      case 'lead':
        return this.lead(hz(note.midi), at, note.length, 0.08 * note.level, brightness);
      case 'bell':
        return this.bell(hz(note.midi), at, 0.1 * note.level);
      case 'bass':
        return this.bass(hz(note.midi), at, note.length, 0.22 * note.level);
      case 'wind':
        return this.wind(at, note.length, 0.035 * note.level);
      case 'boom':
        return this.boom(at, 0.3 * note.level);
    }
  }

  /** Send a voice to the listener and to the hall. wet: how much of it goes to the hall. */
  private send(from: AudioNode, pan: number, wet: number): void {
    const ctx = this.ctx!;
    const place = ctx.createStereoPanner();
    place.pan.value = pan;
    from.connect(place);
    place.connect(this.dry!);
    const toHall = ctx.createGain();
    toHall.gain.value = wet;
    place.connect(toHall).connect(this.hall!);
  }

  /** A vibrato that is not there at first and grows in: the mark of a held note on these instruments. */
  private vibrato(oscs: OscillatorNode[], at: number, until: number, rate: number, cents: number, after: number): void {
    const ctx = this.ctx!;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = rate;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, at);
    depth.gain.setValueAtTime(0, at + after);
    depth.gain.linearRampToValueAtTime(cents, at + after + 1.6);
    lfo.connect(depth);
    for (const o of oscs) depth.connect(o.detune);
    lfo.start(at);
    lfo.stop(until);
  }

  // ---------- the instruments ----------
  /** The brass pad: three sawtooths a few cents apart, behind a filter that opens as the note swells. */
  private pad(freq: number, at: number, length: number, level: number, brightness: number): void {
    const ctx = this.ctx!;
    const attack = 2.2,
      release = 3.5,
      end = at + length + release * 2;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(180, at);
    filter.frequency.linearRampToValueAtTime(brightness, at + attack * 1.4);
    filter.frequency.setTargetAtTime(brightness * 0.5, at + attack * 1.4, 2.5);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(level, at + attack);
    amp.gain.setTargetAtTime(0, at + length, release / 2.5);
    const third = ctx.createGain();
    third.gain.value = 1 / 3;
    third.connect(filter);
    const oscs = [-9, 0, 8].map((cents) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = freq;
      o.detune.value = cents + (Math.random() - 0.5) * 3;
      o.connect(third);
      o.start(at);
      o.stop(end);
      return o;
    });
    this.vibrato(oscs, at, end, 4.6 + Math.random() * 0.5, 5, 2);
    filter.connect(amp);
    this.send(amp, (Math.random() - 0.5) * 0.9, 0.9);
  }

  /** The lead: brighter and alone, bending up into the note and singing once it has arrived. */
  private lead(freq: number, at: number, length: number, level: number, brightness: number): void {
    const ctx = this.ctx!;
    const release = 2.2,
      end = at + length + release * 2;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 2;
    filter.frequency.setValueAtTime(500, at);
    filter.frequency.linearRampToValueAtTime(brightness * 1.5, at + 0.7);
    filter.frequency.setTargetAtTime(brightness * 0.8, at + 0.7, 1.8);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(level, at + 0.45);
    amp.gain.setTargetAtTime(0, at + length, release / 2.5);
    const voices = [
      ['sawtooth', -5, 0.7],
      ['square', 6, 0.3],
    ] as const;
    const oscs = voices.map(([type, cents, share]) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.detune.value = cents;
      // it starts a little under the note and slides up to it
      o.frequency.setValueAtTime(freq * Math.pow(2, -45 / 1200), at);
      o.frequency.exponentialRampToValueAtTime(freq, at + 0.24);
      const part = ctx.createGain();
      part.gain.value = share;
      o.connect(part).connect(filter);
      o.start(at);
      o.stop(end);
      return o;
    });
    this.vibrato(oscs, at, end, 5.4, 11, 0.9);
    filter.connect(amp);
    this.send(amp, 0.15, 1.2);
  }

  /** A bell: a struck, glassy tone that rings for seconds, with echoes to left and right. */
  private bell(freq: number, at: number, level: number): void {
    const ctx = this.ctx!;
    const ring = 5;
    const carrier = ctx.createOscillator();
    carrier.frequency.value = freq;
    // a second oscillator bends the first at a ratio that is not a whole number: that is what makes it a bell
    const strike = ctx.createOscillator();
    strike.frequency.value = freq * 3.5;
    const bite = ctx.createGain();
    bite.gain.setValueAtTime(freq * 1.4, at);
    bite.gain.exponentialRampToValueAtTime(freq * 0.02, at + 1.1);
    strike.connect(bite).connect(carrier.frequency);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(level, at + 0.006);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + ring);
    carrier.connect(amp);
    for (const o of [carrier, strike]) {
      o.start(at);
      o.stop(at + ring + 0.1);
    }
    this.send(amp, (Math.random() - 0.5) * 0.6, 0.8);
    const toEchoes = ctx.createGain();
    toEchoes.gain.value = 0.5;
    amp.connect(toEchoes).connect(this.echoes!);
  }

  /** The bass: a plain deep tone that is felt more than heard. */
  private bass(freq: number, at: number, length: number, level: number): void {
    const ctx = this.ctx!;
    const end = at + length + 6;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 190;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(level, at + 1.8);
    amp.gain.setTargetAtTime(0, at + length, 1.4);
    for (const [type, share, cents] of [
      ['sine', 1, 0],
      ['triangle', 0.3, 4],
    ] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.detune.value = cents;
      const part = ctx.createGain();
      part.gain.value = share;
      o.connect(part).connect(filter);
      o.start(at);
      o.stop(end);
    }
    filter.connect(amp);
    this.send(amp, 0, 0.25);
  }

  /** Wind: a breath of noise that rises, crosses from one side to the other, and falls away. */
  private wind(at: number, length: number, level: number): void {
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    source.buffer = this.noise!;
    source.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 1.4;
    band.frequency.setValueAtTime(350, at);
    band.frequency.linearRampToValueAtTime(700 + Math.random() * 500, at + length * 0.5);
    band.frequency.linearRampToValueAtTime(420, at + length);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(level, at + length * 0.45);
    amp.gain.linearRampToValueAtTime(0, at + length);
    const place = ctx.createStereoPanner();
    const from = Math.random() < 0.5 ? -0.8 : 0.8;
    place.pan.setValueAtTime(from, at);
    place.pan.linearRampToValueAtTime(-from, at + length);
    source.connect(band).connect(amp).connect(place);
    place.connect(this.dry!);
    place.connect(this.hall!);
    source.start(at);
    source.stop(at + length + 0.1);
  }

  /** Something heavy, a long way off: a low thud with the whole hall behind it. */
  private boom(at: number, level: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(62, at);
    o.frequency.exponentialRampToValueAtTime(36, at + 0.5);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(level, at + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + 3.5);
    o.connect(amp);
    o.start(at);
    o.stop(at + 3.6);
    this.send(amp, 0, 1.4);
  }
}
