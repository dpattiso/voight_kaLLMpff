/**
 * A speaker in Scylla's Band, the voice the game uses where it is installed (server/scylla.ts).
 * Unlike Kokoro it takes direction: how much to put into a line, as well as how high to say it.
 */
export interface ScyllaVoice {
  /** One of its fourteen voices: see SCYLLA_VOICES. */
  voice: string;
  /** Semitones above (or below) that voice's own pitch. */
  pitch: number;
  /** How much they put into what they say: -2 flat calm .. 0 the voice's own .. 2 as worked up as it gets. */
  intensity: number;
  /** Their accent, if it is not the voice's own: see SCYLLA_SOUNDS. */
  sound?: ScyllaSound;
}

/**
 * The accents a Scylla's Band voice can be given. Each voice was trained in its own English and in
 * five other languages, and can be told it is speaking any of them while saying English words
 * (server/scylla-voice.py: sounded). 'en_us' and 'en_gb' swap American for British and the other way,
 * and every voice does that as clearly as it speaks its own. The rest colour the English with that
 * language's sound, and how well depends on the voice: SCYLLA_CLEAR lists the pairs that stayed clear
 * when measured (ten lines each, heard by a speech recogniser: eight words in a hundred wrong at
 * most, where the voice's own English scored two). The makers do not offer any of this.
 */
export const SCYLLA_SOUNDS = ['en_us', 'en_gb', 'es', 'it', 'fr', 'de', 'vi'] as const;
export type ScyllaSound = (typeof SCYLLA_SOUNDS)[number];
export const SCYLLA_CLEAR: Record<string, ScyllaSound[]> = {
  max: ['de'],
  stone: ['de'],
  gwen: ['de'],
  tuesday: ['de'],
  orpheus: ['it'],
  ariadne: ['es'],
};

/**
 * Scylla's Band's voices: whose they sound like. Its makers say only which of them are British. The
 * sex and the age are what audeering's wav2vec2 age-and-gender model made of four sentences from
 * each (December 2026). The ages are what the voice sounds, not what anybody is: they run young, the
 * oldest of them fifty, and neither pitch nor pace moves them by more than a year or two. So the old
 * are cast to the oldest voices there are, and nothing can be done to a young voice to make it an old one.
 */
export const SCYLLA_VOICES: Record<string, { sex: 'f' | 'm'; sounds: number; british?: true }> = {
  max: { sex: 'm', sounds: 50 },
  kincade: { sex: 'm', sounds: 42 },
  stone: { sex: 'm', sounds: 36 },
  rex: { sex: 'm', sounds: 32 },
  felix: { sex: 'm', sounds: 30 },
  orpheus: { sex: 'm', sounds: 29, british: true },
  tuesday: { sex: 'f', sounds: 36, british: true },
  ink: { sex: 'f', sounds: 34, british: true },
  thistle: { sex: 'f', sounds: 32 },
  gwen: { sex: 'f', sounds: 32 },
  priya: { sex: 'f', sounds: 30 },
  scylla: { sex: 'f', sounds: 30 },
  ariadne: { sex: 'f', sounds: 29 },
  poppy: { sex: 'f', sounds: 29 },
};

/** How one speaker should sound. */
export interface VoiceSpec {
  gender: 'f' | 'm';
  /** 1 is neutral. */
  pitch: number;
  rate: number;
  /** Voice id for Kokoro, the neural voice used where Scylla's Band is not installed. */
  kokoro: string;
  scylla: ScyllaVoice;
  /** How loud, beside their ordinary voice (left out: 1). */
  gain?: number;
  /** How much the voice shakes: 0 (or left out) steady .. 1 as badly as a voice does. See voice/strain.ts. */
  tremor?: number;
}

/** A voice that shakes: how fast it wavers, and how far its pitch goes either way at the worst (in cents). */
export const TREMOR = { hz: 5.6, cents: 34, loud: 0.12 };

/** One piece of speech, prepared ahead so playback can start without a gap. */
export interface Clip {
  /**
   * Speak it. onProgress reports how far through the text the speech is (0..1),
   * so the transcript can be revealed in step. Resolves when finished or aborted.
   */
  play(onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<void>;
}

export interface VoiceEngine {
  prepare(text: string, spec: VoiceSpec): Clip;
  /** Silence anything playing. */
  stop(): void;
}

export const EXAMINER_VOICE: VoiceSpec = {
  gender: 'm',
  pitch: 0.92,
  rate: 1.02,
  kokoro: 'am_michael',
  // (a voice nobody else in the game has, and level: he has asked these questions a thousand times)
  scylla: { voice: 'kincade', pitch: 0, intensity: -0.3 },
};

/** Resolves after ms, or at once when the signal aborts. */
export function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const id = setTimeout(done, ms);
    function done(): void {
      clearTimeout(id);
      signal?.removeEventListener('abort', done);
      resolve();
    }
    signal?.addEventListener('abort', done);
  });
}
