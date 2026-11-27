// Spec comparison and module explanations (used by the MCP server and, later, the report card).
// Pure TypeScript.
import type { DimensionId, Finding } from '../analysis/types';
import { DIMENSIONS, type GateResult, type ModuleId, type OrigamiChimeraSpec } from './types';

export interface SpecDiff {
  gradeBefore: OrigamiChimeraSpec['grade'];
  gradeAfter: OrigamiChimeraSpec['grade'];
  totalDelta: number;
  dimensionDeltas: Record<DimensionId, number>;
  moduleChanges: { module: ModuleId; from: string; to: string }[];
  detachedHardware: { kind: string; findingKey: string }[];
  attachedHardware: { kind: string; findingKey: string }[];
  fixedFindings: Pick<Finding, 'key' | 'ruleId' | 'line' | 'severity'>[];
  newFindings: Pick<Finding, 'key' | 'ruleId' | 'line' | 'severity'>[];
  gateChanges: { index: number; dimension: string; from: GateResult; to: GateResult }[];
  passedGates: { before: number; after: number };
}

const r1 = (x: number): number => Math.round(x * 10) / 10;

function variantOf(spec: OrigamiChimeraSpec, m: ModuleId): string {
  const b = spec.base;
  switch (m) {
    case 'nose':
      return b.nose.variant;
    case 'wings':
      return b.wings.variant;
    case 'tail':
      return b.tail.variant;
    case 'paper':
      return b.paper.variant;
    case 'hardware':
      return b.hardware.items.map((i) => (i.count > 1 ? `${i.kind}x${i.count}` : i.kind)).join(',') || 'none';
    case 'aeroFx':
      return `${b.aeroFx.scale}/${b.aeroFx.trailStyle}`;
  }
}

export function diffSpecs(before: OrigamiChimeraSpec, after: OrigamiChimeraSpec): SpecDiff {
  const dimensionDeltas = {} as Record<DimensionId, number>;
  for (const d of DIMENSIONS) dimensionDeltas[d] = r1(after.scores[d] - before.scores[d]);
  const modules: ModuleId[] = ['nose', 'wings', 'tail', 'paper', 'hardware', 'aeroFx'];
  const moduleChanges = modules
    .map((m) => ({ module: m, from: variantOf(before, m), to: variantOf(after, m) }))
    .filter((c) => c.from !== c.to);
  const hwKeys = (s: OrigamiChimeraSpec): Map<string, string> => {
    const out = new Map<string, string>();
    for (const i of s.base.hardware.items) for (const k of i.findingKeys) out.set(k, i.kind);
    return out;
  };
  const hb = hwKeys(before);
  const ha = hwKeys(after);
  const pick = (f: Finding): Pick<Finding, 'key' | 'ruleId' | 'line' | 'severity'> => ({ key: f.key, ruleId: f.ruleId, line: f.line, severity: f.severity });
  const afterKeys = new Set(after.findings.map((f) => f.key));
  const beforeKeys = new Set(before.findings.map((f) => f.key));
  return {
    gradeBefore: before.grade,
    gradeAfter: after.grade,
    totalDelta: r1(after.total - before.total),
    dimensionDeltas,
    moduleChanges,
    detachedHardware: [...hb].filter(([k]) => !ha.has(k)).map(([findingKey, kind]) => ({ kind, findingKey })),
    attachedHardware: [...ha].filter(([k]) => !hb.has(k)).map(([findingKey, kind]) => ({ kind, findingKey })),
    fixedFindings: before.findings.filter((f) => !afterKeys.has(f.key)).map(pick),
    newFindings: after.findings.filter((f) => !beforeKeys.has(f.key)).map(pick),
    gateChanges: before.gates
      .map((g, i) => ({ index: i, dimension: g.dimension, from: g.result, to: after.gates[i]!.result }))
      .filter((c) => c.from !== c.to),
    passedGates: {
      before: before.gates.filter((g) => g.result === 'pass').length,
      after: after.gates.filter((g) => g.result === 'pass').length,
    },
  };
}

const DRIVERS: Record<ModuleId, { driver: DimensionId | 'grade'; en: string; zh: string }> = {
  nose: { driver: 'structure', en: 'Nesting depth and branch complexity shape the nose.', zh: '嵌套深度和分支复杂度决定机头。' },
  wings: { driver: 'modularity', en: 'Function/class split and paradigm shape the wings; each function is one panel.', zh: '函数/类的拆分和编程范式决定主翼，每个函数是一片翼面。' },
  tail: { driver: 'naming', en: 'Naming quality, type hints and async flow shape the tail.', zh: '命名质量、类型标注和异步流程决定尾翼。' },
  paper: { driver: 'readability', en: 'Language/paradigm pick the paper; readability decides how crumpled it is.', zh: '语言和范式决定纸张种类，可读性决定纸张的褶皱程度。' },
  hardware: { driver: 'hygiene', en: 'Error findings clip on paperclips; guard strengths add shields, crests and fuel pods.', zh: '错误级问题会夹上回形针；防护做得好会加装护盾、徽章和副油箱。' },
  aeroFx: { driver: 'grade', en: 'The grade picks the musical scale and the trail; each gate plays one dimension.', zh: '等级决定音阶和尾迹；每道门对应一个维度。' },
};

export interface ModuleExplanation {
  module: ModuleId;
  variant: string;
  appearanceVariant: string;
  cosmetic: boolean;
  driver: DimensionId | 'grade';
  driverScore: number;
  rule: string;
  why: { en: string; zh: string };
  relatedFindings: Pick<Finding, 'key' | 'ruleId' | 'line' | 'severity' | 'messageKey'>[];
  details: Record<string, unknown>;
}

const MODULE_DIMENSION: Record<ModuleId, DimensionId[]> = {
  nose: ['structure'],
  wings: ['modularity'],
  tail: ['naming'],
  paper: ['readability'],
  hardware: ['hygiene', 'guard'],
  aeroFx: [],
};

export function explainModule(spec: OrigamiChimeraSpec, module: ModuleId): ModuleExplanation {
  const d = DRIVERS[module];
  const b = spec.base;
  const a = spec.appearance;
  const appearanceVariant =
    module === 'nose' ? a.nose.variant
    : module === 'wings' ? a.wings.variant
    : module === 'tail' ? a.tail.variant
    : module === 'paper' ? a.paper.variant
    : module === 'aeroFx' ? `${a.aeroFx.scale}/${a.aeroFx.trailStyle}`
    : variantOf(spec, 'hardware');
  const rule =
    module === 'nose' ? b.nose.rule
    : module === 'wings' ? b.wings.rule
    : module === 'tail' ? b.tail.rule
    : module === 'paper' ? b.paper.rule
    : module === 'hardware' ? 'positives first (shield, crest, pod), then up to 4 negatives by severity, mass, line'
    : `grade ${spec.grade} -> ${b.aeroFx.scale}`;
  const details: Record<string, unknown> =
    module === 'nose' ? { ...b.nose }
    : module === 'wings' ? { ...b.wings, panels: b.wings.panels.map((p) => `${p.side}${p.index}:${p.owner}`) }
    : module === 'tail' ? { ...b.tail }
    : module === 'paper' ? { ...b.paper, redInk: b.paper.redInk.length }
    : module === 'hardware' ? { ...b.hardware }
    : { ...b.aeroFx };
  return {
    module,
    variant: variantOf(spec, module),
    appearanceVariant,
    cosmetic: appearanceVariant !== variantOf(spec, module),
    driver: d.driver,
    driverScore: d.driver === 'grade' ? spec.total : spec.scores[d.driver],
    rule,
    why: { en: d.en, zh: d.zh },
    relatedFindings: spec.findings
      .filter((f) => MODULE_DIMENSION[module].includes(f.dimension))
      .map((f) => ({ key: f.key, ruleId: f.ruleId, line: f.line, severity: f.severity, messageKey: f.messageKey })),
    details,
  };
}
