// Mid-surface sheets and the double-layer paper shell (±SHELL_T) with darkened edge strips. Pure TypeScript.
import { add, cross, dot, normalize, scale, sub } from './math';
import { EDGE_SHADE, SHELL_T, UNDER_INK, type MeshData, type PartMaterial, type Vec3 } from './types';

/** Vertex lies on a keel seam: edges between two seam vertices get no edge strip. */
export const F_SEAM = 1;
/** Vertex lies on an internal crease duplicated across sub-sheets: no edge strip between two of them. */
export const F_INTERNAL = 2;

/** A single-layer mid-surface under construction. Triangles are counter-clockwise seen from the normal side. */
export class Sheet {
  readonly pos: number[] = [];
  readonly uv: number[] = [];
  readonly flags: number[] = [];
  readonly idx: number[] = [];
  /** Shading normals that must be kept verbatim (smooth seams). */
  readonly normalOverride = new Map<number, Vec3>();
  /** Shell offset directions that must be kept verbatim (all seams). */
  readonly offsetOverride = new Map<number, Vec3>();

  get count(): number {
    return this.pos.length / 3;
  }

  add(p: Vec3, uv: [number, number], flags = 0): number {
    this.pos.push(p[0], p[1], p[2]);
    this.uv.push(uv[0], uv[1]);
    this.flags.push(flags);
    return this.count - 1;
  }

  get(i: number): Vec3 {
    return [this.pos[i * 3]!, this.pos[i * 3 + 1]!, this.pos[i * 3 + 2]!];
  }

  set(i: number, p: Vec3): void {
    this.pos[i * 3] = p[0];
    this.pos[i * 3 + 1] = p[1];
    this.pos[i * 3 + 2] = p[2];
  }

  tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }

  /** Quad a-b-c-d in counter-clockwise order, split along the shorter diagonal. */
  quad(a: number, b: number, c: number, d: number): void {
    const pa = this.get(a);
    const pb = this.get(b);
    const pc = this.get(c);
    const pd = this.get(d);
    const ac = Math.hypot(pa[0] - pc[0], pa[1] - pc[1], pa[2] - pc[2]);
    const bd = Math.hypot(pb[0] - pd[0], pb[1] - pd[1], pb[2] - pd[2]);
    if (ac <= bd) {
      this.idx.push(a, b, c, a, c, d);
    } else {
      this.idx.push(a, b, d, b, c, d);
    }
  }

  /** Triangulates a vertex grid ids[row][col]. Rows advance along +v, columns along +u. */
  gridTris(ids: number[][]): void {
    for (let r = 0; r + 1 < ids.length; r++) {
      const r0 = ids[r]!;
      const r1 = ids[r + 1]!;
      for (let c = 0; c + 1 < r0.length; c++) this.quad(r0[c]!, r0[c + 1]!, r1[c + 1]!, r1[c]!);
    }
  }

  /** Reverses every triangle (flips the sheet's front side). */
  flip(): void {
    for (let i = 0; i < this.idx.length; i += 3) {
      const t = this.idx[i + 1]!;
      this.idx[i + 1] = this.idx[i + 2]!;
      this.idx[i + 2] = t;
    }
  }
}

/** Area-weighted vertex normals of a sheet (before overrides). */
export function sheetNormals(sheet: Sheet): Vec3[] {
  const n: Vec3[] = Array.from({ length: sheet.count }, () => [0, 0, 0] as Vec3);
  const { idx } = sheet;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i]!;
    const b = idx[i + 1]!;
    const c = idx[i + 2]!;
    const pa = sheet.get(a);
    const fn = cross(sub(sheet.get(b), pa), sub(sheet.get(c), pa));
    for (const v of [a, b, c]) {
      const t = n[v]!;
      t[0] += fn[0];
      t[1] += fn[1];
      t[2] += fn[2];
    }
  }
  return n.map((v) => normalize(v));
}

/** Makes sure vertex `probe` faces `expected`; flips the whole sheet otherwise. */
export function orientSheet(sheet: Sheet, probe: number, expected: Vec3): void {
  const n = sheetNormals(sheet)[probe]!;
  if (dot(n, expected) < 0) sheet.flip();
}

export interface ShellOptions {
  name: string;
  material?: PartMaterial;
  thickness?: number;
  flatShading?: boolean;
  /** Rotates shading normals after computation (used for per-strip fold tilt). */
  tweakNormal?: (i: number, n: Vec3) => Vec3;
}

/** Turns a mid-surface into a closed double-layer paper shell with darkened edge strips. */
export function shell(sheet: Sheet, opts: ShellOptions): MeshData {
  const t = opts.thickness ?? SHELL_T;
  const nv = sheet.count;
  const computed = sheetNormals(sheet);
  const normals: Vec3[] = computed.map((n, i) => {
    const o = sheet.normalOverride.get(i);
    if (o) return o;
    return opts.tweakNormal ? normalize(opts.tweakNormal(i, n)) : n;
  });
  const offsets: Vec3[] = normals.map((n, i) => sheet.offsetOverride.get(i) ?? n);

  // Boundary edges (used by exactly one triangle).
  const { idx, flags } = sheet;
  const edges = new Map<number, { a: number; b: number; c: number; n: number }>();
  for (let i = 0; i < idx.length; i += 3) {
    const tri = [idx[i]!, idx[i + 1]!, idx[i + 2]!];
    for (let e = 0; e < 3; e++) {
      const a = tri[e]!;
      const b = tri[(e + 1) % 3]!;
      const c = tri[(e + 2) % 3]!;
      const key = a < b ? a * nv + b : b * nv + a;
      const hit = edges.get(key);
      if (hit) hit.n++;
      else edges.set(key, { a, b, c, n: 1 });
    }
  }
  const strips: { a: number; b: number; c: number }[] = [];
  for (const e of edges.values()) {
    if (e.n !== 1) continue;
    const fa = flags[e.a]!;
    const fb = flags[e.b]!;
    if (fa & fb & F_SEAM) continue;
    if (fa & fb & F_INTERNAL) continue;
    strips.push(e);
  }

  const vCount = nv * 2 + strips.length * 4;
  const positions = new Float32Array(vCount * 3);
  const nrm = new Float32Array(vCount * 3);
  const uvs = new Float32Array(vCount * 2);
  const paper = new Float32Array(vCount * 2);
  const indices = new Uint32Array(idx.length * 2 + strips.length * 6);

  const put = (v: number, p: Vec3, n: Vec3, u: number, w: number, ink: number, shade: number): void => {
    positions[v * 3] = p[0];
    positions[v * 3 + 1] = p[1];
    positions[v * 3 + 2] = p[2];
    nrm[v * 3] = n[0];
    nrm[v * 3 + 1] = n[1];
    nrm[v * 3 + 2] = n[2];
    uvs[v * 2] = u;
    uvs[v * 2 + 1] = w;
    paper[v * 2] = ink;
    paper[v * 2 + 1] = shade;
  };

  for (let i = 0; i < nv; i++) {
    const p = sheet.get(i);
    const n = normals[i]!;
    const o = offsets[i]!;
    const u = sheet.uv[i * 2]!;
    const w = sheet.uv[i * 2 + 1]!;
    put(i, add(p, scale(o, t)), n, u, w, 1, 1);
    put(nv + i, sub(p, scale(o, t)), scale(n, -1), u, w, UNDER_INK, 0.93);
  }
  let k = 0;
  for (let i = 0; i < idx.length; i += 3) {
    indices[k++] = idx[i]!;
    indices[k++] = idx[i + 1]!;
    indices[k++] = idx[i + 2]!;
  }
  for (let i = 0; i < idx.length; i += 3) {
    indices[k++] = nv + idx[i]!;
    indices[k++] = nv + idx[i + 2]!;
    indices[k++] = nv + idx[i + 1]!;
  }
  let v = nv * 2;
  for (const e of strips) {
    const pa = sheet.get(e.a);
    const pb = sheet.get(e.b);
    const pc = sheet.get(e.c);
    const oa = offsets[e.a]!;
    const ob = offsets[e.b]!;
    const nAvg = normalize(add(normals[e.a]!, normals[e.b]!));
    let out = normalize(cross(sub(pb, pa), nAvg));
    if (dot(out, sub(pc, pa)) > 0) out = scale(out, -1);
    const ta = add(pa, scale(oa, t));
    const tb = add(pb, scale(ob, t));
    const ba = sub(pa, scale(oa, t));
    const bb = sub(pb, scale(ob, t));
    const ua = [sheet.uv[e.a * 2]!, sheet.uv[e.a * 2 + 1]!] as const;
    const ub = [sheet.uv[e.b * 2]!, sheet.uv[e.b * 2 + 1]!] as const;
    put(v, ta, out, ua[0], ua[1], 0, EDGE_SHADE);
    put(v + 1, tb, out, ub[0], ub[1], 0, EDGE_SHADE);
    put(v + 2, bb, out, ub[0], ub[1], 0, EDGE_SHADE);
    put(v + 3, ba, out, ua[0], ua[1], 0, EDGE_SHADE);
    const fn = cross(sub(bb, ta), sub(tb, ta));
    if (dot(fn, out) >= 0) {
      indices.set([v, v + 2, v + 1, v, v + 3, v + 2], k);
    } else {
      indices.set([v, v + 1, v + 2, v, v + 2, v + 3], k);
    }
    k += 6;
    v += 4;
  }
  return {
    name: opts.name,
    material: opts.material ?? 'paper',
    positions,
    normals: nrm,
    uvs,
    paper,
    indices,
    flatShading: opts.flatShading ?? false,
  };
}

/** Plain single-layer mesh (no shell), e.g. for metal parts built as closed solids. */
export function solid(sheet: Sheet, name: string, material: PartMaterial, flatShading = false): MeshData {
  const n = sheetNormals(sheet).map((v, i) => sheet.normalOverride.get(i) ?? v);
  const nv = sheet.count;
  const normals = new Float32Array(nv * 3);
  n.forEach((v, i) => normals.set(v, i * 3));
  const paper = new Float32Array(nv * 2);
  for (let i = 0; i < nv; i++) {
    paper[i * 2] = 1;
    paper[i * 2 + 1] = 1;
  }
  return {
    name,
    material,
    positions: new Float32Array(sheet.pos),
    normals,
    uvs: new Float32Array(sheet.uv),
    paper,
    indices: new Uint32Array(sheet.idx),
    flatShading,
  };
}

/** Concatenates meshes that share one material into a single draw call. */
export function mergeMeshes(meshes: readonly MeshData[], name: string): MeshData {
  const vc = meshes.reduce((a, m) => a + m.positions.length / 3, 0);
  const ic = meshes.reduce((a, m) => a + m.indices.length, 0);
  const out: MeshData = {
    name,
    material: meshes[0]!.material,
    positions: new Float32Array(vc * 3),
    normals: new Float32Array(vc * 3),
    uvs: new Float32Array(vc * 2),
    paper: new Float32Array(vc * 2),
    indices: new Uint32Array(ic),
    flatShading: meshes[0]!.flatShading,
  };
  let v = 0;
  let i = 0;
  for (const m of meshes) {
    out.positions.set(m.positions, v * 3);
    out.normals.set(m.normals, v * 3);
    out.uvs.set(m.uvs, v * 2);
    out.paper.set(m.paper, v * 2);
    for (let k = 0; k < m.indices.length; k++) out.indices[i + k] = m.indices[k]! + v;
    v += m.positions.length / 3;
    i += m.indices.length;
  }
  return out;
}

/** Applies a rigid transform (3x3 rotation columns + translation) to a mesh in place. */
export function transformMesh(m: MeshData, ax: Vec3, ay: Vec3, az: Vec3, origin: Vec3): MeshData {
  const P = m.positions;
  const N = m.normals;
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i]!;
    const y = P[i + 1]!;
    const z = P[i + 2]!;
    P[i] = origin[0] + ax[0] * x + ay[0] * y + az[0] * z;
    P[i + 1] = origin[1] + ax[1] * x + ay[1] * y + az[1] * z;
    P[i + 2] = origin[2] + ax[2] * x + ay[2] * y + az[2] * z;
    const a = N[i]!;
    const b = N[i + 1]!;
    const c = N[i + 2]!;
    N[i] = ax[0] * a + ay[0] * b + az[0] * c;
    N[i + 1] = ax[1] * a + ay[1] * b + az[1] * c;
    N[i + 2] = ax[2] * a + ay[2] * b + az[2] * c;
  }
  return m;
}

export function triangleCount(parts: readonly MeshData[]): number {
  return parts.reduce((a, p) => a + p.indices.length / 3, 0);
}
