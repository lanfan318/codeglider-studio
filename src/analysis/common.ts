// Language-independent helpers shared by the Python and JS/TS analyzers. Pure TypeScript.
import { fnv1a } from './hash';
import type { CodeFacts, Language, LineMark, Token } from './types';

export type LineKind = 'code' | 'comment' | 'blank';

export function emptyFacts(language: Language): CodeFacts {
  return {
    version: 1,
    language,
    syntax: { ok: true, errors: [] },
    loc: { total: 0, code: 0, comment: 0, blank: 0, directive: 0 },
    indent: { chars: 'none', inconsistentStep: false },
    functions: [],
    classes: [],
    identifiers: [],
    imports: [],
    topLevelExecLines: [],
    hasMainGuard: false,
    maxNesting: 0,
    maxNestingLine: 1,
    maxCyclomatic: 1,
    whileTrueNoExit: [],
    branchChains: [],
    handlers: [],
    tests: { asserts: 0, trivialAsserts: 0 },
    async: { asyncFns: 0, awaits: 0, thenChains: 0, floatingCalls: [] },
    typing: { slots: 0, annotated: 0, anyCount: 0, tsIgnore: [], anyMarks: [] },
    docs: { publicDefs: 0, documented: 0, moduleDoc: false },
    paradigm: {
      classes: 0,
      methods: 0,
      inheritanceEdges: 0,
      selfAccesses: 0,
      lambdas: 0,
      comprehensions: 0,
      hofCalls: 0,
      recursiveFunctions: 0,
      mathOps: 0,
      memoized: 0,
      globalWrites: 0,
    },
    smells: {
      printCalls: [],
      todos: [],
      evalCalls: [],
      looseEq: [],
      varDecls: [],
      magicNumbers: [],
      longLines: [],
      trailingWs: [],
      opSpacing: [],
      complexExpr: [],
      mutableDefaults: [],
      wildcardImports: [],
      deadCode: [],
      globalWrites: [],
      shadowedBuiltins: [],
      duplicateBlocks: [],
    },
  };
}

export function mark(t: Token): LineMark {
  return { line: t.line, col: t.col, endCol: t.col + Math.max(1, firstLine(t.text).length), text: firstLine(t.text) };
}

export function firstLine(text: string): string {
  const k = text.indexOf('\n');
  return k < 0 ? text : text.slice(0, k);
}

/** Classifies every physical line as code, comment or blank (1-based array, index 0 unused). */
export function classifyLines(lineCount: number, tokens: Token[], directiveLines: ReadonlySet<number>): LineKind[] {
  const kinds: LineKind[] = new Array<LineKind>(lineCount + 1).fill('blank');
  for (const t of tokens) {
    if (t.kind === 'newline') continue;
    if (t.kind === 'comment') {
      if (kinds[t.line] === 'blank') kinds[t.line] = 'comment';
      // Block comments span lines
      let extra = 0;
      for (let k = 0; k < t.text.length; k++) if (t.text.charCodeAt(k) === 10) extra++;
      for (let l = t.line + 1; l <= t.line + extra && l <= lineCount; l++) if (kinds[l] === 'blank') kinds[l] = 'comment';
      continue;
    }
    let extra = 0;
    for (let k = 0; k < t.text.length; k++) if (t.text.charCodeAt(k) === 10) extra++;
    for (let l = t.line; l <= t.line + extra && l <= lineCount; l++) kinds[l] = 'code';
  }
  for (const d of directiveLines) if (d <= lineCount) kinds[d] = 'blank';
  return kinds;
}

export function computeLoc(
  facts: CodeFacts,
  lines: string[],
  kinds: LineKind[],
  directiveLines: ReadonlySet<number>,
): void {
  let code = 0;
  let comment = 0;
  let blank = 0;
  for (let l = 1; l < kinds.length; l++) {
    if (directiveLines.has(l)) continue;
    const k = kinds[l];
    if (k === 'code') code++;
    else if (k === 'comment') comment++;
    else if ((lines[l - 1] ?? '').trim() === '') blank++;
    else comment++;
  }
  facts.loc = { total: lines.length, code, comment, blank, directive: directiveLines.size };
}

export function lineHygiene(facts: CodeFacts, lines: string[], maxLen: number, directiveLines: ReadonlySet<number>): void {
  for (let l = 1; l <= lines.length; l++) {
    if (directiveLines.has(l)) continue;
    const text = lines[l - 1]!;
    if (text.length > maxLen) facts.smells.longLines.push(l);
    if (text.length > 0 && text.trim() !== '' && /[ \t]$/.test(text)) facts.smells.trailingWs.push(l);
  }
}

/** Indentation style of code lines. `logicalStarts` filters out continuation lines. */
export function indentation(
  facts: CodeFacts,
  lines: string[],
  kinds: LineKind[],
  logicalStarts: ReadonlySet<number> | null,
  python: boolean,
): void {
  let tabs = false;
  let spaces = false;
  const widths: number[] = [];
  for (let l = 1; l <= lines.length; l++) {
    if (kinds[l] !== 'code') continue;
    if (logicalStarts && !logicalStarts.has(l)) continue;
    const text = lines[l - 1]!;
    let w = 0;
    let k = 0;
    while (k < text.length && (text[k] === ' ' || text[k] === '\t')) {
      if (text[k] === '\t') tabs = true;
      else spaces = true;
      w += text[k] === '\t' ? 8 - (w % 8) : 1;
      k++;
    }
    if (w > 0) widths.push(w);
  }
  facts.indent.chars = tabs && spaces ? 'mixed' : tabs ? 'tab' : spaces ? 'space' : 'none';
  if (widths.length === 0) return;
  if (python) {
    facts.indent.inconsistentStep = !tabs && widths.some((w) => w % 4 !== 0);
  } else {
    const step = Math.min(...widths);
    facts.indent.inconsistentStep = !tabs && ((step !== 2 && step !== 4) || widths.some((w) => w % step !== 0));
  }
}

/** M3: 4-line sliding windows normalized (identifiers -> I, literals -> L); equal hashes that do not overlap. */
export function findDuplicates(facts: CodeFacts, tokens: Token[], keywords: ReadonlySet<string>): void {
  const byLine = new Map<number, string[]>();
  for (const t of tokens) {
    if (t.kind === 'newline' || t.kind === 'comment') continue;
    let arr = byLine.get(t.line);
    if (!arr) {
      arr = [];
      byLine.set(t.line, arr);
    }
    arr.push(t.kind === 'ident' ? (keywords.has(t.text) ? t.text : 'I') : t.kind === 'op' ? t.text : 'L');
  }
  const lines = [...byLine.keys()].sort((a, b) => a - b);
  const norm = lines.map((l) => byLine.get(l)!);
  const joined = norm.map((row) => row.join(' '));
  const W = 4;
  const seen = new Map<number, number>();
  let skipUntil = -1;
  for (let s = 0; s + W <= lines.length; s++) {
    let tokenCount = 0;
    let ok = true;
    for (let k = 0; k < W; k++) {
      const len = norm[s + k]!.length;
      if (len < 3) ok = false;
      tokenCount += len;
    }
    if (!ok || tokenCount < 20) continue;
    const h = fnv1a(`${joined[s]}\n${joined[s + 1]}\n${joined[s + 2]}\n${joined[s + 3]}`);
    const prev = seen.get(h);
    if (prev === undefined) {
      seen.set(h, s);
      continue;
    }
    if (s - prev >= W && s > skipUntil) {
      facts.smells.duplicateBlocks.push({ a: lines[prev]!, b: lines[s]!, length: W });
      skipUntil = s + W - 1;
    }
  }
}

// ---------------------------------------------------------------- naming

export type NameStyle = 'snake_case' | 'camelCase' | 'PascalCase' | 'UPPER_CASE' | 'lower' | 'single' | 'dunder' | 'mixed';

export function nameStyle(raw: string): NameStyle {
  if (/^__\w+__$/.test(raw)) return 'dunder';
  const name = raw.replace(/^[_#$]+/, '').replace(/_+$/, '');
  if (name.length === 0) return 'single';
  if (name.length === 1) return 'single';
  if (/^[a-z][a-z0-9]*$/.test(name)) return 'lower';
  if (/^[a-z][a-z0-9]*(_[a-z0-9]+)+$/.test(name)) return 'snake_case';
  if (/^[a-z][a-z0-9]*([A-Z][a-z0-9]*)+$/.test(name)) return 'camelCase';
  if (/^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/.test(name)) return 'UPPER_CASE';
  if (/^[A-Z][a-z0-9]+([A-Z][a-z0-9]*)*$/.test(name)) return 'PascalCase';
  return 'mixed';
}

export const MEANINGLESS_NAMES: ReadonlySet<string> = new Set([
  'data', 'temp', 'tmp', 'foo', 'bar', 'baz', 'stuff', 'thing', 'things', 'obj', 'val', 'res', 'ret', 'arr', 'lst',
  'do_stuff', 'doStuff', 'dostuff', 'handle_it', 'func', 'my_func', 'myFunc', 'blah',
]);

export const SINGLE_LETTER_OK: ReadonlySet<string> = new Set(['i', 'j', 'k', 'n', 'x', 'y', 'z', '_', 'e', 'T', 'K', 'V']);

export function isLetterDigitName(name: string): boolean {
  return /^[a-zA-Z][0-9]+$/.test(name);
}
