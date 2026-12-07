import type { AskEvent, AskRequest, Debrief, PublicCharacter, Rating } from './types';
import type { Nature } from '../sim/model';

async function failure(res: Response): Promise<Error> {
  const body = await res.json().catch(() => ({}));
  return new Error((body as { error?: string }).error ?? `Request failed (${res.status})`);
}

export async function fetchCharacters(): Promise<PublicCharacter[]> {
  const res = await fetch('/api/characters');
  if (!res.ok) throw await failure(res);
  return res.json();
}

export async function rateQuestion(question: string): Promise<Rating> {
  const res = await fetch('/api/rate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question }),
  });
  if (!res.ok) throw await failure(res);
  return res.json();
}

export async function fetchDebrief(characterId: string, nature: Nature): Promise<Debrief> {
  const res = await fetch('/api/debrief', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ characterId, nature }),
  });
  if (!res.ok) throw await failure(res);
  return res.json();
}

/** Ask the subject a question. Yields the answer as it is generated. */
export async function* askSubject(request: AskRequest, signal?: AbortSignal): AsyncGenerator<AskEvent> {
  const res = await fetch('/api/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  });
  if (!res.ok || !res.body) throw await failure(res);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line) yield JSON.parse(line) as AskEvent;
    }
  }
}
