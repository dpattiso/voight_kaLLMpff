// Writes sample lines in the game's neural voices to voice-samples/, so the
// voices can be heard outside the game, and reports how fast they synthesise.
//   node scripts/voice-sample.mjs [precision] [threads] [lines]
//   e.g. node scripts/voice-sample.mjs fp32 4
import { mkdirSync } from 'node:fs';
import { AutoTokenizer, StyleTextToSpeech2Model } from '@huggingface/transformers';
import { KokoroTTS } from 'kokoro-js';

const LINES = [
  [
    'examiner',
    'am_michael',
    1.02,
    'A dog has waited outside the same station every evening for a year. The person it is waiting for is not coming back. You are the one who has to take it away. Tell me about that.',
  ],
  [
    'lila-singer',
    'af_nicole',
    0.88,
    'My mother? Sugar, I barely got her long enough to learn her voice. My aunt raised me, and what she said, every night before I went on, was: sing it like they owe you money.',
  ],
  [
    'desmond-clerk',
    'bm_george',
    0.9,
    'I would return it to the shop, which keeps records of who sold the coat. If they declined to bother, then yes, I would keep it. Someone ought to remember those people.',
  ],
  [
    'yusuf-courier',
    'am_echo',
    0.95,
    "Um... I think I would, a little, at first. Not because they're worse, just... I'd be scared for them.",
  ],
  [
    'noor-model',
    'af_bella',
    0.92,
    'Darling, I was discovered in a tram queue at seventeen. The only thing I ever chose for myself was my name.',
  ],
];

const dtype = process.argv[2] ?? 'q8';
mkdirSync('voice-samples', { recursive: true });
let t0 = performance.now();
const threads = Number(process.argv[3]) || 4;
const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const [net, tokenizer] = await Promise.all([
  StyleTextToSpeech2Model.from_pretrained(MODEL, {
    dtype,
    device: 'cpu',
    session_options: { intraOpNumThreads: threads, interOpNumThreads: 1 },
  }),
  AutoTokenizer.from_pretrained(MODEL),
]);
const tts = new KokoroTTS(net, tokenizer);
console.log(`model (${dtype}, ${threads} threads) loaded in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
await tts.generate('Warming up.', { voice: 'af_heart' });

for (const [name, voice, speed, text] of LINES.slice(0, Number(process.argv[4]) || LINES.length)) {
  t0 = performance.now();
  const audio = await tts.generate(text, { voice, speed });
  const took = (performance.now() - t0) / 1000;
  const seconds = audio.audio.length / audio.sampling_rate;
  await audio.save(`voice-samples/${name}.wav`);
  console.log(
    `${name.padEnd(16)} ${voice.padEnd(11)} ${seconds.toFixed(1)} s of speech in ${took.toFixed(1)} s  (${(took / seconds).toFixed(2)}x real time)`,
  );
}
