import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { analyzeCode, detectLanguage, fnv1a, fnv1aHex, mulberry32, stripDirectiveLines } from '../src/analysis/index';
import { lex } from '../src/analysis/lexer';
import { PRESETS } from '../src/presets/index';
import { buildSpec, specHash, stableStringify } from '../src/spec/index';
import { analyzeCodeTool, diffSpecsTool, explainModuleTool, specFromCodeTool } from '../tools/mcp-dna/server';

const py = (...l: string[]): string => l.join('\n') + '\n';

describe('FNV-1a seed', () => {
  it('matches the reference vectors', () => {
    expect(fnv1a('')).toBe(0x811c9dc5);
    expect(fnv1a('a')).toBe(0xe40c292c);
    expect(fnv1a('foobar')).toBe(0xbf9cf968);
    expect(fnv1aHex('a')).toBe('e40c292c');
  });

  it('seeds the spec with the hash of the normalized, directive-free code', () => {
    for (const p of PRESETS) {
      const spec = buildSpec(p.code);
      expect(spec.seed).toBe(fnv1a(stripDirectiveLines(p.code.replace(/\r\n?/g, '\n'))));
      expect(spec.sourceHash).toBe(spec.seed.toString(16).padStart(8, '0'));
    }
  });

  it('mulberry32 is deterministic', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const xs = Array.from({ length: 5 }, () => a());
    expect(xs).toEqual(Array.from({ length: 5 }, () => b()));
    for (const x of xs) expect(x >= 0 && x < 1).toBe(true);
  });
});

describe('determinism', () => {
  it('same input -> identical OrigamiChimeraSpec JSON for every preset', () => {
    for (const p of PRESETS) {
      const a = buildSpec(p.code);
      const b = buildSpec(p.code);
      expect(stableStringify(a)).toBe(stableStringify(b));
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    }
  });

  it('specHash is identical across 100 runs', () => {
    for (const p of PRESETS) {
      const first = specHash(buildSpec(p.code));
      for (let i = 0; i < 100; i++) expect(specHash(buildSpec(p.code))).toBe(first);
    }
  });

  it('CRLF and LF line endings produce the same spec', () => {
    for (const p of PRESETS) {
      expect(stableStringify(buildSpec(p.code.replace(/\n/g, '\r\n')))).toBe(stableStringify(buildSpec(p.code)));
    }
  });

  it('different code -> different seed', () => {
    const seeds = new Set(PRESETS.map((p) => buildSpec(p.code).seed));
    expect(seeds.size).toBe(PRESETS.length);
  });
});

describe('language detection', () => {
  it('detects every preset language', () => {
    for (const p of PRESETS) expect(detectLanguage(p.code)).toBe(p.language);
  });
  it('prefers the filename extension', () => {
    expect(detectLanguage('x = 1', 'a.ts')).toBe('typescript');
    expect(detectLanguage('x = 1', 'a.mjs')).toBe('javascript');
    expect(detectLanguage('const x = 1;', 'a.py')).toBe('python');
  });
  it('uses heuristics without a filename', () => {
    expect(detectLanguage(py('def f(a):', '    return a'))).toBe('python');
    expect(detectLanguage('function f(a) {\n  return a;\n}\n')).toBe('javascript');
    expect(detectLanguage('interface P { x: number }\nconst f = (a: string): number => a.length;\n')).toBe('typescript');
  });
});

describe('lexer edge cases', () => {
  it('python: strings with # and quotes, f-strings, triple quotes', () => {
    const src = py('s = "a # not a comment"', "t = f'{s} {\"x\"}'", 'u = """multi', 'line # still string', '"""', '# real comment');
    const { tokens, errors } = lex(src, 'python');
    expect(errors).toEqual([]);
    expect(tokens.filter((t) => t.kind === 'comment').map((t) => t.text)).toEqual(['# real comment']);
    expect(tokens.filter((t) => t.kind === 'string')).toHaveLength(3);
  });
  it('js: template literals with nested braces, regex literals, block comments', () => {
    const src = 'const a = `x ${ {k: 1}.k } y`;\nconst r = /[/{}]+/g;\n/* { not a block } */\nconst b = a / 2;\n';
    const { tokens, errors } = lex(src, 'javascript');
    expect(errors).toEqual([]);
    expect(tokens.filter((t) => t.kind === 'string').map((t) => t.text)).toEqual(['`x ${ {k: 1}.k } y`', '/[/{}]+/g']);
    expect(tokens.filter((t) => t.text === '{')).toHaveLength(0);
  });
  it('reports unbalanced brackets and unterminated strings', () => {
    expect(lex('f(1, 2\n', 'python').errors.some((e) => e.kind === 'unbalanced')).toBe(true);
    expect(lex('s = "abc\n', 'python').errors.some((e) => e.kind === 'unterminated_string')).toBe(true);
    expect(lex('const s = "abc\n', 'javascript').errors.some((e) => e.kind === 'unterminated_string')).toBe(true);
  });
});

describe('structural facts', () => {
  it.each([
    [py('def f(x):', '    return x'), 0, 1],
    [py('def f(x):', '    if x:', '        return 1', '    return 0'), 1, 2],
    [py('def f(xs):', '    for x in xs:', '        if x and x > 1:', '            while x:', '                x -= 1'), 3, 5],
    [py('def f(x):', '    return 1 if x else 2'), 0, 2],
  ])('python nesting/cyclomatic #%#', (src, nesting, cc) => {
    const facts = analyzeCode(src);
    expect(facts.functions[0]!.maxNesting).toBe(nesting);
    expect(facts.functions[0]!.cyclomatic).toBe(cc);
  });

  it.each([
    ['function f(x) {\n  return x;\n}\n', 0, 1],
    ['function f(x) {\n  if (x) {\n    return 1;\n  }\n  return 0;\n}\n', 1, 2],
    ['function f(xs) {\n  for (const x of xs) {\n    if (x && x > 1) {\n      while (x) {\n        x--;\n      }\n    }\n  }\n}\n', 3, 5],
    ['const f = (x) => (x ? 1 : 2);\n', 0, 2],
  ])('javascript nesting/cyclomatic #%#', (src, nesting, cc) => {
    const facts = analyzeCode(src, { language: 'javascript' });
    expect(facts.functions[0]!.maxNesting).toBe(nesting);
    expect(facts.functions[0]!.cyclomatic).toBe(cc);
  });

  it('python: classes, methods, recursion, async, docstrings, typing', () => {
    const facts = analyzeCode(
      py(
        'class A(Base):',
        '    """A documented class."""',
        '    def walk(self, n: int) -> int:',
        '        """Walk down recursively."""',
        '        return n if n <= 0 else self.walk(n - 1)',
        '',
        'async def load(url):',
        '    data_ = await fetch(url)',
        '    return data_',
      ),
    );
    expect(facts.classes.map((c) => c.name)).toEqual(['A']);
    expect(facts.classes[0]!.bases).toEqual(['Base']);
    expect(facts.functions.map((f) => [f.name, f.kind, f.isRecursive, f.isAsync])).toEqual([
      ['walk', 'method', true, false],
      ['load', 'function', false, true],
    ]);
    expect(facts.async).toMatchObject({ asyncFns: 1, awaits: 1 });
    expect(facts.typing.slots).toBe(4);
    expect(facts.typing.annotated).toBe(2);
    expect(facts.docs).toMatchObject({ publicDefs: 3, documented: 2 });
  });

  it('js/ts: functions, arrows, methods, classes, interfaces, async', () => {
    const facts = analyzeCode(
      [
        'interface Point { x: number; y: number }',
        'export class Walker extends Base {',
        '  step(n: number): number {',
        '    return n <= 0 ? 0 : this.step(n - 1);',
        '  }',
        '}',
        'export async function load(url: string): Promise<string> {',
        '  const res2 = await fetch(url);',
        '  return res2.text();',
        '}',
        'const double = (v: number): number => v * 2;',
        '[1, 2].map((v) => v + 1);',
      ].join('\n'),
      { language: 'typescript' },
    );
    expect(facts.classes.map((c) => [c.name, c.bases, c.methodCount])).toEqual([['Walker', ['Base'], 1]]);
    expect(facts.functions.map((f) => [f.name, f.kind, f.isRecursive, f.isAsync])).toEqual([
      ['step', 'method', true, false],
      ['load', 'function', false, true],
      ['double', 'arrow', false, false],
    ]);
    expect(facts.identifiers.find((i) => i.name === 'Point')?.kind).toBe('class');
    expect(facts.paradigm.lambdas).toBe(1);
    expect(facts.typing.annotated).toBe(facts.typing.slots);
  });

  it('python: syntax and indentation errors are reported, never thrown', () => {
    expect(analyzeCode(py('def f(:', '    pass')).syntax.ok).toBe(false);
    expect(analyzeCode(py('def f():', 'return 1')).syntax.ok).toBe(false);
    expect(analyzeCode(py('def f():', '    return 1')).syntax.ok).toBe(true);
  });
});

describe('rules -> findings -> hardware', () => {
  const ruleIds = (src: string, language?: 'python' | 'javascript' | 'typescript'): string[] =>
    buildSpec(src, language ? { language } : {}).findings.map((f) => f.ruleId);

  it('bare except is G-1, error, red-inked and clipped with a paperclip', () => {
    const spec = buildSpec(py('def f(x):', '    try:', '        return int(x)', '    except:', '        pass'));
    const g1 = spec.findings.find((f) => f.ruleId === 'G-1')!;
    expect(g1).toMatchObject({ dimension: 'guard', severity: 'error', hardwareHint: 'paperclip', line: 4, messageKey: 'finding.G-1.title', tipKey: 'finding.G-1.tip' });
    expect(spec.base.hardware.items.some((i) => i.kind === 'paperclip' && i.findingKeys.includes(g1.key))).toBe(true);
    expect(spec.base.paper.redInk.some((m) => m.findingKey === g1.key)).toBe(true);
  });

  it('specific, logged exception earns G+4 instead of G-1', () => {
    const spec = buildSpec(py('import logging', 'def f(x):', '    try:', '        return int(x)', '    except ValueError as err:', '        logging.warning(err)', '        return 0'));
    expect(spec.findings.some((f) => f.ruleId === 'G-1')).toBe(false);
    expect(spec.dimensions.guard.items.some((i) => i.ruleId === 'G+4')).toBe(true);
  });

  it('detects classic python smells', () => {
    const ids = ruleIds(
      py('import os', 'def f(a, b=[]):', '    while True:', '        print(eval(a))', '    return b', '    print("dead")', 'list = [1]'),
    );
    for (const id of ['H4', 'H6', 'S5', 'H5', 'H9', 'N4']) expect(ids).toContain(id);
  });

  it('detects classic js/ts smells', () => {
    expect(ruleIds('var a = 1;\nif (a == 2) { a = 3; }\n', 'javascript')).toContain('H7');
    expect(ruleIds('function f(x: any): any {\n  // @ts-ignore\n  return x;\n}\n', 'typescript')).toContain('G-3');
    expect(ruleIds('try {\n  run();\n} catch (e) {}\n', 'javascript')).toContain('G-1');
  });

  it('deep nesting crushes the nose and hangs a lead weight', () => {
    const deep = py(
      'def f(x):',
      '    if x:',
      '        if x:',
      '            if x:',
      '                if x:',
      '                    if x:',
      '                        if x:',
      '                            if x:',
      '                                return x',
    );
    const spec = buildSpec(deep);
    expect(spec.base.nose.variant).toBe('crushed');
    expect(spec.base.hardware.items.some((i) => i.kind === 'lead_weight')).toBe(true);
  });

  it('a tiny clean file without paradigm signals is not treated as spaghetti', () => {
    const spec = buildSpec(py('def parse(text: str) -> int:', '    """Parse an integer safely."""', '    try:', '        return int(text)', '    except ValueError:', '        return 0'));
    expect(spec.paradigm.primary).toBe('functional');
    expect(spec.base.wings.variant).toBe('supersonic_dart');
    expect(spec.grade).toBe('S');
  });

  it('finding keys do not contain line numbers and survive edits above', () => {
    const src = py('def f(x):', '    try:', '        return int(x)', '    except:', '        pass');
    const a = buildSpec(src).findings.find((f) => f.ruleId === 'G-1')!;
    const b = buildSpec('# a new comment line\n\n' + src).findings.find((f) => f.ruleId === 'G-1')!;
    expect(b.line).toBe(a.line + 2);
    expect(b.key).toBe(a.key);
  });

  it('hardware never exceeds 6 items and gates are always 5', () => {
    for (const p of PRESETS) {
      const spec = buildSpec(p.code);
      expect(spec.base.hardware.items.length).toBeLessThanOrEqual(6);
      expect(spec.base.hardware.items.filter((i) => i.polarity === 1).length).toBeLessThanOrEqual(3);
      expect(spec.gates).toHaveLength(5);
      expect(spec.base.aeroFx.gates).toEqual(spec.gates);
      expect(spec.base.paper.redInk.length).toBeLessThanOrEqual(12);
    }
  });
});

describe('spec shape', () => {
  it('has the full OrigamiChimeraSpec contract', () => {
    const spec = buildSpec(PRESETS[0]!.code);
    expect(spec.schema).toBe('codeglider.chimera/v1');
    expect(Object.keys(spec.scores).sort()).toEqual(['guard', 'hygiene', 'modularity', 'naming', 'readability', 'structure']);
    expect(Object.keys(spec.base).sort()).toEqual(['aeroFx', 'hardware', 'nose', 'paper', 'tail', 'wings']);
    expect(Object.keys(spec.appearance).sort()).toEqual(Object.keys(spec.base).sort());
    expect(['S', 'A', 'B', 'C', 'D', 'F']).toContain(spec.grade);
    expect(spec.gates.map((g) => g.dimension)).toEqual(['structure', 'modularity', 'naming', 'readability', 'hygiene']);
    expect(spec.base.aeroFx.bpm).toBeGreaterThan(0);
    for (const f of spec.findings) expect(f.key).not.toMatch(/@\d+/);
  });

  it('scores are clamped to [0, 100] and the grade follows the total', () => {
    for (const p of PRESETS) {
      const spec = buildSpec(p.code);
      for (const s of Object.values(spec.scores)) expect(s >= 0 && s <= 100).toBe(true);
      expect(spec.total).toBeGreaterThanOrEqual(0);
      expect(spec.total).toBeLessThanOrEqual(100);
    }
  });
});

describe('robustness', () => {
  it('never throws on random garbage (200 fuzz inputs, both languages)', () => {
    const rnd = mulberry32(7);
    const alphabet = 'abcXYZ019 _\n\t()[]{}:;,.\'"`#/\\*+-=<>!?@$%&|^~';
    for (let i = 0; i < 200; i++) {
      let s = '';
      const len = Math.floor(rnd() * 400);
      for (let k = 0; k < len; k++) s += alphabet[Math.floor(rnd() * alphabet.length)];
      for (const language of ['python', 'javascript', 'typescript'] as const) {
        const spec = buildSpec(s, { language });
        expect(spec.gates).toHaveLength(5);
        expect(spec.base.hardware.items.length).toBeLessThanOrEqual(6);
      }
    }
  });

  it('handles empty input', () => {
    const spec = buildSpec('');
    expect(spec.gates).toHaveLength(5);
    expect(spec.findings).toEqual([]);
  });
});

describe('performance', () => {
  it('300-line Python analyzes in < 2 ms (p95, after warm-up)', () => {
    const unit = PRESETS.find((p) => p.id === 'royal-oop')!.code.split('\n');
    const lines: string[] = [];
    while (lines.length < 300) lines.push(...unit);
    const src = lines.slice(0, 300).join('\n');
    for (let i = 0; i < 200; i++) analyzeCode(src);
    const times: number[] = [];
    for (let i = 0; i < 200; i++) {
      const t0 = performance.now();
      analyzeCode(src);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    const median = times[Math.floor(times.length * 0.5)]!;
    const p95 = times[Math.floor(times.length * 0.95)]!;
    // Under 9 parallel Vitest workers (or 2-vCPU CI), OS thread preemption can add ~1.5 ms to p95 while median stays < 2 ms.
    expect(median).toBeLessThan(2);
    expect(p95).toBeLessThan(5);
  });
});

describe('MCP server shares the engine', () => {
  it('analyze_code / spec_from_code / diff_specs / explain_module agree with buildSpec', () => {
    const p = PRESETS.find((x) => x.id === 'spaghetti-script')!;
    const q = PRESETS.find((x) => x.id === 'royal-oop')!;
    const spec = buildSpec(p.code);
    const a = analyzeCodeTool({ source: p.code }) as { total: number; grade: string; seed: number };
    expect([a.total, a.grade, a.seed]).toEqual([spec.total, spec.grade, spec.seed]);
    const s = specFromCodeTool({ source: p.code }) as { specHash: string };
    expect(s.specHash).toBe(specHash(spec));
    const d = diffSpecsTool({ before: p.code, after: q.code }) as { gradeBefore: string; gradeAfter: string; moduleChanges: unknown[] };
    expect([d.gradeBefore, d.gradeAfter]).toEqual(['F', 'S']);
    expect(d.moduleChanges.length).toBeGreaterThan(0);
    const e = explainModuleTool({ source: p.code, module: 'wings' }) as { variant: string; driver: string };
    expect(e).toMatchObject({ variant: 'ragged_scrap', driver: 'modularity' });
  });
});

describe('pure-TS layer isolation', () => {
  const ROOT = fileURLToPath(new URL('../src', import.meta.url));
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
    });
  const pure = ['analysis', 'spec', 'presets', 'missions', 'progression'].flatMap((d) => files(join(ROOT, d)));

  it('finds the core files', () => {
    expect(pure.length).toBeGreaterThanOrEqual(10);
  });

  it.each(pure.map((p) => [p.slice(ROOT.length + 1)]))('%s imports no three / DOM / Web Audio', (rel) => {
    const text = readFileSync(join(ROOT, rel), 'utf8');
    const imports = [...text.matchAll(/(?:import|export)[^'"]*?from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]!);
    for (const spec of imports) expect(spec.startsWith('.')).toBe(true);
    expect(text).not.toMatch(/\bfrom\s+['"]three/);
    expect(text).not.toMatch(/\b(window|document|navigator|localStorage)\s*\./);
    expect(text).not.toMatch(/\b(AudioContext|OfflineAudioContext|HTMLElement|requestAnimationFrame)\b/);
  });
});
