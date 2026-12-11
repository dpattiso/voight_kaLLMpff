import { describe, expect, it } from 'vitest';
import { seededRng } from '../sim/rng';
import { CORRIDOR_LEVEL, FOOTSTEP_THROUGH_DOOR, TUBE_HUM, VOICE_THROUGH_DOOR, tubeHum } from '../audio/Ambience';
import { crtFragment } from '../crt/crtMaterial';
import * as THREE from 'three';
import { eyeFragmentCinematic } from '../eye/eyeShader';
import { Corridor, DOOR, EVERY, GAIT, HEARD, PAIRS, SHADE_LETS, fromAlong, type Heard } from './Corridor';
import {
  EXAMINER,
  WINDOW_CENTRE,
  fromTheSeat,
  inTheEyesPicture,
  placeInTheEyesPicture,
  wayInTheEyesPicture,
} from './layout';

/** Run the corridor for a while and keep everything heard, with when. */
function listen(corridor: Corridor, seconds: number, fps = 60) {
  const heard: Array<Heard & { at: number }> = [];
  for (let i = 0; i < seconds * fps; i++) for (const h of corridor.update(1 / fps)) heard.push({ ...h, at: i / fps });
  return heard;
}

/** The same, but only until those who were sent have gone by (and before anybody else comes along). */
function listenToThese(corridor: Corridor, fps = 60) {
  const heard: Array<Heard & { at: number }> = [];
  const sent = corridor.walkers.length;
  for (let i = 0; corridor.passed < sent && i < 60 * fps; i++)
    for (const h of corridor.update(1 / fps)) heard.push({ ...h, at: i / fps });
  return heard;
}

describe('the door behind the examiner', () => {
  const centre = new THREE.Vector3(DOOR.x, (DOOR.bottom + DOOR.top) / 2, (DOOR.near + DOOR.far) / 2);

  it('is where the examiner cannot see it and the subject’s eye can: behind the examiner’s left shoulder', () => {
    // behind the examiner, who looks the other way, and off to their left
    expect(DOOR.near).toBeGreaterThan(EXAMINER.z);
    expect(DOOR.x).toBeLessThan(EXAMINER.x - 15);
    // round to the subject's left, in front of the plane of their face: not behind their head, where no eye could mirror it
    const seen = fromTheSeat(centre);
    expect(seen.z).toBeGreaterThan(0);
    expect(seen.x).toBeLessThan(0);
    const round = (Math.atan2(-seen.x, seen.z) * 180) / Math.PI;
    expect(round).toBeGreaterThan(55);
    expect(round).toBeLessThan(85);
    // in the eye's picture that is the right: the far side of the cornea from the window, which is on the left
    expect(placeInTheEyesPicture(centre).x).toBeGreaterThan(0);
    expect(inTheEyesPicture(WINDOW_CENTRE).x).toBeLessThan(0);
    expect(wayInTheEyesPicture(new THREE.Vector3(0, 1, 0)).y).toBeCloseTo(1, 6);
  });

  it('has a pane tall enough to take in a head, and a thin shade drawn down over all but a strip at its foot', () => {
    // the tallest walker's head is under the top of the glass
    expect(DOOR.top).toBeGreaterThan(10.6 + 0.5);
    expect(DOOR.bottom - DOOR.floor).toBeGreaterThan(8); // (its foot about a metre above the floor)
    // the shade leaves only a slit of the pane bare (a hand's breadth), lets through about a third of the light, and shows nothing
    expect(DOOR.hem * (DOOR.top - DOOR.bottom)).toBeGreaterThan(0.8);
    expect(DOOR.hem * (DOOR.top - DOOR.bottom)).toBeLessThan(1.6);
    expect(SHADE_LETS).toBeCloseTo(0.3, 2);
    expect(eyeFragmentCinematic).toContain('float through = mix(uDoorShade.y, 1.0 - 0.85 * hidden, bare);');
  });

  it('is mirrored in the eye where it stands, with whoever is passing as a walking figure, heavily blurred', () => {
    expect(eyeFragmentCinematic).toContain('uniform vec4 uPassing[2];');
    expect(eyeFragmentCinematic).toContain(
      'float hidden = max(walking(q, uPassing[0], uBuilds[0]), walking(q, uPassing[1], uBuilds[1]));',
    );
    // a body with flesh on it (its parts run into one another), legs that stride and arms that swing against them
    expect(eyeFragmentCinematic).toContain('float joined(float a, float b, float k)');
    // (and the legs do not swing like pendulums: the foot is on the floor for most of its round, and thrown forward in the rest)
    expect(eyeFragmentCinematic).toContain('float round = fract(who.z + 0.5 * float(i));');
    expect(eyeFragmentCinematic).toContain('if (round < 0.62) {');
    expect(eyeFragmentCinematic).toContain('float upper = -0.40 * cos(6.2831853 * round - 0.35);');
    // they are close against the glass, and loom in it
    const looms = Number(/const float PASSER_LOOMS = ([\d.]+);/.exec(eyeFragmentCinematic)![1]);
    expect(looms).toBeGreaterThan(1.2);
    // and not all built alike: some stout, with a belly that goes before them, and some in a long coat
    expect(eyeFragmentCinematic).toContain('float belly = max(stout - 1.0, 0.0);');
    expect(eyeFragmentCinematic).toContain('if (build.y > 0.5) {');
    // the frosting smears it by more than a limb is thick
    const frosted = Number(/const float FROSTED = ([\d.]+);/.exec(eyeFragmentCinematic)![1]);
    expect(frosted).toBeGreaterThan(2);
    // and it is not in the tubes' glass any more, where it lay over the eye's picture
    expect(crtFragment).not.toContain('uPassing');
  });
});

describe('who goes past the door', () => {
  it('is nobody for the first few seconds, and then somebody now and then, one at a time or two', () => {
    const corridor = new Corridor(seededRng(4));
    expect(listen(corridor, 7)).toHaveLength(0);
    listen(corridor, 60 * 30);
    // half an hour: one every 22 to 80 seconds, less the time each takes to go by
    expect(corridor.passed).toBeGreaterThan((60 * 30) / (EVERY[1] + 25));
    expect(corridor.passed).toBeLessThan((60 * 30) / EVERY[0] + 40);
    expect(PAIRS.meet + PAIRS.together).toBeLessThan(0.5);
  });

  it('crosses the pane from one end to the other, at a walk, striding', () => {
    const corridor = new Corridor(seededRng(9));
    corridor.send();
    const xs: number[] = [];
    const strides: number[] = [];
    for (let i = 0; corridor.passed < 1 && i < 60 * 60; i++) {
      corridor.update(1 / 60);
      const [who] = corridor.inThePane();
      if (who[3] !== 0) {
        xs.push(who[0]);
        strides.push(who[2]);
        // tall enough to show in the pane, and no taller than a person
        expect(who[1]).toBeGreaterThan(DOOR.bottom + 4);
        expect(who[1]).toBeLessThan(DOOR.top);
        expect(Math.abs(who[3])).toBe(1);
        expect(who[2]).toBeGreaterThanOrEqual(0);
        expect(who[2]).toBeLessThan(1);
      }
    }
    // by the pane for a second or two, going steadily one way right past it
    expect(xs.length).toBeGreaterThan(40);
    expect(xs.length).toBeLessThan(140);
    const way = Math.sign(xs[xs.length - 1] - xs[0]);
    for (let i = 1; i < xs.length; i++) expect(Math.sign(xs[i] - xs[i - 1])).toBe(way);
    const half = (DOOR.far - DOOR.near) / 2;
    expect(Math.min(...xs)).toBeLessThan(-half);
    expect(Math.max(...xs)).toBeGreaterThan(half);
    // and their legs go as they do: a whole stride or more while they are in sight, without a jump in it
    let turned = 0;
    for (let i = 1; i < strides.length; i++) {
      const on = (strides[i] - strides[i - 1] + 1) % 1;
      expect(on).toBeLessThan(0.05);
      turned += on;
    }
    expect(turned).toBeGreaterThan(0.9);
    // and gone afterwards
    expect(corridor.walkers).toHaveLength(0);
    expect(corridor.passed).toBe(1);
  });

  it('is heard coming, loudest at the door, and going: about two steps a second', () => {
    const corridor = new Corridor(seededRng(21));
    corridor.send();
    const steps = listenToThese(corridor).filter((h) => h.kind === 'step');
    expect(steps.length).toBeGreaterThan(18);
    const span = steps[steps.length - 1].at - steps[0].at;
    expect(steps.length / span).toBeGreaterThan(1.5);
    expect(steps.length / span).toBeLessThan(2.2);
    // quiet at first, loud in the middle, quiet at the end; and it moves from one side to the other
    const loudest = steps.reduce((a, b) => (b.loud > a.loud ? b : a));
    expect(steps[0].loud).toBeLessThan(0.15);
    expect(steps[steps.length - 1].loud).toBeLessThan(0.15);
    expect(loudest.loud).toBeGreaterThan(0.6);
    // all of it from the left, where the door is, a little more to the front or the back as they go along
    for (const step of steps) {
      expect(step.pan).toBeLessThan(-0.35);
      expect(step.pan).toBeGreaterThan(-0.85);
    }
    expect(Math.abs(steps[0].pan - steps[steps.length - 1].pan)).toBeGreaterThan(0.2);
    // one walker alone says nothing
    expect(listen(new Corridor(seededRng(21)), 5).filter((h) => h.kind === 'talk')).toHaveLength(0);
    expect(fromAlong(0)).toBe(1);
    expect(fromAlong(HEARD)).toBe(0);
  });

  it('walks, and does not glide: checked and sent on again with every step, sinking and rising, no two steps alike', () => {
    const corridor = new Corridor(seededRng(12));
    corridor.send();
    const walker = corridor.walkers[0];
    Object.assign(walker, { x: -3 * walker.going });
    const speeds: number[] = [];
    const tops: Array<{ step: number; top: number }> = [];
    const stepTimes: number[] = [];
    let last = walker.x,
      strides = walker.strides,
      since = 0;
    for (let i = 0; i < 240 && corridor.walkers.includes(walker); i++) {
      corridor.update(1 / 120);
      speeds.push(Math.abs(walker.x - last) * 120);
      last = walker.x;
      since += 1 / 120;
      if (walker.strides !== strides) {
        stepTimes.push(since);
        since = 0;
        strides = walker.strides;
      }
      const [seen] = corridor.inThePane();
      if (seen[3] !== 0) tops.push({ step: walker.step, top: seen[1] });
    }
    // within a step the speed goes well above and well below its mean, and never backward
    const mean = speeds.reduce((a, b) => a + b, 0) / speeds.length;
    expect(Math.max(...speeds)).toBeGreaterThan(mean * (1 + 0.8 * GAIT.surge));
    expect(Math.min(...speeds)).toBeLessThan(mean * (1 - 0.8 * GAIT.surge));
    expect(Math.min(...speeds)).toBeGreaterThan(0);
    // lowest as the heel comes down, highest over the standing leg
    const low = tops.filter((t) => t.step < 0.08 || t.step > 0.92).map((t) => t.top);
    const high = tops.filter((t) => Math.abs(t.step - 0.5) < 0.08).map((t) => t.top);
    expect(low.length).toBeGreaterThan(0);
    expect(high.length).toBeGreaterThan(0);
    expect(Math.min(...high) - Math.max(...low)).toBeGreaterThan(0.6 * GAIT.dip);
    // and the steps are not all one length (the first is a part step, and is left out)
    const whole = stepTimes.slice(1);
    expect(whole.length).toBeGreaterThanOrEqual(2);
    expect(Math.max(...whole) - Math.min(...whole)).toBeGreaterThan(0.004);
  });

  it('is not built like the next one: slight, ordinary or stout, and half of them in a long coat', () => {
    const corridor = new Corridor(seededRng(77));
    const builds: number[] = [];
    let coats = 0;
    for (let i = 0; i < 300; i++) {
      corridor.send();
      const walker = corridor.walkers[corridor.walkers.length - 1];
      builds.push(walker.stout);
      if (walker.coat) coats++;
      expect(walker.stout).toBeGreaterThanOrEqual(0.85);
      expect(walker.stout).toBeLessThanOrEqual(1.5);
    }
    expect(builds.filter((b) => b > 1.2).length / builds.length).toBeGreaterThan(0.15);
    expect(builds.filter((b) => b < 0.95).length / builds.length).toBeGreaterThan(0.15);
    expect(coats / builds.length).toBeGreaterThan(0.35);
    expect(coats / builds.length).toBeLessThan(0.65);
    // and whoever draws them is told
    const one = new Corridor(seededRng(5));
    one.send();
    Object.assign(one.walkers[0], { x: 0, stout: 1.4, coat: true });
    const [who, nobody] = one.inThePane();
    expect(who.slice(4)).toEqual([1.4, 1]);
    expect(nobody).toEqual([0, 0, 0, 0, 1, 0]);
  });

  it('has two who meet by the door say a word as they pass, once, near it', () => {
    const corridor = new Corridor(seededRng(33));
    corridor.send('meet');
    expect(corridor.walkers).toHaveLength(2);
    expect(corridor.walkers[0].going).toBe(-corridor.walkers[1].going as -1 | 1);
    const heard = listenToThese(corridor);
    const talk = heard.filter((h) => h.kind === 'talk');
    expect(talk).toHaveLength(1);
    expect(talk[0].loud).toBeGreaterThan(0.6);
    // and both sets of footsteps are heard, at once, through the middle of it
    const steps = heard.filter((h) => h.kind === 'step');
    expect(steps.some((s) => s.pan < -0.65 && s.at > talk[0].at + 1)).toBe(true);
    expect(steps.some((s) => s.pan > -0.55 && s.at > talk[0].at + 1)).toBe(true);
    expect(corridor.passed).toBe(2);
  });

  it('has two who come along together talk on and off the whole way', () => {
    const corridor = new Corridor(seededRng(41));
    corridor.send('together');
    const [a, b] = corridor.walkers;
    expect(a.going).toBe(b.going);
    expect(a.speed).toBe(b.speed);
    const talk = listenToThese(corridor).filter((h) => h.kind === 'talk');
    expect(talk.length).toBeGreaterThan(2);
    for (let i = 1; i < talk.length; i++) expect(talk[i].at).toBeGreaterThan(talk[i - 1].at + 1);
  });

  it('is never loud, and is muffled: a shut door stands between it and the room', () => {
    expect(CORRIDOR_LEVEL).toBeLessThan(0.2);
    expect(FOOTSTEP_THROUGH_DOOR).toBeLessThan(700);
    expect(VOICE_THROUGH_DOOR).toBeLessThan(800);
  });
});

describe('the hum of the main screen', () => {
  it('is heard only with the head right up to the glass, and falls away at once', () => {
    // nothing from where the examiner sits, or anywhere short of half way in
    expect(tubeHum(0)).toBe(0);
    expect(tubeHum(0.5)).toBeLessThan(0.01 * TUBE_HUM.loudest);
    // a tenth of itself at three quarters of the way, a third at nine tenths, and all of it only at the glass
    expect(tubeHum(0.75) / TUBE_HUM.loudest).toBeLessThan(0.12);
    expect(tubeHum(0.9) / TUBE_HUM.loudest).toBeGreaterThan(0.3);
    expect(tubeHum(0.9) / TUBE_HUM.loudest).toBeLessThan(0.45);
    expect(tubeHum(1)).toBe(TUBE_HUM.loudest);
    expect(tubeHum(2)).toBe(TUBE_HUM.loudest);
    // and even there it is slight
    expect(TUBE_HUM.loudest).toBeLessThan(0.05);
    // each step in is a bigger step up than the last
    expect(tubeHum(1) - tubeHum(0.9)).toBeGreaterThan(tubeHum(0.9) - tubeHum(0.8));
  });
});
