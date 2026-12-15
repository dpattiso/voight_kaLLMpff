import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { seededRng } from '../sim/rng';
import { existsSync, readFileSync } from 'node:fs';
import { BLOCKS, CITY, City, FAR_HAZE, FLARE, FLARES, HOARDING, NEON, PYRAMID, hazeAt } from './City';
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
    const city = new City(seededRng(5));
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
    expect(FLARES).toHaveLength(10);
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
    const across = FLARES.map(([x]) => x);
    expect(Math.min(...across)).toBeLessThan(PYRAMID.x - PYRAMID.foot);
    expect(Math.max(...across)).toBeGreaterThan(PYRAMID.x + PYRAMID.foot);
    for (let i = 1; i < across.length; i++) {
      expect(across[i] - across[i - 1]).toBeGreaterThan(7);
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
    const city = new City(seededRng(5));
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
