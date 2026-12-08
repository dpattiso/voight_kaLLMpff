import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { LightState } from './LightRig';

const windowFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uSweep;
uniform float uSweepX;
uniform float uOcclude;
uniform float uOccludeX;
void main() {
  // venetian blinds in front of a blown-out window
  float slat = smoothstep(0.30, 0.42, abs(fract(vUv.y * 15.0) - 0.5));
  vec2 c = vUv * 2.0 - 1.0;
  float edge = smoothstep(1.0, 0.75, abs(c.x)) * smoothstep(1.0, 0.8, abs(c.y));
  vec3 col = vec3(1.0, 0.86, 0.66) * (0.12 + 4.5 * (1.0 - slat)) * edge;
  // a flyer's lights crossing behind the blinds
  float beam = exp(-pow((c.x - uSweepX) / 0.45, 2.0));
  col += vec3(0.75, 0.86, 1.0) * uSweep * beam * (0.4 + 9.0 * (1.0 - slat)) * edge;
  // a speeder between the window and the light: a long low shape, darkest in the body
  vec2 sh = vec2((c.x - uOccludeX) / 0.62, (c.y + 0.05) / 0.5);
  float body = smoothstep(1.0, 0.45, length(sh)) + 0.5 * smoothstep(0.5, 0.1, length(vec2(sh.x * 1.6 + 0.3, sh.y * 1.5 - 0.7)));
  col *= 1.0 - 0.93 * uOcclude * clamp(body, 0.0, 1.0);
  gl_FragColor = vec4(col, 1.0);
}
`;
const basicVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

const flareFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uLevel;
void main() {
  // the horizontal streak an anamorphic lens draws through a bright source
  vec2 c = vUv * 2.0 - 1.0;
  float streak = exp(-pow(c.y * 5.0, 2.0)) * exp(-abs(c.x) * 2.6);
  float core = exp(-dot(c * vec2(6.0, 14.0), c * vec2(6.0, 14.0)));
  gl_FragColor = vec4(vec3(0.35, 0.55, 1.0) * (streak + 0.6 * core) * uLevel, 1.0);
}
`;

const glowFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec3 uColor;
void main() {
  vec2 c = vUv * 2.0 - 1.0;
  float fall = max(0.0, 1.0 - dot(c, c));
  gl_FragColor = vec4(uColor * fall * fall, 1.0);
}
`;

const WARM = new THREE.Color(0xffe2b8);
const COOL = new THREE.Color(0xdfeaff);

/** Applies the current lighting to the room. */
export type RoomLighting = (light: LightState) => void;

/** Table, back wall, window and lighting for the interview room. */
export function buildRoom(scene: THREE.Scene, renderer: THREE.WebGLRenderer): RoomLighting {
  scene.background = new THREE.Color(0x020405);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.22;
  pmrem.dispose();

  const table = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 40),
    new THREE.MeshStandardMaterial({ color: 0x0b0c0d, metalness: 0.6, roughness: 0.28 }),
  );
  table.rotation.x = -Math.PI / 2;
  table.receiveShadow = true;
  scene.add(table);

  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 40),
    new THREE.MeshStandardMaterial({ color: 0x0a1113, roughness: 0.95 }),
  );
  wall.position.set(0, 10, -12);
  scene.add(wall);

  const win = new THREE.Mesh(
    new THREE.PlaneGeometry(6.5, 6.5),
    new THREE.ShaderMaterial({
      vertexShader: basicVertex,
      fragmentShader: windowFragment,
      uniforms: { uSweep: { value: 0 }, uSweepX: { value: 0 }, uOcclude: { value: 0 }, uOccludeX: { value: 0 } },
    }),
  );
  win.position.set(6.8, 3.9, -11.5);
  scene.add(win);

  const flare = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 2.4),
    new THREE.ShaderMaterial({
      vertexShader: basicVertex,
      fragmentShader: flareFragment,
      uniforms: { uLevel: { value: 0.3 } },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    }),
  );
  flare.position.set(6.4, 4.4, -3.0);
  flare.renderOrder = 10;
  scene.add(flare);

  // window light: strong warm backlight that rims the machine and throws shadows forward
  const key = new THREE.DirectionalLight(0xffe2b8, 4.2);
  key.position.set(7, 6.5, -9);
  key.target.position.set(0.5, 1, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536);
  key.shadow.camera.left = -7;
  key.shadow.camera.right = 7;
  key.shadow.camera.top = 7;
  key.shadow.camera.bottom = -7;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 30;
  key.shadow.bias = -0.0004;
  scene.add(key, key.target);

  const hemi = new THREE.HemisphereLight(0x29444b, 0x050505, 0.55);
  scene.add(hemi);

  const fill = new THREE.DirectionalLight(0x7fb6c4, 0.5); // cool front fill so the fascia reads
  fill.position.set(-5, 5, 9);
  scene.add(fill);

  // The screens' glow on the table. Painted on rather than cast by real lights:
  // every extra light is paid for on every lit pixel in the scene.
  const glow = (color: number, level: number, w: number, d: number, x: number, z: number) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.ShaderMaterial({
        vertexShader: basicVertex,
        fragmentShader: glowFragment,
        uniforms: { uColor: { value: new THREE.Color(color).multiplyScalar(level) } },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.012, z);
    scene.add(mesh);
  };
  glow(0xc8e89a, 0.26, 6.5, 4.6, 0.45, 3.2); // main CRT
  glow(0x8fe6ee, 0.18, 4.6, 3.6, -2.0, 2.9); // small monitors
  glow(0xffa838, 0.12, 1.8, 1.6, 2.05, 2.5); // amber key

  return (light) => {
    // A passing flyer rides on the window light rather than adding a light of its
    // own: brighter, cooler, and coming from wherever the flyer is.
    const near = Math.min(1, light.sweep * 1.5);
    key.intensity = 4.2 * (light.key + 2.2 * light.sweep);
    key.color.copy(WARM).lerp(COOL, near);
    key.position.set(7 + 5 * light.sweepX * near, 6.5, -9);
    hemi.color.setRGB(light.ambient[0] * 1.6, light.ambient[1] * 1.6, light.ambient[2] * 1.6);
    const wu = (win.material as THREE.ShaderMaterial).uniforms;
    wu.uSweep.value = light.sweep;
    wu.uSweepX.value = light.sweepX;
    wu.uOcclude.value = light.occlude;
    wu.uOccludeX.value = light.occludeX;
    (flare.material as THREE.ShaderMaterial).uniforms.uLevel.value = (0.22 + 1.5 * light.sweep) * light.key;
  };
}
