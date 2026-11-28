// Pure-TS 6-Stage <-> 6-Skin 1:1 Aligned Artifact Skin Evolution System:
// 1. `white_model`         — Stage 1 (Starter): Plain hand-folded white-model paper airplane (素白初胎)
// 2. `emerald_tempest`     — Stage 2 (Canyon): Twin ducted-turbofan emerald racer (翠风疾翼)
// 3. `glacial_mach`        — Stage 3 (Glacier): Frosted crystal Mach interceptor (霜刃音爆)
// 4. `cyber_vanguard`      — Stage 4 (Cloudsea): Cobalt blueprint twin-jet stealth fighter (苍蓝破阵)
// 5. `royal_zenith`        — Stage 5 (Matrix): Past-life peak 24K Royal Gold `Pro-Max-Ultra` (皇家鎏金)
// 6. `celestial_overdrive` — Stage 6 (Sanctum, Hidden): Transcendent 6-bit-wing starcraft (太虚星穹 ∞)
import type { OrigamiChimeraSpec } from '../spec/types';
import { artifactRecoveryPct, totalStarsOf, type ProgressState } from './index';

export type ArtifactSkinId =
  | 'white_model'
  | 'emerald_tempest'
  | 'glacial_mach'
  | 'cyber_vanguard'
  | 'royal_zenith'
  | 'celestial_overdrive';

export interface ArtifactSkinDef {
  id: ArtifactSkinId;
  order: 1 | 2 | 3 | 4 | 5 | 6;
  stageStep: 1 | 2 | 3 | 4 | 5 | 6;
  hidden: boolean;
  icon: string;
  nameKey: string;
  shortKey: string;
  tierKey: string;
  descKey: string;
  unlockRuleKey: string;
}

export const ARTIFACT_SKINS: readonly ArtifactSkinDef[] = [
  {
    id: 'white_model',
    order: 1,
    stageStep: 1,
    hidden: false,
    icon: '📄',
    nameKey: 'skin.white.name',
    shortKey: 'skin.white.short',
    tierKey: 'skin.white.tier',
    descKey: 'skin.white.desc',
    unlockRuleKey: 'skin.white.unlock',
  },
  {
    id: 'emerald_tempest',
    order: 2,
    stageStep: 2,
    hidden: false,
    icon: '🌪',
    nameKey: 'skin.emerald.name',
    shortKey: 'skin.emerald.short',
    tierKey: 'skin.emerald.tier',
    descKey: 'skin.emerald.desc',
    unlockRuleKey: 'skin.emerald.unlock',
  },
  {
    id: 'glacial_mach',
    order: 3,
    stageStep: 3,
    hidden: false,
    icon: '❄️',
    nameKey: 'skin.glacial.name',
    shortKey: 'skin.glacial.short',
    tierKey: 'skin.glacial.tier',
    descKey: 'skin.glacial.desc',
    unlockRuleKey: 'skin.glacial.unlock',
  },
  {
    id: 'cyber_vanguard',
    order: 4,
    stageStep: 4,
    hidden: false,
    icon: '⚡',
    nameKey: 'skin.vanguard.name',
    shortKey: 'skin.vanguard.short',
    tierKey: 'skin.vanguard.tier',
    descKey: 'skin.vanguard.desc',
    unlockRuleKey: 'skin.vanguard.unlock',
  },
  {
    id: 'royal_zenith',
    order: 5,
    stageStep: 5,
    hidden: false,
    icon: '👑',
    nameKey: 'skin.royal.name',
    shortKey: 'skin.royal.short',
    tierKey: 'skin.royal.tier',
    descKey: 'skin.royal.desc',
    unlockRuleKey: 'skin.royal.unlock',
  },
  {
    id: 'celestial_overdrive',
    order: 6,
    stageStep: 6,
    hidden: true,
    icon: '🌌',
    nameKey: 'skin.overdrive.name',
    shortKey: 'skin.overdrive.short',
    tierKey: 'skin.overdrive.tier',
    descKey: 'skin.overdrive.desc',
    unlockRuleKey: 'skin.overdrive.unlock',
  },
];

export const ARTIFACT_SKIN_IDS: readonly ArtifactSkinId[] = ARTIFACT_SKINS.map((s) => s.id);

export function getArtifactSkin(id: ArtifactSkinId): ArtifactSkinDef {
  return ARTIFACT_SKINS.find((s) => s.id === id) ?? ARTIFACT_SKINS[0]!;
}

export function skinForStageStep(step: 1 | 2 | 3 | 4 | 5 | 6): ArtifactSkinDef {
  return ARTIFACT_SKINS.find((s) => s.stageStep === step) ?? ARTIFACT_SKINS[0]!;
}

/** Strict 1-to-1 progression: clearing Stage N immediately awakens Skin N+1, culminating in Hidden Skin 6 on Stage 6! */
export function isArtifactSkinUnlocked(state: ProgressState, id: ArtifactSkinId): boolean {
  if (id === 'white_model') return true;
  if (state.teacherUnlockAll) return true;
  const cleared = Object.values(state.missionStars).filter((s) => s >= 1).length;
  const stars = totalStarsOf(state);
  const recovery = artifactRecoveryPct(state);
  switch (id) {
    case 'emerald_tempest':
      return cleared >= 1 || stars >= 2 || recovery >= 15;
    case 'glacial_mach':
      return cleared >= 2 || stars >= 5 || recovery >= 32;
    case 'cyber_vanguard':
      return cleared >= 3 || stars >= 8 || recovery >= 50;
    case 'royal_zenith':
      return cleared >= 4 || stars >= 11 || recovery >= 70;
    case 'celestial_overdrive':
      return (cleared >= 6 && ((state.missionStars['m6-royal-master'] ?? 0) >= 3 || stars >= 15)) || recovery >= 100;
  }
}

export function unlockedSkinsOf(state: ProgressState): ArtifactSkinId[] {
  return ARTIFACT_SKINS.filter((s) => isArtifactSkinUnlocked(state, s.id)).map((s) => s.id);
}

export function highestUnlockedSkin(state: ProgressState): ArtifactSkinId {
  const unlocked = unlockedSkinsOf(state);
  return unlocked[unlocked.length - 1] ?? 'white_model';
}

export function activeSkinOf(state: ProgressState): ArtifactSkinId {
  if (state.equippedSkin && isArtifactSkinUnlocked(state, state.equippedSkin)) {
    return state.equippedSkin;
  }
  return highestUnlockedSkin(state);
}

/**
 * Projects the active restoration skin onto `spec.appearance` ONLY (never mutating `spec.base`,
 * preserving 100% honest code scoring, flight aerodynamics, and A4 crease truth).
 */
export function applySkinAppearance(spec: OrigamiChimeraSpec, skinId: ArtifactSkinId): OrigamiChimeraSpec {
  const b = spec.base;
  switch (skinId) {
    case 'white_model':
      return {
        ...spec,
        appearance: {
          ...b,
          paper: { ...b.paper, variant: 'ivory_gold', foil: 0, tint: null },
        },
      };
    case 'emerald_tempest':
      return {
        ...spec,
        appearance: {
          ...b,
          nose: b.nose.variant === 'crushed' ? b.nose : { ...b.nose, variant: 'ogive', crumple: 0 },
          tail: b.tail.variant === 'torn_tail' ? b.tail : { ...b.tail, variant: 'twin_fin' },
          paper: { ...b.paper, variant: 'ivory_gold', foil: 0.45, tint: 'jade' },
          aeroFx: { ...b.aeroFx, trailStyle: b.aeroFx.trailStyle === 'glitch_smoke' ? 'glitch_smoke' : 'gold_notes' },
        },
      };
    case 'glacial_mach':
      return {
        ...spec,
        appearance: {
          ...b,
          nose: b.nose.variant === 'crushed' ? b.nose : { ...b.nose, variant: 'needle', crumple: 0 },
          wings: b.wings.variant === 'ragged_scrap' ? b.wings : { ...b.wings, variant: 'supersonic_dart', damage: 0 },
          tail: b.tail.variant === 'torn_tail' ? b.tail : { ...b.tail, variant: 'single_fin' },
          paper: { ...b.paper, variant: 'cobalt_blueprint', foil: 0.7, tint: 'sky' },
          aeroFx: { ...b.aeroFx, trailStyle: b.aeroFx.trailStyle === 'glitch_smoke' ? 'glitch_smoke' : 'tesla_vortex' },
        },
      };
    case 'cyber_vanguard':
      return {
        ...spec,
        appearance: {
          ...b,
          tail:
            b.tail.variant === 'torn_tail'
              ? b.tail
              : {
                  ...b.tail,
                  variant: 'vortex_canard',
                  canard: b.tail.canard ?? { span: 0.12, sweepDeg: 50, incidenceDeg: 3 },
                },
          paper: { ...b.paper, variant: 'cobalt_blueprint', tint: 'sky' },
          aeroFx: { ...b.aeroFx, trailStyle: b.aeroFx.trailStyle === 'glitch_smoke' ? 'glitch_smoke' : 'tesla_vortex' },
        },
      };
    case 'royal_zenith':
      return {
        ...spec,
        appearance: {
          ...b,
          nose: b.nose.variant === 'crushed' ? b.nose : { ...b.nose, variant: 'needle', crumple: 0 },
          wings: b.wings.variant === 'ragged_scrap' ? b.wings : { ...b.wings, variant: 'royal_glider', damage: 0 },
          tail: b.tail.variant === 'torn_tail' ? b.tail : { ...b.tail, variant: 'twin_fin' },
          paper: { ...b.paper, variant: 'ivory_gold', foil: 1, tint: 'gold' },
          aeroFx: { ...b.aeroFx, trailStyle: b.aeroFx.trailStyle === 'glitch_smoke' ? 'glitch_smoke' : 'gold_notes' },
        },
      };
    case 'celestial_overdrive': {
      const hasShield = b.hardware.items.some((i) => i.kind === 'hex_shield');
      const hasCrest = b.hardware.items.some((i) => i.kind === 'gold_crest');
      const hasPod = b.hardware.items.some((i) => i.kind === 'fuel_pod');
      const extraItems = [...b.hardware.items.filter((i) => i.polarity > 0 || i.kind === 'paperclip')];
      if (!hasShield) {
        extraItems.push({
          id: 'overdrive-shield',
          kind: 'hex_shield',
          polarity: 1,
          findingKeys: [],
          count: 1,
          slot: 'nose',
          uv: [0.5, 0.08],
          mass: 0,
          drag: 0,
          detachable: false,
          labelKey: 'hardware.hex_shield.label',
        });
      }
      if (!hasCrest) {
        extraItems.push({
          id: 'overdrive-crest',
          kind: 'gold_crest',
          polarity: 1,
          findingKeys: [],
          count: 1,
          slot: 'tail',
          uv: [0.5, 0.84],
          mass: 0,
          drag: 0,
          detachable: false,
          labelKey: 'hardware.gold_crest.label',
        });
      }
      if (!hasPod) {
        extraItems.push({
          id: 'overdrive-pod',
          kind: 'fuel_pod',
          polarity: 1,
          findingKeys: [],
          count: 1,
          slot: 'belly',
          uv: [0.5, 0.55],
          mass: 0,
          drag: 0,
          detachable: false,
          labelKey: 'hardware.fuel_pod.label',
        });
      }
      return {
        ...spec,
        appearance: {
          ...b,
          nose: b.nose.variant === 'crushed' ? b.nose : { ...b.nose, variant: 'needle', crumple: 0 },
          wings:
            b.wings.variant === 'ragged_scrap'
              ? b.wings
              : { ...b.wings, variant: 'fractal_batwing', fractalDepth: 2, damage: 0 },
          tail: b.tail.variant === 'torn_tail' ? b.tail : { ...b.tail, variant: 'twin_fin' },
          paper: { ...b.paper, variant: 'obsidian_copper', foil: 1, crumple: 0, stain: 0, tint: null },
          hardware: { items: extraItems.slice(0, 6), overflow: 0 },
          aeroFx: { ...b.aeroFx, trailStyle: 'gold_notes' },
        },
      };
    }
  }
}
