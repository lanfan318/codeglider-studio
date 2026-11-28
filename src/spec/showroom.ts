// Pure-TS Artifact Skin Showroom catalogue:
// Features the 3 progressive Restoration Skins + 1 Secret Transcendent Overdrive Skin (stronger than the
// past-life peak!), plus the F-grade crash anti-example. Every skin is backed by authentic code through buildSpec().
import { getPreset } from '../presets/index';
import { applySkinAppearance, isArtifactSkinUnlocked, partsOnSpec, type ArtifactSkinId, type ProgressState } from '../progression/index';
import { buildSpec } from './index';
import type { Language, OrigamiChimeraSpec } from './types';

export interface ShowroomSkin {
  id: string;
  displayOrder: number;
  tier: 'mythic_hidden' | 'legend' | 'epic' | 'starter' | 'hazard';
  skinMode: ArtifactSkinId | null;
  hidden?: boolean;
  nameKey: string;
  tierKey: string;
  taglineKey: string;
  unlockWayKey: string;
  language: Language;
  code: string;
}

const WHITE_MODEL_STARTER_CODE = `"""Tier 1 Starter: Minimalist White-Model Paper Glider."""
def glide_ratio(lift: float, drag: float) -> float:
    if drag <= 0:
        return 0.0
    return lift / drag


def check_launch(speed: float) -> bool:
    if speed < 3.0:
        return False
    return glide_ratio(speed * 1.4, 1.2) > 1.0
`;

const CELESTIAL_OVERDRIVE_CODE = `"""Hidden Tier 4: Celestial Astral Overdrive (Transcending Past-Life Pro-Max-Ultra)."""
from dataclasses import dataclass
import logging

LOGGER = logging.getLogger(__name__)
MAX_ASTRAL_MACH = 9.6


@dataclass(frozen=True)
class AstralTelemetry:
    """Immutable flight state for the transcendent fourth-form artifact."""

    pilot: str
    altitude_km: float
    shield_flux: float

    def stabilized_lift(self) -> float:
        """Compute sovereign lift-to-drag amplification."""
        if self.altitude_km <= 0.0:
            return 1.0
        return round(self.altitude_km * self.shield_flux, 3)


def parse_astral_stream(frames: list[str]) -> list[AstralTelemetry]:
    """Validate incoming star-gate packets with fault-isolated logging."""
    clean: list[AstralTelemetry] = []
    for raw in frames:
        try:
            alt_text, flux_text = raw.split(":")
            alt = float(alt_text)
            flux = float(flux_text)
        except ValueError as err:
            LOGGER.warning("discarded malformed astral frame %r: %s", raw, err)
            continue
        if 0.0 < alt <= 120.0 and 0.0 < flux <= MAX_ASTRAL_MACH:
            clean.append(AstralTelemetry(pilot="Grandmaster", altitude_km=alt, shield_flux=flux))
    return clean


def verify_overdrive_core() -> None:
    """Self-test suite igniting the twin astral fuel pods."""
    sample = parse_astral_stream(["12.5:2.0", "bad", "20.0:3.5"])
    assert len(sample) == 2
    assert sample[0].stabilized_lift() == 25.0
    assert sample[1].stabilized_lift() == 70.0


if __name__ == "__main__":
    verify_overdrive_core()
`;

// Note: `SHOWROOM_SKINS[0]` remains Grade S (`royal-crown`) for test compatibility, while UI sorts by `displayOrder` (1 -> 2 -> 3 -> 4 Hidden -> 5).
export const SHOWROOM_SKINS: readonly ShowroomSkin[] = [
  {
    id: 'royal-crown',
    displayOrder: 3,
    tier: 'legend',
    skinMode: 'royal_zenith',
    nameKey: 'skin.royal.name',
    tierKey: 'skin.royal.tier',
    taglineKey: 'skin.royal.desc',
    unlockWayKey: 'skin.royal.unlock',
    language: 'python',
    code: getPreset('royal-oop')!.code,
  },
  {
    id: 'white-model',
    displayOrder: 1,
    tier: 'starter',
    skinMode: 'white_model',
    nameKey: 'skin.white.name',
    tierKey: 'skin.white.tier',
    taglineKey: 'skin.white.desc',
    unlockWayKey: 'skin.white.unlock',
    language: 'python',
    code: WHITE_MODEL_STARTER_CODE,
  },
  {
    id: 'vortex-phantom',
    displayOrder: 2,
    tier: 'epic',
    skinMode: 'cyber_vanguard',
    nameKey: 'skin.vanguard.name',
    tierKey: 'skin.vanguard.tier',
    taglineKey: 'skin.vanguard.desc',
    unlockWayKey: 'skin.vanguard.unlock',
    language: 'typescript',
    code: getPreset('vortex-async')!.code,
  },
  {
    id: 'celestial-overdrive',
    displayOrder: 4,
    tier: 'mythic_hidden',
    skinMode: 'celestial_overdrive',
    hidden: true,
    nameKey: 'skin.overdrive.name',
    tierKey: 'skin.overdrive.tier',
    taglineKey: 'skin.overdrive.desc',
    unlockWayKey: 'skin.overdrive.unlock',
    language: 'python',
    code: CELESTIAL_OVERDRIVE_CODE,
  },
  {
    id: 'chaos-wreck',
    displayOrder: 5,
    tier: 'hazard',
    skinMode: null,
    nameKey: 'showroom.skin.chaos.name',
    tierKey: 'showroom.tier.hazard',
    taglineKey: 'showroom.skin.chaos.tag',
    unlockWayKey: 'showroom.skin.chaos.unlock',
    language: 'python',
    code: getPreset('spaghetti-script')!.code,
  },
];

export function orderedShowroomSkins(): ShowroomSkin[] {
  return [...SHOWROOM_SKINS].sort((a, b) => a.displayOrder - b.displayOrder);
}

export function getShowroomSkin(id: string): ShowroomSkin {
  return SHOWROOM_SKINS.find((s) => s.id === id) ?? SHOWROOM_SKINS[0]!;
}

export function buildShowroomSpec(skin: ShowroomSkin): OrigamiChimeraSpec {
  const raw = buildSpec(skin.code, { language: skin.language });
  if (skin.skinMode) return applySkinAppearance(raw, skin.skinMode);
  return { ...raw, appearance: raw.base };
}

/** Checks unlock status & blueprint progress for a Showroom skin. */
export function skinUnlockProgress(
  spec: OrigamiChimeraSpec,
  progress: ProgressState,
  skinMode?: ArtifactSkinId | null,
): { owned: number; total: number; full: boolean } {
  const req = partsOnSpec(spec);
  const set = new Set(progress.parts);
  const owned = req.filter((id) => set.has(id)).length;
  const full = skinMode ? isArtifactSkinUnlocked(progress, skinMode) : owned >= req.length;
  return { owned, total: req.length, full };
}
