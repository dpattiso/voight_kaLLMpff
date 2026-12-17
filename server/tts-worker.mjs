// Runs the voice model on its own thread. Speech synthesis occupies whichever
// thread calls it for seconds at a time; kept off the server's main thread, it
// no longer holds up the subject's replies, the logging or anything else.
//
// Plain JavaScript so that Node can start it directly as a worker.
import { parentPort, workerData } from 'node:worker_threads';
import { AutoTokenizer, StyleTextToSpeech2Model } from '@huggingface/transformers';
import { KokoroTTS } from 'kokoro-js';

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
// (device: 'cpu', unless told otherwise: 'dml' is the graphics card, by DirectML, on Windows)
const { dtype, threads, device = 'cpu' } = workerData;

/** 16-bit mono WAV. */
function toWav(samples, rate) {
  const out = Buffer.alloc(44 + samples.length * 2);
  out.write('RIFF', 0);
  out.writeUInt32LE(36 + samples.length * 2, 4);
  out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20); // PCM
  out.writeUInt16LE(1, 22); // mono
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36);
  out.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    out.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return out;
}

let tts;
try {
  // built by hand rather than with KokoroTTS.from_pretrained, which offers no way to limit threads
  const [net, tokenizer] = await Promise.all([
    StyleTextToSpeech2Model.from_pretrained(MODEL, {
      dtype,
      device,
      session_options: { intraOpNumThreads: threads, interOpNumThreads: 1 },
    }),
    AutoTokenizer.from_pretrained(MODEL),
  ]);
  tts = new KokoroTTS(net, tokenizer);
  await tts.generate('Ready.', { voice: 'af_heart' }); // the first run is slow: get it out of the way
  parentPort.postMessage({ type: 'ready', voices: Object.keys(tts.voices) });
} catch (err) {
  parentPort.postMessage({ type: 'failed', message: err instanceof Error ? err.message : String(err) });
}

// one line at a time, in the order the main thread sends them
parentPort.on('message', async ({ id, text, voice, speed }) => {
  try {
    const started = performance.now();
    const audio = await tts.generate(text, { voice, speed });
    const wav = toWav(audio.audio, audio.sampling_rate);
    const bytes = wav.buffer.slice(wav.byteOffset, wav.byteOffset + wav.byteLength);
    parentPort.postMessage(
      {
        type: 'spoken',
        id,
        wav: bytes,
        seconds: audio.audio.length / audio.sampling_rate,
        synthMs: performance.now() - started,
      },
      [bytes],
    );
  } catch (err) {
    parentPort.postMessage({ type: 'error', id, message: err instanceof Error ? err.message : String(err) });
  }
});
