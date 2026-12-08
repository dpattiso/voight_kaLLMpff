# Future additions

Ideas to pick up once the game is fully playable (milestones 1 to 6 done).
Nothing here is scheduled.

## Eye

- Eyelid, further: lid thickness seen at an angle, skin that bunches at the
  corners, deeper subsurface scattering.
- Lashes that curl in depth and cast a soft shadow on the eye.
- A tear that actually forms and runs, rather than only a brighter tear line.
- Eyebrows, for the wider shots, and brow movement as expression.
- Pupil shape that goes slightly irregular at small sizes.
- Micro-expressions, further (flickers of expression, lid tremor and sweat
  are in, and follow the difficulty curve): the reference examiner
  (`examiner.ts`) reads only the instruments, so the difficulty curve has
  not been retuned for a player who also uses the scope; crow's feet at the
  outer corner on a flinch; flickers that differ by kind of question;
  blur on the flicker itself.
- A true reflection in the cornea. The window in the eye is drawn to the
  same pattern as the room's and driven by the same lighting, but it is not
  the room's window: that one is behind the subject. A real one would mean
  giving the room a wall and a window on the examiner's side.
- Scope camera, further: a focus the examiner can pull by hand; out-of-focus
  highlights with the shape of the lens's iris; motion blur without the
  faint stepping a very fast eye movement shows close in; a cheaper lens
  pass for integrated graphics, where the scope now runs below full frame
  rate.
- Lids and skin, further: they are a lit surface drawn by the shader, not a
  mesh, so they do not hide one another as the head turns. Real geometry
  (or scanned skin detail) would give lashes that stand off the lid in
  depth, lashes mirrored in the cornea, fine hair on the skin, and a lid
  edge that rolls as it closes.
- Grown iris, further: a brown eye's matted, velvety front layer; pigment
  that follows individual strands; light scattering inside pale strands;
  growing the strands off the main thread (it is a quarter-second pause when
  a subject sits down).
- Reflections in the cornea taken from the actual scene (the machine's
  screens as they are at that moment) rather than a modelled room.
- Motion, further: head turns rather than only shifts; more cues (a laugh, a
  shrug felt as a head movement, a flinch).

## Machine and room

- Traffic, further (craft now fly spline paths in three dimensions outside
  the window: near lanes, the middle air, far lanes, a rare slow hauler with
  searchlights, and a rarer advertising barge with a lit screen, a jingle
  and an announcer, recorded ahead and heard as if through a wall, who names
  each advert as it comes up, one of them in Mandarin): more adverts, and
  moving ones; more languages; craft that bank into their turns.

- Hand-modelled machine (Blender, GLB) to replace the code-built geometry.
- Make the sensor arm and lens a visible feature rather than tucked behind
  the housing.
- A visible table surface with reflections of the screens.
- Atmosphere, further (there is now rain on the window glass, dust that
  glints in the light shafts, and the examiner's ashtray with a cigarette
  burning on its rim): rain in the window as the eye reflects it; drops that
  bend the view rather than only darken it; the ember lighting the inside of
  the dish; ash that grows and falls; the examiner able to take a drag.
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

- Voice off the processor altogether. It is fast enough at two threads on a
  cool machine, but it competes for heat with everything else: a hosted
  voice, or the model run on the graphics card (DirectML failed on one of
  its layers; a newer runtime may not), would take it out of the contest.
- The dev server leaves the old voice worker running each time it reloads
  itself after a change to server code, so memory climbs through a long
  session of edits. Restarting `npm run dev` clears it.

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
- Music, further (there is now an optional suite of four movements for
  synthesiser, written out bar by bar as it plays): have it step back under
  speech and come forward in the silences; let the interview colour it
  (darker as a subject comes to the edge, the warm movement after a correct
  verdict); a fifth movement for the verdict screen; a proper volume control
  in place of off, soft and on.

- Voice treatment: a little room reverb on the subject, intercom filtering
  on the examiner.
- Offline speech recognition, so dictation works outside Chrome and Edge.

- Recorded or sampled ambience to replace the synthesised rain and hum.
- Duck the room sound under speech; a volume control.

## Game

- Roll the subject's nature on the server so it cannot be read from the
  browser's developer tools.
- A case log: past subjects, verdicts and transcripts.
- Replay, further: step frame by frame; replay any earlier question from the
  case file, not only the last; mark the flicker on a strip beside the
  counter.
- Notes, further: have the machine compare a retelling with the pinned
  original and show what changed; pin a claim from the dossier.
- Pushing back, further (a subject pressed too far now gets up and leaves,
  and shows it coming): a third verdict, "released without finding", for
  when they have gone; a lawyer who arrives; something the examiner can do
  to settle a subject besides spending a question (offer a cigarette, a
  glass of water, a pause).
- Difficulty, further: the reference examiners judge the machine and the
  scope only. One that also judged the spoken answers (thin memories,
  word-for-word retelling) would let the three be balanced against each
  other.
- The debrief, further: judge the spoken answers too (was the memory thin,
  did the retelling match), not only what the machine read.
- Career reset button.
- Interface, further (panels now fold down to their title bars, and the
  developer console is on a key): one key to fold everything away at once;
  panels that can be dragged; a folded interview panel that still shows the
  line being spoken.
