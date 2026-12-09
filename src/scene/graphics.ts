// How much is asked of the graphics card. 'film' draws the room the way a film
// camera would have it: light that is traced through the haze, a lens with a
// depth of field, occlusion in the corners, grain. 'plain' leaves all that out,
// for a card that cannot keep up.

export type Graphics = 'film' | 'plain';
const KEY = 'vk-graphics';

/** The saved choice; 'film' unless the player picked otherwise, or the card is one that will not manage it. */
export function loadGraphics(
  gpu = '',
  storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage,
): Graphics {
  let saved: string | null = null;
  try {
    saved = storage?.getItem(KEY) ?? null;
  } catch {
    // storage is unavailable: go by the card
  }
  if (saved === 'film' || saved === 'plain') return saved;
  return /intel|swiftshader|llvmpipe|software/i.test(gpu) ? 'plain' : 'film';
}

export function saveGraphics(
  level: Graphics,
  storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage,
): void {
  try {
    storage?.setItem(KEY, level);
  } catch {
    // not saved: the choice lasts for this visit only
  }
}
