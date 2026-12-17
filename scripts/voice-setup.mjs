// Installs Scylla's Band, the voice the game prefers (server/scylla.ts), under
// .voice/: a Python environment with its runtime, and the model beside it
// (about 470 MB, downloaded once). Needs Python 3.10 or later and git. Safe to
// run again: it only fetches what is missing.
//   npm run voice:setup
// The game uses it from then on; without it, it uses Kokoro.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';

// The runtime as it was when the game was written against it.
const RUNTIME = 'git+https://github.com/lowkeytea/scyllasband@0541ca64424cf8e30d6b539d440ef3675a262a28';

const home = path.resolve('.voice');
const venv = path.join(home, 'venv');
const python = path.join(venv, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const models = path.join(home, 'models');

const run = (cmd, args, quiet = false) =>
  spawnSync(cmd, args, { stdio: quiet ? 'pipe' : 'inherit', encoding: 'utf8', windowsHide: true });
const must = (what, result) => {
  if (result.status !== 0) {
    console.error(`\nCould not ${what}.`);
    process.exit(1);
  }
};

/** A Python new enough for the runtime: the Windows launcher's, or whatever is on the path. */
function findPython() {
  const tries = process.platform === 'win32' ? [['py', '-3'], ['python'], ['python3']] : [['python3'], ['python']];
  for (const [cmd, ...args] of tries) {
    const r = run(cmd, [...args, '-c', 'import sys; print(sys.version_info[0] * 100 + sys.version_info[1])'], true);
    if (r.status === 0 && Number(r.stdout.trim()) >= 310) return [cmd, ...args];
  }
  return undefined;
}

if (!existsSync(python)) {
  const found = findPython();
  if (!found) {
    console.error(
      "Scylla's Band needs Python 3.10 or later, and none was found. Install it from python.org and run this again.",
    );
    process.exit(1);
  }
  console.log('Making a Python environment in .voice/venv ...');
  mkdirSync(home, { recursive: true });
  must('make the Python environment', run(found[0], [...found.slice(1), '-m', 'venv', venv]));
}

console.log("Installing the Scylla's Band runtime ...");
must(
  'install the runtime (it comes from GitHub, so git is needed)',
  run(python, ['-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', RUNTIME]),
);

if (existsSync(path.join(models, 'litert', 'manifest.json'))) {
  console.log('The model is already in .voice/models.');
} else {
  console.log('Fetching the model (about 470 MB) ...');
  must(
    'fetch the model',
    run(python, [
      '-I',
      '-c',
      'import sys; from scyllasband.download import download_bundle; print(download_bundle(flavor="litert", models_dir=sys.argv[1]))',
      models,
    ]),
  );
}

console.log('Trying it ...');
const tried = run(
  python,
  [
    '-I',
    '-c',
    'import sys, time\n' +
      'from scyllasband import ScyllasBandRuntime, SynthesisRequest\n' +
      'rt = ScyllasBandRuntime.from_bundle(sys.argv[1], threads=2)\n' +
      'rt.warmup()\n' +
      't = time.perf_counter()\n' +
      'r = rt.synthesize(SynthesisRequest(text="Describe, in single words, only the good things about your mother.", voice_id="kincade"))\n' +
      'took = time.perf_counter() - t\n' +
      'secs = r.audio.size / r.sample_rate\n' +
      'print(f"{secs:.1f} s of speech made in {took:.2f} s, {took / secs:.2f} of its length, on two threads")',
    path.join(models, 'litert'),
  ],
  true,
);
if (tried.status !== 0) {
  console.error(`\nIt is installed but would not speak:\n${tried.stderr.trim().split('\n').slice(-5).join('\n')}`);
  process.exit(1);
}
console.log(tried.stdout.trim().split('\n').pop());
console.log("\nDone. The game will speak with Scylla's Band the next time its server starts.");
