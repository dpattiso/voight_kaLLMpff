// The opening: a film, shown when the game is launched, over everything, while the game itself loads under it.
// It is the trial in intro/ taken a frame at a time (its ?capture) and kept in public/opening.mp4. Any key
// leaves it. When it is over, or left, it goes down into whatever the game has got to by then: its loading
// screen, or its title.
//
// A browser lets a page play no sound until it has been clicked on, or a key pressed in it. If the film may
// not be played with its sound at once, it is not played without: the page asks for a key first, and that key
// starts it.

/** Whether the opening is shown, by the page's address: not when building (?debug), unless it is asked for (&intro=1); and never with &intro=0. */
export function showsTheOpening(asked: URLSearchParams): boolean {
  const said = asked.get('intro');
  if (said !== null) return said !== '0';
  return !asked.has('debug');
}

/**
 * Whether a key that is pressed leaves the opening. Any key does: but not the keys that are no key at all
 * (shift and the like), nor the browser's own (the function keys, and anything pressed with control, alt or
 * the command key).
 */
export function leavesTheOpening(pressed: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}): boolean {
  if (pressed.ctrlKey === true || pressed.metaKey === true || pressed.altKey === true) return false;
  return !/^(Shift|Control|Alt|AltGraph|Meta|OS|Fn|FnLock|Hyper|Super|CapsLock|NumLock|ScrollLock|Tab|F\d+|ContextMenu|PrintScreen|Pause|Dead|Process|Unidentified|Audio\w*|Media\w*|Launch\w*|Brightness\w*|Browser\w*)$/.test(
    pressed.key,
  );
}

/** How long the film takes to go down when it has run out, and when it is left by a key (seconds). */
const GOES_DOWN = { over: 0.9, left: 0.45 };

/** Puts the opening up, if it is to be shown: called as the page starts, before the game has arrived. */
export function showTheOpening(): void {
  if (!showsTheOpening(new URLSearchParams(window.location.search))) return;
  const root = document.createElement('div');
  root.id = 'opening';
  // (over everything: the game's own loading screen is at 50)
  root.style.cssText =
    'position:fixed;inset:0;z-index:60;background:#000;display:flex;align-items:center;justify-content:center;cursor:none';
  const film = document.createElement('video');
  film.src = `${import.meta.env.BASE_URL}opening.mp4`;
  film.preload = 'auto';
  film.playsInline = true;
  film.disablePictureInPicture = true;
  film.style.cssText =
    'width:100%;height:100%;object-fit:contain;background:#000;opacity:0;transition:opacity 0.3s ease';
  const words = document.createElement('div');
  words.setAttribute('role', 'status');
  words.style.cssText =
    "position:absolute;left:0;right:0;bottom:7vh;text-align:center;color:#6f9a9b;font:12px/1.4 'Courier New',ui-monospace,monospace;" +
    'letter-spacing:0.3em;text-indent:0.3em;opacity:0;transition:opacity 0.8s ease;pointer-events:none';
  root.append(film, words);
  document.body.append(root);

  let playing = false,
    gone = false;
  /** Keys that were pressed for the opening, until they are let go: the game does not hear of their letting go either. */
  const held = new Set<string>();
  const say = (said: string, bright: boolean) => {
    words.textContent = said;
    words.style.color = bright ? '#bfe9e6' : '#6f9a9b';
    words.style.opacity = said ? '1' : '0';
  };

  /** The film goes down, and its sound with it, and the page is the game's. */
  const leave = (over: number) => {
    if (gone) return;
    gone = true;
    say('', false);
    root.style.pointerEvents = 'none';
    root.style.transition = `opacity ${over}s ease`;
    root.style.opacity = '0';
    const from = performance.now(),
      loud = film.volume;
    const quieter = () => {
      const left = 1 - Math.min((performance.now() - from) / 1000 / Math.max(over, 0.01), 1);
      film.volume = loud * left;
      if (left > 0) requestAnimationFrame(quieter);
    };
    requestAnimationFrame(quieter);
    window.setTimeout(
      () => {
        film.pause();
        film.removeAttribute('src');
        film.load();
        root.remove();
        window.removeEventListener('keydown', pressed, true);
        // (the letting go of the key that left it is kept from the game too: so that listener is left a moment longer)
        window.setTimeout(() => window.removeEventListener('keyup', letGo, true), 2000);
      },
      over * 1000 + 50,
    );
  };

  /** The film is started, with its sound: at once if the browser allows, and otherwise on the first key or click. */
  const play = () => {
    film.muted = false;
    film
      .play()
      .then(() => {
        playing = true;
        film.style.opacity = '1';
        // (how to leave it is said for a few seconds, and then the picture is left to itself)
        say('ANY KEY SKIPS', false);
        window.setTimeout(() => {
          if (!gone) say('', false);
        }, 4500);
      })
      .catch((refused: unknown) => {
        // (not allowed its sound until the page has been touched: it waits to be. Anything else, and there is
        // no film to show: a file that is not there, or cannot be played.)
        if (refused instanceof DOMException && refused.name === 'NotAllowedError') say('PRESS ANY KEY', true);
        else leave(0);
      });
  };

  function pressed(key: KeyboardEvent): void {
    if (gone || !leavesTheOpening(key)) return;
    // (the game under it hears nothing of this)
    key.preventDefault();
    key.stopImmediatePropagation();
    held.add(key.code);
    if (key.repeat) return;
    if (playing) leave(GOES_DOWN.left);
    else play();
  }
  function letGo(key: KeyboardEvent): void {
    if (!held.delete(key.code)) return;
    key.preventDefault();
    key.stopImmediatePropagation();
  }
  window.addEventListener('keydown', pressed, true);
  window.addEventListener('keyup', letGo, true);
  // (a click starts it, if it is waiting to be started; and no click on it gets through to the game)
  for (const kind of ['pointerdown', 'pointerup', 'click', 'dblclick', 'contextmenu', 'wheel'] as const)
    root.addEventListener(kind, (touched) => {
      touched.stopPropagation();
      if (kind === 'contextmenu') touched.preventDefault();
      if (kind === 'pointerdown' && !playing && !gone) play();
    });
  film.addEventListener('ended', () => leave(GOES_DOWN.over));
  film.addEventListener('error', () => leave(0));
  play();
}
