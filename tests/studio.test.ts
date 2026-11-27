import { describe, expect, it } from 'vitest';
import { resolveDefaults, resolvePresetId } from '../src/app/defaults';
import { importFromGithub, importLocalFile, ImportError, MAX_BYTES, parseGithubInput, pickCodeFile } from '../src/import/github';
import { SNAPSHOTS } from '../src/import/snapshots';
import { getPreset, PRESETS } from '../src/presets/index';
import { buildSpec, buildSpecWithFacts, NOSE_VARIANTS, PAPER_VARIANTS, TAIL_VARIANTS, TRAIL_STYLES, WING_VARIANTS } from '../src/spec/index';
import { CODEX_RECIPES, POSITIVE_GEAR_RECIPES, type CodexExample } from '../src/spec/codex';
import { clearDirectives, directiveLines, writeDirective } from '../src/spec/directiveWriter';
import { moduleLines, modulesAtLine } from '../src/spec/ownership';
import { simulateFlight } from '../src/sim/index';

const q = (s: string) => new URLSearchParams(s);

describe('dual-audience defaults', () => {
  it('web / Devpost build: EN + Atelier + Royal OOP', () => {
    expect(resolveDefaults(q(''), false)).toEqual({ mode: 'judge', lang: 'en', theme: 'atelier', preset: 'royal-oop' });
  });
  it('?mode=classroom: 中文 + Monument + Ladder 1', () => {
    expect(resolveDefaults(q('?mode=classroom'), false)).toEqual({ mode: 'classroom', lang: 'zh', theme: 'monument', preset: 'ladder-grade-stats-1' });
  });
  it('CLASSROOM_DEFAULT=1 build defaults to classroom; ?mode=judge still flips back', () => {
    expect(resolveDefaults(q(''), true).mode).toBe('classroom');
    expect(resolveDefaults(q('?mode=judge'), true)).toMatchObject({ lang: 'en', theme: 'atelier', preset: 'royal-oop' });
  });
  it('explicit params win and invalid values fall back', () => {
    expect(resolveDefaults(q('?mode=classroom&lang=en&theme=atelier&preset=ladder-5'), false)).toMatchObject({ lang: 'en', theme: 'atelier', preset: 'ladder-grade-stats-5' });
    expect(resolveDefaults(q('?lang=klingon&theme=neon&preset=nope'), false)).toMatchObject({ lang: 'en', theme: 'atelier', preset: 'royal-oop' });
    expect(resolvePresetId('ladder3')).toBe('ladder-grade-stats-3');
  });
});

describe('@glider directive writer (click-to-swap)', () => {
  it('inserts a Python directive at the top (after a shebang) and a // directive for JS/TS', () => {
    const py = writeDirective('#!/usr/bin/env python3\nprint(1)\n', 'python', 'wings', 'royal_glider');
    expect(py.code.split('\n')[1]).toBe('# @glider wings=royal_glider');
    expect(py.line).toBe(2);
    const ts = writeDirective('export const a = 1;\n', 'typescript', 'nose', 'needle');
    expect(ts.code.startsWith('// @glider nose=needle\n')).toBe(true);
    expect(ts.line).toBe(1);
  });

  it('updates an existing key in place, appends new keys to the same line and keeps other keys', () => {
    let code = '# @glider name="My Plane" wings=ragged_scrap\nx = 1\n';
    code = writeDirective(code, 'python', 'wings', 'royal_glider').code;
    expect(code.split('\n')[0]).toBe('# @glider name="My Plane" wings=royal_glider');
    const e = writeDirective(code, 'python', 'trail', 'gold_notes');
    expect(e.code.split('\n')[0]).toBe('# @glider name="My Plane" wings=royal_glider trail=gold_notes');
    expect(directiveLines(e.code)).toEqual([1]);
  });

  it('removes a key, and the whole line once it is empty', () => {
    const one = '# @glider wings=royal_glider\nx = 1\n';
    expect(writeDirective(one, 'python', 'wings', null)).toEqual({ code: 'x = 1\n', line: null });
    const two = '# @glider wings=royal_glider tail=twin_fin\nx = 1\n';
    expect(writeDirective(two, 'python', 'wings', null).code).toBe('# @glider tail=twin_fin\nx = 1\n');
    expect(clearDirectives(two, 'python')).toBe('x = 1\n');
  });

  it('honesty: picking any variant on any preset never changes scores, grade, hash or flight distance', () => {
    const picks: [Parameters<typeof writeDirective>[2], string][] = [
      ['nose', 'crushed'],
      ['wings', 'royal_glider'],
      ['tail', 'torn_tail'],
      ['paper', 'graph_scrap'],
      ['trail', 'glitch_smoke'],
    ];
    for (const p of PRESETS) {
      const before = buildSpec(p.code, { language: p.language });
      const dist = simulateFlight(before).distanceM;
      let code = p.code;
      for (const [k, v] of picks) {
        code = writeDirective(code, p.language, k, v).code;
        const after = buildSpec(code, { language: p.language });
        expect(after.total, `${p.id} ${k}`).toBe(before.total);
        expect(after.grade).toBe(before.grade);
        expect(after.scores).toEqual(before.scores);
        expect(after.sourceHash).toBe(before.sourceHash);
        expect(simulateFlight(after).distanceM).toBe(dist);
      }
      const dressed = buildSpec(code, { language: p.language });
      expect(dressed.appearance.wings.variant).toBe('royal_glider');
      expect(dressed.appearance.aeroFx.trailStyle).toBe('glitch_smoke');
      expect(buildSpec(clearDirectives(code, p.language), { language: p.language }).appearance.wings.variant).toBe(before.appearance.wings.variant);
    }
  });
});

describe('line ownership (3D <-> code)', () => {
  it('maps each module to the lines that shaped it, and finding lines back to modules', () => {
    const p = getPreset('spaghetti-script')!;
    const { spec, facts } = buildSpecWithFacts(p.code, { language: p.language });
    const hw = moduleLines(spec, 'hardware', facts);
    expect(hw.lines.length).toBeGreaterThan(0);
    expect(hw.primary).toBe(hw.lines[0]);
    expect(modulesAtLine(spec, hw.primary!)).toContain('hardware');
    const wings = moduleLines(spec, 'wings', facts);
    expect(wings.lines.length).toBeGreaterThan(0);
    for (const l of [...hw.lines, ...wings.lines]) expect(l).toBeGreaterThan(0);
  });

  it('includes the directive line for a cosmetic override', () => {
    const p = getPreset('royal-oop')!;
    const code = writeDirective(p.code, 'python', 'tail', 'torn_tail').code;
    const { spec, facts } = buildSpecWithFacts(code, { language: 'python' });
    expect(moduleLines(spec, 'tail', facts).lines).toContain(1);
  });
});

describe('GitHub / local importer', () => {
  it('rewrites blob URLs to raw.githubusercontent.com', () => {
    const t = parseGithubInput('https://github.com/pallets/flask/blob/main/src/flask/helpers.py');
    expect(t).toMatchObject({ kind: 'file', rawUrl: 'https://raw.githubusercontent.com/pallets/flask/main/src/flask/helpers.py' });
  });
  it('accepts owner/repo shorthand, raw and jsDelivr links', () => {
    expect(parseGithubInput('expressjs/express')).toMatchObject({ kind: 'repo', owner: 'expressjs', repo: 'express' });
    expect(parseGithubInput('https://raw.githubusercontent.com/a/b/dev/x.ts')).toMatchObject({ kind: 'file', ref: 'dev', path: 'x.ts' });
    expect(parseGithubInput('https://cdn.jsdelivr.net/gh/a/b@v1/lib/y.mjs')).toMatchObject({ kind: 'file', ref: 'v1', path: 'lib/y.mjs' });
  });
  it('rejects other hosts and unsupported extensions', () => {
    expect(() => parseGithubInput('https://evil.example.com/a/b/blob/main/x.py')).toThrow(ImportError);
    try {
      parseGithubInput('https://github.com/a/b/blob/main/image.png');
    } catch (e) {
      expect((e as ImportError).kind).toBe('extension');
    }
  });

  const respond = (status: number, body = '', headers: Record<string, string> = {}) => async () => new Response(status === 204 ? null : body, { status, headers });
  const kindOf = async (p: Promise<unknown>) => p.then(() => 'ok', (e: ImportError) => e.kind);

  it('maps 404, 403, 429, oversized and offline failures to bilingual error kinds', async () => {
    const url = 'https://github.com/a/b/blob/main/x.py';
    expect(await kindOf(importFromGithub(url, { fetchImpl: respond(404) as typeof fetch }))).toBe('notFound');
    expect(await kindOf(importFromGithub(url, { fetchImpl: respond(403) as typeof fetch }))).toBe('forbidden');
    expect(await kindOf(importFromGithub(url, { fetchImpl: respond(429) as typeof fetch }))).toBe('rateLimit');
    expect(await kindOf(importFromGithub(url, { fetchImpl: respond(200, 'x'.repeat(MAX_BYTES + 10)) as typeof fetch }))).toBe('tooLarge');
    const offline = (async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    expect(await kindOf(importFromGithub(url, { fetchImpl: offline }))).toBe('network');
    expect(await kindOf(importFromGithub('expressjs/express', { fetchImpl: respond(403, '{}', { 'x-ratelimit-remaining': '0' }) as typeof fetch }))).toBe('rateLimit');
  });

  it('falls back to jsDelivr when raw.githubusercontent.com is rate limited', async () => {
    const seen: string[] = [];
    const f = (async (u: string) => {
      seen.push(u);
      return u.includes('jsdelivr') ? new Response('def ok():\n    return 1\n') : new Response('', { status: 429 });
    }) as unknown as typeof fetch;
    const file = await importFromGithub('https://github.com/a/b/blob/main/ok.py', { fetchImpl: f });
    expect(file).toMatchObject({ name: 'ok.py', language: 'python' });
    expect(seen[1]).toContain('cdn.jsdelivr.net/gh/a/b@main/ok.py');
  });

  it('owner/repo picks the first code file from the Contents API', async () => {
    const listing = [
      { type: 'file', name: 'README.md', path: 'README.md', size: 10, download_url: 'https://raw.githubusercontent.com/a/b/main/README.md' },
      { type: 'file', name: 'app.py', path: 'app.py', size: 30, download_url: 'https://raw.githubusercontent.com/a/b/main/app.py' },
    ];
    expect(pickCodeFile(listing)?.name).toBe('app.py');
    const f = (async (u: string) => (u.includes('api.github.com') ? new Response(JSON.stringify(listing)) : new Response('print("hi")\n'))) as unknown as typeof fetch;
    expect(await importFromGithub('a/b', { fetchImpl: f })).toMatchObject({ name: 'app.py', code: 'print("hi")\n' });
  });

  it('local files: extension, size and binary guards', async () => {
    const file = (name: string, text: string, size = text.length) => ({ name, size, text: async () => text });
    expect((await importLocalFile(file('a.ts', 'const a = 1;\n'))).language).toBe('typescript');
    expect(await kindOf(importLocalFile(file('a.exe', 'MZ')))).toBe('extension');
    expect(await kindOf(importLocalFile(file('a.py', 'x', MAX_BYTES + 1)))).toBe('tooLarge');
    expect(await kindOf(importLocalFile(file('a.js', 'a\u0000b')))).toBe('binary');
  });

  it('ships 3 offline snapshots that analyze cleanly', () => {
    expect(SNAPSHOTS.map((s) => s.id)).toEqual(['flask', 'express', 'router']);
    for (const s of SNAPSHOTS) {
      const spec = buildSpec(s.code, { language: s.language });
      expect(spec.stats.loc.code, s.id).toBeGreaterThan(20);
      expect(spec.warnings.filter((w) => w.code === 'syntax')).toEqual([]);
    }
  });
});

describe('100% code-driven Unlock Codex', () => {
  const resolveExample = (ex: CodexExample) => {
    if (ex.kind === 'snippet') return { code: ex.code, language: ex.language };
    const p = getPreset(ex.presetId);
    expect(p, `preset ${ex.presetId} exists`).toBeDefined();
    return { code: p!.code, language: p!.language };
  };

  it('every visual variant recipe unlocks its exact base DNA variant from real code (no @glider tricks)', () => {
    const table: [keyof typeof CODEX_RECIPES, readonly string[]][] = [
      ['nose', NOSE_VARIANTS],
      ['wings', WING_VARIANTS],
      ['tail', TAIL_VARIANTS],
      ['paper', PAPER_VARIANTS],
      ['aeroFx', TRAIL_STYLES],
    ];
    for (const [mod, variants] of table) {
      for (const variant of variants) {
        const recipe = CODEX_RECIPES[mod][variant];
        expect(recipe, `${mod}.${variant} recipe exists`).toBeDefined();
        const sample = resolveExample(recipe!.example);
        expect(sample.code).not.toContain('@glider');
        const spec = buildSpec(sample.code, { language: sample.language });
        const actual =
          mod === 'nose'
            ? spec.base.nose.variant
            : mod === 'wings'
              ? spec.base.wings.variant
              : mod === 'tail'
                ? spec.base.tail.variant
                : mod === 'paper'
                  ? spec.base.paper.variant
                  : spec.base.aeroFx.trailStyle;
        expect(actual, `${mod}.${variant} unlocked authentically`).toBe(variant);
      }
    }
  });

  it('every positive hardware recipe unlocks that gear item from real code', () => {
    for (const recipe of POSITIVE_GEAR_RECIPES) {
      const sample = resolveExample(recipe.example);
      const spec = buildSpec(sample.code, { language: sample.language });
      expect(spec.base.hardware.items.some((i) => i.kind === recipe.kind), recipe.kind).toBe(true);
    }
  });
});
