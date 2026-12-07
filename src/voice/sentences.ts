/** Shortest piece worth sending to a speech engine on its own. */
const MIN_CHUNK = 18;

/**
 * Split text that is still arriving into speakable pieces.
 *
 * Returns the complete sentences found so far and how many characters they
 * cover; the caller keeps the rest until more text arrives. With final set,
 * whatever remains is returned too. Very short sentences ("I...", "No.") are
 * kept attached to the one that follows so they are not spoken as fragments.
 * The pieces concatenate back to exactly the consumed text.
 */
export function takeSentences(text: string, final: boolean): { chunks: string[]; consumed: number } {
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
  return { chunks, consumed: start };
}
