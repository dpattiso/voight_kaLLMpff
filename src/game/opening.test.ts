import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { leavesTheOpening, showsTheOpening } from './opening';

describe('the opening', () => {
  it('is shown when the game is launched, and not when it is being built', () => {
    expect(showsTheOpening(new URLSearchParams(''))).toBe(true);
    expect(showsTheOpening(new URLSearchParams('?view=scope'))).toBe(true);
    expect(showsTheOpening(new URLSearchParams('?debug'))).toBe(false);
    expect(showsTheOpening(new URLSearchParams('?debug&bare&view=scope'))).toBe(false);
    // it can be asked for while building, and done without when not
    expect(showsTheOpening(new URLSearchParams('?debug&intro=1'))).toBe(true);
    expect(showsTheOpening(new URLSearchParams('?intro=0'))).toBe(false);
  });

  it('is left by any key', () => {
    for (const key of [' ', 'Enter', 'Escape', 'a', 'Z', '1', 'ArrowLeft', 'Backspace', '/'])
      expect(leavesTheOpening({ key })).toBe(true);
  });

  it('is not left by a key that is no key, nor by the browser’s own', () => {
    for (const key of [
      'Shift',
      'Control',
      'Alt',
      'Meta',
      'CapsLock',
      'Tab',
      'F5',
      'F11',
      'F12',
      'AudioVolumeUp',
      'Unidentified',
    ])
      expect(leavesTheOpening({ key })).toBe(false);
    // (reloading the page, or going to another window, is not leaving the opening)
    expect(leavesTheOpening({ key: 'r', ctrlKey: true })).toBe(false);
    expect(leavesTheOpening({ key: 'r', metaKey: true })).toBe(false);
    expect(leavesTheOpening({ key: 'Tab', altKey: true })).toBe(false);
  });

  it('arrives before the game does', () => {
    const page = readFileSync('index.html', 'utf8');
    const opening = page.indexOf('src="/src/opening.ts"'),
      game = page.indexOf('src="/src/main.ts"');
    expect(opening).toBeGreaterThan(0);
    expect(game).toBeGreaterThan(opening);
  });
});
