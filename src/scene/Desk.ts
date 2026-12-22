import * as THREE from 'three';
import { fuseWithin } from './fuse';
import { MACHINE } from './layout';
import { TABLE_TOP } from './Table';

// What is on the table beside the machine. An examiner does not come to this with nothing: there
// is a card folder with the day's reports pulled half out of it (a typed sheet for each of the
// people the precinct has sent up, no two alike, and none of them new: they have been carried
// about, and are a little crumpled), a ring binder of the manual shut beside it, and a pen. They
// lie to the left of the machine and in front of it, where the table was bare. All of it is flat,
// or nearly: nothing stands up between the examiner and the machine's screens.
//
// The room's unit is a tenth of a metre. Heights here are above the table's top (TABLE_TOP).

/** One report, as it is typed: who, where they live, what they are suspected of, where and when, and what was seen. */
export interface Report {
  number: string;
  filed: string;
  name: string;
  address: string;
  occupation: string;
  suspicion: string;
  location: string;
  details: string[];
  officer: string;
  stamp: string;
}

/**
 * The reports in the folder. Nobody in them is anybody: the names, the addresses and the offences
 * are made up, and the offences are the small change of a precinct's day (papers that do not add
 * up, a contract walked out on, goods without a licence).
 */
export const REPORTS: readonly Report[] = [
  {
    number: 'PO-26-11-0417',
    filed: '14 NOV 2026  22:40',
    name: 'RENKO, Halvard J.',
    address: '1187 Mercer Stack, Level 44, Unit C, Sector 9',
    occupation: 'Night clerk, Eastgate Freight Exchange',
    suspicion: 'Falsified residency papers',
    location: 'Eastgate Transit Concourse, Gate 6',
    details: [
      'Subject stopped at routine document check. Residency card serial does not match the municipal register: the number belongs to a card reported lost in Sector 3 two years ago.',
      'Subject gave three different dates for his arrival in the city within one conversation, and could not name the street he says he grew up on.',
      'Employer confirms eleven months of service, no absences, no next of kin on file. Subject was calm throughout and asked twice when he could return to work.',
    ],
    officer: 'Sgt. D. Okafor, Badge 4471',
    stamp: 'REFERRED',
  },
  {
    number: 'PO-26-11-0432',
    filed: '15 NOV 2026  03:15',
    name: 'ASHDOWN, Priya M.',
    address: '22 Lantern Row, Apt 9, Old Harbour District',
    occupation: 'Stallholder, Harbour Night Market',
    suspicion: 'Sale of livestock without a provenance licence',
    location: 'Harbour Night Market, Row F, Stall 31',
    details: [
      'Stall offering two owls and a tortoise as bred animals. No breeder certificates produced. Maker marks found under the left wing of both owls on inspection.',
      'Subject states she bought the stock in good faith from a dealer whose name she does not recall. Ledger shows nine similar sales since August at bred-animal prices.',
      'Stock seized pending assessment. Subject co-operative. She became distressed only when the tortoise was boxed.',
    ],
    officer: 'Ofc. L. Brandt, Badge 2208',
    stamp: 'HOLD 48 HRS',
  },
  {
    number: 'PO-26-11-0440',
    filed: '15 NOV 2026  11:05',
    name: 'VELLACOURT, Tomas',
    address: 'No fixed address. Last known: Hostel 14, Canal Street',
    occupation: 'Contract welder (contract lapsed)',
    suspicion: 'Absconding from an indentured work contract',
    location: 'Canal Street Noodle Bar, rear booth',
    details: [
      'Subject identified from a works notice issued by Dry Dock 7. Left his shift on 2 November and did not return. Tools and locker contents left behind.',
      'When approached he did not run. Stated that he had finished the job he was made for and saw no reason to continue. Declined to explain the phrase.',
      'No record of schooling, medical history or tax before the start of the contract. Fingerprints not on the municipal register.',
    ],
    officer: 'Sgt. D. Okafor, Badge 4471',
    stamp: 'REFERRED',
  },
  {
    number: 'PO-26-11-0455',
    filed: '15 NOV 2026  19:50',
    name: 'MARCHETTI-LOW, Corinne',
    address: '5 Glasshouse Terrace, Upper Sector 2',
    occupation: 'Optical technician, Lindqvist-Morrow Instruments',
    suspicion: 'Removal of calibrated components from place of work',
    location: 'Lindqvist-Morrow service entrance, Sector 2',
    details: [
      'Building security stopped the subject leaving with four lens assemblies and a calibration card in a lunch tin. Value estimated at six weeks of her wages.',
      'Subject says the parts were scrap and that she repairs instruments at home for neighbours. Supervisor says none of the four had been written off.',
      'No previous record. Subject asked for her sister to be told, then withdrew the request and said there was no sister.',
    ],
    officer: 'Ofc. R. Santangelo, Badge 3915',
    stamp: 'CAUTIONED',
  },
];

/**
 * Where the things lie, and how big they are. at: the middle of each on the table (across, and
 * toward the examiner), and how far it is turned (radians, anticlockwise from above).
 *   folder   a card folder: across, thick, deep
 *   sheet    a sheet of paper (A4): across and deep; creased: how far its creases stand up;
 *            apart: how far each lies above the one under it
 *   sheets   where each report lies on the folder, the first undermost
 *   binder   a ring binder lying shut
 *   pen      its length and its thickness
 */
export const DESK = {
  folder: { at: [-2.35, 4.05], turn: 0.3, size: [2.5, 0.035, 3.3] },
  sheet: { size: [2.1, 2.97], creased: 0.022, apart: 0.03 },
  // (Not fanned: dropped. One has slid half off the folder to the left, one lies nearly square, one is
  // askew across the others, and the last was put down on top of them the other way.)
  sheets: [
    { off: [-0.6, 0.5], turn: 0.86 },
    { off: [0.55, -0.2], turn: -0.36 },
    { off: [0.15, 0.8], turn: 0.2 },
    { off: [0.9, 0.35], turn: -0.64 },
  ],
  // (its spine is toward the examiner: what is seen of it is its dark back with the label on it, not the edge of its leaves)
  binder: { at: [-4.85, 1.9], turn: Math.PI / 2 - 0.2, size: [2.7, 0.32, 3.2] },
  pen: { at: [-0.95, 4.75], turn: 1.05, long: 1.4, thick: 0.045 },
} as const;

/** How much of a sheet's own whiteness it has as a glow, for the light of the machine's screens on it. */
export const SCREENS_LIGHT_PAPER = 0.05;
/** How far up from the middle height of the paper under it toward the highest the pen lies: 0 the middle .. 1 the highest. */
export const PEN_SINKS = 0.3;
/** How dark a sheet's shadow is, on what it lies on. */
export const PAPER_SHADOW = 0.5;
/** How dark the pen's shadow is at its darkest. */
export const PEN_SHADOW = 0.65;

/** How far to the left of the machine's own left side the nearest of it lies: it is not under the machine. */
export const DESK_CLEAR_OF_MACHINE = MACHINE.at.x - 3.5;

/** A number between 0 and 1 from two others, the same every time. */
const chance = (a: number, b: number) => {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * How far a sheet stands up off what it lies on, at a place on it (0..1 across and along): it has
 * been folded in three for a pocket and opened out again, and handled, and one corner has lifted.
 * No two sheets are creased alike.
 */
export function creaseAt(u: number, v: number, sheet: number): number {
  const fold = (at: number, sharp: number) => Math.exp(-(((v - at) * sharp) ** 2));
  // the two folds across it, a little off true, one a ridge and one a valley
  const lean = 0.06 * (chance(sheet, 1) - 0.5);
  let up =
    0.55 * fold(0.34 + lean * (u - 0.5) + 0.04 * chance(sheet, 2), 14) +
    0.25 * (1 - fold(0.67 + 0.05 * chance(sheet, 3), 11));
  // the soft buckling of a sheet that has been carried about
  up +=
    0.3 *
    (0.5 +
      0.5 * Math.sin(7 * u + 5 * v + 6.283 * chance(sheet, 4)) * Math.sin(4 * v - 3 * u + 6.283 * chance(sheet, 5)));
  // a corner that has lifted
  const corner = chance(sheet, 6) < 0.5 ? u : 1 - u;
  up += 0.9 * Math.max(0, corner + (1 - v) - 1.55) ** 2 * 6;
  return Math.min(Math.max(0, up), 1) * DESK.sheet.creased;
}

/** A report, typed on its sheet, as a picture (and the creases it has, shaded on it). */
function typedReport(report: Report, sheet: number): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const W = (canvas.width = 640),
    H = (canvas.height = 905);
  const g = canvas.getContext('2d');
  if (!g) return null;
  // (no two are quite one paper: one is a carbon copy on yellow, one has gone grey)
  const papers = ['#d9d3c0', '#d8cf9f', '#cfd0cb', '#dccfc2'];
  g.fillStyle = papers[sheet % papers.length];
  g.fillRect(0, 0, W, H);
  const ink = sheet % papers.length === 1 ? '#2b2f5a' : '#26262a';
  g.fillStyle = ink;
  g.textBaseline = 'top';
  let y = 44;
  const line = (text: string, font: string, gap: number, x = 48) => {
    g.font = font;
    g.fillText(text, x, y);
    y += gap;
  };
  const wrapped = (text: string, font: string, gap: number, x = 48, wide = W - 96) => {
    g.font = font;
    let run = '';
    for (const word of text.split(' ')) {
      if (g.measureText(run + word).width > wide && run) {
        g.fillText(run.trimEnd(), x, y);
        y += gap;
        run = '';
      }
      run += word + ' ';
    }
    if (run) {
      g.fillText(run.trimEnd(), x, y);
      y += gap;
    }
  };
  const type = '15px "Courier New", Courier, monospace';
  const bold = 'bold 15px "Courier New", Courier, monospace';
  line('DEPARTMENT OF PUBLIC ORDER', 'bold 22px "Courier New", Courier, monospace', 28);
  line('PRECINCT 9  ·  INCIDENT REPORT', bold, 22);
  g.fillRect(48, y, W - 96, 2);
  y += 14;
  line(`REPORT NO.  ${report.number}`, type, 20);
  line(`FILED       ${report.filed}`, type, 30);
  const field = (label: string, value: string) => {
    g.font = bold;
    g.fillText(label, 48, y);
    wrapped(value, type, 19, 190, W - 238);
    y += 7;
  };
  field('NAME', report.name);
  field('ADDRESS', report.address);
  field('OCCUPATION', report.occupation);
  field('SUSPICION', report.suspicion);
  field('LOCATION', report.location);
  y += 6;
  line('DETAILS', bold, 22);
  report.details.forEach((paragraph, i) => {
    wrapped(`${i + 1}. ${paragraph}`, type, 19);
    y += 9;
  });
  y = Math.max(y + 10, H - 150);
  line(`REPORTING OFFICER  ${report.officer}`, type, 22);
  line('SIGNED  ______________________', type, 20);
  // the desk's stamp, not square to anything
  g.save();
  g.translate(W - 190, H - 120);
  g.rotate(-0.12 + 0.2 * chance(sheet, 9));
  g.strokeStyle = g.fillStyle = sheet % 2 ? 'rgba(40,60,140,0.75)' : 'rgba(160,32,26,0.78)';
  g.lineWidth = 4;
  g.strokeRect(-92, -26, 184, 52);
  g.font = 'bold 26px "Courier New", Courier, monospace';
  g.textAlign = 'center';
  g.fillText(report.stamp, 0, -13);
  g.restore();
  // Its creases, as light and shade on it: where the sheet tips toward the light it is a little
  // brighter, and where it tips away a little darker. (Worked out from the same creases the sheet
  // itself has: see creaseAt.)
  const shade = g.getImageData(0, 0, W, H);
  for (let py = 0; py < H; py += 2)
    for (let px = 0; px < W; px += 2) {
      const u = px / W,
        v = 1 - py / H;
      const tips = (creaseAt(u, v + 0.012, sheet) - creaseAt(u, v - 0.012, sheet)) / DESK.sheet.creased;
      const k = 1 + THREE.MathUtils.clamp(0.9 * tips, -0.22, 0.16);
      for (let dy = 0; dy < 2; dy++)
        for (let dx = 0; dx < 2; dx++) {
          const at = 4 * ((py + dy) * W + px + dx);
          shade.data[at] *= k;
          shade.data[at + 1] *= k;
          shade.data[at + 2] *= k;
        }
    }
  g.putImageData(shade, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/**
 * A soft dark patch, for the shadow of something lying on the table or on a sheet: for a pen, dark
 * along its middle and gone at its edges; for a sheet, dark all over and gone at its edges.
 */
function softShadow(sheet = false): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const wide = (canvas.width = sheet ? 64 : 128),
    tall = (canvas.height = sheet ? 90 : 32);
  const g = canvas.getContext('2d');
  if (!g) return null;
  const image = g.createImageData(wide, tall);
  for (let y = 0; y < tall; y++)
    for (let x = 0; x < wide; x++) {
      const across = Math.abs(y - (tall - 1) / 2) / ((tall - 1) / 2),
        along = Math.abs(x - (wide - 1) / 2) / ((wide - 1) / 2);
      const dark = sheet
        ? (1 - THREE.MathUtils.smoothstep(along, 0.72, 1)) * (1 - THREE.MathUtils.smoothstep(across, 0.8, 1))
        : Math.exp(-across * across * 4) * (1 - THREE.MathUtils.smoothstep(along, 0.8, 1));
      // (it is used for how much of the shadow there is at each place: bright where there is most)
      image.data.set([255 * dark, 255 * dark, 255 * dark, 255], 4 * (y * wide + x));
    }
  g.putImageData(image, 0, 0);
  return new THREE.CanvasTexture(canvas);
}

// How the sheets lie. A sheet of paper is not a board. Where it has something under it (the folder, a
// sheet that was dropped before it) it lies on that; where it has run out past the edge of what holds it
// up, it bends, and comes down to whatever is next beneath: another sheet, the folder, the table. (They
// were boards: each lay dead flat at its own height, and the last of them, which is mostly off the
// folder, hung in the air a centimetre above the table with light under it.)

/** How far out from the edge of what holds it up a sheet takes to come down: paper is stiff, a little way. */
export const PAPER_BENDS = 0.6;
/** How far a sheet lies above what is under it, where it lies on it. */
export const PAPER_GAP = 0.008;
/** How finely a sheet is cut: so many across, and along. */
const CUT = { across: 20, along: 28 };

/** Where a place on the table is on something lying turned on it: 0..1 across and along (outside that: off it). */
const within = (x: number, z: number, cx: number, cz: number, turn: number, wide: number, deep: number) => {
  const dx = x - cx,
    dz = z - cz;
  const lx = dx * Math.cos(turn) - dz * Math.sin(turn),
    lz = dx * Math.sin(turn) + dz * Math.cos(turn);
  return { u: lx / wide + 0.5, v: 0.5 - lz / deep };
};
const onIt = (at: { u: number; v: number }) => at.u >= 0 && at.u <= 1 && at.v >= 0 && at.v <= 1;
const sheetAt = (i: number) => {
  const f = DESK.folder,
    sheet = DESK.sheets[i];
  return { x: f.at[0] + sheet.off[0], z: f.at[1] + sheet.off[1], turn: f.turn + sheet.turn };
};

/** How high each sheet stands above the table's top at each place it is cut (creases and all), worked out once. */
let lies: Float32Array[] | undefined;

/** How high a sheet stands at a place on the table, if it is there: between the places it is cut at. */
function sheetTopAt(i: number, x: number, z: number, heights: Float32Array[]): number {
  const s = sheetAt(i);
  const on = within(x, z, s.x, s.z, s.turn, ...DESK.sheet.size);
  if (!onIt(on)) return -Infinity;
  const gu = on.u * CUT.across,
    gv = (1 - on.v) * CUT.along;
  const u0 = Math.min(CUT.across - 1, Math.floor(gu)),
    v0 = Math.min(CUT.along - 1, Math.floor(gv));
  const fu = gu - u0,
    fv = gv - v0;
  const h = heights[i];
  const at = (u: number, v: number) => h[v * (CUT.across + 1) + u];
  return (
    (at(u0, v0) * (1 - fu) + at(u0 + 1, v0) * fu) * (1 - fv) +
    (at(u0, v0 + 1) * (1 - fu) + at(u0 + 1, v0 + 1) * fu) * fv
  );
}

/** What is under sheet i at a place on the table, and how high: the folder, a sheet dropped before it, or the bare top. */
function underSheet(i: number, x: number, z: number, heights: Float32Array[]): number {
  const f = DESK.folder;
  let top = onIt(within(x, z, f.at[0], f.at[1], f.turn, f.size[0], f.size[2])) ? f.size[1] : 0;
  for (let j = 0; j < i; j++) top = Math.max(top, sheetTopAt(j, x, z, heights));
  return top;
}

/** Lay the sheets, the first undermost: each on what is under it, bending down off its edges. */
function laySheets(): Float32Array[] {
  if (lies) return lies;
  const heights: Float32Array[] = [];
  // (where a sheet is looked at round about, for what might be holding it up: out to as far as it bends)
  const round: Array<[number, number, number]> = [[0, 0, 1]];
  for (let ring = 1; ring <= 6; ring++)
    for (let k = 0; k < 16; k++) {
      const far = ring / 6,
        way = (k / 16) * 2 * Math.PI + ring;
      // (as stiff as paper: level where it leaves the edge, and level again where it lands)
      round.push([Math.cos(way) * far * PAPER_BENDS, Math.sin(way) * far * PAPER_BENDS, 1 - far * far * (3 - 2 * far)]);
    }
  DESK.sheets.forEach((_, i) => {
    const s = sheetAt(i);
    const [wide, deep] = DESK.sheet.size;
    const h = new Float32Array((CUT.across + 1) * (CUT.along + 1));
    for (let gv = 0; gv <= CUT.along; gv++)
      for (let gu = 0; gu <= CUT.across; gu++) {
        const u = gu / CUT.across,
          v = 1 - gv / CUT.along;
        const lx = (u - 0.5) * wide,
          lz = (0.5 - v) * deep;
        const x = s.x + lx * Math.cos(s.turn) + lz * Math.sin(s.turn),
          z = s.z - lx * Math.sin(s.turn) + lz * Math.cos(s.turn);
        let held = 0;
        for (const [ox, oz, stiff] of round) held = Math.max(held, underSheet(i, x + ox, z + oz, heights) * stiff);
        h[gv * (CUT.across + 1) + gu] = held + PAPER_GAP + creaseAt(u, v, i);
      }
    heights.push(h);
  });
  return (lies = heights);
}

/**
 * How high the paper stands at a place on the table (across, and toward the examiner), above the
 * table's top: the topmost sheet that is there, with its creases; or the folder; or nothing. What
 * is put down on the papers rests on this.
 */
export function paperTopAt(x: number, z: number): number {
  return underSheet(DESK.sheets.length, x, z, laySheets());
}
/** What sheet i lies on at a place on the table, and how high that is above the table's top. */
export function paperUnder(i: number, x: number, z: number): number {
  return underSheet(i, x, z, laySheets());
}
/**
 * The height a sheet is hung at, as a thing in the room: where it would lie if every sheet under it lay
 * flat. (Where it lies, place by place, is in its own shape: at this height or below.)
 */
const sheetLies = (i: number) => DESK.folder.size[1] + PAPER_GAP + DESK.sheet.apart * i;

/** The things on the table, as one group to put in the room. */
/** fused: what is alike is made one piece (fuse.ts), as it is in the room. Left apart, each part can be counted. */
export function buildDesk(fused = true): THREE.Group {
  const desk = new THREE.Group();
  const laid = (mesh: THREE.Mesh, x: number, y: number, z: number, turn: number) => {
    mesh.position.set(x, y, z);
    mesh.rotation.y = turn;
    mesh.castShadow = mesh.receiveShadow = true;
    desk.add(mesh);
    return mesh;
  };
  // (They lie in the machine's shadow, where the window's light does not come; what they are seen by
  // is the glow of the machine's own screens, close over them. That is not a light the room has: so
  // they are given it, a little, as a glow of their own.)
  const card = new THREE.MeshStandardMaterial({
    color: 0x9a7742,
    roughness: 0.85,
    emissive: 0x9a7742,
    emissiveIntensity: 0.5 * SCREENS_LIGHT_PAPER,
  });

  // the folder, open a crack, with a tab on its far edge
  const f = DESK.folder;
  laid(new THREE.Mesh(new THREE.BoxGeometry(...f.size), card), f.at[0], f.size[1] / 2, f.at[1], f.turn);
  const tab = new THREE.Mesh(new THREE.BoxGeometry(0.7, f.size[1], 0.22), card);
  laid(
    tab,
    f.at[0] + Math.cos(f.turn) * 0.6 - Math.sin(f.turn) * (f.size[2] / 2 + 0.1),
    f.size[1] / 2,
    f.at[1] - Math.sin(f.turn) * 0.6 - Math.cos(f.turn) * (f.size[2] / 2 + 0.1),
    f.turn,
  );
  // The reports, pulled out of the folder and dropped on it: each lies on the last. A sheet is
  // not a board: it is cut fine, and stands up along its creases (creaseAt).
  const sheetShadow = softShadow(true);
  DESK.sheets.forEach((sheet, i) => {
    const map = typedReport(REPORTS[i % REPORTS.length], i);
    const geometry = new THREE.PlaneGeometry(DESK.sheet.size[0], DESK.sheet.size[1], CUT.across, CUT.along);
    geometry.rotateX(-Math.PI / 2);
    const at = geometry.getAttribute('position') as THREE.BufferAttribute;
    // (as it lies: on what is under it, and bent down off the edges of that. Its places are in the order it is cut in.)
    const high = laySheets()[i];
    for (let k = 0; k < at.count; k++) at.setY(k, high[k] - sheetLies(i));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({
        color: map ? 0xffffff : 0xd6d0bd,
        map,
        roughness: 0.8,
        emissive: map ? 0xffffff : 0xd6d0bd,
        emissiveMap: map,
        emissiveIntensity: SCREENS_LIGHT_PAPER,
        side: THREE.DoubleSide,
      }),
    );
    mesh.name = 'report';
    laid(mesh, f.at[0] + sheet.off[0], sheetLies(i), f.at[1] + sheet.off[1], f.turn + sheet.turn);
    // Its shadow on what it lies on: the sheet under it, the folder, the table. It stands a little off
    // them on its creases, so there is a soft dark edge all round it, wider on the side away from the
    // screens. (Laid there, as the pen's is: see below.)
    // (It lies on whatever is there, place by place, as the sheet does: a flat one would stand in the air
    // over a sheet that had bent down to the table, and darken the sheet it was the shadow of.)
    const lower = sheetLies(i) - 0.012;
    const turn = f.turn + sheet.turn;
    const cast = new THREE.PlaneGeometry(DESK.sheet.size[0] + 0.34, DESK.sheet.size[1] + 0.34, CUT.across, CUT.along);
    cast.rotateX(-Math.PI / 2);
    const on = cast.getAttribute('position') as THREE.BufferAttribute;
    const cx = f.at[0] + sheet.off[0] + 0.03,
      cz = f.at[1] + sheet.off[1] + 0.07;
    for (let k = 0; k < on.count; k++) {
      const lx = on.getX(k),
        lz = on.getZ(k);
      const x = cx + lx * Math.cos(turn) + lz * Math.sin(turn),
        z = cz - lx * Math.sin(turn) + lz * Math.cos(turn);
      on.setY(k, paperUnder(i, x, z) + PAPER_GAP / 2 - lower);
    }
    const shade = new THREE.Mesh(
      cast,
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        alphaMap: sheetShadow,
        transparent: true,
        opacity: PAPER_SHADOW,
        depthWrite: false,
      }),
    );
    shade.name = 'paper-shadow';
    shade.rotation.y = turn;
    shade.position.set(cx, lower, cz);
    // (drawn in the order they lie: each over the sheet beneath it and under its own)
    shade.renderOrder = 1 + i;
    desk.add(shade);
  });

  // the binder: boards, a spine with a label on it, and the ends of its rings
  const b = DESK.binder;
  const boards = new THREE.MeshStandardMaterial({ color: 0x26342f, roughness: 0.55 });
  const binder = new THREE.Group();
  const cover = new THREE.Mesh(new THREE.BoxGeometry(...b.size), boards);
  cover.castShadow = cover.receiveShadow = true;
  // (its leaves, seen at the three open edges: a paler block just inside the boards)
  const leaves = new THREE.Mesh(
    new THREE.BoxGeometry(b.size[0] - 0.1, b.size[1] - 0.1, b.size[2] - 0.16),
    new THREE.MeshStandardMaterial({ color: 0xcfc8b4, roughness: 0.9 }),
  );
  leaves.position.x = 0.09;
  const label = new THREE.Mesh(
    new THREE.BoxGeometry(0.02, 0.2, 1.3),
    new THREE.MeshStandardMaterial({ color: 0xd8d2c0, roughness: 0.8 }),
  );
  label.position.set(-b.size[0] / 2 - 0.005, 0, 0.3);
  binder.add(cover, leaves, label);
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.3, metalness: 0.9 });
  for (const along of [-0.9, 0.9]) {
    const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 12), steel);
    rivet.position.set(-b.size[0] / 2 + 0.3, b.size[1] / 2 + 0.008, along);
    binder.add(rivet);
  }
  binder.position.set(b.at[0], b.size[1] / 2, b.at[1]);
  binder.rotation.y = b.turn;
  desk.add(binder);

  // The pen, lying across the papers; and its shadow on the sheet under it. It rests on the paper:
  // on whatever of the sheets under it stands highest along its length, and no higher. (No light that
  // throws shadows reaches this corner of the table: the shadow is laid there, soft, close under the
  // pen and a little to the side away from the screens.)
  const p = DESK.pen;
  let rests = 0,
    under = 0;
  for (let k = 0; k <= 12; k++) {
    const along = (k / 12 - 0.5) * p.long;
    const here = paperTopAt(p.at[0] + along * Math.cos(p.turn), p.at[1] - along * Math.sin(p.turn));
    rests = Math.max(rests, here);
    under += here;
  }
  // (Not on the very highest of its creases, which left most of its length in the air with light under
  // it: it has weight, and the paper gives. It lies a little above the middle of what is under it.)
  under /= 13;
  const lies = under + PEN_SINKS * (rests - under) + 0.9 * p.thick;
  // It is a ball pen of the cheap good kind: a black barrel; a ribbed grip toward the point, a little
  // stouter than the barrel; a steel ferrule and the point; a steel band round its middle, where it
  // unscrews; a clip sprung from a cap at its other end, with a ball at the clip's tip; and a button.
  const black = new THREE.MeshStandardMaterial({ color: 0x101214, roughness: 0.35 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.9 });
  const pen = new THREE.Group();
  pen.name = 'pen';
  const turned = (radiusFrom: number, radiusTo: number, long: number, at: number, of: THREE.Material) => {
    const part = new THREE.Mesh(new THREE.CylinderGeometry(radiusTo, radiusFrom, long, 14), of);
    part.rotation.z = Math.PI / 2; // (its length along the pen, toward the point as it goes down)
    part.position.x = at;
    pen.add(part);
    return part;
  };
  const half = p.long / 2;
  turned(p.thick, p.thick, p.long * 0.62, 0.13 * p.long, black); // the barrel
  turned(p.thick * 1.12, p.thick * 1.12, p.long * 0.24, -0.3 * p.long, rubber); // the grip
  for (let k = 0; k < 5; k++) turned(p.thick * 1.2, p.thick * 1.2, 0.012, -0.21 * p.long - 0.045 * k, rubber);
  turned(p.thick * 1.04, p.thick * 1.04, 0.035, -0.17 * p.long, steel); // the band
  turned(p.thick * 0.95, p.thick * 0.45, 0.11, -half + 0.03, steel); // the ferrule
  turned(p.thick * 0.42, 0.008, 0.06, -half - 0.05, steel); // the point
  turned(p.thick * 1.05, p.thick * 1.05, 0.1, half - 0.05, steel); // the cap
  turned(p.thick * 0.5, p.thick * 0.5, 0.07, half + 0.03, steel); // the button
  const clip = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.014, 0.034), steel);
  clip.position.set(half - 0.31, p.thick + 0.012, 0);
  const clipFoot = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.034), steel);
  clipFoot.position.set(half - 0.08, p.thick + 0.004, 0);
  const clipBall = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), steel);
  clipBall.position.set(half - 0.54, p.thick + 0.006, 0);
  pen.add(clip, clipFoot, clipBall);
  pen.traverse((o) => (o.castShadow = true));
  pen.position.set(p.at[0], lies, p.at[1]);
  pen.rotation.y = p.turn;
  desk.add(pen);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(p.long + 0.2, 8 * p.thick),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      alphaMap: softShadow(),
      transparent: true,
      opacity: PEN_SHADOW,
      depthWrite: false,
    }),
  );
  shadow.name = 'pen-shadow';
  shadow.rotation.set(-Math.PI / 2, 0, p.turn);
  shadow.position.set(p.at[0] + 0.02, rests + 0.003, p.at[1] + 0.05);
  shadow.renderOrder = 10;
  desk.add(shadow);

  // (the table's top is a little above nothing: they lie on it, not under it)
  desk.position.y = TABLE_TOP;
  // (nothing on the desk is moved once it is laid there: what is alike is made one piece, fuse.ts)
  if (fused) fuseWithin(desk, { deep: true });
  return desk;
}
