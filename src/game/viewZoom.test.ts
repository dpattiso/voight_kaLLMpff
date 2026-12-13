import { describe, expect, it } from 'vitest';
import { PUSH, SETTLE, VIEWS, ZoomThrough } from './viewZoom';

const CLOSEST = { room: 1, monitor: 4, scope: 4.5 };
/** One notch of a mouse wheel, in or out. */
const IN = Math.exp(0.12),
  OUT = Math.exp(-0.12);

describe('zooming through from one view to the next', () => {
  it('zooms within a view as far as it goes, and stays in it', () => {
    const wheel = new ZoomThrough();
    let zoom = 1;
    for (let i = 0; i < 11; i++) {
      const turned = wheel.turn('monitor', zoom, CLOSEST.monitor, IN, i * 30, CLOSEST);
      expect(turned.to).toBeUndefined();
      zoom = turned.zoom;
    }
    expect(zoom).toBeGreaterThan(3.5);
    expect(zoom).toBeLessThanOrEqual(CLOSEST.monitor);
  });

  it('goes through to the next view in after a definite push against the stop, and starts there wide', () => {
    const wheel = new ZoomThrough();
    let notches = 0,
      turned = wheel.turn('monitor', CLOSEST.monitor, CLOSEST.monitor, IN, 0, CLOSEST);
    for (; !turned.to && notches < 20; notches++)
      turned = wheel.turn('monitor', turned.zoom, CLOSEST.monitor, IN, notches * 30, CLOSEST);
    expect(turned.to).toBe('scope');
    expect(turned.zoom).toBe(1);
    // a few notches: not the first touch, not a long grind
    expect(notches).toBeGreaterThanOrEqual(2);
    expect(notches).toBeLessThanOrEqual(5);
    expect(PUSH).toBeGreaterThan(0.25);
  });

  it('comes back out the same way, to the view before, as close as that goes', () => {
    const wheel = new ZoomThrough();
    let turned = { zoom: 1 } as ReturnType<ZoomThrough['turn']>;
    for (let i = 0; i < 20 && !turned.to; i++) turned = wheel.turn('scope', 1, CLOSEST.scope, OUT, i * 30, CLOSEST);
    expect(turned).toEqual({ zoom: CLOSEST.monitor, to: 'monitor' });
  });

  it('takes the room, which does not zoom, straight to the screen, and nothing further out than the room', () => {
    const wheel = new ZoomThrough();
    let turned = { zoom: 1 } as ReturnType<ZoomThrough['turn']>;
    for (let i = 0; i < 20 && !turned.to; i++) turned = wheel.turn('room', 1, CLOSEST.room, IN, i * 30, CLOSEST);
    expect(turned.to).toBe('monitor');
    const out = new ZoomThrough();
    for (let i = 0; i < 40; i++) expect(out.turn('room', 1, CLOSEST.room, OUT, i * 30, CLOSEST).to).toBeUndefined();
    const inward = new ZoomThrough();
    for (let i = 0; i < 40; i++)
      expect(inward.turn('scope', CLOSEST.scope, CLOSEST.scope, IN, i * 30, CLOSEST).to).toBeUndefined();
    expect(VIEWS).toEqual(['room', 'monitor', 'scope']);
  });

  it('does not run through two views on one spin of the wheel', () => {
    const wheel = new ZoomThrough();
    let view: (typeof VIEWS)[number] = 'room',
      zoom = 1,
      changes = 0;
    // a hard spin: forty notches in a third of a second
    for (let i = 0; i < 40; i++) {
      const turned = wheel.turn(view, zoom, CLOSEST[view], IN, i * 8, CLOSEST);
      zoom = turned.zoom;
      if (turned.to) {
        view = turned.to;
        changes++;
      }
    }
    expect(changes).toBe(1);
    expect(view).toBe('monitor');
    expect(SETTLE).toBeGreaterThan(300);
  });

  it('forgets a push that is not kept up: turned back, or the view changed by a key', () => {
    const wheel = new ZoomThrough();
    wheel.turn('monitor', CLOSEST.monitor, CLOSEST.monitor, IN, 0, CLOSEST);
    wheel.turn('monitor', CLOSEST.monitor, CLOSEST.monitor, IN, 30, CLOSEST);
    // back off a notch, then push again: it starts from nothing
    const back = wheel.turn('monitor', CLOSEST.monitor, CLOSEST.monitor, OUT, 60, CLOSEST);
    expect(back.to).toBeUndefined();
    expect(wheel.turn('monitor', back.zoom, CLOSEST.monitor, IN, 90, CLOSEST).to).toBeUndefined();
    const keyed = new ZoomThrough();
    for (let i = 0; i < 3; i++) keyed.turn('monitor', CLOSEST.monitor, CLOSEST.monitor, IN, i * 30, CLOSEST);
    keyed.reset();
    expect(keyed.turn('monitor', CLOSEST.monitor, CLOSEST.monitor, IN, 120, CLOSEST).to).toBeUndefined();
  });
});

describe('where a view starts, and the limits taken off', () => {
  const enter = { room: 1, monitor: 4, scope: 4.5 };
  it('goes into a view as far in as that view starts', () => {
    const zoom = new ZoomThrough();
    let got = zoom.turn('monitor', 4, 4, 1.3, 0, enter, { scope: 1.3 });
    for (let i = 1; i < 8 && !got.to; i++) got = zoom.turn('monitor', 4, 4, 1.3, i, enter, { scope: 1.3 });
    expect(got.to).toBe('scope');
    expect(got.zoom).toBe(1.3);
  });

  it("zooms out past a view's widest only when it is given a wider least", () => {
    expect(new ZoomThrough().turn('scope', 1, 4.5, 0.8, 0, enter).zoom).toBe(1);
    expect(new ZoomThrough().turn('scope', 1, 40, 0.8, 0, enter, {}, 0.12).zoom).toBeCloseTo(0.8, 9);
    expect(new ZoomThrough().turn('scope', 30, 40, 2, 0, enter, {}, 0.12).zoom).toBe(40);
  });
});
