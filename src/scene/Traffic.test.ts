import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { seededRng } from '../sim/rng';
import { LightRig } from './LightRig';
import { Traffic, BARGE_RIDE, HAULER_EVERY, EYE } from './Traffic';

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
    expect(traffic.group.children.length).toBeGreaterThanOrEqual(7);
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
    for (let t = 0; t < 40; t += 1 / 60) {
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
    expect(track.length / 60).toBeLessThan(33);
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
    expect(box.max.y - box.min.y).toBeLessThan(1.5);
    expect(lingered(track, 0.002).seconds).toBeLessThan(0.2);
    // and afterwards it is gone
    expect(haulerOf(traffic)).toBeUndefined();
    expect(traffic.shadow.amount).toBe(0);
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

  it('still keeps the near lane busy when it has the air to itself', () => {
    const traffic = new Traffic(seededRng(5));
    let passes = 0;
    traffic.onPass = () => passes++;
    for (let t = 0; t < 600; t += 1 / 30) traffic.update(1 / 30);
    expect(passes).toBeGreaterThan(25);
  }, 60000);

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
    const planes: THREE.Plane[] = [];
    haulerOf(traffic)!.traverse((o) => {
      const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      if (mesh.geometry?.type === 'ConeGeometry') planes.push(...(mesh.material.clippingPlanes ?? []));
    });
    expect(planes).toHaveLength(3);
    for (const plane of planes) {
      // a point in the room is cut away; a point outside the wall is kept
      expect(plane.distanceToPoint(new THREE.Vector3(2, 3, -5))).toBeLessThan(0);
      expect(plane.distanceToPoint(new THREE.Vector3(2, 3, -11.6))).toBeLessThan(0);
      expect(plane.distanceToPoint(new THREE.Vector3(2, 3, -14))).toBeGreaterThan(0);
    }
  });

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
      traffic.sendBarge();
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

  it('brings the hauler by a different way each time, and never jolts it round', () => {
    type Calling = {
      hauler: boolean;
      root: THREE.Group;
      visit?: { clock: number; arriveFor: number; hoverFor: number; yaw: number };
    };
    const stops: THREE.Vector3[] = [],
      cameFrom: THREE.Vector3[] = [],
      drifted: number[] = [];
    for (let seed = 1; seed <= 14; seed++) {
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
        // out in the air on the building's side of the craft, never through the wall
        expect(g.position.z).toBeGreaterThan(body.position.z - 4);
        expect(g.position.z).toBeLessThan(-12.5);
        expect(Math.abs(g.position.x - body.position.x)).toBeLessThan(6);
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
});
