import * as THREE from 'three';
import { ASHTRAY } from './layout';

// What years of use have done to the table top.
//
// A polished table that people work at is never clean varnish from edge to
// edge. It is scratched, mostly the way things are pushed and pulled across it;
// there are rings where cups stood wet; fingers have smeared it; and where
// nobody reaches, dust lies on it. None of that changes the colour of the wood
// much. What it changes is the shine: every mark is a place where the varnish
// no longer mirrors the room, and it is against the room's reflection that the
// marks are seen.
//
// It is drawn once, as one picture of the part of the table the examiner can
// see: red the scratches, green the dull film (dust, smears), blue the rings.

/** The part of the table the picture covers: from x, z, so far each way (in the room's units). */
export const WORN = { x: -7, z: -5, span: 14 };

/** The marks on the table top, as a picture laid over WORN. size: how many pixels across. */
export function makeWear(size = 2048): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, size, size);
  let seed = 20491;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const between = (lo: number, hi: number) => lo + (hi - lo) * random();
  const unit = size / WORN.span; // pixels to a unit of the room
  const px = (x: number) => (x - WORN.x) * unit,
    pz = (z: number) => (z - WORN.z) * unit;
  g.globalCompositeOperation = 'lighter';

  // ---- dust: a film in soft patches, thick at the back and the sides, thin where the work is done ----
  const worked = (x: number, z: number) =>
    Math.exp(-(((x - 0.5) / 3.6) ** 2) - ((z - 5) / 3.2) ** 2) +
    0.8 * Math.exp(-(((x - ASHTRAY.x) / 1.1) ** 2) - ((z - ASHTRAY.z) / 1.1) ** 2);
  for (let i = 0; i < 2600; i++) {
    const x = between(WORN.x, WORN.x + WORN.span),
      z = between(WORN.z, WORN.z + WORN.span);
    if (random() < Math.min(0.92, worked(x, z))) continue;
    const r = between(0.12, 0.55) * unit;
    const patch = g.createRadialGradient(px(x), pz(z), 0, px(x), pz(z), r);
    patch.addColorStop(0, `rgba(0,255,0,${between(0.03, 0.1).toFixed(3)})`);
    patch.addColorStop(1, 'rgba(0,255,0,0)');
    g.fillStyle = patch;
    g.fillRect(px(x) - r, pz(z) - r, 2 * r, 2 * r);
  }
  // a hand has been drawn through it here and there
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 7; i++) {
    const x = between(-4.5, 5),
      z = between(1.5, 7);
    g.strokeStyle = `rgba(0,0,0,${between(0.5, 0.9).toFixed(2)})`;
    g.lineWidth = between(0.35, 0.8) * unit;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(px(x), pz(z));
    g.quadraticCurveTo(
      px(x + between(-1, 1)),
      pz(z + between(-0.6, 0.6)),
      px(x + between(-2.2, 2.2)),
      pz(z + between(-1, 1)),
    );
    g.stroke();
  }
  g.globalCompositeOperation = 'lighter';
  // smears: where fingers and the heel of a hand have rested
  for (let i = 0; i < 26; i++) {
    const x = between(-4, 5.2),
      z = between(2.2, 7.5);
    g.save();
    g.translate(px(x), pz(z));
    g.rotate(between(0, Math.PI));
    g.scale(1, between(0.35, 0.7));
    const r = between(0.08, 0.3) * unit;
    const smear = g.createRadialGradient(0, 0, 0, 0, 0, r);
    smear.addColorStop(0, `rgba(0,255,0,${between(0.1, 0.3).toFixed(2)})`);
    smear.addColorStop(1, 'rgba(0,255,0,0)');
    g.fillStyle = smear;
    g.fillRect(-r, -r, 2 * r, 2 * r);
    g.restore();
  }
  // specks: single grains of dust and ash, which the light picks out one by one
  for (let i = 0; i < 5200; i++) {
    const x = between(WORN.x, WORN.x + WORN.span),
      z = between(WORN.z, WORN.z + WORN.span);
    const a = between(0.25, 0.9) * (1 - 0.7 * Math.min(1, worked(x, z)));
    g.fillStyle = `rgba(${Math.round(150 * a)},${Math.round(255 * a)},0,1)`;
    const s = random() < 0.12 ? 2 : 1;
    g.fillRect(px(x), pz(z), s, s);
  }

  // ---- scratches: fine, mostly the way things are slid to and fro, crowded where the work is done ----
  g.lineCap = 'round';
  for (let i = 0; i < 520; i++) {
    let x = between(WORN.x, WORN.x + WORN.span),
      z = between(WORN.z, WORN.z + WORN.span);
    // (most are where the work is)
    if (random() < 0.6) {
      x = 0.5 + 3.4 * (random() + random() - 1);
      z = 4.6 + 2.8 * (random() + random() - 1);
    }
    const long = random() < 0.1;
    const length = (long ? between(0.9, 2.6) : between(0.04, 0.45)) * unit;
    const heading = random() < 0.62 ? Math.PI / 2 + between(-0.45, 0.45) : between(0, Math.PI);
    const dx = Math.cos(heading) * length,
      dz = Math.sin(heading) * length;
    const bow = between(-0.12, 0.12) * length;
    g.strokeStyle = `rgba(255,0,0,${(long ? between(0.06, 0.2) : between(0.08, 0.4)).toFixed(2)})`;
    g.lineWidth = random() < 0.04 ? between(1.3, 2.0) : between(0.5, 0.9);
    g.beginPath();
    g.moveTo(px(x) - dx / 2, pz(z) - dz / 2);
    g.quadraticCurveTo(px(x) - (dz / length) * bow, pz(z) + (dx / length) * bow, px(x) + dx / 2, pz(z) + dz / 2);
    g.stroke();
  }

  // ---- rings: where a cup stood wet, and where the ashtray used to be kept ----
  const rings: Array<[number, number, number]> = [
    [1.7, 4.9, 0.34],
    [1.95, 5.1, 0.34],
    [-2.4, 4.1, 0.36],
    [4.3, 1.5, 0.31],
    [ASHTRAY.x + 0.75, ASHTRAY.z + 0.5, 0.52],
    [-0.6, 6.3, 0.33],
  ];
  for (const [x, z, radius] of rings) {
    const r = radius * unit;
    const from = between(0, Math.PI * 2);
    // (never a whole circle: part of it has worn away)
    for (let part = 0; part < 3; part++) {
      g.strokeStyle = `rgba(0,0,255,${between(0.25, 0.6).toFixed(2)})`;
      g.lineWidth = between(0.014, 0.034) * unit;
      g.beginPath();
      g.arc(px(x), pz(z), r * between(0.985, 1.015), from + part * 2.2, from + part * 2.2 + between(0.9, 2.0));
      g.stroke();
    }
    const bloom = g.createRadialGradient(px(x), pz(z), r * 0.5, px(x), pz(z), r);
    bloom.addColorStop(0, 'rgba(0,0,255,0)');
    bloom.addColorStop(1, 'rgba(0,0,255,0.07)');
    g.fillStyle = bloom;
    g.beginPath();
    g.arc(px(x), pz(z), r, 0, Math.PI * 2);
    g.fill();
  }

  // (nothing at the picture's own edge, which is repeated for the table beyond it)
  g.globalCompositeOperation = 'source-over';
  g.strokeStyle = '#000';
  g.lineWidth = 6;
  g.strokeRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.flipY = false;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  return texture;
}
