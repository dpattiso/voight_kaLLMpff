# Voight-KaLLMpff

**Los Angeles, November 2049. It is raining, it is night, and somebody is
sitting across the table from you who may not be a person.**

Replicants are manufactured people: grown, not born, built for work in the
off-world colonies, and given memories of a life they never had. They are
stronger than we are and at least as clever, and they are not allowed on
Earth. Some come anyway, and pass for human. Finding them is your job. You are
an examiner in the police's replicant-detection unit, and the one tool you
have is the empathy test: questions chosen to upset, and a machine that
watches the subject's eye while you ask them. A person flinches before they
can think. A replicant has to produce the flinch, and that takes a moment.

In this game the subject is played by a language model. It has a name, a job,
a past, a voice and a reason to be in that chair, and it does not want to be
there. It may be human. It may be a replicant that knows what it is and is
lying to you. It may be one that has no idea. Ask it anything, by keyboard or
by voice, watch the eye, and decide: release a person, or retire a machine. Get
it wrong either way and somebody pays for it.

It is a homage to the interrogation scene in _Blade Runner_, and you do not
need to have seen the film to play.

**[Watch the trailer](https://youtu.be/eBkwoTJllJI)** (1:54, with sound).

![The examiner's desk with a subject's file, questions and interview; the machine's screens close up; and a subject's eye through the scope](docs/screenshot.jpg)

_Left: an interview under way. Top right: the machine's screens close up, with
the panels put away. Bottom right: the scope, which shows the eye itself._

## What is in it

- **A subject played by a language model.** Thirty-six characters, each with a
  file, a past, a voice and a reason to be in the chair. Any of them may be
  human or a replicant, and some replicants do not know which they are. Ask
  the prepared questions or anything you like, typed or spoken.
- **A body the model does not control.** Every answer opens with a hidden line
  saying what the subject felt. A simulation turns that into pupil, flush,
  pulse, blinks and flickers of expression, and a replicant's body answers
  late, flat or not at all, by how advanced it is. What gives a subject away
  is the gap between what they say and what the eye does.
- **An eye worth looking at.** Ray-traced in a shader: light bends through the
  cornea, the iris is grown strand by strand, and the room and the traffic
  outside are mirrored in it. No two subjects have the same one.
- **A room, drawn and lit.** The machine with its tubes and bellows, a city
  through the blind, police flyers, haulers and an advertising barge going
  past, smoke in the light, and sound for all of it. It is made in code and
  synthesised in the browser: there are no models to load, and the only
  recordings are what the adverts say, three photographs on a hoarding and
  the film the game opens with (which is made of the same code).
- **An opening.** A minute of film over a burning city, with a score of its
  own, before the game's title. Any key skips it.
- **A voice for everybody.** A neural voice runs on your own machine, each
  character cast by age and accent, and it tightens or shakes with what the
  subject feels.
- **Interviews that can go wrong.** Press too hard and a subject may refuse,
  walk out, get to their feet, or bring out something the desk missed.
- **A subject who knows where they are.** The date, the rain, the room, the
  examiner's coat, what just flew past the window, how long you have kept
  them. In a pause they may say so without being asked.

It runs in the browser, from your own machine: TypeScript, Vite and three.js,
with a small local server for the model and the voice. More than 740 unit
tests cover the simulation, the interview and the scene.

## Run it

Requires Node.js 22 or later (it is developed and checked on 24).

```
npm install
npm run dev
```

Open http://localhost:5173. A normal Chrome or Edge tab works best: the
microphone depends on it.

The game opens with a film, which any key skips. A browser may not let it play
with its sound until the page has been touched: then it asks for a key, and
that key starts it. `http://localhost:5173/?intro=0` goes straight to the
title.

### Install the better voice (recommended)

The game has two neural voices. Out of the box it speaks with Kokoro, which
needs nothing but Node. The better one is
[Scylla's Band](https://github.com/lowkeytea/scyllasband): on a laptop's
processor it makes speech in about a tenth of the time it takes to say (Kokoro
takes over half), and it can be told how much to put into a line, so a subject
who is frightened or angry sounds it. Its runtime is Python, so it wants
Python 3.10 or later and git, and then, once:

```
npm run voice:setup
```

This makes a Python environment in `.voice/` with the runtime in it and
fetches the model beside it (about 470 MB). From then on the game's server
starts it as a helper (`server/scylla-voice.py`) and speaks with it; if it
will not start, the game says so in its log and uses Kokoro. `VK_VOICE_ENGINE`
in `.env` forces one or the other.

It has fourteen voices, American and British. Each was also trained in five
other languages, and the game uses that to give some of the cast an accent the
voice does not come with: an American voice made British, or English with a
German, Italian or Spanish colouring (`sound` in a character's `voice.scylla`, in
`server/characters.ts`; `src/voice/types.ts` lists which pairs stay clear).

`node scripts/voice-sample.mjs` writes a few lines in the Kokoro voices to
`voice-samples/`, to hear them outside the game.

### Prepare the examiner's voice

With the server running, once:

```
npm run voices
```

This speaks and saves every line of the examiner's that is known beforehand
(about 190: the question bank, each subject's own questions, the order to sit,
and the questions of the written-out conversations and scenarios; a minute or
two with Scylla's Band, several with Kokoro, best on mains power) into
`voice-cache/`. After that those lines play instantly and cost nothing during
play. Without it, each is saved the first time it is asked. A question you
type, and everything the subject says, is still made as it is needed.

What the adverts say is not spoken during play at all: the advertising barge's
three lines (one of them in Mandarin) and the five of an airship that is heard
over the city, and now and then seen far off, were recorded once and ship in
`public/adverts`. The game plays each through its own "wall", muffled to the
edge of being made out. `npm run adverts` records them again, and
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
   once: be at the scope before you ask. The scope opens on the whole eye,
   soft away from the iris; scroll to close in, and it sharpens all over.
6. Call it: Human or Replicant. Fewer questions score higher; a wrong call
   costs more than a right one earns. The case file then goes through the
   interview question by question and says what could have been caught.

Subjects do not all sit still for it. Some turn the question on you, some
ask for a lawyer, some go quiet or start to get up. That is their manner,
drawn from temperament and chance, and it says nothing about what they are.
Some replicants do not know they are replicants.

Every subject knows the night they are in: Los Angeles, Monday 15 November
2049, in the rain; the room, the machine and the lens that follows their eye;
the examiner in the brown trench coat across the table; how they themselves
were brought in; and what is going past the windows. Ask about any of it and
they answer as somebody sitting there. They also carry what anybody carries:
a sense of the years, a body with a history, somebody who would miss them, a
rent, an opinion. A crude replicant has the facts of these and none of the
years behind them.

They know the time (the questions begin at about ten past nine), and in a
pause one who is the sort will say something without being asked: a dry word
about a police flyer going by, say. You can keep typing while they talk. One
subject has only fifteen minutes before she is due elsewhere, says so more and
more as it runs down, and walks out if she is kept past it.

What a replicant knows of itself changes with the level, and the harder the
level the less there is to hear. At the bottom most of them know what they
are, and many of those work on the examiner: that they have met, that they are
of one batch, that the examiner has only forgotten. A crude one does it often
and badly; the best, a Nexus-6, says one light thing once that could mean
anything. At the top most replicants do not know what they are and answer
sincerely, so only the eye gives them away. Some of those, pressed hard for
long enough, begin to see it for themselves. Nothing in the game settles
whether the ones who claim to know you are right.

The pupil answers to light as well as to questions, and more strongly: a
searchlight through the blind closes it by a third in half a second, and
something standing in front of the window lets it creep wider. It is a reflex
that people and replicants share, so it tells you nothing, but it can hide a
response or fake one. Ask when the window is clear; the machine discards a
pupil reading the light has spoiled, and the question is still spent.

Nobody sits through it for ever. Hard questions one after another wear a
subject down (the dossier shows them _settled_, _restless_, _on edge_), and a
plain question lets them settle. Press an on-edge subject once more and most
walk out: the chair is empty, you call it on what you have, and it costs you.

Not all of them only walk out. Some get to their feet and come over the table
at you, and a few of those have a weapon the desk missed. How likely that is
comes from each subject's background (a suspended guard is not a clockmaker),
and not from what they are, so a weapon on the table proves nothing. Besides
asking, you can **say nothing** and let a silence sit, order a standing subject
to **sit down**, or **back off** and let them go. The subject is never seen:
what tells you they are on their feet is the chair, the machine's arm going up
after them, and the eye leaving the picture and coming back seen from further
below and looking past you. While it is off the lens the machine reads LOST
and takes no reading. (It loses the pupil behind a smoker's smoke, too.) Before a weapon there is a last warning, said aloud,
flat and quiet, and the file reads _dangerous_. With a weapon on you there are ten seconds to give a
verdict or back off. Sit there and you are shot, which ends your career file:
the next examiner starts from nothing.

Anybody can be let go, at any time, by telling them so: "You're free to go",
in whatever words, typed or spoken. There is no button for it. What the
examiner says is read for it by the same model that rates questions (and by a
plain rule when there is none), the subject says a last thing and leaves, and
the file closes as a release with no verdict asked. Releasing a person is the
right result; releasing a replicant is one let out of the door.

Difficulty was retuned for the scope. People differ in their own flicker of
expression as they do in everything else, so an advanced replicant's sits
inside the human range: an examiner who times every flicker is right about
three times in four at level 10, against two in three from the machine alone.

Difficulty (1 to 10) sets how advanced the replicants are. The more advanced
the model, the closer its responses sit to a human's. Higher levels also take
away the machine's readouts and shorten the question budget.

There are three views, and scrolling goes through them. In the _room_ you see
the whole machine. The _monitor_ pushes in on its main screen so the eye fills
the frame, still as the tube shows it. The _scope_ puts the machine aside and
shows the eye directly, full screen, as a film camera would: it opens on the
iris, sharp there and soft toward the corners, a darting eye or a blink is
blurred by the shutter, and bright points flare. The softness goes as you close
in, so that small things can be read. The eye is ray-traced (light bends
through the cornea, and the room is mirrored in it, with the traffic passing
the window exactly as it is outside), its iris is grown strand by strand, and
its lids and skin are lit as surfaces with pores and folds.

| Key                 | What it does                                                  |
| ------------------- | ------------------------------------------------------------- |
| 1, 2, 3             | The room, the monitor, the scope                              |
| F3, F2              | The monitor or the scope, and back                            |
| Esc                 | Shuts the manual or a menu; otherwise, back to the room       |
| F                   | Full screen, and back                                         |
| H or F4             | Puts the panels away and leaves the picture; brings them back |
| R                   | The machine's reticle in the scope, on or off                 |
| Backquote (`` ` ``) | The developer console                                         |

The subject's answers come over the internet. With no connection the question cards, the box and
the microphone are shut until it is back; a verdict can still be given on what has been heard.

There is no settings screen. The settings are in the developer console: press
the backquote key and open **Options**. The game remembers them. Besides those
below, there are the subject's and examiner's voices and the sound of the room,
each on or off.

**Pictures a second** sets how many pictures a second are drawn: _30_ (the default), _60_, or _all_ the screen
offers. Thirty halves the work asked of the graphics card, which matters on a laptop that slows its
processor when the card runs hot.

How sharp the picture is drawn is settled by the game. Where the browser will say how long the graphics
card spends on each picture, the card is held to under half the time between pictures, and the sharpness
is whatever keeps it there; elsewhere the game goes by whether pictures arrive on time. Every shader is
made ready behind the loading screen, so nothing stops to be compiled in the middle of an interview.

**Picture** switches between _film_ and _plain_. Film photographs the room instead of only drawing
it: the window's light comes in through the blind's slats and is traced through the smoke, so it
falls in stripes and hangs in the air as shafts; a lens holds focus on the main screen and lets
the rest go soft; corners and recesses are shaded; metal and glass reflect this room; the casing
has wrinkle paint, dust and lettering; the table has a dull finish, scratched, ringed and dusty, that
takes a glow from the machine's lamps; the window has a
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
and their whites yellow; the tired are dark under the eye. A handful have
had their eyes done: iris implants the colour of the signs, which light
themselves, and lashes dyed to match. They are bought, by people and by
replicants alike, and tell you nothing.

Each panel (the subject's file, the questions, the interview) has a **–**
button in its title bar that folds it down out of the way of the scene; **+**
brings it back, and the game remembers how you left them. The line for asking
a question stays when the transcript is folded.

**Music** is optional and off unless you turn it on (_soft_ or _on_, under
**Options** in the developer console). It is a suite of four slow movements for synthesiser,
written for the game and worked out afresh each time it is played: held
chords on a detuned brass pad, a lead that bends into its notes, bells with
long echoes, a pedal bass and a very large hall. (The opening's score is another piece, and is
part of its film.)

The developer console is always there but kept out of sight: press the
backquote key (`` ` ``, top left of the keyboard) to show or hide it. It
exposes the hidden model, the scene controls and the game's settings (**Options**:
voices, sound, music and the picture). Adding `?debug` to the
address starts with it showing, and without the opening film.

With the console up, **T** (or **View → the trace**) puts a chart recorder
across the top of the window: the conversation and the subject's pupil, flush,
heart, nerves and anger against one clock, with what the subject is written at
its head. Each question is ruled across every line where it landed, the pupil's
line carries a band where a person's response would have begun and a marker
where this one's did, and every reading is labelled green if it is what a
person gives and red if it is what a replicant gives, by the same rules the
case review uses afterwards. The wheel shows more or less time, dragging goes
back, and a double click returns to the present. It is there because speech
and drawing run a little behind what the body does, so it is hard to tell by
watching whether the game is behaving as it should.

Interviews that go wrong are hard to bring about by hand: they take the right
subject, pressed for the right length of time, and luck. So each one is also
written out as a scenario (`src/game/scenarios.ts`): a refusal talked round, a
silence filled, a walkout, a subject who gets up and sits when told, or will
not, a hand under the table that comes back empty, a weapon called in time,
backed off from, or sat in front of, and somebody told they are free to go.
The console's **Scenarios** menu plays any one of them, or all twelve in turn, with no model asked anything. Each
step puts a note in the transcript of what there is to see, and the run ends
by saying whether it came out as written. Nothing a scenario does goes on your career file. The tests play
the same scenarios and hold them to the same expectations.

Whether a person and a replicant can still be told apart at each level rests
on the model as much as on the simulated body, because the model says how hard
every question landed and the body goes by that. So there is a scripted
examiner (`src/sim/recorder.ts`): it puts the same eight questions to members
of the cast at chosen levels, each of them once as a person and once as a
replicant, and writes every reply down exactly as it came. `npm run record`
does that against the real model, which costs money (eight calls an
interview; `--dry` lists who would be questioned and asks nobody). The
interviews are kept in `src/sim/recordings/`, and from then on cost nothing:
`npm run record -- --report` puts each through the body many times over and
prints how often a by-the-book examiner would call it right, with and without
what the model reported; the tests hold the recordings to the house rules and
check that replicants still read clear of people; and the console's **play
scripted interview** list plays any of them in the room. **Save this interview
as a recording**, in the same menu, saves the interview you are in the middle
of in the same form.

## How it works

| Part        | Where                                            | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scene       | `src/machine`, `src/eye`, `src/crt`, `src/scene` | three.js. The eye is a procedural shader shown through a CRT pass, with a ray-traced eyeball (`eyeShader.ts`), an iris grown strand by strand (`irisFibres.ts`) and a direct scope view filmed through a lens (`scopeShader.ts`, `shutter.ts`). The picture's sharpness is governed by how long the graphics card says it spends on each frame (`GpuTimer.ts`, `AdaptiveResolution.ts`), and every shader is compiled behind the loading screen (`warmUp.ts`, `loading.ts`).                                                                                                                                                                                                                                                                                                                                                    |
| Biometrics  | `src/sim`                                        | A response model per subject drives pupil, flush, pulse, and the small involuntary movements of the face (`MicroExpressions.ts`). The machine measures from the signals alone. `examiner.ts` is the reference examiner used to tune the difficulty curve.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Subject     | `server`                                         | Characters, prompts and the API, served by the Vite dev server under `/api`. The hidden parts of a character never reach the browser.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Game        | `src/game`                                       | Interview flow, question bank, scoring, career and interface. What a subject does when pressed too far is `escalation.ts`; whole interviews written out for the tests and the console are `scenarios.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Voice       | `src/voice`, `server/tts.ts`                     | Two neural voices synthesised by the local server, each character with their own. Scylla's Band, where it is installed (`npm run voice:setup`, `server/scylla.ts`), makes speech about ten times faster than real time on a laptop CPU and is directed line by line: how much the subject puts into it follows their state (`src/voice/strain.ts`). Otherwise Kokoro, about twice real time; first use downloads about 325 MB. If neither can load, or the machine is too slow for them, the answers are written and not spoken, and the game says why.                                                                                                                                                                                                                                                                         |
| Sound       | `src/audio`                                      | Rain, room tone, machine sounds, breath and passing flyers, synthesised in the browser; the optional music (`Music.ts`); and the recorded adverts, muffled (`adverts.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Light       | `src/scene/LightRig.ts`                          | Traffic outside the window (`Traffic.ts`, `craft.ts`: rounded speeders that bank along spline paths and keep clear of one another, far lanes, a rare hauler that hovers and scans with its searchlights, an advertising barge), flyers overhead and drifting neon. One lighting state drives the room and the subject's eye, and the pupil reacts to it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Performance | `src/game/cues.ts`                               | The subject's answer can carry stage cues (`[pause]`, `[look away]`, `[drag]`…) that the game acts out on the eye, the breath and the cigarette rather than speaking. Each answer also opens with a hidden state line (`src/sim/state.ts`): what the subject felt, how wound up and angry they are, and what a smoker does with the cigarette, and what they mean to do about being questioned (stay, refuse, leave, threaten, attack: how far that is allowed to go is `src/game/escalation.ts`). The body, the voice (`src/voice/strain.ts`) and the smoking (`src/scene/Cigarette.ts`) follow it. The subject is also told where they are (`server/prompts.ts`) and, with each question, what has just gone past the windows: the hauler, the police, the advertising barge and what it was selling (`src/game/outside.ts`). |

## If something goes wrong

The game keeps a log in `logs/`, one file per day, one JSON object per line.
Every line is forced to disk as it is written, so the file survives a crash
or a power cut up to the last few seconds. It records what the server did
(questions, speech, errors, CPU and memory every ten seconds) and what the
page was doing (frame rate, resolution, memory, battery, graphics chip).

The game is held back on purpose, because running flat out makes a thin
laptop very hot, and a hot laptop slows its processor until everything
stutters. The voice is made on one processor thread (two for Kokoro;
`VK_VOICE_THREADS` in `.env` changes it), the picture is drawn thirty times a
second unless you ask for more, and the graphics card is kept to under half
the time between pictures. The log's client heartbeat gives `card` (how much
of that allowance is in use), `ratio` (the sharpness chosen) and `workMs` (the
page's own work per picture).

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
- When `clock` falls below a half, the game says so on screen, holds itself to
  thirty pictures a second and softens the picture until the machine has
  cooled.

`npm run voice:bench` measures the Kokoro voice directly (`npm run voice:bench -- 4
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
npm run intro      # the opening, live, on a server of its own (see below)
npm run record     # the scripted examiner, against the real model (see above; --report asks nobody)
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

### The opening

The film the game opens with (`public/opening.mp4`) is recorded from a page of
its own in `intro/`, which draws the game's eye and a city made for it.
`npm run intro` runs that page at http://localhost:5174. It plays the shots
round and round until a key is pressed, which brings up the name. After that
**1** to **4** show one shot by itself and **T** plays the whole title once
through; **M** stops the sound at any time. The notes at the head of `intro/main.ts` list the rest. With `?capture` in its
address the page draws a frame only when it is asked for one, and hands over
its sound and its score (`intro/sound.ts`, `intro/music.ts`) as files, which is
how the film is made; the joining up is done outside this repository, and the
films made besides the game's own go in `video/`, which is not kept in it.

The name at the end of the film is set in Phil Steinschneider's
[Blade Runner Movie Font](https://www.dafont.com/blade-runner-movie-font.font).
The font is not ours to hand on, so it is not here: put it in `intro/fonts` to
see it on that page, which otherwise uses a plainer letter.

### Credits

The photographs on the city's hoarding are other people's:
[public/city/CREDITS.txt](public/city/CREDITS.txt) says whose, and under what
licence.

### House rule

For the built-in question bank: nothing involving harm to
children or similar content. A unit test enforces it.

Ideas for later are in [docs/FUTURE.md](docs/FUTURE.md).

## Licence

Copyright (C) 2026 David Pattison.

The game's code is free software under the
[GNU Affero General Public License](LICENSE), version 3 or (as you prefer) any
later version. You may use it, change it, share it and sell it. In return, if
you give anybody a copy, or put a changed version online for people to play,
you must offer those people the complete source of your version, under this same
licence, and keep the copyright notices.

**It comes with no warranty of any kind, and to the extent the law allows its
author is not liable for anything that comes of using it.** Sections 15 and 16
of the licence say so in full. What the subject says is made up by a language
model as you play, and the calls to that model are charged to whoever runs the
game.

The licence does not cover what is not the author's to give: the photographs on
the hoarding (see [their credits](public/city/CREDITS.txt)), the lettering of
the name in the opening film, and the voices and other packages the game
installs, each of which has terms of its own.

This is an unofficial homage, made by a fan. It is not connected with, or
approved by, the owners of _Blade Runner_, whose names and marks are their own.
