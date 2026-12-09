import * as THREE from 'three';

// What a made thing's surface is like when it has been in a room for years.
//
// The machine's casing is not a smooth solid. Its paint is the wrinkle finish
// of old instruments: a fine pebbling that breaks every highlight up into grain.
// And everything that faces up has dust on it, in an uneven film: paler than
// the paint, dull where the paint shines, and thickest where nothing disturbs
// it. Both are laid on by where a point is in the room, not by any unwrapping
// of the parts, so they run across joins without a seam.

/** A tiling picture: red and green the slope of a pebbled surface, blue a slow unevenness. */
function makeFinishTexture(size = 256): THREE.DataTexture {
  let seed = 7;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  // pebbles: scattered bumps, wrapped at the edges so the picture tiles
  const height = new Float32Array(size * size);
  const bumps = 900;
  for (let i = 0; i < bumps; i++) {
    const cx = random() * size,
      cy = random() * size,
      r = 2.2 + 3.2 * random(),
      tall = 0.5 + 0.5 * random();
    const reach = Math.ceil(r);
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) {
        const d = Math.hypot(dx, dy) / r;
        if (d >= 1) continue;
        const x = (Math.floor(cx) + dx + size) % size,
          y = (Math.floor(cy) + dy + size) % size;
        const at = y * size + x;
        height[at] = Math.max(height[at], tall * (1 - d * d));
      }
  }
  // a slow unevenness, for the dust
  const coarse = (n: number) => {
    const grid = Float32Array.from({ length: n * n }, random);
    return (x: number, y: number) => {
      const fx = (x / size) * n,
        fy = (y / size) * n;
      const x0 = Math.floor(fx) % n,
        y0 = Math.floor(fy) % n,
        x1 = (x0 + 1) % n,
        y1 = (y0 + 1) % n;
      const tx = fx - Math.floor(fx),
        ty = fy - Math.floor(fy);
      const sx = tx * tx * (3 - 2 * tx),
        sy = ty * ty * (3 - 2 * ty);
      const a = grid[y0 * n + x0] + (grid[y0 * n + x1] - grid[y0 * n + x0]) * sx;
      const b = grid[y1 * n + x0] + (grid[y1 * n + x1] - grid[y1 * n + x0]) * sx;
      return a + (b - a) * sy;
    };
  };
  const slow = [coarse(5), coarse(11), coarse(23)];
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const h = (dx: number, dy: number) => height[((y + dy + size) % size) * size + ((x + dx + size) % size)];
      const sx = (h(1, 0) - h(-1, 0)) * 0.5,
        sy = (h(0, 1) - h(0, -1)) * 0.5;
      const at = (y * size + x) * 4;
      data[at] = Math.round(255 * Math.min(1, Math.max(0, 0.5 + 1.6 * sx)));
      data[at + 1] = Math.round(255 * Math.min(1, Math.max(0, 0.5 + 1.6 * sy)));
      data[at + 2] = Math.round(255 * (0.5 * slow[0](x, y) + 0.3 * slow[1](x, y) + 0.2 * slow[2](x, y)));
      data[at + 3] = 255;
    }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

let shared: THREE.DataTexture | undefined;

export interface Finish {
  /** How deep the paint's pebbling is: 0 smooth. */
  grain: number;
  /** How much dust lies on what faces up: 0 none .. 1 a thick film. */
  dust: number;
  /** How many times the pebbling repeats to a unit of the room. */
  scale?: number;
}

/**
 * Give a material the surface of a thing that has stood in a room for years. The work is only
 * done while the material is marked WEATHERED (see weathered()), so it costs nothing otherwise.
 */
export function weather(material: THREE.MeshStandardMaterial, finish: Finish): void {
  const uniforms = {
    tFinish: { value: (shared ??= makeFinishTexture()) },
    uFinish: { value: new THREE.Vector3(finish.grain, finish.dust, finish.scale ?? 2.6) },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFinishAt;\nvarying vec3 vFinishFacing;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vFinishAt = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vFinishFacing = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vFinishAt;
        varying vec3 vFinishFacing;
        uniform sampler2D tFinish;
        uniform vec3 uFinish;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        #ifdef WEATHERED
        {
          vec3 facing = normalize(vFinishFacing);
          // each point takes the pattern from whichever way it mostly faces, run together where it turns
          vec3 share = facing * facing;
          vec3 at = vFinishAt * uFinish.z;
          vec2 fromX = texture2D(tFinish, at.zy).rg - 0.5;
          vec2 fromY = texture2D(tFinish, at.xz).rg - 0.5;
          vec2 fromZ = texture2D(tFinish, at.xy).rg - 0.5;
          vec3 pebble = vec3(0.0, fromX.y, fromX.x) * share.x + vec3(fromY.x, 0.0, fromY.y) * share.y + vec3(fromZ.x, fromZ.y, 0.0) * share.z;
          normal = normalize(normal - uFinish.x * (viewMatrix * vec4(pebble, 0.0)).xyz);
          // dust: on what faces up, in an uneven film
          float film = texture2D(tFinish, vFinishAt.xz * 0.21).b;
          float dust = uFinish.y * smoothstep(0.3, 0.92, facing.y) * smoothstep(0.18, 0.75, film);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.285, 0.26), dust);
          roughnessFactor = mix(roughnessFactor, 0.96, dust);
          metalnessFactor *= 1.0 - dust;
        }
        #endif`,
      );
  };
  // (programs are shared between materials that compile alike: these do not compile like the plain ones)
  material.customProgramCacheKey = () => 'weathered';
}

/** Turn the work of weather() on or off for a material. */
export function weathered(material: THREE.MeshStandardMaterial, on: boolean): void {
  const defines = (material.defines ??= {});
  if (on === 'WEATHERED' in defines) return;
  if (on) defines.WEATHERED = '';
  else delete defines.WEATHERED;
  material.needsUpdate = true;
}
