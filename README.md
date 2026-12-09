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

What the advertising barge announces is not spoken during play at all: the
three lines were recorded once and ship in `public/adverts` (one of them is in
Mandarin). The game plays each through its own "wall", muffled to the edge of
being made out. `npm run adverts` records them again, and
`src/audio/adverts.ts` holds what each wall does.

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
4. Listen to the answers. Implanted memories are accurate but thin. **Pin**
   an answer to keep it under the transcript, then have the subject retell
   it (_Ask again_) or put their own words back to them (_Quote_).
5. Use the scope for what the screen is too coarse to show: the flicker of
   expression a person cannot hold back, a trembling lid, sweat. It is shown
   once: be at the scope before you ask.
6. Call it: Human or Replicant. Fewer questions score higher; a wrong call
   costs more than a right one earns. The case file then goes through the
   interview question by question and says what could have been caught.

Subjects do not all sit still for it. Some turn the question on you, some
ask for a lawyer, some go quiet or start to get up. That is their manner,
drawn from temperament and chance, and it says nothing about what they are.
Some replicants do not know they are replicants.

The pupil answers to light as well as to questions, and more strongly: a
searchlight through the blind closes it by a third in half a second, and
something standing in front of the window lets it creep wider. It is a reflex
that people and replicants share, so it tells you nothing, but it can hide a
response or fake one. Ask when the window is clear; the machine discards a
pupil reading the light has spoiled, and the question is still spent.

Nobody sits through it for ever. Hard questions one after another wear a
subject down (the dossier shows them _settled_, _restless_, _on edge_), and a
plain question lets them settle. Press an on-edge subject once more and they
walk out: the chair is empty, you call it on what you have, and it costs you.

Difficulty was retuned for the scope. People differ in their own flicker of
expression as they do in everything else, so an advanced replicant's sits
inside the human range: an examiner who times every flicker is right about
three times in four at level 10, against two in three from the machine alone.

Difficulty (1 to 10) sets how advanced the replicants are. The more advanced
the model, the closer its responses sit to a human's. Higher levels also take
away the machine's readouts and shorten the question budget.

The **View** setting chooses what you look at. _Monitor_ (or F3) pushes in
on the machine's main screen so the eye fills the frame, still as the tube
shows it. _Scope_ (or F2) puts the machine aside and shows the eye directly, full
screen, as a film camera would: the lens is sharp on the iris and soft in
front of and behind it, a darting eye or a blink is blurred by the shutter,
and bright points flare. Scroll to close in on the iris, Esc to return to
the room. The **Eye**
setting chooses how the eye is drawn: _cinematic_ ray-traces the eyeball
(light bends through the cornea, and the room is mirrored in it, with the
traffic passing the window exactly as it is outside), grows the
iris strand by strand, and lights the lids and skin as surfaces with pores
and folds; _classic_ is the original painted eye. What the subject does, and what the instruments read, is
identical in both.

The subject's answers come over the internet. With no connection the question cards, the box and
the microphone are shut until it is back; a verdict can still be given on what has been heard.

**Picture** switches between _film_ and _plain_. Film photographs the room instead of only drawing
it: the window's light comes in through the blind's slats and is traced through the smoke, so it
falls in stripes and hangs in the air as shafts; a lens holds focus on the main screen and lets
the rest go soft; corners and recesses are shaded; metal and glass reflect this room; the casing
has wrinkle paint, dust and lettering; the table is scratched, ringed and dusty; the window has a
frame, a sill and glazing bars that throw their own shadows; and the result is printed as film, with grain. Plain leaves
that out for a graphics card that cannot keep up, and is what an integrated card starts on.

**Screens** switches the monitors between _CRT_ (the default: a 576-line broadcast picture on
staggered stripes of red, green and blue phosphor, with the noise under the mask) and _sharp_. The
stripes belong to the tube, so they beat against the display's own pixels as the view closes in.

In the scope and at the monitor the wheel closes in and dragging moves the picture about, never
out past what the plain view shows. The room is set out in `src/scene/layout.ts`: the subject sits
at the right-hand end of the table, just out of view, looking into the lens the machine's arm holds
out to them, with the window ahead and to their right. They can see out of it, and now and then
something passing takes their eye.

No two subjects have the same eye. Their file gives what belongs to who they
are (complexion, age, the cut of the lids, what they have painted on), and
everything else is settled from their own number: the colour and thickness of
the lashes, the flesh of the inner corner, the grain and oil of the skin,
freckles, the shadow under the eye, the cast of the white. The old go grey
and their whites yellow; the tired are dark under the eye.

Each panel (the subject's file, the questions, the interview) has a **–**
button in its title bar that folds it down out of the way of the scene; **+**
brings it back, and the game remembers how you left them. The line for asking
a question stays when the transcript is folded.

**Music** is optional and off unless you turn it on (_soft_ or _on_, in the
subject's file). It is a suite of four slow movements for synthesiser,
written for the game and worked out afresh each time it is played: held
chords on a detuned brass pad, a lead that bends into its notes, bells with
long echoes, a pedal bass and a very large hall.

The developer console is always there but kept out of sight: press the
backquote key (`` ` ``, top left of the keyboard) to show or hide it. It
exposes the hidden model and the scene controls. Adding `?debug` to the
address starts with it showing.

## How it works

| Part        | Where                                            | Notes                                                                                                                                                                                                                                                                                                                                                    |
| ----------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scene       | `src/machine`, `src/eye`, `src/crt`, `src/scene` | three.js. The eye is a procedural shader shown through a CRT pass, with a ray-traced eyeball (`eyeShader.ts`), an iris grown strand by strand (`irisFibres.ts`) and a direct scope view filmed through a lens (`scopeShader.ts`, `shutter.ts`). Resolution adapts to the GPU.                                                                            |
| Biometrics  | `src/sim`                                        | A response model per subject drives pupil, flush, pulse, and the small involuntary movements of the face (`MicroExpressions.ts`). The machine measures from the signals alone. `examiner.ts` is the reference examiner used to tune the difficulty curve.                                                                                                |
| Subject     | `server`                                         | Characters, prompts and the API, served by the Vite dev server under `/api`. The hidden parts of a character never reach the browser.                                                                                                                                                                                                                    |
| Game        | `src/game`                                       | Interview flow, question bank, scoring, career and interface.                                                                                                                                                                                                                                                                                            |
| Voice       | `src/voice`, `server/tts.ts`                     | A neural voice (Kokoro) synthesised by the local server, about four times faster than real time on a laptop CPU, with each character's own voice. Falls back to the browser's speech synthesis, and says so, if the model cannot load. First use downloads about 325 MB.                                                                                 |
| Sound       | `src/audio`                                      | Rain, room tone, machine sounds, breath and passing flyers, synthesised in the browser.                                                                                                                                                                                                                                                                  |
| Light       | `src/scene/LightRig.ts`                          | Traffic outside the window (`Traffic.ts`, `craft.ts`: rounded speeders that bank along spline paths and keep clear of one another, far lanes, a rare hauler that hovers and scans with its searchlights, an advertising barge), flyers overhead and drifting neon. One lighting state drives the room and the subject's eye, and the pupil reacts to it. |
| Performance | `src/game/cues.ts`                               | The subject's answer can carry stage cues (`[pause]`, `[look away]`, `[drag]`…) that the game acts out on the eye, the breath and the cigarette rather than speaking.                                                                                                                                                                                    |

## If something goes wrong

The game keeps a log in `logs/`, one file per day, one JSON object per line.
Every line is forced to disk as it is written, so the file survives a crash
or a power cut up to the last few seconds. It records what the server did
(questions, speech, errors, CPU and memory every ten seconds) and what the
page was doing (frame rate, resolution, memory, battery, graphics chip).

The voice model is limited to two CPU threads and the picture to a pixel
ratio of 1.5 (1.0 on battery), because running both flat out makes a thin
laptop very hot. `VK_VOICE_THREADS` in `.env` changes the first.

### The voice is slow

If speech takes longer to make than to say, the computer is almost certainly
overheating. A laptop that gets too hot slows its processor to a fraction of
its speed to protect itself, and the voice, which is all processor, slows with
it. The game watches for this:

- The server times a small fixed sum every few seconds and logs the result as
  `clock` in its heartbeat: the processor's real speed, from 0 to 1 of the
  best it has managed. It also logs `processor-throttled` and
  `processor-recovered`. Each `speak` line gives the time taken (`synthMs`)
  against the length of the speech (`audioS`).
- When `clock` falls below a half, the game says so on screen, halves its
  frame rate and softens the picture until the machine has cooled.

`npm run voice:bench` measures the voice directly (`npm run voice:bench -- 4
60` for four threads over a minute). On a healthy machine two threads make
speech in under half the time it takes to say. If the figure climbs as the
run goes on, the machine is throttling: check its vents and fans, and any
vendor setting for cooling or performance.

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
