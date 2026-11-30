import { describe, expect, it } from 'vitest';
import { pseudoToPython, pythonToPseudo } from '../src/analysis/index';
import { resolveDefaults, resolveRoute } from '../src/app/defaults';
import { getMission, MAX_MISSION_ASSISTS, MISSIONS } from '../src/missions/index';
import { CLASSROOM_MISSIONS, manualFixLine, nextLineRepair } from '../src/missions/classroom';
import { getPreset, PRESETS } from '../src/presets/index';
import {
  ACHIEVEMENTS,
  activeSkinOf,
  ALL_COLLECTIBLES,
  applySkinAppearance,
  ARTIFACT_SKINS,
  artifactRecoveryPct,
  emptyProgress,
  highestUnlockedSkin,
  isArtifactSkinUnlocked,
  parseProgress,
  rankOf,
  recordEvent,
  sanitizePilotName,
  totalStarsOf,
} from '../src/progression/index';
import { simulateFlight } from '../src/sim/index';
import { buildSpec, buildSpecWithFacts } from '../src/spec/index';
import { buildShowroomSpec, SHOWROOM_SKINS, skinUnlockProgress } from '../src/spec/showroom';

// Minimum insertions, deletions and replacements of nonblank lines; indentation counts.
function editedLines(before: string, after: string): number {
  const original = before.split('\n').filter(line => line.trim());
  const target = after.split('\n').filter(line => line.trim());
  let costs = Array.from({ length: target.length + 1 }, (_, i) => i);
  original.forEach((line, i) => {
    const next = [i + 1];
    target.forEach((other, j) => {
      next.push(Math.min(costs[j + 1]! + 1, next[j]! + 1, costs[j]! + Number(line !== other)));
    });
    costs = next;
  });
  return costs[target.length]!;
}

describe('Flight Academy 6-stage campaign & 3-step Auto-Fix Assist', () => {
  it('exposes 6 ordered Python missions resolvable by step or id', () => {
    expect(MISSIONS.map((m) => m.step)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(getMission(1)?.id).toBe('m1-iron-anchors');
    expect(getMission('stage-6')?.id).toBe('m6-royal-master');
    expect(getMission('m4-spread-wings')?.step).toBe(4);
  });

  it.each(MISSIONS.map((m) => [m.step, m.id, m] as const))(
    'Stage %i (%s): equal-sized assists improve the score and the completed solution earns 3★',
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

      // 3. Progressive 3-charge Auto-Fix Assist (`rescueSteps[0..2]`): each step strictly improves score!
      expect(mission.rescueSteps).toHaveLength(MAX_MISSION_ASSISTS);
      let previousCode = mission.starterCode;
      const editCounts: number[] = [];
      let prevTotal = starter.spec.total;
      mission.rescueSteps.forEach((stepCode, idx) => {
        const st = buildSpecWithFacts(stepCode, { language: mission.language });
        const tr = simulateFlight(st.spec);
        editCounts.push(editedLines(previousCode, stepCode));
        previousCode = stepCode;
        const stars = mission.evaluate(stepCode, st.facts, st.spec, tr).stars;
        if (idx === 0) expect(stars).toBe(0);
        if (idx === 2 && mission.step >= 5) {
          expect(st.spec.findings.filter(f => f.severity === 'error').map(f => f.ruleId)).toEqual([mission.manualFixRule]);
          expect(stars).toBe(0);
          expect(editedLines(stepCode, mission.solutionCode)).toBe(1);
        } else if (idx === 2) expect(stepCode).toBe(mission.solutionCode);
        expect(st.facts.syntax.ok).toBe(true);
        expect(st.spec.total).toBeGreaterThan(prevTotal);
        prevTotal = st.spec.total;
        if (idx === 1) {
          // By charge 2/3, the glider clears all 5 wind-tunnel gates without crashing!
          expect(tr.crashed).toBe(false);
          expect(tr.gatesPassed).toBe(5);
        }
      });
      expect(new Set(editCounts).size).toBe(1);
      expect(editCounts[0]).toBeGreaterThan(0);

      // 4. The finished reference solution passes every check and earns three stars.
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

describe('Classroom 1:1 Chinese Pseudocode <-> Python bridge', () => {
  const pythonCorpus: [string, string][] = [
    ...CLASSROOM_MISSIONS.map(m => [m.fileName, m.solutionCode] as [string, string]),
    ...MISSIONS.flatMap((m) => [
      [`${m.id}:starter`, m.starterCode] as [string, string],
      [`${m.id}:step1`, m.rescueSteps[0]] as [string, string],
      [`${m.id}:step2`, m.rescueSteps[1]] as [string, string],
      [`${m.id}:step3`, m.rescueSteps[2]] as [string, string],
      [`${m.id}:solution`, m.solutionCode] as [string, string],
    ]),
    ...PRESETS.filter((p) => p.language === 'python').map((p) => [`preset:${p.id}`, p.code] as [string, string]),
  ];

  it.each(pythonCorpus)('1:1 line-preserving roundtrip & identical DNA spec for %s', (_label, pyCode) => {
    const pseudo = pythonToPseudo(pyCode);
    expect(pseudo.split('\n').length).toBe(pyCode.split('\n').length);
    expect(/[\u4e00-\u9fff]/.test(pseudo)).toBe(true);

    const back = pseudoToPython(pseudo);
    expect(back).toBe(pyCode);

    const s1 = buildSpec(pyCode, { language: 'python' });
    const s2 = buildSpec(back, { language: 'python' });
    expect(s2.grade).toBe(s1.grade);
    expect(s2.total).toBe(s1.total);
    expect(s2.findings.map((f) => `${f.ruleId}@${f.line}`)).toEqual(s1.findings.map((f) => `${f.ruleId}@${f.line}`));
  });

  it('gracefully normalizes student edits mixing Chinese pseudocode, fullwidth colons, and Python', () => {
    const studentEdit = [
      '定义函数 check_score(score)：',
      '    如果 score 不是 空值 且 score >= 60：',
      '        输出("pass", score)',
      '        返回 真',
      '    return 假',
      '',
    ].join('\n');
    const py = pseudoToPython(studentEdit);
    expect(py).toBe(
      [
        'def check_score(score):',
        '    if score is not None and score >= 60:',
        '        print("pass", score)',
        '        return True',
        '    return False',
        '',
      ].join('\n'),
    );
    const { facts } = buildSpecWithFacts(py, { language: 'python' });
    expect(facts.syntax.ok).toBe(true);
    expect(facts.functions[0]?.name).toBe('check_score');
  });
});

describe('High school Python campaign', () => {
  it.each(CLASSROOM_MISSIONS)('uses three private inputs distinct from the stage $step public sample', m => {
    expect(m.publicSample?.input).toBeTruthy();
    expect(new Set(m.examples!.map(x => x.input)).size).toBe(3);
    expect(m.examples!.map(x => x.input)).not.toContain(m.publicSample!.input);
  });

  it('repairs the selected partially filled line while preserving edits in the other blanks', () => {
    const m = CLASSROOM_MISSIONS[2]!;
    const draft = m.starterCode.replace('___1___', '___0;___').replace('___3___', '___i%2==0___');
    expect(nextLineRepair(m, draft, 2)).toBe(draft.replace('___i%2==0___', 'i % 2 == 0'));
  });

  it('offers two debugging, two fill-in and two optimization questions', () => {
    expect(CLASSROOM_MISSIONS.map(m => m.quizKind)).toEqual(['debug', 'debug', 'fill', 'fill', 'optimize', 'optimize']);
    for (const m of CLASSROOM_MISSIONS.filter(m => m.quizKind === 'fill')) {
      expect(m.starterCode.match(/___[123]___/g)).toEqual(['___1___', '___2___', '___3___']);
      expect(m.solutionCode).not.toContain('___');
    }
  });

  it('repairs an already filled wrong answer without touching other fields or charging for a solved one', () => {
    const m = CLASSROOM_MISSIONS[3]!;
    const draft = m.solutionCode.replace('score >= 60', 'score > 60');
    expect(nextLineRepair(m, draft, 0)).toBeUndefined();
    expect(nextLineRepair(m, draft, 2)).toBe(m.solutionCode);
    expect(nextLineRepair(m, m.solutionCode, 2)).toBeUndefined();
    const extraCondition = draft.replace('    if score > 60:', '    if score < 0:\n        continue\n    if score > 60:');
    expect(nextLineRepair(m, extraCondition, 2)).toBeUndefined();
  });

  it.each(CLASSROOM_MISSIONS.filter(m => m.optimization))('requires the optimization as well as correct output on stage $step', m => {
    const { facts, spec } = buildSpecWithFacts(m.solutionCode, { language: 'python' });
    const track = simulateFlight(spec);
    const outputs = m.examples!.map(example => ({ ...example, actual: example.expected, passed: true, optimizationMet: true }));
    expect(m.evaluate(m.solutionCode, facts, spec, track, outputs).stars).toBe(3);
    outputs[0]!.optimizationMet = false;
    const partial = m.evaluate(m.starterCode, facts, spec, track, outputs);
    expect(partial.stars).toBe(0);
    expect(partial.checks[0]?.passed).toBe(false);
  });

  it.each(CLASSROOM_MISSIONS)('stage $step repairs one line per assist and preserves student edits', m => {
    let draft = '# my prediction\n' + m.starterCode;
    for (const checkpoint of m.rescueSteps) {
      const repaired = nextLineRepair(m, draft)!;
      expect(editedLines(draft, repaired)).toBe(1);
      expect(repaired).toBe('# my prediction\n' + checkpoint);
      draft = repaired;
    }
    expect(nextLineRepair(m, draft)).toBeUndefined();
    expect(editedLines(m.rescueSteps[2], m.solutionCode)).toBe(m.step >= 5 ? 1 : 0);
    expect(Boolean(manualFixLine(m, draft))).toBe(m.step >= 5);
    expect(manualFixLine(m, m.solutionCode)).toBeUndefined();
  });
});

describe('Hangar progression, assist quota & dual-route defaults', () => {
  it('tracks 23 collectible blueprints, 8 achievements, mission stars, assist quotas, and pilot rank upgrades', () => {
    expect(ALL_COLLECTIBLES).toHaveLength(23);
    expect(ACHIEVEMENTS).toHaveLength(8);

    const st = emptyProgress();
    expect(rankOf(st).id).toBe('novice');
    expect(st.missionAssistsUsed).toEqual({});

    st.missionAssistsUsed['m1-iron-anchors'] = 2;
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

    // Round-trip JSON + clamp assist quota + resilient malformed parsing
    const restored = parseProgress(JSON.stringify({ ...st, missionAssistsUsed: { 'm1-iron-anchors': 2, 'm2-tail-rudder': 99 } }));
    expect(restored.missionAssistsUsed).toEqual({ 'm1-iron-anchors': 2, 'm2-tail-rudder': 3 });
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

  it('sanitizes & persists protagonist pilotName and monotonically computes Pro-Max-Ultra artifactRecoveryPct (0..100%)', () => {
    expect(sanitizePilotName('  陈灏东\n\t ')).toBe('陈灏东');
    expect(sanitizePilotName('12345678901234567890')).toBe('1234567890123456');
    expect(sanitizePilotName(null)).toBe('');

    const st = emptyProgress();
    expect(st.pilotName).toBe('');
    expect(artifactRecoveryPct(st)).toBe(0);

    st.pilotName = sanitizePilotName('凌云子');
    st.missionStars['m1-iron-anchors'] = 3;
    const afterM1 = artifactRecoveryPct(st);
    expect(afterM1).toBeGreaterThanOrEqual(14);
    expect(afterM1).toBeLessThan(35);

    const parsed = parseProgress(JSON.stringify(st));
    expect(parsed.pilotName).toBe('凌云子');

    for (const m of MISSIONS) st.missionStars[m.id] = 3;
    expect(artifactRecoveryPct(st)).toBe(100);
  });

  it('awards the skin tied to the cleared stage after an out-of-order demo flight', () => {
    const st = emptyProgress();
    st.missionStars[MISSIONS[2]!.id] = 1;
    expect(isArtifactSkinUnlocked(st, 'cyber_vanguard')).toBe(true);
    expect(isArtifactSkinUnlocked(st, 'emerald_tempest')).toBe(false);
    expect(isArtifactSkinUnlocked(st, 'celestial_overdrive')).toBe(false);
  });

  it('aligns 6 Artifact Skins 1:1 with the 6 Academy Stages and unlocks them progressively without mutating base physics', () => {
    expect(ARTIFACT_SKINS).toHaveLength(MISSIONS.length);
    expect(ARTIFACT_SKINS.map((s) => [s.stageStep, s.id, s.hidden])).toEqual([
      [1, 'white_model', false],
      [2, 'emerald_tempest', false],
      [3, 'glacial_mach', false],
      [4, 'cyber_vanguard', false],
      [5, 'royal_zenith', false],
      [6, 'celestial_overdrive', true],
    ]);
    const st = emptyProgress();
    expect(highestUnlockedSkin(st)).toBe('white_model');
    expect(isArtifactSkinUnlocked(st, 'celestial_overdrive')).toBe(false);

    // Clear Stage 1 -> awakens Skin 2 (`emerald_tempest`)
    st.missionStars['m1-iron-anchors'] = 2;
    expect(highestUnlockedSkin(st)).toBe('emerald_tempest');

    // Clear Stage 2 -> awakens Skin 3 (`glacial_mach`)
    st.missionStars['m2-tail-rudder'] = 2;
    expect(highestUnlockedSkin(st)).toBe('glacial_mach');

    // Clear Stage 3 -> awakens Skin 4 (`cyber_vanguard`)
    st.missionStars['m3-needle-nose'] = 2;
    expect(highestUnlockedSkin(st)).toBe('cyber_vanguard');

    // Clear Stage 4 -> reclaims Skin 5 (`royal_zenith`, Past-Life Pro-Max-Ultra)
    st.missionStars['m4-spread-wings'] = 2;
    expect(highestUnlockedSkin(st)).toBe('royal_zenith');
    expect(isArtifactSkinUnlocked(st, 'celestial_overdrive')).toBe(false);

    // Clear Stage 5 & even 1★ Stage 6 -> awakens Hidden Skin 6 (`celestial_overdrive`)
    st.missionStars['m5-hex-shield'] = 2;
    st.missionStars['m6-royal-master'] = 1;
    expect(highestUnlockedSkin(st)).toBe('celestial_overdrive');
    expect(activeSkinOf(st)).toBe('celestial_overdrive');

    // Applying any of the 6 skins changes `appearance` only, never `base` scores or flight distance —
    // AND earned Skins 2–6 always project clean skin geometry/trails even onto buggy starter code!
    const baseSpec = buildSpec(MISSIONS[1]!.starterCode, { language: 'python' });
    const baseDist = simulateFlight(baseSpec).distanceM;
    for (const sk of ARTIFACT_SKINS) {
      const dressed = applySkinAppearance(baseSpec, sk.id);
      expect(dressed.total, sk.id).toBe(baseSpec.total);
      expect(dressed.base, sk.id).toEqual(baseSpec.base);
      expect(simulateFlight(dressed).distanceM, sk.id).toBe(baseDist);
      if (sk.id !== 'white_model') {
        expect(dressed.appearance.wings.variant, sk.id).not.toBe('ragged_scrap');
        expect(dressed.appearance.aeroFx.trailStyle, sk.id).not.toBe('glitch_smoke');
      }
    }
    const overSpec = applySkinAppearance(baseSpec, 'celestial_overdrive');
    expect(overSpec.appearance.paper.variant).toBe('obsidian_copper');
  });
});
