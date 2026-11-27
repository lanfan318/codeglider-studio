// Dual-audience defaults (pure, no DOM).
// - Judge / Devpost web build: English, Atelier theme, Royal OOP preset (an S-grade glider on the first frame).
// - Classroom (`?mode=classroom` or the CLASSROOM_DEFAULT=1 build): Chinese, Monument Valley, Ladder 1 (the crash opener).
// Explicit `lang`, `theme` and `preset`/`sample` URL parameters always win; invalid values fall back to the mode default.
import { parseLang, type Lang } from '../i18n/dict';
import { getPreset } from '../presets/index';

export type AppMode = 'judge' | 'classroom';
export type ThemeChoice = 'atelier' | 'monument';
export type AppRoute = 'lab' | 'academy';

export interface AppDefaults {
  mode: AppMode;
  lang: Lang;
  theme: ThemeChoice;
  preset: string;
}

const MODE_DEFAULTS: Record<AppMode, Omit<AppDefaults, 'mode'>> = {
  judge: { lang: 'en', theme: 'atelier', preset: 'royal-oop' },
  classroom: { lang: 'zh', theme: 'monument', preset: 'ladder-grade-stats-1' },
};

export function parseThemeChoice(v: string | null | undefined): ThemeChoice | null {
  if (!v) return null;
  const s = v.toLowerCase();
  if (s === 'atelier' || s === 'forge' || s === 'a') return 'atelier';
  if (s === 'monument' || s === 'blueprint' || s === 'b') return 'monument';
  return null;
}

/** `ladder-1`, `ladder1` and `ladder-grade-stats-1` all name ladder step 1. Unknown ids return null. */
export function resolvePresetId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const m = /^ladder-?(\d)$/.exec(raw);
  const id = m ? `ladder-grade-stats-${m[1]}` : raw;
  return getPreset(id) ? id : null;
}

/** Anything with URLSearchParams-style `get` (kept structural so this module stays DOM-free). */
export interface ParamSource {
  get(name: string): string | null;
}

export function resolveDefaults(p: ParamSource, classroomDefault: boolean): AppDefaults {
  const rawMode = p.get('mode')?.toLowerCase();
  const mode: AppMode = rawMode === 'classroom' ? 'classroom' : rawMode === 'judge' ? 'judge' : classroomDefault ? 'classroom' : 'judge';
  const d = MODE_DEFAULTS[mode];
  return {
    mode,
    lang: parseLang(p.get('lang')) ?? d.lang,
    theme: parseThemeChoice(p.get('theme')) ?? d.theme,
    preset: resolvePresetId(p.get('preset') ?? p.get('sample')) ?? d.preset,
  };
}

/** Resolves the active gameplay route (`lab` = Open Lab / Competition Import; `academy` = 6-stage Classroom Campaign). */
export function resolveRoute(p: ParamSource, mode: AppMode): { route: AppRoute; missionStep: number } {
  const mRaw = p.get('mission') ?? p.get('stage');
  const stepNum = mRaw && /^[1-6]$/.test(mRaw.trim()) ? Number(mRaw.trim()) : 1;
  const rRaw = p.get('route')?.toLowerCase();
  if (rRaw === 'academy' || rRaw === 'campaign' || mRaw) return { route: 'academy', missionStep: stepNum };
  if (rRaw === 'lab' || rRaw === 'open' || p.get('preset') || p.get('sample')) return { route: 'lab', missionStep: stepNum };
  return { route: mode === 'classroom' ? 'academy' : 'lab', missionStep: stepNum };
}
