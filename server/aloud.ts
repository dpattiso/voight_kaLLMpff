// Words that are spelt one way and said two, written as they are to be said.
//
// The voice reads a word like "live" by its neighbours, and at the end of a phrase it reads it wrongly:
// "State where you live" came out with the "live" of a live wire, and "Close the door" with the "close" of
// close by. So before a line goes to the voice, such a word is spelt as it sounds, where the words round it
// say which it is. Where they do not, it is left as it was. Nobody sees this: what is on the screen, and what
// goes on file, is the line as it was written.

const set = (words: string) => new Set(words.split(' '));

/** Before "live": it is the one that is a live wire. */
const BEFORE_LIVE_WIRE = set(
  "a an the is are was were be been it's that's they're we're you're go goes going went gone real any some no more with not",
);
/** After it: the same. */
const AFTER_LIVE_WIRE = set(
  'wire wires round rounds ammunition feed show shows music fish animal animals bird birds bait broadcast broadcasts coals current one ones',
);
/** Before "lives": somebody does. */
const WHO_LIVES = set(
  'he she it who that nobody everybody somebody anybody everyone someone anyone still also mother father sister brother wife husband son daughter aunt uncle family friend',
);
/** After "Lives", where nobody is named: the same ("Lives over the shop"). */
const LIVES_WHERE = set('in on over above under behind near by at with alone here there down up');
/** After "close": it is what is done to a door. */
const CLOSED_THING = set('the a my your his her its our their it them that this these those');
/** Before it: it is not. */
const HOW_CLOSE = set(
  "too so very how that this as was were is are be been it's stood stand came come get got gets sit sat",
);
/** Before "close", with nothing after it: somebody does. */
const WHO_CLOSES = set("we they to don't doesn't didn't can't cannot will won't would must");
/** Before "read", with no s to it: it is done with. */
const WHO_READ = set('he she nobody everybody somebody everyone someone');
/** Before that again: it is not ("did she read"). */
const ASKS = set(
  "do did does don't didn't doesn't can could will would should may might must shall let make made makes hear heard watch and or",
);
/** In the same breath as "read": the same. */
const LONG_AGO =
  /\b(yesterday|once|ago|last (night|week|month|year|time)|whether (you|he|she|they|i) ever|if you ever)\b/i;
/** Before "read": it is still to be done, or is said rightly already. */
const TO_READ = set(
  "to can can't could couldn't will won't would wouldn't should shall may might must did didn't do don't does doesn't please and have has had having i've you've we've they've be been was were is are",
);

const WORD = /[A-Za-z]+(?:['’][A-Za-z]+)*/g;

/** A line as the voice is to be given it. */
export function aloud(line: string): string {
  const words = [...line.matchAll(WORD)].map((m) => ({
    at: m.index,
    word: m[0],
    as: m[0].toLowerCase().replace('’', "'"),
  }));
  /** The word that many places along, if nothing but a space stands between: '' if there is none. */
  const beside = (i: number, step: 1 | -1): string => {
    const [first, second] = step === 1 ? [words[i], words[i + 1]] : [words[i - 1], words[i]];
    if (!first || !second || /\S/.test(line.slice(first.at + first.word.length, second.at))) return '';
    return (step === 1 ? second : first).as;
  };
  /** The sentence that a place in the line is in. */
  const sentenceAt = (at: number) =>
    (/[^.?!]*$/.exec(line.slice(0, at))?.[0] ?? '') + (/^[^.?!]*/.exec(line.slice(at))?.[0] ?? '');
  let out = '';
  let done = 0;
  words.forEach(({ at, word, as }, i) => {
    const before = beside(i, -1);
    const after = beside(i, 1);
    let said: string | undefined;
    if (as === 'live') {
      if (!BEFORE_LIVE_WIRE.has(before) && !AFTER_LIVE_WIRE.has(after)) said = 'liv';
    } else if (as === 'lives') {
      if (WHO_LIVES.has(before) || (!before && LIVES_WHERE.has(after))) said = 'livz';
    } else if (as === 'close') {
      if (!HOW_CLOSE.has(before) && (CLOSED_THING.has(after) || WHO_CLOSES.has(before))) said = 'cloze';
    } else if (as === 'read') {
      const asked = i > 1 && ASKS.has(beside(i - 1, -1));
      if (!TO_READ.has(before) && !asked && (WHO_READ.has(before) || (before && LONG_AGO.test(sentenceAt(at)))))
        said = 'red';
    }
    if (said === undefined) return;
    out += line.slice(done, at) + said;
    done = at + word.length;
  });
  return out + line.slice(done);
}
