import { describe, expect, it } from 'vitest';
import { makeOnlineCheck } from '../../server/online';
import { CHECK_EVERY, Connection, type ConnectionMeans } from './connection';

/** A browser and a server whose state the test sets. */
function world(start: { browser: boolean; internet: boolean; server?: boolean }) {
  const state = { server: true, ...start };
  const heard: boolean[] = [];
  let changed = () => {};
  let tick = () => {};
  let asked = 0;
  const means: ConnectionMeans = {
    browserOnline: () => state.browser,
    reachable: async () => {
      asked++;
      if (!state.server) throw new Error('no server');
      return state.internet;
    },
    listen: (fn) => (changed = fn),
    every: (ms, fn) => {
      expect(ms).toBe(CHECK_EVERY);
      tick = fn;
    },
  };
  const connection = new Connection((online) => heard.push(online), means);
  const settle = () => new Promise((r) => setTimeout(r, 0));
  return { state, heard, connection, settle, browserChanged: () => changed(), tick: () => tick(), asked: () => asked };
}

describe('the connection questions go over', () => {
  it('is taken to be there until found otherwise, and says nothing while it is', async () => {
    const w = world({ browser: true, internet: true });
    expect(w.connection.online).toBe(true);
    await w.settle();
    expect(w.connection.online).toBe(true);
    expect(w.heard).toEqual([]);
  });

  it('is gone at once when the browser says so, without asking anybody', async () => {
    const w = world({ browser: true, internet: true });
    await w.settle();
    const asked = w.asked();
    w.state.browser = false;
    w.browserChanged();
    await w.settle();
    expect(w.connection.online).toBe(false);
    expect(w.heard).toEqual([false]);
    expect(w.asked()).toBe(asked);
  });

  it('is gone when the browser has a network but the internet cannot be reached over it', async () => {
    const w = world({ browser: true, internet: false });
    await w.settle();
    expect(w.connection.online).toBe(false);
    expect(w.heard).toEqual([false]);
  });

  it("is gone when the game's own server cannot be asked", async () => {
    const w = world({ browser: true, internet: true, server: false });
    await w.settle();
    expect(w.connection.online).toBe(false);
  });

  it('is found to be back at the next look, and says so once', async () => {
    const w = world({ browser: true, internet: false });
    await w.settle();
    w.tick();
    await w.settle();
    expect(w.heard).toEqual([false]); // (still gone: nothing new to say)
    w.state.internet = true;
    w.tick();
    await w.settle();
    expect(w.connection.online).toBe(true);
    expect(w.heard).toEqual([false, true]);
    w.tick();
    await w.settle();
    expect(w.heard).toEqual([false, true]);
  });
});

describe("the server's own look at the internet", () => {
  it('goes by whether the name of the service can be looked up, and keeps the answer a few seconds', async () => {
    let up = true,
      looked = 0,
      clock = 0;
    const check = makeOnlineCheck(
      async () => {
        looked++;
        if (!up) throw new Error('ENOTFOUND');
      },
      8000,
      200,
      () => clock,
    );
    expect(await check()).toBe(true);
    up = false;
    clock = 5000;
    expect(await check()).toBe(true); // (the answer is still good)
    expect(looked).toBe(1);
    clock = 9000;
    expect(await check()).toBe(false);
    expect(looked).toBe(2);
    up = true;
    clock = 18000;
    expect(await check()).toBe(true);
  });

  it('does not wait for ever on a network that does not answer', async () => {
    const check = makeOnlineCheck(() => new Promise(() => {}), 8000, 30);
    const started = Date.now();
    expect(await check()).toBe(false);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('asks once for everyone who asks at the same moment', async () => {
    let looked = 0;
    const check = makeOnlineCheck(async () => {
      looked++;
      await new Promise((r) => setTimeout(r, 10));
    });
    const answers = await Promise.all([check(), check(), check()]);
    expect(answers).toEqual([true, true, true]);
    expect(looked).toBe(1);
  });
});
