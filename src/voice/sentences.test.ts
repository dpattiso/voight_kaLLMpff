import { describe, expect, it } from 'vitest';
import { takeSentences } from './sentences';

describe('takeSentences', () => {
  it('returns only complete sentences while text is still arriving', () => {
    const r = takeSentences('I kept a goldfish for eleven years. It waited at the gla', false);
    expect(r.chunks).toEqual(['I kept a goldfish for eleven years. ']);
    expect(r.consumed).toBe('I kept a goldfish for eleven years. '.length);
  });

  it('returns the remainder once the text is final', () => {
    const r = takeSentences('It waited at the glass every evening', true);
    expect(r.chunks).toEqual(['It waited at the glass every evening']);
  });

  it('keeps short fragments attached to the next sentence', () => {
    const r = takeSentences('I... sorry, could you say that again? No. I do not know what you mean. ', false);
    expect(r.chunks).toEqual(['I... sorry, could you say that again? ', 'No. I do not know what you mean. ']);
  });

  it('never loses or duplicates text', () => {
    const text = 'Um. I think I would look at it first! Would it fly? "Maybe." Then I would go, sir. And';
    for (const final of [false, true]) {
      const r = takeSentences(text, final);
      expect(r.chunks.join('')).toBe(text.slice(0, r.consumed));
      if (final) expect(r.consumed).toBe(text.length);
    }
  });

  it('returns nothing for an unfinished first sentence', () => {
    expect(takeSentences('Listen, I have told this story', false)).toEqual({ chunks: [], consumed: 0 });
  });
});
