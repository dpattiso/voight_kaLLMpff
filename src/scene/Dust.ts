import * as THREE from 'three';

// Dust in the air. It is everywhere in the room, and invisible, except where
// a blade of light from between the slats of the blind falls across it: there
// each mote shows as a point of light, and goes out again as it drifts into
// the shadow of the next slat.
//
// The blades of light themselves are drawn on the bank of smoke behind the
// machine (Smoke.ts), fanning out from the window. A mote is lit when, from
// where the examiner sits, it lies in front of one of them: the same fan,
// worked out the same way, so the dust glints along the shafts that are seen.

const vertex = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime;
uniform float uPixel;
uniform vec4 uFan;      // the smoke bank the shafts are drawn on: where they fan out from (x, y), how far back it is (z), its height (w)
uniform vec3 uBoxMin;
uniform vec3 uBoxSize;
varying float vLit;
void main() {
  // each mote wanders on its own slow loop and sinks a little, coming round again at the top
  vec3 p = position;
  p.x += 0.5 * sin(uTime * (0.05 + 0.05 * aSeed.x) + aSeed.y * 6.283);
  p.z += 0.5 * cos(uTime * (0.04 + 0.05 * aSeed.z) + aSeed.x * 6.283);
  p.y -= uTime * (0.012 + 0.02 * aSeed.w);
  p = uBoxMin + mod(p - uBoxMin, uBoxSize);

  // where on the smoke bank the examiner sees this mote, and whether a shaft runs there
  vec3 seen = cameraPosition + (p - cameraPosition) * ((uFan.z - cameraPosition.z) / (p.z - cameraPosition.z));
  vec2 lp = (seen.xy - uFan.xy) / uFan.w;
  float ld = length(lp);
  float ang = atan(lp.y, lp.x);
  float rays = 0.5 + 0.5 * sin(ang * 44.0 + 2.0 * sin(ang * 7.0));
  vLit = rays * rays * rays * exp(-ld * 0.9);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  // small, and smaller with distance, but never less than a pixel: they glint rather than fade out
  gl_PointSize = max(1.0, uPixel * (0.5 + aSeed.w) * 14.0 / -mv.z);
}
`;

const fragment = /* glsl */ `
precision highp float;
uniform vec3 uColor;
varying float vLit;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float disc = smoothstep(1.0, 0.2, dot(c, c));
  gl_FragColor = vec4(uColor * vLit * disc, 1.0);
}
`;

export class Dust {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;

  /**
   * fan: the smoke bank the shafts are drawn on: the point they fan out from
   * (x, y), how far back the bank is (z) and its height.
   */
  constructor(fan: [number, number, number, number], count = 1100) {
    // the air between the smoke bank and the examiner, from the table up
    const min = new THREE.Vector3(-7, 0.15, -4);
    const size = new THREE.Vector3(15, 7.5, 10);
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = min.x + Math.random() * size.x;
      positions[i * 3 + 1] = min.y + Math.random() * size.y;
      positions[i * 3 + 2] = min.z + Math.random() * size.z;
      for (let k = 0; k < 4; k++) seeds[i * 4 + k] = Math.random();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    // the motes move in the shader, so the bounds are given rather than measured
    geometry.boundingSphere = new THREE.Sphere(min.clone().addScaledVector(size, 0.5), size.length());
    this.points = new THREE.Points(
      geometry,
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: {
          uTime: { value: 0 },
          uPixel: { value: 1 },
          uFan: { value: new THREE.Vector4(...fan) },
          uBoxMin: { value: min },
          uBoxSize: { value: size },
          uColor: { value: new THREE.Color(1, 0.86, 0.62) },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.points.frustumCulled = false;
  }

  /**
   * light: how bright the window light is (1 is usual); cool: 0 for the warm
   * light of the street, 1 for a flyer's lamps; pixel: device pixels per CSS pixel.
   */
  update(time: number, light: number, cool: number, pixel: number): void {
    const u = this.points.material.uniforms;
    u.uTime.value = time;
    u.uPixel.value = pixel;
    (u.uColor.value as THREE.Color)
      .setRGB(1 - 0.2 * cool, 0.86 + 0.04 * cool, 0.62 + 0.38 * cool)
      .multiplyScalar(2.2 * light);
  }
}
