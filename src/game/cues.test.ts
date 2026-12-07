import { describe, expect, it } from 'vitest';
import { normalizeCue, takeSegments } from './cues';

describe('takeSegments', () => {
  it('separates cues from speech in order', () => {
    const { segments, consumed } = takeSegments('[drag] Listen. [pause] It was my uncle, I think.', true);
    expect(segments).toEqual([
      { kind: 'cue', cue: 'drag' },
      { kind: 'speech', text: 'Listen. ' },
      { kind: 'cue', cue: 'pause' },
      { kind: 'speech', text: 'It was my uncle, I think.' },
    ]);
    expect(consumed).toBe('[drag] Listen. [pause] It was my uncle, I think.'.length);
  });

  it('waits for a cue that has not finished arriving', () => {
    const r = takeSegments('I would not know. [look aw', false);
    expect(r.segments).toEqual([{ kind: 'speech', text: 'I would not know. ' }]);
    expect(r.consumed).toBe('I would not know. '.length);
  });

  it('holds back an unfinished sentence until more arrives', () => {
    expect(takeSegments('[sigh] It was a long ti', false).segments).toEqual([{ kind: 'cue', cue: 'sigh' }]);
  });

  it('accepts the ways a model tends to phrase cues', () => {
    expect(normalizeCue('Looks away')).toBe('look away');
    expect(normalizeCue('takes a drag')).toBe('drag');
    expect(normalizeCue('sighs.')).toBe('sigh');
  });

  it('drops cues outside the list without speaking them', () => {
    const { segments } = takeSegments('Fine. [slams the table] Next question.', true);
    expect(segments).toEqual([
      { kind: 'speech', text: 'Fine. ' },
      { kind: 'cue', cue: null },
      { kind: 'speech', text: 'Next question.' },
    ]);
  });

  it('leaves brackets that are not cues alone', () => {
    const { segments } = takeSegments('Unit [14-B], third floor.', true);
    expect(segments.map((s) => (s.kind === 'speech' ? s.text : '')).join('')).toBe('Unit [14-B], third floor.');
  });

  it('covers the whole text exactly once across repeated calls', () => {
    const full = '[breath] Um. I think I would look at it first. [look down] Then I would go, sir.';
    let consumed = 0;
    const speech: string[] = [];
    for (let len = 5; len <= full.length; len += 7) {
      const r = takeSegments(full.slice(consumed, len), false);
      for (const s of r.segments) if (s.kind === 'speech') speech.push(s.text);
      consumed += r.consumed;
    }
    for (const s of takeSegments(full.slice(consumed), true).segments) if (s.kind === 'speech') speech.push(s.text);
    expect(speech.join('')).toBe('Um. I think I would look at it first. Then I would go, sir.');
  });
});
