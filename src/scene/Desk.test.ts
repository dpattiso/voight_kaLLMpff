import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  DESK,
  PAPER_SHADOW,
  PEN_SHADOW,
  REPORTS,
  SCREENS_LIGHT_PAPER,
  buildDesk,
  creaseAt,
  paperTopAt,
  paperUnder,
  PAPER_BENDS,
  PAPER_GAP,
  PEN_SINKS,
} from './Desk';
import { EXAMINER, MACHINE, TABLE } from './layout';
import { TABLE_TOP } from './Table';

describe('what lies on the table beside the machine', () => {
  const desk = buildDesk();
  desk.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(desk);
  const sheets = desk.children.filter((o) => o.name === 'report') as THREE.Mesh[];

  it('is a folder with its reports pulled out, a binder and a pen: on the table, to the left of the machine and before it', () => {
    // it lies on the table's top, and on the table
    expect(box.min.y).toBeGreaterThanOrEqual(TABLE_TOP - 1e-6);
    expect(box.min.y).toBeLessThan(TABLE_TOP + 0.01);
    expect(box.min.x).toBeGreaterThan(TABLE.left);
    expect(box.max.z).toBeLessThan(TABLE.near);
    // to the left of the middle of the machine, on the examiner's side of it
    expect(box.max.x).toBeLessThan(MACHINE.at.x);
    expect(box.max.z).toBeLessThan(EXAMINER.z);
    // a sheet is a sheet of paper (A4, at a tenth of a metre to the unit), and the binder is bigger than it
    expect(DESK.sheet.size[0]).toBeCloseTo(2.1, 6);
    expect(DESK.sheet.size[1]).toBeCloseTo(2.97, 6);
    expect(DESK.binder.size[0]).toBeGreaterThan(DESK.sheet.size[0]);
  });

  it('has a different report on every sheet: who, where they live, what for, where, and what was seen', () => {
    expect(sheets).toHaveLength(DESK.sheets.length);
    expect(DESK.sheets.length).toBe(4);
    expect(REPORTS.length).toBeGreaterThanOrEqual(DESK.sheets.length);
    for (const key of ['number', 'name', 'address', 'suspicion', 'location'] as const)
      expect(new Set(REPORTS.map((r) => r[key])).size).toBe(REPORTS.length);
    for (const report of REPORTS) {
      expect(report.name).toMatch(/^[A-Z-]+, \w+/);
      expect(report.address.length).toBeGreaterThan(12);
      expect(report.details.length).toBeGreaterThanOrEqual(3);
      for (const paragraph of report.details) expect(paragraph.split(' ').length).toBeGreaterThan(12);
      expect(report.officer).toMatch(/Badge \d{4}/);
      // (nothing in them is grim: they are the small change of a precinct's day)
      expect(report.details.join(' ')).not.toMatch(/\b(kill|dead|death|murder|child|blood)/i);
    }
    // (nothing is clipped to any of them: they are typed sheets and no more)
    expect(desk.getObjectByName('photograph')).toBeUndefined();
  });

  it('is flat, or nearly: the sheets are a little crumpled, each its own way, and lie one on another', () => {
    // (the lowest thing on the machine's front is its panel, whose foot is a tenth of a unit up)
    expect(box.max.y - TABLE_TOP).toBeLessThan(0.5);
    for (let i = 1; i < sheets.length; i++) expect(sheets[i].position.y).toBeGreaterThan(sheets[i - 1].position.y);
    const heights = (mesh: THREE.Mesh) => {
      const at = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      return Array.from({ length: at.count }, (_, k) => at.getY(k));
    };
    const shapes = sheets.map(heights);
    for (const ys of shapes) {
      // it stands up along its creases: a few millimetres, no more, above where it would lie if all were flat
      expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.012);
      expect(Math.max(...ys)).toBeLessThanOrEqual(DESK.sheet.creased + 1e-6);
    }
    expect(DESK.sheet.creased * 100).toBeLessThan(5); // (millimetres)
    for (let i = 1; i < shapes.length; i++)
      expect(shapes[i].some((y, k) => Math.abs(y - shapes[0][k]) > 0.004)).toBe(true);
    expect(creaseAt(0.5, 0.34, 0)).toBeGreaterThan(creaseAt(0.5, 0.5, 0));
  });

  it('lies as paper lies: on what is under it, and bent down to the table where it has run out past the edge', () => {
    desk.updateMatrixWorld(true);
    const places = (mesh: THREE.Mesh) => {
      const at = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      return Array.from({ length: at.count }, (_, k) =>
        new THREE.Vector3().fromBufferAttribute(at, k).applyMatrix4(mesh.matrixWorld),
      );
    };
    sheets.forEach((sheet, i) => {
      const all = places(sheet);
      // nowhere is it under the table, or under what it lies on; and nowhere does it stand off that by more
      // than its own creases, except where it is on its way down from an edge
      for (const p of all) {
        const high = p.y - TABLE_TOP;
        expect(high).toBeGreaterThanOrEqual(paperUnder(i, p.x, p.z) + PAPER_GAP - 1e-5);
        expect(high).toBeLessThanOrEqual(DESK.folder.size[1] + (i + 1) * (PAPER_GAP + DESK.sheet.creased) + 1e-5);
      }
      const heights = all.map((p) => p.y - TABLE_TOP);
      // every one of them has run out past the folder somewhere, and there it has come down to the table
      // (it was a board: the whole of it hung at one height, the top one a centimetre up with light under it)
      const lowest = Math.min(...heights);
      expect(lowest).toBeLessThan(PAPER_GAP + DESK.sheet.creased);
      expect(lowest).toBeLessThan(DESK.folder.size[1]);
      // and it is still up on the folder where the folder is
      expect(Math.max(...heights)).toBeGreaterThan(DESK.folder.size[1] + PAPER_GAP);
    });
    // it comes down over a few centimetres, as paper does: no step in it
    const top = sheets[sheets.length - 1];
    const at = top.geometry.getAttribute('position') as THREE.BufferAttribute;
    let steepest = 0;
    for (let k = 0; k + 1 < at.count; k++) {
      if ((k + 1) % 21 === 0) continue;
      steepest = Math.max(steepest, Math.abs(at.getY(k + 1) - at.getY(k)) / Math.abs(at.getX(k + 1) - at.getX(k)));
    }
    expect(steepest).toBeLessThan(0.6);
    expect(PAPER_BENDS).toBeGreaterThan(0.3);
    expect(PAPER_BENDS).toBeLessThan(1.2);
    // their shadows lie on what is there too: none stands in the air over a sheet that has come down
    const shades = desk.children.filter((o) => o.name === 'paper-shadow') as THREE.Mesh[];
    shades.forEach((shade, i) => {
      for (const p of places(shade)) {
        const high = p.y - TABLE_TOP;
        expect(high).toBeGreaterThan(paperUnder(i, p.x, p.z));
        expect(high - paperUnder(i, p.x, p.z)).toBeLessThan(PAPER_GAP);
      }
    });
  });

  it('has the pen resting on the paper under it, not above it; and a pen with its parts', () => {
    const pen = desk.getObjectByName('pen')!;
    const shadow = desk.getObjectByName('pen-shadow') as THREE.Mesh;
    // It lies on the paper under it: between the middle height of that and its highest crease, nearer the
    // middle, so that there is no light under it. (It was on the highest, and floated.)
    let highest = 0,
      sum = 0;
    for (let k = 0; k <= 12; k++) {
      const along = (k / 12 - 0.5) * DESK.pen.long;
      const under = paperTopAt(
        DESK.pen.at[0] + along * Math.cos(DESK.pen.turn),
        DESK.pen.at[1] - along * Math.sin(DESK.pen.turn),
      );
      highest = Math.max(highest, under);
      sum += under;
    }
    const middle = sum / 13;
    const foot = pen.position.y - DESK.pen.thick;
    expect(foot).toBeLessThanOrEqual(highest);
    expect(foot).toBeGreaterThan(middle - DESK.pen.thick * 0.2);
    expect(foot - middle).toBeLessThan(0.012);
    expect(PEN_SINKS).toBeLessThan(0.5);
    // (and it is on the papers, not on the bare table)
    expect(highest).toBeGreaterThan(DESK.folder.size[1]);
    // a barrel, a grip with its ribs, a band, a ferrule and a point, a cap with its clip, and a button
    // (counted as it is made: in the room its parts of one material are one piece, fuse.ts)
    let parts = 0;
    buildDesk(false)
      .getObjectByName('pen')!
      .traverse((o) => {
        if ((o as THREE.Mesh).isMesh) parts++;
      });
    expect(parts).toBeGreaterThan(12);
    let pieces = 0;
    pen.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) pieces++;
    });
    expect(pieces).toBeLessThan(6);
    // the shadow is on the paper, just under the pen and a little to one side of it
    expect(shadow.position.y).toBeGreaterThan(highest);
    expect(shadow.position.y - highest).toBeLessThan(0.01);
    expect(Math.hypot(shadow.position.x - pen.position.x, shadow.position.z - pen.position.z)).toBeLessThan(0.2);
    expect(PEN_SHADOW).toBeGreaterThan(0.3);
    expect(PEN_SHADOW).toBeLessThan(0.8);
  });

  it('has the sheets dropped, not dealt: at all angles, and each with its shadow on what is under it', () => {
    const turns = DESK.sheets.map((sheet) => sheet.turn);
    // no two near one angle, and not in order: one way, then the other
    for (let i = 0; i < turns.length; i++)
      for (let k = i + 1; k < turns.length; k++) expect(Math.abs(turns[i] - turns[k])).toBeGreaterThan(0.15);
    expect(Math.max(...turns) - Math.min(...turns)).toBeGreaterThan(1.2);
    const steps = turns.slice(1).map((turn, i) => Math.sign(turn - turns[i]));
    expect(new Set(steps).size).toBe(2);
    // still in one place: none has gone more than a sheet's width from the folder's middle
    for (const sheet of DESK.sheets) expect(Math.hypot(...sheet.off)).toBeLessThan(DESK.sheet.size[0]);
    // a shadow under each, a little below it and a little bigger than it
    const shades = desk.children.filter((o) => o.name === 'paper-shadow') as THREE.Mesh[];
    expect(shades).toHaveLength(sheets.length);
    shades.forEach((shade, i) => {
      expect(shade.position.y).toBeLessThan(sheets[i].position.y);
      expect(shade.position.y).toBeGreaterThan(0);
      if (i > 0) expect(shade.position.y).toBeGreaterThan(sheets[i - 1].position.y - DESK.sheet.apart);
    });
    expect(PAPER_SHADOW).toBeGreaterThan(0.25);
    expect(PAPER_SHADOW).toBeLessThan(0.75);
  });

  it('is seen by the glow of the screens, a little: it lies where the window does not light the table', () => {
    expect(SCREENS_LIGHT_PAPER).toBeGreaterThan(0.01);
    expect(SCREENS_LIGHT_PAPER).toBeLessThan(0.35);
  });
});
