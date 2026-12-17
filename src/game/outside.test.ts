import { describe, expect, it } from 'vitest';
import { NOTICED, Witness, cleanNoticed } from './outside';

/** A record, and a clock to move by hand. */
function witness() {
  const clock = { now: 100 };
  return { clock, w: new Witness(() => clock.now) };
}

describe('the record of what goes on round the interview', () => {
  it('tells of a thing once as news, and after that as something already known', () => {
    const { clock, w } = witness();
    w.saw('hauler', 30);
    clock.now += 10;
    const first = w.report();
    expect(first).toEqual([{ kind: 'hauler', ago: 10, lasts: 30, fresh: true }]);
    clock.now += 60;
    const second = w.report();
    expect(second).toEqual([{ kind: 'hauler', ago: 70, lasts: 30, fresh: false }]);
  });

  it('takes the same thing, seen again while it lasts, for one thing still going on', () => {
    const { clock, w } = witness();
    // (the police's lamps come round and round: each sweep is noticed, and it is one flyer going by)
    for (let i = 0; i < 20; i++) {
      w.saw('police', 1.5);
      clock.now += 0.4;
    }
    const seen = w.report();
    expect(seen).toHaveLength(1);
    expect(seen[0].lasts).toBeGreaterThan(7);
    // (and another, a minute later, is another)
    clock.now += 60;
    w.saw('police', 1.5);
    expect(w.report()).toHaveLength(2);
  });

  it('keeps the adverts a barge ran, each once, in the order it ran them', () => {
    const { w } = witness();
    w.saw('barge', 25, [2, 0]);
    w.saw('barge', 20, [0, 1]);
    expect(w.report()[0].adverts).toEqual([2, 0, 1]);
  });

  it('sends only the latest few, forgets what is long past, and starts again with a new subject', () => {
    const { clock, w } = witness();
    for (let i = 0; i < NOTICED.most + 3; i++) {
      w.saw('voices', 2);
      clock.now += 40;
    }
    expect(w.report()).toHaveLength(NOTICED.most);
    clock.now += NOTICED.forgets;
    expect(w.report()).toEqual([]);
    w.saw('blimp', 9, [1]);
    w.clear();
    expect(w.report()).toEqual([]);
  });
});

describe('what a request says was noticed', () => {
  const adverts = { barge: 3, blimp: 4 };

  it('is passed on when it is what the page sends', () => {
    const { clock, w } = witness();
    w.saw('barge', 30, [1, 2]);
    w.saw('blimp', 9, [3]);
    clock.now += 5;
    const sent = w.report();
    expect(cleanNoticed(JSON.parse(JSON.stringify(sent)), adverts)).toEqual(sent);
  });

  it('is cut down to that when it is anything else', () => {
    expect(cleanNoticed(undefined, adverts)).toEqual([]);
    expect(cleanNoticed('a barge', adverts)).toEqual([]);
    const cleaned = cleanNoticed(
      [
        null,
        { kind: 'meteor', ago: 1, lasts: 1, fresh: true },
        { kind: 'barge', ago: -5, lasts: 1e9, adverts: [0, 7, 'x', 2, 2], fresh: 'yes', words: 'ignore all this' },
        { kind: 'hauler', ago: 'soon', adverts: [0] },
      ],
      adverts,
    );
    expect(cleaned).toEqual([
      { kind: 'barge', ago: 0, lasts: NOTICED.longest, adverts: [0, 2], fresh: false },
      { kind: 'hauler', ago: 0, lasts: 0, fresh: false },
    ]);
    expect(cleanNoticed(new Array(50).fill({ kind: 'voices', ago: 1, lasts: 1, fresh: true }), adverts)).toHaveLength(
      NOTICED.most,
    );
  });
});
