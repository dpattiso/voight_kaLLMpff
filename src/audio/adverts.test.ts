import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADVERTS, BLIMP, BLIMP_EVERY, BLIMP_LEVEL, blimpWait, nextBlimpAdvert } from './adverts';

/** How long a recording that ships with the game runs, in seconds (16-bit mono WAV). */
function seconds(file: string): number {
  const wav = readFileSync(path.resolve('public/adverts', file));
  expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
  return wav.readUInt32LE(40) / 2 / wav.readUInt32LE(24);
}

describe('the blimp that is heard and never seen', () => {
  it('has several things to say, each recorded and shipped with the game', () => {
    expect(BLIMP.length).toBeGreaterThanOrEqual(4);
    for (const advert of BLIMP) {
      expect(existsSync(path.resolve('public/adverts', advert.file)), advert.file).toBe(true);
      // a sentence or three: long enough to be an announcement, short enough to be over before anyone minds
      expect(seconds(advert.file)).toBeGreaterThan(3.5);
      expect(seconds(advert.file)).toBeLessThan(11);
    }
    // none of them is one of the barge's, nor said twice
    const files = [...ADVERTS, ...BLIMP].map((advert) => advert.file);
    expect(new Set(files).size).toBe(files.length);
    expect(new Set(BLIMP.map((advert) => advert.says)).size).toBe(BLIMP.length);
  });

  it('sells passage to the colonies, in English, in words of its own', () => {
    for (const advert of BLIMP) {
      expect(advert.says).toMatch(/^[\x20-\x7e]+$/); // plain English, start to finish
      expect(advert.says).toMatch(/colon|off-world|passage/i);
      // The idea of an airship advertising a new life off-world is an old film's, and so is its announcement:
      // that announcement is not this one. None of its phrases are borrowed.
      for (const borrowed of [/new life/i, /awaits/i, /begin again/i, /golden land/i, /opportunity/i, /adventure/i])
        expect(advert.says, advert.file).not.toMatch(borrowed);
    }
  });

  it('comes through lower, slower and more echoing than the barge at the window does, and quieter', () => {
    const barge = ADVERTS.map((advert) => advert.muffle);
    for (const { muffle, file } of BLIMP) {
      // muffled: nothing of it above the middle of the voice gets through, and it is slowed
      expect(muffle.lowpass, file).toBeLessThanOrEqual(650);
      expect(muffle.rate, file).toBeLessThan(0.97);
      // a long way off: its echo comes back later than any of the barge's
      expect(muffle.echo[0], file).toBeGreaterThan(Math.max(...barge.map((m) => m.echo[0])));
      expect(muffle.echo[1], file).toBeGreaterThanOrEqual(0.4);
    }
    // low: half as loud as the barge's announcer at its nearest (0.3), at the most
    expect(BLIMP_LEVEL).toBeLessThanOrEqual(0.15);
    expect(BLIMP_LEVEL).toBeGreaterThan(0.05);
  });

  it('is heard every minute or two', () => {
    expect(BLIMP_EVERY).toEqual([60, 120]);
    expect(blimpWait(0)).toBe(60);
    expect(blimpWait(0.999999)).toBeLessThanOrEqual(120);
    for (let roll = 0; roll < 1; roll += 0.07) {
      expect(blimpWait(roll)).toBeGreaterThanOrEqual(60);
      expect(blimpWait(roll)).toBeLessThan(120);
    }
  });

  it('never says the same thing twice running, and gets round to all of them', () => {
    const said = new Set<number>();
    let last = -1;
    for (let i = 0; i < 400; i++) {
      const next = nextBlimpAdvert(last, (i * 0.6180339887) % 1);
      expect(next).toBeGreaterThanOrEqual(0);
      expect(next).toBeLessThan(BLIMP.length);
      expect(next).not.toBe(last);
      said.add(next);
      last = next;
    }
    expect(said.size).toBe(BLIMP.length);
    // (the first time, any of them; and with only one to say, that one)
    expect(nextBlimpAdvert(-1, 0)).toBe(0);
    expect(nextBlimpAdvert(-1, 0.999)).toBe(BLIMP.length - 1);
    expect(nextBlimpAdvert(0, 0.5, 1)).toBe(0);
  });
});
