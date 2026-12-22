import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Things that are built from many pieces and never come apart again are made into one piece.
//
//   Each separate piece costs the processor a drawing of its own, every picture: once for the picture, and
//   once more for each lamp whose shadows it stands in. The room is made of several hundred pieces and
//   only a few thousand triangles apiece: it was the count of pieces, not their size, that the processor
//   spent its time on. A blind is thirty slats, and thirty drawings; fused, it is one, and the same blind.
//
//   Pieces are fused only where the result cannot be told from what it replaces: they hang from the same
//   parent (so whatever moves the parent moves them all, as before), wear the very same material (not
//   one that looks like it: a lamp that is switched on by changing its material must not light its
//   neighbours), and are alike in what shadows they throw and take and in when they are drawn. A piece
//   that is moved or hidden by itself afterwards must be kept out of it by whoever builds it (leave).

/** What two meshes must have in common to be made one. */
function alike(mesh: THREE.Mesh): string {
  const material = mesh.material as THREE.Material;
  const g = mesh.geometry;
  const made = Object.keys(g.attributes)
    .sort()
    .map((name) => `${name}${g.attributes[name].itemSize}${g.attributes[name].normalized ? 'n' : ''}`)
    .join(',');
  return [
    material.uuid,
    mesh.castShadow ? 1 : 0,
    mesh.receiveShadow ? 1 : 0,
    mesh.frustumCulled ? 1 : 0,
    mesh.renderOrder,
    mesh.layers.mask,
    made,
  ].join('|');
}

/** Whether a thing is a plain mesh that can be made part of another: nothing of its own that being drawn alone gave it. */
function plain(o: THREE.Object3D): o is THREE.Mesh {
  const mesh = o as THREE.Mesh;
  if (!mesh.isMesh || (mesh as unknown as THREE.InstancedMesh).isInstancedMesh) return false;
  if ((mesh as unknown as THREE.SkinnedMesh).isSkinnedMesh || (mesh as unknown as THREE.BatchedMesh).isBatchedMesh)
    return false;
  if (Array.isArray(mesh.material) || mesh.children.length > 0 || !mesh.visible) return false;
  // (what is seen through is drawn in order of how far off it is, each piece by itself: fused, that order is lost)
  if (mesh.material.transparent) return false;
  if (Object.keys(mesh.geometry.morphAttributes).length > 0) return false;
  // (told something each time it is drawn: it is told about itself, and is left by itself)
  if (mesh.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
  if (mesh.onAfterRender !== THREE.Object3D.prototype.onAfterRender) return false;
  return true;
}

/** A piece's shape as its parent has it: turned, moved and sized as the piece is, and facing the way it did. */
function placed(mesh: THREE.Mesh, indexed: boolean): THREE.BufferGeometry {
  mesh.updateMatrix();
  const mirrored = mesh.matrix.determinant() < 0;
  const shape = !indexed && mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  shape.applyMatrix4(mesh.matrix);
  if (mirrored) {
    // (a piece turned inside out by its own sizing is seen from its back: its triangles are wound the other way)
    const index = shape.index;
    if (index)
      for (let i = 0; i < index.count; i += 3) {
        const b = index.getX(i + 1);
        index.setX(i + 1, index.getX(i + 2));
        index.setX(i + 2, b);
      }
    else
      for (const attribute of Object.values(shape.attributes) as THREE.BufferAttribute[]) {
        const size = attribute.itemSize;
        const array = attribute.array;
        for (let i = 0; i + 2 < attribute.count; i += 3)
          for (let k = 0; k < size; k++) {
            const b = array[(i + 1) * size + k];
            array[(i + 1) * size + k] = array[(i + 2) * size + k];
            array[(i + 2) * size + k] = b;
          }
      }
  }
  return shape;
}

export interface Fusing {
  /** Go into the groups within this one as well, and fuse what is in each (never across them). */
  deep?: boolean;
  /** Pieces to keep out of it: whatever is moved, hidden or given another material by itself afterwards. */
  leave?: (mesh: THREE.Mesh) => boolean;
}

/**
 * Make one mesh of each set of meshes directly within a thing that are alike (see above). Returns how
 * many drawings that has saved. What cannot be fused is left as it was.
 */
export function fuseWithin(parent: THREE.Object3D, { deep = false, leave }: Fusing = {}): number {
  let saved = 0;
  const sets = new Map<string, THREE.Mesh[]>();
  for (const child of parent.children) {
    if (!plain(child)) {
      if (deep && !(child as THREE.Mesh).isMesh && child.children.length > 0)
        saved += fuseWithin(child, { deep, leave });
      continue;
    }
    if (leave?.(child)) continue;
    const key = alike(child);
    const set = sets.get(key);
    if (set) set.push(child);
    else sets.set(key, [child]);
  }
  for (const set of sets.values()) {
    if (set.length < 2) continue;
    // (some shapes list their corners once and say which make each triangle, and some do not: fused, all must be alike)
    const indexed = set.every((m) => m.geometry.index !== null);
    const shapes = set.map((m) => placed(m, indexed));
    const shape = mergeGeometries(shapes, false);
    for (const s of shapes) s.dispose();
    if (!shape) continue;
    const first = set[0];
    const one = new THREE.Mesh(shape, first.material);
    one.name = first.name;
    one.castShadow = first.castShadow;
    one.receiveShadow = first.receiveShadow;
    one.frustumCulled = first.frustumCulled;
    one.renderOrder = first.renderOrder;
    one.layers.mask = first.layers.mask;
    for (const m of set) parent.remove(m);
    parent.add(one);
    saved += set.length - 1;
  }
  return saved;
}

/** What two things of plain flat colour must have in common, besides their colours, to be painted as one. */
function paintedAlike(mesh: THREE.Mesh, material: THREE.MeshBasicMaterial): string {
  const made = Object.keys(mesh.geometry.attributes)
    .sort()
    .map((name) => `${name}${mesh.geometry.attributes[name].itemSize}`)
    .join(',');
  return [
    material.side,
    material.depthTest ? 1 : 0,
    material.depthWrite ? 1 : 0,
    material.colorWrite ? 1 : 0,
    material.fog ? 1 : 0,
    material.toneMapped ? 1 : 0,
    material.blending,
    material.alphaTest,
    material.polygonOffset ? `${material.polygonOffsetFactor},${material.polygonOffsetUnits}` : 0,
    mesh.castShadow ? 1 : 0,
    mesh.receiveShadow ? 1 : 0,
    mesh.frustumCulled ? 1 : 0,
    mesh.renderOrder,
    mesh.layers.mask,
    made,
  ].join('|');
}

/** A thing of one flat colour and nothing else: no picture on it, nothing seen through it, lit by nothing. */
function flatColour(mesh: THREE.Mesh): THREE.MeshBasicMaterial | undefined {
  const m = mesh.material as THREE.MeshBasicMaterial;
  if (!m.isMeshBasicMaterial || m.vertexColors || m.wireframe || m.opacity !== 1) return undefined;
  if (m.map || m.alphaMap || m.envMap || m.lightMap || m.aoMap || m.specularMap) return undefined;
  if (mesh.geometry.getAttribute('color')) return undefined;
  return m;
}

/** A shape with one colour written at every corner of it. */
function coloured(shape: THREE.BufferGeometry, colour: THREE.Color): THREE.BufferGeometry {
  const count = shape.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colours.set([colour.r, colour.g, colour.b], 3 * i);
  shape.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return shape;
}

/**
 * Make one mesh of the things directly within a thing that are of plain flat colour (each its own
 * colour, and nothing else to it): the colour is written at each corner in place of on the material.
 * A city's mast poles are each the grey of their own distance, and were a drawing apiece for it.
 * Returns how many drawings that has saved.
 */
export function fuseColours(parent: THREE.Object3D, { deep = false, leave }: Fusing = {}): number {
  let saved = 0;
  const sets = new Map<string, Array<[THREE.Mesh, THREE.MeshBasicMaterial]>>();
  for (const child of parent.children) {
    if (!plain(child)) {
      if (deep && !(child as THREE.Mesh).isMesh && child.children.length > 0)
        saved += fuseColours(child, { deep, leave });
      continue;
    }
    const material = flatColour(child);
    if (!material || leave?.(child)) continue;
    const key = paintedAlike(child, material);
    const set = sets.get(key);
    if (set) set.push([child, material]);
    else sets.set(key, [[child, material]]);
  }
  for (const set of sets.values()) {
    if (set.length < 2) continue;
    const indexed = set.every(([m]) => m.geometry.index !== null);
    const shapes = set.map(([m, material]) => coloured(placed(m, indexed), material.color));
    const shape = mergeGeometries(shapes, false);
    for (const s of shapes) s.dispose();
    if (!shape) continue;
    const [first, paint] = set[0];
    const material = paint.clone();
    material.color.setRGB(1, 1, 1);
    material.vertexColors = true;
    const one = new THREE.Mesh(shape, material);
    one.castShadow = first.castShadow;
    one.receiveShadow = first.receiveShadow;
    one.frustumCulled = first.frustumCulled;
    one.renderOrder = first.renderOrder;
    one.layers.mask = first.layers.mask;
    for (const [m] of set) parent.remove(m);
    parent.add(one);
    saved += set.length - 1;
  }
  return saved;
}

/**
 * Lamps that go on and off, each in its own time, drawn as one thing.
 *
 * Each was a small ball of its own, put out by being hidden: a drawing apiece while it was lit. Here they
 * are one mesh, and which of them are lit is told to it as a list (set from whether each lamp is still
 * marked as showing, which is done where it always was): a lamp that is out is not drawn, exactly as
 * before, and one that is lit is the same ball of the same colour in the same place.
 */
export class Lamps {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly lit: number[];

  /** lamps: balls of plain flat colour, all within the same thing. They are taken out of it, and this put in. */
  constructor(private readonly lamps: readonly THREE.Mesh[]) {
    const parent = lamps[0].parent;
    const indexed = lamps.every((m) => m.geometry.index !== null);
    const shapes = lamps.map((m, i) => {
      const shape = coloured(placed(m, indexed), (m.material as THREE.MeshBasicMaterial).color);
      const count = shape.getAttribute('position').count;
      shape.setAttribute('aLamp', new THREE.BufferAttribute(new Float32Array(count).fill(i), 1));
      return shape;
    });
    const shape = mergeGeometries(shapes, false);
    for (const s of shapes) s.dispose();
    if (!shape) throw new Error('lamps that cannot be made one: they are not alike');
    this.lit = lamps.map((m) => (m.visible ? 1 : 0));
    const first = lamps[0];
    const material = (first.material as THREE.MeshBasicMaterial).clone();
    material.color.setRGB(1, 1, 1);
    material.vertexColors = true;
    const lit = { value: this.lit };
    const count = lamps.length;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uLit = lit;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nattribute float aLamp;\nuniform float uLit[${count}];`)
        .replace(
          '#include <project_vertex>',
          // (one that is out is put where nothing is drawn)
          '#include <project_vertex>\nif (uLit[int(aLamp + 0.5)] < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
        );
    };
    material.customProgramCacheKey = () => `lamps${count}`;
    this.mesh = new THREE.Mesh(shape, material);
    this.mesh.renderOrder = first.renderOrder;
    this.mesh.layers.mask = first.layers.mask;
    // (they are wherever each of them is: there is no one place to judge them all out of sight from)
    this.mesh.frustumCulled = false;
    for (const m of lamps) m.removeFromParent();
    parent?.add(this.mesh);
  }

  /** Light and put out each lamp as it is now marked (its own `visible`, which is set where it always was). */
  sync(): void {
    for (let i = 0; i < this.lamps.length; i++) this.lit[i] = this.lamps[i].visible ? 1 : 0;
  }

  /** Whether a lamp is lit, as the mesh has it (for testing). */
  isLit(i: number): boolean {
    return this.lit[i] > 0.5;
  }
}
