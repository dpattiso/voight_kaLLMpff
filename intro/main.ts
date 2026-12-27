import * as THREE from 'three';
import { DEFAULT_LOOK, EyeRenderer, scopeWide } from '../src/eye/EyeRenderer';
import type { Biometrics } from '../src/sim/SubjectSim';
import type { LightState } from '../src/scene/LightRig';
import { compileMaterials, materialsOf } from '../src/scene/warmUp';
import { said, shaderWeight, whenBuilt } from '../src/scene/loading';
import { CityViewer, FACE, FlierView, Flight, LOOP, type FlareKind } from './city';
import { centredForTheOpening, layingTheCityOver } from './overlay';
import { type Blast, Blasts, heardApart } from './sound';
import { wavOf } from './capture';
import { type Cues, scoreApart } from './music';
import { COMES_INTO_SIGHT, Craft, DEAD_AHEAD_AFTER, PASSES } from './craft';

// The opening, tried out by itself: the game's eye, the whole of it in a wide picture, with a city
// going by laid over it.
//
// It is the eye as the scope draws it, with nothing of the machine's over it. The city (city.ts) is
// flown over, and laid over the cornea drawn out and bent (overlay.ts). The eye takes no notice of
// it: it is lit from above, steadily, and its pupil stays as it is. Everything can be set from the
// address, for trying things:
//
//   the shot
//   ?wide=2.39     the picture's shape: its width over its height. A cinema's wide picture, so that on a
//                  screen of the usual shape there is a black bar above it and another below
//   &upto=0.45     how high the picture goes, in the eye's own units from the pupil: to the apex of the upper
//                  lid's edge; and
//   &downto=-0.92  how low. (The lens is as close as fits that into the picture.)
//   &across=0      how far the lens is moved to the picture's right, and
//   &up=0          how far up, in the eye's own units
//   &ratio=1       how sharply it is drawn
//   &sides=11      how soft the picture goes away from the iris, toward the corners of the eye (dots, at most)
//   &depth=1.6     how much more than the game's lens it blurs what is nearer or further than the iris
//
//   the eye
//   &iris=blue     which of the game's irises (blue, grey, green, hazel, brown, amber)
//   &pupil=0.23    how wide the pupil is
//   &fill=0.07     how much green-blue light there is on the eye from the left
//   &teal=0.5      how green-blue the print's shadows and middle tones are (0: as the game's scope prints)
//   &wash=0        how washed out the print is: its blacks lifted (0 not at all .. 1)
//   &drop1=3       how bright the point of light on the lower lid's wet edge is (a drop of water with a lamp
//                  in it), &drop1at=0.5 how far across the face it is (the pupil is at 0.16, the iris's right
//                  edge at 0.94), &drop1wide=0.035 how wide; and a lesser one further right: drop2, drop2at, drop2wide
//   &tears=0.15    how wet the eye is: how much water stands along the lower lid
//   &rimshine=0    how brightly the light overhead shows in that water, all along the edge, and
//   &shine=4       how brightly the three lamps show in what is wet but is not the cornea
//   &lidroll=0.06  how far the lower lid stands out in a roll under its own edge (0: as the game's lids are);
//                  &lidrollat=0.075 how far below the edge its crest is, &lidrollwide=0.05 how broad it is
//   &bags=0        how much of a bag hangs under the eye, lower down
//   &lowerlashes=1.2 &sheen=1.4   how much there is of the lower lashes, and how shiny the skin is
//   &flesh=0.5     how far the dark reds of the skin are taken back toward the colour of skin (0: as the game's
//                  eye gives them, lit this dimly)
//   &pulse=0.07    how much it opens and closes of itself, all the time (as a share of its width)
//   &lid=0.2       how far the lids are let down over the eye (0 as the game has them at rest)
//   &lamp=0.4      how bright the light on the eye is, and where it comes from:
//   &high=25       how far above level, in degrees, and
//   &side=50       how far round to the picture's right: well round, so that the right of the eye is lit
//                  and the left falls away into shade
//   &glints=1      how bright the three lamps that show in the eye are (0: none). Each can be moved:
//                  &g1out=0.78 &g1round=4 &g1big=0.075 (how far out from the pupil, which way round in
//                  degrees up from the right, how big), and so g2 and g3
//   &top=1         how bright the light straight overhead is
//   &skin=0.66,0.49,0.4   the skin's colour
//   &exposure=1.25 how long the film is exposed
//   &flare=0.2     how much the lens draws a bright point out sideways
//   &react=0       how much the eye answers the fires (their light on it, and its pupil): none, as in the film
//   &stir=1        how much the head and the eye stir, as a living one's do (breathing, swaying, the eye's small
//                  steps): 0 is none of it, 2 twice as much
//
//   the city over it
//   &gain=3        how bright it is laid over the eye
//   &down=27       how far below level the middle of it looks, in degrees: the horizon is high in the eye,
//                  just under the lid, and bent like an arch; and it is black above it (62 puts it out of the
//                  picture altogether; -14 has the eye looking up, and the horizon low and bent like a cup)
//   &bend=45       how far to the side the picture would have turned at the cornea's edge, if it went on as it begins
//   &rim=100       how far it has turned there in fact
//   &late=3        how late it turns: more keeps more of the eye for what is ahead
//   &edge=0.7      how far the cornea's face leans at its edge
//   &soft=1.2      how soft the picture is laid over (0 as sharp as it is drawn)
//   &wet=0.3       how much of the city the wet of the eye mirrors
//   &lamps=2       how big the city's lamps are drawn, to what they are
//   &reach=20      how far off a stack can be and still throw up its fire
//   &flierreach=60 and how far off in the flier's own view, which looks a long way further than the eye mirrors
//   &eyefield=1    lets the eye mirror the oil field's pipework as well (it does not: over an eye it is a tangle of lines)
//   &sound=0       no sound of the fires (there is none anyway until the page is clicked on, or a key pressed:
//                  a browser allows none before); &volume=0.8 how loud. The M key stops it and starts it.
//   &height=4      how high the eye flies (the tall stacks are about 1): above the fires, so that looking down it sees them
//   &loop=45       how long the flight takes to come round again, in seconds: longer is slower
//   &face=1024     how finely the city is drawn
//   &show=1        show how the picture is drawn out across the cornea, in place of the picture
//   &at=4          hold everything at one moment of the flight (seconds), for a still
//
//   &pace=0.1      how fast the flight goes, to what it was built to go (the fires keep their own time);
//                  the - and = keys slow it and quicken it.
//   &stands=6      where along the way the eye stands (the stretch is 48 long): it stands still, over the place
//                  where what it mirrors is arranged for it. &flying=1 has it flying from the start, as the
//                  flier does; and
//   Left to itself the page plays the title sequence, round and round: the picture of what is ahead, until
//   the craft has gone by; the eye, for four seconds; the picture of what is behind, until the craft is dead
//   ahead in it and a good way off; and the eye again. The first comes up out of black, the last goes down
//   into it, and between them one is cut straight to the next.
//   Any key takes the page out of the sequence: the picture goes down into black and the title comes up. With
//   the title up, T plays the whole of it, the sequence once through and then the title; Enter goes on to the game, if the address says where it is
//   (&game=); and the keys below take the pictures one at a time, by hand. (&sequence=0 has no sequence from
//   the start, and nor has a page asked for one picture, or one moment: &view=, &at=.)
//   1, 2, 3 and 4 go to one of the sequence's shots by itself, from its beginning, and stay in it.
//   0 (or Home) puts everything back as it was when the page began: every flight, the craft, the fires.
//   (So does going from one picture to another: each is a shot, taken from its beginning.)
//   Space starts the flight that is shown, where it is, and stops it again. S goes over to the flier's own view of the
//   city (and back): &view=flier starts there. R turns the flier's view about, to look back the way it has
//   come (and round again): far off that way stand the great houses, a patrol craft that came up past the
//   flier is seen going off toward them, and one red lamp high up goes slowly down the sky; &view=reverse
//   starts there (&reverseheight=2.1 how high it is taken from, &reversedown=3 how far below level it looks),
//   &craftafter=8 how long after that picture begins the craft comes into it, and &craft=0 has no craft. &flierdown=7 how far below level it looks, &flierfield=34 how
//   much it takes in, &flierlamps=0.5 how big the lamps are drawn, &flierexposure=1.4 how long the film is exposed.
//
//   the city alone, with no eye (quick: nothing to wait for)
//   ?city=1        &yaw=0 &pitch=-8 (degrees: to the right, and up) &fov=60

const asked = new URLSearchParams(window.location.search);
const figure = (name: string, otherwise: number) => {
  const given = Number(asked.get(name));
  return asked.has(name) && Number.isFinite(given) ? given : otherwise;
};
const degrees = (d: number) => (d * Math.PI) / 180;
const WIDE = figure('wide', 2.39);
const RATIO = figure('ratio', 1);
const SECONDS = Math.max(figure('loop', LOOP.seconds), 4);

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const shot = document.getElementById('shot');
const words = document.getElementById('said');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  powerPreference: 'high-performance',
  stencil: false,
});
renderer.setPixelRatio(RATIO);

/** The picture is as wide as it is asked to be for its height, as large as the window has room for, and in the middle of it. */
function frameThePicture(): void {
  const width = Math.round(Math.min(window.innerWidth, window.innerHeight * WIDE));
  const height = Math.round(width / WIDE);
  renderer.setSize(width, height, false);
  if (shot) {
    shot.style.width = `${width}px`;
    shot.style.height = `${height}px`;
    shot.style.left = `${Math.round((window.innerWidth - width) / 2)}px`;
    shot.style.top = `${Math.round((window.innerHeight - height) / 2)}px`;
  }
}
frameThePicture();
window.addEventListener('resize', frameThePicture);

// How the tall stacks' fires are drawn: by one of the ways in the flare folder, each a file there that gives
// a makeFlare. Left to itself, by `volume`: burning gas followed as a fluid in three dimensions as the page
// starts, and looked through. Another can be named in the address (?flares=sheet), and ?flares=noise is the
// city's own fires of noise, with nothing followed at all: which is also what is fallen back on if a kind
// cannot be made on this card. (Fetched by its name as it stands, so that a file put there a moment ago is
// found without the server being started again.)
interface FlareFile {
  makeFlare: (with_: THREE.WebGLRenderer) => FlareKind | Promise<FlareKind>;
}
const FLARES = asked.get('flares') ?? 'volume';
/** The ways of drawing the flares that F goes round. */
const FLARE_KINDS = ['volume', 'sheet', 'noise'];
let flare: FlareKind | undefined;
if (FLARES !== 'noise' && /^[\w-]+$/.test(FLARES)) {
  try {
    const file = (await import(/* @vite-ignore */ `./flare/${FLARES}.ts`)) as FlareFile;
    flare = await file.makeFlare(renderer);
  } catch (wrong) {
    console.error(`the flare "${FLARES}" could not be made: ${String(wrong)}`);
  }
}

const HEIGHT = figure('height', 4);
const flight = new Flight(
  Math.round(figure('face', FACE)),
  SECONDS,
  figure('lamps', asked.has('city') ? 1 : 2),
  HEIGHT,
  figure('reach', 20),
  flare,
);
// (And if the card will not build the flare's own shader when it first comes to draw with it, the fires go
// back to the city's noise. Any other shader that will not build is told of as it always was.)
if (flare) {
  const heard = renderer.debug.onShaderError;
  renderer.debug.onShaderError = (context, program, vertex, fragment) => {
    if (flight.flared && (context.getShaderSource(fragment) ?? '').includes('HOST_SMOKE')) {
      console.error(
        `the flare "${FLARES}" would not build on this card, so the fires are the city's own: ` +
          `${context.getProgramInfoLog(program) ?? ''} ${context.getShaderInfoLog(fragment) ?? ''}`,
      );
      flight.ownFires();
    } else if (heard) {
      heard(context, program, vertex, fragment);
    } else {
      console.error(
        `a shader would not build: ${context.getProgramInfoLog(program) ?? ''} ` +
          `${context.getShaderInfoLog(vertex) ?? ''} ${context.getShaderInfoLog(fragment) ?? ''}`,
      );
    }
  };
}
flight.fieldInEye = figure('eyefield', 0) > 0;
/**
 * `?capture` takes the opening as a film, a frame at a time: the page goes not by the clock on the wall but by
 * one that is moved on from outside, by as much as one frame of the film lasts, and it draws a frame only when
 * it is asked for one (see intro.capture, at the foot of the page). So the film runs evenly however long each
 * frame took to draw. Every fire that is thrown is noted down with its time, for the sound to be made of
 * afterwards.
 */
const CAPTURE = asked.has('capture');
const captured = {
  ms: 0,
  ready: false,
  fires: [] as (Blast & { at: number })[],
  titledAt: undefined as number | undefined,
};
/** The clock on the wall, in milliseconds: or, taken as a film, the one that is moved on a frame at a time. */
const wall = () => (CAPTURE ? captured.ms : performance.now());
// The fires are heard as well as seen: each ball of fire as it is thrown up, from where it is. (Not until the
// page has been clicked on or a key pressed in it: until then a browser lets a page make no sound, and a
// line at the foot of the window says so.)
const blasts = figure('sound', 1) > 0 ? new Blasts(figure('volume', 0.8)) : undefined;
{
  const hint = document.getElementById('sound');
  if (!blasts || asked.has('at') || CAPTURE) hint?.classList.add('done');
  const wake = () => {
    blasts?.wake();
    hint?.classList.add('done');
  };
  window.addEventListener('pointerdown', wake);
  window.addEventListener('keydown', wake);
  // Heard from where the picture is taken, and on the side the picture has it. (The eye's picture has what
  // is told as to the right on its right. The flier, going the same way, has it on his left; and looking
  // back, on his right again, and behind him for ahead.)
  flight.onThrown = (fire) => {
    const heard = !viewing.flier
      ? fire
      : flight.back
        ? { ...fire, ahead: -fire.ahead }
        : { ...fire, right: -fire.right };
    blasts?.thrown(heard);
    if (CAPTURE) captured.fires.push({ ...heard, at: captured.ms / 1000 });
  };
}
// (&through=0.4 holds every thrown fire at that moment of its life: for looking at one)
flight.forced = asked.has('through') ? figure('through', 0) : undefined;
let began = wall();
/** The time, in seconds: from the address if one is given there (for a still of one moment), or as it passes. */
const HELD = asked.has('at') ? figure('at', 0) : undefined;
const clock = () => HELD ?? (wall() - began) / 1000;

// Each picture has a flight of its own. The eye's stands still, over the one place where what it mirrors has
// been arranged for it: a stack close by on its left, and others to its right and ahead. The flier's sets
// out from that same place and goes on over the city. The space bar starts whichever is shown, where it is,
// and stops it again: only the flight. The fires go on burning, and the eye blinking, while it is stopped.
// (How far each has got is kept as the time it would have taken, flying as the flight was built to fly.)
const STANDS = (figure('stands', LOOP.stands) / LOOP.length) * SECONDS;
const flying = {
  pace: figure('pace', 0.1),
  last: clock(),
  // (set flying from the start, and held at one moment for a still, it has flown for as long as that moment says)
  eye: {
    stopped: figure('flying', 0) <= 0,
    gone: STANDS + (figure('flying', 0) > 0 ? (HELD ?? 0) * figure('pace', 0.1) : 0),
  },
  flier: { stopped: false, gone: STANDS + (HELD ?? 0) * figure('pace', 0.1) },
  // (the picture of what is behind is taken going that way: back along the way, from the same place)
  reverse: { stopped: false, gone: STANDS - (HELD ?? 0) * figure('pace', 0.1) },
};
/** The flight of the picture that is shown. (The city by itself is the flier's.) */
const shownFlight = () =>
  viewing.flier ? (viewing.reverse ? flying.reverse : flying.flier) : asked.has('city') ? flying.flier : flying.eye;
window.addEventListener('keydown', (pressed) => {
  if (pressed.repeat || pressed.ctrlKey || pressed.metaKey || pressed.altKey) return;
  // (M stops the sound of the fires, and starts it again: whatever else is going on)
  if (pressed.code === 'KeyM') {
    if (blasts) blasts.muted = !blasts.muted;
    return;
  }
  // While the title sequence is playing, any key takes the page out of it: the picture goes down into black,
  // and the title comes up. (Not the keys that are no key at all: shift and the like, and the function keys.)
  if (sequence.playing) {
    if (sequence.leaving === undefined && !/^(Shift|Control|Alt|Meta|CapsLock|Tab|F\d+)/.test(pressed.key))
      sequence.leaving = wall();
    pressed.preventDefault();
    return;
  }
  // (and T plays the whole of the title, from wherever the page is: the sequence the once through, and the
  // name after it)
  if (pressed.code === 'KeyT') {
    playTheSequence(true);
    return;
  }
  // (with the title up, Enter goes on to the game, if the address says where that is: &game=)
  if (pressed.code === 'Enter' && sequence.titled) {
    const game = asked.get('game');
    if (game) location.href = game;
    return;
  }
  // (and S goes over from the eye to the flier's own view of the city, and back)
  if (pressed.code === 'KeyS') {
    byHand();
    viewing.flier = !viewing.flier;
    fromTheBeginning();
  }
  // (and 1, 2, 3 and 4 go to one of the shots by itself, from its beginning, and stay in it: for taking them one
  // at a time)
  {
    const asked = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(pressed.code);
    if (asked >= 0) {
      byHand();
      sequence.fading = true;
      cutTo(asked);
    }
  }
  // (and R turns the flier's view about, to look back the way it has come, and round again: from the eye,
  // it goes over to the flier's view looking back)
  if (pressed.code === 'KeyR') {
    byHand();
    viewing.reverse = viewing.flier ? !viewing.reverse : true;
    viewing.flier = true;
    fromTheBeginning();
  }
  // (and L puts every light out and lets plain daylight in, for looking at what is built)
  if (pressed.code === 'KeyL') flight.plain = !flight.plain;
  // (and F goes on to the next way of drawing the flares: each is made as the page starts, so the page starts again)
  if (pressed.code === 'KeyF') {
    const next = FLARE_KINDS[(FLARE_KINDS.indexOf(FLARES) + 1) % FLARE_KINDS.length] ?? 'volume';
    const to = new URL(location.href);
    to.searchParams.set('flares', next);
    to.searchParams.set('view', viewing.flier ? (viewing.reverse ? 'reverse' : 'flier') : 'eye');
    location.href = to.href;
  }
  // (- and = slow the flight and quicken it, by a quarter at a time)
  // (and 0 puts everything back as it was when the page began: every picture's flight at the place it starts
  // from and going at the pace it started at, the eye standing still, and the time at its beginning, so that
  // the craft, the lamp in the sky and every fire begin again. Whichever picture is shown is still shown.)
  if (pressed.code === 'Digit0' || pressed.code === 'Numpad0' || pressed.code === 'Home') {
    fromTheBeginning();
  }
  if (pressed.code === 'Minus') flying.pace = Math.max(flying.pace / 1.25, 0.01);
  if (pressed.code === 'Equal') flying.pace = Math.min(flying.pace * 1.25, 4);
  if (pressed.code !== 'Space') return;
  pressed.preventDefault();
  shownFlight().stopped = !shownFlight().stopped;
});
/**
 * Which picture is shown: the eye's, or the flier's (also `?view=flier` in the address); and whether the
 * flier's is of what is behind it (`?view=reverse`).
 */
const viewing = {
  flier: asked.get('view') === 'flier' || asked.get('view') === 'reverse',
  reverse: asked.get('view') === 'reverse',
};
/** How far round to its right hand the flier's view looks, in degrees: half way round, looking back. */
const flierTurned = () => figure('flierturn', 0) + (viewing.reverse ? 180 : 0);
flight.plain = asked.has('plain');
flight.lampLight = figure('lamplight', 0.1);
const flier = new FlierView(flight);
const craft = figure('craft', 1) > 0 && !asked.has('city') ? new Craft(flight) : undefined;
/**
 * The shots, in the order they are played, and how long each is held (seconds): the picture of what is ahead
 * until the craft has gone by; the eye; the picture of what is behind, until the craft is dead ahead in it
 * and a good way off; and the eye again. The first comes up out of black and the last goes down into it
 * (comesUp, goesDown: seconds, and none at all for a plain cut); between them one is cut straight to the next.
 * After the last of them the first begins again.
 */
/** How long after the picture of what is behind begins the craft comes into it (seconds). */
const CRAFT_AFTER = figure('craftafter', 8);
const SHOTS: readonly {
  shows: 'ahead' | 'eye' | 'behind';
  lasts: number;
  comesUp: number;
  goesDown: number;
  /** (of the eye) with none of the fires that are stood for it: the great one on its left is kept for the last shot */
  calm?: boolean;
}[] = [
  { shows: 'ahead', lasts: PASSES, comesUp: 2.5, goesDown: 0 },
  { shows: 'eye', lasts: 4, comesUp: 0, goesDown: 0, calm: true },
  // (held until the craft, going, is dead ahead and a good way off: and let go there)
  { shows: 'behind', lasts: CRAFT_AFTER + DEAD_AHEAD_AFTER - (COMES_INTO_SIGHT - PASSES), comesUp: 0, goesDown: 0 },
  { shows: 'eye', lasts: 13, comesUp: 0, goesDown: 2.5 },
];
/**
 * Whether they are being played one after another, round and round (the title sequence: what the page does
 * left to itself), and which is on now. leaving: when a key took the page out of the sequence, by the clock
 * on the wall; the picture goes down into black from then, and the title comes up. titled: the title is up.
 */
const sequence = {
  playing: figure('sequence', 1) > 0 && !asked.has('view') && !asked.has('at') && !asked.has('city'),
  shot: 0,
  leaving: undefined as number | undefined,
  titled: false,
  /** Whether the shot that is on is one of the eye with none of its own fires (see SHOTS). */
  // (&calm=1 with &view=eye: the eye by itself with none of the fires that are stood for it)
  calm: figure('calm', 0) > 0,
  /** Played the once through, and the title after it (when it is asked for with T); and not round and round. */
  once: false,
  /** Whether a shot comes up out of black at all (not when one picture, or one moment, was asked for in the address). */
  fading: !asked.has('view') && !asked.has('at') && !asked.has('city'),
};
/** How long the picture takes to go down into black when the sequence is left (seconds). */
const LEAVES_IN = 0.9;
const title = document.getElementById('title');
/**
 * The name is set in a letter of its own, if the file of it is here (intro/fonts/BLADRMF_.TTF: Phil
 * Steinschneider's Blade Runner Movie Font, which is not ours to hand on and so is not kept with the game).
 * Without it the name is as it was, in whatever narrow letter the machine has. Only the letters on the small
 * keys are used: the capital keys of this letter are not letters but pieces of another name, and a figure.
 */
async function letterTheTitle(): Promise<void> {
  if (!title) return;
  try {
    const letter = new FontFace('VK Title', `url(${new URL('fonts/BLADRMF_.TTF', document.baseURI).href})`);
    document.fonts.add(await letter.load());
  } catch {
    return;
  }
  title.setAttribute('aria-label', title.textContent ?? '');
  title.replaceChildren(
    ...[
      ['v', false],
      ['oight-', true],
      ['k', false],
      ['a', true],
      ['llm', false],
      ['pff', true],
    ].map(([said, small]) => {
      const piece = document.createElement('span');
      piece.textContent = String(said);
      if (small === true) piece.className = 'small';
      return piece;
    }),
  );
  title.classList.add('lettered');
}
const lettered = letterTheTitle();
/** Plays the title sequence, from its first shot: round and round, or the once through with the title after it. */
function playTheSequence(once: boolean): void {
  title?.classList.remove('shown');
  sequence.once = once;
  sequence.playing = true;
  sequence.fading = true;
  sequence.leaving = undefined;
  sequence.titled = false;
  cutTo(0);
}
/** Takes the page out of whatever it was doing with the title, for a picture asked for by hand. */
function byHand(): void {
  title?.classList.remove('shown');
  sequence.calm = false;
  sequence.playing = false;
  sequence.leaving = undefined;
  sequence.titled = false;
}
/** Goes to one of the shots, from its beginning. */
function cutTo(shot: number): void {
  const now = SHOTS[shot];
  if (!now) return;
  sequence.shot = shot;
  sequence.calm = now.calm === true;
  viewing.flier = now.shows !== 'eye';
  viewing.reverse = now.shows === 'behind';
  fromTheBeginning();
}
/** How much of the picture is let through just now: all of it, but as the last shot goes down into black. (Asked once a frame: it also goes on to the next shot when this one's time is up.) */
function shotLetsThrough(time: number): number {
  const now = SHOTS[sequence.shot];
  // (a still of one moment is wanted as it is)
  if (!now || HELD !== undefined || !sequence.fading) return 1;
  if (sequence.titled) return 0;
  // (left by a key: down into black, and then the title)
  let leaves = 1;
  if (sequence.leaving !== undefined) {
    leaves = 1 - Math.min((wall() - sequence.leaving) / 1000 / LEAVES_IN, 1);
    if (leaves <= 0) {
      sequence.playing = false;
      sequence.titled = true;
      title?.classList.add('shown');
      return 0;
    }
  }
  if (sequence.playing && time >= now.lasts) {
    // (played the once through, the last of them is followed by the title)
    if (sequence.once && sequence.shot === SHOTS.length - 1) {
      sequence.playing = false;
      sequence.titled = true;
      title?.classList.add('shown');
      return 0;
    }
    // (round and round: after the last of them, the first)
    cutTo((sequence.shot + 1) % SHOTS.length);
    return shotLetsThrough(clock());
  }
  // (a shot called for by itself comes up out of black as it does in the sequence, and then stays)
  const up = now.comesUp > 0 ? Math.min(Math.max(time / now.comesUp, 0), 1) : 1;
  const down = sequence.playing && now.goesDown > 0 ? Math.min(Math.max((now.lasts - time) / now.goesDown, 0), 1) : 1;
  return up * up * (3 - 2 * up) * down * down * (3 - 2 * down) * leaves;
}

/**
 * Everything is put back as it was when the page began: every picture's flight at the place it starts from
 * and going at the pace it started at, the eye standing still, and the time at its beginning, so that the
 * craft, the lamp in the sky and every fire begin again. (Done when one picture is cut to another, as well as
 * when it is asked for: each picture is a shot, and a shot is taken from its beginning.)
 */
function fromTheBeginning(): void {
  began = wall();
  flying.pace = figure('pace', 0.1);
  flying.last = clock();
  flying.eye.stopped = figure('flying', 0) <= 0;
  flying.flier.stopped = flying.reverse.stopped = false;
  flying.eye.gone = STANDS + (figure('flying', 0) > 0 ? (HELD ?? 0) * flying.pace : 0);
  flying.flier.gone = STANDS + (HELD ?? 0) * flying.pace;
  flying.reverse.gone = STANDS - (HELD ?? 0) * flying.pace;
  flight.restart();
}

/** How far behind the time the flight that is shown has fallen, by this time. (Asked once a frame.) */
function heldBack(time: number): number {
  const going = shownFlight();
  if (!going.stopped) going.gone += Math.max(time - flying.last, 0) * flying.pace * (going === flying.reverse ? -1 : 1);
  flying.last = time;
  return time - going.gone;
}

// (played as a sequence, it begins with the first shot)
if (sequence.playing) cutTo(0);
if (asked.has('city')) showTheCity();
else showTheEye();

/** The city alone. */
function showTheCity(): void {
  const viewer = new CityViewer(flight.texture);
  const yaw = degrees(figure('yaw', 0)),
    pitch = degrees(figure('pitch', -8)),
    wide = Math.tan(degrees(figure('fov', 60)) / 2);
  words?.classList.add('done');
  const frame = () => {
    const time = clock();
    flight.update(renderer, time, heldBack(time));
    viewer.render(renderer, WIDE, yaw, pitch, wide);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  Object.assign(window, { intro: { flight, renderer, viewer, blasts, heardApart } });
}

/** The eye, with the city over it. */
function showTheEye(): void {
  // How much the picture takes in: from so far below the pupil (the lower lid and a little of the cheek)
  // up to the apex of the upper lid's edge, and no higher. The lens is as close as that needs.
  const UP_TO = figure('upto', 0.45),
    DOWN_TO = figure('downto', -0.92);
  const ZOOM = scopeWide(WIDE) / ((UP_TO - DOWN_TO) / 2);
  const PUPIL = figure('pupil', 0.23);
  const LAMP = figure('lamp', 0.4);
  const REACT = figure('react', 0);
  const LID = figure('lid', 0.2);
  const PULSE = figure('pulse', 0.07);
  const SHUT_DIMS = figure('shutdim', 0.5);
  const pan = { x: figure('across', 0), y: (UP_TO + DOWN_TO) / 2 + figure('up', 0) };

  const eye = new EyeRenderer();
  // (the skin: as given in the address, three figures with commas between, or the opening's own)
  const skin = (asked.get('skin') ?? '').split(',').map(Number);
  const SKIN: [number, number, number] =
    skin.length === 3 && skin.every(Number.isFinite) ? [skin[0] ?? 0, skin[1] ?? 0, skin[2] ?? 0] : [0.66, 0.49, 0.4];
  // (and the cut of it: a full lower lid, standing out under the eye, its lashes plain along the front of
  // its edge; and a skin with a shine on it, that glints where it is wet)
  eye.setLook(
    {
      ...DEFAULT_LOOK,
      skin: SKIN,
      age: 0.3,
      bloodshot: 0.06,
      bags: figure('bags', 0),
      lowerLashes: figure('lowerlashes', 1.2),
      sheen: figure('sheen', 1.4),
      whiteTone: [0.9, 0.97, 1.06],
    },
    33.1,
  );
  eye.setPreset(asked.get('iris') ?? 'blue');
  // (left to itself, the opening's own blue: the game's, with less of the yellow about the pupil and a little green in it)
  if (!asked.has('iris')) {
    (eye.uniforms.uColInner.value as THREE.Vector3).set(0.36, 0.46, 0.5);
    (eye.uniforms.uColOuter.value as THREE.Vector3).set(0.1, 0.3, 0.5);
  }
  const SEED = figure('seed', 33.1);
  eye.setSeed(SEED);
  eye.reticle = false;
  // (and never shown: left to itself it is there at first and fades, which a still of one moment would catch)
  (eye as unknown as { reticleShown: number }).reticleShown = 0;
  // The lens is focused on the iris and stays there. (The game's scope goes after whatever is in the middle
  // of its picture, which in a blink is the lid: it would pull the focus forward and let it drift back.)
  {
    const lens = eye as unknown as { focusOn: () => number; focusFound: number; focusAt: number };
    const IRIS_DEPTH = figure('focus', 1.25);
    lens.focusFound = lens.focusAt = IRIS_DEPTH;
    lens.focusOn = () => IRIS_DEPTH;
  }
  // (what the eye has over it: the flight, in place of the room)
  eye.material.fragmentShader = layingTheCityOver(eye.material.fragmentShader);
  Object.assign(eye.uniforms, {
    tIntroCity: { value: flight.texture },
    uIntroGain: { value: figure('gain', 3) },
    uIntroDown: { value: degrees(figure('down', 27)) },
    uIntroBends: {
      value: new THREE.Vector4(
        degrees(figure('bend', 45)),
        degrees(figure('rim', 100)),
        figure('late', 3),
        figure('edge', 0.82),
      ),
    },
    uIntroAxis: { value: new THREE.Vector2(figure('axisx', 0), figure('axisy', 0)) },
    uIntroTakes: { value: new THREE.Vector3(figure('soft', 1.2), figure('wet', 0.3), figure('show', 0)) },
    uIntroShine: { value: new THREE.Vector2(figure('shine', 4), figure('rimshine', 0)) },
  });
  // (The eye's own cut is the game's now: its full lower lid, the drops on that lid's edge, its lashes, the
  // lip of its pupil. The opening sets them to its own figures, which can be given in the address.)
  {
    const u = eye.uniforms;
    (u.uLidDrops.value as THREE.Vector3[])[0]?.set(
      figure('drop1at', 0.5),
      figure('drop1wide', 0.035),
      figure('drop1', 3),
    );
    (u.uLidDrops.value as THREE.Vector3[])[1]?.set(
      figure('drop2at', 0.98),
      figure('drop2wide', 0.022),
      figure('drop2', 1.4),
    );
    // (lit by nothing in particular: there is no room here for them to mirror)
    (u.uDropLight.value as THREE.Vector3).set(0.9, 0.97, 1.0);
    u.uIrisSoft.value = figure('irissoft', 0.6);
    (u.uPupilLip.value as THREE.Vector2).set(figure('lipwide', 0.13), figure('lipdark', 0.6));
    u.uLashCurl.value = figure('curl', 0);
    (u.uRimWet.value as THREE.Vector3).set(figure('rimlit', 0.55), figure('rimwet', 0.25), figure('tearline', 0.3));
    (u.uLidRoll.value as THREE.Vector3).set(
      figure('lidroll', 0.06),
      figure('lidrollat', 0.14),
      figure('lidrollwide', 0.09),
    );
  }
  // Three lamps show in the eye, as bright ovals on the cornea: a large one well out to the right of the
  // pupil, a lesser one nearer it and higher, and a small one low down. Each is put where it is wanted on
  // the cornea (how far out from its middle, as a share of the way to its edge, and which way round, in
  // degrees up from the picture's right), and that says which way the lamp must be from the eye.
  const EDGE = figure('edge', 0.82),
    GLINTS = figure('glints', 1);
  const glint = (out: number, round: number, big: number) => {
    const leans = Math.asin(Math.min(EDGE * out, 0.99));
    return new THREE.Vector4(
      Math.sin(2 * leans) * Math.cos(degrees(round)),
      Math.sin(2 * leans) * Math.sin(degrees(round)),
      Math.cos(2 * leans),
      big,
    );
  };
  eye.uniforms.uIntroGlints = {
    value: [
      glint(figure('g1out', 0.67), figure('g1round', 4), figure('g1big', 0.075)),
      glint(figure('g2out', 0.44), figure('g2round', 30), figure('g2big', 0.04)),
      glint(figure('g3out', 0.63), figure('g3round', -62), figure('g3big', 0.028)),
    ],
  };
  eye.uniforms.uIntroGlintCol = {
    value: [
      new THREE.Vector3(1.0, 0.98, 0.94).multiplyScalar(2.6 * GLINTS),
      new THREE.Vector3(1.0, 0.98, 0.94).multiplyScalar(2.2 * GLINTS),
      new THREE.Vector3(1.0, 0.96, 0.9).multiplyScalar(1.7 * GLINTS),
    ],
  };
  eye.material.needsUpdate = true;
  // (and the lens in the middle of the picture, with no eyepiece closing in round it)
  const scope = (eye as unknown as { scopeMaterial: THREE.ShaderMaterial }).scopeMaterial;
  scope.fragmentShader = centredForTheOpening(scope.fragmentShader);
  scope.uniforms.uIntroEdge = { value: new THREE.Vector2(figure('dark', 1.75), figure('clear', 0.8)) };
  // (how soft the picture goes away from the iris: by how many dots at most; from how many of the iris's own
  // radii out it begins, and by how many it is at its most; and how much more than the game's lens it blurs by depth)
  scope.uniforms.uPrintFlesh.value = figure('flesh', 0.5);
  // (the print's cast: what its shadows and middle tones are multiplied by, and how much of that there is; and how washed out it is)
  (scope.uniforms.uPrintCast.value as THREE.Vector4).set(0.6, 1.0, 0.93, figure('teal', 0.5));
  scope.uniforms.uPrintWash.value = figure('wash', 0);
  (scope.uniforms.uSideSoft.value as THREE.Vector4).set(
    figure('sides', 11),
    figure('sharp', 1.0),
    figure('depth', 1.6),
    figure('softby', 2.5),
  );
  // (a fire is far brighter than anything the scope meets in the room: the streak its lens draws out of a bright point is held down)
  scope.uniforms.uFlare.value = figure('flare', 0.2);
  scope.needsUpdate = true;

  // The eye is lit from above and a little in front, by one light that does not change: so the upper
  // lid and the brow shade the top of the eye, and the lower lid is lit. (It is the machine's lamp
  // that is taken for it, moved: its place and colour are set each frame, below.) A little comes from
  // straight overhead as well, as in the room. Nothing comes in at a window, for there is none.
  eye.lamp = LAMP;
  // (what little light is on the eye's other side is set here, each frame: the game's own is not added to it)
  eye.softFill = 0;
  eye.overhead = figure('top', 1);
  eye.fill = 1;
  const high = degrees(figure('high', 25)),
    side = degrees(figure('side', 50));
  const LIGHT_FROM = new THREE.Vector3(
    Math.sin(side) * Math.cos(high),
    Math.sin(high),
    Math.cos(side) * Math.cos(high),
  );
  // (a cool light, white with blue in it; and against it, from the left, a little green-blue, which is
  // all there is on that side of the eye)
  const LIGHT = new THREE.Vector3(0.8, 0.92, 1.0);
  const FILL = figure('fill', 0.07);
  const FILL_LIGHT = new THREE.Vector3(0.3, 0.6, 0.52);
  const FIRE_LIGHT = new THREE.Vector3(1.0, 0.52, 0.18);

  const lights: LightState = {
    key: 0,
    sweep: FILL,
    flood: 0,
    sweepX: -1,
    police: [0, 0, 0],
    policeFrom: [0, 0, -30],
    policeOpen: 1,
    blinds: 0,
    occlude: 0,
    occludeX: 0,
    occludeDir: 1,
    occludeY: 0,
    occludeSize: 1,
    occludeBoxy: 0,
    cover: 0,
    ambient: [0.012, 0.028, 0.026],
    level: 1,
  };
  const bio: Biometrics = {
    pupil: PUPIL,
    gazeX: 0,
    gazeY: 0,
    headX: 0,
    headY: 0,
    headScale: 1,
    headRoll: 0,
    blink: 0,
    blush: 0,
    bpm: 60,
    heartPhase: 0,
    breath: 0.5,
    respRate: 14,
    response: 0,
    stimulusFlash: 0,
    tears: figure('tears', 0.15),
    glare: 0,
    squint: 0,
    wince: 0,
    brow: 0,
    tremor: 0,
    sweat: 0,
  };

  // The eye blinks as an eye does that is looking at something: every four seconds or so, never
  // quite evenly, and quickly: shut in a twentieth of a second and open again in a little over a tenth. (The
  // blinks are at set moments of the flight's turn, so that they too come round with it.)
  const BLINK = { every: 4.2, uneven: 0.45, shuts: 0.038, stays: 0.012, opens: 0.08 };
  const blinkCount = Math.max(1, Math.round(SECONDS / BLINK.every));
  const blinks: number[] = [];
  for (let k = 0; k < blinkCount; k++)
    blinks.push(((k + 0.5 + BLINK.uneven * Math.sin(k * 2.4)) * SECONDS) / blinkCount);
  const eased = (t: number) => t * t * (3 - 2 * t);
  /** How far shut the eye is at this moment of the turn: 0 open .. 1 shut. */
  const blinkAt = (turn: number) => {
    let shut = 0;
    blinks.forEach((at, k) => {
      // (No two alike: each is a little quicker or slower than the last, and not every one shuts the eye
      // right up. The lid comes down faster and faster and stops dead; it goes up fast and eases to rest.)
      const own = (n: number) => Math.abs(Math.sin(k * 12.9898 + n * 78.233) * 43758.5453) % 1;
      const pace = 0.8 + 0.45 * own(1),
        full = 0.84 + 0.16 * own(2);
      const shuts = BLINK.shuts * pace,
        stays = BLINK.stays * pace,
        opens = BLINK.opens * pace;
      const since = (((turn - at) % SECONDS) + SECONDS) % SECONDS;
      if (since < shuts) shut = Math.max(shut, full * (since / shuts) ** 1.7);
      else if (since < shuts + stays) shut = Math.max(shut, full);
      else if (since < shuts + stays + opens)
        shut = Math.max(shut, full * (1 - (since - shuts - stays) / opens) ** 2.2);
    });
    return shut;
  };
  /** (for a still: how far shut to hold it, whatever the moment) */
  const FORCED_BLINK = asked.has('blink') ? figure('blink', 0) : undefined;

  // A living head is never still, nor the eye in it. The head rises and falls a very little with each breath
  // and sways, slowly, by less than a hair's breadth of the picture; and the eye, held on what it is looking
  // at, comes back to it in tiny quick steps, one or so in every second, no two alike. All of it is small: it
  // is felt more than it is seen. (And all of it comes round with the flight's turn: so many breaths, so many
  // sways and the same steps, every turn.)
  const STIR = figure('stir', 1);
  const FLIER_REACH = figure('flierreach', 60);
  const BREATHS = Math.max(1, Math.round((SECONDS * 14) / 60));
  /** The eye's small steps: when each is (seconds into the turn), and where it leaves the eye, across and up. */
  const steps: { at: number; x: number; y: number }[] = [];
  {
    const own = (k: number, n: number) => Math.abs(Math.sin(k * 12.9898 + n * 78.233) * 43758.5453) % 1;
    const count = Math.max(2, Math.round(SECONDS / 1.3));
    for (let k = 0; k < count; k++) {
      const round = own(k, 3) * Math.PI * 2;
      // (more across than up, as an eye's are; and one in six of them a good deal bigger than the rest)
      const far = (0.003 + 0.005 * own(k, 4)) * (own(k, 6) > 0.84 ? 2.2 : 1);
      steps.push({
        at: ((k + 0.5 + 0.7 * (own(k, 5) - 0.5)) * SECONDS) / count,
        x: far * Math.cos(round),
        y: 0.6 * far * Math.sin(round),
      });
    }
  }
  /** How long a step takes: a fortieth of a second or so, and the eye is there. */
  const STEP_TAKES = 0.03;
  const minJerk = (u: number) => u * u * u * (10 + u * (-15 + 6 * u));
  /** Where the eye's steps have left it at this moment of the turn. */
  const steppedTo = (seconds: number) => {
    let latest = steps.length - 1;
    steps.forEach((step, k) => {
      if (step.at <= seconds) latest = k;
    });
    const to = steps[latest] ?? { at: 0, x: 0, y: 0 };
    const from = steps[(latest + steps.length - 1) % steps.length] ?? to;
    const since = (((seconds - to.at) % SECONDS) + SECONDS) % SECONDS;
    const gone = minJerk(Math.min(since / STEP_TAKES, 1));
    return { x: from.x + (to.x - from.x) * gone, y: from.y + (to.y - from.y) * gone };
  };

  let last = clock();
  let fireOnEye = 0;
  function frame(): void {
    // (which shot it is, and how much of it is let through, are settled before anything is drawn)
    canvas.style.opacity = String(shotLetsThrough(clock()));
    // (Taken as a film, the name comes up by the film's clock and not the wall's; and under it there is
    // nothing to draw.)
    if (CAPTURE && sequence.titled) {
      captured.titledAt ??= captured.ms;
      const up = Math.min((captured.ms - captured.titledAt) / 1800, 1);
      if (title) {
        title.style.transition = 'none';
        title.style.opacity = String(up * up * (3 - 2 * up));
      }
      return;
    }
    const time = clock();
    const dt = Math.min(Math.max(time - last, 0), 0.1);
    last = time;
    // (the picture round the eye is drawn only while the eye is what is shown)
    flight.throws = viewing.flier ? FLIER_REACH : flight.sees;
    flight.staged = !viewing.flier && !sequence.calm;
    flight.back = viewing.flier && Math.cos(degrees(flierTurned())) < 0;
    // (the picture of what is behind is taken from lower down: from about the height of the tall stacks' heads)
    flight.height = viewing.flier && viewing.reverse ? figure('reverseheight', 2.1) : HEIGHT;
    flight.update(renderer, time, heldBack(time), !viewing.flier);
    // The craft. In the picture of what is ahead, and in the eye's, it keeps the turn's time. In the picture
    // of what is behind it keeps that picture's own: it comes into sight so long after the picture begins,
    // whenever that was (and is far off behind, and gone, long before the turn is out).
    {
      const behind = viewing.flier && viewing.reverse;
      const its = behind ? COMES_INTO_SIGHT - CRAFT_AFTER + time : flight.phase * SECONDS;
      craft?.update(its, behind ? its + 100 : SECONDS);
    }
    // The eye is held on what is ahead of it, as a living eye is: never quite still. (It wanders a
    // whole number of times in a turn of the flight, so as to be where it was when that comes round.)
    const turn = flight.phase * Math.PI * 2;
    // The head: in with a breath over a third of its time and out over the rest, lifted a little by it and
    // brought a touch nearer; and swaying, three slow ways at once.
    const breathing = (flight.phase * BREATHS) % 1;
    bio.respRate = (BREATHS * 60) / SECONDS;
    bio.breath =
      breathing < 0.38
        ? 0.5 - 0.5 * Math.cos((Math.PI * breathing) / 0.38)
        : 0.5 + 0.5 * Math.cos((Math.PI * (breathing - 0.38)) / 0.62);
    bio.headX =
      STIR * (0.0045 * Math.sin(turn * 4 + 0.7) + 0.0025 * Math.sin(turn * 9 + 2.1) + 0.001 * Math.sin(turn * 19 + 4));
    bio.headY =
      STIR * (0.003 * Math.sin(turn * 5 + 1.9) + 0.0015 * Math.sin(turn * 11 + 0.4) + 0.006 * (bio.breath - 0.5));
    bio.headScale = 1 + STIR * (0.0015 * Math.sin(turn * 3 + 2.6) + 0.002 * (bio.breath - 0.5));
    bio.headRoll = STIR * (0.0012 * Math.sin(turn * 4 + 1.1) + 0.0006 * Math.sin(turn * 7 + 3.3));
    // The eye: wandering as it did, stepping as an eye does, and giving back a part of what the head has
    // moved, so that it stays on what it is looking at while the lids and the skin go by it.
    const stepped = steppedTo(flight.phase * SECONDS);
    bio.gazeX = 0.012 * Math.sin(turn * 3) + 0.004 * Math.sin(turn * 17 + 1) + STIR * stepped.x - 0.35 * bio.headX;
    bio.gazeY = 0.01 * Math.sin(turn * 2 + 1.3) + STIR * stepped.y - 0.35 * bio.headY;
    bio.heartPhase = (flight.phase * SECONDS * (bio.bpm / 60)) % 1;
    // (only if asked: the pupil closes a little to each fire, and is slow to open again; and the fire lights the eye)
    fireOnEye += (flight.glow - fireOnEye) * (1 - Math.exp(-dt / (flight.glow > fireOnEye ? 0.18 : 0.9)));
    // The pupil is never quite still: it opens and closes a very little all the time, of itself, whatever
    // the light is doing. (A whole number of times in a turn of the flight.)
    const stirs = 1 + PULSE * (0.6 * Math.sin(turn * 7) + 0.4 * Math.sin(turn * 12 + 1.9));
    bio.pupil = PUPIL * stirs * (1 - 0.16 * REACT * Math.min(fireOnEye, 1));
    bio.blink = FORCED_BLINK ?? blinkAt(flight.phase * SECONDS);
    eye.update({ time, bio, lights, ember: 0, smoke: 0 });
    // (A shut lid faces the light square on, as the wet ball under it did not, and would flash out pale
    // against the skin round it: the light is held down for the moment it is shut.)
    const lidDims = 1 - SHUT_DIMS * eased(bio.blink);
    // (the lids are let down a little over the eye, as a man's are who is looking down at something far below him)
    eye.uniforms.uLidLift.value = -LID;
    (eye.uniforms.uLampCol.value as THREE.Vector3)
      .copy(LIGHT)
      .multiplyScalar(LAMP)
      .addScaledVector(FIRE_LIGHT, 0.3 * REACT * Math.min(fireOnEye, 1.3))
      .multiplyScalar(lidDims);
    // (the light overhead is held down with it by the eye itself)
    (eye.uniforms.uSweepCol.value as THREE.Vector3).copy(FILL_LIGHT).multiplyScalar(FILL * lidDims);
    (eye.uniforms.uLampDir.value as THREE.Vector3).copy(LIGHT_FROM);
    if (viewing.flier) {
      flier.render(
        renderer,
        viewing.reverse ? figure('reversedown', 3) : figure('flierdown', 7),
        figure('flierfield', 34),
        figure('flierlamps', 0.5),
        // (the picture of what is ahead comes up out of black, over its first two seconds and a half: but
        // not a still of one moment, which is wanted as it is)
        figure('flierexposure', 1.4) *
          (viewing.reverse || HELD !== undefined || sequence.fading || CAPTURE
            ? 1
            : Math.min(Math.max(time / 2.5, 0), 1) ** 2),
        flierTurned(),
      );
      again();
      return;
    }
    eye.renderScope(renderer, { zoom: ZOOM, pan, free: true, exposure: figure('exposure', 1.25), defocus: 0, soft: 1 });
    again();
  }
  /** The next frame, when the screen is ready for one: but taken as a film, only when one is asked for. */
  const again = () => {
    if (!CAPTURE) requestAnimationFrame(frame);
  };

  // The eye's shader is the game's, and as long to build the first time: it is built before the first
  // picture is asked for, with the page left free, and how it is going is said meanwhile.
  renderer.setRenderTarget(null);
  compileMaterials(renderer, materialsOf(eye));
  const gl = renderer.getContext();
  const building = (renderer.info.programs ?? []).map((program) => ({
    ready: () => (program as unknown as { isReady?: () => boolean }).isReady?.() ?? true,
    weight: shaderWeight(gl.getShaderSource(program.fragmentShader)?.length ?? 0),
  }));
  void whenBuilt(building, (_done, ready, waited) => {
    if (words) words.textContent = said(ready, building.length, waited);
  }).then(() => {
    words?.classList.add('done');
    // (the first shot begins when there is something to show, not when the page began to load)
    if (sequence.playing) cutTo(0);
    // (taken as a film: the whole of the title, the once through, with the name after it)
    // (one picture asked for by itself, with &view=, is taken as it is, for as long as it is asked for: it comes
    // round on itself, and so can be played round and round)
    if (CAPTURE && sequence.playing) playTheSequence(true);
    last = clock();
    // (a film is not begun until the name's letter has come, or is known not to be coming)
    void lettered.finally(() => {
      captured.ready = true;
    });
    again();
  });

  // (for trying things from the console)
  Object.assign(window, {
    intro: {
      eye,
      flight,
      bio,
      lights,
      renderer,
      scope,
      blinks,
      blasts,
      heardApart,
      sequence,
      viewing,
      SHOTS,
      // (taken as a film: see CAPTURE)
      capture: {
        get ready() {
          return captured.ready;
        },
        /** Draws the next frame of the film, the clock moved on by so many seconds first; and says where the film has got to. */
        step(seconds: number) {
          captured.ms += seconds * 1000;
          frame();
          return {
            at: captured.ms / 1000,
            shot: sequence.shot,
            titled: captured.titledAt === undefined ? -1 : (captured.ms - captured.titledAt) / 1000,
            fires: captured.fires.length,
          };
        },
        /** Every fire thrown in the film so far, as it was heard, with its time. */
        fires: () => captured.fires.slice(),
        /** What is on the canvas, as a picture: for seeing that a photograph of the page has the frame just drawn. */
        drawn: () => canvas.toDataURL('image/png'),
        /** The music of the film, written to the moments its shots are cut at: a WAV file of so many seconds, in base64. */
        score: async (seconds: number, level?: number) => {
          const passes = SHOTS[0]?.lasts ?? 0,
            behind = passes + (SHOTS[1]?.lasts ?? 0),
            eyeAgain = behind + (SHOTS[2]?.lasts ?? 0);
          const cues: Cues = {
            passes,
            behind,
            craft: behind + CRAFT_AFTER,
            eye: eyeAgain,
            title: eyeAgain + (SHOTS[3]?.lasts ?? 0),
            ends: seconds,
          };
          return { cues, wav: wavOf(await scoreApart(cues, seconds, level), 2.5) };
        },
        /** The sound of the film so far, made apart from any loudspeaker: a WAV file of so many seconds, in base64. */
        heard: async (seconds: number, letsDownOver = 2.5) =>
          wavOf(await heardApart(captured.fires, seconds), letsDownOver),
      },
    },
  });
}
