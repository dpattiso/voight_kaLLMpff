import type { IncomingMessage, ServerResponse } from 'node:http';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import {
  MAX_HISTORY,
  MAX_QUESTION_LENGTH,
  type AskEvent,
  type AskRequest,
  type Debrief,
  type Exchange,
  type Rating,
} from '../src/game/types';
import { CHARACTERS, findCharacter, toPublic, type Character } from './characters';
import { log, logClientEvents, startLogging } from './log';
import { clockSpeed } from './clock';
import { MANNERS, type Manner } from '../src/game/manner';
import { COMPOSURES, type Composure } from '../src/game/patience';
import { ADVERTS, BLIMP } from '../src/audio/adverts';
import { cleanNoticed } from '../src/game/outside';
import {
  actNote,
  aroundNote,
  asideNote,
  doubtNote,
  buildSubjectPrompt,
  composureNote,
  endingNote,
  leavingNote,
  RATER_PROMPT,
  stageNote,
  stanceNote,
  timeNote,
} from './prompts';
import { ACTS, LIMITS, ORDER_TO_SIT, STANCES, type Act, type Limit, type Stance } from '../src/game/escalation';
import { heuristicRating } from './rate';
import { isOnline } from './online';
import {
  isVoice,
  loadVoice,
  precomputePrepared,
  scyllaDirection,
  synthesize,
  voiceEngine,
  voiceStatus,
  type Sound,
} from './tts';

// Read at call time: the dev server loads .env after this module is imported.
const subjectModel = () => process.env.VK_SUBJECT_MODEL || 'claude-opus-5-5';
const raterModel = () => process.env.VK_RATER_MODEL || 'claude-opus-5-5';
const forcedOffline = () => process.env.VK_OFFLINE === '1';

/** Models that accept the server-side refusal fallback. */
const FALLBACK_MODELS = new Set([
  'claude-fable-5-2',
  'claude-fable-5-1',
  'claude-opus-5-5',
  'claude-opus-5',
  'claude-sonnet-5-5',
]);

let client: Anthropic | undefined;
/** Resolves credentials from the environment or an `ant auth login` profile. */
function getClient(): Anthropic {
  client ??= new Anthropic();
  return client;
}

const RatingSchema = z.object({
  intensity: z.number(),
  category: z.enum(['calibration', 'animal', 'object', 'social', 'memory', 'moral']),
  release: z.boolean(),
});

// ---------- offline stand-in ----------
// Lets the interview flow run without credentials. Clearly not a real subject.
const OFFLINE_LINES: Record<string, string[]> = {
  nervous: [
    'I... sorry, could you say that again?',
    "I don't know. I really don't. Is that the wrong answer?",
    'Why are you asking me that?',
  ],
  guarded: ["I don't see how that is relevant.", 'Next question.', 'I would rather not speculate.'],
  sedated: ['Mm. Give me a second.', "Couldn't tell you.", "It's been a long day."],
  calm: [
    'That is an interesting thing to ask.',
    'I suppose I would do what anyone would.',
    'Is this part of the test?',
  ],
};

function offlineAnswer(c: Character, turn: number): string {
  const lines = OFFLINE_LINES[c.temperament] ?? OFFLINE_LINES.calm;
  return lines[turn % lines.length];
}

/** Why a failed call should fall back to the offline stand-in, or null if it should surface as an error. */
function offlineReason(err: unknown): string | null {
  if (err instanceof Anthropic.AuthenticationError) return 'the API rejected the credentials';
  if (err instanceof Anthropic.PermissionDeniedError) return 'the credentials lack permission for this model';
  if (err instanceof Anthropic.APIError) return null; // a real API failure: report it
  if (err instanceof Anthropic.AnthropicError) return 'no API credentials were found';
  return null;
}

// ---------- endpoints ----------
export async function rateQuestion(question: string): Promise<Rating> {
  if (forcedOffline()) return heuristicRating(question);
  try {
    const res = await getClient().messages.parse({
      model: raterModel(),
      max_tokens: 4000,
      system: RATER_PROMPT,
      output_config: { effort: 'low', format: zodOutputFormat(RatingSchema) },
      messages: [{ role: 'user', content: `<question>\n${question}\n</question>` }],
    });
    if (res.stop_reason === 'refusal' || !res.parsed_output) return heuristicRating(question);
    return {
      intensity: Math.min(1, Math.max(0, res.parsed_output.intensity)),
      category: res.parsed_output.category,
      source: 'model',
      release: res.parsed_output.release,
    };
  } catch (err) {
    if (offlineReason(err) === null) console.warn('[vk] rating failed, using heuristic:', err);
    return heuristicRating(question);
  }
}

/**
 * The conversation so far and the question now being put. A note to the actor
 * about how the subject is bearing up rides on the latest question only, so
 * the character prompt stays the same all interview and stays cached.
 */
export function toMessages(body: AskRequest): Anthropic.Beta.BetaMessageParam[] {
  const messages: Anthropic.Beta.BetaMessageParam[] = [];
  for (const h of body.history) {
    messages.push({ role: 'user', content: h.question });
    messages.push({ role: 'assistant', content: h.answer });
  }
  const manner = body.manner ?? 'cooperative';
  const who = findCharacter(body.characterId);
  // (the time, which they know as anybody does: and how much of it one with somewhere to be has left)
  const time = who ? timeNote(who, body.elapsed) : '';
  // (no question: they have had enough, or have been let go, and do something about it)
  const closing = body.leaving
    ? leavingNote(manner)
    : body.ending
      ? endingNote(body.ending)
      : body.act === 'release'
        ? actNote('release', body.stance)
        : '';
  if (closing) {
    messages.push({ role: 'user', content: [stageNote(closing), time].filter(Boolean).join('\n\n') });
    return messages;
  }
  // how they are bearing up, where they are if it is not in the chair, and what the examiner did if it was
  // not to ask: or that nobody has said anything, and they speak of their own accord
  const note = [
    body.aside ? asideNote(body.aside) : '',
    body.act ? actNote(body.act, body.stance) : '',
    composureNote(manner, body.composure),
    stanceNote(body.stance),
    // (and, for one that did not know what it was, how far it has come to seeing it)
    body.nature === 'replicant' && body.unaware ? doubtNote(body.doubt) : '',
  ]
    .filter(Boolean)
    .join(' ');
  // (and what has gone on round them since the last question, the same way: it is not part of what was said)
  const around = aroundNote(body.outside ?? []);
  messages.push({
    role: 'user',
    content: [body.act === 'sit' ? ORDER_TO_SIT : body.question, note ? stageNote(note) : '', around, time]
      .filter(Boolean)
      .join('\n\n'),
  });
  return messages;
}

/** What the stand-in says as it goes. */
const OFFLINE_EXIT = 'That is enough. I am not answering any more of this. [stand]';

async function streamAnswer(
  body: AskRequest,
  c: Character,
  send: (e: AskEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  // (going: with nothing asked, and nothing to answer)
  const going = body.leaving || body.act === 'release';
  const offline = (reason: string) => {
    send({ type: 'delta', text: going ? OFFLINE_EXIT : offlineAnswer(c, body.history.length) });
    send({ type: 'done', offline: true, reason });
  };
  if (forcedOffline()) return offline('VK_OFFLINE is set');

  const model = subjectModel();
  let sent = false;
  try {
    const stream = getClient().beta.messages.stream(
      {
        model,
        max_tokens: 16000,
        // Opus 5.5 always thinks; low effort keeps a short in-character reply quick.
        output_config: { effort: 'low' },
        // If the model declines a request, let the API retry on its default fallback.
        ...(FALLBACK_MODELS.has(model)
          ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
          : {}),
        // The character prompt is identical for the whole interview, so cache it.
        system: [
          {
            type: 'text',
            text: buildSubjectPrompt(
              c,
              body.nature,
              body.sophistication,
              body.smoker === true,
              body.manner,
              body.unaware,
              body.limit,
              body.familiar,
            ),
            cache_control: { type: 'ephemeral' },
          },
        ],
        messages: toMessages(body),
      },
      { signal },
    );
    stream.on('text', (text) => {
      sent = true;
      send({ type: 'delta', text });
    });
    const final = await stream.finalMessage();
    if (final.stop_reason === 'refusal' && !sent) {
      // Keep the scene intact: the subject simply does not answer.
      send({ type: 'delta', text: going ? OFFLINE_EXIT : 'I have nothing to say to that.' });
    }
    send({ type: 'done', offline: false });
  } catch (err) {
    if (signal.aborted) return;
    const reason = offlineReason(err);
    if (reason && !sent) return offline(reason);
    console.error('[vk] subject request failed:', err);
    const message =
      err instanceof Anthropic.RateLimitError
        ? 'Rate limited. Wait a moment and ask again.'
        : err instanceof Anthropic.APIError
          ? `The model request failed (${err.status ?? 'network'}).`
          : 'The subject could not answer.';
    send({ type: 'error', message });
  }
}

/** Which model plays the subject, as things are set. */
export const subjectModelNow = (): string => (forcedOffline() ? 'offline stand-in' : subjectModel());

/**
 * A whole reply, state line and all, with nothing streamed anywhere: for the scripted examiner
 * (record.ts), which takes interviews down and has nobody to show them to as they come.
 */
export async function answerWhole(
  body: AskRequest,
): Promise<{ text: string; offline: boolean; reason?: string; failed?: string }> {
  const c = findCharacter(body.characterId);
  if (!c) return { text: '', offline: false, failed: `nobody on file as ${body.characterId}` };
  const out: { text: string; offline: boolean; reason?: string; failed?: string } = { text: '', offline: false };
  await streamAnswer(
    body,
    c,
    (e) => {
      if (e.type === 'delta') out.text += e.text;
      else if (e.type === 'error') out.failed = e.message;
      else {
        out.offline = e.offline;
        out.reason = e.reason;
      }
    },
    new AbortController().signal,
  );
  return out;
}

/** The case file opened after the verdict: what the subject really was. */
export function debrief(c: Character, nature: 'human' | 'replicant'): Debrief {
  if (nature === 'human') {
    return { headline: `${c.name} was human.`, detail: c.backstory };
  }
  const r = c.replicant;
  return {
    headline: `${c.name} was a replicant: ${r.model}.`,
    detail: `Made for ${r.madeFor}. Alive ${r.age}. The memories: ${r.implants}. The secret: ${r.secret}`,
  };
}

// ---------- http plumbing ----------
function json(res: ServerResponse, status: number, data: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

function readBody(req: IncomingMessage, limit = 64 * 1024): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new Error('invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

const cleanQuestion = (q: unknown): string | null => {
  if (typeof q !== 'string') return null;
  const t = q.trim();
  return t.length > 0 && t.length <= MAX_QUESTION_LENGTH ? t : null;
};

function parseAsk(raw: unknown): { body: AskRequest; character: Character } | string {
  const r = raw as Partial<AskRequest>;
  // a subject who is leaving is not answering anything: nor is one who gets up, or brings out what they
  // have; and the examiner may have asked nothing, and done something else
  const leaving = r.leaving === true;
  const ending = r.ending === 'threaten' || r.ending === 'draw' ? r.ending : undefined;
  const act = ACTS.includes(r.act as Act) ? (r.act as Act) : undefined;
  const aside = r.aside === 'around' || r.aside === 'time' ? r.aside : undefined;
  const question = leaving || ending || act || aside ? '' : cleanQuestion(r.question);
  if (question === null) return `question must be 1-${MAX_QUESTION_LENGTH} characters`;
  const character = typeof r.characterId === 'string' ? findCharacter(r.characterId) : undefined;
  if (!character) return 'unknown character';
  if (r.nature !== 'human' && r.nature !== 'replicant') return 'nature must be human or replicant';
  const sophistication = typeof r.sophistication === 'number' ? Math.min(1, Math.max(0, r.sophistication)) : 0;
  if (!Array.isArray(r.history) || r.history.length > MAX_HISTORY) return 'bad history';
  const history: Exchange[] = [];
  for (const h of r.history) {
    if (typeof h?.question !== 'string' || typeof h?.answer !== 'string' || !h.question || !h.answer)
      return 'bad history';
    history.push({ question: h.question.slice(0, MAX_QUESTION_LENGTH), answer: h.answer.slice(0, 2000) });
  }
  return {
    body: {
      characterId: character.id,
      nature: r.nature,
      sophistication,
      history,
      question,
      smoker: r.smoker === true,
      manner: MANNERS.includes(r.manner as Manner) ? (r.manner as Manner) : 'cooperative',
      unaware: r.nature === 'replicant' && r.unaware === true,
      familiar: r.nature === 'replicant' && r.unaware !== true && r.familiar === true,
      doubt:
        r.nature === 'replicant' && r.unaware === true && typeof r.doubt === 'number'
          ? Math.min(4, Math.max(0, Math.round(r.doubt)))
          : undefined,
      composure: COMPOSURES.includes(r.composure as Composure) ? (r.composure as Composure) : 'settled',
      leaving,
      ending,
      act,
      aside,
      elapsed:
        typeof r.elapsed === 'number' && Number.isFinite(r.elapsed)
          ? Math.min(24 * 3600, Math.max(0, r.elapsed))
          : undefined,
      limit: LIMITS.includes(r.limit as Limit) ? (r.limit as Limit) : 'leave',
      stance: STANCES.includes(r.stance as Stance) ? (r.stance as Stance) : 'seated',
      outside: cleanNoticed(r.outside, { barge: ADVERTS.length, blimp: BLIMP.length }),
    },
    character,
  };
}

/** Handles every /api/* request. Mounted on the Vite dev and preview servers. */
export async function handleApi(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const path = (req.url ?? '').split('?')[0];
  startLogging();
  try {
    if (req.method === 'POST' && path === '/api/log') {
      const body = (await readBody(req, 32 * 1024)) as { events?: unknown };
      // (the reply carries the processor's real speed, so the game can ease off when the machine overheats)
      return json(res, 200, { logged: logClientEvents(body.events), clock: clockSpeed() });
    }
    if (req.method === 'GET' && path === '/api/online') {
      // (whether there is an internet to put questions over: see online.ts)
      return json(res, 200, { online: await isOnline() });
    }
    if (req.method === 'GET' && path === '/api/characters') {
      return json(res, 200, CHARACTERS.map(toPublic));
    }
    if (req.method === 'POST' && path === '/api/rate') {
      const question = cleanQuestion(((await readBody(req)) as { question?: unknown }).question);
      if (!question) return json(res, 400, { error: `question must be 1-${MAX_QUESTION_LENGTH} characters` });
      return json(res, 200, await rateQuestion(question));
    }
    if (req.method === 'POST' && path === '/api/voice/precompute') {
      precomputePrepared();
      return json(res, 200, voiceStatus());
    }
    if (path === '/api/voice' && (req.method === 'GET' || req.method === 'POST')) {
      if (req.method === 'POST') loadVoice();
      return json(res, 200, voiceStatus());
    }
    if (req.method === 'POST' && path === '/api/speak') {
      // (the page does not know which voice the server has loaded, so it says how the line goes in both)
      const body = (await readBody(req)) as {
        text?: unknown;
        voice?: unknown;
        speed?: unknown;
        scylla?: { voice?: unknown; pitch?: unknown; intensity?: unknown; sound?: unknown };
      };
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      if (!text || text.length > 600) return json(res, 400, { error: 'text must be 1-600 characters' });
      if (voiceStatus().state !== 'ready') return json(res, 503, { error: 'voice model not ready' });
      const engine = voiceEngine();
      const rate = typeof body.speed === 'number' ? body.speed : 1;
      let how: Sound;
      if (engine === 'scylla') {
        const voice = body.scylla?.voice;
        if (typeof voice !== 'string' || !isVoice(voice)) return json(res, 400, { error: 'unknown voice' });
        how = { voice, speed: Math.min(1.25, Math.max(0.75, rate)), ...scyllaDirection(body.scylla ?? {}) };
      } else {
        if (typeof body.voice !== 'string' || !isVoice(body.voice)) return json(res, 400, { error: 'unknown voice' });
        how = { voice: body.voice, speed: Math.min(1.5, Math.max(0.6, rate)) };
      }
      const speech = await synthesize(text, how);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('X-Voice-Engine', engine);
      res.setHeader('X-Audio-Seconds', speech.seconds.toFixed(3));
      res.setHeader('X-Synth-Ms', speech.synthMs.toFixed(0));
      res.setHeader('X-Speech-Saved', speech.cached ? '1' : '0');
      res.end(speech.wav);
      return;
    }
    if (req.method === 'POST' && path === '/api/debrief') {
      const body = (await readBody(req)) as { characterId?: unknown; nature?: unknown };
      const character = typeof body.characterId === 'string' ? findCharacter(body.characterId) : undefined;
      if (!character) return json(res, 400, { error: 'unknown character' });
      if (body.nature !== 'human' && body.nature !== 'replicant')
        return json(res, 400, { error: 'nature must be human or replicant' });
      return json(res, 200, debrief(character, body.nature));
    }
    if (req.method === 'POST' && path === '/api/ask') {
      const parsed = parseAsk(await readBody(req));
      if (typeof parsed === 'string') return json(res, 400, { error: parsed });
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/x-ndjson');
      res.setHeader('Cache-Control', 'no-cache');
      const abort = new AbortController();
      res.on('close', () => {
        if (!res.writableEnded) abort.abort();
      });
      const startedAt = performance.now();
      let chars = 0;
      let outcome = 'ok';
      await streamAnswer(
        parsed.body,
        parsed.character,
        (e) => {
          if (e.type === 'delta') chars += e.text.length;
          else if (e.type === 'error') outcome = 'error';
          else if (e.offline) outcome = 'offline';
          res.write(`${JSON.stringify(e)}\n`);
        },
        abort.signal,
      );
      log('server', 'ask', {
        character: parsed.character.id,
        turn: parsed.body.history.length + 1,
        chars,
        outcome,
        ms: Math.round(performance.now() - startedAt),
        aborted: abort.signal.aborted,
      });
      res.end();
      return;
    }
    json(res, 404, { error: 'not found' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'server error';
    log('server', 'request-failed', { path, message });
    if (!res.headersSent)
      json(res, message === 'body too large' || message === 'invalid JSON' ? 400 : 500, { error: message });
    else res.end();
  }
}
