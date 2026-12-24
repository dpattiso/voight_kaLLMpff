// The sound of the fires. Every ball of fire a stack throws up near enough to be heard is heard: the thump of
// it going up, the blast of it, and then the roar of it burning for as long as it burns, all of it thrown back
// off the city a moment after. Louder and brighter the nearer it is, and to the side it is on; one far off is a
// dull knock that comes late.
//
// All of it is made here as the page runs, out of noise and one falling note. Nothing is recorded, and nothing
// is fetched.

/** A ball of fire, as it is heard: where it is from the listener, how big it is, and how long it burns. */
export interface Blast {
  /** How far to the listener's right hand it is (the left is less than nothing), and how far ahead: in heights. */
  right: number;
  ahead: number;
  /** How big a fire: about 1 for a tall stack's. */
  size: number;
  /** How long it burns, in seconds. */
  lasts: number;
}

export class Blasts {
  private ctx: BaseAudioContext | undefined;
  private out: GainNode | undefined;
  private air: ConvolverNode | undefined;
  private white: AudioBuffer | undefined;
  private brown: AudioBuffer | undefined;
  private silenced = false;

  /**
   * level: how loud the whole of it is. into: where it is to be played, if that is already made (for hearing
   * it without a loudspeaker: see heardApart). Left out, it is made when the page is first clicked on.
   */
  constructor(
    private readonly level = 0.8,
    into?: BaseAudioContext,
  ) {
    if (into) this.build(into);
  }

  /**
   * A browser lets a page make no sound until it has been clicked on, or a key pressed in it: this is called
   * then, and as often after as may be.
   */
  wake(): void {
    if (!this.ctx) this.build(new AudioContext());
    if (this.ctx instanceof AudioContext && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** Whether anything can be heard yet. */
  get awake(): boolean {
    return this.ctx?.state === 'running';
  }

  get muted(): boolean {
    return this.silenced;
  }
  set muted(on: boolean) {
    this.silenced = on;
    if (this.ctx && this.out) this.out.gain.setTargetAtTime(on ? 0 : this.level, this.ctx.currentTime, 0.05);
  }

  private build(ctx: BaseAudioContext): void {
    this.ctx = ctx;
    const rate = ctx.sampleRate;
    // (everything goes out through one gate that holds the loudest of it down, so that two fires at once do not tear)
    const hold = ctx.createDynamicsCompressor();
    hold.threshold.value = -16;
    hold.knee.value = 14;
    hold.ratio.value = 5;
    hold.attack.value = 0.004;
    hold.release.value = 0.4;
    this.out = ctx.createGain();
    this.out.gain.value = this.silenced ? 0 : this.level;
    this.out.connect(hold).connect(ctx.destination);

    // Noise: white, and brown (white, added up, and let leak away so that it does not wander off).
    const white = (this.white = ctx.createBuffer(1, Math.floor(rate * 2.5), rate));
    const brown = (this.brown = ctx.createBuffer(1, Math.floor(rate * 7), rate));
    const w = white.getChannelData(0);
    for (let i = 0; i < w.length; i++) w[i] = Math.random() * 2 - 1;
    const b = brown.getChannelData(0);
    let sum = 0;
    for (let i = 0; i < b.length; i++) {
      sum = (sum + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      b[i] = sum * 3.5;
    }
    // (so that the brown noise can be gone round and round without a click where its end meets its beginning)
    for (let i = 0, lap = Math.floor(rate * 0.25); i < lap; i++) {
      const t = i / lap;
      b[b.length - lap + i] = (b[b.length - lap + i] ?? 0) * (1 - t) + (b[i] ?? 0) * t;
    }

    // The open air over a city: what comes back off it for three seconds and more, duller the later it comes.
    const long = Math.floor(rate * 3.4);
    const ring = ctx.createBuffer(2, long, rate);
    for (let side = 0; side < 2; side++) {
      const data = ring.getChannelData(side);
      let dull = 0;
      for (let i = 0; i < long; i++) {
        const t = i / long;
        // (nothing comes back at once: the nearest wall is some way off)
        const begun = Math.min(i / (rate * 0.06), 1);
        const keeps = 0.5 * Math.pow(1 - t, 1.5) + 0.02;
        dull += (Math.random() * 2 - 1 - dull) * keeps;
        data[i] = dull * begun * Math.exp(-3.6 * t) * 1.6;
      }
    }
    this.air = ctx.createConvolver();
    this.air.buffer = ring;
    this.air.connect(this.out);
  }

  /** A ball of fire goes up: it is heard, if it is near enough and there is anything to hear it with. */
  thrown(blast: Blast): void {
    const ctx = this.ctx;
    if (!ctx || !this.out || !this.air || !this.white || !this.brown) return;
    if (ctx.state !== 'running' && ctx instanceof AudioContext) return;
    const far = Math.hypot(blast.right, blast.ahead);
    const loud = blast.size / (1 + Math.pow(far / 3.5, 1.6));
    if (loud < 0.012) return;
    /** How much of its top end gets here: all of it from close by, little of it from far off. */
    const near = 1 / (1 + far / 6);
    const own = Math.random();
    // (sound takes its time: but not all the time it would, or a far fire is heard long after it is seen)
    const at = ctx.currentTime + 0.02 + Math.min(far / 14, 1.4);
    const lasts = Math.max(blast.lasts, 1.5);
    const ends = at + lasts + 0.6;

    const side = ctx.createStereoPanner();
    side.pan.value = Math.max(-1, Math.min(1, (0.85 * blast.right) / Math.max(far, 0.6)));
    const straight = ctx.createGain();
    straight.gain.value = loud;
    const thrownBack = ctx.createGain();
    thrownBack.gain.value = loud * (0.22 + 0.5 * (1 - near));
    side.connect(straight).connect(this.out);
    side.connect(thrownBack).connect(this.air);

    // The thump: one very low note, falling as it dies, and slow to die. (With the same an octave over it, much
    // fainter: a small loudspeaker cannot say the low one at all, and would otherwise say nothing.)
    for (const over of [1, 2]) {
      const note = ctx.createOscillator();
      note.type = 'sine';
      note.frequency.setValueAtTime(58 * over * (0.88 + 0.24 * own), at);
      note.frequency.exponentialRampToValueAtTime(21 * over, at + 0.9);
      const swell = ctx.createGain();
      swell.gain.setValueAtTime(0.0001, at);
      swell.gain.exponentialRampToValueAtTime((over === 1 ? 1.15 : 0.28) * (0.5 + 0.5 * near), at + 0.02);
      swell.gain.exponentialRampToValueAtTime(0.0001, at + (over === 1 ? 2.4 : 1.5));
      note.connect(swell).connect(side);
      note.start(at);
      note.stop(at + 2.5);
    }

    // The blast: a burst of noise, bright for an instant and then closing down to a rumble.
    {
      const burst = ctx.createBufferSource();
      burst.buffer = this.white;
      const closing = ctx.createBiquadFilter();
      closing.type = 'lowpass';
      closing.Q.value = 0.7;
      closing.frequency.setValueAtTime(240 + 1300 * near, at);
      closing.frequency.exponentialRampToValueAtTime(60, at + 1.6);
      const swell = ctx.createGain();
      swell.gain.setValueAtTime(0.0001, at);
      swell.gain.exponentialRampToValueAtTime(1.9, at + 0.02);
      swell.gain.exponentialRampToValueAtTime(0.0001, at + 2.4);
      burst.connect(closing).connect(swell).connect(side);
      burst.start(at, Math.random() * 0.4);
      burst.stop(at + 2.5);
    }

    // The roar: the fire burning as it goes up, for as long as it burns. Low, and never steady: it flutters.
    {
      const burning = ctx.createBufferSource();
      burning.buffer = this.brown;
      burning.loop = true;
      const low = ctx.createBiquadFilter();
      low.type = 'lowpass';
      low.frequency.value = 300 * (0.55 + 0.75 * near);
      const floor = ctx.createBiquadFilter();
      floor.type = 'highpass';
      floor.frequency.value = 24;
      const swell = ctx.createGain();
      swell.gain.setValueAtTime(0.0001, at);
      swell.gain.linearRampToValueAtTime(1.3, at + 0.35);
      swell.gain.linearRampToValueAtTime(0.75, at + 0.5 * lasts);
      swell.gain.linearRampToValueAtTime(0.0001, at + 0.95 * lasts);
      const flutter = ctx.createOscillator();
      flutter.type = 'triangle';
      flutter.frequency.setValueAtTime(5 + 4 * own, at);
      flutter.frequency.linearRampToValueAtTime(2.5 + 2 * own, at + lasts);
      const depth = ctx.createGain();
      depth.gain.setValueAtTime(0.16, at);
      depth.gain.linearRampToValueAtTime(0.0001, at + 0.9 * lasts);
      flutter.connect(depth).connect(swell.gain);
      burning.connect(low).connect(floor).connect(swell).connect(side);
      burning.start(at, Math.random() * 5);
      burning.stop(ends);
      flutter.start(at);
      flutter.stop(ends);
      // (when the last of it is over, what it was heard through is let go)
      burning.onended = () => {
        side.disconnect();
        straight.disconnect();
        thrownBack.disconnect();
      };
    }
  }
}

/**
 * The same fires, heard apart from any loudspeaker: played into a length of sound that is handed back, for
 * looking at what was made. Each fire goes up at the time given with it (seconds from the beginning).
 */
export async function heardApart(fires: readonly (Blast & { at: number })[], seconds: number): Promise<AudioBuffer> {
  const rate = 44100;
  const ctx = new OfflineAudioContext(2, Math.floor(rate * seconds), rate);
  const blasts = new Blasts(0.8, ctx);
  // (An offline context's clock stands at nothing until it is played: so each is put in at its own time. It
  // can be stopped only at the edges of the blocks it works in, and only once at any one of them: fires that
  // go up within one block of each other are put in together.)
  const BLOCK = 128;
  const together = new Map<number, (Blast & { at: number })[]>();
  for (const fire of fires) {
    const block = Math.max(Math.ceil((Math.max(fire.at, 0) * rate) / BLOCK), 1);
    together.set(block, [...(together.get(block) ?? []), fire]);
  }
  for (const [block, those] of together) {
    if (block * BLOCK >= ctx.length) continue;
    void ctx.suspend((block * BLOCK) / rate).then(() => {
      for (const fire of those) blasts.thrown(fire);
      void ctx.resume();
    });
  }
  return ctx.startRendering();
}
