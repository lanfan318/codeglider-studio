// JavaScript / TypeScript structural analyzer: brace stack over the token stream. Pure TypeScript.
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
import type { ClassFact, CodeFacts, FunctionFact, HandlerFact, IdentifierKind, Language, Token } from './types';

const KEYWORDS: ReadonlySet<string> = new Set([
  'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do',
  'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'implements', 'import', 'in',
  'instanceof', 'interface', 'let', 'new', 'null', 'of', 'return', 'static', 'super', 'switch', 'this', 'throw', 'true',
  'try', 'type', 'typeof', 'undefined', 'var', 'void', 'while', 'with', 'yield', 'from', 'as', 'readonly', 'public',
  'private', 'protected', 'declare', 'get', 'set', 'console',
]);
const CONTROL_HEADS: ReadonlySet<string> = new Set(['if', 'for', 'while', 'switch', 'catch', 'with']);
const BLOCK_WORDS: ReadonlySet<string> = new Set(['else', 'try', 'finally', 'do']);
const METHOD_MODIFIERS: ReadonlySet<string> = new Set([
  'static', 'async', 'get', 'set', 'public', 'private', 'protected', 'readonly', 'override', '*',
]);
const JS_BUILTINS: ReadonlySet<string> = new Set(['undefined', 'NaN', 'Object', 'Array', 'String', 'Number', 'Promise']);
const ALLOWED_NUMBERS: ReadonlySet<string> = new Set(['0', '1', '2', '10', '100', '0.5', '1.0', '0.0']);
const HOF: ReadonlySet<string> = new Set(['map', 'filter', 'reduce', 'flatMap', 'some', 'every']);
const CONTINUATION_OPS: ReadonlySet<string> = new Set([
  '.', '?.', ',', '+', '-', '*', '/', '%', '&&', '||', '??', '?', ':', '=', '=>', '==', '===', '!=', '!==', '<', '>',
  '<=', '>=', '|', '&', '(', '[', '{',
]);

const LEADING_CONTINUATION: ReadonlySet<string> = new Set(['.', '?.', '?', ':', '&&', '||', '??', '+', '-', '*', '/', '|', '&']);

interface JFrame {
  kind: 'function' | 'lambda' | 'class' | 'control' | 'other';
  openDepth: number;
  openIdx: number;
  endIdx?: number; // expression-bodied arrow
  fn?: FunctionFact;
  cls?: ClassFact;
  loop?: boolean;
  breakable?: boolean;
  whileTrue?: { line: number; col: number; endCol: number; text: string; hasExit: boolean };
  scopeKey: string;
}

export function analyzeJavaScript(src: string, language: Language, directiveLines: ReadonlySet<number>): CodeFacts {
  const facts = emptyFacts(language);
  const ts = language === 'typescript';
  const lines = src.split('\n');
  const { tokens, errors } = lex(src, language);
  for (const e of errors) facts.syntax.errors.push(e);
  const kinds = classifyLines(lines.length, tokens, directiveLines);
  computeLoc(facts, lines, kinds, directiveLines);
  lineHygiene(facts, lines, 100, directiveLines);
  indentation(facts, lines, kinds, null, false);

  // Significant tokens + JSDoc attachment
  const toks: Token[] = [];
  const docBefore = new Map<number, Token>();
  let lastDoc: Token | null = null;
  let firstSig = true;
  for (const t of tokens) {
    if (t.kind === 'comment') {
      if (/\b(TODO|FIXME|XXX|HACK)\b/.test(t.text)) facts.smells.todos.push(mark(t));
      if (/@ts-ignore/.test(t.text)) facts.typing.tsIgnore.push(mark(t));
      if (t.text.startsWith('/**')) {
        lastDoc = t;
        if (firstSig && toks.length === 0) facts.docs.moduleDoc = true;
      }
      continue;
    }
    if (t.kind !== 'newline') {
      if (lastDoc) docBefore.set(toks.length, lastDoc);
      lastDoc = null;
      firstSig = false;
    }
    toks.push(t);
  }
  const N = toks.length;

  // Bracket matching
  const match = new Int32Array(N).fill(-1);
  {
    const st: number[] = [];
    for (let i = 0; i < N; i++) {
      const x = toks[i]!.text;
      if (toks[i]!.kind !== 'op') continue;
      if (x === '(' || x === '[' || x === '{') st.push(i);
      else if (x === ')' || x === ']' || x === '}') {
        const o = st.pop();
        if (o !== undefined) {
          match[o] = i;
          match[i] = o;
        }
      }
    }
  }
  const prevSig = (i: number): number => {
    let k = i - 1;
    while (k >= 0 && toks[k]!.kind === 'newline') k--;
    return k;
  };
  const nextSig = (i: number): number => {
    let k = i + 1;
    while (k < N && toks[k]!.kind === 'newline') k++;
    return k;
  };
  const txt = (i: number): string => (i >= 0 && i < N ? toks[i]!.text : '');

  const statementStart = (i: number): boolean => {
    const p = prevSig(i);
    if (p < 0) return true;
    const pt = toks[p]!;
    if (pt.text === ';' || pt.text === '{' || pt.text === '}') return true;
    if (p === i - 1) return false; // same line, no separator
    if (pt.kind === 'op' && CONTINUATION_OPS.has(pt.text)) return false;
    if (pt.text === ')' || pt.text === 'else' || pt.text === 'return' || pt.text === 'do') return false;
    return true;
  };

  // Pre-scan async names
  const asyncNames = new Set<string>();
  for (let i = 0; i < N; i++) {
    if (txt(i) !== 'async') continue;
    const a = nextSig(i);
    if (txt(a) === 'function' && toks[nextSig(a)]?.kind === 'ident') asyncNames.add(txt(nextSig(a)));
    else if (toks[a]?.kind === 'ident' && txt(nextSig(a)) === '(') asyncNames.add(txt(a));
    const p = prevSig(i);
    if (txt(p) === '=' && toks[prevSig(p)]?.kind === 'ident') asyncNames.add(txt(prevSig(p)));
  }

  // Usage index for imports
  const usage = new Map<string, number>();
  for (let i = 0; i < N; i++) {
    const t = toks[i]!;
    if (t.kind === 'ident') usage.set(t.text, (usage.get(t.text) ?? 0) + 1);
    else if (t.kind === 'string' && t.text.startsWith('`')) {
      for (const m of t.text.matchAll(/[A-Za-z_$][\w$]*/g)) usage.set(m[0], (usage.get(m[0]) ?? 0) + 1);
    }
  }

  const stack: JFrame[] = [];
  const idSeen = new Set<string>();
  const moduleLets = new Set<string>();
  const chains = new Map<number, { line: number; arms: number }>();
  let maxNesting = 0;
  let maxNestingLine = 1;
  const lineBool = new Map<number, number>();
  const lineTernary = new Map<number, number>();
  const spacingLines = new Set<number>();
  const exemptMagicLines = new Set<number>();
  const importNameIdx: { name: string; idx: number }[] = [];

  const innerFn = (): FunctionFact | undefined => {
    for (let k = stack.length - 1; k >= 0; k--) if (stack[k]!.kind === 'function') return stack[k]!.fn;
    return undefined;
  };
  const scopeOf = (): { scope: 'module' | 'function' | 'class'; key: string } => {
    for (let k = stack.length - 1; k >= 0; k--) {
      const f = stack[k]!;
      if (f.kind === 'function' || f.kind === 'lambda') return { scope: 'function', key: f.scopeKey };
      if (f.kind === 'class') return { scope: 'class', key: f.scopeKey };
    }
    return { scope: 'module', key: 'module' };
  };
  const inFunction = (): boolean => stack.some((f) => f.kind === 'function' || f.kind === 'lambda');
  const inCodeScope = (): boolean => stack.some((f) => f.kind === 'function' || f.kind === 'lambda' || f.kind === 'class');

  const addIdent = (t: Token, kind: IdentifierKind, scopeOverride?: { scope: 'module' | 'function' | 'class'; key: string }): void => {
    const { scope, key } = scopeOverride ?? scopeOf();
    const k = `${key}|${t.text}`;
    if (idSeen.has(k)) return;
    idSeen.add(k);
    facts.identifiers.push({ name: t.text, kind, line: t.line, col: t.col, scope });
    if (kind !== 'class' && JS_BUILTINS.has(t.text)) facts.smells.shadowedBuiltins.push(mark(t));
    if (/memo|cache/i.test(t.text) && kind !== 'class') facts.paradigm.memoized++;
  };

  const closeChains = (depthAbove: number): void => {
    for (const [d, ch] of [...chains]) {
      if (d > depthAbove) {
        if (ch.arms >= 5) facts.branchChains.push(ch);
        chains.delete(d);
      }
    }
  };

  const updateNesting = (line: number): void => {
    let controls = 0;
    let fns = 0;
    for (const f of stack) {
      if (f.kind === 'control') controls++;
      else if (f.kind === 'function' || (f.kind === 'lambda' && f.endIdx === undefined)) fns++;
    }
    const level = controls + Math.max(0, fns - 1);
    if (level > maxNesting) {
      maxNesting = level;
      maxNestingLine = line;
    }
    let rel = 0;
    for (let k = stack.length - 1; k >= 0; k--) {
      const f = stack[k]!;
      if (f.kind === 'function' && f.fn) f.fn.maxNesting = Math.max(f.fn.maxNesting, rel);
      if (f.kind === 'control' || ((f.kind === 'function' || f.kind === 'lambda') && f.endIdx === undefined)) rel++;
    }
  };

  const finalizeFn = (f: JFrame, endLine: number): void => {
    if (!f.fn) return;
    f.fn.endLine = Math.max(f.fn.startLine, endLine);
    let body = 0;
    for (let l = f.fn.startLine + 1; l <= f.fn.endLine; l++) if (kinds[l] === 'code') body++;
    if (f.fn.startLine === f.fn.endLine) body = 1;
    f.fn.bodyLoc = body;
  };

  const popFrame = (endLine: number): void => {
    const f = stack.pop()!;
    if (f.kind === 'function') finalizeFn(f, endLine);
    if (f.kind === 'class' && f.cls) f.cls.endLine = endLine;
    if (f.whileTrue && !f.whileTrue.hasExit) {
      const w = f.whileTrue;
      facts.whileTrueNoExit.push({ line: w.line, col: w.col, endCol: w.endCol, text: w.text });
    }
    closeChains(f.openDepth);
  };

  /** Parses a parameter list between `(` at p and `)` at q. */
  const parseParams = (fact: FunctionFact, p: number, q: number, jsdoc: Token | undefined): void => {
    const pd = toks[p]!.depth + 1;
    const jsdocTypes = jsdoc ? (jsdoc.text.match(/@param\s*\{/g) ?? []).length : 0;
    let seg: number[] = [];
    let paramIndex = 0;
    const flush = (): void => {
      let k = 0;
      while (k < seg.length && (txt(seg[k]!) === '...' || METHOD_MODIFIERS.has(txt(seg[k]!)))) k++;
      const startIdx = seg[k];
      if (startIdx === undefined) {
        seg = [];
        return;
      }
      const st = toks[startIdx]!;
      let nameTok: Token | null = null;
      let after = k + 1;
      if (st.kind === 'ident') nameTok = st;
      else if ((st.text === '{' || st.text === '[') && match[startIdx]! > 0) {
        const close = match[startIdx]!;
        while (after < seg.length && seg[after]! <= close) after++;
      }
      let annotated = false;
      let anyTyped = false;
      for (let m = after; m < seg.length; m++) {
        const t = toks[seg[m]!]!;
        if (t.depth !== pd) continue;
        if (t.text === ':') {
          annotated = true;
          for (let a = m + 1; a < seg.length && txt(seg[a]!) !== '='; a++) if (txt(seg[a]!) === 'any') anyTyped = true;
          break;
        }
        if (t.text === '=') break;
      }
      const jsdocTyped = !annotated && paramIndex < jsdocTypes;
      fact.params.push({
        name: nameTok?.text ?? '(destructured)',
        annotated: annotated || jsdocTyped,
        anyTyped,
        mutableDefault: false,
        line: st.line,
        col: st.col,
      });
      if (jsdocTyped) (fact.params[fact.params.length - 1] as { jsdoc?: boolean }).jsdoc = true;
      if (nameTok) addIdent(nameTok, 'parameter', { scope: 'function', key: fact.id });
      paramIndex++;
      seg = [];
    };
    for (let i = p + 1; i < q; i++) {
      const t = toks[i]!;
      if (t.kind === 'newline') continue;
      if (t.text === ',' && t.depth === pd) flush();
      else seg.push(i);
    }
    flush();
  };

  const makeFn = (
    name: string,
    nameTok: Token | null,
    kind: FunctionFact['kind'],
    headerStart: number,
    p: number,
    q: number,
    bodyStart: number,
    isAsync: boolean,
  ): FunctionFact => {
    const start = toks[headerStart]!;
    const fact: FunctionFact = {
      id: `fn:${name}@${start.line}`,
      name,
      kind,
      isAsync,
      startLine: start.line,
      endLine: start.line,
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
    const jsdoc = docBefore.get(headerStart);
    if (jsdoc) {
      const text = jsdoc.text
        .replace(/^\/\*\*|\*\/$/g, '')
        .split('\n')
        .map((l) => l.replace(/^\s*\*\s?/, '').trim())
        .filter((l) => l && !l.startsWith('@'))
        .join(' ')
        .trim();
      fact.doc = { present: true, chars: text.length, text };
    }
    if (p >= 0 && q > p) parseParams(fact, p, q, jsdoc);
    // Return annotation between `)` and body start
    if (q > 0) {
      for (let k = q + 1; k < bodyStart; k++) {
        if (txt(k) === ':') {
          fact.returnAnnotated = true;
          for (let a = k + 1; a < bodyStart; a++) if (txt(a) === 'any') fact.returnAny = true;
          break;
        }
      }
    }
    if (!fact.returnAnnotated && jsdoc && /@returns?\s*\{/.test(jsdoc.text)) fact.returnAnnotated = true;
    if (nameTok && name !== 'constructor') addIdent(nameTok, 'function');
    if (isAsync) facts.async.asyncFns++;
    facts.functions.push(fact);
    return fact;
  };

  /** For `=>` at index a: locate params, async-ness and the assigned name. */
  const arrowHead = (a: number): { p: number; q: number; start: number; name: Token | null; isAsync: boolean } => {
    let b = prevSig(a);
    let p = -1;
    let q = -1;
    // Return type annotation: `(...): T =>`
    if (txt(b) !== ')') {
      let k = b;
      let guard = 0;
      while (k >= 0 && guard < 40 && txt(k) !== ':' && txt(k) !== '(' && txt(k) !== '=' && txt(k) !== ',') {
        k = prevSig(k);
        guard++;
      }
      if (txt(k) === ':' && txt(prevSig(k)) === ')') b = prevSig(k);
    }
    let headStart: number;
    if (txt(b) === ')') {
      q = b;
      p = match[b]!;
      headStart = p;
    } else {
      headStart = b; // single identifier parameter
    }
    let s = prevSig(headStart);
    let isAsync = false;
    if (txt(s) === 'async') {
      isAsync = true;
      headStart = s;
      s = prevSig(s);
    }
    let name: Token | null = null;
    let start = headStart;
    if (txt(s) === '=' || txt(s) === ':') {
      const n = prevSig(s);
      // skip TS type annotation on the variable: `const f: Handler = () =>`
      let nameIdx = n;
      if (txt(s) === '=') {
        let k = n;
        let guard = 0;
        while (k >= 0 && guard < 20 && !['const', 'let', 'var'].includes(txt(prevSig(k))) && txt(k) !== ':' ) {
          k = prevSig(k);
          guard++;
        }
        if (txt(k) === ':' && toks[prevSig(k)]?.kind === 'ident') nameIdx = prevSig(k);
      }
      if (toks[nameIdx]?.kind === 'ident') {
        name = toks[nameIdx]!;
        start = nameIdx;
        const decl = prevSig(nameIdx);
        if (['const', 'let', 'var'].includes(txt(decl))) {
          start = decl;
          if (txt(prevSig(decl)) === 'export') start = prevSig(decl);
        }
      }
    }
    return { p, q, start, name, isAsync };
  };

  /** End index of an expression-bodied arrow starting after `=>` at a. */
  const exprEnd = (a: number): number => {
    const d = toks[a]!.depth;
    let k = a + 1;
    let last = a;
    while (k < N) {
      const t = toks[k]!;
      if (t.depth < d && (t.text === ')' || t.text === ']' || t.text === '}')) return last;
      if (t.depth === d && (t.text === ';' || t.text === ',')) return last;
      if (t.kind === 'newline' && t.depth === d) {
        const nk = nextSig(k);
        const lt = toks[last];
        const nt = toks[nk];
        const cont =
          (lt && lt.kind === 'op' && CONTINUATION_OPS.has(lt.text)) ||
          (nt && nt.kind === 'op' && ['.', '?.', '?', ':', '&&', '||', '??', '+', '-', '*', '/'].includes(nt.text));
        if (!cont) return last;
      }
      if (t.kind !== 'newline') last = k;
      k++;
    }
    return last;
  };

  const pushFrame = (f: JFrame, line: number): void => {
    stack.push(f);
    if (f.kind === 'control' || f.kind === 'function' || (f.kind === 'lambda' && f.endIdx === undefined)) updateNesting(line);
  };

  const classifyBrace = (i: number): JFrame => {
    const t = toks[i]!;
    const base: JFrame = { kind: 'other', openDepth: t.depth, openIdx: i, scopeKey: '' };
    const p = prevSig(i);
    const pt = txt(p);
    if (pt === '=>') {
      const h = arrowHead(p);
      const parentClass = stack[stack.length - 1]?.kind === 'class' ? stack[stack.length - 1]!.cls : undefined;
      if (h.name) {
        const fact = makeFn(h.name.text, h.name, parentClass ? 'method' : 'arrow', h.start, h.p, h.q, p, h.isAsync);
        if (parentClass) {
          fact.className = parentClass.name;
          parentClass.methodCount++;
        }
        return { ...base, kind: 'function', fn: fact, scopeKey: fact.id };
      }
      facts.paradigm.lambdas++;
      return { ...base, kind: 'lambda', scopeKey: `lambda@${i}` };
    }
    if (BLOCK_WORDS.has(pt)) {
      const f: JFrame = { ...base, kind: 'control', loop: pt === 'do' };
      return f;
    }
    // `) {` or `): Type {`
    let q = -1;
    if (pt === ')') q = p;
    else {
      let k = p;
      let guard = 0;
      while (k >= 0 && guard < 40 && txt(k) !== ':' && txt(k) !== ';' && txt(k) !== '{' && txt(k) !== '}' && txt(k) !== '=') {
        k = prevSig(k);
        guard++;
      }
      if (txt(k) === ':' && txt(prevSig(k)) === ')') q = prevSig(k);
    }
    if (q >= 0 && match[q]! >= 0) {
      const po = match[q]!;
      const b = prevSig(po);
      const bt = txt(b);
      if (CONTROL_HEADS.has(bt)) {
        const f: JFrame = { ...base, kind: 'control', loop: bt === 'for' || bt === 'while', breakable: bt === 'switch' };
        const inner: string[] = [];
        for (let k = po + 1; k < q; k++) if (toks[k]!.kind !== 'newline') inner.push(txt(k));
        if ((bt === 'while' && inner.length === 1 && (inner[0] === 'true' || inner[0] === '1')) || (bt === 'for' && inner.join('') === ';;')) {
          const m = mark(toks[b]!);
          f.whileTrue = { ...m, hasExit: false };
        }
        if (bt === 'catch') {
          const v = toks[nextSig(po)];
          if (v && v.kind === 'ident') addIdent(v, 'catchVar');
          const firstBody = nextSig(i);
          const ft = txt(firstBody);
          let body: HandlerFact['body'] = 'other';
          if (ft === '}') body = 'empty';
          else if (ft === 'throw') body = 'raise';
          else if (ft === 'return') body = 'return';
          else if (ft === 'continue') body = 'continue';
          else if (/^(console|logger|log|reportError)$/.test(ft)) body = 'log';
          facts.handlers.push({
            line: toks[b]!.line,
            col: toks[b]!.col,
            types: [],
            bare: false,
            broad: false,
            body,
          });
        }
        return f;
      }
      if (bt === 'function' || (toks[b]?.kind === 'ident' && txt(prevSig(b)) === 'function')) {
        const named = bt !== 'function';
        let fnIdx = named ? prevSig(b) : b;
        let isAsync = false;
        if (txt(prevSig(fnIdx)) === 'async') {
          isAsync = true;
          fnIdx = prevSig(fnIdx);
        }
        let start = fnIdx;
        while (['export', 'default'].includes(txt(prevSig(start)))) start = prevSig(start);
        let nameTok: Token | null = named ? toks[b]! : null;
        // `const x = function () {}`
        if (!named && txt(prevSig(fnIdx)) === '=' && toks[prevSig(prevSig(fnIdx))]?.kind === 'ident') {
          nameTok = toks[prevSig(prevSig(fnIdx))]!;
          const decl = prevSig(prevSig(prevSig(fnIdx)));
          start = ['const', 'let', 'var'].includes(txt(decl)) ? decl : prevSig(prevSig(fnIdx));
        }
        if (!nameTok) {
          facts.paradigm.lambdas++;
          return { ...base, kind: 'lambda', scopeKey: `lambda@${i}` };
        }
        const fact = makeFn(nameTok.text, nameTok, 'function', start, po, q, i, isAsync);
        return { ...base, kind: 'function', fn: fact, scopeKey: fact.id };
      }
      if (toks[b]?.kind === 'ident' && (!KEYWORDS.has(bt) || bt === 'constructor')) {
        const top = stack[stack.length - 1];
        const parentClass = top?.kind === 'class' ? top.cls : undefined;
        const inObject = top?.kind === 'other';
        if (parentClass || inObject) {
          let start = b;
          let isAsync = false;
          while (METHOD_MODIFIERS.has(txt(prevSig(start)))) {
            start = prevSig(start);
            if (txt(start) === 'async') isAsync = true;
          }
          const fact = makeFn(bt, toks[b]!, 'method', start, po, q, i, isAsync);
          if (parentClass) {
            fact.className = parentClass.name;
            parentClass.methodCount++;
          }
          return { ...base, kind: 'function', fn: fact, scopeKey: fact.id };
        }
      }
    }
    // class body
    {
      let k = p;
      let guard = 0;
      while (k >= 0 && guard < 30 && !['{', '}', ';'].includes(txt(k))) {
        if (txt(k) === 'class' && txt(prevSig(k)) !== '.') {
          const nameTok = toks[nextSig(k)]?.kind === 'ident' && txt(nextSig(k)) !== 'extends' ? toks[nextSig(k)]! : null;
          const name = nameTok?.text ?? '(anonymous)';
          const bases: string[] = [];
          for (let m = k; m < i; m++) if (txt(m) === 'extends' && toks[nextSig(m)]?.kind === 'ident') bases.push(txt(nextSig(m)));
          const cls: ClassFact = {
            id: `class:${name}@${toks[k]!.line}`,
            name,
            startLine: toks[k]!.line,
            endLine: toks[k]!.line,
            bases,
            methodCount: 0,
            doc: { present: false, chars: 0, text: '' },
          };
          let start = k;
          while (['export', 'default', 'abstract', 'declare'].includes(txt(prevSig(start)))) start = prevSig(start);
          const jsdoc = docBefore.get(start);
          if (jsdoc) {
            const text = jsdoc.text.replace(/^\/\*\*|\*\/$/g, '').replace(/^\s*\*\s?/gm, '').replace(/@\w+.*$/gm, '').trim();
            cls.doc = { present: true, chars: text.length, text };
          }
          if (nameTok) addIdent(nameTok, 'class');
          facts.classes.push(cls);
          facts.paradigm.inheritanceEdges += bases.length;
          return { ...base, kind: 'class', cls, scopeKey: cls.id };
        }
        if (['interface', 'enum'].includes(txt(k)) && toks[nextSig(k)]?.kind === 'ident') {
          addIdent(toks[nextSig(k)]!, 'class');
          return base;
        }
        k = prevSig(k);
        guard++;
      }
    }
    return base;
  };

  let lastLine = 1;
  for (let i = 0; i < N; i++) {
    const t = toks[i]!;
    // close expression-bodied arrows
    while (stack.length && stack[stack.length - 1]!.endIdx !== undefined && stack[stack.length - 1]!.endIdx! < i) {
      popFrame(toks[stack[stack.length - 1]!.endIdx!]!.line);
    }
    if (t.kind === 'newline') continue;
    lastLine = t.line;
    const prev = toks[prevSig(i)];
    const next = toks[nextSig(i)];
    const fn = innerFn();
    const isStart = statementStart(i);

    if (t.kind === 'op') {
      if (t.text === '{') {
        pushFrame(classifyBrace(i), t.line);
        continue;
      }
      if (t.text === '}') {
        while (stack.length) {
          const top = stack[stack.length - 1]!;
          if (top.endIdx !== undefined) {
            popFrame(t.line);
            continue;
          }
          const isMine = top.openIdx === match[i];
          popFrame(t.line);
          if (isMine || match[i] < 0) break;
        }
        continue;
      }
      if (t.text === '&&' || t.text === '||' || t.text === '??') {
        if (fn) fn.cyclomatic++;
        lineBool.set(t.line, (lineBool.get(t.line) ?? 0) + 1);
      } else if (t.text === '?') {
        const nt = txt(nextSig(i));
        if (nt !== ':' && nt !== ')' && nt !== ',' && nt !== '=') {
          if (fn) fn.cyclomatic++;
          lineTernary.set(t.line, (lineTernary.get(t.line) ?? 0) + 1);
        }
      } else if (t.text === '==' || t.text === '!=') {
        if (txt(nextSig(i)) !== 'null' && prev?.text !== 'null') facts.smells.looseEq.push(mark(t));
      } else if (t.text === '**' || t.text === '%') {
        facts.paradigm.mathOps++;
      } else if (t.text === '=>') {
        const nt = txt(nextSig(i));
        const typePosition = (() => {
          const h = arrowHead(i);
          const before = txt(prevSig(h.p >= 0 ? h.p : prevSig(i)));
          return before === ':' && !h.name;
        })();
        if (nt !== '{' && !typePosition) {
          const h = arrowHead(i);
          const end = exprEnd(i);
          if (h.name) {
            const parentClass = stack[stack.length - 1]?.kind === 'class' ? stack[stack.length - 1]!.cls : undefined;
            const fact = makeFn(h.name.text, h.name, parentClass ? 'method' : 'arrow', h.start, h.p, h.q, i, h.isAsync);
            fact.endLine = toks[end]!.line;
            stack.push({ kind: 'function', openDepth: t.depth, openIdx: i, endIdx: end, fn: fact, scopeKey: fact.id });
          } else {
            facts.paradigm.lambdas++;
            stack.push({ kind: 'lambda', openDepth: t.depth, openIdx: i, endIdx: end, scopeKey: `lambda@${i}` });
          }
        }
      }
      // spacing
      if (!spacingLines.has(t.line) && prev && next && prev.line === t.line && next.line === t.line) {
        const binaryPrev = prev.kind === 'ident' || prev.kind === 'number' || prev.kind === 'string' || prev.text === ')' || prev.text === ']';
        const spaced = ['=', '==', '===', '!=', '!==', '<=', '>=', '+=', '-=', '*=', '/=', '=>', '&&', '||'].includes(t.text);
        const arith = (t.text === '+' || t.text === '-' || t.text === '*' || t.text === '/') && binaryPrev;
        let bad = false;
        if (spaced || arith) bad = prev.col + prev.text.length === t.col || next.col === t.col + t.text.length;
        else if (t.text === ',' && next.col === t.col + 1 && next.text !== ')' && next.text !== ']') bad = true;
        if (bad) {
          spacingLines.add(t.line);
          facts.smells.opSpacing.push(mark(t));
        }
      }
      continue;
    }

    if (t.kind === 'number') {
      const v = t.text.replace(/_/g, '').toLowerCase().replace(/n$/, '');
      if (!ALLOWED_NUMBERS.has(v) && prev?.text !== '[' && !exemptMagicLines.has(t.line)) facts.smells.magicNumbers.push(mark(t));
      continue;
    }
    if (t.kind !== 'ident') continue;

    const w = t.text;
    const afterDot = prev?.text === '.' || prev?.text === '?.';

    // Statement-level bookkeeping
    if (isStart && !afterDot) {
      // top-level executable statements
      if (!inCodeScope()) {
        let k = i;
        if (w === 'export') k = nextSig(i);
        const head = txt(k);
        let exec = true;
        if (['import', 'function', 'class', 'interface', 'type', 'enum', 'declare', 'abstract', 'default'].includes(head)) exec = false;
        if (head === 'async' && txt(nextSig(k)) === 'function') exec = false;
        if (head === 'const') {
          const eq = (() => {
            for (let m = k; m < N && m < k + 12; m++) if (txt(m) === '=') return m;
            return -1;
          })();
          const init = nextSig(eq);
          const initT = toks[init];
          exec = !!initT && initT.kind === 'ident' && txt(nextSig(init)) === '(' && initT.text !== 'require';
          if (initT?.text === 'await') exec = true;
        }
        if (w === 'export' && head === '{') exec = false;
        if (exec) facts.topLevelExecLines.push(t.line);
      }
      // dead code
      if (w === 'return' || w === 'throw' || w === 'break' || w === 'continue') {
        const d = t.depth;
        let k = i + 1;
        let end = -1;
        while (k < N) {
          const x = toks[k]!;
          if (x.depth < d) break;
          if (x.depth === d && x.text === ';') {
            end = k;
            break;
          }
          if (x.kind === 'newline' && x.depth === d) {
            const lt = toks[prevSig(k)]!;
            const nt = toks[nextSig(k)];
            const nextContinues = !!nt && nt.kind === 'op' && LEADING_CONTINUATION.has(nt.text);
            if (prevSig(k) === i || (!(lt.kind === 'op' && CONTINUATION_OPS.has(lt.text)) && !nextContinues)) {
              end = k;
              break;
            }
          }
          k++;
        }
        if (end > 0) {
          const nk = nextSig(end);
          const nt = toks[nk];
          if (nt && nt.depth === d && nt.text !== '}' && nt.text !== 'case' && nt.text !== 'default') facts.smells.deadCode.push(mark(nt));
        }
      }
      // floating async calls
      if (fn?.isAsync) {
        let callee = i;
        if (w === 'this' && txt(i + 1) === '.') callee = i + 2;
        if (asyncNames.has(txt(callee)) && txt(callee + 1) === '(') facts.async.floatingCalls.push(mark(toks[callee]!));
      }
      // global writes from inside functions
      if (inFunction() && moduleLets.has(w)) {
        const nt = txt(nextSig(i));
        if (['=', '+=', '-=', '*=', '/=', '++', '--'].includes(nt)) {
          facts.paradigm.globalWrites++;
          facts.smells.globalWrites.push(mark(t));
        }
      }
    }

    // exits for infinite loops
    if (w === 'break') {
      for (let k = stack.length - 1; k >= 0; k--) {
        const f = stack[k]!;
        if (f.loop || f.breakable) {
          if (f.whileTrue) f.whileTrue.hasExit = true;
          break;
        }
      }
    } else if (w === 'return' || w === 'throw') {
      for (const f of stack) if (f.whileTrue) f.whileTrue.hasExit = true;
    }

    if (!afterDot) {
      if (w === 'if' || w === 'for' || w === 'while' || w === 'case' || w === 'catch') {
        if (fn) fn.cyclomatic++;
      }
      if (w === 'if') {
        if (prev?.text === 'else') {
          const ch = chains.get(t.depth);
          if (ch) ch.arms++;
        } else {
          const old = chains.get(t.depth);
          if (old && old.arms >= 5) facts.branchChains.push(old);
          chains.set(t.depth, { line: t.line, arms: 1 });
        }
      } else if (w === 'else' && txt(nextSig(i)) !== 'if') {
        const ch = chains.get(t.depth);
        if (ch) {
          ch.arms++;
          if (ch.arms >= 5) facts.branchChains.push(ch);
          chains.delete(t.depth);
        }
      }
      if (w === 'await') {
        facts.async.awaits++;
        if (fn) fn.awaitCount++;
      } else if (w === 'this' && next?.text === '.') facts.paradigm.selfAccesses++;
      else if (w === 'Math' && next?.text === '.') facts.paradigm.mathOps++;
      else if (w === 'eval' && next?.text === '(') facts.smells.evalCalls.push(mark(t));
      else if (w === 'new' && next?.text === 'Function') facts.smells.evalCalls.push(mark(t));
      else if (w === 'console' && next?.text === '.' && txt(nextSig(nextSig(i))) === 'log') {
        if (!(fn && fn.name === 'main')) {
          facts.smells.printCalls.push(mark(t));
          if (fn) fn.printCalls++;
        }
      } else if (w === 'expect' && next?.text === '(') {
        facts.tests.asserts++;
        exemptMagicLines.add(t.line);
        const a = nextSig(nextSig(i));
        const lit = (x: Token | undefined): boolean => !!x && (x.kind === 'number' || x.kind === 'string' || x.text === 'true');
        if (lit(toks[a]) && txt(nextSig(a)) === ')') {
          const dot = nextSig(nextSig(a));
          const call = nextSig(nextSig(dot));
          if (txt(dot) === '.' && txt(call) === '(' && lit(toks[nextSig(call)])) facts.tests.trivialAsserts++;
        }
      } else if (w === 'assert' && (next?.text === '(' || next?.text === '.')) {
        facts.tests.asserts++;
        exemptMagicLines.add(t.line);
      } else if (w === 'any' && ts && (prev?.text === ':' || prev?.text === 'as' || prev?.text === '<' || prev?.text === '|')) {
        facts.typing.anyCount++;
        facts.typing.anyMarks.push(mark(t));
      }
      if (fn && w === fn.name && next?.text === '(' && prev?.text !== 'function') fn.isRecursive = true;
    } else {
      if (w === 'then' && next?.text === '(') facts.async.thenChains++;
      if (HOF.has(w) && next?.text === '(') facts.paradigm.hofCalls++;
      if (fn && w === fn.name && next?.text === '(' && toks[prevSig(prevSig(i))]?.text === 'this') fn.isRecursive = true;
    }

    // declarations
    if ((w === 'const' || w === 'let' || w === 'var') && !afterDot) {
      if (w === 'var') facts.smells.varDecls.push(mark(t));
      const forLoop = txt(prevSig(i)) === '(' && txt(prevSig(prevSig(i))) === 'for';
      const n = nextSig(i);
      const nt = toks[n];
      if (nt?.kind === 'ident') {
        const eq = nextSig(n);
        let isFn = false;
        if (txt(eq) === '=' || txt(eq) === ':') {
          // look ahead for an arrow / function initializer (handled as a function definition elsewhere)
          let k = nextSig(eq);
          if (txt(k) === 'async') k = nextSig(k);
          if (txt(k) === 'function') isFn = true;
          else if (txt(k) === '(' && match[k]! > 0) {
            let after = nextSig(match[k]!);
            if (txt(after) === ':') {
              let guard = 0;
              while (after < N && txt(after) !== '=>' && guard < 20) {
                after = nextSig(after);
                guard++;
              }
            }
            isFn = txt(after) === '=>';
          } else if (toks[k]?.kind === 'ident' && txt(nextSig(k)) === '=>') isFn = true;
        }
        if (!isFn) {
          const upper = /^[A-Z][A-Z0-9_]+$/.test(nt.text);
          const kind: IdentifierKind = forLoop ? 'loopVar' : w === 'const' && upper && !inFunction() ? 'constant' : 'variable';
          addIdent(nt, kind);
          if (upper && w === 'const') exemptMagicLines.add(nt.line);
          if (!inCodeScope() && w !== 'const') moduleLets.add(nt.text);
        }
        // additional declarators: `let a = 1, b = 2`
        let k = nextSig(n);
        const d = t.depth;
        while (k < N) {
          const x = toks[k]!;
          if (x.depth < d || (x.depth === d && (x.text === ';' || x.text === 'of' || x.text === 'in'))) break;
          if (x.kind === 'newline' && x.depth === d && !CONTINUATION_OPS.has(txt(prevSig(k)))) break;
          if (x.depth === d && x.text === ',' && toks[nextSig(k)]?.kind === 'ident') {
            const extra = toks[nextSig(k)]!;
            addIdent(extra, forLoop ? 'loopVar' : 'variable');
            if (!inCodeScope() && w !== 'const') moduleLets.add(extra.text);
          }
          k++;
        }
      } else if (nt && (nt.text === '{' || nt.text === '[') && match[n]! > 0) {
        const close = match[n]!;
        const dd = nt.depth + 1;
        for (let k = n + 1; k < close; k++) {
          const x = toks[k]!;
          if (x.kind === 'ident' && x.depth === dd && [',', '}', ']', '='].includes(txt(nextSig(k)))) addIdent(x, forLoop ? 'loopVar' : 'variable');
        }
      }
    }

    // TS type aliases
    if (w === 'type' && ts && isStart && toks[nextSig(i)]?.kind === 'ident' && txt(nextSig(nextSig(i))) !== '(') {
      const nameIdx = nextSig(i);
      let k = nextSig(nameIdx);
      if (txt(k) === '<' || txt(k) === '=') addIdent(toks[nameIdx]!, 'class');
    }

    // imports
    if (w === 'import' && isStart && !afterDot) {
      let k = nextSig(i);
      if (txt(k) === 'type') k = nextSig(k);
      let module = '';
      const names: Token[] = [];
      let wildcard = false;
      while (k < N && txt(k) !== 'from' && toks[k]!.kind !== 'string') {
        const x = toks[k]!;
        if (x.text === '*') {
          // `* as ns`
          if (txt(nextSig(k)) === 'as') {
            names.push(toks[nextSig(nextSig(k))]!);
            k = nextSig(nextSig(k));
          } else wildcard = true;
        } else if (x.kind === 'ident' && x.text !== 'type') {
          if (txt(nextSig(k)) === 'as') {
            names.push(toks[nextSig(nextSig(k))]!);
            k = nextSig(nextSig(k));
          } else names.push(x);
        }
        k = nextSig(k);
      }
      if (txt(k) === 'from') k = nextSig(k);
      if (toks[k]?.kind === 'string') module = txt(k).slice(1, -1);
      for (const nt of names) {
        importNameIdx.push({ name: nt.text, idx: i });
        facts.imports.push({ name: nt.text, module, line: nt.line, col: nt.col, wildcard: false, used: (usage.get(nt.text) ?? 0) > 1 });
      }
      if (wildcard) facts.imports.push({ name: '*', module, line: t.line, col: t.col, wildcard: true, used: true });
    }
    if (w === 'require' && next?.text === '(' && txt(prevSig(i)) === '=') {
      const nameIdx = prevSig(prevSig(i));
      const nt = toks[nameIdx];
      if (nt?.kind === 'ident') {
        facts.imports.push({ name: nt.text, module: txt(nextSig(nextSig(i))).slice(1, -1), line: nt.line, col: nt.col, wildcard: false, used: (usage.get(nt.text) ?? 0) > 1 });
      }
    }
  }
  while (stack.length) popFrame(lastLine);
  closeChains(-1);

  for (const [line, c] of lineBool) if (c >= 4) facts.smells.complexExpr.push({ line, col: 1, endCol: 2, text: '' });
  for (const [line, c] of lineTernary) {
    if (c >= 2 && !(lineBool.get(line)! >= 4)) facts.smells.complexExpr.push({ line, col: 1, endCol: 2, text: '' });
  }
  facts.smells.complexExpr.sort((a, b) => a.line - b.line);
  facts.smells.magicNumbers = facts.smells.magicNumbers.filter((m) => !exemptMagicLines.has(m.line));

  facts.maxNesting = maxNesting;
  facts.maxNestingLine = maxNestingLine;

  // derived facts
  const nestedIn = (fn: FunctionFact): boolean =>
    facts.functions.some((o) => o !== fn && o.kind !== 'method' && o.startLine <= fn.startLine && o.endLine >= fn.endLine && o.startLine !== fn.startLine);
  const docTexts = new Map<string, number>();
  for (const fn of facts.functions) {
    facts.maxCyclomatic = Math.max(facts.maxCyclomatic, fn.cyclomatic);
    if (fn.isRecursive) facts.paradigm.recursiveFunctions++;
    if (fn.kind === 'method') facts.paradigm.methods++;
    for (const p of fn.params) {
      facts.typing.slots++;
      const jsdoc = (p as { jsdoc?: boolean }).jsdoc === true;
      if (p.annotated) facts.typing.annotated += p.anyTyped ? 0.5 : jsdoc ? 0.7 : 1;
    }
    if (fn.name !== 'constructor') {
      facts.typing.slots++;
      if (fn.returnAnnotated) facts.typing.annotated += fn.returnAny ? 0.5 : 1;
    }
    if (!nestedIn(fn) && fn.name !== 'constructor' && !fn.name.startsWith('_') && !fn.name.startsWith('#')) {
      facts.docs.publicDefs++;
      if (fn.doc.present && fn.doc.chars >= 8) {
        const seen = docTexts.get(fn.doc.text) ?? 0;
        docTexts.set(fn.doc.text, seen + 1);
        if (seen === 0) facts.docs.documented++;
      }
    }
  }
  for (const c of facts.classes) {
    if (c.name.startsWith('_')) continue;
    facts.docs.publicDefs++;
    if (c.doc.present && c.doc.chars >= 8) facts.docs.documented++;
  }
  facts.paradigm.classes = facts.classes.length;
  if (!ts) facts.typing.anyCount = 0;

  findDuplicates(facts, tokens, KEYWORDS);
  facts.syntax.ok = facts.syntax.errors.length === 0;
  void importNameIdx;
  return facts;
}
