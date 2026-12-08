/** The examiner's field manual: how to read the machine. Shown in-game. */
export interface ManualSection {
  title: string;
  points: string[];
}

export const MANUAL_INTRO =
  'The Voight-Kampff test provokes involuntary empathy responses and measures how the body answers. ' +
  'A human reacts before they can think. A replicant has to produce the reaction, and that takes time.';

export const MANUAL: ManualSection[] = [
  {
    title: '1. Calibrate',
    points: [
      "Open with the subject's own file: their name, their work, an ordinary day. These should draw no response at all.",
      'Listen to the answers anyway. They are on record, and a detail given easily now is one you can ask for again later.',
      'Note the resting pulse, pupil size and flush. A frightened human runs high and noisy from the start. That is temperament, not a tell.',
    ],
  },
  {
    title: '2. Provoke',
    points: [
      'Ask about animals, treasured objects, social shame, memories, small moral binds.',
      'The amber key flashes and a tick appears on both strip charts at the instant the question lands.',
    ],
  },
  {
    title: '3. Read the four signs',
    points: [
      'Latency. The gap between the tick and the rise of the pupil trace. Humans begin to dilate within about half a second. Replicants are late: well over a second for crude models, closer to human the more advanced they are.',
      'Flush. The capillary monitor should climb after a hard question. A weak or absent flush is the mark of a replicant.',
      'Proportion. A human reacts more to a worse scenario. A crude replicant gives much the same small response to everything, and sometimes gives none.',
      'Flutter. A living iris is never quite still. One that sits rigid between questions is being held.',
    ],
  },
  {
    title: '4. Listen',
    points: [
      'Replicant memories are implants: accurate, but thin. Ask for a ceiling, an exact phrase, a smell. Then ask again and listen for the same words.',
      'Empathy answers that land on the wrong detail (the cost, the mess, the schedule) are worth a second question.',
      'Hostility, flirting and evasion prove nothing. Humans do all three.',
      'Watch the blinking. Everyone has their own rhythm, but a person blinks more, and less evenly, when pressed. Lids that keep perfect time through a hard question belong to something imitating a blink.',
    ],
  },
  {
    title: '5. Use the scope',
    points: [
      "The View setting has three positions. Monitor (F3) brings the machine's main screen up close. Scope (F2) sets the screen aside and puts you at the lens itself; scroll to close in. The screen is too coarse for what follows.",
      'The flicker. A fraction of a second after a hard question lands, a person flinches: the lower lid jumps, or the brow flashes, and it is gone in a fifth of a second. They cannot stop it and do not know they did it.',
      'A flicker that arrives a second late and lingers was produced, not felt. No flicker at all, question after question, is worse.',
      'Strain. Keep a person under pressure and the outer part of the lower lid begins to tremble in short bursts, and the skin takes on a sheen of sweat. A crude replicant stays dry and still.',
      'You cannot watch the scope and the strip charts at once. Decide which you need before you ask.',
    ],
  },
  {
    title: '6. Cross-reference',
    points: [
      'One odd reading means nothing. The same sign across several kinds of question is a finding.',
      'Sedated subjects respond slowly and weakly whatever they are, and their faces give little away. Nervous ones spike, twitch and sweat without being asked. Allow for it.',
      "Traffic passes the window. A speeder's shadow dims the room for a moment; a flyer's lights flood it. When a flyer passes the window its lights tighten the pupil. That is a reflex, not a feeling: everyone has it. With aids on, those moments are shaded on the strip charts.",
      'A subject who smokes will blink, squint and water as the smoke drifts past, and a drag buys them a second before answering. Note who reaches for it, and when.',
    ],
  },
  {
    title: '7. Verdict',
    points: [
      'Call it when you are sure, or when the question budget runs out. Fewer questions score higher.',
      'A wrong call costs more than a right one earns. Retiring a human costs the most.',
    ],
  },
  {
    title: 'Difficulty',
    points: [
      'Low: crude replicants, and the machine reads out latency and response deltas for you.',
      'Middle: better replicants, latency readout only.',
      'High: the most advanced models, more difficult subjects, fewer questions, and raw traces only. The red display shows just the question count.',
    ],
  },
];
