import { describe, expect, it } from 'vitest';
import { CONVERSATIONS } from '../src/sim/conversations';
import { QUESTION_BANK } from '../src/game/questions';
import { CHARACTERS } from './characters';
import { aloud } from './aloud';

describe('words spelt one way and said two', () => {
  it('has the examiner ask where somebody lives, not whether they are on the air', () => {
    expect(aloud('State your full name and where you live, for the record.')).toBe(
      'State your full name and where you liv, for the record.',
    );
  });

  it('spells them as they are to be said, where the words round them say which it is', () => {
    const said: [string, string][] = [
      ['That is where I live.', 'That is where I liv.'],
      ['It’s where we all live now.', 'It’s where we all liv now.'],
      ['Nobody lives there. He lives.', 'Nobody livz there. He livz.'],
      ['Lives over the shop.', 'livz over the shop.'],
      ['Close the door.', 'cloze the door.'],
      ['We close early.', 'We cloze early.'],
      ['He read the letter.', 'He red the letter.'],
      ['I read it yesterday.', 'I red it yesterday.'],
      [
        'Someone asks whether you ever read their private diary.',
        'Someone asks whether you ever red their private diary.',
      ],
    ];
    for (const [written, spoken] of said) expect(aloud(written)).toBe(spoken);
  });

  it('leaves them alone where they are the other word, or could be either', () => {
    for (const line of [
      'A live wire. We go live at nine. Live music.',
      'Nine lives. It saved lives. Our lives.',
      'He stood close to me. Too close. That was close. A close friend.',
      'Do you read? I like to read. I have read it. Did she read it once?',
      'I read a lot.',
      'Alive, lived, living, closed, reader.',
    ])
      expect(aloud(line)).toBe(line);
  });

  it('changes nothing else that the examiner has to say', () => {
    const lines = [
      ...QUESTION_BANK.map((q) => q.text),
      ...CHARACTERS.flatMap((c) => c.interview),
      ...CONVERSATIONS.flatMap((c) => c.turns.map((t) => t.question)),
    ];
    const changed = [...new Set(lines)].filter((line) => aloud(line) !== line);
    expect(changed).toHaveLength(2);
  });
});
