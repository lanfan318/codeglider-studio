import { describe, expect, it } from 'vitest';
import { resolveDefaults, resolveRoute } from '../src/app/defaults';
import { getMission, MISSIONS } from '../src/missions/index';
import { getPreset } from '../src/presets/index';
import {
  ACHIEVEMENTS,
  ALL_COLLECTIBLES,
  emptyProgress,
  parseProgress,
  rankOf,
  recordEvent,
  totalStarsOf,
} from '../src/progression/index';
import { simulateFlight } from '../src/sim/index';
import { buildSpec, buildSpecWithFacts } from '../src/spec/index';
import { buildShowroomSpec, SHOWROOM_SKINS, skinUnlockProgress } from '../src/spec/showroom';

describe('Flight Academy 6-stage campaign', () => {
  it('exposes 6 ordered Python missions resolvable by step or id', () => {
    expect(MISSIONS.map((m) => m.step)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(getMission(1)?.id).toBe('m1-iron-anchors');
    expect(getMission('stage-6')?.id).toBe('m6-royal-master');
    expect(getMission('m4-spread-wings')?.step).toBe(4);
  });

  it.each(MISSIONS.map((m) => [m.step, m.id, m] as const))(
    'Stage %i (%s): starter earns 0 stars, anti-cheat blocks empty/dummy code, reference solution earns 3★',
    (_step, _id, mission) => {
      // 1. Starter code must NOT pass on its own (0 stars), must NEVER pass all 5 gates, and Stage 6 must crash outright!
      const starter = buildSpecWithFacts(mission.starterCode, { language: mission.language });
      const starterTrack = simulateFlight(starter.spec);
      const starterEval = mission.evaluate(mission.starterCode, starter.facts, starter.spec, starterTrack);
      expect(starterEval.stars).toBe(0);
      expect(starterTrack.gatesPassed).toBeLessThan(5);
      expect(['B', 'C', 'D', 'F']).toContain(starter.spec.grade);
      if (mission.step === 1) expect(starterTrack.gatesPassed).toBeLessThanOrEqual(3);
      if (mission.step === 6) {
        expect(starter.spec.grade).toBe('F');
        expect(starterTrack.crashed).toBe(true);
        expect(starterTrack.gatesPassed).toBe(0);
      }
      expect(starterEval.checks.every((c) => c.passed)).toBe(false);

      // 2. Anti-cheat: deleting everything or writing a 2-line stub must fail contractPassed and earn 0 stars.
      for (const cheat of ['', 'def f() -> int:\n    """Stub."""\n    return 1\n']) {
        const ch = buildSpecWithFacts(cheat, { language: mission.language });
        const chEval = mission.evaluate(cheat, ch.facts, ch.spec, simulateFlight(ch.spec));
        expect(chEval.contractPassed).toBe(false);
        expect(chEval.stars).toBe(0);
      }

      // 3. Reference solution must pass every pre-flight check, beat the starter distance, and earn 3★!
      const sol = buildSpecWithFacts(mission.solutionCode, { language: mission.language });
      const solTrack = simulateFlight(sol.spec);
      const solEval = mission.evaluate(mission.solutionCode, sol.facts, sol.spec, solTrack);
      expect(solEval.contractPassed).toBe(true);
      expect(solEval.checks.map((c) => [c.key, c.passed])).toEqual(solEval.checks.map((c) => [c.key, true]));
      expect(solTrack.crashed).toBe(false);
      expect(solTrack.distanceM).toBeGreaterThan(starterTrack.distanceM);
      expect(solEval.stars).toBe(3);
    },
  );
});

describe('Hangar progression & dual-route defaults', () => {
  it('tracks 23 collectible blueprints, 8 achievements, mission stars, and pilot rank upgrades', () => {
    expect(ALL_COLLECTIBLES).toHaveLength(23);
    expect(ACHIEVEMENTS).toHaveLength(8);

    const st = emptyProgress();
    expect(rankOf(st).id).toBe('novice');

    const royal = buildSpec(getPreset('royal-oop')!.code, { language: 'python' });
    const d1 = recordEvent(st, {
      spec: royal,
      detachedHardware: true,
      landedFlight: { crashed: false, distanceM: 285, ghostDelta: 140 },
      missionResult: { missionId: 'm6-royal-master', stars: 3, totalMissions: 6 },
    });
    expect(d1.newParts.length).toBeGreaterThanOrEqual(7); // 5 modules + shield + crest + fuel_pod
    expect(st.achievements).toEqual(expect.arrayContaining(['first_flight', 'unclipper', 'ghost_buster', 'shield_forger', 'trinity_crown']));
    expect(totalStarsOf(st)).toBe(3);
    expect(rankOf(st).id).not.toBe('novice');

    // Round-trip JSON + resilient malformed parsing
    const restored = parseProgress(JSON.stringify(st));
    expect(restored).toEqual(st);
    expect(parseProgress('{broken json')).toEqual(emptyProgress());
  });

  it('routes judge builds to Open Lab and classroom builds to Flight Academy Stage 1 unless overridden', () => {
    const empty = new URLSearchParams('');
    expect(resolveRoute(empty, resolveDefaults(empty, false).mode)).toEqual({ route: 'lab', missionStep: 1 });
    expect(resolveRoute(empty, resolveDefaults(empty, true).mode)).toEqual({ route: 'academy', missionStep: 1 });

    const explicitStage = new URLSearchParams('stage=4');
    expect(resolveRoute(explicitStage, 'judge')).toEqual({ route: 'academy', missionStep: 4 });

    const classroomPreset = new URLSearchParams('mode=classroom&preset=ladder-1');
    expect(resolveRoute(classroomPreset, 'classroom').route).toBe('lab');
  });

  it('provides 5 standalone Showroom skins built authentically from code without mutating progress', () => {
    expect(SHOWROOM_SKINS.length).toBeGreaterThanOrEqual(5);
    const prog = emptyProgress();
    const royal = buildShowroomSpec(SHOWROOM_SKINS[0]!);
    expect(royal.grade).toBe('S');
    expect(skinUnlockProgress(royal, prog).owned).toBe(0);
    expect(prog.parts).toEqual([]);
    const chaos = buildShowroomSpec(SHOWROOM_SKINS.find((s) => s.id === 'chaos-wreck')!);
    expect(chaos.grade).toBe('F');
    expect(simulateFlight(chaos).crashed).toBe(true);
  });
});
