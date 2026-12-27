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
      'Keep notes. Pin an answer (or select part of it first) and it stays under the transcript. Ask again has the subject retell it; Quote puts their words into your next question. A person retells a memory with the gist the same and the words different, and adds something. An implant comes back nearly word for word, with nothing new.',
      'Hostility, flirting and evasion prove nothing. Humans do all three. So does asking for a lawyer, turning the question on you, going quiet, or starting to get up: how a subject takes being questioned is their manner, not their nature.',
      'Mind how hard you press. Hard questions one after another wear a subject down, and the dossier shows it: settled, restless, on edge. A plain question lets them settle, and is not wasted. Push an on-edge subject once more and most get up and go: the screen shows snow, you call it on what you have, and it costs you points whatever you call. How long someone lasts is their manner and temperament. A replicant walks out no sooner than a person. Not all of them only go: see the next section.',
      'A subject may speak without being asked. In a pause, when you are neither talking nor at the microphone, one who is the sort will pass a remark on a police flyer going by, an advert, the searchlight. It is not counted as a question and it is not a tell: it is who they are. You can go on typing while they talk; your question cannot be sent until they have finished.',
      'They know the time, and how long you have kept them. Now and then one has somewhere to be, and the file says so. With five minutes left it is on their mind and in their answers; with none, they tell you every half minute that they have to go; kept a little longer, they go, and it costs you as any walkout does.',
      'Ask about ordinary things. Everybody carries a sense of the years (what the fare used to be, what stood on the corner before), a body with a history, somebody who would miss them tonight, a rent, an opinion. A crude replicant has the facts of these and none of the years behind them.',
      'Not every replicant knows what it is, and the harder the level the fewer do. One that believes its own memories has nothing to hide and will not act guilty. Its eye and its thin memories still give it away. Press one of those hard enough, for long enough, and now and then it begins to see for itself: a hesitation, then questions of its own, then fear that is not of you. What you do with that is your affair.',
      "Listen to the voice as well as the words. A person's quickens and climbs as they are wound up, and near the end of their rope it shakes. A voice that stays level while its owner tells you how frightened they are is worth a second question. A raised voice is not: anybody can be angry.",
      'Watch the blinking. Everyone has their own rhythm, but a person blinks more, and less evenly, when pressed. Lids that keep perfect time through a hard question belong to something imitating a blink.',
    ],
  },
  {
    title: '5. When it goes wrong',
    points: [
      'Most subjects who have had enough say so and go. Some say they will answer nothing more, and can be talked round with an easier question. Some get to their feet and come over the table at you. A few of those have something on them that the desk downstairs missed.',
      'Which of these somebody is comes from who they are, and their file is the place to look: a suspended guard is not a clockmaker. It does not come from what they are. A person is as ready to turn on you as a replicant with the same file. The one exception is a crude replicant that knows what it is, which has more to lose than you do and is a little readier to fight for it; the advanced ones are not. A weapon on the table proves nothing.',
      'You can do three things besides ask. Say nothing: let the silence sit. It is not counted as a question, some subjects fill it, and most are a little calmer for it, the first time. Sit down: an order to one who is on their feet. Most sit; one who came in spoiling for a fight takes it as one more push. Back off: take your hands off the machine and let them go. You lose the subject and call it on what you have.',
      'You can also let anybody go, at any time, by telling them so: "You are free to go", in your own words, typed or said into the microphone. There is no button for it. They get up and leave, and the file closes there, with no verdict asked of you. If they were a person that is the right end of it. If they were a replicant, you have let one out of the door.',
      'A subject on their feet is hanging by a thread. One more hard question and they do the next thing: go, or bring out what they have. An easy question, or an order they are willing to take, puts them back in the chair.',
      'You never see the subject. You read all of this from your seat: by ear, from what is said, and from the machine. When they get up the chair scrapes, the arm swings up after the eye with its motor running, and the eye goes out of the top of the screen and comes back smaller, from below, and no longer looking at you. While it is off the lens the red display reads LOST and the pupil strip is marked as no reading: a question asked then is spent for nothing.',
      'One who walks out takes the eye with them: the arm follows, loses it, and the screen goes to snow.',
      'Before a weapon comes out there is a last warning, and it is said aloud. It is not shouted: the voice goes flat, quiet and a little slow, and the file reads "dangerous". Ease off and it passes. Ask another hard question and it does not.',
      'With a weapon on you there are ten seconds, and two things to do: give your verdict, or back off. Do neither and you are shot, and that is the end of your file: the next examiner starts with nothing.',
    ],
  },
  {
    title: '6. Use the scope',
    points: [
      "There are three views, on the keys 1, 2 and 3, and scrolling goes through them. 1 is the room. 2 brings the machine's main screen up close. 3, the scope, sets the screen aside and puts you at the lens itself; scroll to close in, drag to move about. The screen is too coarse for what follows.",
      'The flicker. A fraction of a second after a hard question lands, a person flinches: the lower lid jumps, or the brow flashes, and it is gone in a fifth of a second. They cannot stop it and do not know they did it.',
      'A flicker that arrives a second late and lingers was produced, not felt. No flicker at all, question after question, is worse.',
      "People differ here as they do in everything. One person's flinch comes at a third of a second and another's at half; some hold it a little longer. An advanced replicant's flicker sits inside that range, so one sighting settles nothing: watch for several, and weigh them with the machine's readings.",
      'Strain. Keep a person under pressure and the outer part of the lower lid begins to tremble in short bursts, and the skin takes on a sheen of sweat. A crude replicant stays dry and still.',
      'It happens once and is not shown again. Be at the scope, close in on the lids, before you ask.',
      'You cannot watch the scope and the strip charts at once. Decide which you need before you ask.',
    ],
  },
  {
    title: '7. Cross-reference',
    points: [
      'One odd reading means nothing. The same sign across several kinds of question is a finding.',
      'Sedated subjects respond slowly and weakly whatever they are, and their faces give little away. Nervous ones spike, twitch and sweat without being asked. Allow for it.',
      "Mind the light. The pupil answers to light before it answers to anything else, and far more strongly: a searchlight through the blind closes it by a third in half a second, and it takes several seconds to open again; a hauler standing in front of the window, or anything else that darkens the room, lets it creep wider. That is a reflex, not a feeling. Everyone has it, and a replicant's is exactly a person's. A subject will also half close the eye against a beam, and often blink as it arrives: that is the light too, and not a flinch at your question.",
      "So do not ask while something is at the window. A response that arrives under a beam can be hidden altogether, which looks like no response; a pupil opening because the room went dark looks like one. The machine has a light sensor: it throws away a pupil reading the light has spoiled and the case file says so, but the question is spent. With aids on, those moments are shaded on the strip charts. A speeder's passing shadow is too brief to matter.",
      'A subject who smokes will blink, squint and water as the smoke drifts past, and a drag buys them a second before answering. While the smoke hides the pupil the machine loses it: the strip runs flat and the red display reads LOST. Some smoke harder as you press them, some forget the thing is alight, some put it out and light another. That is habit, and tells you how they are bearing up, not what they are.',
    ],
  },
  {
    title: '8. Verdict',
    points: [
      'Call it when you are sure, or when the question budget runs out. Fewer questions score higher.',
      'A wrong call costs more than a right one earns. Retiring a human costs the most.',
      'Read the case file afterwards. It goes through the interview question by question: what the pupil, the flush and the flicker did each time, which way each reading pointed, and where the clearest moment was.',
    ],
  },
  {
    title: 'Your desk',
    points: [
      'Each panel has a button in its title bar that folds it down to that bar, out of the way of the room, and brings it back. Folded, the file still shows who is in the chair and how they are bearing up, and you can still ask from the interview panel.',
      '1 the room, 2 the monitor close up, 3 the scope; Esc comes back to the room. F fills the whole screen.',
      'F4 (or H) puts the panels away and leaves the picture; the same key brings them back.',
      "At the scope, R puts the machine's reticle on the picture or takes it off. Its brackets close on the ring when the lens has found its focus; the broken ring rides on the iris, marked in hours; the caliper sits on the pupil's edge, with its width beside it in millimetres; the rule under the ring is a centimetre at the eye.",
    ],
  },
  {
    title: 'Difficulty',
    points: [
      'Low: crude replicants, and the machine reads out latency and response deltas for you.',
      'Middle: better replicants, latency readout only.',
      'High: the most advanced models, more difficult subjects, fewer questions, and raw traces only. The red display shows just the question count.',
      'A replicant that knows what it is may work on you: that you look familiar, that the two of you have met, that you are of one batch and have only forgotten. The crude ones do it often and badly, and it is as good as a confession. The better the make, the less of it there is. The best, the Nexus-6, says one light thing once that could mean anything, and an angry person may throw the test back at you too and mean nothing by it. Whether any of them is right about you is not something this manual can tell you.',
    ],
  },
];
