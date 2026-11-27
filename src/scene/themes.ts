// Two stage themes. Values follow master plan 3.6 and .kiro/steering/visual-craft.md
// (theme A = atelier / "forge", theme B = monument / "blueprint").

export type ThemeId = 'atelier' | 'monument';

export interface ThemeDef {
  id: ThemeId;
  exposure: number;
  bloom: { strength: number; radius: number; threshold: number };
  key: { color: string; intensity: number; dir: [number, number, number] };
  rim: { color: string; intensity: number; dir: [number, number, number] };
  fill: { color: string; intensity: number; dir: [number, number, number] };
  hemi: { sky: string; ground: string; intensity: number };
  env: number;
  fog: { color: string; density: number };
  sky: string[];
  stitch: string;
  redPen: string;
  /** Up to 3 saturated accents. */
  accents: [string, string, string];
}

export const THEMES: Record<ThemeId, ThemeDef> = {
  atelier: {
    id: 'atelier',
    exposure: 1.02,
    bloom: { strength: 0.56, radius: 0.52, threshold: 0.14 },
    key: { color: '#ffd494', intensity: 1.8, dir: [3, 4, 2] },
    rim: { color: '#63aeff', intensity: 1.45, dir: [-2, 1.5, -4] },
    fill: { color: '#9fb6d8', intensity: 0.38, dir: [3, 1, 3] },
    hemi: { sky: '#1e3050', ground: '#090e18', intensity: 0.52 },
    env: 0.42,
    fog: { color: '#091526', density: 0.026 },
    sky: ['#040914', '#0b1c38', '#183764'],
    stitch: '#e0a84a',
    redPen: '#c8102e',
    accents: ['#c9a227', '#5fa8ff', '#c8102e'],
  },
  monument: {
    id: 'monument',
    exposure: 1.04,
    bloom: { strength: 0.34, radius: 0.45, threshold: 0.22 },
    key: { color: '#fff2e2', intensity: 2.05, dir: [3, 5, 2] },
    rim: { color: '#ffb896', intensity: 1.12, dir: [-2, 1.5, -4] },
    fill: { color: '#cbb7ff', intensity: 0.48, dir: [-3, 1, 3] },
    hemi: { sky: '#f8ecdc', ground: '#8c6b9e', intensity: 0.62 },
    env: 0.6,
    fog: { color: '#a580a4', density: 0.015 },
    // Twilight dome: zenith indigo -> mauve -> coral horizon -> peach lower glow.
    sky: ['#233063', '#80669a', '#e6957b', '#fbdab5'],
    stitch: '#1fb58f',
    redPen: '#d23c3c',
    accents: ['#1fb58f', '#2d6cdf', '#f2a07b'],
  },
};

export function parseTheme(v: string | null | undefined): ThemeId | null {
  if (!v) return null;
  const s = v.toLowerCase();
  if (s === 'atelier' || s === 'forge' || s === 'a') return 'atelier';
  if (s === 'monument' || s === 'blueprint' || s === 'b') return 'monument';
  return null;
}
