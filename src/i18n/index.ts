// Runtime i18n: current language, `t()`, change listeners and `data-i18n*` DOM binding. Switching never reloads.
import { translate, type I18nKey, type Lang, type Params } from './dict';

export { LANGS, parseLang, translate, type I18nKey, type Lang } from './dict';

let current: Lang = 'en';
const listeners = new Set<(lang: Lang) => void>();

export function getLang(): Lang {
  return current;
}

/** Translates a key in the current language. Accepts dynamic keys (e.g. `module.${m}.name`). */
export function t(key: I18nKey | (string & {}), params?: Params): string {
  return translate(current, key, params);
}

export function onLangChange(fn: (lang: Lang) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Fills `data-i18n` (text), `data-i18n-title`, `data-i18n-aria` and `data-i18n-placeholder` under `root`. */
export function applyI18n(root: ParentNode = document): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = t(el.dataset.i18n!);
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle!);
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria!));
  for (const el of root.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder!);
}

export function setLang(lang: Lang): void {
  current = lang;
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  document.body.dataset.lang = lang;
  applyI18n();
  for (const fn of listeners) fn(lang);
}
