import * as THREE from 'three';
import GUI from 'lil-gui';
import {
  BloomEffect,
  ChromaticAberrationEffect,
  EffectComposer,
  EffectPass,
  NoiseEffect,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
  BlendFunction,
} from 'postprocessing';
import { DEFAULT_LOOK, EyeRenderer, IRIS_PRESETS } from './eye/EyeRenderer';
import { Readouts } from './crt/Readouts';
import { Machine } from './machine/Machine';
import { LightRig } from './scene/LightRig';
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
import { Hud } from './game/ui';
import { applyResult, loadCareer, saveCareer } from './game/scoring';
import { Voice } from './voice/Voice';
import { Ambience } from './audio/Ambience';
import { Telemetry } from './telemetry';
import type { PublicCharacter } from './game/types';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  powerPreference: 'high-performance',
  stencil: false,
});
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
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
// Framed with the machine in the upper two thirds; the examiner's console sits below.
const CAM_DIST = 11.2;
const lookAt = new THREE.Vector3(0.15, 1.05, 0);

const lightRoom = buildRoom(scene, renderer);
const lights = new LightRig();

const sim = new SubjectSim();
const eye = new EyeRenderer();
const readouts = new Readouts();
const machine = new Machine({
  eye: eye.texture,
  pulse: readouts.pulseTexture,
  blush: readouts.blushTexture,
  led: readouts.ledTexture,
});
scene.add(machine.group);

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

// The subject's cigarette: its smoke rises from their side of the table, behind the machine.
const cigarette = new Cigarette();
const puff = new SmokePuff(smokeBack, [1.4, 3.3, -3.4]);
scene.add(puff.mesh);

// ---------- post-processing ----------
const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
composer.addPass(new RenderPass(scene, camera));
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
composer.addPass(new EffectPass(camera, bloom, chroma, vignette, tone, grain));

function resize(): void {
  const w = window.innerWidth,
    h = window.innerHeight;
  renderer.setPixelRatio(resolution.ratio);
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  // the main CRT covers about a third of the frame height; oversample it 1.5x
  eye.setHeight(Math.min(1152, h * resolution.ratio * 0.34 * 1.5));
  camera.aspect = w / h;
  // keep the whole machine in frame on narrow windows
  const minHalfWidth = 4.6;
  const vHalf = Math.max(Math.tan(THREE.MathUtils.degToRad(15)), minHalfWidth / (CAM_DIST * camera.aspect));
  camera.fov = THREE.MathUtils.radToDeg(Math.atan(vHalf)) * 2;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---------- debug controls ----------
// The debug panel shows the hidden model, so it only appears with ?debug in the address.
const DEBUG = new URLSearchParams(window.location.search).has('debug');
const gui = new GUI({ title: 'VK debug' });
gui.close();
if (!DEBUG) gui.hide();
const EYE_ONLY = DEBUG && new URLSearchParams(window.location.search).has('eye');
const ui = {
  iris: 'hazel',
  seed: 1,
  smoke: 1,
  smokeSpeed: 1,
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
  newSubject: () => seatSubject(rollProfile()),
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
  eye.setLook(character?.look ?? DEFAULT_LOOK);
  cigarette.light(smoker);
  sim.setModel(buildModel(profile, Math.random, character?.blink));
  readouts.aidLevel = aidLevelForDifficulty(ui.difficulty);
  readouts.reset(sim.bio);
  script.stop();
  const irises = Object.keys(IRIS_PRESETS);
  ui.iris = character?.iris ?? irises[Math.floor(Math.random() * irises.length)];
  ui.seed = character?.irisSeed ?? Math.round(Math.random() * 500) / 10;
  eye.setPreset(ui.iris);
  eye.setSeed(ui.seed);
  ui.identity = 'hidden';
  ui.latency = sim.model.latency;
  ui.blushGain = sim.model.blushGain;
  ui.flutter = sim.model.flutter;
  ui.dilationGain = sim.model.dilationGain;
  gui.controllersRecursive().forEach((c) => c.updateDisplay());
}

function stimulate(intensity: number): void {
  ambience.questionCue();
  sim.stimulate(intensity);
  readouts.markStimulus();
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
    if (v !== 'none') seatSubject({ ...SCRIPTED_SUBJECTS[v] });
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
fAtmo.add({ speeder: () => lights.passSpeeder() }, 'speeder').name('send a speeder past');
fAtmo.add(lights, 'traffic', 0, 4, 0.1);
fAtmo.add(resolution, 'enabled').name('autoResolution');
fAtmo
  .add(resolution, 'ratio', 0.6, MAX_RATIO, 0.01)
  .name('pixelRatio')
  .listen()
  .onChange((v: number) => resolution.set(v));
fAtmo.close();

window.addEventListener('keydown', (e) => {
  if (
    DEBUG &&
    e.code === 'Space' &&
    !(e.target instanceof HTMLElement && e.target.closest('input, button, select, textarea'))
  ) {
    e.preventDefault();
    stimulate(ui.intensity);
  }
});

seatSubject(rollProfile());

// ---------- interview ----------
let career = loadCareer();
const voice = new Voice();
const ambience = new Ambience();
const hud = new Hud({
  askPreset: (id) => void interview.askPreset(id),
  askFree: (text, spoken) => void interview.ask(text, undefined, spoken),
  setVoiceMode: (mode) => voice.setMode(mode, true),
  activateAudio: () => {
    voice.activate();
    ambience.start();
  },
  setSound: (on) => ambience.setEnabled(on),
  newSubject: (difficulty) => startRound(difficulty),
  verdict: (call) => void interview.callVerdict(call),
});
const interview = new Interview(
  {
    seat: (profile, character, smoker) => seatSubject(profile, character, smoker),
    perform,
    onAnswerStart: () => ambience.breath('in'),
    stimulate,
    onRound: (round) => hud.setRound(round),
    onQuestion: (text) => hud.showQuestion(text),
    onAnswer: (text, done) => hud.showAnswer(text, done),
    onBusy: (busy) => hud.setBusy(busy),
    onNotice: (message) => hud.showNotice(message),
    onVerdict: (verdict) => {
      career = applyResult(career, verdict.score);
      saveCareer(career);
      hud.setCareer(career);
      ambience.verdictCue(verdict.score.correct);
      hud.showResult(verdict, summarize(sim.records), career);
      telemetry.event('verdict', { correct: verdict.score.correct, asked: verdict.asked });
    },
  },
  voice,
);
voice.onStatus = (status) => hud.setVoice(voice.mode, status, voice.fallback);
hud.setVoice(voice.mode, '');
hud.setSound(ambience.enabled);
lights.onFlyby = (duration, from) => ambience.flyby(duration, from);
lights.onSpeeder = (duration, from) => ambience.speeder(duration, from);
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
  // smoke in the eye: a couple of blinks as it drifts past
  setTimeout(() => sim.blinkNow(), 500);
  setTimeout(() => sim.blinkNow(), 1700);
};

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
telemetry.onPowerChange = () => resolution.setMax(telemetry.onBattery ? BATTERY_RATIO : MAX_RATIO);
{
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  telemetry.start({
    gpu: info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'unknown',
    window: `${window.innerWidth}x${window.innerHeight}`,
    maxRatio: MAX_RATIO,
  });
}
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
let frameIndex = 0;
function frame(): void {
  const frameStarted = performance.now();
  resolution.frame();
  telemetry.frame();
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  lights.update(dt);
  lightRoom(lights.state);
  // the light is moving during a flyby, so shadows follow it more closely then
  if (frameIndex % (lights.state.sweep > 0.02 || lights.state.occlude > 0 ? 2 : 4) === 0)
    renderer.shadowMap.needsUpdate = true;
  sim.setLight(lights.state.level);
  script.update(dt);
  sim.update(dt);
  const bio = sim.bio;

  const eu = eye.material.uniforms;
  eu.uTime.value = t;
  eu.uPupil.value = bio.pupil;
  eu.uBlink.value = bio.blink;
  eu.uBlush.value = bio.blush;
  (eu.uGaze.value as THREE.Vector2).set(bio.gazeX, bio.gazeY);
  (eu.uHead.value as THREE.Vector2).set(bio.headX, bio.headY);
  eu.uHeadScale.value = bio.headScale;
  eu.uHeadRoll.value = bio.headRoll;
  cigarette.update(dt);
  puff.update(dt);
  // the eyes widen a touch as the response peaks, and narrow against smoke
  eu.uLidLift.value = 0.035 * bio.response - 0.05 * cigarette.smoke;
  eu.uTears.value = Math.min(1, bio.tears + 0.3 * cigarette.smoke);
  eu.uSmoke.value = cigarette.smoke;
  eye.setLights(lights.state, cigarette.ember);

  // The eye camera: exposure catches up with a change in light over about a second,
  // so a flyer's beam flares the picture and its passing leaves it briefly dark;
  // focus lags when the head moves toward or away from the lens.
  exposure += (lights.state.level - exposure) * (1 - Math.exp(-dt / 0.7));
  focus += (bio.headScale - focus) * (1 - Math.exp(-dt / 0.5));
  machine.setEyeCamera(
    1.55 / (0.3 + 0.7 * exposure),
    0.0012 + 0.4 * Math.abs(bio.headScale - focus) + 0.0015 * cigarette.smoke,
  );
  eye.render(renderer);

  readouts.update(dt, bio, sim.records);
  ambience.update(dt, bio);
  machine.update(t, bio);

  smokeTime += dt * ui.smokeSpeed;
  smokeLayers.forEach((l, i) => {
    l.uniforms.uDensity.value = smokeBase[i] * ui.smoke;
    // a flyer's lights pour through the blinds; a speeder's shadow cuts the shafts off
    l.uniforms.uShafts.value =
      shaftBase[i] * ui.shafts * (1 + 1.8 * lights.state.sweep) * (1 - (0.75 * (1 - lights.state.key)) / 0.5);
  });
  // Smoke swirls slowly, so each sheet is recomputed on alternate frames and
  // glides in between.
  smokeLayers[frameIndex++ % smokeLayers.length].render(renderer, smokeTime);
  for (const l of smokeLayers) l.present(smokeTime);

  // slow handheld drift
  camera.position.set(0.3 + 0.14 * Math.sin(t * 0.11), 1.75 + 0.05 * Math.sin(t * 0.17 + 1.0), CAM_DIST);
  camera.lookAt(lookAt);

  // ?debug&eye shows the eye texture alone, full screen
  if (EYE_ONLY) eye.renderToScreen(renderer);
  else composer.render(dt);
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
    cigarette,
    perform,
    readouts,
    seatSubject,
    stimulate,
    interview,
    hud,
    voice,
    ambience,
  },
});
