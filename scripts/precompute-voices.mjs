// Speaks and saves every prepared question, so the examiner's voice is instant
// during play and costs no processor time. Run it once, with the game's server
// running (npm run dev) and ideally on mains power: it takes several minutes
// of steady work.
//   npm run voices
const base = process.env.VK_URL ?? 'http://localhost:5173';
const status = async () => await (await fetch(`${base}/api/voice`)).json();

try {
  await fetch(`${base}/api/voice/precompute`, { method: 'POST' });
} catch {
  console.error(`Could not reach the game's server at ${base}. Start it first: npm run dev`);
  process.exit(1);
}
const started = Date.now();
for (;;) {
  const s = await status();
  if (s.state === 'failed') {
    console.error(`\nThe voice model failed to load: ${s.error}`);
    process.exit(1);
  }
  const p = s.precompute;
  const elapsed = Math.round((Date.now() - started) / 1000);
  process.stdout.write(
    `\r${s.state === 'loading' ? 'loading the voice model' : `${p.done} of ${p.total} questions`}  (${p.made} newly made, ${elapsed} s)   `,
  );
  if (!p.running && p.done >= p.total) break;
  await new Promise((r) => setTimeout(r, 1500));
}
console.log('\nDone. Saved in voice-cache/.');
