# Future additions

Ideas to pick up once the game is fully playable (milestones 1 to 6 done).
Nothing here is scheduled.

## Eye

- Eyelid, further: lid thickness seen at an angle, deeper subsurface scattering.
- The face round the eye, further (a brow of the subject's own, loose hair
  by the temple, the side of the nose, and the shadows the brow and nose
  throw across the eye are in, though the scope does not draw back far
  enough to show the brow, having no whole face to show round it): the
  brow said in the subject's file instead of drawn from their number; fine
  down on the skin; loose hair that throws a shadow, moves, or falls across
  the eye itself; a second eye; the brow and nose as true depth for the
  scope's focus rather than a plain stand-in for their shadows.
- The upper lid's skin now folds: the crease travels with the lid once it is
  out from under the fold, and the loose skin above gathers and pulls out.
  Still to do: the same for the lower lid, which only rises a little; skin
  that bunches at the corners.
- Skin relief is carried at three sizes from one baked tile. A second tile
  with a different pattern, and pores that differ by place on the face
  beyond the coarser nose, would hide the kinship between the sizes.
- Lashes that curl in depth and cast a soft shadow on the eye.
- A tear that actually forms and runs, rather than only a brighter tear line.
- An eye of the subject's own, further (lash colour, thickness and length,
  the lower lashes, the size, colour and grain of the caruncle and its fold,
  the skin's grain, oil, freckles and exact tone, the shadow under the eye
  and the cast of the white are now each subject's own: settled from their
  number, leaning the way their file points, with the file's own values
  kept): the same for the Classic eye, which takes only the skin's tone;
  the brow; the lid shape's finer proportions said in the file instead of
  drawn from the number; more make-up (coloured mascara and liner on the
  lower lid are in; coloured liner on the upper lid, glitter, a painted
  mark at the corner are not); something that changes from one day to the next
  (a bad night, a cold) on top of what never does.
- The eye as a ball, further. The white now ends where the ball turns out of
  sight, short of both corners. In the inner corner the fold (plica: a
  narrow crescent, hollow toward the iris) and the small caruncle beyond the
  ball's edge are a surface of their own in front of it, lit by their own
  slope; the tear duct opens on the lower lid's rim. Still to do: the outer
  corner, where past the ball's edge there is only a shaded pocket of pink
  (the lids there should wrap round the ball, which means giving the lids
  real depth instead of an outline); the lids rounding off about the
  caruncle; the fold stretching and gathering as the eye turns; the Classic
  eye, which keeps its painted corner.
- Eyebrows, for the wider shots, and brow movement as expression.
- Pupil shape that goes slightly irregular at small sizes.
- Micro-expressions, further (flickers of expression, lid tremor and sweat
  are in, and follow the difficulty curve): the reference examiner
  (`examiner.ts`) reads only the instruments, so the difficulty curve has
  not been retuned for a player who also uses the scope; crow's feet at the
  outer corner on a flinch; flickers that differ by kind of question;
  blur on the flicker itself.
- A true reflection in the cornea, further. What shows through the window in
  the eye is now the real view out, drawn every frame and mirrored: every
  craft in its own shape, where it is. The window's frame, blind and rain in
  the reflection are still the eye's own drawing of them.
- Under the lamp the lashes throw their shadows up the lid and up the eye, and
  the caruncle and its fold across the white. Not done: the lid's fold and
  the bag under the eye (at the lamp's angle they are too shallow to throw
  any: they show by how they face it); the light that crosses the front of
  the eye and gathers at the far edge of the iris; the same shadows for the
  searchlight.
- The machine's lamp lights the eye from the bottom left, with a glow under
  the skin and in the white where its light scatters. Further: scattering
  for the window's light too, by the same means; light let through the thin
  edge of the iris; the lamp seen lit on the machine from the examiner's
  seat as more than a small bright face; a larger, softer lamp in the cornea.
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
  the window: near lanes, the middle air, far lanes, a rare slow hauler that
  comes to the window, hovers there with its searchlights and leaves another
  way, and a rarer advertising barge with a lit screen, a jingle
  and an announcer, recorded ahead and heard as if through a wall, who names
  each advert as it comes up, one of them in Mandarin): more adverts, and
  moving ones; more languages; middle-air craft standing dark against a
  flyer's light as the close ones now do (its lit haze is drawn at one depth,
  beyond the close traffic and in front of the far); a searchlight's beam seen as a shaft in the
  room's smoke (the beams are cut off at the outside wall for now); more
  designs, now that a hull is a few lines (`craft.ts`); windows that are lit
  from inside; craft that give way to each other in flight (for now each
  flight is checked against the others before it sets out, and one that
  would come too close is not flown).

- Hand-modelled machine (Blender, GLB) to replace the code-built geometry.
- The table, further. It no longer mirrors the room (that was the room drawn
  twice for every picture, and half the page's work): it has a dull finish
  that takes a soft glow from each of the machine's lamps. Still to do: the
  same glow from the window and from what flies past it; a cheap mirror for
  machines with time to spare, as an option.
- The arm, further. It swings up after a subject who gets to their feet and
  comes back down. It does not yet follow one who is walking out.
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
- The light reflex, further (the pupil now answers to all the light in the
  room, with a real delay and a slow recovery, and the machine marks the
  readings it spoils): the reference examiners interview in a steady light,
  so the difficulty curve does not yet account for it; a readout of the
  room's light level beside the pupil trace; the lids narrowing in a beam.

## Performance

Done: the graphics card's time is measured directly and the picture's
sharpness governed by it; thirty pictures a second by default; every shader
compiled at the start; the table's mirror gone; the eye's picture drawn at the
size it is shown.

- What is left is one drawing of the room, and it is mostly the page's own
  work: about three hundred separate things to draw. Fusing what never moves
  (the room, the furniture, the city's blocks) into a few would cut it.
- The post-processing passes and the smoke are the card's share. Half-
  resolution bloom, or smoke worked out every other picture, would help a
  weak card.
- A "cool running" option that asks the browser for the integrated card: on a
  laptop that slows its processor when the discrete card is warm, a plainer
  picture that never stutters may be the better trade.
- Read the graphics card's temperature where the machine will give it, and
  ease off before the laptop does it for us.

## Audio

- Voice, further. Scylla's Band is now the neural voice where it is
  installed: quick on one processor thread, and directed line by line. It
  still competes for heat with everything else while a line is being made.
  The examiner's fixed lines are saved ahead; the subject's cannot be.
- The dev server leaves the old voice worker running each time it reloads
  itself after a change to server code, so memory climbs through a long
  session of edits. Restarting `npm run dev` clears it.

- More expressive voices, further: non-verbal sounds (a laugh, a caught
  breath) when the voice model's next version has them; more accents than
  the four of the cast who have one.
- A better gunshot. It is synthesised, and sounds it.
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
- Replay was taken out: it showed the eye as it was but the traffic in its
  reflection as it is now. To bring it back, the view out of the window would
  have to be kept on the tape as well (or the traffic made to run from a
  clock that can be wound back).
- Notes, further: have the machine compare a retelling with the pinned
  original and show what changed; pin a claim from the dossier.
- Pushing back, further. A subject pressed too far may now refuse, walk out,
  get to their feet or bring out a weapon, and the examiner can say nothing,
  order them to sit, or back off. All of it is read from the seat: the arm
  follows them, the eye turns off the lens, the machine says it has lost its
  lock, and the last warning before a weapon is spoken. Still to do: a third
  verdict, "released without finding"; a lawyer who arrives; a cigarette or a
  glass of water offered; the eye seen in true profile once they have turned
  (it is drawn from at most thirteen degrees round).
- What a replicant knows of itself, further. Fewer of them know as the level
  rises, some of those come to see it under the questions, and those that do
  know work on the examiner less the better their make. Still to do: what a
  subject who has seen it does next (plead, bargain, go for the door); a
  score for the examiner who brought them to it and then cleared them.
- The subject's world, further: more than one subject with somewhere to be;
  the examiner's own smoking as something the subject can remark on; what
  the subject carries about written into their file, so that it is the same
  from one interview to the next.
- Difficulty, further: the reference examiners judge the machine and the
  scope only. One that also judged the spoken answers (thin memories,
  word-for-word retelling) would let the three be balanced against each
  other.
- The scripted examiner, further (`npm run record`, `src/sim/recorder.ts`).
  Twenty-six recordings showed the model reporting how hard a question
  landed at a little over six tenths of the question's own weight, so that a
  person read flatter and later than the body was tuned for, and a sedated
  person worst of all. The body now brings the report up before it goes by it
  (`REPORT_SCALE` in `SubjectSim.ts`), and goes by it less for the sedated
  (`REPORT_LEADS_SEDATED`). By the book, the examiner is then right about
  seven times in ten at levels 9 and 10, which is what they were tuned for.
  Asking the model in the prompt not to bring the number down for sedation
  was tried and changed nothing. Still to do: more of the cast at levels 1
  to 7, and more of the sedated and guarded (two and one so far); an
  examiner that varies its questions; a recording of an interview that goes
  wrong.
- The debrief, further: judge the spoken answers too (was the memory thin,
  did the retelling match), not only what the machine read.
- Career reset button.
- Interface, further (panels now fold down to their title bars, and the
  developer console is on a key): one key to fold everything away at once;
  panels that can be dragged; a folded interview panel that still shows the
  line being spoken.

## Room

- The room is set out in `src/scene/layout.ts`: examiner at the long side of
  the table, subject at its right-hand end looking into the lens, window ahead
  of the subject and to their right. The subject is never seen. To do: a
  shoulder, a hand going to the ashtray, a shadow on the table; the table's
  end itself (it is drawn as running on); the window's light on the eye taken
  from the layout instead of matched to it by a test; the pupil closing a
  little as the eye turns to the window's light; a subject who looks at the
  examiner, off to their left, when challenged.

## Picture

The room is photographed in 'film' graphics (see README). Further:

- The light in the air is traced for the window's hard light only. The
  machine's screens and lamps, the cigarette's ember and a craft's lamps
  outside light no smoke; craft outside throw no shadow into the room (their
  dimming of it is still a single number); the table does not mirror the
  shafts.
- The lens: an anamorphic one would draw its out-of-focus points as ovals and
  streak bright ones sideways; its focus could breathe, and be pulled to the
  ashtray or the window. Motion blur for the room, as the scope has.
- Corner shading is worked out from the picture's depth, so it knows nothing
  of what is out of frame or hidden; a baked one for the machine would be
  steadier.
- Surfaces. In: the table's marks of use (scratches, rings, smears, dust),
  a wall whose paint has aged, the window's frame, sill, glazing bars and
  blind rail, an ashtray of clear amber glass, and tube faces that mirror
  the room. Further: the table's marks are one picture, the same every
  session; the wall's are flat paint with no relief; the window's glass has
  no reflection of the room in it; the tubes mirror the rough picture of
  the room, not the room as drawn (no examiner in them, nothing moving).
- What the shiny things reflect is built once: it does not have the machine's
  own lit screens in it, nor anything that moves.
- The subject is never seen: a shoulder at the edge of frame, a hand at the
  ashtray, a shadow thrown across the table by the window's light.
- A third level between film and plain, chosen by measuring the card instead
  of reading its name.

## Monitors

- The tubes' phosphor stripes and scan lines have a pitch of their own and are
  taken in exactly by each pixel of the view, so they beat against it (moire)
  as the view closes in. The pattern still shifts when the automatic
  resolution changes, since the view's pixels are one of the two grids:
  holding the resolution steady while in the monitor view would stop that.
  Also: a dot-triad (shadow mask) tube as an alternative to the slot mask;
  interlace flicker between the two fields; phosphor persistence on motion.
