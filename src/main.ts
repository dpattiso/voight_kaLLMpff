import { ASHTRAY, EXAMINER, MACHINE, SUBJECT, gazeToward } from './scene/layout';
import type { Passing } from './sim/WindowWatcher';
import * as THREE from 'three';
import GUI from 'lil-gui';
import { HalationEffect, PrintEffect } from './scene/Film';
import { ShaftsEffect } from './scene/Shafts';
import { OcclusionEffect } from './scene/Occlusion';
import { loadGraphics, saveGraphics, type Graphics } from './scene/graphics';
import { Connection } from './game/connection';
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
import { DEFAULT_LOOK, EyeRenderer, IRIS_PRESETS, loadEyeQuality, saveEyeQuality, scopeWide } from './eye/EyeRenderer';
import { Readouts } from './crt/Readouts';
import { Machine } from './machine/Machine';
import { LightRig } from './scene/LightRig';
import { Ashtray } from './scene/Ashtray';
import { TABLE_TOP } from './scene/Table';
import { Dust } from './scene/Dust';
import { ADVERT_SECONDS, Traffic } from './scene/Traffic';
import { WindowView } from './scene/WindowView';
import { AdaptiveResolution } from './scene/AdaptiveResolution';
import { buildRoom } from './scene/Room';
import { Cigarette, DRAG_SECONDS } from './scene/Cigarette';
import { SmokeLayer, SmokePuff } from './scene/Smoke';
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
import { SubjectSim } from './sim/SubjectSim';
import { Interview } from './game/Interview';
import { Hud, type View } from './game/ui';
import { applyResult, loadCareer, saveCareer } from './game/scoring';
import { Voice } from './voice/Voice';
import { Ambience } from './audio/Ambience';
import { loadTubeStyle, saveTubeStyle } from './crt/crtMaterial';
import { Music } from './audio/Music';
import { Telemetry } from './telemetry';
import { ThermalGuard } from './thermal';
import { reviewInterview, type AskedQuestion } from './game/debrief';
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
const lights = new LightRig();
// everything that flies past outside the window
const traffic = new Traffic();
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
eye.setQuality(loadEyeQuality());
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
let zoomSoft = 0;
let zoomSoftRate = 0;
// In the scope and at the monitor the examiner can close in with the wheel and move the picture
// about by dragging: but never out past what the plain view shows.
const scopePan = { x: 0, y: 0 };
let monitorZoom = 1;
const monitorPan = { x: 0, y: 0 };
const MONITOR_CLOSEST = 4;
// The main screen: where it is, and where the camera goes to look at it close up (worked out in resize()).
const SCREEN = { x: 0.45, y: 1.38, z: 1.815, width: 2.3 + 0.34, height: 1.725 + 0.34 };
const closeCamera = new THREE.Vector3(SCREEN.x, SCREEN.y, 8);
const closeNow = new THREE.Vector3();
let screenPixels = 0;
let closeUp = 0;
// the part of the window the examiner's panels leave clear (the panels do not exist yet)
let clearArea = () => ({ left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight });
const readouts = new Readouts();
const machine = new Machine({
  eye: eye.texture,
  pulse: readouts.pulseTexture,
  blush: readouts.blushTexture,
  led: readouts.ledTexture,
});
scene.add(machine.group);
machine.setTubeStyle(loadTubeStyle());
// (the table needs to know where the machine stands: it is darkest, and mirrors sharpest, at its foot)
room.table.setFoot(
  machine.foot.minX,
  machine.foot.minZ,
  machine.foot.maxX,
  machine.foot.maxZ,
  MACHINE.turn,
  MACHINE.pivot.x,
  MACHINE.pivot.z,
);

// Smoke: one bank behind the machine catching the window light, one thin veil in front.
const smokeBack = new SmokeLayer({
  width: 36,
  height: 17,
  position: [0, 3.5, -5],
  lightPos: [0.66, 0.5],
  density: 0.7,
  scale: 2.2,
  shafts: 0.62,
  offset: 0,
  resolution: 256,
});
const smokeFront = new SmokeLayer({
  width: 16,
  height: 8,
  position: [0.3, 2, 4.5],
  lightPos: [0.62, 0.56],
  density: 0.07,
  scale: 1.3,
  shafts: 0.0,
  offset: 77.7,
  resolution: 224,
});
const smokeLayers = [smokeBack, smokeFront];
const smokeBase = smokeLayers.map((l) => l.uniforms.uDensity.value as number);
const shaftBase = smokeLayers.map((l) => l.uniforms.uShafts.value as number);
scene.add(...smokeLayers.map((l) => l.mesh));
// (the thin veil in front of the lens is not something the table reflects)
room.table.unreflected.push(smokeFront.mesh);

// The examiner's side: an ashtray with one left burning, and dust in the light from the blind.
const ashtray = new Ashtray(ASHTRAY.x, ASHTRAY.z, TABLE_TOP);
scene.add(ashtray.group, ashtray.smoke);
// (the shafts fan out from the back smoke bank's own light point: see smokeBack above)
const dust = new Dust([-18 + 0.66 * 36, 3.5 - 8.5 + 0.5 * 17, -5, 17]);
scene.add(dust.points);
room.table.unreflected.push(ashtray.smoke, dust.points);

// The subject's cigarette: its smoke rises from their side of the table, behind the machine.
const cigarette = new Cigarette();
// (breathed out by the subject, who is off to the right: it comes into view from that side)
const puff = new SmokePuff(smokeBack, [SUBJECT.x + 0.6, SUBJECT.y - 0.9, ASHTRAY.z - 0.3]);
scene.add(puff.mesh);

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
const lens = new DepthOfFieldEffect(camera, {
  focusDistance: 9.4,
  focusRange: 13,
  bokehScale: 3.2,
  resolutionScale: 0.5,
});
// (the focus is held on the main screen, wherever the camera goes)
lens.target = new THREE.Vector3(SCREEN.x, SCREEN.y, SCREEN.z);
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
let paintedShafts = 1;
function applyGraphics(level: Graphics): void {
  graphics = level;
  const film = level === 'film';
  shaftsPass.enabled = film;
  occlusionPass.enabled = film;
  machine.setWeathered(film);
  ashtray.setClear(film);
  room.table.wear = film ? 1 : 0;
  lensPass.enabled = film;
  halation.blendMode.opacity.value = film ? 1 : 0;
  print.blendMode.opacity.value = film ? 1 : 0;
  grain.blendMode.opacity.value = film ? 0 : 0.09;
  // (edges are smoothed in the drawing itself, which costs: only where the rest is being paid for)
  composer.multisampling = film ? 4 : 0;
  paintedShafts = film ? 0 : 1;
}
applyGraphics(graphics);

function resize(): void {
  const w = window.innerWidth,
    h = window.innerHeight;
  renderer.setPixelRatio(resolution.ratio);
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  room.table.setSize(w * resolution.ratio, h * resolution.ratio);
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
    SCREEN.x - ((clear.left + clear.right) / 2 - w / 2) / pixelsPerUnit,
    SCREEN.y + ((clear.top + clear.bottom) / 2 - h / 2) / pixelsPerUnit,
    SCREEN.z + h / pixelsPerUnit / (2 * vHalf),
  );
  screenPixels = 1.725 * pixelsPerUnit;
  // In the room the main screen covers about a third of the frame height. Either way, oversample it 1.5x.
  eye.setHeight(Math.min(1152, (view === 'monitor' ? screenPixels : h * 0.34) * resolution.ratio * 1.5));
}
window.addEventListener('resize', resize);
resize();

// ---------- debug controls ----------
// The developer console shows the hidden model, so it is kept out of sight: the
// backquote key (top left of the keyboard) brings it up and puts it away again.
// With ?debug in the address it is there from the start.
const DEBUG = new URLSearchParams(window.location.search).has('debug');
const gui = new GUI({ title: 'VK debug' });
gui.close();
let consoleShown = DEBUG;
if (!DEBUG) gui.hide();
function toggleConsole(): void {
  consoleShown = !consoleShown;
  if (consoleShown) gui.show().open();
  else gui.hide();
}
/** Someone is typing or working a control: keys are theirs, not shortcuts. */
const typing = (e: KeyboardEvent) =>
  e.target instanceof HTMLElement && !!e.target.closest('input, button, select, textarea');
const EYE_ONLY = DEBUG && new URLSearchParams(window.location.search).has('eye');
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
  preset: 'none',
  identity: 'hidden',
  intensity: 0.7,
  newSubject: () => newCase(),
  reveal: () => {
    ui.identity = describe(sim.model.profile);
    gui.controllersRecursive().forEach((c) => c.updateDisplay());
  },
  stimulate: () => stimulate(ui.intensity),
  runScript: () => script.start(),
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
  machine.setSignal(true);
  asked = [];
  // (everything about the eye that the subject's file leaves unsaid is settled from their own number)
  const own = character?.irisSeed ?? Math.round(Math.random() * 500) / 10;
  eye.setLook(character?.look ?? DEFAULT_LOOK, own);
  cigarette.light(smoker);
  sim.setModel(buildModel(profile, Math.random, character?.blink));
  readouts.aidLevel = aidLevelForDifficulty(ui.difficulty);
  readouts.reset(sim.bio);
  script.stop();
  const irises = Object.keys(IRIS_PRESETS);
  ui.iris = character?.iris ?? irises[Math.floor(Math.random() * irises.length)];
  ui.seed = own;
  eye.setPreset(ui.iris);
  eye.setSeed(ui.seed);
  ui.identity = 'hidden';
  ui.latency = sim.model.latency;
  ui.blushGain = sim.model.blushGain;
  ui.flutter = sim.model.flutter;
  ui.dilationGain = sim.model.dilationGain;
  gui.controllersRecursive().forEach((c) => c.updateDisplay());
}

// What was asked this interview, with what the machine measured for each.
// The subject has walked out: the chair is empty and the lens sees nothing.
let subjectGone = false;
let asked: AskedQuestion[] = [];
let lastQuestion = '';

function stimulate(intensity: number): void {
  ambience.questionCue();
  const record = sim.stimulate(intensity);
  readouts.markStimulus();
  asked.push({ text: lastQuestion, intensity, record });
}

const script = new ScriptRunner(STANDARD_SCRIPT, (step) => stimulate(step.intensity));

const fSubject = gui.addFolder('Subject');
fSubject.add(ui, 'difficulty', MIN_DIFFICULTY, MAX_DIFFICULTY, 1);
fSubject.add(ui, 'nature', ['random', 'human', 'replicant']);
fSubject.add(ui, 'temperament', ['auto', ...TEMPERAMENTS]);
fSubject.add(ui, 'newSubject').name('new subject');
fSubject
  .add(ui, 'preset', ['none', ...Object.keys(SCRIPTED_SUBJECTS)])
  .name('scripted subject')
  .onChange((v: string) => {
    if (v !== 'none') newCase({ ...SCRIPTED_SUBJECTS[v] });
  });
fSubject.add(ui, 'identity').disable();
fSubject.add(ui, 'reveal');

const fTest = gui.addFolder('Test');
fTest.add(ui, 'intensity', 0, 1, 0.01).name('question intensity');
fTest.add(ui, 'stimulate').name('ask (space)');
fTest.add(ui, 'runScript').name('run scripted interview');

const fModel = gui.addFolder('Model (hidden from player)');
fModel.add(ui, 'latency').disable();
fModel.add(ui, 'dilationGain').disable();
fModel.add(ui, 'blushGain').disable();
fModel.add(ui, 'flutter').disable();
fModel.close();

const fEye = gui.addFolder('Eye');
fEye.add(ui, 'iris', Object.keys(IRIS_PRESETS)).onChange((v: string) => eye.setPreset(v));
fEye.add(ui, 'seed', 0, 50, 0.1).onChange((v: number) => eye.setSeed(v));
fEye.add(sim, 'autoBlink');
fEye.add(sim, 'manualBlink', 0, 1, 0.01);
fEye.add(ui, 'blink');
fEye.add(eye, 'lamp', 0, 2, 0.01);
fEye.add(eye, 'fill', 0, 1, 0.01);
fEye.close();

const fAtmo = gui.addFolder('Atmosphere');
fAtmo.add(ui, 'smoke', 0, 3, 0.01);
fAtmo.add(ui, 'smokeSpeed', 0, 4, 0.01);
fAtmo.add(ui, 'shafts', 0, 3, 0.01);
fAtmo.add(ui, 'bloom', 0, 3, 0.01).onChange((v: number) => {
  bloom.intensity = v;
});
fAtmo.add(ui, 'exposure', 0.3, 2.5, 0.01).onChange((v: number) => {
  renderer.toneMappingExposure = v;
});
fAtmo.add({ flyer: () => lights.trigger() }, 'flyer').name('send a flyer past');
fAtmo.add({ speeder: () => traffic.sendSpeeder() }, 'speeder').name('send a speeder past');
fAtmo.add({ hauler: () => traffic.sendHauler() }, 'hauler').name('send the hauler past');
fAtmo.add({ barge: () => traffic.sendBarge() }, 'barge').name('send the advert barge past');
fAtmo.add(lights, 'traffic', 0, 4, 0.1).onChange((v: number) => {
  traffic.density = v;
});
const fFilm = gui.addFolder('Film');
fFilm.add(shafts, 'haze', 0, 0.08, 0.001);
fFilm.add(shafts, 'strength', 0, 2, 0.01).name('shafts');
fFilm.add(lens, 'bokehScale', 0, 8, 0.1);
fFilm.add(lens.cocMaterial, 'focusRange', 1, 40, 0.5);
fFilm.add(print, 'grain', 0, 0.15, 0.001);
fFilm.add(occlusion, 'strength', 0, 1, 0.01).name('corner shade');
fFilm.close();
fAtmo.add(resolution, 'enabled').name('autoResolution');
fAtmo
  .add(resolution, 'ratio', 0.6, MAX_RATIO, 0.01)
  .name('pixelRatio')
  .listen()
  .onChange((v: number) => resolution.set(v));
fAtmo.close();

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

seatSubject(rollProfile());

// ---------- interview ----------
let career = loadCareer();
const voice = new Voice();
const ambience = new Ambience();
// (the score: optional, and off until asked for)
const music = new Music();
const hud = new Hud({
  // (with no connection the panel's controls are shut; this is for anything that gets past them)
  askPreset: (id) => void (connection.online && interview.askPreset(id)),
  askFree: (text, spoken) => void (connection.online && interview.ask(text, undefined, spoken)),
  setVoiceMode: (mode) => voice.setMode(mode, true),
  activateAudio: () => {
    voice.activate();
    ambience.start();
    music.start();
  },
  setSound: (on) => ambience.setEnabled(on),
  setMusic: (level) => {
    music.setLevel(level);
    telemetry.event('music', { level });
  },
  setGraphics: (level) => {
    applyGraphics(level);
    saveGraphics(level);
    telemetry.event('graphics', { level });
  },
  setTubeStyle: (style) => {
    machine.setTubeStyle(style);
    saveTubeStyle(style);
    telemetry.event('tube', { style });
  },
  setEyeQuality: (quality) => {
    eye.setQuality(quality);
    saveEyeQuality(quality);
    telemetry.event('eye-quality', { quality });
  },
  setView: (to) => setView(to),
  newSubject: (difficulty) => startRound(difficulty),
  verdict: (call) => void interview.callVerdict(call),
  // a close-up is fitted to the part of the window the panels leave clear
  layoutChanged: () => resize(),
});
const interview = new Interview(
  {
    seat: (profile, character, smoker) => seatSubject(profile, character, smoker),
    perform,
    onAnswerStart: () => ambience.breath('in'),
    stimulate,
    onRound: (round) => hud.setRound(round),
    onQuestion: (text) => {
      lastQuestion = text;
      hud.showQuestion(text);
    },
    onAnswer: (text, done) => hud.showAnswer(text, done),
    onBusy: (busy) => hud.setBusy(busy),
    onNotice: (message) => hud.showNotice(message),
    onWalkout: () => {
      subjectGone = true;
      Object.assign(stilled, sim.bio, { heartPhase: 0 });
      machine.setSignal(false);
      cigarette.light(false);
      ambience.leave();
      if (view === 'scope') setView('room');
      telemetry.event('walkout', { asked: asked.length });
    },
    onVerdict: (verdict) => {
      career = applyResult(career, verdict.score);
      saveCareer(career);
      hud.setCareer(career);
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
voice.onStatus = (status) => hud.setVoice(voice.mode, status, voice.fallback);
hud.setVoice(voice.mode, '');
hud.setSound(ambience.enabled);
hud.setMusic(music.level);
hud.setEye(eye.quality);
hud.setTube(loadTubeStyle());
// Questions go to the subject over the internet: with no connection there are none to put.
const connection = new Connection((online) => {
  hud.setOnline(online);
  telemetry.event('connection', { online });
});
hud.setGraphics(graphics);
hud.setView(view);
clearArea = () => hud.clearArea;
resize();

function setView(to: View): void {
  // the scope looks at whoever is in the chair
  if (to === 'scope' && subjectGone) {
    hud.showNotice('Nobody is at the lens.');
    hud.setView(view);
    return;
  }
  view = to;
  if (to === 'scope') zoomSoft = 0.6; // (and it has to find it when the scope is first put to the eye)
  scopeZoom = 1;
  scopePan.x = scopePan.y = 0;
  monitorZoom = 1;
  monitorPan.x = monitorPan.y = 0;
  hud.setView(to);
  resize(); // the eye is drawn sharper for a close-up
  telemetry.event('view', { view: to });
}
window.addEventListener('keydown', (e) => {
  if (e.key === 'F2' || e.key === 'F3') {
    e.preventDefault();
    const wanted: View = e.key === 'F2' ? 'scope' : 'monitor';
    setView(view === wanted ? 'room' : wanted);
  } else if (e.key === 'Escape' && view !== 'room' && !hud.modalOpen) setView('room');
});
canvas.addEventListener(
  'wheel',
  (e) => {
    if (view === 'room') return;
    e.preventDefault();
    const by = Math.exp(-e.deltaY * 0.0012);
    if (view === 'scope') {
      const was = scopeZoom;
      scopeZoom = THREE.MathUtils.clamp(scopeZoom * by, 1, 4.5);
      // the lens has been moved: the picture goes soft, and the focus has to find the eye again
      zoomSoft = THREE.MathUtils.clamp(zoomSoft + ZOOM_SOFTENS * Math.log(scopeZoom / was), -0.9, 0.9);
    } else monitorZoom = THREE.MathUtils.clamp(monitorZoom * by, 1, MONITOR_CLOSEST);
    boundMonitorPan();
  },
  { passive: false },
);
/** How far the monitor view can be moved off centre at this zoom, and how many screen pixels a unit of the room is there. */
function monitorRoom(): { x: number; y: number; pixelsPerUnit: number } {
  const vHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const half = (closeCamera.z - SCREEN.z) * vHalf; // half the height seen at the screen, with no zoom
  return {
    x: half * camera.aspect * (1 - 1 / monitorZoom),
    y: half * (1 - 1 / monitorZoom),
    pixelsPerUnit: (window.innerHeight * monitorZoom) / (2 * half),
  };
}
function boundMonitorPan(): void {
  const room = monitorRoom();
  monitorPan.x = THREE.MathUtils.clamp(monitorPan.x, -room.x, room.x);
  monitorPan.y = THREE.MathUtils.clamp(monitorPan.y, -room.y, room.y);
}
// Dragging moves the picture with the pointer.
let dragging: { x: number; y: number } | undefined;
canvas.addEventListener('pointerdown', (e) => {
  if (view === 'room' || e.button !== 0) return;
  dragging = { x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
  canvas.style.cursor = 'grabbing';
});
canvas.addEventListener('pointermove', (e) => {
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
  if (!dragging) return;
  dragging = undefined;
  if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  canvas.style.cursor = '';
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
// If this machine cannot build the ray-traced eye, fall back to the classic one rather than show nothing.
renderer.debug.onShaderError = (gl, _program, _vertex, fragment) => {
  console.error('Shader failed to compile:', gl.getShaderInfoLog(fragment));
  telemetry.event('shader-error', { quality: eye.quality });
  if (eye.quality !== 'cinematic') return;
  eye.setQuality('classic');
  hud.setEye('classic');
  hud.showNotice('The cinematic eye is not supported by this graphics hardware. Using the classic eye.');
};
lights.onFlyby = (duration, from) => ambience.flyby(duration, from);
traffic.onPass = (seconds, from) => ambience.speeder(seconds, from);
// the hauler is heard as a flyer is, only for far longer
traffic.onHauler = (seconds, from) => ambience.flyby(seconds * 0.8, from);
traffic.onBarge = (seconds, from, showing, untilNext) =>
  ambience.barge(seconds, from, showing, untilNext, ADVERT_SECONDS);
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
      // the pull, a held moment, then the words come out with the smoke
      cigarette.drag();
      ambience.breath('drag');
      return wait(DRAG_SECONDS * 1000 + 350, signal);
  }
}
cigarette.onExhale = () => {
  ambience.breath('out');
  puff.emit();
  // (and their breath, crossing the table, catches the smoke of the one in the ashtray)
  ashtray.blow();
  // smoke in the eye: a couple of blinks as it drifts past
  setTimeout(() => sim.blinkNow(), 500);
  setTimeout(() => sim.blinkNow(), 1700);
};

/**
 * From the developer console: the next subject. A whole new case, exactly as if
 * the examiner had called for one (a new person in the chair, their file, their
 * questions, a clean transcript and clean instruments), except that what the
 * console has fixed about the subject is kept. forced: a subject laid down in
 * full (one of the scripted ones); otherwise the console's own nature and
 * temperament settings apply.
 */
function newCase(forced?: SubjectProfile): void {
  const given: Partial<SubjectProfile> = forced ?? {
    ...(ui.nature === 'random' ? {} : { nature: ui.nature }),
    ...(ui.temperament === 'auto' ? {} : { temperament: ui.temperament }),
  };
  // (before the cast has arrived there is nobody to bring in: the chair gets an unnamed subject)
  if (!interview.newRound(ui.difficulty, given)) seatSubject(forced ?? rollProfile());
  telemetry.event('round', { difficulty: ui.difficulty, console: true });
}

function startRound(difficulty: number): void {
  ui.difficulty = difficulty;
  interview.newRound(difficulty);
  telemetry.event('round', { difficulty });
}
hud.setCareer(career);
interview
  .init()
  .then(() => hud.showStart(career))
  .catch((err: unknown) => hud.showNotice(`Could not load subjects: ${err instanceof Error ? err.message : err}`));

// ---------- telemetry: a record that outlives a crash ----------
const telemetry = new Telemetry(() => ({
  ratio: Number(resolution.ratio.toFixed(2)),
  canvas: `${canvas.width}x${canvas.height}`,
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
// voice with it. The game then eases off (half the frame rate, a softer
// picture) until the machine has cooled, and says what it is doing.
const thermal = new ThermalGuard();
let skipFrame = false;
const maxRatio = () => (thermal.hot || telemetry.onBattery ? BATTERY_RATIO : MAX_RATIO);
telemetry.onPowerChange = () => resolution.setMax(maxRatio());
telemetry.onClock = (speed) => {
  const change = thermal.report(speed);
  if (!change) return;
  resolution.setMax(maxRatio());
  telemetry.event('thermal', { state: change, clock: speed });
  hud.showNotice(
    change === 'hot'
      ? 'This computer is overheating and has slowed its processor to protect itself. The picture will run at half rate until it cools; the voice will lag until then.'
      : 'The computer has cooled. Back to full rate.',
  );
};
telemetry.start({
  gpu: GPU,
  window: `${window.innerWidth}x${window.innerHeight}`,
  maxRatio: MAX_RATIO,
  eye: eye.quality,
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
let smokeTime = 0;
let exposure = 1;
let focus = 1;
/** How much depth of focus error a given change in the head's distance makes in the scope. */
const FOCUS_REACH = 6;
/** How briskly the focus closes on the eye after the zoom is changed: this gives about a second. */
const FOCUS_SEEKS = 5.5;
let frameIndex = 0;
const roomCamera = new THREE.Vector3();
// what the instruments are left reading once the chair is empty
const stilled = { ...sim.bio };
const aim = new THREE.Vector3();
function frame(): void {
  // easing off for an overheating machine: draw every other frame
  if (thermal.hot && (skipFrame = !skipFrame)) {
    requestAnimationFrame(frame);
    return;
  }
  const frameStarted = performance.now();
  resolution.frame();
  telemetry.frame();
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  traffic.update(dt);
  lights.setTraffic(traffic.shadow, traffic.beam, traffic.glow);
  lights.update(dt);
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
  sim.setLight(lights.state.level + 0.1 * cigarette.ember);
  script.update(dt);
  // what is going past outside the window
  passing.length = 0;
  if (!subjectGone)
    // (what is in the window for the examiner is what is taken to be in it for the subject: see windowView)
    for (const sight of traffic.sightsFrom(EXAMINER)) {
      const gaze = gazeToward(sight.at);
      passing.push({ id: sight.id, kind: sight.kind, near: sight.near, gazeX: gaze.x, gazeY: gaze.y });
    }
  sim.see(passing);
  sim.update(dt);
  const bio = sim.bio;

  cigarette.update(dt);
  puff.update(dt);
  const live = {
    time: t,
    bio,
    lights: lights.state,
    ember: cigarette.ember,
    smoke: cigarette.smoke,
    smokeRise: cigarette.smokeRise,
  };
  eye.update(live);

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
  machine.update(t, subjectGone ? stilled : bio);

  smokeTime += dt * ui.smokeSpeed;
  smokeLayers.forEach((l, i) => {
    // (with the light traced through the air, the painted smoke is only the wisps in it)
    l.uniforms.uDensity.value = smokeBase[i] * ui.smoke * (paintedShafts > 0 ? 1 : 0.4);
    // a flyer's lights pour through the blinds; a speeder dims the shafts a little and cuts a wedge out of them
    l.uniforms.uShafts.value =
      shaftBase[i] *
      paintedShafts *
      ui.shafts *
      (1 + 1.8 * lights.state.sweep) *
      (1 - (0.3 * (1 - lights.state.key)) / 0.5) *
      // no light, no shafts: they go as the window is covered, not a moment after
      (1 - 0.96 * lights.state.cover);
    (l.uniforms.uOcclude.value as THREE.Vector4).set(
      lights.state.occlude,
      lights.state.occludeX,
      lights.state.occludeY,
      lights.state.occludeSize,
    );
  });
  // Smoke swirls slowly, so each sheet is recomputed on alternate frames and
  // glides in between.
  smokeLayers[frameIndex++ % smokeLayers.length].render(renderer, smokeTime);
  for (const l of smokeLayers) l.present(smokeTime);

  // slow handheld drift; for the close-up the camera pushes in on the main screen and steadies
  closeUp += ((view === 'monitor' ? 1 : 0) - closeUp) * (1 - Math.exp(-dt / 0.28));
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

  // ?debug&eye shows the eye texture alone, full screen
  if (EYE_ONLY) eye.renderToScreen(renderer);
  else if (view !== 'scope') {
    // the table is lit by the machine and mirrors the room, so both are brought up to date first
    room.table.setLamps(machine.lamps);
    room.table.reflect(renderer, scene, camera);
    composer.render(dt);
  } else
    eye.renderScope(renderer, {
      zoom: scopeZoom,
      pan: scopePan,
      exposure: 0.8 / (0.3 + 0.7 * exposure),
      // the focus puller is always a moment behind a subject who leans in or back, and never quite still
      defocus: FOCUS_REACH * (bio.headScale - focus) + 0.012 * Math.sin(t * 0.7) * Math.sin(t * 0.23) + zoomSoft,
    });
  // (drawn last, for the next frame's eye: by then the room's own drawing is done with)
  windowView.render(renderer, scene);
  // (a pan the scope could not use is not kept, so the picture answers at once when dragged back)
  if (view === 'scope') Object.assign(scopePan, eye.scopePan);
  telemetry.frameWork(performance.now() - frameStarted);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// handles for console tuning during development
Object.assign(window, {
  vk: {
    sim,
    eye,
    machine,
    camera,
    renderer,
    composer,
    smokeLayers,
    ui,
    resolution,
    gui,
    lights,
    traffic,
    cigarette,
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
    room,
    scene,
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
