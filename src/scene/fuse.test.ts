import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildDesk } from './Desk';
import { Lamps, fuseColours, fuseWithin } from './fuse';
import { BLIMP, City, fusedTowerFragment } from './City';
import { seededRng } from '../sim/rng';

/** Every corner of every triangle of everything within a thing, as the room has it, sorted: its shape, whatever it is made of. */
function corners(root: THREE.Object3D): string[] {
  root.updateMatrixWorld(true);
  const out: string[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
    const at = g.getAttribute('position');
    const p = new THREE.Vector3();
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld);
      out.push(`${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)}`);
    }
  });
  return out.sort();
}

/**
 * How many corners of one thing have no corner of another in the same place (to within so much), each
 * corner of the other answering for one only: none, if the two are the same shape.
 */
function astray(a: THREE.Object3D, b: THREE.Object3D, within: number): number {
  const points = (root: THREE.Object3D) => {
    root.updateMatrixWorld(true);
    const out: THREE.Vector3[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
      const at = g.getAttribute('position');
      for (let i = 0; i < at.count; i++)
        out.push(new THREE.Vector3().fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld));
    });
    return out;
  };
  const cell = 10 * within;
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const theirs = new Map<string, THREE.Vector3[]>();
  const all = points(b);
  for (const p of all) {
    const k = key(Math.floor(p.x / cell), Math.floor(p.y / cell), Math.floor(p.z / cell));
    const list = theirs.get(k);
    if (list) list.push(p);
    else theirs.set(k, [p]);
  }
  const mine = points(a);
  let lost = Math.abs(mine.length - all.length);
  for (const p of mine) {
    const [cx, cy, cz] = [Math.floor(p.x / cell), Math.floor(p.y / cell), Math.floor(p.z / cell)];
    let found = false;
    for (let dx = -1; dx <= 1 && !found; dx++)
      for (let dy = -1; dy <= 1 && !found; dy++)
        for (let dz = -1; dz <= 1 && !found; dz++) {
          const list = theirs.get(key(cx + dx, cy + dy, cz + dz));
          const i = list ? list.findIndex((q) => q.distanceTo(p) <= within) : -1;
          if (list && i >= 0) {
            list.splice(i, 1);
            found = true;
          }
        }
    if (!found) lost++;
  }
  return lost;
}

const meshesIn = (root: THREE.Object3D) => {
  let n = 0;
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) n++;
  });
  return n;
};

describe('pieces made into one', () => {
  it('fuses pieces of one material into one mesh, the same shape in the same place', () => {
    const group = new THREE.Group();
    group.position.set(1, 2, 3);
    group.rotation.y = 0.4;
    const paint = new THREE.MeshStandardMaterial();
    for (let i = 0; i < 6; i++) {
      // (a box lists its corners once, and a shape cut from a sheet does not: both kinds, mixed)
      const shape = i % 2 ? new THREE.BoxGeometry(1, 0.2, 0.3) : new THREE.BoxGeometry(0.5, 0.5, 0.5).toNonIndexed();
      const slat = new THREE.Mesh(shape, paint);
      slat.position.set(0.3 * i, i, -i);
      slat.rotation.set(0.1 * i, 0.2, 0);
      slat.scale.set(1, 1 + 0.1 * i, 1);
      slat.castShadow = true;
      group.add(slat);
    }
    const before = corners(group);
    expect(fuseWithin(group)).toBe(5);
    expect(meshesIn(group)).toBe(1);
    expect(corners(group)).toEqual(before);
    const one = group.children[0] as THREE.Mesh;
    expect(one.material).toBe(paint);
    expect(one.castShadow).toBe(true);
    expect(one.receiveShadow).toBe(false);
  });

  it('keeps apart what differs in material, in shadows, or in when it is drawn', () => {
    const group = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial();
    // (one that looks the same is not the same: a lamp is lit by changing its own material)
    const alsoPaint = paint.clone();
    const box = () => new THREE.BoxGeometry(1, 1, 1);
    const a = new THREE.Mesh(box(), paint);
    const b = new THREE.Mesh(box(), alsoPaint);
    const c = new THREE.Mesh(box(), paint);
    c.castShadow = true;
    const d = new THREE.Mesh(box(), paint);
    d.renderOrder = 2;
    const e = new THREE.Mesh(box(), paint);
    e.layers.enable(3);
    group.add(a, b, c, d, e);
    expect(fuseWithin(group)).toBe(0);
    expect(group.children).toEqual([a, b, c, d, e]);
  });

  it('leaves alone what is seen through, what is hidden, what is told of its own drawing, and what it is asked to', () => {
    const group = new THREE.Group();
    const glass = new THREE.MeshBasicMaterial({ transparent: true });
    const paint = new THREE.MeshStandardMaterial();
    const box = () => new THREE.BoxGeometry(1, 1, 1);
    const panes = [new THREE.Mesh(box(), glass), new THREE.Mesh(box(), glass)];
    const hidden = new THREE.Mesh(box(), paint);
    hidden.visible = false;
    const told = new THREE.Mesh(box(), paint);
    told.onBeforeRender = () => {};
    const needle = new THREE.Mesh(box(), paint);
    needle.name = 'needle';
    const fixed = [new THREE.Mesh(box(), paint), new THREE.Mesh(box(), paint)];
    group.add(...panes, hidden, told, needle, ...fixed);
    expect(fuseWithin(group, { leave: (m) => m.name === 'needle' })).toBe(1);
    for (const kept of [...panes, hidden, told, needle]) expect(kept.parent).toBe(group);
    for (const gone of fixed) expect(gone.parent).toBeNull();
  });

  it('fuses within each group and never across them, so that a group can still be moved by itself', () => {
    const root = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial();
    const arm = new THREE.Group();
    arm.position.x = 4;
    const head = new THREE.Group();
    head.rotation.z = 1;
    arm.add(head);
    root.add(arm);
    const box = () => new THREE.BoxGeometry(1, 1, 1);
    for (const [into, n] of [
      [root, 2],
      [arm, 3],
      [head, 4],
    ] as const)
      for (let i = 0; i < n; i++) {
        const part = new THREE.Mesh(box(), paint);
        part.position.set(i, 2 * i, 0);
        into.add(part);
      }
    const before = corners(root);
    // (not deep: only what hangs directly from it)
    expect(fuseWithin(root)).toBe(1);
    expect(fuseWithin(root, { deep: true })).toBe(2 + 3);
    expect(meshesIn(root)).toBe(3);
    expect(corners(root)).toEqual(before);
    // (and the head is still the head's: turned, what was fused into it turns with it)
    expect(meshesIn(head)).toBe(1);
  });

  it('keeps a piece that was turned inside out facing the way it faced', () => {
    const group = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial();
    const facing = (mesh: THREE.Mesh, triangle: number) => {
      const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
      const at = g.getAttribute('position');
      const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(at, triangle * 3 + k));
      return b.sub(a).cross(c.sub(a)).normalize();
    };
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), paint);
    const mirrored = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), paint);
    mirrored.scale.x = -1;
    mirrored.position.x = 3;
    group.add(sheet, mirrored);
    fuseWithin(group);
    const one = group.children[0] as THREE.Mesh;
    // (a sheet faces +z, and one mirrored left to right still does: all four triangles)
    for (let t = 0; t < 4; t++) expect(facing(one, t).z).toBeCloseTo(1, 5);
  });
});

describe('the desk, fused', () => {
  it('is the same things in the same places as the desk left in its parts, in far fewer pieces', () => {
    const apart = buildDesk(false),
      fused = buildDesk();
    expect(corners(fused)).toEqual(corners(apart));
    expect(meshesIn(fused)).toBeLessThan(meshesIn(apart) - 10);
    // (and what is found by name is still there to be found)
    for (const name of ['pen', 'pen-shadow']) expect(fused.getObjectByName(name)).toBeDefined();
  });
});

describe('things of plain flat colour, painted as one', () => {
  it("fuses them whatever their colours, and writes each one's colour at its own corners", () => {
    const group = new THREE.Group();
    const colours = [new THREE.Color(0.1, 0.2, 0.3), new THREE.Color(7, 0.5, 0.25), new THREE.Color(0.02, 0.02, 0.02)];
    for (const [i, colour] of colours.entries()) {
      const pole = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 3 + i, 0.5),
        new THREE.MeshBasicMaterial({ color: colour }),
      );
      pole.position.set(10 * i, 1, -4);
      group.add(pole);
    }
    const before = corners(group);
    expect(fuseColours(group)).toBe(2);
    expect(corners(group)).toEqual(before);
    const one = group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    expect(one.material.vertexColors).toBe(true);
    expect(one.material.color.getHex()).toBe(0xffffff);
    const at = one.geometry.getAttribute('position'),
      painted = one.geometry.getAttribute('color');
    for (let v = 0; v < at.count; v++) {
      // (which pole a corner is of is told by where it is: they stand ten apart)
      const colour = colours[Math.round(at.getX(v) / 10)];
      expect(painted.getX(v)).toBeCloseTo(colour.r, 6);
      expect(painted.getY(v)).toBeCloseTo(colour.g, 6);
      expect(painted.getZ(v)).toBeCloseTo(colour.b, 6);
    }
  });

  it('leaves what has a picture on it, what is lit, and what is seen through', () => {
    const group = new THREE.Group();
    const box = () => new THREE.BoxGeometry(1, 1, 1);
    const kept = [
      new THREE.Mesh(box(), new THREE.MeshBasicMaterial({ map: new THREE.Texture() })),
      new THREE.Mesh(box(), new THREE.MeshStandardMaterial()),
      new THREE.Mesh(box(), new THREE.MeshBasicMaterial({ transparent: true })),
      new THREE.Mesh(box(), new THREE.MeshBasicMaterial({ opacity: 0.5 })),
      // (and what is drawn on both its sides is not painted with what is drawn on one)
      new THREE.Mesh(box(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })),
    ];
    const plain = [
      new THREE.Mesh(box(), new THREE.MeshBasicMaterial()),
      new THREE.Mesh(box(), new THREE.MeshBasicMaterial()),
    ];
    group.add(...kept, ...plain);
    expect(fuseColours(group)).toBe(1);
    for (const mesh of kept) expect(mesh.parent).toBe(group);
  });
});

describe('lamps that go on and off, drawn as one', () => {
  it('is every lamp where it was and of its own colour, and lights and puts out each as it is marked', () => {
    const group = new THREE.Group();
    const lamps = [0, 1, 2, 3].map((i) => {
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.5, 8, 6),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(i + 1, 0.5, 0.25) }),
      );
      lamp.position.set(20 * i, 5, 0);
      group.add(lamp);
      return lamp;
    });
    lamps[2].visible = false;
    const before = corners(group);
    const set = new Lamps(lamps);
    expect(group.children).toEqual([set.mesh]);
    expect(corners(group)).toEqual(before);
    // every corner says which lamp it is of, and is that lamp's colour
    const at = set.mesh.geometry.getAttribute('position'),
      which = set.mesh.geometry.getAttribute('aLamp'),
      painted = set.mesh.geometry.getAttribute('color');
    for (let v = 0; v < at.count; v++) {
      const i = Math.round(at.getX(v) / 20) + 0;
      expect(which.getX(v)).toBe(i);
      expect(painted.getX(v)).toBe(i + 1);
    }
    // as they were marked when it was made
    expect(lamps.map((_, i) => set.isLit(i))).toEqual([true, true, false, true]);
    // and as they are marked afterwards, where they always were marked
    lamps[0].visible = false;
    lamps[2].visible = true;
    expect(set.isLit(0)).toBe(true);
    set.sync();
    expect(lamps.map((_, i) => set.isLit(i))).toEqual([false, true, true, true]);
    // (the shader is told how many there are, and each kind of set has a shader of its own)
    expect(set.mesh.material.customProgramCacheKey()).toBe('lamps4');
  });
});

describe('the city, fused', () => {
  const apart = new City(seededRng(5), false),
    fused = new City(seededRng(5));

  it('is the same city, every corner of it where it was, in a few things to draw', () => {
    // (the city is a thousand units across, and a corner is kept to seven figures: to a hundredth of a unit)
    expect(astray(fused.group, apart.group, 0.01)).toBe(0);
    expect(meshesIn(apart.group)).toBeGreaterThan(200);
    expect(meshesIn(fused.group)).toBeLessThan(40);
  });

  it("writes each tower's own look at that tower's corners, as it was told to the shader", () => {
    const towers: THREE.ShaderMaterial[] = [];
    apart.group.traverse((o) => {
      const material = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (material?.uniforms?.uFrame) towers.push(material);
    });
    const one = fused.group.getObjectByName('towers') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    const g = one.geometry;
    const each = g.getAttribute('position').count / towers.length;
    // (a box has twenty-four corners: four to a face)
    expect(each).toBe(24);
    const read = (name: string, v: number) => {
      const a = g.getAttribute(name);
      return Array.from({ length: a.itemSize }, (_, k) => a.getComponent(v, k));
    };
    const near = (got: number[], want: number[]) => got.forEach((x, k) => expect(x).toBeCloseTo(want[k], 3));
    towers.forEach((material, t) => {
      const u = material.uniforms;
      for (const v of [t * each, t * each + each - 1]) {
        near(read('aLookA', v), [u.uSeed.value, u.uLit.value, u.uBands.value, u.uPlain.value]);
        near(read('aLookB', v), [
          ...(u.uCell.value as THREE.Vector2).toArray(),
          ...(u.uFrame.value as THREE.Vector2).toArray(),
        ]);
        near(read('aLookSign', v), (u.uSign.value as THREE.Vector4).toArray());
        near(read('aLookBody', v), [...(u.uBody.value as THREE.Color).toArray(), u.uHaze.value]);
        near(read('aLookWarm', v), (u.uWarm.value as THREE.Color).toArray());
        near(read('aLookCool', v), (u.uCool.value as THREE.Color).toArray());
        near(read('aLookNeon', v), (u.uNeon.value as THREE.Color).toArray());
        near(read('aLookSignCol', v), (u.uSignCol.value as THREE.Color).toArray());
      }
    });
    // and it keeps the one clock, the one way into the city's measure and the one glow that all of them had
    expect(Object.keys(one.material.uniforms).sort()).toEqual(['uCity', 'uGlow', 'uTime']);
    const was = one.material.uniforms.uTime.value as number;
    fused.update(0.5);
    expect(one.material.uniforms.uTime.value).toBeCloseTo(was + 0.5, 6);
  });

  it('draws a tower by the same shader, with its look taken from its corners and not told to it', () => {
    const told = towersShader(apart);
    for (const name of [
      'uSeed',
      'uCell',
      'uLit',
      'uBody',
      'uWarm',
      'uCool',
      'uNeon',
      'uBands',
      'uFrame',
      'uPlain',
      'uSign',
      'uSignCol',
      'uHaze',
    ]) {
      expect(told).toMatch(new RegExp(`uniform \\w+ ${name};`));
      expect(fusedTowerFragment).not.toMatch(new RegExp(`uniform \\w+ ${name};`));
      expect(fusedTowerFragment).toMatch(new RegExp(`#define ${name} vLook`));
    }
    // (what is not a tower's own is still told to it)
    expect(fusedTowerFragment).toContain('uniform float uTime;');
    expect(fusedTowerFragment).toContain('uniform vec3 uGlow;');
    // and everything it does with them is word for word what it did
    const body = (shader: string) => shader.slice(shader.indexOf('void main()'));
    expect(body(fusedTowerFragment)).toBe(body(told));
  });

  it("still lights and puts out each of the blimp's lamps and each mast's in its own time", () => {
    for (const city of [apart, fused]) city.sendBlimp(0.4);
    const lampsOf = (city: City) => {
      const sets: THREE.Mesh[] = [];
      city.group.traverse((o) => {
        if ((o as THREE.Mesh).geometry?.getAttribute('aLamp')) sets.push(o as THREE.Mesh);
      });
      return sets;
    };
    expect(lampsOf(apart)).toHaveLength(0);
    const sets = lampsOf(fused);
    // (the masts' on the roofs, and the blimp's own)
    expect(sets).toHaveLength(2);
    const counts = sets.map((m) => 1 + Math.max(...(m.geometry.getAttribute('aLamp').array as Float32Array)));
    expect(counts).toContain(BLIMP.lamps);
    // which of them are lit is told to the shader afresh as the time goes on, and is not always the same
    const lit = (m: THREE.Mesh) => {
      const shader = {
        uniforms: {} as Record<string, { value: number[] }>,
        vertexShader: '#include <common>\n#include <project_vertex>',
      };
      (m.material as THREE.Material).onBeforeCompile(shader as never, null as never);
      expect(shader.vertexShader).toContain(
        'if (uLit[int(aLamp + 0.5)] < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
      );
      return shader.uniforms.uLit.value;
    };
    const seen = sets.map(() => new Set<string>());
    for (let step = 0; step < 40; step++) {
      fused.update(0.11);
      sets.forEach((m, k) => seen[k].add(lit(m).join('')));
    }
    for (const patterns of seen) expect(patterns.size).toBeGreaterThan(3);
  });
});

function towersShader(city: City): string {
  let shader = '';
  city.group.traverse((o) => {
    const material = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
    if (material?.uniforms?.uFrame) shader = material.fragmentShader;
  });
  return shader;
}
