// Writes cosmetic `# @glider key=value` / `// @glider key=value` lines into source code (pure, never throws).
// Used by the click-to-swap picker. The analysis strips directive lines, so the score never changes
// (honesty rule; covered by tests/studio.test.ts and tests/directives.test.ts).
import { DIRECTIVE_LINE } from '../analysis/index';
import type { Language, ModuleId } from './types';

export type DirectiveKey = 'nose' | 'wings' | 'tail' | 'paper' | 'trail';

/** DNA chip -> directive key. `hardware` has no cosmetic key (gear is earned, never chosen). */
export const MODULE_DIRECTIVE_KEY: Partial<Record<ModuleId, DirectiveKey>> = {
  nose: 'nose',
  wings: 'wings',
  tail: 'tail',
  paper: 'paper',
  aeroFx: 'trail',
};

export interface DirectiveEdit {
  code: string;
  /** 1-based line of the directive that was written, or null when the key was removed. */
  line: number | null;
}

interface Pair {
  key: string;
  raw: string;
}

function commentPrefix(language: Language): string {
  return language === 'python' ? '#' : '//';
}

/** Splits `key=value key="quoted value"` into raw pair strings. Returns null for malformed lines. */
function splitPairs(rest: string): Pair[] | null {
  const out: Pair[] = [];
  const re = /\s*([A-Za-z_]+)=("[^"]*"|\S+)/y;
  let i = 0;
  while (i < rest.length) {
    if (/^\s*$/.test(rest.slice(i))) break;
    re.lastIndex = i;
    const m = re.exec(rest);
    if (!m) return null;
    out.push({ key: m[1]!.toLowerCase(), raw: `${m[1]}=${m[2]}` });
    i = re.lastIndex;
  }
  return out;
}

/** Index after a shebang and a PEP 263 encoding line (directives go right below them). */
function insertIndex(lines: string[]): number {
  let i = 0;
  if (lines[0]?.startsWith('#!')) i = 1;
  if (lines[i] !== undefined && /^#.*coding[:=]/.test(lines[i]!)) i++;
  return i;
}

/**
 * Sets (`value` string) or removes (`value` null) one cosmetic key.
 * An existing directive line holding the key is updated in place; otherwise the pair is appended to the first
 * well-formed directive line, or a new line is inserted at the top. Directive lines left empty are removed.
 */
export function writeDirective(source: string, language: Language, key: DirectiveKey, value: string | null): DirectiveEdit {
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const lines = source.split(/\r?\n/);
  const prefix = commentPrefix(language);
  let written: number | null = null;
  let firstWellFormed = -1;
  const drop = new Set<number>();
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i]!;
    if (!DIRECTIVE_LINE.test(text)) continue;
    const head = text.match(DIRECTIVE_LINE)![0];
    const pairs = splitPairs(text.slice(head.length));
    if (!pairs) continue;
    if (firstWellFormed < 0) firstWellFormed = i;
    if (!pairs.some((p) => p.key === key)) continue;
    const kept: Pair[] = [];
    for (const p of pairs) {
      if (p.key !== key) kept.push(p);
      else if (value !== null && written === null) {
        kept.push({ key, raw: `${key}=${value}` });
        written = i + 1;
      }
    }
    if (kept.length === 0) drop.add(i);
    else lines[i] = `${head.trimEnd()} ${kept.map((p) => p.raw).join(' ')}`;
  }
  if (value !== null && written === null) {
    if (firstWellFormed >= 0 && !drop.has(firstWellFormed)) {
      lines[firstWellFormed] = `${lines[firstWellFormed]!.trimEnd()} ${key}=${value}`;
      written = firstWellFormed + 1;
    } else {
      const at = insertIndex(lines);
      lines.splice(at, 0, `${prefix} @glider ${key}=${value}`);
      // Shift pending drops below the insertion point.
      const shifted = [...drop].map((d) => (d >= at ? d + 1 : d));
      drop.clear();
      for (const d of shifted) drop.add(d);
      written = at + 1;
    }
  }
  if (drop.size) {
    const kept = lines.filter((_, i) => !drop.has(i));
    if (written !== null) written -= [...drop].filter((d) => d < written! - 1).length;
    return { code: kept.join(eol), line: written };
  }
  return { code: lines.join(eol), line: written };
}

/** Removes the given cosmetic keys (default: every picker key) from all directive lines. Other keys (name, decal, mute...) stay. */
export function clearDirectives(source: string, language: Language, keys: readonly DirectiveKey[] = ['nose', 'wings', 'tail', 'paper', 'trail']): string {
  let code = source;
  for (const k of keys) code = writeDirective(code, language, k, null).code;
  return code;
}

/** 1-based lines of every `@glider` directive. */
export function directiveLines(source: string): number[] {
  const out: number[] = [];
  source.split(/\r?\n/).forEach((l, i) => {
    if (DIRECTIVE_LINE.test(l)) out.push(i + 1);
  });
  return out;
}
