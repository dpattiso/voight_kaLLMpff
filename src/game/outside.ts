// What goes on round the interview that the subject would notice as well as the examiner: the great
// craft that come to the windows, the police going by with their lamps on, the advertising airship,
// voices in the corridor.
//
// The page sees and hears all of it. Whoever plays the subject sees none of it unless told: so the
// page keeps a record (Witness), and sends what is on it along with each question (Noticed). The
// server turns that into a line for the actor (server/prompts.ts: aroundNote). Only kinds and
// numbers cross: the words are the server's own.

export const OUTSIDE_KINDS = ['hauler', 'barge', 'blimp', 'police', 'voices'] as const;
export type OutsideKind = (typeof OUTSIDE_KINDS)[number];

/** One thing noticed, as it stands when a question is put. */
export interface Noticed {
  kind: OutsideKind;
  /** Seconds since it began. */
  ago: number;
  /** Seconds it was (or will be) about for. Less than `ago`: it is over. */
  lasts: number;
  /** Which adverts: the barge's as its screen ran them (audio/adverts.ts: ADVERTS), or the airship's one (BLIMP). */
  adverts?: number[];
  /** The subject has not been told of it before. */
  fresh: boolean;
}

export const NOTICED = {
  /** No more than this many are sent with a question: the latest. */
  most: 6,
  /** The same kind of thing again within this many seconds is the same thing, still going on. */
  again: { hauler: 20, barge: 20, blimp: 5, police: 12, voices: 25 } satisfies Record<OutsideKind, number>,
  /** This long after it is over (seconds), it is too late to pass a remark on. */
  stale: 8,
  /** After this long (seconds) it is not worth remembering. */
  forgets: 1200,
  /** And no pass by the windows lasts longer than this, whatever it claims. */
  longest: 180,
};

/** The page's record of what has happened round the interview. clock: seconds, from anywhere. */
export class Witness {
  private seen: Array<{
    kind: OutsideKind;
    at: number;
    lasts: number;
    adverts?: number[];
    told: boolean;
    offered?: boolean;
  }> = [];

  constructor(private readonly clock: () => number) {}

  /** Something has begun (or, called again while it lasts, is still going on). */
  saw(kind: OutsideKind, lasts = 0, adverts?: number[]): void {
    const now = this.clock();
    for (let i = this.seen.length - 1; i >= 0; i--) {
      const last = this.seen[i];
      if (last.kind !== kind) continue;
      if (now - last.at < Math.max(NOTICED.again[kind], last.lasts)) {
        last.lasts = Math.max(last.lasts, now - last.at + lasts);
        for (const a of adverts ?? []) if (!last.adverts?.includes(a)) (last.adverts ??= []).push(a);
        return;
      }
      break;
    }
    this.seen.push({ kind, at: now, lasts, adverts: adverts?.slice(), told: false });
  }

  /** What to send with the question now being put. What is sent counts as told from then on. */
  report(): Noticed[] {
    const now = this.clock();
    this.seen = this.seen.filter((s) => now - s.at < NOTICED.forgets);
    return this.seen.slice(-NOTICED.most).map((s) => {
      const noticed: Noticed = {
        kind: s.kind,
        ago: Math.round(now - s.at),
        lasts: Math.round(s.lasts),
        fresh: !s.told,
        ...(s.adverts?.length ? { adverts: s.adverts.slice() } : {}),
      };
      s.told = true;
      return noticed;
    });
  }

  /**
   * Something that is going on now, or was a moment ago, which the subject has not been told of and has
   * not been offered the chance to speak of: for a remark of their own, in a quiet moment (Interview.tick).
   * It is offered once. What is over and done with by the time it is quiet is not offered at all.
   */
  offer(): OutsideKind | undefined {
    const now = this.clock();
    let found: OutsideKind | undefined;
    for (const s of this.seen) {
      if (s.told || s.offered) continue;
      s.offered = true;
      if (now - s.at < s.lasts + NOTICED.stale) found = s.kind;
    }
    return found;
  }

  /** A new subject has been brought in: what went before was not theirs to notice. */
  clear(): void {
    this.seen = [];
  }
}

/**
 * What a request says was noticed, made safe: only what this module could have sent. adverts: how many
 * the barge has, and the airship.
 */
export function cleanNoticed(raw: unknown, adverts: { barge: number; blimp: number }): Noticed[] {
  if (!Array.isArray(raw)) return [];
  const out: Noticed[] = [];
  for (const r of raw.slice(-NOTICED.most) as Array<Partial<Noticed> | null>) {
    if (!r || !OUTSIDE_KINDS.includes(r.kind as OutsideKind)) continue;
    const kind = r.kind as OutsideKind;
    const num = (v: unknown, most: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.min(most, Math.max(0, v)) : 0;
    const count = kind === 'barge' ? adverts.barge : kind === 'blimp' ? adverts.blimp : 0;
    const which = Array.isArray(r.adverts)
      ? [...new Set(r.adverts.filter((a) => Number.isInteger(a) && a >= 0 && a < count))].slice(0, count)
      : [];
    out.push({
      kind,
      ago: num(r.ago, NOTICED.forgets),
      lasts: num(r.lasts, NOTICED.longest),
      fresh: r.fresh === true,
      ...(which.length ? { adverts: which } : {}),
    });
  }
  return out;
}
