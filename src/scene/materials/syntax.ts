// Line-oriented syntax highlighter shared by the ink atlas (canvas) and the editor overlay (DOM).
// Pure TypeScript: no DOM access. Handles multi-line strings / comments across lines.
import type { Language } from '../../spec/types';

export type TokenKind = 'plain' | 'kw' | 'str' | 'com' | 'num' | 'def' | 'fn' | 'type' | 'dec' | 'self' | 'op';

export interface Segment {
  text: string;
  kind: TokenKind;
}

const PY_KW = new Set(
  'def class return if elif else for while in not and or is None True False import from as with try except finally raise pass break continue lambda yield global nonlocal assert async await del'.split(' '),
);
const JS_KW = new Set(
  'const let var function return if else for while do switch case break continue new class extends implements interface type enum import export from as async await try catch finally throw typeof instanceof in of null undefined true false void public private protected readonly static get set default yield delete'.split(' '),
);
const TYPES = new Set('int str float list dict bool tuple set bytes number string boolean Promise any unknown never Array Record Map Set object bigint symbol Optional Iterable'.split(' '));
const SELF = new Set(['self', 'cls', 'this', 'super']);
const DEF_INTRO = new Set(['def', 'class', 'function', 'interface', 'type', 'enum']);

export const TAB = '    ';

/** Highlights a whole source; returns one segment list per line. */
export function highlight(source: string, language: Language): Segment[][] {
  const py = language === 'python';
  const kw = py ? PY_KW : JS_KW;
  const lines = source.replace(/\t/g, TAB).split('\n');
  const out: Segment[][] = [];
  // Open multi-line construct carried across lines.
  let open: { kind: 'str' | 'com'; close: string } | null = null;
  for (const line of lines) {
    const segs: Segment[] = [];
    const push = (text: string, kind: TokenKind): void => {
      if (!text) return;
      const last = segs[segs.length - 1];
      if (last && last.kind === kind) last.text += text;
      else segs.push({ text, kind });
    };
    let i = 0;
    let prevWord = '';
    if (open) {
      const end = line.indexOf(open.close);
      if (end < 0) {
        push(line, open.kind);
        out.push(segs);
        continue;
      }
      push(line.slice(0, end + open.close.length), open.kind);
      i = end + open.close.length;
      open = null;
    }
    while (i < line.length) {
      const c = line[i]!;
      const rest = line.slice(i);
      // Comments.
      if ((py && c === '#') || (!py && rest.startsWith('//'))) {
        push(rest, 'com');
        break;
      }
      if (!py && rest.startsWith('/*')) {
        const end = line.indexOf('*/', i + 2);
        if (end < 0) {
          push(rest, 'com');
          open = { kind: 'com', close: '*/' };
          break;
        }
        push(line.slice(i, end + 2), 'com');
        i = end + 2;
        continue;
      }
      // Strings.
      const triple = py && (rest.startsWith('"""') || rest.startsWith("'''")) ? rest.slice(0, 3) : null;
      if (triple) {
        const end = line.indexOf(triple, i + 3);
        if (end < 0) {
          push(rest, 'str');
          open = { kind: 'str', close: triple };
          break;
        }
        push(line.slice(i, end + 3), 'str');
        i = end + 3;
        continue;
      }
      if (c === '"' || c === "'" || c === '`') {
        let j = i + 1;
        while (j < line.length && line[j] !== c) j += line[j] === '\\' ? 2 : 1;
        if (j >= line.length && c === '`') {
          push(rest, 'str');
          open = { kind: 'str', close: '`' };
          break;
        }
        push(line.slice(i, j + 1), 'str');
        i = j + 1;
        continue;
      }
      // Decorators.
      if (c === '@' && /[A-Za-z_]/.test(line[i + 1] ?? '')) {
        const m = /^@[\w.]+/.exec(rest)!;
        push(m[0], 'dec');
        i += m[0].length;
        continue;
      }
      // Numbers.
      if (/[0-9]/.test(c) && !/[\w]/.test(line[i - 1] ?? '')) {
        const m = /^(0x[\da-fA-F_]+|\d[\d_]*(\.\d+)?([eE][-+]?\d+)?)/.exec(rest)!;
        push(m[0], 'num');
        i += m[0].length;
        continue;
      }
      // Words.
      if (/[A-Za-z_$]/.test(c)) {
        const m = /^[\w$]+/.exec(rest)!;
        const w = m[0];
        let kind: TokenKind = 'plain';
        if (DEF_INTRO.has(prevWord)) kind = 'def';
        else if (kw.has(w)) kind = 'kw';
        else if (SELF.has(w)) kind = 'self';
        else if (TYPES.has(w) || (/^[A-Z][a-z]/.test(w) && w.length > 1)) kind = 'type';
        else if (line[i + w.length] === '(') kind = 'fn';
        push(w, kind);
        prevWord = w;
        i += w.length;
        continue;
      }
      if (c !== ' ') prevWord = '';
      push(c, /[=+\-*/%<>!&|^~:]/.test(c) ? 'op' : 'plain');
      i++;
    }
    out.push(segs);
  }
  return out;
}
