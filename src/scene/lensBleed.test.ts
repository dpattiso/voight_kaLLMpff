import { BokehMaterial } from 'postprocessing';
import { describe, expect, it } from 'vitest';
import { HELD_BACK, heldBack } from './lensBleed';

describe("the lens's blur, kept behind what is in front of it", () => {
  it("alters the library's blur shader where it gathers, and says so if that shader has changed", () => {
    for (const fill of [false, true]) {
      const was = new BokehMaterial(fill, false).fragmentShader;
      const is = heldBack(was);
      // it is told how far off each place is, and takes nothing from one that is well behind
      expect(is).toContain('uniform highp sampler2D sceneDepth;');
      expect(is).toContain('float kept(vec2 uv, float here)');
      expect(is).toContain('float k=kept(uv,here);acc+=k*texture2D(inputBuffer,uv);got+=k;');
      expect(is).toContain('if(kept(uv,here)>0.5)maxValue=max(texture2D(inputBuffer,uv),maxValue);');
      // (what it gathered is shared among what was kept, and if nothing was, the place is left as it is)
      expect(is).toContain('gl_FragColor=got>0.5?acc/got:texture2D(inputBuffer,vUv);');
      expect(is).not.toContain('gl_FragColor=acc/64.0;');
    }
    expect(() => heldBack('void main(){}')).toThrow(/has changed/);
  });

  it('keeps what is beside a thing and drops what is far behind it', () => {
    const kept = (here: number, there: number) => {
      const from = here * HELD_BACK.from[0] + HELD_BACK.from[1],
        wholly = here * HELD_BACK.wholly[0] + HELD_BACK.wholly[1];
      const t = Math.min(1, Math.max(0, (there - from) / (wholly - from)));
      return 1 - t * t * (3 - 2 * t);
    };
    // the barge before the window, and the city's lamps far behind it: none of them
    expect(kept(33, 170)).toBe(0);
    // the nearer tower, and the highway behind it: none
    expect(kept(170, 390)).toBe(0);
    // a place beside it on the same thing, a little further off: all of it
    expect(kept(33, 36)).toBe(1);
    expect(kept(170, 185)).toBe(1);
    // and what is nearer is always kept: the thing in front is blurred over what is behind it
    expect(kept(170, 33)).toBe(1);
  });
});
