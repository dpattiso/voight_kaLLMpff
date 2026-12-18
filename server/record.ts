import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { answerWhole, subjectModelNow } from './api';
import { CHARACTERS, toPublic } from './characters';
import { asRecording, planCases, recordCase, recordingFile, type Case, type Recording } from '../src/sim/recorder';

// The scripted examiner, run against the real model (src/sim/recorder.ts says what for). It is started
// from scripts/record-interviews.mjs. Every reply is a paid call: eight to an interview.

export interface RecordOptions {
  /** Which levels, and how many of the cast at each (every one is questioned twice: as a person and as a replicant). */
  levels: number[];
  each: number;
  seed: number;
  /** Where the recordings are written. */
  out: string;
  /** How many interviews go on at once. */
  atOnce: number;
  /** Say what would be done, and ask nobody anything. */
  dry?: boolean;
  /** Only these, by the names of the files they are kept in (without the .json): to take some of them again. */
  only?: string[];
  log?: (line: string) => void;
}

const describe = (c: Case): string =>
  `level ${c.difficulty} ${c.who} as a ${c.subject.nature === 'human' ? 'person' : `replicant (${c.subject.sophistication.toFixed(2)}${c.unaware ? ', unaware' : ''}${c.dawning ? ', dawning' : ''}${c.familiar ? ', familiar' : ''})`}, ${c.subject.temperament}, ${c.manner}`;

export async function recordInterviews(options: RecordOptions): Promise<Recording[]> {
  const log = options.log ?? (() => {});
  const cases = planCases(CHARACTERS.map(toPublic), options.levels, options.each, options.seed).filter(
    (c) => !options.only?.length || options.only.includes(recordingFile(c).replace(/\.json$/, '')),
  );
  log(`${cases.length} interviews, ${subjectModelNow()}:`);
  for (const c of cases) log(`  ${describe(c)}`);
  if (options.dry) return [];
  mkdirSync(options.out, { recursive: true });
  const day = new Date().toISOString().slice(0, 10);
  const done: Recording[] = [];
  const queue = [...cases];
  const work = async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      const taken = await recordCase(c, async (request) => {
        const answer = await answerWhole(request);
        // (a stand-in's canned lines are no recording of anything)
        if (answer.offline) throw new Error(`no model to ask: ${answer.reason ?? 'offline'}`);
        if (answer.failed) throw new Error(answer.failed);
        return answer.text;
      });
      const recording = asRecording(c, taken, subjectModelNow(), day);
      writeFileSync(join(options.out, recordingFile(recording)), `${JSON.stringify(recording, null, 2)}\n`);
      done.push(recording);
      log(
        `took down ${describe(c)}: ${taken.turns.length} answers${taken.walkedOut ? ', and they walked out' : ''} (${done.length}/${cases.length})`,
      );
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, options.atOnce) }, work));
  return done;
}
