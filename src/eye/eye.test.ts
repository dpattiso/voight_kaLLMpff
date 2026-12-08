import { describe, expect, it } from 'vitest';
import { loadEyeQuality, saveEyeQuality } from './EyeRenderer';
import { eyeFragment, eyeFragmentCinematic } from './eyeShader';
import { growVeins } from './eyeVeins';
import { FibreKind, growIris } from './irisFibres';
import { SHUTTER, between, drawingsFor, moments, travel, type Pose } from './shutter';

const count = (text: string, part: string) => text.split(part).length - 1;

describe('eye shaders', () => {
  it('builds each version as one complete program', () => {
    for (const shader of [eyeFragment, eyeFragmentCinematic]) {
      expect(count(shader, 'void main()')).toBe(1);
      expect(count(shader, 'gl_FragColor =')).toBe(1);
      expect(count(shader, '{')).toBe(count(shader, '}'));
    }
  });

  it('ray-traces only the cinematic eyeball', () => {
    expect(eyeFragmentCinematic).toContain('float hitSphere(');
    expect(eyeFragmentCinematic).toContain('roomSeenByEye(');
    expect(eyeFragment).not.toContain('hitSphere');
    // the helper functions have to be declared before main() uses them
    expect(eyeFragmentCinematic.indexOf('float hitSphere(')).toBeLessThan(eyeFragmentCinematic.indexOf('void main()'));
  });

  it('shapes and moves the lids the same way in both', () => {
    // everything up to the point where the lids' edges are known is common to the two
    const head = eyeFragment.slice(eyeFragment.indexOf('void main()'), eyeFragment.indexOf('float pastCorner'));
    expect(head.length).toBeGreaterThan(1000);
    expect(eyeFragmentCinematic).toContain(head);
  });

  it('lights the skin as a surface only in the cinematic eye', () => {
    expect(eyeFragmentCinematic).toContain('vec3 skinLit(');
    expect(eyeFragment).not.toContain('skinLit');
    expect(eyeFragment).toContain('vec3 lidSkin(');
  });
});

describe('eye quality setting', () => {
  const storage = (initial?: string) => {
    let value = initial ?? null;
    return { getItem: () => value, setItem: (_key: string, v: string) => void (value = v) };
  };

  it('is cinematic unless classic was chosen', () => {
    expect(loadEyeQuality(storage())).toBe('cinematic');
    expect(loadEyeQuality(storage('nonsense'))).toBe('cinematic');
    expect(loadEyeQuality(storage('classic'))).toBe('classic');
  });

  it('remembers a choice', () => {
    const s = storage();
    saveEyeQuality('classic', s);
    expect(loadEyeQuality(s)).toBe('classic');
    saveEyeQuality('cinematic', s);
    expect(loadEyeQuality(s)).toBe('cinematic');
  });

  it('survives storage that throws', () => {
    const broken = {
      getItem: (): string => {
        throw new Error('blocked');
      },
      setItem: (): void => {
        throw new Error('blocked');
      },
    };
    expect(loadEyeQuality(broken)).toBe('cinematic');
    expect(() => saveEyeQuality('classic', broken)).not.toThrow();
  });
});

describe('grown iris', () => {
  const iris = growIris(12.3);
  const vertices = iris.position.length / 2;

  it('grows the same iris from the same seed, and a different one from another', () => {
    const again = growIris(12.3);
    expect(again.position).toEqual(iris.position);
    expect(again.index).toEqual(iris.index);
    const other = growIris(12.4);
    expect(
      other.position.length === iris.position.length && other.position.every((v, i) => v === iris.position[i]),
    ).toBe(false);
  });

  it('is made of thousands of strands in every layer', () => {
    expect(iris.strands).toBeGreaterThan(2500);
    const kinds = new Set<number>();
    for (let i = 3; i < iris.tint.length; i += 4) kinds.add(iris.tint[i]);
    expect([...kinds].sort()).toEqual(Object.values(FibreKind));
  });

  it('gives every vertex its full set of attributes, all finite', () => {
    expect(iris.shape.length).toBe(vertices * 3);
    expect(iris.tint.length).toBe(vertices * 4);
    for (const values of [iris.position, iris.shape, iris.tint]) expect(values.every(Number.isFinite)).toBe(true);
    expect(iris.index.reduce((m, v) => Math.max(m, v), 0)).toBe(vertices - 1);
    expect(iris.index.length % 3).toBe(0);
  });

  it('keeps the strands on the iris', () => {
    const range = (values: Float32Array, step: number, offset: number) => {
      let lo = Infinity,
        hi = -Infinity;
      for (let i = offset; i < values.length; i += step) {
        lo = Math.min(lo, values[i]);
        hi = Math.max(hi, values[i]);
      }
      return [lo, hi];
    };
    // a strand may stray a little past the ends of the strip (it is drawn wrapped), never far
    const [uLo, uHi] = range(iris.position, 2, 0);
    expect(uLo).toBeGreaterThan(-0.1);
    expect(uHi).toBeLessThan(1.1);
    const [tLo, tHi] = range(iris.position, 2, 1);
    expect(tLo).toBeGreaterThan(-0.05);
    expect(tHi).toBeLessThan(1.05);
    const [hLo, hHi] = range(iris.shape, 3, 1);
    expect(hLo).toBeGreaterThan(0);
    expect(hHi).toBeLessThanOrEqual(1);
  });

  it('parts the upper strands around the crypts', () => {
    expect(iris.crypts.length).toBeGreaterThan(20);
    // Count the vertices of the upper layers that lie in the core of any pit, and
    // compare with how many would lie there if the pits had no effect. The odd
    // strand does bridge a pit, as in a real iris, but only the odd one.
    let upper = 0,
      inCores = 0;
    for (let i = 0; i < vertices; i++) {
      const kind = iris.tint[4 * i + 3];
      if (kind !== FibreKind.Mid && kind !== FibreKind.Front) continue;
      const u = iris.position[2 * i],
        t = iris.position[2 * i + 1];
      if (t < 0.3) continue;
      upper++;
      for (const crypt of iris.crypts) {
        const d = u - crypt.u;
        if (Math.abs(t - crypt.t) < crypt.halfT * 0.25 && Math.abs(d - Math.round(d)) < crypt.halfU * 0.3) {
          inCores++;
          break;
        }
      }
    }
    const coreArea = iris.crypts.reduce((sum, c) => sum + 0.5 * c.halfT * 0.6 * c.halfU, 0);
    const ifUnparted = (upper * coreArea) / 0.7;
    expect(ifUnparted).toBeGreaterThan(20);
    expect(inCores).toBeLessThan(0.25 * ifUnparted);
  });
});

describe('scope shutter', () => {
  const still: Pose = {
    gazeX: 0,
    gazeY: 0,
    headX: 0,
    headY: 0,
    headScale: 1,
    headRoll: 0,
    blink: 0,
    pupil: 0.4,
    lidLift: 0,
  };

  it('draws a still eye once', () => {
    expect(travel(still, still, 500)).toBe(0);
    expect(drawingsFor(0, 6)).toBe(1);
    expect(moments(1)).toEqual([1 - SHUTTER / 2]);
  });

  it('draws a darting eye and a blink several times, within the limit', () => {
    const dart = travel(still, { ...still, gazeX: 0.07 }, 440);
    expect(dart).toBeCloseTo(30.8);
    expect(drawingsFor(dart, 6)).toBe(6);
    expect(drawingsFor(dart, 3)).toBe(3);
    expect(drawingsFor(travel(still, { ...still, blink: 0.4 }, 440), 8)).toBeGreaterThan(4);
    expect(drawingsFor(4, 6)).toBe(1);
    expect(drawingsFor(1e9, 0)).toBe(1);
  });

  it('moves more pixels the closer the scope is zoomed', () => {
    const moved = { ...still, headX: 0.01, gazeY: -0.02 };
    expect(travel(still, moved, 2000)).toBeCloseTo(4 * travel(still, moved, 500));
  });

  it('spreads its moments evenly over the open shutter, ending at the present', () => {
    const at = moments(4);
    expect(at).toHaveLength(4);
    for (const t of at) {
      expect(t).toBeGreaterThan(1 - SHUTTER);
      expect(t).toBeLessThan(1);
    }
    expect(at[0] - at[1]).toBeCloseTo(SHUTTER / 4);
    // whatever the count, the exposure is centred on the same instant, so the picture does not jump when it changes
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(mean(moments(1))).toBeCloseTo(mean(moments(6)));
  });

  it('finds the pose part-way between two', () => {
    const to = { ...still, gazeX: 0.2, blink: 1, headScale: 1.1 };
    const half = between(still, to, 0.5);
    expect(half.gazeX).toBeCloseTo(0.1);
    expect(half.blink).toBeCloseTo(0.5);
    expect(half.headScale).toBeCloseTo(1.05);
    expect(between(still, to, 1)).toEqual(to);
  });
});

describe('grown veins', () => {
  const veins = growVeins(12.3);
  const vertices = veins.position.length / 2;

  it('grows the same vessels from the same seed, and different ones from another', () => {
    expect(growVeins(12.3).position).toEqual(veins.position);
    expect(growVeins(12.4).position.length === veins.position.length).toBe(false);
  });

  it('branches into many vessels, all finite and inside the eye', () => {
    expect(veins.vessels).toBeGreaterThan(40);
    expect(veins.shape.length).toBe(vertices * 3);
    expect(veins.position.every(Number.isFinite)).toBe(true);
    expect(veins.shape.every(Number.isFinite)).toBe(true);
    for (let i = 0; i < vertices; i++) {
      const r = Math.hypot(veins.position[2 * i], veins.position[2 * i + 1]);
      expect(r).toBeGreaterThan(0.95); // never onto the iris
      expect(r).toBeLessThan(2.6);
    }
  });

  it('says how far in each point is, so that their reach can be set', () => {
    let nearEdge = 0,
      nearIris = 0;
    for (let i = 0; i < vertices; i++) {
      const reach = veins.shape[3 * i + 1];
      expect(reach).toBeGreaterThanOrEqual(0);
      expect(reach).toBeLessThanOrEqual(1);
      const r = Math.hypot(veins.position[2 * i], veins.position[2 * i + 1]);
      if (r > 1.9) nearEdge = Math.max(nearEdge, reach);
      if (r < 1.15) nearIris = nearIris === 0 ? reach : Math.min(nearIris, reach);
    }
    expect(nearEdge).toBeLessThan(0.2);
    expect(nearIris).toBeGreaterThan(0.8);
  });
});
