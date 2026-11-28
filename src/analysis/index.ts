// Public entry of the pure-TS analysis layer. Shared by the browser app, Vitest and the MCP server.
import { analyzeJavaScript } from './javascript';
import { analyzePython } from './python';
import type { CodeFacts, Language } from './types';

export type * from './types';
export { fnv1a, fnv1aHex, mulberry32 } from './hash';
export { nameStyle } from './common';
export { pythonToPseudo, pseudoToPython } from './pseudocode';

/** A `# @glider ...` or `// @glider ...` line. It must occupy a whole line. */
export const DIRECTIVE_LINE = /^\s*(?:#|\/\/)\s*@glider\b/;

/** Strips a BOM and normalizes CRLF / CR line endings to LF. */
export function normalizeSource(src: string): string {
  return src.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

/** 1-based line numbers of `@glider` directive lines. */
export function directiveLineNumbers(normalized: string): Set<number> {
  const out = new Set<number>();
  const lines = normalized.split('\n');
  for (let i = 0; i < lines.length; i++) if (DIRECTIVE_LINE.test(lines[i]!)) out.add(i + 1);
  return out;
}

/** Source with directive lines removed entirely. This is what the seed hashes. */
export function stripDirectiveLines(normalized: string): string {
  return normalized
    .split('\n')
    .filter((l) => !DIRECTIVE_LINE.test(l))
    .join('\n');
}

const EXT: Record<string, Language> = {
  py: 'python',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  tsx: 'typescript',
};

/** Language auto-detection: explicit filename extension first, then cheap line heuristics. */
export function detectLanguage(source: string, filename?: string): Language {
  if (filename) {
    const ext = filename.split('.').pop()?.toLowerCase() ?? '';
    const byExt = EXT[ext];
    if (byExt) return byExt;
  }
  const lines = normalizeSource(source)
    .split('\n')
    .filter((l) => !DIRECTIVE_LINE.test(l));
  let py = 0;
  let js = 0;
  let ts = 0;
  for (const raw of lines) {
    const l = raw.trim();
    if (!l) continue;
    if (/^(async\s+)?def\s+\w+\s*\(.*\)\s*(->\s*[^:]+)?:\s*(#.*)?$/.test(l)) py += 3;
    if (/^(elif\b|except\b|from\s+[\w.]+\s+import\b|import\s+[\w.]+(\s+as\s+\w+)?$)/.test(l)) py += 2;
    if (/^(if|for|while|with|class|try|else)\b.*:\s*(#.*)?$/.test(l) && !/[{;]\s*$/.test(l)) py += 1;
    if (/\bself\.|\bNone\b|\bTrue\b|\bFalse\b|^print\(/.test(l)) py += 1;
    if (/[;{}]\s*$|\bfunction\b|=>|\bconst\b|\blet\b|\bconsole\./.test(l)) js += 1;
    if (/^(export\s+)?(interface|type|enum)\s+\w+/.test(l)) ts += 3;
    if (/:\s*(string|number|boolean|void|unknown|any|Promise<|readonly\s)|\bas const\b|<T>|\bimplements\b|\):\s*\w+(<[^>]*>)?(\[\])?\s*(\{|=>)/.test(l)) ts += 2;
  }
  if (py > js + ts) return 'python';
  return ts > 0 ? 'typescript' : 'javascript';
}

export interface AnalyzeOptions {
  language?: Language;
  filename?: string;
}

/**
 * Analyzes source code into structural `CodeFacts`. Never throws for any string input.
 * Directive lines are blanked (kept as empty lines) so they never feed any metric, while line numbers stay true.
 */
export function analyzeCode(source: string, opts: AnalyzeOptions = {}): CodeFacts {
  const normalized = normalizeSource(source);
  const language = opts.language ?? detectLanguage(normalized, opts.filename);
  const directives = directiveLineNumbers(normalized);
  const blanked = directives.size
    ? normalized
        .split('\n')
        .map((l, i) => (directives.has(i + 1) ? '' : l))
        .join('\n')
    : normalized;
  return language === 'python'
    ? analyzePython(blanked, directives)
    : analyzeJavaScript(blanked, language, directives);
}
