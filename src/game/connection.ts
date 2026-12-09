// Whether there is an internet to put questions over.
//
// The subject's answers come from a service on the internet. With no connection
// a question would go nowhere, so the examiner is not let put one: the cards,
// the box and the microphone are shut until the connection is back. (A verdict
// can still be given on what has been heard.)
//
// A browser's own word for it ("online") only means the machine is on some
// network. So when the browser says it is online the game's server is asked
// whether the internet itself can be reached, now and then and whenever the
// browser's word changes; when the browser says it is offline, that is believed
// at once.

export interface ConnectionMeans {
  /** The browser's own word for it. */
  browserOnline(): boolean;
  /** Ask the game's server whether the internet can be reached. Rejects if the server cannot be asked. */
  reachable(): Promise<boolean>;
  /** Be told when the browser's word changes. */
  listen(changed: () => void): void;
  /** Call back every so often. */
  every(ms: number, tick: () => void): void;
}

const browserMeans = (): ConnectionMeans => ({
  browserOnline: () => navigator.onLine,
  reachable: async () => {
    const res = await fetch('/api/online', { cache: 'no-store' });
    if (!res.ok) throw new Error(`Request failed (${res.status})`);
    return ((await res.json()) as { online?: boolean }).online === true;
  },
  listen: (changed) => {
    window.addEventListener('online', changed);
    window.addEventListener('offline', changed);
  },
  every: (ms, tick) => void window.setInterval(tick, ms),
});

/** How often the connection is looked at again, in milliseconds. */
export const CHECK_EVERY = 12_000;

export class Connection {
  /** Whether questions can be put, as far as is known. Taken to be so until found otherwise. */
  online = true;

  /** changed: called whenever the connection is found to have gone, or come back. */
  constructor(
    private readonly changed: (online: boolean) => void,
    private readonly means: ConnectionMeans = browserMeans(),
  ) {
    means.listen(() => void this.check());
    means.every(CHECK_EVERY, () => void this.check());
    void this.check();
  }

  /** Look again, now. Resolves to whether there is a connection. */
  async check(): Promise<boolean> {
    let online = this.means.browserOnline();
    if (online) {
      try {
        online = await this.means.reachable();
      } catch {
        // the game's own server cannot be asked: then nothing can be asked of it
        online = false;
      }
    }
    if (online !== this.online) {
      this.online = online;
      this.changed(online);
    }
    return online;
  }
}
