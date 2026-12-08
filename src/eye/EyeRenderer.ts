import * as THREE from 'three';
import type { LightState } from '../scene/LightRig';
import { bakeVertex, irisBakeFragment, makeNoiseTexture, scleraBakeFragment } from './eyeBake';
import { IRIS_RADIUS, eyeFragment, eyeVertex } from './eyeShader';

export interface IrisPreset {
  inner: [number, number, number];
  outer: [number, number, number];
  rim: [number, number, number];
}

export const IRIS_PRESETS: Record<string, IrisPreset> = {
  hazel: { inner: [0.85, 0.48, 0.1], outer: [0.36, 0.42, 0.16], rim: [0.03, 0.05, 0.035] },
  green: { inner: [0.62, 0.4, 0.12], outer: [0.1, 0.4, 0.32], rim: [0.01, 0.05, 0.05] },
  blue: { inner: [0.62, 0.5, 0.3], outer: [0.14, 0.32, 0.58], rim: [0.01, 0.03, 0.08] },
  grey: { inner: [0.55, 0.45, 0.3], outer: [0.34, 0.4, 0.44], rim: [0.03, 0.04, 0.05] },
  brown: { inner: [0.5, 0.22, 0.06], outer: [0.24, 0.11, 0.04], rim: [0.02, 0.012, 0.008] },
};

/** What distinguishes one subject's eye area from another's. */
export interface EyeLook {
  /** Skin colour, linear RGB. */
  skin: [number, number, number];
  /** 0 young .. 1 old: deeper lines and a heavier upper lid. */
  age: number;
  /** 0 none .. 1 heavy eyeliner and mascara. */
  liner: number;
  /** 0 clear .. 1 tired and red. */
  bloodshot: number;
  /** How much higher the outer corner sits than the inner: about -0.03 (downturned) to 0.12 (upswept). */
  tilt: number;
  /** How wide the lids part: about 0.82 (narrow, heavy) to 1.12 (wide). */
  openness: number;
  /** -1 narrow and pointed at the corners .. 1 round. */
  roundness: number;
  /** 0 open crease .. 1 hooded: the fold sits right down on the lashes. */
  hooded: number;
  /** 0 none .. 1 heavy eye shadow. */
  shadow: number;
  /** Eye shadow colour, linear RGB. */
  shadowColor: [number, number, number];
  /** 0 natural .. 1 thick, long, mascaraed lashes. */
  lashes: number;
}

export const DEFAULT_LOOK: EyeLook = {
  skin: [0.62, 0.45, 0.37],
  age: 0.35,
  liner: 0,
  bloodshot: 0.1,
  tilt: 0.04,
  openness: 1,
  roundness: 0,
  hooded: 0.2,
  shadow: 0,
  shadowColor: [0.1, 0.09, 0.1],
  lashes: 0.15,
};

/** Renders the procedural eye into a texture that the CRT screen samples. */
export class EyeRenderer {
  readonly target: THREE.WebGLRenderTarget;
  readonly material: THREE.ShaderMaterial;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  // Baked detail: redrawn only when the subject's iris or pattern changes.
  private readonly irisBake = new THREE.WebGLRenderTarget(2048, 384, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
  });
  private readonly scleraBake = new THREE.WebGLRenderTarget(512, 512, {
    depthBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  private readonly irisBakeMaterial = new THREE.ShaderMaterial({
    vertexShader: bakeVertex,
    fragmentShader: irisBakeFragment,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uSeed: { value: 1 },
      uColInner: { value: new THREE.Vector3() },
      uColOuter: { value: new THREE.Vector3() },
    },
  });
  private readonly scleraBakeMaterial = new THREE.ShaderMaterial({
    vertexShader: bakeVertex,
    fragmentShader: scleraBakeFragment,
    depthTest: false,
    depthWrite: false,
    uniforms: { uSeed: { value: 1 } },
  });
  private readonly quad: THREE.Mesh;
  private stale = true;

  constructor(width = 1280, height = 960) {
    this.target = new THREE.WebGLRenderTarget(width, height, {
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: true,
      depthBuffer: false,
    });
    this.target.texture.anisotropy = 8;
    this.material = new THREE.ShaderMaterial({
      vertexShader: eyeVertex,
      fragmentShader: eyeFragment,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uAspect: { value: width / height },
        uPupil: { value: 0.38 },
        uBlink: { value: 0 },
        uSeed: { value: 1.0 },
        uBlush: { value: 0.2 },
        uPx: { value: 2 / (height * IRIS_RADIUS) },
        uGaze: { value: new THREE.Vector2() },
        uHead: { value: new THREE.Vector2() },
        uHeadScale: { value: 1 },
        uHeadRoll: { value: 0 },
        uLidLift: { value: 0 },
        uColInner: { value: new THREE.Vector3() },
        uColOuter: { value: new THREE.Vector3() },
        uColRim: { value: new THREE.Vector3() },
        uKeyDir: { value: new THREE.Vector3(-0.447, 0.616, 0.648) },
        uKeyCol: { value: new THREE.Vector3(1.3, 1.22, 1.1) },
        uSweepDir: { value: new THREE.Vector3(0.6, 0.3, 0.74) },
        uSweepCol: { value: new THREE.Vector3() },
        uAmbient: { value: new THREE.Vector3(0.15, 0.19, 0.21) },
        uEmberCol: { value: new THREE.Vector3() },
        uBlinds: { value: 0 },
        uSkin: { value: new THREE.Vector3() },
        uAge: { value: 0 },
        uLiner: { value: 0 },
        uBloodshot: { value: 0 },
        uTears: { value: 0 },
        uSmoke: { value: 0 },
        uTilt: { value: 0.04 },
        uOpen: { value: 1 },
        uRound: { value: 0 },
        uHood: { value: 0.2 },
        uShadow: { value: 0 },
        uShadowCol: { value: new THREE.Vector3() },
        uLash: { value: 0.15 },
        tIris: { value: this.irisBake.texture },
        tSclera: { value: this.scleraBake.texture },
        tNoise: { value: makeNoiseTexture() },
      },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.scene.add(this.quad);
    this.setPreset('hazel');
    this.setLook(DEFAULT_LOOK);
  }

  /** Match the texture to how large the screen appears, so no pixels are wasted. */
  setHeight(height: number): void {
    const h = Math.max(256, Math.round(height / 64) * 64);
    if (h === this.target.height) return;
    this.target.setSize(Math.round((h * 4) / 3), h);
    this.material.uniforms.uPx.value = 2 / (h * IRIS_RADIUS);
  }

  get texture(): THREE.Texture {
    return this.target.texture;
  }

  setPreset(name: string): void {
    const p = IRIS_PRESETS[name] ?? IRIS_PRESETS.hazel;
    const u = this.material.uniforms;
    (u.uColInner.value as THREE.Vector3).fromArray(p.inner);
    (u.uColOuter.value as THREE.Vector3).fromArray(p.outer);
    (u.uColRim.value as THREE.Vector3).fromArray(p.rim);
    this.stale = true;
  }

  /** The pattern of this particular eye: fibres, flecks, veins. */
  setSeed(seed: number): void {
    this.material.uniforms.uSeed.value = seed;
    this.stale = true;
  }

  /** Redraw the baked textures for the current iris colours and seed. */
  private bake(renderer: THREE.WebGLRenderer): void {
    const u = this.material.uniforms;
    const prev = renderer.getRenderTarget();
    const iu = this.irisBakeMaterial.uniforms;
    iu.uSeed.value = u.uSeed.value;
    (iu.uColInner.value as THREE.Vector3).copy(u.uColInner.value as THREE.Vector3);
    (iu.uColOuter.value as THREE.Vector3).copy(u.uColOuter.value as THREE.Vector3);
    this.scleraBakeMaterial.uniforms.uSeed.value = u.uSeed.value;
    for (const [material, target] of [
      [this.irisBakeMaterial, this.irisBake],
      [this.scleraBakeMaterial, this.scleraBake],
    ] as const) {
      this.quad.material = material;
      renderer.setRenderTarget(target);
      renderer.render(this.scene, this.camera);
    }
    this.quad.material = this.material;
    renderer.setRenderTarget(prev);
    this.stale = false;
  }

  setLook(look: EyeLook): void {
    const u = this.material.uniforms;
    (u.uSkin.value as THREE.Vector3).fromArray(look.skin);
    u.uAge.value = look.age;
    u.uLiner.value = look.liner;
    u.uBloodshot.value = look.bloodshot;
    u.uTilt.value = look.tilt;
    u.uOpen.value = look.openness;
    u.uRound.value = look.roundness;
    u.uHood.value = look.hooded;
    u.uShadow.value = look.shadow;
    (u.uShadowCol.value as THREE.Vector3).fromArray(look.shadowColor);
    u.uLash.value = look.lashes;
  }

  /** Light the eye from the room's current lighting. ember: 0..1 glow of a cigarette. */
  setLights(light: LightState, ember: number): void {
    const u = this.material.uniforms;
    (u.uKeyCol.value as THREE.Vector3).set(1.3, 1.22, 1.1).multiplyScalar(light.key);
    (u.uSweepDir.value as THREE.Vector3).set(light.sweepX * 0.85, 0.28, 0.6).normalize();
    (u.uSweepCol.value as THREE.Vector3).set(0.95, 1.02, 1.12).multiplyScalar(light.sweep);
    (u.uAmbient.value as THREE.Vector3).fromArray(light.ambient);
    (u.uEmberCol.value as THREE.Vector3).set(1.6, 0.62, 0.2).multiplyScalar(ember);
    u.uBlinds.value = light.blinds;
  }

  /** Draw the eye straight to the canvas, bypassing the scene. For inspecting the shader. */
  renderToScreen(renderer: THREE.WebGLRenderer): void {
    if (this.stale) this.bake(renderer);
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
  }

  render(renderer: THREE.WebGLRenderer): void {
    if (this.stale) this.bake(renderer);
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(prev);
  }
}
