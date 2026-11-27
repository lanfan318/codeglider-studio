// Hardware: low-poly attachments (<= 800 triangles each), surface anchoring and the detach physics.
// Pure TypeScript; the scene layer turns MeshData into instanced three.js meshes.
import type { HardwareItem, HardwareKind } from '../../spec/types';
import { add, clamp, cross, dot, length, mulberry32, normalize, scale, sub } from './math';
import { Sheet, mergeMeshes, orientSheet, shell, solid } from './shell';
import type { MeshData, SurfaceFrame, Vec3 } from './types';

export const MAX_HARDWARE_ITEMS = 6;
export const MIN_ANCHOR_GAP = 0.06;
export const MAX_HW_TRIANGLES = 800;

// ------------------------------------------------------------------ meshes (local frame: +Y = surface normal, +Z = forward, +X = side)

/** Sweeps a circle of `radius` along a polyline. */
function tube(path: Vec3[], radius: number, radial: number, name: string, material: MeshData['material']): MeshData {
  const sheet = new Sheet();
  const rows: number[][] = [];
  const up: Vec3 = [0, 1, 0];
  for (let i = 0; i < path.length; i++) {
    const a = path[Math.max(0, i - 1)]!;
    const b = path[Math.min(path.length - 1, i + 1)]!;
    const T = normalize(sub(b, a));
    let B = cross(T, up);
    if (length(B) < 1e-6) B = [1, 0, 0];
    B = normalize(B);
    const N = normalize(cross(B, T));
    const row: number[] = [];
    for (let j = 0; j <= radial; j++) {
      const ang = (j / radial) * Math.PI * 2;
      const off = add(scale(N, Math.cos(ang) * radius), scale(B, Math.sin(ang) * radius));
      row.push(sheet.add(add(path[i]!, off), [j / radial, i / (path.length - 1)], 0));
    }
    rows.push(row);
  }
  sheet.gridTris(rows);
  // Outward check on a middle vertex.
  const mid = Math.floor(path.length / 2);
  const probe = rows[mid]![0]!;
  orientSheet(sheet, probe, normalize(sub(sheet.get(probe), path[mid]!)));
  // Seam column shares positions: average normals there by overriding both duplicates.
  return solid(sheet, name, material, false);
}

/** Gem paperclip: outer loop on top of the paper, front turn wraps the leading edge, inner tongue underneath. */
export function paperclipPath(samples = 64): Vec3[] {
  const Lc = 0.072;
  const R1 = 0.0095;
  const R2 = 0.0078;
  const R3 = 0.005;
  const h = 0.004;
  type Seg = { len: number; at: (f: number) => [number, number, number] };
  const segs: Seg[] = [];
  const line = (u0: number, w0: number, u1: number, w1: number, l0: number, l1: number): void => {
    segs.push({ len: Math.hypot(u1 - u0, w1 - w0), at: (f) => [u0 + (u1 - u0) * f, w0 + (w1 - w0) * f, l0 + (l1 - l0) * f] });
  };
  const arc = (cu: number, cw: number, r: number, a0: number, a1: number, l0: number, l1: number): void => {
    segs.push({
      len: Math.abs(a1 - a0) * r,
      at: (f) => {
        const a = a0 + (a1 - a0) * f;
        return [cu + r * Math.cos(a), cw + r * Math.sin(a), l0 + (l1 - l0) * (0.5 - 0.5 * Math.cos(Math.PI * f))];
      },
    });
  };
  const wC = R1 - 2 * R2;
  const uIn = Lc - R1 - 0.006;
  line(0.22 * Lc, -R1, Lc - R1, -R1, 1, 1);
  arc(Lc - R1, 0, R1, -Math.PI / 2, Math.PI / 2, 1, 1);
  line(Lc - R1, R1, R2, R1, 1, 1);
  arc(R2, R1 - R2, R2, Math.PI / 2, (3 * Math.PI) / 2, 1, -1);
  line(R2, wC, uIn, wC, -1, -1);
  arc(uIn, wC + R3, R3, -Math.PI / 2, Math.PI / 2, -1, -1);
  line(uIn, wC + 2 * R3, 0.3 * Lc, wC + 2 * R3, -1, -1);
  const total = segs.reduce((a, s) => a + s.len, 0);
  const out: Vec3[] = [];
  for (let i = 0; i < samples; i++) {
    let d = (i / (samples - 1)) * total;
    let k = 0;
    while (k < segs.length - 1 && d > segs[k]!.len) {
      d -= segs[k]!.len;
      k++;
    }
    const [u, w, layer] = segs[k]!.at(clamp(d / segs[k]!.len, 0, 1));
    // u runs aft from the front turn; the front turn pokes 0.008 L ahead of the leading edge.
    out.push([w, layer * h, 0.008 - u]);
  }
  return out;
}

function prism(outline: [number, number][], y0: number, y1: number, sheet: Sheet, center: [number, number]): void {
  const n = outline.length;
  const top: number[] = [];
  const bot: number[] = [];
  const c0 = sheet.add([center[0], y1, center[1]], [0.5, 0.5], 0);
  const c1 = sheet.add([center[0], y0, center[1]], [0.5, 0.5], 0);
  for (const [x, z] of outline) {
    top.push(sheet.add([x, y1, z], [x * 10 + 0.5, z * 10 + 0.5], 0));
    bot.push(sheet.add([x, y0, z], [x * 10 + 0.5, z * 10 + 0.5], 0));
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    sheet.tri(c0, top[j]!, top[i]!);
    sheet.tri(c1, bot[i]!, bot[j]!);
    // Separate side vertices for crisp flat walls.
    const a = sheet.add(sheet.get(top[i]!), [i / n, 1], 0);
    const b = sheet.add(sheet.get(top[j]!), [j / n, 1], 0);
    const cc = sheet.add(sheet.get(bot[j]!), [j / n, 0], 0);
    const d = sheet.add(sheet.get(bot[i]!), [i / n, 0], 0);
    sheet.tri(a, cc, b);
    sheet.tri(a, d, cc);
  }
}

/** Fixes triangle winding so each face points away from `inside`. */
function windOutward(sheet: Sheet, inside: (p: Vec3) => Vec3): void {
  for (let i = 0; i < sheet.idx.length; i += 3) {
    const a = sheet.get(sheet.idx[i]!);
    const b = sheet.get(sheet.idx[i + 1]!);
    const c = sheet.get(sheet.idx[i + 2]!);
    const fn = cross(sub(b, a), sub(c, a));
    const centroid: Vec3 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    if (dot(fn, sub(centroid, inside(centroid))) < 0) {
      const t = sheet.idx[i + 1]!;
      sheet.idx[i + 1] = sheet.idx[i + 2]!;
      sheet.idx[i + 2] = t;
    }
  }
}

function shieldOutline(w: number, hgt: number, n = 18): [number, number][] {
  // Heater shield in (x, z): flat top at z = +hgt/2, pointed bottom at z = -hgt/2.
  const pts: [number, number][] = [
    [-w / 2, hgt / 2],
    [w / 2, hgt / 2],
  ];
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const a = (f * Math.PI) / 2;
    pts.push([(w / 2) * Math.cos(a) * (1 - 0.15 * f), hgt / 2 - 0.35 * hgt - (0.65 * hgt) * Math.sin(a)]);
  }
  for (let i = n - 1; i >= 1; i--) {
    const f = i / n;
    const a = (f * Math.PI) / 2;
    pts.push([-(w / 2) * Math.cos(a) * (1 - 0.15 * f), hgt / 2 - 0.35 * hgt - (0.65 * hgt) * Math.sin(a)]);
  }
  return pts;
}

export function buildHardwareMesh(kind: HardwareKind, seed = 1): MeshData {
  const rng = mulberry32(seed >>> 0);
  switch (kind) {
    case 'paperclip':
      return tube(paperclipPath(64), 0.0021, 6, 'paperclip', 'redLacquer');
    case 'hex_shield': {
      const sheet = new Sheet();
      const R = 0.085;
      const maxT = (62 * Math.PI) / 180;
      const rings = 8;
      const seg = 24;
      const rows: number[][] = [];
      const yRim = R * Math.cos(maxT);
      for (let r = 0; r <= rings; r++) {
        const th = (r / rings) * maxT;
        const row: number[] = [];
        for (let s = 0; s <= seg; s++) {
          const ph = (s / seg) * Math.PI * 2;
          const p: Vec3 = [R * Math.sin(th) * Math.cos(ph), R * Math.cos(th) - yRim, R * Math.sin(th) * Math.sin(ph)];
          row.push(sheet.add(p, [p[0] / (2 * R) + 0.5, p[2] / (2 * R) + 0.5], 0));
        }
        rows.push(row);
      }
      sheet.gridTris(rows);
      orientSheet(sheet, rows[4]![3]!, normalize(add(sheet.get(rows[4]![3]!), [0, yRim, 0])));
      return solid(sheet, 'hex-shield', 'shield');
    }
    case 'gold_crest': {
      const sheet = new Sheet();
      const outer = shieldOutline(0.03, 0.036);
      prism(outer, 0.0016, 0.0034, sheet, [0, 0]);
      const inner = outer.map(([x, z]) => [x * 0.72, z * 0.72 - 0.0008] as [number, number]);
      prism(inner, 0.0034, 0.0046, sheet, [0, -0.0008]);
      const crown: [number, number][] = [
        [-0.011, 0.018], [0.011, 0.018], [0.011, 0.024], [0.0075, 0.0215], [0.0055, 0.0285],
        [0.0025, 0.0225], [0, 0.031], [-0.0025, 0.0225], [-0.0055, 0.0285], [-0.0075, 0.0215], [-0.011, 0.024],
      ];
      prism(crown, 0.0016, 0.004, sheet, [0, 0.021]);
      windOutward(sheet, (p) => [0, 0.003, clamp(p[2], -0.01, 0.022)]);
      return solid(sheet, 'gold-crest', 'crest', true);
    }
    case 'fuel_pod': {
      const sheet = new Sheet();
      const pod = (cx: number): void => {
        const ringsDef: [number, number][] = [
          [-0.05, 0],
          [-0.032, 0.008],
          [0.022, 0.0105],
          [0.05, 0],
        ];
        const sides = 6;
        const ids: number[][] = [];
        for (const [z, r] of ringsDef) {
          const row: number[] = [];
          for (let s = 0; s <= sides; s++) {
            const a = (s / sides) * Math.PI * 2 + Math.PI / 6;
            row.push(sheet.add([cx + r * Math.cos(a), 0.016 + r * Math.sin(a), z], [s / sides, z * 10 + 0.5], 0));
          }
          ids.push(row);
        }
        sheet.gridTris(ids);
      };
      pod(-0.02);
      pod(0.02);
      // Pylon plate.
      const a = sheet.add([-0.003, 0, -0.02], [0, 0], 0);
      const b = sheet.add([0.003, 0, 0.02], [1, 0], 0);
      const c = sheet.add([0.003, 0.012, 0.02], [1, 1], 0);
      const d = sheet.add([-0.003, 0.012, -0.02], [0, 1], 0);
      sheet.quad(a, b, c, d);
      sheet.quad(a, d, c, b);
      windOutward(sheet, (p) => (p[1] > 0.0125 || Math.abs(p[0]) > 0.006 ? [Math.sign(p[0]) * 0.02, 0.016, p[2]] : [p[0] * 0.5, p[1], p[2]]));
      return solid(sheet, 'fuel-pod', 'pod', true);
    }
    case 'lead_weight': {
      const sheet = new Sheet();
      const oct: [number, number][] = Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        return [0.014 * Math.cos(a), 0.019 * Math.sin(a)] as [number, number];
      });
      prism(oct, 0.008, 0.03, sheet, [0, 0]);
      const stem: [number, number][] = Array.from({ length: 6 }, (_, i) => {
        const a = (i / 6) * Math.PI * 2;
        return [0.0025 * Math.cos(a), 0.0025 * Math.sin(a)] as [number, number];
      });
      prism(stem, 0, 0.0085, sheet, [0, 0]);
      windOutward(sheet, (p) => [0, clamp(p[1], 0.004, 0.02), 0]);
      return solid(sheet, 'lead-weight', 'lead', true);
    }
    case 'sticky_note': {
      const sheet = new Sheet();
      const S = 0.046;
      const N = 6;
      const rows: number[][] = [];
      const rot = (-6 + 12 * rng()) * (Math.PI / 180);
      for (let i = 0; i <= N; i++) {
        const row: number[] = [];
        for (let j = 0; j <= N; j++) {
          const u = i / N;
          const w = j / N;
          const x0 = (u - 0.5) * S;
          const z0 = (w - 0.5) * S;
          const curl = Math.max(0, u + (1 - w) - 1.45);
          const x = x0 * Math.cos(rot) - z0 * Math.sin(rot);
          const z = x0 * Math.sin(rot) + z0 * Math.cos(rot);
          row.push(sheet.add([x, 0.0026 + 0.05 * curl * curl + 0.0015 * Math.sin(u * 3), z], [u, 1 - w], 0));
        }
        rows.push(row);
      }
      sheet.gridTris(rows);
      orientSheet(sheet, rows[2]![2]!, [0, 1, 0]);
      return shell(sheet, { name: 'sticky-note', material: 'sticky', thickness: 0.0004 });
    }
    case 'patch_tape': {
      const sheet = new Sheet();
      const Lt = 0.078;
      const Wt = 0.02;
      const N = 10;
      const rows: number[][] = [];
      const rot = (-14 + 28 * rng()) * (Math.PI / 180);
      for (let i = 0; i <= N; i++) {
        const row: number[] = [];
        for (let j = 0; j <= 2; j++) {
          const jag = i === 0 || i === N ? (j === 1 ? 0.003 : -0.001) * (i === 0 ? -1 : 1) : 0;
          const x0 = (i / N - 0.5) * Lt + jag;
          const z0 = (j / 2 - 0.5) * Wt;
          const x = x0 * Math.cos(rot) - z0 * Math.sin(rot);
          const z = x0 * Math.sin(rot) + z0 * Math.cos(rot);
          row.push(sheet.add([x, 0.0024 + 0.0008 * Math.sin(i * 1.3), z], [i / N, j / 2], 0));
        }
        rows.push(row);
      }
      sheet.gridTris(rows);
      orientSheet(sheet, rows[5]![1]!, [0, 1, 0]);
      return shell(sheet, { name: 'patch-tape', material: 'tape', thickness: 0.0004 });
    }
  }
}

/** Multiple clips of one item are merged so they still cost one draw call. */
export function buildClipCluster(count: number, spacing: number): MeshData {
  const n = clamp(count, 1, 3);
  const meshes: MeshData[] = [];
  for (let i = 0; i < n; i++) {
    const m = buildHardwareMesh('paperclip');
    const off = (i - (n - 1) / 2) * spacing;
    for (let k = 0; k < m.positions.length; k += 3) m.positions[k] = m.positions[k]! + off;
    meshes.push(m);
  }
  return n === 1 ? meshes[0]! : mergeMeshes(meshes, `paperclip-x${n}`);
}

// ------------------------------------------------------------------ anchoring

export interface AnchorContext {
  wingL: { sample: (s: number, t: number) => SurfaceFrame; span: number };
  wingR: { sample: (s: number, t: number) => SurfaceFrame; span: number };
  noseTip: Vec3;
  crest: SurfaceFrame;
  belly: SurfaceFrame[];
}

export interface HardwareAnchor {
  item: HardwareItem;
  key: string;
  frame: SurfaceFrame;
  /** Rendered copies for stacked findings (paperclip x7 shows 3 clips). */
  copies: number;
}

/** Stable identity of an item across edits: kind + first finding key (positives use kind). */
export function hardwareKey(item: HardwareItem): string {
  return item.findingKeys.length ? `${item.kind}:${item.findingKeys[0]}` : `${item.kind}:+`;
}

export function resolveAnchors(items: readonly HardwareItem[], ctx: AnchorContext): HardwareAnchor[] {
  const out: HardwareAnchor[] = [];
  const bellyUsed = new Set<number>();
  for (const item of items.slice(0, MAX_HARDWARE_ITEMS)) {
    let frame: SurfaceFrame;
    let copies = 1;
    switch (item.slot) {
      case 'wingL':
      case 'wingR': {
        const w = item.slot === 'wingL' ? ctx.wingL : ctx.wingR;
        let s = clamp(item.uv[0], 0.14, 0.86);
        // Keep >= MIN_ANCHOR_GAP from anchors already placed on this wing.
        for (let guard = 0; guard < 12; guard++) {
          const probe = w.sample(s, 0);
          const clash = out.some((a) => a.item.slot === item.slot && length(sub(a.frame.position, probe.position)) < MIN_ANCHOR_GAP + (a.copies - 1) * 0.024);
          if (!clash) break;
          s = Math.min(0.92, s + (MIN_ANCHOR_GAP + 0.01) / w.span);
        }
        if (item.kind === 'paperclip') {
          frame = w.sample(s, 0);
          copies = clamp(item.count, 1, 3);
        } else {
          frame = w.sample(s, clamp(item.uv[1], 0.25, 0.7));
        }
        break;
      }
      case 'nose':
        frame = { position: add(ctx.noseTip, [0, 0.004, 0.035]), normal: [0, 0, 1], aft: [0, -1, 0] };
        break;
      case 'tail':
        frame = ctx.crest;
        break;
      case 'belly': {
        let idx = item.kind === 'fuel_pod' ? 1 : clamp(Math.round((item.uv[1] - 0.25) / 0.25), 0, 2);
        for (let k = 0; k < 3 && bellyUsed.has(idx); k++) idx = (idx + 1) % 3;
        bellyUsed.add(idx);
        frame = ctx.belly[idx]!;
        break;
      }
    }
    out.push({ item, key: hardwareKey(item), frame, copies });
  }
  return out;
}

/** Column vectors of the mount basis: x = side, y = normal, z = forward (against `aft`). */
export function mountBasis(f: SurfaceFrame): [Vec3, Vec3, Vec3] {
  const y = normalize(f.normal);
  let z = scale(f.aft, -1);
  z = normalize(sub(z, scale(y, dot(z, y))));
  const x = normalize(cross(y, z));
  return [x, y, z];
}

// ------------------------------------------------------------------ detach physics

export const DETACH = { gravity: 2.2, restitution: 0.35, maxBounces: 2, fadeAfter: 1.4, fadeFor: 0.45 };

export interface DetachState {
  p: Vec3;
  v: Vec3;
  axis: Vec3;
  angle: number;
  spin: number;
  bounces: number;
  age: number;
  opacity: number;
  done: boolean;
}

/** Pops off along the surface normal (0.8 L/s) with a 0.3 L/s tangential kick and 6-10 rad/s tumble. */
export function startDetach(position: Vec3, normal: Vec3, tangent: Vec3, seed: number): DetachState {
  const rng = mulberry32(seed >>> 0);
  const n = normalize(normal);
  const t = normalize(tangent);
  return {
    p: [...position],
    v: add(scale(n, 0.8), scale(t, 0.3 * (rng() < 0.5 ? -1 : 1))),
    axis: normalize([rng() - 0.5, rng() - 0.5, rng() - 0.5]),
    angle: 0,
    spin: 6 + 4 * rng(),
    bounces: 0,
    age: 0,
    opacity: 1,
    done: false,
  };
}

export function stepDetach(s: DetachState, dt: number, floorY: number): DetachState {
  if (s.done) return s;
  const h = Math.min(dt, 1 / 30);
  s.age += h;
  s.v[1] -= DETACH.gravity * h;
  s.p = add(s.p, scale(s.v, h));
  s.angle += s.spin * h;
  if (s.p[1] < floorY) {
    s.p[1] = floorY;
    if (s.bounces < DETACH.maxBounces) {
      s.v = [s.v[0] * 0.7, -s.v[1] * DETACH.restitution, s.v[2] * 0.7];
      s.spin *= 0.55;
      s.bounces++;
    } else {
      s.v = [s.v[0] * 0.5, 0, s.v[2] * 0.5];
      s.spin *= 0.8;
    }
  }
  if (s.age > DETACH.fadeAfter) s.opacity = clamp(1 - (s.age - DETACH.fadeAfter) / DETACH.fadeFor, 0, 1);
  if (s.opacity <= 0) s.done = true;
  return s;
}
