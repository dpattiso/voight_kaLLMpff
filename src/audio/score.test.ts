import { describe, expect, it } from 'vitest';
import { seededRng } from '../sim/rng';
import { MOVEMENT_STARTS, SUITE, inKey, movementAt, planBar, type Note } from './score';

describe('the score', () => {
  it('is a suite of four movements, each a few minutes long, that comes round again', () => {
    expect(SUITE).toHaveLength(4);
    for (const m of SUITE) {
      const seconds = m.bars * m.barSeconds;
      expect(seconds).toBeGreaterThan(110);
      expect(seconds).toBeLessThan(200);
      expect(m.chords.length).toBe(m.bass.length);
    }
    expect(MOVEMENT_STARTS[0]).toBe(0);
    const total = SUITE.reduce((sum, m) => sum + m.bars, 0);
    MOVEMENT_STARTS.forEach((start, i) => {
      expect(movementAt(start)).toMatchObject({ index: i, bar: 0 });
      expect(movementAt(start + total)).toMatchObject({ index: i, bar: 0 });
      expect(movementAt(start + SUITE[i].bars - 1).index).toBe(i);
    });
  });

  it('stays in its key: every chord, bass note, lead note and bell', () => {
    for (const m of SUITE) {
      for (const chord of m.chords)
        for (const midi of chord) expect(inKey(midi, m), `${m.name} chord ${midi}`).toBe(true);
      for (const midi of m.bass) expect(inKey(midi, m), `${m.name} bass ${midi}`).toBe(true);
      const rng = seededRng(11);
      for (let bar = 0; bar < m.bars * 4; bar++)
        for (const note of planBar(m, bar % m.bars, rng))
          if (note.part !== 'wind' && note.part !== 'boom')
            expect(inKey(note.midi, m), `${m.name} ${note.part}`).toBe(true);
    }
  });

  it('is slow and sparse: held chords, a lead that is seldom there, never a crowd of notes', () => {
    for (const m of SUITE) {
      const rng = seededRng(5);
      let leadBars = 0;
      for (let bar = 0; bar < m.bars; bar++) {
        const notes = planBar(m, bar, rng);
        const of = (part: Note['part']) => notes.filter((n) => n.part === part);
        // the chord is held for the whole bar and a little over
        expect(of('pad').length).toBe(m.chords[bar % m.chords.length].length);
        for (const n of of('pad')) expect(n.length).toBeGreaterThan(m.barSeconds);
        expect(of('bass')).toHaveLength(1);
        // the lead is at most a note leaning into a long one
        const lead = of('lead');
        expect([0, 2]).toContain(lead.length);
        if (lead.length) {
          leadBars++;
          expect(Math.abs(lead[0].midi - lead[1].midi)).toBeLessThanOrEqual(2);
          expect(lead[1].length).toBeGreaterThan(3);
          expect(lead[1].midi).toBeGreaterThanOrEqual(64);
          expect(lead[1].midi).toBeLessThanOrEqual(84);
        }
        expect(of('bell').length).toBeLessThanOrEqual(8);
        expect(notes.length).toBeLessThanOrEqual(18);
        for (const n of notes) {
          expect(n.at).toBeGreaterThanOrEqual(0);
          expect(n.at).toBeLessThan(m.barSeconds);
          expect(n.level).toBeGreaterThan(0);
          expect(n.level).toBeLessThanOrEqual(1);
        }
      }
      if (m.lead === 0) expect(leadBars).toBe(0);
      else expect(leadBars).toBeLessThan(m.bars);
    }
  });

  it('gives each movement its own colour', () => {
    const count = (index: number, part: Note['part']) => {
      const m = SUITE[index],
        rng = seededRng(index + 1);
      let n = 0;
      for (let bar = 0; bar < m.bars; bar++) n += planBar(m, bar, rng).filter((x) => x.part === part).length;
      return n;
    };
    expect(count(0, 'bell')).toBe(0); // the first is pad and lead
    expect(count(1, 'lead')).toBe(0); // the second is bells
    expect(count(1, 'bell')).toBeGreaterThan(30);
    expect(count(2, 'boom')).toBeGreaterThan(0); // the third has something heavy in the distance
    expect(count(3, 'bell')).toBeGreaterThan(count(1, 'bell')); // the fourth walks the chord
    expect(new Set(SUITE.map((m) => m.tonic)).size).toBe(4);
  });

  it('comes in and goes out quietly, and never plays the same bar twice', () => {
    const m = SUITE[0];
    const first = planBar(m, 0, seededRng(1)).filter((n) => n.part === 'pad');
    const middle = planBar(m, 6, seededRng(1)).filter((n) => n.part === 'pad');
    expect(Math.max(...first.map((n) => n.level))).toBeLessThan(Math.max(...middle.map((n) => n.level)));
    expect(planBar(m, 0, seededRng(1)).some((n) => n.part === 'lead')).toBe(false);
    const rng = seededRng(9);
    const a = JSON.stringify(planBar(m, 4, rng)),
      b = JSON.stringify(planBar(m, 4, rng));
    expect(a).not.toBe(b);
  });
});
