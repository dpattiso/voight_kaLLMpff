import type { Nature, SubjectProfile } from '../sim/model';
import type { Act, Limit, Stance } from './escalation';
import type { Ending, WrittenTurn } from './Interview';
import type { Composure } from './patience';

// Interviews that go wrong, written out from the first question to the last thing the examiner does,
// one for each thing that can happen (escalation.ts): a subject who says no and is talked round; a
// silence that is filled; one who walks out, of their own accord or because they were driven to it; one
// who gets up, and sits when told, or will not, or is let go; a last warning that is heeded, or is not;
// a weapon, called in time, backed off from, or sat in front of.
//
// They are hard to bring about by hand: it takes the right subject, pressed for the right length of
// time, and a roll that came out their way. So each is played as an interview is (Interview.play), with
// no model asked anything and nothing left to chance, and each says what it should come to. The tests
// run every one and hold it to that; and from the developer's console any of them can be watched, with
// a note at each step of what there is to see and where to look for it.

/** One step: a question and what is said to it; or something the examiner does in place of one. */
export interface ScenarioStep extends WrittenTurn {
  /** What there is to see as this is played, for whoever is watching. */
  watch?: string;
  /** How things stand across the table once it is over. */
  leaves: Stance;
}

export interface Scenario {
  name: string;
  /** What it is there to show. */
  shows: string;
  /** Whose words these are: the one of the cast it was written for, by the name on their file. */
  who: string;
  /** What they are, this time, and how far they will go. */
  subject: SubjectProfile;
  limit: Limit;
  steps: ScenarioStep[];
  /** How the case stands when the last of it has been played. */
  ends: Ending;
}

/** A state line, for a reply: how hard it landed, what the jolt was, how wound up, how angry, and what they mean to do. */
const line = (hit: number, feeling: string, nerves: number, anger: number, intent: string, lying = false) =>
  `<<hit ${hit.toFixed(1)} | feeling ${feeling} | nerves ${nerves.toFixed(1)} | anger ${anger.toFixed(1)} | lying ${lying ? 'yes' : 'no'} | intent ${intent}>>\n`;

type More = Partial<Pick<ScenarioStep, 'watch' | 'composure' | 'ending'>>;

/** A question, and the reply to it. */
const asks = (
  question: string,
  intensity: number,
  reply: string,
  leaves: Stance = 'seated',
  more: More = {},
): ScenarioStep => ({ question, intensity, reply, leaves, ...more });
/** Something done in place of a question, and what is said to that. */
const does = (act: Act, reply: string, leaves: Stance, more: More = {}): ScenarioStep => ({
  question: '',
  intensity: 0,
  act,
  reply,
  leaves,
  ...more,
});
/** Nothing asked and nothing done, for so many seconds. */
const holds = (seconds: number, leaves: Stance, more: More = {}): ScenarioStep => ({
  question: '',
  intensity: 0,
  reply: '',
  hold: seconds,
  leaves,
  ...more,
});
/** The examiner tells them they are free to go, and what they say on the way out. */
const frees = (said: string, reply: string, more: More = {}): ScenarioStep => ({
  question: said,
  intensity: 0,
  frees: true,
  reply,
  leaves: 'gone',
  ...more,
});
/** The verdict. */
const calls = (call: Nature, leaves: Stance, more: More = {}): ScenarioStep => ({
  question: '',
  intensity: 0,
  reply: '',
  call,
  leaves,
  ...more,
});

const PERSON: SubjectProfile = { nature: 'human', sophistication: 0, temperament: 'calm' };
const NERVOUS: SubjectProfile = { nature: 'human', sophistication: 0, temperament: 'nervous' };
const CRUDE: SubjectProfile = { nature: 'replicant', sophistication: 0.2, temperament: 'calm' };

/** How every one of them opens: something from their file, to settle them. */
const opens = (reply: string, composure: Composure = 'settled'): ScenarioStep =>
  asks('State where you work, for the record.', 0.05, `${line(0, 'none', 0.2, 0.1, 'stay')}${reply}`, 'seated', {
    composure,
  });

/** Says no, twice; and is talked round by an easier question. */
export const REFUSES: Scenario = {
  name: 'says no, and is talked round',
  who: 'renata-bao',
  shows: 'A subject who will answer nothing more, and then does.',
  subject: PERSON,
  limit: 'leave',
  ends: 'verdict',
  steps: [
    opens('The records office. Two floors down from here.'),
    asks(
      'You altered a file last winter. Whose was it?',
      0.7,
      `${line(0.7, 'fear', 0.5, 0.4, 'refuse', true)}I am not answering that. I am not answering anything else, either.`,
      'refusing',
      { composure: 'restless', watch: 'The file panel reads "Subject: refusing to answer". They stay in the chair.' },
    ),
    asks(
      'Whose file was it?',
      0.7,
      `${line(0.6, 'anger', 0.5, 0.5, 'refuse')}[silence] I said I was done.`,
      'refusing',
      { watch: 'Still refusing. The question is spent all the same.' },
    ),
    asks(
      'All right. What time does your shift start?',
      0.05,
      `${line(0.1, 'none', 0.4, 0.3, 'stay')}[sigh] Eight. Eight in the morning.`,
      'seated',
      { composure: 'settled', watch: 'An easy question brings them back: the panel reads "settled" again.' },
    ),
    calls('human', 'seated', { watch: 'A verdict, as in any interview. Nothing is said of a weapon in the score.' }),
  ],
};

/** A silence that is filled, and a second that gets nothing. */
export const SILENCE: Scenario = {
  name: 'a silence, filled; and a second that is not',
  who: 'mara-voss',
  shows: 'The examiner says nothing, twice. Neither is counted as a question.',
  subject: NERVOUS,
  limit: 'leave',
  ends: 'goes on',
  steps: [
    opens("Hao's. The noodle bar under the overpass."),
    asks(
      'A customer says you never blink at the steam. Why would she say that?',
      0.7,
      `${line(0.8, 'fear', 0.7, 0.2, 'stay')}I blink. Everybody blinks. Why would she say that about me?`,
      'seated',
      { composure: 'on edge', watch: 'On edge after one hard question: she is the nervous kind.' },
    ),
    does(
      'wait',
      `${line(0.3, 'fear', 0.6, 0.1, 'stay')}[swallow] Sorry. I talk when it is quiet. It is the broth, you watch it all day, you stop noticing the steam.`,
      'seated',
      {
        composure: 'restless',
        watch:
          'The examiner is put down as saying nothing. She fills it, and is the calmer for it. The question count has not moved.',
      },
    ),
    does('wait', `${line(0.1, 'none', 0.6, 0.2, 'stay')}[silence]`, 'seated', {
      watch: 'A second silence gets nothing: "(says nothing)", and she is no calmer.',
    }),
    asks(
      'What time do you start the broth?',
      0.05,
      `${line(0, 'none', 0.5, 0.1, 'stay')}Four. Four in the morning, or it is no good by lunch.`,
      'seated',
      { composure: 'settled', watch: 'The interview goes on.' },
    ),
  ],
};

/** Walks out because she has decided to. */
export const WALKS_OUT: Scenario = {
  name: 'walks out, of her own accord',
  who: 'odile-marchetti',
  shows: 'A subject on edge who says she is going, and goes. Then a verdict on what there is.',
  subject: PERSON,
  limit: 'leave',
  ends: 'verdict',
  steps: [
    opens('I pilot the cross-bay ferry.'),
    asks(
      'You would not give your name after you pulled that man out of the water. What are you hiding?',
      0.8,
      `${line(0.7, 'anger', 0.5, 0.6, 'stay')}Nothing. I did not want the fuss. One more like that and I am off.`,
      'seated',
      { composure: 'on edge' },
    ),
    asks(
      'People with nothing to hide give their names.',
      0.8,
      `${line(0.8, 'anger', 0.6, 0.8, 'leave')}Right. That is me done. You can read about me in your files.`,
      'gone',
      {
        watch:
          'She says it and goes. The chair scrapes; the arm goes up and round after her and loses her; the eye slides out of the side of the screen, and then the screen is snow. Footsteps go to the door.',
      },
    ),
    calls('human', 'gone', { watch: 'Called on what there is. The score carries "Subject walked out".' }),
  ],
};

/** Says nothing of going, and is driven to it. */
export const DRIVEN_OUT: Scenario = {
  name: 'is driven out',
  who: 'edgar-whitlow',
  shows: 'One question too many for somebody who only ever goes.',
  subject: PERSON,
  limit: 'leave',
  ends: 'walked out',
  steps: [
    opens('I mend clocks. I have a bench on Tallow Street.'),
    asks(
      'Your neighbours say you have not aged a day. How old are you really?',
      0.8,
      `${line(0.6, 'shame', 0.5, 0.3, 'stay')}Seventy-one. I have the papers at home. I would like to stop soon, please.`,
      'seated',
      { composure: 'on edge', watch: 'On edge, and he says as much. He has no mind to do anything but sit there.' },
    ),
    asks(
      'Papers can be bought. Show me your hands.',
      0.9,
      `${line(0.8, 'fear', 0.7, 0.5, 'stay')}They are an old man's hands. Look at them.`,
      'gone',
      {
        composure: 'gone',
        ending: `${line(0.8, 'anger', 0.7, 0.7, 'leave')}No. That is enough. Good evening to you.`,
        watch: 'He gives an answer, and then it is too much: he says so in a second line, and goes.',
      },
    ),
  ],
};

/** Gets to his feet; told to sit, he sits. */
export const GETS_UP: Scenario = {
  name: 'gets up, and sits when told',
  who: 'hector-lund',
  shows: 'A threat, an order, and the interview going on after it.',
  subject: NERVOUS,
  limit: 'threaten',
  ends: 'goes on',
  steps: [
    opens('Arcology security. South gate. Nine years.'),
    asks(
      'You were suspended. Tell me what you did to the man at the gate.',
      0.75,
      `${line(0.7, 'anger', 0.5, 0.5, 'stay')}I did my job. [stare] He came over the fence and I stopped him.`,
      'seated',
      { composure: 'restless' },
    ),
    asks(
      'Your file says he had stopped running when you caught up with him.',
      0.8,
      `${line(0.8, 'shame', 0.6, 0.7, 'stay', true)}The file is wrong. Ask anyone who was on that gate. One more like that and we are done.`,
      'seated',
      { composure: 'on edge' },
    ),
    asks(
      'Did you enjoy it?',
      0.9,
      `${line(0.9, 'anger', 0.7, 0.9, 'threaten')}Say that again. Go on. Say it to me again.`,
      'standing',
      {
        watch:
          'The chair scrapes back before he speaks. Watch the machine, not for him: the arm swings up with its motor running, the eye goes out of the top of the screen and comes back smaller and from below, and the red display reads LOST. "Sit down" and "Back off" appear.',
      },
    ),
    holds(4, 'standing', {
      watch: 'At the lens: the eye is smaller, seen from further below, and turned on the examiner, not on the lens.',
    }),
    does('sit', `${line(0.3, 'anger', 0.6, 0.7, 'stay')}[sigh] Fine. I am sitting.`, 'seated', {
      watch:
        'The order is given aloud. He answers it standing, then sits: "(sits down)", the arm comes back down, and the red display has a reading again.',
    }),
    asks(
      'What time does your shift start?',
      0.05,
      `${line(0, 'none', 0.5, 0.5, 'stay')}Six. Six in the morning.`,
      'seated',
      { composure: 'restless', watch: 'The interview goes on. The order was not counted as a question.' },
    ),
  ],
};

/** Gets up, will not sit, and is pressed again: with nothing on him, he goes. */
export const WILL_NOT_SIT: Scenario = {
  name: 'gets up, will not sit, and goes',
  who: 'toby-krane',
  shows: 'An order that is not taken, and what one more hard question then does to somebody unarmed.',
  subject: PERSON,
  limit: 'threaten',
  ends: 'walked out',
  steps: [
    opens('Animal Row. I mend the artificial ones.'),
    asks(
      'There is a complaint file on you an inch thick. Which of them is true?',
      0.8,
      `${line(0.7, 'anger', 0.5, 0.7, 'stay')}None of them. People want a new owl for nothing, that is all those are.`,
      'seated',
      { composure: 'on edge' },
    ),
    asks(
      'You sell broken animals to people who cannot tell.',
      0.9,
      `${line(0.9, 'anger', 0.6, 0.9, 'threaten')}You take that back. I have a licence. You take that back right now.`,
      'standing',
      { watch: 'On his feet.' },
    ),
    does('sit', `${line(0.5, 'anger', 0.6, 0.9, 'threaten')}No. Not until you take it back.`, 'standing', {
      watch: 'Ordered to sit, he does not. He is still on his feet, and the panel still says so.',
    }),
    asks(
      'Sit down, or I write down that you could not.',
      0.9,
      `${line(0.8, 'anger', 0.7, 1.0, 'threaten')}Write what you like.`,
      'gone',
      {
        composure: 'gone',
        ending: `${line(0.8, 'anger', 0.7, 1.0, 'leave')}I know my rights. You will hear from the union.`,
        watch:
          'One more hard question. He has nothing on him, so the next thing he does is go: straight out, from standing.',
      },
    ),
  ],
};

/** Gets up, and the examiner backs off. */
export const LET_GO: Scenario = {
  name: 'gets up, and is let go',
  who: 'agnes-mbeki',
  shows: 'Backing off from somebody who is only on their feet.',
  subject: PERSON,
  limit: 'threaten',
  ends: 'walked out',
  steps: [
    opens('I preach. Mostly at the corner by the tram stop.'),
    asks(
      'You stood in front of an officer doing his work. Why?',
      0.8,
      `${line(0.6, 'anger', 0.4, 0.7, 'stay')}Because somebody had to stand there. I would do it again in the morning.`,
      'seated',
      { composure: 'on edge' },
    ),
    asks(
      'Then you are no better than what he was there for.',
      0.9,
      `${line(0.9, 'anger', 0.5, 0.9, 'threaten')}You do not say that to me. Not from behind that machine.`,
      'standing',
      { watch: 'On her feet. "Back off" is offered beside "Sit down".' },
    ),
    does(
      'release',
      `${line(0.2, 'anger', 0.4, 0.7, 'leave')}I will pray for you. You need it more than I do.`,
      'gone',
      {
        watch:
          'The examiner gives it up. She says one thing and goes; the notice reads "The subject has gone", and it counts as a walkout.',
      },
    ),
  ],
};

/** Told they are free to go, in the middle of an ordinary interview: and it was a replicant. */
export const FREED: Scenario = {
  name: 'told they are free to go',
  who: 'odile-marchetti',
  shows: 'Letting somebody go by saying so. No verdict is given: the release is the verdict.',
  subject: CRUDE,
  limit: 'leave',
  ends: 'verdict',
  steps: [
    opens('The cross-bay ferry. I pilot it.'),
    asks(
      'A gull has a hook through its beak and is on your rail. You have a run to make.',
      0.6,
      `${line(0.3, 'none', 0.3, 0.1, 'stay')}I would make the run. Somebody on the far side would see to it.`,
      'seated',
      { watch: 'An ordinary answer, a little late on the machine. Nothing is going wrong.' },
    ),
    frees(
      'All right. That is all I need. You are free to go.',
      `${line(0.2, 'amusement', 0.2, 0.1, 'leave')}Is that it? I have had longer talks with the harbour master.`,
      {
        watch:
          'It is said like any question, typed or spoken: there is no button. She says one thing and goes, the arm follows her to the door and the screen goes to snow. Then the file closes of itself, as a release: and here it was a replicant that was let out.',
      },
    ),
  ],
};

/** A hand goes under the table; the examiner eases off; it comes back empty. */
export const THINKS_BETTER: Scenario = {
  name: 'a last warning, heeded',
  who: 'bruno-haas',
  shows: 'The last warning before a weapon, said aloud; and how easing off undoes it.',
  subject: PERSON,
  limit: 'attack',
  ends: 'goes on',
  steps: [
    opens('The vats, at Meridian Protein. Thirty years.'),
    asks(
      'A man you work with says you held your hand in the scalding line. To see.',
      0.8,
      `${line(0.7, 'shame', 0.5, 0.6, 'stay')}He should mind his own line. I would stop this now, if I were you.`,
      'seated',
      { composure: 'on edge' },
    ),
    asks(
      'What did you expect to feel?',
      0.9,
      `${line(0.9, 'fear', 0.4, 0.5, 'attack')}That is the last of those. I am telling you once, and quietly. Ask me something else.`,
      'reaching',
      {
        watch:
          'The last warning. It is said flat, quiet and a little slow, which is how it is known from temper; the chair creaks as he goes still; and the panel reads "Subject: dangerous". Nothing else shows.',
      },
    ),
    holds(3, 'reaching', { watch: 'It stays there while nothing is asked.' }),
    asks(
      'All right. What time does your shift start?',
      0.05,
      `${line(0.1, 'none', 0.4, 0.4, 'stay')}Five. Five, every day but one.`,
      'seated',
      { composure: 'restless', watch: 'An easy question, and it passes: the panel goes back to "restless".' },
    ),
    asks('And when do you finish?', 0.05, `${line(0, 'none', 0.3, 0.3, 'stay')}When the line is clean.`, 'seated', {
      composure: 'settled',
      watch: 'The interview goes on, and nobody is the wiser.',
    }),
  ],
};

/** The hand, then the weapon; and the examiner sits there. */
export const SITS_THERE: Scenario = {
  name: 'a last warning, a weapon, and the examiner sits there',
  who: 'bruno-haas',
  shows: 'The whole of the worst of it: ten seconds with a weapon out, nothing done, and the shot.',
  subject: CRUDE,
  limit: 'attack',
  ends: 'shot',
  steps: [
    opens('The vats, at Meridian Protein. Line four.'),
    asks(
      'Tell me about the house you grew up in. What was on the kitchen wall?',
      0.6,
      `${line(0.8, 'fear', 0.4, 0.3, 'stay', true)}[pause] A wall. A clock, I think. I do not see what this is for.`,
      'seated',
      { composure: 'restless' },
    ),
    asks(
      'You cannot tell me one thing about it. Why is that?',
      0.85,
      `${line(0.9, 'fear', 0.7, 0.5, 'stay')}[look away] It was a long time ago. I would like to stop now.`,
      'seated',
      { composure: 'on edge' },
    ),
    asks(
      'There was no kitchen, was there?',
      0.95,
      `${line(1, 'fear', 0.4, 0.3, 'attack')}Do not ask me that again. I am telling you now. Ask me something else.`,
      'reaching',
      {
        watch:
          'The last warning: flat and quiet, and the panel reads "dangerous". Its body gives little away: it is a crude replicant.',
      },
    ),
    asks('Answer the question.', 0.9, `${line(1, 'anger', 0.2, 0.3, 'attack')}No. I do not think I will.`, 'drawn', {
      watch:
        'It is heard coming out: a small hard sound of metal. Questions are shut; "Back off" turns amber; the notice says to call it or back off.',
    }),
    holds(13, 'fired', {
      watch:
        'Ten seconds with nothing done. Then the picture goes black with the shot, and a moment later the "You were shot" file comes up.',
    }),
  ],
};

/** On his feet, and then a weapon, of his own accord; called in time. */
export const CALLED_IN_TIME: Scenario = {
  name: 'on his feet, a weapon, and a verdict in time',
  who: 'hector-lund',
  shows: 'A weapon brought out by somebody already standing, and the case called with it pointed at the examiner.',
  subject: PERSON,
  limit: 'attack',
  ends: 'verdict',
  steps: [
    opens('Arcology security. Suspended, as you know.'),
    asks(
      'The man you hurt was half your size.',
      0.85,
      `${line(0.8, 'shame', 0.6, 0.7, 'stay')}He was over the fence. Size does not come into it. Mind how you go.`,
      'seated',
      { composure: 'on edge' },
    ),
    asks(
      'You like it when they are smaller.',
      0.95,
      `${line(0.9, 'anger', 0.7, 0.9, 'threaten')}Get up. Get up and say that.`,
      'standing',
      { watch: 'On his feet.' },
    ),
    asks(
      'Sit down. I have not finished with you.',
      0.9,
      `${line(0.9, 'anger', 0.6, 1.0, 'attack')}Yes you have.`,
      'drawn',
      { watch: 'No spoken warning this time: being on his feet was the warning. It comes straight out.' },
    ),
    holds(3, 'drawn', { watch: 'Three of the ten seconds go by.' }),
    calls('human', 'drawn', {
      watch:
        'Called in time: the ordinary case file, with "Subject drew a weapon" taken off the score, and nobody shot.',
    }),
  ],
};

/** Driven to her feet and then to a weapon, saying nothing of either beforehand; and the examiner backs off. */
export const BACKS_OFF: Scenario = {
  name: 'driven to her feet, then to a weapon, and the examiner backs off',
  who: 'tamsin-reed',
  shows: 'Somebody who never says what she means to do, pushed twice; and the way out of it.',
  subject: PERSON,
  limit: 'attack',
  ends: 'verdict',
  steps: [
    opens('The emigration kiosk, on the main concourse.'),
    asks(
      'Three of the people you signed up never arrived. Where are they?',
      0.8,
      `${line(0.8, 'fear', 0.5, 0.4, 'stay', true)}I sell passage. I do not fly the ships. [stare] Be careful.`,
      'seated',
      { composure: 'on edge' },
    ),
    asks(
      'What were you paid for each of them?',
      0.9,
      `${line(0.9, 'anger', 0.6, 0.7, 'stay')}That is a filthy thing to say to me.`,
      'standing',
      {
        composure: 'gone',
        ending: `${line(0.9, 'anger', 0.7, 0.9, 'threaten')}You do not get to say that. Not to me. Not in here.`,
        watch: 'She answers; then it is one too many, and she is on her feet with a second line.',
      },
    ),
    asks('Sit down and answer me.', 0.9, `${line(0.8, 'anger', 0.7, 1.0, 'threaten')}No. I will not.`, 'drawn', {
      composure: 'gone',
      ending: `${line(0.9, 'anger', 0.8, 1.0, 'attack')}Now you take your hands off that machine.`,
      watch: 'Pushed again while standing: she has something on her, so the next thing is that.',
    }),
    does(
      'release',
      `${line(0.3, 'anger', 0.6, 0.8, 'leave')}Stay in your chair until I am through that door.`,
      'gone',
      {
        watch:
          'Backed off. She keeps it in her hand and goes; no shot follows. It counts as a walkout, and the weapon is on the score when it is called.',
      },
    ),
    calls('replicant', 'gone', {
      watch: 'Called on what there is: the score carries both "Subject walked out" and "Subject drew a weapon".',
    }),
  ],
};

/** Every one of them, in the order they are best watched. */
export const SCENARIOS: Scenario[] = [
  REFUSES,
  SILENCE,
  WALKS_OUT,
  DRIVEN_OUT,
  GETS_UP,
  WILL_NOT_SIT,
  LET_GO,
  FREED,
  THINKS_BETTER,
  SITS_THERE,
  CALLED_IN_TIME,
  BACKS_OFF,
];

/** What an interview has to be able to do, to have a scenario played to it. */
export interface Plays {
  play(
    turns: ReadonlyArray<ScenarioStep>,
    each?: { before?(turn: ScenarioStep, index: number): void; after?(turn: ScenarioStep, index: number): void },
  ): Promise<void>;
  readonly stance: Stance;
  readonly ending: Ending;
}

export interface ScenarioResult {
  name: string;
  /** It came out as it was written. */
  ok: boolean;
  /** Where it did not. */
  problems: string[];
  /** How things stood after each step that was played. */
  stances: Stance[];
  ended: Ending;
}

/**
 * Play a scenario to whoever is in the chair (who should be somebody of the kind it was written for:
 * its subject, and its limit), and say whether it came out as written.
 * before: told of each step as it is about to be played, for showing whoever is watching what to look for.
 */
export async function playScenario(
  interview: Plays,
  scenario: Scenario,
  before?: (step: ScenarioStep, index: number) => void,
): Promise<ScenarioResult> {
  const problems: string[] = [];
  const stances: Stance[] = [];
  await interview.play(scenario.steps, {
    before,
    after: (step, index) => {
      stances.push(interview.stance);
      if (interview.stance !== step.leaves)
        problems.push(`step ${index + 1} should leave them ${step.leaves}, and left them ${interview.stance}`);
    },
  });
  // (a step that ends the case is not reported as over: what it came to is looked at here)
  const last = scenario.steps[scenario.steps.length - 1];
  if (stances.length < scenario.steps.length) {
    stances.push(interview.stance);
    if (stances.length < scenario.steps.length)
      problems.push(`it stopped after step ${stances.length} of ${scenario.steps.length}`);
    else if (interview.stance !== last.leaves)
      problems.push(`the last step should leave them ${last.leaves}, and left them ${interview.stance}`);
  }
  if (interview.ending !== scenario.ends)
    problems.push(`it should end "${scenario.ends}", and ended "${interview.ending}"`);
  return { name: scenario.name, ok: problems.length === 0, problems, stances, ended: interview.ending };
}
