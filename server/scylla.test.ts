import { afterEach, describe, expect, it } from 'vitest';
import { EXAMINER_VOICE, SCYLLA_CLEAR, SCYLLA_SOUNDS, SCYLLA_VOICES } from '../src/voice/types';
import { CHARACTERS } from './characters';
import { ScyllaFrames, wantedEngine, type ScyllaSays } from './scylla';
import { scyllaDirection } from './tts';

/** The helper's reply to one line: its header, then the sound. */
const frame = (header: object, body = Buffer.alloc(0)) =>
  Buffer.concat([Buffer.from(`${JSON.stringify(header)}\n`), body]);

describe("what the Scylla's Band helper sends back", () => {
  const sound = Buffer.from(Array.from({ length: 300 }, (_, i) => (i * 7) % 256));
  // (sound is any bytes at all, line ends and braces among them)
  sound[10] = 0x0a;
  sound[11] = 0x7b;
  const stream = Buffer.concat([
    frame({ type: 'ready', voices: ['kincade', 'felix'] }),
    frame({ type: 'spoken', id: 1, bytes: sound.length, seconds: 2.5, synthMs: 250 }, sound),
    frame({ type: 'error', id: 2, message: 'no such voice' }),
    frame({ type: 'spoken', id: 3, bytes: sound.length, seconds: 1, synthMs: 90 }, sound),
  ]);

  it.each([1, 7, 64, 100_000])('is read whole, however it arrives (pieces of %i)', (size) => {
    const got: ScyllaSays[] = [];
    const frames = new ScyllaFrames((m) => got.push(m));
    for (let at = 0; at < stream.length; at += size) frames.push(stream.subarray(at, at + size));
    expect(got.map((m) => m.type)).toEqual(['ready', 'spoken', 'error', 'spoken']);
    expect(got[0].voices).toEqual(['kincade', 'felix']);
    expect(got[1].id).toBe(1);
    expect(got[1].wav?.equals(sound)).toBe(true);
    expect(got[1].seconds).toBe(2.5);
    expect(got[2].message).toBe('no such voice');
    expect(got[2].wav).toBeUndefined();
    expect(got[3].wav?.equals(sound)).toBe(true);
  });

  it('passes over a line that is not its own', () => {
    const got: ScyllaSays[] = [];
    const frames = new ScyllaFrames((m) => got.push(m));
    frames.push(Buffer.concat([Buffer.from('INFO: created a delegate\n\n'), frame({ type: 'ready', voices: [] })]));
    expect(got).toHaveLength(1);
    expect(got[0].type).toBe('ready');
  });
});

describe('which voice the server loads', () => {
  const was = process.env.VK_VOICE_ENGINE;
  afterEach(() => {
    if (was === undefined) delete process.env.VK_VOICE_ENGINE;
    else process.env.VK_VOICE_ENGINE = was;
  });

  it('is the one asked for', () => {
    process.env.VK_VOICE_ENGINE = 'kokoro';
    expect(wantedEngine()).toBe('kokoro');
    process.env.VK_VOICE_ENGINE = 'Scylla';
    expect(wantedEngine()).toBe('scylla');
  });
});

describe("direction for Scylla's Band", () => {
  it('is kept within what the model takes, in tenths, and is nothing when it is not a number', () => {
    expect(scyllaDirection({ pitch: 0.84, intensity: 1.26 })).toEqual({ pitch: 0.8, intensity: 1.3 });
    expect(scyllaDirection({ pitch: -9, intensity: 9 })).toEqual({ pitch: -2, intensity: 2 });
    expect(scyllaDirection({ pitch: 'high', intensity: NaN })).toEqual({ pitch: 0, intensity: 0 });
    expect(scyllaDirection({})).toEqual({ pitch: 0, intensity: 0 });
    // (and an accent is passed on only if it is one there is)
    expect(scyllaDirection({ sound: 'en_gb' })).toEqual({ pitch: 0, intensity: 0, sound: 'en_gb' });
    expect(scyllaDirection({ sound: 'klingon' })).toEqual({ pitch: 0, intensity: 0 });
    expect(scyllaDirection({ sound: 3 })).toEqual({ pitch: 0, intensity: 0 });
  });
});

describe("the cast, in Scylla's Band's voices", () => {
  it('gives everyone a voice of their own sex, directed within what the model takes', () => {
    for (const c of [...CHARACTERS, { name: 'the examiner', voice: EXAMINER_VOICE }]) {
      const { voice, pitch, intensity } = c.voice.scylla;
      expect(SCYLLA_VOICES[voice]?.sex, c.name).toBe(c.voice.gender);
      expect(Math.abs(pitch), c.name).toBeLessThanOrEqual(2);
      // (room left above their resting voice for what the interview does to them)
      expect(Math.abs(intensity), c.name).toBeLessThanOrEqual(0.8);
      expect(c.voice.rate, c.name).toBeGreaterThanOrEqual(0.75);
      expect(c.voice.rate, c.name).toBeLessThanOrEqual(1.25);
    }
  });

  it('gives the older of two people the voice that sounds no younger', () => {
    // (the voices run from twenty-nine to fifty and the cast from nineteen to seventy-nine, so nobody old
    // sounds their age: but nobody is to sound younger than somebody half a generation their junior)
    for (const a of CHARACTERS)
      for (const b of CHARACTERS) {
        if (a.voice.gender !== b.voice.gender || a.age - b.age < 15) continue;
        expect(
          SCYLLA_VOICES[a.voice.scylla.voice].sounds,
          `${a.name} (${a.age}) and ${b.name} (${b.age})`,
        ).toBeGreaterThanOrEqual(SCYLLA_VOICES[b.voice.scylla.voice].sounds);
      }
  });

  it('gives an accent only where the voice was measured to keep its English clear in it', () => {
    for (const c of [...CHARACTERS, { name: 'the examiner', voice: EXAMINER_VOICE }]) {
      const { voice, sound } = c.voice.scylla;
      if (sound === undefined) continue;
      expect(SCYLLA_SOUNDS, c.name).toContain(sound);
      // (American for British, or the other way, every voice does as well as its own)
      if (sound === 'en_us' || sound === 'en_gb') continue;
      expect(SCYLLA_CLEAR[voice] ?? [], `${c.name}: ${voice} as ${sound}`).toContain(sound);
    }
  });

  it('has the accents it was cast with', () => {
    /** How somebody sounds: British, American, or English with another language's colouring. */
    const sounds = (c: (typeof CHARACTERS)[number]) =>
      c.voice.scylla.sound ?? (SCYLLA_VOICES[c.voice.scylla.voice].british ? 'en_gb' : 'en_us');
    const who = (sound: string) =>
      CHARACTERS.filter((c) => sounds(c) === sound)
        .map((c) => c.id)
        .sort();
    // (British: those who came from somewhere else, and the two the cast was first written with British voices for)
    expect(who('en_gb')).toEqual([
      'agnes-mbeki',
      'alistair-quine',
      'anjali-mistry',
      'cyril-banerjee',
      'desmond-achterberg',
      'edgar-whitlow',
      'philippa-caruana',
      'rafi-nasser',
      'soraya-farahani',
      'yusuf-darzi',
    ]);
    expect(who('de')).toEqual(['ingrid-solheim', 'katja-brandt', 'konrad-weiss', 'lucian-varga']);
    // (and the two voices that keep their English clear with an Italian or a Spanish colouring have one each)
    expect(who('it')).toEqual(['nico-ferrante']);
    expect(who('es')).toEqual(['valeria-quintero']);
    expect(who('en_us')).toHaveLength(CHARACTERS.length - 16);
    // (and the examiner speaks in his own)
    expect(EXAMINER_VOICE.scylla.sound).toBeUndefined();
  });

  it("keeps the examiner's voice for the examiner, and tells apart any two who share one", () => {
    const cast = CHARACTERS.map((c) => c.voice);
    expect(cast.map((v) => v.scylla.voice)).not.toContain(EXAMINER_VOICE.scylla.voice);
    for (const a of cast)
      for (const b of cast) {
        if (a === b || a.scylla.voice !== b.scylla.voice) continue;
        // (the same voice is two people only if one has another accent, or is plainly higher, or plainly quicker)
        const apart =
          a.scylla.sound !== b.scylla.sound ||
          Math.abs(a.scylla.pitch - b.scylla.pitch) >= 1.4 ||
          Math.abs(a.rate - b.rate) >= 0.2;
        expect(apart, `${a.scylla.voice}: ${a.kokoro} and ${b.kokoro}`).toBe(true);
      }
  });
});
