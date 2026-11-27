// Nose module: lofted from the S1 ring to the tip. needle | ogive | blunt | crushed. Pure TypeScript.
import type { NoseSpec, NoseVariant } from '../../spec/types';
import { ringCount, ringNormal, ringPoint } from './keel';
import { cross, fbm3, lerp, makeNoise3, mulberry32, normalize, smoothstep, sub } from './math';
import { F_INTERNAL, F_SEAM, Sheet, orientSheet, shell, sheetNormals } from './shell';
import { ATLAS_REGIONS, pxToUv, type BoundaryRing, type MeshData, type ModuleGeometry, type Vec3 } from './types';

interface NoseShape {
  length: number;
  /** Section scale along the loft, tau in [0, 1]. */
  profile: (tau: number) => number;
  tipY: number;
  lidPeak: number;
  closure: 'point' | 'cap';
}

const SHAPES: Record<NoseVariant, NoseShape> = {
  needle: { length: 0.28, profile: (t) => Math.max(0.035, 1 - t), tipY: -0.012, lidPeak: 1.7, closure: 'point' },
  ogive: { length: 0.24, profile: (t) => Math.max(0.05, Math.pow(Math.cos((t * Math.PI) / 2), 0.6)), tipY: -0.016, lidPeak: 1.3, closure: 'point' },
  blunt: { length: 0.18, profile: (t) => 1 - 0.35 * t, tipY: -0.022, lidPeak: 0.7, closure: 'cap' },
  crushed: { length: 0.16, profile: (t) => 1 - 0.38 * t, tipY: -0.03, lidPeak: 0.5, closure: 'cap' },
};

const ROWS = 24;
const CENTER_Y = -0.022;
const LID: [number, number][] = [
  [0.006, 0.0035],
  [0, 0.005],
  [-0.006, 0.0035],
];

export interface NoseResult {
  module: ModuleGeometry;
  tip: Vec3;
}

export function buildNose(spec: Pick<NoseSpec, 'variant' | 'crumple' | 'seed'>, s1: BoundaryRing): NoseResult {
  const shape = SHAPES[spec.variant];
  const crushed = spec.variant === 'crushed';
  const noise = makeNoise3(spec.seed ^ 0x51ed);
  const rng = mulberry32(spec.seed ^ 0x2b1d);
  const bendSign = rng() < 0.5 ? -1 : 1;
  const amp = 0.012 * Math.max(0.45, spec.crumple);
  const z0 = ringPoint(s1, 0)[2];
  const K = ringCount(s1);
  const sheet = new Sheet();
  const [rx, ry] = ATLAS_REGIONS.nose;
  const PX = 600;

  // Base section (relative to the S1 center): ring points + lid points + duplicate of ring point 0.
  const base: [number, number][] = [];
  for (let k = 0; k < K; k++) {
    const p = ringPoint(s1, k);
    base.push([p[0], p[1] - CENTER_Y]);
  }
  for (const [x, y] of LID) base.push([x, y * shape.lidPeak - CENTER_Y]);
  base.push(base[0]!);
  const cols = base.length;

  const sectionAt = (tau: number): Vec3[] => {
    const s = shape.profile(tau);
    const cy = lerp(CENTER_Y, shape.tipY, tau);
    const z = z0 + tau * shape.length;
    const bendY = crushed ? -0.035 * tau * tau * (0.5 + spec.crumple) : 0;
    const bendX = crushed ? 0.025 * tau * tau * bendSign : 0;
    return base.map(([x, y], c) => {
      let px = x * s + bendX;
      let py = cy + y * s + bendY;
      let pz = z;
      if (crushed && tau > 0) {
        const w = smoothstep(0, 0.3, tau);
        const n1 = fbm3(noise, px * 60, py * 60, pz * 60, 3);
        const ridge = 1 - 2 * Math.abs(noise(px * 35 + 7, py * 35, pz * 35));
        const d = amp * w * (0.8 * n1 + 0.45 * ridge);
        const rx2 = x;
        const ry2 = y;
        const rl = Math.hypot(rx2, ry2) || 1;
        px += (rx2 / rl) * d;
        py += (ry2 / rl) * d;
        pz += 0.35 * amp * w * noise(px * 50, py * 50 + 3, c * 0.7);
      }
      return [px, py, pz] as Vec3;
    });
  };

  const ids: number[][] = [];
  const lastRow = shape.closure === 'point' ? ROWS - 1 : ROWS;
  for (let r = 0; r <= lastRow; r++) {
    const tau = r / ROWS;
    const sec = r === 0 ? [...Array.from({ length: K }, (_, k) => ringPoint(s1, k)), ...sectionAt(0).slice(K, cols - 1), ringPoint(s1, 0)] : sectionAt(tau);
    let acc = 0;
    const arc = [0];
    for (let c = 1; c < cols; c++) {
      acc += Math.hypot(...sub(sec[c]!, sec[c - 1]!));
      arc.push(acc);
    }
    const row: number[] = [];
    for (let c = 0; c < cols; c++) {
      let f = c === 0 || c === cols - 1 ? F_INTERNAL : 0;
      if (r === 0 && (c < K || c === cols - 1)) f |= F_SEAM;
      if (r === lastRow && shape.closure === 'cap') f |= F_INTERNAL;
      const px = rx + 128 + (arc[c]! - acc / 2) * PX;
      const py = ry + 244 - (sec[c]![2] - z0) * PX * 1.2;
      row.push(sheet.add(sec[c]!, pxToUv(px, py), f));
    }
    ids.push(row);
  }
  sheet.gridTris(ids);

  let tip: Vec3;
  if (shape.closure === 'point') {
    tip = [0, shape.tipY, z0 + shape.length];
    const t = sheet.add(tip, pxToUv(rx + 128, ry + 244 - shape.length * PX * 1.2), 0);
    const last = ids[ids.length - 1]!;
    for (let c = 0; c + 1 < cols; c++) sheet.tri(last[c]!, last[c + 1]!, t);
  } else {
    const end = sectionAt(1);
    const cy = end.slice(0, cols - 1).reduce((a, p) => a + p[1], 0) / (cols - 1);
    const cx = end.slice(0, cols - 1).reduce((a, p) => a + p[0], 0) / (cols - 1);
    tip = [cx, cy, z0 + shape.length];
  }
  // Orient: the ridge (ring point 6) at mid length must face down.
  orientSheet(sheet, ids[Math.floor(ROWS / 2)]![6]!, [0, -1, 0]);

  if (shape.closure === 'cap') {
    const last = ids[ids.length - 1]!;
    const dup = last.map((v) => sheet.add(sheet.get(v), [sheet.uv[v * 2]!, sheet.uv[v * 2 + 1]!], F_INTERNAL));
    const center = sheet.add(tip, pxToUv(rx + 128, ry + 40), 0);
    const tris: [number, number, number][] = [];
    for (let c = 0; c + 1 < cols; c++) tris.push([dup[c]!, dup[c + 1]!, center]);
    const [a, b, c] = tris[0]!;
    const fn = cross(sub(sheet.get(b), sheet.get(a)), sub(sheet.get(c), sheet.get(a)));
    const flip = fn[2] < 0;
    for (const [x, y, z] of tris) {
      if (flip) sheet.tri(x, z, y);
      else sheet.tri(x, y, z);
    }
  }

  // Smooth S1 seam: row 0 copies the ring normals verbatim.
  ids[0]!.forEach((v, c) => {
    if (c < K || c === cols - 1) {
      const n = ringNormal(s1, c < K ? c : 0);
      sheet.normalOverride.set(v, n);
      sheet.offsetOverride.set(v, n);
    }
  });

  const parts: MeshData[] = [shell(sheet, { name: `nose-${spec.variant}`, flatShading: crushed })];

  if (spec.variant === 'needle') parts.push(goldCap(sheet, ids, tip));

  return {
    module: {
      key: 'nose',
      variant: spec.variant,
      parts,
      seams: [{ slot: 'S1', indices: Array.from({ length: K }, (_, k) => k) }],
      explodeDir: [0, 0, 1],
      explodeDist: 0.35,
      center: [0, -0.02, z0 + shape.length * 0.45],
    },
    tip,
  };
}

/** Brushed gold-foil sleeve over the front 32 % of a needle nose. */
function goldCap(nose: Sheet, ids: number[][], tip: Vec3): MeshData {
  const n = sheetNormals(nose);
  const cap = new Sheet();
  const first = Math.round(ROWS * 0.68);
  const capIds: number[][] = [];
  for (let r = first; r < ids.length; r++) {
    capIds.push(
      ids[r]!.map((v, c) => {
        const p = nose.get(v);
        const nn = n[v]!;
        const lift = 0.0032;
        return cap.add([p[0] + nn[0] * lift, p[1] + nn[1] * lift, p[2] + nn[2] * lift], [c / (ids[r]!.length - 1), (r - first) / (ids.length - first)], c === 0 || c === ids[r]!.length - 1 ? F_INTERNAL : 0);
      }),
    );
  }
  cap.gridTris(capIds);
  const t = cap.add([tip[0], tip[1], tip[2] + 0.004], [0.5, 1], 0);
  const last = capIds[capIds.length - 1]!;
  for (let c = 0; c + 1 < last.length; c++) cap.tri(last[c]!, last[c + 1]!, t);
  orientSheet(cap, capIds[1]![6]!, normalize([0, -1, 0.3]));
  return shell(cap, { name: 'nose-gold-cap', material: 'goldFoil', thickness: 0.0006 });
}
