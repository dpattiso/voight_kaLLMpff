// Taking the opening as a film, a frame at a time (see &capture in main.ts): the sound of it, which is made
// apart from any loudspeaker, written out as a file of sound.

/**
 * A length of sound as a WAV file (sixteen bits a sample), in base64, to be handed out of the page. It is let
 * down to nothing over its last seconds, so that a fire still burning at the end is not cut off short.
 */
export function wavOf(sound: AudioBuffer, letsDownOver: number): string {
  const channels = sound.numberOfChannels,
    length = sound.length,
    rate = sound.sampleRate;
  const bytes = new Uint8Array(44 + length * channels * 2);
  const view = new DataView(bytes.buffer);
  const text = (at: number, said: string) => {
    for (let i = 0; i < said.length; i++) view.setUint8(at + i, said.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, bytes.length - 8, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, length * channels * 2, true);
  const sides = Array.from({ length: channels }, (_, side) => sound.getChannelData(side));
  const down = Math.max(Math.floor(letsDownOver * rate), 1);
  for (let i = 0; i < length; i++) {
    const left = Math.min((length - 1 - i) / down, 1);
    const kept = left * left * (3 - 2 * left);
    for (let side = 0; side < channels; side++) {
      const sample = Math.max(-1, Math.min(1, (sides[side]?.[i] ?? 0) * kept));
      view.setInt16(44 + (i * channels + side) * 2, Math.round(sample * 32767), true);
    }
  }
  // (in pieces: a browser will not make one string of the whole of it at a stroke)
  let binary = '';
  for (let at = 0; at < bytes.length; at += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(at, Math.min(at + 0x8000, bytes.length)));
  return btoa(binary);
}
