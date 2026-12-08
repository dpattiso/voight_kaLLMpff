/** Shortest piece worth sending to a speech engine on its own. */
const MIN_CHUNK = 18;

/** Shortest opening clause worth speaking ahead of the rest of its sentence. */
const MIN_CLAUSE = 22;

/**
 * Split text that is still arriving into speakable pieces.
 *
 * Returns the complete sentences found so far and how many characters they
 * cover; the caller keeps the rest until more text arrives. With final set,
 * whatever remains is returned too. Very short sentences ("I...", "No.") are
 * kept attached to the one that follows so they are not spoken as fragments.
 * The pieces concatenate back to exactly the consumed text.
 *
 * eager: nothing has been spoken yet, and the wait for the first sound is what
 * the listener feels most. So if no whole sentence is ready, the opening
 * clause (up to a comma, semicolon, colon or dash) is released by itself. It
 * costs a little in the rise and fall of the sentence and saves seconds.
 */
export function takeSentences(text: string, final: boolean, eager = false): { chunks: string[]; consumed: number } {
  const chunks: string[] = [];
  const boundary = /[.!?…]+["'”’)\]]*\s+/g;
  let start = 0;
  let match: RegExpExecArray | null;
  while ((match = boundary.exec(text)) !== null) {
    const end = match.index + match[0].length;
    if (end - start < MIN_CHUNK) continue;      // too short: carry it into the next sentence
    chunks.push(text.slice(start, end));
    start = end;
  }
  if (final && start < text.length) {
    chunks.push(text.slice(start));
    start = text.length;
  }
  if (eager && !chunks.length) {
    const clause = /[,;:—]\s+|\s[–-]\s/g;
    while ((match = clause.exec(text)) !== null) {
      const end = match.index + match[0].length;
      if (end < MIN_CLAUSE) continue;
      // only if a fair amount follows: no point splitting off most of a short sentence
      if (text.length - end >= 12) {
        chunks.push(text.slice(0, end));
        start = end;
      }
      break;
    }
  }
  return { chunks, consumed: start };
}
