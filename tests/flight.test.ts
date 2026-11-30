import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getPreset, PRESETS } from '../src/presets/index';
import { COURSE_GATES, PASS_SCORE, simulateFlight } from '../src/sim/index';
import { buildSpec, diagnoseFlight, type OrigamiChimeraSpec } from '../src/spec/index';

const spec = (id: string): OrigamiChimeraSpec => buildSpec(getPreset(id)!.code);
const outcome = (s: OrigamiChimeraSpec) => {
  const f = simulateFlight(s);
  return { distanceM: f.distanceM, crashed: f.crashed, gates: f.gates.map((g) => [g.passed, g.reached, g.triggerTime]) };
};

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

describe('flight sim: layer isolation', () => {
  it('src/sim imports no three, DOM or Web Audio', () => {
    const src = files(join(__dirname, '../src/sim')).filter((f) => f.endsWith('.ts'));
    expect(src.length).toBeGreaterThan(0);
    for (const f of src) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(/from\s+['"]three/);
      expect(text, f).not.toMatch(/\b(window|document|AudioContext|requestAnimationFrame|HTMLElement)\b/);
      expect(text, f).not.toMatch(/from\s+['"]\.\.\/(scene|ui|audio)\//);
    }
  });

  it('src/sim is part of the pure-core typecheck (tsconfig.core.json)', () => {
    const core = JSON.parse(readFileSync(join(__dirname, '../tsconfig.core.json'), 'utf8')) as { include: string[]; compilerOptions: { lib: string[] } };
    expect(core.include).toContain('src/sim');
    expect(core.compilerOptions.lib).not.toContain('DOM');
  });
});

describe('flight sim: determinism', () => {
  it.each(PRESETS.map((p) => [p.id]))('%s gives an identical FlightTrack on repeated runs', (id) => {
    const s = spec(id);
    const a = simulateFlight(s);
    const b = simulateFlight(s);
    const c = simulateFlight(buildSpec(getPreset(id)!.code));
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    expect(JSON.stringify(c)).toBe(JSON.stringify(a));
    expect(a.samples.length).toBeGreaterThan(60);
    expect(a.gates).toHaveLength(5);
    expect(a.gates.map((g) => g.z)).toEqual(COURSE_GATES.map((g) => g.z));
    expect(a.gates.map((g) => g.dimension)).toEqual(['structure', 'modularity', 'naming', 'readability', 'hygiene']);
    expect(a.agrees).toBe(true);
  });
});

describe('flight sim: directive honesty', () => {
  it.each([['spaghetti-script'], ['ladder-grade-stats-1'], ['royal-oop'], ['ladder-grade-stats-3']])('%s: @glider directives never change distance, gates or crash', (id) => {
    const code = getPreset(id)!.code;
    const plain = outcome(buildSpec(code));
    for (const dir of ['# @glider wings=fractal paper=blueprint', '# @glider wings=fractal_batwing paper=cobalt_blueprint nose=needle tail=twin_fin trail=gold_notes', '# @glider mute']) {
      const dressed = buildSpec(`${dir}\n${code}`);
      expect(outcome(dressed)).toEqual(plain);
      expect(JSON.stringify(simulateFlight(dressed))).toBe(JSON.stringify(simulateFlight(buildSpec(code))));
    }
  });

  it('flight ignores spec.appearance entirely', () => {
    const s = spec('spaghetti-script');
    const royal = spec('royal-oop');
    const tampered: OrigamiChimeraSpec = { ...s, appearance: royal.appearance };
    expect(JSON.stringify(simulateFlight(tampered))).toBe(JSON.stringify(simulateFlight(s)));
  });
});

describe('flight sim: guided gates and outcomes', () => {
  it('gate verdicts follow the rule (score >= 60 or shield) for every reached gate', () => {
    for (const p of PRESETS) {
      const s = buildSpec(p.code);
      const f = simulateFlight(s);
      for (const g of f.gates) {
        if (!g.reached) {
          expect(g.passed).toBe(false);
          continue;
        }
        expect(g.passed, `${p.id} ${g.dimension}`).toBe(g.score >= PASS_SCORE || g.shieldSaved);
        if (g.passed) expect(g.rho).toBeLessThanOrEqual(0.7 * g.radius);
        else expect(g.rho).toBeGreaterThan(g.radius);
      }
      for (let i = 1; i < f.gates.length; i++) expect(f.gates[i]!.triggerTime).toBeGreaterThan(f.gates[i - 1]!.triggerTime);
    }
  });

  it('python ladder 1 -> 5 flies monotonically farther', () => {
    const d = [1, 2, 3, 4, 5].map((n) => simulateFlight(spec(`ladder-grade-stats-${n}`)).distanceM);
    for (let i = 1; i < d.length; i++) expect(d[i]!).toBeGreaterThan(d[i - 1]!);
  });

  it('flies only part of the course for a failed quiz and reaches the final gate for a passed quiz', () => {
    const failed = simulateFlight(spec('royal-oop'), 'fail');
    expect(failed.crashed).toBe(true);
    expect(failed.impactPoint.z).toBeLessThan(COURSE_GATES[1]!.z);
    expect(failed.gates.at(-1)?.reached).toBe(false);
    const passed = simulateFlight(spec('ladder-grade-stats-1'), 'pass');
    expect(passed.crashed).toBe(false);
    expect(passed.impactPoint.z).toBeGreaterThan(COURSE_GATES[4]!.z);
    expect(passed.gates.every(g => g.reached)).toBe(true);
  });

  it('ladder-1 (F) stalls and crashes early (< 40 m, in the 14-32 m band)', () => {
    const f = simulateFlight(spec('ladder-grade-stats-1'));
    expect(f.crashed).toBe(true);
    expect(f.distanceM).toBeLessThan(40);
    expect(f.distanceM).toBeGreaterThanOrEqual(14);
    expect(f.distanceM).toBeLessThanOrEqual(32);
    expect(f.impactPoint.y).toBeLessThan(-0.4);
  });

  it.each([['ladder-grade-stats-5'], ['royal-oop']])('%s passes 5/5 gates and glides > 180 m (190-228 m band)', (id) => {
    const f = simulateFlight(spec(id));
    expect(f.crashed).toBe(false);
    expect(f.gatesPassed).toBe(5);
    expect(f.distanceM).toBeGreaterThan(180);
    expect(f.distanceM).toBeGreaterThanOrEqual(190);
    expect(f.distanceM).toBeLessThanOrEqual(228);
    expect(f.durationSec).toBeGreaterThan(f.touchdownTime);
  });

  it('calibrated L/D stays within 10 % of the grade table', () => {
    const table: Record<string, number> = { S: 10, A: 8.5, B: 7, C: 5.5, D: 4, F: 2.5 };
    for (const p of PRESETS) {
      const s = buildSpec(p.code);
      const f = simulateFlight(s);
      const band = f.flightScore >= 90 ? 'S' : f.flightScore >= 80 ? 'A' : f.flightScore >= 70 ? 'B' : f.flightScore >= 60 ? 'C' : f.flightScore >= 45 ? 'D' : 'F';
      expect(Math.abs(f.aero.ld / table[band]! - 1)).toBeLessThanOrEqual(0.1);
    }
  });

  it('post-flight diagnosis explains crash causes and prioritizes actionable fixes with line numbers', () => {
    const bad = spec('ladder-grade-stats-1');
    const crashTrack = simulateFlight(bad);
    const diag = diagnoseFlight(bad, crashTrack);
    expect(diag.crashed).toBe(true);
    expect(diag.causes.length).toBeGreaterThanOrEqual(2);
    expect(diag.causes.some((c) => c.key === 'hardware')).toBe(true);
    expect(diag.fixes.length).toBeGreaterThanOrEqual(3);
    expect(diag.fixes[0]!.severity).toBe('error');
    for (const f of diag.fixes) {
      expect(f.line).toBeGreaterThan(0);
      expect(f.tipKey).toBe(`finding.${f.ruleId}.tip`);
    }

    const royal = spec('royal-oop');
    const cleanDiag = diagnoseFlight(royal, simulateFlight(royal));
    expect(cleanDiag.crashed).toBe(false);
    expect(cleanDiag.causes).toEqual([]);
  });
});
