import { LENS, MACHINE, SUBJECT } from '../scene/layout';
import { ARM, ARM_FOLLOWS, BODY, MAIN_SCREEN, SENSOR, SHOULDER } from './body';
import { weather, weathered } from './finish';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fuseWithin } from '../scene/fuse';
import { createCrtMaterial, type TubeStyle, mirrorRoom } from '../crt/crtMaterial';
import type { Lamp } from '../scene/Table';
import type { Biometrics } from '../sim/SubjectSim';

export interface MachineTextures {
  eye: THREE.Texture;
  pulse: THREE.Texture;
  blush: THREE.Texture;
  led: THREE.Texture;
}

/** Smudged, scratched roughness map so the casing catches light unevenly. */
function makeWearTexture(): THREE.CanvasTexture {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#b4b4b4';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * size,
      y = Math.random() * size,
      r = 30 + Math.random() * 160;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const v = Math.random() > 0.5 ? 255 : 70;
    g.addColorStop(0, `rgba(${v},${v},${v},0.10)`);
    g.addColorStop(1, `rgba(${v},${v},${v},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.lineCap = 'round';
  // a few long scratches, each a bright polished line with a dull burr beside it
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * size,
      y = Math.random() * size;
    const a = Math.random() * Math.PI,
      l = 120 + Math.random() * 420,
      bend = (Math.random() - 0.5) * 60;
    const dx = Math.cos(a),
      dy = Math.sin(a);
    for (const [shift, shade, width] of [
      [1.2, '255,255,255,0.5', 1.6],
      [0, '20,20,20,0.75', 1],
    ] as const) {
      ctx.strokeStyle = `rgba(${shade})`;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x - dy * shift, y + dx * shift);
      ctx.quadraticCurveTo(x + (dx * l) / 2 - dy * bend, y + (dy * l) / 2 + dx * bend, x + dx * l, y + dy * l);
      ctx.stroke();
    }
  }
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * size,
      y = Math.random() * size;
    const a = Math.random() * Math.PI,
      l = 4 + Math.random() * 60;
    ctx.strokeStyle = `rgba(255,255,255,${0.04 + Math.random() * 0.14})`;
    ctx.lineWidth = 0.5 + Math.random();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 22;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** How bright the unworn paint is in the scuff texture, as a fraction of white (in linear light). */
const PAINT = 0.13;
/** A paint colour, lifted so that it comes out as given once the scuff texture has darkened it. */
const painted = (hex: number) => new THREE.Color(hex).multiplyScalar(1 / PAINT);

/**
 * The marks of years of use, as a colour layer over the casing: grime in the
 * middle of panels, paint rubbed thin, scratches down to bright metal, and
 * worn, chipped edges. Every panel's texture runs edge to edge, so the borders
 * of the texture are the edges of the panels.
 */
function makeScuffTexture(): THREE.CanvasTexture {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const base = Math.round(255 * Math.pow(PAINT, 1 / 2.2));
  ctx.fillStyle = `rgb(${base},${base},${base})`;
  ctx.fillRect(0, 0, size, size);
  const rnd = Math.random;
  // grime, and patches where the paint has been rubbed thin
  for (let i = 0; i < 160; i++) {
    const x = rnd() * size,
      y = rnd() * size,
      r = 40 + rnd() * 200;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const v = rnd() < 0.6 ? 30 : 235;
    g.addColorStop(0, `rgba(${v},${v},${v},${v < 100 ? 0.2 : 0.06})`);
    g.addColorStop(1, `rgba(${v},${v},${v},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.lineCap = 'round';
  // rub marks: bundles of faint parallel strokes where something has been dragged across
  for (let i = 0; i < 34; i++) {
    const x = rnd() * size,
      y = rnd() * size,
      a = rnd() * Math.PI,
      l = 60 + rnd() * 260;
    for (let k = 0; k < 9; k++) {
      const off = (rnd() - 0.5) * 26;
      ctx.strokeStyle = `rgba(235,235,230,${0.03 + rnd() * 0.06})`;
      ctx.lineWidth = 1.5 + rnd() * 3.5;
      ctx.beginPath();
      ctx.moveTo(x - Math.sin(a) * off, y + Math.cos(a) * off);
      ctx.lineTo(
        x - Math.sin(a) * off + Math.cos(a) * l * (0.6 + 0.4 * rnd()),
        y + Math.cos(a) * off + Math.sin(a) * l,
      );
      ctx.stroke();
    }
  }
  // scratches through to the metal: long and few, short and many
  for (let i = 0; i < 380; i++) {
    const long = i < 22;
    const x = rnd() * size,
      y = rnd() * size,
      a = rnd() * Math.PI,
      l = long ? 120 + rnd() * 380 : 5 + rnd() * 46,
      bend = long ? (rnd() - 0.5) * 50 : 0;
    ctx.strokeStyle = `rgba(250,248,240,${long ? 0.35 + rnd() * 0.35 : 0.1 + rnd() * 0.25})`;
    ctx.lineWidth = long ? 1.4 + rnd() * 2 : 1 + rnd() * 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + (Math.cos(a) * l) / 2 - Math.sin(a) * bend,
      y + (Math.sin(a) * l) / 2 + Math.cos(a) * bend,
      x + Math.cos(a) * l,
      y + Math.sin(a) * l,
    );
    ctx.stroke();
  }
  // edges: the paint goes first where hands and other equipment meet the corners
  for (let side = 0; side < 4; side++) {
    for (let i = 0; i < 150; i++) {
      const along = rnd() * size,
        depth = rnd() * rnd() * 34,
        len = 3 + rnd() * 30;
      const horizontal = side < 2;
      const far = side % 2 === 1;
      const px = horizontal ? along : far ? size - depth : depth;
      const py = horizontal ? (far ? size - depth : depth) : along;
      ctx.strokeStyle = `rgba(245,243,236,${0.08 + rnd() * 0.3})`;
      ctx.lineWidth = 2 + rnd() * 5;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + (horizontal ? len : (rnd() - 0.5) * 4), py + (horizontal ? (rnd() - 0.5) * 4 : len));
      ctx.stroke();
    }
  }
  // chips: small bright flecks, mostly near the edges
  for (let i = 0; i < 90; i++) {
    const edge = rnd() < 0.7;
    const t = rnd() * size,
      d = edge ? rnd() * 60 : rnd() * size;
    const [x, y] = rnd() < 0.5 ? [t, rnd() < 0.5 ? d : size - d] : [rnd() < 0.5 ? d : size - d, t];
    ctx.fillStyle = `rgba(250,248,240,${0.3 + rnd() * 0.45})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 2 + rnd() * 5, 1.5 + rnd() * 3, rnd() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** One of two leads twisted together about a line. */
/** The two small monitors' cases: how wide and how deep each is, and where its front stands (in the machine's own measure). */
const SMALL_MONITOR = { wide: 1.12, deep: 1.9, front: 1.35 };
/** The shade laid under them (shadeUnderSmallMonitors): how far out from their feet it reaches, and how dark it is at its darkest. */
export const SMALL_SHADE = { reach: 0.34, dark: 0.78 };

class Strand extends THREE.Curve<THREE.Vector3> {
  constructor(
    private readonly line: THREE.Curve<THREE.Vector3>,
    private readonly turn: number,
  ) {
    super();
  }
  override getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const at = this.line.getPoint(t);
    const way = this.line.getTangent(t);
    const side = new THREE.Vector3().crossVectors(way, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(side, way);
    const angle = t * 46 + this.turn;
    return target
      .copy(at)
      .addScaledVector(side, 0.028 * Math.cos(angle))
      .addScaledVector(up, 0.028 * Math.sin(angle));
  }
}

export class Machine {
  readonly group = new THREE.Group();
  private readonly crts: THREE.ShaderMaterial[] = [];
  /**
   * Everything on the machine's front that gives off light, with its colour and
   * brightness as of the last update: the three screens, the red bar that beats
   * with the pulse, the amber key, the readout, the white keys, the gauge.
   */
  readonly lamps: Lamp[] = [
    { position: new THREE.Vector3(0.45, 1.38, 1.82), light: new THREE.Color(), size: 1.1 },
    { position: new THREE.Vector3(-2.58, 1.545, 1.39), light: new THREE.Color(), size: 0.45 },
    { position: new THREE.Vector3(-1.42, 1.545, 1.39), light: new THREE.Color(), size: 0.45 },
    { position: new THREE.Vector3(-1.86, 0.62, 1.74), light: new THREE.Color(), size: 0.16 },
    { position: new THREE.Vector3(2.02, 0.5, 1.83), light: new THREE.Color(), size: 0.16 },
    { position: new THREE.Vector3(-1.42, 0.46, 1.75), light: new THREE.Color(), size: 0.25 },
    { position: new THREE.Vector3(2.56, 0.5, 1.83), light: new THREE.Color(), size: 0.3 },
    { position: new THREE.Vector3(0.5, 2.72, 1.8), light: new THREE.Color(), size: 0.6 },
  ];
  /** Where it stands on the table: the least and greatest x and z of its plinth. */
  readonly foot = { minX: -3.23, minZ: -2.73, maxX: 3.23, maxZ: 1.73 };
  private readonly fins: THREE.Group[] = [];
  private readonly gauge: THREE.MeshStandardMaterial[] = [];
  private readonly amber: THREE.MeshStandardMaterial;
  private readonly redBar: THREE.MeshStandardMaterial;
  private readonly sensorLed: THREE.MeshStandardMaterial;
  private readonly casing: THREE.MeshStandardMaterial;
  private readonly casingDark: THREE.MeshStandardMaterial;
  private readonly matte: THREE.MeshStandardMaterial;
  private readonly chrome: THREE.MeshStandardMaterial;

  constructor(tex: MachineTextures) {
    // It stands a few degrees off square (layout.ts), turned about the middle of its main screen.
    this.group.rotation.y = MACHINE.turn;
    this.group.position
      .copy(MACHINE.at)
      .sub(MACHINE.pivot.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), MACHINE.turn));
    this.group.updateMatrixWorld(true);
    // (what lights the table is wanted where it is in the room, not where it is on the machine)
    for (const lamp of this.lamps) lamp.position.applyMatrix4(this.group.matrixWorld);
    const wear = makeWearTexture();
    const scuffs = makeScuffTexture();
    // Standard (not physical/clearcoat) materials: the casing covers half the
    // frame, so its per-pixel cost decides the frame rate on integrated GPUs.
    this.casing = new THREE.MeshStandardMaterial({
      color: painted(0x2d3034),
      map: scuffs,
      // The casing is dark metal in a dim room, and shows almost nothing but
      // reflections. Bare metal in a scratch still catches whatever stray light
      // there is, so the same marks are given a faint light of their own.
      emissive: 0x242628,
      emissiveMap: scuffs,
      metalness: 0.82,
      roughness: 0.42,
      roughnessMap: wear,
    });
    this.casingDark = new THREE.MeshStandardMaterial({
      color: painted(0x111214),
      map: scuffs,
      emissive: 0x1c1d1f,
      emissiveMap: scuffs,
      metalness: 0.65,
      roughness: 0.5,
      roughnessMap: wear,
    });
    this.matte = new THREE.MeshStandardMaterial({ color: 0x050506, metalness: 0.2, roughness: 0.85 });
    this.chrome = new THREE.MeshStandardMaterial({
      color: 0x9aa0a6,
      metalness: 1,
      roughness: 0.22,
      roughnessMap: wear,
    });

    // the surface of things that have stood in a room for years: wrinkle paint, and dust on what faces up
    weather(this.casing, { grain: 0.5, dust: 0.55 });
    weather(this.casingDark, { grain: 0.6, dust: 0.6 });
    weather(this.matte, { grain: 0.25, dust: 0.5 });
    weather(this.chrome, { grain: 0, dust: 0.32 });

    this.buildBody();
    this.buildMainScreen(tex.eye);
    this.buildSmallMonitor(-2.58, tex.pulse);
    this.buildSmallMonitor(-1.42, tex.blush);
    this.shadeUnderSmallMonitors([-2.58, -1.42]);
    this.buildGauge();
    const lights = this.buildFrontPanel(tex.led);
    this.amber = lights.amber;
    this.redBar = lights.redBar;
    this.buildBellows();
    this.sensorLed = this.buildArm();
    this.mergeStatic();
    this.buildLegends();

    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      // (a shadow that is laid on, as the one under the small monitors is, throws none of its own)
      if (m.isMesh && !(m.material instanceof THREE.ShaderMaterial) && !m.userData.laidOn) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
  }

  /** Draw the casing as an old, used thing (pebbled paint, dust), or as plain painted metal: the first costs more. */
  setWeathered(on: boolean): void {
    for (const material of [this.casing, this.casingDark, this.matte, this.chrome]) weathered(material, on);
  }

  // ---------- helpers ----------
  private box(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    r = 0.04,
  ): THREE.Mesh {
    const rr = Math.min(r, Math.min(w, h, d) * 0.49);
    // small parts get fewer facets on their rounded edges: nobody can see the difference
    const segments = Math.max(w, h, d) > 1.5 ? 4 : 2;
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, segments, rr), mat);
    mesh.position.set(x, y, z);
    this.group.add(mesh);
    return mesh;
  }

  private cyl(
    r: number,
    len: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    axis: 'x' | 'y' | 'z' = 'z',
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, r > 0.1 ? 32 : 16), mat);
    if (axis === 'z') mesh.rotation.x = Math.PI / 2;
    if (axis === 'x') mesh.rotation.z = Math.PI / 2;
    mesh.position.set(x, y, z);
    this.group.add(mesh);
    return mesh;
  }

  private rod(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material): THREE.Mesh {
    const len = a.distanceTo(b);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 32), mat);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    this.group.add(mesh);
    return mesh;
  }

  /** Raised bezel made of four strips around a w x h opening. */
  private frame(
    w: number,
    h: number,
    t: number,
    depth: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
  ): void {
    this.box(w + 2 * t, t, depth, x, y + h / 2 + t / 2, z, mat, 0.03);
    this.box(w + 2 * t, t, depth, x, y - h / 2 - t / 2, z, mat, 0.03);
    this.box(t, h, depth, x - w / 2 - t / 2, y, z, mat, 0.03);
    this.box(t, h, depth, x + w / 2 + t / 2, y, z, mat, 0.03);
  }

  /**
   * Lettering silk-screened on the casing: pale, a little worn, and no larger than it would
   * be. lines: what it says. w, h: the size of the patch it is printed on.
   */
  private legend(lines: string[], x: number, y: number, z: number, w: number, h: number, bold = false): void {
    const canvas = document.createElement('canvas');
    const scale = 512 / Math.max(w, h);
    canvas.width = Math.max(8, Math.round(w * scale));
    canvas.height = Math.max(8, Math.round(h * scale));
    const g = canvas.getContext('2d')!;
    g.clearRect(0, 0, canvas.width, canvas.height);
    const size = (canvas.height / lines.length) * 0.7;
    g.font = `${bold ? '700' : '500'} ${size}px "Helvetica Neue", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#d6cfbb';
    lines.forEach((line, i) => {
      const spaced = line.split('').join('\u200a');
      g.fillText(spaced, canvas.width / 2, ((i + 0.5) * canvas.height) / lines.length, canvas.width * 0.96);
    });
    // worn: rubbed thin in places
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 26; i++) {
      g.globalAlpha = 0.12 + 0.3 * Math.random();
      g.beginPath();
      g.arc(
        Math.random() * canvas.width,
        Math.random() * canvas.height,
        (0.01 + 0.05 * Math.random()) * canvas.width,
        0,
        7,
      );
      g.fill();
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshStandardMaterial({
        map,
        transparent: true,
        opacity: 0.8,
        roughness: 0.7,
        metalness: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    mesh.position.set(x, y, z);
    this.group.add(mesh);
  }

  /** The words on the machine: its maker's plate, and what each control is. */
  private buildLegends(): void {
    if (typeof document === 'undefined') return; // (nothing to draw lettering with)
    const base = 1.7 + 0.004,
      housing = 1.75 + 0.004;
    // the maker's plate, on the dark panel above the keys
    // (its makers' name: two names joined, as such instruments' are, and nobody's that ever made one)
    this.legend(['LINDQVIST-MORROW', 'MODEL 4', 'SER 0472-B   24V 3A'], 2.385, 0.97, housing + 0.012, 0.74, 0.3, true);
    // the three keys
    this.legend(['CAL'], 2.02, 0.255, housing + 0.03, 0.26, 0.07);
    this.legend(['HOLD'], 2.38, 0.255, housing + 0.03, 0.26, 0.07);
    this.legend(['MARK'], 2.74, 0.255, housing + 0.03, 0.26, 0.07);
    // the deck on the left
    this.legend(['PWR  REC  ERR'], -2.74, 0.585, base + 0.03, 0.5, 0.05);
    this.legend(['TAPE'], -2.86, 0.52, base + 0.03, 0.2, 0.045);
    this.legend(['GAIN'], -1.78, 0.14, base + 0.03, 0.2, 0.045);
    this.legend(['BPM'], -1.42, 0.275, base + 0.03, 0.2, 0.045);
  }

  private screws(points: Array<[number, number]>, z: number): void {
    for (const [x, y] of points) this.cyl(0.028, 0.02, x, y, z, this.chrome);
  }

  private glow(color: number, intensity: number): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color: 0x0c0c0c,
      emissive: color,
      emissiveIntensity: intensity,
      roughness: 0.35,
      metalness: 0,
    });
  }

  /**
   * Fuse every fixed part that shares a material into one mesh. The machine is
   * built from over a hundred pieces; drawn separately, each costs a draw call
   * in the main pass and another in the shadow pass.
   */
  private mergeStatic(within: THREE.Object3D = this.group): void {
    this.group.updateMatrixWorld(true);
    const byMaterial = new Map<THREE.Material, THREE.Mesh[]>();
    for (const child of [...within.children]) {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) continue;
      if (![this.casing, this.casingDark, this.matte, this.chrome].includes(mesh.material as never)) continue;
      const list = byMaterial.get(mesh.material) ?? [];
      list.push(mesh);
      byMaterial.set(mesh.material, list);
    }
    for (const [material, meshes] of byMaterial) {
      // boxes come without an index and cylinders with one: merging needs them alike
      const parts = meshes.map((m) =>
        (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix),
      );
      const merged = mergeGeometries(parts, false);
      if (!merged) continue; // incompatible parts: leave them as they are
      for (const m of meshes) {
        within.remove(m);
        m.geometry.dispose();
      }
      parts.forEach((g) => g.dispose());
      within.add(new THREE.Mesh(merged, material));
    }
  }

  // ---------- parts ----------
  private buildBody(): void {
    // base slab
    this.box(...BODY.base, this.casing, 0.12);
    this.box(6.46, 0.1, 4.46, 0, 0.07, -0.5, this.casingDark, 0.04); // plinth
    // main housing
    this.box(...BODY.housing, this.casing, 0.16);
    // its shoulder: a low block, and the slope down to it from the housing's top
    this.box(...BODY.shoulder, this.casing, 0.12);
    {
      const [w, h, d, x, , z] = BODY.shoulder;
      const slope = new THREE.Shape();
      slope.moveTo(x - w / 2 - 0.1, h - 0.1);
      slope.lineTo(x + w / 2 - 0.03, h - 0.1);
      slope.lineTo(x + w / 2 - 0.03, h + 0.04);
      slope.lineTo(x - w / 2, SHOULDER.from);
      slope.lineTo(x - w / 2 - 0.1, SHOULDER.from);
      slope.closePath();
      const wedge = new THREE.Mesh(
        new THREE.ExtrudeGeometry(slope, { depth: d - 0.06, bevelEnabled: false }).toNonIndexed(),
        this.casing,
      );
      wedge.position.z = z - d / 2 + 0.03;
      this.group.add(wedge);
    }
    // the block behind the small monitors, and the keys on top of it: three small, and a long one
    this.box(...BODY.keys, this.casingDark, 0.07);
    {
      const [, h, , x, y, z] = BODY.keys;
      const top = y + h / 2;
      for (let i = 0; i < 3; i++)
        this.box(0.42, 0.07, 0.36, x - 0.7 + i * 0.56, top + 0.02, z - 0.22, this.matte, 0.025);
      this.box(0.7, 0.07, 0.36, x + 0.6, top + 0.02, z + 0.28, this.matte, 0.025);
    }
    this.box(...BODY.top, this.casingDark, 0.05); // top plate
    this.box(...BODY.cap, this.casing, 0.04);
    // ribs under the main screen
    for (let i = 0; i < 5; i++) this.box(2.5, 0.028, 0.05, 0.45, 0.14 + i * 0.058, 1.76, this.chrome, 0.012);
    // the deck the small monitors stand on
    this.box(...BODY.deck, this.casingDark, 0.08);

    // side latches on the housing
    this.box(0.05, 0.5, 0.14, -0.86, 2.2, 0.9, this.chrome, 0.02);
    this.box(0.05, 0.5, 0.14, -0.86, 2.2, 0.1, this.chrome, 0.02);
    // seam strips
    this.box(2.72, 0.02, 2.67, 0.5, 2.46, 0.425, this.matte, 0.008);
    this.box(6.42, 0.018, 4.42, 0, 0.82, -0.5, this.matte, 0.008);
  }

  private buildMainScreen(eye: THREE.Texture): void {
    const x = 0.45,
      y = 1.38,
      w = MAIN_SCREEN.wide,
      h = MAIN_SCREEN.tall;
    // (the panel it is set in is as wide as it was: the glass is narrower, with more of the panel to either side)
    this.box(2.3 + 0.34, h + 0.34, 0.1, x, y, 1.76, this.matte, 0.05);
    this.frame(w + 0.06, h + 0.06, 0.15, 0.2, x, y, 1.79, this.casingDark);
    const mat = createCrtMaterial(eye, {
      lines: 330,
      gain: 1.5,
      curve: 0.075,
      noise: 0.028,
      tint: 0xf2ffe4,
      contrast: 1.22,
      bleach: 0.7,
      static: 0.42,
      roll: 1,
    });
    this.crts.push(mat);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    screen.position.set(x, y, 1.815);
    this.group.add(screen);
    this.screws(
      [
        [x - 1.28, y + 1.0],
        [x + 1.28, y + 1.0],
        [x - 1.28, y - 1.0],
        [x + 1.28, y - 1.0],
      ],
      1.895,
    );
  }

  /**
   * The shade under the two small monitors, where they stand on the base: laid on, and always the same.
   * (They stand on the front of the base with a ledge of it before them, and their lower edges are rounded.
   * The window's light came along that ledge and under those edges, with nothing to stop it, and the pair
   * of them seemed to hang a little above what they stood on. The room's own shadows are too coarse to
   * find a gap that narrow.) It is darkest right under their edges, and gone a hand's breadth out.
   */
  private shadeUnderSmallMonitors(across: readonly number[]): void {
    if (typeof document === 'undefined') return;
    const { wide, deep, front } = SMALL_MONITOR;
    const base = BODY.base;
    const top = base[4] + base[1] / 2;
    // the patch of the base's top it lies on: round the pair of them, and no further forward than the base goes
    const reach = SMALL_SHADE.reach;
    const x0 = Math.min(...across) - wide / 2 - reach,
      x1 = Math.max(...across) + wide / 2 + reach;
    const z0 = front - deep - reach,
      z1 = Math.min(front + reach, base[5] + base[2] / 2 - 0.02);
    const canvas = document.createElement('canvas');
    const px = 96;
    canvas.width = Math.round((x1 - x0) * px);
    canvas.height = Math.round((z1 - z0) * px);
    const g = canvas.getContext('2d');
    if (!g) return;
    const image = g.createImageData(canvas.width, canvas.height);
    for (let j = 0; j < canvas.height; j++)
      for (let i = 0; i < canvas.width; i++) {
        const x = x0 + ((i + 0.5) / canvas.width) * (x1 - x0),
          z = z0 + ((j + 0.5) / canvas.height) * (z1 - z0);
        // how far this place is from the nearest of the two, measured from its foot's edge
        let away = Infinity;
        for (const cx of across) {
          const dx = Math.max(Math.abs(x - cx) - wide / 2, 0),
            dz = Math.max(z - front, front - deep - z, 0);
          away = Math.min(away, Math.hypot(dx, dz));
        }
        const dark = (1 - THREE.MathUtils.smoothstep(away, 0, reach)) ** 1.6;
        image.data.set([255 * dark, 255 * dark, 255 * dark, 255], 4 * (j * canvas.width + i));
      }
    g.putImageData(image, 0, 0);
    const shade = new THREE.Mesh(
      new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        alphaMap: new THREE.CanvasTexture(canvas),
        transparent: true,
        opacity: SMALL_SHADE.dark,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    shade.position.set((x0 + x1) / 2, top + 0.003, (z0 + z1) / 2);
    shade.userData.laidOn = true;
    shade.renderOrder = 1;
    this.group.add(shade);
  }

  private buildSmallMonitor(x: number, map: THREE.Texture): void {
    const y = 1.525,
      front = SMALL_MONITOR.front;
    this.box(SMALL_MONITOR.wide, 1.05, SMALL_MONITOR.deep, x, y, front - 0.95, this.casingDark, 0.07);
    // a push-button on top of it, in the middle, sitting on the casing (and a little way into it)
    const top = y + 1.05 / 2,
      middle = front - 0.95;
    this.box(0.42, 0.22, 0.42, x, top + 0.1, middle, this.casingDark, 0.05);
    this.box(0.3, 0.03, 0.3, x, top + 0.22, middle, this.chrome, 0.012);
    const w = 0.84,
      h = 0.66;
    this.box(w + 0.14, h + 0.14, 0.06, x, y + 0.02, front, this.matte, 0.03);
    this.frame(w + 0.03, h + 0.03, 0.075, 0.14, x, y + 0.02, front + 0.03, this.casingDark);
    const mat = createCrtMaterial(map, {
      lines: 150,
      gain: 1.25,
      curve: 0.11,
      noise: 0.07,
      soft: 0.003,
      tint: 0xd8ffff,
      static: 0.35,
      triads: 190,
    });
    this.crts.push(mat);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    screen.position.set(x, y + 0.02, front + 0.034);
    this.group.add(screen);
  }

  private buildGauge(): void {
    const cx = 0.5,
      y = 2.72,
      z = 1.76;
    this.box(1.62, 0.2, 0.05, cx, y, z, this.matte, 0.02);
    this.frame(1.5, 0.11, 0.03, 0.06, cx, y, z + 0.02, this.chrome);
    for (let i = 0; i < 16; i++) {
      const mat = this.glow(i < 11 ? 0x35ff5a : 0xff2a1a, 0.04);
      this.gauge.push(mat);
      this.box(0.066, 0.07, 0.02, cx - 0.69 + i * 0.092, y, z + 0.03, mat, 0.008);
    }
  }

  private buildFrontPanel(led: THREE.Texture): {
    amber: THREE.MeshStandardMaterial;
    redBar: THREE.MeshStandardMaterial;
  } {
    const z = 1.7;
    // left control panel on the base
    this.box(2.15, 0.74, 0.05, -2.02, 0.48, z, this.matte, 0.03);
    this.frame(2.12, 0.72, 0.03, 0.07, -2.02, 0.48, z + 0.01, this.chrome);
    const dots: Array<[number, number]> = [
      [-2.9, 0x2a6cff],
      [-2.74, 0xff2a1a],
      [-2.58, 0xff2a1a],
    ];
    for (const [bx, col] of dots) {
      this.cyl(0.062, 0.03, bx, 0.7, z + 0.035, this.chrome);
      this.cyl(0.045, 0.05, bx, 0.7, z + 0.04, this.glow(col, 0.5));
    }
    const redBar = this.glow(0xff2412, 3.2);
    this.box(0.34, 0.1, 0.03, -1.86, 0.62, z + 0.03, redBar, 0.012);
    // LED readout
    this.box(0.7, 0.26, 0.04, -1.42, 0.46, z + 0.02, this.casingDark, 0.02);
    const ledMat = new THREE.MeshBasicMaterial({ map: led, toneMapped: false });
    ledMat.color.setScalar(2.4);
    const ledMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.2), ledMat);
    ledMesh.position.set(-1.42, 0.46, z + 0.045);
    this.group.add(ledMesh);
    // tape slot, knob, toggle
    const gloss = new THREE.MeshStandardMaterial({ color: 0x08090a, roughness: 0.1, metalness: 0.4 });
    this.box(1.12, 0.2, 0.03, -2.46, 0.36, z + 0.03, gloss, 0.012);
    this.box(0.8, 0.02, 0.02, -2.46, 0.36, z + 0.05, this.chrome, 0.008);
    this.cyl(0.085, 0.09, -1.78, 0.27, z + 0.06, this.casingDark);
    this.cyl(0.02, 0.1, -1.78, 0.32, z + 0.07, this.chrome);
    this.box(0.07, 0.16, 0.05, -1.3, 0.25, z + 0.04, this.chrome, 0.015);

    // three square keys right of the main screen, on the face of the housing's shoulder, with the maker's plate above
    const amber = this.glow(0xffb040, 2.6);
    const white = new THREE.MeshStandardMaterial({
      color: 0xd9d4c6,
      emissive: 0xfff3da,
      emissiveIntensity: 0.22,
      roughness: 0.5,
    });
    const hz = 1.76;
    this.box(1.12, 0.42, 0.05, 2.38, 0.5, hz, this.matte, 0.02);
    this.box(0.28, 0.28, 0.07, 2.02, 0.5, hz + 0.03, amber, 0.03);
    this.box(0.28, 0.28, 0.07, 2.38, 0.5, hz + 0.03, white, 0.03);
    this.box(0.28, 0.28, 0.07, 2.74, 0.5, hz + 0.03, white, 0.03);
    this.screws(
      [
        [1.95, 1.14],
        [2.82, 1.14],
        [1.95, 0.8],
        [2.82, 0.8],
      ],
      hz,
    );
    this.box(0.94, 0.4, 0.02, 2.385, 0.97, hz - 0.005, this.casingDark, 0.008);
    return { amber, redBar };
  }

  private buildBellows(): void {
    this.box(...BODY.bellows, this.casingDark, 0.1);
    const finMat = new THREE.MeshStandardMaterial({ color: 0x0c0c0d, metalness: 0.6, roughness: 0.3 });
    for (let i = 0; i < 6; i++) {
      const hinge = new THREE.Group();
      hinge.position.set(3.1, 3.14 + i * 0.02, -1.75);
      const len = 2.55 - i * 0.07;
      const fin = new THREE.Mesh(new RoundedBoxGeometry(len, 0.045, 1.8 - i * 0.05, 3, 0.02), finMat);
      fin.position.x = -len / 2;
      hinge.add(fin);
      this.group.add(hinge);
      this.fins.push(hinge);
    }
    this.cyl(0.07, 1.9, 3.1, 3.14, -1.75, this.chrome, 'z');
  }

  private buildArm(): THREE.MeshStandardMaterial {
    const a = new THREE.Vector3(...ARM.foot);
    const e = new THREE.Vector3(...ARM.elbow);
    // The lens is held out over the right-hand end of the table, to the subject's eye (see layout.ts).
    const h = this.group.worldToLocal(LENS.clone());
    // The hinge on the base's corner: a bracket, and the link's own pin through it.
    this.box(0.16, 0.5, 0.62, a.x - 0.05, a.y + 0.16, a.z, this.casingDark, 0.04);
    // Everything from here on swings on that hinge (see follow); and from the thinner tube on, it slides.
    const swingsFrom = this.group.children.length;
    // The link: a flat bar of bright metal from the hinge to the elbow, a pin through each end of it.
    const along = e.clone().sub(a);
    const link = new THREE.Mesh(new RoundedBoxGeometry(along.length() + 0.36, 0.34, 0.07, 3, 0.03), this.chrome);
    link.position.copy(a).add(e).multiplyScalar(0.5);
    // (flat side out to the right, toward the subject: its length along the arm, its width in the upright plane the arm lies in)
    const out = new THREE.Vector3().crossVectors(along, new THREE.Vector3(0, 1, 0)).normalize();
    const across = new THREE.Vector3().crossVectors(out, along).normalize();
    link.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along.clone().normalize(), across, out));
    this.group.add(link);
    for (const end of [a, e]) {
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.13, 32), this.matte);
      pin.position.copy(end);
      pin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), out);
      const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.17, 20), this.chrome);
      boss.position.copy(end);
      boss.quaternion.copy(pin.quaternion);
      this.group.add(pin, boss);
    }
    // The rod, in one line with the link: a tube out of the elbow's clamp, and a thinner one out of that.
    const toHead = h.clone().sub(e);
    const clamp = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.26, 0.2, 3, 0.04), this.casingDark);
    clamp.position.copy(e).addScaledVector(toHead, 0.06);
    clamp.quaternion.copy(link.quaternion);
    this.group.add(clamp);
    // (The rod stops at the block that carries the head: see below.)
    const toHeadWay = toHead.clone().normalize();
    const block = h.clone().addScaledVector(toHeadWay, -SENSOR.block);
    const join = e.clone().lerp(block, 0.5);
    this.rod(e, join, ARM.upright, this.chrome);
    this.rod(join.clone().addScaledVector(toHead, -0.03), join.clone().addScaledVector(toHead, 0.03), 0.11, this.matte);
    const slidesFrom = this.group.children.length;
    // (the thinner tube goes back down inside the other, as far as it has to come out of it)
    this.rod(join.clone().addScaledVector(toHeadWay, -ARM_FOLLOWS.out - 0.02), block, ARM.reach, this.chrome);
    // The block: dark, chunky, with a ribbed band round its lower part where the rod goes up into it.
    {
      const stands = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), toHeadWay);
      const body = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.44, 0.4, 3, 0.05), this.casingDark);
      body.position.copy(block).addScaledVector(toHeadWay, 0.12);
      body.quaternion.copy(stands);
      const cap = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.14, 0.32, 3, 0.04), this.matte);
      cap.position.copy(block).addScaledVector(toHeadWay, 0.38);
      cap.quaternion.copy(stands);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.22, 0.2, 28), this.matte);
      band.position.copy(block).addScaledVector(toHeadWay, -0.16);
      band.quaternion.copy(stands);
      this.group.add(body, cap, band);
      for (let k = 0; k < 18; k++) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.17, 0.05), this.casingDark);
        const round = (k / 18) * 2 * Math.PI;
        rib.position
          .set(Math.cos(round) * 0.24, -0.16, Math.sin(round) * 0.24)
          .applyQuaternion(stands)
          .add(block);
        rib.quaternion
          .copy(stands)
          .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -round));
        this.group.add(rib);
      }
      // the sleeve the rod goes into, under the band
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.085, 0.16, 20), this.casingDark);
      sleeve.position.copy(block).addScaledVector(toHeadWay, -0.32);
      sleeve.quaternion.copy(stands);
      this.group.add(sleeve);
    }
    // Its lead: out of the underside of the block beside the rod, hanging in a slack curve, and in at the
    // side of the bellows' box. (It is hung afresh whenever the arm moves: see hangLead.)
    const leadFrom = new THREE.Object3D();
    leadFrom.position
      .copy(block)
      .addScaledVector(toHeadWay, -0.2)
      .add(new THREE.Vector3(-0.12, 0, -0.1));
    this.group.add(leadFrom);
    // The sensor head. A flat dark plate, face on to the subject, with a round opening through it. One
    // side of the plate and its top are whole; on the other side it is cut away, and there a ring
    // carries on round the opening and stops short, open at the lower front. In the opening hangs the
    // lens: a small ball of dark glass in a pale ring, held by thin spokes. (It was a bare ball on a stem.)
    const head = new THREE.Group();
    head.position.copy(h);
    {
      // (its own frame: z at the subject's eye, y up the plate, x across it)
      const at = this.group.worldToLocal(SUBJECT.clone()).sub(h).normalize();
      const across = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), at).normalize();
      const up = new THREE.Vector3().crossVectors(at, across);
      head.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, up, at));
    }
    head.scale.setScalar(SENSOR.scale);
    this.group.add(head);
    head.updateMatrix();
    // (the whole side of the plate is the side the block is on)
    const blockInHead = block.clone().applyMatrix4(head.matrix.clone().invert());
    const plate = new THREE.Group();
    plate.rotation.y = blockInHead.x > 0 ? Math.PI : 0;
    head.add(plate);
    plate.updateMatrix();
    const { hole, plate: half, thick } = SENSOR;
    {
      // the plate's outline (its whole side to the left as it is drawn here): round the opening where it is cut away
      const leaves = Math.atan2(-Math.sqrt(hole * hole - 0.0025), -0.05); // where the outline comes on to the opening, below
      const outline = new THREE.Shape()
        .moveTo(-half, -half)
        .lineTo(-0.05, -half)
        .lineTo(-0.05, hole * Math.sin(leaves))
        .absarc(0, 0, hole, leaves, 0.35, true)
        .lineTo(half, 0.2)
        .lineTo(half, half)
        .lineTo(-half, half)
        .closePath();
      const slab = new THREE.Mesh(
        new THREE.ExtrudeGeometry(outline, {
          depth: thick,
          bevelEnabled: true,
          bevelSize: 0.012,
          bevelThickness: 0.012,
          bevelSegments: 2,
          curveSegments: 48,
        }),
        this.casingDark,
      );
      slab.position.z = -thick / 2;
      plate.add(slab);
      // the ring that carries on round the opening where the plate is cut away: from the plate's corner, down and round
      const ring = new THREE.Mesh(new THREE.TorusGeometry(hole + 0.05, 0.04, 10, 40, 1.75), this.matte);
      ring.rotation.z = 0.42 - 1.75;
      plate.add(ring);
      const tip = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.2, 0.1, 2, 0.02), this.matte);
      tip.position.set(Math.cos(0.42 - 1.75) * (hole + 0.05), Math.sin(0.42 - 1.75) * (hole + 0.05), 0);
      tip.rotation.z = 0.42 - 1.75;
      plate.add(tip);
      // teeth along the opening's edge, on the plate's whole side, low
      for (let k = 0; k < 16; k++) {
        const round = 2.55 + (k / 15) * 1.9;
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.035, thick + 0.03), this.matte);
        tooth.position.set(Math.cos(round) * (hole - 0.015), Math.sin(round) * (hole - 0.015), 0);
        tooth.rotation.z = round;
        plate.add(tooth);
      }
      // along its top: blocks, and a small loop of a handle
      for (const [x, w] of [
        [-0.46, 0.2],
        [-0.16, 0.26],
        [0.2, 0.3],
      ]) {
        const tab = new THREE.Mesh(new RoundedBoxGeometry(w, 0.09, thick * 0.9, 2, 0.015), this.matte);
        tab.position.set(x, half + 0.035, 0);
        plate.add(tab);
      }
      for (const x of [0.1, 0.36]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.16, 0.035), this.matte);
        post.position.set(x, half + 0.15, 0);
        plate.add(post);
      }
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.295, 0.035, 0.035), this.matte);
      bar.position.set(0.23, half + 0.235, 0);
      plate.add(bar);
      // a strip let into its face, down the whole side
      const strip = new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.5, 0.03, 2, 0.01), this.chrome);
      strip.position.set(-half + 0.1, 0.25, thick / 2);
      plate.add(strip);
      // The foot under its whole side, and the short shaft from the block that carries it.
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.075, 0.24, 20), this.casingDark);
      foot.position.set(-half + 0.2, -half - 0.09, 0);
      plate.add(foot);
      const footAt = new THREE.Vector3(-half + 0.2, -half - 0.12, 0)
        .applyMatrix4(plate.matrix)
        .applyMatrix4(head.matrix);
      this.rod(block.clone().addScaledVector(toHeadWay, 0.2), footAt, 0.055, this.chrome);
    }
    const glass = new THREE.MeshStandardMaterial({
      color: 0x05080a,
      roughness: 0.03,
      metalness: 1,
      envMapIntensity: 1.6,
    });
    // The lens, in the middle of the opening: the ball, the pale ring round it, a dark rim, and the housing behind.
    const ball = new THREE.Mesh(new THREE.SphereGeometry(SENSOR.ball, 40, 28), glass);
    ball.position.z = 0.05;
    const pale = new THREE.Mesh(
      new THREE.TorusGeometry(SENSOR.ball + 0.035, 0.04, 12, 40),
      new THREE.MeshStandardMaterial({ color: 0xd6cfbc, roughness: 0.55, metalness: 0 }),
    );
    pale.position.z = 0.04;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(SENSOR.ball + 0.09, 0.035, 12, 40), this.casingDark);
    rim.position.z = 0.02;
    const housing = new THREE.Mesh(
      new THREE.CylinderGeometry(SENSOR.ball + 0.1, SENSOR.ball + 0.06, 0.2, 12),
      this.casingDark,
    );
    housing.rotation.x = Math.PI / 2;
    housing.position.z = -0.06;
    head.add(ball, pale, rim, housing);
    // the spokes that hold it: up to the plate, and down to the plate's whole side, and across to the ring
    {
      const inPlate = (round: number, far: number) =>
        new THREE.Vector3(Math.cos(round) * far, Math.sin(round) * far, -0.02).applyMatrix4(plate.matrix);
      for (const [round, far] of [
        [Math.PI / 2, hole + 0.03],
        [3.85, hole + 0.03],
        [-0.45, hole + 0.05],
      ]) {
        const from = inPlate(round, SENSOR.ball + 0.07);
        const to = inPlate(round, far);
        const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, from.distanceTo(to), 8), this.matte);
        spoke.position.copy(from).add(to).multiplyScalar(0.5);
        spoke.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
        head.add(spoke);
      }
    }
    const ledMat = this.glow(0xff2412, 3);
    const ledDot = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), ledMat);
    // (on the back of the plate, which is the side the examiner sees)
    ledDot.position.set(0.4, 0.42, -thick / 2 - 0.01).applyMatrix4(plate.matrix);
    // Its lamp: on the lens's rim, low, where it lights the eye from below.
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.04, 16, 12), this.glow(0xffdca0, 3.5));
    lamp.position.set(0, -(SENSOR.ball + 0.09), 0.05);
    head.add(ledDot, lamp);

    // The arm is hinged, and its rod is one tube in another: so it can go some of the way after an eye
    // that has left its place (follow). What swings is put on the hinge, and what slides is put on that.
    const moving = this.group.children.slice(swingsFrom);
    const sliding = new Set(this.group.children.slice(slidesFrom));
    this.arm.position.copy(a);
    this.group.add(this.arm);
    this.arm.add(this.reach);
    this.group.updateMatrixWorld(true);
    for (const part of moving) (sliding.has(part) ? this.reach : this.arm).attach(part);
    for (const part of [...this.arm.children, ...this.reach.children]) part.updateMatrix();
    this.mergeStatic(this.arm);
    this.mergeStatic(this.reach);
    // (and the head on the end of it, and what holds the head: each turns as one thing, and is made of two dozen)
    fuseWithin(this.reach, { deep: true, leave: (m) => m.parent === this.reach });
    this.armAlong.copy(toHeadWay);
    // (the hinge's pin lies level, square to the arm: turned about it one way, the arm comes up)
    this.armPin.copy(out);
    if (toHeadWay.clone().applyAxisAngle(out, 0.1).y < toHeadWay.y) this.armPin.negate();
    this.armHead = head;
    this.armHeadWas.copy(head.quaternion);
    this.leadFrom = leadFrom;
    this.group.add(this.lead);
    this.hangLead();
    return ledMat;
  }

  // ---------- the arm, going after an eye that has left its place ----------
  private readonly arm = new THREE.Group();
  private readonly reach = new THREE.Group();
  private readonly lead = new THREE.Group();
  private readonly armAlong = new THREE.Vector3();
  private readonly armPin = new THREE.Vector3();
  private armHead: THREE.Object3D | undefined;
  private readonly armHeadWas = new THREE.Quaternion();
  private leadFrom: THREE.Object3D | undefined;
  private armLift = 0;

  /** Hang the lead from where the block is now to the side of the bellows' box, in a slack curve. */
  private hangLead(): void {
    if (!this.leadFrom) return;
    this.group.updateMatrixWorld(true);
    const from = this.group.worldToLocal(this.leadFrom.getWorldPosition(new THREE.Vector3()));
    const [w, hh, , bx, by, bz] = BODY.bellows;
    const into = new THREE.Vector3(bx + w / 2, by + hh * 0.2, bz - 0.2);
    const hangs = from
      .clone()
      .lerp(into, 0.55)
      .add(new THREE.Vector3(0.45, -0.75, 0.1));
    const lead = new THREE.CatmullRomCurve3([
      from,
      from
        .clone()
        .lerp(hangs, 0.45)
        .add(new THREE.Vector3(0.2, 0.1, -0.1)),
      hangs,
      into.clone().add(new THREE.Vector3(0.3, -0.05, 0)),
      into,
    ]);
    for (const old of [...this.lead.children]) {
      (old as THREE.Mesh).geometry.dispose();
      this.lead.remove(old);
    }
    // (two leads twisted together, as it is on the thing itself)
    for (const turn of [0, Math.PI]) {
      const strand = new Strand(lead, turn);
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(strand, 160, 0.024, 6), this.matte);
      mesh.castShadow = mesh.receiveShadow = true;
      this.lead.add(mesh);
    }
  }

  /**
   * Send the lens after an eye that has left its place: the subject has got up, and the machine's
   * arm goes after them as far as it is made to. lift: how far it has gone, 0 (where it is kept, at
   * a seated subject's eye) .. 1 (as far as it goes: swung up on its hinge, its inner tube run out).
   * eye: where the eye is now, in the room; the head at the end of the arm is turned to it.
   * Returns where the lens then is, in the room.
   */
  follow(lift: number, eye: THREE.Vector3, into = new THREE.Vector3()): THREE.Vector3 {
    const to = THREE.MathUtils.clamp(lift, 0, 1);
    const head = this.armHead;
    if (!head) return into.copy(LENS);
    const moved = Math.abs(to - this.armLift) > 1e-4;
    if (moved) {
      this.armLift = to;
      this.arm.quaternion.setFromAxisAngle(this.armPin, ARM_FOLLOWS.swing * to);
      this.reach.position.copy(this.armAlong).multiplyScalar(ARM_FOLLOWS.out * to);
    }
    if (to > 0 || moved) {
      // the head, turned on its shaft to look at the eye (at rest it is as it was built: looking at the chair)
      head.quaternion.copy(this.armHeadWas);
      if (to > 0) {
        this.group.updateMatrixWorld(true);
        const parent = head.parent!;
        const at = parent.worldToLocal(eye.clone()).sub(head.position).normalize();
        // (straight up in the room, as the arm has it now that it has swung)
        const upright = new THREE.Vector3(0, 1, 0).applyQuaternion(
          parent.getWorldQuaternion(new THREE.Quaternion()).invert(),
        );
        const across = new THREE.Vector3().crossVectors(upright, at).normalize();
        const up = new THREE.Vector3().crossVectors(at, across);
        const looks = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, up, at));
        head.quaternion.slerp(looks, Math.min(1, to * 4));
      }
      if (moved) this.hangLead();
    }
    this.group.updateMatrixWorld(true);
    return head.getWorldPosition(into);
  }

  private signal = 1;
  private signalTarget = 1;
  /** Whether there is an eye in front of the lens. Without one the main screen shows snow. */
  setSignal(on: boolean): void {
    this.signalTarget = on ? 1 : 0;
  }

  /** Give the tubes' glass the room to mirror, at its present brightness. */
  setSurroundings(room: THREE.Texture | null, strength: number): void {
    for (const m of this.crts) mirrorRoom(m, room, strength);
  }

  /** Draw the tubes as real ones (a broadcast picture on stripes of phosphor) or as ideal screens. */
  setTubeStyle(style: TubeStyle): void {
    for (const m of this.crts) m.uniforms.uPhosphor.value = style === 'crt' ? 1 : 0;
  }

  /**
   * The knobs on the set: how the main screen's picture is turned up or down, and coloured. (For the debug
   * panel: a look is found by trying.) all: the two small screens as well.
   */
  setScreenLook(
    look: { brightness: number; contrast: number; colour: number; black: number; cast: [number, number, number] },
    all = false,
  ): void {
    this.crts.forEach((m, i) => {
      const own = all || i === 0;
      (m.uniforms.uSet.value as THREE.Vector4).set(
        own ? look.brightness : 1,
        own ? look.contrast : 1,
        own ? look.colour : 1,
        own ? look.black : 0,
      );
      (m.uniforms.uCast.value as THREE.Vector3).fromArray(own ? look.cast : [1, 1, 1]);
    });
  }

  /** The main screen's tube, for the debug panel to turn its other knobs (scan lines, noise, and so on). */
  get eyeScreen(): THREE.ShaderMaterial {
    return this.crts[0];
  }

  /** The eye feed is a camera: its exposure lags changes in light, and its focus hunts. */
  setEyeCamera(gain: number, softness: number): void {
    const u = this.crts[0].uniforms;
    u.uGain.value = gain;
    u.uSoft.value = softness;
  }

  // ---------- animation ----------
  update(time: number, bio: Biometrics): void {
    for (const m of this.crts) m.uniforms.uTime.value = time;
    // the picture drops out in a few frames and comes back as quickly
    this.signal += (this.signalTarget - this.signal) * 0.25;
    this.crts[0].uniforms.uSignal.value = this.signal;
    // bellows breathe with the subject
    const spread = 0.045 + 0.075 * bio.breath;
    this.fins.forEach((f, i) => {
      f.rotation.z = -(i + 0.4) * spread;
    });
    // response gauge
    const level = bio.response * 16;
    this.gauge.forEach((m, i) => {
      const on = THREE.MathUtils.clamp(level - i + 1, 0, 1);
      const idle = i < 2 ? 1 : 0;
      m.emissiveIntensity = 0.04 + 3.4 * Math.max(on, idle);
    });
    // the amber key flashes when a question lands, so the gap to the response can be seen
    this.amber.emissiveIntensity = 0.5 + 5.5 * bio.stimulusFlash;
    const beat = bio.heartPhase > 0.27 && bio.heartPhase < 0.4 ? 1 : 0;
    this.redBar.emissiveIntensity = 2.2 + 2.0 * beat;
    this.sensorLed.emissiveIntensity = 1.5 + 2.5 * (0.5 + 0.5 * Math.sin(time * 3.0));

    // what all of that throws on the table
    const flicker = 0.97 + 0.03 * Math.sin(time * 53.0);
    const [screen, pulse, flush, bar, key, readout, keys, gauge] = this.lamps;
    screen.light.setRGB(0.66, 0.92, 0.52).multiplyScalar(7.5 * flicker);
    pulse.light.setRGB(0.45, 0.86, 0.92).multiplyScalar(1.5 * flicker);
    flush.light.copy(pulse.light);
    bar.light.setRGB(1, 0.1, 0.04).multiplyScalar(0.16 * this.redBar.emissiveIntensity);
    key.light.setRGB(1, 0.6, 0.15).multiplyScalar(0.14 * this.amber.emissiveIntensity);
    readout.light.setRGB(1, 0.1, 0.05).multiplyScalar(0.22);
    keys.light.setRGB(1, 0.95, 0.85).multiplyScalar(0.12);
    let green = 0,
      red = 0;
    this.gauge.forEach((m, i) => {
      if (i < 11) green += m.emissiveIntensity;
      else red += m.emissiveIntensity;
    });
    gauge.light.setRGB(0.2 * green + red, green + 0.16 * red, 0.35 * green + 0.1 * red).multiplyScalar(0.05);
  }
}
