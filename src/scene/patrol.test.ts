import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { seededRng } from '../sim/rng';
import { PATROL, designs, patrol } from './craft';
import { EYE, PATROLS, Traffic } from './Traffic';
import { WINDOW } from './windowPattern';

type Flying = { lamps: Array<{ flash: number; phase: number; mesh: THREE.Mesh }>; length: number; near: boolean };
const flying = (traffic: Traffic) => (traffic as unknown as { craft: Flying[] }).craft;

describe('a police flyer', () => {
  it('is a craft of its own: wheels carried out ahead of it, glass over its front half, a bar of lamps on the roof', () => {
    const quiet = patrol(false);
    quiet.body.computeBoundingBox();
    const box = quiet.body.boundingBox!;
    // longer than any of the ordinary craft, for the wheels out in front
    expect(quiet.length).toBeGreaterThan(Math.max(...designs().map((d) => d.length)));
    expect(box.max.x - box.min.x).toBeGreaterThan(3.6);
    expect(box.max.x - box.min.x).toBeLessThanOrEqual(quiet.length + 0.2);
    // the front wheels stand further forward than the nose of the body by a good half of the body's own half-length
    expect(box.max.x).toBeGreaterThan(2.2);
    expect(box.min.x).toBeGreaterThan(-1.7);
    // as wide as it is across the wheels, and low
    expect(box.max.z).toBeCloseTo(-box.min.z, 3);
    expect(box.max.y - box.min.y).toBeLessThan(0.45 * (box.max.x - box.min.x));
    // it has the lamps any craft has: head, tail, a marker
    expect(quiet.lamps.length).toBeGreaterThanOrEqual(3);
    expect(quiet.lamps.every((l) => !l.flash)).toBe(true);
  });

  it('on a call, has a red lamp and a blue one on its roof that take turns, and a white one between them', () => {
    const quiet = patrol(false),
      onCall = patrol(true);
    const beacons = onCall.lamps.filter((l) => l.flash);
    expect(onCall.lamps.length - quiet.lamps.length).toBe(beacons.length);
    expect(beacons).toHaveLength(3);
    const [red, blue, white] = beacons;
    expect(red.color[0]).toBeGreaterThan(5 * red.color[2]);
    expect(blue.color[2]).toBeGreaterThan(5 * blue.color[0]);
    expect(Math.min(...white.color) / Math.max(...white.color)).toBeGreaterThan(0.75);
    // the two take turns: half a flash apart, at one pace
    expect(red.flash).toBe(PATROL.flashes);
    expect(blue.flash).toBe(PATROL.flashes);
    expect(Math.abs((blue.phase ?? 0) - (red.phase ?? 0))).toBeCloseTo(Math.PI, 9);
    // (a lamp is lit for the part of its turn where the sine of it stands over 0.2: the two are never lit together)
    for (let t = 0; t < 1; t += 0.01) {
      const lit = (phase: number) => Math.sin(t * 2 * Math.PI + phase) > 0.2;
      expect(lit(red.phase!) && lit(blue.phase!)).toBe(false);
    }
    // two or three times a second: a beacon, not a flicker
    expect(PATROL.flashes).toBeGreaterThan(1.5);
    expect(PATROL.flashes).toBeLessThan(4);
    // and all of them are up on the roof
    for (const l of beacons) expect(l.at[1]).toBeGreaterThan(0.6);
  });

  it("has lamps that are seen from all round, and are far brighter than an ordinary craft's", () => {
    const onCall = patrol(true);
    const ordinary = Math.max(...designs().flatMap((d) => d.lamps.map((l) => Math.max(...l.color))));
    const beacons = onCall.lamps.filter((l) => l.flash === PATROL.flashes);
    for (const l of beacons) {
      expect(l.round).toBe(true);
      expect(Math.max(...l.color)).toBeGreaterThan(3 * ordinary);
    }
    // its headlamps too: coming on, they are what is seen of it, one in each wheel's housing and far apart
    const head = onCall.lamps[0];
    expect(head.round).toBe(true);
    expect(head.at[0]).toBeGreaterThan(2.2);
    expect(Math.abs(head.at[2])).toBeGreaterThan(0.4);
    expect(Math.min(...head.color)).toBeGreaterThan(1.5 * Math.min(...designs()[0].lamps[0].color));
    // (and in the air, a lamp that is seen from all round faces no one way: its glare is not put out for being seen from ahead)
    const traffic = new Traffic(seededRng(3));
    traffic.density = 0;
    expect(traffic.sendPatrol(true, 'pass')).toBe(true);
    const it = flying(traffic)[flying(traffic).length - 1] as unknown as {
      lamps: Array<{ flash: number; faces: number }>;
    };
    for (const l of it.lamps.filter((x) => x.flash === PATROL.flashes)) expect(l.faces).toBe(0);
  });

  it('comes by every couple of minutes, of its own accord, and only sometimes with its lamps going', () => {
    expect(PATROLS.every[0]).toBeGreaterThanOrEqual(60);
    expect(PATROLS.every[1]).toBeLessThanOrEqual(240);
    expect(PATROLS.onCall).toBeGreaterThan(0.2);
    expect(PATROLS.onCall).toBeLessThan(0.7);
    expect(PATROLS.pass + PATROLS.arrives).toBeLessThan(0.9); // (some go away into the distance)
    const length = patrol(false).length;
    let police = 0,
      onCall = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const traffic = new Traffic(seededRng(seed));
      const seen = new Set<Flying>();
      for (let t = 0; t < 900; t += 1 / 20) {
        traffic.update(1 / 20);
        for (const c of flying(traffic)) {
          if (seen.has(c) || c.length !== length) continue;
          seen.add(c);
          police++;
          if (c.lamps.some((l) => l.flash === PATROL.flashes)) onCall++;
        }
      }
    }
    // six quarters of an hour: some thirty to seventy of them
    expect(police).toBeGreaterThan(25);
    expect(police).toBeLessThan(80);
    expect(onCall).toBeGreaterThan(0.3 * police);
    expect(onCall).toBeLessThan(0.9 * police);
    // and none at all in an empty sky
    const empty = new Traffic(seededRng(2));
    empty.density = 0;
    for (let t = 0; t < 400; t += 1 / 10) empty.update(1 / 10);
    expect(flying(empty).some((c) => c.length === length)).toBe(false);
  }, 120000);

  it('never goes by in a straight line, and is slow enough before the window for its lamps to be watched', () => {
    type Pathed = Flying & { path: THREE.CatmullRomCurve3; duration: number; root: THREE.Group };
    for (const flight of ['pass', 'arrive', 'depart'] as const) {
      for (let seed = 1; seed <= 5; seed++) {
        const traffic = new Traffic(seededRng(seed));
        traffic.density = 0;
        expect(traffic.sendPatrol(true, flight)).toBe(true);
        const it = flying(traffic)[flying(traffic).length - 1] as Pathed;
        // (not one of the smeared ones that tear past: it is drawn once, solid)
        expect(it.near).toBe(false);
        // its heading swings through a good angle over the flight: it is seen from more than one side
        const from = it.path.getTangent(0.02),
          mid = it.path.getTangent(0.5),
          to = it.path.getTangent(0.98);
        const swings = Math.max(from.angleTo(mid), mid.angleTo(to), from.angleTo(to));
        expect(swings).toBeGreaterThan(flight === 'pass' ? 0.5 : 0.9);
        // how long it is in front of the window, as the examiner has it (and how near it comes)
        let inWindow = 0,
          nearest = Infinity,
          furthest = 0;
        const at = new THREE.Vector3();
        const steps = 600;
        for (let i = 0; i <= steps; i++) {
          it.path.getPoint(i / steps, at);
          const beyond = WINDOW.z - at.z;
          nearest = Math.min(nearest, beyond);
          furthest = Math.max(furthest, beyond);
          const k = (EYE.z - WINDOW.z) / (EYE.z - at.z);
          const u = (EYE.x + (at.x - EYE.x) * k - WINDOW.x) / WINDOW.half;
          if (Math.abs(u) < 1) inWindow += it.duration / steps;
        }
        // two seconds and more: five turns of its lamps (an ordinary speeder is across in half a second)
        expect(inWindow).toBeGreaterThan(2);
        expect(inWindow * PATROL.flashes).toBeGreaterThan(5);
        expect(nearest).toBeGreaterThan(3);
        expect(nearest).toBeLessThan(6);
        if (flight === 'pass') expect(furthest).toBeLessThan(16);
        else expect(furthest).toBeGreaterThan(60);
        // out of the distance it comes head on: at the start it is flying straight at the window, not across it
        // (at whoever is looking out of it, that is: the examiner sits to one side of the window)
        const toward = (t: number) => new THREE.Vector3().copy(EYE).sub(it.path.getPoint(t)).normalize();
        if (flight === 'arrive') expect(from.dot(toward(0.02))).toBeGreaterThan(0.97);
        if (flight === 'depart') expect(to.dot(toward(0.98))).toBeLessThan(-0.97);
        // going away, its lamps are going whether it was asked for them or not
        if (flight === 'depart') {
          const quiet = new Traffic(seededRng(seed));
          quiet.density = 0;
          expect(quiet.sendPatrol(false, 'depart')).toBe(true);
          expect(flying(quiet)[flying(quiet).length - 1].lamps.some((l) => l.flash === PATROL.flashes)).toBe(true);
        }
      }
    }
  });

  it('can be sent for, lamps going or not, and leaves the rest of the sky as it would have been', () => {
    for (const lit of [true, false]) {
      const traffic = new Traffic(seededRng(5));
      traffic.density = 0;
      const before = flying(traffic).length;
      expect(traffic.sendPatrol(lit, 'pass')).toBe(true);
      const craft = flying(traffic);
      expect(craft.length).toBe(before + 1);
      const it = craft[craft.length - 1];
      expect(it.length).toBe(patrol(false).length);
      expect(it.lamps.some((l) => l.flash === PATROL.flashes)).toBe(lit);
      if (lit) {
        // its red and blue begin half a turn apart, as they were told to (every other lamp out there begins where it likes)
        const turns = it.lamps.filter((l) => l.flash === PATROL.flashes).map((l) => l.phase);
        expect(new Set(turns.map((p) => p.toFixed(6))).size).toBe(2);
      }
    }
    // the police draw on numbers of their own: with or without one sent, the next ordinary craft is the same
    const lengths = (send: boolean) => {
      const traffic = new Traffic(seededRng(9));
      const before = new Set(flying(traffic));
      if (send) traffic.sendPatrol(true, 'depart');
      const mine = new Set(flying(traffic));
      for (let t = 0; t < 20; t += 1 / 20) traffic.update(1 / 20);
      return flying(traffic)
        .filter((c) => !mine.has(c) || before.has(c))
        .map((c) => c.length)
        .slice(0, 3);
    };
    expect(lengths(true).slice(0, 2)).toEqual(lengths(false).slice(0, 2));
  });
});
