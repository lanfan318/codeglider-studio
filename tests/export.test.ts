import { describe, expect, it } from 'vitest';
import { buildFoldSvg, foldFamily, PAGE_H, PAGE_W, wrapText } from '../src/export/foldSvg';
import { getPreset } from '../src/presets/index';
import { buildSpec } from '../src/spec/index';
import { simulateFlight } from '../src/sim/index';

const preset = (id: string) => {
  const p = getPreset(id)!;
  return { code: p.code, spec: buildSpec(p.code, { language: p.language }) };
};

/** Minimal XML well-formedness check: balanced tags, quoted attributes, no raw `<` / `&` in text. */
function assertWellFormed(xml: string): void {
  const body = xml.replace(/^<\?xml[^>]*\?>\s*/, '');
  const stack: string[] = [];
  const re = /<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>|<!--[\s\S]*?-->/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    const text = body.slice(last, m.index);
    expect(text, `raw markup in text near ${m.index}`).not.toMatch(/[<>]|&(?!amp;|lt;|gt;|quot;|#39;)/);
    last = re.lastIndex;
    if (m[0].startsWith('<!--')) continue;
    const [, close, name, , self] = m;
    if (close) expect(stack.pop(), `closing </${name}>`).toBe(name);
    else if (!self) stack.push(name!);
  }
  expect(body.slice(last).trim()).toBe('');
  expect(stack).toEqual([]);
}

describe('A4 fold-pattern SVG', () => {
  it('is a well-formed A4 portrait SVG (794 x 1123 = 210 x 297 mm)', () => {
    const { code, spec } = preset('royal-oop');
    const svg = buildFoldSvg({ spec, code, lang: 'en', title: 'royal-oop.py', date: '2026-11-27' });
    expect(PAGE_W / PAGE_H).toBeCloseTo(210 / 297, 3);
    expect(svg).toContain('viewBox="0 0 794 1123"');
    expect(svg).toContain('width="210mm" height="297mm"');
    assertWellFormed(svg);
  });

  it('prints the actual source code on the wings', () => {
    const { code, spec } = preset('royal-oop');
    const svg = buildFoldSvg({ spec, code, lang: 'en', title: 'royal-oop.py' });
    expect(svg).toContain('class\u00a0Flight'); // spaces become no-break spaces so indentation survives
    expect(svg).toContain('clip-path="url(#cg-wl)"');
    expect(svg).toContain('clip-path="url(#cg-wr)"');
  });

  it('draws the crease families: blue valley centre, coral mountain nose, violet dart, emerald wing folds', () => {
    const { code, spec } = preset('royal-oop');
    const svg = buildFoldSvg({ spec, code, lang: 'en', title: 'x.py' });
    expect(svg).toMatch(/x1="397" y1="0" x2="397" y2="1123" stroke="#1d4ed8"/);
    expect(svg.match(/stroke="#f0644f"/g)!.length).toBeGreaterThanOrEqual(2);
    expect(svg.match(/stroke="#7c3aed"/g)!.length).toBeGreaterThanOrEqual(2);
    expect(svg.match(/stroke="#059669"/g)!.length).toBeGreaterThanOrEqual(2);
  });

  it('circles red-ink findings and adds paperclip weight callouts for messy code', () => {
    const { code, spec } = preset('spaghetti-script');
    expect(spec.base.paper.redInk.length).toBeGreaterThan(0);
    const svg = buildFoldSvg({ spec, code, lang: 'en', title: 'spaghetti.py' });
    const redInk = /<g id="red-ink">([\s\S]*?)<\/g>/.exec(svg)![1]!;
    expect(redInk).toContain('#c8102e');
    const clips = spec.base.hardware.items.filter((i) => i.kind === 'paperclip');
    if (clips.length) expect(svg).toMatch(/📎 L\d+/);
  });

  it('shows the grade seal and the predicted flight distance', () => {
    const { code, spec } = preset('spaghetti-script');
    const svg = buildFoldSvg({ spec, code, lang: 'en', title: 'spaghetti.py' });
    expect(svg).toContain(`data-grade="${spec.grade}"`);
    expect(svg).toContain(`>${spec.grade}</text>`);
    expect(svg).toContain(`Predicted flight ${Math.round(simulateFlight(spec).distanceM)} m`);
  });

  it('writes the 4 folding steps in the active language', () => {
    const { code, spec } = preset('ladder-grade-stats-1');
    const en = buildFoldSvg({ spec, code, lang: 'en', title: 'l1.py' });
    const zh = buildFoldSvg({ spec, code, lang: 'zh', title: 'l1.py' });
    expect(en).toContain('How to fold');
    expect(en).toContain('4. Fold each wing down');
    expect(zh).toContain('折法');
    expect(zh).toContain('沿蓝色中线对折');
    expect(zh).not.toContain('How to fold');
  });

  it('derives the fold family from base, never from cosmetic appearance', () => {
    const { code } = preset('spaghetti-script');
    const plain = buildSpec(code, { language: 'python' });
    const dressed = buildSpec(`# @glider wings=royal_glider nose=needle\n${code}`, { language: 'python' });
    expect(dressed.appearance.wings.variant).toBe('royal_glider');
    expect(foldFamily(dressed)).toEqual(foldFamily(plain));
    const svg = buildFoldSvg({ spec: dressed, code, lang: 'en', title: 's.py' });
    expect(svg).toContain(`data-family="${plain.base.wings.variant}"`);
    expect(svg).toContain('(cosmetic)');
  });

  it('gives each wing variant its own geometry', () => {
    const fams = ['royal-oop', 'vortex-async', 'fractal-recursion', 'spaghetti-script'].map((id) => foldFamily(preset(id).spec));
    expect(new Set(fams.map((f) => f.wings)).size).toBe(4);
    const royal = fams.find((f) => f.wings === 'royal_glider')!;
    expect(royal.tipFold).not.toBeNull();
    expect(royal.wingOffset).toBeLessThan(fams.find((f) => f.wings === 'supersonic_dart')!.wingOffset);
  });

  it('escapes code safely and stays under 400 KB with 400+ lines', () => {
    const hostile = Array.from({ length: 520 }, (_, i) => `x_${i} = "<script>alert('&${i}')</script>"  # ${'é'.repeat(40)}`).join('\n');
    const spec = buildSpec(hostile, { language: 'python' });
    const svg = buildFoldSvg({ spec, code: hostile, lang: 'zh', title: '<evil>.py' });
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&lt;script&gt;');
    expect(new TextEncoder().encode(svg).length).toBeLessThan(400 * 1024);
    expect(svg).toMatch(/还有 \d+ 行/);
    assertWellFormed(svg);
  });

  it('wraps CJK and Latin text inside the given width', () => {
    expect(wrapText('one two three four five six seven', 10, 60).length).toBeGreaterThan(1);
    expect(wrapText('沿绿色线把两侧机翼向下折平', 10, 50).every((l) => [...l].length <= 5)).toBe(true);
  });

  it('emblazons sanitized protagonist pilotName onto the printable A4 artifact sheet safely', () => {
    const { code, spec } = preset('royal-oop');
    const svg = buildFoldSvg({ spec, code, lang: 'zh', title: 'royal.py', pilotName: '陈灏东 <Pro>' });
    expect(svg).toContain('陈灏东 &lt;Pro&gt;');
    expect(svg).toContain('Pro-Max-Ultra');
    assertWellFormed(svg);
  });
});
