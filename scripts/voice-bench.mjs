// Measure how fast the neural voice runs on this machine, right now, with a
// given number of processor threads:
//
//   node scripts/voice-bench.mjs [threads] [seconds] [device] [dtype]
//
// device is cpu (the default) or dml (the graphics card, on Windows); dtype is fp32 (the default), fp16, q8...
//
// It speaks sentences back to back for the given time and prints, for each,
// how long it took against how long the speech lasts. Below 1 is faster than
// speech. Run it with the game open to see what the voice gets under load: a
// laptop that is overheating slows its processor to a crawl, and the numbers
// here are how to tell.
import path from 'node:path';
import { Worker } from 'node:worker_threads';

const threads = Number(process.argv[2]) || 4;
const seconds = Number(process.argv[3]) || 30;
const device = process.argv[4] || 'cpu';
const dtype = process.argv[5] || 'fp32';
const lines = [
  'I remember the smell of the harbour that morning, and the gulls over the water.',
  'No. I would not say that. I would say the dog was mine, and that I looked after it.',
  'My mother kept bees. You learn to stand very still, and to let them walk on you.',
  'It was raining, I think. It is always raining in the things I remember.',
];

const worker = new Worker(path.resolve('server/tts-worker.mjs'), { workerData: { dtype, threads, device } });
const once = (type) =>
  new Promise((resolve, reject) => {
    const on = (m) => {
      if (m.type === 'failed' || m.type === 'error') reject(new Error(m.message));
      else if (m.type === type) {
        worker.off('message', on);
        resolve(m);
      }
    };
    worker.on('message', on);
  });

const loading = Date.now();
await once('ready');
console.log(`${device} ${dtype}: ready in ${((Date.now() - loading) / 1000).toFixed(1)} s`);
const started = Date.now();
const ratios = [];
for (let i = 0; Date.now() - started < seconds * 1000; i++) {
  worker.postMessage({ id: i, text: `${lines[i % lines.length]} ${i}.`, voice: 'bm_george', speed: 1 });
  const m = await once('spoken');
  const ratio = m.synthMs / (m.seconds * 1000);
  ratios.push(ratio);
  console.log(
    `${String(Math.round((Date.now() - started) / 1000)).padStart(3)}s  ${threads} threads  ${ratio.toFixed(2)}`,
  );
}
const mean = ratios.reduce((a, b) => a + b, 0) / ratios.length;
console.log(`mean ${mean.toFixed(2)}, worst ${Math.max(...ratios).toFixed(2)} (time taken / length of speech)`);
await worker.terminate();
