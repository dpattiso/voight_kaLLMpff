// The loading screen.
//
// The first time the game is opened in a browser (and again after any change to its shaders), the
// browser has to build every shader before there can be a picture, and the eye's is very large: a
// few minutes of work, and more on a laptop that has slowed itself to keep cool. Left to
// itself that was minutes of black screen with the page frozen, and nothing to say it was not
// broken. So the shaders are set building before the first picture is asked for, the page is left free
// while they build, and a bar says how far along they are. Once a browser has built them it keeps them,
// and the bar is gone in a second.
//
// The page puts the bar up itself (index.html), before any of the game has arrived, so that there is
// something to see from the first moment; the game takes it over when it starts.

/** How far along the bar stands at each stage (0..1): what is not shaders, and the shaders. */
export const LOADING = {
  /** Where it stands once the game's code is here and the room is built, and the shaders are still to build. */
  built: 0.12,
  /** And where it stands when they are all built, with only the first pictures left to draw. */
  shaders: 0.97,
  /**
   * How long a big shader is taken to need (seconds). While one is building nothing says how far along
   * it is: so the bar is crept toward what that shader is worth, quickly at first and ever more slowly,
   * and never all the way until it is done.
   */
  takes: 70,
  /** How much of a shader's worth the bar may creep before it is done. */
  creeps: 0.9,
  /** How often the shaders are asked whether they are done (ms). */
  asks: 100,
  /** The longest the bar waits for them (seconds). After that the game starts anyway, and builds what is left as it goes. */
  waits: 600,
};

/**
 * How much of the shaders' building is done, 0..1.
 * weights: how much work each is (a large shader is far more than its share: see shaderWeight).
 * ready: which are done. waited: how long they have been building, in seconds.
 */
export function shadersDone(weights: readonly number[], ready: readonly boolean[], waited: number): number {
  let all = 0,
    done = 0;
  weights.forEach((weight, i) => {
    all += weight;
    if (ready[i]) done += weight;
  });
  if (all <= 0) return 1;
  const crept = LOADING.creeps * (1 - Math.exp(-Math.max(waited, 0) / LOADING.takes));
  return (done + (all - done) * crept) / all;
}

/**
 * How much work a shader is to build, from how long it is. Not in proportion: one ten times as long is
 * far more than ten times the work, and the eye's, which is a seventh of all the game's shaders put
 * together, is most of the wait.
 */
export function shaderWeight(length: number): number {
  return Math.max(length, 1) ** 2;
}

/** Where the bar stands with this much of the shaders done. */
export function barAt(shaders: number): number {
  return LOADING.built + (LOADING.shaders - LOADING.built) * Math.min(Math.max(shaders, 0), 1);
}

/** What is said under the bar while the shaders build. */
export function said(ready: number, all: number, waited: number): string {
  const count = `Preparing the picture: ${ready} of ${all} shaders`;
  // (a wait this long is the first time, or the first since they changed: say so, and that it is the once)
  return waited < 4 ? count : `${count}. The first time takes a few minutes; after that it is quick.`;
}

/** The bar itself, as the page put it up (index.html). With no page (or no bar on it) all of this does nothing. */
export class LoadingScreen {
  private readonly fill: HTMLElement | null;
  private readonly words: HTMLElement | null;
  private at = 0;

  constructor(private readonly root: HTMLElement | null) {
    this.fill = root?.querySelector<HTMLElement>('#loading-fill') ?? null;
    this.words = root?.querySelector<HTMLElement>('#loading-said') ?? null;
  }

  /** Stand the bar here (0..1) and say this under it. It never goes back. */
  show(at: number, words: string): void {
    this.at = Math.max(this.at, Math.min(Math.max(at, 0), 1));
    if (this.fill) this.fill.style.width = `${(100 * this.at).toFixed(1)}%`;
    if (this.words && this.words.textContent !== words) this.words.textContent = words;
  }

  /** There is a picture: fill the bar, fade the screen out, and take it away. */
  done(): void {
    const root = this.root;
    if (!root || root.classList.contains('done')) return;
    this.show(1, 'Ready');
    root.classList.add('done');
    setTimeout(() => root.remove(), 700);
  }
}

/** A shader being built: whether it is done, and how much work it is. */
export interface Building {
  ready: () => boolean;
  weight: number;
}

/**
 * Wait for these shaders to be built, saying how it goes as it goes, without holding the page up.
 * Resolves with how long it took (seconds) once they are all done, or when it has waited as long as it will.
 * now: the time, in seconds. later: call this again after so many milliseconds.
 */
export function whenBuilt(
  shaders: readonly Building[],
  progress: (done: number, ready: number, waited: number) => void,
  now: () => number = () => performance.now() / 1000,
  later: (again: () => void, ms: number) => void = (again, ms) => void setTimeout(again, ms),
): Promise<number> {
  const began = now();
  const weights = shaders.map((shader) => shader.weight);
  return new Promise((resolve) => {
    const ask = () => {
      const ready = shaders.map((shader) => shader.ready());
      const waited = now() - began;
      const count = ready.filter(Boolean).length;
      progress(shadersDone(weights, ready, waited), count, waited);
      if (count === shaders.length || waited > LOADING.waits) resolve(waited);
      else later(ask, LOADING.asks);
    };
    ask();
  });
}
