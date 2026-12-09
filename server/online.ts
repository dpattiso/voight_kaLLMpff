import { lookup } from 'node:dns/promises';

// Is there an internet to ask the subject's questions over?
//
// The game's own server is on this machine, and answers whether or not there
// is a network beyond it; and a browser calls itself online whenever it has
// any network at all. So the only honest test is made here: can the name of
// the service the answers come from be looked up? It is tried, briefly, and
// the answer kept for a few seconds so that asking often costs nothing.

/** The host the answers come from. */
const HOST = 'api.anthropic.com';

export interface OnlineCheck {
  (): Promise<boolean>;
}

/**
 * resolve: looks the host up, failing if it cannot. keepMs: how long an answer is good for.
 * patienceMs: how long to wait for one. now: the clock (tests pass their own).
 */
export function makeOnlineCheck(
  resolve: (host: string) => Promise<unknown> = (host) => lookup(host),
  keepMs = 8000,
  patienceMs = 2500,
  now: () => number = () => Date.now(),
): OnlineCheck {
  let known: { online: boolean; at: number } | undefined;
  let asking: Promise<boolean> | undefined;
  return () => {
    if (known && now() - known.at < keepMs) return Promise.resolve(known.online);
    asking ??= (async () => {
      const online = await Promise.race([
        resolve(HOST),
        new Promise((_, fail) => setTimeout(() => fail(new Error('no answer')), patienceMs)),
      ]).then(
        () => true,
        () => false,
      );
      known = { online, at: now() };
      asking = undefined;
      return online;
    })();
    return asking;
  };
}

/** Whether the internet can be reached from this machine just now. */
export const isOnline = makeOnlineCheck();
