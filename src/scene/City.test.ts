import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { seededRng } from '../sim/rng';
import { existsSync, readFileSync } from 'node:fs';
import {
  BLOCKS,
  CITY,
  City,
  FAR_HAZE,
  FLARE,
  FLARES,
  HOARDING,
  NEON,
  PYRAMID,
  hazeAt,
  BLIMP,
  FAR_RISE,
  ROAD_HIGH,
} from './City';
import { SWAYS, Traffic } from './Traffic';
import { BODY } from '../machine/body';
import { LAMP_OUTSIDE } from './Room';
import { BETWEEN, CITY_WINDOW, EXAMINER, MACHINE, cityEdge, cityShare } from './layout';
import { WALL, WINDOW } from './windowPattern';

describe('the window over the city', () => {
  it('is in the far wall with the first window, to the left of the machine, where the examiner sees it', () => {
    const right = CITY_WINDOW.x + CITY_WINDOW.halfWide,
      left = CITY_WINDOW.x - CITY_WINDOW.halfWide;
    // clear of the machine's left side, as the examiner has it, and of the first window by a good stretch of wall
    const machineLeft = MACHINE.at.x - MACHINE.pivot.x + BODY.base[3] - BODY.base[0] / 2;
    expect(right).toBeLessThan(machineLeft - 0.8);
    expect(WINDOW.x - WINDOW.half - right).toBeGreaterThan(5);
    // the same height as the first, sill to head
    expect(CITY_WINDOW.y).toBe(WINDOW.y);
    expect(CITY_WINDOW.halfTall).toBe(WINDOW.half);
    // and it is in the examiner's picture on an ordinary screen: all of its width
    const halfAcross = Math.tan(THREE.MathUtils.degToRad(15)) * (16 / 9) * (EXAMINER.z - WALL.at);
    expect(left).toBeGreaterThan(EXAMINER.x - halfAcross);
  });

  it('shares what is outside with the first window: the lamp and its haze before that one, the city before this', () => {
    // the line between them leaves the wall between the two windows
    expect(BETWEEN).toBeGreaterThan(CITY_WINDOW.x + CITY_WINDOW.halfWide);
    expect(BETWEEN).toBeLessThan(WINDOW.x - WINDOW.half);
    expect(cityEdge(WALL.at)).toBeCloseTo(BETWEEN, 9);
    // From the examiner's seat, every line of sight through the first window is on the lamp's side of it all the way out,
    // and every one through the second is on the city's.
    for (const far of [20, 100, 250, 500]) {
      const z = WALL.at - far;
      const through = (x: number) => EXAMINER.x + ((x - EXAMINER.x) * (EXAMINER.z - z)) / (EXAMINER.z - WALL.at);
      for (const edge of [-1, 1]) {
        expect(cityShare(through(WINDOW.x + edge * WINDOW.half), z)).toBe(0);
        expect(cityShare(through(CITY_WINDOW.x + edge * CITY_WINDOW.halfWide), z)).toBe(1);
      }
    }
  });
});

describe('the city', () => {
  it('goes back from the window in order: a tower opposite, another beyond a gap, the hoarding, a highway, the far city, the sky', () => {
    expect(CITY.opposite).toBeGreaterThan(80);
    expect(CITY.next).toBeGreaterThan(CITY.opposite);
    expect(CITY.hoarding).toBeGreaterThan(CITY.next + 60);
    expect(CITY.highway).toBeGreaterThan(CITY.hoarding + 40);
    expect(CITY.far).toBeGreaterThan(CITY.highway + 100);
    expect(CITY.sky).toBeGreaterThan(CITY.far);
    // it is a model of itself: a storey a little over a tenth of its true height, a craft the length of a storey and a half
    expect(CITY.storey).toBeGreaterThan(3);
    expect(CITY.storey).toBeLessThan(5.5);
    expect(CITY.craftLong / CITY.storey).toBeGreaterThan(1.2);
    expect(CITY.craftLong / CITY.storey).toBeLessThan(2);
    // all of it within what the camera draws, from the examiner's seat and from well back in the room
    expect(CITY.sky + 60).toBeLessThan(700);
    // The gap is where the examiner looks: straight down the middle of their view through the window, and
    // wide enough to see the city through.
    const [from, to] = CITY.gap;
    expect(from).toBeLessThan(0);
    expect(to).toBeGreaterThan(0);
    expect(to - from).toBeGreaterThan(8 * CITY.storey);
  });

  it('lies along the way the examiner looks out of its window, and keeps to its own side of what is outside', () => {
    // (in its parts, each tower and each lamp a thing of its own to be looked at: in the room they are drawn as a few, fuse.test.ts)
    const city = new City(seededRng(5), false);
    city.group.updateMatrixWorld(true);
    // straight out along it, from the window's middle, is straight away from the examiner's seat through that middle
    const out = new THREE.Vector3(-100, 0, 0).applyMatrix4(city.group.matrixWorld);
    const window = new THREE.Vector3(CITY_WINDOW.x, 0, WALL.at);
    const sight = window
      .clone()
      .sub(new THREE.Vector3(EXAMINER.x, 0, EXAMINER.z))
      .normalize();
    expect(out.clone().sub(window).normalize().angleTo(sight)).toBeLessThan(1e-6);
    // Nothing of it is in the room. (It is out of both windows now: behind the first there is the same city, with a
    // lamp in front of it.)
    const box = new THREE.Box3();
    const corner = new THREE.Vector3();
    city.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry.getAttribute('position')) return;
      mesh.geometry.computeBoundingBox();
      const local = mesh.geometry.boundingBox!;
      box.makeEmpty();
      for (const x of [local.min.x, local.max.x])
        for (const z of [local.min.z, local.max.z]) {
          corner.set(x, 0, z).applyMatrix4(mesh.matrixWorld);
          box.expandByPoint(corner);
        }
      expect(box.max.z).toBeLessThan(WALL.at + 0.5 + 2.6 * Math.max(0, -box.min.x - 28));
    });
    // the tower opposite stands behind the first window too, as the examiner looks out of that
    let behindFirst = false;
    city.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !(mesh.material as THREE.ShaderMaterial).uniforms?.uFrame) return;
      box.setFromObject(mesh);
      const z = (box.min.z + box.max.z) / 2;
      const seenAt = EXAMINER.x + ((WINDOW.x - EXAMINER.x) * (EXAMINER.z - z)) / (EXAMINER.z - WALL.at);
      if (box.min.x < seenAt && box.max.x > seenAt && box.max.y > 40 && z > -400) behindFirst = true;
    });
    expect(behindFirst).toBe(true);
    // and the lamp that makes that window white hangs in front of all of it, behind whatever flies close
    // (it is seen as the air it lights: sheets of that, one behind another, which between them hide nine parts in ten)
    expect(LAMP_OUTSIDE.beyond.length).toBeGreaterThanOrEqual(3);
    for (const beyond of LAMP_OUTSIDE.beyond) {
      expect(beyond).toBeGreaterThan(12);
      expect(beyond).toBeLessThan(CITY.opposite * 0.5);
    }
    expect(LAMP_OUTSIDE.hides).toBeCloseTo(0.9, 2);
    // wider than the window, and gone before the second window (whose near edge is 3.37 half-widths off)
    expect(LAMP_OUTSIDE.span).toBeGreaterThan(1.5);
    expect(LAMP_OUTSIDE.span).toBeLessThan((WINDOW.x - CITY_WINDOW.x - CITY_WINDOW.halfWide) / WINDOW.half);
  });

  it('is drawn behind the blinds: all of it that is light or veil is drawn before the panes', () => {
    const city = new City(seededRng(5));
    for (const object of [city.highway, city.strays]) expect(object.renderOrder).toBeLessThan(0);
    city.group.traverse((o) => {
      const material = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (material?.transparent) expect(o.renderOrder).toBeLessThan(0);
    });
  });

  it('has a haze that takes more of a thing the further off it is, and leaves the far city to be seen', () => {
    expect(hazeAt(0)).toBe(0);
    expect(hazeAt(CITY.hazeHalf)).toBeCloseTo(0.5, 9);
    expect(hazeAt(CITY.opposite)).toBeLessThan(0.1);
    // (it took half of the highway and most of what was beyond, and nothing far off could be made out)
    expect(hazeAt(CITY.highway)).toBeLessThan(0.3);
    expect(hazeAt(CITY.hoarding)).toBeLessThan(0.22);
    expect(hazeAt(CITY.far)).toBeLessThan(0.5);
    expect(hazeAt(CITY.far)).toBeGreaterThan(hazeAt(CITY.highway) + 0.1);
    for (let far = 10; far < 600; far += 10) expect(hazeAt(far)).toBeGreaterThan(hazeAt(far - 10));
  });

  it('rains in sheets, one behind another, each thicker than the one in front of it', () => {
    expect(CITY.rain.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < CITY.rain.length; i++) {
      expect(CITY.rain[i][0]).toBeGreaterThan(CITY.rain[i - 1][0]);
      expect(CITY.rain[i][1]).toBeGreaterThan(CITY.rain[i - 1][1]);
    }
    expect(CITY.rain[0][1]).toBeLessThan(0.1);
    expect(CITY.rain[CITY.rain.length - 1][1]).toBeGreaterThan(0.15);
    expect(CITY.rain.filter(([far]) => far < CITY.opposite).length).toBeGreaterThanOrEqual(2);
    expect(CITY.rain.filter(([far]) => far > CITY.next).length).toBeGreaterThanOrEqual(2);
    // with all of them in front of it, the far city is veiled and still plainly there: more than half of it gets through
    const through = CITY.rain.reduce((left, [, thick]) => left * (1 - 0.675 * thick), 1);
    expect(through).toBeLessThan(0.75);
    expect(through).toBeGreaterThan(0.5);
  });

  it('has no traffic of its own in the street: what flies past the first window flies on past this one', () => {
    const city = new City(seededRng(5));
    const flyers = (city as unknown as { flyers: unknown[] }).flyers;
    expect(CITY.craft).toBe(0);
    expect(flyers).toHaveLength(0);
    // (the highway, a long way off, still has its lights: cars both ways, and its own lamps along it)
    expect(CITY.cars).toBeGreaterThan(80);
    expect(CITY.lamps).toBeGreaterThan(20);
    expect(city.highway.isPoints).toBe(true);
    // One lane, the first window's: a craft that crosses that window crosses this one too, on the same way.
    const traffic = new Traffic(seededRng(3));
    const across = (p: THREE.Vector3) => {
      const k = (EXAMINER.z - WINDOW.z) / (EXAMINER.z - p.z);
      return (EXAMINER.x + (p.x - EXAMINER.x) * k - WINDOW.x) / WINDOW.half;
    };
    const cityAt = (CITY_WINDOW.x - WINDOW.x) / WINDOW.half;
    let sent = 0;
    for (let tries = 0; tries < 40 && sent < 6; tries++) {
      if (!traffic.sendSpeeder()) {
        for (let i = 0; i < 120; i++) traffic.update(1 / 30);
        continue;
      }
      sent++;
      const craft = (traffic as unknown as { craft: Array<{ path: THREE.Curve<THREE.Vector3> }> }).craft;
      const path = craft[craft.length - 1].path;
      let first = false,
        second = false;
      for (let i = 0; i <= 300; i++) {
        const u = across(path.getPoint(i / 300));
        if (Math.abs(u) < 1) first = true;
        if (Math.abs(u - cityAt) < 1) second = true;
      }
      expect(first).toBe(true);
      expect(second).toBe(true);
      for (let i = 0; i < 400; i++) traffic.update(1 / 30);
    }
    expect(sent).toBeGreaterThanOrEqual(3);
  });

  it('never holds a craft dead level: it rolls and noses and wanders a few degrees, gently', () => {
    const degrees = (r: number) => (r * 180) / Math.PI;
    for (const sway of [SWAYS.roll, SWAYS.pitch, SWAYS.yaw]) {
      expect(degrees(sway)).toBeGreaterThan(1.5);
      expect(degrees(sway)).toBeLessThan(6);
    }
    const traffic = new Traffic(seededRng(3));
    expect(traffic.sendSpeeder()).toBe(true);
    const craft = (
      traffic as unknown as { craft: Array<{ root: THREE.Object3D; path: THREE.Curve<THREE.Vector3>; t: number }> }
    ).craft;
    const it = craft[craft.length - 1];
    let most = 0,
      least = Infinity;
    for (let i = 0; i < 90; i++) {
      traffic.update(1 / 30);
      if (!craft.includes(it)) break;
      // how far its nose is off the way it is going
      const nose = new THREE.Vector3(1, 0, 0).applyQuaternion(it.root.quaternion);
      const off = degrees(nose.angleTo(it.path.getTangent(Math.min(1, Math.max(0, it.t)))));
      most = Math.max(most, off);
      least = Math.min(least, off);
    }
    // off it by a little, and not always by the same: but never by much
    expect(most).toBeGreaterThan(0.3);
    expect(most).toBeLessThan(5);
    expect(most - least).toBeGreaterThan(0.1);
  });

  it('sends one of the police along the highway every minute and a half or two, lamps going', () => {
    const city = new City(seededRng(9));
    const setsOut: number[] = [];
    let was = city.onTheRoad.police,
      out = 0;
    const light = city.strays.geometry.getAttribute('aLight') as THREE.BufferAttribute;
    let red = 0,
      blue = 0,
      both = 0;
    for (let i = 0; i < 60 * 600; i++) {
      city.update(1 / 60);
      const now = city.onTheRoad.police;
      if (now < was) setsOut.push(i / 60);
      was = now;
      if (now <= 1) {
        out++;
        const isRed = light.getX(0) > 1,
          isBlue = light.getZ(1) > 1;
        if (isRed) red++;
        if (isBlue) blue++;
        if (isRed && isBlue) both++;
        // (and a white lamp between them that is lit all the time it is out)
        expect(light.getW(2)).toBeGreaterThan(0);
      } else {
        for (const lamp of [0, 1, 2]) expect(light.getW(lamp)).toBe(0);
      }
    }
    // ten minutes: five or six of them, each a minute and a half to two minutes after the last
    expect(setsOut.length).toBeGreaterThanOrEqual(5);
    expect(setsOut.length).toBeLessThanOrEqual(7);
    for (let i = 1; i < setsOut.length; i++) {
      expect(setsOut[i] - setsOut[i - 1]).toBeGreaterThanOrEqual(CITY.police[0] - 0.1);
      expect(setsOut[i] - setsOut[i - 1]).toBeLessThanOrEqual(CITY.police[1] + 0.1);
    }
    expect(CITY.police).toEqual([90, 120]);
    // each is on the road some twenty seconds, its red lamp and its blue taking turns
    expect(out / 60 / setsOut.length).toBeGreaterThan(15);
    expect(out / 60 / setsOut.length).toBeLessThan(25);
    expect(red).toBeGreaterThan(0.35 * out);
    expect(blue).toBeGreaterThan(0.35 * out);
    expect(both).toBe(0);
  });

  it('has cars peel off the highway and go down into the city, not all at one place', () => {
    const city = new City(seededRng(4));
    const left = new Set<number>();
    let most = 0;
    for (let i = 0; i < 60 * 240; i++) {
      city.update(1 / 60);
      const leaving = city.onTheRoad.leaving;
      most = Math.max(most, leaving.length);
      for (const l of leaving) {
        left.add(l.at);
        // it begins on the road, and is below it and off to one side of it by the time it is lost
        if (l.since < 0.02) expect(city.leaverAt(l).at.distanceTo(city.roadAt(l.at, l.way))).toBeLessThan(0.5);
        const { at, seen } = city.leaverAt(l);
        expect(at.y).toBeLessThanOrEqual(city.roadAt(l.at + l.way * 0.013 * l.since, l.way).y + 2);
        expect(seen).toBeGreaterThanOrEqual(0);
        expect(seen).toBeLessThanOrEqual(1);
      }
    }
    // one every five to sixteen seconds: twenty or thirty in four minutes, a few at a time at most
    expect(left.size).toBeGreaterThan(14);
    expect(left.size).toBeLessThan(50);
    expect(most).toBeLessThanOrEqual(CITY.leaving);
    // from different places along it: the ramp is in the air, and is not always where it was
    const places = [...left];
    expect(Math.max(...places) - Math.min(...places)).toBeGreaterThan(0.1);
    for (const at of places) {
      expect(at).toBeGreaterThanOrEqual(0.4);
      expect(at).toBeLessThanOrEqual(0.6);
    }
    // and going down: at the end of its time one is a long way under the road
    const one = { since: 8, at: 0.5, way: 1, lasts: 8, swings: 0.8 };
    expect(city.roadAt(0.5, 1).y - city.leaverAt(one).at.y).toBeGreaterThan(60);
    expect(city.leaverAt(one).seen).toBe(0);
  });

  it('has a hoarding ten storeys tall on a tower in the gap, with a picture that comes round every twenty seconds', () => {
    const city = new City(seededRng(5));
    expect(HOARDING.storeys).toBe(10);
    expect(HOARDING.loop).toBe(20);
    const size = (city.hoarding.geometry as THREE.PlaneGeometry).parameters;
    expect(size.height).toBeCloseTo(10 * CITY.storey, 9);
    expect(size.width / size.height).toBeCloseTo(HOARDING.shape, 9);
    // taller than it is wide, as such things are
    expect(HOARDING.shape).toBeLessThan(0.6);
    // From the examiner's seat it is in the second window: all of its height between the window's sill and the top
    // of the picture, and its width between the tower opposite and the one beyond the gap.
    city.group.updateMatrixWorld(true);
    const eye = EXAMINER;
    for (const [dx, dy] of [
      [-1, -1],
      [1, 1],
      [0, 0],
    ]) {
      const corner = new THREE.Vector3((dx * size.width) / 2, (dy * size.height) / 2, 0).applyMatrix4(
        city.hoarding.matrixWorld,
      );
      const k = (eye.z - WALL.at) / (eye.z - corner.z);
      const x = eye.x + (corner.x - eye.x) * k,
        y = eye.y + (corner.y - eye.y) * k;
      expect(Math.abs(x - CITY_WINDOW.x)).toBeLessThan(CITY_WINDOW.halfWide);
      expect(y).toBeGreaterThan(CITY_WINDOW.y - CITY_WINDOW.halfTall);
      expect(y).toBeLessThan(CITY_WINDOW.y + CITY_WINDOW.halfTall);
    }
    // Its picture is a photograph, and what moves on it is the camera and the air: it closes in and backs off,
    // the head tips about the neck, the hair blows. (Where there is no photograph, a drawn face stands in.)
    const picture = (city.hoarding.material as THREE.ShaderMaterial).fragmentShader;
    expect(picture).toContain('float t = fract(uTime / uLoop);');
    expect(picture).toContain('vec3 photograph(vec2 uv, float t, float which)');
    expect(picture).toContain('vec2 picture(vec2 uv, float t)');
    // three of them, one for each time round in turn, with the lamps dark for a moment between
    expect(HOARDING.photos).toHaveLength(3);
    expect(picture).toContain('float which = mod(floor(uTime / uLoop), 3.0);');
    expect(picture).toContain('float changing = smoothstep(0.0, 0.025, t) * smoothstep(1.0, 0.975, t);');
    const credits = readFileSync('public/city/CREDITS.txt', 'utf8');
    for (const photo of HOARDING.photos) {
      expect(existsSync(`public/${photo.file}`)).toBe(true);
      // (whose it is, is written down beside it)
      expect(credits).toContain(photo.file.split('/').pop());
      // the face it is closed in on is in the upper half of the picture, and the neck is under the face
      expect(photo.face[1]).toBeGreaterThan(0.5);
      expect(photo.neck[1]).toBeLessThan(photo.face[1]);
    }
    expect(credits).toContain('https://commons.wikimedia.org/wiki/File:Amber_Tang_-_Cropped_version.jpg');
    expect(credits).toContain('CC BY-SA 4.0');
    expect(credits).toContain('https://www.pexels.com/photo/elegant-portrait-in-traditional-chinese-attire-41388579/');
    expect(credits).toContain('Paolo Motti');
    // with no page to fetch it for, it shows the drawn face, and says so
    const shown = (city.hoarding.material as THREE.ShaderMaterial).uniforms;
    expect(shown.uPhoto.value).toBe(0);
    // every moving part of it comes back to where it began when the loop does: whole turns only
    const turns = [...picture.matchAll(/(?:sin|cos)\(6\.2832 \* (?:([\d.]+) \* )?t/g)];
    expect(turns.length).toBeGreaterThan(8);
    for (const turn of turns) expect(Number.isInteger(Number(turn[1] ?? 1))).toBe(true);
    // a photograph is moved about and never redrawn: it is looked up once for each lamp, at a place that has been shifted
    expect(picture.match(/texture2D\(tPhoto2?, p\)/g)).toHaveLength(2);
  });

  it('has the far city behind everything: lights to a horizon level with the eye, stacks burning off gas, beams', () => {
    const city = new City(seededRng(5));
    let far: THREE.ShaderMaterial | undefined;
    city.group.traverse((o) => {
      const material = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (material?.uniforms?.uHorizon) far = material;
    });
    expect(far).toBeDefined();
    // the horizon is where the examiner's eye is level with: above the sill of the window, and low in it
    const horizon = far!.uniforms.uHorizon.value as number;
    const size = far!.uniforms.uSize.value as THREE.Vector2;
    expect(horizon).toBeGreaterThan(0.1);
    expect(horizon).toBeLessThan(0.4);
    expect(EXAMINER.y).toBeGreaterThan(CITY_WINDOW.y - CITY_WINDOW.halfTall);
    expect(EXAMINER.y).toBeLessThan(CITY_WINDOW.y);
    expect(size.y).toBeGreaterThan(300);
    expect(far!.fragmentShader).toContain('float beam =');
  });

  it('has a pyramid in the far city: sloping sides to a flat top, a spine up its face, beams from its top', () => {
    // wider than it is tall, and its top a good deal narrower than its foot
    expect(PYRAMID.foot * 2).toBeGreaterThan(2.5 * PYRAMID.tall);
    expect(PYRAMID.top).toBeLessThan(0.35 * PYRAMID.foot);
    expect(PYRAMID.top).toBeGreaterThan(0.15 * PYRAMID.foot);
    // it stands in what the examiner sees between the towers (which, across the far picture, is from about -19 to 54)
    expect(PYRAMID.x).toBeGreaterThan(0);
    expect(PYRAMID.x).toBeLessThan(40);
    // and is under two degrees tall from their seat (it was three, and too near): a great thing, a very long way off
    const degrees = (Math.atan(PYRAMID.tall / (CITY.far + 23)) * 180) / Math.PI;
    expect(degrees).toBeGreaterThan(1.2);
    expect(degrees).toBeLessThan(2.2);
    // a good part of it is lost in the haze, and its lights are the towers' own: cold white, one in four warm
    expect(FAR_HAZE).toBeGreaterThan(0.2);
    expect(FAR_HAZE).toBeLessThan(0.5);
    const city = new City(seededRng(5));
    let shader = '';
    city.group.traverse((o) => {
      const material = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (material?.uniforms?.uHorizon) shader = material.fragmentShader;
    });
    // its sides slope: it is as wide at each height as lies between its foot's width and its top's
    expect(shader).toContain('float half_ = mix(PYRAMID.z, PYRAMID.w, up);');
    expect(shader).toContain('float spine = step(abs(face.x), 0.075);');
    expect(shader).toContain('for (int b = 0; b < 2; b++) {');
    expect(shader).toContain('mix(vec3(0.75, 0.89, 1.0), vec3(1.0, 0.69, 0.38), step(0.74, hash(lampAt + 5.0)))');
    expect(shader).toContain('body = mix(body, uGlow * 0.85, 0.42);');
    // the far city's own towers stand in front of it, in two ranks, and fill the horizon
    expect(shader.indexOf('for (int rank = 0; rank < 2; rank++)')).toBeGreaterThan(shader.indexOf('The pyramids:'));
    // (it is not stepped: nothing of it is cut in terraces)
    expect(shader).not.toContain('float step_ =');
  });

  it('burns off gas from ten stacks far behind the pyramid, each at its own distance and flaring its own way', () => {
    expect(FLARES).toHaveLength(13);
    // across the far picture, what the examiner sees between the towers is from about -19 to 54
    const inView = FLARES.filter(([x]) => x > -19 && x < 54);
    expect(inView.length).toBeGreaterThanOrEqual(3);
    // each at its own distance (1 the nearest), its own height, and its own place
    expect(new Set(FLARES.map(([, , near]) => near)).size).toBe(FLARES.length);
    expect(new Set(FLARES.map(([, tall]) => tall)).size).toBe(FLARES.length);
    expect(Math.min(...FLARES.map(([, , near]) => near))).toBeLessThan(0.5);
    expect(Math.max(...FLARES.map(([, , near]) => near))).toBe(1);
    // what the nearer pyramid's outline stands to, so far across from its middle: its flat top, its sides, its wings
    const outline = (off: number) =>
      Math.max(
        off < PYRAMID.top
          ? PYRAMID.tall
          : (PYRAMID.tall * Math.max(PYRAMID.foot - off, 0)) / (PYRAMID.foot - PYRAMID.top),
        off < 0.86 * PYRAMID.foot ? 0.52 * PYRAMID.tall : 0,
      );
    // They are a row along one line of ground, a long way behind the pyramid: from one side of the view to
    // the other, about evenly, and none as tall as the pyramid. So it hides those that are behind it
    // (which is as it should be), and the rest are seen to either side of it.
    const across = FLARES.map(([x]) => x).sort((a, b) => a - b);
    expect(Math.min(...across)).toBeLessThan(PYRAMID.x - PYRAMID.foot);
    expect(Math.max(...across)).toBeGreaterThan(PYRAMID.x + PYRAMID.foot);
    for (let i = 1; i < across.length; i++) {
      expect(across[i] - across[i - 1]).toBeGreaterThan(4);
      expect(across[i] - across[i - 1]).toBeLessThan(12);
    }
    let hidden = 0,
      clear = 0;
    for (const [x, tall] of FLARES) {
      expect(tall).toBeLessThan(0.75 * PYRAMID.tall);
      expect(tall).toBeGreaterThan(6);
      if (tall < outline(Math.abs(x - PYRAMID.x))) hidden++;
      else if (x > -19 && x < 54) clear++;
    }
    expect(hidden).toBeGreaterThanOrEqual(2);
    expect(clear).toBeGreaterThanOrEqual(3);
    // small: on the nearest a flame is under a unit across
    expect(FLARE.big[1]).toBeLessThan(1);
    // each flares every ten to twenty seconds, for two to four and a half, and is dark (or all but) between
    expect(FLARE.every).toEqual([10, 20]);
    expect(FLARE.lasts[0]).toBeGreaterThanOrEqual(2);
    expect(FLARE.lasts[1]).toBeLessThan(0.5 * FLARE.every[0]);
    const city = new City(seededRng(5));
    let shader = '';
    city.group.traverse((o) => {
      const material = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (material?.uniforms?.uHorizon) shader = material.fragmentShader;
    });
    // they are drawn first of all that stands on the horizon: the pyramids and the towers are in front of them
    expect(shader.indexOf('for (int i = 0; i < FLARES; i++)')).toBeGreaterThan(0);
    // (nothing lifts one of them above the rest: they stand on the one line)
    expect(shader).not.toContain('a low dark rise under each');
    expect(shader.indexOf('for (int i = 0; i < FLARES; i++)')).toBeLessThan(shader.indexOf('The pyramids:'));
    expect(shader).toContain('float every = mix(FLARE_EVERY.x, FLARE_EVERY.y, hash1(mine + 5.0));');
    // three ways of burning: once, twice quickly, or a small flame always that is fed now and then
    expect(shader).toContain('if (kind > 0.66) burning *=');
    expect(shader).toContain('if (kind < 0.33) burning = max(burning,');
    // the flame stays on its stack: nothing of it is thrown up to float off
    expect(shader).not.toContain('thrown');
    // and the further the stack, the smaller its flame and the more haze it is seen through
    expect(shader).toContain('float big = near * (FLARE_BIG.x');
    expect(shader).toContain('float seenThrough = 0.35 + 0.65 * near;');
  });

  it('sends a blimp across the far sky every five minutes: round, small and far off, by a way of its own each time', () => {
    const city = new City(seededRng(5));
    // it is not out to begin with, and does not come at once
    expect(city.blimpNow.out).toBe(false);
    expect(BLIMP.first).toBeGreaterThan(30);
    expect(BLIMP.every).toBe(300);
    // A round, squat thing, not a cigar: about one and a half times as long as it is tall.
    expect(BLIMP.long / (2 * BLIMP.round)).toBeGreaterThan(1.4);
    expect(BLIMP.long / (2 * BLIMP.round)).toBeLessThan(1.8);
    // Over the towers in the gap (the last of which stands at 494, and runs back past the far city's picture),
    // in front of that picture however its way bows, and above every roof and mast and the pyramid.
    expect(BLIMP.far + BLIMP.bows[0]).toBeGreaterThan(494 + 6);
    expect(BLIMP.far + BLIMP.bows[1] + BLIMP.round).toBeLessThan(CITY.far);
    expect(BLIMP.high[0] - 1.4 * BLIMP.round).toBeGreaterThan(31 + 4);
    expect(BLIMP.high[0] - 1.4 * BLIMP.round).toBeGreaterThan(FAR_RISE + PYRAMID.tall);
    // And no higher than that needs: it goes by just over the roofs, about the pyramid's head, and above the
    // highway's lights (which are nearer, and so stand lower against it). It was let climb to 68.
    expect(BLIMP.high[1]).toBeLessThanOrEqual(50);
    expect(BLIMP.high[1] - BLIMP.high[0]).toBeGreaterThan(3);
    expect(BLIMP.high[0] - BLIMP.round).toBeGreaterThan(ROAD_HIGH[1]);
    const sampled = new City(seededRng(9));
    for (let n = 0; n < 60; n++) {
      sampled.sendBlimp(0);
      const path = sampled.blimpNow.path;
      for (let k = 0; k <= 40; k++) {
        const high = path.getPoint(k / 40).y;
        expect(high).toBeGreaterThanOrEqual(BLIMP.high[0] - 1e-6);
        expect(high).toBeLessThanOrEqual(BLIMP.high[1] + 1e-6);
      }
    }
    // far too small to read anything on: little over two degrees long, from the examiner's seat (it was four and a half)
    expect((Math.atan(BLIMP.long / (BLIMP.far + 24)) * 180) / Math.PI).toBeLessThan(2.5);
    // a minute over the part of its way that is seen between the near towers
    expect(BLIMP.seen / BLIMP.speed).toBeCloseTo(BLIMP.passes, 6);
    expect(BLIMP.passes).toBe(60);
    expect(BLIMP.from).toBeGreaterThan(57);
    expect(BLIMP.to).toBeLessThan(-51);
    // It goes from the left to the right (left is the greater, across), nose first, within its heights
    // and its distances all the way, and within the window as the examiner sees it; then it is gone.
    for (let t = 0; t < BLIMP.first + 1; t += 0.5) city.update(0.5);
    expect(city.blimpNow.out).toBe(true);
    const began = city.blimpNow.across;
    expect(began).toBeGreaterThan(BLIMP.from - 4);
    let seconds = 0;
    const heights: number[] = [];
    while (city.blimpNow.out && seconds < 400) {
      const was = city.blimpNow.across;
      city.update(0.5);
      seconds += 0.5;
      if (!city.blimpNow.out) break;
      const now = city.blimpNow;
      expect(now.across).toBeLessThan(was);
      expect(now.high).toBeGreaterThan(BLIMP.high[0] - 0.5);
      expect(now.high).toBeLessThan(BLIMP.high[1] + 0.5);
      expect(now.far).toBeGreaterThan(BLIMP.far + BLIMP.bows[0] - 1e-6);
      expect(now.far).toBeLessThan(BLIMP.far + BLIMP.bows[1] + 1e-6);
      heights.push(now.high);
      // (its nose, which is its -z, is the way it is going: to the right, which is the lesser, across)
      expect(new THREE.Vector3(0, 0, -1).applyQuaternion(now.root.quaternion).z).toBeLessThan(-0.9);
      const world = now.root.getWorldPosition(new THREE.Vector3());
      const k = (EXAMINER.z - WALL.at) / (EXAMINER.z - world.z);
      const up = (EXAMINER.y + (world.y - EXAMINER.y) * k - CITY_WINDOW.y) / CITY_WINDOW.halfTall;
      expect(Math.abs(up)).toBeLessThan(0.9);
    }
    expect(city.blimpNow.out).toBe(false);
    // (the whole of its way, of which the part that is seen takes a minute)
    expect(seconds).toBeGreaterThan(80);
    expect(seconds).toBeLessThan(125);
    // it climbs or sinks on the way: not much, but it does not hold one height
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.8);
    expect(city.blimpNow.next).toBeGreaterThan(BLIMP.first + BLIMP.every - 1);
    // Its way is a curve, and no two are alike: the next time, it is at another height half way, and bows otherwise.
    const mid = () => city.blimpNow.path.getPointAt(0.5).clone();
    const ways: THREE.Vector3[] = [];
    for (let n = 0; n < 4; n++) {
      city.sendBlimp(0.5);
      expect(city.blimpNow.out).toBe(true);
      expect(Math.abs(city.blimpNow.across - (BLIMP.from + BLIMP.to) / 2)).toBeLessThan(12);
      ways.push(mid());
      // (not a straight line: half way, it is off the line that joins its two ends)
      const path = city.blimpNow.path;
      const straight = path.v0.clone().lerp(path.v3, 0.5);
      expect(straight.distanceTo(ways[n])).toBeGreaterThan(0.3);
    }
    for (let n = 1; n < ways.length; n++) {
      expect(Math.abs(ways[n].y - ways[n - 1].y) + Math.abs(ways[n].x - ways[n - 1].x)).toBeGreaterThan(0.5);
    }
    expect(new Set(ways.map((w) => w.y.toFixed(2))).size).toBe(ways.length);
  });

  it('stacks separate screens up the next tower, each its own, and leaves its balconies and ledges without windows', () => {
    // (in its parts, each tower and each lamp a thing of its own to be looked at: in the room they are drawn as a few, fuse.test.ts)
    const city = new City(seededRng(5), false);
    let shader = '';
    let plain = 0,
      signs = 0;
    city.group.traverse((o) => {
      const material = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (!material?.uniforms?.uFrame) return;
      shader = material.fragmentShader;
      if (material.uniforms.uPlain.value === 1) {
        plain++;
        // (nothing that is plain is lit, or has a sign on it)
        expect(material.uniforms.uLit.value).toBe(0);
        expect((material.uniforms.uSign.value as THREE.Vector4).z).toBe(0);
      }
      if ((material.uniforms.uSign.value as THREE.Vector4).z > 0) signs++;
    });
    // the ledges, fins and duct of the tower opposite, and the balconies and cornice of the next one
    expect(plain).toBeGreaterThan(30);
    expect(signs).toBe(1);
    // a plain thing is drawn as a slab with a rail, and nothing of the windows is reached
    expect(shader.indexOf('if (uPlain > 0.5) {')).toBeGreaterThan(0);
    expect(shader.indexOf('if (uPlain > 0.5) {')).toBeLessThan(
      shader.indexOf('vec2 cell = floor(bay), in_ = fract(bay);'),
    );
    // The sign is a stack of screens: several storeys of them, with frames between, some two storeys tall and
    // some two to a storey; each has its own colours from all round the wheel, its own kind of picture and
    // its own time; and some are out of order. (It was one column of teal blocks crawling down.)
    expect(Number(/const float SCREEN_ROWS = ([\d.]+);/.exec(shader)![1])).toBeGreaterThanOrEqual(6);
    expect(shader).toContain('float glass = smoothstep(0.28, 0.5, min(fromEdge.x, fromEdge.y));');
    expect(shader).toContain('float tall = step(0.62, hash1(pairOf * 1.3 + uSeed));');
    expect(shader).toContain('float halved = (1.0 - tall) * step(0.6, hash1(up * 3.7 + 1.0 + uSeed));');
    expect(shader).toContain('cos(6.2832 * (hash1(mine + shot * 1.3) + vec3(0.0, 0.33, 0.67)))');
    expect(shader).toContain('if (faulty > 0.83)');
    expect(shader).not.toContain('float crawl =');
    // about as bright as it was, and no brighter than a lit window's lamp at its brightest
    const bright = Number(/const float SCREENS_BRIGHT = ([\d.]+);/.exec(shader)![1]);
    expect(bright).toBeGreaterThan(0.8);
    expect(bright).toBeLessThan(1.8);
  });

  it('hangs the blimp with lamps and aerials, and gives it six searchlights that each go round a cone of their own', () => {
    // (in its parts, each tower and each lamp a thing of its own to be looked at: in the room they are drawn as a few, fuse.test.ts)
    const city = new City(seededRng(5), false);
    city.sendBlimp(0.4);
    // six of them, each a cone of lit air (not a flat sheet), three turned down and three up
    expect(BLIMP.searchlights).toBe(6);
    let cones = 0,
      lamps = 0,
      masts = 0;
    city.blimpNow.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const material = mesh.material as THREE.Material;
      if (material.blending === THREE.AdditiveBlending) {
        expect(mesh.geometry.type).toBe('ConeGeometry');
        expect(material.depthWrite).toBe(false);
        expect(mesh.renderOrder).toBeLessThan(0);
        cones++;
      } else if (mesh.geometry.type === 'SphereGeometry' && mesh.scale.x === 1) lamps++;
      else if (mesh.geometry.type === 'BoxGeometry' && (mesh.geometry as THREE.BoxGeometry).parameters.width < 0.2)
        masts++;
    });
    expect(cones).toBe(6);
    // its lamps: one at the tip of each aerial, the bulbs round its screen, the red row, and the flood
    expect(lamps).toBe(BLIMP.lamps);
    expect(BLIMP.lamps).toBe(BLIMP.masts + BLIMP.bulbs + BLIMP.reds + 1);
    expect(masts).toBe(BLIMP.masts);
    expect(BLIMP.masts).toBeGreaterThanOrEqual(8);
    // Where each points, at three moments. Three are turned down and three up; no two point alike; and
    // each moves in more than one plane (toward the window and away, as well as from side to side).
    const at = (seconds: number) => {
      for (let t = 0; t < seconds; t += 0.25) city.update(0.25);
      return city.blimpNow.beams.map((b) => b.clone());
    };
    const first = at(0.25),
      second = at(4),
      third = at(4);
    expect(first.filter((b) => b.y < -0.5)).toHaveLength(3);
    expect(first.filter((b) => b.y > 0.5)).toHaveLength(3);
    for (let i = 0; i < 6; i++) {
      for (let j = i + 1; j < 6; j++) expect(first[i].distanceTo(first[j])).toBeGreaterThan(0.05);
      // (it has moved, across the picture and into it both)
      const moved = [second[i].clone().sub(first[i]), third[i].clone().sub(second[i])];
      expect(Math.max(...moved.map((m) => Math.abs(m.x)))).toBeGreaterThan(0.03);
      expect(Math.max(...moved.map((m) => Math.abs(m.z)))).toBeGreaterThan(0.03);
      // (and it is never far off straight down, or up: a cone, not a wheel)
      for (const b of [first[i], second[i], third[i]]) expect(Math.abs(b.y)).toBeGreaterThan(0.7);
    }
    // (they do not go round together: what one did in those seconds is not what the next did)
    const turned = first.map((b, i) => second[i].clone().sub(b));
    for (let i = 1; i < 6; i++) expect(turned[i].distanceTo(turned[i - 1])).toBeGreaterThan(0.02);
  });

  it('hangs its highway where it is seen between the slats, and hides what goes behind a tower', () => {
    const city = new City(seededRng(5));
    // The highway, as the examiner sees it in the second window: in the middle part of the window's height
    // at both ends (it was down at the sill), and climbing, so that it crosses several slats.
    const seenUp = (u: number) => {
      const at = city.roadAt(u);
      const k = (EXAMINER.z - WALL.at) / (EXAMINER.z - at.z);
      return (EXAMINER.y + (at.y - EXAMINER.y) * k - CITY_WINDOW.y) / CITY_WINDOW.halfTall;
    };
    for (const u of [0.3, 0.5, 0.7]) {
      expect(seenUp(u)).toBeGreaterThan(-0.7);
      expect(seenUp(u)).toBeLessThan(0.3);
    }
    expect(ROAD_HIGH[1]).toBeGreaterThan(ROAD_HIGH[0] + 8);
    // A place out in the street is not hidden; the same place seen through the tower opposite is.
    const inCity = (far: number, high: number, across: number) =>
      new THREE.Vector3(-far, high, across).applyMatrix4(city.group.matrixWorld);
    const eye = new THREE.Vector3(EXAMINER.x, EXAMINER.y, EXAMINER.z);
    const [gapFrom, gapTo] = CITY.gap;
    expect(city.hides(eye, inCity(260, 10, (gapFrom + gapTo) / 2))).toBe(false);
    expect(city.hides(eye, inCity(CITY.opposite + 120, 10, gapFrom - 40))).toBe(true);
    // (and nothing nearer than the towers is hidden by them)
    expect(city.hides(eye, inCity(60, 5, gapFrom - 40))).toBe(false);
  });

  it('lays the far city out in blocks, row behind row, each its own height, some with a bright lamp on the roof', () => {
    expect(BLOCKS.rows).toBeGreaterThanOrEqual(10);
    expect(BLOCKS.nearer).toBeLessThan(0.85);
    expect(BLOCKS.nearer).toBeGreaterThan(0.6);
    // the nearest row stands at the foot of the picture and the furthest hard under the horizon
    expect(BLOCKS.foot * BLOCKS.nearer ** (BLOCKS.rows - 1)).toBeLessThan(4);
    // several rows are in what the examiner sees, which is down to two and a half degrees under the horizon (26 or so, at this distance)
    const rows = Array.from({ length: BLOCKS.rows }, (_, k) => BLOCKS.foot * BLOCKS.nearer ** k);
    expect(rows.filter((foot) => foot < 26).length).toBeGreaterThanOrEqual(6);
    const city = new City(seededRng(5));
    let shader = '';
    city.group.traverse((o) => {
      const material = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (material?.uniforms?.uHorizon) shader = material.fragmentShader;
    });
    expect(shader).toContain('for (int k = BLOCK_ROWS - 1; k >= 0; k--) {');
    expect(shader).toContain('float tall = (5.0 + 34.0 * pow(hash1(mine + 2.0), 2.2)) * size;');
    expect(shader).toContain('if (hash1(mine + 8.0) > 0.78) {');
  });

  it('dresses the windows of its towers: curtains, blinds, shades, a screen, and now and then somebody', () => {
    // (in its parts, each tower and each lamp a thing of its own to be looked at: in the room they are drawn as a few, fuse.test.ts)
    const city = new City(seededRng(5), false);
    let tower = '';
    city.group.traverse((o) => {
      const material = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (material?.uniforms?.uFrame) tower = material.fragmentShader;
    });
    for (const dressing of ['float curtain =', 'float blind =', 'float shade =', 'float screen =', 'float somebody ='])
      expect(tower).toContain(dressing);
    // a third curtained, a fifth with blinds, a sixth with a shade: and three in ten bare
    expect(tower).toContain('step(dressed, 0.34)');
    expect(tower).toContain('step(0.34, dressed) * step(dressed, 0.54)');
    expect(tower).toContain('step(0.54, dressed) * step(dressed, 0.7)');
  });

  it("has a neon advert on the side of the tower beyond the gap: a made-up tea house's, with a rabbit", () => {
    // four characters, and the same in Roman letters
    expect([...NEON.name]).toHaveLength(4);
    expect(NEON.latin).toMatch(/^[A-Z ]+$/);
    // the one along the wall is five storeys tall (it was nine, and was too big), and longer than it is tall
    expect(NEON.wall[1]).toBeGreaterThanOrEqual(4 * CITY.storey);
    expect(NEON.wall[1]).toBeLessThanOrEqual(6 * CITY.storey);
    expect(NEON.wall[0]).toBeGreaterThan(2 * NEON.wall[1]);
    expect(NEON.blade[1]).toBeLessThan(5 * CITY.storey);
    // the blade is stood on end
    expect(NEON.blade[1]).toBeGreaterThan(2.5 * NEON.blade[0]);
    // it is neon that moves: two pictures, each lit for under a second
    expect(NEON.beat).toBeGreaterThan(0.4);
    expect(NEON.beat).toBeLessThan(1.5);
    // (with no page to draw its lettering there is no sign, and the city is built without it)
    const city = new City(seededRng(5));
    expect(() => city.update(1)).not.toThrow();
  });
});
