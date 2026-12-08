# Future additions

Ideas to pick up once the game is fully playable (milestones 1 to 6 done).
Nothing here is scheduled.

## Eye

- Eyelid, further: lid thickness seen at an angle, skin that bunches at the
  corners, deeper subsurface scattering.
- Lashes that curl in depth and cast a soft shadow on the eye.
- A tear that actually forms and runs, rather than only a brighter tear line.
- A view wide enough to show the whole inner corner on a glance, and the
  outer corner at all.
- Eyebrows, for the wider shots, and brow movement as expression.
- Pupil shape that goes slightly irregular at small sizes.
- Reflections in the cornea taken from the actual scene (the examiner, the
  machine's screens) rather than a drawn window.
- Iris seen through the cornea with true refraction as the eye turns.
- Motion, further: head turns rather than only shifts; more cues (a laugh, a
  shrug felt as a head movement, a flinch).

## Machine and room

- Hand-modelled machine (Blender, GLB) to replace the code-built geometry.
- Make the sensor arm and lens a visible feature rather than tucked behind
  the housing.
- A visible table surface with reflections of the screens.
- Dust motes in the light shafts; rain visible on the window.
- An ashtray and a visible cigarette; the examiner's own.
- A speeder's shadow sweeping through the smoke shafts as a moving wedge
  (they currently dim as a whole), and the flyer's searchlight as a beam.
- A screen-space lens streak on every bright highlight, not just the window.

## Instruments

- The small monitors are hard to read at their on-screen size: add a way to
  enlarge one, or a zoomed inset.
- Remove the constant offset in measured latency (detection lag).

## Performance

- Remaining cost is mostly per-pixel: the post-processing passes and the two
  smoke sheets. Half-resolution bloom, or compositing smoke at lower
  resolution, would let integrated graphics hold a higher pixel ratio.
- Measure GPU time directly (timer queries) so resolution can be raised with
  known headroom instead of by probing.
- A frame-rate limit option (30 fps) for running cool on battery.
- Use the discrete GPU when the machine has one: the browser picks the
  integrated chip unless Windows is told otherwise.

## Audio

- More expressive voices: the neural voice is natural but even-tempered. It
  does not whisper, hesitate or crack. A hosted expressive voice (for example
  ElevenLabs) is the upgrade, at a cost per line.
- The subject's answers still have to be spoken live, and under the load of
  the game the voice model can run slower than real time. Options: a hosted
  voice, a GPU runtime that supports this model (DirectML does not), or a
  second machine doing the speaking.
- Precompute fixed responses too, if any are ever added (the examiner's
  prepared questions already are: `npm run voices`).
- A volume control, and separate levels for voice and room sound.

- Voice treatment: a little room reverb on the subject, intercom filtering
  on the examiner.
- Offline speech recognition, so dictation works outside Chrome and Edge.

- Recorded or sampled ambience to replace the synthesised rain and hum.
- Duck the room sound under speech; a volume control.

## Game

- Roll the subject's nature on the server so it cannot be read from the
  browser's developer tools.
- A case log: past subjects, verdicts and transcripts.
- Career reset button.
