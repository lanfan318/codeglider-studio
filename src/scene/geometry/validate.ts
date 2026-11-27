// Automated geometry gate: finite data, no degenerate triangles, seams closed, normals continuous on
// smooth seams, triangle budget. Pure TypeScript (runs in Vitest and, in debug mode, in the browser).
import { ringNormal, ringPoint } from './keel';
import { SHELL_T, type BoundaryRing, type MeshData, type ModuleGeometry, type SlotId, type Vec3 } from './types';

export interface ValidateOptions {
  /** Max distance between matching shell vertices on the two sides of a seam (L). */
  seamTolerance: number;
  /** Max normal angle across smooth seams (degrees). */
  smoothAngleDeg: number;
  /** Triangles with area <= this are degenerate. */
  minArea: number;
  /** Glider triangle budget (paper modules, hardware excluded). */
  triangleBudget: number;
}

export const DEFAULT_VALIDATE: ValidateOptions = { seamTolerance: 1e-5, smoothAngleDeg: 2, minArea: 1e-9, triangleBudget: 40_000 };

export interface ValidationReport {
  ok: boolean;
  triangles: number;
  nonFinite: number;
  degenerate: number;
  badIndices: number;
  maxSeamGap: number;
  maxSmoothAngleDeg: number;
  seamsChecked: number;
  errors: string[];
}

export interface ValidatableGlider {
  modules: Record<string, ModuleGeometry>;
  rings: Record<SlotId, BoundaryRing>;
}

class VertexHash {
  private readonly cells = new Map<string, number[]>();
  constructor(
    private readonly mesh: MeshData[],
    private readonly cell = 0.004,
  ) {
    mesh.forEach((m, mi) => {
      for (let i = 0; i < m.positions.length / 3; i++) {
        const k = this.key(m.positions[i * 3]!, m.positions[i * 3 + 1]!, m.positions[i * 3 + 2]!);
        const list = this.cells.get(k);
        const packed = mi * 1e7 + i;
        if (list) list.push(packed);
        else this.cells.set(k, [packed]);
      }
    });
  }
  private key(x: number, y: number, z: number): string {
    return `${Math.floor(x / this.cell)},${Math.floor(y / this.cell)},${Math.floor(z / this.cell)}`;
  }
  /** Nearest distance to p and, among vertices within `tol`, the best normal agreement with `n`. */
  query(p: Vec3, n: Vec3 | null, tol: number): { dist: number; angleDeg: number } {
    const cx = Math.floor(p[0] / this.cell);
    const cy = Math.floor(p[1] / this.cell);
    const cz = Math.floor(p[2] / this.cell);
    let best = Infinity;
    let bestDot = -2;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          const list = this.cells.get(`${cx + dx},${cy + dy},${cz + dz}`);
          if (!list) continue;
          for (const packed of list) {
            const m = this.mesh[Math.floor(packed / 1e7)]!;
            const i = packed % 1e7;
            const d = Math.hypot(m.positions[i * 3]! - p[0], m.positions[i * 3 + 1]! - p[1], m.positions[i * 3 + 2]! - p[2]);
            if (d < best) best = d;
            if (n && d <= tol) {
              const dt = m.normals[i * 3]! * n[0] + m.normals[i * 3 + 1]! * n[1] + m.normals[i * 3 + 2]! * n[2];
              if (dt > bestDot) bestDot = dt;
            }
          }
        }
    const angleDeg = bestDot > -2 ? (Math.acos(Math.min(1, Math.max(-1, bestDot))) * 180) / Math.PI : 180;
    return { dist: best, angleDeg };
  }
}

export function checkMesh(m: MeshData, minArea: number): { nonFinite: number; degenerate: number; badIndices: number } {
  let nonFinite = 0;
  let degenerate = 0;
  let badIndices = 0;
  for (const arr of [m.positions, m.normals, m.uvs, m.paper]) for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i]!)) nonFinite++;
  const nv = m.positions.length / 3;
  const P = m.positions;
  for (let i = 0; i < m.indices.length; i += 3) {
    const a = m.indices[i]!;
    const b = m.indices[i + 1]!;
    const c = m.indices[i + 2]!;
    if (a >= nv || b >= nv || c >= nv || a === b || b === c || a === c) {
      badIndices++;
      continue;
    }
    const ux = P[b * 3]! - P[a * 3]!;
    const uy = P[b * 3 + 1]! - P[a * 3 + 1]!;
    const uz = P[b * 3 + 2]! - P[a * 3 + 2]!;
    const vx = P[c * 3]! - P[a * 3]!;
    const vy = P[c * 3 + 1]! - P[a * 3 + 1]!;
    const vz = P[c * 3 + 2]! - P[a * 3 + 2]!;
    const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    if (!(area > minArea)) degenerate++;
  }
  return { nonFinite, degenerate, badIndices };
}

export function validateGeometry(g: ValidatableGlider, options: Partial<ValidateOptions> = {}): ValidationReport {
  const o = { ...DEFAULT_VALIDATE, ...options };
  const report: ValidationReport = {
    ok: true,
    triangles: 0,
    nonFinite: 0,
    degenerate: 0,
    badIndices: 0,
    maxSeamGap: 0,
    maxSmoothAngleDeg: 0,
    seamsChecked: 0,
    errors: [],
  };
  const modules = Object.values(g.modules);
  for (const mod of modules) {
    for (const part of mod.parts) {
      const r = checkMesh(part, o.minArea);
      report.nonFinite += r.nonFinite;
      report.degenerate += r.degenerate;
      report.badIndices += r.badIndices;
      report.triangles += part.indices.length / 3;
      if (r.nonFinite) report.errors.push(`${part.name}: ${r.nonFinite} non-finite values`);
      if (r.degenerate) report.errors.push(`${part.name}: ${r.degenerate} degenerate triangles`);
      if (r.badIndices) report.errors.push(`${part.name}: ${r.badIndices} bad indices`);
    }
  }
  const keel = g.modules.keel;
  if (!keel) {
    report.errors.push('missing keel');
  } else {
    const keelHash = new VertexHash(keel.parts);
    for (const mod of modules) {
      if (mod.key === 'keel' || mod.seams.length === 0) continue;
      const modHash = new VertexHash(mod.parts);
      for (const seam of mod.seams) {
        const ring = g.rings[seam.slot];
        if (!ring) {
          report.errors.push(`${mod.key}: unknown ring ${seam.slot}`);
          continue;
        }
        report.seamsChecked++;
        for (const i of seam.indices) {
          const p = ringPoint(ring, i);
          const n = ringNormal(ring, i);
          for (const sgn of [1, -1]) {
            const q: Vec3 = [p[0] + sgn * SHELL_T * n[0], p[1] + sgn * SHELL_T * n[1], p[2] + sgn * SHELL_T * n[2]];
            const sn: Vec3 = [sgn * n[0], sgn * n[1], sgn * n[2]];
            const a = keelHash.query(q, ring.crease ? null : sn, o.seamTolerance);
            const b = modHash.query(q, ring.crease ? null : sn, o.seamTolerance);
            const gap = Math.max(a.dist, b.dist);
            if (gap > report.maxSeamGap) report.maxSeamGap = gap;
            if (!ring.crease) {
              const ang = Math.max(a.angleDeg, b.angleDeg);
              if (ang > report.maxSmoothAngleDeg) report.maxSmoothAngleDeg = ang;
            }
          }
        }
      }
    }
  }
  if (report.maxSeamGap > o.seamTolerance) report.errors.push(`seam gap ${report.maxSeamGap.toExponential(2)} > ${o.seamTolerance}`);
  if (report.maxSmoothAngleDeg > o.smoothAngleDeg) report.errors.push(`smooth seam normal angle ${report.maxSmoothAngleDeg.toFixed(2)} deg > ${o.smoothAngleDeg}`);
  if (report.triangles > o.triangleBudget) report.errors.push(`triangles ${report.triangles} > budget ${o.triangleBudget}`);
  report.ok = report.errors.length === 0;
  return report;
}
