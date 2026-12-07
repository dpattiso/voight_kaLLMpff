import * as THREE from 'three';
import GUI from 'lil-gui';
import {
  BloomEffect, ChromaticAberrationEffect, EffectComposer, EffectPass, NoiseEffect,
  RenderPass, ToneMappingEffect, ToneMappingMode, VignetteEffect, BlendFunction,
} from 'postprocessing';
import { EyeRenderer, IRIS_PRESETS } from './eye/EyeRenderer';
import { Readouts } from './crt/Readouts';
import { Machine } from './machine/Machine';
import { buildRoom } from './scene/Room';
import { SmokeLayer } from './scene/Smoke';
import { SubjectSim } from './sim/SubjectSim';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
const MAX_RATIO = Math.min(window.devicePixelRatio, 2);
let pixelRatio = Math.min(MAX_RATIO, 0.8);   // start low, climb while the GPU keeps up
renderer.setPixelRatio(pixelRatio);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
const CAM_DIST = 9.5;
const lookAt = new THREE.Vector3(0.15, 1.85, 0);

buildRoom(scene, renderer);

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
  width: 36, height: 17, position: [0, 3.5, -5], lightPos: [0.66, 0.5], density: 0.6, scale: 2.2, shafts: 1.0, offset: 0, resolution: 320,
});
const smokeMid = new SmokeLayer({
  width: 26, height: 12, position: [0, 3, -2.9], lightPos: [0.66, 0.52], density: 0.22, scale: 1.7, shafts: 0.35, offset: 31.4, resolution: 224,
});
const smokeFront = new SmokeLayer({
  width: 16, height: 8, position: [0.3, 2, 4.5], lightPos: [0.62, 0.56], density: 0.07, scale: 1.3, shafts: 0.0, offset: 77.7, resolution: 224,
});
const smokeLayers = [smokeBack, smokeMid, smokeFront];
const smokeBase = smokeLayers.map((l) => l.uniforms.uDensity.value as number);
const shaftBase = smokeLayers.map((l) => l.uniforms.uShafts.value as number);
scene.add(...smokeLayers.map((l) => l.mesh));

// ---------- post-processing ----------
const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
composer.addPass(new RenderPass(scene, camera));
const bloom = new BloomEffect({ mipmapBlur: true, intensity: 1.15, luminanceThreshold: 0.7, luminanceSmoothing: 0.3, radius: 0.82 });
const chroma = new ChromaticAberrationEffect({
  offset: new THREE.Vector2(0.0007, 0.0004), radialModulation: true, modulationOffset: 0.25,
});
const vignette = new VignetteEffect({ offset: 0.32, darkness: 0.62 });
const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
const grain = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false });
grain.blendMode.opacity.value = 0.09;
composer.addPass(new EffectPass(camera, bloom, chroma, vignette, tone, grain));

function resize(): void {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  // the main CRT covers about a third of the frame height; oversample it 1.5x
  eye.setHeight(Math.min(1152, h * pixelRatio * 0.34 * 1.5));
  camera.aspect = w / h;
  // keep the whole machine in frame on narrow windows
  const minHalfWidth = 4.3;
  const vHalf = Math.max(Math.tan(THREE.MathUtils.degToRad(15)), minHalfWidth / (CAM_DIST * camera.aspect));
  camera.fov = THREE.MathUtils.radToDeg(Math.atan(vHalf)) * 2;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---------- debug controls ----------
const ui2 = { autoResolution: true, pixelRatio: pixelRatio };
const gui = new GUI({ title: 'VK debug' });
const ui = {
  iris: 'hazel',
  seed: 1,
  manualBlink: 0,
  smoke: 1,
  smokeSpeed: 1,
  shafts: 1,
  bloom: bloom.intensity,
  exposure: 1,
  stimulate: () => sim.stimulate(),
  blink: () => sim.blinkNow(),
  human: () => applyProfile({ latency: 0.3, blushGain: 0.55, flutter: 0.012, dilationGain: 0.2, bpmGain: 28 }),
  basicReplicant: () => applyProfile({ latency: 1.3, blushGain: 0.06, flutter: 0.002, dilationGain: 0.07, bpmGain: 6 }),
  advancedReplicant: () => applyProfile({ latency: 0.55, blushGain: 0.38, flutter: 0.008, dilationGain: 0.16, bpmGain: 20 }),
};
function applyProfile(p: Partial<typeof sim.params>): void {
  Object.assign(sim.params, p);
  gui.controllersRecursive().forEach((c) => c.updateDisplay());
}

const fEye = gui.addFolder('Eye');
fEye.add(ui, 'iris', Object.keys(IRIS_PRESETS)).onChange((v: string) => eye.setPreset(v));
fEye.add(ui, 'seed', 0, 50, 0.1).onChange((v: number) => { eye.material.uniforms.uSeed.value = v; });
fEye.add(sim.params, 'pupilBase', 0.15, 0.7, 0.005);
fEye.add(sim.params, 'flutter', 0, 0.05, 0.001);
fEye.add(sim.params, 'gazeWander', 0, 0.15, 0.005);
fEye.add(sim.params, 'autoBlink');
fEye.add(ui, 'manualBlink', 0, 1, 0.01).onChange((v: number) => sim.setManualBlink(v));
fEye.add(ui, 'blink');

const fResp = gui.addFolder('Response');
fResp.add(ui, 'stimulate').name('stimulate (space)');
fResp.add(sim.params, 'latency', 0.1, 2, 0.01);
fResp.add(sim.params, 'dilationGain', 0, 0.4, 0.005);
fResp.add(sim.params, 'blushBase', 0, 1, 0.01);
fResp.add(sim.params, 'blushGain', 0, 1, 0.01);
fResp.add(sim.params, 'bpmBase', 45, 130, 1);
fResp.add(sim.params, 'bpmGain', 0, 60, 1);
fResp.add(sim.params, 'respRate', 6, 30, 1);
fResp.add(ui, 'human').name('profile: human');
fResp.add(ui, 'basicReplicant').name('profile: basic replicant');
fResp.add(ui, 'advancedReplicant').name('profile: advanced replicant');

const fAtmo = gui.addFolder('Atmosphere');
fAtmo.add(ui, 'smoke', 0, 3, 0.01);
fAtmo.add(ui, 'smokeSpeed', 0, 4, 0.01);
fAtmo.add(ui, 'shafts', 0, 3, 0.01);
fAtmo.add(ui, 'bloom', 0, 3, 0.01).onChange((v: number) => { bloom.intensity = v; });
fAtmo.add(ui, 'exposure', 0.3, 2.5, 0.01).onChange((v: number) => { renderer.toneMappingExposure = v; });
fAtmo.add(ui2, 'autoResolution');
fAtmo.add(ui2, 'pixelRatio', 0.6, MAX_RATIO, 0.01).listen().onChange((v: number) => { pixelRatio = v; resize(); });
fAtmo.close();

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !(e.target instanceof HTMLInputElement)) {
    e.preventDefault();
    sim.stimulate();
  }
});

// ---------- adaptive resolution ----------
// Render as sharp as the GPU can sustain. The fastest frame pace seen so far is
// taken as the display's own limit (some displays and embedded panes cap at 30 or
// 60 Hz), and the pixel ratio climbs until frames start falling behind that pace.
let frameAcc = 0, frameCount = 0, lastStamp = performance.now(), settle = 3;
let bestPace = Infinity, ceiling = MAX_RATIO, ceilingUntil = 0, lastMove = 0;
function adaptResolution(): void {
  const now = performance.now();
  frameAcc += Math.min(now - lastStamp, 250);
  lastStamp = now;
  if (++frameCount < 20) return;
  const avg = frameAcc / frameCount;
  frameAcc = 0;
  frameCount = 0;
  if (!ui2.autoResolution || document.hidden) return;
  if (settle > 0) { settle--; return; }
  if (avg > 4) bestPace = Math.min(bestPace, avg);
  if (now > ceilingUntil) ceiling = MAX_RATIO;
  let next = pixelRatio;
  if (avg > bestPace * 1.3) {
    if (lastMove > 0) { ceiling = pixelRatio * 0.88; ceilingUntil = now + 30000; }   // that step up was too much
    next = Math.max(0.6, pixelRatio * 0.86);
    lastMove = -1;
  } else if (avg < bestPace * 1.12 && pixelRatio < Math.min(MAX_RATIO, ceiling) - 0.01) {
    next = Math.min(MAX_RATIO, ceiling, pixelRatio * 1.12);
    lastMove = 1;
  } else {
    lastMove = 0;
  }
  if (Math.abs(next - pixelRatio) > 0.01) {
    pixelRatio = next;
    ui2.pixelRatio = next;
    settle = 2;
    resize();
  }
}

// ---------- loop ----------
const clock = new THREE.Clock();
let smokeTime = 0;
let frameIndex = 0;
function frame(): void {
  adaptResolution();
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  sim.update(dt);
  const bio = sim.bio;

  const eu = eye.material.uniforms;
  eu.uTime.value = t;
  eu.uPupil.value = bio.pupil;
  eu.uBlink.value = bio.blink;
  eu.uBlush.value = bio.blush;
  (eu.uGaze.value as THREE.Vector2).set(bio.gazeX, bio.gazeY);
  eye.render(renderer);

  readouts.update(dt, bio);
  machine.update(t, bio);

  smokeTime += dt * ui.smokeSpeed;
  smokeLayers.forEach((l, i) => {
    const u = l.uniforms;
    u.uTime.value = smokeTime;
    u.uDensity.value = smokeBase[i] * ui.smoke;
    u.uShafts.value = shaftBase[i] * ui.shafts;
  });
  // smoke drifts slowly: refresh one layer per frame
  smokeLayers[frameIndex++ % smokeLayers.length].render(renderer);

  // slow handheld drift
  camera.position.set(0.3 + 0.14 * Math.sin(t * 0.11), 2.05 + 0.05 * Math.sin(t * 0.17 + 1.0), CAM_DIST);
  camera.lookAt(lookAt);

  composer.render(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// handles for console tuning during development
Object.assign(window, { vk: { sim, eye, machine, camera, renderer, composer, smokeLayers, ui, ui2, gui } });
