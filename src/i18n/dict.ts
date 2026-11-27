// Pure dictionary lookup (no DOM): shared by the UI, the A4 SVG exporter and tests.
// `en.json` is the single source of truth; `zh.json` must have exactly the same keys and placeholders
// (enforced by tests/i18n.test.ts and `npm run check:kiro`).
import en from './en.json';
import zh from './zh.json';

export type Lang = 'en' | 'zh';
export type I18nKey = keyof typeof en;
export type Params = Record<string, string | number>;

export const LANGS: readonly Lang[] = ['en', 'zh'];
export const DICTS: Record<Lang, Record<string, string>> = { en, zh };

export function parseLang(v: string | null | undefined): Lang | null {
  if (!v) return null;
  const s = v.toLowerCase();
  if (s === 'en' || s.startsWith('en-')) return 'en';
  if (s === 'zh' || s.startsWith('zh') || s === 'cn' || s === '中') return 'zh';
  return null;
}

export function hasKey(key: string): boolean {
  return Object.prototype.hasOwnProperty.call(en, key);
}

/** Looks up `key` in `lang`, falling back to English, then to the key itself. `{name}` placeholders are filled from `params`. */
export function translate(lang: Lang, key: string, params?: Params): string {
  const raw = DICTS[lang][key] ?? DICTS.en[key] ?? key;
  if (!params) return raw;
  return raw.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

/** Placeholder names used in a message, sorted (`{line}` -> `line`). */
export function placeholders(text: string): string[] {
  return [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!))].sort();
}
