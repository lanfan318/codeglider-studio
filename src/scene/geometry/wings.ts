// Wing pair built from the S2 / S3 rings: one spanwise strip per WingPanel, planform per variant,
// dihedral / droop / scallops / tears applied before triangulation. Pure TypeScript.
import type { WingPanel, WingSpec, WingVariant } from '../../spec/types';
import { WING_RING_STEP, WING_RING_Z0, ringNormal, ringPoint } from './keel';
import { clamp, cross, deg, fbm3, lerp, makeNoise3, mulberry32, normalize, rotateAxis, smoothstep, sub } from './math';
import { F_INTERNAL, F_SEAM, Sheet, mergeMeshes, orientSheet, shell } from './shell';
import {
  ATLAS_REGIONS,
  pxToUv,
  type AtlasOutline,
  type BoundaryRing,
  type MeshData,
  type ModuleGeometry,
  type SurfaceFrame,
  type Vec3,
} from './types';

interface WingShape {
  halfSpan: number;
  rootLE: number;
  rootChord: number;
  sweepDeg: number;
  tipChord: number;
  dihedralDeg: number;
  stations: number;
  flat: boolean;
}

export const WING_SHAPES: Record<WingVariant, WingShape> = {
  royal_glider: { halfSpan: 0.52, rootLE: 0.16, rootChord: 0.56, sweepDeg: 28, tipChord: 0.22, dihedralDeg: 6, stations: 26, flat: false },
  supersonic_dart: { halfSpan: 0.3, rootLE: 0.2, rootChord: 0.66, sweepDeg: 62, tipChord: 0.04, dihedralDeg: 2, stations: 18, flat: true },
  fractal_batwing: { halfSpan: 0.6, rootLE: 0.12, rootChord: 0.5, sweepDeg: 38, tipChord: 0.1, dihedralDeg: -4, stations: 72, flat: true },
  ragged_scrap: { halfSpan: 0.4, rootLE: 0.12, rootChord: 0.5, sweepDeg: 20, tipChord: 0.25, dihedralDeg: 0, stations: 30, flat: true },
};

/** Ring S2/S3 sample range [TE, LE] used by a wing variant. */
export function wingRootRange(variant: WingVariant): [number, number] {
  const s = WING_SHAPES[variant];
  const le = Math.round((s.rootLE - WING_RING_Z0) / WING_RING_STEP);
  const te = Math.round((s.rootLE - s.rootChord - WING_RING_Z0) / WING_RING_STEP);
  return [te, le];
}

export type WingInput = Pick<WingSpec, 'variant' | 'panels' | 'asymmetry' | 'fractalDepth' | 'tears' | 'damage' | 'dihedralDeg' | 'seed'>;

export interface WingSideResult {
  module: ModuleGeometry;
  outline: AtlasOutline;
  /** Mid-surface frame at span fraction s, chord fraction t (top side). */
  sample: (s: number, t: number) => SurfaceFrame;
  tip: Vec3;
  span: number;
  panels: { owner: string; s0: number; s1: number }[];
}

const sq = (x: number): number => x * x;
const frac = (x: number): number => x - Math.floor(x);

export function buildWing(spec: WingInput, side: 'L' | 'R', ring: BoundaryRing): WingSideResult {
  const shape = WING_SHAPES[spec.variant];
  const v = spec.variant;
  const sgn = side === 'L' ? -1 : 1;
  const rng = mulberry32((spec.seed ^ (side === 'L' ? 0x1f3a : 0x7c21)) >>> 0);
  const noise = makeNoise3((spec.seed ^ (side === 'L' ? 0x91 : 0x93)) >>> 0);
  const asym = clamp(spec.asymmetry, -0.35, 0.35);
  let span = shape.halfSpan * (1 + 0.25 * asym * (side === 'L' ? 1 : -1));
  if (v === 'ragged_scrap') span *= 0.94 + 0.12 * rng();
  const [kTE, kLE] = wingRootRange(v);
  const C = kLE - kTE;
  const rootLE = ringPoint(ring, kLE)[2];
  const rootTE = ringPoint(ring, kTE)[2];
  const tanSweep = Math.tan(deg(shape.sweepDeg));
  const tipLE = rootLE - span * tanSweep;
  const dihedral = v === 'ragged_scrap' ? clamp(spec.dihedralDeg, -8, 8) : shape.dihedralDeg;
  const tanDih = Math.tan(deg(dihedral));
  const depth = Math.max(1, spec.fractalDepth || 0);
  const fingers = 3 + depth;
  const tears =
    v !== 'ragged_scrap'
      ? []
      : spec.tears.length > 0
        ? spec.tears.filter((t) => t.side === side)
        : [{ side, s: 0.35 + 0.4 * rng(), depth: 0.08 + 0.06 * rng() }];

  const LE = (s: number): number => {
    const lin = rootLE - span * tanSweep * s;
    switch (v) {
      case 'royal_glider':
        return lin - 0.045 * sq(smoothstep(0.7, 1, s));
      case 'supersonic_dart':
        return lin;
      case 'fractal_batwing':
        return lin + 0.06 * Math.sin(Math.PI * s) * (1 - 0.3 * s);
      case 'ragged_scrap':
        return lin + 0.008 * noise(s * 9, 0.5, 1.5) * smoothstep(0, 0.1, s);
    }
  };
  const TE = (s: number): number => {
    const le = LE(s);
    let te: number;
    switch (v) {
      case 'royal_glider':
        te = rootTE + (tipLE - shape.tipChord - rootTE) * s + 0.05 * sq(smoothstep(0.75, 1, s));
        break;
      case 'supersonic_dart':
        te = rootTE + (tipLE - shape.tipChord - rootTE) * s;
        break;
      case 'fractal_batwing': {
        te = rootTE + (tipLE - 0.02 - rootTE) * Math.pow(s, 1.1);
        const a = 0.16 * (0.4 + 0.6 * (1 - s));
        for (let d = 0; d < depth; d++) te += a * Math.pow(0.42, d) * Math.pow(Math.sin(Math.PI * frac(fingers * Math.pow(2, d) * s)), 0.65);
        break;
      }
      case 'ragged_scrap': {
        te = rootTE + (tipLE - shape.tipChord - rootTE) * s;
        te += 0.018 * Math.abs(noise(s * 23, 2.5, 0.5)) * smoothstep(0, 0.08, s);
        for (const t of tears) te += t.depth * Math.max(0, 1 - Math.abs(s - t.s) / 0.055);
        break;
      }
    }
    const minChord = v === 'fractal_batwing' ? 0.02 + 0.03 * (1 - s) : 0.035;
    return Math.min(te, le - minChord);
  };

  // Panels on this side -> strips proportional to weight.
  const mine = spec.panels.filter((p: WingPanel) => p.side === side).sort((a, b) => a.index - b.index);
  const owners = mine.length ? mine : [{ owner: '(module)', weight: 1, droopDeg: 0 } as WingPanel];
  const rawW = owners.map((p) => Math.max(0.2, p.weight));
  const sumW = rawW.reduce((a, b) => a + b, 0);
  let widths = rawW.map((w) => Math.max(0.12, w / sumW));
  const sumW2 = widths.reduce((a, b) => a + b, 0);
  widths = widths.map((w) => w / sumW2);
  const breaks = [0];
  for (const w of widths) breaks.push(breaks[breaks.length - 1]! + w);
  breaks[breaks.length - 1] = 1;
  const droopAt = (s: number): number => {
    let y = 0;
    owners.forEach((p, i) => {
      if (!p.droopDeg) return;
      const a = breaks[i]!;
      const b = breaks[i + 1]!;
      y += span * Math.tan(deg(p.droopDeg)) * clamp(s - a, 0, b - a);
    });
    return y;
  };

  const yAt = (s: number, t: number, chord: number): number => {
    let y = span * s * tanDih + droopAt(s);
    const rootFade = smoothstep(0, 0.12, s);
    switch (v) {
      case 'royal_glider':
        y += 0.01 * Math.sin(Math.PI * t) * rootFade * (1 - 0.4 * s);
        y -= 0.005 * (1 - smoothstep(0, 0.07, t * chord)) * smoothstep(0, 0.1, s);
        y += 0.012 * sq(smoothstep(0.65, 1, s));
        break;
      case 'supersonic_dart':
        y += 0.012 * Math.max(0, 1 - Math.abs(t - 0.42) / 0.58) * Math.pow(1 - s, 0.8) * smoothstep(0, 0.06, s);
        y -= 0.004 * (1 - smoothstep(0, 0.08, t));
        break;
      case 'fractal_batwing': {
        const u = fingers * s + 0.6 * (1 - t);
        y += 0.02 * Math.pow(s, 0.7) * Math.abs(frac(u) - 0.5) * 2 * smoothstep(0, 0.1, s);
        y += 0.06 * s * s * s + 0.008 * Math.sin(Math.PI * t) * rootFade;
        break;
      }
      case 'ragged_scrap':
        y += 0.016 * fbm3(noise, s * span * 14, t * chord * 14, 3.3, 3) * smoothstep(0, 0.15, s);
        y += 0.012 * smoothstep(0.82, 1, t) * noise(s * 11, 9.1, 0) * rootFade;
        y -= 0.02 * s * s;
        break;
    }
    if (spec.damage > 0 && v !== 'ragged_scrap') y += 0.007 * spec.damage * fbm3(noise, s * 9, t * 9, 0.7, 2) * rootFade;
    return y;
  };

  const point = (s: number, t: number): Vec3 => {
    const le = LE(s);
    const te = TE(s);
    const chord = le - te;
    let x = sgn * (0.012 + s * span);
    let z = le - t * chord;
    if (v === 'ragged_scrap') {
      const w = smoothstep(0, 0.2, s);
      x += sgn * 0.006 * noise(s * 8, t * 8, 4.2) * w;
      z += 0.006 * noise(s * 8 + 3.1, t * 8, 7.7) * w;
      if (s > 0.97) x += sgn * 0.018 * Math.abs(noise(t * 13, 1.7, 2.2)) * (s - 0.97) * 33;
    }
    return [x, yAt(s, t, chord), z];
  };

  // Planform bounds -> uniform atlas scale.
  const [rx, ry, rw, rh] = ATLAS_REGIONS[side === 'L' ? 'wingL' : 'wingR'];
  const outlineSamples: [number, number][] = [];
  const N_OUT = 96;
  for (let i = 0; i <= N_OUT; i++) {
    const p = point(i / N_OUT, 0);
    outlineSamples.push([p[0], p[2]]);
  }
  for (let i = N_OUT; i >= 0; i--) {
    const p = point(i / N_OUT, 1);
    outlineSamples.push([p[0], p[2]]);
  }
  let xMin = Infinity;
  let xMax = -Infinity;
  let zMin = Infinity;
  let zMax = -Infinity;
  for (const [x, z] of outlineSamples) {
    xMin = Math.min(xMin, x);
    xMax = Math.max(xMax, x);
    zMin = Math.min(zMin, z);
    zMax = Math.max(zMax, z);
  }
  const M = 14;
  const k = Math.min((rw - 2 * M) / (xMax - xMin), (rh - 2 * M) / (zMax - zMin));
  const padX = (rw - 2 * M - (xMax - xMin) * k) / 2;
  const padY = (rh - 2 * M - (zMax - zMin) * k) / 2;
  const toPx = (x: number, z: number): [number, number] => [rx + M + padX + (x - xMin) * k, ry + M + padY + (z - zMin) * k];

  // Mid-surface strips.
  const sheet = new Sheet();
  const stripOf: number[] = [];
  const rowIds: number[][] = [];
  const panelsOut: { owner: string; s0: number; s1: number }[] = [];
  const creases: number[][] = [];
  for (let p = 0; p < owners.length; p++) {
    const sa = breaks[p]!;
    const sb = breaks[p + 1]!;
    panelsOut.push({ owner: owners[p]!.owner, s0: sa, s1: sb });
    const n = Math.max(3, Math.round(shape.stations * (sb - sa)));
    const ids: number[][] = [];
    for (let i = 0; i <= n; i++) {
      const s = lerp(sa, sb, i / n);
      const row: number[] = [];
      for (let j = 0; j <= C; j++) {
        const t = j / C;
        const root = p === 0 && i === 0;
        const pos = root ? ringPoint(ring, kLE - j) : point(s, t);
        let f = 0;
        if (root) f |= F_SEAM;
        if ((i === 0 && p > 0) || (i === n && p < owners.length - 1)) f |= F_INTERNAL;
        const flat = root ? pos : point(s, t);
        const id = sheet.add(pos, pxToUv(...toPx(flat[0], flat[2])), f);
        stripOf[id] = p;
        if (root) sheet.offsetOverride.set(id, ringNormal(ring, kLE - j));
        row.push(id);
      }
      ids.push(row);
      if (i === 0) rowIds.push(row);
    }
    sheet.gridTris(ids);
    if (p > 0) {
      const a = point(sa, 0);
      const b = point(sa, 1);
      creases.push([...toPx(a[0], a[2]), ...toPx(b[0], b[2])]);
    }
  }
  orientSheet(sheet, rowIds[0]![Math.floor(C / 2)]! + C + 1, [0, 1, 0]);

  const tilt = deg(1.5);
  const parts: MeshData[] = [
    shell(sheet, {
      name: `wing${side}-${v}`,
      flatShading: shape.flat,
      tweakNormal: shape.flat ? undefined : (i, nn) => rotateAxis(nn, [0, 0, 1], (stripOf[i]! % 2 === 0 ? 1 : -1) * tilt * sgn),
    }),
  ];

  const frame = (s: number, t: number): SurfaceFrame => {
    const e = 1e-3;
    const p = point(s, t);
    const ps = sub(point(Math.min(1, s + e), t), point(Math.max(0, s - e), t));
    const pt = sub(point(s, Math.min(1, t + e)), point(s, Math.max(0, t - e)));
    let n = normalize(cross(pt, ps));
    if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
    return { position: p, normal: n, aft: normalize(pt) };
  };

  if (v === 'royal_glider') parts.push(goldTrim(point, frame, span, side));

  const polygon: number[] = [];
  for (const [x, z] of outlineSamples) polygon.push(...toPx(x, z));
  const ex = normalize([sgn, 0.25, 0]);
  return {
    module: {
      key: side === 'L' ? 'wingL' : 'wingR',
      variant: v,
      parts,
      seams: [{ slot: side === 'L' ? 'S2' : 'S3', indices: Array.from({ length: C + 1 }, (_, j) => kTE + j) }],
      explodeDir: ex,
      explodeDist: 0.4,
      center: point(0.45, 0.5),
    },
    outline: { region: side === 'L' ? 'wingL' : 'wingR', polygon, creases, scale: k },
    sample: frame,
    tip: point(1, 0.6),
    span,
    panels: panelsOut,
  };
}

/** Delicate gold-foil band along the leading edge and around the tip (royal_glider). */
function goldTrim(point: (s: number, t: number) => Vec3, frame: (s: number, t: number) => SurfaceFrame, span: number, side: 'L' | 'R'): MeshData {
  const lift = 0.0022;
  const lifted = (s: number, t: number): Vec3 => {
    const f = frame(s, t);
    const p = point(s, t);
    return [p[0] + f.normal[0] * lift, p[1] + f.normal[1] * lift, p[2] + f.normal[2] * lift];
  };
  const band = (n: number, at: (i: number, edge: 0 | 1) => Vec3): MeshData => {
    const sheet = new Sheet();
    const rows: number[][] = [[], []];
    for (let i = 0; i <= n; i++) {
      rows[0]!.push(sheet.add(at(i, 0), [i / n, 0], 0));
      rows[1]!.push(sheet.add(at(i, 1), [i / n, 1], 0));
    }
    sheet.gridTris(rows);
    orientSheet(sheet, rows[0]![n >> 1]!, [0, 1, 0]);
    return shell(sheet, { name: 'trim', material: 'goldTrim', thickness: 0.0005 });
  };
  const N = 40;
  const le = band(N, (i, edge) => {
    const s = 0.03 + (0.97 * i) / N;
    const chord = point(s, 0)[2] - point(s, 1)[2];
    return lifted(s, edge === 0 ? 0.004 : Math.min(0.25, 0.007 / Math.max(0.02, chord)));
  });
  const sw = Math.min(0.08, 0.007 / span);
  const tip = band(16, (j, edge) => lifted(edge === 0 ? 0.995 : 0.995 - sw, 0.02 + (0.96 * j) / 16));
  return mergeMeshes([le, tip], `wing${side}-gold-trim`);
}