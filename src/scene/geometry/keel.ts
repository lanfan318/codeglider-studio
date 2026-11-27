// Spine: the V-folded keel, the tail deck tab and the six slot rings (S1-S6). Pure TypeScript.
// Master plan 3.1: z in [-0.50, +0.22], keel depth h(z) = max(0.02, 0.02 + 0.055 * (1 - ((z + 0.1) / 0.6)^2)).
import { add, normalize, scale, sub } from './math';
import { F_SEAM, Sheet, orientSheet, shell, sheetNormals } from './shell';
import {
  ATLAS_REGIONS,
  pxToUv,
  type BoundaryRing,
  type MeshData,
  type ModuleGeometry,
  type SlotId,
  type SurfaceFrame,
  type Vec3,
} from './types';

export const KEEL_Z_TAIL = -0.5;
export const KEEL_Z_FRONT = 0.22;
export const KEEL_HALF_TOP = 0.012;
/** Height of the glued tail deck tab above the wing plane (clears dihedral and camber). */
export const DECK_Y = 0.012;
export const DECK_HALF_W = 0.05;
export const DECK_Z_FRONT = -0.34;
export const SECTION_POINTS = 13;
export const WING_RING_POINTS = 35;
export const WING_RING_STEP = 0.02;
export const WING_RING_Z0 = -0.46;
export const CANARD_RING_POINTS = 9;
export const CANARD_Y = -0.025;
export const BELLY_Z = [-0.18, -0.07, 0.03] as const;

const r6 = (x: number): number => Math.round(x * 1e6) / 1e6;

export function keelDepth(z: number): number {
  const q = (z + 0.1) / 0.6;
  return Math.max(0.02, 0.02 + 0.055 * (1 - q * q));
}

/** Section point k (0 = left top edge, 6 = ridge, 12 = right top edge). k = 2 / 10 sit at y = -0.025 where deep enough. */
export function sectionPoint(z: number, k: number): [number, number] {
  const side = k < 6 ? -1 : 1;
  const j = k < 6 ? k : 12 - k;
  const h = keelDepth(z);
  const d2 = Math.min(-CANARD_Y, 0.45 * h);
  const y = j <= 2 ? (-d2 * j) / 2 : -(d2 + ((h - d2) * (j - 2)) / 4);
  const x = j === 6 ? 0 : side * KEEL_HALF_TOP * (1 + y / h);
  return [x, y];
}

export const wingRingZ = (k: number): number => r6(WING_RING_Z0 + WING_RING_STEP * k);
export const canardRingZ = (j: number): number => r6(0.08 + 0.015 * j);
const DECK_ZS = [0, 1, 2, 3, 4, 5].map((i) => r6(DECK_Z_FRONT - 0.032 * i));
const DECK_XS = [-DECK_HALF_W, r6(-DECK_HALF_W / 3), r6(DECK_HALF_W / 3), DECK_HALF_W];

/** Deck ring order: left side front->back (0..5), rear (6, 7), right side back->front (8..13), front (14, 15). */
export function deckRingPoint(i: number): Vec3 {
  if (i <= 5) return [-DECK_HALF_W, DECK_Y, DECK_ZS[i]!];
  if (i <= 7) return [DECK_XS[i - 5]!, DECK_Y, DECK_ZS[5]!];
  if (i <= 13) return [DECK_HALF_W, DECK_Y, DECK_ZS[13 - i]!];
  return [DECK_XS[16 - i]!, DECK_Y, DECK_ZS[0]!];
}
/** Deck ring indices of the left / right long sides, front -> back. */
export const DECK_LEFT = [0, 1, 2, 3, 4, 5];
export const DECK_RIGHT = [13, 12, 11, 10, 9, 8];

export interface KeelOptions {
  /** Ring S2/S3 sample range the wings attach to (inclusive, TE..LE). */
  wingRoot: [number, number];
}

export interface StitchRun {
  slot: SlotId;
  centers: Vec3[];
  normals: Vec3[];
  across: Vec3[];
}

export interface KeelResult {
  module: ModuleGeometry;
  rings: Record<SlotId, BoundaryRing>;
  belly: SurfaceFrame[];
  /** Keel UV mapping, also used by the canards. */
  keelPx: { scale: number; x0: number; y0: number };
}

const KEEL_PX_SCALE = 368 / (KEEL_Z_FRONT - KEEL_Z_TAIL);

export function buildKeel(opts: KeelOptions): KeelResult {
  const zs = new Set<number>([r6(KEEL_Z_TAIL), r6(-0.48)]);
  for (let k = 0; k < WING_RING_POINTS; k++) zs.add(wingRingZ(k));
  for (let j = 0; j < CANARD_RING_POINTS; j++) zs.add(canardRingZ(j));
  const rows = [...zs].sort((a, b) => a - b);
  const rowOf = new Map(rows.map((z, i) => [z, i]));

  const [rx, ry] = ATLAS_REGIONS.keel;
  const sheet = new Sheet();
  const ids: number[][] = [];
  const [teK, leK] = opts.wingRoot;
  const teZ = wingRingZ(teK);
  const leZ = wingRingZ(leK);
  for (const z of rows) {
    const pts = Array.from({ length: SECTION_POINTS }, (_, k) => sectionPoint(z, k));
    const arc = [0];
    for (let k = 1; k < SECTION_POINTS; k++) {
      arc.push(arc[k - 1]! + Math.hypot(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1]));
    }
    const total = arc[SECTION_POINTS - 1]!;
    const row: number[] = [];
    for (let k = 0; k < SECTION_POINTS; k++) {
      let f = 0;
      if (z === r6(KEEL_Z_FRONT)) f |= F_SEAM;
      if ((k === 0 || k === 12) && z >= teZ - 1e-9 && z <= leZ + 1e-9) f |= F_SEAM;
      const px = rx + 8 + (z - KEEL_Z_TAIL) * KEEL_PX_SCALE;
      const py = ry + 128 + (arc[k]! - total / 2) * KEEL_PX_SCALE;
      row.push(sheet.add([pts[k]![0], pts[k]![1], z], pxToUv(px, py), f));
    }
    ids.push(row);
  }
  sheet.gridTris(ids);
  orientSheet(sheet, ids[Math.floor(rows.length / 2)]![6]!, [0, -1, 0]);
  const n = sheetNormals(sheet);
  const UP: Vec3 = [0, 1, 0];

  // S1: smooth seam, ring normals = keel normals at the front row.
  const front = ids[rowOf.get(r6(KEEL_Z_FRONT))!]!;
  const s1 = ringFrom(
    'S1',
    false,
    false,
    front.map((v) => sheet.get(v)),
    front.map((v) => n[v]!),
  );
  for (const v of front) {
    sheet.normalOverride.set(v, n[v]!);
    sheet.offsetOverride.set(v, n[v]!);
  }

  // S2 / S3: crease seams along the top edges. Offset = miter of keel wall and wing plane.
  const wingRing = (side: 0 | 12, slot: SlotId): BoundaryRing => {
    const pts: Vec3[] = [];
    const nrm: Vec3[] = [];
    for (let k = 0; k < WING_RING_POINTS; k++) {
      const v = ids[rowOf.get(wingRingZ(k))!]![side]!;
      const isFront = k === WING_RING_POINTS - 1;
      const m = isFront ? n[v]! : normalize(add(n[v]!, UP));
      if (!isFront) sheet.offsetOverride.set(v, m);
      pts.push(sheet.get(v));
      nrm.push(m);
    }
    return ringFrom(slot, false, true, pts, nrm);
  };
  const s2 = wingRing(0, 'S2');
  const s3 = wingRing(12, 'S3');

  // S5: canard rings on the keel walls at y = -0.025 (offset = wall normal, keel shell untouched).
  const canardRing = (k: 2 | 10, slot: SlotId): BoundaryRing => {
    const pts: Vec3[] = [];
    const nrm: Vec3[] = [];
    for (let j = CANARD_RING_POINTS - 1; j >= 0; j--) {
      const v = ids[rowOf.get(canardRingZ(j))!]![k]!;
      pts.push(sheet.get(v));
      nrm.push(n[v]!);
    }
    return ringFrom(slot, false, true, pts, nrm);
  };
  const s5l = canardRing(2, 'S5L');
  const s5r = canardRing(10, 'S5R');

  // S4: tail deck tab, a separate flat sheet whose perimeter is the closed ring.
  const deck = new Sheet();
  const [tx, ty] = ATLAS_REGIONS.tail;
  const deckIds: number[][] = [];
  for (let zi = 0; zi < DECK_ZS.length; zi++) {
    const row: number[] = [];
    for (let xi = 0; xi < DECK_XS.length; xi++) {
      const x = DECK_XS[xi]!;
      const z = DECK_ZS[zi]!;
      const long = xi === 0 || xi === DECK_XS.length - 1;
      const px = tx + 290 + (x + DECK_HALF_W) * 800;
      const py = ty + 40 + (DECK_Z_FRONT - z) * 800;
      row.push(deck.add([x, DECK_Y, z], pxToUv(px, py), long ? F_SEAM : 0));
    }
    deckIds.push(row);
  }
  deck.gridTris(deckIds);
  orientSheet(deck, deckIds[2]![1]!, UP);
  for (let i = 0; i < deck.count; i++) deck.offsetOverride.set(i, UP);
  const deckPts = Array.from({ length: 16 }, (_, i) => deckRingPoint(i));
  const s4 = ringFrom(
    'S4',
    true,
    true,
    deckPts,
    deckPts.map(() => UP),
  );

  const parts: MeshData[] = [shell(sheet, { name: 'keel' }), shell(deck, { name: 'keel-deck' })];
  const belly: SurfaceFrame[] = BELLY_Z.map((z) => ({
    position: [0, -keelDepth(z), z],
    normal: [0, -1, 0],
    aft: [0, 0, -1],
  }));
  return {
    module: {
      key: 'keel',
      variant: 'v_fold',
      parts,
      seams: [],
      explodeDir: [0, 0, 0],
      explodeDist: 0,
      center: [0, -0.03, -0.14],
    },
    rings: { S1: s1, S2: s2, S3: s3, S4: s4, S5L: s5l, S5R: s5r },
    belly,
    keelPx: { scale: KEEL_PX_SCALE, x0: rx + 8, y0: ry + 128 },
  };
}

function ringFrom(slot: SlotId, closed: boolean, crease: boolean, pts: Vec3[], nrm: Vec3[]): BoundaryRing {
  const points = new Float32Array(pts.length * 3);
  const normals = new Float32Array(pts.length * 3);
  const uvs = new Float32Array(pts.length * 2);
  let acc = 0;
  const arc = [0];
  for (let i = 1; i < pts.length; i++) {
    acc += Math.hypot(...sub(pts[i]!, pts[i - 1]!));
    arc.push(acc);
  }
  pts.forEach((p, i) => {
    points.set(p, i * 3);
    normals.set(nrm[i]!, i * 3);
    uvs.set([acc > 0 ? arc[i]! / acc : 0, 0], i * 2);
  });
  return { slot, closed, points, normals, uvs, crease };
}

export function ringPoint(r: BoundaryRing, i: number): Vec3 {
  return [r.points[i * 3]!, r.points[i * 3 + 1]!, r.points[i * 3 + 2]!];
}
export function ringNormal(r: BoundaryRing, i: number): Vec3 {
  return [r.normals[i * 3]!, r.normals[i * 3 + 1]!, r.normals[i * 3 + 2]!];
}
export function ringCount(r: BoundaryRing): number {
  return r.points.length / 3;
}

/** Cross-stitch placements along a polyline: one stitch every 0.018 L, lifted just above the paper. */
export function stitchRun(slot: SlotId, pts: Vec3[], normalAt: (i: number) => Vec3, acrossAt: (i: number, tangent: Vec3) => Vec3, closed = false): StitchRun {
  const run: StitchRun = { slot, centers: [], normals: [], across: [] };
  const poly = closed ? [...pts, pts[0]!] : pts;
  const seg: number[] = [0];
  for (let i = 1; i < poly.length; i++) seg.push(seg[i - 1]! + Math.hypot(...sub(poly[i]!, poly[i - 1]!)));
  const total = seg[seg.length - 1]!;
  const count = Math.max(1, Math.floor(total / 0.018));
  const step = total / count;
  let j = 0;
  for (let s = step / 2; s < total; s += step) {
    while (j + 1 < seg.length - 1 && seg[j + 1]! < s) j++;
    const a = poly[j]!;
    const b = poly[j + 1]!;
    const f = (s - seg[j]!) / Math.max(1e-9, seg[j + 1]! - seg[j]!);
    const p: Vec3 = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    const tangent = normalize(sub(b, a));
    const nrm = normalAt(j % pts.length);
    run.centers.push(add(p, scale(nrm, 0.0024)));
    run.normals.push(nrm);
    run.across.push(acrossAt(j % pts.length, tangent));
  }
  return run;
}
