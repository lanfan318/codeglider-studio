// Pure data contract for the 6 escalating Flight Academy Stage Realms ("一关一世界").
// Drives distinct 3D skies, fog, lighting, course architecture, atmospheric weather particles,
// gate palettes, and UI stage card styling across both dark Atelier and bright Monument themes.
import type { ThemeId } from './themes';

export type StageRealmId = 1 | 2 | 3 | 4 | 5 | 6;
export type RealmWeather = 'embers' | 'wind' | 'snow' | 'clouds' | 'sparks' | 'starlight';

export interface RealmPalette {
  sky: string[];
  fog: { color: string; density: number };
  keyColor: string;
  rimColor: string;
  hemiSky: string;
  hemiGround: string;
  floorColor: string;
  gridColor: string;
  moteColor: string;
  gateIdle: string;
  gatePass: string;
  staffColor: string;
  trailColor: string;
  trailHead: string;
  landmarkPrimary: string;
  landmarkSecondary: string;
  landmarkAccent: string;
}

export interface StageRealmDef {
  step: StageRealmId;
  code: 'foundry' | 'canyon' | 'glacier' | 'cloudsea' | 'matrix' | 'sanctum';
  icon: string;
  nameKey: string;
  envTagKey: string;
  weather: RealmWeather;
  /** CSS accent variables for World Map cards & Studio Stage header. */
  uiAccent: string;
  uiAccent2: string;
  palettes: Record<ThemeId, RealmPalette>;
}

export const STAGE_REALMS: Record<StageRealmId, StageRealmDef> = {
  // Stage 1: Rust-Forge Foundry — Industrial iron chains, molten embers, warm forge glow
  1: {
    step: 1,
    code: 'foundry',
    icon: '🌋',
    nameKey: 'realm.1.name',
    envTagKey: 'realm.1.tag',
    weather: 'embers',
    uiAccent: '#ea580c',
    uiAccent2: '#fb923c',
    palettes: {
      atelier: {
        sky: ['#160807', '#33120c', '#6b2514'],
        fog: { color: '#240d0a', density: 0.025 },
        keyColor: '#ffb36b',
        rimColor: '#ff5126',
        hemiSky: '#5c2618',
        hemiGround: '#1a0906',
        floorColor: '#21120e',
        gridColor: '#f97316',
        moteColor: '#ff8a3d',
        gateIdle: '#fb923c',
        gatePass: '#fde047',
        staffColor: '#fdba74',
        trailColor: '#f97316',
        trailHead: '#fef08a',
        landmarkPrimary: '#52342c',
        landmarkSecondary: '#8c4427',
        landmarkAccent: '#ff6a2b',
      },
      monument: {
        sky: ['#5c2828', '#b85a46', '#f29f6d', '#ffe0b8'],
        fog: { color: '#c9785d', density: 0.014 },
        keyColor: '#fff0d9',
        rimColor: '#ff8f5e',
        hemiSky: '#ffe8d1',
        hemiGround: '#9e5642',
        floorColor: '#9c6252',
        gridColor: '#ffe0ba',
        moteColor: '#fff1cc',
        gateIdle: '#ea580c',
        gatePass: '#fbbf24',
        staffColor: '#fff0d6',
        trailColor: '#ea580c',
        trailHead: '#fde047',
        landmarkPrimary: '#c96f53',
        landmarkSecondary: '#8c493b',
        landmarkAccent: '#ff944d',
      },
    },
  },

  // Stage 2: Emerald Tempest Canyon — Sweeping emerald cliffs, rotating wind-turbines, wind streaks
  2: {
    step: 2,
    code: 'canyon',
    icon: '🌪',
    nameKey: 'realm.2.name',
    envTagKey: 'realm.2.tag',
    weather: 'wind',
    uiAccent: '#0d9488',
    uiAccent2: '#2dd4bf',
    palettes: {
      atelier: {
        sky: ['#031518', '#08333a', '#0f5c63'],
        fog: { color: '#072228', density: 0.024 },
        keyColor: '#c7fff4',
        rimColor: '#2dd4bf',
        hemiSky: '#15545c',
        hemiGround: '#041418',
        floorColor: '#092226',
        gridColor: '#2dd4bf',
        moteColor: '#99f6e4',
        gateIdle: '#2dd4bf',
        gatePass: '#a7f3d0',
        staffColor: '#5eead4',
        trailColor: '#14b8a6',
        trailHead: '#ccfbf1',
        landmarkPrimary: '#1a4f52',
        landmarkSecondary: '#2d7a78',
        landmarkAccent: '#34f5d6',
      },
      monument: {
        sky: ['#164e63', '#2d8a8a', '#76c7b7', '#d8f7ee'],
        fog: { color: '#6cb8ac', density: 0.014 },
        keyColor: '#f2fffd',
        rimColor: '#5eead4',
        hemiSky: '#dffcf6',
        hemiGround: '#43827a',
        floorColor: '#4c8f87',
        gridColor: '#d1fae5',
        moteColor: '#ffffff',
        gateIdle: '#0d9488',
        gatePass: '#34d399',
        staffColor: '#e6fff9',
        trailColor: '#0d9488',
        trailHead: '#5eead4',
        landmarkPrimary: '#4ea398',
        landmarkSecondary: '#2d6e68',
        landmarkAccent: '#7df7dc',
      },
    },
  },

  // Stage 3: Glacial Mach Tunnel — Crystalline ice obelisks, aurora frost sky, falling snow crystals
  3: {
    step: 3,
    code: 'glacier',
    icon: '❄️',
    nameKey: 'realm.3.name',
    envTagKey: 'realm.3.tag',
    weather: 'snow',
    uiAccent: '#0284c7',
    uiAccent2: '#38bdf8',
    palettes: {
      atelier: {
        sky: ['#030d1f', '#0a254d', '#164e8c'],
        fog: { color: '#081d3b', density: 0.022 },
        keyColor: '#e0f4ff',
        rimColor: '#38bdf8',
        hemiSky: '#1e4b85',
        hemiGround: '#061429',
        floorColor: '#0c2342',
        gridColor: '#7dd3fc',
        moteColor: '#e0f2fe',
        gateIdle: '#38bdf8',
        gatePass: '#bae6fd',
        staffColor: '#7dd3fc',
        trailColor: '#0ea5e9',
        trailHead: '#f0f9ff',
        landmarkPrimary: '#265c96',
        landmarkSecondary: '#5da6e8',
        landmarkAccent: '#7fe3ff',
      },
      monument: {
        sky: ['#1d4e89', '#4a89c8', '#99cef2', '#e8f7ff'],
        fog: { color: '#8abce6', density: 0.013 },
        keyColor: '#ffffff',
        rimColor: '#7dd3fc',
        hemiSky: '#eef9ff',
        hemiGround: '#5988b8',
        floorColor: '#6695c4',
        gridColor: '#e0f2fe',
        moteColor: '#ffffff',
        gateIdle: '#0284c7',
        gatePass: '#38bdf8',
        staffColor: '#f0f9ff',
        trailColor: '#0284c7',
        trailHead: '#7dd3fc',
        landmarkPrimary: '#7cb8e8',
        landmarkSecondary: '#a9dafc',
        landmarkAccent: '#e0f7ff',
      },
    },
  },

  // Stage 4: Sunlit Cloud Archipelago — Floating cloud islands, golden sundial spires, rising sunlit motes
  4: {
    step: 4,
    code: 'cloudsea',
    icon: '☁️',
    nameKey: 'realm.4.name',
    envTagKey: 'realm.4.tag',
    weather: 'clouds',
    uiAccent: '#d97706',
    uiAccent2: '#fbbf24',
    palettes: {
      atelier: {
        sky: ['#12132e', '#2e2b5e', '#7a4f3a'],
        fog: { color: '#262140', density: 0.02 },
        keyColor: '#ffe09e',
        rimColor: '#fbbf24',
        hemiSky: '#5c4970',
        hemiGround: '#1a1529',
        floorColor: '#241d38',
        gridColor: '#fcd34d',
        moteColor: '#fef08a',
        gateIdle: '#fbbf24',
        gatePass: '#fef08a',
        staffColor: '#fde68a',
        trailColor: '#f59e0b',
        trailHead: '#fffbeb',
        landmarkPrimary: '#6b5344',
        landmarkSecondary: '#b88a4a',
        landmarkAccent: '#ffd666',
      },
      monument: {
        sky: ['#2b589c', '#6b93c9', '#f5b87a', '#fff0c7'],
        fog: { color: '#dfb897', density: 0.013 },
        keyColor: '#fff9e6',
        rimColor: '#fcd34d',
        hemiSky: '#fff7e0',
        hemiGround: '#b58d70',
        floorColor: '#b8947b',
        gridColor: '#fff2cc',
        moteColor: '#fffbe6',
        gateIdle: '#d97706',
        gatePass: '#fbbf24',
        staffColor: '#fff8db',
        trailColor: '#d97706',
        trailHead: '#fde047',
        landmarkPrimary: '#f2dec2',
        landmarkSecondary: '#e8b36b',
        landmarkAccent: '#ffd166',
      },
    },
  },

  // Stage 5: Cyber Storm Matrix — Neon hex obelisks, high-voltage storm coils, electric plasma sparks
  5: {
    step: 5,
    code: 'matrix',
    icon: '⚡',
    nameKey: 'realm.5.name',
    envTagKey: 'realm.5.tag',
    weather: 'sparks',
    uiAccent: '#7c3aed',
    uiAccent2: '#22d3ee',
    palettes: {
      atelier: {
        sky: ['#09041c', '#1e0b4a', '#0c355c'],
        fog: { color: '#140833', density: 0.024 },
        keyColor: '#d8c4ff',
        rimColor: '#22d3ee',
        hemiSky: '#3b1c7a',
        hemiGround: '#0a051c',
        floorColor: '#13092b',
        gridColor: '#22d3ee',
        moteColor: '#c084fc',
        gateIdle: '#a855f7',
        gatePass: '#22d3ee',
        staffColor: '#c084fc',
        trailColor: '#8b5cf6',
        trailHead: '#22d3ee',
        landmarkPrimary: '#24144a',
        landmarkSecondary: '#3e1f78',
        landmarkAccent: '#22d3ee',
      },
      monument: {
        sky: ['#2b1b63', '#6b47a8', '#a675d1', '#dcd2ff'],
        fog: { color: '#8f6ec2', density: 0.015 },
        keyColor: '#f5edff',
        rimColor: '#38e8ff',
        hemiSky: '#efe6ff',
        hemiGround: '#674b94',
        floorColor: '#6d5199',
        gridColor: '#a5f3fc',
        moteColor: '#e0f2fe',
        gateIdle: '#7c3aed',
        gatePass: '#06b6d4',
        staffColor: '#e9d5ff',
        trailColor: '#7c3aed',
        trailHead: '#22d3ee',
        landmarkPrimary: '#6d4fa8',
        landmarkSecondary: '#473178',
        landmarkAccent: '#38f0ff',
      },
    },
  },

  // Stage 6: Celestial Zenith Sanctum — Grand royal marble & 24K gold colonnade, spinning astrolabes, cosmic starlight
  6: {
    step: 6,
    code: 'sanctum',
    icon: '🌌',
    nameKey: 'realm.6.name',
    envTagKey: 'realm.6.tag',
    weather: 'starlight',
    uiAccent: '#ca8a04',
    uiAccent2: '#e879f9',
    palettes: {
      atelier: {
        sky: ['#040212', '#170a36', '#3b1e54'],
        fog: { color: '#110829', density: 0.019 },
        keyColor: '#ffe7a8',
        rimColor: '#e879f9',
        hemiSky: '#3b2466',
        hemiGround: '#0a051c',
        floorColor: '#120a26',
        gridColor: '#ffd666',
        moteColor: '#ffe89e',
        gateIdle: '#ffd666',
        gatePass: '#5ff5ff',
        staffColor: '#ffd86b',
        trailColor: '#e879f9',
        trailHead: '#ffd86b',
        landmarkPrimary: '#24183d',
        landmarkSecondary: '#c99736',
        landmarkAccent: '#ffd86b',
      },
      monument: {
        sky: ['#1e1b4b', '#5b3c88', '#c7829e', '#fce7b8'],
        fog: { color: '#9c739e', density: 0.013 },
        keyColor: '#fff7e0',
        rimColor: '#ffd666',
        hemiSky: '#fff2d6',
        hemiGround: '#6f5085',
        floorColor: '#6f5585',
        gridColor: '#fde68a',
        moteColor: '#fffbeb',
        gateIdle: '#ca8a04',
        gatePass: '#0891b2',
        staffColor: '#fef3c7',
        trailColor: '#a21caf',
        trailHead: '#fbbf24',
        landmarkPrimary: '#f5ead6',
        landmarkSecondary: '#d9a441',
        landmarkAccent: '#ffd666',
      },
    },
  },
};

export function getStageRealm(step: number | null | undefined): StageRealmDef | null {
  if (!step || step < 1 || step > 6) return null;
  return STAGE_REALMS[step as StageRealmId] ?? null;
}
