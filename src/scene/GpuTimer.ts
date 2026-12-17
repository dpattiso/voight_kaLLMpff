// How long the graphics card takes over a picture.
//
// The browser will not say how busy the card is, and a card that is kept busy is the one thing in this
// game that heats a laptop: on the machine it was built on, a card held near its limit, with the voice
// being made at the same time, brought the processor down to a third of its speed, and everything
// stuttered. Whether pictures are arriving on time says nothing about it either: a card can deliver every
// one on time and still be working flat out between them.
//
// What it will say, where the driver allows (most desktop browsers), is how long the card spent on what it
// was asked to draw: a timer is started before a picture's drawing and stopped after, and the answer comes
// back a few pictures later. That is what the picture's sharpness is governed by (AdaptiveResolution.card).

/** What is used of a WebGL 2 context: so that a test can stand in for one. */
export interface TimerContext {
  getExtension(name: string): unknown;
  createQuery(): WebGLQuery | null;
  deleteQuery(query: WebGLQuery | null): void;
  beginQuery(target: number, query: WebGLQuery): void;
  endQuery(target: number): void;
  getQueryParameter(query: WebGLQuery, pname: number): unknown;
  getParameter(pname: number): unknown;
  readonly QUERY_RESULT: number;
  readonly QUERY_RESULT_AVAILABLE: number;
}

/** No more than this many answers are waited for at once: beyond that, pictures simply go untimed. */
const WAITING_MOST = 6;

export class GpuTimer {
  private readonly ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private readonly waiting: WebGLQuery[] = [];
  private timing: WebGLQuery | null = null;

  constructor(private readonly gl: TimerContext) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as GpuTimer['ext'];
  }

  /** Whether this card and browser will say how long drawing took. */
  get supported(): boolean {
    return !!this.ext;
  }

  /** A picture's drawing is about to begin. */
  begin(): void {
    if (!this.ext || this.timing || this.waiting.length >= WAITING_MOST) return;
    this.timing = this.gl.createQuery();
    if (this.timing) this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.timing);
  }

  /** And is over. */
  end(): void {
    if (!this.ext || !this.timing) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.waiting.push(this.timing);
    this.timing = null;
  }

  /**
   * The answers that have come in since this was last asked: milliseconds of the card's time, one for
   * each picture timed. (A timing the card says was interrupted, by the machine sleeping or the driver
   * being reset, is thrown away.)
   */
  take(): number[] {
    const out: number[] = [];
    if (!this.ext) return out;
    while (this.waiting.length) {
      const query = this.waiting[0];
      if (!this.gl.getQueryParameter(query, this.gl.QUERY_RESULT_AVAILABLE)) break;
      const spoiled = !!this.gl.getParameter(this.ext.GPU_DISJOINT_EXT);
      const nanoseconds = Number(this.gl.getQueryParameter(query, this.gl.QUERY_RESULT));
      this.gl.deleteQuery(query);
      this.waiting.shift();
      if (!spoiled && Number.isFinite(nanoseconds)) out.push(nanoseconds / 1e6);
    }
    return out;
  }
}
