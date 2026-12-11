// Record what the advertising barge announces, and the blimp, once, to files the game
// ships with (public/adverts). Nothing is synthesised while the game is running.
//
//   npm run adverts            (records whatever is not there yet)
//   npm run adverts -- --all   (records everything afresh)
//
// The lines are the game's own, for three brands that do not exist. Two are in
// English. The third is in Mandarin: the speech model has Mandarin voices, but
// the library the game uses to drive it only knows how to turn English into
// sounds, so that line is given here already spelt out in the model's own
// phonetic alphabet (IPA, with an arrow after each syllable's vowel for its
// tone: → high, ↗ rising, ↓ dipping, ↘ falling) and its voice is fetched from
// the model's home the first time this is run.
//
// The files are plain speech. The game muffles each one in its own way as it
// plays them (src/audio/adverts.ts), so the sound can be tuned without
// recording again.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { AutoTokenizer, StyleTextToSpeech2Model, Tensor } from '@huggingface/transformers';
import { KokoroTTS } from 'kokoro-js';

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const OUT = path.resolve('public/adverts');
const VOICES = path.resolve('voice-cache/voices');
const RATE = 24000;

const ADVERTS = [
  { file: 'somna', voice: 'af_heart', speed: 0.85, text: 'Somna. Sleep is a place. Tonight, go there.' },
  {
    // 维拉光学，看见你想看见的。 Wéilā guāngxué, kànjiàn nǐ xiǎng kànjiàn de.
    // "Vera Optics: see what you want to see."
    file: 'vera-lux',
    voice: 'zf_xiaoxiao',
    speed: 0.9,
    phonemes: 'weɪ↗la→ kwɑ→ŋɕɥɛ↗, kʰa↘ntɕjɛ↘n ni↗ ɕjɑ↓ŋ kʰa↘ntɕjɛ↘n tɤ.',
  },
  { file: 'kestrel-freight', voice: 'bm_fable', speed: 1.0, text: 'Kestrel Freight. Anything, anywhere, by morning.' },
  // The blimp's announcements (src/audio/adverts.ts, BLIMP): passage to the colonies, in English, in several voices.
  {
    file: 'colonies-rain',
    voice: 'af_bella',
    speed: 0.9,
    text: 'Tired of the rain? The colonies have room. Clean air, open ground, and a sky with a colour in it. Passage leaves every ninth day.',
  },
  {
    file: 'colonies-board',
    voice: 'bm_george',
    speed: 0.92,
    text: 'The Colonial Passage Board has berths for skilled hands, and for willing ones. Bring your family. Leave the weather behind.',
  },
  {
    file: 'colonies-kiosk',
    voice: 'bf_emma',
    speed: 0.9,
    text: 'You could be gone by the end of the month. Off-world passage. Ask at any kiosk, on any concourse.',
  },
  {
    file: 'colonies-field',
    voice: 'am_michael',
    speed: 0.9,
    text: 'Somewhere past the last relay, there is a field with your name on it. Sign on for the colonies. Today.',
  },
  {
    file: 'colonies-ceiling',
    voice: 'af_heart',
    speed: 0.88,
    text: 'No smog. No queues. No ceiling. The outer colonies are waiting for you.',
  },
];
// A recording that is already there is left alone (so adding a line does not remake the others,
// which would come out a hair different each time). `npm run adverts -- --all` records every one afresh.
const ALL = process.argv.includes('--all');

/** A voice the library does not list: fetched from the model's home once and kept. */
async function voiceStyle(voice, tokens) {
  const file = path.join(VOICES, `${voice}.bin`);
  if (!existsSync(file)) {
    const url = `https://huggingface.co/${MODEL}/resolve/main/voices/${voice}.bin`;
    console.log(`fetching ${url}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`could not fetch the voice ${voice} (${res.status})`);
    mkdirSync(VOICES, { recursive: true });
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  const bytes = readFileSync(file);
  const all = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
  // the voice holds one style for each length of utterance
  const at = 256 * Math.min(Math.max(tokens - 2, 0), 509);
  return all.slice(at, at + 256);
}

/** Halve the sample rate: the game only ever plays these muffled, so 12 kHz loses nothing. */
function halve(samples) {
  // a windowed-sinc low-pass at a quarter of the original rate, then every other sample
  const taps = 63;
  const kernel = new Float32Array(taps);
  let sum = 0;
  for (let i = 0; i < taps; i++) {
    const x = i - (taps - 1) / 2;
    const sinc = x === 0 ? 0.5 : Math.sin(Math.PI * x * 0.5) / (Math.PI * x);
    kernel[i] = sinc * (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (taps - 1)));
    sum += kernel[i];
  }
  const out = new Float32Array(Math.floor(samples.length / 2));
  for (let n = 0; n < out.length; n++) {
    let acc = 0;
    for (let i = 0; i < taps; i++) {
      const k = 2 * n + i - (taps - 1) / 2;
      if (k >= 0 && k < samples.length) acc += samples[k] * kernel[i];
    }
    out[n] = acc / sum;
  }
  return out;
}

/** Trim the silence off both ends and bring the loudest moment up to just under full scale. */
function tidy(samples) {
  let peak = 0;
  for (const v of samples) peak = Math.max(peak, Math.abs(v));
  const quiet = peak * 0.02;
  let from = 0,
    to = samples.length;
  while (from < to && Math.abs(samples[from]) < quiet) from++;
  while (to > from && Math.abs(samples[to - 1]) < quiet) to--;
  const pad = Math.round(0.05 * RATE);
  const cut = samples.slice(Math.max(0, from - pad), Math.min(samples.length, to + pad));
  return cut.map((v) => (v / peak) * 0.9);
}

/** 16-bit mono WAV. */
function toWav(samples, rate) {
  const out = Buffer.alloc(44 + samples.length * 2);
  out.write('RIFF', 0);
  out.writeUInt32LE(36 + samples.length * 2, 4);
  out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36);
  out.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++)
    out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  return out;
}

const [net, tokenizer] = await Promise.all([
  StyleTextToSpeech2Model.from_pretrained(MODEL, { dtype: 'fp32', device: 'cpu' }),
  AutoTokenizer.from_pretrained(MODEL),
]);
const tts = new KokoroTTS(net, tokenizer);
mkdirSync(OUT, { recursive: true });

for (const advert of ADVERTS) {
  if (!ALL && existsSync(path.join(OUT, `${advert.file}.wav`))) {
    console.log(`${advert.file}.wav  (already recorded)`);
    continue;
  }
  let samples;
  if (advert.phonemes) {
    const { input_ids } = tokenizer(advert.phonemes, { truncation: true });
    const tokens = input_ids.dims.at(-1);
    // every sound in the line must be one the model knows, or it is silently dropped
    const sounds = [...advert.phonemes].length;
    if (tokens - 2 !== sounds)
      throw new Error(`${advert.file}: ${sounds - (tokens - 2)} sounds are not in the model's alphabet`);
    const style = await voiceStyle(advert.voice, tokens);
    const { waveform } = await net({
      input_ids,
      style: new Tensor('float32', style, [1, 256]),
      speed: new Tensor('float32', [advert.speed], [1]),
    });
    samples = waveform.data;
  } else {
    samples = (await tts.generate(advert.text, { voice: advert.voice, speed: advert.speed })).audio;
  }
  const tidied = halve(tidy(Float32Array.from(samples)));
  const file = path.join(OUT, `${advert.file}.wav`);
  writeFileSync(file, toWav(tidied, RATE / 2));
  console.log(`${advert.file}.wav  ${(tidied.length / (RATE / 2)).toFixed(2)} s  ${advert.voice}`);
}
