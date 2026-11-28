// Pure-TS Artifact Skin Showroom catalogue:
// Features all 6 Stage-Aligned Artifact Evolution Skins (1:1 parity with the 6 Academy Stages!),
// plus the F-grade crash anti-example (`chaos-wreck`) retained for test & anti-pattern verification.
import { getPreset } from '../presets/index';
import { applySkinAppearance, isArtifactSkinUnlocked, partsOnSpec, type ArtifactSkinId, type ProgressState } from '../progression/index';
import { buildSpec } from './index';
import type { Language, OrigamiChimeraSpec } from './types';

export interface ShowroomSkin {
  id: string;
  displayOrder: number;
  tier: 'mythic_hidden' | 'legend' | 'epic' | 'rare' | 'uncommon' | 'starter' | 'hazard';
  skinMode: ArtifactSkinId | null;
  hidden?: boolean;
  nameKey: string;
  tierKey: string;
  taglineKey: string;
  unlockWayKey: string;
  language: Language;
  code: string;
}

const WHITE_MODEL_STARTER_CODE = `def glide_ratio(lift, drag):
    if drag <= 0:
        return 0
    return lift / drag


def check_launch(speed, wind):
    if speed > 2:
        if wind >= 0:
            if speed > wind:
                return glide_ratio(speed * 1.3, 1.2) > 1
    return False
`;

const EMERALD_TEMPEST_CODE = `"""Skin 2 · Emerald Tempest: Canyon Twin-Fan Wind Stabilizer."""
MAX_GUST = 42.0
RUDDER_GAIN = 0.35
BASE_RPM = 1200.0
RPM_PER_MPS = 180.0
TRIM_RPM_GAIN = 25.0


def stabilize_yaw(crosswind: float, rudder_gain: float) -> float:
    """Compute counter-rudder torque to neutralize canyon shear."""
    clamped = max(-MAX_GUST, min(MAX_GUST, crosswind))
    return round(-clamped * rudder_gain, 3)


def compute_fan_rpm(airspeed: float, gust: float) -> list[float]:
    """Balance left and right ducted turbofans against lateral wind."""
    trim = stabilize_yaw(gust, RUDDER_GAIN)
    base = max(BASE_RPM, airspeed * RPM_PER_MPS)
    return [round(base - trim * TRIM_RPM_GAIN, 1), round(base + trim * TRIM_RPM_GAIN, 1)]
`;

const GLACIAL_MACH_CODE = `"""Skin 3 · Glacial Mach: Guard-Clause Supersonic Ice Interceptor."""
MACH_ONE_MPS = 340.3
MIN_SOUND_MPS = 280.0
TEMP_SOUND_SLOPE = 0.6
MIN_ALTITUDE_M = 80.0
MAX_FROST_TEMP_C = 15.0
TARGET_MACH = 1.15


def mach_number(speed_mps: float, temp_c: float) -> float:
    """Compute local Mach ratio corrected for sub-zero glacier air."""
    if speed_mps <= 0.0:
        return 0.0
    sound_speed = max(MIN_SOUND_MPS, MACH_ONE_MPS + temp_c * TEMP_SOUND_SLOPE)
    return round(speed_mps / sound_speed, 3)


def can_break_barrier(speed_mps: float, altitude_m: float, temp_c: float) -> bool:
    """Guard-clause safety check for supersonic cryo-tunnel entry."""
    if altitude_m < MIN_ALTITUDE_M:
        return False
    if temp_c > MAX_FROST_TEMP_C:
        return False
    return mach_number(speed_mps, temp_c) >= TARGET_MACH
`;

const CELESTIAL_OVERDRIVE_CODE = `"""Skin 6 (Hidden) · Celestial Overdrive: Transcending Past-Life Pro-Max-Ultra."""
from dataclasses import dataclass
import logging

LOGGER = logging.getLogger(__name__)
MAX_ASTRAL_MACH = 9.6


@dataclass(frozen=True)
class AstralTelemetry:
    """Immutable flight state for the transcendent sixth-form artifact."""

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
    """Self-test suite igniting the astral propulsion array."""
    sample = parse_astral_stream(["12.5:2.0", "bad", "20.0:3.5"])
    assert len(sample) == 2
    assert sample[0].stabilized_lift() == 25.0
    assert sample[1].stabilized_lift() == 70.0


if __name__ == "__main__":
    verify_overdrive_core()
`;

// Note: `SHOWROOM_SKINS[0]` remains Grade S (`royal-crown`) for test & prologue compatibility,
// while UI sorts the 6 aligned evolution skins by `displayOrder` (1 -> 2 -> 3 -> 4 -> 5 -> 6).
export const SHOWROOM_SKINS: readonly ShowroomSkin[] = [
  {
    id: 'royal-crown',
    displayOrder: 5,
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
    id: 'emerald-tempest',
    displayOrder: 2,
    tier: 'uncommon',
    skinMode: 'emerald_tempest',
    nameKey: 'skin.emerald.name',
    tierKey: 'skin.emerald.tier',
    taglineKey: 'skin.emerald.desc',
    unlockWayKey: 'skin.emerald.unlock',
    language: 'python',
    code: EMERALD_TEMPEST_CODE,
  },
  {
    id: 'glacial-mach',
    displayOrder: 3,
    tier: 'rare',
    skinMode: 'glacial_mach',
    nameKey: 'skin.glacial.name',
    tierKey: 'skin.glacial.tier',
    taglineKey: 'skin.glacial.desc',
    unlockWayKey: 'skin.glacial.unlock',
    language: 'python',
    code: GLACIAL_MACH_CODE,
  },
  {
    id: 'vortex-phantom',
    displayOrder: 4,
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
    displayOrder: 6,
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
    displayOrder: 7,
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

/** Returns the 6 stage-aligned evolution skins in strict 1 -> 6 progression order for the Showroom UI strip. */
export function orderedShowroomSkins(): ShowroomSkin[] {
  return SHOWROOM_SKINS.filter((s) => s.skinMode !== null).sort((a, b) => a.displayOrder - b.displayOrder);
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
