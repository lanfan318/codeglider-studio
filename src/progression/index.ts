// Pure-TS Hangar Progression, 23-part Blueprint Collection, 8 Achievements & 5 Pilot Ranks.
// Zero DOM dependencies (storage persistence is passed in as plain JSON strings).
import { NOSE_VARIANTS, PAPER_VARIANTS, TAIL_VARIANTS, TRAIL_STYLES, WING_VARIANTS, type OrigamiChimeraSpec } from '../spec/types';
import { ARTIFACT_SKIN_IDS, type ArtifactSkinId } from './skins';

export * from './skins';

export interface CollectibleDef {
  id: string;
  category: 'nose' | 'wings' | 'tail' | 'paper' | 'aeroFx' | 'gear';
  variant: string;
  nameKey: string;
  unlockKey: string;
}

export const ALL_COLLECTIBLES: readonly CollectibleDef[] = [
  ...NOSE_VARIANTS.map((v) => ({ id: `nose:${v}`, category: 'nose' as const, variant: v, nameKey: `module.nose.${v}.name`, unlockKey: `unlock.nose.${v}` })),
  ...WING_VARIANTS.map((v) => ({ id: `wings:${v}`, category: 'wings' as const, variant: v, nameKey: `module.wings.${v}.name`, unlockKey: `unlock.wings.${v}` })),
  ...TAIL_VARIANTS.map((v) => ({ id: `tail:${v}`, category: 'tail' as const, variant: v, nameKey: `module.tail.${v}.name`, unlockKey: `unlock.tail.${v}` })),
  ...PAPER_VARIANTS.map((v) => ({ id: `paper:${v}`, category: 'paper' as const, variant: v, nameKey: `module.paper.${v}.name`, unlockKey: `unlock.paper.${v}` })),
  ...TRAIL_STYLES.map((v) => ({ id: `aeroFx:${v}`, category: 'aeroFx' as const, variant: v, nameKey: `module.aeroFx.${v}.name`, unlockKey: `unlock.aeroFx.${v}` })),
  ...(['hex_shield', 'gold_crest', 'fuel_pod'] as const).map((k) => ({
    id: `gear:${k}`,
    category: 'gear' as const,
    variant: k,
    nameKey: `hardware.${k}.label`,
    unlockKey: `unlock.hardware.${k}`,
  })),
];

export type AchievementId =
  | 'first_flight'
  | 'unclipper'
  | 'ghost_buster'
  | 'chimera_weaver'
  | 'shield_forger'
  | 'trinity_crown'
  | 'academy_graduate'
  | 'academy_ace';

export interface AchievementDef {
  id: AchievementId;
  icon: string;
  titleKey: string;
  descKey: string;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 'first_flight', icon: '🛫', titleKey: 'ach.first_flight.title', descKey: 'ach.first_flight.desc' },
  { id: 'unclipper', icon: '📎', titleKey: 'ach.unclipper.title', descKey: 'ach.unclipper.desc' },
  { id: 'ghost_buster', icon: '⚡', titleKey: 'ach.ghost_buster.title', descKey: 'ach.ghost_buster.desc' },
  { id: 'chimera_weaver', icon: '🧬', titleKey: 'ach.chimera_weaver.title', descKey: 'ach.chimera_weaver.desc' },
  { id: 'shield_forger', icon: '🛡', titleKey: 'ach.shield_forger.title', descKey: 'ach.shield_forger.desc' },
  { id: 'trinity_crown', icon: '👑', titleKey: 'ach.trinity_crown.title', descKey: 'ach.trinity_crown.desc' },
  { id: 'academy_graduate', icon: '🎓', titleKey: 'ach.academy_graduate.title', descKey: 'ach.academy_graduate.desc' },
  { id: 'academy_ace', icon: '🌟', titleKey: 'ach.academy_ace.title', descKey: 'ach.academy_ace.desc' },
];

export type PilotRankId = 'novice' | 'cadet' | 'engineer' | 'captain' | 'legend';

export interface PilotRank {
  id: PilotRankId;
  icon: string;
  titleKey: string;
  minPoints: number;
  nextPoints: number | null;
}

export const PILOT_RANKS: readonly PilotRank[] = [
  { id: 'novice', icon: '📄', titleKey: 'rank.novice', minPoints: 0, nextPoints: 10 },
  { id: 'cadet', icon: '✈️', titleKey: 'rank.cadet', minPoints: 10, nextPoints: 24 },
  { id: 'engineer', icon: '⚙️', titleKey: 'rank.engineer', minPoints: 24, nextPoints: 42 },
  { id: 'captain', icon: '🏅', titleKey: 'rank.captain', minPoints: 42, nextPoints: 62 },
  { id: 'legend', icon: '👑', titleKey: 'rank.legend', minPoints: 62, nextPoints: null },
];

export interface ProgressState {
  version: 1;
  pilotName: string;
  equippedSkin: ArtifactSkinId | null;
  parts: string[];
  achievements: AchievementId[];
  missionStars: Record<string, 0 | 1 | 2 | 3>;
  missionAssistsUsed: Record<string, number>;
  bestDistanceM: number;
  flightsCompleted: number;
  teacherUnlockAll: boolean;
  prologueDone?: boolean;
  tutorialDone?: boolean;
}

export interface ProgressDelta {
  newParts: CollectibleDef[];
  newAchievements: AchievementDef[];
  newStars: number;
  rankUp: PilotRank | null;
}

/** Sanitizes a player/grandmaster display name (collapses whitespace, strips control chars, caps at 16 code points). */
export function sanitizePilotName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return [...cleaned].slice(0, 16).join('');
}

export function emptyProgress(): ProgressState {
  return {
    version: 1,
    pilotName: '',
    equippedSkin: null,
    parts: [],
    achievements: [],
    missionStars: {},
    missionAssistsUsed: {},
    bestDistanceM: 0,
    flightsCompleted: 0,
    teacherUnlockAll: false,
    prologueDone: false,
    tutorialDone: false,
  };
}

export function parseProgress(raw: string | null | undefined): ProgressState {
  if (!raw) return emptyProgress();
  try {
    const p = JSON.parse(raw) as Partial<ProgressState>;
    if (!p || typeof p !== 'object') return emptyProgress();
    const validPartIds = new Set(ALL_COLLECTIBLES.map((c) => c.id));
    const validAchIds = new Set(ACHIEVEMENTS.map((a) => a.id));
    const stars: Record<string, 0 | 1 | 2 | 3> = {};
    if (p.missionStars && typeof p.missionStars === 'object') {
      for (const [k, v] of Object.entries(p.missionStars)) {
        if (v === 1 || v === 2 || v === 3) stars[k] = v;
      }
    }
    const assists: Record<string, number> = {};
    if (p.missionAssistsUsed && typeof p.missionAssistsUsed === 'object') {
      for (const [k, v] of Object.entries(p.missionAssistsUsed)) {
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) assists[k] = Math.min(3, Math.floor(v));
      }
    }
    const eqSkin =
      typeof p.equippedSkin === 'string' && (ARTIFACT_SKIN_IDS as readonly string[]).includes(p.equippedSkin)
        ? (p.equippedSkin as ArtifactSkinId)
        : null;
    return {
      version: 1,
      pilotName: sanitizePilotName(p.pilotName),
      equippedSkin: eqSkin,
      parts: Array.isArray(p.parts) ? p.parts.filter((x): x is string => typeof x === 'string' && validPartIds.has(x)) : [],
      achievements: Array.isArray(p.achievements) ? p.achievements.filter((x): x is AchievementId => typeof x === 'string' && validAchIds.has(x as AchievementId)) : [],
      missionStars: stars,
      missionAssistsUsed: assists,
      bestDistanceM: typeof p.bestDistanceM === 'number' && Number.isFinite(p.bestDistanceM) ? Math.max(0, p.bestDistanceM) : 0,
      flightsCompleted: typeof p.flightsCompleted === 'number' && Number.isFinite(p.flightsCompleted) ? Math.max(0, Math.floor(p.flightsCompleted)) : 0,
      teacherUnlockAll: !!p.teacherUnlockAll,
      prologueDone: !!p.prologueDone,
      tutorialDone: !!p.tutorialDone,
    };
  } catch {
    return emptyProgress();
  }
}

export function totalStarsOf(state: ProgressState): number {
  return Object.values(state.missionStars).reduce<number>((a, b) => a + b, 0);
}

/** Computes `0..100` % recovery of the player's legendary `Pro-Max-Ultra` glider across the 6 stages & 23 blueprints. */
export function artifactRecoveryPct(state: ProgressState): number {
  const clearedStages = Object.values(state.missionStars).filter((s) => s >= 1).length;
  const stars = totalStarsOf(state);
  if (stars >= 18 || (clearedStages >= 6 && (state.missionStars['m6-royal-master'] ?? 0) >= 2)) return 100;
  const extraParts = Math.max(0, state.parts.length - 5);
  if (clearedStages === 0 && stars === 0 && extraParts === 0) return 0;
  const raw = clearedStages * 10 + stars * 1.5 + extraParts * 0.72;
  return Math.min(99, Math.max(1, Math.round(raw)));
}

export function progressPointsOf(state: ProgressState): number {
  return state.parts.length + totalStarsOf(state) * 2 + state.achievements.length * 3;
}

export function rankOf(state: ProgressState): PilotRank {
  const pts = progressPointsOf(state);
  let best = PILOT_RANKS[0]!;
  for (const r of PILOT_RANKS) if (pts >= r.minPoints) best = r;
  return best;
}

/** Collects the part IDs present on a spec's true `base` modules. */
export function partsOnSpec(spec: Pick<OrigamiChimeraSpec, 'base'>): string[] {
  const b = spec.base;
  const ids = [
    `nose:${b.nose.variant}`,
    `wings:${b.wings.variant}`,
    `tail:${b.tail.variant}`,
    `paper:${b.paper.variant}`,
    `aeroFx:${b.aeroFx.trailStyle}`,
  ];
  for (const it of b.hardware.items) {
    if (it.kind === 'hex_shield' || it.kind === 'gold_crest' || it.kind === 'fuel_pod') ids.push(`gear:${it.kind}`);
  }
  return ids;
}

/** Detects whether a glider genuinely mixes >= 3 distinct archetype bloodlines. */
export function isTrueChimera(spec: Pick<OrigamiChimeraSpec, 'base'>): boolean {
  const b = spec.base;
  const lineages = new Set<string>();
  lineages.add(b.wings.variant === 'royal_glider' ? 'royal' : b.wings.variant === 'supersonic_dart' ? 'vortex' : b.wings.variant === 'fractal_batwing' ? 'fractal' : 'scrap');
  lineages.add(b.paper.variant === 'ivory_gold' ? 'royal' : b.paper.variant === 'cobalt_blueprint' ? 'vortex' : b.paper.variant === 'obsidian_copper' ? 'fractal' : 'scrap');
  lineages.add(b.tail.variant === 'twin_fin' ? 'royal' : b.tail.variant === 'vortex_canard' ? 'vortex' : b.tail.variant === 'single_fin' ? 'neutral' : 'scrap');
  lineages.add(b.nose.variant === 'needle' ? 'royal' : b.nose.variant === 'ogive' ? 'vortex' : b.nose.variant === 'blunt' ? 'heavy' : 'scrap');
  return lineages.size >= 3;
}

/** Stamps earned parts, mission stars and achievements; mutates `state` and returns newly unlocked items. */
export function recordEvent(
  state: ProgressState,
  ev: {
    spec: OrigamiChimeraSpec;
    landedFlight?: { crashed: boolean; distanceM: number; ghostDelta: number | null };
    detachedHardware?: boolean;
    missionResult?: { missionId: string; stars: 0 | 1 | 2 | 3; totalMissions: number };
  },
): ProgressDelta {
  const prevRank = rankOf(state);
  const newParts: CollectibleDef[] = [];
  const newAchievements: AchievementDef[] = [];
  let newStars = 0;

  const unlockPart = (id: string): void => {
    if (state.parts.includes(id)) return;
    const def = ALL_COLLECTIBLES.find((c) => c.id === id);
    if (!def) return;
    state.parts.push(id);
    newParts.push(def);
  };
  const unlockAch = (id: AchievementId): void => {
    if (state.achievements.includes(id)) return;
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return;
    state.achievements.push(id);
    newAchievements.push(def);
  };

  for (const id of partsOnSpec(ev.spec)) unlockPart(id);

  if (ev.detachedHardware) unlockAch('unclipper');
  if (ev.spec.base.hardware.items.some((i) => i.kind === 'hex_shield')) unlockAch('shield_forger');

  if (ev.landedFlight) {
    state.flightsCompleted += 1;
    if (ev.landedFlight.distanceM > state.bestDistanceM) state.bestDistanceM = Math.round(ev.landedFlight.distanceM * 10) / 10;
    if (!ev.landedFlight.crashed) {
      unlockAch('first_flight');
      if (isTrueChimera(ev.spec)) unlockAch('chimera_weaver');
      const hw = ev.spec.base.hardware.items;
      if (hw.some((i) => i.kind === 'hex_shield') && hw.some((i) => i.kind === 'gold_crest') && hw.some((i) => i.kind === 'fuel_pod')) {
        unlockAch('trinity_crown');
      }
    }
    if (ev.landedFlight.ghostDelta !== null && ev.landedFlight.ghostDelta >= 100) {
      unlockAch('ghost_buster');
    }
  }

  if (ev.missionResult && ev.missionResult.stars > 0) {
    const prev = state.missionStars[ev.missionResult.missionId] ?? 0;
    if (ev.missionResult.stars > prev) {
      newStars = ev.missionResult.stars - prev;
      state.missionStars[ev.missionResult.missionId] = ev.missionResult.stars;
    }
    const cleared = Object.values(state.missionStars).filter((s) => s >= 1).length;
    if (cleared >= ev.missionResult.totalMissions) unlockAch('academy_graduate');
    if (totalStarsOf(state) >= ev.missionResult.totalMissions * 3) unlockAch('academy_ace');
  }

  const nextRank = rankOf(state);
  return {
    newParts,
    newAchievements,
    newStars,
    rankUp: nextRank.id !== prevRank.id ? nextRank : null,
  };
}
