import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/analysis/index';
import { PRESETS } from '../src/presets/index';
import {
  NOSE_VARIANTS,
  PAPER_VARIANTS,
  TAIL_VARIANTS,
  TINTS,
  TRAIL_STYLES,
  WING_VARIANTS,
  buildSpec,
  parseDirectives,
  stableStringify,
  type OrigamiChimeraSpec,
} from '../src/spec/index';

const truth = (s: OrigamiChimeraSpec): string =>
  stableStringify({ scores: s.scores, dimensions: s.dimensions, total: s.total, grade: s.grade, caps: s.caps, base: s.base, gates: s.gates, seed: s.seed, paradigm: s.paradigm });

const prefixFor = (language: string): string => (language === 'python' ? '#' : '//');

describe('directive parsing', () => {
  it('parses python and js/ts directive lines', () => {
    const d = parseDirectives('# @glider wings=royal_glider paper=obsidian_copper\n// @glider tail=twin_fin\n');
    expect(d.accepted).toEqual({ wings: 'royal_glider', paper: 'obsidian_copper', tail: 'twin_fin' });
    expect(d.overrides.every((o) => o.accepted && o.cosmetic)).toBe(true);
    expect(d.warnings).toEqual([]);
  });

  it('accepts quoted name and decal values', () => {
    const d = parseDirectives('# @glider name="Night Heron" decal="CG-01!"');
    expect(d.accepted).toEqual({ name: 'Night Heron', decal: 'CG-01!' });
  });

  it('rejects honesty keys with a Nice-try warning', () => {
    const d = parseDirectives('# @glider grade=S hardware=none hide=paperclip score=100');
    expect(d.accepted).toEqual({});
    expect(d.overrides.map((o) => o.reason)).toEqual(['honesty', 'honesty', 'honesty', 'honesty']);
    expect(d.warnings.every((w) => w.code === 'honesty' && w.messageKey === 'directive.honesty')).toBe(true);
  });

  it('warns on unknown keys, invalid values and malformed lines', () => {
    const d = parseDirectives(['# @glider colour=red', '# @glider wings=jumbo_jet', '# @glider tint=#ff00ff', '# @glider this is not valid', '# @glider name="unterminated'].join('\n'));
    expect(d.accepted).toEqual({});
    expect(d.warnings.map((w) => w.code)).toEqual(['unknown_key', 'invalid_value', 'invalid_value', 'malformed', 'malformed']);
    expect(d.warnings.map((w) => w.line)).toEqual([1, 2, 3, 4, 5]);
  });

  it('caps directive lines at 8 and lets the last value win', () => {
    const lines = Array.from({ length: 10 }, (_, i) => `# @glider nose=${NOSE_VARIANTS[i % 4]}`);
    const d = parseDirectives(lines.join('\n'));
    expect(d.overrides.filter((o) => o.reason === 'limit')).toHaveLength(2);
    expect(d.accepted.nose).toBe(NOSE_VARIANTS[7 % 4]);
  });

  it('never throws, whatever the input', () => {
    const rnd = mulberry32(99);
    const alphabet = '# @glider=" abc_xyz\n/\\é漢';
    for (let i = 0; i < 300; i++) {
      let s = '';
      for (let k = 0; k < 120; k++) s += alphabet[Math.floor(rnd() * alphabet.length)];
      expect(() => parseDirectives(s)).not.toThrow();
      expect(() => buildSpec(s)).not.toThrow();
    }
  });
});

describe('directive honesty: appearance only', () => {
  it('overrides change appearance but never scores, grade, gates or base', () => {
    const spaghetti = PRESETS.find((p) => p.id === 'spaghetti-script')!;
    const plain = buildSpec(spaghetti.code);
    const dressed = buildSpec('# @glider nose=needle wings=royal_glider tail=twin_fin paper=ivory_gold trail=gold_notes tint=gold timbre=chip name="Royal?"\n' + spaghetti.code);
    expect(truth(dressed)).toBe(truth(plain));
    expect(dressed.grade).toBe('F');
    expect(dressed.appearance.nose.variant).toBe('needle');
    expect(dressed.appearance.wings.variant).toBe('royal_glider');
    expect(dressed.appearance.tail.variant).toBe('twin_fin');
    expect(dressed.appearance.paper.variant).toBe('ivory_gold');
    expect(dressed.appearance.paper.tint).toBe('gold');
    expect(dressed.appearance.aeroFx.trailStyle).toBe('gold_notes');
    expect(dressed.appearance.aeroFx.timbre).toBe('chip');
    expect(dressed.cosmetic.name).toBe('Royal?');
    expect(dressed.base.wings.variant).toBe('ragged_scrap');
    expect(dressed.base.hardware).toEqual(plain.base.hardware);
    expect(dressed.stats.loc.directive).toBe(1);
  });

  it('without directives, appearance equals base', () => {
    for (const p of PRESETS) {
      const spec = buildSpec(p.code);
      expect(stableStringify(spec.appearance)).toBe(stableStringify(spec.base));
      expect(spec.overrides).toEqual([]);
    }
  });

  it('honesty keys cannot hide hardware or lift the grade', () => {
    const spaghetti = PRESETS.find((p) => p.id === 'spaghetti-script')!;
    const plain = buildSpec(spaghetti.code);
    const cheat = buildSpec('# @glider grade=S hardware=none hide=paperclip shield=on\n' + spaghetti.code);
    expect(truth(cheat)).toBe(truth(plain));
    expect(stableStringify(cheat.appearance)).toBe(stableStringify(plain.base));
    expect(cheat.warnings.filter((w) => w.code === 'honesty')).toHaveLength(4);
  });

  it('property: 500 random directive sets at random safe positions never change the truth', () => {
    const rnd = mulberry32(2026);
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
    const values: Record<string, readonly string[]> = {
      nose: NOSE_VARIANTS,
      wings: WING_VARIANTS,
      tail: TAIL_VARIANTS,
      paper: PAPER_VARIANTS,
      trail: TRAIL_STYLES,
      tint: TINTS,
      timbre: ['musicbox', 'scifi', 'chip', 'kazoo'],
      grade: ['S', 'A'],
      hardware: ['none'],
      bogus: ['x'],
    };
    const keys = Object.keys(values);
    const baseline = new Map(PRESETS.map((p) => [p.id, truth(buildSpec(p.code))]));
    for (let i = 0; i < 500; i++) {
      const p = pick(PRESETS);
      const n = 1 + Math.floor(rnd() * 3);
      const pairs = Array.from({ length: n }, () => {
        const k = pick(keys);
        return `${k}=${pick(values[k]!)}`;
      });
      const directive = `${prefixFor(p.language)} @glider ${pairs.join(' ')}`;
      const lines = p.code.split('\n');
      // Safe positions: the very top, the very end, or right before any top-level def/class/function line.
      const safe = [0, lines.length, ...lines.flatMap((l, idx) => (/^(def |class |async def |function |export |if __name__)/.test(l) ? [idx] : []))];
      const at = pick(safe);
      lines.splice(at, 0, directive);
      const spec = buildSpec(lines.join('\n'));
      expect(truth(spec)).toBe(baseline.get(p.id));
    }
  });
});
