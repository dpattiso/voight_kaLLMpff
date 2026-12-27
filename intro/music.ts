// The music of the opening. It is our own: slow, and all of it made of the sounds an old synthesiser makes:
// a brass voice that swells and opens as it is held, strings under it, a deep note under those, and bells a
// long way off, in a very large room. It keeps to the dark until the picture looks back; then it climbs, and
// comes out into the light as the craft comes into sight.
//
// All of it is made here as the page runs, out of saw waves, sine waves and noise. Nothing is recorded, and
// nothing is fetched.

/** The moments of the opening that the music is written to, in seconds from its beginning. */
export interface Cues {
  /** The craft goes by, and the picture is cut to the eye. */
  passes: number;
  /** The picture looks back. */
  behind: number;
  /** The craft comes into sight in the picture of what is behind: where the music comes out into the light. */
  craft: number;
  /** The eye again, for the last time. */
  eye: number;
  /** The name comes up. */
  title: number;
  /** The end of it all. */
  ends: number;
}

const hz = (note: number) => 440 * Math.pow(2, (note - 69) / 12);

/**
 * Plays the whole of it into `into`, from the context's own beginning (which is why it is for a context that is
 * played apart from any loudspeaker: see scoreApart).
 */
export function playScore(ctx: BaseAudioContext, into: AudioNode, cues: Cues, level = 0.62): void {
  const rate = ctx.sampleRate;
  const out = ctx.createGain();
  out.gain.value = level;
  const hold = ctx.createDynamicsCompressor();
  hold.threshold.value = -9;
  hold.knee.value = 10;
  hold.ratio.value = 2.5;
  hold.attack.value = 0.02;
  hold.release.value = 0.5;
  out.connect(hold).connect(into);

  // The room: a very large one, that goes on ringing for six seconds, duller the longer it rings.
  const hall = ctx.createConvolver();
  {
    const long = Math.floor(rate * 6.5);
    const ring = ctx.createBuffer(2, long, rate);
    for (let side = 0; side < 2; side++) {
      const data = ring.getChannelData(side);
      let dull = 0;
      for (let i = 0; i < long; i++) {
        const t = i / long;
        const keeps = 0.55 * Math.pow(1 - t, 2) + 0.03;
        dull += (Math.random() * 2 - 1 - dull) * keeps;
        data[i] = dull * Math.min(i / (rate * 0.02), 1) * Math.exp(-5.4 * t) * 1.5;
      }
    }
    hall.buffer = ring;
  }
  const toHall = ctx.createGain();
  const before = ctx.createDelay(0.2);
  before.delayTime.value = 0.04;
  const fromHall = ctx.createGain();
  fromHall.gain.value = 0.8;
  toHall.connect(before).connect(hall).connect(fromHall).connect(out);

  // An echo, for the bells: from one side to the other and back, fainter each time.
  const toEcho = ctx.createGain();
  {
    const left = ctx.createDelay(2),
      right = ctx.createDelay(2);
    left.delayTime.value = 0.47;
    right.delayTime.value = 0.705;
    const again = ctx.createGain(),
      back = ctx.createGain();
    again.gain.value = 0.4;
    back.gain.value = 0.34;
    const onLeft = ctx.createStereoPanner(),
      onRight = ctx.createStereoPanner();
    onLeft.pan.value = -0.65;
    onRight.pan.value = 0.65;
    toEcho.connect(left);
    left.connect(onLeft).connect(out);
    left.connect(again).connect(right);
    right.connect(onRight).connect(out);
    right.connect(back).connect(left);
    const echoToHall = ctx.createGain();
    echoToHall.gain.value = 0.5;
    onLeft.connect(echoToHall);
    onRight.connect(echoToHall);
    echoToHall.connect(toHall);
  }

  const noise = ctx.createBuffer(1, Math.floor(rate * 3), rate);
  {
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  /** Sends a sound out: so much of it straight, and so much into the room. */
  const sent = (from: AudioNode, straight: number, room: number) => {
    const dry = ctx.createGain(),
      wet = ctx.createGain();
    dry.gain.value = straight;
    wet.gain.value = room;
    from.connect(dry).connect(out);
    from.connect(wet).connect(toHall);
  };

  /**
   * Strings, or a soft brass: several notes held together, each of three saw waves a little out of tune with
   * each other and spread from side to side, opening slowly as they come in and closing as they go.
   */
  const chord = (
    at: number,
    lasts: number,
    notes: readonly number[],
    how: { loud: number; bright: number; comesIn: number; goes: number; room?: number; swellsTo?: number },
  ) => {
    const closes = ctx.createBiquadFilter();
    closes.type = 'lowpass';
    closes.Q.value = 0.8;
    closes.frequency.setValueAtTime(260, at);
    closes.frequency.exponentialRampToValueAtTime(how.bright, at + how.comesIn * 1.3);
    if (how.swellsTo) closes.frequency.exponentialRampToValueAtTime(how.swellsTo, at + lasts);
    closes.frequency.setTargetAtTime(240, at + lasts, how.goes / 2.5);
    const swell = ctx.createGain();
    swell.gain.setValueAtTime(0, at);
    swell.gain.linearRampToValueAtTime(how.loud, at + how.comesIn);
    if (how.swellsTo) swell.gain.linearRampToValueAtTime(how.loud * 1.5, at + lasts);
    swell.gain.setTargetAtTime(0, at + lasts, how.goes / 3);
    const ends = at + lasts + how.goes * 2;
    notes.forEach((note, n) => {
      [-9, 1, 8].forEach((cents, k) => {
        const saw = ctx.createOscillator();
        saw.type = 'sawtooth';
        saw.frequency.value = hz(note);
        saw.detune.value = cents + 2 * Math.sin(n * 3.1 + k);
        const side = ctx.createStereoPanner();
        side.pan.value = (k - 1) * 0.7 + (n % 2 ? 0.15 : -0.15);
        const part = ctx.createGain();
        part.gain.value = 0.8 / Math.sqrt(notes.length);
        saw.connect(part).connect(side).connect(closes);
        saw.start(at);
        saw.stop(ends);
      });
    });
    closes.connect(swell);
    sent(swell, 0.75, how.room ?? 0.45);
  };

  /**
   * The brass voice: one line, each note sliding into the next, opening as it is held, and with a slow shake
   * that comes on only once the note has stood a while.
   */
  const line = (
    notes: readonly (readonly [at: number, note: number])[],
    ends: number,
    how: { loud: number; bright: number; slides?: number; room?: number; grows?: number },
  ) => {
    const first = notes[0];
    if (!first) return;
    const begins = first[0];
    const stops = ends + 4;
    const opens = ctx.createBiquadFilter();
    opens.type = 'lowpass';
    opens.Q.value = 2.6;
    const swell = ctx.createGain();
    swell.gain.setValueAtTime(0, begins);
    const shake = ctx.createOscillator();
    shake.frequency.value = 5.3;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, begins);
    shake.connect(depth);
    shake.start(begins);
    shake.stop(stops);
    const voices = [
      { cents: -6, octave: 0, loud: 0.5, side: -0.25 },
      { cents: 6, octave: 0, loud: 0.5, side: 0.25 },
      { cents: 0, octave: -1, loud: 0.3, side: 0 },
    ].map((voice) => {
      const saw = ctx.createOscillator();
      saw.type = 'sawtooth';
      saw.detune.value = voice.cents;
      depth.connect(saw.detune);
      const side = ctx.createStereoPanner();
      side.pan.value = voice.side;
      const part = ctx.createGain();
      part.gain.value = voice.loud;
      saw.connect(part).connect(side).connect(opens);
      saw.start(begins);
      saw.stop(stops);
      return { saw, octave: voice.octave };
    });
    const slides = how.slides ?? 0.16;
    notes.forEach(([at, note], n) => {
      const grown = 1 + (how.grows ?? 0) * (n / Math.max(notes.length - 1, 1));
      for (const { saw, octave } of voices) {
        const to = hz(note + 12 * octave);
        if (n === 0) saw.frequency.setValueAtTime(to, at);
        else {
          const from = hz((notes[n - 1]?.[1] ?? note) + 12 * octave);
          saw.frequency.setValueAtTime(from, at);
          saw.frequency.exponentialRampToValueAtTime(to, at + slides);
        }
      }
      // (each note opens as it is struck, and settles; and is a little louder for being struck)
      opens.frequency.cancelScheduledValues(at);
      opens.frequency.setValueAtTime(n === 0 ? 240 : how.bright * 0.45 * grown, at);
      opens.frequency.exponentialRampToValueAtTime(how.bright * grown, at + 0.55);
      opens.frequency.setTargetAtTime(how.bright * 0.5 * grown, at + 0.55, 1.1);
      swell.gain.setTargetAtTime(how.loud * grown, at, n === 0 ? 0.12 : 0.05);
      depth.gain.cancelScheduledValues(at);
      depth.gain.setValueAtTime(0, at);
      depth.gain.setValueAtTime(0, at + 0.6);
      depth.gain.linearRampToValueAtTime(11, at + 1.5);
    });
    swell.gain.setTargetAtTime(0, ends, 0.45);
    opens.frequency.setTargetAtTime(220, ends, 0.6);
    opens.connect(swell);
    sent(swell, 1.7, (how.room ?? 0.55) * 2.2);
  };

  /** The deep note under everything. */
  const deep = (at: number, lasts: number, note: number, loud: number, comesIn = 1.2) => {
    const swell = ctx.createGain();
    swell.gain.setValueAtTime(0, at);
    swell.gain.linearRampToValueAtTime(loud, at + comesIn);
    swell.gain.setTargetAtTime(0, at + lasts, 0.8);
    const dull = ctx.createBiquadFilter();
    dull.type = 'lowpass';
    dull.frequency.value = 260;
    for (const [octave, kind, part] of [
      [0, 'sine', 0.2],
      [1, 'triangle', 0.2],
      [1, 'sawtooth', 0.12],
    ] as const) {
      const wave = ctx.createOscillator();
      wave.type = kind;
      wave.frequency.value = hz(note + 12 * octave);
      const one = ctx.createGain();
      one.gain.value = part;
      wave.connect(one).connect(dull);
      wave.start(at);
      wave.stop(at + lasts + 5);
    }
    dull.connect(swell);
    sent(swell, 1, 0.12);
  };

  /** A bell, a long way off: struck once, and left to ring and to come back from the walls. */
  const bell = (at: number, note: number, loud: number, side: number) => {
    const where = ctx.createStereoPanner();
    where.pan.value = side;
    for (const [times, part, rings] of [
      [1, 1, 3.6],
      [2.0, 0.42, 2.4],
      [3.01, 0.22, 1.5],
      [4.2, 0.12, 1.0],
      [5.43, 0.07, 0.7],
    ] as const) {
      const tone = ctx.createOscillator();
      tone.frequency.value = hz(note) * times;
      const dies = ctx.createGain();
      dies.gain.setValueAtTime(0, at);
      dies.gain.linearRampToValueAtTime(loud * part, at + 0.006);
      dies.gain.exponentialRampToValueAtTime(0.0001, at + rings);
      tone.connect(dies).connect(where);
      tone.start(at);
      tone.stop(at + rings + 0.1);
    }
    const straight = ctx.createGain();
    straight.gain.value = 0.55;
    where.connect(straight).connect(out);
    const echoes = ctx.createGain();
    echoes.gain.value = 0.5;
    where.connect(echoes).connect(toEcho);
    const room = ctx.createGain();
    room.gain.value = 0.6;
    where.connect(room).connect(toHall);
  };

  /** Air, rising: a rush of noise that climbs and grows until `to`, and is gone a moment after. */
  const rises = (from: number, to: number, loud: number, top = 6500) => {
    const air = ctx.createBufferSource();
    air.buffer = noise;
    air.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 0.9;
    band.frequency.setValueAtTime(260, from);
    band.frequency.exponentialRampToValueAtTime(top, to);
    const swell = ctx.createGain();
    swell.gain.setValueAtTime(0.0001, from);
    swell.gain.exponentialRampToValueAtTime(loud, to);
    swell.gain.setTargetAtTime(0, to, 0.12);
    air.connect(band).connect(swell);
    sent(swell, 0.6, 0.6);
    air.start(from);
    air.stop(to + 2);
  };

  /** A great cymbal, struck: bright noise that takes four seconds to die. */
  const crash = (at: number, loud: number) => {
    for (const side of [-0.5, 0.5]) {
      const metal = ctx.createBufferSource();
      metal.buffer = noise;
      metal.loop = true;
      const thin = ctx.createBiquadFilter();
      thin.type = 'highpass';
      thin.frequency.value = 3200;
      const dies = ctx.createGain();
      dies.gain.setValueAtTime(0, at);
      dies.gain.linearRampToValueAtTime(loud, at + 0.008);
      dies.gain.exponentialRampToValueAtTime(loud * 0.25, at + 0.7);
      dies.gain.exponentialRampToValueAtTime(0.0001, at + 4.5);
      const where = ctx.createStereoPanner();
      where.pan.value = side;
      metal.connect(thin).connect(dies).connect(where);
      sent(where, 0.5, 0.5);
      metal.start(at, side > 0 ? 1.3 : 0.2);
      metal.stop(at + 4.6);
    }
  };

  /** A great drum, struck: one low note falling as it dies. */
  const drum = (at: number, loud: number, note = 33) => {
    const skin = ctx.createOscillator();
    skin.frequency.setValueAtTime(hz(note) * 1.7, at);
    skin.frequency.exponentialRampToValueAtTime(hz(note), at + 0.22);
    const dies = ctx.createGain();
    dies.gain.setValueAtTime(0, at);
    dies.gain.linearRampToValueAtTime(loud, at + 0.006);
    dies.gain.exponentialRampToValueAtTime(0.0001, at + 2.2);
    skin.connect(dies);
    sent(dies, 1, 0.35);
    skin.start(at);
    skin.stop(at + 2.3);
    const stick = ctx.createBufferSource();
    stick.buffer = noise;
    const dull = ctx.createBiquadFilter();
    dull.type = 'lowpass';
    dull.frequency.value = 420;
    const tap = ctx.createGain();
    tap.gain.setValueAtTime(loud * 0.5, at);
    tap.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
    stick.connect(dull).connect(tap);
    sent(tap, 1, 0.3);
    stick.start(at);
    stick.stop(at + 0.2);
  };

  // ---------------------------------------------------------------------------------------------------------
  // The piece. In A, and minor, until the craft comes into sight; then major.
  const { passes, behind, craft, eye, title, ends } = cues;
  // (How loud the whole of it is, from part to part: held down until the climb, so that there is somewhere to
  // climb to; all of it when the craft comes into sight; and less again for the eye and the name.)
  out.gain.setValueAtTime(0.78 * level, 0);
  out.gain.setValueAtTime(0.78 * level, passes);
  out.gain.linearRampToValueAtTime(0.62 * level, passes + 0.3);
  out.gain.setValueAtTime(0.62 * level, behind);
  out.gain.linearRampToValueAtTime(0.72 * level, behind + 0.4);
  out.gain.linearRampToValueAtTime(level, craft);
  out.gain.setValueAtTime(level, eye - 1.5);
  out.gain.linearRampToValueAtTime(0.76 * level, eye + 0.4);
  out.gain.setValueAtTime(0.76 * level, title);
  out.gain.linearRampToValueAtTime(0.9 * level, title + 0.3);
  /** A moment of the first shot, written as it would be if the craft went by at twenty and a half seconds. */
  const first = (t: number) => (t * passes) / 20.5;
  /** A moment of the climb, from the picture looking back (0) to the craft coming into sight (1). */
  const climbs = (u: number) => behind + u * (craft - behind);
  /** A moment after the craft has come into sight, written as if the eye came nine seconds and a half after. */
  const after = (t: number) => craft + (t * (eye - craft)) / 9.6;

  // Over the city, in the dark. A deep note, strings coming in over it, and the brass voice saying its first
  // few notes, twice, the second time higher. Bells, far off.
  deep(0.2, first(10.6), 33, 0.34, 3.5);
  deep(first(10.8), first(5), 29, 0.34);
  deep(first(15.8), passes - first(15.8) - 0.3, 31, 0.36);
  chord(first(2.5), first(8.3), [57, 60, 64, 71], { loud: 0.2, bright: 1300, comesIn: 4, goes: 2.5 });
  chord(first(10.8), first(5), [53, 57, 60, 64], { loud: 0.22, bright: 1500, comesIn: 1.6, goes: 2.2 });
  chord(first(15.8), passes - first(15.8), [55, 59, 62, 69], {
    loud: 0.22,
    bright: 1500,
    comesIn: 1.4,
    goes: 0.9,
    swellsTo: 2600,
  });
  line(
    [
      [first(6.6), 64],
      [first(8.4), 67],
      [first(9.6), 69],
    ],
    first(12.4),
    { loud: 0.2, bright: 1700 },
  );
  line(
    [
      [first(13.4), 72],
      [first(15.2), 71],
      [first(16.6), 67],
      [first(18.4), 69],
    ],
    passes - 0.1,
    { loud: 0.22, bright: 2000, grows: 0.25 },
  );
  bell(first(4.6), 88, 0.1, 0.5);
  bell(first(9.2), 83, 0.09, -0.5);
  bell(first(12.6), 81, 0.09, 0.3);
  bell(first(17.4), 86, 0.1, -0.4);
  // (the craft goes by: the air goes with it)
  rises(passes - 2.6, passes, 0.16, 5200);

  // The eye. Almost nothing: one open fifth, held very quietly, and two bells.
  chord(passes, behind - passes, [45, 52, 57, 76], { loud: 0.11, bright: 900, comesIn: 0.5, goes: 1.2, room: 0.7 });
  deep(passes, behind - passes - 0.2, 33, 0.2, 0.4);
  bell(passes + 0.15, 81, 0.12, -0.2);
  bell(passes + 0.52 * (behind - passes), 88, 0.1, 0.4);

  // Looking back. It climbs: four chords, each a step higher than the last and each louder and more open,
  // the brass voice climbing over them, the air rising under them, and a drum.
  const steps = [
    { chord: [50, 53, 57, 62], deep: 26, voice: 69 },
    { chord: [53, 57, 60, 65], deep: 29, voice: 72 },
    { chord: [55, 59, 62, 67], deep: 31, voice: 74 },
    { chord: [52, 56, 59, 62, 64], deep: 28, voice: 76 },
  ];
  steps.forEach((step, n) => {
    const at = climbs(n / 4),
      lasts = (craft - behind) / 4;
    chord(at, lasts, step.chord, {
      loud: 0.2 + 0.07 * n,
      bright: 1400 + 550 * n,
      comesIn: 0.5,
      goes: 0.8,
      swellsTo: 1900 + 800 * n,
    });
    deep(at, lasts - 0.1, step.deep, 0.34 + 0.05 * n, 0.3);
  });
  line(
    steps.map((step, n) => [climbs(n / 4), step.voice] as const),
    craft - 0.05,
    { loud: 0.22, bright: 1900, grows: 0.7, slides: 0.22 },
  );
  rises(climbs(0.45), craft, 0.3);
  drum(climbs(0.75), 0.3, 28);
  drum(climbs(0.875), 0.36, 28);
  drum(climbs(0.9375), 0.42, 28);

  // The craft comes into sight, and the music comes out into the light: the same note it began on, but major,
  // everything at once, and held. Then it comes slowly down again.
  drum(craft, 0.5, 33);
  crash(craft, 0.3);
  deep(craft, after(4) - craft, 33, 0.5, 0.05);
  chord(craft, after(4) - craft, [45, 52, 57, 61, 64, 69, 73], {
    loud: 0.42,
    bright: 4200,
    comesIn: 0.12,
    goes: 2.2,
    room: 0.6,
  });
  bell(craft + 0.02, 93, 0.14, 0.3);
  bell(craft + 0.3, 88, 0.1, -0.3);
  deep(after(4), after(6) - after(4), 30, 0.4, 0.3);
  chord(after(4), after(6) - after(4), [54, 57, 61, 66], { loud: 0.3, bright: 2600, comesIn: 0.6, goes: 1.8 });
  deep(after(6), after(8) - after(6), 26, 0.4, 0.3);
  chord(after(6), after(8) - after(6), [50, 54, 57, 62, 66], { loud: 0.28, bright: 2300, comesIn: 0.6, goes: 1.8 });
  deep(after(8), eye - after(8) - 0.1, 28, 0.36, 0.3);
  chord(after(8), eye - after(8), [52, 57, 59, 64], { loud: 0.24, bright: 1900, comesIn: 0.6, goes: 1.4 });
  line(
    [
      [craft, 81],
      [after(3), 80],
      [after(4), 78],
      [after(6), 76],
      [after(8), 74],
      [after(8.9), 76],
    ],
    eye - 0.1,
    { loud: 0.4, bright: 4200, slides: 0.2, room: 0.6 },
  );

  // The eye again, and the fire in it. The dark it began in: the first notes once more, lower, and going away.
  const last = title - eye;
  deep(eye, last - 0.5, 33, 0.3, 0.4);
  chord(eye, last, [45, 57, 60, 64, 71], { loud: 0.17, bright: 1200, comesIn: 1.2, goes: 2.6, room: 0.6 });
  line(
    [
      [eye + 0.14 * last, 52],
      [eye + 0.28 * last, 55],
      [eye + 0.38 * last, 57],
      [eye + 0.6 * last, 59],
      [eye + 0.72 * last, 57],
    ],
    eye + 0.9 * last,
    { loud: 0.17, bright: 1300, slides: 0.2, room: 0.65 },
  );
  bell(eye + 0.2, 81, 0.1, 0.4);
  bell(eye + 0.5 * last, 88, 0.08, -0.4);
  bell(eye + 0.8 * last, 83, 0.07, 0.2);

  // The name. One deep note, and three bells together, left to ring.
  deep(title + 0.2, Math.max(ends - title - 2.2, 1), 33, 0.42, 0.25);
  chord(title + 0.2, Math.max(ends - title - 2.4, 1), [45, 52, 57], {
    loud: 0.14,
    bright: 800,
    comesIn: 0.6,
    goes: 1.6,
  });
  bell(title + 0.25, 81, 0.13, -0.3);
  bell(title + 0.27, 88, 0.1, 0.3);
  bell(title + 0.3, 95, 0.06, 0);
}

/** The music, heard apart from any loudspeaker: played into a length of sound that is handed back. */
export async function scoreApart(cues: Cues, seconds: number, level?: number): Promise<AudioBuffer> {
  const rate = 44100;
  const ctx = new OfflineAudioContext(2, Math.floor(rate * seconds), rate);
  playScore(ctx, ctx.destination, cues, level);
  return ctx.startRendering();
}
