import type { Rng } from '../sim/rng';

// The score for the game's music: an optional suite of four slow movements for
// synthesiser, in the manner of the electronic film scores of the early
// 1980s (held chords on a detuned brass pad that opens up slowly, a lead that
// bends into its notes, glassy bells with long echoes, a deep pedal bass, and
// a great deal of reverberation), kept to the quiet end of that sound.
//
// It is written here, not taken from anywhere: each movement is a key, a short
// cycle of chords and a set of rules, and the notes of every bar are worked
// out from those as it comes round, so the suite never plays the same way
// twice. This file only decides what is played; Music.ts makes the sound.

/** Which instrument plays a note. */
export type Part = 'pad' | 'lead' | 'bell' | 'bass' | 'wind' | 'boom';

export interface Note {
  part: Part;
  /** Pitch as a MIDI note number (60 is middle C). Unpitched parts ignore it. */
  midi: number;
  /** Seconds from the start of the bar. */
  at: number;
  /** Seconds the note is held (it rings on past that). */
  length: number;
  /** Loudness, 0..1, before the instrument's own level. */
  level: number;
}

export interface Movement {
  name: string;
  /** The key note, as a MIDI number in the octave below middle C. */
  tonic: number;
  /** The notes of the key, as semitones above the key note. */
  scale: number[];
  /** One chord to a bar, round and round: the notes the pad holds. */
  chords: number[][];
  /** The bass note under each chord. */
  bass: number[];
  /** Seconds in a bar. */
  barSeconds: number;
  /** Bars before the suite moves on. */
  bars: number;
  /** How far the pad's filter opens (Hz): low is dark and far away, high is brassy. */
  brightness: number;
  /** The lead: how often a bar has a phrase (0 never .. 1 every bar). */
  lead: number;
  /** The bells: 'sparse' scatters a few notes, 'steady' walks up and down the chord, 'none' leaves them out. */
  bells: 'none' | 'sparse' | 'steady';
  /** The chance, each bar, of wind and of a distant thud. */
  wind: number;
  boom: number;
}

const MINOR = [0, 2, 3, 5, 7, 8, 10];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];

export const SUITE: Movement[] = [
  {
    // D minor. The pad carries it; the lead sings a long way above.
    name: 'I. Rain, Fourth Sector',
    tonic: 50,
    scale: MINOR,
    chords: [
      [50, 57, 60, 65],
      [46, 53, 57, 62],
      [55, 58, 62, 65],
      [52, 57, 62, 64],
    ],
    bass: [38, 34, 31, 33],
    barSeconds: 10,
    bars: 16,
    brightness: 1500,
    lead: 0.6,
    bells: 'none',
    wind: 0.2,
    boom: 0.06,
  },
  {
    // A minor. Bells over a low pad, each note answered by its own echoes.
    name: 'II. Night Shift',
    tonic: 45,
    scale: MINOR,
    chords: [
      [57, 60, 64, 71],
      [53, 57, 60, 64],
      [53, 57, 60, 64],
      [52, 57, 62, 67],
    ],
    bass: [33, 41, 38, 40],
    barSeconds: 11,
    bars: 12,
    brightness: 900,
    lead: 0,
    bells: 'sparse',
    wind: 0.35,
    boom: 0,
  },
  {
    // C minor over a pedal that never moves. Slow swells of brass, and now and then something heavy a long way off.
    name: 'III. The Long Corridor',
    tonic: 48,
    scale: MINOR,
    chords: [
      [48, 55, 62],
      [44, 51, 60, 67],
      [53, 60, 67, 68],
      [43, 50, 55, 60],
    ],
    bass: [36, 36, 36, 36],
    barSeconds: 12,
    bars: 12,
    brightness: 2300,
    lead: 0.3,
    bells: 'none',
    wind: 0.3,
    boom: 0.3,
  },
  {
    // F major. The warm one: the pad at its softest, bells walking the chord.
    name: 'IV. After Hours',
    tonic: 53,
    scale: MAJOR,
    chords: [
      [57, 60, 64, 67],
      [53, 57, 60, 64],
      [57, 62, 65],
      [55, 60, 62, 64],
    ],
    bass: [41, 38, 34, 36],
    barSeconds: 9,
    bars: 16,
    brightness: 1200,
    lead: 0.4,
    bells: 'steady',
    wind: 0.1,
    boom: 0,
  },
];

/** Whether a pitch belongs to a movement's key. */
export function inKey(midi: number, m: Movement): boolean {
  return m.scale.includes((((midi - m.tonic) % 12) + 12) % 12);
}

/** The next note of the key above (or below) a pitch. */
function step(midi: number, m: Movement, up: boolean): number {
  for (let n = midi + (up ? 1 : -1); ; n += up ? 1 : -1) if (inKey(n, m)) return n;
}

/** The bar of the suite at which each movement begins. */
export const MOVEMENT_STARTS: number[] = SUITE.map((_, i) => SUITE.slice(0, i).reduce((sum, m) => sum + m.bars, 0));

/** Which movement is playing after this many bars of the suite, and how far into it. */
export function movementAt(bar: number): { movement: Movement; index: number; bar: number } {
  const total = SUITE.reduce((sum, m) => sum + m.bars, 0);
  let left = ((bar % total) + total) % total;
  for (let index = 0; index < SUITE.length; index++) {
    if (left < SUITE[index].bars) return { movement: SUITE[index], index, bar: left };
    left -= SUITE[index].bars;
  }
  return { movement: SUITE[0], index: 0, bar: 0 };
}

/** Everything played in one bar of a movement. bar counts from the movement's first. */
export function planBar(m: Movement, bar: number, rng: Rng): Note[] {
  const notes: Note[] = [];
  const chord = m.chords[bar % m.chords.length];
  const len = m.barSeconds;
  // the first and last bars of a movement are quieter: it arrives and leaves
  const edge = Math.min(1, (bar + 1) / 2, (m.bars - bar) / 2);

  // The pad: the chord, its notes entering one after another from the bottom,
  // each held a little past the bar so that one chord dissolves into the next.
  chord.forEach((midi, i) => {
    notes.push({
      part: 'pad',
      midi,
      at: i * (0.25 + 0.3 * rng()),
      length: len * 1.04,
      level: (0.75 + 0.25 * rng()) * edge,
    });
  });
  notes.push({ part: 'bass', midi: m.bass[bar % m.bass.length], at: 0, length: len, level: edge });

  // The lead: one long note high above the chord, reached from the note next
  // to it. Never busy; some bars it leaves alone, and it does not speak in a
  // movement's first bar.
  if (bar > 0 && rng() < m.lead) {
    const target = chord[chord.length - 1 - (bar % 2)] + 12;
    const from = step(target, m, rng() < 0.6);
    const start = len * (0.12 + 0.2 * rng());
    const lean = len * (0.1 + 0.08 * rng());
    notes.push({ part: 'lead', midi: from, at: start, length: lean, level: 0.7 * edge });
    notes.push({ part: 'lead', midi: target, at: start + lean, length: len * (0.4 + 0.15 * rng()), level: edge });
  }

  // The bells.
  const eighth = len / 8;
  if (m.bells === 'sparse') {
    // three to five notes, on some of the bar's eight beats, drawn from the chord and the notes beside it
    const beats = [0, 1, 2, 3, 4, 5, 6, 7];
    for (let i = beats.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [beats[i], beats[j]] = [beats[j], beats[i]];
    }
    for (const beat of beats.slice(0, 3 + Math.floor(rng() * 3))) {
      const base = chord[Math.floor(rng() * chord.length)] + (rng() < 0.5 ? 12 : 24);
      const midi = rng() < 0.25 ? step(base, m, rng() < 0.5) : base;
      notes.push({
        part: 'bell',
        midi,
        at: beat * eighth + 0.06 * rng(),
        length: 2,
        level: (0.5 + 0.5 * rng()) * edge,
      });
    }
  } else if (m.bells === 'steady') {
    // up the chord and down again, a beat at a time, with the odd beat left empty
    const walk = [...chord, ...[...chord].reverse()].map((n) => n + 12);
    for (let beat = 0; beat < 8; beat++) {
      if (rng() < 0.22) continue;
      notes.push({
        part: 'bell',
        midi: walk[beat % walk.length],
        at: beat * eighth + 0.04 * rng(),
        length: 1.5,
        level: (beat % 4 === 0 ? 0.8 : 0.5) * edge,
      });
    }
  }

  if (rng() < m.wind)
    notes.push({ part: 'wind', midi: 0, at: len * 0.1 * rng(), length: len * 0.8, level: 0.5 + 0.5 * rng() });
  if (bar > 0 && rng() < m.boom) notes.push({ part: 'boom', midi: 0, at: 0, length: 4, level: 0.6 + 0.4 * rng() });
  return notes;
}
