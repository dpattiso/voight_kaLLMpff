import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const windowFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
void main() {
  // venetian blinds in front of a blown-out window
  float slat = smoothstep(0.30, 0.42, abs(fract(vUv.y * 15.0) - 0.5));
  vec2 c = vUv * 2.0 - 1.0;
  float edge = smoothstep(1.0, 0.75, abs(c.x)) * smoothstep(1.0, 0.8, abs(c.y));
  vec3 col = vec3(1.0, 0.86, 0.66) * (0.12 + 4.5 * (1.0 - slat)) * edge;
  gl_FragColor = vec4(col, 1.0);
}
`;
const basicVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

/** Table, back wall, window and lighting for the interview room. */
export function buildRoom(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void {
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
    new THREE.ShaderMaterial({ vertexShader: basicVertex, fragmentShader: windowFragment }),
  );
  win.position.set(6.8, 3.9, -11.5);
  scene.add(win);

  // window light: strong warm backlight that rims the machine and throws shadows forward
  const key = new THREE.DirectionalLight(0xffe2b8, 4.2);
  key.position.set(7, 6.5, -9);
  key.target.position.set(0.5, 1, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -7;
  key.shadow.camera.right = 7;
  key.shadow.camera.top = 7;
  key.shadow.camera.bottom = -7;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 30;
  key.shadow.bias = -0.0004;
  scene.add(key, key.target);

  scene.add(new THREE.HemisphereLight(0x29444b, 0x050505, 0.55));

  const fill = new THREE.DirectionalLight(0x7fb6c4, 0.5);     // cool front fill so the fascia reads
  fill.position.set(-5, 5, 9);
  scene.add(fill);

  const screenGlow = new THREE.PointLight(0xc8e89a, 5, 7, 2);  // main CRT spilling onto the table
  screenGlow.position.set(0.45, 1.1, 2.9);
  scene.add(screenGlow);
  const smallGlow = new THREE.PointLight(0x8fe6ee, 3, 5, 2);
  smallGlow.position.set(-2.0, 1.4, 2.4);
  scene.add(smallGlow);
}
