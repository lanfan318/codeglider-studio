// Morphogenesis: scores + paradigm -> 6 independent module specs. First matching rule wins.
// Rules and constants: .kiro/specs/dna-engine/design.md. Pure TypeScript.
import { mulberry32 } from '../analysis/hash';
import type { CodeFacts, Finding, HardwareKind, NegativeHardware, Severity } from '../analysis/types';
import type { ScoreResult } from './scorer';
import {
  GATE_DIMENSIONS,
  type AeroFxSpec,
  type GateResult,
  type GateSpec,
  type Grade,
  type HardwareItem,
  type HardwareSpec,
  type ModuleSet,
  type MusicalScale,
  type NoseSpec,
  type PaperSpec,
  type Paradigm,
  type RedInkMark,
  type TailSpec,
  type TrailStyle,
  type WingPanel,
  type WingSpec,
  type WingVariant,
} from './types';

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const r3 = (x: number): number => Math.round(x * 1000) / 1000;

/** Per-module salts so each module draws from its own deterministic stream. */
export const SALT = { nose: 0x9e3779b9, wings: 0x85ebca6b, tail: 0xc2b2ae35, paper: 0x27d4eb2f, hardware: 0x165667b1, aero: 0xd3a2646c };

// ------------------------------------------------------------------ paradigm

export function paradigmOf(facts: CodeFacts, score: ScoreResult): { primary: Paradigm; scores: Record<Paradigm, number> } {
  const p = facts.paradigm;
  const codeLoc = Math.max(1, facts.loc.code);
  const topRatio = facts.topLevelExecLines.length / codeLoc;
  const errors = score.findings.filter((f) => f.severity === 'error').length;
  const scores: Record<Paradigm, number> = {
    oop: r3(3 * p.classes + p.methods + 2 * p.inheritanceEdges + p.selfAccesses / 20),
    functional: r3(p.lambdas + 1.5 * p.comprehensions + 1.5 * p.hofCalls),
    async: r3(3 * facts.async.asyncFns + facts.async.awaits + 2 * facts.async.thenChains),
    recursive_math: r3(4 * p.recursiveFunctions + (10 * p.mathOps) / codeLoc + 2 * p.memoized),
    spaghetti: r3(10 * topRatio + 2 * p.globalWrites + 2 * Math.max(0, facts.maxNesting - 3) + 0.5 * errors),
  };
  // Tie order: spaghetti > recursive_math > async > oop > functional.
  // With no signal at all (tiny or empty files) the neutral default is `functional`.
  const order: Paradigm[] = ['spaghetti', 'recursive_math', 'async', 'oop', 'functional'];
  let primary: Paradigm = 'functional';
  let best = 0;
  for (const k of order) {
    if (scores[k] > best) {
      best = scores[k];
      primary = k;
    }
  }
  return { primary, scores };
}

// ------------------------------------------------------------------ modules

function nose(facts: CodeFacts, s: number, seed: number): NoseSpec {
  const nest = facts.maxNesting;
  const cc = facts.maxCyclomatic;
  let variant: NoseSpec['variant'];
  let length: number;
  let drag: number;
  let rule: string;
  if (s < 45 || nest >= 7 || !facts.syntax.ok) {
    [variant, length, drag, rule] = ['crushed', 0.16, 0.065, 'structure<45 | nesting>=7 | syntax'];
  } else if (s < 65 || nest >= 5 || cc >= 15) {
    [variant, length, drag, rule] = ['blunt', 0.18, 0.042, 'structure<65 | nesting>=5 | cc>=15'];
  } else if (s < 85 || nest === 4 || cc >= 8) {
    [variant, length, drag, rule] = ['ogive', 0.24, 0.026, 'structure<85 | nesting=4 | cc>=8'];
  } else {
    [variant, length, drag, rule] = ['needle', 0.28, 0.018, 'otherwise'];
  }
  const bluntness = r3(1 - s / 100);
  return {
    variant,
    length,
    bluntness,
    crumple: r3(clamp((nest - 4) / 4, 0, 1)),
    drag: r3(drag + 0.01 * bluntness),
    seed: (seed ^ SALT.nose) >>> 0,
    rule,
  };
}

const WING_TABLE: Record<WingVariant, { halfSpan: number; rootChord: number; tipChord: number; sweepDeg: number; dihedralDeg: number; clMax: number; oswald: number }> = {
  royal_glider: { halfSpan: 0.52, rootChord: 0.55, tipChord: 0.22, sweepDeg: 28, dihedralDeg: 6, clMax: 1.15, oswald: 0.92 },
  supersonic_dart: { halfSpan: 0.3, rootChord: 0.66, tipChord: 0.04, sweepDeg: 62, dihedralDeg: 2, clMax: 0.75, oswald: 0.78 },
  fractal_batwing: { halfSpan: 0.6, rootChord: 0.5, tipChord: 0.1, sweepDeg: 40, dihedralDeg: -4, clMax: 1.05, oswald: 0.8 },
  ragged_scrap: { halfSpan: 0.4, rootChord: 0.5, tipChord: 0.25, sweepDeg: 20, dihedralDeg: 0, clMax: 0.55, oswald: 0.55 },
};

function wings(
  facts: CodeFacts,
  score: ScoreResult,
  grade: Grade,
  paradigm: { primary: Paradigm; scores: Record<Paradigm, number> },
  seed: number,
): WingSpec {
  const m = score.scores.modularity;
  const ps = paradigm.scores;
  let variant: WingVariant;
  let rule: string;
  if (m < 50 || grade === 'D' || grade === 'F' || paradigm.primary === 'spaghetti') {
    [variant, rule] = ['ragged_scrap', 'modularity<50 | grade D/F | spaghetti'];
  } else if (paradigm.primary === 'recursive_math' || (facts.paradigm.recursiveFunctions >= 1 && ps.recursive_math >= Math.max(ps.oop, ps.functional, ps.async))) {
    [variant, rule] = ['fractal_batwing', 'recursive_math paradigm'];
  } else if (paradigm.primary === 'oop' || (facts.classes.length >= 1 && ps.oop >= 1.2 * Math.max(ps.functional, ps.async))) {
    [variant, rule] = ['royal_glider', 'oop paradigm'];
  } else {
    [variant, rule] = ['supersonic_dart', 'functional / async / otherwise'];
  }
  const t = WING_TABLE[variant];
  const rng = mulberry32((seed ^ SALT.wings) >>> 0);
  const dihedralDeg = variant === 'ragged_scrap' ? r3(-8 + 16 * rng()) : t.dihedralDeg;

  // Panels: one per top-level function / method / class, by source order, alternating L/R.
  const longThr = facts.language === 'python' ? 40 : 50;
  type Owner = { name: string; kind: 'function' | 'class'; line: number; loc: number };
  const owners: Owner[] = [
    ...facts.functions.map((f) => ({ name: f.name, kind: 'function' as const, line: f.startLine, loc: Math.max(1, f.bodyLoc) })),
    ...facts.classes.map((c) => ({ name: c.name, kind: 'class' as const, line: c.startLine, loc: Math.max(1, Math.round((c.endLine - c.startLine) / 4)) })),
  ].sort((a, b) => a.line - b.line || a.name.localeCompare(b.name));
  let chosen = owners;
  if (owners.length > 12) {
    const keep = new Set([...owners].sort((a, b) => b.loc - a.loc || a.line - b.line).slice(0, 12));
    chosen = owners.filter((o) => keep.has(o));
  }
  const panels: WingPanel[] = chosen.map((o, i) => ({
    id: `panel-${i}`,
    side: i % 2 === 0 ? 'L' : 'R',
    index: Math.floor(i / 2),
    owner: o.name,
    ownerKind: o.kind,
    weight: r3(Math.sqrt(o.loc)),
    droopDeg: o.kind === 'function' && o.loc > longThr ? -4 : 0,
  }));
  while (panels.length < 2) {
    const i = panels.length;
    panels.push({ id: `panel-${i}`, side: i % 2 === 0 ? 'L' : 'R', index: Math.floor(i / 2), owner: '(module)', ownerKind: 'filler', weight: 1, droopDeg: 0 });
  }
  const wl = panels.filter((p) => p.side === 'L').reduce((a, p) => a + p.weight, 0);
  const wr = panels.filter((p) => p.side === 'R').reduce((a, p) => a + p.weight, 0);
  const asymmetry = r3(clamp((wl - wr) / Math.max(1e-9, wl + wr), -0.35, 0.35));

  const hygieneFindings = score.findings.filter((f) => f.dimension === 'hygiene').length;
  const tears: WingSpec['tears'] = [];
  if (variant === 'ragged_scrap') {
    const count = clamp(Math.round(hygieneFindings / 2), 1, 5);
    for (let i = 0; i < count; i++) tears.push({ side: i % 2 === 0 ? 'L' : 'R', s: r3(0.2 + 0.7 * rng()), depth: r3(0.05 + 0.1 * rng()) });
  }
  const fractalDepth = (variant === 'fractal_batwing' ? Math.min(3, facts.paradigm.recursiveFunctions + 1) : 0) as WingSpec['fractalDepth'];
  const damage = variant !== 'ragged_scrap' && m >= 50 && m < 65 ? r3((65 - m) / 15) : 0;
  return {
    variant,
    halfSpan: t.halfSpan,
    rootChord: t.rootChord,
    tipChord: t.tipChord,
    sweepDeg: t.sweepDeg,
    dihedralDeg,
    clMax: t.clMax,
    oswald: t.oswald,
    panels,
    asymmetry,
    fractalDepth,
    tears,
    damage,
    seed: (seed ^ SALT.wings) >>> 0,
    rule,
  };
}

function tail(facts: CodeFacts, score: ScoreResult, seed: number): TailSpec {
  const n = score.scores.naming;
  const asyncSignals = facts.async.asyncFns + facts.async.awaits + facts.async.thenChains;
  const typeCov = score.coverage.types;
  const out = (variant: TailSpec['variant'], coef: number, agility: number, rule: string, fins: TailSpec['fins'], canard: TailSpec['canard']): TailSpec => ({
    variant,
    fins,
    canard,
    stability: r3(coef * (0.6 + (0.4 * n) / 100)),
    agility,
    seed: (seed ^ SALT.tail) >>> 0,
    rule,
  });
  if (n < 50) return out('torn_tail', 0.35, 0.8, 'naming<50', [{ x: 0, height: 0.09, cantDeg: 8, tear: 0.4 }], null);
  if (asyncSignals >= 2 && n >= 65) {
    return out(
      'vortex_canard',
      0.9,
      1.25,
      'async>=2 & naming>=65',
      [
        { x: -0.045, height: 0.09, cantDeg: -35, tear: 0 },
        { x: 0.045, height: 0.09, cantDeg: 35, tear: 0 },
      ],
      { span: 0.12, sweepDeg: 50, incidenceDeg: 3 },
    );
  }
  if (n >= 80 && typeCov >= 0.6) {
    return out(
      'twin_fin',
      1.0,
      1.0,
      'naming>=80 & typeCoverage>=0.6',
      [
        { x: -0.045, height: 0.16, cantDeg: -10, tear: 0 },
        { x: 0.045, height: 0.16, cantDeg: 10, tear: 0 },
      ],
      null,
    );
  }
  return out('single_fin', 0.75, 1.0, 'otherwise', [{ x: 0, height: 0.13, cantDeg: 0, tear: 0 }], null);
}

const SEVERITY_RANK: Record<Severity, number> = { error: 0, warn: 1, info: 2 };

function paper(facts: CodeFacts, score: ScoreResult, grade: Grade, primary: Paradigm, wingVariant: WingVariant, seed: number): PaperSpec {
  const r = score.scores.readability;
  let variant: PaperSpec['variant'];
  let massFactor: number;
  let rule: string;
  if (r < 55 || grade === 'D' || grade === 'F') [variant, massFactor, rule] = ['graph_scrap', 1.05, 'readability<55 | grade D/F'];
  else if (wingVariant === 'fractal_batwing' || primary === 'recursive_math') [variant, massFactor, rule] = ['obsidian_copper', 1.12, 'fractal wings | recursive_math'];
  else if (facts.language === 'typescript' || (facts.async.asyncFns >= 1 && score.coverage.types >= 0.5)) [variant, massFactor, rule] = ['cobalt_blueprint', 0.95, 'typescript | typed async'];
  else [variant, massFactor, rule] = ['ivory_gold', 1.0, 'otherwise'];
  const crumple = r3(clamp((70 - r) / 50, 0, 1));
  const redInk: RedInkMark[] = [...score.findings]
    .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || b.points - a.points || (a.key < b.key ? -1 : 1))
    .slice(0, 12)
    .map((f) => ({ findingKey: f.key, ruleId: f.ruleId, style: f.redInkStyle, severity: f.severity }));
  return {
    variant,
    crumple,
    foil: grade === 'S' ? 1 : grade === 'A' ? 0.6 : 0,
    stain: r3(clamp((55 - r) / 40, 0, 1)),
    massFactor,
    dragAdd: r3(0.02 * crumple),
    tint: null,
    redInk,
    fiberSeed: (seed ^ SALT.paper) >>> 0,
    rule,
  };
}

const HW_PHYS: Record<HardwareKind, { mass: number; drag: number; polarity: -1 | 1; detachable: boolean }> = {
  paperclip: { mass: 0.04, drag: 0.006, polarity: -1, detachable: true },
  sticky_note: { mass: 0.01, drag: 0.008, polarity: -1, detachable: true },
  lead_weight: { mass: 0.1, drag: 0.003, polarity: -1, detachable: true },
  patch_tape: { mass: 0.02, drag: 0.004, polarity: -1, detachable: true },
  hex_shield: { mass: 0.01, drag: -0.004, polarity: 1, detachable: false },
  gold_crest: { mass: 0, drag: 0, polarity: 1, detachable: false },
  fuel_pod: { mass: 0.02, drag: 0.002, polarity: 1, detachable: false },
};

export const MAX_HARDWARE = 6;

function hardware(facts: CodeFacts, score: ScoreResult, wingsSpec: WingSpec): HardwareSpec {
  const items: HardwareItem[] = [];
  const mk = (kind: HardwareKind, findingKeys: string[], slot: HardwareItem['slot'], uv: [number, number]): HardwareItem => {
    const p = HW_PHYS[kind];
    return {
      id: `${kind}-${items.filter((i) => i.kind === kind).length}`,
      kind,
      polarity: p.polarity,
      findingKeys,
      count: Math.max(1, findingKeys.length),
      slot,
      uv,
      mass: p.mass,
      drag: p.drag,
      detachable: p.detachable,
      labelKey: `hardware.${kind}.label`,
    };
  };
  // Positive items first (max 3): shield -> crest -> pod
  if (score.scores.guard >= 75 && score.coverage.soundHandlers >= 1) items.push(mk('hex_shield', [], 'nose', [0.5, 0.3]));
  if (score.coverage.docs >= 0.8 && score.coverage.types >= 0.8) items.push(mk('gold_crest', [], 'tail', [0.5, 0.6]));
  if (score.coverage.realAsserts >= 3) items.push(mk('fuel_pod', [], 'belly', [0.5, 0.5]));

  // Negative candidates
  type Cand = { kind: NegativeHardware; keys: string[]; severity: Severity; line: number; owner: string | null };
  const ownerOf = (line: number): string | null => {
    let best: { name: string; span: number } | null = null;
    for (const f of facts.functions) {
      if (line >= f.startLine && line <= f.endLine) {
        const span = f.endLine - f.startLine;
        if (!best || span < best.span) best = { name: f.name, span };
      }
    }
    return best?.name ?? null;
  };
  const cands: Cand[] = [];
  const sticky: Finding[] = [];
  for (const f of score.findings) {
    if (!f.hardwareHint) continue;
    if (f.hardwareHint === 'sticky_note') {
      sticky.push(f);
      continue;
    }
    cands.push({ kind: f.hardwareHint, keys: [f.key], severity: f.severity, line: f.line, owner: ownerOf(f.line) });
  }
  if (sticky.length) {
    const first = [...sticky].sort((a, b) => a.line - b.line)[0]!;
    cands.push({ kind: 'sticky_note', keys: sticky.map((s) => s.key), severity: 'info', line: first.line, owner: ownerOf(first.line) });
  }
  cands.sort(
    (a, b) =>
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || HW_PHYS[b.kind].mass - HW_PHYS[a.kind].mass || a.line - b.line,
  );
  const slots = Math.min(4, MAX_HARDWARE - items.length);
  let overflow = 0;
  const negatives: HardwareItem[] = [];
  let wingCounter = 0;
  for (const c of cands) {
    if (negatives.length < slots) {
      let slot: HardwareItem['slot'];
      let uv: [number, number];
      if (c.kind === 'lead_weight') {
        slot = 'belly';
        uv = [0.5, 0.25 + 0.25 * negatives.filter((n) => n.slot === 'belly').length];
      } else {
        const panel = c.owner ? wingsSpec.panels.find((p) => p.owner === c.owner) : undefined;
        const side = panel ? panel.side : wingCounter % 2 === 0 ? 'L' : 'R';
        slot = side === 'L' ? 'wingL' : 'wingR';
        const onSide = negatives.filter((n) => n.slot === slot).length;
        uv = [r3(0.25 + 0.2 * onSide), r3(0.35 + 0.15 * (onSide % 2))];
        wingCounter++;
      }
      const item = mk(c.kind, c.keys, slot, uv);
      negatives.push(item);
      items.push(item);
    } else {
      const same = negatives.find((n) => n.kind === c.kind);
      if (same) {
        same.findingKeys.push(...c.keys);
        same.count = same.findingKeys.length;
      } else overflow += c.keys.length;
    }
  }
  return { items, overflow };
}

const GATE_POS: [number, number, number][] = [
  [-0.6, 4.0, 8],
  [0.6, 3.2, 16],
  [-0.6, 2.4, 24],
  [0.6, 1.6, 32],
  [0, 0.8, 40],
];
const CHORDS = [1, 4, 6, 5, 1];

export function gatesFor(score: ScoreResult, hasShield: boolean): GateSpec[] {
  let shieldLeft = hasShield;
  return GATE_DIMENSIONS.map((dim, i) => {
    const s = score.scores[dim];
    let result: GateResult = s >= 70 ? 'pass' : s >= 55 ? 'graze' : 'miss';
    let shieldSaved = false;
    if (result === 'miss' && shieldLeft) {
      result = 'graze';
      shieldSaved = true;
      shieldLeft = false;
    }
    return {
      index: i as GateSpec['index'],
      dimension: dim,
      score: s,
      result,
      shieldSaved,
      position: GATE_POS[i]!,
      radius: 0.9,
      chordDegree: CHORDS[i]!,
    };
  });
}

const SCALE: Record<Grade, MusicalScale> = { S: 'lydian', A: 'ionian', B: 'mixolydian', C: 'dorian', D: 'phrygian', F: 'locrian' };
const ARC: Record<Grade, number> = { S: 1, A: 0.8, B: 0.6, C: 0.4, D: 0.25, F: 0.1 };
const DIST: Record<Grade, number> = { S: 0, A: 0, B: 0, C: 0.05, D: 0.25, F: 0.7 };
const ROOT: Record<CodeFacts['language'], number> = { python: 60, javascript: 62, typescript: 64 };

function aero(facts: CodeFacts, score: ScoreResult, grade: Grade, primary: Paradigm, base: Omit<ModuleSet, 'aeroFx'>, gates: GateSpec[]): AeroFxSpec {
  let trailStyle: TrailStyle;
  if (grade === 'D' || grade === 'F' || primary === 'spaghetti') trailStyle = 'glitch_smoke';
  else if (primary === 'recursive_math' || base.wings.variant === 'fractal_batwing') trailStyle = 'math_halo';
  else if (primary === 'async' || base.tail.variant === 'vortex_canard') trailStyle = 'tesla_vortex';
  else trailStyle = 'gold_notes';
  return {
    scale: SCALE[grade],
    rootMidi: ROOT[facts.language],
    bpm: Math.round(60 + score.total * 0.6),
    trailStyle,
    arcIntensity: ARC[grade],
    distortion: DIST[grade],
    timbre: 'musicbox',
    gates,
  };
}

/** Builds the `base` module set. Depends only on facts + scores, never on directives. */
export function morph(
  facts: CodeFacts,
  score: ScoreResult,
  paradigm: { primary: Paradigm; scores: Record<Paradigm, number> },
  seed: number,
): { base: ModuleSet; gates: GateSpec[] } {
  const grade = score.grade;
  const n = nose(facts, score.scores.structure, seed);
  const w = wings(facts, score, grade, paradigm, seed);
  const t = tail(facts, score, seed);
  const p = paper(facts, score, grade, paradigm.primary, w.variant, seed);
  const h = hardware(facts, score, w);
  const gates = gatesFor(score, h.items.some((i) => i.kind === 'hex_shield'));
  const partial = { nose: n, wings: w, tail: t, paper: p, hardware: h };
  const a = aero(facts, score, grade, paradigm.primary, partial, gates);
  return { base: { ...partial, aeroFx: a }, gates };
}
