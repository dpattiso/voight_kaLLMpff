import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { seededRng } from '../sim/rng';
import { CITY, HOARDING } from './City';
import { CITY_WINDOW } from './layout';
import { LightRig } from './LightRig';
import {
  Traffic,
  BARGE_RIDE,
  BETWEEN_CRAFT,
  HAULER_EVERY,
  HAULER_STANDS,
  EYE,
  GLARE_SHEET,
  LAMP_GLARE,
  OUTSIDE_THE_WALL,
  beamVertex,
  glareSeenFrom,
  glareVertex,
  lampGlareVertex,
  BARGE_SWAYS,
  SWAYS,
  STREET,
  downTheStreet,
  fromTheCity,
  inTheCity,
  pastBothWindows,
  STREETS,
  type StreetRoute,
  streetWay,
  LAMP_SEEN,
  lampFacing,
  lampSeen,
} from './Traffic';
import { OUTSIDE_LAYER, WALL, WINDOW } from './windowPattern';

/** Run the traffic for a while and note the most that each thing reached. */
function watch(traffic: Traffic, seconds: number) {
  let shadow = 0,
    boxy = 0,
    size = 0,
    beam = 0,
    most = 0;
  const xs: number[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    traffic.update(1 / 60);
    if (traffic.shadow.amount > 0.5) xs.push(traffic.shadow.x);
    shadow = Math.max(shadow, traffic.shadow.amount);
    boxy = Math.max(boxy, traffic.shadow.amount * traffic.shadow.boxy);
    size = Math.max(size, traffic.shadow.amount * traffic.shadow.size);
    beam = Math.max(beam, traffic.beam.level);
    most = Math.max(most, traffic.group.children.length);
  }
  return { shadow, boxy, size, beam, most, xs };
}

describe('traffic outside the window', () => {
  it('always has craft in the far lanes, even when the near air is cleared', () => {
    const traffic = new Traffic(seededRng(3));
    traffic.density = 0;
    const seen = watch(traffic, 60);
    expect(traffic.group.children.length).toBeGreaterThanOrEqual(BETWEEN_CRAFT.farLanes);
    expect(seen.shadow).toBe(0); // and none of them comes between the window and its light
  });

  it('sends a speeder across the window, heard as it comes, and clears it away afterwards', () => {
    const traffic = new Traffic(seededRng(5));
    traffic.density = 0;
    const idle = traffic.group.children.length;
    const heard: number[] = [];
    traffic.onPass = (seconds, from) => heard.push(seconds, from);
    traffic.sendSpeeder();
    const seen = watch(traffic, 12);
    expect(seen.shadow).toBeGreaterThan(0.9);
    expect(seen.boxy).toBe(0);
    expect(heard).toHaveLength(2);
    expect(heard[0]).toBeGreaterThan(0.15);
    expect(heard[0]).toBeLessThan(1.5);
    // it crossed from one side to the other
    expect(Math.sign(seen.xs[0])).toBe(-Math.sign(seen.xs[seen.xs.length - 1]) || 0);
    expect(traffic.group.children.length).toBe(idle);
  });

  /** The hauler's body in the scene, if it is out. (It is the only craft whose lamps include searchlight cones.) */
  const haulerOf = (traffic: Traffic): THREE.Object3D | undefined =>
    traffic.group.children.find((c) => {
      let cones = 0;
      c.traverse((o) => {
        if ((o as THREE.Mesh).geometry?.type === 'ConeGeometry') cones++;
      });
      return cones === 3;
    });

  /** Bring the hauler and follow it to the end of its call: where it was, every sixtieth of a second. */
  function call(seed: number) {
    const traffic = new Traffic(seededRng(seed));
    traffic.density = 0;
    let announced = 0;
    traffic.onHauler = (seconds) => (announced = seconds);
    traffic.sendHauler();
    traffic.sendHauler(); // there is only ever one
    const track: THREE.Vector3[] = [];
    const up: number[] = [];
    const nose: THREE.Vector3[] = [];
    let leastAim = 1; // how squarely the searchlights face the building, at their worst
    let beam = 0,
      boxy = 0;
    for (let t = 0; t < 80; t += 1 / 60) {
      traffic.update(1 / 60);
      const body = haulerOf(traffic);
      if (!body) break;
      track.push(body.position.clone());
      up.push(new THREE.Vector3(0, 1, 0).applyQuaternion(body.quaternion).y);
      nose.push(new THREE.Vector3(1, 0, 0).applyQuaternion(body.quaternion));
      body.updateMatrixWorld(true);
      body.traverse((o) => {
        if ((o as THREE.Mesh).geometry?.type !== 'ConeGeometry') return;
        // the cone opens along its mounting's forward
        const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(o.parent!.getWorldQuaternion(new THREE.Quaternion()));
        leastAim = Math.min(leastAim, dir.z);
      });
      beam = Math.max(beam, traffic.beam.level);
      boxy = Math.max(boxy, traffic.shadow.amount * traffic.shadow.boxy);
    }
    return { traffic, track, up, nose, leastAim, beam, boxy, announced };
  }

  /** The longest stretch, in seconds, over which it moved slower than a given speed. */
  function lingered(track: THREE.Vector3[], speed: number): { seconds: number; from: number } {
    let best = 0,
      run = 0,
      from = 0;
    for (let i = 1; i < track.length; i++) {
      run = track[i].distanceTo(track[i - 1]) * 60 < speed ? run + 1 : 0;
      if (run > best) {
        best = run;
        from = i - run;
      }
    }
    return { seconds: best / 60, from };
  }

  it('brings the hauler to the window, where it hangs for a while, blotting it out and playing its lights on it', () => {
    const { traffic, track, beam, boxy, announced } = call(8);
    expect(announced).toBeGreaterThan(15);
    expect(track.length / 60).toBeGreaterThan(17); // the whole call takes a good while
    // (longer than it was: where it comes or goes by the side, it does so from beyond the second window)
    expect(track.length / 60).toBeLessThan(50);
    expect(boxy).toBe(1);
    expect(beam).toBeGreaterThan(0.5);
    // it stops: for some seconds it goes nowhere to speak of...
    const still = lingered(track, 0.7);
    expect(still.seconds).toBeGreaterThan(4);
    const hover = track.slice(still.from, still.from + Math.round(still.seconds * 60));
    const box = new THREE.Box3().setFromPoints(hover);
    // ...in front of the window, a few lengths out
    expect(Math.abs(box.min.x + box.max.x) / 2).toBeLessThan(12);
    expect(box.max.z).toBeLessThan(-17);
    // ...but it is never quite still
    expect(box.max.y - box.min.y).toBeGreaterThan(0.2);
    expect(box.max.y - box.min.y).toBeLessThan(2);
    expect(lingered(track, 0.002).seconds).toBeLessThan(0.2);
    // and afterwards it is gone
    expect(haulerOf(traffic)).toBeUndefined();
    expect(traffic.shadow.amount).toBe(0);
  });

  it('comes from out of sight of both windows and goes out of sight of both: it is never there or gone in the middle of one', () => {
    // as the examiner sees it, in the first window's half-widths from its middle; the second window is from about -5.4 to -3.4
    const seenAt = (p: THREE.Vector3) => {
      const k = (EYE.z - WINDOW.z) / (EYE.z - p.z);
      return {
        u: (EYE.x + (p.x - EYE.x) * k - WINDOW.x) / WINDOW.half,
        v: (EYE.y + (p.y - EYE.y) * k - WINDOW.y) / WINDOW.half,
        beyond: WINDOW.z - p.z,
      };
    };
    const outOfSight = (p: THREE.Vector3) => {
      const { u, v, beyond } = seenAt(p);
      return u > 2.5 || u < -6.6 || Math.abs(v) > 1.6 || beyond > 30;
    };
    let bySide = 0;
    for (const seed of [8, 3, 15, 21, 4, 12, 30, 44]) {
      const { track } = call(seed);
      expect(track.length).toBeGreaterThan(100);
      expect(outOfSight(track[0])).toBe(true);
      expect(outOfSight(track[track.length - 1])).toBe(true);
      if (seenAt(track[0]).u < -6.6 || seenAt(track[track.length - 1]).u < -6.6) bySide++;
    }
    // (and some of those came or went by the left, past the second window)
    expect(bySide).toBeGreaterThan(0);
  }, 60000);

  describe("the ordinary craft in the city's streets", () => {
    // What stands in the city (City.ts): how far out each begins and ends, from where to where across, and how tall
    // (with its masts, and the ledges that stand out from the two near towers).
    const [gapFrom, gapTo] = CITY.gap;
    const hoardWide = HOARDING.storeys * CITY.storey * HOARDING.shape;
    const towers: Array<[number, number, number, number, number]> = [
      [CITY.opposite - 2.2, CITY.opposite + 90, -200, gapFrom + 1.2, 620],
      [CITY.next - 3, CITY.next + 123, gapTo - 3, gapTo + 223, 262],
      [
        CITY.hoarding,
        CITY.hoarding + 50,
        -34,
        -31 + hoardWide + 3,
        HOARDING.foot + HOARDING.storeys * CITY.storey + 5 + 17,
      ],
      [262, 322, -70, -40, 250],
      [318, 378, 38, 86, 470],
      [410, 470, -120, -64, 380],
      [440, 500, 84, 150, 520],
      [372, 432, -10, 3, 13 + 5],
      [386, 446, 9, 21, 7 + 5],
      [398, 458, 27, 40, 24 + 5],
      [424, 484, -2, 9, 5 + 5],
      [446, 506, 14, 27, 10 + 5],
      [462, 522, 33, 47, 17 + 5],
      [478, 538, 49, 66, 31 + 5],
      [494, 554, -6, 6, 9 + 5],
    ];
    /** How near a place (in the city's measure) comes to any of them; nothing, if it is over the top of it. */
    const clearOf = (far: number, across: number, high: number) => {
      let least = Infinity;
      for (const [from, to, left, right, top] of towers) {
        if (high > top + 2) continue;
        least = Math.min(least, Math.max(from - far, far - to, left - across, across - right));
      }
      return least;
    };
    /** Where the examiner sits, in the city's measure; and whether a tower stands between them and a place in it. */
    const seat = fromTheCity(EYE);
    const hidden = (far: number, across: number, high: number) => {
      for (let i = 1; i < 240; i++) {
        const k = i / 240;
        if (
          clearOf(
            seat.far + (far - seat.far) * k,
            seat.across + (across - seat.across) * k,
            EYE.y + (high - EYE.y) * k,
          ) < 0
        )
          return true;
      }
      return false;
    };
    /** As the examiner sees a place in the room's measure, in the second window's own half-widths from its middle. */
    const inSecond = (p: THREE.Vector3) => {
      const k = (EYE.z - WALL.at) / (EYE.z - p.z);
      return {
        u: (EYE.x + (p.x - EYE.x) * k - CITY_WINDOW.x) / CITY_WINDOW.halfWide,
        v: (EYE.y + (p.y - EYE.y) * k - CITY_WINDOW.y) / CITY_WINDOW.halfTall,
      };
    };
    /** A trip, as it is flown: every place along it, in both measures. */
    const flown = (route: StreetRoute, draw: () => number) => {
      const { way, turns } = streetWay(route, draw);
      const curve = new THREE.CatmullRomCurve3(
        way.map(([far, across, high]) => inTheCity(far, across, high)),
        false,
        'centripetal',
      );
      const along = Array.from({ length: 501 }, (_, i) => {
        const at = curve.getPoint(i / 500);
        return { at, ...fromTheCity(at), high: at.y };
      });
      return { way, turns, along };
    };

    it('go along the main street both ways, across the view on the cross street beyond, and round the corners', () => {
      const draw = seededRng(11);
      const seen = { away: 0, toward: 0, leftward: 0, rightward: 0 };
      const corners = new Set<string>();
      for (let i = 0; i < 60; i++) {
        const street = streetWay('street', draw).way;
        // the main street: from by this building to far off, or from far off to this building
        expect(Math.min(street[0][0], street.at(-1)![0])).toBeLessThan(25);
        expect(Math.max(street[0][0], street.at(-1)![0])).toBeGreaterThan(400);
        if (street[0][0] < street.at(-1)![0]) seen.away++;
        else seen.toward++;
        // the cross street: from behind one near tower right across to behind the other
        const cross = streetWay('cross', draw).way;
        expect(Math.abs(cross[0][1])).toBe(STREETS.beyond.reach);
        expect(cross[0][1]).toBe(-cross.at(-1)![1]);
        for (const [far] of cross) expect(Math.abs(far - STREETS.beyond.far)).toBeLessThan(9);
        if (cross[0][1] < 0) seen.leftward++;
        else seen.rightward++;
        corners.add(streetWay('corner', draw).turns);
      }
      for (const count of Object.values(seen)) expect(count).toBeGreaterThan(15);
      // (the corners: off the main street on to the cross street beyond, either way; and round the far corner of the
      // tower opposite, toward this building or away from it)
      expect([...corners].sort()).toEqual(['beyond-left', 'beyond-right', 'side-away', 'side-toward']);
      // a corner is turned: such a trip is a good way out along the street at one end, and a good way across at the other
      const turned = streetWay('corner', seededRng(4)).way;
      expect(Math.max(Math.abs(turned[0][1]), Math.abs(turned.at(-1)![1]))).toBeGreaterThan(60);
    });

    it('keep to the streets: clear of every tower, all the way, and no two trips on one line or at one height', () => {
      const draw = seededRng(23);
      const lines = new Set<number>(),
        heights = new Set<number>();
      for (const route of ['street', 'cross', 'corner'] as const)
        for (let i = 0; i < 70; i++) {
          const { along } = flown(route, draw);
          for (const p of along) expect(clearOf(p.far, p.across, p.high)).toBeGreaterThan(4);
          // (where it is in the main street, half way along it; or else where it crosses the middle of the view)
          const mid =
            along.find((p) => Math.abs(p.far - 200) < 2 && Math.abs(p.across) < 14) ??
            along.reduce((a, b) => (Math.abs(b.across) < Math.abs(a.across) ? b : a));
          lines.add(Math.round(mid.across * 4));
          heights.add(Math.round(mid.high * 2));
          if (route === 'street') {
            // it keeps between the tower opposite and the next one, with room to either side
            for (const p of along)
              if (p.far > CITY.opposite - 10 && p.far < CITY.next + 120) {
                expect(p.across).toBeGreaterThan(gapFrom + 7);
                expect(p.across).toBeLessThan(gapTo - 5);
              }
          }
        }
      expect(lines.size).toBeGreaterThan(40);
      expect(heights.size).toBeGreaterThan(40);
      expect(STREETS.high[1] - STREETS.high[0]).toBeGreaterThan(8);
      expect(STREETS.line[1] - STREETS.line[0]).toBeGreaterThan(10);
    });

    it('begin and end out of sight, and are watched from the second window for a good part of the way between', () => {
      const draw = seededRng(31);
      for (const route of ['street', 'cross', 'corner'] as const) {
        let least = 1;
        for (let i = 0; i < 60; i++) {
          const { along } = flown(route, draw);
          // each end is behind a tower, or below the window's sill, or over its head
          for (const end of [along[0], along.at(-1)!]) {
            const { u, v } = inSecond(end.at);
            expect(hidden(end.far, end.across, end.high) || Math.abs(v) > 1.05 || Math.abs(u) > 1.05).toBe(true);
            // (and is not before the first window either: that is a long way round to the right)
            const k = (EYE.z - WINDOW.z) / (EYE.z - end.at.z);
            const first = (EYE.x + (end.at.x - EYE.x) * k - WINDOW.x) / WINDOW.half;
            expect(Math.abs(first) > 1.3 || hidden(end.far, end.across, end.high)).toBe(true);
          }
          let watched = 0;
          for (const p of along) {
            const { u, v } = inSecond(p.at);
            if (Math.abs(u) < 1 && Math.abs(v) < 1 && !hidden(p.far, p.across, p.high)) watched++;
          }
          least = Math.min(least, watched / along.length);
        }
        // (the cross street is seen only where it passes the gap between the near towers; the others for most of their length)
        expect(least).toBeGreaterThan(route === 'cross' ? 0.15 : 0.4);
      }
    });

    it('are few: one in a minute or so, as the air usually is, and none when it is empty', () => {
      expect(BETWEEN_CRAFT.street[0]).toBeGreaterThanOrEqual(40);
      expect(BETWEEN_CRAFT.street[1]).toBeLessThanOrEqual(100);
      const traffic = new Traffic(seededRng(21));
      const whole = 2400;
      for (let t = 0; t < whole; t += 0.25) traffic.update(0.25);
      const trips = traffic.streetTrips.street + traffic.streetTrips.cross + traffic.streetTrips.corner;
      expect(whole / trips).toBeGreaterThan(40);
      expect(whole / trips).toBeLessThan(100);
      // (every kind of trip was made in that time)
      for (const count of Object.values(traffic.streetTrips)) expect(count).toBeGreaterThan(2);
      // none of them ever came nearer another craft than it may
      const quiet = new Traffic(seededRng(21));
      quiet.density = 0;
      for (let t = 0; t < 300; t += 0.25) quiet.update(0.25);
      expect(Object.values(quiet.streetTrips).reduce((a, b) => a + b, 0)).toBe(0);
      // and one can be sent for: it is an ordinary craft, out in the city, and it comes to its end and is gone
      const before = new Set(quiet.group.children);
      const idle = before.size;
      expect(quiet.sendStreetCar('cross')).toBe(true);
      expect(quiet.streetTrips.cross).toBe(1);
      const come = quiet.group.children.filter((c) => !before.has(c));
      expect(come.length).toBeGreaterThan(0);
      let furthest = 0;
      for (let t = 0; t < 40; t += 0.1) {
        quiet.update(0.1);
        for (const c of come) if (c.parent) furthest = Math.max(furthest, WINDOW.z - c.position.z);
      }
      expect(quiet.group.children.length).toBe(idle);
      expect(furthest).toBeGreaterThan(300);
    }, 120000);
  });

  it('goes off down the street of the city, now and then, and is watched from the second window until a tower hides it', () => {
    // as the examiner sees a place, in the second window's own half-widths from its middle
    const inSecond = (p: THREE.Vector3) => {
      const k = (EYE.z - WALL.at) / (EYE.z - p.z);
      return {
        u: (EYE.x + (p.x - EYE.x) * k - CITY_WINDOW.x) / CITY_WINDOW.halfWide,
        v: (EYE.y + (p.y - EYE.y) * k - CITY_WINDOW.y) / CITY_WINDOW.halfTall,
      };
    };
    // What stands along the street (City.ts): how far out each begins and ends, from where to where across, and how tall.
    const [gapFrom, gapTo] = CITY.gap;
    const hoardWide = HOARDING.storeys * CITY.storey * HOARDING.shape;
    const towers: Array<[number, number, number, number, number]> = [
      [CITY.opposite, CITY.opposite + 90, -200, gapFrom, 620],
      [CITY.next, CITY.next + 120, gapTo, gapTo + 220, 262],
      [
        CITY.hoarding,
        CITY.hoarding + 50,
        -34,
        -31 + hoardWide + 3,
        HOARDING.foot + HOARDING.storeys * CITY.storey + 5 + 17,
      ],
      [262, 322, -70, -40, 250],
      [318, 378, 38, 86, 470],
      [410, 470, -120, -64, 380],
      [440, 500, 84, 150, 520],
      [372, 432, -10, 3, 13 + 5],
      [386, 446, 9, 21, 7 + 5],
      [398, 458, 27, 40, 24 + 5],
      [424, 484, -2, 9, 5 + 5],
      [446, 506, 14, 27, 10 + 5],
      [462, 522, 33, 47, 17 + 5],
      [478, 538, 49, 66, 31 + 5],
    ];
    /** How near a place comes to any of them: across or along, whichever is the more; nothing, if it is over the top of it. */
    const clearOf = (p: THREE.Vector3) => {
      const { far, across } = fromTheCity(p);
      let least = Infinity;
      for (const [from, to, left, right, top] of towers) {
        if (p.y > top + 3) continue;
        least = Math.min(least, Math.max(from - far, far - to, left - across, across - right));
      }
      return least;
    };
    // (the two measures agree)
    const there = inTheCity(210, -7, 20);
    expect(fromTheCity(there).far).toBeCloseTo(210, 6);
    expect(fromTheCity(there).across).toBeCloseTo(-7, 6);
    // (and the street's own line is the middle of the second window, all the way out)
    expect(inSecond(inTheCity(300, 0, 10)).u).toBeCloseTo(0, 6);
    for (const wander of [-3, 0, 3]) {
      const way = new THREE.CatmullRomCurve3(downTheStreet(wander), false, 'centripetal');
      let seen = 0,
        all = 0;
      for (let i = 0; i <= 400; i++) {
        const p = way.getPoint(i / 400);
        const { far, across } = fromTheCity(p);
        // it keeps to the street: between the tower opposite and the next one, and clear of the one with the hoarding
        if (far > CITY.opposite - 10 && far < CITY.next + 120) {
          expect(across).toBeGreaterThan(gapFrom + 8);
          expect(across).toBeLessThan(gapTo - 8);
        }
        // and of everything else: by more than half its own length, or over the top of it
        expect(clearOf(p)).toBeGreaterThan(5.5);
        // watched from the second window, from when it has come over before it all the way out to where it bears off
        if (far > 55 && far < 395) {
          all++;
          const { u, v } = inSecond(p);
          if (Math.abs(u) < 0.9 && Math.abs(v) < 0.9) seen++;
        }
      }
      expect(seen / all).toBeGreaterThan(0.98);
      // It ends a long way off, and out of sight: behind the tall tower beyond the next one, as the examiner looks.
      const end = downTheStreet(wander).at(-1)!;
      const { far, across } = fromTheCity(end);
      expect(far).toBeGreaterThan(400);
      const reach = EYE.distanceTo(inTheCity(0, 0, EYE.y));
      const acrossAtTower = (across * (378 + reach)) / (far + reach);
      expect(acrossAtTower).toBeGreaterThan(38 + 6);
      expect(acrossAtTower).toBeLessThan(86 - 6);
      expect(end.y).toBeLessThan(470);
      // (and a way that ends there is left as it is: it is not carried on sideways past the windows)
      const whole = [new THREE.Vector3(WINDOW.x, WINDOW.y, WINDOW.z - 10), ...downTheStreet(wander)];
      expect(pastBothWindows(whole)).toHaveLength(whole.length);
    }
    expect(STREET.often).toBeGreaterThan(0.3);
    expect(STREET.often).toBeLessThan(0.7);

    // The hauler, told to: it makes its call, and leaves that way.
    type Great = { hauler: boolean; screen?: unknown; root: THREE.Group };
    const follow = (send: 'sendHauler' | 'sendBarge', seed: number, told: boolean | undefined) => {
      const traffic = new Traffic(seededRng(seed));
      traffic.density = 0;
      traffic[send](told);
      const great = () => (traffic as unknown as { craft: Great[] }).craft.find((c) => c.hauler);
      const track: THREE.Vector3[] = [];
      for (let t = 0; t < 120; t += 1 / 30) {
        traffic.update(1 / 30);
        const it = great();
        if (!it) break;
        track.push(it.root.position.clone());
      }
      return track;
    };
    for (const send of ['sendHauler', 'sendBarge'] as const) {
      const track = follow(send, 5, true);
      expect(track.length).toBeGreaterThan(600);
      // before the first window to begin with (the hauler to hang there, the barge going by)
      const first = track.map((p) => ({
        u: (inSecond(p).u * CITY_WINDOW.halfWide + CITY_WINDOW.x - WINDOW.x) / WINDOW.half,
        p,
      }));
      expect(first.some(({ u, p }) => Math.abs(u) < 0.6 && WINDOW.z - p.z < 14)).toBe(true);
      // then in the second window for a good while, growing small
      const watched = track.filter((p) => {
        const { u, v } = inSecond(p);
        return fromTheCity(p).far > 40 && Math.abs(u) < 0.9 && Math.abs(v) < 0.9;
      });
      expect(watched.length / 30).toBeGreaterThan(8);
      // and gone a long way off, never having touched anything
      expect(fromTheCity(track.at(-1)!).far).toBeGreaterThan(400);
      for (const p of track) if (fromTheCity(p).far > 100) expect(clearOf(p)).toBeGreaterThan(4);
    }
    // Left to itself it goes that way sometimes, and mostly not.
    let went = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const track = follow(seed % 2 ? 'sendHauler' : 'sendBarge', seed, undefined);
      if (track.length && fromTheCity(track.at(-1)!).far > 300) went++;
    }
    expect(went).toBeGreaterThan(1);
    expect(went).toBeLessThan(20);
    // and told not to, it never does
    for (let seed = 1; seed <= 6; seed++)
      for (const send of ['sendHauler', 'sendBarge'] as const)
        expect(fromTheCity(follow(send, seed, false).at(-1)!).far).toBeLessThan(150);
  }, 240000);

  it('lets the barge wallow as it goes: a degree or two each way, slowly, and less than a speeder', () => {
    for (const k of ['roll', 'pitch', 'yaw'] as const) {
      expect(BARGE_SWAYS[k]).toBeGreaterThan(THREE.MathUtils.degToRad(0.8));
      expect(BARGE_SWAYS[k]).toBeLessThan(SWAYS[k]);
    }
  });

  it('comes slowly into view and gathers way slowly as it goes', () => {
    const { track } = call(8);
    const speed = (i: number) => track[i].distanceTo(track[i - 1]) * 60;
    const still = lingered(track, 0.7);
    // slower just before it stops than when it set out, and slower just after it starts off than at the end
    expect(speed(Math.max(2, still.from - 30))).toBeLessThan(speed(30));
    const off = still.from + Math.round(still.seconds * 60);
    expect(speed(Math.min(track.length - 1, off + 30))).toBeLessThan(speed(track.length - 2));
    // no jolts on the way: it never changes speed by much from one moment to the next
    for (let i = 3; i < track.length; i++) expect(Math.abs(speed(i) - speed(i - 1))).toBeLessThan(0.5);
  });

  it('turns to look the building over while it hangs there, and stays close to level', () => {
    for (const seed of [8, 3, 15]) {
      const { track, up, nose } = call(seed);
      const still = lingered(track, 0.7);
      const hover = nose.slice(still.from, still.from + Math.round(still.seconds * 60));
      const yaws = hover.map((n) => Math.atan2(n.z, n.x));
      // unwrap, then see how far round it swung
      let turned = 0,
        most = 0,
        least = 0;
      for (let i = 1; i < yaws.length; i++) {
        turned += Math.atan2(Math.sin(yaws[i] - yaws[i - 1]), Math.cos(yaws[i] - yaws[i - 1]));
        most = Math.max(most, turned);
        least = Math.min(least, turned);
      }
      expect(most - least).toBeGreaterThan(0.5); // a good thirty degrees
      // heavy: it never spins
      for (let i = 1; i < yaws.length; i++)
        expect(
          Math.abs(Math.atan2(Math.sin(yaws[i] - yaws[i - 1]), Math.cos(yaws[i] - yaws[i - 1]))) * 60,
        ).toBeLessThan(0.85);
      for (const y of up) expect(y).toBeGreaterThan(0.93);
      expect(Math.min(...up)).toBeLessThan(0.9999); // (but it does lean)
    }
  }, 60000);

  it('comes in nose first and leaves nose first, whichever way it goes', () => {
    for (let seed = 1; seed <= 16; seed++) {
      const { track, nose } = call(seed);
      const headOn = (i: number) => {
        const going = track[i].clone().sub(track[i - 20]);
        going.y = 0;
        const facing = nose[i].clone().setY(0);
        // (a craft going nearly straight up or down has no heading to speak of)
        return going.length() < 0.6 ? 1 : going.normalize().dot(facing.normalize());
      };
      expect(headOn(60), `arriving, seed ${seed}`).toBeGreaterThan(0.8);
      // by the time it is properly under way again, its nose is where it is going
      expect(headOn(track.length - 60), `leaving, seed ${seed}`).toBeGreaterThan(0.85);
      expect(headOn(track.length - 2), `gone, seed ${seed}`).toBeGreaterThan(0.85);
    }
  }, 60000);

  it('keeps its searchlights on the building however it is turned, and is lit on both flanks', () => {
    for (const seed of [8, 3, 15]) expect(call(seed).leastAim).toBeGreaterThan(0.55);
    const traffic = new Traffic(seededRng(4));
    traffic.density = 0;
    traffic.sendHauler();
    let port = 0,
      starboard = 0;
    haulerOf(traffic)!.traverse((o) => {
      if ((o as THREE.Mesh).geometry?.type !== 'SphereGeometry') return;
      if (o.position.z > 0.5) starboard++;
      if (o.position.z < -0.5) port++;
    });
    expect(port).toBeGreaterThan(10);
    expect(port).toBe(starboard);
  }, 60000);

  it('never lets two craft come within reach of each other, however busy the air', () => {
    for (const seed of [2, 31]) {
      const traffic = new Traffic(seededRng(seed));
      traffic.density = 3; // three times as busy as it ever is
      let least = Infinity,
        most = 0,
        greats = 0;
      const dt = 1 / 30;
      for (let t = 0; t < 600; t += dt) {
        // the great craft far more often than they really come
        if (Math.abs((t % 60) - 5) < dt / 2) traffic.sendHauler();
        if (Math.abs((t % 60) - 35) < dt / 2) traffic.sendBarge();
        traffic.update(dt);
        least = Math.min(least, traffic.separation);
        most = Math.max(most, traffic.group.children.length);
        if (traffic.shadow.boxy && traffic.shadow.amount > 0.9) greats++;
      }
      // (a little under 1 only because the hauler rides the air about where it was planned to be)
      expect(least).toBeGreaterThan(0.93);
      // and it was not kept clear by keeping it empty
      expect(most).toBeGreaterThan(12);
      expect(greats).toBeGreaterThan(100);
    }
  }, 120000);

  it('sends a speeder past now and then, and not a highway of them', () => {
    const traffic = new Traffic(seededRng(5));
    let passes = 0;
    traffic.onPass = () => passes++;
    for (let t = 0; t < 600; t += 1 / 30) traffic.update(1 / 30);
    // ten minutes: about one every three quarters of a minute (it was four times that, and read as a main road)
    expect(passes).toBeGreaterThan(5);
    expect(passes).toBeLessThan(25);
  }, 60000);

  it('spaces the craft as a back street has them, a quarter as many as there were', () => {
    const { near, bunched, bunches, middle, farLanes } = BETWEEN_CRAFT;
    const mean = bunches * ((bunched[0] + bunched[1]) / 2) + (1 - bunches) * ((near[0] + near[1]) / 2);
    const was = 0.25 * 1.7 + 0.75 * 14.5; // seconds from one speeder to the next, as it used to be
    expect(was / mean).toBeGreaterThan(0.2);
    expect(was / mean).toBeLessThan(0.3);
    expect(6.5 / ((middle[0] + middle[1]) / 2)).toBeCloseTo(0.25, 2);
    expect(farLanes / 7).toBeLessThan(0.3);
    expect(farLanes).toBeGreaterThan(0); // the far lanes are never empty
  });

  it('banks the smaller craft into their turns and leaves them level on the straight', () => {
    const traffic = new Traffic(seededRng(21));
    traffic.density = 0;
    let steepest = 1,
      levellest = 0;
    for (let i = 0; i < 40; i++) {
      traffic.sendSpeeder();
      for (let t = 0; t < 5; t += 1 / 60) {
        traffic.update(1 / 60);
        for (const body of traffic.group.children) {
          if (body.children.length === 0) continue; // (a smeared copy)
          const upright = new THREE.Vector3(0, 1, 0).applyQuaternion(body.quaternion).y;
          const climbing = Math.abs(new THREE.Vector3(1, 0, 0).applyQuaternion(body.quaternion).y);
          // (how far its top is from upright, beyond what its climb accounts for)
          const lean = upright / Math.sqrt(1 - climbing * climbing);
          steepest = Math.min(steepest, lean);
          levellest = Math.max(levellest, lean);
        }
      }
    }
    expect(steepest).toBeLessThan(0.9); // somewhere, something was banked past 25 degrees
    expect(steepest).toBeGreaterThan(0.6); // but never on its side
    expect(levellest).toBeGreaterThan(0.995);
  }, 60000);

  it('arrives and leaves a different way each time', () => {
    const ways = new Set<string>();
    const arrivals = new Set<string>();
    for (let seed = 1; seed <= 24; seed++) {
      const { track } = call(seed);
      const still = lingered(track, 0.7);
      const stop = track[still.from + 10];
      const way = (from: THREE.Vector3, to: THREE.Vector3) => {
        const d = to.clone().sub(from);
        if (Math.abs(d.z) > 40) return 'depth';
        return Math.abs(d.y) > Math.abs(d.x) ? (d.y > 0 ? 'up' : 'down') : d.x > 0 ? 'right' : 'left';
      };
      arrivals.add(way(stop, track[0]));
      ways.add(way(stop, track[track.length - 1]));
    }
    expect(arrivals.size).toBeGreaterThanOrEqual(3);
    expect(ways.size).toBeGreaterThanOrEqual(4);
  }, 60000);

  it("cuts a searchlight's beam off at the outside wall, so none of it hangs in the room", () => {
    const traffic = new Traffic(seededRng(3));
    traffic.density = 0;
    traffic.sendHauler();
    const beams: THREE.ShaderMaterial[] = [];
    haulerOf(traffic)!.traverse((o) => {
      const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
      if (mesh.geometry?.type === 'ConeGeometry') beams.push(mesh.material);
    });
    expect(beams).toHaveLength(3);
    for (const beam of beams) {
      // (the beam is drawn on the sheet of air at the window, so the cutting is done in its own drawing:
      // by how far beyond the sheet each point of it really is)
      expect(beam.fragmentShader).toContain('if (vBeyond < uCut) discard;');
      const sheet = beam.uniforms.uSheet.value as number,
        cut = beam.uniforms.uCut.value as number;
      const kept = (z: number) => sheet - z >= cut;
      // a point in the room is cut away; a point outside the wall is kept
      expect(kept(-5)).toBe(false);
      expect(kept(-11.6)).toBe(false);
      expect(kept(-14)).toBe(true);
      // and it is cut where the wall's own plane is
      expect(OUTSIDE_THE_WALL.distanceToPoint(new THREE.Vector3(2, 3, sheet - cut))).toBeCloseTo(0, 6);
    }
  });

  it("draws a searchlight's beam where the eye would see it, but at the window, clear of the hull it hangs from", () => {
    // the same sum as the glare: each point of the cone goes to where the line from the eye to it crosses the sheet
    expect(beamVertex).toContain('vec4 world = modelMatrix * vec4(position, 1.0);');
    expect(beamVertex).toContain('float shrink = (cameraPosition.z - uSheet) / max(cameraPosition.z - world.z, 0.5);');
    expect(beamVertex).toContain('mix(cameraPosition, world.xyz, shrink)');
    const traffic = new Traffic(seededRng(3));
    traffic.density = 0;
    traffic.sendHauler();
    let cones = 0;
    haulerOf(traffic)!.traverse((o) => {
      const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
      if (mesh.geometry?.type !== 'ConeGeometry') return;
      cones++;
      expect(mesh.material.vertexShader).toBe(beamVertex);
      expect(mesh.material.uniforms.uSheet.value).toBeCloseTo(GLARE_SHEET.z, 6);
      // lit air, added to what is behind it, and keeping nothing from being drawn after it
      expect(mesh.material.blending).toBe(THREE.AdditiveBlending);
      expect(mesh.material.depthWrite).toBe(false);
      // (it is drawn where its lamp is not, so it is not to be dropped for standing out of view)
      expect(mesh.frustumCulled).toBe(false);
    });
    expect(cones).toBe(3);
  });

  it('counts a craft as seen only while part of it shows in the window, and looks at that part', () => {
    for (const send of ['sendHauler', 'sendBarge'] as const) {
      const traffic = new Traffic(seededRng(4));
      traffic.density = 0;
      traffic[send]();
      let seenFor = 0,
        hiddenFor = 0;
      for (let t = 0; t < 70; t += 1 / 20) {
        traffic.update(1 / 20);
        const great = traffic.group.children.find((o) => o.children.length > 20);
        const sights = traffic.sightsFrom(EYE).filter((s) => s.kind !== 'car');
        if (!great) continue;
        // where the craft's own middle stands, at the wall, from the seat
        const k = (EYE.z - WALL.at) / (EYE.z - great.position.z);
        const middle = (EYE.x + (great.position.x - EYE.x) * k - WINDOW.x) / WINDOW.half;
        if (sights.length === 0) {
          hiddenFor++;
          continue;
        }
        seenFor++;
        const [sight] = sights;
        // what is looked at is in the opening, whatever the craft's middle is behind
        expect(Math.abs(sight.u)).toBeLessThanOrEqual(1);
        const ku = (EYE.x + (sight.at.x - EYE.x) * k - WINDOW.x) / WINDOW.half;
        expect(Math.abs(ku)).toBeLessThanOrEqual(1 + 1e-6);
        // and it is never seen with the whole of it still well clear of the window
        expect(Math.abs(middle)).toBeLessThan(1 + (great.position.distanceTo(sight.at) * k) / WINDOW.half + 1e-6);
        expect(Math.abs(middle)).toBeLessThan(3.2);
      }
      // it is out of sight coming and going, and in sight between
      expect(seenFor, send).toBeGreaterThan(60);
      expect(hiddenFor, send).toBeGreaterThan(20);
    }
  }, 60000);

  it('gives every lamp on every craft its glare, at the window and nowhere else', () => {
    const traffic = new Traffic(seededRng(6));
    traffic.sendSpeeder();
    traffic.sendHauler();
    traffic.sendBarge();
    let most = 0,
      flashed = false,
      last = -1;
    for (let t = 0; t < 12; t += 1 / 30) {
      traffic.update(1 / 30);
      // one for each lamp that is lit at this moment (a flashing lamp's glare flashes with it)
      const lit: THREE.Mesh[] = [];
      traffic.group.traverse((o) => {
        const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
        if (mesh.geometry?.type === 'SphereGeometry' && mesh.visible) lit.push(mesh);
      });
      expect(traffic.glares.count).toBe(lit.length);
      expect(traffic.glares.mesh.geometry.instanceCount).toBe(lit.length);
      if (last >= 0 && lit.length !== last) flashed = true;
      last = lit.length;
      most = Math.max(most, lit.length);
      // each stands exactly where its lamp is, and is as big as so many of the lamp
      const where = lit.map((mesh) => mesh.getWorldPosition(new THREE.Vector3()));
      for (let i = 0; i < traffic.glares.count; i += 7) {
        const glare = traffic.glares.read(i);
        const nearest = where.reduce((best, at) => Math.min(best, at.distanceTo(glare.at)), Infinity);
        expect(nearest).toBeLessThan(1e-3);
        expect(glare.across).toBeGreaterThan(0.3);
        expect(glare.across).toBeLessThan(2 * LAMP_GLARE.reach * 0.25);
        // every lamp faces some way off its hull: one let into a flank (1), one set on it (2), one standing proud of it (3)
        expect([1, 2, 3]).toContain(Math.round(glare.out.length()));
      }
    }
    expect(most).toBeGreaterThan(40);
    expect(most).toBeLessThanOrEqual(LAMP_GLARE.most);
    expect(flashed).toBe(true);
    // it is one thing, drawn with the rest of what is outside, and before the window's own sheet with the blind on it
    const batch = traffic.glares.mesh;
    expect(traffic.group.children).toContain(batch);
    expect(batch.layers.isEnabled(OUTSIDE_LAYER)).toBe(true);
    expect(batch.renderOrder).toBeLessThan(0);
    expect(batch.frustumCulled).toBe(false);
    expect(batch.material.depthWrite).toBe(false);
    // placed, in the drawing, for whichever eye is looking: the same sum as the searchlights' glare
    expect(lampGlareVertex).toContain(
      'float shrink = clamp((cameraPosition.z - uSheet) / max(cameraPosition.z - aLamp.z, 1e-3), 0.0, 1.0);',
    );
    expect(lampGlareVertex).toContain('mix(cameraPosition, aLamp, shrink)');
    expect(batch.material.uniforms.uSheet.value).toBeCloseTo(GLARE_SHEET.z, 6);
    // and a lamp on the far flank of its hull, hidden from that eye, has none
    expect(lampGlareVertex).toContain('kind < 2.25 ? smoothstep(-0.04, 0.2, turned)');
  }, 60000);

  it('faces each flank lamp the way its hull is turned, so the far side of a craft shows no glare', () => {
    const traffic = new Traffic(seededRng(3));
    traffic.density = 0;
    traffic.sendHauler();
    let towards = 0,
      away = 0;
    for (let t = 0; t < 14; t += 1 / 30) traffic.update(1 / 30);
    const body = haulerOf(traffic)!;
    for (let i = 0; i < traffic.glares.count; i++) {
      const glare = traffic.glares.read(i);
      // (those let into its flanks: its other lamps face off its nose, its roof and its belly)
      if (glare.at.distanceTo(body.position) > 9 || Math.round(glare.out.length()) !== 1) continue;
      // it points off the hull: away from the hull's own middle line
      const off = glare.at.clone().sub(body.position);
      expect(glare.out.dot(off)).toBeGreaterThan(0);
      if (glare.out.dot(EYE.clone().sub(glare.at)) > 0) towards++;
      else away++;
    }
    // the hauler has the same lamps down both flanks: from the seat, half face it and half face away
    expect(towards).toBeGreaterThan(8);
    expect(away).toBeGreaterThan(8);
  }, 60000);

  it('shows no lamp through the craft it is on: tail lamps from ahead, head lamps from astern, the belly from above', () => {
    type Lamp = { mesh: THREE.Mesh; out: THREE.Vector3; faces: number; flash: number };
    type Flying = { lamps: Lamp[]; hauler: boolean; screen?: unknown; length: number };
    const craftOf = (traffic: Traffic) => (traffic as unknown as { craft: Flying[] }).craft;
    const car = new Traffic(seededRng(3));
    expect(car.sendSpeeder()).toBe(true);
    const police = new Traffic(seededRng(3));
    police.density = 0;
    expect(police.sendPatrol(true, 'pass')).toBe(true);
    const hauler = new Traffic(seededRng(3));
    hauler.density = 0;
    hauler.sendHauler(false);
    const barge = new Traffic(seededRng(13));
    barge.density = 0;
    barge.sendBarge(false);
    for (const [name, traffic] of [
      ['car', car],
      ['police', police],
      ['hauler', hauler],
      ['barge', barge],
    ] as const) {
      const craft = craftOf(traffic)[craftOf(traffic).length - 1];
      expect(craft, name).toBeDefined();
      const lamps = craft.lamps;
      // (in the craft's own measure: its nose is along +x, its roof +y. An eye a long way off each way.)
      const seenFrom = (lamp: Lamp, x: number, y: number, z: number) =>
        lampSeen(lamp.out, lamp.mesh.position, new THREE.Vector3(x, y, z).multiplyScalar(500));
      const xs = lamps.map((l) => l.mesh.position.x),
        ys = lamps.map((l) => l.mesh.position.y);
      const nose = Math.max(...xs),
        tail = Math.min(...xs);
      const heads = lamps.filter((l) => l.mesh.position.x > nose - 0.12 * craft.length);
      const tails = lamps.filter((l) => l.mesh.position.x < tail + 0.06 * craft.length);
      expect(heads.length, name).toBeGreaterThan(0);
      expect(tails.length, name).toBeGreaterThan(0);
      // nose on: the lamps at its nose are seen, and those at its tail are not
      expect(Math.max(...heads.map((l) => seenFrom(l, 1, 0, 0))), name).toBeGreaterThan(0.9);
      for (const l of tails) expect(seenFrom(l, 1, 0, 0), name).toBeLessThan(0.1);
      // tail on: the other way about
      expect(Math.max(...tails.map((l) => seenFrom(l, -1, 0, 0))), name).toBeGreaterThan(0.9);
      for (const l of heads) expect(seenFrom(l, -1, 0, 0), name).toBeLessThan(0.1);
      // from straight above, nothing under it is seen; from straight below, nothing on its roof
      const low = Math.min(...ys),
        high = Math.max(...ys);
      if (high - low > 0.5) {
        for (const l of lamps.filter((x) => x.mesh.position.y < low + 0.08 * (high - low)))
          expect(seenFrom(l, 0, 1, 0), name).toBeLessThan(0.1);
        for (const l of lamps.filter((x) => x.mesh.position.y > high - 0.08 * (high - low)))
          expect(seenFrom(l, 0, -1, 0), name).toBeLessThan(0.1);
      }
      // and every lamp is seen from somewhere level with it
      for (const l of lamps)
        expect(
          Math.max(seenFrom(l, 1, 0, 0), seenFrom(l, -1, 0, 0), seenFrom(l, 0, 0, 1), seenFrom(l, 0, 0, -1)),
          name,
        ).toBeGreaterThan(0.9);
    }
    // The police's roof lamps stand up on a bar to be seen from all round: from level, from either side and
    // from ahead and astern, every one of them is seen whole; only from underneath, through the hull, is it not.
    const flashing = craftOf(police)[craftOf(police).length - 1].lamps.filter(
      (l) => l.flash > 0 && l.mesh.position.y > 0.5,
    );
    expect(flashing.length).toBeGreaterThanOrEqual(4);
    for (const l of flashing) {
      expect(Math.round(l.out.length())).toBe(3);
      for (const [x, z] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ])
        expect(lampSeen(l.out, l.mesh.position, new THREE.Vector3(x, 0, z).multiplyScalar(500))).toBe(1);
      expect(lampSeen(l.out, l.mesh.position, new THREE.Vector3(0, -500, 0))).toBe(0);
    }
    // (the three ways of being seen: each wider than the last)
    expect(LAMP_SEEN.set[1]).toBeLessThanOrEqual(0);
    expect(LAMP_SEEN.proud[1]).toBeLessThan(LAMP_SEEN.set[0]);
    expect(lampGlareVertex).toContain(
      `smoothstep(${LAMP_SEEN.set[0].toFixed(2)}, ${LAMP_SEEN.set[1].toFixed(2)}, turned)`,
    );
    // a lamp the hull hides has no halo in the lens either
    expect(
      lampFacing(
        new THREE.Vector3(0, 1, 0),
        new THREE.Box3(new THREE.Vector3(-2, -0.5, -0.6), new THREE.Vector3(2, 0.5, 0.6)),
        0,
        true,
      ).y,
    ).toBe(3);
  }, 60000);

  it('brings the advertising barge past, washing the room in the colour of its screen', () => {
    const traffic = new Traffic(seededRng(13));
    traffic.density = 0;
    let announced = 0;
    traffic.onBarge = (seconds) => (announced = seconds);
    let hauler = 0;
    traffic.onHauler = () => hauler++;
    traffic.sendBarge();
    traffic.sendHauler(); // the two never share the window
    let glow = 0;
    const colours = new Set<string>();
    for (let t = 0; t < 30; t += 1 / 60) {
      traffic.update(1 / 60);
      const level = traffic.glow.r + traffic.glow.g + traffic.glow.b;
      glow = Math.max(glow, level);
      if (level > 0.1)
        colours.add([traffic.glow.r, traffic.glow.g, traffic.glow.b].map((v) => (v / level).toFixed(1)).join());
    }
    expect(announced).toBeGreaterThan(12);
    expect(hauler).toBe(0);
    expect(glow).toBeGreaterThan(0.2);
    expect(colours.size).toBeGreaterThan(1); // it ran more than one advert as it passed
    expect(traffic.glow.r + traffic.glow.g + traffic.glow.b).toBe(0); // and the wash goes with it

    const lights = new LightRig(seededRng(1));
    lights.traffic = 0;
    lights.setTraffic({ amount: 0, x: 0, y: 0, dir: 1, size: 1, boxy: 0 }, { level: 0, x: 0 });
    lights.update(1 / 60);
    const plain = [...lights.state.ambient];
    lights.setTraffic(
      { amount: 0, x: 0, y: 0, dir: 1, size: 1, boxy: 0 },
      { level: 0, x: 0 },
      { r: 0.2, g: 0, b: 0.1 },
    );
    lights.update(1 / 60);
    expect(lights.state.ambient[0]).toBeGreaterThan(plain[0] + 0.15);
    expect(lights.state.ambient[1]).toBeCloseTo(plain[1], 2);
  });

  it('dims the room for what stands in the window, and floods it for a searchlight', () => {
    const lights = new LightRig(seededRng(1));
    lights.traffic = 0;
    lights.setTraffic({ amount: 0, x: 0, y: 0, dir: 1, size: 1, boxy: 0 }, { level: 0, x: 0 });
    lights.update(1 / 60);
    expect(lights.state.key).toBe(1);
    lights.setTraffic({ amount: 1, x: 0, y: 0, dir: 1, size: 1, boxy: 0 }, { level: 0, x: 0 });
    lights.update(1 / 60);
    const speeder = lights.state.key;
    lights.setTraffic({ amount: 1, x: 0, y: 0, dir: 1, size: 2.6, boxy: 1 }, { level: 0, x: 0 });
    lights.update(1 / 60);
    expect(speeder).toBeLessThan(1);
    expect(lights.state.key).toBeLessThan(speeder);
    lights.setTraffic({ amount: 0, x: 0, y: 0, dir: 1, size: 1, boxy: 0 }, { level: 0.8, x: 0.4 });
    lights.update(1 / 60);
    expect(lights.state.sweep).toBeGreaterThan(0.8);
    expect(lights.state.sweepX).toBeCloseTo(0.4);
    expect(lights.state.level).toBeGreaterThan(2);
  });

  it('sends the hauler round once in five minutes, however busy the sky', () => {
    expect(HAULER_EVERY).toBe(300);
    for (const density of [0.5, 1, 2.5]) {
      const traffic = new Traffic(seededRng(31));
      traffic.density = density;
      const calls: number[] = [];
      let there = false;
      // (a coarse step: this is twenty minutes of sky)
      for (let t = 0; t < 1200; t += 0.25) {
        traffic.update(0.25);
        const now = traffic.sightsFrom(EYE).some((s) => s.kind === 'hauler') || !!haulerOf(traffic);
        if (now && !there) calls.push(t);
        there = now;
      }
      expect(calls.length).toBeGreaterThanOrEqual(3);
      expect(calls.length).toBeLessThanOrEqual(4);
      expect(calls[0]).toBeGreaterThan(200); // not straight away
      for (let i = 1; i < calls.length; i++) {
        expect(calls[i] - calls[i - 1]).toBeGreaterThan(270);
        expect(calls[i] - calls[i - 1]).toBeLessThan(345);
      }
    }
  }, 180000);

  it('brings the barge past at a height of its own each time, riding the air a very little', () => {
    type Passing = { screen?: unknown; root: THREE.Group; t: number };
    const heights: number[] = [];
    let mostHeave = 0,
      mostLean = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const traffic = new Traffic(seededRng(seed));
      traffic.density = 0;
      // (going by along the building, as it mostly does: not off down the street, which climbs)
      traffic.sendBarge(false);
      const barge = () => (traffic as unknown as { craft: Passing[] }).craft.find((c) => c.screen);
      const ys: number[] = [];
      for (let t = 0; t < 30; t += 1 / 30) {
        traffic.update(1 / 30);
        const b = barge();
        if (!b) break;
        ys.push(b.root.position.y);
        // it stays upright, near enough: a fraction of a degree off level, never more
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(b.root.quaternion);
        mostLean = Math.max(mostLean, Math.acos(Math.min(1, up.y)));
      }
      expect(ys.length).toBeGreaterThan(300);
      heights.push(ys[Math.floor(ys.length / 2)]);
      // what is left when its steady climb or sinking is taken away is the heave: a hand's breadth
      for (let i = 30; i < ys.length - 30; i++)
        mostHeave = Math.max(mostHeave, Math.abs(ys[i] - (ys[i - 30] + ys[i + 30]) / 2));
    }
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.6); // not the same height twice
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(3.5); // but always squarely in the window
    expect(mostHeave).toBeGreaterThan(0.01);
    expect(mostHeave).toBeLessThan(2.5 * BARGE_RIDE.heave); // very little
    expect(mostLean).toBeGreaterThan(0.001);
    expect(mostLean).toBeLessThan(0.07); // (its way itself climbs or sinks by a degree or two; the ride adds a fraction of one)
  }, 120000);

  it('hangs the hauler far enough off the glass that no part of it, swinging round, comes into the wall', () => {
    // (it was six and a half out at the nearest, and nearly ten long: its tail lamps came through the wall as it turned to go)
    expect(HAULER_STANDS.off[0]).toBeGreaterThan(9);
    expect(HAULER_STANDS.least).toBeGreaterThan(8.5);
    // (and not so far that it no longer fills the window)
    expect(HAULER_STANDS.off[1]).toBeLessThan(14);
    type Great = { hauler: boolean; root: THREE.Group; lamps: Array<{ mesh: THREE.Object3D }> };
    const outer = WALL.at - WALL.deep;
    const p = new THREE.Vector3();
    let nearest = Infinity;
    // (these seeds include the calls that brought it furthest into the wall, as it was)
    for (const seed of [2, 9, 10, 14, 20, 24, 25, 26, 35, 47, 51, 60])
      for (const intoTheCity of [false, true]) {
        const traffic = new Traffic(seededRng(seed));
        traffic.density = 0;
        traffic.sendHauler(intoTheCity);
        for (let t = 0; t < 90; t += 1 / 20) {
          traffic.update(1 / 20);
          const great = (traffic as unknown as { craft: Great[] }).craft.find((c) => c.hauler);
          if (!great) break;
          great.root.updateMatrixWorld(true);
          // every lamp on it, and every corner of the box its hull fits in
          const box = new THREE.Box3();
          for (const lamp of great.lamps) box.expandByPoint(lamp.mesh.getWorldPosition(p));
          const hull = (great.root.children.find((o) => (o as THREE.Mesh).isMesh) as THREE.Mesh).geometry;
          hull.computeBoundingBox();
          const { min, max } = hull.boundingBox!;
          for (const x of [min.x, max.x])
            for (const y of [min.y, max.y])
              for (const z of [min.z, max.z]) box.expandByPoint(p.set(x, y, z).applyMatrix4(great.root.matrixWorld));
          // (only while it is before this wall at all, and not gone round the corner of the building)
          if (box.min.x < 30 && box.max.x > -40) nearest = Math.min(nearest, outer - box.max.z);
        }
      }
    expect(nearest).toBeGreaterThan(0.6);
    expect(nearest).toBeLessThan(6);
  });

  it('brings the hauler by a different way each time, and never jolts it round', () => {
    type Calling = {
      hauler: boolean;
      root: THREE.Group;
      visit?: { clock: number; arriveFor: number; hoverFor: number; yaw: number };
    };
    const stops: THREE.Vector3[] = [],
      cameFrom: THREE.Vector3[] = [],
      drifted: number[] = [];
    for (let seed = 1; seed <= 26; seed++) {
      const traffic = new Traffic(seededRng(seed));
      traffic.density = 0;
      traffic.sendHauler();
      const hauler = () => (traffic as unknown as { craft: Calling[] }).craft.find((c) => c.hauler);
      const dt = 1 / 60;
      let yaw = 0,
        rate = 0,
        was: THREE.Vector3 | undefined,
        speedWas = 0,
        first: THREE.Vector3 | undefined,
        atRest: THREE.Vector3 | undefined,
        leaving: THREE.Vector3 | undefined;
      for (let t = 0; t < 45; t += dt) {
        traffic.update(dt);
        const h = hauler();
        if (!h?.visit) break;
        const v = h.visit;
        const hovering = v.clock >= v.arriveFor && v.clock < v.arriveFor + v.hoverFor;
        first ??= h.root.position.clone();
        if (t > 0.2) {
          const now = (v.yaw - yaw) / dt;
          // its nose is never told to be somewhere else all at once: no sudden wrench on the helm
          if (hovering) expect(Math.abs(now - rate) / dt).toBeLessThan(1.3);
          rate = now;
          // nor does it lurch: its pace changes by little from one moment to the next
          const speed = h.root.position.distanceTo(was!) / dt;
          if (t > 0.5 && v.clock < v.arriveFor + v.hoverFor + 3)
            expect(Math.abs(speed - speedWas) / dt).toBeLessThan(4);
          speedWas = speed;
        }
        yaw = v.yaw;
        was = h.root.position.clone();
        if (hovering && !atRest) atRest = h.root.position.clone();
        if (hovering) leaving = h.root.position.clone();
      }
      expect(atRest && leaving && first).toBeTruthy();
      stops.push(atRest!);
      cameFrom.push(first!.clone().sub(atRest!).normalize());
      drifted.push(atRest!.distanceTo(leaving!));
    }
    // it stops in a different place each time, across a good part of the window and at different distances
    const span = (pick: (p: THREE.Vector3) => number) => Math.max(...stops.map(pick)) - Math.min(...stops.map(pick));
    expect(span((p) => p.x)).toBeGreaterThan(3);
    expect(span((p) => p.y)).toBeGreaterThan(1);
    expect(span((p) => p.z)).toBeGreaterThan(2.5);
    // it comes from the side, from below, from above and from far off
    expect(cameFrom.some((d) => Math.abs(d.x) > 0.8)).toBe(true);
    expect(cameFrom.some((d) => d.y < -0.6)).toBe(true);
    expect(cameFrom.some((d) => d.y > 0.5)).toBe(true);
    // and while it hangs there it shifts its ground, by more one time than another
    expect(Math.max(...drifted)).toBeGreaterThan(1);
    expect(Math.max(...drifted) - Math.min(...drifted)).toBeGreaterThan(0.5);
  }, 120000);

  it('cuts the window light off by exactly as much of the window as a great craft covers, as it covers it', () => {
    const traffic = new Traffic(seededRng(12));
    traffic.density = 0;
    traffic.sendBarge();
    const lights = new LightRig(seededRng(1));
    lights.traffic = 0;
    let most = 0,
      keyAtMost = 1,
      last = 0,
      jump = 0;
    for (let t = 0; t < 30; t += 1 / 60) {
      traffic.update(1 / 60);
      lights.setTraffic(traffic.shadow, traffic.beam);
      lights.update(1 / 60);
      const cover = lights.state.cover;
      expect(cover).toBeGreaterThanOrEqual(0);
      expect(cover).toBeLessThanOrEqual(1);
      jump = Math.max(jump, Math.abs(cover - last));
      last = cover;
      if (cover > most) {
        most = cover;
        keyAtMost = lights.state.key;
      }
      // the light follows the cover in the same frame, with nothing left over
      expect(lights.state.key).toBeLessThanOrEqual(1 - 0.85 * cover + 1e-9);
    }
    expect(most).toBeGreaterThan(0.85); // squarely in the window it hides nearly all of it
    expect(keyAtMost).toBeLessThan(0.3);
    expect(jump).toBeLessThan(0.03); // and it comes over the window steadily, as the barge does
    expect(lights.state.cover).toBe(0); // gone, and the window is clear again
    // a speeder covers only a sliver
    const quick = new Traffic(seededRng(4));
    quick.density = 0;
    quick.sendSpeeder();
    let sliver = 0;
    for (let t = 0; t < 4; t += 1 / 60) {
      quick.update(1 / 60);
      sliver = Math.max(sliver, quick.shadow.cover);
    }
    expect(sliver).toBeGreaterThan(0);
    expect(sliver).toBeLessThan(0.2);
  });

  it("keeps a flyer's light behind whatever stands in the window, but not a searchlight that is on it", () => {
    const clear = { amount: 0, x: 0, y: 0, dir: 1, size: 1, boxy: 0 };
    const barge = { amount: 1, x: 0, y: 0, dir: 1, size: 2.6, boxy: 1 };
    /** The most a flyer's pass comes to, with this standing in the window. */
    const pass = (shadow: typeof clear) => {
      const lights = new LightRig(seededRng(3));
      lights.traffic = 0;
      lights.trigger();
      let flood = 0,
        sweep = 0;
      for (let t = 0; t < 6; t += 1 / 60) {
        lights.setTraffic(shadow, { level: 0, x: 0 });
        lights.update(1 / 60);
        flood = Math.max(flood, lights.state.flood);
        sweep = Math.max(sweep, lights.state.sweep);
      }
      return { flood, sweep, after: lights.state };
    };
    const open = pass(clear),
      blocked = pass(barge);
    // with nothing in the way, what lights the haze outside is what pours into the room
    expect(open.flood).toBeGreaterThan(0.6);
    expect(open.sweep).toBeCloseTo(open.flood);
    // with a barge in the window the haze beyond it is lit just the same, but little of it gets in
    expect(blocked.flood).toBeCloseTo(open.flood);
    expect(blocked.sweep).toBeLessThan(open.sweep * 0.25);
    // and when the flyer has gone, so has its light
    expect(open.after.flood).toBe(0);
    expect(open.after.sweep).toBe(0);
    // a searchlight is on the craft itself: the craft does not stand in its way
    const lights = new LightRig(seededRng(3));
    lights.traffic = 0;
    lights.setTraffic(barge, { level: 0.9, x: -0.3 });
    lights.update(1 / 60);
    expect(lights.state.sweep).toBeGreaterThan(0.9);
    expect(lights.state.flood).toBe(0);
  });

  it("shows a searchlight's glare where its lamp is, swelling as the beam comes round onto the window", () => {
    const traffic = new Traffic(seededRng(8));
    traffic.density = 0;
    traffic.sendHauler();
    const glares = () =>
      traffic.group.children.filter(
        (o) => (o as THREE.Mesh).geometry?.type === 'PlaneGeometry' && o.children.length === 0,
      ) as Array<THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>>;
    expect(glares()).toHaveLength(3); // one to each searchlight
    let brightest = 0,
      largest = 0,
      smallestShown = Infinity;
    for (let t = 0; t < 22; t += 1 / 30) {
      traffic.update(1 / 30);
      const body = haulerOf(traffic);
      if (!body) break;
      for (const g of glares()) {
        const level = g.material.uniforms.uLevel.value as number;
        // it is drawn only while its beam is anywhere near the window
        expect(g.visible).toBe(level > 0.01);
        if (!g.visible) continue;
        brightest = Math.max(brightest, level);
        largest = Math.max(largest, g.scale.x);
        smallestShown = Math.min(smallestShown, g.scale.x);
        // it belongs to its lamp, slung under the hull: it stands where the lamp is, and is drawn in line with it
        expect(Math.abs(g.position.z - body.position.z)).toBeLessThan(3);
        expect(g.position.y).toBeLessThan(body.position.y);
        expect(Math.abs(g.position.x - body.position.x)).toBeLessThan(6);
        // ...on a sheet of air just outside the wall, wherever it is looked at from: nearer than anything
        // that flies (so the hull, turning, cannot cut into it), and the other side of the wall and the blind
        for (const eye of [EYE, new THREE.Vector3(1.6, 2.4, 9.5), new THREE.Vector3(0.3, -0.4, 11.2)]) {
          const seen = glareSeenFrom(eye, g.position);
          expect(seen.at.z).toBeCloseTo(GLARE_SHEET.z, 6);
          expect(seen.at.z).toBeGreaterThan(body.position.z + 3);
          expect(seen.at.z).toBeLessThan(WALL.at - WALL.deep);
          // in line with the lamp from that eye
          const toLamp = g.position.clone().sub(eye).normalize(),
            toGlare = seen.at.clone().sub(eye).normalize();
          expect(toLamp.dot(toGlare)).toBeCloseTo(1, 9);
          // and covering what it would have covered out at the lamp
          expect((g.scale.x * seen.shrink) / seen.at.distanceTo(eye)).toBeCloseTo(
            g.scale.x / g.position.distanceTo(eye),
            9,
          );
        }
        // (where that is depends on where the eye is: it is not one place)
        expect(
          glareSeenFrom(EYE, g.position).at.distanceTo(glareSeenFrom(new THREE.Vector3(3, 2, 9), g.position).at),
        ).toBeGreaterThan(0.2);
      }
      // what floods the room is as strong as the strongest glare
      expect(traffic.beam.level).toBeCloseTo(
        Math.max(0, ...glares().map((g) => g.material.uniforms.uLevel.value as number)),
        5,
      );
    }
    expect(brightest).toBeGreaterThan(0.5);
    expect(largest).toBeGreaterThan(smallestShown * 2);
    // and they go when the hauler goes
    for (let t = 0; t < 30; t += 1 / 30) traffic.update(1 / 30);
    expect(haulerOf(traffic)).toBeUndefined();
    expect(glares()).toHaveLength(0);
  }, 60000);

  it('places the glare for whichever eye is looking, in the drawing itself', () => {
    // (the shader does the sum glareSeenFrom does, with the place of the eye that is drawing)
    expect(glareVertex).toContain('cameraPosition');
    expect(glareVertex).toContain(
      'float shrink = clamp((cameraPosition.z - uSheet) / max(cameraPosition.z - lamp.z, 1e-3), 0.0, 1.0);',
    );
    expect(glareVertex).toContain('mix(cameraPosition, lamp, shrink)');
    expect(glareVertex).toContain('position.xy * size * shrink');
    // a lamp dead ahead of an eye is drawn dead ahead of it
    const seen = glareSeenFrom(new THREE.Vector3(2, 3, 10), new THREE.Vector3(2, 3, -40));
    expect(seen.at.x).toBeCloseTo(2);
    expect(seen.at.y).toBeCloseTo(3);
    expect(seen.shrink).toBeCloseTo((10 - GLARE_SHEET.z) / 50);
  });

  it('keeps the sheet outside the wall: no glare is seen before its craft has come to the window', () => {
    // (It was first put just beyond the blind. But the blind hangs in the room, half a unit this side
    // of the wall, so the sheet was in the room too, in front of the wall: and every lamp's glare
    // was seen sliding along the wall before its craft had reached the opening.)
    expect(WINDOW.z).toBeGreaterThan(WALL.at); // the blind is this side of the wall
    // the sheet is beyond the wall's far face: all of the wall, and the lining of the opening through it, are nearer
    expect(GLARE_SHEET.z).toBeLessThan(WALL.at - WALL.deep);
    expect(GLARE_SHEET.z).toBeGreaterThan(WALL.at - WALL.deep - 0.2); // (and only just)
    // and nothing that flies comes as near: the closest lane's nearest craft is a clear unit and more further out
    expect(GLARE_SHEET.z).toBeGreaterThan(WINDOW.z - 2.6 + 1);
    // a searchlight's beam is cut off where the wall ends, not where the blind hangs
    expect(OUTSIDE_THE_WALL.distanceToPoint(new THREE.Vector3(0, 0, WALL.at - WALL.deep))).toBeCloseTo(0, 6);

    /** Where the line from an eye to a point goes through the face of the wall, as the window's own -1..1. */
    const throughWall = (eye: THREE.Vector3, point: THREE.Vector3) => {
      const k = (eye.z - WALL.at) / (eye.z - point.z);
      return {
        u: (eye.x + (point.x - eye.x) * k - WINDOW.x) / WINDOW.half,
        v: (eye.y + (point.y - eye.y) * k - WINDOW.y) / WINDOW.half,
      };
    };
    const inOpening = (at: { u: number; v: number }) => Math.abs(at.u) < 1 && Math.abs(at.v) < 1;
    let hidden = 0,
      shown = 0;
    for (const eye of [EYE, new THREE.Vector3(2.5, 2.2, 8), new THREE.Vector3(5.5, 3.6, 4.5)])
      // a craft's lamp coming along past the building, from well to one side of the window to well past the other
      for (let x = -40; x <= 60; x += 2.5)
        for (const beyond of [3, 8, 40]) {
          const lamp = new THREE.Vector3(x, 4.5, WINDOW.z - beyond);
          const glare = glareSeenFrom(eye, lamp).at;
          // the glare is the far side of the wall's face, and on the eye's own line to the lamp: so that line
          // goes through the wall's face at one and the same place for both, and the wall hides both or neither
          expect(glare.z).toBeLessThan(WALL.at);
          const lampAt = throughWall(eye, lamp),
            glareAt = throughWall(eye, glare);
          expect(glareAt.u).toBeCloseTo(lampAt.u, 9);
          expect(glareAt.v).toBeCloseTo(lampAt.v, 9);
          expect(inOpening(glareAt)).toBe(inOpening(lampAt));
          if (inOpening(lampAt)) shown++;
          else hidden++;
        }
    // (the lamps tried were mostly out of sight behind the wall, and some in the window)
    expect(hidden).toBeGreaterThan(40);
    expect(shown).toBeGreaterThan(6);
    // Put where it was, the sheet failed exactly this: it was nearer than the wall's face, so the wall hid none of it
    expect(WINDOW.z - 0.3).toBeGreaterThan(WALL.at);
  });
});
