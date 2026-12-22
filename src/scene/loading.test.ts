import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOADING, barAt, said, shaderWeight, shadersDone, whenBuilt } from './loading';

describe('the loading bar', () => {
  it('is on the page before any of the game has arrived', () => {
    const page = readFileSync('index.html', 'utf8');
    // the bar, what is said under it, and the game's name, all in the page itself
    for (const part of ['id="loading"', 'id="loading-fill"', 'id="loading-said"', 'VOIGHT-KALLMPFF'])
      expect(page).toContain(part);
    // and before the game's own script in it
    expect(page.indexOf('id="loading"')).toBeLessThan(page.indexOf('src="/src/main.ts"'));
    // it is over everything, and its light is moved by the browser, so that it goes on while the page is busy
    expect(page).toMatch(/#loading \{[^}]*z-index: 50;/);
    expect(page).toMatch(/#loading-bar::after \{[^}]*animation: loading-goes/);
  });

  it('is started through by the game, which builds its shaders before it asks for a picture', () => {
    const main = readFileSync('src/main.ts', 'utf8');
    const starts = main.slice(main.indexOf("const loading = new LoadingScreen(document.getElementById('loading'));"));
    // the shaders are set building, waited for with the page left free, and only then is the first picture drawn
    expect(starts.indexOf('warmUp();')).toBeGreaterThan(0);
    expect(starts.indexOf('warmUp();')).toBeLessThan(starts.indexOf('void whenBuilt('));
    expect(starts.indexOf('void whenBuilt(')).toBeLessThan(starts.indexOf('requestAnimationFrame(frame);'));
    // (nothing else starts the pictures)
    expect(main.match(/^requestAnimationFrame\(frame\);/gm)).toBeNull();
    // and the screen is taken away once there have been pictures
    expect(main).toContain('if (frameIndex === 3) loading.done();');
  });

  it('counts a large shader for far more than a small one', () => {
    // the eye's is some 200 thousand characters, and the rest some 75 of 20 thousand or so: it is most of the wait
    const eyes = 2 * shaderWeight(198000);
    const rest = 73 * shaderWeight(18000);
    expect(eyes / (eyes + rest)).toBeGreaterThan(0.6);
    expect(shaderWeight(0)).toBeGreaterThan(0);
  });

  it('goes up as shaders are done, creeps while a big one builds, and is not full until all are', () => {
    const weights = [1, 1, 8];
    expect(shadersDone(weights, [false, false, false], 0)).toBe(0);
    expect(shadersDone(weights, [true, true, false], 0)).toBeCloseTo(0.2, 9);
    expect(shadersDone(weights, [true, true, true], 0)).toBe(1);
    expect(shadersDone([], [], 5)).toBe(1);
    // with the big one still building it keeps moving, always forward, and never gets there
    let last = shadersDone(weights, [true, true, false], 0);
    for (let waited = 5; waited <= 1200; waited += 5) {
      const now = shadersDone(weights, [true, true, false], waited);
      expect(now).toBeGreaterThan(last - 1e-12);
      expect(now).toBeLessThan(1);
      last = now;
    }
    expect(last).toBeLessThanOrEqual(0.2 + 0.8 * LOADING.creeps);
    // (three minutes in, which is what the eye's takes from nothing, it is most of the way but plainly not done)
    const three = shadersDone(weights, [true, true, false], 180);
    expect(three).toBeGreaterThan(0.7);
    expect(three).toBeLessThan(0.95);
  });

  it('leaves room on the bar before the shaders and after them', () => {
    expect(barAt(0)).toBe(LOADING.built);
    expect(barAt(1)).toBeCloseTo(LOADING.shaders, 9);
    expect(LOADING.built).toBeGreaterThan(0.04); // (the page starts it at four in the hundred)
    expect(LOADING.shaders).toBeLessThan(1);
    expect(barAt(0.5)).toBeGreaterThan(barAt(0.25));
  });

  it('says how many are done, and after a few seconds that this is the long first time', () => {
    expect(said(7, 75, 1)).toBe('Preparing the picture: 7 of 75 shaders');
    expect(said(73, 75, 30)).toContain('73 of 75 shaders');
    expect(said(73, 75, 30)).toContain('first time');
  });

  it('waits for the shaders without holding the page, saying how it goes, and gives up in the end', async () => {
    // three shaders that are done after 1, 2 and 30 seconds
    let clock = 0;
    const due = [1, 2, 30];
    const shaders = due.map((at) => ({ ready: () => clock >= at, weight: at }));
    const told: number[] = [];
    let asks = 0;
    const took = await whenBuilt(
      shaders,
      (done) => told.push(done),
      () => clock,
      (again, ms) => {
        asks++;
        clock += ms / 1000;
        again();
      },
    );
    expect(took).toBeGreaterThanOrEqual(30);
    expect(took).toBeLessThan(30.2);
    expect(asks).toBeGreaterThan(250); // (asked ten times a second, each time handing the page back)
    for (let i = 1; i < told.length; i++) expect(told[i]).toBeGreaterThanOrEqual(told[i - 1] - 1e-12);
    expect(told[told.length - 1]).toBe(1);
    // and one that is never done does not keep the game shut for ever
    clock = 0;
    const never = await whenBuilt(
      [{ ready: () => false, weight: 1 }],
      () => undefined,
      () => clock,
      (again) => {
        clock += 5;
        again();
      },
    );
    expect(never).toBeGreaterThan(LOADING.waits);
    expect(never).toBeLessThan(LOADING.waits + 10);
  });
});
