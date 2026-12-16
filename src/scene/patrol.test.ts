import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { seededRng } from '../sim/rng';
import { type Lamp, PATROL, PATROL_LAMPS, designs, patrol } from './craft';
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

  /** Every lamp of a design as it is fitted: one given off the centre line is on both sides. */
  const fitted = (lamps: Lamp[]) =>
    lamps.flatMap((l) => (l.at[2] === 0 ? [l] : [l, { ...l, at: [l.at[0], l.at[1], -l.at[2]] as Lamp['at'] }]));
  const hue = (c: readonly number[]) =>
    c[0] > 4 * c[2] ? 'red' : c[2] > 4 * c[0] ? 'blue' : c[0] > c[2] * 1.5 ? 'warm' : 'white';

  it('on a call, has five lamps across its roof: red, blue, warm white, blue, red', () => {
    const roof = fitted(patrol(true).lamps)
      .filter((l) => l.at[1] > 0.6)
      .sort((a, b) => a.at[2] - b.at[2]);
    expect(roof.map((l) => hue(l.color))).toEqual(['red', 'blue', 'warm', 'blue', 'red']);
    // in a row from one side to the other, evenly, on the bar
    for (const l of roof) expect(l.at[0]).toBe(PATROL_LAMPS.bar);
    // (the middle one stands fifteen centimetres above the others: the craft is some five metres long, and four units)
    expect(roof[2].at[1] - roof[1].at[1]).toBeCloseTo(PATROL_LAMPS.raised + 0.01, 9);
    expect(PATROL_LAMPS.raised * (5 / 4)).toBeCloseTo(0.15, 9);
    expect(roof[0].at[1]).toBe(roof[1].at[1]);
    for (let i = 1; i < roof.length; i++) expect(roof[i].at[2] - roof[i - 1].at[2]).toBeCloseTo(PATROL_LAMPS.apart, 9);
    expect(4 * PATROL_LAMPS.apart).toBeLessThan(1.3); // (no wider than the craft)
    // the reds and the blues take turns: half a flash apart, at one pace, and never lit together
    const red = roof[0],
      blue = roof[1];
    expect(red.flash).toBe(PATROL.flashes);
    expect(blue.flash).toBe(PATROL.flashes);
    expect(Math.abs((blue.phase ?? 0) - (red.phase ?? 0))).toBeCloseTo(Math.PI, 9);
    for (let t = 0; t < 1; t += 0.01) {
      const lit = (phase: number) => Math.sin(t * 2 * Math.PI + phase) > 0.2;
      expect(lit(red.phase!) && lit(blue.phase!)).toBe(false);
    }
    expect(PATROL.flashes).toBeGreaterThan(1.5);
    expect(PATROL.flashes).toBeLessThan(4);
    // quiet, the roof is dark: the bar is there and nothing on it is lit
    expect(fitted(patrol(false).lamps).some((l) => l.at[1] > 0.6)).toBe(false);
  });

  it('on a call, has a strip of red and blue across it underneath, front and back, dimmer than the roof', () => {
    const lamps = fitted(patrol(true).lamps);
    const under = lamps.filter((l) => l.at[1] < -0.2 && l.flash);
    expect(under).toHaveLength(8);
    for (const front of [true, false])
      for (const side of [1, -1]) {
        const corner = under.filter((l) => l.at[0] > 0 === front && Math.sign(l.at[2]) === side);
        expect(corner.map((l) => hue(l.color)).sort()).toEqual(['blue', 'red']);
        // (the two of a corner take turns, as the roof's do)
        expect(Math.abs(corner[0].phase! - corner[1].phase!)).toBeCloseTo(Math.PI, 9);
      }
    // well apart: the front ones under the nose, the back ones under the tail, out toward either side
    expect(Math.max(...under.map((l) => l.at[0])) - Math.min(...under.map((l) => l.at[0]))).toBeGreaterThan(1.8);
    // each is a strip across it: four in a row from side to side, red, blue, blue, red, and no two further apart than a lamp or so
    for (const front of [true, false]) {
      const strip = under.filter((l) => l.at[0] > 0 === front).sort((a, b) => a.at[2] - b.at[2]);
      expect(new Set(strip.map((l) => l.at[0])).size).toBe(1);
      expect(new Set(strip.map((l) => l.at[1])).size).toBe(1);
      expect(strip.map((l) => hue(l.color))).toEqual(['red', 'blue', 'blue', 'red']);
      for (let i = 1; i < 4; i++) expect(strip[i].at[2] - strip[i - 1].at[2]).toBeLessThan(0.45);
      expect(strip[3].at[2] - strip[0].at[2]).toBeGreaterThan(0.7);
    }
    // dimmer than the roof's, by a good half and more; and smaller
    const roofRed = lamps.find((l) => l.at[1] > 0.6 && hue(l.color) === 'red')!;
    for (const l of under) {
      expect(Math.max(...l.color)).toBeLessThan(0.5 * Math.max(...roofRed.color));
      expect(Math.max(...l.color)).toBeGreaterThan(0.2 * Math.max(...roofRed.color));
      expect(l.size).toBeLessThan(roofRed.size);
      expect(l.round).toBe(true);
    }
    expect(PATROL_LAMPS.under).toBeLessThan(0.5);
    // front and back begin the other way about
    const first = (front: boolean) => under.find((l) => l.at[0] > 0 === front && hue(l.color) === 'red')!.phase!;
    expect(Math.abs(first(true) - first(false))).toBeCloseTo(Math.PI, 9);
    // and none of them when it is not on a call
    expect(fitted(patrol(false).lamps).some((l) => l.flash)).toBe(false);
  });

  it('has one great white headlamp in the middle of its nose, and a warm white lamp on the side of each front wheel', () => {
    for (const onCall of [true, false]) {
      const lamps = fitted(patrol(onCall).lamps);
      const steady = lamps.filter((l) => !l.flash);
      // the headlamp: on the centre line, in the nose between the wheels' arms, the biggest lamp it has, and white
      const head = steady.find((l) => l.at[2] === 0)!;
      expect(head.at[0]).toBeGreaterThan(1.4);
      expect(head.at[0]).toBeLessThan(2.0); // (behind the wheels, which are out ahead of it)
      expect(head.size).toBe(Math.max(...lamps.map((l) => l.size)));
      expect(hue(head.color)).toBe('white');
      expect(Math.min(...head.color)).toBeGreaterThan(25);
      // the wheels': one each side, out at the wheel, on its outer face, warm
      const wheels = steady.filter((l) => l.at[0] > 1.9);
      expect(wheels).toHaveLength(2);
      expect(wheels[0].at[2]).toBe(-wheels[1].at[2]);
      for (const l of wheels) {
        expect(Math.abs(l.at[2])).toBeGreaterThan(0.7);
        expect(hue(l.color)).toBe('warm');
        expect(l.round).toBe(true);
      }
      // (and a red one each side at the tail, as any craft has)
      expect(steady.filter((l) => l.at[0] < -1.4).map((l) => hue(l.color))).toEqual(['red', 'red']);
    }
  });

  it("has lamps that are seen from all round, and are far brighter than an ordinary craft's", () => {
    const onCall = patrol(true);
    const ordinary = Math.max(...designs().flatMap((d) => d.lamps.map((l) => Math.max(...l.color))));
    const roof = onCall.lamps.filter((l) => l.at[1] > 0.6 && l.flash === PATROL.flashes);
    expect(roof).toHaveLength(2);
    for (const l of roof) {
      expect(l.round).toBe(true);
      expect(Math.max(...l.color)).toBeGreaterThan(3 * ordinary);
    }
    // its headlamp too: coming on, it is what is seen of it first
    expect(Math.min(...onCall.lamps[0].color)).toBeGreaterThan(2 * Math.max(...designs()[0].lamps[0].color));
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
    expect(onCall).toBeLessThan(0.95 * police);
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
        // (it goes on past the second window before it is let go: a little further off than it was, at the last)
        if (flight === 'pass') expect(furthest).toBeLessThan(26);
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
        const turns = it.lamps.filter((l) => l.flash === PATROL.flashes).map((l) => l.phase % (2 * Math.PI));
        expect(new Set(turns.map((p) => p.toFixed(4))).size).toBe(2);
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

describe('a police flyer that goes by way of the street', () => {
  it('goes by the window and off down the street the great craft take, or comes up it', async () => {
    const { downTheStreet } = await import('./Traffic');
    const street = downTheStreet();
    const last = street[street.length - 1];
    let away = 0,
      toward = 0;
    // (the police have a run of chances of their own, the same whatever the rest of the traffic has: so one after another)
    const traffic = new Traffic(seededRng(3));
    traffic.density = 0;
    for (let sent = 0; sent < 8; sent++) {
      for (let t = 0; t < 50; t += 1 / 10) traffic.update(1 / 10);
      expect(traffic.sendPatrol(true, 'street')).toBe(true);
      const craft = (traffic as unknown as { craft: Array<{ path: THREE.CatmullRomCurve3; duration: number }> }).craft;
      const it = craft[craft.length - 1];
      const from = it.path.getPoint(0),
        to = it.path.getPoint(1);
      let nearest = Infinity;
      for (let i = 0; i <= 600; i++) nearest = Math.min(nearest, WINDOW.z - it.path.getPoint(i / 600).z);
      // one end of its way is where the street's way ends, far out in the city; the other is by the building
      const startsFar = from.distanceTo(last) < 30,
        endsFar = to.distanceTo(last) < 30;
      expect(startsFar !== endsFar).toBe(true);
      if (endsFar) away++;
      else toward++;
      expect(WINDOW.z - (startsFar ? to : from).z).toBeLessThan(40);
      // and it goes close by the glass on the way
      expect(nearest).toBeLessThan(PATROLS.streetBeyond[1] + 0.5);
      expect(nearest).toBeGreaterThan(2);
      // (slowly enough to be watched: a couple of seconds over each stretch of its way)
      expect(it.duration).toBeGreaterThan(15);
      expect(it.duration).toBeLessThan(45);
    }
    expect(away).toBeGreaterThan(0);
    expect(toward).toBeGreaterThan(0);
    // some of the police go this way, and most do not
    expect(PATROLS.street).toBeGreaterThan(0.05);
    expect(PATROLS.pass + PATROLS.arrives + PATROLS.street).toBeLessThan(0.95);
  });
});
