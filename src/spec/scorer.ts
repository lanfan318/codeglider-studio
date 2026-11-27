// Deterministic 6-dimension scorer. Rule table: .kiro/steering/code-standards-rubric.md.
// Pure TypeScript.
import { fnv1aHex } from '../analysis/hash';
import { MEANINGLESS_NAMES, SINGLE_LETTER_OK, isLetterDigitName, nameStyle } from '../analysis/common';
import type {
  CodeFacts,
  DimensionId,
  Finding,
  LineMark,
  NegativeHardware,
  RedInkStyle,
  Severity,
} from '../analysis/types';
import type { DimensionScore, Grade } from './types';

export const WEIGHTS: Record<DimensionId, number> = {
  structure: 20,
  modularity: 18,
  naming: 18,
  readability: 16,
  hygiene: 16,
  guard: 12,
};

interface RuleDef {
  dimension: DimensionId;
  severity: Severity;
  ink: RedInkStyle;
  hardware: NegativeHardware | null;
}

export const RULES: Record<string, RuleDef> = {
  S1: { dimension: 'structure', severity: 'warn', ink: 'margin_bracket', hardware: null },
  S2: { dimension: 'structure', severity: 'warn', ink: 'arrow_note', hardware: null },
  S3: { dimension: 'structure', severity: 'warn', ink: 'arrow_note', hardware: null },
  S4: { dimension: 'structure', severity: 'info', ink: 'circle', hardware: null },
  S5: { dimension: 'structure', severity: 'error', ink: 'circle', hardware: 'paperclip' },
  S6: { dimension: 'structure', severity: 'info', ink: 'margin_bracket', hardware: null },
  S7: { dimension: 'structure', severity: 'error', ink: 'circle', hardware: 'paperclip' },
  M1: { dimension: 'modularity', severity: 'warn', ink: 'margin_bracket', hardware: null },
  M2: { dimension: 'modularity', severity: 'warn', ink: 'arrow_note', hardware: null },
  M3: { dimension: 'modularity', severity: 'warn', ink: 'margin_bracket', hardware: 'patch_tape' },
  M4: { dimension: 'modularity', severity: 'warn', ink: 'circle', hardware: null },
  M5: { dimension: 'modularity', severity: 'warn', ink: 'arrow_note', hardware: 'lead_weight' },
  M6: { dimension: 'modularity', severity: 'info', ink: 'arrow_note', hardware: null },
  N1: { dimension: 'naming', severity: 'warn', ink: 'wave_underline', hardware: null },
  N2: { dimension: 'naming', severity: 'warn', ink: 'wave_underline', hardware: null },
  N3: { dimension: 'naming', severity: 'warn', ink: 'circle', hardware: null },
  N4: { dimension: 'naming', severity: 'error', ink: 'circle', hardware: 'paperclip' },
  N5: { dimension: 'naming', severity: 'warn', ink: 'margin_bracket', hardware: null },
  N6: { dimension: 'naming', severity: 'info', ink: 'wave_underline', hardware: null },
  R1: { dimension: 'readability', severity: 'info', ink: 'arrow_note', hardware: null },
  R2: { dimension: 'readability', severity: 'info', ink: 'caret', hardware: null },
  R3: { dimension: 'readability', severity: 'warn', ink: 'margin_bracket', hardware: null },
  R4: { dimension: 'readability', severity: 'info', ink: 'arrow_note', hardware: null },
  R6: { dimension: 'readability', severity: 'info', ink: 'caret', hardware: null },
  R7: { dimension: 'readability', severity: 'warn', ink: 'circle', hardware: null },
  H1: { dimension: 'hygiene', severity: 'info', ink: 'wave_underline', hardware: null },
  H2: { dimension: 'hygiene', severity: 'info', ink: 'circle', hardware: null },
  H3: { dimension: 'hygiene', severity: 'info', ink: 'arrow_note', hardware: 'sticky_note' },
  H4: { dimension: 'hygiene', severity: 'warn', ink: 'strike', hardware: null },
  H5: { dimension: 'hygiene', severity: 'error', ink: 'circle', hardware: 'paperclip' },
  H6: { dimension: 'hygiene', severity: 'error', ink: 'circle', hardware: 'paperclip' },
  H7: { dimension: 'hygiene', severity: 'warn', ink: 'circle', hardware: null },
  H8: { dimension: 'hygiene', severity: 'warn', ink: 'circle', hardware: null },
  H9: { dimension: 'hygiene', severity: 'error', ink: 'strike', hardware: 'paperclip' },
  'G-1': { dimension: 'guard', severity: 'error', ink: 'circle', hardware: 'paperclip' },
  'G-2': { dimension: 'guard', severity: 'warn', ink: 'circle', hardware: null },
  'G-3': { dimension: 'guard', severity: 'warn', ink: 'wave_underline', hardware: null },
  'G-4': { dimension: 'guard', severity: 'warn', ink: 'arrow_note', hardware: null },
};

export interface ScoreResult {
  findings: Finding[];
  dimensions: Record<DimensionId, DimensionScore>;
  scores: Record<DimensionId, number>;
  total: number;
  grade: Grade;
  caps: string[];
  coverage: { docs: number; types: number; soundHandlers: number; realAsserts: number };
}

const round2 = (x: number): number => Math.round(x * 100) / 100;
const round1 = (x: number): number => Math.round(x * 10) / 10;
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

export function gradeFor(total: number): Grade {
  if (total >= 90) return 'S';
  if (total >= 80) return 'A';
  if (total >= 70) return 'B';
  if (total >= 60) return 'C';
  if (total >= 45) return 'D';
  return 'F';
}

const GRADE_ORDER: Grade[] = ['F', 'D', 'C', 'B', 'A', 'S'];
const capGrade = (g: Grade, max: Grade): Grade => (GRADE_ORDER.indexOf(g) > GRADE_ORDER.indexOf(max) ? max : g);

/**
 * Scores CodeFacts. `lines` is the normalized source (directive lines blanked) used for stable finding keys.
 */
export function scoreFacts(facts: CodeFacts, lines: readonly string[]): ScoreResult {
  const codeLoc = Math.max(facts.loc.code, 1);
  const densityBase = Math.max(facts.loc.code, 30);
  const py = facts.language === 'python';

  const raw: { ruleId: string; m: LineMark; params?: Record<string, string | number>; hardware?: NegativeHardware | null; severity?: Severity }[] = [];
  const items: Record<DimensionId, DimensionScore['items']> = {
    structure: [],
    modularity: [],
    naming: [],
    readability: [],
    hygiene: [],
    guard: [],
  };
  const deduct: Record<DimensionId, number> = { structure: 0, modularity: 0, naming: 0, readability: 0, hygiene: 0, guard: 0 };
  const rulePoints = new Map<string, number>();

  const apply = (ruleId: string, count: number, uncapped: number, cap: number): void => {
    if (count <= 0 || uncapped <= 0) return;
    const def = RULES[ruleId]!;
    const pts = round2(Math.min(cap, uncapped));
    items[def.dimension].push({ ruleId, count, points: pts, capped: uncapped > cap });
    deduct[def.dimension] += pts;
    rulePoints.set(ruleId, pts);
  };
  const density = (unit: number, count: number): number => (unit * count * 100) / densityBase;
  const lineMark = (line: number): LineMark => {
    const text = lines[line - 1] ?? '';
    const col = text.length - text.trimStart().length + 1;
    return { line, col, endCol: Math.max(col + 1, text.length + 1), text: text.trim() };
  };
  const add = (ruleId: string, m: LineMark, extra?: Partial<(typeof raw)[number]>): void => {
    raw.push({ ruleId, m, ...extra });
  };

  // ---------------- Structure
  {
    const n = facts.maxNesting;
    const s1 = n <= 3 ? 0 : n === 4 ? 10 : n === 5 ? 20 : n === 6 ? 32 : 45;
    if (s1 > 0) {
      apply('S1', 1, s1, 45);
      add('S1', lineMark(facts.maxNestingLine), {
        params: { depth: n },
        severity: n >= 6 ? 'error' : 'warn',
        hardware: n >= 6 ? 'lead_weight' : null,
      });
    }
    let s2 = 0;
    let s2c = 0;
    let s3 = 0;
    let s3c = 0;
    let s4c = 0;
    const longThr = py ? 40 : 50;
    for (const fn of facts.functions) {
      if (fn.cyclomatic > 10) {
        s2 += 3 * (fn.cyclomatic - 10);
        s2c++;
        add('S2', lineMark(fn.startLine), { params: { name: fn.name, cc: fn.cyclomatic } });
      }
      if (fn.bodyLoc > longThr) {
        s3 += (fn.bodyLoc - longThr) / 4;
        s3c++;
        add('S3', lineMark(fn.startLine), {
          params: { name: fn.name, lines: fn.bodyLoc },
          hardware: fn.bodyLoc > longThr * 1.5 ? 'lead_weight' : null,
        });
      }
      if (fn.params.length > 5) {
        s4c++;
        add('S4', lineMark(fn.startLine), { params: { name: fn.name, count: fn.params.length } });
      }
    }
    apply('S2', s2c, s2, 25);
    apply('S3', s3c, s3, 20);
    apply('S4', s4c, 4 * s4c, 12);
    apply('S5', facts.whileTrueNoExit.length, 10 * facts.whileTrueNoExit.length, 20);
    for (const m of facts.whileTrueNoExit) add('S5', m);
    apply('S6', facts.branchChains.length, 4 * facts.branchChains.length, 12);
    for (const b of facts.branchChains) add('S6', lineMark(b.line), { params: { arms: b.arms } });
    if (!facts.syntax.ok) {
      apply('S7', 1, 25, 25);
      add('S7', lineMark(facts.syntax.errors[0]!.line), { params: { kind: facts.syntax.errors[0]!.kind } });
    }
  }

  // ---------------- Modularity
  {
    if (facts.loc.code >= 15 && facts.topLevelExecLines.length) {
      const ratio = facts.topLevelExecLines.length / codeLoc;
      const m1 = ratio > 0.4 ? 25 : ratio >= 0.2 ? 12 : 0;
      if (m1) {
        apply('M1', 1, m1, 25);
        add('M1', lineMark(facts.topLevelExecLines[0]!), { params: { percent: Math.round(ratio * 100) } });
      }
    }
    const fns = facts.functions;
    if (facts.loc.code >= 20 && fns.length === 0) {
      apply('M2', 1, 20, 20);
      add('M2', lineMark(facts.topLevelExecLines[0] ?? 1));
    } else if (fns.length) {
      const avg = fns.reduce((a, f) => a + f.bodyLoc, 0) / fns.length;
      if (avg > 30) {
        apply('M2', 1, 10, 20);
        add('M2', lineMark(fns[0]!.startLine), { params: { avg: Math.round(avg) } });
      }
    }
    const dups = facts.smells.duplicateBlocks;
    apply('M3', dups.length, 5 * dups.length, 20);
    for (const d of dups) add('M3', lineMark(d.b), { params: { other: d.a } });
    const gw = facts.smells.globalWrites;
    apply('M4', gw.length, 5 * gw.length, 15);
    for (const m of gw) add('M4', m);
    const gods = facts.classes.filter((c) => c.methodCount > 12 || c.endLine - c.startLine > 250);
    apply('M5', gods.length, 10 * gods.length, 20);
    for (const c of gods) add('M5', lineMark(c.startLine), { params: { name: c.name } });
    if (py && fns.length > 0 && facts.topLevelExecLines.length > 0 && !facts.hasMainGuard) {
      apply('M6', 1, 6, 6);
      add('M6', lineMark(facts.topLevelExecLines[0]!));
    }
  }

  // ---------------- Naming
  {
    const n1: LineMark[] = [];
    const n2: LineMark[] = [];
    const n3: LineMark[] = [];
    const n6: LineMark[] = [];
    let snake = 0;
    let camel = 0;
    for (const id of facts.identifiers) {
      const m: LineMark = { line: id.line, col: id.col, endCol: id.col + id.name.length, text: id.name };
      const style = nameStyle(id.name);
      if (style === 'snake_case') snake++;
      if (style === 'camelCase') camel++;
      if (style === 'dunder') continue;
      let ok: boolean;
      if (id.kind === 'class') ok = style === 'PascalCase' || style === 'single';
      else if (id.kind === 'constant') ok = style === 'UPPER_CASE' || style === 'single';
      else if (py) ok = style === 'snake_case' || style === 'lower' || style === 'single' || (id.scope !== 'function' && style === 'UPPER_CASE');
      else ok = style === 'camelCase' || style === 'lower' || style === 'single' || (id.scope === 'module' && style === 'UPPER_CASE');
      if (!ok) n1.push(m);
      const bare = id.name.replace(/^_+/, '');
      if (bare.length === 1 && !SINGLE_LETTER_OK.has(bare)) {
        const exempt = id.kind === 'loopVar' || id.kind === 'catchVar';
        if (!exempt) n2.push(m);
      }
      if (MEANINGLESS_NAMES.has(id.name) || isLetterDigitName(id.name)) n3.push(m);
      if (id.name.length > 30) n6.push(m);
    }
    apply('N1', n1.length, density(4, n1.length), 30);
    for (const m of n1) add('N1', m, { params: { name: m.text } });
    apply('N2', n2.length, density(3, n2.length), 20);
    for (const m of n2) add('N2', m, { params: { name: m.text } });
    apply('N3', n3.length, 3 * n3.length, 15);
    for (const m of n3) add('N3', m, { params: { name: m.text }, hardware: n3.length >= 3 ? 'sticky_note' : null });
    const sb = facts.smells.shadowedBuiltins;
    apply('N4', sb.length, 5 * sb.length, 15);
    for (const m of sb) add('N4', m, { params: { name: m.text } });
    if (snake >= 2 && camel >= 2) {
      apply('N5', 1, 8, 8);
      const firstMinor = facts.identifiers.find((i) => nameStyle(i.name) === (snake < camel ? 'snake_case' : 'camelCase'));
      add('N5', firstMinor ? { line: firstMinor.line, col: firstMinor.col, endCol: firstMinor.col + firstMinor.name.length, text: firstMinor.name } : lineMark(1));
    }
    apply('N6', n6.length, 2 * n6.length, 6);
    for (const m of n6) add('N6', m);
  }

  // ---------------- Readability
  {
    const ll = facts.smells.longLines;
    apply('R1', ll.length, density(1.5, ll.length), 15);
    for (const l of ll) add('R1', lineMark(l));
    const sp = facts.smells.opSpacing;
    apply('R2', sp.length, density(1, sp.length), 10);
    for (const m of sp) add('R2', m);
    const r3 = facts.indent.chars === 'mixed' ? 15 : facts.indent.inconsistentStep ? 6 : 0;
    if (r3) {
      apply('R3', 1, r3, 15);
      add('R3', lineMark(1), { params: { kind: facts.indent.chars === 'mixed' ? 'mixed' : 'step' } });
    }
    const ratio = facts.loc.comment / Math.max(1, facts.loc.code + facts.loc.comment);
    const r4 = facts.loc.code >= 40 && ratio < 0.03 ? 8 : ratio > 0.45 && facts.loc.code >= 10 ? 4 : 0;
    if (r4) {
      apply('R4', 1, r4, 12);
      add('R4', lineMark(1), { params: { percent: Math.round(ratio * 100) } });
    }
    const tw = facts.smells.trailingWs;
    apply('R6', tw.length, density(0.5, tw.length), 5);
    for (const l of tw) add('R6', lineMark(l));
    const cx = facts.smells.complexExpr;
    apply('R7', cx.length, 3 * cx.length, 12);
    for (const m of cx) add('R7', lineMark(m.line));
  }

  // ---------------- Hygiene
  {
    const pc = facts.loc.code >= 20 ? facts.smells.printCalls : [];
    apply('H1', pc.length, 2 * pc.length, 12);
    for (const m of pc) add('H1', m);
    const mn = facts.smells.magicNumbers;
    apply('H2', mn.length, 2 * mn.length, 14);
    for (const m of mn) add('H2', m, { params: { value: m.text }, hardware: mn.length >= 3 ? 'sticky_note' : null });
    const td = facts.smells.todos;
    apply('H3', td.length, 2 * td.length, 8);
    for (const m of td) add('H3', m);
    const unused = facts.imports.filter((i) => !i.used && !i.wildcard);
    apply('H4', unused.length, 3 * unused.length, 12);
    for (const i of unused) add('H4', { line: i.line, col: i.col, endCol: i.col + i.name.length, text: i.name }, { params: { name: i.name } });
    const ev = facts.smells.evalCalls;
    apply('H5', ev.length, 10 * ev.length, 20);
    for (const m of ev) add('H5', m);
    const md = facts.smells.mutableDefaults;
    apply('H6', md.length, 6 * md.length, 12);
    for (const m of md) add('H6', m);
    const h7 = [...facts.smells.looseEq, ...facts.smells.varDecls];
    apply('H7', h7.length, 2 * h7.length, 20);
    for (const m of h7) add('H7', m);
    const wc = facts.smells.wildcardImports;
    apply('H8', wc.length, 5 * wc.length, 10);
    for (const m of wc) add('H8', m);
    const dc = facts.smells.deadCode;
    apply('H9', dc.length, 4 * dc.length, 12);
    for (const m of dc) add('H9', m);
  }

  // ---------------- Guard (starts at 40; bonuses then penalties)
  const docCov = facts.docs.publicDefs ? facts.docs.documented / facts.docs.publicDefs : 0;
  const typeCov = facts.typing.slots ? Math.min(1, facts.typing.annotated / facts.typing.slots) : 0;
  const realAsserts = Math.max(0, facts.tests.asserts - facts.tests.trivialAsserts);
  const sound = facts.handlers.filter(
    (h) => !h.bare && !(py && h.broad) && (h.body === 'log' || h.body === 'raise' || h.body === 'return'),
  ).length;
  let guardBonus = 0;
  {
    const b1 = round2(25 * docCov);
    const b2 = round2(20 * typeCov);
    const b3 = Math.min(15, 3 * realAsserts);
    const b4 = Math.min(10, 5 * sound);
    guardBonus = b1 + b2 + b3 + b4;
    if (b1) items.guard.push({ ruleId: 'G+1', count: facts.docs.documented, points: -b1, capped: false });
    if (b2) items.guard.push({ ruleId: 'G+2', count: Math.round(facts.typing.annotated), points: -b2, capped: false });
    if (b3) items.guard.push({ ruleId: 'G+3', count: realAsserts, points: -b3, capped: 3 * realAsserts > 15 });
    if (b4) items.guard.push({ ruleId: 'G+4', count: sound, points: -b4, capped: 5 * sound > 10 });
    const swallow = facts.handlers.filter(
      (h) => h.bare || (h.broad && (h.body === 'pass' || h.body === 'empty')) || (!py && h.body === 'empty'),
    );
    apply('G-1', swallow.length, 12 * swallow.length, 36);
    for (const h of swallow) add('G-1', { line: h.line, col: h.col, endCol: h.col + (py ? 6 : 5), text: py ? 'except' : 'catch' });
    const cont = facts.handlers.filter((h) => h.body === 'continue' && !swallow.includes(h));
    apply('G-2', cont.length, 6 * cont.length, 18);
    for (const h of cont) add('G-2', { line: h.line, col: h.col, endCol: h.col + 6, text: 'except' });
    const anyPts = Math.min(10, 2 * facts.typing.anyMarks.length) + Math.min(12, 4 * facts.typing.tsIgnore.length);
    apply('G-3', facts.typing.anyMarks.length + facts.typing.tsIgnore.length, anyPts, 22);
    for (const m of [...facts.typing.anyMarks, ...facts.typing.tsIgnore]) add('G-3', m);
    const fl = facts.async.floatingCalls;
    apply('G-4', fl.length, 4 * fl.length, 12);
    for (const m of fl) add('G-4', m);
  }

  // ---------------- dimension scores
  const scores = {} as Record<DimensionId, number>;
  const dimensions = {} as Record<DimensionId, DimensionScore>;
  for (const d of ['structure', 'modularity', 'naming', 'readability', 'hygiene', 'guard'] as DimensionId[]) {
    const start = d === 'guard' ? 40 + guardBonus : 100;
    const s = round1(clamp(start - deduct[d], 0, 100));
    scores[d] = s;
    dimensions[d] = { id: d, score: s, weight: WEIGHTS[d], items: items[d] };
  }

  // ---------------- findings with stable keys + per-finding points
  const perRule = new Map<string, number>();
  for (const r of raw) perRule.set(r.ruleId, (perRule.get(r.ruleId) ?? 0) + 1);
  const occurrences = new Map<string, number>();
  const findings: Finding[] = raw.map((r) => {
    const def = RULES[r.ruleId]!;
    const snippet = (lines[r.m.line - 1] ?? '').trim().replace(/\s+/g, ' ');
    const base = `${r.ruleId}:${fnv1aHex(snippet + '|' + r.m.text)}`;
    const occ = occurrences.get(base) ?? 0;
    occurrences.set(base, occ + 1);
    const pts = rulePoints.get(r.ruleId) ?? 0;
    const f: Finding = {
      key: `${base}:${occ}`,
      ruleId: r.ruleId,
      dimension: def.dimension,
      severity: r.severity ?? def.severity,
      line: r.m.line,
      col: r.m.col,
      endCol: Math.max(r.m.endCol, r.m.col + 1),
      points: round2(pts / (perRule.get(r.ruleId) ?? 1)),
      redInkStyle: def.ink,
      hardwareHint: r.hardware !== undefined ? r.hardware : def.hardware,
      messageKey: `finding.${r.ruleId}.title`,
      tipKey: `finding.${r.ruleId}.tip`,
    };
    if (r.params) f.params = r.params;
    return f;
  });
  findings.sort((a, b) => a.line - b.line || a.col - b.col || (a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : 0));

  // ---------------- total, grade, caps
  let weighted = 0;
  for (const d of Object.keys(WEIGHTS) as DimensionId[]) weighted += scores[d] * WEIGHTS[d];
  const total = round1(weighted / 100);
  let grade = gradeFor(total);
  const caps: string[] = [];
  if (!facts.syntax.ok && GRADE_ORDER.indexOf(grade) > GRADE_ORDER.indexOf('D')) {
    grade = capGrade(grade, 'D');
    caps.push('syntax_error_max_D');
  }
  if ((Object.values(scores) as number[]).some((s) => s < 40) && GRADE_ORDER.indexOf(grade) > GRADE_ORDER.indexOf('B')) {
    grade = capGrade(grade, 'B');
    caps.push('dimension_below_40_max_B');
  }
  if (grade === 'S') {
    const allHigh = (Object.values(scores) as number[]).every((s) => s >= 75);
    const noErrors = !findings.some((f) => f.severity === 'error');
    if (!allHigh || !noErrors) {
      grade = 'A';
      caps.push(!allHigh ? 'S_requires_all_dimensions_75' : 'S_requires_no_errors');
    }
  }

  return {
    findings,
    dimensions,
    scores,
    total,
    grade,
    caps,
    coverage: { docs: round2(docCov), types: round2(typeCov), soundHandlers: sound, realAsserts },
  };
}
