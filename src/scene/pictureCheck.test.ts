import { describe, expect, it } from 'vitest';
import { GONE, PictureCheck, SOUND, lookAtPicture, type Finding, type Look, type Part } from './pictureCheck';

/** What a look finds with that share of the picture lit. */
const lit = (share: number): Look => ({
  lit: share,
  black: share < GONE ? 0.04 : 0.005,
  median: share < GONE ? 21 : 60,
});
// (as measured: the room has 19 points in 100 lit at the least, a picture that has gone 8 at the most)
const ROOM = 0.28,
  ROOM_AT_ITS_DARKEST = 0.19,
  LOST = 0.08;

/** A picture made of named parts, any of which may be the one that blacks it out. */
function picture(names: string[], faulty: string | undefined) {
  const out = new Set<string>();
  const parts: Part[] = names.map((name) => ({
    name,
    plainly: `the ${name}`,
    set: (off) => void (off ? out.add(name) : out.delete(name)),
  }));
  const findings: Finding[] = [];
  const check = new PictureCheck(parts, (finding) => findings.push(finding));
  let looked = 0;
  /** Draw frames; the picture has gone whenever the faulty part is in it. */
  const run = (
    frames: number,
    watching = true,
    share: () => number = () => (faulty && !out.has(faulty) ? LOST : ROOM),
  ) => {
    for (let i = 0; i < frames; i++)
      check.frame(watching, () => {
        looked++;
        return lit(share());
      });
  };
  return { check, out, findings, run, looked: () => looked };
}

const PARTS = ['smoothing', 'glass', 'occlusion', 'lens', 'shafts', 'film'];

describe('the picture checking itself', () => {
  it('tells a picture that has gone from the room at its darkest', () => {
    expect(LOST).toBeLessThan(GONE);
    expect(ROOM_AT_ITS_DARKEST).toBeGreaterThan(SOUND);
    expect(SOUND).toBeGreaterThan(GONE);
  });

  it('leaves a sound picture alone, and looks at it only now and then', () => {
    const p = picture(PARTS, undefined);
    // (a barge goes across the window part of the way through)
    p.run(600, true, () => (p.looked() % 7 < 3 ? ROOM_AT_ITS_DARKEST : ROOM));
    expect(p.findings).toEqual([]);
    expect(p.out.size).toBe(0);
    expect(p.check.searching).toBe(false);
    // ten seconds of frames, twenty looks: reading the picture back is not free
    expect(p.looked()).toBe(20);
    expect(p.check.takeWorst()).toEqual({ lit: ROOM_AT_ITS_DARKEST, black: 0.005, median: 60 });
    expect(p.check.takeWorst()).toBeUndefined(); // (asked for once)
  });

  it('finds the part that blacks the picture out, and carries on without it', () => {
    for (const faulty of PARTS) {
      const p = picture(PARTS, faulty);
      p.run(600);
      expect(p.findings, faulty).toHaveLength(1);
      const [finding] = p.findings;
      expect((finding.cause as Part).name).toBe(faulty);
      // only that part is left out: whatever was tried before it has been put back
      expect([...p.out]).toEqual([faulty]);
      expect(p.check.leftOut).toEqual([faulty]);
      // the log gets what was seen with nothing left out, and with each part tried
      expect(finding.readings[0]).toEqual({ without: 'nothing', lit: LOST });
      expect(finding.readings[finding.readings.length - 1]).toEqual({ without: faulty, lit: ROOM });
      expect(finding.readings.map((r) => r.without)).toEqual(['nothing', ...PARTS.slice(0, PARTS.indexOf(faulty) + 1)]);
      // and the picture stays sound from there on
      expect(p.check.takeWorst()?.lit).toBe(LOST);
      p.run(600);
      expect(p.findings).toHaveLength(1);
      expect(p.check.takeWorst()?.lit).toBe(ROOM);
    }
  });

  it('finds it when the picture comes and goes', () => {
    // (as reported: black that flickers about, not a steady black)
    const p = picture(PARTS, 'occlusion');
    let n = 0;
    p.run(900, true, () => (!p.out.has('occlusion') && n++ % 2 === 0 ? 0.01 : ROOM));
    expect(p.findings).toHaveLength(1);
    expect((p.findings[0].cause as Part).name).toBe('occlusion');
  });

  it('takes one dark moment for what it is', () => {
    // a single look at a dark frame (a cut, a flash) is not a fault
    const p = picture(PARTS, undefined);
    p.run(900, true, () => (p.looked() === 5 ? 0.0 : ROOM));
    expect(p.findings).toEqual([]);
    expect(p.check.takeWorst()?.lit).toBe(0); // (but the log hears of it)
  });

  it('says so, and changes nothing, if the picture is back by the time the cause is looked for', () => {
    const p = picture(PARTS, undefined);
    p.run(600, true, () => (p.looked() <= 3 ? LOST : ROOM));
    expect(p.findings).toHaveLength(1);
    expect(p.findings[0].cause).toBe('none');
    expect(p.out.size).toBe(0);
  });

  it('gives up, with everything put back, when no part of the picture is to blame', () => {
    const p = picture(PARTS, undefined);
    p.run(3000, true, () => LOST);
    expect(p.findings).toHaveLength(1); // (and does not go round again)
    expect(p.findings[0].cause).toBe('unknown');
    expect(p.findings[0].readings.map((r) => r.without)).toEqual(['nothing', ...PARTS]);
    expect(p.out.size).toBe(0);
    expect(p.check.searching).toBe(false);
  });

  it('does not judge a picture it is not watching, and puts back what it was trying', () => {
    const p = picture(PARTS, 'film');
    p.run(600, false);
    expect(p.looked()).toBe(0);
    // part-way through a search the view changes (to the scope, say)
    p.run(110);
    expect(p.check.searching).toBe(true);
    p.run(5, false);
    expect(p.check.searching).toBe(false);
    expect(p.out.size).toBe(0);
    expect(p.findings).toEqual([]);
  });

  it('puts everything back when the player chooses the picture by hand, and can look again', () => {
    const p = picture(PARTS, 'lens');
    p.run(600);
    expect([...p.out]).toEqual(['lens']);
    p.check.reset();
    expect(p.out.size).toBe(0);
    p.run(600);
    expect(p.findings).toHaveLength(2);
    expect([...p.out]).toEqual(['lens']);
  });

  it('keeps a part left out while it tries the others', () => {
    // two faults: with the first found and left out, a search for the second must not put the first back
    const out = new Set<string>();
    const parts: Part[] = ['a', 'b', 'c'].map((name) => ({
      name,
      plainly: name,
      // (putting 'c' back puts everything back, as switching the film picture on does)
      set: (off) => void (off ? out.add(name) : name === 'c' ? out.clear() : out.delete(name)),
    }));
    const findings: Finding[] = [];
    const check = new PictureCheck(parts, (f) => findings.push(f));
    let second = false;
    const look = () => lit(!out.has('a') ? LOST : second && !out.has('b') ? 0.02 : ROOM);
    for (let i = 0; i < 600; i++) check.frame(true, look);
    expect([...out]).toEqual(['a']);
    second = true;
    for (let i = 0; i < 900; i++) check.frame(true, look);
    expect(findings.map((f) => (f.cause as Part).name)).toEqual(['a', 'b']);
    expect([...out].sort()).toEqual(['a', 'b']);
    // ('a' was not tried again)
    expect(findings[1].readings.map((r) => r.without)).toEqual(['nothing', 'b']);
  });
});

describe('a look at the picture', () => {
  /** A drawn picture: lines of points at the given levels, in the given shares of the width. */
  const screen = (width: number, height: number, bands: Array<[share: number, level: number]>) => ({
    drawingBufferWidth: width,
    drawingBufferHeight: height,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    read: 0,
    readPixels(_x: number, _y: number, w: number, _h: number, _f: number, _t: number, into: ArrayBufferView | null) {
      this.read++;
      const pixels = into as Uint8Array;
      let x = 0,
        upTo = 0;
      for (const [share, level] of bands) {
        upTo += share * w;
        for (; x < Math.min(w, Math.round(upTo)); x++) pixels.set([level, level >> 1, level >> 2, 255], x * 4);
      }
    },
  });

  it('reads a few lines of it, and says how much is lit, how much black, and the middle level', () => {
    // a quarter black, a half the dim of the room, a quarter the light of a screen
    const drawn = screen(1600, 900, [
      [0.25, 2],
      [0.5, 40],
      [0.25, 180],
    ]);
    const look = lookAtPicture(drawn as never);
    expect(drawn.read).toBe(3);
    expect(look.lit).toBeCloseTo(0.25, 2);
    expect(look.black).toBeCloseTo(0.25, 2);
    expect(look.median).toBe(40);
  });

  it('sees that a picture which has gone to a flickering dark grey has nothing lit in it', () => {
    const gone = lookAtPicture(screen(1200, 700, [[1, 22]]) as never);
    expect(gone.lit).toBe(0);
    expect(gone.lit).toBeLessThan(GONE);
    // (and that it is not black either: which is why black is not what is looked for)
    expect(gone.black).toBe(0);
    expect(gone.median).toBe(22);
  });

  it('makes nothing of a picture too small to judge', () => {
    expect(lookAtPicture(screen(4, 4, [[1, 0]]) as never).lit).toBe(1);
  });
});
