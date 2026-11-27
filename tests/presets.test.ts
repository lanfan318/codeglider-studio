import { describe, expect, it } from 'vitest';
import { ARCHETYPES, LADDER, PRESETS, getPreset } from '../src/presets/index';
import { buildSpec, type OrigamiChimeraSpec } from '../src/spec/index';

const spec = (id: string): OrigamiChimeraSpec => buildSpec(getPreset(id)!.code);
const paperclips = (s: OrigamiChimeraSpec): number => s.base.hardware.items.filter((i) => i.kind === 'paperclip').length;
const paperclipFindings = (s: OrigamiChimeraSpec): number =>
  s.base.hardware.items.filter((i) => i.kind === 'paperclip').reduce((a, i) => a + i.count, 0);
const passedGates = (s: OrigamiChimeraSpec): number => s.gates.filter((g) => g.result === 'pass').length;

describe('preset catalogue', () => {
  it('has 4 archetypes and a 5-step ladder with unique ids', () => {
    expect(ARCHETYPES.map((p) => p.id)).toEqual(['royal-oop', 'vortex-async', 'fractal-recursion', 'spaghetti-script']);
    expect(LADDER.map((p) => p.step)).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length);
    for (const p of PRESETS) {
      expect(p.title.en && p.title.zh && p.blurb.en && p.blurb.zh).toBeTruthy();
    }
  });

  it.each(PRESETS.map((p) => [p.id]))('%s meets its declared expectations', (id) => {
    const p = getPreset(id)!;
    const s = buildSpec(p.code);
    const e = p.expect;
    expect(s.language).toBe(p.language);
    if (e.grade) expect(s.grade).toBe(e.grade);
    if (e.nose) expect(s.base.nose.variant).toBe(e.nose);
    if (e.wings) expect(s.base.wings.variant).toBe(e.wings);
    if (e.tail) expect(s.base.tail.variant).toBe(e.tail);
    if (e.paper) expect(s.base.paper.variant).toBe(e.paper);
    if (e.trail) expect(s.base.aeroFx.trailStyle).toBe(e.trail);
    if (e.minPaperclips) expect(paperclips(s)).toBeGreaterThanOrEqual(e.minPaperclips);
  });
});

describe('concept-art archetypes', () => {
  it('Clean Python OOP -> royal_glider + twin_fin + ivory_gold', () => {
    const s = spec('royal-oop');
    expect(s.paradigm.primary).toBe('oop');
    expect(s.base.wings.variant).toBe('royal_glider');
    expect(s.base.tail.variant).toBe('twin_fin');
    expect(s.base.paper.variant).toBe('ivory_gold');
    expect(s.base.nose.variant).toBe('needle');
    expect(s.grade).toBe('S');
    expect(s.base.hardware.items.map((i) => i.kind)).toEqual(['hex_shield', 'gold_crest', 'fuel_pod']);
    expect(s.base.aeroFx.scale).toBe('lydian');
  });

  it('Async TS -> vortex_canard + cobalt_blueprint + tesla_vortex', () => {
    const s = spec('vortex-async');
    expect(s.language).toBe('typescript');
    expect(s.paradigm.primary).toBe('async');
    expect(s.base.tail.variant).toBe('vortex_canard');
    expect(s.base.tail.canard).not.toBeNull();
    expect(s.base.paper.variant).toBe('cobalt_blueprint');
    expect(s.base.aeroFx.trailStyle).toBe('tesla_vortex');
    expect(s.base.aeroFx.rootMidi).toBe(64);
  });

  it('Recursive Math -> fractal_batwing + obsidian_copper + math_halo', () => {
    const s = spec('fractal-recursion');
    expect(s.paradigm.primary).toBe('recursive_math');
    expect(s.base.wings.variant).toBe('fractal_batwing');
    expect(s.base.wings.fractalDepth).toBeGreaterThanOrEqual(1);
    expect(s.base.paper.variant).toBe('obsidian_copper');
    expect(s.base.aeroFx.trailStyle).toBe('math_halo');
  });

  it('Spaghetti F -> crushed + ragged_scrap + graph_scrap + >= 3 paperclips', () => {
    const s = spec('spaghetti-script');
    expect(s.grade).toBe('F');
    expect(s.paradigm.primary).toBe('spaghetti');
    expect(s.base.nose.variant).toBe('crushed');
    expect(s.base.wings.variant).toBe('ragged_scrap');
    expect(s.base.wings.tears.length).toBeGreaterThanOrEqual(1);
    expect(s.base.paper.variant).toBe('graph_scrap');
    expect(paperclips(s)).toBeGreaterThanOrEqual(3);
    expect(s.base.hardware.items.length).toBeLessThanOrEqual(6);
    expect(s.base.aeroFx.scale).toBe('locrian');
    expect(s.base.aeroFx.trailStyle).toBe('glitch_smoke');
  });

  it('the four archetypes are four distinct gliders', () => {
    const shapes = ARCHETYPES.map((p) => {
      const b = buildSpec(p.code).base;
      return `${b.wings.variant}/${b.tail.variant}/${b.paper.variant}/${b.aeroFx.trailStyle}`;
    });
    expect(new Set(shapes).size).toBe(4);
  });
});

describe('classroom refactor ladder (grade statistics)', () => {
  const specs = LADDER.map((p) => buildSpec(p.code));

  it('climbs F -> C -> B -> A -> S', () => {
    expect(specs.map((s) => s.grade)).toEqual(['F', 'C', 'B', 'A', 'S']);
  });

  it('total score increases strictly at every step', () => {
    for (let i = 1; i < specs.length; i++) expect(specs[i]!.total).toBeGreaterThan(specs[i - 1]!.total);
  });

  it('paperclips never increase and drop to 0', () => {
    const items = specs.map(paperclips);
    const findings = specs.map(paperclipFindings);
    for (let i = 1; i < specs.length; i++) {
      expect(items[i]!).toBeLessThanOrEqual(items[i - 1]!);
      expect(findings[i]!).toBeLessThanOrEqual(findings[i - 1]!);
    }
    expect(items[0]!).toBeGreaterThanOrEqual(3);
    expect(items[4]).toBe(0);
    expect(findings[4]).toBe(0);
  });

  it('passed gates go from <= 1 to 5/5 without going back', () => {
    const passed = specs.map(passedGates);
    expect(passed[0]!).toBeLessThanOrEqual(1);
    expect(passed[4]).toBe(5);
    for (let i = 1; i < passed.length; i++) expect(passed[i]!).toBeGreaterThanOrEqual(passed[i - 1]!);
  });

  it('every step is Python and every step fixes at least one finding', () => {
    for (const s of specs) expect(s.language).toBe('python');
    for (let i = 1; i < specs.length; i++) {
      const before = new Set(specs[i - 1]!.findings.map((f) => f.key));
      const after = new Set(specs[i]!.findings.map((f) => f.key));
      expect([...before].some((r) => !after.has(r))).toBe(true);
    }
  });

  it('the last step is a royal glider with all positive hardware', () => {
    const last = specs[4]!;
    expect(last.base.wings.variant).toBe('royal_glider');
    expect(last.base.hardware.items.every((i) => i.polarity === 1)).toBe(true);
    expect(last.base.aeroFx.scale).toBe('lydian');
  });
});
