import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getPreset } from '../src/presets/index';
import {
  MAX_HW_TRIANGLES,
  buildClipCluster,
  buildGlider,
  buildHardwareMesh,
  startDetach,
  stepDetach,
  validateGeometry,
  ATLAS_REGIONS,
  SHELL_T,
  type GliderInput,
} from '../src/scene/geometry/index';
import { NOSE_VARIANTS, TAIL_VARIANTS, WING_VARIANTS, buildSpec, type HardwareKind, type ModuleSet } from '../src/spec/index';

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const baseSpecs = ['royal-oop', 'spaghetti-script', 'fractal-recursion'].map((id) => buildSpec(getPreset(id)!.code).appearance);

function withVariants(base: ModuleSet, nose: string, wings: string, tail: string): GliderInput {
  const m = clone(base);
  m.nose.variant = nose as ModuleSet['nose']['variant'];
  m.wings.variant = wings as ModuleSet['wings']['variant'];
  m.tail.variant = tail as ModuleSet['tail']['variant'];
  return m;
}

const combos = NOSE_VARIANTS.flatMap((n) => WING_VARIANTS.flatMap((w) => TAIL_VARIANTS.map((t) => [n, w, t] as const)));

describe('slot rings', () => {
  const g = buildGlider(baseSpecs[0]!);
  it('exposes S1-S5 with the contract sample counts', () => {
    expect(g.rings.S1.points.length / 3).toBe(13);
    expect(g.rings.S2.points.length / 3).toBe(35);
    expect(g.rings.S3.points.length / 3).toBe(35);
    expect(g.rings.S4.points.length / 3).toBe(16);
    expect(g.rings.S4.closed).toBe(true);
    expect(g.rings.S5L.points.length / 3).toBe(9);
    expect(g.rings.S5R.points.length / 3).toBe(9);
    expect(g.rings.S1.crease).toBe(false);
    expect(g.belly).toHaveLength(3);
  });
  it('places the spine on the contract coordinates', () => {
    const s1 = g.rings.S1.points;
    for (let i = 0; i < 13; i++) expect(s1[i * 3 + 2]).toBeCloseTo(0.22, 6);
    expect(s1[0]).toBeCloseTo(-0.012, 6);
    expect(s1[12 * 3]).toBeCloseTo(0.012, 6);
    expect(s1[6 * 3 + 1]).toBeLessThan(-0.05);
    const s2 = g.rings.S2.points;
    expect(s2[2]).toBeCloseTo(-0.46, 6);
    expect(s2[34 * 3 + 2]).toBeCloseTo(0.22, 6);
    expect(s2[3 * 3 + 2]! - s2[2 * 3 + 2]!).toBeCloseTo(0.02, 6);
    const s5 = g.rings.S5L.points;
    for (let i = 0; i < 9; i++) expect(s5[i * 3 + 1]).toBeCloseTo(-0.025, 6);
  });
  it('builds a double shell 2 x 0.0015 L thick', () => {
    const keel = g.modules.keel.parts[0]!;
    const P = keel.positions;
    const count = P.length / 3;
    // shell() writes the top layer, then the bottom twin of every vertex 2 * SHELL_T away.
    let n = 0;
    for (let i = 1; i < count; i++) {
      const d = Math.hypot(P[i * 3]! - P[0]!, P[i * 3 + 1]! - P[1]!, P[i * 3 + 2]! - P[2]!);
      if (Math.abs(d - 2 * SHELL_T) < 1e-6) {
        n = i;
        break;
      }
    }
    expect(n).toBeGreaterThan(0);
  });
});

describe('64 nose x wings x tail combinations', () => {
  it.each(combos)('%s + %s + %s passes validateGeometry()', (nose, wings, tail) => {
    for (const base of baseSpecs) {
      const g = buildGlider(withVariants(base, nose, wings, tail));
      const r = validateGeometry(g);
      expect(r.errors).toEqual([]);
      expect(r.nonFinite).toBe(0);
      expect(r.degenerate).toBe(0);
      expect(r.badIndices).toBe(0);
      expect(r.maxSeamGap).toBeLessThan(1e-5);
      expect(r.maxSmoothAngleDeg).toBeLessThan(2);
      expect(r.triangles).toBeLessThanOrEqual(40_000);
      expect(r.seamsChecked).toBeGreaterThanOrEqual(6);
      expect(r.ok).toBe(true);
    }
  });

  it('stays deterministic for the same spec', () => {
    const a = buildGlider(baseSpecs[1]!);
    const b = buildGlider(baseSpecs[1]!);
    expect(Array.from(a.modules.wingL.parts[0]!.positions.slice(0, 300))).toEqual(Array.from(b.modules.wingL.parts[0]!.positions.slice(0, 300)));
    expect(a.triangles).toBe(b.triangles);
  });

  it('gives each variant a visibly different silhouette', () => {
    const spans = WING_VARIANTS.map((w) => {
      const g = buildGlider(withVariants(baseSpecs[0]!, 'needle', w, 'twin_fin'));
      const P = g.modules.wingR.parts[0]!.positions;
      let maxX = 0;
      for (let i = 0; i < P.length; i += 3) maxX = Math.max(maxX, P[i]!);
      return maxX;
    });
    expect(new Set(spans.map((s) => s.toFixed(2))).size).toBe(4);
    const noses = NOSE_VARIANTS.map((n) => {
      const g = buildGlider(withVariants(baseSpecs[0]!, n, 'royal_glider', 'twin_fin'));
      return g.noseTip[2];
    });
    expect(Math.max(...noses)).toBeCloseTo(0.5, 2); // needle reaches z = +0.50
    expect(new Set(noses.map((z) => z.toFixed(2))).size).toBe(4);
  });

  it('uses canards only for vortex_canard and caps S5 flush otherwise', () => {
    for (const t of TAIL_VARIANTS) {
      const g = buildGlider(withVariants(baseSpecs[0]!, 'needle', 'royal_glider', t));
      expect(g.modules.canardL.variant).toBe(t === 'vortex_canard' ? 'vortex_canard' : 'flush_cap');
      expect(g.modules.canardR.seams[0]!.indices).toHaveLength(9);
    }
  });

  it('maps wing uvs inside their atlas regions', () => {
    const g = buildGlider(baseSpecs[0]!);
    for (const side of ['wingL', 'wingR'] as const) {
      const [x, y, w, h] = ATLAS_REGIONS[side];
      const uv = g.modules[side].parts[0]!.uvs;
      for (let i = 0; i < uv.length; i += 2) {
        const px = uv[i]! * 1024;
        const py = (1 - uv[i + 1]!) * 1024;
        expect(px).toBeGreaterThanOrEqual(x - 0.5);
        expect(px).toBeLessThanOrEqual(x + w + 0.5);
        expect(py).toBeGreaterThanOrEqual(y - 0.5);
        expect(py).toBeLessThanOrEqual(y + h + 0.5);
      }
    }
  });
});

describe('hardware', () => {
  const kinds: HardwareKind[] = ['paperclip', 'sticky_note', 'lead_weight', 'patch_tape', 'hex_shield', 'gold_crest', 'fuel_pod'];
  it.each(kinds)('%s is low-poly and finite', (kind) => {
    const m = buildHardwareMesh(kind);
    expect(m.indices.length / 3).toBeLessThanOrEqual(MAX_HW_TRIANGLES);
    expect(m.indices.length / 3).toBeGreaterThan(10);
    for (const v of m.positions) expect(Number.isFinite(v)).toBe(true);
  });

  it('anchors at most 6 items at least 0.06 L apart', () => {
    for (const id of ['spaghetti-script', 'royal-oop', 'ladder-grade-stats-1', 'ladder-grade-stats-3']) {
      const g = buildGlider(buildSpec(getPreset(id)!.code).appearance);
      expect(g.anchors.length).toBeLessThanOrEqual(6);
      for (let i = 0; i < g.anchors.length; i++)
        for (let j = i + 1; j < g.anchors.length; j++) {
          const a = g.anchors[i]!.frame.position;
          const b = g.anchors[j]!.frame.position;
          expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeGreaterThanOrEqual(0.06 - 1e-9);
        }
    }
  });

  it('clip clusters stay within 3 copies', () => {
    expect(buildClipCluster(7, 0.024).indices.length).toBe(buildHardwareMesh('paperclip').indices.length * 3);
  });

  it('detached hardware pops off, falls, bounces twice and fades out without NaN', () => {
    const s = startDetach([0.2, 0.05, 0], [0, 1, 0], [0, 0, -1], 42);
    let maxY = s.p[1];
    let steps = 0;
    while (!s.done && steps < 600) {
      stepDetach(s, 1 / 60, -0.3);
      maxY = Math.max(maxY, s.p[1]);
      for (const v of [...s.p, ...s.v, s.angle, s.opacity]) expect(Number.isFinite(v)).toBe(true);
      steps++;
    }
    expect(maxY).toBeGreaterThan(0.05);
    expect(s.bounces).toBe(2);
    expect(s.done).toBe(true);
    expect(s.p[1]).toBeGreaterThanOrEqual(-0.3);
  });
});

describe('geometry layer purity', () => {
  const dir = join(__dirname, '..', 'src', 'scene', 'geometry');
  const files = readdirSync(dir).filter((f) => statSync(join(dir, f)).isFile());
  it.each(files)('%s imports no three / DOM', (f) => {
    const text = readFileSync(join(dir, f), 'utf8');
    expect(text).not.toMatch(/\bfrom\s+['"]three/);
    expect(text).not.toMatch(/\b(window|document|navigator|localStorage)\s*\./);
  });
});
