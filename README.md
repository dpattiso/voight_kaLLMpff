# Voight-KaLLMpff

A browser game about the empathy test from a certain rain-soaked future.
You are the examiner. Across the table sits a subject, played by a language
model, who is either human or a replicant trying to pass. Ask questions,
watch the eye and the instruments, and give your verdict.

## Run it

Requires Node.js 20 or later.

```
npm install
npm run dev
```

Open http://localhost:5173. A normal Chrome or Edge tab works best: the
microphone depends on it.

`node scripts/voice-sample.mjs` writes a few lines in the game's voices to
`voice-samples/`, to hear them outside the game.

### Prepare the examiner's voice (recommended)

Speech is the heaviest thing the game does. With the server running, once:

```
npm run voices
```

This speaks and saves all the prepared questions (about 95, a few minutes,
best on mains power) into `voice-cache/`. After that the examiner's prepared
questions play instantly and cost nothing during play. Without it, each is
saved the first time it is asked.

### Credentials

The subject is played through the Claude API. Either sign in once with the
Anthropic CLI:

```
ant auth login
```

or copy `.env.example` to `.env` and set `ANTHROPIC_API_KEY`. Without
credentials the game still runs, with a canned offline stand-in for the
subject.

`.env` also sets the models (`VK_SUBJECT_MODEL`, `VK_RATER_MODEL`, both
`claude-opus-5-5` by default) and `VK_OFFLINE=1` to skip the API entirely.

## How to play

The in-game **Manual** button explains how to read the machine. In short:

1. Calibrate with neutral questions.
2. Provoke with prepared or free-text questions (typed or spoken).
3. Read the response: how quickly the pupil dilates after the question lands,
   how strongly the subject flushes, whether the response fits the question.
4. Listen to the answers. Implanted memories are accurate but thin.
5. Call it: Human or Replicant. Fewer questions score higher; a wrong call
   costs more than a right one earns.

Difficulty (1 to 10) sets how advanced the replicants are. The more advanced
the model, the closer its responses sit to a human's. Higher levels also take
away the machine's readouts and shorten the question budget.

Add `?debug` to the address for the developer panel, which exposes the hidden
model and the scene controls.

## How it works

| Part        | Where                                            | Notes                                                                                                                                                                                                                                                                    |
| ----------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Scene       | `src/machine`, `src/eye`, `src/crt`, `src/scene` | three.js. The eye is a procedural shader shown through a CRT pass. Resolution adapts to the GPU.                                                                                                                                                                         |
| Biometrics  | `src/sim`                                        | A response model per subject drives pupil, flush and pulse. The machine measures from the signals alone. `examiner.ts` is the reference examiner used to tune the difficulty curve.                                                                                      |
| Subject     | `server`                                         | Characters, prompts and the API, served by the Vite dev server under `/api`. The hidden parts of a character never reach the browser.                                                                                                                                    |
| Game        | `src/game`                                       | Interview flow, question bank, scoring, career and interface.                                                                                                                                                                                                            |
| Voice       | `src/voice`, `server/tts.ts`                     | A neural voice (Kokoro) synthesised by the local server, about four times faster than real time on a laptop CPU, with each character's own voice. Falls back to the browser's speech synthesis, and says so, if the model cannot load. First use downloads about 325 MB. |
| Sound       | `src/audio`                                      | Rain, room tone, machine sounds, breath and passing flyers, synthesised in the browser.                                                                                                                                                                                  |
| Light       | `src/scene/LightRig.ts`                          | Flyers passing the window and drifting neon. One lighting state drives the room and the subject's eye, and the pupil reacts to it.                                                                                                                                       |
| Performance | `src/game/cues.ts`                               | The subject's answer can carry stage cues (`[pause]`, `[look away]`, `[drag]`…) that the game acts out on the eye, the breath and the cigarette rather than speaking.                                                                                                    |

## If something goes wrong

The game keeps a log in `logs/`, one file per day, one JSON object per line.
Every line is forced to disk as it is written, so the file survives a crash
or a power cut up to the last few seconds. It records what the server did
(questions, speech, errors, CPU and memory every ten seconds) and what the
page was doing (frame rate, resolution, memory, battery, graphics chip).

The voice model is limited to a quarter of the CPU's threads and the picture
to a pixel ratio of 1.5 (1.0 on battery), because running both flat out makes
a thin laptop very hot. `VK_VOICE_THREADS` in `.env` changes the first.

## Development

```
npm run check      # everything below, in one go
npm run lint       # ESLint
npm run format     # Prettier, rewriting files (format:check only reports)
npm run typecheck  # TypeScript, no output
npm test           # unit tests
npm run build      # type-check and production build
```

Git hooks (husky) are installed by `npm install`:

- **before a commit**: the files being committed are linted and formatted
  (lint-staged), then the whole project is type-checked;
- **before a push**: the unit tests run.

The same checks, plus a production build, run on GitHub for every push to
`main` and every pull request (`.github/workflows/ci.yml`).

On Windows, if PowerShell refuses to run `npm` because scripts are disabled,
use `npm.cmd` instead (`npm.cmd run dev`).

House rule for the built-in question bank: nothing involving harm to
children or similar content. A unit test enforces it.

Ideas for later are in [docs/FUTURE.md](docs/FUTURE.md).
