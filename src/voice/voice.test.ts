import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Voice, VOICE_MODES } from './Voice';

const kept = new Map<string, string>();
beforeEach(() => {
  kept.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  });
  // a browser that would speak if it were asked to
  vi.stubGlobal('speechSynthesis', {
    getVoices: () => [],
    addEventListener: () => {},
    cancel: () => {},
    speak: vi.fn(),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('the voice', () => {
  it('is the neural one or none: the browser never speaks', async () => {
    expect(VOICE_MODES).toEqual(['off', 'neural']);
    vi.stubGlobal('fetch', () => Promise.reject(new Error('no server')));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const voice = new Voice();
    voice.setMode('neural');
    // (while it loads the words go by unsaid, and the panel is told so)
    expect(voice.fallback).toBe(true);
    expect(voice.status).toBe('Voice loading');
    const heard = voice.prepare('Yes.', { gender: 'f', kokoro: 'af_heart', pitch: 1, rate: 1 } as never);
    await heard.play();
    await vi.waitFor(() => expect(voice.status).toMatch(/^No voice: /), 5000);
    expect(voice.fallback).toBe(true);
    await voice.prepare('Yes.', { gender: 'f' } as never).play();
    expect(speechSynthesis.speak).not.toHaveBeenCalled();
  });

  it('takes whoever had chosen the browser voice back to the neural one, and keeps "off" off', () => {
    kept.set('vk-voice', 'browser');
    expect(new Voice().mode).toBe('neural');
    kept.set('vk-voice', 'off');
    expect(new Voice().mode).toBe('off');
  });
});
