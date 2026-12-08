import { takeSentences } from '../voice/sentences';

/** Things the subject does between phrases. Performed by the game, never spoken. */
export type Cue =
  | 'pause'
  | 'breath'
  | 'sigh'
  | 'swallow'
  | 'look away'
  | 'look down'
  | 'stare'
  | 'drag'
  // pushing back: saying nothing at all, coming forward to make a point, pulling away, starting to get up
  | 'silence'
  | 'lean in'
  | 'lean back'
  | 'stand';

export const CUES: Cue[] = [
  'pause',
  'breath',
  'sigh',
  'swallow',
  'look away',
  'look down',
  'stare',
  'drag',
  'silence',
  'lean in',
  'lean back',
  'stand',
];

/** Other ways the model tends to write the same thing. */
const ALIASES: Record<string, Cue> = {
  pauses: 'pause',
  beat: 'pause',
  'says nothing': 'silence',
  'stays silent': 'silence',
  'no answer': 'silence',
  'leans in': 'lean in',
  'leans forward': 'lean in',
  'lean forward': 'lean in',
  'leans back': 'lean back',
  'sits back': 'lean back',
  'sit back': 'lean back',
  stands: 'stand',
  'stands up': 'stand',
  rises: 'stand',
  'gets up': 'stand',
  'starts to rise': 'stand',
  hesitates: 'pause',
  breathes: 'breath',
  inhales: 'breath',
  'takes a breath': 'breath',
  'deep breath': 'breath',
  sighs: 'sigh',
  exhales: 'sigh',
  swallows: 'swallow',
  'looks away': 'look away',
  'glances away': 'look away',
  'looks aside': 'look away',
  'looks down': 'look down',
  'glances down': 'look down',
  stares: 'stare',
  'holds your gaze': 'stare',
  'holds the gaze': 'stare',
  drags: 'drag',
  'takes a drag': 'drag',
  smokes: 'drag',
  'draws on the cigarette': 'drag',
};

export function normalizeCue(raw: string): Cue | null {
  const key = raw
    .trim()
    .toLowerCase()
    .replace(/[.!]+$/, '');
  if ((CUES as string[]).includes(key)) return key as Cue;
  return ALIASES[key] ?? null;
}

const LABELS: Record<Cue, string> = {
  pause: '(pause)',
  breath: '(breathes in)',
  sigh: '(sighs)',
  swallow: '(swallows)',
  'look away': '(looks away)',
  'look down': '(looks down)',
  stare: '(holds your gaze)',
  drag: '(takes a drag)',
  silence: '(says nothing)',
  'lean in': '(leans in)',
  'lean back': '(sits back)',
  stand: '(starts to get up)',
};

/** How a cue reads in the transcript. */
export const cueLabel = (cue: Cue): string => LABELS[cue];

export type Segment =
  | { kind: 'speech'; text: string }
  /** cue is null when the model wrote something outside the list: it is dropped. */
  | { kind: 'cue'; cue: Cue | null };

/** A bracketed cue is short and made of words; anything else in brackets is left as speech. */
const CUE_SHAPE = /^[a-z][a-z ']{1,30}$/i;

/**
 * Split an answer that is still arriving into speech and cues, in order.
 * Speech before a cue is complete by definition; trailing speech is released
 * a sentence at a time, and an unfinished "[..." waits for its closing bracket.
 * consumed says how much of the text the segments cover.
 * eager: nothing has been spoken yet, so release an opening clause rather than wait for a whole sentence.
 */
export function takeSegments(text: string, final: boolean, eager = false): { segments: Segment[]; consumed: number } {
  const segments: Segment[] = [];
  let pos = 0;
  for (;;) {
    const open = text.indexOf('[', pos);
    if (open === -1) {
      const { chunks, consumed } = takeSentences(
        text.slice(pos),
        final,
        eager && !segments.some((s) => s.kind === 'speech'),
      );
      for (const c of chunks) segments.push({ kind: 'speech', text: c });
      pos += consumed;
      break;
    }
    const close = text.indexOf(']', open);
    if (close === -1 && !final) {
      // wait for the rest of the cue, but release what precedes it
      if (open > pos) {
        if (text.slice(pos, open).trim()) segments.push({ kind: 'speech', text: text.slice(pos, open) });
        pos = open;
      }
      break;
    }
    const inner = close === -1 ? '' : text.slice(open + 1, close);
    if (close === -1 || !CUE_SHAPE.test(inner)) {
      // not a cue: keep the bracket as ordinary text and carry on after it
      const end = close === -1 ? text.length : close + 1;
      segments.push({ kind: 'speech', text: text.slice(pos, end) });
      pos = end;
      if (close === -1) break;
      continue;
    }
    if (open > pos && text.slice(pos, open).trim()) segments.push({ kind: 'speech', text: text.slice(pos, open) });
    segments.push({ kind: 'cue', cue: normalizeCue(inner) });
    pos = close + 1;
    while (text[pos] === ' ') pos++;
  }
  return { segments, consumed: pos };
}
