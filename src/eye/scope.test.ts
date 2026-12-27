import { describe, expect, it } from 'vitest';
import { EyeRenderer, MM_PER_UNIT, RETICLE, SOFT_UNTIL, scopeSoftness } from './EyeRenderer';
import { IRIS_RADIUS, eyeFragment } from './eyeShader';
import { scopeFragment } from './scopeShader';
import { MANUAL } from '../game/manual';

describe("the scope's picture", () => {
  it('has a lens that is really there only for filming: in the game every ray comes in side by side, as before', () => {
    const eye = new EyeRenderer();
    expect(eye.uniforms.uLensNear.value).toBe(0);
    expect(eyeFragment).toContain('vec3 lookedAlong = vec3(0.0, 0.0, -1.0);');
    // (nothing changes which way a ray goes but a lens that is near)
    expect(eyeFragment.match(/lookedAlong = /g)).toHaveLength(2);
    expect(eyeFragment.match(/if \(uLensNear > 0\.0\)/g)).toHaveLength(2);
  });

  it('is a hard print: dark shadows, burning lights, cold in the blacks and warm in the lights', () => {
    const print = /const vec2 PRINT = vec2\(([\d.]+), ([\d.]+)\);/.exec(scopeFragment)!;
    // most of a full S of contrast (it was a third of one), and the blacks let fall away
    expect(Number(print[1])).toBeGreaterThan(0.7);
    expect(Number(print[1])).toBeLessThanOrEqual(1);
    expect(Number(print[2])).toBeGreaterThan(0.015);
    expect(Number(print[2])).toBeLessThan(0.06); // (but not so far that the lids' shadows are a hole)
    // the same S, done here: what was a fifth is under a seventh, what was four fifths is over five sixths
    const hard = (x: number) => {
      const k = Number(print[1]);
      const s = x + (x * x * (3 - 2 * x) - x) * k;
      return Math.max(s - Number(print[2]), 0) / (1 - Number(print[2]));
    };
    expect(hard(0.2)).toBeLessThan(0.14);
    expect(hard(0.8)).toBeGreaterThan(0.83);
    expect(hard(1)).toBeCloseTo(1, 9);
    expect(hard(0.02)).toBe(0);
    // its shadows are green-blue and its lights amber
    const cast = (name: string) =>
      new RegExp(`const vec3 ${name} = vec3\\(([\\d.]+), ([\\d.]+), ([\\d.]+)\\);`)
        .exec(scopeFragment)!
        .slice(1)
        .map(Number);
    const shadows = cast('SHADOWS_ARE'),
      lights = cast('LIGHTS_ARE');
    expect(shadows[2]).toBeGreaterThan(shadows[1]);
    expect(shadows[1]).toBeGreaterThan(shadows[0] + 0.15);
    expect(lights[0]).toBeGreaterThan(lights[1]);
    expect(lights[1]).toBeGreaterThan(lights[2] + 0.08);
    // and the eyepiece's dark surround closes in sooner than it did
    expect(scopeFragment).toContain('float surround = mix(0.02, 1.0, smoothstep(1.32, 0.52, r));');
    expect(scopeFragment).toContain(': surround;');
  });

  it('looks at an eye lit softly, from overhead and one side, with the room filling its shadows in very little', () => {
    const eye = new EyeRenderer();
    // no hard lamp close by: the light from the side is a dim one, less than what comes down from overhead,
    // and there is a very little on the other side of the eye (it was one lamp, six times as bright, and warm)
    expect(eye.lamp).toBeLessThan(0.6);
    expect(eye.lamp).toBeGreaterThan(0.2);
    expect(eye.overhead).toBeGreaterThan(eye.lamp);
    expect(eye.softFill).toBeGreaterThan(0.03);
    expect(eye.softFill).toBeLessThan(0.3 * eye.lamp);
    expect(eye.fill).toBeLessThan(0.1);
    expect(eye.fill).toBeGreaterThan(0.03); // (not nothing: the dark side of the face is still a face)
    // shadows on the face are deep: what the brow and nose keep off, what the face's own roundness keeps off the lamp, what a lid throws
    const kept = (pattern: RegExp) => Number(pattern.exec(eyeFragment)![1]);
    expect(kept(/return 1\.0 - ([\d.]+) \* smoothstep\(0\.0, 1\.0, blocked\);/)).toBeGreaterThan(0.7);
    expect(kept(/return 1\.0 - ([\d.]+) \* smoothstep\(0\.0, 1\.0, inWay\);/)).toBeGreaterThan(0.9);
    expect(kept(/const float LID_SHADOW_DEEP = ([\d.]+);/)).toBeGreaterThan(0.75);
    // and the lamp's pool is tight: beyond it there is next to nothing
    expect(kept(/const float LAMP_POOL = ([\d.]+);/)).toBeLessThan(1.15);
    expect(kept(/return ([\d.]+) \+ skirt \+ 1\.5 \* pool/)).toBeLessThan(0.02);
    // the print is the opening's: soft away from the iris, and green-blue in its shadows and middle tones
    expect(scopeFragment).toContain(
      'return min(abs(depth - uFocus) * uBlur * mix(1.0, uSideSoft.z, uSoftens) + sideSoft, 26.0);',
    );
    // That softness is for the eye seen whole. The examiner closes in to look for things (a serial number on
    // a lash is letters a few dots high), and by the time the scope is well in there is none of it left.
    expect(scopeSoftness(1)).toBe(1);
    expect(scopeSoftness(SOFT_UNTIL)).toBe(0);
    expect(scopeSoftness(4.5)).toBe(0);
    expect(scopeSoftness(1.5)).toBeGreaterThan(scopeSoftness(2));
    expect(scopeFragment).toContain('sideSoft = uSoftens * uSideSoft.x * smoothstep(');
    // and a number on a lash shows by the light that is on the lid now: the one overhead as well as the one from the side
    expect(eyeFragment).toMatch(
      /vec3 mark = mix\(col \* 2\.1 \+ [\d.]+ \* \(uKeyCol \* shade\.x \+ uLampCol \* lampLit \+ uTopCol \* topLit \+ uAmbient\)/,
    );
    expect(scopeFragment).toContain('uPrintCast.rgb, uPrintCast.a * (1.0 - smoothstep(0.35, 0.9, lum))');
    // but it still takes in the lids, where the flickers the examiner is watching for are (they are within 0.7 of its middle)
    expect(Math.exp(-(0.7 * 0.7) / kept(/const float LAMP_POOL = ([\d.]+);/) ** 2)).toBeGreaterThan(0.6);
  });
});

describe("the scope's reticle", () => {
  it('can be switched off, and is then not drawn at all', () => {
    expect(scopeFragment).toContain('uniform float uReticle;');
    // everything the machine draws over the picture is inside the one test, and scaled by the one number
    expect(scopeFragment).toContain('if (uReticle > 0.002) {');
    expect(scopeFragment).toMatch(/col \+= uReticle \* \(/);
    const after = scopeFragment.slice(scopeFragment.indexOf('void main()'));
    expect(after.match(/reticle\(/g)).toHaveLength(1);
    // (the old ring and cross, which could not be switched off, are gone from the picture's own sum)
    expect(after).not.toContain('0.16 * ring');
  });

  it('is told where the iris and the pupil are, how sharp the picture is, and whether the lid is shut', () => {
    for (const told of ['uIrisAt', 'uPupilR', 'uPupilMm', 'uMm', 'uSharp', 'uLidsShut'])
      expect(scopeFragment).toMatch(new RegExp(`uniform (float|vec3)\\s+${told};`));
    // what rides on the eye is put out while the lid is over it
    expect(scopeFragment).toContain('float open = 1.0 - smoothstep(0.25, 0.7, uLidsShut);');
    // and the brackets close on the ring as the lens finds its focus (their corners meet it: 0.468 across is 0.66 out)
    expect(scopeFragment).toContain('float reach = mix(0.56, 0.468, uSharp);');
    expect(0.468 * Math.SQRT2).toBeCloseTo(0.66, 2);
  });

  it('measures in millimetres at the eye', () => {
    // the iris, 0.78 of the eye's units in radius, is 11.7 mm across
    expect(2 * IRIS_RADIUS * MM_PER_UNIT).toBeCloseTo(11.7, 6);
    // a pupil a third of the iris wide therefore reads 3.9
    expect(2 * (1 / 3) * IRIS_RADIUS * MM_PER_UNIT).toBeCloseTo(3.9, 6);
    // the readout is two figures and a point, and cannot run past 9.9
    expect(scopeFragment).toContain('float mm = clamp(uPupilMm, 0.0, 9.9);');
    // the rule is a centimetre in millimetres, or close in (where a centimetre would not fit) a millimetre in tenths
    expect(scopeFragment).toContain('float part = 10.0 * uMm > 1.0 ? 0.1 : 1.0;');
  });

  it('rides on the pupil and the iris as the lens sees them', () => {
    // through the cornea the pupil looks wider than it is, by something over a tenth
    expect(RETICLE.pupil).toBeGreaterThan(1.08);
    expect(RETICLE.pupil).toBeLessThan(1.2);
    // and the ring of hours sits at the last of the iris that shows, a little inside where the iris ends
    expect(RETICLE.iris).toBeGreaterThan(0.88);
    expect(RETICLE.iris).toBeLessThanOrEqual(1);
    expect(scopeFragment).toContain('float hours = hair(rw - iris, px) * step(0.5, fract(aw / TURN * 60.0));');
    // twelve hours round it
    expect(scopeFragment).toContain('fract(aw / TURN * 12.0 + 0.5)');
  });

  it('draws its figures with seven bars, every one of the ten a different set', () => {
    const lit = /int\[10\]\(([^)]+)\)/
      .exec(scopeFragment)![1]
      .split(',')
      .map((x) => Number(x.trim()));
    expect(lit).toEqual([0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f]);
    expect(new Set(lit).size).toBe(10);
    // (eight lights all seven; one, two of them)
    expect(lit[8]).toBe(0x7f);
    expect(lit[1].toString(2).replace(/0/g, '')).toHaveLength(2);
  });

  it('is explained in the field manual, with the key that switches it', () => {
    const said = JSON.stringify(MANUAL);
    expect(said).toMatch(/R puts the machine's reticle on the picture or takes it off/);
  });
});
