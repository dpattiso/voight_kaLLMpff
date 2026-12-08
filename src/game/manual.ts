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
      'Open with the subject\'s own file: their name, their work, an ordinary day. These should draw no response at all.',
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
    title: '5. Cross-reference',
    points: [
      'One odd reading means nothing. The same sign across several kinds of question is a finding.',
      'Sedated subjects respond slowly and weakly whatever they are. Nervous ones spike without being asked. Allow for it.',
      'Traffic passes the window. A speeder\'s shadow dims the room for a moment; a flyer\'s lights flood it. When a flyer passes the window its lights tighten the pupil. That is a reflex, not a feeling: everyone has it. With aids on, those moments are shaded on the strip charts.',
      'A subject who smokes will blink, squint and water as the smoke drifts past, and a drag buys them a second before answering. Note who reaches for it, and when.',
    ],
  },
  {
    title: '6. Verdict',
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
