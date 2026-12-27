import { faceOn, squareOn, type Shot, type Stage } from './director';
import { EXAMINER } from '../scene/layout';

// The trailer's shots, in the order they come. What is said in each, and how they are cut together, is not here:
// each is only what the game is to be doing while it is filmed.

const ease = (k: number) => k * k * (3 - 2 * k);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** A crude replicant: late, flat, and rigid. */
const CRUDE = { nature: 'replicant', sophistication: 0.02 } as const;
/** One that hardly shows. */
const FINE = { nature: 'replicant', sophistication: 0.95 } as const;

/** Somebody's eye through the scope, with a slow move in. */
const eye = (who: string, lasts: number, from = 1.15, to = 1.3, more: Partial<Shot> = {}): Shot => ({
  who,
  view: 'scope',
  before: 1.6,
  lasts,
  each: (s, _t, k) => s.glass.scope(mix(from, to, k)),
  ...more,
});
/** Whose file it is, beside their eye. */
const file = (who: string): Shot => ({
  ...eye(who, 1.2),
  panels: 'file',
  // (it is on for a second: they are not to be blinking through it)
  cues: [
    [-1, (s) => (s.sim.autoBlink = false)],
    [1.2, (s) => (s.sim.autoBlink = true)],
  ],
  each: (s, _t, k) => s.glass.scope(mix(1.25, 1.33, k), -0.55),
});
/** The same, on the machine's own screen. */
const monitor = (who: string, lasts: number, more: Partial<Shot> = {}): Shot => ({
  who,
  view: 'monitor',
  before: 1.6,
  lasts,
  each: (s, _t, k) => s.glass.monitor(1.18, mix(-0.07, 0.07, k)),
  ...more,
});

/** Put so much of a question in the examiner's box as has been typed by now. */
const type = (question: string, t: number, takes: number): void => {
  const box = document.querySelector<HTMLInputElement>('#ask input');
  if (!box) return;
  box.disabled = false;
  box.value = question.slice(0, Math.round(question.length * Math.min(1, Math.max(0, t / takes))));
  box.scrollLeft = box.scrollWidth;
};
/** A question typed into the box and sent, over whoever's eye is on the screen. */
const typed = (who: string, question: string, lasts: number): Shot => ({
  who,
  view: 'monitor',
  panels: 'type',
  before: 1.2,
  lasts,
  // (nobody blinks through a shot as short as this)
  cues: [
    [-1, (s) => (s.sim.autoBlink = false)],
    [lasts, (s) => (s.sim.autoBlink = true)],
  ],
  each: (s, t, k) => {
    s.glass.monitor(1.16, mix(0.05, -0.05, k));
    type(question, t, lasts * 0.78);
  },
});
/** The answer to one, coming in as it is said. */
const answered = (who: string, question: string, answer: string, lasts: number): Shot => ({
  ...eye(who, lasts, 1.5, 1.7),
  panels: 'talk',
  cues: [
    [-0.4, (s) => s.hud.showQuestion(question)],
    [-0.2, (s) => s.stimulate(0.5)],
  ],
  each: (s, t, k) => {
    s.glass.scope(mix(1.5, 1.7, k), 0, -0.3);
    if (t > 0) s.hud.showAnswer(answer.slice(0, Math.round(answer.length * Math.min(1, t / (lasts * 0.9)))), false);
  },
});

const verdict = (which: 'human' | 'replicant'): Shot => ({
  ...monitor('bruno-haas', 0.6),
  panels: 'file',
  cues: [
    [
      0,
      () =>
        document
          .querySelector<HTMLElement>(`#hud button.verdict.${which}`)
          ?.style.setProperty('background', which === 'human' ? 'rgba(143,230,238,.55)' : 'rgba(220,60,50,.7)'),
    ],
  ],
});

/** Set how things stand on the subject's file. */
const reads = (s: Stage, line: string): void => {
  const at = [...document.querySelectorAll<HTMLElement>('#dossier span, #dossier div')].find(
    (e) => !e.children.length && /^Subject: /.test(e.textContent ?? ''),
  );
  if (!at) return;
  at.textContent = line;
  at.classList.add('warn');
  void s;
};

export const SHOTS: Record<string, Shot> = {
  // the room
  pan: {
    who: 'noor-castellane',
    smokes: true,
    view: 'room',
    before: 4,
    lasts: 3.5,
    each: (s, _t, k) => {
      const x = mix(-9.2, -6.2, k);
      faceOn(s, x, 4.4, -3.6);
    },
  },
  full: { who: 'noor-castellane', smokes: true, view: 'room', before: 4, lasts: 2 },
  cigarette: {
    who: 'noor-castellane',
    smokes: true,
    view: 'room',
    before: 5,
    lasts: 1.7,
    each: (s, _t, k) => faceOn(s, mix(2.8, 3.05, k), 0.62, 5.1),
  },
  'monitor-noor': monitor('noor-castellane', 2),
  'monitor-close': {
    ...monitor('noor-castellane', 1.6),
    view: 'room',
    cues: [
      [-0.5, (s) => (s.sim.autoBlink = false)],
      [1.6, (s) => (s.sim.autoBlink = true)],
    ],
    each: (s, _t, k) => squareOn(s, mix(-0.34, -0.22, k), 1.22, 0.85),
  },

  // who they are
  'file-noor': file('noor-castellane'),
  'file-rafi': file('rafi-nasser'),
  'file-odile': file('odile-marchetti'),
  'file-mara': file('mara-voss'),

  // ordinary questions
  'full-again': {
    who: 'calvin-otterbein',
    smokes: true,
    view: 'room',
    before: 4,
    lasts: 2.2,
    each: (s, _t, k) => faceOn(s, EXAMINER.x, mix(2.25, EXAMINER.y, ease(k)), EXAMINER.z),
  },
  'tide-calvin': monitor('calvin-otterbein', 1.8),
  'shifts-lucian': eye('lucian-varga', 4.1, 1.15, 1.45, { cues: [[2, (s) => s.sim.glance('away', 0.8)]] }),
  'dock-sam': monitor('sam-ikeda', 2.3, { cues: [[0.9, (s) => s.sim.glance('down', 0.7)]] }),
  'traces-lila': {
    who: 'lila-okonkwo-reyes',
    view: 'room',
    before: 5,
    lasts: 4.4,
    cues: [[2.6, (s) => s.stimulate(0.8)]],
    each: (s, _t, k) => squareOn(s, mix(-2.75, -2.35, k), 1.45, 2.7),
  },
  'count-lila': eye('lila-okonkwo-reyes', 3.8, 1.4, 1.2, { cues: [[0.4, (s) => s.sim.stare(3)]] }),
  'delay-hector': {
    who: 'hector-lund',
    subject: CRUDE,
    level: 1,
    view: 'room',
    before: 6,
    lasts: 6.4,
    cues: [[1.6, (s) => s.stimulate(0.8)]],
    each: (s, _t, k) => squareOn(s, mix(-2.7, -2.3, k), 1.35, 3.6),
  },

  // the world outside
  police: {
    who: 'odile-marchetti',
    smokes: true,
    view: 'room',
    before: 5,
    lasts: 9,
    cues: [[-3.5, (s) => s.traffic.sendPatrol(true, 'pass')]],
  },
  hauler: {
    who: 'odile-marchetti',
    view: 'room',
    before: 16,
    lasts: 1.6,
    cues: [[-15.5, (s) => s.traffic.sendHauler(false)]],
    each: (s, _t, k) => faceOn(s, mix(6.6, 7.0, k), 4.4, -4.4),
  },
  'eye-hauler': eye('odile-marchetti', 9, 1.1, 1.3, {
    before: 9,
    cues: [
      [-8.5, (s) => s.traffic.sendHauler(false)],
      [-0.4, (s) => (s.sim.autoBlink = false)],
      [9, (s) => (s.sim.autoBlink = true)],
    ],
  }),

  // off book
  'type-dream': typed('rafi-nasser', 'What do you dream about?', 1.3),
  'say-dream': eye('rafi-nasser', 2.4, 1.7, 2.0, { cues: [[0, (s) => s.sim.glance('away', 1)]] }),
  'type-joke': typed('toby-krane', 'Tell me a joke.', 1.1),
  'say-joke': answered('toby-krane', 'Tell me a joke.', 'A cop, a snake and a replicant walk into my stall…', 2.6),
  'type-miss': typed('sam-ikeda', 'Who would miss you?', 1.1),
  'say-miss': eye('sam-ikeda', 1.9, 1.7, 1.9, { cues: [[0.2, (s) => s.sim.glance('down', 1.2)]] }),
  'type-lie': typed('lila-okonkwo-reyes', 'Would you lie to me?', 1.1),
  'say-lie': answered(
    'lila-okonkwo-reyes',
    'Would you lie to me?',
    'Sugar, I lie to a room full of strangers twice a night.',
    2.8,
  ),
  'type-go': typed('mara-voss', 'If I let you go, where would you go first?', 1.6),
  'say-go': eye('mara-voss', 1.7, 1.6, 1.8),
  'type-afraid': typed('ingrid-solheim', 'Are you afraid of me?', 1.1),
  'say-afraid': eye('ingrid-solheim', 2.3, 1.9, 2.3, { cues: [[-0.2, (s) => s.sim.stare(4)]] }),

  // the one who does not know
  'door-calvin': eye('calvin-otterbein', 7.6, 1.3, 2.6, {
    subject: FINE,
    cues: [
      [2.2, (s) => s.stimulate(0.8)],
      [3.4, (s) => s.sim.glance('away', 1.6)],
      [6, (s) => s.sim.stare(3)],
    ],
  }),
  serial: {
    who: 'calvin-otterbein',
    subject: FINE,
    view: 'scope',
    zoom: 12,
    before: 2,
    lasts: 3.4,
    cues: [
      [-1.8, (s) => s.eye.setSerial({ text: 'N6-CO-20415', where: 'iris', at: 0.32 })],
      [-1.5, (s) => s.sim.stare(8)],
    ],
    each: (s, t) => {
      const at = s.eye.serialAt();
      // (the cornea magnifies what is behind it, so it is seen further out than it lies)
      if (at) s.glass.scope(34, at.x * 1.13, at.y * 1.13);
      // (in to it, past it, and back: a hand on the focus)
      s.glass.soft(0.5 * (1 - ease(Math.min(1, Math.max(0, t)))) + 0.2 * Math.exp(-(((t - 2) / 0.3) ** 2)));
    },
  },

  // too far
  smoke: {
    ...monitor('bruno-haas', 2.2),
    smokes: true,
    view: 'scope',
    before: 5,
    cues: [[-1.6, (s) => s.puff('plain', 'lens')]],
    each: (s) => {
      s.eye.reticle = true;
      s.glass.scope(1.1);
    },
  },
  'kitchen-bruno': monitor('bruno-haas', 2.2, { subject: CRUDE }),
  'again-bruno': eye('bruno-haas', 2.6, 2.0, 2.5, { subject: CRUDE, cues: [[-0.5, (s) => s.sim.stare(5)]] }),
  dangerous: {
    ...monitor('bruno-haas', 1.1),
    panels: 'file',
    cues: [[-0.5, (s) => reads(s, 'Subject: dangerous')]],
  },
  'cut-pupil': eye('bruno-haas', 0.6, 3, 3.6),
  'cut-human': verdict('human'),
  'cut-replicant': verdict('replicant'),

  // the last of them
  // (the lens itself comes in, from the length of a hand off to all but touching the eye. She does not blink, nor
  // look away, and nothing goes by the window.)
  'end-noor': eye('noor-castellane', 6.6, 1.2, 1.2, {
    subject: FINE,
    before: 2.5,
    cues: [
      [-1.6, (s) => s.sim.stare(12)],
      [-1.5, (s) => (s.sim.autoBlink = false)],
      [6.6, (s) => (s.sim.autoBlink = true)],
    ],
    each: (s, t) => {
      s.traffic.clearSky();
      s.glass.hold(true);
      const off = mix(3.1, 0.34, ease(Math.min(1, Math.max(0, (t - 0.5) / 6.5))));
      s.glass.lens(off, 0.42, ease(Math.min(1, Math.max(0, (off - 1.2) / 1.9))));
    },
  }),
};
