// Pure-TS 3+1 Artifact Skin Progression System:
// 1. `white_model`        — Tier 1 (Starter): Humble unadorned white-model paper airplane (最简陋的白模纸飞机)
// 2. `cyber_vanguard`     — Tier 2 (Advanced): Cobalt blueprint & electric vortex vanguard (进阶版酷炫皮肤)
// 3. `royal_zenith`       — Tier 3 (Past-Life Peak): Royal 24K Gold `Pro-Max-Ultra` shown before the protagonist's fall
// 4. `celestial_overdrive`— Tier 4 (Hidden Ultimate): Transcendent astral-cosmos form stronger than the past-life peak!
import type { OrigamiChimeraSpec } from '../spec/types';
import { artifactRecoveryPct, totalStarsOf, type ProgressState } from './index';

export type ArtifactSkinId = 'white_model' | 'cyber_vanguard' | 'royal_zenith' | 'celestial_overdrive';

export interface ArtifactSkinDef {
  id: ArtifactSkinId;
  order: 1 | 2 | 3 | 4;
  hidden: boolean;
  icon: string;
  nameKey: string;
  tierKey: string;
  descKey: string;
  unlockRuleKey: string;
}

export const ARTIFACT_SKINS: readonly ArtifactSkinDef[] = [
  {
    id: 'white_model',
    order: 1,
    hidden: false,
    icon: '📄',
    nameKey: 'skin.white.name',
    tierKey: 'skin.white.tier',
    descKey: 'skin.white.desc',
    unlockRuleKey: 'skin.white.unlock',
  },
  {
    id: 'cyber_vanguard',
    order: 2,
    hidden: false,
    icon: '⚡',
    nameKey: 'skin.vanguard.name',
    tierKey: 'skin.vanguard.tier',
    descKey: 'skin.vanguard.desc',
    unlockRuleKey: 'skin.vanguard.unlock',
  },
  {
    id: 'royal_zenith',
    order: 3,
    hidden: false,
    icon: '👑',
    nameKey: 'skin.royal.name',
    tierKey: 'skin.royal.tier',
    descKey: 'skin.royal.desc',
    unlockRuleKey: 'skin.royal.unlock',
  },
  {
    id: 'celestial_overdrive',
    order: 4,
    hidden: true,
    icon: '🌌',
    nameKey: 'skin.overdrive.name',
    tierKey: 'skin.overdrive.tier',
    descKey: 'skin.overdrive.desc',
    unlockRuleKey: 'skin.overdrive.unlock',
  },
];

export const ARTIFACT_SKIN_IDS: readonly ArtifactSkinId[] = ARTIFACT_SKINS.map((s) => s.id);

export function getArtifactSkin(id: ArtifactSkinId): ArtifactSkinDef {
  return ARTIFACT_SKINS.find((s) => s.id === id) ?? ARTIFACT_SKINS[0]!;
}

/** Determines whether a given restoration skin tier is unlocked for `state`. */
export function isArtifactSkinUnlocked(state: ProgressState, id: ArtifactSkinId): boolean {
  if (id === 'white_model') return true;
  if (state.teacherUnlockAll) return true;
  const cleared = Object.values(state.missionStars).filter((s) => s >= 1).length;
  const stars = totalStarsOf(state);
  const recovery = artifactRecoveryPct(state);
  switch (id) {
    case 'cyber_vanguard':
      return cleared >= 2 || stars >= 5 || recovery >= 30;
    case 'royal_zenith':
      return cleared >= 5 || (state.missionStars['m6-royal-master'] ?? 0) >= 1 || recovery >= 80;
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
