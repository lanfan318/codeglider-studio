// Pure-TS Code Unlock Codex: exact morphogenesis recipes and genuine example code
// for every module variant and positive hardware reward. Zero DOM dependencies.
import type { Language } from '../analysis/types';
import type { HardwareKind, ModuleId } from './types';

export type CodexExample =
  | { kind: 'preset'; presetId: string }
  | { kind: 'snippet'; id: string; fileName: string; language: Language; code: string };

export interface CodexRecipe {
  unlockKey: string;
  example: CodexExample;
}

export interface GearCodexRecipe {
  kind: Extract<HardwareKind, 'hex_shield' | 'gold_crest' | 'fuel_pod'>;
  unlockKey: string;
  example: CodexExample;
}

const lines = (...l: string[]): string => l.join('\n') + '\n';

/** Real Python code with 4-level nesting: genuinely unlocks Nose = ogive. */
const OGIVE_SNIPPET = lines(
  '"""Seat map scanner: clean code with 4-level nesting unlocks Ogive Dome."""',
  'MIN_SEAT_ID = 1',
  '',
  '',
  'def count_open_seats(rows: list[list[int]]) -> int:',
  '    """Count positive seat numbers across every non-empty row."""',
  '    total = 0',
  '    for row in rows:',
  '        if row:',
  '            for seat in row:',
  '                if seat >= MIN_SEAT_ID:',
  '                    total += 1',
  '    return total',
  '',
  '',
  'if __name__ == "__main__":',
  '    print(count_open_seats([[1, 0, 2], [3]]))',
);

/** Real Python code with 5-level nesting: genuinely unlocks Nose = blunt. */
const BLUNT_SNIPPET = lines(
  '"""Campus score filter: 5-level nesting unlocks Blunt Block nose."""',
  'PASS_MARK = 60',
  '',
  '',
  'def count_passing(campuses: list[list[list[int]]]) -> int:',
  '    """Count passing scores nested across campuses, rooms and rosters."""',
  '    passed = 0',
  '    for campus in campuses:',
  '        if campus:',
  '            for room in campus:',
  '                if room:',
  '                    for score in room:',
  '                        if score >= PASS_MARK:',
  '                            passed += 1',
  '    return passed',
  '',
  '',
  'if __name__ == "__main__":',
  '    print(count_passing([[[88, 52, 91]]]))',
);

const preset = (presetId: string): CodexExample => ({ kind: 'preset', presetId });

export const CODEX_RECIPES: Record<Exclude<ModuleId, 'hardware'>, Record<string, CodexRecipe>> = {
  nose: {
    needle: { unlockKey: 'unlock.nose.needle', example: preset('royal-oop') },
    ogive: {
      unlockKey: 'unlock.nose.ogive',
      example: { kind: 'snippet', id: 'ogive-nesting', fileName: 'ogive_nesting.py', language: 'python', code: OGIVE_SNIPPET },
    },
    blunt: {
      unlockKey: 'unlock.nose.blunt',
      example: { kind: 'snippet', id: 'blunt-nesting', fileName: 'blunt_nesting.py', language: 'python', code: BLUNT_SNIPPET },
    },
    crushed: { unlockKey: 'unlock.nose.crushed', example: preset('spaghetti-script') },
  },
  wings: {
    royal_glider: { unlockKey: 'unlock.wings.royal_glider', example: preset('royal-oop') },
    supersonic_dart: { unlockKey: 'unlock.wings.supersonic_dart', example: preset('vortex-async') },
    fractal_batwing: { unlockKey: 'unlock.wings.fractal_batwing', example: preset('fractal-recursion') },
    ragged_scrap: { unlockKey: 'unlock.wings.ragged_scrap', example: preset('spaghetti-script') },
  },
  tail: {
    twin_fin: { unlockKey: 'unlock.tail.twin_fin', example: preset('royal-oop') },
    vortex_canard: { unlockKey: 'unlock.tail.vortex_canard', example: preset('vortex-async') },
    single_fin: { unlockKey: 'unlock.tail.single_fin', example: preset('ladder-grade-stats-4') },
    torn_tail: { unlockKey: 'unlock.tail.torn_tail', example: preset('spaghetti-script') },
  },
  paper: {
    ivory_gold: { unlockKey: 'unlock.paper.ivory_gold', example: preset('royal-oop') },
    cobalt_blueprint: { unlockKey: 'unlock.paper.cobalt_blueprint', example: preset('vortex-async') },
    obsidian_copper: { unlockKey: 'unlock.paper.obsidian_copper', example: preset('fractal-recursion') },
    graph_scrap: { unlockKey: 'unlock.paper.graph_scrap', example: preset('spaghetti-script') },
  },
  aeroFx: {
    gold_notes: { unlockKey: 'unlock.aeroFx.gold_notes', example: preset('royal-oop') },
    tesla_vortex: { unlockKey: 'unlock.aeroFx.tesla_vortex', example: preset('vortex-async') },
    math_halo: { unlockKey: 'unlock.aeroFx.math_halo', example: preset('fractal-recursion') },
    glitch_smoke: { unlockKey: 'unlock.aeroFx.glitch_smoke', example: preset('spaghetti-script') },
  },
};

export const POSITIVE_GEAR_RECIPES: readonly GearCodexRecipe[] = [
  { kind: 'hex_shield', unlockKey: 'unlock.hardware.hex_shield', example: preset('royal-oop') },
  { kind: 'gold_crest', unlockKey: 'unlock.hardware.gold_crest', example: preset('royal-oop') },
  { kind: 'fuel_pod', unlockKey: 'unlock.hardware.fuel_pod', example: preset('royal-oop') },
];
