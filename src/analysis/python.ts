// Python structural analyzer: logical lines + indentation stack. No full AST, single linear pass.
// Pure TypeScript.
import {
  classifyLines,
  computeLoc,
  emptyFacts,
  findDuplicates,
  indentation,
  lineHygiene,
  mark,
} from './common';
import { lex } from './lexer';
import type { ClassFact, CodeFacts, FunctionFact, HandlerFact, IdentifierKind, Token } from './types';

const KEYWORDS: ReadonlySet<string> = new Set([
  'False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def', 'del', 'elif',
  'else', 'except', 'finally', 'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal', 'not', 'or',
  'pass', 'raise', 'return', 'try', 'while', 'with', 'yield', 'match', 'case', 'self', 'print',
]);
const COMPOUND: ReadonlySet<string> = new Set([
  'def', 'class', 'if', 'elif', 'else', 'for', 'while', 'try', 'except', 'finally', 'with', 'match', 'case',
]);
const BRANCH_KW: ReadonlySet<string> = new Set(['if', 'elif', 'for', 'while', 'except', 'case']);
const PY_BUILTINS: ReadonlySet<string> = new Set([
  'list', 'dict', 'str', 'id', 'input', 'type', 'sum', 'max', 'min', 'len', 'map', 'filter', 'object', 'set', 'int',
]);
const ALLOWED_NUMBERS: ReadonlySet<string> = new Set(['0', '1', '2', '10', '100', '0.0', '1.0', '0.5']);
const MATH_FNS: ReadonlySet<string> = new Set([
  'sqrt', 'sin', 'cos', 'tan', 'log', 'exp', 'factorial', 'gcd', 'comb', 'perm', 'hypot', 'pi', 'floor', 'ceil',
]);
const HOF: ReadonlySet<string> = new Set(['map', 'filter', 'reduce', 'partial']);
const ASSIGN_LIKE: ReadonlySet<string> = new Set(['=', '==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '<', '>']);
const LOG_WORDS = /^(print|logging|logger|log|warn|warning|warnings)$/i;

interface LLine {
  toks: Token[];
  line: number;
  endLine: number;
  indent: number;
  virtual?: boolean;
}

interface FnB {
  fact: FunctionFact;
  parentKind: 'module' | 'class' | 'function';
}

interface Frame {
  indent: number;
  kind: 'def' | 'class' | 'control' | 'main';
  loop: boolean;
  whileTrue?: { line: number; col: number; endCol: number; text: string; hasExit: boolean };
  fn?: FnB;
  cls?: ClassFact;
  handler?: HandlerFact;
  firstBody: boolean;
  lastLine: number;
  scopeKey: string;
}

function lineIndent(text: string): number {
  let w = 0;
  for (let k = 0; k < text.length; k++) {
    const c = text[k];
    if (c === ' ') w++;
    else if (c === '\t') w += 8 - (w % 8);
    else break;
  }
  return w;
}

function isConstName(name: string): boolean {
  return /^_?[A-Z][A-Z0-9_]*$/.test(name) && name.length > 1;
}

function stringBody(tok: string): string {
  const m = /^[a-zA-Z]*("""|'''|"|')([\s\S]*?)\1?$/.exec(tok);
  return (m?.[2] ?? tok).replace(/("""|'''|"|')$/, '').trim();
}

export function analyzePython(src: string, directiveLines: ReadonlySet<number>): CodeFacts {
  const facts = emptyFacts('python');
  const lines = src.split('\n');
  const { tokens, errors } = lex(src, 'python');
  for (const e of errors) facts.syntax.errors.push(e);

  const kinds = classifyLines(lines.length, tokens, directiveLines);
  computeLoc(facts, lines, kinds, directiveLines);
  lineHygiene(facts, lines, 79, directiveLines);

  // ---- logical lines
  const llines: LLine[] = [];
  const comments: Token[] = [];
  let cur: Token[] = [];
  for (const t of tokens) {
    if (t.kind === 'comment') {
      comments.push(t);
      continue;
    }
    if (t.kind === 'newline') {
      if (t.depth === 0 && cur.length) {
        const first = cur[0]!;
        const last = cur[cur.length - 1]!;
        llines.push({ toks: cur, line: first.line, endLine: last.line, indent: lineIndent(lines[first.line - 1] ?? '') });
        cur = [];
      }
      continue;
    }
    cur.push(t);
  }
  if (cur.length) {
    const first = cur[0]!;
    llines.push({ toks: cur, line: first.line, endLine: cur[cur.length - 1]!.line, indent: lineIndent(lines[first.line - 1] ?? '') });
  }
  const logicalStarts = new Set(llines.map((l) => l.line));
  indentation(facts, lines, kinds, logicalStarts, true);

  for (const c of comments) {
    if (/\b(TODO|FIXME|XXX|HACK)\b/.test(c.text)) facts.smells.todos.push(mark(c));
  }

  // Pre-scan async function names (for floating-call detection)
  const asyncNames = new Set<string>();
  for (const l of llines) {
    if (l.toks[0]?.text === 'async' && l.toks[1]?.text === 'def' && l.toks[2]) asyncNames.add(l.toks[2].text);
  }

  // ---- usage index for imports
  const usedIdents = new Map<string, number>();
  for (const l of llines) {
    const f = l.toks[0]?.text;
    if (f === 'import' || f === 'from') continue;
    for (const t of l.toks) {
      if (t.kind === 'ident') usedIdents.set(t.text, (usedIdents.get(t.text) ?? 0) + 1);
      else if (t.kind === 'string' && /^[rRbB]?[fF]/.test(t.text)) {
        for (const m of t.text.matchAll(/[A-Za-z_]\w*/g)) usedIdents.set(m[0], (usedIdents.get(m[0]) ?? 0) + 1);
      }
    }
  }

  const stack: Frame[] = [];
  const levels: number[] = [0];
  let pendingHeader: LLine | null = null;
  let pendingDecorators: string[] = [];
  let terminator: { indent: number; depth: number } | null = null;
  let firstModuleLine = true;
  const idSeen = new Set<string>();
  const chains = new Map<number, { line: number; arms: number }>();
  const docTexts = new Map<string, number>();
  let maxNesting = 0;
  let maxNestingLine = 1;

  const closeChains = (indent: number): void => {
    if (chains.size === 0) return;
    for (const [ind, ch] of chains) {
      if (ind >= indent) {
        if (ch.arms >= 5) facts.branchChains.push(ch);
        chains.delete(ind);
      }
    }
  };

  const innermost = (kind: Frame['kind']): Frame | undefined => {
    for (let k = stack.length - 1; k >= 0; k--) if (stack[k]!.kind === kind) return stack[k];
    return undefined;
  };
  const scopeOf = (): { scope: 'module' | 'function' | 'class'; key: string } => {
    for (let k = stack.length - 1; k >= 0; k--) {
      const f = stack[k]!;
      if (f.kind === 'def') return { scope: 'function', key: f.scopeKey };
      if (f.kind === 'class') return { scope: 'class', key: f.scopeKey };
    }
    return { scope: 'module', key: 'module' };
  };
  const inMain = (): boolean => stack.some((f) => f.kind === 'main');
  const insideDefOrClass = (): boolean => stack.some((f) => f.kind === 'def' || f.kind === 'class');

  const addIdent = (t: Token, kind: IdentifierKind): void => {
    const { scope, key } = scopeOf();
    const k = `${key}|${t.text}`;
    if (idSeen.has(k)) return;
    idSeen.add(k);
    let finalKind = kind;
    if (kind === 'variable' && scope !== 'function' && isConstName(t.text)) finalKind = 'constant';
    facts.identifiers.push({ name: t.text, kind: finalKind, line: t.line, col: t.col, scope });
    if (finalKind !== 'class' && finalKind !== 'constant' && PY_BUILTINS.has(t.text)) facts.smells.shadowedBuiltins.push(mark(t));
  };

  const popFrame = (): void => {
    const f = stack.pop()!;
    if (f.kind === 'def' && f.fn) {
      f.fn.fact.endLine = Math.max(f.fn.fact.startLine, f.lastLine);
      let body = 0;
      for (let l = f.fn.fact.startLine + 1; l <= f.fn.fact.endLine; l++) if (kinds[l] === 'code') body++;
      f.fn.fact.bodyLoc = body;
    }
    if (f.kind === 'class' && f.cls) f.cls.endLine = Math.max(f.cls.startLine, f.lastLine);
    if (f.whileTrue && !f.whileTrue.hasExit) {
      const w = f.whileTrue;
      facts.whileTrueNoExit.push({ line: w.line, col: w.col, endCol: w.endCol, text: w.text });
    }
  };

  const processLine = (L: LLine): void => {
    const toks = L.toks;
    if (!toks.length) return;
    const first = toks[0]!;

    // --- indentation bookkeeping (real lines only)
    if (!L.virtual) {
      if (pendingHeader) {
        if (L.indent <= pendingHeader.indent) facts.syntax.errors.push({ line: L.line, kind: 'indent' });
        else levels.push(L.indent);
        pendingHeader = null;
      } else if (L.indent > levels[levels.length - 1]!) {
        facts.syntax.errors.push({ line: L.line, kind: 'indent' });
        levels.push(L.indent);
      }
      while (levels.length > 1 && levels[levels.length - 1]! > L.indent) levels.pop();
      if (levels[levels.length - 1] !== L.indent) facts.syntax.errors.push({ line: L.line, kind: 'indent' });
      while (stack.length && stack[stack.length - 1]!.indent >= L.indent) popFrame();
    }

    // --- dead code after return/raise/break/continue in the same block
    if (terminator && !L.virtual) {
      if (L.indent === terminator.indent && stack.length === terminator.depth) facts.smells.deadCode.push(mark(first));
      terminator = null;
    }

    for (const f of stack) f.lastLine = Math.max(f.lastLine, L.endLine);

    // --- nesting
    let controls = 0;
    let defs = 0;
    for (const f of stack) {
      if (f.kind === 'control') controls++;
      else if (f.kind === 'def') defs++;
    }
    const level = controls + Math.max(0, defs - 1);
    if (level > maxNesting) {
      maxNesting = level;
      maxNestingLine = L.line;
    }
    {
      let rel = 0;
      for (let k = stack.length - 1; k >= 0; k--) {
        const f = stack[k]!;
        if (f.kind === 'def' && f.fn) f.fn.fact.maxNesting = Math.max(f.fn.fact.maxNesting, rel);
        if (f.kind === 'control' || f.kind === 'def') rel++;
      }
    }

    const fnFrame = innermost('def');
    const fn = fnFrame?.fn?.fact;
    const parent = stack[stack.length - 1];

    // --- docstrings (first statement of a def/class body, or of the module)
    const loneString = toks.length === 1 && first.kind === 'string';
    if (parent && parent.firstBody) {
      parent.firstBody = false;
      if (loneString && (parent.kind === 'def' || parent.kind === 'class')) {
        const text = stringBody(first.text);
        const target = parent.kind === 'def' ? parent.fn!.fact.doc : parent.cls!.doc;
        target.present = true;
        target.chars = text.length;
        target.text = text;
      }
      if (parent.handler) {
        const h = parent.handler;
        const ft = first.text;
        h.body =
          ft === 'pass' ? 'pass'
          : ft === 'continue' ? 'continue'
          : ft === '...' ? 'empty'
          : ft === 'raise' ? 'raise'
          : ft === 'return' ? 'return'
          : toks.some((t) => t.kind === 'ident' && LOG_WORDS.test(t.text)) ? 'log'
          : 'other';
      }
    }
    if (!stack.length && firstModuleLine && !L.virtual) {
      firstModuleLine = false;
      if (loneString) facts.docs.moduleDoc = true;
    }

    // --- keyword classification
    let kwIdx = 0;
    if (first.text === 'async' && toks[1]) kwIdx = 1;
    const kwTok = toks[kwIdx]!;
    const kw = kwTok.kind === 'ident' ? kwTok.text : '';
    let isHeader = false;
    let colonIdx = -1;
    if (COMPOUND.has(kw)) {
      for (let k = kwIdx + 1; k < toks.length; k++) {
        const t = toks[k]!;
        if (t.text === ':' && t.depth === first.depth) {
          // `lambda x: ...` inside the header has its own colon; skip it.
          let lam = false;
          for (let b = k - 1; b > kwIdx; b--) {
            if (toks[b]!.depth !== first.depth) continue;
            if (toks[b]!.text === 'lambda') {
              lam = true;
              break;
            }
          }
          if (lam) continue;
          colonIdx = k;
          break;
        }
      }
      isHeader = colonIdx > 0 && ((kw !== 'match' && kw !== 'case') || colonIdx === toks.length - 1);
      if ((kw === 'match' || kw === 'case') && !isHeader) isHeader = false;
    }

    // --- per-line token scan (cyclomatic, paradigm, smells)
    const headerEnd = isHeader ? colonIdx : toks.length;
    let cc = 0;
    if (isHeader && BRANCH_KW.has(kw)) cc++;
    let boolOps = 0;
    let inlineIfs = 0;
    const isDefHeader = isHeader && kw === 'def';
    const isAssertLine = kw === 'assert';
    const inTest = !!fn && /^test_?/.test(fn.name);
    const constLine = (() => {
      const eq = toks.findIndex((t) => t.text === '=' && t.depth === first.depth);
      if (eq <= 0) return false;
      for (let k = 0; k < eq; k++) {
        const t = toks[k]!;
        if (t.kind === 'ident' && !isConstName(t.text)) return false;
        if (t.text === ':') break;
      }
      return true;
    })();
    for (let k = 0; k < toks.length; k++) {
      const t = toks[k]!;
      const prev = toks[k - 1];
      const next = toks[k + 1];
      if (t.kind === 'ident') {
        if (t.text === 'and' || t.text === 'or') {
          cc++;
          boolOps++;
        } else if (t.text === 'if' && k !== kwIdx) {
          cc++;
          inlineIfs++;
        } else if (t.text === 'for' && k !== kwIdx) {
          cc++;
          if (t.depth > first.depth) facts.paradigm.comprehensions++;
        } else if (t.text === 'lambda') facts.paradigm.lambdas++;
        else if (t.text === 'await') {
          facts.async.awaits++;
          if (fn) fn.awaitCount++;
        } else if (t.text === 'self' && next?.text === '.') facts.paradigm.selfAccesses++;
        else if (t.text === 'math' && next?.text === '.') facts.paradigm.mathOps++;
        if (next?.text === '(' && prev?.text !== '.') {
          if (HOF.has(t.text)) facts.paradigm.hofCalls++;
          if (MATH_FNS.has(t.text)) facts.paradigm.mathOps++;
          if (t.text === 'print' && !(fn && fn.name === 'main') && !inMain()) {
            facts.smells.printCalls.push(mark(t));
            if (fn) fn.printCalls++;
          }
          if (t.text === 'eval' || t.text === 'exec') facts.smells.evalCalls.push(mark(t));
        }
        if (t.text === 'system' && prev?.text === '.' && toks[k - 2]?.text === 'os' && next?.text === '(') {
          const args = toks.slice(k + 2);
          if (args.some((a) => a.text === '+' || (a.kind === 'string' && /^[fF]/.test(a.text)))) facts.smells.evalCalls.push(mark(t));
        }
        if (fn && t.text === fn.name && next?.text === '(' && k > 0) {
          const viaSelf = prev?.text === '.' && (toks[k - 2]?.text === 'self' || toks[k - 2]?.text === 'cls');
          if (prev?.text !== '.' || viaSelf) {
            if (!(isDefHeader && k === kwIdx + 1)) fn.isRecursive = true;
          }
        }
        if (t.text.startsWith('assert') && prev?.text === '.' && toks[k - 2]?.text === 'self' && next?.text === '(') {
          facts.tests.asserts++;
        }
      } else if (t.kind === 'op') {
        if (t.text === '**' || t.text === '//' || (t.text === '%' && prev?.kind !== 'string')) facts.paradigm.mathOps++;
      } else if (t.kind === 'number' && !isDefHeader && !constLine && !isAssertLine && !inTest) {
        const v = t.text.replace(/_/g, '').toLowerCase();
        if (!ALLOWED_NUMBERS.has(v) && prev?.text !== '[' && !(prev?.text === '-' && v === '1')) {
          facts.smells.magicNumbers.push(mark(t));
        }
      }
    }
    if (fn) fn.cyclomatic += cc;
    if (boolOps >= 4 || inlineIfs >= 2 && toks.filter((t) => t.text === 'else').length >= 2) facts.smells.complexExpr.push(mark(first));

    // Operator spacing (one mark per line)
    for (let k = 1; k < headerEnd - 0 && k < toks.length - 1; k++) {
      const t = toks[k]!;
      const prev = toks[k - 1]!;
      const next = toks[k + 1]!;
      if (t.kind !== 'op' || prev.line !== t.line || next.line !== t.line) continue;
      const binary = prev.kind === 'ident' || prev.kind === 'number' || prev.kind === 'string' || prev.text === ')' || prev.text === ']';
      const assignLike = ASSIGN_LIKE.has(t.text);
      const arith = (t.text === '+' || t.text === '-') && binary;
      let bad = false;
      if ((assignLike && !(t.text === '=' && t.depth > first.depth)) || arith) {
        const prevEnd = prev.col + prev.text.length;
        bad = prevEnd === t.col || next.col === t.col + t.text.length;
      } else if (t.text === ',' && next.col === t.col + 1 && next.text !== ')' && next.text !== ']') bad = true;
      if (bad) {
        facts.smells.opSpacing.push(mark(t));
        break;
      }
    }

    // --- statements
    if (first.text === '@') {
      pendingDecorators.push(toks.map((t) => t.text).join(''));
    }
    if (kw === 'assert' && kwIdx === 0) {
      facts.tests.asserts++;
      const rest = toks.slice(1).filter((t) => t.text !== ',' );
      const lits = rest.filter((t) => t.kind === 'number' || t.kind === 'string' || t.text === 'True');
      const trivial =
        (rest.length === 1 && lits.length === 1) ||
        (rest.length === 3 && rest[1]!.text === '==' && lits.length === 2 && rest[0]!.text === rest[2]!.text);
      if (trivial) facts.tests.trivialAsserts++;
    }
    if (kw === 'global') {
      for (const t of toks.slice(1)) {
        if (t.kind === 'ident') {
          facts.paradigm.globalWrites++;
          facts.smells.globalWrites.push(mark(t));
        }
      }
    }
    if ((kw === 'return' || kw === 'raise' || kw === 'break' || kw === 'continue') && kwIdx === 0) {
      terminator = { indent: L.virtual ? -1 : L.indent, depth: stack.length };
      if (kw === 'break') {
        for (let k = stack.length - 1; k >= 0; k--) {
          const f = stack[k]!;
          if (f.loop) {
            if (f.whileTrue) f.whileTrue.hasExit = true;
            break;
          }
        }
      } else if (kw !== 'continue') {
        for (const f of stack) if (f.whileTrue) f.whileTrue.hasExit = true;
      }
    }
    if (toks.some((t, k) => t.text === 'exit' && toks[k + 1]?.text === '(')) {
      for (const f of stack) if (f.whileTrue) f.whileTrue.hasExit = true;
    }

    // Floating async call inside an async function
    if (fn?.isAsync && !isHeader) {
      const callee = first.text === 'self' && toks[1]?.text === '.' ? toks[2] : first;
      const after = first.text === 'self' ? toks[3] : toks[1];
      if (callee && asyncNames.has(callee.text) && after?.text === '(') facts.async.floatingCalls.push(mark(callee));
    }

    // Imports
    if (kw === 'import' && kwIdx === 0) {
      let k = 1;
      while (k < toks.length) {
        const start = toks[k]!;
        let name = start.text;
        let module = start.text;
        let nameTok = start;
        k++;
        while (toks[k]?.text === '.' && toks[k + 1]) {
          module += '.' + toks[k + 1]!.text;
          k += 2;
        }
        if (toks[k]?.text === 'as' && toks[k + 1]) {
          nameTok = toks[k + 1]!;
          name = nameTok.text;
          k += 2;
        }
        facts.imports.push({ name, module, line: nameTok.line, col: nameTok.col, wildcard: false, used: (usedIdents.get(name) ?? 0) > 0 });
        if (toks[k]?.text === ',') k++;
        else break;
      }
    } else if (kw === 'from' && kwIdx === 0) {
      const impIdx = toks.findIndex((t) => t.text === 'import');
      const module = toks.slice(1, impIdx).map((t) => t.text).join('');
      if (module !== '__future__' && impIdx > 0) {
        for (let k = impIdx + 1; k < toks.length; k++) {
          const t = toks[k]!;
          if (t.text === '*') {
            facts.smells.wildcardImports.push(mark(t));
            facts.imports.push({ name: '*', module, line: t.line, col: t.col, wildcard: true, used: true });
            continue;
          }
          if (t.kind !== 'ident') continue;
          let nameTok = t;
          if (toks[k + 1]?.text === 'as' && toks[k + 2]) {
            nameTok = toks[k + 2]!;
            k += 2;
          }
          facts.imports.push({
            name: nameTok.text,
            module,
            line: nameTok.line,
            col: nameTok.col,
            wildcard: false,
            used: (usedIdents.get(nameTok.text) ?? 0) > 0,
          });
        }
      }
    }

    // Top-level executable statements
    if (!insideDefOrClass() && !inMain() && !L.virtual) {
      const isMainGuard =
        kw === 'if' && toks.some((t) => t.text === '__name__') && toks.some((t) => t.kind === 'string' && t.text.includes('__main__'));
      const skip =
        first.text === '@' ||
        kw === 'def' ||
        kw === 'class' ||
        kw === 'import' ||
        kw === 'from' ||
        kw === 'pass' ||
        loneString ||
        constLine ||
        isMainGuard ||
        (first.text === '__all__');
      if (isMainGuard) facts.hasMainGuard = true;
      if (!skip) facts.topLevelExecLines.push(L.line);
    }

    // Assignment targets -> identifiers
    if (!isHeader && first.kind === 'ident' && !KEYWORDS.has(first.text)) {
      const eqs: number[] = [];
      toks.forEach((t, k) => {
        if (t.text === '=' && t.depth === first.depth) eqs.push(k);
      });
      if (toks[1]?.text === ':' && first.kind === 'ident') {
        addIdent(first, 'variable');
      } else if (eqs.length) {
        let segStart = 0;
        for (const eq of eqs) {
          const seg = toks.slice(segStart, eq);
          const complex = seg.some((t) => t.text === '.' || t.text === '[');
          if (!complex) for (const t of seg) if (t.kind === 'ident') addIdent(t, 'variable');
          segStart = eq + 1;
        }
      }
    }

    // --- headers
    if (!isHeader) return;
    let newFrame: Frame | null = null;
    const baseFrame = (kind: Frame['kind'], loop = false): Frame => ({
      indent: L.virtual ? (stack[stack.length - 1]?.indent ?? -1) + 0.5 : L.indent,
      kind,
      loop,
      firstBody: true,
      lastLine: L.endLine,
      scopeKey: '',
    });

    // branch chains
    if (!L.virtual) {
      if ((kw === 'elif' || kw === 'else') && chains.has(L.indent)) {
        chains.get(L.indent)!.arms++;
        if (kw === 'else') closeChains(L.indent);
      } else {
        closeChains(L.indent);
        if (kw === 'if') chains.set(L.indent, { line: L.line, arms: 1 });
      }
    }

    if (kw === 'def') {
      const nameTok = toks[kwIdx + 1];
      const name = nameTok?.text ?? '?';
      const isAsync = kwIdx === 1;
      let parentFrame: Frame | undefined;
      for (let k = stack.length - 1; k >= 0; k--) {
        if (stack[k]!.kind === 'def' || stack[k]!.kind === 'class') {
          parentFrame = stack[k];
          break;
        }
      }
      const parentKind: FnB['parentKind'] = !parentFrame ? 'module' : parentFrame.kind === 'class' ? 'class' : 'function';
      const fact: FunctionFact = {
        id: `fn:${name}@${L.line}`,
        name,
        kind: parentKind === 'class' ? 'method' : 'function',
        isAsync,
        startLine: L.line,
        endLine: L.endLine,
        bodyLoc: 0,
        params: [],
        returnAnnotated: false,
        returnAny: false,
        doc: { present: false, chars: 0, text: '' },
        maxNesting: 0,
        cyclomatic: 1,
        isRecursive: false,
        awaitCount: 0,
        printCalls: 0,
      };
      if (parentKind === 'class' && parentFrame?.cls) {
        fact.className = parentFrame.cls.name;
        parentFrame.cls.methodCount++;
      }
      if (nameTok) addIdent(nameTok, 'function');
      // params
      const open = toks.findIndex((t, k) => k > kwIdx && t.text === '(');
      if (open > 0) {
        const pd = toks[open]!.depth + 1;
        let k = open + 1;
        let seg: Token[] = [];
        const flush = (): void => {
          const nameT = seg.find((t) => t.kind === 'ident');
          if (nameT && nameT.text !== 'self' && nameT.text !== 'cls') {
            const colon = seg.findIndex((t) => t.text === ':' && t.depth === pd);
            const eq = seg.findIndex((t) => t.text === '=' && t.depth === pd);
            const ann = colon >= 0 ? seg.slice(colon + 1, eq >= 0 ? eq : undefined) : [];
            const def = eq >= 0 ? seg.slice(eq + 1) : [];
            const d0 = def[0];
            const mutable =
              !!d0 &&
              (d0.text === '[' || d0.text === '{' || (['list', 'dict', 'set'].includes(d0.text) && def[1]?.text === '('));
            const anyTyped = ann.some((t) => t.text === 'Any');
            fact.params.push({ name: nameT.text, annotated: colon >= 0, anyTyped, mutableDefault: mutable, line: nameT.line, col: nameT.col });
            if (mutable && d0) facts.smells.mutableDefaults.push(mark(d0));
            if (anyTyped) facts.typing.anyMarks.push(mark(ann.find((t) => t.text === 'Any')!));
            stack.push({ ...baseFrame('def'), scopeKey: fact.id }); // temporary scope for param registration
            addIdent(nameT, 'parameter');
            stack.pop();
          }
          seg = [];
        };
        while (k < toks.length) {
          const t = toks[k]!;
          if (t.text === ')' && t.depth === pd - 1) break;
          if (t.text === ',' && t.depth === pd) flush();
          else seg.push(t);
          k++;
        }
        flush();
        const arrow = toks.findIndex((t, j) => j > k && t.text === '->');
        if (arrow > 0) {
          fact.returnAnnotated = true;
          fact.returnAny = toks.slice(arrow, colonIdx).some((t) => t.text === 'Any');
        }
      }
      if (pendingDecorators.some((d) => /cache|memo/i.test(d))) facts.paradigm.memoized++;
      pendingDecorators = [];
      facts.functions.push(fact);
      if (isAsync) facts.async.asyncFns++;
      newFrame = { ...baseFrame('def'), fn: { fact, parentKind }, scopeKey: fact.id };
    } else if (kw === 'class') {
      const nameTok = toks[kwIdx + 1];
      const name = nameTok?.text ?? '?';
      const bases: string[] = [];
      const open = toks.findIndex((t) => t.text === '(');
      if (open > 0 && open < colonIdx) {
        for (let k = open + 1; k < colonIdx; k++) {
          const t = toks[k]!;
          if (t.kind === 'ident' && toks[k + 1]?.text !== '=' && toks[k - 1]?.text !== '.') bases.push(t.text);
        }
      }
      const cls: ClassFact = {
        id: `class:${name}@${L.line}`,
        name,
        startLine: L.line,
        endLine: L.endLine,
        bases,
        methodCount: 0,
        doc: { present: false, chars: 0, text: '' },
      };
      if (nameTok) addIdent(nameTok, 'class');
      facts.classes.push(cls);
      facts.paradigm.inheritanceEdges += bases.filter((b) => b !== 'object').length;
      pendingDecorators = [];
      newFrame = { ...baseFrame('class'), cls, scopeKey: cls.id };
    } else {
      const isMainGuard =
        kw === 'if' && !insideDefOrClass() && toks.some((t) => t.text === '__name__') && toks.some((t) => t.text.includes('__main__'));
      newFrame = baseFrame(isMainGuard ? 'main' : 'control', kw === 'for' || kw === 'while');
      if (kw === 'while') {
        const cond = toks.slice(kwIdx + 1, colonIdx);
        if (cond.length === 1 && (cond[0]!.text === 'True' || cond[0]!.text === '1')) {
          const m = mark(kwTok);
          newFrame.whileTrue = { ...m, hasExit: false };
        }
      }
      if (kw === 'for') {
        for (let k = kwIdx + 1; k < colonIdx; k++) {
          const t = toks[k]!;
          if (t.text === 'in' && t.depth === first.depth) break;
          if (t.kind === 'ident') addIdent(t, 'loopVar');
        }
      }
      if (kw === 'with') {
        toks.forEach((t, k) => {
          if (t.text === 'as' && toks[k + 1]?.kind === 'ident') addIdent(toks[k + 1]!, 'variable');
        });
      }
      if (kw === 'except') {
        const types: string[] = [];
        let asName: Token | undefined;
        for (let k = kwIdx + 1; k < colonIdx; k++) {
          const t = toks[k]!;
          if (t.text === 'as') {
            asName = toks[k + 1];
            break;
          }
          if (t.kind === 'ident') types.push(t.text);
        }
        if (asName) addIdent(asName, 'catchVar');
        const h: HandlerFact = {
          line: kwTok.line,
          col: kwTok.col,
          types,
          bare: types.length === 0,
          broad: types.some((t) => t === 'Exception' || t === 'BaseException'),
          body: 'other',
        };
        facts.handlers.push(h);
        newFrame.handler = h;
      }
    }

    stack.push(newFrame);
    const inline = colonIdx < toks.length - 1;
    if (inline) {
      const rest = toks.slice(colonIdx + 1);
      processLine({ toks: rest, line: rest[0]!.line, endLine: L.endLine, indent: L.indent + 1, virtual: true });
      // inline body: close this frame immediately
      while (stack.length && stack[stack.length - 1] !== newFrame) popFrame();
      if (stack[stack.length - 1] === newFrame) popFrame();
      terminator = null;
    } else if (!L.virtual) {
      pendingHeader = L;
    }
  };

  for (const L of llines) processLine(L);
  const ph = pendingHeader as LLine | null;
  if (ph) facts.syntax.errors.push({ line: ph.line, kind: 'indent' });
  while (stack.length) popFrame();
  closeChains(-1);

  facts.maxNesting = maxNesting;
  facts.maxNestingLine = maxNestingLine;

  // ---- derived facts
  for (const fn of facts.functions) {
    facts.maxCyclomatic = Math.max(facts.maxCyclomatic, fn.cyclomatic);
    if (fn.isRecursive) facts.paradigm.recursiveFunctions++;
    if (fn.kind === 'method') facts.paradigm.methods++;
    // typing slots
    for (const p of fn.params) {
      facts.typing.slots++;
      if (p.annotated) facts.typing.annotated += p.anyTyped ? 0.5 : 1;
      if (p.anyTyped) facts.typing.anyCount++;
    }
    if (fn.name !== '__init__') {
      facts.typing.slots++;
      if (fn.returnAnnotated) facts.typing.annotated += fn.returnAny ? 0.5 : 1;
    }
  }
  facts.paradigm.classes = facts.classes.length;

  // docs: public module/class-level defs
  const topIds = new Set<string>();
  for (const fn of facts.functions) {
    const nested = facts.functions.some(
      (o) => o !== fn && o.kind !== 'method' && o.startLine < fn.startLine && o.endLine >= fn.endLine,
    );
    if (!nested) topIds.add(fn.id);
  }
  const defsForDocs: { name: string; doc: FunctionFact['doc'] }[] = [
    ...facts.functions.filter((f) => topIds.has(f.id)).map((f) => ({ name: f.name, doc: f.doc })),
    ...facts.classes.map((c) => ({ name: c.name, doc: c.doc })),
  ];
  for (const d of defsForDocs) {
    if (d.name.startsWith('_')) continue;
    facts.docs.publicDefs++;
    if (d.doc.present && d.doc.chars >= 8) {
      const seen = docTexts.get(d.doc.text) ?? 0;
      docTexts.set(d.doc.text, seen + 1);
      if (seen === 0) facts.docs.documented++;
    }
  }

  // unused imports already flagged by `used`; duplicates
  findDuplicates(facts, tokens, KEYWORDS);

  facts.syntax.ok = facts.syntax.errors.length === 0;
  return facts;
}
