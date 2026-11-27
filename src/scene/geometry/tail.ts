// Tail module on the S4 deck ring plus canards (or flush caps) on the S5 rings. Pure TypeScript.
// twin_fin | vortex_canard | single_fin | torn_tail.
import type { TailSpec, TailVariant } from '../../spec/types';
import { CANARD_Y, DECK_LEFT, DECK_RIGHT, DECK_Y, keelDepth, ringCount, ringNormal, ringPoint } from './keel';
import { cross, deg, lerp, makeNoise3, normalize, sub } from './math';
import { F_SEAM, Sheet, mergeMeshes, orientSheet, shell } from './shell';
import { ATLAS_REGIONS, pxToUv, type BoundaryRing, type MeshData, type ModuleGeometry, type SurfaceFrame, type Vec3 } from './types';

interface FinDef {
  kind: 'side' | 'center';
  side: 'L' | 'R';
  height: number;
  cantDeg: number;
}
interface TailShape {
  fins: FinDef[];
  sweepDeg: number;
  rakeDeg: number;
  tear: number;
  bendDeg: number;
  canard: boolean;
}

export const TAIL_SHAPES: Record<TailVariant, TailShape> = {
  twin_fin: {
    fins: [
      { kind: 'side', side: 'L', height: 0.16, cantDeg: -12 },
      { kind: 'side', side: 'R', height: 0.16, cantDeg: 12 },
    ],
    sweepDeg: 40,
    rakeDeg: 14,
    tear: 0,
    bendDeg: 0,
    canard: false,
  },
  vortex_canard: {
    fins: [
      { kind: 'side', side: 'L', height: 0.1, cantDeg: -35 },
      { kind: 'side', side: 'R', height: 0.1, cantDeg: 35 },
    ],
    sweepDeg: 55,
    rakeDeg: 28,
    tear: 0,
    bendDeg: 0,
    canard: true,
  },
  single_fin: { fins: [{ kind: 'center', side: 'L', height: 0.13, cantDeg: 0 }], sweepDeg: 45, rakeDeg: 10, tear: 0, bendDeg: 0, canard: false },
  torn_tail: { fins: [{ kind: 'center', side: 'L', height: 0.095, cantDeg: 0 }], sweepDeg: 35, rakeDeg: 8, tear: 0.4, bendDeg: 9, canard: false },
};

const ROOT_LE = -0.34;
const ROOT_TE = -0.5;
const FIN_PX = 900;

export type TailInput = Pick<TailSpec, 'variant' | 'seed' | 'canard' | 'fins'>;

export interface TailResult {
  tail: ModuleGeometry;
  canardL: ModuleGeometry;
  canardR: ModuleGeometry;
  /** Where a gold crest is embossed (outer face of the first fin). */
  crest: SurfaceFrame;
  /** Fin tip, for trail emitters. */
  tip: Vec3;
}

export function buildTail(spec: TailInput, s4: BoundaryRing, s5l: BoundaryRing, s5r: BoundaryRing): TailResult {
  const shape = TAIL_SHAPES[spec.variant];
  const noise = makeNoise3((spec.seed ^ 0x7a11) >>> 0);
  const tear = spec.variant === 'torn_tail' ? Math.max(shape.tear, spec.fins[0]?.tear ?? 0) : 0;
  const parts: MeshData[] = [];
  let crest: SurfaceFrame | null = null;
  let tip: Vec3 = [0, DECK_Y + 0.1, -0.52];
  const used = new Set<number>();
  const [tx, ty] = ATLAS_REGIONS.tail;
  const uvOf = (p: Vec3): [number, number] => pxToUv(tx + 10 + (p[2] + 0.58) * FIN_PX, ty + 236 - (p[1] - DECK_Y) * FIN_PX);

  for (const fin of shape.fins) {
    const H = fin.height;
    const leTop = ROOT_LE - H * Math.tan(deg(shape.sweepDeg));
    const teTop = ROOT_TE - H * Math.tan(deg(shape.rakeDeg));
    const zAt = (c: number, eta: number, rootZ: number): number =>
      lerp(rootZ, lerp(leTop, teTop, c / 5), eta) - 0.014 * Math.sin(Math.PI * eta) * (1 - c / 5);
    const sheet = new Sheet();
    const ids: number[][] = [];
    if (fin.kind === 'side') {
      const ringIdx = fin.side === 'L' ? DECK_LEFT : DECK_RIGHT;
      const cant = deg(fin.cantDeg);
      const R = 8;
      for (let r = 0; r <= R; r++) {
        const eta = r / R;
        const row: number[] = [];
        for (let c = 0; c < 6; c++) {
          const root = ringPoint(s4, ringIdx[c]!);
          const p: Vec3 = r === 0 ? root : [root[0] + eta * H * Math.sin(cant), DECK_Y + eta * H * Math.cos(cant), zAt(c, eta, root[2])];
          const id = sheet.add(p, uvOf(p), r === 0 ? F_SEAM : 0);
          if (r === 0) {
            sheet.offsetOverride.set(id, ringNormal(s4, ringIdx[c]!));
            used.add(ringIdx[c]!);
          }
          row.push(id);
        }
        ids.push(row);
      }
      sheet.gridTris(ids);
      const sgn = fin.side === 'L' ? -1 : 1;
      orientSheet(sheet, ids[4]![2]!, [sgn * Math.cos(cant), -sgn * Math.sin(cant), 0]);
      parts.push(shell(sheet, { name: `fin-${fin.side}`, flatShading: true }));
      if (!crest && fin.side === 'L') crest = finFrame(sheet, ids, 5, 2, [-1, 0, 0]);
      tip = sheet.get(ids[R]![5]!);
    } else {
      const R = 6;
      const bend = deg(shape.bendDeg);
      for (let r = 0; r <= 2 * R; r++) {
        const eta = r <= R ? r / R : (2 * R - r) / R;
        const wall = r < R ? -1 : r > R ? 1 : 0;
        const row: number[] = [];
        for (let c = 0; c < 6; c++) {
          const ri = wall <= 0 && r <= R ? DECK_LEFT[c]! : DECK_RIGHT[c]!;
          const root = ringPoint(s4, ri);
          const notch = Math.max(0, 1 - Math.abs(c - 2.6) / 1.4);
          const Hc = H * (1 - tear * notch);
          let p: Vec3;
          if (r === 0 || r === 2 * R) {
            p = root;
          } else {
            const y = DECK_Y + Hc * eta;
            let x = wall * 0.05 * Math.pow(1 - eta, 3);
            let z = zAt(c, eta, root[2]);
            if (tear > 0) {
              x += (y - DECK_Y) * Math.tan(bend) * eta * eta + 0.004 * noise(c * 0.9, eta * 3, 1.1) * eta;
              z += 0.004 * noise(c * 0.7, eta * 3, 4.4) * eta;
              if (c === 5) z -= 0.012 * Math.abs(noise(eta * 5, 2, 2)) * eta;
            }
            p = [x, y, z];
          }
          const edge = r === 0 || r === 2 * R;
          const id = sheet.add(p, uvOf(p), edge ? F_SEAM : 0);
          if (edge) {
            sheet.offsetOverride.set(id, ringNormal(s4, ri));
            used.add(ri);
          }
          row.push(id);
        }
        ids.push(row);
      }
      sheet.gridTris(ids);
      orientSheet(sheet, ids[2]![2]!, [-1, 0, 0]);
      parts.push(shell(sheet, { name: `fin-center-${spec.variant}`, flatShading: true }));
      crest = finFrame(sheet, ids, 3, 2, [-1, 0, 0]);
      tip = sheet.get(ids[R]![5]!);
    }
  }

  const canardL = buildCanard(spec, shape.canard, 'L', s5l);
  const canardR = buildCanard(spec, shape.canard, 'R', s5r);

  return {
    tail: {
      key: 'tail',
      variant: spec.variant,
      parts: parts.length > 1 ? [mergeMeshes(parts, `tail-${spec.variant}`)] : parts,
      seams: [{ slot: 'S4', indices: [...used].sort((a, b) => a - b) }],
      explodeDir: normalize([0, 0.3, -1]),
      explodeDist: 0.35,
      center: [0, DECK_Y + 0.06, -0.45],
    },
    canardL,
    canardR,
    crest: crest ?? { position: [-0.05, DECK_Y + 0.05, -0.42], normal: [-1, 0, 0], aft: [0, 0, -1] },
    tip,
  };
}

function finFrame(sheet: Sheet, ids: number[][], r: number, c: number, outward: Vec3): SurfaceFrame {
  const p = sheet.get(ids[r]![c]!);
  const a = sub(sheet.get(ids[r]![c + 1]!), p);
  const b = sub(sheet.get(ids[r + 1]![c]!), p);
  let n = normalize(cross(a, b));
  if (n[0] * outward[0] + n[1] * outward[1] + n[2] * outward[2] < 0) n = [-n[0], -n[1], -n[2]];
  return { position: p, normal: n, aft: normalize(a) };
}

/** Swept canard winglet on S5 (vortex_canard), otherwise a flush folded cap sealing the slot. */
function buildCanard(spec: TailInput, active: boolean, side: 'L' | 'R', ring: BoundaryRing): ModuleGeometry {
  const sgn = side === 'L' ? -1 : 1;
  const K = ringCount(ring);
  const sheet = new Sheet();
  const ids: number[][] = [];
  const [kx, ky] = ATLAS_REGIONS.keel;
  const ox = kx + (side === 'L' ? 12 : 200);
  const oy = ky + 196;
  const uvOf = (p: Vec3): [number, number] => pxToUv(ox + Math.abs(p[0]) * 900, oy + (0.21 - p[2]) * 360);
  if (active) {
    const c = spec.canard ?? { span: 0.12, sweepDeg: 50, incidenceDeg: 3 };
    const span = Math.max(0.08, c.span);
    const tanSw = Math.tan(deg(c.sweepDeg));
    const leRoot = ringPoint(ring, 0)[2];
    const teRoot = ringPoint(ring, K - 1)[2];
    const R = 6;
    for (let r = 0; r <= R; r++) {
      const s = r / R;
      const le = leRoot - s * span * tanSw;
      const te = lerp(teRoot, le - 0.025, s);
      const row: number[] = [];
      for (let j = 0; j < K; j++) {
        const t = j / (K - 1);
        const root = ringPoint(ring, j);
        const chord = le - te;
        const p: Vec3 =
          r === 0
            ? root
            : [root[0] + sgn * s * span, CANARD_Y + s * span * Math.tan(deg(-8)) - (t - 0.5) * chord * Math.sin(deg(c.incidenceDeg)), le - t * chord];
        const id = sheet.add(p, uvOf(p), r === 0 ? F_SEAM : 0);
        if (r === 0) sheet.offsetOverride.set(id, ringNormal(ring, j));
        row.push(id);
      }
      ids.push(row);
    }
    sheet.gridTris(ids);
    orientSheet(sheet, ids[3]![4]!, [0, 1, 0]);
  } else {
    for (let r = 0; r < 3; r++) {
      const row: number[] = [];
      for (let j = 0; j < K; j++) {
        const root = ringPoint(ring, j);
        const n = ringNormal(ring, j);
        const h = keelDepth(root[2]);
        const d = normalize([-sgn * 0.012, -h, 0]);
        const down = r === 0 ? 0 : r === 1 ? 0.004 : 0.016;
        const lift = r === 0 ? 0 : 0.0032;
        const p: Vec3 = r === 0 ? root : [root[0] + n[0] * lift + d[0] * down, root[1] + n[1] * lift + d[1] * down, root[2] + n[2] * lift];
        const id = sheet.add(p, uvOf(p), r === 0 ? F_SEAM : 0);
        if (r === 0) sheet.offsetOverride.set(id, n);
        row.push(id);
      }
      ids.push(row);
    }
    sheet.gridTris(ids);
    orientSheet(sheet, ids[1]![4]!, ringNormal(ring, 4));
  }
  return {
    key: side === 'L' ? 'canardL' : 'canardR',
    variant: active ? 'vortex_canard' : 'flush_cap',
    parts: [shell(sheet, { name: `canard${side}`, flatShading: true })],
    seams: [{ slot: side === 'L' ? 'S5L' : 'S5R', indices: Array.from({ length: K }, (_, j) => j) }],
    explodeDir: normalize([sgn, 0.4, 0.6]),
    explodeDist: 0.3,
    center: active ? [sgn * 0.07, CANARD_Y, 0.13] : [sgn * 0.01, CANARD_Y, 0.14],
  };
}
