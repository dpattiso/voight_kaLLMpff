import { describe, expect, it } from 'vitest';
import { seededRng } from '../sim/rng';
import { LightRig } from './LightRig';
import { Traffic } from './Traffic';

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

  it('brings the hauler past slowly, blotting out the window and playing its searchlights on it', () => {
    const traffic = new Traffic(seededRng(8));
    traffic.density = 0;
    let announced = 0;
    traffic.onHauler = (seconds) => (announced = seconds);
    traffic.sendHauler();
    traffic.sendHauler(); // there is only ever one
    const seen = watch(traffic, 20);
    expect(announced).toBeGreaterThan(8);
    expect(seen.boxy).toBe(1);
    expect(seen.size).toBeGreaterThan(2);
    expect(seen.beam).toBeGreaterThan(0.5);
    expect(traffic.shadow.amount).toBe(0); // and it is gone again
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
});
