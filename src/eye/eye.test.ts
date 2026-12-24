import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EYE_AIR } from './EyeSmoke';
import { CHARACTERS } from '../../server/characters';
import {
  IRIS_PRESETS,
  NATURAL_IRISES,
  DEFAULT_LOOK,
  EyeRenderer,
  FOCUS_FOLLOWS,
  LIGHT_OVERHEAD,
  GLASSES_ARE,
  GLASSES_KINDS,
  LENS_POWER_MOST,
  EYE_LIGHT,
  gazeIntoWindow,
} from './EyeRenderer';
import { BROWS_THICKEN, type EYE_FAMILIES, EYE_KINDS, EYE_MEASURES, individualLook } from './look';
import { IRIS_RADIUS, eyeFragment, numberFrom, ownNumbers, withTwinForLoops } from './eyeShader';
import { LID_VEIN_SPAN, LID_VEIN_UP, LID_VEINS_TALL, growLidVeins } from './eyeVeins';
import { growVeins } from './eyeVeins';
import { FibreKind, growIris } from './irisFibres';
import {
  LATE,
  LATE_ENOUGH,
  LATE_WITHIN,
  SETTLES,
  SHUTTER,
  ShutterBudget,
  TRIES_AGAIN,
  TRIES_AGAIN_AT_MOST,
  between,
  drawingsFor,
  moments,
  travel,
  type Pose,
} from './shutter';

const count = (text: string, part: string) => text.split(part).length - 1;

describe('eye shaders', () => {
  it('builds each version as one complete program', () => {
    for (const shader of [eyeFragment]) {
      expect(count(shader, 'void main()')).toBe(1);
      expect(count(shader, 'gl_FragColor =')).toBe(1);
      expect(count(shader, '{')).toBe(count(shader, '}'));
    }
  });

  it('ray-traces the eyeball', () => {
    expect(eyeFragment).toContain('float hitSphere(');
    expect(eyeFragment).toContain('roomSeenByEye(');
    // the helper functions have to be declared before main() uses them
    expect(eyeFragment.indexOf('float hitSphere(')).toBeLessThan(eyeFragment.indexOf('void main()'));
  });

  it('shapes and moves the lids the same way in both', () => {
    // everything up to the point where the lids' edges are known is common to the two
    const head = eyeFragment.slice(eyeFragment.indexOf('void main()'), eyeFragment.indexOf('float pastCorner'));
    expect(head.length).toBeGreaterThan(1000);
    expect(eyeFragment).toContain(head);
  });

  it('lights the skin as a surface', () => {
    expect(eyeFragment).toContain('vec3 skinLit(');
    expect(eyeFragment).toContain('vec3 lidSkin(');
  });

  it('treats the eyeball as a ball, and builds the inner corner in front of it', () => {
    // the white is followed to the ball's edge and no further: the old pretence that it ran on to the corners is gone
    expect(eyeFragment).toContain('float kept = min(miss, 0.985 * RG);');
    expect(eyeFragment).not.toContain('lim + 0.19 * RG');
    // the fold and the caruncle are a surface of their own, lit by their own slope
    expect(eyeFragment).toContain('vec2 cornerTissue(vec2 p, float mid, float gapH)');
    const corner = eyeFragment.slice(
      eyeFragment.indexOf('// ---------- the inner corner ----------'),
      eyeFragment.indexOf('// ---------- upper lid ----------'),
    );
    expect(corner).toContain('cornerTissue(s, mid, gapH)');
    expect(corner).toContain('depth = mix(depth, here.x, cover);');
    // where they are: the fold's edge lies on the ball, the caruncle beyond the ball's edge altogether
    const number = (name: string): number => {
      const found = eyeFragment.split('const float ' + name + ' = ')[1];
      return parseFloat(found);
    };
    const ball = number('RG') * IRIS_RADIUS;
    expect(Math.abs(number('PLICA_EDGE'))).toBeLessThan(ball);
    expect(Math.abs(number('CARUNCLE_X'))).toBeGreaterThan(ball);
    expect(Math.abs(number('CARUNCLE_X'))).toBeLessThan(Math.abs(number('X_IN')));
    // the fold is a crescent with its hollow toward the iris: in the middle of the opening its edge
    // stands back toward the nose, so the white of the ball runs on into the corner there
    expect(eyeFragment).toContain('return PLICA_EDGE + cornerOut - 0.085 * (1.0 - across * across);');
    expect(Math.abs(number('PLICA_EDGE')) + 0.085).toBeLessThan(ball);
    // and the caruncle is small beside the iris, though not a bead: some three millimetres across to the iris's twelve
    const size = eyeFragment.split('const vec2 CARUNCLE_SIZE = vec2(')[1].split(')')[0].split(',').map(Number);
    expect((2 * size[0]) / (2 * IRIS_RADIUS)).toBeGreaterThan(0.18);
    expect((2 * size[0]) / (2 * IRIS_RADIUS)).toBeLessThan(0.28);
    // (it is drawn out to a point into the corner, and lobed)
    expect(eyeFragment).toContain('q.y /= mix(0.5, 1.0, smoothstep(-1.0, 0.25, q.x));');
    expect(size[1]).toBeLessThan(size[0]);
    // the fold is flesh: pink, mottled and veined, and nothing like as pale as the white it lies on
    const fold = /vec3 foldSkin = mix\(vec3\(([\d.]+), ([\d.]+), ([\d.]+)\)/.exec(eyeFragment)!.slice(1).map(Number);
    const white = [0.9, 0.87, 0.82];
    expect(fold[1] / fold[0]).toBeLessThan(0.65); // green well under red: pink
    expect(white[1] / white[0]).toBeGreaterThan(0.9); // where the white is nearly neutral
    expect(corner).toContain('float vessels');
    expect(corner).toContain('float mottle');
    // a low swelling, not a bead: lobed, as a cluster of glands is
    expect(eyeFragment).toContain('float dome = pow(max(1.0 - dot(q, q), 0.0), 1.1) * lobes;');
    expect(eyeFragment).toContain('the punctum');
    // and the shape of the opening is the one both eyes have always had
    for (const shader of [eyeFragment]) {
      expect(shader).toContain('const float X_IN = -1.92;');
      expect(shader).toContain('float bay = smoothstep(0.0, 0.05, u) * pow(1.0 - u, 4.0);');
      expect(shader).not.toContain('float ease');
    }
  });

  it('carries cigarette smoke across the lens on the breath that blew it', () => {
    for (const shader of [eyeFragment]) expect(shader).toContain('uniform float uSmokeRise;');
    // it paints none of its own: it is shown a sheet of air worked out as a fluid, and draws the smoke that is in it
    expect(eyeFragment).not.toMatch(/density \*= smoothstep\(front \+ 0\.2, front - 0\.6, screen\.y\);/);
    expect(eyeFragment).toContain('vec4 air = smokeAt(at);');
    expect(eyeFragment).toContain('vec2 at = (q - uEyeAir.xy) / uEyeAir.zw;');
    expect(eyeFragment).not.toContain('float front = mix(-1.9, 2.1, uSmokeRise)');
  });
});

describe('the face round the eye', () => {
  const cinematic = eyeFragment;

  it('has a brow, loose hair, and a nose and brow that stand in the light', () => {
    for (const part of [
      'vec4 browHair(',
      'vec3 browAt(',
      'vec2 strayHair(',
      'float pastTheFace(',
      'float standsOut(',
    ]) {
      expect(count(cinematic, part)).toBe(1);
    }
    // what they keep off the face is taken off both lights before anything is lit by them
    expect(cinematic.indexOf('pastTheFace(s, uKeyDir), pastTheFace(s, uSweepDir)')).toBeLessThan(
      cinematic.indexOf('vec2 shadeSkin = shade;'),
    );
    // the nose is on the side of the inner corner: this is a left eye, seen from in front
    expect(cinematic).toMatch(/float nose = [\d.]+ \* smoothstep\(X_IN \+ [\d.]+, X_IN - [\d.]+, s\.x\)/);
  });

  it('folds the skin above the lid instead of sliding it', () => {
    // the crease is a fixed length of skin up from the lashes, and comes down with the lid once it is out from under the fold
    expect(cinematic).toContain('float creaseNow = yUp + plate;');
    expect(cinematic).toContain('float foldY = min(foldOpen, creaseNow)');
    // with the eye open the fold is exactly where it always was: the softening of that corner only comes in with a blink
    expect(cinematic).toContain('float kf = 0.12 * min(1.0, 5.0 * b);');
    // the loose skin is gathered toward the fold by as much as there is slack, and not otherwise moved
    expect(cinematic).toMatch(/float gathered = [\d.]+ \* spare \* exp\(-max\(above, 0\.0\)/);
    // the lid's wrinkles are in its skin, not rescaled as the fold moves
    expect(cinematic).toContain('float vm = e / platform;');
  });

  it('names nothing with a word the shading language keeps for itself', () => {
    // (one such name and the cinematic eye does not build at all: the game falls back to the classic eye without a word)
    const kept =
      'cast|input|output|common|partition|active|filter|sample|half|fixed|using|namespace|template|this|class|union|enum|typedef|goto|inline|noinline|public|static|extern|external|interface|long|short|double|unsigned|sizeof|volatile|resource|patch|subroutine|superp|smooth|flat|layout|centroid|invariant|precise|coherent|restrict|readonly|writeonly';
    const named = new RegExp(`(?:^|[^A-Za-z0-9_])(?:float|int|bool|vec[234]|mat[234]) +(?:${kept})(?![A-Za-z0-9_])`);
    for (const shader of [eyeFragment]) expect(shader).not.toMatch(named);
    // (and the check does catch one)
    expect('  float cast = 1.0;').toMatch(named);
    expect('  float shaded = 1.0;').not.toMatch(named);
  });

  it('cuts the opening as eyes are cut: angled at the outer corner, the upper lid shouldered by the nose, the lower an even bowl', () => {
    // (the cinematic eye only: the classic one is left as it was)
    expect(cinematic).toContain(
      'openUp = mix((upH * cutUpJoin + 0.05 * bayJoin) * nose, upH * cutUp + 0.05 * bay, joined);',
    );
    const num = (name: string) => Number(new RegExp(`const float ${name} = ([\\d.]+);`).exec(cinematic)![1]);
    expect(num('LOWER_DEEPER')).toBeCloseTo(1, 9);
    expect(num('CREASE_STANDS')).toBeGreaterThan(0.36);
    // the same sums, done here (a plain eye: not round, no fold, its own variation in the middle)
    const smooth = (a: number, b: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const upper = (m: number, round = 0, fold = 0) =>
      Math.sin(Math.PI * m ** 0.82) **
      (0.62 - 0.2 * round + 0.25 * fold + (1.05 - (0.62 - 0.2 * round + 0.25 * fold)) * smooth(0.42, 0.95, m));
    const lower = (m: number, round = 0) =>
      Math.sin(Math.PI * m ** 1.09) ** (0.72 - 0.26 * round + (0.95 - (0.72 - 0.26 * round)) * smooth(0.55, 0.97, m));
    expect(cinematic).toContain('float shoulder = 0.62 - 0.20 * uRound + 0.25 * uLidCut.x;');
    expect(cinematic).toContain('float p = mix(shoulder, 1.05, smoothstep(0.42, 0.95, m));');
    expect(cinematic).toContain('return pow(max(sin(3.14159265 * pow(m, 0.76 + 0.12 * mine)), 0.0), p);');
    expect(cinematic).toContain('float p = mix(0.72 - 0.26 * uRound, 0.95, smoothstep(0.55, 0.97, m));');
    expect(cinematic).toContain('return pow(max(sin(3.14159265 * pow(m, 1.04 + 0.10 * mine)), 0.0), p);');
    const top = (f: (m: number) => number) => {
      let at = 0;
      for (let m = 0; m <= 1; m += 0.005) if (f(m) > f(at)) at = m;
      return at;
    };
    // the upper lid is highest on the nose's side of the middle, the lower lowest on the other
    expect(top(upper)).toBeGreaterThan(0.36);
    expect(top(upper)).toBeLessThan(0.48);
    // (under the iris, whose middle is at 0.47 of the way: a hair to the outer side of it and no more. It was at 0.63, and
    // every eye sagged toward the temple.)
    expect(top(lower)).toBeGreaterThan(0.47);
    expect(top(lower)).toBeLessThan(0.56);
    // an even bowl: as deep a quarter of the way in from one corner as from the other, near enough
    expect(lower(0.25) / lower(0.78)).toBeGreaterThan(0.85);
    expect(lower(0.25) / lower(0.78)).toBeLessThan(1.2);
    // And in the picture it is level under the iris. The line the lids are hung from climbs toward the outer corner
    // (by 0.23 of the picture's units from end to end), so the lid is cut a little deeper on that side, by about as
    // much as the line has climbed between the iris's two edges: what is left over is a sixth of a millimetre.
    const climbs = 0.23 * 0.955 * (0.67 - 0.27);
    const deeper = 0.44 * (lower(0.67) - lower(0.27));
    expect(Math.abs(deeper - climbs)).toBeLessThan(0.04);
    // a shoulder by the nose: three quarters of its height a fifth of the way along
    expect(upper(0.2)).toBeGreaterThan(0.75);
    // and none on the other side: at the same distance from the outer corner it is at half, and falling in a nearly straight line
    expect(upper(0.8)).toBeLessThan(0.55);
    const fall = (m: number) => (upper(m) - upper(m + 0.05)) / 0.05;
    expect(fall(0.9) / fall(0.75)).toBeGreaterThan(0.8);
    expect(fall(0.9) / fall(0.75)).toBeLessThan(1.3);
    // the outer corner is an angle, not the end of a capsule: the lid comes to it at a slope, not straight down
    expect((upper(0.99) - upper(1)) / 0.01).toBeLessThan(3.5);
    expect((lower(0.99) - lower(1)) / 0.01).toBeLessThan(5);
    // the lower lid leaves the nose nearly level: a fifth of the way along it has dropped well under half its depth
    expect(lower(0.2)).toBeGreaterThan(0.55);
    // a round eye is fuller at the shoulders; a fold over the inner corner takes the upper one off
    expect(upper(0.15, 1)).toBeGreaterThan(upper(0.15));
    expect(upper(0.15, 0, 0.7)).toBeLessThan(upper(0.15));
    expect(lower(0.25, 1)).toBeGreaterThan(lower(0.25));
    // the old and the heavy-lidded lose the outer part of the opening to the skin over it, and the lower lid hangs
    expect(cinematic).toContain('float droops = (0.10 + 0.30 * uAge) * hood * smoothstep(0.42, 0.92, m);');
    expect(cinematic).toContain('float sags = uAge * uAge * (0.10 + 0.08 * smoothstep(0.3, 0.75, m));');
    // the outer corner stands above the inner by two millimetres or so (0.27 of the picture's units), before any tilt of the eye's own
    // (the last of the two: the first is the classic eye's, which the cinematic one then draws over)
    const corners = [
      ...cinematic.matchAll(/base = mix\(-([\d.]+) - 0\.5 \* uTilt, ([\d.]+) \+ 0\.5 \* uTilt, u\) - CORNERS_LOW;/g),
    ].pop()!;
    expect(Number(corners[1]) + Number(corners[2])).toBeGreaterThan(0.2);
    expect(Number(corners[1]) + Number(corners[2])).toBeLessThan(0.3);
  });

  it('hangs what is under an eye from its corners, and lets the brow run out', () => {
    // a bag's foot, and the creases, come up toward the lid at either end (they went away from it, and ringed the eye)
    expect(cinematic).toContain('float foot = 0.80 - 0.09 * x2;');
    expect(cinematic).toMatch(/float at = 0\.115 \+ 0\.074 \* k - \(0\.006 \+ 0\.009 \* k\) \* x2/);
    // the brow stands most over the eye, and less toward the nose and the temple
    expect(cinematic).toContain('float stands = 1.0 - 0.85 * over2;');
  });

  it('arches the brow over the eye, and grows the eyebrow on it', () => {
    const num = (name: string) => Number(new RegExp(`const float ${name} = ([\\d.]+);`).exec(cinematic)![1]);
    const low = num('BROW_LOW'),
      arch = num('BROW_ARCH');
    expect(cinematic).toContain('float arch = exp(-pow((x - 0.3) / 2.0, 2.0));');
    expect(cinematic).toContain('float line = BROW_LOW + BROW_ARCH * arch - 0.22 * smoothstep(1.4, 3.4, x);');
    const smooth = (a: number, b: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const line = (x: number) => low + arch * Math.exp(-(((x - 0.3) / 2) ** 2)) - 0.22 * smooth(1.4, 3.4, x);
    // an arch, and no rail: over the eye it stands the best part of half an eye's height above where it is by the nose
    // (it stood a tenth of that, and read as a bar across the face), and it comes down further still toward the temple
    expect(line(0.3) - line(-2.2)).toBeGreaterThan(0.4);
    expect(line(0.3) - line(2.6)).toBeGreaterThan(line(0.3) - line(-2.2));
    // its crest over the eye is a centimetre and a bit above the pupil (1 is 7.5 mm): it was a third as far again
    const rim = /const vec2 BROW_RIM = vec2\(([\d.]+), ([\d.]+)\);/.exec(cinematic)!;
    const crest = line(0.3) + Number(rim[2]);
    expect(crest).toBeGreaterThan(1.4);
    expect(crest).toBeLessThan(1.65);
    // the eyebrow lies on that crest and follows it: the rim's own line is in its height, and it has no height of its own
    expect(cinematic).toContain('float yc = browLine(s.x).x + BROW_Y +');
    expect(num('BROW_Y')).toBeCloseTo(Number(rim[2]), 1);
    // and what the brow keeps off the face follows the same arch
    expect(cinematic).toContain('float brow = 0.95 * smoothstep(rim - 0.5, rim + BROW_RIM.y, s.y)');
  });

  it('throws no shadows of the upper lashes up the lid from a lamp that is above them', () => {
    // (the sum divided by nothing and took a root of less than nothing, and all the skin above the lids came out black)
    expect(cinematic).toContain('if (lashTurn > 0.0 && runUp > 0.1) {');
  });

  it('rounds the inner corner off, and leaves the lids alone everywhere else', () => {
    for (const shader of [eyeFragment]) {
      // over the first seventh of the eye each lid follows a rounded nose, drawn to meet the lid's own curve where they join
      expect(shader).toContain('const float U_JOIN = 0.14;');
      expect(shader).toContain('float nose = sqrt(clamp(u / U_JOIN, 0.0, 1.0));');
      expect(shader).toContain('float joined = smoothstep(0.6 * U_JOIN, 1.3 * U_JOIN, u);');
      expect(shader).toContain(
        'float openUp = mix((upH * cutUpJoin + 0.05 * bayJoin) * nose, upH * cutUp + 0.05 * bay, joined);',
      );
    }
    // the same sum, done here, for a lid that would otherwise close on the corner as a wedge
    const U_JOIN = 0.14;
    const wedge = (u: number) => 3 * Math.max(0, u - 0.045); // (how the lid stands off, left to itself)
    const rounded = (u: number) => {
      const t = Math.min(1, Math.max(0, (u - 0.6 * U_JOIN) / (0.7 * U_JOIN)));
      const joined = t * t * (3 - 2 * t);
      return wedge(U_JOIN) * Math.sqrt(Math.min(1, Math.max(0, u / U_JOIN))) * (1 - joined) + wedge(u) * joined;
    };
    // beyond the join nothing has moved
    for (const u of [0.19, 0.3, 0.6, 1]) expect(rounded(u)).toBeCloseTo(wedge(u), 12);
    // at the corner itself it is shut, and there is no beak beyond it
    expect(rounded(0)).toBe(0);
    // it opens at once: a hundredth of the way along it stands off a quarter of what it does at the join
    expect(rounded(0.01)).toBeGreaterThan(0.25 * wedge(U_JOIN));
    expect(wedge(0.01)).toBe(0);
    // and it only ever widens from there
    for (let u = 0.005; u < 0.3; u += 0.005) expect(rounded(u + 0.005)).toBeGreaterThan(rounded(u));
  });

  it("is lit to be looked at, from above and round to the picture's right: not from where any lamp in the room stands", () => {
    expect(EYE_LIGHT.x).toBeGreaterThan(0.5); // well round to the picture's right
    // from above, so that the lid and the brow shade the top of the eye and the lower lid is lit
    expect(EYE_LIGHT.y).toBeGreaterThan(0.3);
    expect(EYE_LIGHT.y).toBeLessThan(0.55);
    // and well in front: it does not rake across the eye, as the machine's lamp did
    expect(EYE_LIGHT.z).toBeGreaterThan(0.4);
    // if the eye were a clock's face, the light is between one and three
    const hour = (Math.atan2(EYE_LIGHT.x, EYE_LIGHT.y) * 180) / Math.PI / 30;
    expect(hour).toBeGreaterThan(1);
    expect(hour).toBeLessThan(3);
    // and what rakes across the eye is thrown by the cornea on to the far side of the iris, which glows with it
    expect(cinematic).toMatch(
      /float thrown = rakes \* rakes \* rakes \* smoothstep\(-[\d.]+, [\d.]+, dot\(flatAt\.xy, farSide\)\);/,
    );
    expect(cinematic).toContain('float lampIn = max(lampLit, 0.58);');
    // its beam is a pool on the eye, and the eye's own roundness shadows the lid above it
    expect(cinematic).toContain('float lampHorizon(vec2 s)');
    expect(cinematic).toContain('float lampOnSkin = lampBase * lampHorizon(s);');
    expect(cinematic).toMatch(/float pool = exp\(-dot\(off, off\) \/ \(LAMP_POOL \* LAMP_POOL\)\);/);
    expect(EYE_LIGHT.length()).toBeCloseTo(1, 6);
    // it lights the white, the iris and the skin, and is mirrored in the cornea
    expect(cinematic).toContain('lightOnIris(flatAt, at, nIris, uLampDir * toHead, uLampCol * lampIn, lod, thick)');
    expect(cinematic).toContain('skinDiffuse(nSoft, n, uLampDir, lampHere, scatter)');
    expect(cinematic).toContain('float toLamp = dot(d, uLampDir);');
    // and its light travels under the skin and in the white: a glow past the edge of what it reaches directly
    expect(cinematic).toMatch(/vec3 under = vec3\([\d., ]+\) \* max\(exp\(-toLamp \* toLamp/);
    expect(cinematic).toMatch(/white \+= albedo \* uLampCol \* lampLit \* vec3\([\d., ]+\) \* [\d.]+ \* into \* into;/);
  });

  it('throws shadows from the lamp: the lashes up the lid and up the eye, the caruncle across the white', () => {
    // the lamp is low, so a shadow goes a long way: its reach is worked out from where the lamp is
    expect(cinematic).toContain('vec2 lampThrown = uLampDir.xy / max(uLampDir.z, 0.2);');
    // the lower lashes on the eye, the upper lashes on the lid, the lower lashes on the skin under their roots
    expect(count(cinematic, 'float runLo = -lampThrown.y * LASH_STANDS - 1.0;')).toBe(1);
    expect(count(cinematic, 'float runUp = 1.0 - lampThrown.y * LASH_STANDS;')).toBe(1);
    expect(count(cinematic, 'float runSkin = -lampThrown.y * LASH_STANDS - 1.0;')).toBe(1);
    // each is taken off the lamp's light only, and the skin gets the whole lamp back afterwards
    expect(count(cinematic, 'lampLit = lampOnSkin;')).toBeGreaterThanOrEqual(3);
    // the caruncle and its fold are tried as things standing in the lamp's way of the white beside them
    expect(cinematic).toMatch(/inWay = max\(inWay, \(cornerTissue0\(q, mid, gapH\)\.x - here - climbs \* d\)/);
    // with the light above, as it is, the shadows go down: the upper lashes' fall on the eye, not up the lid,
    // and the lower lashes' fall away from the eye, down the skin under them
    const thrownY = EYE_LIGHT.y / EYE_LIGHT.z;
    expect(thrownY).toBeGreaterThan(0.5);
    expect(1 - thrownY * 1.7).toBeLessThan(0);
    expect(-thrownY * 1.7 - 1).toBeLessThan(-2);
  });

  it('throws the lower lashes’ shadows on the eye soft: stripes that spread and run together, with no hard middle', () => {
    // they are not drawn as the lashes are (a solid stroke each, and a crease where two meet) ...
    const onEye = cinematic.slice(
      cinematic.indexOf('float runLo ='),
      cinematic.indexOf('The caruncle and the fold it sits on stand up'),
    );
    expect(onEye).not.toContain('lashStroke(');
    expect(onEye).toContain('lashShadow(xLash + 0.11, along,');
    // ... but as what a lamp of some size leaves behind a hair: wider the further the lash stood off
    expect(onEye).toContain('float spread = LASH_SHADOW.x + LASH_SHADOW.y * max(stood, 0.0);');
    const [, starts, grows, keeps] = /const vec3 LASH_SHADOW = vec3\(([\d.]+), ([\d.]+), ([\d.]+)\);/
      .exec(cinematic)!
      .map(Number);
    // (the lashes stand about a twentieth of the picture apart: a shadow starts half of that wide, and
    // by the time its lash stood a tenth of the picture off it is as wide as the gap, and they have run together)
    // (They were wider, and ran together sooner: that was asked for, and then was too flat. Each can now be
    // told from the next for most of its length.)
    expect(starts).toBeGreaterThan(0.014);
    expect(starts).toBeLessThan(0.025);
    expect(starts + grows * 0.1).toBeGreaterThan(0.045);
    // a shadow that has spread is paler by as much: each lash keeps back the same light, however wide its shadow
    expect(cinematic).toContain(
      'kept += keeps * (1.0 - 0.82 * clamp(u, 0.0, 1.0)) / (1.7725 * spread) * exp(-off * off) * within;',
    );
    // (so its darkest, right at the lid, is well short of black, and where they have run together it is a faint even shade)
    // (asked for twice: "too hard", and then "still too harsh")
    const darkest = keeps / (1.7725 * starts);
    // (and then "a bit flat": so a little darker than that came to, and still well short of black)
    expect(darkest).toBeGreaterThan(0.2);
    expect(darkest).toBeLessThan(0.34);
    expect(keeps * 15).toBeLessThan(0.15);
    // the shadows add, they do not take the darkest of them: no line where two meet
    expect(cinematic).toMatch(
      /float lashShadow\([^)]*\) \{[\s\S]*?float kept = 0\.0;[\s\S]*?kept \+= [\s\S]*?return min\(kept, 0\.9\);/,
    );
    // and it comes in and goes out along the lash with no sharp end
    expect(cinematic).toContain('float within = smoothstep(-0.14, 0.1, u) * smoothstep(1.08, 0.65, u);');
    // their shadows on the rim of the lid, between their roots and its edge, are the same soft ones
    expect(count(cinematic, 'lashStroke(xLash + 0.11, along,')).toBe(0);
    expect(count(cinematic, 'lashShadow(xLash + 0.11, along,')).toBe(2);
    expect(count(cinematic, 'float spread = LASH_SHADOW.x + LASH_SHADOW.y * max(stood, 0.0);')).toBe(2);
    // (the lashes themselves are drawn as before)
    // (rooted at the outer edge of the lid's rim, which has some width to it: and not all on one line, each a
    // little above or below its neighbours)
    expect(cinematic).toContain(
      'vec4 lower = lashStroke(lowX + 0.11, e - RIM_LO - 0.02 * (tn(vec2(lowX * 17.0, 7.3)) - 0.5),',
    );
  });

  it('never takes a power of a negative number at the outer corner', () => {
    // (beyond that corner the lid curves came out as no number at all, and the face there was not drawn)
    for (const shader of [eyeFragment]) expect(shader).not.toMatch(/pow\(sin\(/);
  });

  it("carries the skin relief at three sizes, so it shows from arm's length and still holds close to", () => {
    expect(cinematic).toContain('const float FINER = 0.27;');
    expect(cinematic).toContain('const float BROADER = 2.6;');
  });
});

describe('the one eye', () => {
  it('is the only one: the cheaper painted eye, and the setting that chose between them, are gone', () => {
    expect(eyeFragment).not.toContain('MACHINE_LAMP');
    expect(eyeFragment).not.toContain('#ifdef');
    // (the ray-traced ball, and lids lit as surfaces)
    expect(eyeFragment).toContain('float hitSphere(');
    expect(eyeFragment).toContain('vec3 skinLit(');
    const eye = new EyeRenderer();
    expect(eye.material.fragmentShader).toBe(eyeFragment);
    expect('setQuality' in eye).toBe(false);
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
    // (every layer but a collarette: none is drawn as a ribbon of its own. It is where the pupil's strands end
    // and the heavy cords begin, and the arches that join those cords are its scalloped edge.)
    expect([...kinds].sort()).toEqual(Object.values(FibreKind).filter((kind) => kind !== FibreKind.Collarette));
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
    // (they are in the arches of the collarette, one to an arch at the most, with a few small ones near the root)
    expect(iris.crypts.length).toBeGreaterThan(8);
    // Count the places along the cords of the upper layers that lie in the core of any pit, and
    // compare with how many would lie there if the pits had no effect. The odd
    // cord does bridge a pit, as in a real iris, but only the odd one. (The cords, that is: the loose
    // weave of finer strands under them is what shows in a pit, and is not parted by one.)
    let upper = 0,
      inCores = 0;
    for (const cord of iris.cords) {
      for (let i = 0; i < cord.path.length; i += 2) {
        const u = cord.path[i],
          t = cord.path[i + 1];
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

  it('covers the white in hundreds of fine twigs besides, which the scope can make out', () => {
    expect(veins.capillaries).toBeGreaterThan(400);
    expect(veins.capillaries).toBeGreaterThan(veins.vessels * 4);
    // they are marked as such (below zero where a vessel says how stout it is), and are thinner than any vessel
    let twigs = 0,
      widestTwig = 0,
      widestVessel = 0;
    for (let i = 0; i + 1 < vertices; i += 2) {
      const width = Math.hypot(
        veins.position[2 * i] - veins.position[2 * i + 2],
        veins.position[2 * i + 1] - veins.position[2 * i + 3],
      );
      if (veins.shape[3 * i + 2] < 0) {
        twigs++;
        widestTwig = Math.max(widestTwig, width);
        expect(veins.shape[3 * i + 2]).toBeGreaterThanOrEqual(-1);
      } else widestVessel = Math.max(widestVessel, width);
    }
    expect(twigs).toBeGreaterThan(5000);
    expect(widestTwig).toBeLessThan(widestVessel / 4);
    expect(widestTwig).toBeLessThan(0.012); // a few hundredths of a millimetre
    // the twigs are drawn into a channel of their own, and the eye reads it
    expect(eyeFragment).toContain('float twigs = vein.b');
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

describe("an eye of the subject's own", () => {
  const cast = CHARACTERS.map((c) => ({ c, look: individualLook(c.look, c.irisSeed) }));

  it('leaves nothing unsettled, and keeps every trait within what an eye can be', () => {
    for (const { c, look } of cast) {
      const within = (value: number, lo: number, hi: number, what: string) => {
        expect(value, `${c.id} ${what}`).toBeGreaterThanOrEqual(lo);
        expect(value, `${c.id} ${what}`).toBeLessThanOrEqual(hi);
      };
      within(look.lashDensity, 0.55, 1.35, 'lash density');
      within(look.lashLength, 0.85, 1.2, 'lash length');
      within(look.lowerLashes, 0.45, 1.25, 'lower lashes');
      within(look.caruncleSize, 0.8, 1.2, 'caruncle');
      within(look.fleshDepth, 0, 1, 'flesh');
      within(look.fleshGrain, 0.55, 1.45, 'grain');
      within(look.pores, 0.6, 1.6, 'pores');
      within(look.sheen, 0.55, 1.45, 'sheen');
      within(look.underEye, 0, 1, 'under the eye');
      within(look.freckles, 0, 1, 'freckles');
      for (const channel of [...look.lashColor, ...look.whiteTone, ...look.skin]) expect(channel).toBeGreaterThan(0);
      // lashes are hair: always much darker than the skin they grow from
      expect(look.lashColor[0]).toBeLessThan(0.35);
    }
  });

  it('is different for every subject, in every one of those traits', () => {
    const traits = [
      'lashDensity',
      'lashLength',
      'lowerLashes',
      'caruncleSize',
      'fleshDepth',
      'fleshGrain',
      'pores',
      'sheen',
      'underEye',
    ] as const;
    for (const trait of traits) {
      const values = cast.map(({ look }) => look[trait].toFixed(3));
      expect(new Set(values).size, trait).toBeGreaterThanOrEqual(cast.length - 1);
      const numbers = cast.map(({ look }) => look[trait]);
      expect(Math.max(...numbers) - Math.min(...numbers), trait).toBeGreaterThan(0.2);
    }
    // even two subjects whose files give the same complexion are not the same colour
    expect(new Set(cast.map(({ look }) => look.skin.map((v) => v.toFixed(3)).join())).size).toBe(cast.length);
    expect(new Set(cast.map(({ look }) => look.lashColor.map((v) => v.toFixed(3)).join())).size).toBeGreaterThan(5);
    // and several kinds of eye shadow, and of none, come through the door
    expect(new Set(cast.map(({ c }) => c.look.shadowColor.join())).size).toBeGreaterThan(4);
  });

  it('is the same every time the same subject sits down, and another for the next', () => {
    const first = CHARACTERS[0];
    expect(individualLook(first.look, first.irisSeed)).toEqual(individualLook(first.look, first.irisSeed));
    expect(individualLook(first.look, first.irisSeed + 0.1)).not.toEqual(individualLook(first.look, first.irisSeed));
    // a subject with no file at all still gets an eye of their own
    const anon = [1.5, 2.5, 3.5].map((seed) => individualLook(DEFAULT_LOOK, seed).lashDensity.toFixed(3));
    expect(new Set(anon).size).toBe(3);
  });

  it('keeps whatever the file says outright, and stays close to the complexion it gives', () => {
    const noor = cast.find(({ c }) => c.id === 'noor-castellane')!;
    expect(noor.look.lashDensity).toBe(1.35);
    expect(noor.look.underEye).toBe(0);
    expect(noor.look.shadow).toBe(noor.c.look.shadow);
    const edgar = cast.find(({ c }) => c.id === 'edgar-whitlow')!;
    expect(edgar.look.lashColor).toEqual([0.3, 0.29, 0.27]);
    for (const { c, look } of cast)
      for (let i = 0; i < 3; i++) expect(Math.abs(look.skin[i] / c.look.skin[i] - 1)).toBeLessThan(0.13);
  });

  it('leans the way the file points: age greys and yellows, tiredness darkens', () => {
    const many = (age: number, bloodshot: number) =>
      Array.from({ length: 200 }, (_, i) => individualLook({ ...DEFAULT_LOOK, age, bloodshot }, i + 0.5));
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const young = many(0.1, 0.1),
      old = many(0.9, 0.1),
      tired = many(0.1, 0.8);
    // the old: whiter lashes and fewer of them, a yellower white, coarser skin
    expect(mean(old.map((l) => l.lashColor[2]))).toBeGreaterThan(mean(young.map((l) => l.lashColor[2])) * 1.5);
    expect(mean(old.map((l) => l.lashDensity))).toBeLessThan(mean(young.map((l) => l.lashDensity)));
    expect(mean(old.map((l) => l.whiteTone[2]))).toBeLessThan(mean(young.map((l) => l.whiteTone[2])) - 0.08);
    expect(mean(old.map((l) => l.pores))).toBeGreaterThan(mean(young.map((l) => l.pores)) + 0.2);
    // the tired: darker under the eye, and redder in its corner
    expect(mean(tired.map((l) => l.underEye))).toBeGreaterThan(mean(young.map((l) => l.underEye)) + 0.25);
    expect(mean(tired.map((l) => l.fleshDepth))).toBeGreaterThan(mean(young.map((l) => l.fleshDepth)) + 0.15);
    // the dark-skinned have black lashes; the fair may have anything
    const dark = Array.from({ length: 200 }, (_, i) =>
      individualLook({ ...DEFAULT_LOOK, skin: [0.27, 0.17, 0.12], age: 0.2 }, i + 0.5),
    );
    expect(Math.max(...dark.map((l) => l.lashColor[0]))).toBeLessThan(0.05);
    expect(Math.max(...young.map((l) => l.lashColor[0]))).toBeGreaterThan(0.12);
  });

  it('paints some of them: coloured mascara and liner under the eye, for those who would wear it', () => {
    const black = [0.008, 0.006, 0.006];
    const coloured = cast.filter(({ look }) => look.mascaraColor.join() !== black.join());
    // a few, not everybody, and only those who wear a good deal of mascara at all
    expect(coloured.length).toBeGreaterThanOrEqual(3);
    expect(coloured.length).toBeLessThan(cast.length / 2);
    for (const { c, look } of coloured) {
      expect(look.lashes, c.id).toBeGreaterThanOrEqual(0.5);
      // a colour, not a grey: one channel well above another
      expect(Math.max(...look.mascaraColor) / (Math.min(...look.mascaraColor) + 0.01)).toBeGreaterThan(3);
    }
    const noor = cast.find(({ c }) => c.id === 'noor-castellane')!.look;
    expect(noor.mascaraColor[2]).toBeGreaterThan(noor.mascaraColor[0] * 5); // blue
    expect(noor.lowerLiner).toBeGreaterThan(0.9);
    // nobody without liner on the upper lid has it on the lower one
    for (const { c, look } of cast)
      if (c.look.liner <= 0.25 && c.look.lowerLiner === undefined) expect(look.lowerLiner).toBe(0);
    expect(cast.filter(({ look }) => look.lowerLiner > 0.2).length).toBeGreaterThanOrEqual(4);
    // the shader: mascara colours the lashes, the liner is drawn on the lower lid, and no two lashes are one tone
    expect(eyeFragment).toContain('vec3 body = mix(uLashCol, uMascara * 0.4, painted);');
    expect(eyeFragment).toContain('float kohl = uLowerLine.a');
    expect(eyeFragment).toContain('body *= (1.0 + 0.7 * tone)');
  });

  it("reaches the picture: the shader draws lashes, skin, corner and white from the subject's own traits", () => {
    for (const uniform of ['uLashCol', 'uLashForm', 'uFlesh', 'uSkinForm', 'uWhite', 'uMascara', 'uLowerLine'])
      expect(eyeFragment.split(uniform).length, uniform).toBeGreaterThan(2);
  });
});

describe('the lids and a glance', () => {
  it('has the lids come after the eye, and not jump with it', () => {
    // (a glance up or down moves the eye in a frame or two; lids tied straight to it made the whole opening twitch)
    expect(eyeFragment).toContain('float follow = uLidFollow * 0.55;');
  });
});

describe("an eye's own numbers", () => {
  it('are worked out off the graphics card, where they come out the same every time', () => {
    // (worked out on it, they did not: on one browser and card the lids were seen to jump between two shapes)
    for (const shader of [eyeFragment]) {
      expect(shader).not.toMatch(/fract\(sin\(\(?uSeed/);
      expect(shader).toContain('vec4 own = uOwn;');
    }
    const first = ownNumbers(27.4),
      again = ownNumbers(27.4);
    expect(again).toEqual(first);
    for (const n of [...first.own, first.loose, ...first.stray.flat()]) {
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(1);
    }
    expect(first.own).toHaveLength(4);
    expect(first.stray).toHaveLength(5);
    // no two eyes are cut alike
    expect(ownNumbers(27.5).own).not.toEqual(first.own);
    expect(numberFrom(1)).toBeCloseTo(Math.sin(1) * 43758.5453 - Math.floor(Math.sin(1) * 43758.5453), 1);
  });
});

describe('the colour of an iris', () => {
  it('is one people are born with, unless it is an implant: and an implant lights itself', () => {
    for (const name of NATURAL_IRISES) expect(IRIS_PRESETS[name].glow ?? 0, name).toBe(0);
    const implants = Object.keys(IRIS_PRESETS).filter((name) => (IRIS_PRESETS[name].glow ?? 0) > 0);
    expect(implants.length).toBeGreaterThanOrEqual(4);
    for (const name of implants) {
      const { inner, outer, glow } = IRIS_PRESETS[name];
      expect(glow, name).toBeLessThanOrEqual(1);
      // (a colour nobody was born with: at its edge one channel is well above another, and it is bright by the pupil)
      expect(Math.max(...outer) / (Math.min(...outer) + 0.05), name).toBeGreaterThan(2.5);
      expect(Math.max(...inner), name).toBeGreaterThan(0.9);
    }
    const eye = new EyeRenderer();
    eye.setPreset('neon');
    expect(eye.uniforms.uIrisGlow.value).toBe(IRIS_PRESETS.neon.glow);
    eye.setPreset('brown');
    expect(eye.uniforms.uIrisGlow.value).toBe(0);
    // (it is added to what the iris gives back, and is none by the pupil)
    expect(eyeFragment).toContain('iris += uIrisGlow * (0.6 * albedo + 0.4 * within) * smoothstep(0.02, 0.16, t);');
  });

  it('gives everybody in the cast a colour there is, most of them their own, and a handful an implant', () => {
    for (const c of CHARACTERS) expect(Object.keys(IRIS_PRESETS), c.name).toContain(c.iris);
    const implanted = CHARACTERS.filter((c) => (IRIS_PRESETS[c.iris].glow ?? 0) > 0);
    expect(implanted.length).toBeGreaterThanOrEqual(3);
    expect(implanted.length).toBeLessThanOrEqual(6);
    // (the glass-bender's are the colour of the gas, and nobody old has them: they are a young city's fashion)
    expect(CHARACTERS.find((c) => c.id === 'katja-brandt')!.iris).toBe('neon');
    for (const c of implanted) expect(c.age, c.name).toBeLessThan(45);
    // (whoever has them is told so, and can say where they got them)
    for (const c of implanted) expect(c.dailyLife, c.name).toMatch(/implants/);
    // (and they are the same eyes whichever the subject turns out to be: nothing of them is in what a replicant is told)
    for (const c of implanted) expect(Object.values(c.replicant).join(' '), c.name).not.toMatch(/\beyes?\b|iris/i);
    expect(new Set(CHARACTERS.map((c) => c.iris)).size).toBeGreaterThanOrEqual(10);
  });
});

describe('the cut of an eye and where its owner is from', () => {
  const cast = CHARACTERS.map((c) => ({ c, look: individualLook(c.look, c.irisSeed) }));

  it('is not an almond: the corners sit below the middle of the iris, and the lower lid hangs less than the upper lid arches', () => {
    const low = Number(/const float CORNERS_LOW = ([\d.]+);/.exec(eyeFragment)![1]);
    expect(low).toBeGreaterThan(0.12);
    expect(low).toBeLessThan(0.3);
    expect(eyeFragment).toContain('0.63 + CORNERS_LOW');
    expect(eyeFragment).toContain('0.64 - CORNERS_LOW');
  });

  it('gives every character a family, and the cast more than one or two of them', () => {
    for (const { c } of cast) expect(c.look.heritage, c.name).toBeDefined();
    const families = new Set(cast.map(({ c }) => c.look.heritage));
    expect(families.size).toBeGreaterThanOrEqual(6);
    // no one family is most of the cast
    for (const family of families)
      expect(cast.filter(({ c }) => c.look.heritage === family).length).toBeLessThanOrEqual(cast.length / 2);
  });

  it('gives every eye a kind, cut as that kind is, and no two eyes alike', () => {
    for (const { c, look } of cast) {
      expect(Object.keys(EYE_KINDS), c.name).toContain(look.type);
      expect(look.crease).toBeGreaterThanOrEqual(0);
      expect(look.crease).toBeLessThanOrEqual(1);
      expect(look.fold).toBeGreaterThanOrEqual(0);
      expect(look.fold).toBeLessThanOrEqual(1);
      expect(look.openness).toBeGreaterThan(0.75);
      expect(look.openness).toBeLessThan(1.25);
    }
    // (a kind of eye holds its crease to a height, so those of one kind may share it: two in three are still their own)
    expect(new Set(cast.map(({ look }) => look.creaseHeight.toFixed(3))).size).toBeGreaterThan((cast.length * 2) / 3);
    // the cast has several kinds of eye among it, and no one kind is most of it
    const kinds = cast.map(({ look }) => look.type);
    expect(new Set(kinds).size).toBeGreaterThanOrEqual(5);
    for (const kind of new Set(kinds))
      expect(kinds.filter((k) => k === kind).length).toBeLessThanOrEqual(cast.length / 2);
  });

  it('makes each kind of eye what a face chart shows it to be', () => {
    const of = (type: keyof typeof EYE_KINDS) =>
      individualLook({ ...DEFAULT_LOOK, heritage: 'mediterranean', type }, 6.1);
    const almond = of('almond');
    // the outer corner up, or down: far enough down to be below the inner one
    expect(of('upturned').tilt).toBeGreaterThan(almond.tilt + 0.07);
    expect(of('downturned').tilt).toBeLessThan(-0.15);
    // (the corners stand -0.13 - tilt/2 and 0.10 + tilt/2 high: level at -0.23)
    expect(eyeFragment).toContain('mix(-0.13 - 0.5 * uTilt, 0.10 + 0.5 * uTilt, u)');
    // round and prominent: wider open, rounder, the lower lid lower
    for (const wide of [of('round'), of('prominent')]) {
      expect(wide.openness).toBeGreaterThan(almond.openness + 0.05);
      expect(wide.roundness).toBeGreaterThan(almond.roundness + 0.2);
      expect(wide.lowerCurve).toBeGreaterThan(almond.lowerCurve + 0.1);
    }
    expect(of('prominent').lowerCurve).toBeGreaterThan(of('round').lowerCurve);
    // hooded: the fold down on the lashes; deep-set: the crease high and the lid bare under it
    expect(of('hooded').hooded).toBeGreaterThanOrEqual(0.8);
    expect(of('deep-set').creaseHeight).toBeGreaterThanOrEqual(1.4);
    expect(of('deep-set').hooded).toBeLessThanOrEqual(0.25);
    // a single lid: no crease to speak of, and a fold over the inner corner
    expect(of('monolid').crease).toBeLessThanOrEqual(0.15);
    expect(of('monolid').fold).toBeGreaterThanOrEqual(0.55);
  });

  it('tells the families apart on the whole, and not one eye from its family alone', () => {
    const many = (heritage: keyof typeof EYE_FAMILIES) =>
      Array.from({ length: 200 }, (_, i) => individualLook({ ...DEFAULT_LOOK, heritage }, 1 + i * 0.37));
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const east = many('east-asian'),
      north = many('northern-european'),
      south = many('south-asian');
    // a fold over the inner corner is common in one and all but unknown in another
    expect(mean(east.map((l) => l.fold))).toBeGreaterThan(mean(north.map((l) => l.fold)) + 0.3);
    // a single lid: getting on for half of one family, none of another
    const singles = east.filter((l) => l.type === 'monolid').length / east.length;
    expect(singles).toBeGreaterThan(0.3);
    expect(singles).toBeLessThan(0.6);
    expect(north.filter((l) => l.type === 'monolid')).toHaveLength(0);
    // and every family has most kinds of eye in it
    for (const family of [east, north, south])
      expect(new Set(family.map((l) => l.type)).size).toBeGreaterThanOrEqual(5);
    // a high crease over a deep-set eye in some; a low one, near the lashes, in others
    expect(mean(north.map((l) => l.creaseHeight))).toBeGreaterThan(mean(east.map((l) => l.creaseHeight)) + 0.3);
    // darker round the eye
    expect(mean(south.map((l) => l.underEye))).toBeGreaterThan(mean(north.map((l) => l.underEye)) + 0.1);
    // and within a family they still differ
    expect(Math.max(...east.map((l) => l.fold)) - Math.min(...east.map((l) => l.fold))).toBeGreaterThan(0.3);
  });

  it('has the lower lid touch the iris in most eyes, hide more of it in some, and hang clear of it in a few', () => {
    const lids = Array.from(
      { length: 400 },
      (_, i) => individualLook({ ...DEFAULT_LOOK, heritage: 'mediterranean', type: 'almond' }, 1 + i * 0.41).lowerCurve,
    );
    const clear = lids.filter((l) => l > 1.35).length / lids.length;
    expect(clear).toBeGreaterThan(0.07);
    expect(clear).toBeLessThan(0.22);
    expect(lids.filter((l) => l < 0.93).length / lids.length).toBeGreaterThan(0.08);
    expect(Math.max(...lids)).toBeLessThanOrEqual(1.8);
    expect(Math.min(...lids)).toBeGreaterThan(0.65);
  });

  it('leaves an eye with no family named as it always was, and lets a file overrule its family', () => {
    const plain = individualLook(DEFAULT_LOOK, 4.2);
    expect(plain.fold).toBe(0);
    expect(plain.crease).toBe(1);
    expect(plain.type).toBe('almond');
    const said = individualLook({ ...DEFAULT_LOOK, heritage: 'east-asian', type: 'almond', fold: 0.1, crease: 1 }, 4.2);
    expect(said.fold).toBe(0.1);
    expect(said.crease).toBe(1);
    // (the rest of that eye is what it was before families were told apart)
    expect(individualLook({ ...DEFAULT_LOOK, heritage: 'northern-european' }, 4.2).lashDensity).toBe(plain.lashDensity);
  });
});

describe('an eye of the right size', () => {
  const many = (look: Parameters<typeof individualLook>[0]) =>
    Array.from({ length: 300 }, (_, i) => individualLook(look, 1 + i * 0.29));
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

  it('keeps every family within what has been measured of living eyes', () => {
    for (const m of Object.values(EYE_MEASURES)) {
      // the iris 11 to 12.5 mm across; the opening 26 to 32 long and 8.5 to 12 high
      expect(m.iris).toBeGreaterThan(11);
      expect(m.iris).toBeLessThan(12.5);
      expect(m.length).toBeGreaterThan(26);
      expect(m.length).toBeLessThan(32);
      expect(m.height).toBeGreaterThan(8.5);
      expect(m.height).toBeLessThan(12);
    }
  });

  it("makes a man's eye longer beside its iris than a woman's, on the whole, and one family's than another's", () => {
    const base = { ...DEFAULT_LOOK, heritage: 'mediterranean' as const };
    expect(mean(many({ ...base, sex: 'm' }).map((l) => l.eyeLength))).toBeGreaterThan(
      mean(many({ ...base, sex: 'f' }).map((l) => l.eyeLength)),
    );
    expect(mean(many({ ...DEFAULT_LOOK, heritage: 'african' }).map((l) => l.eyeLength))).toBeGreaterThan(
      mean(many({ ...DEFAULT_LOOK, heritage: 'east-asian' }).map((l) => l.eyeLength)) + 0.05,
    );
    // and no two alike: how much white shows beside the iris differs from one subject to the next
    const lengths = many(base).map((l) => l.eyeLength);
    expect(Math.max(...lengths) - Math.min(...lengths)).toBeGreaterThan(0.12);
    expect(Math.min(...lengths)).toBeGreaterThanOrEqual(0.86);
    expect(Math.max(...lengths)).toBeLessThanOrEqual(1.14);
  });

  it('shrinks the pupil with age, by about four tenths of a millimetre in ten years', () => {
    const at = (age: number) => individualLook({ ...DEFAULT_LOOK, age }, 2.2).pupilScale;
    expect(at(0.2)).toBeCloseTo(1, 2);
    expect(at(0.7)).toBeLessThan(at(0.3));
    expect(at(0.3) - at(0.4)).toBeCloseTo(0.089, 2);
    expect(at(0.95)).toBeGreaterThanOrEqual(0.6);
  });

  it('turns the eye to where a thing in the window is mirrored in it', () => {
    const middle = gazeIntoWindow(0, 0);
    // the window is mirrored on the nose's side and above the pupil: the eye goes that way
    expect(middle.x).toBeLessThan(-0.3);
    expect(middle.y).toBeGreaterThan(0.1);
    // a thing crossing the glass is followed across its reflection, the other way round
    expect(gazeIntoWindow(1, 0).x).toBeLessThan(gazeIntoWindow(-1, 0).x - 0.15);
    // and one high in the window is looked up at
    expect(gazeIntoWindow(0, 1).y).toBeGreaterThan(gazeIntoWindow(0, -1).y + 0.15);
    // never so far as to turn the eye out of its socket
    for (const u of [-1, 0, 1])
      for (const v of [-1, 0, 1]) expect(Math.hypot(gazeIntoWindow(u, v).x, gazeIntoWindow(u, v).y)).toBeLessThan(0.7);
  });
});

describe('light in the body of the eye', () => {
  it('lights the iris from inside as well as off its strands, so that it is not a net of threads over a hole', () => {
    // the light that reaches a part of the iris is kept count of, apart from how any one strand takes it
    expect(eyeFragment).toContain('vec3 irisArrived = vec3(0.0);');
    expect(eyeFragment).toMatch(/irisArrived \+= lightCol \* passed \* gathered \* \(open \+ throughRim\)/);
    // and comes back out of the body of the iris, in the colour the iris is thereabouts, most of all in the hollows
    expect(eyeFragment).toContain('within * soaked * IRIS_BODY * mix(1.0, 0.45, h)');
    const body = Number(/const float IRIS_BODY = ([\d.]+);/.exec(eyeFragment)![1]);
    expect(body).toBeGreaterThan(0.25);
    // (a good deal of it: the stuff of an iris lets light into it and through it, and its strands are not wires)
    expect(body).toBeLessThanOrEqual(0.75);
    // (the classic eye is as it was)
  });

  it('lets a little light through the rim of the white, and shades the white beyond the cornea from a low lamp', () => {
    expect(eyeFragment).toMatch(/vec3 throughRim = \(1\.0 - open\) \* 0\.\d+ \* vec3\(1\.0, 0\.50, 0\.34\);/);
    expect(eyeFragment).toContain('lampLit *= 1.0 - 0.6 * inDome;');
    // (and puts the lamp back as it was for everything else it lights)
    expect(eyeFragment).toContain('lampLit = lampReaches;');
  });

  it('has the white thin out over the rim of the iris, and not stop at an edge', () => {
    const [, outer, inner] = /float throughCornea = smoothstep\(([\d.]+), ([\d.]+), rhoC\);/.exec(eyeFragment)!;
    expect(Number(outer) - Number(inner)).toBeGreaterThan(0.12);
  });
});

describe('the white of the eye', () => {
  it('is not one even white, but only just: clouded, creamier here and greyer there, a little yellowed where it is bare', () => {
    const varies = Number(/const float WHITE_VARIES = ([\d.]+);/.exec(eyeFragment)![1]);
    // enough to be seen close up, and nowhere near enough to stop it being white
    expect(varies).toBeGreaterThan(0.06);
    expect(varies).toBeLessThan(0.2);
    expect(eyeFragment).toContain('albedo *= 1.0 + WHITE_VARIES * (1.0 * cloud + 0.35 * grain);');
    // each eye's own: the clouds are placed by its number
    expect(eyeFragment).toMatch(/vec2 on = hg\.xy \* [\d.]+ \+ [\d.]+ \* uSeed;/);
    // and the yellowing comes with the years
    expect(eyeFragment).toMatch(/bare \* \(0\.\d+ \+ 0\.\d+ \* uAge\)/);
  });
});

describe('light under the skin', () => {
  it('gives a shadow on skin a soft, warm edge: red is kept back least by what stands in the lamp’s way', () => {
    const [, red, green, blue] = /vec3 keptEach = pow\(vec3\(kept\), vec3\(([\d.]+), ([\d.]+), ([\d.]+)\)\);/.exec(
      eyeFragment,
    )!;
    expect(Number(red)).toBeLessThan(Number(green));
    expect(Number(green)).toBeLessThan(Number(blue));
    expect(Number(blue)).toBeLessThanOrEqual(1);
    // (kept is measured against the lamp with nothing in its way at that point of the face)
    expect(eyeFragment).toContain('float kept = clamp(lampLit / max(lampFalls, 1e-4), 0.0, 1.0);');
    expect(eyeFragment).toContain('lampFalls = lampReach(s);');
  });

  it('has skin glow from inside round where the lamp falls, in its shadows too, and not the whole face glow for the lamp being low', () => {
    const glows = Number(/const float SKIN_GLOWS = ([\d.]+);/.exec(eyeFragment)![1]);
    expect(glows).toBeGreaterThan(0.05);
    expect(glows).toBeLessThan(0.35);
    expect(eyeFragment).toMatch(
      /lit \+= deep \* uLampCol \* SKIN_GLOWS \* round \* \(0\.\d+ \+ 0\.\d+ \* pow\(kept, 0\.\d+\)\)/,
    );
    // skin lying flat to the lens is not counted as skin turning away from a lamp that is level with it
    expect(eyeFragment).toContain('float flatTo = exp(-uLampDir.z * uLampDir.z / 0.10);');
    // (the classic eye has none of this)
  });
});

describe('what shows the eye to be round under the lamp', () => {
  const figure = (name: string) => Number(new RegExp(`const float ${name} = ([\\d.]+);`).exec(eyeFragment)![1]);

  it('holds the lamp back on the white, and keeps it from creeping right round the ball', () => {
    // (at its full strength the whole white stood at the top of what the picture can hold, and was flat)
    expect(figure('WHITE_TAKES')).toBeGreaterThan(0.5);
    expect(figure('WHITE_TAKES')).toBeLessThan(0.9);
    // less far round than the room's broad lights are let (0.75): the side turned from the lamp is in shade
    expect(figure('WHITE_TURNS')).toBeGreaterThan(0.3);
    expect(figure('WHITE_TURNS')).toBeLessThan(0.75);
    expect(eyeFragment).toContain('float wl = lampWraps < 0.0 ? wrap : lampWraps;');
    // it is the white alone that is lit so, and what is lit after it has the lamp as it was
    expect(count(eyeFragment, 'lampWraps = WHITE_TURNS;')).toBe(1);
    const white = eyeFragment.slice(eyeFragment.indexOf('lampWraps = WHITE_TURNS;'));
    expect(white).toMatch(
      /^lampWraps = WHITE_TURNS;\s+vec3 light = lightDiffuse\(nW, 0\.75, shade\);\s+lampWraps = -1\.0;\s+lampLit = lampReaches;/,
    );
    // the glint of the lamp on the wet of the white is not held back with it
    expect(eyeFragment).toContain('1.6 * uLampCol * lampLit * toLamp');
  });

  it('is darker close in under its lids, whatever the light, and more so under the upper', () => {
    const [, upper, upperRuns, lower, lowerRuns] =
      /const vec4 LIDS_CLOSE = vec4\(([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+)\);/.exec(eyeFragment)!.map(Number);
    expect(upper).toBeGreaterThan(lower);
    expect(upperRuns).toBeGreaterThan(lowerRuns);
    // (never black: the ball can still be seen going in under the lid)
    expect(upper).toBeLessThan(0.85);
    // (and soon gone: by the middle of the eye, some six tenths of the picture's unit down, there is next to none of it)
    expect(upper * Math.exp(-0.6 / upperRuns)).toBeLessThan(0.02);
    expect(eyeFragment).toContain(
      'if (onEye) col *= 1.0 - (LIDS_CLOSE.x * exp(-max(dUp, 0.0) / LIDS_CLOSE.y) + LIDS_CLOSE.z * exp(-max(dLo, 0.0) / LIDS_CLOSE.w)) * (1.0 - b);',
    );
    // it is laid on the eye before the lids and the corner are drawn over it
    expect(eyeFragment.indexOf('if (onEye) col *= 1.0 - (LIDS_CLOSE.x')).toBeLessThan(
      eyeFragment.indexOf('// ---------- the inner corner ----------'),
    );
  });

  it('has the lamp come back up off the cheek on to the lid and the brow, which the lamp itself cannot reach', () => {
    const from = /const vec3 LAMP_BACK_FROM = vec3\(([-\d.]+), ([-\d.]+), ([-\d.]+)\);/
      .exec(eyeFragment)!
      .slice(1)
      .map(Number);
    expect(Math.hypot(from[0], from[1], from[2])).toBeCloseTo(1, 2);
    expect(from[1]).toBeLessThan(-0.7); // from below
    expect(from[2]).toBeGreaterThan(0.2); // and in front
    // a part of the lamp, and no more: it is the lamp's own light at second hand
    expect(figure('LAMP_COMES_BACK')).toBeGreaterThan(0.2);
    expect(figure('LAMP_COMES_BACK')).toBeLessThan(1);
    // it falls where the lamp's pool does, spread wide, and nothing shadows it
    expect(eyeFragment).toMatch(
      /light \+= skinDiffuse\(nSoft, n, LAMP_BACK_FROM, uLampCol \* fair \* LAMP_COMES_BACK \* vec3\([\d., ]+\) \* pow\(clamp\(lampFalls \/ 1\.5, 0\.0, 1\.0\), 0\.42\), scatter\);/,
    );
  });

  it('holds the lamp back on fair skin, and not on dark', () => {
    const held = figure('SKIN_FAIR_HELD');
    expect(held).toBeGreaterThan(0.2);
    expect(held).toBeLessThan(0.6);
    const [, from, to] =
      /float fair = 1\.0 - SKIN_FAIR_HELD \* smoothstep\(([\d.]+), ([\d.]+), dot\(uSkin, vec3\(0\.3, 0\.5, 0\.2\)\)\);/
        .exec(eyeFragment)!
        .map(Number);
    const fair = (skin: number[]) => {
      const t = Math.min(1, Math.max(0, (0.3 * skin[0] + 0.5 * skin[1] + 0.2 * skin[2] - from) / (to - from)));
      return 1 - held * t * t * (3 - 2 * t);
    };
    // the darkest skin in the cast has all of the lamp, the fairest a little over half
    expect(fair([0.21, 0.125, 0.08])).toBe(1);
    expect(fair([0.7, 0.52, 0.44])).toBeLessThan(0.62);
    expect(fair([0.7, 0.52, 0.44])).toBeGreaterThan(0.45);
    // and lit, the fairest is still the lighter of the two
    const lum = (skin: number[]) => 0.3 * skin[0] + 0.5 * skin[1] + 0.2 * skin[2];
    expect(lum([0.7, 0.52, 0.44]) * fair([0.7, 0.52, 0.44])).toBeGreaterThan(1.5 * lum([0.21, 0.125, 0.08]));
    // (what the lamp glints off the skin is not held back: only what the skin gives back of it)
    expect(eyeFragment).toContain('sheen += uLampCol * lampLit * skinSheen(n, uLampDir);');
  });

  it('brings the brightest skin down in proportion, so that a shut lid is not one pale blaze', () => {
    const [, from, kept] = /const vec2 SKIN_HOLDS = vec2\(([\d.]+), ([\d.]+)\);/.exec(eyeFragment)!.map(Number);
    const [, dark, fair] = /const vec2 SKIN_HELD_FROM = vec2\(([\d.]+), ([\d.]+)\);/.exec(eyeFragment)!.map(Number);
    expect(eyeFragment).toContain(
      'float holds = mix(1.0, SKIN_HOLDS.y, smoothstep(SKIN_HELD_FROM.x, SKIN_HELD_FROM.y, dot(uSkin, vec3(0.3, 0.5, 0.2))));',
    );
    const brought = 'if (bright > SKIN_HOLDS.x) lit *= pow(SKIN_HOLDS.x / bright, 1.0 - holds);';
    const held = (skin: number[], bright: number) => {
      const t = Math.min(1, Math.max(0, (0.3 * skin[0] + 0.5 * skin[1] + 0.2 * skin[2] - dark) / (fair - dark)));
      const holds = 1 + (kept - 1) * t * t * (3 - 2 * t);
      return bright > from ? bright * Math.pow(from / bright, 1 - holds) : bright;
    };
    // the darkest skin in the cast never gets that bright, and is left as it is
    expect(held([0.15, 0.088, 0.058], 2)).toBe(2);
    // a middling skin is brought down in full, as the fairest is: it was a middling one that blazed
    const middling = [0.5, 0.36, 0.27];
    const fairest = [0.7, 0.52, 0.44];
    expect(kept).toBeGreaterThan(0.3);
    expect(kept).toBeLessThan(0.75);
    expect(held(middling, 2) / held(middling, 1)).toBeCloseTo(2 ** kept, 5);
    expect(held(fairest, 2) / held(fairest, 1)).toBeCloseTo(2 ** kept, 5);
    // skin in shade is not touched: it is only what is brighter than the picture can show
    expect(from).toBeGreaterThan(0.1);
    expect(from).toBeLessThan(0.5);
    expect(held(middling, from * 0.9)).toBe(from * 0.9);
    // and brighter in is still brighter out, all the way up: the lit side stays the lit side
    for (let bright = 0.05; bright < 4; bright += 0.05) {
      expect(held(middling, bright + 0.05)).toBeGreaterThan(held(middling, bright));
    }
    // it is done to what the skin gives back, before the shine is laid over it
    const skin = eyeFragment.slice(eyeFragment.indexOf('vec3 skinLit('));
    expect(count(eyeFragment, brought)).toBe(1);
    expect(skin.indexOf(brought)).toBeGreaterThan(skin.indexOf('lit += deep * uLampCol * SKIN_GLOWS'));
    expect(skin.indexOf(brought)).toBeLessThan(skin.indexOf('lit += sheen * gloss'));
  });

  it('lights the upper lashes where they stand clear of the shadow on the lid behind them', () => {
    const lashes = eyeFragment.slice(eyeFragment.indexOf('// ---------- upper lashes ----------'));
    expect(lashes).toMatch(
      /lampLit = mix\(lampOnSkin, lampBase, smoothstep\(0\.0, 0\.\d+, ld\)\);\s+col = mix\(col, lashLit\(back, shade\)/,
    );
    // and the skin drawn after them has the lamp as it falls on skin
    expect(lashes).toMatch(
      /col = mix\(col, lashLit\(front, shade\), front\.x \* lashEnds \* 0\.96\);\s+lampLit = lampOnSkin;/,
    );
  });

  it('gives the far side of a pale iris its strands back, and the skin its shape', () => {
    // (the light thrown across the iris was a fifth more, and the glow from inside the skin twice what it is)
    expect(figure('IRIS_THROWN')).toBeGreaterThan(1.4);
    expect(figure('IRIS_THROWN')).toBeLessThan(2.1);
    expect(figure('SKIN_GLOWS')).toBeLessThan(0.12);
  });
});

describe('the lids in their own shade', () => {
  it('has each lid throw the shadow of its own fold on itself, from every light that falls across it', () => {
    // each light is followed back across the lid's own shape: the window's, a flyer's and the lamp's
    expect(eyeFragment).toContain('vec3 toLight = k == 0 ? uKeyDir : k == 1 ? uSweepDir : uLampDir;');
    // the upper lid by its crease (a groove, and a roll of skin over it), the lower by its swell and the hollow under that
    expect(eyeFragment).toContain('#define LID_LIES(a)');
    expect(eyeFragment).toContain('#define UNDER_LIES(q)');
    expect(eyeFragment).toContain('LID_LIES(above + goes * d) - liesHere - climbs * d');
    expect(eyeFragment).toContain('UNDER_LIES(e - goes * d) - liesHere - climbs * d');
    // it comes off that light alone, and the lamp is given back whole to whatever is drawn next
    expect(eyeFragment).toContain('shade * selfShade.xy');
    expect((eyeFragment.match(/lampLit \*= selfShade\.z;/g) ?? []).length).toBe(2);
    // a shadow on skin is never black
    const most = Number(/const float LID_SELF_SHADE = ([\d.]+);/.exec(eyeFragment)![1]);
    expect(most).toBeGreaterThan(0.4);
    expect(most).toBeLessThan(0.9);
  });
});

describe('under the eye', () => {
  const look = (c: (typeof CHARACTERS)[number]) => individualLook(c.look, c.irisSeed);
  const named = (id: string) => look(CHARACTERS.find((c) => c.id === id)!);

  it('shows the nights worked as dark circles, which make-up hides', () => {
    // those who work nights have them; a nurse on the night shift most of all
    expect(named('june-abara').circles).toBeGreaterThan(0.8);
    expect(named('hector-lund').circles).toBeGreaterThan(0.6);
    // the model has none to be seen, and nor has anybody who paints over them
    expect(named('noor-castellane').circles).toBeLessThan(0.05);
    const tired = individualLook({ ...DEFAULT_LOOK, nights: 1 }, 3.1).circles;
    expect(individualLook({ ...DEFAULT_LOOK, nights: 1, concealer: 1 }, 3.1).circles).toBeLessThan(0.12 * tired + 0.02);
    // and somebody who sleeps at night has little
    expect(individualLook({ ...DEFAULT_LOOK, nights: 0 }, 3.1).circles).toBeLessThan(0.25);
    // they are of more than one colour: blue, purple, and a smoky brown where they are worst
    expect(eyeFragment).toContain(
      'vec3 stain = mix(vec3(0.60, 0.70, 0.96), vec3(0.80, 0.56, 0.84), smoothstep(0.35, 0.65, blot));',
    );
    expect(eyeFragment).toMatch(
      /stain = mix\(stain, vec3\(0\.50, 0\.44, 0\.46\), 0\.\d+ \* smoothstep\(0\.45, 0\.8, soot\)\);/,
    );
  });

  it('gives the old bags and creases, as shapes and not as paint, whatever they put on their faces', () => {
    const at = (age: number, more = {}) => individualLook({ ...DEFAULT_LOOK, age, ...more }, 5.5);
    expect(at(0.25).bags).toBeLessThan(0.05);
    expect(at(0.25).creases).toBe(0);
    expect(at(0.7).bags).toBeGreaterThan(0.6);
    expect(at(0.7).creases).toBeGreaterThan(0.7);
    // make-up hides a colour and not a shape
    expect(at(0.7, { concealer: 1 }).bags).toBe(at(0.7).bags);
    // and nights worked put a little of the bag there early
    expect(at(0.3, { nights: 1 }).bags).toBeGreaterThan(at(0.3).bags + 0.15);
    for (const c of CHARACTERS) {
      const l = look(c);
      if (c.age >= 60) expect(l.bags, c.name).toBeGreaterThan(0.5);
      if (c.age < 30) expect(l.creases, c.name).toBe(0);
    }
    // the bag is a pouch with a fold at its foot, and the creases are cut into the skin: both are in how the skin lies
    expect(eyeFragment).toContain('float underLies(float q, float x) {');
    expect(eyeFragment).toContain('float underCreases(float q, float x) {');
    expect(eyeFragment).toContain(
      'float hgt = 0.022 * crinkle + underLies(e, s.x) + creased - 0.014 * crow - LID_LIP * exp(-max(e - RIM_LO, 0.0) / 0.05) * lidRun;',
    );
    // (and the bag throws its shadow, as the rest of the lid does)
    expect(eyeFragment).toContain('#define UNDER_LIES(q) underLies(max(q, 0.0), s.x)');
  });
});

describe('the brow and the nose', () => {
  it('gives the face a brow that is a shelf over the eye, and the side of a nose beside it', () => {
    expect(eyeFragment).toContain('vec3 browShelf(vec2 s) {');
    expect(eyeFragment).toContain('vec3 noseSide(vec2 s) {');
    // they stand well forward of the eye: a face is not flat
    const brow = Number(/const float BROW_STANDS = ([\d.]+);/.exec(eyeFragment)![1]);
    const nose = Number(/const float NOSE_STANDS = ([\d.]+);/.exec(eyeFragment)![1]);
    expect(brow).toBeGreaterThan(1);
    expect(nose).toBeGreaterThan(brow);
    // the one shape is used for how the face lies and for how it slopes, so that the light agrees with the form
    expect(eyeFragment).toContain('g += browShelf(s).yz + noseSide(s).yz;');
    expect(eyeFragment).toContain('z += browShelf(s).x + noseSide(s).x;');
    // the nose's foot bows away from the eye above and below the inner corner: not a ruled line down the face
    expect(eyeFragment).toContain('float bow = min(0.2 * from * from, 0.8);');
  });

  it('lets the lamp, which is close and in front of the face, reach the eye past the nose', () => {
    expect(eyeFragment).toContain('float faceDepthByTheEye(vec2 s) {');
    const horizon = eyeFragment.slice(eyeFragment.indexOf('float lampHorizon(vec2 s) {'));
    expect(horizon.slice(0, horizon.indexOf('\n}\n'))).not.toMatch(/faceDepth\(/);
    // and gives it a wide dim skirt, to find the brow and the nose by
    expect(eyeFragment).toMatch(/float skirt = 0\.\d+ \* exp\(-dot\(off, off\) \/ \(2\.5 \* 2\.5\)\);/);
  });
});

describe('an eye turned as far as it will go', () => {
  it('turns as far as a real eye does, and no further', () => {
    const most = Number(/const float EYE_TURNS = ([\d.]+);/.exec(eyeFragment)![1]);
    const degrees = (Math.asin(most) * 180) / Math.PI;
    expect(degrees).toBeGreaterThan(45);
    expect(degrees).toBeLessThan(55);
    // (the old limit stopped it at a glance, well short of the corner of the eye)
    expect(eyeFragment).not.toContain('clamp(uGaze / (ZL * IRIS_R), -0.6, 0.6)');
    expect(eyeFragment).toContain('turn *= min(1.0, EYE_TURNS / max(length(turn), 1e-4));');
  });

  it("does not take the buried half of the cornea's sphere for the cornea when seen from the side", () => {
    expect(eyeFragment).toContain('float rhoC = tCornea > 0.0 && hc.z > CD ? length(hc.xy) : 9.0;');
  });

  it('holds the white back from burning out when it turns into the lamp', () => {
    expect(eyeFragment).toMatch(/const float WHITE_HOLDS = 0\.\d+;/);
    expect(eyeFragment).toContain('float over = max(bright - WHITE_HOLDS, 0.0) / (1.0 - WHITE_HOLDS);');
  });

  it('takes the lids down with an eye that looks well down', () => {
    expect(eyeFragment).toContain('float wellDown = min(uLidFollow + LIDS_GLANCE, 0.0);');
    expect(eyeFragment).toContain('const float LIDS_GLANCE');
  });
});

describe('the eye as a wet, thick-lidded thing', () => {
  it('has lashes that differ from one another, and along their own length', () => {
    // each has its own gloss and its own place for the line of light, and scales that break that line up
    expect(eyeFragment).toContain('float gloss = mix(0.2, 3.0, ownB * ownB)');
    expect(eyeFragment).toContain('float scales = tn(vec2(lash.w * 91.0');
    expect(eyeFragment).toContain('float glint = smoothstep(0.16, 0.0, abs(lash.z - side))');
  });

  it('wets the white: it glistens in each light, and mirrors the room more than it did', () => {
    expect(eyeFragment).toMatch(/const float WHITE_WET = 0\.\d+;/);
    expect(eyeFragment).toContain('white += WHITE_WET * film *');
    expect(eyeFragment).toContain('fresnel(nWet.z) * (0.95 + 0.6 * uTears)');
  });

  it('softens what the cornea mirrors, but only a very little', () => {
    const blurs = Number(/const float CORNEA_BLURS = ([\d.]+);/.exec(eyeFragment)![1]);
    expect(blurs).toBeGreaterThan(0.005);
    expect(blurs).toBeLessThan(0.03);
    expect(eyeFragment).toContain('roomSeenByEye(reflect(vec3(0.0, 0.0, -1.0), nW), CORNEA_BLURS)');
    // (the blind's slats go soft with it, as the window's edges do)
    expect(eyeFragment).toContain('smoothstep(0.30 - 5.0 * soft, 0.42 + 5.0 * soft,');
  });

  it('gives the lids thickness: a rim with some width, a rolled edge, and the ball in shadow under them', () => {
    const rim = Number(/const float RIM_LO = ([\d.]+);/.exec(eyeFragment)![1]);
    const root = Number(/const float LASH_ROOT = ([\d.]+);/.exec(eyeFragment)![1]);
    expect(rim).toBeGreaterThan(0.04);
    expect(root).toBeGreaterThan(0.035);
    expect(eyeFragment).toContain('- LID_LIP * exp(-e0 / 0.05) * lidRun;');
    expect(eyeFragment).toContain('shade.x *= mix(0.62, 1.0, lidShade)');
    // a dark seam where each lid's edge meets the ball
    expect(eyeFragment).toContain('col *= 1.0 - 0.34 * exp(-max(dUp, 0.0) / 0.020) * lidRun;');
    // and the classic eye has none of it
  });

  it('stands the bags and creases under the eye up as surfaces', () => {
    const stands = /const vec3 UNDER_STANDS = vec3\(([\d.]+), ([\d.]+), ([\d.]+)\);/
      .exec(eyeFragment)!
      .slice(1)
      .map(Number);
    // (nearly twice what they were, which shaded like marks)
    expect(stands[0]).toBeGreaterThan(0.06);
    expect(stands[1]).toBeGreaterThan(0.025);
    expect(stands[2]).toBeGreaterThan(0.012);
    // light does not get to the bottom of a crease
    expect(eyeFragment).toContain('occ *= 1.0 - 0.5 * clamp(-creased / 0.014, 0.0, 1.0);');
  });

  it('draws that smoke in depth: sheets from the face to the lens, sharp by the face and a fog at the lens', () => {
    const list = (name: string) =>
      new RegExp(`const float ${name}\\[5\\] = float\\[5\\]\\(([^)]*)\\);`)
        .exec(eyeFragment)![1]
        .split(',')
        .map(Number);
    const at = list('SMOKE_AT'),
      share = list('SMOKE_SHARE');
    // five sheets, each nearer the lens than the last, none of them more than half way to it
    expect(at).toHaveLength(5);
    for (let i = 1; i < 5; i++) expect(at[i]).toBeGreaterThan(at[i - 1] * 1.4);
    expect(at[0]).toBeLessThan(0.05);
    expect(at[4]).toBeLessThan(0.5);
    // and most of the smoke that is seen as smoke is by the face, where the lens is focused
    for (let i = 1; i < 5; i++) expect(share[i]).toBeLessThan(share[i - 1]);
    expect(share.reduce((a, b) => a + b)).toBeGreaterThan(1.2);
    // each is a different part of the fluid's sheet, and all of them are inside it at the picture's widest
    const from = [...eyeFragment.matchAll(/vec2\((-?[\d.]+), (-?[\d.]+)\)/g)];
    const places = /const vec2 SMOKE_FROM\[5\] = vec2\[5\]\(([^;]*)\);/.exec(eyeFragment)![1];
    const offs = [...places.matchAll(/vec2\((-?[\d.]+), (-?[\d.]+)\)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(from.length).toBeGreaterThan(5);
    expect(offs).toHaveLength(5);
    expect(new Set(offs.map((o) => o.join())).size).toBe(5);
    offs.forEach(([x, y], i) => {
      // (the scope at its widest takes in 1.72 to either side of its middle and 0.95 up and down; the middle is at most 0.2 off)
      const reach = 1 - at[i];
      expect(Math.abs(x) + (1.72 + 0.2) * reach).toBeLessThan(EYE_AIR.size.x / 2);
      expect(Math.abs(y) + 0.95 * reach).toBeLessThan(EYE_AIR.size.y / 2);
    });
    // the lens takes in less of the air the nearer it is to it: a nearer sheet is seen larger, and what is in it crosses faster
    expect(eyeFragment).toContain('vec2 q = uFrame.xy + (screen - uFrame.xy) * (1.0 - SMOKE_AT[i]) + SMOKE_FROM[i];');
    // and it is further out of focus the nearer the lens: a disc of nine places, the wider the nearer
    const blurs = Number(/const float SMOKE_BLURS = ([\d.]+);/.exec(eyeFragment)![1]);
    expect(eyeFragment).toContain('vec2 spread = SMOKE_BLURS * toLens / uEyeAir.zw;');
    expect(blurs * at[0] * 7.5).toBeLessThan(0.3); // by the face: under a third of a millimetre, sharp
    expect(blurs * at[4] * 7.5).toBeGreaterThan(2); // half way to the lens: millimetres, no shape left
    // the smoke throws its shade on the face behind it, and each sheet is shaded by those nearer the lamp
    expect(eyeFragment).toContain('col *= mix(1.0, exp(-1.1 * inAll), 0.55);');
    expect(eyeFragment).toContain('float between = sheets[i].y * (1.0 + 1.2 * SMOKE_SHARE[i]) + 1.4 * nearer;');
    // The fog on the lens: a greying of the whole picture, by the smoke about the middle of it and by a
    // breath just let out, and never the whole of the picture.
    const fogs = /const vec3 LENS_FOGS = vec3\(([\d.]+), ([\d.]+), ([\d.]+)\);/.exec(eyeFragment)!.slice(1).map(Number);
    expect(fogs[2]).toBeLessThan(0.8);
    expect(fogs[2]).toBeGreaterThan(0.5);
    expect(1 - Math.exp(-fogs[1] * 1.0)).toBeLessThan(0.2); // (a breath sent aside is a faint veil at most)
    expect(1 - Math.exp(-fogs[0] * 1.0)).toBeGreaterThan(0.5); // (one sent at the lens greys the picture out)
    expect(eyeFragment).toContain('col = mix(col, roomOnSmoke * 0.7 + lampOnSmoke * 0.75, fog);');
    // with no smoke there is none of any of it
    expect(eyeFragment).toMatch(/if \(uEyeSmokeOn > 0\.5\) \{\s*vec2 lampWay/);
  });

  it('hides the eye behind a breath of smoke, where the smoke is', () => {
    const hides = Number(/const float SMOKE_HIDES = ([\d.]+);/.exec(eyeFragment)![1]);
    expect(hides).toBeGreaterThan(1.3);
    expect(eyeFragment).toContain('float thick = clamp(1.0 - exp(-SMOKE_HIDES * density), 0.0, 0.97);');
    // its grain is the smoke's own (the marks it was given as it came), and it shades itself from the lamp
    expect(eyeFragment).toContain('vec2 mark = air.gb / max(air.r, 1e-4);');
    expect(eyeFragment).toContain('float lit = exp(-0.9 * between);');
    // the last thin of it is let go, and does not hang over the eye as a veil
    expect(eyeFragment).toContain('density *= smoothstep(0.02, 0.2, density);');
  });
});

describe('spectacles', () => {
  it('come in four kinds, one of bright wire and one that is not of this century', () => {
    expect(GLASSES_KINDS).toEqual(['round-wire', 'horn', 'cut', 'square-wire']);
    // bright metal mirrors the room
    expect(eyeFragment).toContain('frame = uGlassCol * (0.12 * lightF + 0.9 * room + 1.6 * shine);');
    // the cut kind: no rim, a polished edge, and a bar with a hair of light in it
    expect(eyeFragment).toContain('frame += vec3(0.30, 1.0, 0.78) * 1.5 * line');
    expect(eyeFragment).toContain('float lensEdge(vec2 p) {');
    expect(eyeFragment).toContain('float frameDist(vec2 p) {');
  });

  it('are clear glass that bends the light very little', () => {
    // nothing is laid over what is behind the lens: only where it is seen is moved, by a few parts in a hundred
    expect(eyeFragment).toContain('s = LENS_AT + (s - LENS_AT) * (1.0 + uGlasses.y);');
    expect(LENS_POWER_MOST).toBeLessThanOrEqual(0.05);
    const eye = { uniforms: { uGlasses: { value: new THREE.Vector4() }, uGlassCol: { value: new THREE.Vector3() } } };
    const set = EyeRenderer.prototype.setGlasses.bind(eye as unknown as EyeRenderer);
    set({ kind: 'horn', power: 0.5 });
    expect(eye.uniforms.uGlasses.value.x).toBe(2);
    expect(eye.uniforms.uGlasses.value.y).toBe(LENS_POWER_MOST);
    expect(eye.uniforms.uGlasses.value.z).toBe(GLASSES_ARE.horn.shadow);
    set({ kind: 'round-wire', power: -0.5 });
    expect(eye.uniforms.uGlasses.value.y).toBe(-LENS_POWER_MOST);
    expect(eye.uniforms.uGlassCol.value.toArray()).toEqual(GLASSES_ARE['round-wire'].colour);
    set(undefined);
    expect(eye.uniforms.uGlasses.value.toArray()).toEqual([0, 0, 0, 0]);
  });

  it('are worn by a few of the cast, in different kinds', () => {
    const worn = CHARACTERS.filter((c) => c.look?.glasses).map((c) => c.look!.glasses!.kind);
    expect(worn.length).toBeGreaterThanOrEqual(3);
    expect(worn.length).toBeLessThan(CHARACTERS.length / 2);
    expect(new Set(worn).size).toBeGreaterThanOrEqual(3);
    expect(worn).toContain('cut');
    expect(worn.some((kind) => kind === 'round-wire' || kind === 'square-wire')).toBe(true);
    for (const c of CHARACTERS)
      if (c.look?.glasses) expect(Math.abs(c.look.glasses.power ?? 0)).toBeLessThanOrEqual(LENS_POWER_MOST);
  });
});

describe('the shadow a lid throws on the eyeball', () => {
  it('is traced: each light is followed back across the eye to the lid that stands in its way', () => {
    expect(eyeFragment).toContain(
      'float lidCasts(vec2 s, vec3 toLight, float dUp, float dLo, float upRuns, float loRuns) {',
    );
    // for the lamp, the window's light and a flyer's alike
    for (const light of ['uLampDir', 'uKeyDir', 'uSweepDir'])
      expect(eyeFragment).toContain(`lidCasts(s, ${light}, dUp, dLo, upRuns, loRuns)`);
    // a light from above has the upper lid in its way, one from below the lower: so the shadow moves when the lamp is moved
    expect(eyeFragment).toContain(
      'return byUp * smoothstep(0.05, 0.3, dir.y) + byLo * smoothstep(-0.05, -0.3, dir.y);',
    );
    // and it is not there with the eye shut
    expect(eyeFragment).toContain('lidCasts(s, uLampDir, dUp, dLo, upRuns, loRuns) * (1.0 - b);');
  });

  it('has a shape: shorter where the eye swells toward the light, soft at its edge, and run out before it has crossed the eye', () => {
    // the eye's own surface is in the sum: the ball, and the cornea standing on it
    expect(eyeFragment).toContain('float eyeStands(vec2 p) {');
    expect(eyeFragment).toContain('float overLo = LID_STANDS.y + eyeStands(s + dir * toLo) - here - climbs * toLo;');
    const stands = /const vec2 LID_STANDS = vec2\(([\d.]+), ([\d.]+)\);/.exec(eyeFragment)!.slice(1).map(Number);
    // (the upper lid is the thicker; each a millimetre or two, at seven and a half millimetres to the unit)
    expect(stands[0]).toBeGreaterThan(stands[1]);
    expect(stands[1] * 7.5).toBeGreaterThan(1);
    expect(stands[0] * 7.5).toBeLessThan(2.5);
    const deep = Number(/const float LID_SHADOW_DEEP = ([\d.]+);/.exec(eyeFragment)![1]);
    expect(deep).toBeGreaterThan(0.5);
    expect(deep).toBeLessThan(0.85);
    expect(eyeFragment).toContain('smoothstep(-0.35, 1.0, overLo / (0.55 * toLo + 0.05))');
    // the lids' slopes are taken outside any branch, where the card can be asked for them
    const slopes = eyeFragment.indexOf('float upRuns = clamp(');
    expect(slopes).toBeGreaterThan(0);
    expect(eyeFragment.slice(slopes, slopes + 400)).toContain('if (onEye) {');
  });
});

describe('a light from above', () => {
  it('stands high over the eye, steeply,', () => {
    expect(LIGHT_OVERHEAD.length()).toBeCloseTo(1, 9);
    expect(LIGHT_OVERHEAD.y).toBeGreaterThan(0.9);
    expect(LIGHT_OVERHEAD.z).toBeGreaterThan(0.15); // (in front, not behind the head)
    expect(LIGHT_OVERHEAD.z).toBeLessThan(0.4);
    const head = eyeFragment.slice(0, eyeFragment.indexOf('void main()'));
    // it lights by the skin's own slope, and by how much of it the brow lets through
    expect(head).toContain('e += uTopCol * topLit * clamp((dot(n, uTopDir) + wrap) / w, 0.0, 1.0);');
  });

  it('has the upper lid in its way, and the brow: their shadows come down the eye and the socket', () => {
    expect(eyeFragment).toContain('float topOnSkin = pastTheFace(s, uTopDir);');
    expect(eyeFragment).toContain('lidCasts(s, uTopDir, dUp, dLo, upRuns, loRuns)');
    expect(eyeFragment).toContain('lightOnIris(flatAt, at, nIris, uTopDir * toHead, uTopCol * topLit, lod, thick)');
    // and it is put back for the skin once the eye is drawn
    expect(eyeFragment).toContain('lampLit = lampOnSkin;\n  topLit = topOnSkin;');
  });
});

describe("the upper lid's veins", () => {
  it('are grown, the same for the same eye, and lie within the lid', () => {
    const a = growLidVeins(3.3),
      b = growLidVeins(3.3),
      c = growLidVeins(7.1);
    expect(Array.from(a.position)).toEqual(Array.from(b.position));
    expect(Array.from(a.position.slice(0, 200))).not.toEqual(Array.from(c.position.slice(0, 200)));
    // a few veins, forked into many, and far more fine threads than veins
    expect(a.vessels).toBeGreaterThan(6);
    expect(a.capillaries).toBeGreaterThan(60);
    for (let i = 0; i < a.position.length; i += 2) {
      // (a vein's own half-thickness may overhang the picture's edge, where it is simply cut off)
      expect(Math.abs(a.position[i])).toBeLessThanOrEqual(LID_VEIN_SPAN / 2 + 0.1);
      expect(Math.abs(a.position[i + 1])).toBeLessThanOrEqual(LID_VEIN_SPAN / 2 + 0.1);
    }
    expect(LID_VEIN_UP).toBeGreaterThan(2);
  });

  it('are painted on the skin, and go where it goes when the eye shuts', () => {
    // laid out by how far along the skin from the lashes, not by parts of the way to wherever the crease then is
    expect(eyeFragment).toContain(
      'vec2 on = vec2(s.x / LID_VEIN_SPAN + 0.5, clamp(alongSkin / LID_VEINS_TALL, 0.0, 1.0));',
    );
    expect(eyeFragment).not.toContain('clamp(v / LID_VEIN_UP');
    expect(eyeFragment).toContain(`const float LID_VEINS_TALL = ${LID_VEINS_TALL.toFixed(2)};`);
    // the picture covers the lid as it is shut (a little over a unit of skin) and some of the loose skin above
    expect(LID_VEINS_TALL).toBeGreaterThan(1.3);
    expect(LID_VEINS_TALL).toBeLessThan(2);
    // The same sum, done here, for a lid with 0.4 showing under the fold and 1.2 to travel.
    const platform = 0.4,
      travel = 1.2,
      yOpen = 0.6,
      madeFast = 1.57;
    const plate = platform + 0.6 * travel;
    const foldOpen = yOpen + platform;
    const looseLong = madeFast - (foldOpen - 0.4 * travel);
    const skinAt = (y: number, shut: number) => {
      const yUp = yOpen - shut * travel; // (the lid's edge)
      const foldY = Math.min(foldOpen, yUp + plate);
      const e = y - yUp;
      if (e < foldY - yUp) return e;
      return plate + (y < madeFast ? ((y - foldY) * looseLong) / (madeFast - foldY) : looseLong + y - madeFast);
    };
    // on the lid a vein keeps its place from the lashes whatever the lid is doing: it comes down with the lid, whole
    for (const shut of [0, 0.3, 0.7, 1]) expect(skinAt(yOpen - shut * travel + 0.25, shut)).toBeCloseTo(0.25, 12);
    // at the brow nothing moves at all
    for (const shut of [0, 0.5, 1]) expect(skinAt(madeFast, shut)).toBeCloseTo(plate + looseLong, 12);
    // shut, the skin runs on without a break from the lid over the crease
    expect(skinAt(yOpen - travel + plate + 1e-6, 1)).toBeCloseTo(plate, 4);
    // and between crease and brow it is drawn out one way, and by less than twice (it was three and four times, both ways)
    const span = (shut: number) => skinAt(madeFast - 0.01, shut) - skinAt(madeFast - 0.11, shut);
    expect(span(0) / span(1)).toBeGreaterThan(1);
    expect(span(0) / span(1)).toBeLessThan(2);
  });

  it('are drawn from that picture, soft under the skin, and not from noise', () => {
    expect(eyeFragment).toContain('vec3 net = texture2D(tLidVeins, on, 0.7).rgb;');
    expect(eyeFragment).toContain(`const float LID_VEIN_SPAN = ${LID_VEIN_SPAN.toFixed(1)};`);
    // the old ones were ridges in a noise field, coarse and few
    expect(eyeFragment).not.toContain('float trunk = 1.0 - abs(2.0 * tf(');
  });
});

describe('brows and lashes that go with who the subject is', () => {
  it('gives an old man a thatch of eyebrow, a man of fifty the usual kind, and a woman of any age the usual kind', () => {
    const brows = (sex: 'm' | 'f', age: number) => individualLook({ ...DEFAULT_LOOK, sex, age }, 3).brows;
    expect(brows('m', 0.95)).toBe(1);
    expect(brows('m', 0.7)).toBeGreaterThan(0.4);
    expect(brows('m', 0.7)).toBeLessThan(0.6);
    expect(brows('m', BROWS_THICKEN.from)).toBe(0);
    expect(brows('m', 0.3)).toBe(0);
    expect(brows('f', 0.95)).toBe(0);
    // (what the file says of them is kept)
    expect(individualLook({ ...DEFAULT_LOOK, sex: 'f', age: 0.3, brows: 0.8 }, 3).brows).toBe(0.8);
    // broad, with more hairs in it, longer and thicker and less in order
    expect(eyeFragment).toContain('* (1.0 + 1.3 * uBrowBush) *');
    expect(eyeFragment).toContain('+ 0.8 * uBrowBush;');
    expect(eyeFragment).toContain('* (1.0 + (0.3 + 0.9 * r1) * uBrowBush), RUN * 0.95);');
    const eye = new EyeRenderer();
    eye.setLook({ ...DEFAULT_LOOK, sex: 'm', age: 0.95 }, 3);
    expect(eye.uniforms.uBrowBush.value).toBe(1);
  });

  it('thickens a lash under a full coat of mascara to more than twice what it was', () => {
    const [, bare, coat] = /float lashThick = ([\d.]+) \+ ([\d.]+) \* uLash;/.exec(eyeFragment)!.map(Number);
    expect((bare + coat) / bare).toBeGreaterThan(2);
    expect((bare + coat) / bare).toBeLessThan(2.8);
  });
});

describe('hair, seen close', () => {
  it('sheathes each lash in scales, which only the scope right in can make out', () => {
    expect(eyeFragment).toMatch(/const float LASH_SCALES = \d+\.0;/);
    expect(eyeFragment).toContain('float lap = smoothstep(0.76, 0.97, tile);');
    expect(eyeFragment).toContain('float close = smoothstep(0.5, 0.12, LASH_SCALES * uPx * IRIS_R / 0.13)');
  });

  it('has a wet inner corner: a film of tears over it, with the window caught on each lobe of the mound', () => {
    // every lobe of the mound holds the room's brightest thing as a point of light of its own
    expect(eyeFragment).toContain('roomSeenByEye(reflect(vec3(0.0, 0.0, -1.0), nFilm), 0.06)');
    // (far more of it than the smooth fold shows, which would be a sheet of white if it mirrored the window as well)
    const mound =
      /nFilm\), 0\.06\) \* min\(([\d.]+) \+ ([\d.]+) \* fresnel\(nFilm\.z\), ([\d.]+)\) \* onMound \* film \* CORNER_SHINES;/.exec(
        eyeFragment,
      )!;
    const fold = /nT\), 0\.25\) \* min\(([\d.]+) \+ fresnel\(nT\.z\), ([\d.]+)\) \* ([\d.]+) \*/.exec(eyeFragment)!;
    expect(Number(mound[3])).toBeGreaterThan(3 * Number(fold[2]) * Number(fold[3]));
    // the lamps lie on it as small hard lights (a high power), bright on the mound and faint on the fold
    const hard =
      /lightSpecular\(nFilm, ([\d.]+), shade\) \* \(([\d.]+) \+ ([\d.]+) \* onMound\) \* film \* CORNER_SHINES;/.exec(
        eyeFragment,
      )!;
    expect(Number(hard[1])).toBeGreaterThan(200);
    // (But not much of any of it: it is wet, not glazed. A third or so of the shine it had is left on it.)
    const shines = Number(/const float CORNER_SHINES = ([\d.]+);/.exec(eyeFragment)![1]);
    expect(shines).toBeGreaterThan(0.1);
    expect(shines).toBeLessThan(0.4);
    expect(Number(hard[3])).toBeGreaterThan(8 * Number(hard[2]));
    // the film is uneven, and the mound is lumpier than it was (so that its lobes face every way)
    expect(eyeFragment).toContain(
      'float film = 0.45 + 0.55 * smoothstep(0.3, 0.7, tn(s * 26.0 + uTime * 0.05 + 2.0));',
    );
    expect(eyeFragment).toMatch(/float rough = \(0\.62 \* onMound \+ 0\.1 \* \(1\.0 - onMound\)\) \* uFlesh\.z;/);
    // close to, the mound is pebbled (a grain a fifth of a millimetre and less across, on top of its lobes)
    expect(eyeFragment).toContain('vec2 pebbled = vec2(tn(s * 64.0 + 3.0), tn(s * 64.0 + 19.0)) - 0.5');
    expect(eyeFragment).toContain('0.42 * onMound * uFlesh.z * pebbled.x');
    // the fold beside it is gathered membrane: fine pleats along it, deeper in colour in their troughs, a thread of light on their crests
    expect(eyeFragment).toContain(
      'float pleats = sin(along * 150.0 + 5.0 * tn(s * 9.0 + 4.0)) + 0.5 * sin(along * 330.0 + 7.0 * tn(s * 14.0));',
    );
    expect(eyeFragment).toContain('0.16 * (1.0 - onMound) * pleats');
    expect(eyeFragment).toContain('(1.0 - onMound) * film * smoothstep(0.2, 0.9, pleats)');
    // and the wet rim of the lower lid has fine vessels along it, the mouths of its glands in a row, and a broken string of small lights
    expect(eyeFragment).toContain('water += lightSpecular(nWet, 150.0, shade) * 0.5 * (0.35 + 0.65 * wet);');
    expect(eyeFragment).toContain('float gland = smoothstep(0.16, 0.05,');
    // and it is still flesh under the film: lit by how it faces the light, and glowing from inside
    expect(eyeFragment).toContain('vec3 tissue = flesh * lightDiffuse(nT, 0.5, shade);');
  });

  it('grows lashes as long as lashes are', () => {
    const num = (name: string) => Number(new RegExp(`const float ${name} = ([\\d.]+);`).exec(eyeFragment)![1]);
    const long = num('LASHES_LONG'),
      lower = num('LOWER_LASHES');
    // An upper lash on a bare lid, half way along it: 0.17 to 0.30 of the lash line's own measure (1.25 x 1.02),
    // times how long they are now. In millimetres (the picture's unit is 7.5): three to six, as the lens sees
    // them, curling toward it. (They were under two to three, and every eye looked too big for its lashes.)
    const bare = 1.25 * 1.02 * long;
    expect(0.17 * bare * 7.5).toBeGreaterThan(2.5);
    expect(0.3 * bare * 7.5).toBeGreaterThan(4.5);
    expect(0.3 * bare * 7.5).toBeLessThan(7);
    // never past a centimetre, whatever is painted on them
    // (and seen from a little below, as the lens sees them, a sixth longer: they stand out toward it)
    expect(eyeFragment).toMatch(/float lashLong = min\(LASHES_LONG \* [^;]*, 3\.6\) \* FROM_BELOW\.y;/);
    expect(0.3 * 3.6 * 7.5).toBeLessThan(10);
    // the lower ones are shorter than the upper, but not a third of them
    const lowerLong = lower * (0.09 + 0.07) * 7.5;
    expect(lowerLong).toBeGreaterThan(2);
    expect(lowerLong).toBeLessThan(0.3 * bare * 7.5);
    // each leans no further aside than it did, for all its length: or its neighbours' squares would not hold it
    expect(eyeFragment.match(/\/ LASHES_LONG;/g)).toHaveLength(2);
    // and none is cut off short where the lid's own reckoning of its lashes used to end
    expect(eyeFragment).toContain('ld < 0.62 * LASHES_LONG * reach');
    // the writing on a lash that carries a serial is no bigger for the lash being longer
    expect(eyeFragment).toContain('(lower.y - 0.2) / (0.72 / LOWER_LASHES)');
  });

  it('puts a fine down on the skin, a thread of light where a light rakes it', () => {
    expect(eyeFragment).toContain('vec2 vellus(vec2 at, float px) {');
    const stout = Number(/const float VELLUS_STOUT = ([\d.]+);/.exec(eyeFragment)![1]);
    // a hundredth of a millimetre or two: a tenth of a lash
    expect(stout * 7.5).toBeLessThan(0.03);
    expect(eyeFragment).toContain('vec2 down = vellus(grain.xy, uPx * IRIS_R);');
  });

  it('does not sow that down in rows', () => {
    // three sowings, on lattices of different mesh turned different ways (it was one, and showed as ranks and files)
    const sowings = [
      ...eyeFragment.matchAll(
        /vellusSown\((?:mat2\(([^)]*)\) \* )?bent[^,]*, px, ([\d.]+), ([\d.]+), ([\d.]+), lie\)/g,
      ),
    ];
    expect(sowings).toHaveLength(3);
    const mesh = sowings.map((m) => Number(m[2]));
    expect(new Set(mesh).size).toBe(3);
    // no mesh a simple part of another, or the three would fall into step
    for (const a of mesh)
      for (const b of mesh) if (a !== b) expect(Math.abs((a / b) * 6 - Math.round((a / b) * 6))).toBeGreaterThan(0.05);
    // each turned as far as it says it is (so that its hairs can be laid the way the others lie)
    for (const m of sowings.slice(1)) {
      const [cos, , sin] = m[1].split(',').map(Number);
      expect(Math.atan2(sin, cos)).toBeCloseTo(Number(m[4]), 3);
      expect(Math.hypot(cos, sin)).toBeCloseTo(1, 3);
    }
    // a hair is rooted anywhere in its square, not kept to the middle of it
    expect(eyeFragment).toContain('vec2 root = (id + vec2(own, other)) * cell;');
    // and is never longer than half the square, which is as far as the squares searched can be trusted to hold it
    expect(eyeFragment).toContain('min(0.0225 + 0.0412 * other, 0.5 * cell)');
    // some squares are bare
    const grows = Number(/const float VELLUS_GROWS = ([\d.]+);/.exec(eyeFragment)![1]);
    expect(grows).toBeGreaterThan(0.6);
    expect(grows).toBeLessThan(0.95);
    // about as much down as there was: one hair to a square 0.075 across
    const was = 1 / 0.075 ** 2;
    const now = mesh.reduce((sum, cell) => sum + grows / cell ** 2, 0);
    expect(now / was).toBeGreaterThan(0.7);
    expect(now / was).toBeLessThan(1.2);
    // the ground is pulled out of true, and the lie of the hair wanders across the face
    expect(eyeFragment).toContain('vec2 bent = at + 0.05 * vec2(tn(at * 2.3 + 5.0), tn(at * 2.3 + 31.0))');
    expect(eyeFragment).toContain('1.5 * (tn(at * 0.47 + 7.0) - 0.5)');
  });
});

describe('light under the skin, and through it', () => {
  const vec3 = (name: string) =>
    new RegExp(`const vec3 ${name} = vec3\\(([\\d.]+), ([\\d.]+), ([\\d.]+)\\);`)
      .exec(eyeFragment)!
      .slice(1)
      .map(Number);
  const float = (name: string) => Number(new RegExp(`const float ${name} = ([\\d.]+);`).exec(eyeFragment)![1]);
  /** The skin's answer to a light, as the shader has it: facing -1..1, and how far round the bend the colour is carried. */
  const comes = (facing: number, scatter: number) =>
    Math.pow(Math.min(Math.max((facing + scatter) / (1 + scatter), 0), 1), 1 + scatter);

  it('carries light round a bend in the skin: red furthest, and the further the tighter the bend', () => {
    const far = vec3('SKIN_SCATTERS'),
      least = vec3('SKIN_SCATTERS_LEAST'),
      most = float('SKIN_BENDS_MOST');
    // red travels furthest under skin, blue hardly at all: a few millimetres at most (a unit is 7.5 mm)
    expect(far[0]).toBeGreaterThan(2 * far[1]);
    expect(far[1]).toBeGreaterThan(1.5 * far[2]);
    expect(far[0] * 7.5).toBeGreaterThan(1.5);
    expect(far[0] * 7.5).toBeLessThan(4);
    // it is reckoned from how the skin is bent at the place, whichever way it bends
    expect(eyeFragment).toContain(
      'vec2 lieAcross = (faceSlope(s + vec2(SKIN_BEND_OVER, 0.0)) - faceLies) / SKIN_BEND_OVER + dFdx(fold) / pxSkin;',
    );
    // (the face's own bend over a millimetre, not at a point, where it jumps at the joins of its parts and showed as rings)
    expect(float('SKIN_BEND_OVER') * 7.5).toBeGreaterThan(0.5);
    expect(float('SKIN_BEND_OVER') * 7.5).toBeLessThan(2);
    expect(eyeFragment).toContain('float bends = min(length(vec4(lieAcross, lieUp)), SKIN_BENDS_MOST);');
    expect(eyeFragment).toContain('SKIN_SCATTERS * min(bends, SKIN_BENDS_FULL) + SKIN_SCATTERS_LEAST');
    const full = float('SKIN_BENDS_FULL');
    expect(full).toBeLessThan(most);
    const scatter = (bends: number, c: number) => far[c] * Math.min(bends, full) + least[c];
    // On nearly flat skin (a cheek: a bend of a fifth to the unit) the edge of the light is a line: a little
    // way past it the skin is all but dark, in every colour. (It was a broad band everywhere, and nothing had form.)
    expect(comes(-0.25, scatter(0.2, 0))).toBeLessThan(0.01);
    expect(comes(-0.25, scatter(0.2, 2))).toBe(0);
    // On a lid's edge (a millimetre across: seven or so to the unit) red is carried well round into the dark,
    // green less, blue barely: the edge of the light there is a band, and the band is red.
    const red = comes(-0.25, scatter(7.5, 0)),
      green = comes(-0.25, scatter(7.5, 1)),
      blue = comes(-0.25, scatter(7.5, 2));
    expect(red).toBeGreaterThan(0.1);
    expect(red).toBeGreaterThan(2 * green);
    expect(green).toBeGreaterThan(2 * blue);
    // and the lid over the ball (a bend of two thirds) is between the two
    expect(comes(-0.1, scatter(0.65, 0))).toBeGreaterThan(comes(-0.1, scatter(0.2, 0)));
    expect(comes(-0.1, scatter(0.65, 0))).toBeLessThan(comes(-0.1, scatter(7.5, 0)));
    // The light is spread, not added to: square on, skin is as bright as it ever was, and what is carried
    // into the dark is taken from the lit side of the edge.
    for (const bends of [0.2, 0.65, 7.5]) {
      expect(comes(1, scatter(bends, 0))).toBeCloseTo(1, 9);
      expect(comes(0.5, scatter(bends, 0))).toBeLessThan((0.5 + scatter(bends, 0)) / (1 + scatter(bends, 0)));
    }
    // every light on the skin is taken so
    for (const light of [
      'uKeyDir, uKeyCol * shade.x',
      'uSweepDir, uSweepCol * shade.y',
      'EMBER_DIR, uEmberCol',
      'uTopDir, uTopCol * topLit',
    ])
      expect(eyeFragment).toContain(`skinDiffuse(nSoft, n, ${light}, scatter);`);
  });

  it('gives the hollows about the eye less of the light from all round, and the swells more', () => {
    const form = float('SKIN_FORM');
    expect(eyeFragment).toContain('float hollow = clamp(lieAcross.x + lieUp.y, -SKIN_BENDS_MOST, SKIN_BENDS_MOST);');
    expect(eyeFragment).toContain('float form = clamp(1.0 - SKIN_FORM * hollow, 0.45, 1.4);');
    // (and from the lights themselves, by its own sides: less)
    expect(eyeFragment).toContain('light *= mix(1.0, form, 0.45);');
    // a crease loses a third of it and more; the swell of a lid gains; flat skin is as it was
    expect(1 - form * float('SKIN_BENDS_MOST')).toBeLessThan(0.67);
    expect(1 + form * 2).toBeGreaterThan(1.05);
    // it is the light with no one direction that is shaped so: the room's, and the glow of the skin itself
    expect(eyeFragment).toContain('vec3 light = uAmbient * (0.7 + 0.3 * nSoft.y) * (0.8 + 0.4 * g.r) * form;');
    expect(eyeFragment).toContain('vec3 deep = base * mix(vec3(1.0), vec3(1.08, 0.62, 0.48), 0.55) * form;');
  });

  it('shines the lamp through a lid, red, and through its edge most of all', () => {
    const thick = /const vec2 SKIN_THICK = vec2\(([\d.]+), ([\d.]+)\);/.exec(eyeFragment)!.slice(1).map(Number);
    const stops = vec3('SKIN_STOPS');
    const through = (thin: number) => stops.map((k) => thin * Math.exp(-(thick[0] + (thick[1] - thick[0]) * thin) * k));
    // a lid at its thinnest is half a millimetre; ordinary skin has millimetres of flesh behind it
    expect(thick[1]).toBeLessThan(1);
    expect(thick[0]).toBeGreaterThan(2);
    // blood stops blue most and red least
    expect(stops[2]).toBeGreaterThan(stops[1]);
    expect(stops[1]).toBeGreaterThan(2 * stops[0]);
    // ordinary skin lets nothing through; a lid's edge lets a good deal, and it is orange; half way, less and redder
    expect(through(0)).toEqual([0, 0, 0]);
    const edge = through(1),
      lid = through(0.5);
    expect(edge[0]).toBeGreaterThan(0.6);
    expect(edge[0]).toBeGreaterThan(edge[1]);
    expect(edge[1]).toBeGreaterThan(edge[2]);
    expect(lid[0]).toBeLessThan(0.5 * edge[0]);
    expect(lid[1] / lid[0]).toBeLessThan(0.5 * (edge[1] / edge[0]));
    // it is the lamp's light where it falls, and not only what this side of the skin is left of it: a lash's shadow does not put it out
    expect(eyeFragment).toContain('uLampCol * lampFalls * through * SKIN_THROUGH');
    expect(eyeFragment).toContain('mix(1.0, kept, 0.4)');
    // and the lid's wet edge, the thinnest skin there is, is drawn as such
    expect(eyeFragment).toMatch(/skinRim = 1\.0;[^\n]*\n\s*vec3 edge = skinLit\([^\n]*\n\s*skinRim = 0\.0;/);
    expect(eyeFragment).toContain('float shoneThrough = max(thin, skinRim);');
  });

  it('lets light through the strands of the iris, in their colour, and carries it across to the dark side', () => {
    // a strand's shadow on its neighbour is the iris's own colour, not grey
    expect(eyeFragment).toContain(
      'irisThrough = IRIS_THROUGH * within / max(max(within.r, max(within.g, within.b)), 1e-3);',
    );
    expect(eyeFragment).toContain('mix(irisThrough, vec3(1.0), lit)');
    expect(float('IRIS_THROUGH')).toBeGreaterThan(0.38); // (what it let through before, of any colour)
    expect(float('IRIS_THROUGH')).toBeLessThan(0.7);
    // and the side the lamp does not reach glows by what the rest of the iris took: a part of it, not all
    expect(eyeFragment).toContain('IRIS_SOAKS * (irisArrived + IRIS_SPREADS * irisTook)');
    expect(float('IRIS_SPREADS')).toBeGreaterThan(0.1);
    expect(float('IRIS_SPREADS')).toBeLessThan(0.8);
    // and a strand turned from the light glows with what comes through it from behind, in its own colour
    expect(eyeFragment).toContain('vec3 backlit = IRIS_BACKLIT * irisThrough * turned * mix(0.5, 1.0, lit);');
    expect(float('IRIS_BACKLIT')).toBeGreaterThan(0.3);
    expect(float('IRIS_BACKLIT')).toBeLessThan(1);
  });
});

describe("the scope's focus", () => {
  it('goes after whatever is in the middle of the eyepiece, and takes most of a second about it', () => {
    // (three time constants is near enough arrived)
    expect(3 * FOCUS_FOLLOWS).toBeGreaterThan(0.6);
    expect(3 * FOCUS_FOLLOWS).toBeLessThan(1.5);
  });
});

// On Windows the shader is handed to Direct3D, which cannot work out, inside a loop, how finely a texture
// is to be read (that goes by how the place read differs from one dot of the picture to the next). So
// every "if" that has such a loop anywhere inside it is done in full for every dot of the picture, true
// or not. Three of them were: all the smoke (for pictures with none in them), the whole lower lid (for
// dots in the middle of the iris) and the shadows the lids throw. That was more than half of what the
// scope cost. Nothing in a loop may read a texture that way, or measure such a difference, again.
describe('what the shader of the eye does inside its loops', () => {
  /** Every function in it: its name, and what is between its braces. */
  const functions = new Map<string, string>();
  const opens = /^(?:float|vec2|vec3|vec4|void|bool|int|mat2|mat3) (\w+)\([^)]*\) \{$/gm;
  for (let found = opens.exec(eyeFragment); found; found = opens.exec(eyeFragment)) {
    const from = found.index + found[0].length;
    const to = eyeFragment.indexOf('\n}', from);
    functions.set(found[1], (functions.get(found[1]) ?? '') + eyeFragment.slice(from, to));
  }
  // (and those that are written on one line)
  const short = /^(?:float|vec2|vec3|vec4|void|bool|int|mat2|mat3) (\w+)\([^)]*\) \{ (.*) \}(?:\s*\/\/.*)?$/gm;
  for (let found = short.exec(eyeFragment); found; found = short.exec(eyeFragment))
    functions.set(found[1], (functions.get(found[1]) ?? '') + found[2]);
  /** What works out, of itself, how something differs from one dot of the picture to the next. */
  const DIFFERS = /\b(?:texture2D|texture|dFdx|dFdy|fwidth)\(/;
  const calls = (body: string) => [...body.matchAll(/\b(\w+)\(/g)].map((m) => m[1]);
  /** The functions that do so, themselves or through what they call. */
  const differing = new Set<string>();
  for (let grew = true; grew;) {
    grew = false;
    for (const [name, body] of functions) {
      if (differing.has(name)) continue;
      if (DIFFERS.test(body) || calls(body).some((c) => differing.has(c))) {
        differing.add(name);
        grew = true;
      }
    }
  }
  /** Every loop in it: what is between its braces (or, with none, its one statement). */
  const loops: string[] = [];
  for (let at = eyeFragment.indexOf('for ('); at >= 0; at = eyeFragment.indexOf('for (', at + 1)) {
    let i = eyeFragment.indexOf('(', at),
      deep = 0;
    do {
      if (eyeFragment[i] === '(') deep++;
      if (eyeFragment[i] === ')') deep--;
      i++;
    } while (deep > 0);
    while (eyeFragment[i] === ' ') i++;
    if (eyeFragment[i] !== '{') {
      loops.push(eyeFragment.slice(i, eyeFragment.indexOf(';', i)));
      continue;
    }
    const from = i;
    do {
      if (eyeFragment[i] === '{') deep++;
      if (eyeFragment[i] === '}') deep--;
      i++;
    } while (deep > 0);
    loops.push(eyeFragment.slice(from, i));
  }

  it('finds the functions and the loops of the shader (or what follows tests nothing)', () => {
    expect(functions.size).toBeGreaterThan(60);
    expect(loops.length).toBeGreaterThan(25);
    for (const name of ['tn', 'tf', 'skinLit', 'cornerTissue', 'roomSeenByEye', 'smokeGrain'])
      expect(differing.has(name)).toBe(true);
    for (const name of ['tn0', 'smokeAt', 'smokeAir', 'smokeDensity', 'underCreases', 'cornerTissue0', 'irisHeight'])
      expect(differing.has(name)).toBe(false);
  });

  it('reads no texture at a fineness left to be worked out, and measures no such difference, in any loop', () => {
    for (const loop of loops) {
      expect(loop).not.toMatch(DIFFERS);
      expect(calls(loop).filter((c) => differing.has(c))).toEqual([]);
    }
  });

  it('does nothing for the smoke, when there is none, but read its grain', () => {
    // What is done only if there is smoke: nothing in it may have to be worked out from one dot to the next,
    // or it is all done regardless. (There are two such parts, with the reading of the grain between them.)
    const blocks: string[] = [];
    const opens = 'if (uEyeSmokeOn > 0.5) {';
    for (let at = eyeFragment.indexOf(opens); at >= 0; at = eyeFragment.indexOf(opens, at + 1)) {
      let i = at + opens.length - 1,
        deep = 0;
      do {
        if (eyeFragment[i] === '{') deep++;
        if (eyeFragment[i] === '}') deep--;
        i++;
      } while (deep > 0);
      blocks.push(eyeFragment.slice(at, i));
    }
    expect(blocks).toHaveLength(2);
    for (const block of blocks) {
      expect(block).not.toMatch(DIFFERS);
      expect(calls(block).filter((c) => differing.has(c))).toEqual([]);
    }
    // the first gathers what each sheet holds, and the second makes the smoke of it
    expect(blocks[0]).toContain('airs[i] = smokeAir(q, SMOKE_AT[i], lampWay, inside[i], besides[i]);');
    expect(blocks[1]).toContain('smokeDensity(airs[i], inside[i], SMOKE_AT[i], grains[i])');
    // and between them the grain of each sheet is read, once each, in no loop
    const between = eyeFragment.slice(
      eyeFragment.indexOf(blocks[0]) + blocks[0].length,
      eyeFragment.indexOf(blocks[1]),
    );
    expect(between.match(/grains\[\d\] = smokeGrain\(airs\[\d\]\);/g)).toHaveLength(5);
    expect(between).not.toContain('for (');
  });

  it('gives a function a twin for use in loops, the same but for how it reads its noise', () => {
    const source =
      'float before() {\n  return 1.0;\n}\nvec2 lumps(vec2 p) {\n  return vec2(tn(p * 13.0), tn(p));\n}\nfloat after() {\n  return lumps(vec2(0.0)).x;\n}\n';
    const twinned = withTwinForLoops(source, 'vec2 lumps(vec2 p) {');
    expect(twinned).toBe(
      'float before() {\n  return 1.0;\n}\nvec2 lumps(vec2 p) {\n  return vec2(tn(p * 13.0), tn(p));\n}\nvec2 lumps0(vec2 p) {\n  return vec2(tn0(p * 13.0), tn0(p));\n}\nfloat after() {\n  return lumps(vec2(0.0)).x;\n}\n',
    );
    expect(() => withTwinForLoops(source, 'vec2 bumps(vec2 p) {')).toThrow();
    // and the one the shader has is the same as its original in every other word
    const body = (name: string) => functions.get(name)!;
    expect(body('cornerTissue0')).toBe(body('cornerTissue').replaceAll('tn(', 'tn0('));
    expect(body('cornerTissue0')).not.toBe(body('cornerTissue'));
  });

  it('reads the noise in its loops only where it is read larger than life, where both ways of reading it are the same', () => {
    // (the creases under the eye: a place along the lid, a tenth of the noise's own grain to the unit)
    expect(functions.get('underCreases')).toContain('tn0(vec2(x * 1.1 + 4.0 * k, 3.0 * k) + uSeed)');
    // and the smoke before the eye has only the one fineness
    expect(eyeFragment).not.toContain('texture2D(tEyeSmoke');
    expect(eyeFragment).toContain('vec4 smokeAt(vec2 at) { return textureLod(tEyeSmoke, at, 0.0); }');
  });
});

describe('how many times over the scope draws a moving eye', () => {
  const MEANT = 1000 / 30;
  /** So many pictures, each so long after the last and each with as many drawings as it was allowed (or as the eye's movement wanted, if that is fewer). */
  const run = (budget: ShutterBudget, pictures: number, took: number, from: number, wanted = 6) => {
    let now = from;
    for (let i = 0; i < pictures; i++) {
      now += took / 1000;
      budget.frame(took, MEANT, Math.min(wanted, budget.allowed), now);
    }
    return now;
  };
  /** One that has had the scope's first pictures, which are not counted. */
  const settled = () => {
    const budget = new ShutterBudget(6);
    return { budget, now: run(budget, SETTLES, MEANT, 0) };
  };

  it('is as many as the movement wants while the pictures come on time', () => {
    const { budget, now } = settled();
    expect(budget.allowed).toBe(6);
    run(budget, 600, MEANT, now);
    expect(budget.allowed).toBe(6);
    // (and a picture is not late for being a little over: only for missing its turn)
    run(budget, 600, MEANT * (LATE - 0.02), now + 20);
    expect(budget.allowed).toBe(6);
  });

  it('is one fewer each time the pictures keep coming late, down to the one', () => {
    const start = settled();
    const budget = start.budget;
    let now = start.now;
    const seen: number[] = [];
    for (let i = 0; i < 40; i++) {
      now = run(budget, 1, MEANT * 1.5, now);
      if (seen[seen.length - 1] !== budget.allowed) seen.push(budget.allowed);
    }
    expect(seen).toEqual([6, 5, 4, 3, 2, 1]);
    // (each cut takes as many late pictures as make a habit, and no more)
    expect(LATE_ENOUGH).toBeGreaterThan(1);
    expect(LATE_ENOUGH).toBeLessThan(LATE_WITHIN);
    // and with the one, late or not, it stays at the one: there is nothing fewer to draw
    run(budget, 100, MEANT * 2, now);
    expect(budget.allowed).toBe(1);
  });

  it('is cut to under what was drawn, when the eye was moving too little to want all it was allowed', () => {
    const { budget, now } = settled();
    // (three drawings were what the movement wanted, and three were too many)
    run(budget, LATE_ENOUGH, MEANT * 1.5, now, 3);
    expect(budget.allowed).toBe(2);
  });

  it('is not cut for one late picture, nor for late pictures of a still eye, nor for the first pictures in the scope', () => {
    const start = settled();
    const budget = start.budget;
    let now = run(budget, 20, MEANT, start.now);
    now = run(budget, 1, MEANT * 3, now);
    now = run(budget, 20, MEANT, now);
    expect(budget.allowed).toBe(6);
    // (a still eye is drawn once: if that is late, fewer drawings would not have helped)
    now = run(budget, 30, MEANT * 2, now, 1);
    expect(budget.allowed).toBe(6);
    // the first pictures after the scope is taken up are slow for their own reasons: the shader is new to the card
    const fresh = new ShutterBudget(6);
    run(fresh, SETTLES, MEANT * 6, 0);
    expect(fresh.allowed).toBe(6);
    budget.rest();
    now = run(budget, SETTLES, MEANT * 6, now);
    expect(budget.allowed).toBe(6);
    // (and after them it is judged as before)
    run(budget, LATE_ENOUGH, MEANT * 1.5, now);
    expect(budget.allowed).toBe(5);
  });

  it('is tried with one more when the pictures have come on time for a while, and not sooner', () => {
    const start = settled();
    const budget = start.budget;
    let now = run(budget, 20, MEANT * 1.5, start.now);
    const cut = budget.allowed;
    expect(cut).toBeLessThan(4);
    // on time, but not yet for long enough (the last cut was within a second of the last late picture)
    now = run(budget, Math.floor(((TRIES_AGAIN - 1.2) * 1000) / MEANT), MEANT, now);
    expect(budget.allowed).toBe(cut);
    now = run(budget, Math.ceil(1200 / MEANT), MEANT, now);
    expect(budget.allowed).toBe(cut + 1);
    // and one more again only after as long again
    now = run(budget, 2 * LATE_WITHIN, MEANT, now);
    expect(budget.allowed).toBe(cut + 1);
    now = run(budget, Math.ceil((TRIES_AGAIN * 1000) / MEANT), MEANT, now);
    expect(budget.allowed).toBe(cut + 2);
    // (and never more than it is ever given)
    run(budget, 3000, MEANT, now);
    expect(budget.allowed).toBe(6);
  });

  it('asks a machine that cannot do it less and less often', () => {
    // One that keeps up with two drawings and not with three: every try at three is cut again at once.
    const start = settled();
    const budget = start.budget;
    let now = start.now;
    const triedAt: number[] = [];
    for (let i = 0; i < 4000; i++) {
      const drew = Math.min(6, budget.allowed);
      const was = budget.allowed;
      const took = drew > 2 ? MEANT * 1.5 : MEANT;
      now += took / 1000;
      budget.frame(took, MEANT, drew, now);
      if (budget.allowed === 3 && was === 2) triedAt.push(now);
    }
    expect(budget.allowed).toBeLessThanOrEqual(3);
    expect(triedAt.length).toBeGreaterThan(3);
    const gaps = triedAt.slice(1).map((at, i) => at - triedAt[i]);
    // each wait is longer than the last (twice as long, near enough), until it is as long as it gets
    expect(gaps[0]).toBeGreaterThan(TRIES_AGAIN);
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeGreaterThanOrEqual(gaps[i - 1] - 0.5);
    expect(gaps[1]).toBeGreaterThan(1.6 * gaps[0]);
    expect(Math.max(...gaps)).toBeLessThan(TRIES_AGAIN_AT_MOST + 1);
    expect(Math.max(...gaps)).toBeGreaterThan(TRIES_AGAIN_AT_MOST - 1);
    // (so nearly all of its pictures come on time: a couple late at each try, and the tries far apart)
    expect(triedAt.length).toBeLessThan(12);
  });
});
