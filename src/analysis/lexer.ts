// Single-pass, allocation-light lexer for Python and JavaScript/TypeScript.
// Pure TypeScript: no DOM, no three, no regex backtracking on the hot path.
import type { Language, Token } from './types';

export interface LexError {
  line: number;
  kind: 'unbalanced' | 'unterminated_string';
}

export interface LexResult {
  tokens: Token[];
  errors: LexError[];
}

const OPS: readonly string[] = [
  '>>>=', '===', '!==', '**=', '//=', '>>=', '<<=', '...', '>>>', '&&=', '||=', '??=',
  '=>', '==', '!=', '<=', '>=', '&&', '||', '??', '?.', '**', '//', '+=', '-=', '*=', '/=', '%=',
  '&=', '|=', '^=', '->', ':=', '++', '--', '<<', '>>',
];

const OPS_BY_FIRST = new Map<number, string[]>();
for (const op of OPS) {
  const k = op.charCodeAt(0);
  let bucket = OPS_BY_FIRST.get(k);
  if (!bucket) {
    bucket = [];
    OPS_BY_FIRST.set(k, bucket);
  }
  bucket.push(op);
}

const JS_REGEX_PREFIX_WORDS = new Set([
  'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await',
]);

function isIdentStart(c: number): boolean {
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36 || c > 127;
}
function isIdentPart(c: number): boolean {
  return isIdentStart(c) || (c >= 48 && c <= 57);
}
function isDigit(c: number): boolean {
  return c >= 48 && c <= 57;
}

function isPyStringPrefix(c: number): boolean {
  return c === 114 || c === 82 || c === 98 || c === 66 || c === 117 || c === 85 || c === 102 || c === 70;
}

export function lex(src: string, lang: Language): LexResult {
  const py = lang === 'python';
  const tokens: Token[] = [];
  const errors: LexError[] = [];
  const n = src.length;
  let i = 0;
  let line = 1;
  let lineStart = 0;
  let depth = 0;
  const stack: { ch: string; line: number }[] = [];

  const push = (kind: Token['kind'], text: string, tLine: number, tCol: number, tDepth: number): void => {
    tokens.push({ kind, text, line: tLine, col: tCol, depth: tDepth });
  };

  const lastSignificant = (): Token | undefined => {
    for (let k = tokens.length - 1; k >= 0; k--) {
      const t = tokens[k]!;
      if (t.kind !== 'comment') return t;
    }
    return undefined;
  };

  /** Advances over a quoted JS string or template, starting at the opening quote. Returns the new index. */
  const skipJsString = (start: number): number => {
    const q = src[start];
    let k = start + 1;
    while (k < n) {
      const ch = src[k]!;
      if (ch === '\\') {
        k += 2;
        continue;
      }
      if (ch === '\n') {
        if (q !== '`') return k; // unterminated: caller reports
        line++;
        lineStart = k + 1;
      }
      if (ch === q) return k + 1;
      if (q === '`' && ch === '$' && src[k + 1] === '{') {
        k += 2;
        let braces = 1;
        while (k < n && braces > 0) {
          const c2 = src[k]!;
          if (c2 === '"' || c2 === "'" || c2 === '`') {
            k = skipJsString(k);
            continue;
          }
          if (c2 === '{') braces++;
          else if (c2 === '}') braces--;
          else if (c2 === '\n') {
            line++;
            lineStart = k + 1;
          }
          k++;
        }
        continue;
      }
      k++;
    }
    return k;
  };

  while (i < n) {
    const c = src.charCodeAt(i);
    const ch = src[i]!;

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\f') {
      i++;
      continue;
    }
    if (ch === '\n') {
      push('newline', '\n', line, i - lineStart + 1, depth);
      i++;
      line++;
      lineStart = i;
      continue;
    }
    // Python line continuation
    if (py && ch === '\\' && (src[i + 1] === '\n' || (src[i + 1] === '\r' && src[i + 2] === '\n'))) {
      i += src[i + 1] === '\n' ? 2 : 3;
      line++;
      lineStart = i;
      continue;
    }

    const col = i - lineStart + 1;

    // Comments
    if (py && ch === '#') {
      let k = i;
      while (k < n && src[k] !== '\n') k++;
      push('comment', src.slice(i, k), line, col, depth);
      i = k;
      continue;
    }
    if (!py && ch === '/' && src[i + 1] === '/') {
      let k = i;
      while (k < n && src[k] !== '\n') k++;
      push('comment', src.slice(i, k), line, col, depth);
      i = k;
      continue;
    }
    if (!py && ch === '/' && src[i + 1] === '*') {
      const startLine = line;
      let k = i + 2;
      while (k < n && !(src[k] === '*' && src[k + 1] === '/')) {
        if (src[k] === '\n') {
          line++;
          lineStart = k + 1;
        }
        k++;
      }
      k = Math.min(n, k + 2);
      push('comment', src.slice(i, k), startLine, col, depth);
      i = k;
      continue;
    }

    // Python strings (with optional r/b/u/f prefixes)
    if (py) {
      let p = i;
      if (c !== 34 && c !== 39 && isPyStringPrefix(c)) {
        p++;
        if (p < n && isPyStringPrefix(src.charCodeAt(p))) p++;
      }
      const q = src[p];
      if ((q === '"' || q === "'") && (p === i || !isIdentPart(src.charCodeAt(i - 1) || 32))) {
        const prefix = src.slice(i, p).toLowerCase();
        const raw = prefix.includes('r');
        const triple = src[p + 1] === q && src[p + 2] === q;
        const startLine = line;
        let k = p + (triple ? 3 : 1);
        let closed = false;
        while (k < n) {
          const c2 = src[k]!;
          if (c2 === '\\' && !raw) {
            if (src[k + 1] === '\n') {
              line++;
              lineStart = k + 2;
            }
            k += 2;
            continue;
          }
          if (c2 === '\\' && raw) {
            k += 2;
            continue;
          }
          if (c2 === '\n') {
            if (!triple) break;
            line++;
            lineStart = k + 1;
          }
          if (triple) {
            if (c2 === q && src[k + 1] === q && src[k + 2] === q) {
              k += 3;
              closed = true;
              break;
            }
          } else if (c2 === q) {
            k++;
            closed = true;
            break;
          }
          k++;
        }
        if (!closed) errors.push({ line: startLine, kind: 'unterminated_string' });
        push('string', src.slice(i, k), startLine, col, depth);
        i = k;
        continue;
      }
    } else if (ch === '"' || ch === "'" || ch === '`') {
      const startLine = line;
      const k = skipJsString(i);
      const closed = k <= n && src[k - 1] === ch && k - 1 > i;
      if (!closed) errors.push({ line: startLine, kind: 'unterminated_string' });
      push('string', src.slice(i, k), startLine, col, depth);
      i = k;
      continue;
    }

    // JS regex literal
    if (!py && ch === '/') {
      const prev = lastSignificant();
      const regexAllowed =
        !prev ||
        prev.kind === 'newline' ||
        (prev.kind === 'op' && prev.text !== ')' && prev.text !== ']' && prev.text !== '}') ||
        (prev.kind === 'ident' && JS_REGEX_PREFIX_WORDS.has(prev.text));
      if (regexAllowed) {
        let k = i + 1;
        let inClass = false;
        let ok = false;
        while (k < n && src[k] !== '\n') {
          const c2 = src[k]!;
          if (c2 === '\\') {
            k += 2;
            continue;
          }
          if (c2 === '[') inClass = true;
          else if (c2 === ']') inClass = false;
          else if (c2 === '/' && !inClass) {
            ok = true;
            k++;
            break;
          }
          k++;
        }
        if (ok) {
          while (k < n && isIdentPart(src.charCodeAt(k))) k++;
          push('string', src.slice(i, k), line, col, depth);
          i = k;
          continue;
        }
      }
    }

    // Numbers
    if (isDigit(c) || (ch === '.' && isDigit(src.charCodeAt(i + 1)))) {
      let k = i + 1;
      while (k < n) {
        const c2 = src[k]!;
        if (isIdentPart(src.charCodeAt(k)) || c2 === '.') {
          k++;
          continue;
        }
        if ((c2 === '+' || c2 === '-') && (src[k - 1] === 'e' || src[k - 1] === 'E') && !/^0[xX]/.test(src.slice(i, i + 2))) {
          k++;
          continue;
        }
        break;
      }
      push('number', src.slice(i, k), line, col, depth);
      i = k;
      continue;
    }

    // Identifiers / keywords
    if (isIdentStart(c)) {
      let k = i + 1;
      while (k < n && isIdentPart(src.charCodeAt(k))) k++;
      push('ident', src.slice(i, k), line, col, depth);
      i = k;
      continue;
    }

    // Brackets
    if (ch === '(' || ch === '[' || ch === '{') {
      push('op', ch, line, col, depth);
      stack.push({ ch, line });
      depth++;
      i++;
      continue;
    }
    if (ch === ')' || ch === ']' || ch === '}') {
      const open = stack.pop();
      const want = ch === ')' ? '(' : ch === ']' ? '[' : '{';
      if (!open || open.ch !== want) {
        errors.push({ line, kind: 'unbalanced' });
        if (open && open.ch !== want) stack.push(open);
      } else {
        depth--;
      }
      push('op', ch, line, col, Math.max(0, depth));
      i++;
      continue;
    }

    // Multi-char operators (indexed by first charCode for O(1) punctuation fast-path)
    let matched = '';
    const candidates = OPS_BY_FIRST.get(c);
    if (candidates) {
      for (const op of candidates) {
        if (src.startsWith(op, i)) {
          if (!py && op === '//') continue;
          matched = op;
          break;
        }
      }
    }
    const text = matched || ch;
    push('op', text, line, col, depth);
    i += text.length;
  }

  for (const open of stack) errors.push({ line: open.line, kind: 'unbalanced' });
  return { tokens, errors };
}

/** True for tokens that matter for structure (skips comments). */
export function significant(tokens: Token[]): Token[] {
  return tokens.filter((t) => t.kind !== 'comment');
}
