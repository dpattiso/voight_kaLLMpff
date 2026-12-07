# Future additions

Ideas to pick up once the game is fully playable (milestones 1 to 6 done).
Nothing here is scheduled.

## Eye

- Eyelid, further: lid thickness seen at an angle, skin that bunches at the
  corners, real subsurface scattering, and a per-character skin tone. (Lid
  shape, crease, skin shading, waterline and attached lashes are done.)
- Lashes that curl in depth and cast a soft shadow on the eye.
- Tear film: a moving specular layer and a meniscus that follows the lower lid.
- Inner corner (caruncle) and a view wide enough to show it on a glance.
- Pupil shape that goes slightly irregular at small sizes.
- Reflections of the room in the cornea that match the actual scene.
- Fine iris detail shimmers when seen unfiltered; soften or supersample it.
- Motion, further: expressive movement tied to what is being said (a glance
  away while recalling, a held stare when lying), and head turns rather than
  only shifts.

## Machine and room

- Hand-modelled machine (Blender, GLB) to replace the code-built geometry.
- Make the sensor arm and lens a visible feature rather than tucked behind
  the housing.
- A visible table surface with reflections of the screens.
- Dust motes in the light shafts; rain on the window.

## Instruments

- The small monitors are hard to read at their on-screen size: add a way to
  enlarge one, or a zoomed inset.
- Remove the constant offset in measured latency (detection lag).

## Performance

- Further cost reduction on integrated graphics so full resolution holds 60 fps.

## Audio

- Neural voice on the GPU (WebGPU) for machines with a discrete card, and a
  hosted expressive voice (for example ElevenLabs) as an optional upgrade.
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
