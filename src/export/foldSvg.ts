// Printable A4 portrait fold pattern (SVG string). Pure TypeScript: no DOM, no three.js.
// - Crease family comes from `spec.base` (the code's true DNA), never from cosmetic `appearance`.
// - The user's real source is printed along both wings; red-pen findings are circled / underlined;
//   paperclip findings get a `📎 L{n}` weight callout.
// - Grade seal, predicted distance and 4 folding steps in the active language.
// Page: viewBox 0 0 794 1123 (A4 210 x 297 mm at 96 dpi), nose up.
import { translate, type Lang } from '../i18n/dict';
import { simulateFlight } from '../sim/index';
import type { ModuleId, NoseVariant, OrigamiChimeraSpec, RedInkStyle, TailVariant, WingVariant } from '../spec/types';

export const PAGE_W = 794;
export const PAGE_H = 1123;
export const MAX_PRINT_LINES = 400;
const MM = PAGE_W / 210;
const CX = PAGE_W / 2;
const BAND_TOP = 1014;
const CODE_BOTTOM = 1004;

export const COLORS = {
  valley: '#1d4ed8',
  mountain: '#f0644f',
  dart: '#7c3aed',
  wing: '#059669',
  cut: '#111827',
  red: '#c8102e',
  code: '#59606b',
  ink: '#1f2430',
} as const;

export interface FoldSvgInput {
  spec: OrigamiChimeraSpec;
  code: string;
  lang: Lang;
  /** File name shown in the header, e.g. `royal-oop.py`. */
  title: string;
  /** Optional player / grandmaster name emblazoned on the artifact fold sheet. */
  pilotName?: string;
  /** Predicted flight distance in metres. Defaults to the deterministic simulation of `spec`. */
  distanceM?: number;
  /** ISO date for the footer. Defaults to today. */
  date?: string;
}

export interface FoldFamily {
  wings: WingVariant;
  nose: NoseVariant;
  tail: TailVariant;
  /** Wing fold distance from the centre line (px). */
  wingOffset: number;
  /** The dart crease runs from (CX, dartTop) to (0, dartBottom) on the left half (mirrored on the right). */
  dartTop: number;
  dartBottom: number;
  /** Royal glider: nose tip folded down first along this horizontal line (px), else null. */
  tipFold: number | null;
}

/** The fold family is derived from `spec.base` only (honesty: cosmetic overrides never change how it flies). */
export function foldFamily(spec: OrigamiChimeraSpec): FoldFamily {
  const b = spec.base;
  const wings = b.wings.variant;
  const royal = wings === 'royal_glider';
  return {
    wings,
    nose: b.nose.variant,
    tail: b.tail.variant,
    wingOffset: (royal ? 15 : wings === 'fractal_batwing' ? 18 : 20) * MM,
    dartTop: royal ? 60 * MM : 0,
    dartBottom: royal ? 180 * MM : 253.5 * MM,
    tipFold: royal ? 60 * MM : null,
  };
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const f1 = (n: number): string => (Math.round(n * 10) / 10).toString();

function line(x1: number, y1: number, x2: number, y2: number, color: string, dash: string | null, w = 1.5): string {
  return `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" stroke="${color}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''} stroke-linecap="round"/>`;
}

/** Approximate rendered width (CJK = 1 em, others ~0.56 em). */
function textWidth(s: string, size: number): number {
  let w = 0;
  for (const ch of s) w += /[\u2e80-\u9fff\uff00-\uffef]/.test(ch) ? size : /\p{Extended_Pictographic}/u.test(ch) ? size * 1.1 : size * 0.56;
  return w;
}

/** Greedy word wrap (CJK text wraps per character). */
export function wrapText(s: string, size: number, maxW: number): string[] {
  const tokens = s.match(/[\u2e80-\u9fff\uff00-\uffef]|[^\s\u2e80-\u9fff\uff00-\uffef]+\s*|\s+/g) ?? [s];
  const out: string[] = [];
  let cur = '';
  for (const tok of tokens) {
    if (cur && textWidth(cur + tok.trimEnd(), size) > maxW) {
      out.push(cur.trimEnd());
      cur = tok.trimStart();
    } else cur += tok;
  }
  if (cur.trim()) out.push(cur.trimEnd());
  return out;
}

function textBlock(lines: string[], x: number, y: number, size: number, lh: number, attrs = ''): string {
  return lines.map((l, i) => `<text x="${f1(x)}" y="${f1(y + i * lh)}" font-size="${size}"${attrs}>${esc(l)}</text>`).join('');
}

/** Deterministic wobble so the red pen looks hand drawn. */
function wobble(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296 - 0.5;
  };
}

function redMark(style: RedInkStyle, x: number, y: number, w: number, fs: number, seed: number): string {
  const r = wobble(seed);
  const red = COLORS.red;
  const base = y + fs * 0.28;
  switch (style) {
    case 'circle':
    case 'arrow_note': {
      const cx = x + w / 2;
      const cy = y - fs * 0.32;
      const rx = w / 2 + 4;
      const ry = fs * 0.85;
      const pts: string[] = [];
      for (let i = 0; i <= 26; i++) {
        const a = (i / 24) * Math.PI * 2 - 0.4;
        const k = 1 + r() * 0.08;
        pts.push(`${f1(cx + Math.cos(a) * rx * k)},${f1(cy + Math.sin(a) * ry * k)}`);
      }
      return `<polyline points="${pts.join(' ')}" fill="none" stroke="${red}" stroke-width="1.3" stroke-linejoin="round" opacity="0.9"/>`;
    }
    case 'wave_underline': {
      let d = `M${f1(x)},${f1(base)}`;
      const step = 4;
      for (let i = 0, px = x; px < x + w; i++, px += step) d += ` Q${f1(px + step / 2)},${f1(base + (i % 2 ? -2.2 : 2.2))} ${f1(px + step)},${f1(base)}`;
      return `<path d="${d}" fill="none" stroke="${red}" stroke-width="1.1"/>`;
    }
    case 'strike':
      return line(x - 2, y - fs * 0.3 + r(), x + w + 2, y - fs * 0.3 - r(), red, null, 1.2);
    default:
      return `${line(x, base, x + w, base + r(), red, null, 1.2)}`;
  }
}

function stepBadge(n: number, x: number, y: number, color: string): string {
  return `<g><circle cx="${f1(x)}" cy="${f1(y)}" r="9" fill="#ffffff" stroke="${color}" stroke-width="1.6"/><text x="${f1(x)}" y="${f1(y + 3.6)}" font-size="10.5" font-weight="700" text-anchor="middle" fill="${color}">${n}</text></g>`;
}

function scissors(x: number, y: number): string {
  return `<text x="${f1(x)}" y="${f1(y)}" font-size="11" fill="${COLORS.cut}">✂</text>`;
}

const MODULE_VARIANT: Record<Exclude<ModuleId, 'hardware'>, (s: OrigamiChimeraSpec['appearance']) => string> = {
  nose: (a) => a.nose.variant,
  wings: (a) => a.wings.variant,
  tail: (a) => a.tail.variant,
  paper: (a) => a.paper.variant,
  aeroFx: (a) => a.aeroFx.trailStyle,
};

export function buildFoldSvg(input: FoldSvgInput): string {
  const { spec, lang } = input;
  const tr = (k: string, p?: Record<string, string | number>): string => translate(lang, k, p);
  const fam = foldFamily(spec);
  const distance = input.distanceM ?? simulateFlight(spec).distanceM;
  const date = input.date ?? new Date().toISOString().slice(0, 10);
  const out: string[] = [];

  // ------------------------------------------------------------ crease geometry
  const yDart = (x: number): number => fam.dartTop + ((CX - x) * (fam.dartBottom - fam.dartTop)) / CX;
  const xDart = (y: number): number => CX - ((y - fam.dartTop) * CX) / (fam.dartBottom - fam.dartTop);
  const wingX = CX - fam.wingOffset;
  const creases: string[] = [];
  // Centre valley fold.
  creases.push(line(CX, 0, CX, PAGE_H, COLORS.valley, '9 6', 1.6));
  // Nose corners -> centre (mountain, coral), symmetric.
  const noseTop = fam.tipFold ?? 0;
  for (const s of [-1, 1]) creases.push(line(CX, noseTop, CX + s * CX, noseTop + CX, COLORS.mountain, '12 4 2 4', 1.6));
  // Royal glider: tip folded down first.
  if (fam.tipFold !== null) creases.push(line(0, fam.tipFold, PAGE_W, fam.tipFold, COLORS.dart, '10 4', 1.4));
  // Dart creases (violet).
  for (const s of [-1, 1]) creases.push(line(CX, fam.dartTop, CX + s * CX, fam.dartBottom, COLORS.dart, '10 4', 1.5));
  // Wing folds (emerald) from the dart crease to the trailing edge.
  for (const s of [-1, 1]) creases.push(line(CX + s * fam.wingOffset, yDart(wingX), CX + s * fam.wingOffset, PAGE_H, COLORS.wing, '6 4', 1.6));
  // Nose extras (mountain folds).
  const noseBack: Record<NoseVariant, number[]> = { needle: [], ogive: [12 * MM], blunt: [20 * MM], crushed: [20 * MM, 40 * MM] };
  for (const d of noseBack[fam.nose]) {
    const y = noseTop + d;
    creases.push(line(CX - d, y, CX + d, y, COLORS.mountain, '12 4 2 4', 1.3));
  }
  if (fam.nose === 'needle') for (const s of [-1, 1]) creases.push(line(CX, noseTop, CX + s * CX * 0.3, noseTop + CX * 0.75, COLORS.mountain, '12 4 2 4', 1.1));
  // Wing silhouette accent per variant.
  const accents: string[] = [];
  if (fam.wings === 'royal_glider') {
    for (const s of [-1, 1]) accents.push(`<path d="M${f1(CX + s * fam.wingOffset)},${f1(PAGE_H - 4)} Q${f1(CX + s * CX * 0.6)},${f1(PAGE_H - 70)} ${f1(CX + s * (CX - 6))},${f1(PAGE_H - 30)}" fill="none" stroke="#c9a227" stroke-width="1.2" stroke-dasharray="2 4" opacity="0.8"/>`);
  } else if (fam.wings === 'supersonic_dart') {
    for (const s of [-1, 1]) accents.push(line(CX + s * fam.wingOffset, PAGE_H - 6, CX + s * (CX - 8), PAGE_H - 160, '#94a3b8', '2 5', 1));
  } else if (fam.wings === 'fractal_batwing') {
    const depth = Math.max(1, spec.base.wings.fractalDepth) * 9 + 10;
    for (const s of [-1, 1]) {
      const x0 = CX + s * (fam.wingOffset + 14);
      const x1 = CX + s * (CX - 10);
      const seg = (x1 - x0) / 3;
      let d = `M${f1(x0)},${PAGE_H - 2}`;
      for (let i = 0; i < 3; i++) d += ` Q${f1(x0 + seg * (i + 0.5))},${f1(PAGE_H - 2 - depth * 2)} ${f1(x0 + seg * (i + 1))},${PAGE_H - 2}`;
      accents.push(`<path d="${d}" fill="none" stroke="${COLORS.cut}" stroke-width="1.1"/>`, scissors(x0 + seg * 0.4 - 6, PAGE_H - depth - 4));
    }
  } else {
    for (const s of [-1, 1]) {
      let d = `M${f1(CX + s * (CX - 22))},${f1(yDart(22) + 20)}`;
      for (let y = yDart(22) + 20, i = 0; y < PAGE_H - 10; y += 14, i++) d += ` L${f1(CX + s * (CX - 22 + (i % 2 ? 6 : -6)))},${f1(y + 14)}`;
      accents.push(`<path d="${d}" fill="none" stroke="#9ca3af" stroke-width="1" stroke-dasharray="1.5 3"/>`);
    }
  }
  // Tail cuts.
  if (fam.tail === 'twin_fin') {
    for (const s of [-1, 1]) {
      const x = CX + s * fam.wingOffset * 0.5;
      accents.push(line(x, PAGE_H, x, PAGE_H - 25 * MM, COLORS.cut, null, 1.1), scissors(x + (s > 0 ? 3 : -13), PAGE_H - 25 * MM + 8));
    }
  } else if (fam.tail === 'vortex_canard') {
    for (const s of [-1, 1]) {
      const x = CX + s * fam.wingOffset;
      const y = yDart(wingX) + 70;
      accents.push(line(x, y, x + s * 40, y + 26, COLORS.cut, null, 1.1), scissors(x + s * 44 - 5, y + 32));
    }
  }

  // ------------------------------------------------------------ code on the wings
  const src = input.code.replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
  const allLines = src.split('\n');
  if (allLines.length && allLines[allLines.length - 1] === '') allLines.pop();
  const printable = allLines.slice(0, MAX_PRINT_LINES);
  const wx = wingX - 6;
  const yTop = Math.max(yDart(wx - 120), fam.dartTop + 120);
  const half = Math.ceil(printable.length / 2);
  const lh = Math.min(12.5, Math.max(6.4, (CODE_BOTTOM - yTop) / Math.max(1, half)));
  const fs = Math.round(lh * 0.8 * 10) / 10;
  const charW = fs * 0.6;
  // Short files sit low on the wings, where the panels are widest.
  const yStart = Math.max(yTop, CODE_BOTTOM - half * lh - lh);
  const avail = CODE_BOTTOM - yStart;
  const leftMargin = Math.max(0, xDart(yStart)) + 5;
  const perWing = Math.max(1, Math.floor(avail / lh));
  const leftLines = printable.slice(0, Math.min(half, perWing));
  const rightLines = printable.slice(half, half + perWing);
  const hidden = allLines.length - leftLines.length - rightLines.length;

  const findingByKey = new Map(spec.findings.map((f) => [f.key, f]));
  const redByLine = new Map<number, { style: RedInkStyle; col: number; endCol: number; key: string }[]>();
  for (const m of spec.base.paper.redInk) {
    const f = findingByKey.get(m.findingKey);
    if (!f) continue;
    const arr = redByLine.get(f.line) ?? [];
    arr.push({ style: m.style, col: f.col, endCol: f.endCol, key: m.findingKey });
    redByLine.set(f.line, arr);
  }
  const clipLines = new Set<number>();
  for (const it of spec.base.hardware.items) {
    if (it.kind !== 'paperclip') continue;
    for (const k of it.findingKeys) {
      const f = findingByKey.get(k);
      if (f) clipLines.add(f.line);
    }
  }

  const codeL: string[] = [];
  const codeR: string[] = [];
  const codeExtra: string[] = [];
  const marks: string[] = [];
  const callouts: string[] = [];
  const wingPoly = (s: -1 | 1): string => {
    const xi = (x: number): number => (s < 0 ? x : PAGE_W - x);
    return [[wx, yDart(wx)], [wx, BAND_TOP - 4], [0, BAND_TOP - 4], [0, Math.min(yDart(0), BAND_TOP - 4)]].map(([x, y]) => `${f1(xi(x!))},${f1(y!)}`).join(' ');
  };
  const printWing = (rows: string[], first: number, side: -1 | 1): void => {
    rows.forEach((text, i) => {
      const n = first + i + 1;
      const y = yStart + (i + 1) * lh - lh * 0.25;
      const edge = Math.max(0, xDart(y - fs));
      // One left margin per wing (indentation stays readable); the clip path trims the slanted outer edge.
      const x0 = side < 0 ? leftMargin : CX + fam.wingOffset + 6;
      const maxW = side < 0 ? wx - 3 - x0 : PAGE_W - edge - 5 - x0;
      const maxChars = Math.max(0, Math.floor(maxW / charW));
      if (maxChars <= 0) return;
      const shown = text.length > maxChars ? text.slice(0, Math.max(0, maxChars - 1)) + '…' : text;
      if (shown.trim()) (side < 0 ? codeL : codeR).push(`<text x="${f1(x0)}" y="${f1(y)}">${esc(shown).replace(/ /g, '\u00a0')}</text>`);
      for (const m of redByLine.get(n) ?? []) {
        const c0 = Math.min(Math.max(0, m.col - 1), Math.max(0, shown.length - 1));
        const c1 = Math.min(Math.max(c0 + 1, m.endCol - 1), shown.length);
        const lead = (text.match(/^ */)?.[0].length ?? 0);
        const a = Math.max(c0, Math.min(lead, c1 - 1));
        marks.push(redMark(m.style, x0 + a * charW, y, Math.max(charW * 2, (c1 - a) * charW), fs, n * 31 + m.col));
      }
      if (clipLines.has(n)) {
        const tx = side < 0 ? wx + 8 : CX + fam.wingOffset - 8;
        const label = tr('svg.weight', { line: n });
        callouts.push(
          line(side < 0 ? x0 + Math.min(shown.length, 40) * charW + 2 : x0 - 2, y - fs * 0.3, tx + (side < 0 ? -2 : 2), y - fs * 0.3, COLORS.red, '2 2', 0.8),
          `<text x="${f1(tx)}" y="${f1(y)}" font-size="9" font-weight="700" fill="${COLORS.red}" text-anchor="${side < 0 ? 'start' : 'end'}">${esc(label)}</text>`,
        );
      }
    });
  };
  printWing(leftLines, 0, -1);
  printWing(rightLines, half, 1);
  if (hidden > 0) {
    const yMore = yStart + perWing * lh + lh * 0.6;
    codeExtra.push(`<text x="${f1(CX + fam.wingOffset + 6)}" y="${f1(Math.min(yMore, CODE_BOTTOM + 6))}" font-style="italic">${esc(tr('svg.more', { count: hidden }))}</text>`);
  }

  // ------------------------------------------------------------ header (nose, top-left corner)
  const header: string[] = [];
  const owner = input.pilotName?.trim() ?? '';
  header.push(`<text x="14" y="24" font-size="12.5" font-weight="700" fill="${COLORS.ink}">${esc(tr('svg.heading'))}</text>`);
  header.push(`<text x="14" y="40" font-size="10" fill="${COLORS.code}" font-family="'Cascadia Mono', Consolas, monospace">${esc(tr('svg.file', { name: input.title }))}</text>`);
  let famY = 56;
  if (owner) {
    header.push(`<text x="14" y="55" font-size="9.5" font-weight="700" fill="#b3102a">${esc(tr('svg.owner', { name: owner }))}</text>`);
    famY = 70;
  }
  header.push(textBlock(wrapText(tr(`svg.family.${fam.wings}`), 9, 250), 14, famY, 9, 11.5, ` fill="${COLORS.dart}"`));
  // Step badges on the creases.
  const badges = [
    stepBadge(1, CX - CX * 0.5, noseTop + CX * 0.5 - 14, COLORS.mountain),
    stepBadge(1, CX + CX * 0.5, noseTop + CX * 0.5 - 14, COLORS.mountain),
    stepBadge(2, xDart(fam.dartTop + (fam.dartBottom - fam.dartTop) * 0.8) - 14, fam.dartTop + (fam.dartBottom - fam.dartTop) * 0.8, COLORS.dart),
    stepBadge(2, PAGE_W - xDart(fam.dartTop + (fam.dartBottom - fam.dartTop) * 0.8) + 14, fam.dartTop + (fam.dartBottom - fam.dartTop) * 0.8, COLORS.dart),
    stepBadge(3, CX, 330, COLORS.valley),
    stepBadge(4, wingX, 960, COLORS.wing),
    stepBadge(4, PAGE_W - wingX, 960, COLORS.wing),
  ];

  // ------------------------------------------------------------ bottom band: steps, seal, legend
  const band: string[] = [];
  band.push(`<rect x="0" y="${BAND_TOP}" width="${PAGE_W}" height="${PAGE_H - BAND_TOP}" fill="#ffffff" opacity="0.82"/>`);
  band.push(`<text x="14" y="${BAND_TOP + 14}" font-size="10.5" font-weight="700" fill="${COLORS.ink}">${esc(tr('svg.steps'))}</text>`);
  let sy = BAND_TOP + 27;
  for (let i = 1; i <= 4; i++) {
    const wrapped = wrapText(`${i}. ${tr(`svg.step.${i}`)}`, 8.4, 330);
    band.push(textBlock(wrapped.slice(0, 2), 14, sy, 8.4, 10.2, ` fill="${COLORS.ink}"`));
    sy += Math.min(2, wrapped.length) * 10.2 + 1.5;
  }
  const g = spec.grade;
  const sealColor = g === 'S' ? '#b3102a' : g === 'A' ? '#b8892e' : g === 'B' ? '#1fb58f' : g === 'C' ? '#2d6cdf' : g === 'D' ? '#6b6964' : COLORS.red;
  const sealY = BAND_TOP + 50;
  band.push(
    `<g><circle cx="${CX}" cy="${sealY}" r="31" fill="${g === 'F' ? '#fff7e6' : sealColor}" stroke="${sealColor}" stroke-width="2.5"/>`,
    `<circle cx="${CX}" cy="${sealY}" r="25" fill="none" stroke="${g === 'F' ? sealColor : '#ffffff'}" stroke-width="1" stroke-dasharray="3 2" opacity="0.75"/>`,
    `<text x="${CX}" y="${sealY + 12}" font-size="34" font-weight="700" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" fill="${g === 'F' ? sealColor : '#fff6ea'}">${g}</text></g>`,
    `<text x="${CX}" y="${sealY + 46}" font-size="9" text-anchor="middle" fill="${COLORS.ink}">${esc(tr('svg.score', { score: spec.total.toFixed(1) }))}</text>`,
  );
  const rx = CX + 48;
  band.push(`<text x="${rx}" y="${BAND_TOP + 15}" font-size="11.5" font-weight="700" fill="${COLORS.ink}">${esc(tr('svg.distance', { dist: Math.round(distance) }))}</text>`);
  const legend: [string, string, string | null][] = [
    ['svg.legend.valley', COLORS.valley, '9 6'],
    ['svg.legend.mountain', COLORS.mountain, '12 4 2 4'],
    ['svg.legend.dart', COLORS.dart, '10 4'],
    ['svg.legend.wing', COLORS.wing, '6 4'],
    ['svg.legend.cut', COLORS.cut, null],
  ];
  legend.forEach(([k, c, d], i) => {
    const lx = rx + (i % 3) * 112;
    const ly = BAND_TOP + 31 + Math.floor(i / 3) * 14;
    band.push(line(lx, ly - 3, lx + 26, ly - 3, c, d, 1.6), `<text x="${lx + 31}" y="${ly}" font-size="8.6" fill="${COLORS.ink}">${esc(tr(k))}</text>`);
  });
  const a = spec.appearance;
  const variants = (Object.keys(MODULE_VARIANT) as (keyof typeof MODULE_VARIANT)[]).map((m) => {
    const v = MODULE_VARIANT[m](a);
    const baseV = MODULE_VARIANT[m](spec.base);
    return `${tr(`module.${m}.name`)}: ${tr(`module.${m}.${v}.name`)}${v !== baseV ? ` ${tr('svg.cosmetic')}` : ''}`;
  });
  band.push(textBlock(wrapText(variants.join(' · '), 8, 340).slice(0, 3), rx, BAND_TOP + 64, 8, 10, ` fill="${COLORS.code}"`));
  band.push(`<text x="${PAGE_W - 12}" y="${PAGE_H - 8}" font-size="7.5" text-anchor="end" fill="#9aa1ab">${esc(tr('svg.footer', { date }))}</text>`);

  out.push(
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 ${PAGE_W} ${PAGE_H}" font-family="'Segoe UI', 'Microsoft YaHei', 'PingFang SC', Arial, sans-serif" data-grade="${g}" data-family="${fam.wings}">`,
    `<title>${esc(tr('svg.heading'))} · ${esc(input.title)}</title>`,
    `<defs><clipPath id="cg-wl"><polygon points="${wingPoly(-1)}"/></clipPath><clipPath id="cg-wr"><polygon points="${wingPoly(1)}"/></clipPath></defs>`,
    `<rect width="${PAGE_W}" height="${PAGE_H}" fill="#fffdf8"/>`,
    `<g id="code" font-family="'Cascadia Mono', 'Courier New', monospace" font-size="${fs}" fill="${COLORS.code}" xml:space="preserve" style="white-space:pre">`,
    `<g clip-path="url(#cg-wl)">${codeL.join('')}</g>`,
    `<g clip-path="url(#cg-wr)">${codeR.join('')}</g>`,
    codeExtra.join(''),
    '</g>',
    `<g id="creases">${creases.join('')}</g>`,
    `<g id="accents">${accents.join('')}</g>`,
    `<g id="red-ink">${marks.join('')}</g>`,
    `<g id="weights">${callouts.join('')}</g>`,
    `<g id="header">${header.join('')}${badges.join('')}</g>`,
    `<g id="legend">${band.join('')}</g>`,
    '</svg>',
  );
  return out.join('\n');
}
