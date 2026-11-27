// Public entry of the pure geometry layer: appearance modules -> glider meshes in plain typed arrays.
import type { ModuleSet } from '../../spec/types';
import { buildKeel, ringCount, ringNormal, ringPoint, stitchRun, type StitchRun } from './keel';
import { cross, normalize } from './math';
import { buildNose } from './nose';
import { triangleCount } from './shell';
import { buildTail } from './tail';
import { buildWing, wingRootRange } from './wings';
import { resolveAnchors, type HardwareAnchor } from './hardware';
import type { AtlasOutline, BoundaryRing, ModuleGeometry, ModuleKey, SlotId, SurfaceFrame, Vec3 } from './types';

export * from './types';
export { validateGeometry, DEFAULT_VALIDATE, type ValidationReport } from './validate';
export { buildHardwareMesh, buildClipCluster, hardwareKey, mountBasis, startDetach, stepDetach, MAX_HW_TRIANGLES, type HardwareAnchor, type DetachState } from './hardware';
export { WING_SHAPES } from './wings';
export { TAIL_SHAPES } from './tail';
export type { StitchRun } from './keel';

export type GliderInput = Pick<ModuleSet, 'nose' | 'wings' | 'tail' | 'hardware'>;

export interface GliderGeometry {
  modules: Record<ModuleKey, ModuleGeometry>;
  rings: Record<SlotId, BoundaryRing>;
  outlines: AtlasOutline[];
  stitches: StitchRun[];
  anchors: HardwareAnchor[];
  belly: SurfaceFrame[];
  wingTips: { L: Vec3; R: Vec3 };
  noseTip: Vec3;
  tailTip: Vec3;
  panels: { L: { owner: string; s0: number; s1: number }[]; R: { owner: string; s0: number; s1: number }[] };
  triangles: number;
}

export function buildGlider(m: GliderInput): GliderGeometry {
  const root = wingRootRange(m.wings.variant);
  const keel = buildKeel({ wingRoot: root });
  const nose = buildNose(m.nose, keel.rings.S1);
  const wingL = buildWing(m.wings, 'L', keel.rings.S2);
  const wingR = buildWing(m.wings, 'R', keel.rings.S3);
  const tail = buildTail(m.tail, keel.rings.S4, keel.rings.S5L, keel.rings.S5R);
  const modules: Record<ModuleKey, ModuleGeometry> = {
    keel: keel.module,
    nose: nose.module,
    wingL: wingL.module,
    wingR: wingR.module,
    tail: tail.tail,
    canardL: tail.canardL,
    canardR: tail.canardR,
  };

  const rings = keel.rings;
  const pts = (r: BoundaryRing, idx?: number[]): Vec3[] => (idx ?? Array.from({ length: ringCount(r) }, (_, i) => i)).map((i) => ringPoint(r, i));
  const UP: Vec3 = [0, 1, 0];
  const acrossOf = (n: Vec3, t: Vec3): Vec3 => normalize(cross(n, t));
  const rootIdx = Array.from({ length: root[1] - root[0] + 1 }, (_, i) => root[0] + i);
  const stitches: StitchRun[] = [
    stitchRun('S1', pts(rings.S1), (i) => ringNormal(rings.S1, i), (i, t) => acrossOf(ringNormal(rings.S1, i), t)),
    stitchRun('S2', pts(rings.S2, rootIdx), () => UP, (_, t) => acrossOf(UP, t)),
    stitchRun('S3', pts(rings.S3, rootIdx), () => UP, (_, t) => acrossOf(UP, t)),
    stitchRun('S4', pts(rings.S4), () => UP, (_, t) => acrossOf(UP, t), true),
    stitchRun('S5L', pts(rings.S5L), (i) => ringNormal(rings.S5L, i), (i, t) => acrossOf(ringNormal(rings.S5L, i), t)),
    stitchRun('S5R', pts(rings.S5R), (i) => ringNormal(rings.S5R, i), (i, t) => acrossOf(ringNormal(rings.S5R, i), t)),
  ];

  const anchors = resolveAnchors(m.hardware.items, {
    wingL: { sample: wingL.sample, span: wingL.span },
    wingR: { sample: wingR.sample, span: wingR.span },
    noseTip: nose.tip,
    crest: tail.crest,
    belly: keel.belly,
  });

  return {
    modules,
    rings,
    outlines: [wingL.outline, wingR.outline],
    stitches,
    anchors,
    belly: keel.belly,
    wingTips: { L: wingL.tip, R: wingR.tip },
    noseTip: nose.tip,
    tailTip: tail.tip,
    panels: { L: wingL.panels, R: wingR.panels },
    triangles: Object.values(modules).reduce((a, mod) => a + triangleCount(mod.parts), 0),
  };
}
