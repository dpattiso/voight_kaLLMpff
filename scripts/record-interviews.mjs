// The scripted examiner: puts the same eight questions to subjects at each level, as a person and as
// a replicant, against the real model, and writes every interview down in src/sim/recordings/. From
// there they are replayed for nothing (the tests, the developer's console, and --report here).
//
//   npm run record -- [--levels 1,4,7,10] [--each 1] [--seed 1] [--at-once 3] [--dry]
//                    [--only L07-lucian-varga-human,...]   take just these again
//   npm run record -- --report        what the recordings already taken come to: no model is asked
//
// Recording costs money: eight calls to the subject model for each interview, and two interviews for
// each of the cast at each level. --dry lists who would be questioned and asks nobody.
import { resolve } from 'node:path';
import { createServer } from 'vite';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

// (Vite is only here to read the game's TypeScript, and its .env: nothing is served)
const vite = await createServer({
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
  logLevel: 'warn',
});

try {
  if (flag('report')) {
    const { RECORDINGS } = await vite.ssrLoadModule('/src/sim/recordings.ts');
    const { separation, separationTable } = await vite.ssrLoadModule('/src/sim/recorder.ts');
    if (!RECORDINGS.length) console.log('No recordings yet. Take some with: npm run record');
    else {
      console.log(`${RECORDINGS.length} recordings. How often the by-the-book examiner calls each kind right:\n`);
      console.log(separationTable(separation(RECORDINGS)));
    }
  } else {
    const { recordInterviews } = await vite.ssrLoadModule('/server/record.ts');
    await recordInterviews({
      levels: value('levels', '1,4,7,10')
        .split(',')
        .map(Number)
        .filter((n) => n >= 1 && n <= 10),
      each: Number(value('each', '1')),
      seed: Number(value('seed', '1')),
      atOnce: Number(value('at-once', '3')),
      out: resolve('src/sim/recordings'),
      dry: flag('dry'),
      only: value('only', '').split(',').filter(Boolean),
      log: (line) => console.log(line),
    });
  }
} finally {
  await vite.close();
}
