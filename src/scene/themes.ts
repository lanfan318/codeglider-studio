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
    exposure: 1.0,
    bloom: { strength: 0.85, radius: 0.42, threshold: 0.0 },
    key: { color: '#ffcf8a', intensity: 1.75, dir: [3, 4, 2] },
    rim: { color: '#5fa8ff', intensity: 1.4, dir: [-2, 1.5, -4] },
    fill: { color: '#9fb6d8', intensity: 0.35, dir: [3, 1, 3] },
    hemi: { sky: '#1b2a44', ground: '#0a0f18', intensity: 0.5 },
    env: 0.4,
    fog: { color: '#0a1626', density: 0.035 },
    sky: ['#060e1c', '#0e2242', '#1b3a6a'],
    stitch: '#e0a84a',
    redPen: '#c8102e',
    accents: ['#c9a227', '#5fa8ff', '#c8102e'],
  },
  monument: {
    id: 'monument',
    exposure: 1.05,
    bloom: { strength: 0.5, radius: 0.35, threshold: 0.0 },
    key: { color: '#fff1e0', intensity: 2.1, dir: [3, 5, 2] },
    rim: { color: '#ffb48f', intensity: 1.1, dir: [-2, 1.5, -4] },
    fill: { color: '#c9b4ff', intensity: 0.45, dir: [-3, 1, 3] },
    hemi: { sky: '#f7ead8', ground: '#8a6a9b', intensity: 0.6 },
    env: 0.6,
    fog: { color: '#9d7a9e', density: 0.018 },
    // Twilight dome: zenith indigo -> mauve -> coral horizon -> peach lower glow.
    sky: ['#26346B', '#856A9B', '#E7967B', '#FAD9B4'],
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
