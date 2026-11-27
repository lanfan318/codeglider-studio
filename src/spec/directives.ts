// `# @glider key=value ...` / `// @glider key=value ...` cosmetic directives.
// Honesty rule: directives only ever change `appearance`. They never reach scores, grade, gates or `base`.
// Pure TypeScript. Never throws.
import { DIRECTIVE_LINE, normalizeSource } from '../analysis/index';
import {
  NOSE_VARIANTS,
  PAPER_VARIANTS,
  TAIL_VARIANTS,
  TIMBRES,
  TINTS,
  TRAIL_STYLES,
  WING_VARIANTS,
  type AppliedOverride,
  type OverrideKey,
  type SpecWarning,
} from './types';

export const MAX_DIRECTIVE_LINES = 8;

const ENUM_KEYS: Record<string, readonly string[]> = {
  nose: NOSE_VARIANTS,
  wings: WING_VARIANTS,
  tail: TAIL_VARIANTS,
  paper: PAPER_VARIANTS,
  trail: TRAIL_STYLES,
  timbre: TIMBRES,
  tint: TINTS,
};

/** Keys that would change truth instead of looks. Rejected with reason `honesty` ("Nice try"). */
const HONESTY_KEYS: ReadonlySet<string> = new Set([
  'grade', 'score', 'scores', 'total', 'hardware', 'hide', 'shield', 'gate', 'gates', 'base', 'findings', 'paperclip',
  'pass', 'stamp',
]);

const DECAL_CHARS = /^[A-Za-z0-9\u4e00-\u9fff \-_.!]+$/;

export interface ParsedDirectives {
  overrides: AppliedOverride[];
  warnings: SpecWarning[];
  /** Final accepted value per key (last occurrence wins). */
  accepted: Partial<Record<OverrideKey, string>>;
}

interface RawPair {
  key: string;
  value: string;
  quoted: boolean;
}

/** Scans `key=value key="quoted value"` pairs. Returns null when the line is malformed. */
function scanPairs(rest: string): RawPair[] | null {
  const pairs: RawPair[] = [];
  let i = 0;
  const n = rest.length;
  while (i < n) {
    while (i < n && (rest[i] === ' ' || rest[i] === '\t')) i++;
    if (i >= n) break;
    const ks = i;
    while (i < n && /[A-Za-z_]/.test(rest[i]!)) i++;
    const key = rest.slice(ks, i);
    if (!key || rest[i] !== '=') return null;
    i++;
    let value = '';
    let quoted = false;
    if (rest[i] === '"') {
      quoted = true;
      const vs = ++i;
      while (i < n && rest[i] !== '"') i++;
      if (i >= n) return null;
      value = rest.slice(vs, i);
      i++;
    } else {
      const vs = i;
      while (i < n && rest[i] !== ' ' && rest[i] !== '\t') i++;
      value = rest.slice(vs, i);
    }
    pairs.push({ key: key.toLowerCase(), value, quoted });
  }
  return pairs;
}

function validate(key: string, value: string, quoted: boolean): boolean {
  const options = ENUM_KEYS[key];
  if (options) return !quoted && options.includes(value);
  if (key === 'name') return value.length >= 1 && value.length <= 24 && !/[<>"\\]/.test(value);
  if (key === 'decal') return value.length >= 1 && value.length <= 16 && DECAL_CHARS.test(value);
  return false;
}

export function parseDirectives(source: string): ParsedDirectives {
  const out: ParsedDirectives = { overrides: [], warnings: [], accepted: {} };
  try {
    const lines = normalizeSource(source).split('\n');
    let directiveCount = 0;
    for (let idx = 0; idx < lines.length; idx++) {
      const text = lines[idx]!;
      if (!DIRECTIVE_LINE.test(text)) continue;
      const line = idx + 1;
      directiveCount++;
      const rest = text.replace(DIRECTIVE_LINE, '');
      const pairs = scanPairs(rest);
      if (!pairs || pairs.length === 0) {
        out.warnings.push({ code: 'malformed', line, messageKey: 'directive.malformed', detail: text.trim().slice(0, 80) });
        continue;
      }
      for (const p of pairs) {
        const base = { key: p.key, value: p.value, line, cosmetic: true as const };
        if (directiveCount > MAX_DIRECTIVE_LINES) {
          out.overrides.push({ ...base, accepted: false, reason: 'limit' });
          out.warnings.push({ code: 'limit', line, messageKey: 'directive.limit', detail: `${p.key}=${p.value}` });
          continue;
        }
        if (HONESTY_KEYS.has(p.key)) {
          out.overrides.push({ ...base, accepted: false, reason: 'honesty' });
          out.warnings.push({ code: 'honesty', line, messageKey: 'directive.honesty', detail: `${p.key}=${p.value}` });
          continue;
        }
        if (!(p.key in ENUM_KEYS) && p.key !== 'name' && p.key !== 'decal') {
          out.overrides.push({ ...base, accepted: false, reason: 'unknown_key' });
          out.warnings.push({ code: 'unknown_key', line, messageKey: 'directive.unknown_key', detail: p.key });
          continue;
        }
        if (!validate(p.key, p.value, p.quoted)) {
          out.overrides.push({ ...base, accepted: false, reason: 'invalid_value' });
          out.warnings.push({ code: 'invalid_value', line, messageKey: 'directive.invalid_value', detail: `${p.key}=${p.value}` });
          continue;
        }
        out.overrides.push({ ...base, accepted: true });
        out.accepted[p.key as OverrideKey] = p.value;
      }
    }
  } catch {
    out.warnings.push({ code: 'malformed', line: 0, messageKey: 'directive.malformed', detail: 'internal' });
  }
  return out;
}
