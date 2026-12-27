import type { Stage } from './demo/director';
import { formatState, type Smoke, type SubjectState } from './sim/state';
import {
  ASHTRAY,
  EXAMINER,
  LENS,
  MACHINE,
  SUBJECT,
  SUBJECT_BACK,
  gazeAcross,
  gazeToward,
  monitorDown,
  pictureWide,
  throughTheWindow,
} from './scene/layout';
import { MAIN_SCREEN } from './machine/body';
import { buildDesk } from './scene/Desk';
import { holdBackTheBackground } from './scene/lensBleed';
import type { Passing } from './sim/WindowWatcher';
import * as THREE from 'three';
import type GUI from 'lil-gui';
import { DebugMenu } from './game/debugMenu';
import { EditorCamera } from './scene/editorCamera';
import { City } from './scene/City';
import { buildFurniture } from './scene/Furniture';
import { HalationEffect, PrintEffect } from './scene/Film';
import { ShaftsEffect } from './scene/Shafts';
import { ThreadFluid } from './scene/Thread';
import { type Aim, BELLOWS, BREATH, BreathFluid, PUFF_KINDS, type Puff } from './scene/Breath';
import { OcclusionEffect } from './scene/Occlusion';
import { loadGraphics, saveGraphics, type Graphics } from './scene/graphics';
import { FramePacer, loadFrameCap, saveFrameCap, type FrameCap } from './scene/frameRate';
import { GpuTimer } from './scene/GpuTimer';
import { compileMaterials, materialsOf } from './scene/warmUp';
import { LoadingScreen, barAt, said, shaderWeight, whenBuilt } from './scene/loading';
import { Connection } from './game/connection';
import { Corridor } from './scene/Corridor';
import { PictureCheck, lookAtPicture } from './scene/pictureCheck';
import { VIEWS, ZoomThrough } from './game/viewZoom';
import { rollSerial, serialFor, type SerialMark } from './eye/serial';
import {
  BloomEffect,
  ChromaticAberrationEffect,
  DepthOfFieldEffect,
  EffectComposer,
  EffectPass,
  NoiseEffect,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
  BlendFunction,
} from 'postprocessing';
import {
  DEFAULT_LOOK,
  EyeRenderer,
  type EyeLook,
  IRIS_PRESETS,
  NATURAL_IRISES,
  EYE_LIGHT,
  gazeIntoWindow,
  scopeWide,
  SCOPE_STARTS,
  GLASSES_KINDS,
  type GlassesKind,
} from './eye/EyeRenderer';
import { Readouts } from './crt/Readouts';
import { Machine } from './machine/Machine';
import { LightRig } from './scene/LightRig';
import { Ashtray } from './scene/Ashtray';
import { TABLE_TOP } from './scene/Table';
import { Dust } from './scene/Dust';
import { ADVERT_SECONDS, Traffic } from './scene/Traffic';
import { WindowView } from './scene/WindowView';
import { AdaptiveResolution } from './scene/AdaptiveResolution';
import { POLICE_BEHIND_THE_WALL, buildRoom } from './scene/Room';
import { Cigarette, DRAG_SECONDS, mannerOf } from './scene/Cigarette';
import { voiceUnder } from './voice/strain';
import { EyeSmoke } from './eye/EyeSmoke';
import { PupilLock } from './eye/pupilLock';
import { wait } from './voice/types';
import type { Cue } from './game/cues';
import {
  MAX_DIFFICULTY,
  MIN_DIFFICULTY,
  TEMPERAMENTS,
  aidLevelForDifficulty,
  buildModel,
  generateSubject,
  type Nature,
  type SubjectProfile,
  type Temperament,
} from './sim/model';
import { SCRIPTED_SUBJECTS, STANDARD_SCRIPT, ScriptRunner, summarize } from './sim/scripted';
import { CONVERSATIONS, type Conversation } from './sim/conversations';
import { RECORDINGS } from './sim/recordings';
import { separation, separationTable } from './sim/recorder';
import { SubjectSim } from './sim/SubjectSim';
import { Interview } from './game/Interview';
import { LIMITS, type Limit, type Stance } from './game/escalation';
import { SCENARIOS, playScenario, type Scenario, type ScenarioResult } from './game/scenarios';
import { ARM_LAGS, LEFT_BEHIND, POSTURE_TAKES, viewOf } from './scene/following';
import { Hud, type View } from './game/ui';
import { applyResult, emptyCareer, loadCareer, saveCareer } from './game/scoring';
import { Voice, type VoiceMode } from './voice/Voice';
import { Ambience } from './audio/Ambience';
import { ADVERTS } from './audio/adverts';
import { Witness } from './game/outside';
import { loadTubeStyle, saveTubeStyle, type TubeStyle } from './crt/crtMaterial';
import { Music, type MusicLevel } from './audio/Music';
import { Telemetry } from './telemetry';
import { ThermalGuard } from './thermal';
import { reviewInterview, type AskedQuestion } from './game/debrief';
import { TraceLog, TraceView } from './game/devTrace';
import type { PublicCharacter } from './game/types';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  powerPreference: 'high-performance',
  stencil: false,
});
// (a searchlight's beam is cut off at the outside wall: see Traffic.ts)
renderer.localClippingEnabled = true;
// Sharpness is chosen at run time: as high as the GPU can hold at full frame
// rate, up to a ceiling. The ceiling is there because 'as much as the GPU can
// take' means running it flat out, and on a laptop that is heat. On battery
// the ceiling drops further.
const MAX_RATIO = Math.min(window.devicePixelRatio, 1.5);
/** How sharp the scope is drawn: always the sharpest there is, and not what the room has been brought down to. */
const SCOPE_RATIO = MAX_RATIO;
const BATTERY_RATIO = Math.min(MAX_RATIO, 1);
const resolution = new AdaptiveResolution(MAX_RATIO, () => resize());
renderer.setPixelRatio(resolution.ratio);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
// Shadows only change when the bellows move or a flyer passes, so the shadow
// map is refreshed every few frames instead of every frame (see the loop).
renderer.shadowMap.autoUpdate = false;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
// (it sees a long way: the traffic's far lanes and the glow of the city are well outside the room)
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 700);
// Framed with the machine in the upper two thirds; the examiner's console sits below.
const CAM_DIST = 11.2;
const lookAt = new THREE.Vector3(0.15, 1.05, 0);

const room = buildRoom(scene, renderer);
// (the table's legs, the floor, the subject's chair and the subject: seen once the camera is off the examiner's seat)
const furniture = buildFurniture(scene);
// (and out of the second window, to the left of the machine, the city: City.ts)
const city = new City();
scene.add(city.group, city.highway, city.strays);
const desk = buildDesk();
scene.add(desk);
const lights = new LightRig();
// everything that flies past outside the window
const traffic = new Traffic();
// (a craft that goes off among the city's towers has its lamps put out by whichever of them it goes behind)
traffic.hidden = (from, at) => city.hides(from, at);
// (the halo a lens makes round the police's roof light is in the examiner's lens, not in the table)
for (const halo of traffic.halos) {
  scene.add(halo.mesh);
}
// the door in the wall behind the examiner, and whoever walks past it (Corridor.ts)
const corridor = new Corridor(Math.random);
scene.add(traffic.group);
// The view out of the window, as a picture, for the subject's eye to reflect: what is
// really out there, not a stand-in for it.
// (It is the window as the examiner has it, not as the subject does from their own seat: seen
// from there a craft would come into the eye before or after it came into the window, and the
// two have to be in step for whoever is watching both.)
const windowView = new WindowView(EXAMINER);

const sim = new SubjectSim();
const eye = new EyeRenderer();
eye.setWindowView(windowView.texture);
const GPU = (() => {
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'unknown';
})();
// The scope's camera costs more than the eye itself on integrated graphics, so it is given less to work with there.
if (/intel/i.test(GPU)) {
  eye.motionSamples = 2;
  eye.focusSamples = 8;
}
// What the examiner is looking at: the room, the machine's main screen close up,
// or (the scope) the eye alone, full screen, which the wheel zooms.
let view: View = 'room';
const passing: Passing[] = [];
let scopeZoom = 1;
// Changing the scope's zoom throws its focus out, and the focus takes about a second to come
// back: it closes on the eye, runs a little past, and settles. How far out it is thrown for
// each doubling of the zoom (in the lens's units of depth), and how far out it is now.
const ZOOM_SOFTENS = 1.9;
// How bright the police's lamps are in the smoke of the room, beside what they are on its walls.
const POLICE_IN_SMOKE = 2.2;
// How bright the scope's picture is, in a room lit as it usually is. (It was 0.8, and too dark to read.)
const SCOPE_EXPOSURE = 1.25;
let zoomSoft = 0;
let zoomSoftRate = 0;
/** For filming: a real lens, so far off the iris (see ScopeShot.lens). Nothing: the scope's own zoom. */
let filmLens: { off: number; wide: number; eyepiece: number } | undefined;
// In the scope and at the monitor the examiner can close in with the wheel and move the picture
// about by dragging: but never out past what the plain view shows.
const scopePan = { x: 0, y: 0 };
let monitorZoom = 1;
const monitorPan = { x: 0, y: 0 };
const MONITOR_CLOSEST = 4;
/** How far the machine's left edge (past its two small screens) is from the middle of its main screen. */
const MACHINE_LEFT = 3.7;
/** The closest each view zooms. */
const CLOSEST: Record<View, number> = { room: 1, monitor: MONITOR_CLOSEST, scope: 12 };
/** How far in a view is when it is first gone into. */
const STARTS: Partial<Record<View, number>> = { scope: SCOPE_STARTS };
/** For building: the scope's limits taken off, so that it can back right out and be moved anywhere. */
const zoomLimits = { off: false };
const FREE_ZOOM = { least: 0.12, most: 40 };
const zoomThrough = new ZoomThrough();
// The main screen: where it is, and where the camera goes to look at it close up (worked out in resize()).
// (where the machine's main screen is in the room: the machine is set down about the middle of it)
const SCREEN = {
  x: MACHINE.at.x,
  y: 1.38,
  z: MACHINE.at.z,
  width: MAIN_SCREEN.wide + 0.34,
  height: MAIN_SCREEN.tall + 0.34,
};
const closeCamera = new THREE.Vector3(SCREEN.x, SCREEN.y, 8);
const closeNow = new THREE.Vector3();
let screenPixels = 0;
let closeUp = 0;
// the part of the window the examiner's panels leave clear (the panels do not exist yet)
let clearArea = () => ({ left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight });
const readouts = new Readouts();
/** The machine's hold on the pupil: lost while smoke is across the lens, or the eye is out of its picture (eye/pupilLock.ts). */
const pupilLock = new PupilLock();
/** Whether the subject is sitting with their eye where the lens is looking. */
let eyeAtLens = true;
const machine = new Machine({
  eye: eye.texture,
  pulse: readouts.pulseTexture,
  blush: readouts.blushTexture,
  led: readouts.ledTexture,
});
scene.add(machine.group);
// (the halo a lens makes round a police lamp is not seen through the machine, or through whoever is in the chair)
traffic.halo.occluders.push(machine.group, furniture.sitter);
machine.setTubeStyle(loadTubeStyle());
// (the table needs to know where the machine stands: it is darkest, and mirrors sharpest, at its foot)
room.table.setFoot(
  // (its foot is in its own measure: where it stands in the room is so far along the table from that)
  machine.foot.minX + MACHINE.at.x - MACHINE.pivot.x,
  machine.foot.minZ + MACHINE.at.z - MACHINE.pivot.z,
  machine.foot.maxX + MACHINE.at.x - MACHINE.pivot.x,
  machine.foot.maxZ + MACHINE.at.z - MACHINE.pivot.z,
  MACHINE.turn,
  MACHINE.at.x,
  MACHINE.at.z,
);

// (There were two flat sheets of painted smoke here, one behind the machine and one before the lens, and a
// painted breath: what was shown where the light in the air is not traced, and faintly under it where it
// is. They are gone. The smoke in the room is the traced kind or none: Breath.ts, Thread.ts.)

// The examiner's side: an ashtray with one left burning, and dust in the light from the blind.
const ashtray = new Ashtray(ASHTRAY.x, ASHTRAY.z, TABLE_TOP);
scene.add(ashtray.group);
// (they drift about where the first window's light comes in)
const dust = new Dust([-18 + 0.66 * 36, 3.5 - 8.5 + 0.5 * 17, -5, 17]);
scene.add(dust.points);

/** How much brighter under the face the flame a cigarette is lit with is than its ember at full draw. */
const FLAME_LIGHTS = 1.6;
// The subject's cigarette: its smoke rises from their side of the table, behind the machine.
const cigarette = new Cigarette();
// (The breath is a fluid, worked out and lit as one where the light in the air is traced: Breath.ts.)
const breath = new BreathFluid(
  new THREE.Vector3(SUBJECT.x - 0.3, SUBJECT.y - 0.9, SUBJECT.z - 0.1),
  // (Aside: back into the room to the right of the machine, clear of the line from their eye to the lens,
  // and nowhere near the screens. The lens is looking straight down the way a breath would otherwise go.)
  new THREE.Vector3(5.4 + SUBJECT_BACK, 3.4, -4.0),
  // (and the lens itself, for those who mean to blow it there)
  LENS,
);
// (The cigarette in the ashtray has a block of its own, finely cut: its smoke is a thread, and the room's
// block cannot hold a thread. Thread.ts.)
const threadSmoke = new ThreadFluid(breath, ashtray.tip);
// (and what the lens sees of it across the eye is that same smoke, worked out again finely: EyeSmoke.ts)
const eyeSmoke = new EyeSmoke(breath, LENS, SUBJECT);

// ---------- post-processing ----------
// The room is photographed, not just drawn. In order: the corners and recesses are shaded; a
// lens with a depth of field looks at the room, focused on the machine's main screen; the
// light in the smoky air is laid over the picture; then the film takes it: bright points bloom and are ringed warm, the lens's edges
// fringe and darken, the stock's response is applied, and its grain. ('plain' graphics stop
// at the picture as drawn, with a little noise.)
const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
composer.addPass(new RenderPass(scene, camera));
const occlusion = new OcclusionEffect(camera);
const occlusionPass = new EffectPass(camera, occlusion);
composer.addPass(occlusionPass);
const shafts = new ShaftsEffect(camera, room.key, -11.9, room.opening);
const shaftsPass = new EffectPass(camera, shafts);
shafts.breath = breath;
shafts.thread = threadSmoke;
const lens = new DepthOfFieldEffect(camera, {
  focusDistance: 9.4,
  focusRange: 13,
  bokehScale: 3.2,
  resolutionScale: 0.5,
});
// (the focus is held on the main screen, wherever the camera goes)
lens.target = new THREE.Vector3(SCREEN.x, SCREEN.y, SCREEN.z);
// (and what it blurs far off is kept behind what stands in front of it: lensBleed.ts)
const holdBackground = holdBackTheBackground(lens, camera);
const lensPass = new EffectPass(camera, lens);
composer.addPass(lensPass);
// (the light in the air lies all the way from the window to the lens, most of it nearer than
// what the lens blurs: it goes on after the lens, or it would be blurred as the far wall is)
composer.addPass(shaftsPass);
const bloom = new BloomEffect({
  mipmapBlur: true,
  intensity: 1.15,
  luminanceThreshold: 0.7,
  luminanceSmoothing: 0.3,
  radius: 0.82,
});
const chroma = new ChromaticAberrationEffect({
  offset: new THREE.Vector2(0.0007, 0.0004),
  radialModulation: true,
  modulationOffset: 0.25,
});
const vignette = new VignetteEffect({ offset: 0.32, darkness: 0.62 });
const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
const grain = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false });
grain.blendMode.opacity.value = 0.09;
const halation = new HalationEffect(bloom.texture, 0.3);
const print = new PrintEffect();
composer.addPass(new EffectPass(camera, bloom, halation, chroma, vignette, tone, print, grain));

let graphics: Graphics = loadGraphics(GPU);
/** How much the painted shafts in the smoke sheets show: they stand in for the traced ones when those are off. */
/** How many seconds of smoke there already are in the air when it is first seen, and what is waiting to be given them. */
const SMOKE_SEEDED = 10;
const smokeToSeed = { room: false, breath: false };
function applyGraphics(level: Graphics): void {
  graphics = level;
  const film = level === 'film';
  shaftsPass.enabled = film;
  occlusionPass.enabled = film;
  machine.setWeathered(film);
  room.table.wear = film ? 1 : 0;
  lensPass.enabled = film;
  halation.blendMode.opacity.value = film ? 1 : 0;
  print.blendMode.opacity.value = film ? 1 : 0;
  grain.blendMode.opacity.value = film ? 0 : 0.09;
  // (edges are smoothed in the drawing itself, which costs: only where the rest is being paid for)
  composer.multisampling = film ? 4 : 0;
  // (the cigarette in the ashtray: its smoke is in the room's fluid with the subject's, where there is one,
  // and is the painted thread where there is not)
  threadSmoke.on = film;
  if (film) smokeToSeed.room = true;
  breath.setThread(film ? threadSmoke.top : undefined);
  breath.shown = film;
}
applyGraphics(graphics);

// The film picture checks itself, and if most of it is coming out black it finds which of
// its parts is doing it and carries on without that part: see pictureCheck.ts. The parts
// are in the order they would least be missed.
const pictureCheck = new PictureCheck(
  [
    { name: 'smoothing', plainly: 'the smoothing of edges', set: (out) => (composer.multisampling = out ? 0 : 4) },
    { name: 'occlusion', plainly: 'the shading in corners', set: (out) => (occlusionPass.enabled = !out) },
    { name: 'lens', plainly: "the lens's depth of focus", set: (out) => (lensPass.enabled = !out) },
    {
      name: 'shafts',
      plainly: 'the shafts of light in the air',
      set: (out) => {
        shaftsPass.enabled = !out;
      },
    },
    {
      name: 'film',
      plainly: 'the film picture (it is the plain one now)',
      set: (out) => {
        applyGraphics(out ? 'plain' : 'film');
      },
    },
  ],
  (finding) => {
    const cause = typeof finding.cause === 'string' ? finding.cause : finding.cause.name;
    telemetry.event('picture-check', {
      cause,
      readings: finding.readings.map((r) => `${r.without} ${r.lit.toFixed(2)}`).join(', '),
      view,
      canvas: `${canvas.width}x${canvas.height}`,
    });
    if (typeof finding.cause !== 'string')
      hud.showNotice(
        `The picture was coming out black in this browser, so the game is now drawing it without ${finding.cause.plainly}. Choosing the picture again puts it back.`,
      );
  },
);

/** How finely the eye's own picture is drawn, as a sharpness: one of three steps (see resize). */
let eyeDetail = 1;
/** How much larger than it is shown the eye's picture is drawn, each way: enough to keep its fine lines from crawling. */
const EYE_OVERSAMPLED = 1.15;
/**
 * The most lines the eye's picture is ever drawn with for the machine's screen. The screen is a tube with
 * 575 lines to it: a picture finer than that is finer than it can show. (The scope does not go by this.
 * It draws the eye for itself, straight to the screen, at the screen's own sharpness: see resize.)
 */
const EYE_ON_TUBE = 576;
function resize(): void {
  // (The picture is never wider for its height than WIDEST_PICTURE: in a window that is, it stands in the
  // middle with the window's own dark to either side. A long shallow window showed more and more of the room
  // to either side, as far as the figure in the subject's chair, which is not there to be looked at.)
  const h = window.innerHeight,
    w = pictureWide(window.innerWidth, h);
  canvas.style.width = `${w}px`;
  canvas.style.left = `${(window.innerWidth - w) / 2}px`;
  canvas.style.right = 'auto';
  // (The scope is drawn as sharp as the screen allows, whatever the room is being drawn at. It is the eye and
  // nothing else, it is what the examiner looks closest at, and it is not what the graphics card is short of
  // time for: so the room's sharpness, which goes up and down with how busy the card is, is not the scope's.)
  renderer.setPixelRatio(view === 'scope' ? SCOPE_RATIO : resolution.ratio);
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  camera.aspect = w / h;
  // keep the whole machine in frame on narrow windows
  const minHalfWidth = 4.6;
  const vHalf = Math.max(Math.tan(THREE.MathUtils.degToRad(15)), minHalfWidth / (CAM_DIST * camera.aspect));
  camera.fov = THREE.MathUtils.radToDeg(Math.atan(vHalf)) * 2;
  camera.updateProjectionMatrix();
  // The close-up: straight on to the main screen, as large as will fit in the
  // part of the window the examiner's panels leave clear, and centred there.
  const clear = clearArea();
  const space = { width: clear.right - clear.left - 36, height: clear.bottom - clear.top - 36 };
  const pixelsPerUnit = Math.max(40, Math.min(space.width / SCREEN.width, space.height / SCREEN.height));
  closeCamera.set(
    SCREEN.x - ((clear.left + clear.right) / 2 - window.innerWidth / 2) / pixelsPerUnit,
    SCREEN.y + ((clear.top + clear.bottom) / 2 - h / 2) / pixelsPerUnit,
    SCREEN.z + h / pixelsPerUnit / (2 * vHalf),
  );
  screenPixels = MAIN_SCREEN.tall * pixelsPerUnit;
  // In the room the main screen covers about a third of the frame height. Either way, oversample it 1.5x.
  // (Not by the sharpness of the moment. That is adjusted every second or so on a machine that is struggling,
  // and the eye's picture was remade at a new size each time: on the monitor its outline was seen to flutter.
  // The eye is drawn at one of two sizes, and changes between them only when the sharpness has moved a long way.)
  // (And it is drawn at about the size it is shown, a little over. It was drawn at more than twice that each
  // way, five times the points, and the eye is the costliest thing there is to draw: on the screen in the room
  // it took the graphics card as long as the whole of the room did, for detail the tube's stripes cannot show.)
  if (resolution.ratio < 0.7) eyeDetail = 0.7;
  else if (resolution.ratio > 1.25) eyeDetail = 1.3;
  else if (resolution.ratio > 0.8 && resolution.ratio < 1.15) eyeDetail = 1;
  eye.setHeight(Math.min(EYE_ON_TUBE, (view === 'monitor' ? screenPixels : h * 0.34) * eyeDetail * EYE_OVERSAMPLED));
}
window.addEventListener('resize', resize);
resize();

// ---------- debug controls ----------
// The developer console shows the hidden model, so it is kept out of sight: the
// backquote key (top left of the keyboard) brings it up and puts it away again.
// With ?debug in the address it is there from the start.
const DEBUG = new URLSearchParams(window.location.search).has('debug');
const CAMERA_PUT = ((): number[] | undefined => {
  const put = DEBUG ? new URLSearchParams(window.location.search).get('cam')?.split(',').map(Number) : undefined;
  return put?.length === 6 && put.every(Number.isFinite) ? put : undefined;
})();
// (It is a bar of menus along the top of the window: see debugMenu.ts.)
const menus = new DebugMenu('VK');
let consoleShown = DEBUG;
menus.setShown(DEBUG);
// And with the console up, the camera can be taken off the examiner's seat and moved about the room
// (editorCamera.ts): the left button turns it, the right moves it, the wheel takes it nearer.
const editorCam = new EditorCamera();
if (CAMERA_PUT)
  editorCam.take(
    new THREE.Vector3(CAMERA_PUT[0], CAMERA_PUT[1], CAMERA_PUT[2]),
    new THREE.Vector3(CAMERA_PUT[3], CAMERA_PUT[4], CAMERA_PUT[5]),
  );
// (with ?debug, the room is also put where the browser's own console can get at it)
if (DEBUG)
  Object.assign(window, {
    __vk: {
      scene,
      camera,
      renderer,
      room,
      lights,
      traffic,
      eye,
      corridor,
      breath,
      shafts,
      shaftsPass,
      BREATH,
      eyeSmoke,
      cigarette,
      forcePuff,
      threadSmoke,
      editorCam,
      furniture,
      city,
    },
  });
function toggleConsole(): void {
  consoleShown = !consoleShown;
  menus.setShown(consoleShown);
  // (the camera goes back to the examiner's seat when the console is put away: it is the console's to move)
  if (!consoleShown) editorCam.release();
}
/** Someone is typing or working a control: keys are theirs, not shortcuts. */
const typing = (e: KeyboardEvent) =>
  e.target instanceof HTMLElement && !!e.target.closest('input, button, select, textarea');
const EYE_ONLY = DEBUG && new URLSearchParams(window.location.search).has('eye');
/** (and &wide=1.7 stands back from it, to show the whole eye from corner to corner) */
const EYE_TAKES_IN = Number(new URLSearchParams(window.location.search).get('wide') ?? 1) || 1;
/** (and &at=x,y looks at one part of it: &wide=0.5&at=-1.6,-0.2 is the inner corner, close) */
const EYE_AT = (() => {
  const at = new URLSearchParams(window.location.search).get('at')?.split(',').map(Number);
  return at && at.length === 2 && at.every(Number.isFinite) ? { x: at[0], y: at[1] } : undefined;
})();
const ui = {
  iris: 'hazel',
  seed: 1,
  smoke: 1,
  smokeSpeed: 0.07,
  shafts: 1,
  bloom: bloom.intensity,
  exposure: 1,
  blink: () => sim.blinkNow(),
  // subject
  difficulty: 1,
  nature: 'random' as 'random' | Nature,
  temperament: 'auto' as 'auto' | Temperament,
  /** How far the next subject goes if they are pressed too far (game/escalation.ts): as their file has it, or fixed. */
  limit: 'by their file' as 'by their file' | Limit,
  preset: 'none',
  identity: 'hidden',
  /** What whoever is in the chair last said of their own state (sim/state.ts), as they wrote it. */
  says: 'nothing yet',
  intensity: 0.7,
  newSubject: () => newCase(),
  reveal: () => {
    ui.identity = describe(sim.model.profile);
    menus.refresh();
  },
  stimulate: () => stimulate(ui.intensity),
  runScript: () => script.start(),
  // This interview, questions and replies as they came, as a file of the kind sim/recordings keeps.
  saveInterview: () => saveInterview(),
  conversation: 'none',
  // Interviews that go wrong, written out (game/scenarios.ts): which is being played, and what came of the last of them.
  scenario: 'none',
  scenarioSays: 'none played yet',
  runScenarios: () => void runScenarios(),
  stopScenario: () => stopScenarios(),
  // derived model, read-only
  latency: 0,
  blushGain: 0,
  flutter: 0,
  dilationGain: 0,
};

function describe(p: SubjectProfile): string {
  const kind = p.nature === 'human' ? 'human' : `replicant ${(p.sophistication * 100).toFixed(0)}%`;
  return `${kind}, ${p.temperament}`;
}

function rollProfile(): SubjectProfile {
  const p = generateSubject(ui.difficulty, Math.random, ui.nature === 'random' ? undefined : ui.nature);
  if (ui.temperament !== 'auto') p.temperament = ui.temperament;
  return p;
}

/** Put a new subject in the chair: new response model, new eye, cleared instruments. */
function seatSubject(profile: SubjectProfile, character?: PublicCharacter, smoker = false): void {
  subjectGone = false;
  sitAgain();
  machine.setSignal(true);
  asked = [];
  saidMood = undefined;
  traceLog.reset({
    name: character?.name ?? 'a subject',
    nature: profile.nature,
    temperament: profile.temperament,
    about: '',
  });
  // (everything about the eye that the subject's file leaves unsaid is settled from their own number)
  const own = character?.irisSeed ?? Math.round(Math.random() * 500) / 10;
  eye.setLook(character?.look ?? DEFAULT_LOOK, own);
  // (one replicant in ten still has its maker's number on it, for an examiner who looks closely enough)
  serial = serialFor(profile.nature);
  eye.setSerial(serial);
  // (somebody who comes in smoking has been smoking: their last breath is already in the air)
  if (smoker) smokeToSeed.breath = true;
  cigarette.light(
    smoker,
    character?.smoking?.manner ?? mannerOf(profile.temperament),
    character?.smoking?.nose ?? true,
    character?.smoking?.atLens ?? false,
  );
  sim.setModel(buildModel(profile, Math.random, character?.blink));
  readouts.aidLevel = aidLevelForDifficulty(ui.difficulty);
  readouts.reset(sim.bio);
  script.stop();
  // (nobody without a file comes in with an implant)
  ui.iris = character?.iris ?? NATURAL_IRISES[Math.floor(Math.random() * NATURAL_IRISES.length)];
  ui.seed = own;
  eye.setPreset(ui.iris);
  eye.setSeed(ui.seed);
  ui.identity = 'hidden';
  ui.says = 'nothing yet';
  ui.latency = sim.model.latency;
  ui.blushGain = sim.model.blushGain;
  ui.flutter = sim.model.flutter;
  ui.dilationGain = sim.model.dilationGain;
  menus.refresh();
}

// A scenario is being played from the console (game/scenarios.ts): what comes of it is put on nobody's file.
let rehearsing = false;
/** Which playing of a scenario is going on, and which run of all of them: another, once these have moved on. */
let scenarioNow = 0;
let scenariosNow = 0;
/** How many pictures a second are drawn: the player's choice, kept from one visit to the next. */
const pacer = new FramePacer(loadFrameCap());
/**
 * How much of the time between one picture and the next the graphics card may spend drawing: under half.
 * A card kept busier than that runs hot, and on a laptop a hot card costs the processor its speed.
 */
const CARD_SHARE = 0.45;
const cardTimer = new GpuTimer(renderer.getContext() as WebGL2RenderingContext);
// (where things stand is worked out once a picture, in frame: not by each drawing of the room for itself)
scene.matrixWorldAutoUpdate = false;
// How things stand across the table (game/escalation.ts): see stanceChanged and standAbout, further down.
/** Where the subject is to be: on their feet, a hand under the table, a weapon out (each 0 or 1); and where they have got to. */
const posture = { stand: 0, away: 0 };
const postureNow = { stand: 0, away: 0 };
/** How far the machine's arm has gone after them (it lags), and where that has put the lens. */
let armAt = 0;
const lensNow = LENS.clone();
/** What the scope makes of the eye from there (scene/following.ts). */
let followed = { up: 0, round: 0, near: 1 };
// What was asked this interview, with what the machine measured for each.
// The subject has walked out: the chair is empty and the lens sees nothing.
let subjectGone = false;
/** The serial number the subject in the chair carries, if they carry one. */
let serial: SerialMark | undefined;
/** Where the eye is held turned, in the one-eye debug view. */
let eyeHeld: { x: number; y: number; byHand?: boolean } | undefined;
/** For building: a breath of smoke to be let out and run on to this age (see ?puff). */
let breathHeld: number | undefined;
/** For building: the lids held so far shut (see ?shut). */
let lidsHeld: number | undefined;
/** The bellows: where they are in the room, how far in the subject's breath was a frame ago, and how fast their leaves are rising. */
const bellowsAt = machine.group.localToWorld(BELLOWS.at.clone());
let breathWas = 0.5;
let bellowsRise = 0;
/** For building: which way a held breath is let out, and where it is sent (see ?kind and ?aim). */
let heldKind: Puff = 'plain';
let heldAim: Aim = 'aside';
/** For building: a breath of smoke before the eye, to be run on to this age and left (see ?smoke). */
let smokeHeld: number | undefined;
/** Where the eye has got to while it is being turned by hand (it goes after the stick as an eye does, quickly, and not in no time). */
const handAt = new THREE.Vector2();
let handLids = 0;
/** Where the head is held, and how near the lens, by the sticks in the debug panel; and where it has got to. */
let headHeld: { x: number; y: number } | undefined;
let headNear: number | undefined;
const headAt = new THREE.Vector2();
let headNearNow = 1;
let asked: AskedQuestion[] = [];
let lastQuestion = '';

function stimulate(intensity: number, felt?: SubjectState): void {
  ambience.questionCue();
  const record = sim.stimulate(intensity, felt);
  // (with the eye off the lens there is no reading to be had of it: the question is spent all the same)
  if (!readouts.lock) record.disturbed = true;
  readouts.markStimulus();
  asked.push({ text: lastQuestion, intensity, record });
  traceLog.mark({
    t: record.time,
    kind: 'landed',
    text: lastQuestion || '(a question from the console)',
    intensity,
    record,
  });
}

// The developer's trace (game/devTrace.ts): the conversation and the body against one clock, each
// response marked as a person's or a replicant's. It says what the subject is, so it is the console's.
const traceLog = new TraceLog();
const traceView = new TraceView(traceLog);
/** What the subject last reported of their nerves and anger, for the trace to set beside what the body does. */
let saidMood: { nerves: number; anger: number } | undefined;
/** What is in the chair, in a few words, for the head of the trace. */
function aboutSubject(): string {
  const truth = interview.truth;
  const parts: string[] = [truth.temperament, interview.mannerNow];
  if (truth.nature === 'replicant') {
    parts.unshift(`sophistication ${truth.sophistication.toFixed(2)}`);
    parts.push(interview.unawareNow ? 'does not know' : 'knows');
    if (interview.doubtNow) parts.push(`coming to see it, stage ${interview.doubtNow} of 4`);
    if (interview.familiarNow) parts.push('working on the examiner');
  }
  parts.push(`stance ${interview.stance}`);
  return parts.join(' · ');
}
function showTrace(on: boolean): void {
  traceView.shown = on;
  viewSet.trace = on;
}

const script = new ScriptRunner(STANDARD_SCRIPT, (step) => stimulate(step.intensity));

// The console's menus, along the top of the window (the backquote key puts the bar up and away):
//   File      a new subject, a scripted one, a scripted interview
//   Options   the player's own settings: voices, sound, music, picture, screens, pictures a second
//   View      which view; the camera, free of the examiner's seat or back on it; the game's panels; the lens
//   Subject   who is to be sent in next, what the one in the chair is, and a question to put to them
//   Eye       its colour and cut, its lids, the eye and head turned by hand, a serial number
//   Light     the lights on the eye, and the room's
//   Scene     what goes past the window, the smoke, who goes past the door
//   Monitor   the main screen's knobs
//   Render    how finely the picture is drawn
const mFile = menus.menu('File');
// (filled in further down, once there is a voice, a sound and a score to set)
const mOptions = menus.menu('Options');
mFile.add(ui, 'newSubject').name('new subject');
mFile
  .add(ui, 'preset', ['none', ...Object.keys(SCRIPTED_SUBJECTS)])
  .name('scripted subject')
  .onChange((v: string) => {
    if (v !== 'none') newCase({ ...SCRIPTED_SUBJECTS[v] });
  });
/** Every conversation there is to play: the ones written by hand, and the ones taken down from the real model. */
const WRITTEN: Array<Conversation & { who?: string }> = [...CONVERSATIONS, ...RECORDINGS];
// A conversation written out beforehand (sim/conversations.ts), played to a subject of the kind it was written
// for: the questions read out and the answers spoken, and all of it in the transcript, with no model asked.
// (What was here ran the questions' weights at the machine and nothing else: nothing was said and nothing shown.)
mFile
  .add(ui, 'conversation', ['none', ...WRITTEN.map((c) => c.name)])
  .name('play scripted interview')
  .onChange((name: string) => {
    const conversation = WRITTEN.find((c) => c.name === name);
    interview.stopPlaying();
    if (!conversation) return;
    // (one taken down from the real model was somebody in particular: they are brought back for it)
    newCase({ ...conversation.subject }, conversation.smokes ?? false, conversation.limit ?? 'leave', conversation.who);
    void interview.play(conversation.turns).then(() => {
      ui.conversation = 'none';
      menus.refresh();
    });
  });
mFile.add(ui, 'runScript').name('run stimuli only (silent)');
mFile.add(ui, 'saveInterview').name('save this interview as a recording');

// Interviews that go wrong, each written out from its first question to the last thing the examiner does
// (game/scenarios.ts): they take the right subject and the right luck to bring about by hand. Played, each
// puts a note in the transcript at every step of what there is to see, looks from where it is best seen,
// and says at the end whether it came out as it was written. Nothing that comes of one goes on anybody's file.
{
  const mScenarios = menus.menu('Scenarios');
  mScenarios
    .add(ui, 'scenario', ['none', ...SCENARIOS.map((s) => s.name)])
    .name('play')
    .listen()
    .onChange((name: string) => {
      const scenario = SCENARIOS.find((s) => s.name === name);
      if (scenario) void runScenario(scenario);
      else stopScenarios();
    });
  mScenarios.add(ui, 'runScenarios').name('play every one in turn');
  mScenarios.add(ui, 'stopScenario').name('stop');
  mScenarios.add(ui, 'scenarioSays').name('the last one').disable().listen();
}

const mView = menus.menu('View');
const bare = document.createElement('style');
bare.textContent = 'body #hud { visibility: hidden !important; }';
const viewSet = {
  view: 'room' as View,
  panels: true,
  trace: false,
  room: () => void setView('room'),
  monitor: () => void setView('monitor'),
  scope: () => void setView('scope'),
  back: () => editorCam.release(),
};
mView.add(viewSet, 'room').name('the room (1)');
mView.add(viewSet, 'monitor').name("the machine's screen (2)");
mView.add(viewSet, 'scope').name('the scope (3)');
mView
  .add(viewSet, 'trace')
  .name('the trace: what they are, as it happens (T)')
  .listen()
  .onChange((on: boolean) => showTrace(on));
{
  const fCamera = mView.addFolder('Camera');
  const says = document.createElement('div');
  says.style.cssText = 'padding:4px 8px 6px;opacity:0.75;line-height:1.5';
  says.textContent =
    'In the room, with this bar up: drag to turn the camera about what it looks at, drag with the right button to move it, wheel to go nearer. Double click to put it back.';
  fCamera.$children.append(says);
  fCamera.add(editorCam, 'on').name("off the examiner's seat").listen().disable();
  fCamera.add(viewSet, 'back').name("back to the examiner's seat");
}
mView
  .add(viewSet, 'panels')
  .name("the game's panels")
  .onChange((shown: boolean) => {
    if (shown) bare.remove();
    else document.head.appendChild(bare);
  });
{
  const fLens = mView.addFolder('Lens');
  fLens
    .add(zoomLimits, 'off')
    .name('scope: no zoom limits')
    .onChange((off: boolean) => {
      // (back within them, when they are put back)
      if (!off) scopeZoom = THREE.MathUtils.clamp(scopeZoom, 1, CLOSEST.scope);
    });
  fLens.add(eye, 'reticle').name('scope: reticle (R)').listen();
  fLens.add(lens, 'bokehScale', 0, 8, 0.1).name('room: blur out of focus');
  fLens.add(lens.cocMaterial, 'focusRange', 1, 40, 0.5).name('room: depth in focus');
}

const mSubject = menus.menu('Subject');
mSubject.add(ui, 'difficulty', MIN_DIFFICULTY, MAX_DIFFICULTY, 1);
mSubject.add(ui, 'nature', ['random', 'human', 'replicant']);
mSubject.add(ui, 'temperament', ['auto', ...TEMPERAMENTS]);
mSubject.add(ui, 'limit', ['by their file', ...LIMITS]).name('pressed too far, they');
mSubject.add(ui, 'newSubject').name('send in a new subject');
mSubject.add(ui, 'identity').name('in the chair').disable();
mSubject.add(ui, 'says').name('their state line').disable().listen();
mSubject.add(ui, 'reveal').name('say what they are');
{
  const fTest = mSubject.addFolder('Question');
  fTest.add(ui, 'intensity', 0, 1, 0.01).name('how hard it lands');
  fTest.add(ui, 'stimulate').name('ask (space)');
  const fModel = mSubject.addFolder('Model (hidden from player)');
  fModel.add(ui, 'latency').disable();
  fModel.add(ui, 'dilationGain').disable();
  fModel.add(ui, 'blushGain').disable();
  fModel.add(ui, 'flutter').disable();
  fModel.close();
}

const mEye = menus.menu('Eye');
mEye.add(ui, 'iris', Object.keys(IRIS_PRESETS)).onChange((v: string) => eye.setPreset(v));
mEye.add(ui, 'seed', 0, 50, 0.1).onChange((v: number) => eye.setSeed(v));
// (spectacles, to try each kind on whoever is in the chair: the next subject comes in their own, or in none)
mEye
  .add({ glasses: 'none' }, 'glasses', ['none', ...GLASSES_KINDS])
  .name('spectacles')
  .onChange((kind: string) => eye.setGlasses(kind === 'none' ? undefined : { kind: kind as GlassesKind }));
{
  const fLids = mEye.addFolder('Lids');
  fLids.add(sim, 'autoBlink').name('blinks of itself');
  fLids.add(sim, 'manualBlink', 0, 1, 0.01).name('held so far shut');
  fLids.add(ui, 'blink').name('blink now');
}
{
  // The camera that films the eye for the machine's screen: for finding the angle it should sit at.
  const fEyeCamera = mEye.addFolder('Camera on the eye');
  const cam = eye.eyeCamera;
  const set = () => eye.setEyeCamera();
  const was = { ...cam };
  fEyeCamera.add(cam, 'up', -20, 45, 0.5).name('looks up at it (degrees)').onChange(set).listen();
  fEyeCamera.add(cam, 'round', -45, 45, 0.5).name('round to the side (degrees)').onChange(set).listen();
  fEyeCamera.add(cam, 'takesIn', 0.3, 1.3, 0.01).name('takes in (less: closer)').listen();
  fEyeCamera.add(cam, 'across', -0.6, 0.8, 0.01).name('aimed across').listen();
  fEyeCamera.add(cam, 'high', -0.5, 0.5, 0.01).name('aimed high').listen();
  fEyeCamera.add(cam, 'follows', 0, 1, 0.01).name('goes after the iris').listen();
  fEyeCamera.add({ back: () => eye.setEyeCamera(was) }, 'back').name('as it was');
  fEyeCamera
    .add({ say: () => console.info('eye camera', JSON.stringify(cam)) }, 'say')
    .name('write these to the console');
}
// (?debug&eyecam=up,round puts the eye's camera at an angle from the start, in degrees: for stills)
{
  const put = DEBUG ? new URLSearchParams(window.location.search).get('eyecam')?.split(',').map(Number) : undefined;
  if (put?.length === 2 && put.every(Number.isFinite)) eye.setEyeCamera({ up: put[0], round: put[1] });
}
// (?debug&send=barge|hauler|patrol|street sends that past at once, and &run=seconds takes the traffic and the
// city on by so long before the first picture: for stills of a thing part way through its pass)
if (DEBUG) {
  const asked = new URLSearchParams(window.location.search);
  const send = asked.get('send');
  if (send === 'barge') traffic.sendBarge(asked.has('street') ? true : false);
  else if (send === 'hauler') traffic.sendHauler(asked.has('street') ? true : false);
  else if (send === 'patrol') traffic.sendPatrol(true, 'pass');
  else if (send === 'arrive' || send === 'depart') traffic.sendPatrol(true, send);
  else if (send === 'police-street') traffic.sendPatrol(true, 'street');
  else if (send === 'street') traffic.sendStreetCar();
  const run = Number(asked.get('run')) || 0;
  for (let t = 0; t < run; t += 1 / 30) {
    traffic.update(1 / 30);
    city.update(1 / 30);
  }
}
// (?debug&blimp=0.4 has the blimp out from the start, that far across its way: for stills)
if (DEBUG && new URLSearchParams(window.location.search).has('blimp'))
  city.sendBlimp(Number(new URLSearchParams(window.location.search).get('blimp')) || 0);
const fHand = mEye.addFolder('Turned by hand');
{
  // (the serial number is made to be hard to find: these write one where it can be looked for, and light it up in pink)
  const fSerial = mEye.addFolder('Serial number');
  const serialShown = { pink: false };
  const writeSerial = (where: 'lash' | 'iris') => {
    serial = { text: rollSerial(), where, at: where === 'iris' ? 0.42 : 0.2 };
    eye.setSerial(serial, serialShown.pink);
  };
  fSerial.add({ lash: () => writeSerial('lash') }, 'lash').name('write one on a lower lash');
  fSerial.add({ iris: () => writeSerial('iris') }, 'iris').name('write one in the iris');
  fSerial
    .add(serialShown, 'pink')
    .name('light it up in pink')
    .onChange(() => eye.setSerial(serial, serialShown.pink));
  fSerial.close();
}

const mLight = menus.menu('Light');
const fOnEye = mLight.addFolder('On the eye');
fOnEye.add(eye, 'lamp', 0, 4, 0.01).name("the machine's lamp");
fOnEye.add(eye, 'overhead', 0, 2, 0.01).name('light from above');
fOnEye.add(eye, 'fill', 0, 1, 0.01).name("the room's fill");
{
  const fRoom = mLight.addFolder('In the room');
  fRoom.add(ui, 'exposure', 0.3, 2.5, 0.01).onChange((v: number) => {
    renderer.toneMappingExposure = v;
  });
  fRoom.add(ui, 'bloom', 0, 3, 0.01).onChange((v: number) => {
    bloom.intensity = v;
  });
  fRoom.add(shafts, 'strength', 0, 2, 0.01).name('shafts of light');
  fRoom.add(ui, 'shafts', 0, 3, 0.01).name('shafts in the painted smoke');
  fRoom.add(shafts, 'haze', 0, 0.08, 0.001).name('haze in the air');
  fRoom.add(occlusion, 'strength', 0, 1, 0.01).name('shade in the corners');
}

// Two sticks, for the eye and for the head: drag in a pad and the eye looks that way (the lids going
// with it, as they do), or the head moves that way in front of the lens. For seeing how the eye is
// drawn when it is turned, and how the picture holds up when the subject will not sit still. Let go
// and the subject has their eye and their head back, unless they are to be kept where they were put.
{
  const stick = { keep: false, near: 1 };
  /** A pad with a knob in it. turned: where the knob is, -1..1 across and up; undefined when it is let go. */
  const pad = (
    into: GUI,
    says: string,
    turned: (to: { across: number; up: number } | undefined) => void,
    // (stays: it is left where it is put, whatever is ticked; home: where it starts and where a double click puts it)
    stays?: { home: { across: number; up: number }; round?: boolean },
  ) => {
    const box = document.createElement('div');
    box.title = says;
    box.style.cssText =
      'position:relative;width:150px;height:104px;margin:6px auto 8px;border:1px solid #4a6068;border-radius:6px;' +
      'background:radial-gradient(circle at 50% 50%,#16242a 0,#0a1013 70%);touch-action:none;cursor:crosshair';
    for (const line of ['left:50%;top:0;width:1px;height:100%', 'top:50%;left:0;height:1px;width:100%']) {
      const hair = document.createElement('div');
      hair.style.cssText = `position:absolute;${line};background:#2a3a40;pointer-events:none`;
      box.appendChild(hair);
    }
    const knob = document.createElement('div');
    knob.style.cssText =
      'position:absolute;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;background:#ffb347;' +
      'box-shadow:0 0 6px #ffb347;pointer-events:none;left:50%;top:50%';
    box.appendChild(knob);
    const place = (across: number, up: number) => {
      knob.style.left = `${50 + 50 * across}%`;
      knob.style.top = `${50 - 50 * up}%`;
    };
    const letGo = () => {
      place(stays?.home.across ?? 0, stays?.home.up ?? 0);
      turned(stays?.home);
    };
    if (stays) place(stays.home.across, stays.home.up);
    if (stays?.round) box.style.cssText += ';width:120px;height:120px;border-radius:50%';
    const turnTo = (e: PointerEvent) => {
      const edge = box.getBoundingClientRect();
      let across = THREE.MathUtils.clamp(((e.clientX - edge.left) / edge.width) * 2 - 1, -1, 1),
        up = THREE.MathUtils.clamp(1 - ((e.clientY - edge.top) / edge.height) * 2, -1, 1);
      // (a round pad: the knob does not leave the circle)
      const out = Math.hypot(across, up);
      if (stays?.round && out > 1) {
        across /= out;
        up /= out;
      }
      place(across, up);
      turned({ across, up });
    };
    box.addEventListener('pointerdown', (e) => {
      box.setPointerCapture(e.pointerId);
      turnTo(e);
    });
    box.addEventListener('pointermove', (e) => {
      if (box.hasPointerCapture(e.pointerId)) turnTo(e);
    });
    const done = (e: PointerEvent) => {
      if (box.hasPointerCapture(e.pointerId)) box.releasePointerCapture(e.pointerId);
      if (!stick.keep && !stays) letGo();
    };
    box.addEventListener('pointerup', done);
    box.addEventListener('pointercancel', done);
    // (a double click puts it back in the middle and gives it back)
    box.addEventListener('dblclick', letGo);
    const label = document.createElement('div');
    label.textContent = says;
    label.style.cssText = 'padding:4px 8px 0;opacity:0.75';
    into.$children.append(label, box);
    return letGo;
  };
  /** How far each stick goes at its full travel, across and up, in the eye's picture. */
  // (the eye as far as an eye goes: fifty degrees to either side and down, and rather less up, which is all a lid allows)
  const REACH = { eye: { across: 1.06, up: 0.85, down: 1.06 }, head: { across: 0.55, up: 0.4 } };
  const eyeBack = pad(fHand, 'turn the eye (drag)', (to) => {
    eyeHeld = to && {
      x: to.across * REACH.eye.across,
      y: to.up * (to.up > 0 ? REACH.eye.up : REACH.eye.down),
      byHand: true,
    };
  });
  const headBack = pad(fHand, 'move the head (drag)', (to) => {
    headHeld = to && { x: to.across * REACH.head.across, y: to.up * REACH.head.up };
  });
  // The light on the eye. The pad is the eye seen from the lens: the knob is where the light stands round
  // it. In the middle it shines straight in from the lens; at the rim it rakes across the eye from
  // that side, level with its surface. It stays where it is put (a double click puts it back where
  // the picture has it), and what is written under the pad is the setting, to be copied down.
  const lampSays = document.createElement('div');
  lampSays.style.cssText = 'padding:0 8px 6px;opacity:0.75;font-variant-numeric:tabular-nums';
  pad(
    fOnEye,
    'aim the lamp (drag; double click to reset)',
    (to) => {
      if (!to) return;
      // (never quite level with the eye: light that only grazes it lights nothing)
      const flat = Math.min(Math.hypot(to.across, to.up), 0.995);
      const scale = flat / Math.max(Math.hypot(to.across, to.up), 1e-6);
      const aim = new THREE.Vector3(to.across * scale, to.up * scale, Math.sqrt(1 - flat * flat));
      (eye.uniforms.uLampDir.value as THREE.Vector3).copy(aim);
      const hour = ((Math.round((Math.atan2(aim.x, aim.y) / (2 * Math.PI)) * 12) + 11) % 12) + 1;
      const rise = THREE.MathUtils.radToDeg(Math.asin(aim.z));
      lampSays.textContent =
        flat < 0.03
          ? `lamp: straight in from the lens (${aim.x.toFixed(2)}, ${aim.y.toFixed(2)}, ${aim.z.toFixed(2)})`
          : `lamp: at ${hour} o'clock, ${rise.toFixed(0)}° off the eye's face (${aim.x.toFixed(2)}, ${aim.y.toFixed(2)}, ${aim.z.toFixed(2)})`;
    },
    { home: { across: EYE_LIGHT.x, up: EYE_LIGHT.y }, round: true },
  )();
  fOnEye.$children.append(lampSays);
  fHand
    .add(stick, 'keep')
    .name('keep them where they are put')
    .onChange((keep: boolean) => {
      if (keep) return;
      eyeBack();
      headBack();
    });
  // (nearer the lens or further from it: 1 is where the subject sits, and gives that back to them)
  fHand
    .add(stick, 'near', 0.8, 1.25, 0.01)
    .name('head nearer the lens')
    .onChange((near: number) => {
      headNear = Math.abs(near - 1) < 0.005 ? undefined : near;
    });
}

const mScene = menus.menu('Scene');
{
  const fWindow = mScene.addFolder('Past the window');
  fWindow.add({ flyer: () => lights.trigger() }, 'flyer').name('a flyer');
  fWindow.add({ speeder: () => traffic.sendSpeeder() }, 'speeder').name('a speeder');
  fWindow.add({ hauler: () => traffic.sendHauler() }, 'hauler').name('the hauler');
  fWindow.add({ barge: () => traffic.sendBarge() }, 'barge').name('the advert barge');
  fWindow.add({ blimp: () => ambience.blimp() }, 'blimp').name('a blimp advert (sound)');
  fWindow
    .add(lights, 'traffic', 0, 4, 0.1)
    .name('how much traffic')
    .onChange((v: number) => {
      traffic.density = v;
    });
  const fPolice = mScene.addFolder('Police');
  fPolice.add({ patrol: () => traffic.sendPatrol(true, 'pass') }, 'patrol').name('past the window, lamps going');
  fPolice.add({ patrol: () => traffic.sendPatrol(false, 'pass') }, 'patrol').name('past the window, quiet');
  fPolice.add({ patrol: () => traffic.sendPatrol(true, 'arrive') }, 'patrol').name('out of the distance, head on');
  fPolice.add({ patrol: () => traffic.sendPatrol(true, 'depart') }, 'patrol').name('away into the distance');
  fPolice.add({ patrol: () => traffic.sendPatrol(true, 'street') }, 'patrol').name('down the street, or up it');
  mScene.add({ blimp: () => city.sendBlimp() }, 'blimp').name('send the blimp past (far off, left window)');
  const fSmoke = mScene.addFolder('Smoke');
  // (a puff from whoever is in the chair, now: in their own way, or in any of the others)
  const puffAs = { as: 'as they smoke', at: 'as they would' };
  fSmoke.add(puffAs, 'as', ['as they smoke', ...PUFF_KINDS]).name('puff: let out how');
  fSmoke.add(puffAs, 'at', ['as they would', 'aside', 'lens']).name('puff: sent where');
  fSmoke
    .add(
      {
        puff: () =>
          forcePuff(
            puffAs.as === 'as they smoke' ? undefined : (puffAs.as as Puff),
            puffAs.at === 'as they would' ? undefined : (puffAs.at as Aim),
          ),
      },
      'puff',
    )
    .name('have the subject puff');
  fSmoke.add(ui, 'smoke', 0, 3, 0.01).name('painted smoke: how much');
  const fDoor = mScene.addFolder('Past the door');
  fDoor.add({ pass: () => corridor.send() }, 'pass').name('somebody');
  fDoor.add({ meet: () => corridor.send('meet') }, 'meet').name('two, who meet');
  fDoor.add({ pair: () => corridor.send('together') }, 'pair').name('two together, talking');
}

// The monitor's own knobs: for finding a look for the picture on the main screen by trying. (They hold for
// this visit only: when the look is found, the button copies the settings, to be made the machine's own.)
{
  const set = { brightness: 1, contrast: 1, colour: 1, black: 0, cast: '#ffffff', all: false };
  const tube = machine.eyeScreen.uniforms;
  const turned = () => {
    const cast = new THREE.Color(set.cast);
    machine.setScreenLook({ ...set, cast: [cast.r, cast.g, cast.b] }, set.all);
  };
  const fMonitor = menus.menu('Monitor');
  fMonitor.add(set, 'brightness', 0.2, 3, 0.01).onChange(turned);
  fMonitor.add(set, 'contrast', 0.4, 2.5, 0.01).onChange(turned);
  fMonitor.add(set, 'colour', 0, 2.5, 0.01).name('colour (saturation)').onChange(turned);
  fMonitor.add(set, 'black', -0.1, 0.3, 0.005).name('black level').onChange(turned);
  fMonitor.addColor(set, 'cast').name('cast of the picture').onChange(turned);
  fMonitor.add(set, 'all').name('the small screens too').onChange(turned);
  // (and the tube itself)
  fMonitor.add(tube.uLines, 'value', 80, 700, 1).name('scan lines');
  fMonitor.add(tube.uNoise, 'value', 0, 0.4, 0.005).name('noise');
  fMonitor.add(tube.uStatic, 'value', 0, 1, 0.01).name('interference');
  fMonitor.add(tube.uBleach, 'value', 0, 1, 0.01).name('washed out');
  fMonitor.add(tube.uRoll, 'value', 0, 1, 0.01).name('scan seen rolling');
  fMonitor.add(tube.uCurve, 'value', 0, 0.3, 0.005).name('bulge of the glass');
  fMonitor.add(tube.uTriads, 'value', 120, 900, 1).name('phosphor stripes');
  fMonitor
    .add(
      {
        copy: () => {
          const now = {
            ...set,
            lines: tube.uLines.value as number,
            noise: tube.uNoise.value as number,
            interference: tube.uStatic.value as number,
            washedOut: tube.uBleach.value as number,
            rolling: tube.uRoll.value as number,
            bulge: tube.uCurve.value as number,
            stripes: tube.uTriads.value as number,
          };
          const text = JSON.stringify(now);
          console.log('monitor settings', text);
          void navigator.clipboard?.writeText(text).then(
            () => hud.showNotice('Monitor settings copied.'),
            () => hud.showNotice('Monitor settings are in the browser console.'),
          );
        },
      },
      'copy',
    )
    .name('copy these settings');
}

const mRender = menus.menu('Render');
mRender.add(resolution, 'enabled').name('sharpness set by the machine');
mRender
  .add(resolution, 'ratio', 0.6, MAX_RATIO, 0.01)
  .name('sharpness')
  .listen()
  .onChange((v: number) => resolution.set(v));
mRender.add(print, 'grain', 0, 0.15, 0.001).name('film grain');

window.addEventListener('keydown', (e) => {
  // (the console key works from anywhere except a box someone is writing in)
  const writing = e.target instanceof HTMLElement && !!e.target.closest('input, textarea');
  if (e.code === 'Backquote' && !writing && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    toggleConsole();
  } else if (consoleShown && e.code === 'Space' && !typing(e)) {
    e.preventDefault();
    stimulate(ui.intensity);
  }
});

/**
 * Put away everything that is not the picture (the panels, the transcript, the notices, the console's
 * menus), or bring it back: F4, or H when nobody is writing in a box. It is only out of sight: it all
 * goes on working, and the same keys work as before.
 */
function hideEverythingButThePicture(hide = !document.body.classList.contains('vk-picture-only')): void {
  if (!document.getElementById('vk-picture-only')) {
    const all = document.createElement('style');
    all.id = 'vk-picture-only';
    all.textContent = 'body.vk-picture-only *:not(canvas) { visibility: hidden !important; }';
    document.head.appendChild(all);
  }
  document.body.classList.toggle('vk-picture-only', hide);
}

seatSubject(rollProfile());
// (?debug&bare hides everything but the picture; &passer=x stands somebody still in the corridor, x along it
// from the middle of the door's pane; &nodoor puts the corridor's light out; &view=monitor goes straight to the screen.
// For looking at the door in the tubes' glass, in stills.)
if (DEBUG) {
  const asked = new URLSearchParams(window.location.search);
  if (asked.has('bare')) hideEverythingButThePicture(true);
  if (asked.has('passer')) {
    corridor.send();
    // (&stride=0..1 is how far through a stride they are stood)
    Object.assign(corridor.walkers[0], {
      x: Number(asked.get('passer')) || 0,
      speed: 1e-6,
      pace: 1e-6,
      top: 10,
      step: 2 * (Number(asked.get('stride')) || 0.2),
      // (&stout=1.4 and &coat set how they are built)
      stout: Number(asked.get('stout')) || 1,
      coat: asked.has('coat'),
    });
  }
  // (&hem=0..1 hangs the door's shade that far up its pane: 1 is no shade at all, to see who is behind it)
  if (asked.has('hem')) (eye.uniforms.uDoorShade.value as THREE.Vector2).x = Number(asked.get('hem')) || 0;
  if (asked.has('nodoor')) (eye.uniforms.uDoorGlow.value as THREE.Vector3).set(0, 0, 0);
  // (&puff=seconds hangs a breath of smoke in the room, so old)
  if (asked.has('puff')) breathHeld = Number(asked.get('puff')) || 2.5;
  if (PUFF_KINDS.includes(asked.get('kind') as Puff)) heldKind = asked.get('kind') as Puff;
  if (asked.get('aim') === 'lens') heldAim = 'lens';
  // (&doorglow=k makes the corridor's light k times what it is: to find it in a tube's glass)
  if (asked.has('doorglow'))
    (eye.uniforms.uDoorGlow.value as THREE.Vector3).multiplyScalar(Number(asked.get('doorglow')) || 1);
  // (&view=monitor or &view=scope opens there; &zoom=n sets how far in, for the scope, and &pan=x,y where it
  // is moved to from the iris, in the eye's units: for looking at one part of the eye through it)
  // (once the rest of the game is set up: the desk's own controls have to be there to be told of it)
  const opens = asked.get('view');
  setTimeout(() => {
    if (opens === 'monitor') setView('monitor');
    if (opens === 'scope') {
      setView('scope', Number(asked.get('zoom')) || undefined);
      const moved = asked.get('pan')?.split(',').map(Number);
      if (moved && moved.length === 2 && moved.every(Number.isFinite))
        Object.assign(scopePan, { x: moved[0], y: moved[1] });
    }
    // (&serial=iris:0.42 or lash:0.2 writes a serial number there, and &pink lights it up)
    const mark = asked.get('serial')?.split(':');
    if (mark && (mark[0] === 'iris' || mark[0] === 'lash')) {
      serial = { text: rollSerial(), where: mark[0], at: Number(mark[1]) || 0 };
      eye.setSerial(serial, asked.has('pink'));
    }
  }, 0);
}
// (?debug&eye&look={...}&seed=n draws one eye, cut as given, with nothing over it: for looking at the cut of the lids)
if (EYE_ONLY) {
  const asked = new URLSearchParams(window.location.search);
  const look = asked.get('look');
  if (look) {
    const seed = Number(asked.get('seed') ?? 3.3);
    eye.setLook({ ...DEFAULT_LOOK, ...(JSON.parse(look) as Partial<EyeLook>) }, seed);
    if (asked.has('own')) eye.setSeed(seed);
    // (&lamp=x,y,z stands the machine's lamp there: the way to it, in the eye's picture)
    const lampAt = asked.get('lamp')?.split(',').map(Number);
    if (lampAt && lampAt.length === 3 && lampAt.every(Number.isFinite))
      (eye.uniforms.uLampDir.value as THREE.Vector3).set(lampAt[0], lampAt[1], lampAt[2]).normalize();
    // (&gaze=x,y holds the eye turned that way)
    const held = asked.get('gaze')?.split(',').map(Number);
    if (held && held.length === 2 && held.every(Number.isFinite)) eyeHeld = { x: held[0], y: held[1] };
    // (&serial=iris:0.06 or lash:0.2 writes a serial number there, and &pink lights it up)
    const mark = asked.get('serial')?.split(':');
    if (mark && (mark[0] === 'iris' || mark[0] === 'lash'))
      eye.setSerial({ text: rollSerial(), where: mark[0], at: Number(mark[1]) || 0 }, asked.has('pink'));
    // (&shut=k holds the lids so far shut: 1 closed)
    if (asked.has('shut')) lidsHeld = Number(asked.get('shut')) || 1;
    // (&smoke=seconds holds a breath of smoke before the eye, so old; &kind= says which way it was let out)
    if (asked.has('smoke')) smokeHeld = Number(asked.get('smoke')) || 0.6;
    const bare = document.createElement('style');
    bare.textContent = 'body *:not(canvas) { visibility: hidden !important; }';
    document.head.appendChild(bare);
  }
}

// ---------- interview ----------
let career = loadCareer();
const voice = new Voice();
/**
 * What goes on round the interview that the subject would notice too: kept as it happens, and sent with each
 * question to whoever plays them (game/outside.ts).
 */
const witness = new Witness(() => performance.now() / 1000);
/** How much of the police's red and blue has to be in the room before anybody would call it noticed. */
const POLICE_NOTICED = 0.08;
const ambience = new Ambience();
// (the score: optional, and off until asked for)
const music = new Music();
const hud = new Hud({
  // (with no connection the panel's controls are shut; this is for anything that gets past them)
  askPreset: (id) => void (connection.online && interview.askPreset(id)),
  askFree: (text, spoken) => void (connection.online && interview.ask(text, undefined, spoken)),
  // (to say nothing, to order them to sit, to give it up and let them go: none of them a question)
  act: (act) => void (connection.online && interview.do(act)),
  // (the last examiner was shot: another takes the desk, with nothing on file)
  startOver: () => {
    // (unless it was only a scenario being played: nobody's file ends with one of those)
    if (!rehearsing) {
      career = emptyCareer();
      saveCareer(career);
      hud.setCareer(career);
    }
    document.body.classList.remove('shot');
    hud.showStart(career);
  },
  activateAudio: () => {
    voice.activate();
    ambience.start();
    music.start();
  },
  toggleFullscreen,
  newSubject: (difficulty) => startRound(difficulty),
  verdict: (call) => void interview.callVerdict(call),
  // a close-up is fitted to the part of the window the panels leave clear
  layoutChanged: () => resize(),
});
const interview: Interview = new Interview(
  {
    seat: (profile, character, smoker) => seatSubject(profile, character, smoker),
    perform,
    onAnswerStart: () => {
      ambience.breath('in');
      traceLog.mark({ t: sim.time, kind: 'answer' });
    },
    stimulate,
    // (how wound up and how angry they say they are: the body comes to it over the next few seconds;
    // and how much they are at the cigarette, which is theirs to say and is done as they say)
    onState: (state) => {
      saidMood = { nerves: state.nerves, anger: state.anger };
      traceLog.mark({
        t: sim.time,
        kind: 'felt',
        text: `${state.feeling} · hit ${state.hit.toFixed(1)}${state.lying ? ' · lying' : ''}${state.intent && state.intent !== 'stay' ? ` · ${state.intent}` : ''}`,
      });
      sim.setMood(state);
      if (state.urge !== undefined) cigarette.setUrge(state.urge);
      ui.says = formatState(state);
    },
    smoke: smokes,
    // (their voice goes by what the body has come to, as far as this body shows such things: voice/strain.ts)
    voiced: (spec) => {
      const under = voiceUnder(spec, sim.moodNow, sim.model.strain, interview.stateNow);
      // (A last warning is not shouted. Whoever gives one goes flat and quiet, and a little slow: and
      // that is how it is known for what it is.)
      if (interview.stance !== 'reaching') return under;
      return { ...under, rate: under.rate * 0.9, scylla: { ...under.scylla, intensity: -1.4 } };
    },
    // (and what has gone past the windows while they sat there, which they saw as well as the examiner did)
    noticed: () => witness.report(),
    // (and what of it they might pass a remark on unasked, in a quiet moment)
    overheard: () => witness.offer(),
    onRound: (round) => hud.setRound(round),
    onQuestion: (text) => {
      lastQuestion = text;
      traceLog.mark({ t: sim.time, kind: 'asked', text });
      hud.showQuestion(text);
    },
    onAnswer: (text, done) => {
      if (done) traceLog.mark({ t: sim.time, kind: 'answered', text });
      hud.showAnswer(text, done);
    },
    onBusy: (busy) => hud.setBusy(busy),
    onNotice: (message) => hud.showNotice(message),
    onStance: stanceChanged,
    onShot: (end) => {
      telemetry.event('shot', { asked: end.asked, difficulty: end.difficulty });
      // (a moment of nothing, before anybody is told anything)
      setTimeout(() => hud.showShot(end, career), 2600);
    },
    onWalkout: () => {
      subjectGone = true;
      // (the arm has lost them: it comes back down to where it is kept)
      posture.stand = posture.away = 0;
      readouts.lock = false;
      Object.assign(stilled, sim.bio, { heartPhase: 0 });
      machine.setSignal(false);
      cigarette.light(false);
      ambience.leave();
      if (view === 'scope') setView('room');
      telemetry.event('walkout', { asked: asked.length });
    },
    onVerdict: (verdict) => {
      // (a scenario played from the console is on nobody's file)
      if (!rehearsing) {
        career = applyResult(career, verdict.score);
        saveCareer(career);
        hud.setCareer(career);
      }
      ambience.verdictCue(verdict.score.correct);
      const review = reviewInterview(
        asked,
        sim.expression.log,
        verdict.truth.nature,
        verdict.truth.temperament,
        verdict.walkedOut ? verdict.manner : undefined,
      );
      hud.showResult(verdict, summarize(sim.records), career, review);
      telemetry.event('verdict', { correct: verdict.score.correct, asked: verdict.asked });
    },
  },
  voice,
);
voice.onStatus = (status) => hud.setVoiceTrouble(voice.fallback ? status : '');
// The game's settings. They are kept from one visit to the next, and what they come with suits nearly
// everybody, so they are here in the console and not in the examiner's way. (Each is read back from what
// it sets, so the menu is right when the game has changed one for itself.)
{
  let tubes = loadTubeStyle();
  const settings = {
    get voice(): VoiceMode {
      return voice.mode;
    },
    set voice(mode: VoiceMode) {
      voice.activate();
      voice.setMode(mode, true);
    },
    get speaking(): string {
      return voice.status || 'not begun';
    },
    get sound(): boolean {
      return ambience.enabled;
    },
    set sound(on: boolean) {
      ambience.start();
      ambience.setEnabled(on);
    },
    get music(): MusicLevel {
      return music.level;
    },
    set music(level: MusicLevel) {
      music.setLevel(level);
      telemetry.event('music', { level });
    },
    get picture(): Graphics {
      return graphics;
    },
    set picture(level: Graphics) {
      // (chosen by hand: whatever the picture's check of itself had left out is put back, to be tried again)
      pictureCheck.reset();
      applyGraphics(level);
      saveGraphics(level);
      telemetry.event('graphics', { level });
    },
    get screens(): TubeStyle {
      return tubes;
    },
    set screens(style: TubeStyle) {
      tubes = style;
      machine.setTubeStyle(style);
      saveTubeStyle(style);
      telemetry.event('tube', { style });
    },
    get frames(): FrameCap {
      return pacer.cap;
    },
    set frames(cap: FrameCap) {
      pacer.cap = cap;
      saveFrameCap(cap);
      telemetry.event('frames', { cap });
    },
  };
  mOptions.add(settings, 'voice', { on: 'neural', off: 'off' }).name('voices').listen();
  mOptions.add(settings, 'speaking').name('now').disable().listen();
  mOptions.add(settings, 'sound').name('sound of the room').listen();
  mOptions.add(settings, 'music', ['off', 'soft', 'on']).name('music').listen();
  mOptions.add(settings, 'picture', ['film', 'plain']).name('picture').listen();
  mOptions.add(settings, 'screens', { CRT: 'crt', sharp: 'sharp' }).name('screens').listen();
  mOptions.add(settings, 'frames', { 30: 30, 60: 60, all: 0 }).name('pictures a second').listen();
}
// Questions go to the subject over the internet: with no connection there are none to put.
const connection = new Connection((online) => {
  hud.setOnline(online);
  telemetry.event('connection', { online });
});
hud.setView(view);
clearArea = () => hud.clearArea;
resize();

/** zoom: how far in the view starts (for one reached by zooming out of the view beyond it). */
function setView(to: View, zoom = STARTS[to] ?? 1): boolean {
  // the scope looks at whoever is in the chair
  if (to === 'scope' && subjectGone) {
    hud.showNotice('Nobody is at the lens.');
    hud.setView(view);
    return false;
  }
  view = to;
  // (the machine's screen and the scope are looked at from where the machine has them)
  if (to !== 'room') editorCam.release();
  zoomThrough.reset();
  if (to === 'scope') zoomSoft = 0.6; // (and it has to find it when the scope is first put to the eye)
  scopeZoom = to === 'scope' ? zoom : 1;
  scopePan.x = scopePan.y = 0;
  monitorZoom = to === 'monitor' ? zoom : 1;
  monitorPan.x = monitorPan.y = 0;
  hud.setView(to);
  resize(); // the eye is drawn sharper for a close-up
  telemetry.event('view', { view: to });
  return true;
}
/** The whole window, or back out of it, where the browser allows. */
function toggleFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen();
  else
    void document.documentElement
      .requestFullscreen?.()
      .catch(() => hud.showNotice('This browser would not go full screen.'));
}
document.addEventListener('fullscreenchange', () => hud.setFullscreen(!!document.fullscreenElement));
/** Where the choice to show the scope's reticle, or not, is kept between visits. */
const RETICLE_KEPT = 'vk-reticle';
try {
  eye.reticle = localStorage.getItem(RETICLE_KEPT) !== 'off';
} catch {
  // (as above)
}
window.addEventListener('keydown', (e) => {
  // (the plain keys are for the game only when nobody is writing in a box, and not with a modifier held)
  const writing = e.target instanceof HTMLElement && !!e.target.closest('input, textarea, select');
  const plain = !writing && !e.ctrlKey && !e.metaKey && !e.altKey;
  if (e.key === 'F2' || e.key === 'F3') {
    e.preventDefault();
    const wanted: View = e.key === 'F2' ? 'scope' : 'monitor';
    setView(view === wanted ? 'room' : wanted);
  } else if (e.key === 'F4' || (plain && e.key.toLowerCase() === 'h')) {
    // (everything that is not the picture is put away, and brought back by the same key)
    e.preventDefault();
    hideEverythingButThePicture();
  } else if (plain && consoleShown && e.key.toLowerCase() === 't') {
    // (the developer's trace: only with the console up, since it says what the subject is)
    e.preventDefault();
    showTrace(!traceView.shown);
  } else if (plain && (e.key === '1' || e.key === '2' || e.key === '3')) {
    e.preventDefault();
    setView(VIEWS[Number(e.key) - 1]);
  } else if (plain && e.key.toLowerCase() === 'f') {
    e.preventDefault();
    toggleFullscreen();
  } else if (plain && e.key.toLowerCase() === 'r' && view === 'scope') {
    // (the scope's reticle, on and off: it is the machine's, and some would sooner have the bare eye)
    e.preventDefault();
    eye.reticle = !eye.reticle;
    try {
      localStorage.setItem(RETICLE_KEPT, eye.reticle ? 'on' : 'off');
    } catch {
      // (nowhere to keep it: it lasts as long as the page does)
    }
  } else if (e.key === 'Escape' && view !== 'room' && !hud.modalOpen) setView('room');
});
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    // (with the console up, in the room, the wheel is the camera's: nearer what it looks at, or further off)
    if (cameraIsFree()) {
      takeCamera();
      editorCam.dolly(e.deltaY);
      return;
    }
    const by = Math.exp(-e.deltaY * 0.0012);
    // within the view as far as it goes; pushed against its stop, through to the next (viewZoom.ts)
    const was = view === 'scope' ? scopeZoom : view === 'monitor' ? monitorZoom : 1;
    // (with the limits off the scope zooms as far as it is turned, either way, and stays the scope)
    const free = zoomLimits.off && view === 'scope';
    const turned = zoomThrough.turn(
      view,
      was,
      free ? FREE_ZOOM.most : CLOSEST[view],
      by,
      performance.now(),
      CLOSEST,
      STARTS,
      free ? FREE_ZOOM.least : 1,
    );
    if (free) turned.to = undefined;
    if (turned.to) {
      setView(turned.to, turned.zoom);
      return;
    }
    if (view === 'scope') {
      scopeZoom = turned.zoom;
      // the lens has been moved: the picture goes soft, and the focus has to find the eye again
      zoomSoft = THREE.MathUtils.clamp(zoomSoft + ZOOM_SOFTENS * Math.log(scopeZoom / was), -0.9, 0.9);
    } else if (view === 'monitor') monitorZoom = turned.zoom;
    boundMonitorPan();
  },
  { passive: false },
);
/** How far the monitor view can be moved off centre at this zoom, and how many screen pixels a unit of the room is there. */
function monitorRoom(): { x: number; left: number; y: number; down: number; pixelsPerUnit: number } {
  const vHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const half = (closeCamera.z - SCREEN.z) * vHalf; // half the height seen at the screen, with no zoom
  return {
    x: half * camera.aspect * (1 - 1 / monitorZoom),
    // (to the left there are the two small screens: zoomed in, the picture can be taken over as far as the machine's left edge)
    left: Math.max(half * camera.aspect * (1 - 1 / monitorZoom), MACHINE_LEFT - (half * camera.aspect) / monitorZoom),
    y: half * (1 - 1 / monitorZoom),
    // (and down, no further than keeps the camera itself well clear of the table and what lies on it)
    down: monitorDown(closeCamera.y, half, monitorZoom),
    pixelsPerUnit: (window.innerHeight * monitorZoom) / (2 * half),
  };
}
function boundMonitorPan(): void {
  const room = monitorRoom();
  monitorPan.x = THREE.MathUtils.clamp(monitorPan.x, -room.left, room.x);
  monitorPan.y = THREE.MathUtils.clamp(monitorPan.y, -room.down, room.y);
}
// Dragging moves the picture with the pointer.
let dragging: { x: number; y: number } | undefined;
/** With the console up, in the room: the camera being turned (the left button) or moved (the right). */
let cameraDrag: { x: number; y: number; moves: boolean } | undefined;
/** Whether the camera is the console's to move just now: the console is up, and it is the room that is being looked at. */
const cameraIsFree = () => consoleShown && view === 'room' && !EYE_ONLY;
/** Take the camera off the examiner's seat, from exactly where it is and looking where it looks. */
function takeCamera(): void {
  if (!editorCam.on) editorCam.take(camera.position, aim);
}
canvas.addEventListener('contextmenu', (e) => {
  if (cameraIsFree()) e.preventDefault();
});
canvas.addEventListener('dblclick', () => {
  if (cameraIsFree()) editorCam.release();
});
canvas.addEventListener('pointerdown', (e) => {
  if (cameraIsFree() && (e.button === 0 || e.button === 2)) {
    takeCamera();
    cameraDrag = { x: e.clientX, y: e.clientY, moves: e.button === 2 };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // (a pointer that cannot be held: the drag goes on for as long as it stays over the picture)
    }
    canvas.style.cursor = cameraDrag.moves ? 'move' : 'grabbing';
    return;
  }
  if (view === 'room' || e.button !== 0) return;
  dragging = { x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
  canvas.style.cursor = 'grabbing';
});
canvas.addEventListener('pointermove', (e) => {
  if (cameraDrag) {
    const dx = e.clientX - cameraDrag.x,
      dy = e.clientY - cameraDrag.y;
    cameraDrag.x = e.clientX;
    cameraDrag.y = e.clientY;
    if (cameraDrag.moves) editorCam.pan(dx, dy, window.innerHeight, camera.fov);
    else editorCam.turn(dx, dy);
    return;
  }
  if (!dragging) return;
  const dx = e.clientX - dragging.x,
    dy = e.clientY - dragging.y;
  dragging.x = e.clientX;
  dragging.y = e.clientY;
  if (view === 'scope') {
    const pixelsPerUnit = (window.innerHeight * scopeZoom) / (2 * scopeWide(camera.aspect));
    scopePan.x -= dx / pixelsPerUnit;
    scopePan.y += dy / pixelsPerUnit;
  } else if (view === 'monitor') {
    const { pixelsPerUnit } = monitorRoom();
    monitorPan.x -= dx / pixelsPerUnit;
    monitorPan.y += dy / pixelsPerUnit;
    boundMonitorPan();
  }
});
const endDrag = (e: PointerEvent) => {
  if (cameraDrag) {
    cameraDrag = undefined;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    canvas.style.cursor = '';
    return;
  }
  if (!dragging) return;
  dragging = undefined;
  if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  canvas.style.cursor = '';
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
// If this machine cannot build one of the game's shaders, say so plainly rather than show nothing and no reason.
// (There was a cheaper eye to fall back to once. It is gone: the one eye is the game.)
let shaderFailureSaid = false;
renderer.debug.onShaderError = (gl, _program, _vertex, fragment) => {
  console.error('Shader failed to compile:', gl.getShaderInfoLog(fragment));
  telemetry.event('shader-error', {});
  if (shaderFailureSaid) return;
  shaderFailureSaid = true;
  hud.showNotice('Part of the picture is not supported by this graphics hardware, and may be missing.');
};
lights.onFlyby = (duration, from) => ambience.flyby(duration, from);
traffic.onPass = (seconds, from) => ambience.speeder(seconds, from);
// the hauler is heard as a flyer is, only for far longer
traffic.onHauler = (seconds, from) => {
  ambience.flyby(seconds * 0.8, from);
  witness.saw('hauler', seconds);
};
traffic.onBarge = (seconds, from, showing, untilNext) => {
  ambience.barge(seconds, from, showing, untilNext, ADVERT_SECONDS);
  // (what its screen runs while it is in sight: the one showing, and each that follows it)
  const shown = [showing];
  for (let at = untilNext, i = showing + 1; at < seconds && shown.length < ADVERTS.length; at += ADVERT_SECONDS, i++)
    shown.push(i % ADVERTS.length);
  witness.saw('barge', seconds, shown);
};
ambience.onBlimp = (which, seconds) => witness.saw('blimp', seconds, [which]);
// ---------- how things stand across the table (game/escalation.ts) ----------
// (what the picture is put out with when the examiner is shot: see ui.css)
document.body.append(Object.assign(document.createElement('div'), { id: 'blackout' }));
/** Where somebody on their feet rests their eyes: on the examiner, who is round to their left and below them. */
const AT_EXAMINER = (() => {
  const g = gazeToward(EXAMINER);
  return { x: g.x, y: g.y + 0.1 };
})();
/**
 * How things stand has changed. The subject is never in the picture, so none of it is seen directly: it
 * is heard (a chair, a weapon), it is said, and the machine shows it. The arm goes up after an eye that
 * has left its place; the eye, once up, is on the examiner and not on the lens; and while it is, the
 * machine has no reading (standAbout). Resolves when it has been done far enough for them to speak.
 */
function stanceChanged(to: Stance, was: Stance, signal: AbortSignal): Promise<void> | void {
  telemetry.event('stance', { to, was });
  traceLog.mark({ t: sim.time, kind: 'note', text: `stance: ${to}` });
  if (to === 'gone') {
    // They go: up out of the chair if they were in it, and away toward the door. The arm goes after them
    // as far as it can, loses them, and only then does the screen go to snow (onWalkout).
    posture.stand = 1;
    posture.away = 1;
    if (was !== 'standing' && was !== 'drawn') ambience.scrape();
    sim.regard(AT_EXAMINER.x, AT_EXAMINER.y);
    return wait((postureNow.stand < 0.5 ? POSTURE_TAKES.stand * 1000 : 0) + POSTURE_TAKES.away * 1000, signal);
  }
  // (one who brings it out while on their feet stays on them; one who does it from the chair stays in it)
  posture.stand = to === 'standing' || ((to === 'drawn' || to === 'fired') && posture.stand === 1) ? 1 : 0;
  posture.away = 0;
  if (posture.stand === 1) sim.regard(AT_EXAMINER.x, AT_EXAMINER.y);
  else sim.regard();
  switch (to) {
    case 'standing':
      ambience.scrape();
      ambience.whirr('run');
      sim.stare(2.5);
      return wait(POSTURE_TAKES.stand * 1000 + 250, signal);
    case 'reaching':
      // (the last warning: they go very still, and the chair takes their weight as they shift)
      ambience.creak();
      sim.stare(5);
      return;
    case 'drawn':
      ambience.cock();
      sim.stare(4);
      return wait(900, signal);
    case 'seated':
      if (was !== 'standing') return;
      ambience.creak();
      ambience.whirr('run');
      return wait(POSTURE_TAKES.stand * 1000, signal);
    case 'fired':
      // nothing is shown of it: the picture goes, and it is heard
      document.body.classList.add('shot');
      ambience.shot();
      return;
  }
}
/** The eye of somebody on their way to the door: where it is when the lens last has it. */
const TOWARD_THE_DOOR = new THREE.Vector3(-3, 6.5, 9);
const eyeNow = new THREE.Vector3();
/** Bring the arm, and the scope's view of the eye, up to where the subject has got to. */
function standAbout(dt: number): void {
  const before = postureNow.stand + postureNow.away;
  const toward = (now: number, to: number, takes: number) =>
    now < to ? Math.min(to, now + dt / takes) : Math.max(to, now - dt / takes);
  postureNow.stand = toward(postureNow.stand, posture.stand, POSTURE_TAKES.stand);
  // (they are on their feet before they are on their way)
  postureNow.away = toward(postureNow.away, postureNow.stand > 0.6 ? posture.away : 0, POSTURE_TAKES.away);
  const moved = before !== postureNow.stand + postureNow.away;
  if (moved) furniture.pose(postureNow.stand);
  const up = postureNow.stand * postureNow.stand * (3 - 2 * postureNow.stand);
  const armWas = armAt;
  armAt += (up - armAt) * (1 - Math.exp(-dt / ARM_LAGS));
  if (Math.abs(up - armAt) < 1e-4) armAt = up;
  if (moved || armAt !== armWas) {
    const off = postureNow.away * postureNow.away * (3 - 2 * postureNow.away);
    eyeNow.copy(furniture.eye).lerp(TOWARD_THE_DOOR, 0.45 * off);
    machine.follow(armAt, eyeNow, lensNow);
    followed = viewOf(eyeNow, lensNow);
    eye.setFollowing(followed.up, followed.round);
  }
  // Up, the eye is on the examiner and the lens no longer goes after its iris; and the machine, which
  // reads an eye that is looking into it, has nothing to read.
  eye.onLens = 1 - up;
  eyeAtLens = up < 0.25 && !subjectGone;
}
/**
 * Whether the machine has the pupil to read. It has not while the eye is out of the lens's picture, nor
 * while smoke stands between the two: asked what the smoke hides of the pupil just now, as the lens sees it.
 * Without it the instruments have no reading (the strip goes flat, the display says LOST), and in the scope
 * the caliper goes hunting over the picture for something to close on.
 */
function holdThePupil(dt: number): void {
  const pupil = eye.pupilSeen();
  pupilLock.update(dt, eyeSmoke.hides(pupil.at, pupil.radius, pupil.frame), eyeAtLens);
  Object.assign(eye.tracking, pupilLock.taken, { locked: pupilLock.locked });
  const locked = eyeAtLens && pupilLock.locked;
  if (locked !== readouts.lock) {
    readouts.lock = locked;
    if (!subjectGone) machine.setSignal(true);
  }
}
/** Put whoever is in the chair back in it, as they were brought in: at once, with nothing to be seen of the change. */
function sitAgain(): void {
  posture.stand = posture.away = 0;
  postureNow.stand = postureNow.away = 0;
  armAt = 0;
  furniture.pose(0);
  machine.follow(0, furniture.eye, lensNow);
  followed = { up: 0, round: 0, near: 1 };
  eye.setFollowing(0, 0);
  eye.onLens = 1;
  eyeAtLens = true;
  pupilLock.reset();
  eye.tracking.locked = true;
  readouts.lock = true;
  sim.regard();
  document.body.classList.remove('shot');
}
/** Act out a stage cue from the subject's answer. Resolves when speech may go on. */
async function perform(cue: Cue, signal: AbortSignal): Promise<void> {
  switch (cue) {
    case 'pause':
      return wait(750, signal);
    case 'swallow':
      return wait(550, signal);
    case 'breath':
      ambience.breath('in');
      return wait(800, signal);
    case 'sigh':
      ambience.breath('out');
      // (a sigh goes across the table, from the examiner's right, and the smoke of the cigarette in the ashtray leans away from it)
      ashtray.blow();
      return wait(1100, signal);
    case 'look away':
      sim.glance('away', 1.3);
      return wait(450, signal);
    case 'look down':
      sim.glance('down', 1.3);
      return wait(450, signal);
    case 'stare':
      sim.stare(3.5);
      return wait(300, signal);
    case 'silence':
      // says nothing, and lets it sit
      sim.stare(3.2);
      return wait(2600, signal);
    case 'lean in':
      sim.lean(0.07, -0.01, 3.5);
      return wait(500, signal);
    case 'lean back':
      sim.lean(-0.06, 0.015, 3.5);
      ambience.creak();
      return wait(500, signal);
    case 'stand':
      // half out of the chair, and then, with nowhere to go, back into it
      sim.lean(-0.1, 0.12, 2.4);
      sim.glance('away', 1.6);
      ambience.creak();
      return wait(2200, signal);
    case 'drag':
      // the pull (in the way they are smoking just now), a held moment, then the words come out with the smoke
      return smokes(cigarette.way, signal);
  }
}
/**
 * What one who has cigarettes does with one, as whoever plays them says (sim/state.ts): a pull of one kind
 * or another, the smoke sent at the lens, one put out, one lit. Resolves when they are ready to speak.
 */
async function smokes(what: Smoke, signal: AbortSignal): Promise<void> {
  if (what === 'no') return;
  if (what === 'stub') {
    if (!cigarette.lit) return;
    cigarette.stub();
    return wait(900, signal);
  }
  if (what === 'light') {
    // (one who has one going already has no need to)
    if (cigarette.lit) return;
    return wait(cigarette.strike() * 1000 + 350, signal);
  }
  let takes: number;
  if (what === 'lens') {
    // (meant for the machine: an ordinary pull, and the smoke sent where it will be noticed)
    forcedAim = 'lens';
    takes = cigarette.lit ? DRAG_SECONDS : cigarette.strike();
    cigarette.drag(undefined, DRAG_SECONDS);
  } else takes = cigarette.pull(what);
  ambience.breath('drag');
  return wait(takes * 1000 + 350, signal);
}
// (one lit across the table is heard, and one ground out: one that burns down goes out without a sound)
cigarette.onLight = () => ambience.strike();
cigarette.onOut = (putOut) => {
  if (putOut) ambience.stub();
};
// (a smoker takes a pull now and then without being asked anything: it is heard, as any other is)
cigarette.onDrag = () => ambience.breath('drag');
cigarette.onExhale = (kind) => {
  ambience.breath('out');
  // Most people send it aside, clear of the lens that is a hand's breadth from their face. The arrogant
  // do not trouble to; and anybody who has been pressed until they are on edge, or who came in spoiling
  // for it and has begun to fidget, blows it straight at the thing.
  const aim: Aim = forcedAim ?? (blowsAtLens() ? 'lens' : 'aside');
  forcedAim = undefined;
  // (the breath is worked out as a fluid whether or not the room draws it: the lens sees it across the eye)
  breath.exhale(kind, aim);
  eyeSmoke.breathed(aim);
  // (and their breath, crossing the table, catches the smoke of the one in the ashtray)
  ashtray.blow();
  // smoke in the eye: a blink or two as it goes past (sent aside, or let down through the nose, it does not come near)
  if (aim === 'lens' && kind !== 'nose') {
    setTimeout(() => sim.blinkNow(), 350);
    setTimeout(() => sim.blinkNow(), 1200);
  }
};
/** Whether whoever is in the chair is, just now, one to blow their smoke at the machine's lens. */
function blowsAtLens(): boolean {
  if (cigarette.atLens) return true;
  const composure = interview.composure;
  return composure === 'on edge' || (composure === 'restless' && interview.mannerNow === 'combative');
}
/** For building: where the next breath is to be sent, whoever is in the chair. */
let forcedAim: Aim | undefined;
/** Have whoever is in the chair take a pull now and let it out, in their own way or the way given: for looking at it. */
function forcePuff(kind?: Puff, aim?: Aim): void {
  forcedAim = aim;
  if (!cigarette.lit) cigarette.light(true, cigarette.manner, cigarette.nose);
  cigarette.drag(kind);
  ambience.breath('drag');
}

/**
 * From the developer console: the next subject. A whole new case, exactly as if
 * the examiner had called for one (a new person in the chair, their file, their
 * questions, a clean transcript and clean instruments), except that what the
 * console has fixed about the subject is kept. forced: a subject laid down in
 * full (one of the scripted ones); otherwise the console's own nature and
 * temperament settings apply.
 */
function newCase(forced?: SubjectProfile, smokes?: boolean, limit?: Limit, who?: string): void {
  // (whatever scenario was being played is over: this is somebody else)
  scenarioNow++;
  rehearsing = false;
  // (whoever is brought in now saw nothing of what went past before)
  witness.clear();
  const given: Partial<SubjectProfile> = forced ?? {
    ...(ui.nature === 'random' ? {} : { nature: ui.nature }),
    ...(ui.temperament === 'auto' ? {} : { temperament: ui.temperament }),
  };
  // (before the cast has arrived there is nobody to bring in: the chair gets an unnamed subject)
  // (and how far they will go if they are pressed too far, where the console or a written conversation has fixed that)
  const goes = limit ?? (LIMITS.includes(ui.limit as Limit) ? (ui.limit as Limit) : undefined);
  if (!interview.newRound(ui.difficulty, given, smokes, goes, who))
    seatSubject(forced ?? rollProfile(), undefined, smokes);
  telemetry.event('round', { difficulty: ui.difficulty, console: true });
}

/**
 * Save the interview that is going on, or has just been closed, as a file: the questions and the replies
 * as they came. Put in src/sim/recordings it is one of the recordings, to be played again and tested.
 */
function saveInterview(): void {
  const taken = interview.takenDown();
  if (!taken) return hud.showNotice('Nothing has been asked yet: there is no interview to save.');
  const { file, ...recording } = taken;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([`${JSON.stringify(recording, null, 2)}\n`], { type: 'application/json' }));
  link.download = file;
  link.click();
  URL.revokeObjectURL(link.href);
  hud.showNotice(`Saved as ${file}. Put it in src/sim/recordings to keep it.`);
}

/**
 * Play a scenario (game/scenarios.ts): a subject of the kind it was written for is brought in, and it is
 * played to them as any written conversation is, with a note in the transcript at each step of what there
 * is to see, looked at from where that is best seen. At the end it says whether it came out as written.
 * Nothing if it was cut short (another subject brought in, or another scenario begun).
 */
async function runScenario(scenario: Scenario): Promise<ScenarioResult | undefined> {
  interview.stopPlaying();
  newCase({ ...scenario.subject }, false, scenario.limit, scenario.who);
  const mine = scenarioNow;
  rehearsing = true;
  ui.scenario = scenario.name;
  ui.scenarioSays = 'playing';
  hud.showNotice(`Scenario: ${scenario.name}. ${scenario.shows}`);
  // (it is watched from wherever the examiner is looking: nothing here moves the camera or changes the view)
  const result = await playScenario(interview, scenario, (step, index) => {
    ui.scenarioSays = `playing: step ${index + 1} of ${scenario.steps.length}`;
    if (step.watch) hud.showNotice(`Watch (step ${index + 1} of ${scenario.steps.length}): ${step.watch}`);
  });
  if (mine !== scenarioNow) return undefined;
  ui.scenario = 'none';
  ui.scenarioSays = result.ok ? 'came out as written' : `NOT as written: ${result.problems.join('; ')}`;
  hud.showNotice(
    result.ok
      ? `Scenario over: it came out as written (${result.ended}).`
      : `Scenario over: it did NOT come out as written. ${result.problems.join('; ')}.`,
  );
  console.info('[vk] scenario', result);
  telemetry.event('scenario', { name: scenario.name, ok: result.ok, ended: result.ended });
  menus.refresh();
  return result;
}
/** Play every scenario, one after another, leaving what each came to on the screen for a moment; and say how many came out as written. */
async function runScenarios(): Promise<ScenarioResult[]> {
  const mine = ++scenariosNow;
  const results: ScenarioResult[] = [];
  for (const scenario of SCENARIOS) {
    const result = await runScenario(scenario);
    if (!result || mine !== scenariosNow) return results;
    results.push(result);
    // (a shot is a while in being told of: the picture goes first, and the file comes up after)
    await wait(scenario.ends === 'shot' ? 8000 : 5000);
    if (mine !== scenariosNow) return results;
  }
  const wrong = results.filter((r) => !r.ok);
  ui.scenarioSays = wrong.length
    ? `${results.length - wrong.length} of ${results.length} as written. Not: ${wrong.map((r) => r.name).join('; ')}`
    : `all ${results.length} came out as written`;
  hud.showNotice(`Scenarios: ${ui.scenarioSays}.`);
  console.info('[vk] scenarios', results);
  return results;
}
/** Stop whatever scenario is being played: what is being said is finished, and nothing more is done. */
function stopScenarios(): void {
  scenariosNow++;
  scenarioNow++;
  interview.stopPlaying();
  ui.scenario = 'none';
  if (ui.scenarioSays.startsWith('playing')) ui.scenarioSays = 'stopped';
  menus.refresh();
}

function startRound(difficulty: number): void {
  // (whatever scenario was being played is over, and this one counts)
  scenarioNow++;
  rehearsing = false;
  ui.difficulty = difficulty;
  interview.newRound(difficulty);
  telemetry.event('round', { difficulty });
}
// In a quiet moment the subject may speak without being asked; and one with somewhere to be watches the
// clock (Interview.tick). Not while the examiner is at the microphone, and not with nobody to ask anything of.
setInterval(() => {
  if (connection.online && !document.hidden) interview.tick(hud.micLive);
}, 1000);
hud.setCareer(career);
interview
  .init()
  .then(() => hud.showStart(career))
  .catch((err: unknown) => hud.showNotice(`Could not load subjects: ${err instanceof Error ? err.message : err}`));

// ---------- telemetry: a record that outlives a crash ----------
/** For the log: the least of the picture seen lit, the most seen black, and its lowest middle level (-1 each when it was not looked at). */
function pictureSeen(): { lit: number; black: number; median: number } {
  const worst = pictureCheck.takeWorst();
  return worst
    ? { lit: Number(worst.lit.toFixed(2)), black: Number(worst.black.toFixed(2)), median: worst.median }
    : { lit: -1, black: -1, median: -1 };
}
const telemetry = new Telemetry(() => ({
  ratio: Number(resolution.ratio.toFixed(2)),
  canvas: `${canvas.width}x${canvas.height}`,
  picture: graphics,
  frames: pacer.cap,
  // how much of what the graphics card is allowed it is using (1: all of it; -1: it will not say)
  card: resolution.load === undefined ? -1 : Number(resolution.load.toFixed(2)),
  view,
  // the picture's own check of itself: the worst seen since the last report, and what it is being drawn without
  ...pictureSeen(),
  without: pictureCheck.leftOut.join(' '),
  textures: renderer.info.memory.textures,
  geometries: renderer.info.memory.geometries,
  programs: renderer.info.programs?.length ?? 0,
  voice: voice.mode,
  voiceFallback: voice.fallback,
  sound: ambience.enabled,
  busy: interview.isBusy,
  flyer: lights.state.sweep > 0,
  stalls: resolution.stalls,
}));
// When the computer overheats it slows its own processor to a crawl, and the
// voice with it. The game then eases off (thirty pictures a second at most, and
// a softer picture) until the machine has cooled, and says what it is doing.
const thermal = new ThermalGuard();
/** What a machine that is overheating is held to, in pictures a second, until it has cooled. */
const HOT_FRAMES = 30;
const maxRatio = () => (thermal.hot || telemetry.onBattery ? BATTERY_RATIO : MAX_RATIO);
telemetry.onPowerChange = () => resolution.setMax(maxRatio());
telemetry.onClock = (speed) => {
  const change = thermal.report(speed);
  if (!change) return;
  resolution.setMax(maxRatio());
  telemetry.event('thermal', { state: change, clock: speed });
  hud.showNotice(
    change === 'hot'
      ? 'This computer is overheating and has slowed its processor to protect itself. The picture is drawn less often, and less sharply, until it cools; the voice will lag until then.'
      : 'The computer has cooled. Back to full rate.',
  );
};
telemetry.start({
  gpu: GPU,
  window: `${window.innerWidth}x${window.innerHeight}`,
  maxRatio: MAX_RATIO,
});
// If the graphics driver resets, the browser takes the canvas away. Say so, and record it.
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  telemetry.event('webgl-context-lost', {});
  hud.showNotice('The graphics driver reset. Reload the page to restore the picture.');
});
canvas.addEventListener('webglcontextrestored', () => telemetry.event('webgl-context-restored', {}));

// ---------- loop ----------
const clock = new THREE.Clock();
let exposure = 1;
let focus = 1;
/** How much depth of focus error a given change in the head's distance makes in the scope. */
const FOCUS_REACH = 6;
/** How briskly the focus closes on the eye after the zoom is changed: this gives about a second. */
const FOCUS_SEEKS = 5.5;
let frameIndex = 0;
const roomCamera = new THREE.Vector3();
/** Where the subject looks when they look the other way from the window. */
const ACROSS_THE_ROOM = gazeAcross();
// what the instruments are left reading once the chair is empty
const stilled = { ...sim.bio };
const aim = new THREE.Vector3();
/** When the scope's last picture was begun (ms), if the picture before this one was the scope's. */
let scopeDrawnAt = -1;
function frame(): void {
  const frameStarted = performance.now();
  // (Every refresh of the screen is counted here, drawn or not. How sharp the picture is drawn goes by
  // whether a picture is ready in time for the next refresh: counted only at the ones drawn, a picture that
  // took nearly two refreshes to draw would pass for one on time, the sharpness would climb to fill the
  // time the cap had freed, and the card would be as busy as before.)
  // (Not at the scope, which is drawn at its own sharpness and is no guide to what the room costs.)
  if (view !== 'scope') resolution.frame();
  // Not every refresh of the screen is drawn (scene/frameRate.ts): thirty a second, unless more are asked
  // for; and no more than that, whatever is asked for, while the machine is overheating.
  const atMost = thermal.hot ? HOT_FRAMES : undefined;
  if (!pacer.due(frameStarted, atMost)) {
    requestAnimationFrame(frame);
    return;
  }
  // What the graphics card says it spent on the pictures before this one governs how sharp this one is
  // (scene/GpuTimer.ts): it is allowed a share of the time between pictures, and no more.
  const between = 1000 / Math.min(pacer.cap || 60, atMost ?? Infinity);
  for (const took of cardTimer.take()) if (view !== 'scope') resolution.card(took, CARD_SHARE * between);
  cardTimer.begin();
  telemetry.frame();
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  traffic.update(dt);
  city.update(dt);
  // the corridor behind the examiner's left shoulder: who is passing the door, for the eye to mirror, and what is heard of them
  for (const heard of corridor.update(dt)) {
    if (heard.kind === 'step') ambience.footstep(heard.loud, heard.pan, heard.heavy);
    else {
      ambience.murmur(heard.seconds, heard.loud, heard.pan, heard.voices);
      witness.saw('voices', heard.seconds);
    }
  }
  // (the police's lamps in the room: anybody in it has seen them)
  if (traffic.police.light.r + traffic.police.light.b > POLICE_NOTICED) witness.saw('police', 1.5);
  eye.setPassing(corridor.inThePane());
  lights.setTraffic(traffic.shadow, traffic.beam, traffic.glow);
  lights.update(dt);
  lights.setPolice(traffic.police.light, traffic.police.from, traffic.police.open);
  // (and the smoke in the room is lit by them: red, then blue, as the room is; less while the flyer is behind the wall)
  {
    const inSight = POLICE_BEHIND_THE_WALL + (1 - POLICE_BEHIND_THE_WALL) * lights.state.policeOpen;
    const [r, g, b] = lights.state.police;
    shafts.police.setRGB(r, g, b).multiplyScalar(POLICE_IN_SMOKE * inSight);
    shafts.policeAt.fromArray(lights.state.policeFrom);
  }
  room.light(lights.state, t);
  ashtray.update(t, lights.state.key + lights.state.sweep);
  machine.setSurroundings(scene.environment, scene.environmentIntensity);
  dust.update(
    t,
    lights.state.key + 2 * lights.state.sweep,
    Math.min(1, lights.state.sweep * 1.5),
    renderer.getPixelRatio(),
  );
  // the light is moving during a flyby, so shadows follow it more closely then
  if (frameIndex % (lights.state.sweep > 0.02 || lights.state.occlude > 0 ? 2 : 4) === 0)
    renderer.shadowMap.needsUpdate = true;
  // the pupil answers to all the light on the eye: the room's, and the flare of a cigarette close to the face
  sim.setLight(lights.state.level + 0.1 * (cigarette.ember + FLAME_LIGHTS * cigarette.flame));
  script.update(dt);
  // what is going past outside the window
  passing.length = 0;
  if (!subjectGone)
    // (what is in the window for the examiner is what is taken to be in it for the subject: see windowView)
    for (const sight of traffic.sightsFrom(EXAMINER)) {
      // (the eye turns to where the thing is mirrored in it: to the middle of the craft, in the middle of its own reflection)
      const seenAt = throughTheWindow(EXAMINER, sight.at);
      const gaze = gazeIntoWindow(seenAt.u, seenAt.v);
      passing.push({ id: sight.id, kind: sight.kind, near: sight.near, gazeX: gaze.x, gazeY: gaze.y });
    }
  sim.see(passing, ACROSS_THE_ROOM);
  sim.update(dt);
  {
    const body = sim.moodNow;
    traceLog.sample({
      t: sim.time,
      pupil: sim.bio.pupil,
      bpm: sim.bio.bpm,
      blush: sim.bio.blush,
      nerves: body.nerves,
      anger: body.anger,
      saidNerves: saidMood?.nerves,
      saidAnger: saidMood?.anger,
    });
    if (traceView.shown) {
      if (traceLog.subject) traceLog.subject.about = aboutSubject();
      traceView.draw(sim.time, sim.expression.log);
    }
  }
  const bio = sim.bio;
  // One who has got up has taken the eye out of where the lens was set to look. The arm goes after it;
  // until it has caught up the eye is out toward the top of the lens's picture, and when it has, the
  // eye is further off than it was and seen from further below.
  standAbout(dt);
  if (postureNow.stand > 0 || armAt > 0) {
    const up = postureNow.stand * postureNow.stand * (3 - 2 * postureNow.stand);
    // (and one on their way to the door goes out of the side of the picture, faster than the arm can turn)
    const off = postureNow.away * postureNow.away;
    bio.headY += LEFT_BEHIND.up * (up - armAt);
    bio.headX += LEFT_BEHIND.across * (up - armAt) + LEFT_BEHIND.away * off;
    bio.headScale *= (1 + (followed.near - 1) * up) * (1 - 0.35 * off);
  }

  // (they smoke of their own accord while they wait, and not across the middle of an answer)
  cigarette.update(dt, !subjectGone && !interview.isBusy);
  if (breathHeld !== undefined) {
    // (for building: a breath run on to this age and left there)
    if (shaftsPass.enabled) breath.hold(renderer, breathHeld, heldKind, heldAim);
    breathHeld = undefined;
  }
  if (smokeHeld !== undefined) {
    eyeSmoke.hold(renderer, smokeHeld, heldKind, heldAim);
    smokeHeld = undefined;
  }
  // (the bellows, which breathe with the subject, fan the air over them)
  const breathing = subjectGone ? 0 : (bio.breath - breathWas) / Math.max(dt, 1e-3);
  breathWas = bio.breath;
  bellowsRise += (THREE.MathUtils.clamp(breathing, -3, 3) - bellowsRise) * (1 - Math.exp(-dt / 0.15));
  breath.setBellows(bellowsAt, bellowsRise);
  // Smoke that is there when the picture comes up has been there a while. The cigarette in the ashtray
  // has been burning, and a subject who smokes has been smoking: so the air is run on ten seconds before
  // it is first shown, and is never an empty room with smoke just starting into it.
  // (not when only the eye is being drawn, for building: there is no room to see it in)
  if (EYE_ONLY) {
    smokeToSeed.room = smokeToSeed.breath = false;
    if (threadSmoke.on) {
      threadSmoke.on = false;
      breath.setThread();
    }
  }
  if (smokeToSeed.breath) {
    breath.exhale(cigarette.manner, 'aside');
    eyeSmoke.breathed('aside');
  }
  if (smokeToSeed.room || smokeToSeed.breath) breath.run(renderer, SMOKE_SEEDED);
  if (smokeToSeed.room && threadSmoke.on) threadSmoke.settle(renderer, SMOKE_SEEDED);
  smokeToSeed.room = smokeToSeed.breath = false;
  breath.update(renderer, dt);
  threadSmoke.update(renderer, dt);
  eyeSmoke.update(renderer, dt);
  eye.setSmoke(eyeSmoke.active ? eyeSmoke.texture : null);
  const live = {
    time: t,
    bio,
    lights: lights.state,
    // (the ember, and the flame it was lit with while that lasts: which is the brighter of the two)
    ember: cigarette.ember + FLAME_LIGHTS * cigarette.flame,
    smoke: cigarette.smoke,
    smokeRise: cigarette.smokeRise,
  };
  eye.update(live);
  if (lidsHeld !== undefined) eye.uniforms.uBlink.value = lidsHeld;
  if (eyeHeld?.byHand) {
    // (turned by the stick in the debug panel: the eye goes after it, the lids after the eye, and it still blinks)
    handAt.x += (eyeHeld.x - handAt.x) * (1 - Math.exp(-dt / 0.045));
    handAt.y += (eyeHeld.y - handAt.y) * (1 - Math.exp(-dt / 0.045));
    (eye.uniforms.uGaze.value as THREE.Vector2).copy(handAt);
    handLids += (handAt.y - handLids) * (1 - Math.exp(-dt / 0.16));
    eye.uniforms.uLidFollow.value = handLids;
  } else if (eyeHeld) {
    (eye.uniforms.uGaze.value as THREE.Vector2).set(eyeHeld.x, eyeHeld.y);
    eye.uniforms.uLidFollow.value = eyeHeld.y;
    eye.uniforms.uBlink.value = lidsHeld ?? 0;
  } else {
    // (so that the stick, when it is next taken up, starts from where the eye is)
    handAt.copy(eye.uniforms.uGaze.value as THREE.Vector2);
    handLids = eye.uniforms.uLidFollow.value as number;
  }
  // (and the head, which is heavier: it comes after its stick over a fifth of a second)
  if (headHeld) {
    headAt.x += (headHeld.x - headAt.x) * (1 - Math.exp(-dt / 0.2));
    headAt.y += (headHeld.y - headAt.y) * (1 - Math.exp(-dt / 0.2));
    (eye.uniforms.uHead.value as THREE.Vector2).copy(headAt);
  } else headAt.copy(eye.uniforms.uHead.value as THREE.Vector2);
  if (headNear !== undefined) {
    headNearNow += (headNear - headNearNow) * (1 - Math.exp(-dt / 0.25));
    eye.uniforms.uHeadScale.value = headNearNow;
  } else headNearNow = eye.uniforms.uHeadScale.value as number;

  holdThePupil(dt);

  // The eye camera: exposure catches up with a change in light over about a second,
  // so a flyer's beam flares the picture and its passing leaves it briefly dark;
  // focus lags when the head moves toward or away from the lens.
  exposure += (lights.state.level - exposure) * (1 - Math.exp(-dt / 0.7));
  focus += (bio.headScale - focus) * (1 - Math.exp(-dt / 0.5));
  // (the focus coming back after the zoom was changed: a second, near enough, with one small overrun)
  for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 120) {
    const h = Math.min(left, 1 / 120);
    zoomSoftRate += (-FOCUS_SEEKS * FOCUS_SEEKS * zoomSoft - 2 * 0.62 * FOCUS_SEEKS * zoomSoftRate) * h;
    zoomSoft += zoomSoftRate * h;
  }
  machine.setEyeCamera(
    1.55 / (0.3 + 0.7 * exposure),
    0.0012 + 0.4 * Math.abs(bio.headScale - focus) + 0.0015 * cigarette.smoke,
  );
  if (view !== 'scope') eye.render(renderer);

  // with the chair empty the instruments hold their last trace and the bellows stop
  if (!subjectGone) readouts.update(dt, bio, sim.records);
  ambience.update(dt, subjectGone ? stilled : bio);
  // (right up against the main screen its tube can be heard: only there)
  ambience.setTubeNear(view === 'monitor' ? (closeUp * (monitorZoom - 1)) / (CLOSEST.monitor - 1) : 0);
  machine.update(t, subjectGone ? stilled : bio);

  frameIndex++;

  // slow handheld drift; for the close-up the camera pushes in on the main screen and steadies
  // (the scope is further in again than the monitor: the room's camera stays pushed in behind it, so that
  // coming back out of the scope lands on the monitor as it was left, and not on a move in from across the room)
  closeUp += ((view === 'room' ? 0 : 1) - closeUp) * (1 - Math.exp(-dt / 0.28));
  const push = closeUp * closeUp * (3 - 2 * closeUp);
  const drift = 1 - 0.85 * push;
  roomCamera.set(0.3 + 0.14 * drift * Math.sin(t * 0.11), 1.75 + 0.05 * drift * Math.sin(t * 0.17 + 1.0), CAM_DIST);
  // (at the monitor the examiner may have closed in on the screen and moved across it)
  // (the machine stands a little off square, and the camera goes square on to its screen, not to the table)
  const across = closeCamera.x - SCREEN.x + monitorPan.x,
    out = (closeCamera.z - SCREEN.z) / monitorZoom;
  const cosTurn = Math.cos(MACHINE.turn),
    sinTurn = Math.sin(MACHINE.turn);
  aim.set(SCREEN.x + cosTurn * across, closeCamera.y + monitorPan.y, SCREEN.z - sinTurn * across);
  closeNow.set(aim.x + sinTurn * out, aim.y, aim.z + cosTurn * out);
  camera.position.lerpVectors(roomCamera, closeNow, push);
  aim.lerpVectors(lookAt, aim, push);
  camera.lookAt(aim);
  // (with the console up the camera may have been taken off the examiner's seat: it is where it was put.
  // ?debug&cam=x,y,z,ax,ay,az begins with it somewhere, looking at something.)
  if (editorCam.on) editorCam.apply(camera);
  furniture.sitter.visible = !subjectGone;
  if (consoleShown && frameIndex % 12 === 0) {
    const at = camera.position,
      to = editorCam.pivot;
    menus.status(
      editorCam.on
        ? `camera ${at.x.toFixed(1)}, ${at.y.toFixed(1)}, ${at.z.toFixed(1)} looking at ${to.x.toFixed(1)}, ${to.y.toFixed(1)}, ${to.z.toFixed(1)} · double click: back to the seat`
        : view === 'room'
          ? 'drag: turn the camera · right drag: move it · wheel: nearer'
          : '',
    );
  }

  // Where everything in the room stands is worked out once for the picture, here. (Left to itself it was worked
  // out afresh for every drawing of the room: for the table's polish, for the picture itself, and for the room
  // as the eye mirrors it. Nothing moves between those, and it is several hundred things each time.)
  scene.updateMatrixWorld();

  // ?debug&eye shows the eye texture alone, full screen
  if (view !== 'scope') scopeDrawnAt = -1;
  if (EYE_ONLY) eye.renderToScreen(renderer, EYE_TAKES_IN, EYE_AT);
  else if (view !== 'scope') {
    // the table is lit by the machine's lamps, and takes their glow
    room.table.setLamps(machine.lamps);
    holdBackground();
    composer.render(dt);
    // (Only from the examiner's seat. The check takes a picture that is mostly black for a broken one, and
    // drops parts of it until it is not: with the camera taken off the seat and turned on a dark corner of
    // the room, that was every picture, and it dropped the shafts of light in the air, and the smoke with them.)
    pictureCheck.frame((graphics === 'film' || pictureCheck.searching) && !editorCam.on, () =>
      lookAtPicture(renderer.getContext()),
    );
  } else {
    pictureCheck.frame(false, () => ({ lit: 1, black: 0, median: 255 }));
    // (How long since the scope's last picture, against how long it was meant to be: when they come late the
    // eye is drawn fewer times over for its blur, and the pictures come on time again. See shutter.ts.)
    const since = frameStarted - scopeDrawnAt;
    eye.scopeTook(since, between, t, scopeDrawnAt < 0 || since > 500);
    scopeDrawnAt = frameStarted;
    eye.renderScope(renderer, {
      zoom: scopeZoom,
      pan: scopePan,
      ...(filmLens && { lens: filmLens, soft: 1 }),
      free: zoomLimits.off,
      exposure: SCOPE_EXPOSURE / (0.3 + 0.7 * exposure),
      // the focus puller is always a moment behind a subject who leans in or back, and never quite still
      defocus: FOCUS_REACH * (bio.headScale - focus) + 0.012 * Math.sin(t * 0.7) * Math.sin(t * 0.23) + zoomSoft,
    });
  }
  // (drawn last, for the next frame's eye: by then the room's own drawing is done with)
  windowView.render(renderer, scene);
  // (a pan the scope could not use is not kept, so the picture answers at once when dragged back)
  if (view === 'scope') Object.assign(scopePan, eye.scopePan);
  cardTimer.end();
  // (once there is a picture up, and before anybody is asked anything: every shader made ready. They were
  // set building before the first picture, behind the loading screen: this is for any that only came to
  // be wanted once there was a picture.)
  if (frameIndex === 2) warmUp();
  // (and with three pictures drawn, the loading screen is taken away)
  if (frameIndex === 3) loading.done();
  telemetry.frameWork(performance.now() - frameStarted);
  requestAnimationFrame(frame);
}

/**
 * Make every shader ready now, behind the opening screen, that would otherwise be made ready the first
 * time it was wanted (scene/warmUp.ts): the craft that have not yet come to the window, the smoke that
 * nobody has yet breathed out, the scope that has not yet been put to the eye.
 */
function warmUp(): void {
  const started = performance.now();
  const before = renderer.info.programs?.length ?? 0;
  const previous = renderer.getRenderTarget();
  // (as they are drawn in the room: into the picture's own buffer, and not straight to the screen)
  renderer.setRenderTarget(composer.inputBuffer);
  renderer.compile(scene, camera);
  compileMaterials(renderer, [breath, threadSmoke, eyeSmoke, eye, readouts].flatMap(materialsOf));
  // (and the eye's own drawing, which at the scope goes to the screen)
  renderer.setRenderTarget(null);
  compileMaterials(renderer, materialsOf(eye));
  renderer.setRenderTarget(previous);
  telemetry.event('warm-up', {
    ms: Math.round(performance.now() - started),
    shaders: (renderer.info.programs?.length ?? 0) - before,
  });
}

// The loading screen (scene/loading.ts). Every shader is set building now, before any picture is asked
// for, and the page is left free while they build: a picture asked for first would stop everything until
// its shaders were done, which for the eye's is a minute or more of black screen the first time.
const loading = new LoadingScreen(document.getElementById('loading'));
{
  loading.show(barAt(0), said(0, 0, 0));
  warmUp();
  const gl = renderer.getContext();
  const building = (renderer.info.programs ?? []).map((program) => ({
    // (a browser that cannot say, or a three.js that cannot ask, is taken to be done: the first picture then waits as it always did)
    ready: () => (program as unknown as { isReady?: () => boolean }).isReady?.() ?? true,
    weight: shaderWeight(gl.getShaderSource(program.fragmentShader)?.length ?? 0),
  }));
  void whenBuilt(building, (done, ready, waited) =>
    loading.show(barAt(done), said(ready, building.length, waited)),
  ).then((seconds) => {
    telemetry.event('loaded', { shaders: building.length, seconds: Math.round(seconds * 10) / 10 });
    requestAnimationFrame(frame);
  });
}

// handles for console tuning during development
Object.assign(window, {
  vk: {
    sim,
    trace: { log: traceLog, view: traceView, show: showTrace },
    eye,
    machine,
    camera,
    renderer,
    composer,
    ui,
    resolution,
    lights,
    traffic,
    cigarette,
    // (for building: a puff now, let out and sent as given; and the machine's hold on the pupil, to be looked at)
    puff: forcePuff,
    pupilLock,
    eyeSmoke,
    perform,
    readouts,
    seatSubject,
    stimulate,
    interview,
    hud,
    setView,
    voice,
    ambience,
    ashtray,
    dust,
    music,
    windowView,
    witness,
    room,
    scene,
    furniture,
    // (for building: draw one frame now, where the browser is not drawing them of its own accord)
    frame,
    // (for filming: the lenses held where a shot wants them, and no move in from the view before: src/demo/director.ts)
    glass: {
      scope: (zoom: number, x = 0, y = 0) => {
        scopeZoom = zoom;
        Object.assign(scopePan, { x, y });
      },
      monitor: (zoom: number, x = 0, y = 0) => {
        monitorZoom = zoom;
        Object.assign(monitorPan, { x, y });
      },
      soft: (by: number) => {
        zoomSoft = by;
        zoomSoftRate = 0;
      },
      lens: (off?: number, wide = 0.26, eyepiece = 1) => {
        filmLens = off === undefined ? undefined : { off, wide, eyepiece };
      },
      // (their eye held on the lens, whatever goes by the window)
      hold: (on: boolean) => {
        eyeHeld = on ? { x: 0, y: 0 } : undefined;
      },
      settle: () => {
        closeUp = view === 'room' ? 0 : 1;
        exposure = lights.state.level;
      },
      camera: editorCam,
    },
    // (and the interviews that go wrong, written out: to be played by name, or all of them in turn)
    scenarios: { list: SCENARIOS, run: runScenario, runAll: runScenarios, stop: stopScenarios },
    // (interviews taken down from the real model: the list, what they come to, and this one as it stands)
    recordings: {
      list: RECORDINGS,
      report: () => separationTable(separation(RECORDINGS)),
      take: () => interview.takenDown(),
      save: saveInterview,
    },
    film: {
      shafts,
      shaftsPass,
      lens,
      lensPass,
      occlusion,
      occlusionPass,
      print,
      halation,
      bloom,
      apply: applyGraphics,
    },
  },
});
// (?debug&demo readies the film director, as vk.demo; ?debug&demo=cigarette plays one of its shots, round and round)
if (DEBUG && new URLSearchParams(window.location.search).has('demo'))
  void import('./demo/director').then(({ Director }) => {
    const demo = new Director((window as unknown as { vk: Stage }).vk);
    Object.assign((window as unknown as { vk: object }).vk, { demo });
    const shot = new URLSearchParams(window.location.search).get('demo');
    if (shot) demo.play(shot);
  });
