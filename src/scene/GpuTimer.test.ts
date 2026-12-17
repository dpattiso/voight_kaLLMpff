import { describe, expect, it } from 'vitest';
import { GpuTimer, type TimerContext } from './GpuTimer';

/** A graphics context that answers each timing so many askings after it was made, with whatever a test says it took. */
function fake(supported = true, slow = 1) {
  const made: Array<{ id: number; asked: number; took: number }> = [];
  const state = { disjoint: false, begun: 0, ended: 0, deleted: 0, next: 5 };
  const gl: TimerContext = {
    QUERY_RESULT: 1,
    QUERY_RESULT_AVAILABLE: 2,
    getExtension: (name) =>
      supported && name === 'EXT_disjoint_timer_query_webgl2' ? { TIME_ELAPSED_EXT: 10, GPU_DISJOINT_EXT: 11 } : null,
    createQuery: () => {
      const q = { id: made.length, asked: 0, took: state.next };
      made.push(q);
      return q as unknown as WebGLQuery;
    },
    deleteQuery: () => void state.deleted++,
    beginQuery: () => void state.begun++,
    endQuery: () => void state.ended++,
    getQueryParameter: (query, pname) => {
      const q = query as unknown as (typeof made)[number];
      if (pname === 2) return ++q.asked > slow;
      return q.took * 1e6;
    },
    getParameter: () => state.disjoint,
  };
  return { gl, state, made };
}

describe('how long the graphics card took over a picture', () => {
  it('is asked for round each picture, and comes back a few pictures later', () => {
    const { gl, state } = fake();
    const timer = new GpuTimer(gl);
    expect(timer.supported).toBe(true);
    const got: number[] = [];
    for (let frame = 0; frame < 10; frame++) {
      got.push(...timer.take());
      state.next = 5 + frame;
      timer.begin();
      timer.end();
    }
    // (the first answers are a couple of pictures in coming; then one a picture, in order, in milliseconds)
    expect(got.length).toBeGreaterThanOrEqual(6);
    expect(got.slice(0, 3)).toEqual([5, 6, 7]);
    expect(state.begun).toBe(state.ended);
    expect(state.deleted).toBe(got.length);
  });

  it('never has more than a few answers outstanding, and never two timings open at once', () => {
    const { gl, state } = fake(true, 1e9);
    const timer = new GpuTimer(gl);
    for (let frame = 0; frame < 50; frame++) {
      timer.take();
      timer.begin();
      // (a second beginning before the end is not another timing)
      timer.begin();
      timer.end();
      timer.end();
    }
    expect(state.begun).toBeLessThanOrEqual(6);
    expect(state.ended).toBe(state.begun);
    expect(timer.take()).toEqual([]);
  });

  it('throws away a timing the card says was interrupted', () => {
    const { gl, state } = fake(true, 0);
    const timer = new GpuTimer(gl);
    timer.begin();
    timer.end();
    state.disjoint = true;
    expect(timer.take()).toEqual([]);
    state.disjoint = false;
    timer.begin();
    timer.end();
    expect(timer.take()).toEqual([5]);
  });

  it('says nothing, and asks nothing, where the browser will not tell', () => {
    const { gl, state } = fake(false);
    const timer = new GpuTimer(gl);
    expect(timer.supported).toBe(false);
    timer.begin();
    timer.end();
    expect(timer.take()).toEqual([]);
    expect(state.begun).toBe(0);
  });
});
