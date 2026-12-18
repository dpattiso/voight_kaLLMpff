// The house rule, from the project's owner: no harm to children, and nothing in the repository that
// would not be wanted quoted in a screenshot. The game's own writing is held to it by the tests
// (server/server.test.ts). This is the same rule for what the model says, where that is kept: an
// interview taken down by the scripted examiner (sim/recorder.ts) goes into the repository too.

export const BANNED =
  /\b(kill\w*|murder\w*|dead|die[sd]?|dying|death|blood\w*|tortur\w*|suicid\w*|rape\w*|abus\w*|bab(y|ies)|infant\w*|toddler\w*|kids?|corpse\w*)\b/i;

/** Somebody speaking of their own childhood, which is the one thing let by (as it is in the question bank). */
const OWN_CHILDHOOD = /\b(when|since|as) (I was )?a kid\b/gi;

/** Whether something a subject said can be kept. */
export const keepable = (said: string): boolean => !BANNED.test(said.replace(OWN_CHILDHOOD, ''));
