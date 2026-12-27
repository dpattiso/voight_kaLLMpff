import * as THREE from 'three';
import type { EditorCamera } from '../scene/editorCamera';
import { EXAMINER, MACHINE } from '../scene/layout';
import type { EyeRenderer } from '../eye/EyeRenderer';
import type { Interview } from '../game/Interview';
import type { Hud } from '../game/ui';
import type { View } from '../game/ui';
import type { Traffic } from '../scene/Traffic';
import type { Puff } from '../scene/Breath';
import type { SubjectSim } from '../sim/SubjectSim';
import type { SubjectProfile } from '../sim/model';
import { SHOTS } from './trailer';

// The film director: plays the game's own shots, by name, for taking films of it.
//
// A shot says who is in the chair, which view it is seen from, and what happens when. Everything in it is the
// game doing what it does: the director only sits somebody down, holds the camera, and gives the cues. No
// model is asked anything. It is there with ?debug&demo (as vk.demo), and is no part of the game as played.

/** What of the game the director has hold of (the page's own vk: see the end of main.ts). */
export interface Stage {
  sim: SubjectSim;
  eye: EyeRenderer;
  hud: Hud;
  interview: Interview;
  traffic: Traffic;
  resolution: { enabled: boolean; set(ratio: number): void };
  readouts: { lock: boolean };
  setView(to: View, zoom?: number): boolean;
  stimulate(intensity: number): void;
  puff(kind?: Puff, aim?: 'aside' | 'lens'): void;
  glass: {
    scope(zoom: number, x?: number, y?: number): void;
    monitor(zoom: number, x?: number, y?: number): void;
    soft(by: number): void;
    /** A real lens, so far from the iris, that takes in so much for each unit it is off; or, with nothing given, the scope's own. */
    lens(off?: number, wide?: number, eyepiece?: number): void;
    /** Hold their eye dead on the lens. */
    hold(on: boolean): void;
    settle(): void;
    camera: EditorCamera;
  };
}

/** Which of the examiner's panels are in the picture: none, the subject's file, the box a question is typed in, what is said, or all of them. */
export type Panels = 'none' | 'file' | 'type' | 'talk' | 'all';

export interface Shot {
  /** Who is in the chair, by the name on their file, and what they are this time. */
  who: string;
  subject?: Partial<SubjectProfile>;
  /** How hard a subject: it sets how much the machine reads out. */
  level?: number;
  smokes?: boolean;
  view: View;
  zoom?: number;
  panels?: Panels;
  /** How long it is let run before it is filmed, and how long it is filmed for, in seconds. */
  before: number;
  lasts: number;
  /** What happens, and when: seconds from the first picture filmed (less than nothing: before it). */
  cues?: ReadonlyArray<readonly [number, (stage: Stage) => void]>;
  /** Done for every picture. t: seconds from the first one filmed. k: how far through the shot, 0 .. 1. */
  each?: (stage: Stage, t: number, k: number) => void;
}

const STYLE = `
  body[data-demo] #modal, body[data-demo] #opening, body[data-demo] .vk-menubar, body[data-demo] .notice { display: none !important; }
  body[data-demo='none'] #hud, body[data-demo='none'] #hud * { visibility: hidden !important; }
  body[data-demo='file'] #console, body[data-demo='type'] #dossier, body[data-demo='talk'] #dossier { display: none !important; }
  body[data-demo='file'] #dossier { transform: scale(1.5); transform-origin: top left; left: 3vw !important; top: 7vh !important; }
  body[data-demo='type'] #cards, body[data-demo='talk'] #cards, body[data-demo] #talk > .head button, body[data-demo] #acts,
  body[data-demo='type'] #transcript, body[data-demo='talk'] #ask { display: none !important; }
  body[data-demo='type'] #console, body[data-demo='talk'] #console {
    display: block !important; left: 50% !important; right: auto !important; width: 520px !important; height: auto !important;
    min-height: 0 !important; bottom: 5vh !important; transform: translateX(-50%) scale(1.7); transform-origin: bottom center;
  }
`;

// The camera only ever looks the two ways the game itself does: from the examiner's seat straight across the
// table, or square on to the machine. A shot may stand nearer, and may move slowly across or up and down; it is
// never turned to look at anything.
const ACROSS_THE_TABLE = new THREE.Vector3(0.15, 1.05, 0).sub(EXAMINER).normalize();
const AT_THE_MACHINE = new THREE.Vector3(-Math.sin(MACHINE.turn), 0, -Math.cos(MACHINE.turn));

/** Stand the camera here in the room, looking the way the examiner does. */
export const faceOn = (stage: Stage, x: number, y: number, z: number): void => {
  const from = new THREE.Vector3(x, y, z);
  stage.glass.camera.take(from, from.clone().add(ACROSS_THE_TABLE));
};
/** Stand it square on to the machine: so far along its front from the middle of its screen, so high, and so far off. */
export const squareOn = (stage: Stage, along: number, y: number, off: number): void => {
  const from = new THREE.Vector3(along, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), MACHINE.turn).add(MACHINE.at);
  from.addScaledVector(AT_THE_MACHINE, -off).setY(y);
  stage.glass.camera.take(from, from.clone().add(AT_THE_MACHINE));
};

export class Director {
  readonly shots = SHOTS;
  private playing = 0;

  constructor(private readonly stage: Stage) {
    document.head.append(Object.assign(document.createElement('style'), { textContent: STYLE }));
  }

  /** Set a shot up and start it: it is ready to be filmed after its `before`. Says how long that is, and how long it lasts. */
  cue(name: string): { before: number; lasts: number } {
    const shot = SHOTS[name];
    if (!shot) throw new Error(`there is no shot called ${name}`);
    const { stage } = this;
    const mine = ++this.playing;
    document.body.dataset.demo = shot.panels ?? 'none';
    stage.resolution.enabled = false;
    stage.resolution.set(window.devicePixelRatio);
    stage.interview.newRound(
      shot.level ?? 9,
      shot.subject ?? { nature: 'human' },
      shot.smokes ?? false,
      'leave',
      shot.who,
    );
    stage.eye.reticle = false;
    stage.glass.camera.release();
    stage.traffic.clearSky();
    const box = document.querySelector<HTMLInputElement>('#ask input');
    if (box) box.value = '';
    for (const b of document.querySelectorAll<HTMLElement>('#hud button.verdict')) b.style.removeProperty('background');
    stage.setView(shot.view, shot.zoom);
    stage.glass.soft(0);
    stage.glass.lens();
    stage.glass.hold(false);
    stage.glass.settle();
    const began = performance.now() + shot.before * 1000;
    const cues = [...(shot.cues ?? [])].sort((a, b) => a[0] - b[0]);
    const step = () => {
      if (mine !== this.playing) return;
      const t = (performance.now() - began) / 1000;
      while (cues.length && cues[0][0] <= t) cues.shift()?.[1](stage);
      shot.each?.(stage, t, Math.min(1, Math.max(0, t / shot.lasts)));
      requestAnimationFrame(step);
    };
    step();
    return { before: shot.before, lasts: shot.lasts };
  }

  /** Play a shot round and round, to be looked at. */
  play(name: string): void {
    const { before, lasts } = this.cue(name);
    const mine = this.playing;
    setTimeout(() => mine === this.playing && this.play(name), (before + lasts) * 1000);
  }
}
