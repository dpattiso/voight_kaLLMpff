// Letting somebody go. The examiner can end an interview at any time by telling whoever is in the
// chair that they are free to go: said into the microphone or typed, like anything else. There is no
// button for it. They get up and leave, and the case is closed as a release: right if they were a
// person, and a replicant gone out of the door if they were not.
//
// So what the examiner says has to be read for it. Nearly nothing they say is a release, and it would
// be a poor thing to hold every question up while that is found out. So there are two readings. The
// first is loose and costs nothing (mightFree): it lets through anything that could be one. Only what
// it lets through is put to the model that rates questions, which says whether it is (the rating's
// release). The second reading here is strict (saysFreeToGo), and stands in for the model where there
// is none.

/** Could this be the examiner letting them go? Loose: it is only what decides whether to ask. */
export function mightFree(said: string): boolean {
  return LOOSE.test(said);
}

const LOOSE =
  /\b(free to (go|leave)|(can|may|could) (go|leave)\b|go home|let(ting)? you go|releas(e|ed|ing) you|(you are|you're|we are|we're|that is|that's|this is|i am|i'm) (all )?(done|finished|through|over)|that('s| is| will be) all|no (more|further) questions|off you go|get out of here|show yourself out|there('s| is) the door|interview is (over|finished|concluded)|test is (over|finished|concluded)|thank(s| you) for (your time|coming)|on your way|mind how you go|good ?night)/i;

/** What is plainly a release, said to them and meant. */
const PLAIN =
  /\b(you(?: are|'re| re)? free to (go|leave)|you (can|may) (go|leave)( now| home)?\b|you can go home|i(?: am|'m) (letting you go|releasing you)|you(?: are|'re) released|off you go|(we are|we're) (done|finished) here|(that is|that's|that will be) all,? (thank you|you (can|may) go)|no (more|further) questions[,.]? (you|thank))/i;
/** And what makes the same words a question, or a thing supposed: none of that lets anybody go. */
const SUPPOSED =
  /\?|\b(if|suppose|imagine|would you|do you think|when (can|may|do)|whether|before you (can|may)|until|not free|cannot go|can't go|may not go|not (yet )?(done|finished))\b/i;

/** Is the examiner telling them, plainly, that they are free to go? Strict: it stands in for the model. */
export function saysFreeToGo(said: string): boolean {
  return PLAIN.test(said) && !SUPPOSED.test(said);
}
