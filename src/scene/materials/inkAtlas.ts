// 1024² ink atlas: paper stock artwork + the user's real, syntax-colored code printed across the wings,
// red-pen marks anchored to real findings, grade stamp. Also records InkLine[] (line -> atlas rect).
// Region layout: src/scene/geometry/types.ts (ATLAS_REGIONS). Rules: visual-craft.md 5-7.
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import { mulberry32 } from '../../analysis/hash';
import type { ArtifactSkinId } from '../../progression/skins';
import type { OrigamiChimeraSpec, PaperVariant } from '../../spec/types';
import { ATLAS_REGIONS, ATLAS_SIZE, type AtlasOutline, type AtlasRegionId } from '../geometry/types';
import type { ThemeId } from '../themes';
import { THEMES } from '../themes';
import { stockBase } from './paperMaterial';
import { PEN_FONT, RULE_NOTES, gradeStamp, penArrow, penBracket, penCaret, penCircle, penNote, penStrike, penWave } from './redPen';
import { highlight, type Segment, type TokenKind } from './syntax';

export const CODE_FONT = '"Cascadia Mono", "Cascadia Code", Consolas, "JetBrains Mono", "Courier New", monospace';
export const MIN_CODE_PX = 7;
export const MAX_CODE_PX = 12;
export const MAX_RED_MARKS = 12;

export interface InkLine {
  line: number;
  region: AtlasRegionId;
  x: number;
  y: number;
  w: number;
  h: number;
  charW: number;
  baseline: number;
  /** x of the last printed character (for margin notes). */
  endX: number;
}

export interface AtlasInput {
  code: string;
  spec: OrigamiChimeraSpec;
  outlines: AtlasOutline[];
  theme: ThemeId;
  title: string;
  skinMode?: ArtifactSkinId | null;
}

type Palette = Record<TokenKind, string> & { accent: string; accent2: string };

const WHITE_MODEL_PAL: Palette = {
  plain: '#6e7787',
  kw: '#596273',
  str: '#737c8c',
  com: '#969fae',
  num: '#5f6878',
  def: '#4c5565',
  fn: '#5f6878',
  type: '#6e7787',
  dec: '#6e7787',
  self: '#5f6878',
  op: '#7d8696',
  accent: '#b8c0cc',
  accent2: '#d5dbe4',
};

const EMERALD_TEMPEST_PAL: Palette = {
  plain: '#064e3b',
  kw: '#0f766e',
  str: '#115e59',
  com: '#3f7d72',
  num: '#047857',
  def: '#022c22',
  fn: '#0d9488',
  type: '#065f46',
  dec: '#0f766e',
  self: '#134e4a',
  op: '#047857',
  accent: '#10b981',
  accent2: '#5eead4',
};

const GLACIAL_MACH_PAL: Palette = {
  plain: '#0c4a6e',
  kw: '#0369a1',
  str: '#1d4ed8',
  com: '#3b82f6',
  num: '#0284c7',
  def: '#082f49',
  fn: '#0369a1',
  type: '#1e40af',
  dec: '#0284c7',
  self: '#1e3a8a',
  op: '#0369a1',
  accent: '#38bdf8',
  accent2: '#bae6fd',
};

const ROYAL_ZENITH_PAL: Palette = {
  plain: '#3d2808',
  kw: '#7c2d12',
  str: '#4d3308',
  com: '#785a26',
  num: '#92400e',
  def: '#5c240a',
  fn: '#6b3a0c',
  type: '#7c2d12',
  dec: '#9a5a08',
  self: '#6e2b1b',
  op: '#5c3c0e',
  accent: '#d4961a',
  accent2: '#f6d26e',
};

const OVERDRIVE_PAL: Palette = {
  plain: '#f3e8ff',
  kw: '#ffd86b',
  str: '#6ff7ff',
  com: '#a78bfa',
  num: '#ff9de2',
  def: '#fff1ad',
  fn: '#7fe7ff',
  type: '#d8b4fe',
  dec: '#ffd86b',
  self: '#f472b6',
  op: '#e9d5ff',
  accent: '#ffd86b',
  accent2: '#6ff7ff',
};

const INK: Record<PaperVariant, Palette> = {
  ivory_gold: { plain: '#1a2030', kw: '#4a1d5e', str: '#2c4a10', com: '#5c4c30', num: '#6e360a', def: '#0c2f66', fn: '#163c58', type: '#5e2216', dec: '#5e4406', self: '#55243f', op: '#352818', accent: '#b8892e', accent2: '#d6b25e' },
  cobalt_blueprint: { plain: '#eaf3ff', kw: '#7fe3ff', str: '#ffd58a', com: '#8fb3e8', num: '#ffb98f', def: '#f4fbff', fn: '#bfe8ff', type: '#9dffe2', dec: '#ffd58a', self: '#cdbfff', op: '#a8c8ef', accent: '#7fe3ff', accent2: '#cfe9ff' },
  obsidian_copper: { plain: '#d9a35b', kw: '#f2c46d', str: '#e8916a', com: '#7d6f62', num: '#f0b47a', def: '#ffd98a', fn: '#e9b872', type: '#f5cf8f', dec: '#c98a4b', self: '#e0a080', op: '#b98a5a', accent: '#d97a2b', accent2: '#f2c46d' },
  graph_scrap: { plain: '#1d3f8f', kw: '#0f2a6e', str: '#2a5aa8', com: '#5a6f9a', num: '#2a4f9a', def: '#12307a', fn: '#1d3f8f', type: '#183a80', dec: '#2a4f9a', self: '#183a80', op: '#2a3f7a', accent: '#1d3f8f', accent2: '#7aa7d9' },
};

const BOLD = new Set<TokenKind>(['kw', 'def']);

// ------------------------------------------------------------------ polygon helpers

function polyPath(ctx: CanvasRenderingContext2D, poly: number[]): void {
  ctx.beginPath();
  ctx.moveTo(poly[0]!, poly[1]!);
  for (let i = 2; i < poly.length; i += 2) ctx.lineTo(poly[i]!, poly[i + 1]!);
  ctx.closePath();
}

/** Widest horizontal interval of the polygon at height y. */
function scan(poly: number[], y: number): [number, number] | null {
  const xs: number[] = [];
  const n = poly.length / 2;
  for (let i = 0; i < n; i++) {
    const x0 = poly[i * 2]!;
    const y0 = poly[i * 2 + 1]!;
    const x1 = poly[((i + 1) % n) * 2]!;
    const y1 = poly[((i + 1) % n) * 2 + 1]!;
    if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) xs.push(x0 + ((y - y0) / (y1 - y0)) * (x1 - x0));
  }
  xs.sort((a, b) => a - b);
  let best: [number, number] | null = null;
  for (let i = 0; i + 1 < xs.length; i += 2) if (!best || xs[i + 1]! - xs[i]! > best[1] - best[0]) best = [xs[i]!, xs[i + 1]!];
  return best;
}

function band(poly: number[], y0: number, y1: number): [number, number] | null {
  let a = -Infinity;
  let b = Infinity;
  for (const y of [y0, (y0 + y1) / 2, y1]) {
    const r = scan(poly, y);
    if (!r) return null;
    a = Math.max(a, r[0]);
    b = Math.min(b, r[1]);
  }
  return b > a ? [a, b] : null;
}

function bbox(poly: number[]): [number, number, number, number] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < poly.length; i += 2) {
    x0 = Math.min(x0, poly[i]!);
    x1 = Math.max(x1, poly[i]!);
    y0 = Math.min(y0, poly[i + 1]!);
    y1 = Math.max(y1, poly[i + 1]!);
  }
  return [x0, y0, x1, y1];
}

// ------------------------------------------------------------------ atlas

interface PrintLine {
  no: number;
  segs: Segment[];
}

export class InkAtlas {
  readonly canvas: HTMLCanvasElement;
  readonly texture: CanvasTexture;
  lines: InkLine[] = [];
  lastMs = 0;
  marks = 0;
  fontPx = MAX_CODE_PX;
  truncated = 0;
  private readonly ctx: CanvasRenderingContext2D;

  constructor(anisotropy = 4) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = ATLAS_SIZE;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    this.ctx = ctx;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.generateMipmaps = true;
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.texture.magFilter = LinearFilter;
    this.texture.anisotropy = Math.min(4, anisotropy);
  }

  draw(input: AtlasInput): void {
    const t0 = performance.now();
    const { ctx } = this;
    const spec = input.spec;
    const skinMode = input.skinMode ?? null;
    const variant = spec.appearance.paper.variant;
    const pal =
      skinMode === 'white_model'
        ? WHITE_MODEL_PAL
        : skinMode === 'emerald_tempest'
          ? EMERALD_TEMPEST_PAL
          : skinMode === 'glacial_mach'
            ? GLACIAL_MACH_PAL
            : skinMode === 'royal_zenith'
              ? ROYAL_ZENITH_PAL
              : skinMode === 'celestial_overdrive'
                ? OVERDRIVE_PAL
                : INK[variant];
    const base =
      skinMode === 'white_model'
        ? '#f7f8fa'
        : skinMode === 'emerald_tempest'
          ? '#d9faee'
          : skinMode === 'glacial_mach'
            ? '#dff4ff'
            : skinMode === 'royal_zenith'
              ? '#f3dca0'
              : skinMode === 'celestial_overdrive'
                ? '#08051a'
                : stockBase(variant, spec.appearance.paper.tint);
    const rng = mulberry32((spec.appearance.paper.fiberSeed ^ 0xa71a5) >>> 0);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);
    this.paperGrain(skinMode === 'celestial_overdrive' ? 'obsidian_copper' : variant, rng);

    const wings = input.outlines.filter((o) => o.region === 'wingL' || o.region === 'wingR');
    for (const o of wings) this.wingArtwork(o, variant, pal, base, rng, skinMode);
    this.keelBand(input, pal);
    this.tailArt(spec, variant, pal);

    // Code.
    const src = highlight(input.code.replace(/\s+$/, ''), spec.language);
    const lines: PrintLine[] = [];
    let blank = 0;
    src.forEach((segs, i) => {
      const empty = segs.every((s) => !s.text.trim());
      if (empty) {
        blank++;
        if (blank > 1 || lines.length === 0) return;
      } else blank = 0;
      lines.push({ no: i + 1, segs });
    });
    this.printCode(lines, wings, pal);
    for (const o of wings) this.foldShadows(o, variant);
    this.redPen(input, wings);
    ctx.restore();
    this.texture.needsUpdate = true;
    this.lastMs = performance.now() - t0;
  }

  private paperGrain(variant: PaperVariant, rng: () => number): void {
    const { ctx } = this;
    const dark = variant === 'cobalt_blueprint' || variant === 'obsidian_copper';
    for (let i = 0; i < 2600; i++) {
      const x = rng() * ATLAS_SIZE;
      const y = rng() * ATLAS_SIZE;
      const r = 0.6 + rng() * 1.6;
      ctx.fillStyle = dark ? `rgba(255,255,255,${0.012 + rng() * 0.03})` : `rgba(90,60,20,${0.015 + rng() * 0.035})`;
      ctx.fillRect(x, y, r * (1 + rng() * 3), r * 0.5);
    }
  }

  private wingArtwork(
    o: AtlasOutline,
    variant: PaperVariant,
    pal: Palette,
    base: string,
    rng: () => number,
    skinMode: ArtifactSkinId | null = null,
  ): void {
    const { ctx } = this;
    const [x0, y0, x1, y1] = bbox(o.polygon);
    ctx.save();
    polyPath(ctx, o.polygon);
    ctx.clip();
    if (skinMode === 'white_model') {
      // Tier 1 Starter: Stark minimalist plain white-model paper airplane (纯白手折素模)
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, '#fbfcfd');
      g.addColorStop(1, '#eef1f6');
      ctx.fillStyle = g;
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      // Subtle hand-folded pencil crease guide
      ctx.strokeStyle = 'rgba(155, 166, 184, 0.25)';
      ctx.setLineDash([7, 7]);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x0 + (x1 - x0) * 0.5, y0);
      ctx.lineTo(x0 + (x1 - x0) * 0.5, y1);
      ctx.stroke();
      ctx.setLineDash([]);
      polyPath(ctx, o.polygon);
      ctx.strokeStyle = 'rgba(165, 175, 192, 0.42)';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (skinMode === 'emerald_tempest') {
      // Skin 2 · Emerald Tempest: Aerospace Jade & Pearl-White Canyon Racing Livery!
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, '#ecfdf5');
      g.addColorStop(0.5, '#6ee7b7');
      g.addColorStop(1, '#0f766e');
      ctx.fillStyle = g;
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      // Dynamic swept wind-contour racing stripes
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 6;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(x0, y0 + 80 + i * 75);
        ctx.bezierCurveTo((x0 + x1) * 0.4, y0 + 30 + i * 75, (x0 + x1) * 0.7, y0 + 130 + i * 75, x1, y0 + 70 + i * 75);
        ctx.stroke();
      }
      polyPath(ctx, o.polygon);
      ctx.strokeStyle = '#0d9488';
      ctx.lineWidth = 10;
      ctx.stroke();
      ctx.strokeStyle = '#99f6e4';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (skinMode === 'glacial_mach') {
      // Skin 3 · Glacial Mach: Frosted Crystal-Ice & Silver Prism Facet Livery!
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, '#f0f9ff');
      g.addColorStop(0.48, '#93c5fd');
      g.addColorStop(1, '#0369a1');
      ctx.fillStyle = g;
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      // Crystalline diagonal frost facet geometry
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 10; i++) {
        const px = x0 + ((i * 73) % Math.max(1, x1 - x0));
        const py = y0 + ((i * 97) % Math.max(1, y1 - y0));
        ctx.beginPath();
        ctx.moveTo(px, py - 45);
        ctx.lineTo(px + 34, py);
        ctx.lineTo(px, py + 45);
        ctx.lineTo(px - 34, py);
        ctx.closePath();
        ctx.stroke();
      }
      polyPath(ctx, o.polygon);
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 9;
      ctx.stroke();
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 3.2;
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (skinMode === 'royal_zenith') {
      // Tier 3 Past-Life Peak: Imperial 24K Burnished Champagne-Gold & Ornate Baroque Filigree!
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      const g = ctx.createRadialGradient(cx, cy, 35, cx, cy, Math.max(x1 - x0, y1 - y0) * 0.72);
      g.addColorStop(0, '#fff5d6');
      g.addColorStop(0.55, '#f2d382');
      g.addColorStop(1, '#cf9830');
      ctx.fillStyle = g;
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      // Radial imperial sunburst & gilded leaf hatching
      const rootX = o.region === 'wingL' ? x1 : x0;
      ctx.strokeStyle = 'rgba(180, 118, 20, 0.22)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 12; i++) {
        const a = (o.region === 'wingL' ? Math.PI : 0) + (i / 11 - 0.5) * 2.1;
        ctx.beginPath();
        ctx.moveTo(rootX, cy);
        ctx.lineTo(rootX + Math.cos(a) * 800, cy + Math.sin(a) * 800);
        ctx.stroke();
      }
      // Concentric baroque astrolabe arcs in warm burnished gold
      for (let i = 0; i < 4; i++) {
        ctx.strokeStyle = 'rgba(196, 130, 18, 0.34)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(rootX, cy, 95 + i * 95, 0, Math.PI * 2);
        ctx.stroke();
      }
      this.filigree(o, '#b87612', '#f4d88c');
      polyPath(ctx, o.polygon);
      ctx.strokeStyle = '#d4941a';
      ctx.lineWidth = 11;
      ctx.stroke();
      ctx.strokeStyle = '#fff1b8';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (skinMode === 'celestial_overdrive') {
      // Tier 4 Hidden Transcendent Skin: Deep Obsidian-Galaxy Lacquer + Prismatic Star-Constellations!
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, '#050212');
      g.addColorStop(0.45, '#190b3f');
      g.addColorStop(0.82, '#0b1e46');
      g.addColorStop(1, '#12082e');
      ctx.fillStyle = g;
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      // Swirling cosmic nebula wash
      const neb = ctx.createRadialGradient((x0 + x1) * 0.45, (y0 + y1) * 0.5, 20, (x0 + x1) * 0.5, (y0 + y1) * 0.5, (x1 - x0) * 0.65);
      neb.addColorStop(0, 'rgba(168, 85, 247, 0.32)');
      neb.addColorStop(0.55, 'rgba(6, 182, 212, 0.22)');
      neb.addColorStop(1, 'rgba(5, 2, 18, 0)');
      ctx.fillStyle = neb;
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      // Pinpoint starfield + golden constellations
      const stars: [number, number][] = [];
      for (let i = 0; i < 120; i++) {
        const sx = x0 + rng() * (x1 - x0);
        const sy = y0 + rng() * (y1 - y0);
        const sr = 0.9 + rng() * 2.2;
        if (i < 16) stars.push([sx, sy]);
        ctx.fillStyle =
          i % 3 === 0
            ? `rgba(95,245,255,${0.5 + rng() * 0.5})`
            : i % 3 === 1
              ? `rgba(255,216,107,${0.5 + rng() * 0.5})`
              : `rgba(240,171,252,${0.45 + rng() * 0.5})`;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255, 216, 107, 0.32)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i + 1 < stars.length; i += 2) {
        ctx.beginPath();
        ctx.moveTo(stars[i]![0], stars[i]![1]);
        ctx.lineTo(stars[i + 1]![0], stars[i + 1]![1]);
        ctx.stroke();
      }
      // Radiant golden & cyan sacred geometry arcs
      const rootX = o.region === 'wingL' ? x1 : x0;
      const midY = (y0 + y1) / 2;
      for (let i = 0; i < 5; i++) {
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(255, 216, 107, 0.56)' : 'rgba(95, 245, 255, 0.48)';
        ctx.lineWidth = i % 2 === 0 ? 2.0 : 1.4;
        ctx.beginPath();
        ctx.arc(rootX, midY, 80 + i * 88, 0, Math.PI * 2);
        ctx.stroke();
      }
      this.filigree(o, '#ffd86b', '#0d0724');
      polyPath(ctx, o.polygon);
      ctx.shadowColor = '#6ff7ff';
      ctx.shadowBlur = 18;
      ctx.strokeStyle = '#ffd86b';
      ctx.lineWidth = 8.5;
      ctx.stroke();
      ctx.strokeStyle = '#5ff5ff';
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.restore();
      return;
    }
    switch (variant) {
      case 'ivory_gold': {
        const g = ctx.createRadialGradient((x0 + x1) / 2, (y0 + y1) / 2, 40, (x0 + x1) / 2, (y0 + y1) / 2, Math.max(x1 - x0, y1 - y0) * 0.75);
        g.addColorStop(0, 'rgba(255,250,236,0.55)');
        g.addColorStop(1, 'rgba(196,160,96,0.22)');
        ctx.fillStyle = g;
        ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
        ctx.strokeStyle = 'rgba(150,110,50,0.06)';
        ctx.lineWidth = 1;
        for (let y = y0; y < y1; y += 5) {
          ctx.beginPath();
          ctx.moveTo(x0, y);
          ctx.lineTo(x1, y);
          ctx.stroke();
        }
        this.filigree(o, pal.accent, base);
        break;
      }
      case 'cobalt_blueprint': {
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, '#0f3d80');
        g.addColorStop(1, '#0a2c60');
        ctx.fillStyle = g;
        ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
        for (let x = Math.floor(x0 / 16) * 16; x < x1; x += 16) {
          ctx.strokeStyle = x % 80 === 0 ? 'rgba(190,225,255,0.30)' : 'rgba(170,210,255,0.12)';
          ctx.lineWidth = x % 80 === 0 ? 1.2 : 0.8;
          ctx.beginPath();
          ctx.moveTo(x + 0.5, y0);
          ctx.lineTo(x + 0.5, y1);
          ctx.stroke();
        }
        for (let y = Math.floor(y0 / 16) * 16; y < y1; y += 16) {
          ctx.strokeStyle = y % 80 === 0 ? 'rgba(190,225,255,0.30)' : 'rgba(170,210,255,0.12)';
          ctx.lineWidth = y % 80 === 0 ? 1.2 : 0.8;
          ctx.beginPath();
          ctx.moveTo(x0, y + 0.5);
          ctx.lineTo(x1, y + 0.5);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(200,240,255,0.55)';
        ctx.lineWidth = 1.2;
        for (let x = Math.ceil(x0 / 80) * 80; x < x1; x += 80)
          for (let y = Math.ceil(y0 / 80) * 80; y < y1; y += 80) {
            ctx.beginPath();
            ctx.moveTo(x - 5, y);
            ctx.lineTo(x + 5, y);
            ctx.moveTo(x, y - 5);
            ctx.lineTo(x, y + 5);
            ctx.stroke();
          }
        // Compass arcs.
        ctx.strokeStyle = 'rgba(160,220,255,0.22)';
        ctx.setLineDash([6, 5]);
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc(o.region === 'wingL' ? x1 : x0, (y0 + y1) / 2, 110 + i * 120, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        // Glowing cyan edge.
        polyPath(ctx, o.polygon);
        ctx.shadowColor = '#6fdcff';
        ctx.shadowBlur = 14;
        ctx.strokeStyle = 'rgba(127,227,255,0.85)';
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.shadowBlur = 0;
        break;
      }
      case 'obsidian_copper': {
        const g = ctx.createLinearGradient(x0, y1, x1, y0);
        g.addColorStop(0, '#15171f');
        g.addColorStop(0.5, '#222533');
        g.addColorStop(1, '#14161d');
        ctx.fillStyle = g;
        ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
        // Copper fold lines radiating from the root.
        const rootX = o.region === 'wingL' ? x1 : x0;
        const rootY = y1 - (y1 - y0) * 0.35;
        ctx.strokeStyle = 'rgba(217,122,43,0.38)';
        ctx.lineWidth = 1.4;
        for (let i = 0; i < 14; i++) {
          const a = (o.region === 'wingL' ? Math.PI : 0) + (i / 13 - 0.5) * 2.4;
          ctx.beginPath();
          ctx.moveTo(rootX, rootY);
          ctx.lineTo(rootX + Math.cos(a) * 900, rootY + Math.sin(a) * 900);
          ctx.stroke();
        }
        // Sierpinski triangles.
        const tri = (ax: number, ay: number, s: number, d: number): void => {
          if (d === 0) {
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(ax + s, ay);
            ctx.lineTo(ax + s / 2, ay - s * 0.866);
            ctx.closePath();
            ctx.stroke();
            return;
          }
          tri(ax, ay, s / 2, d - 1);
          tri(ax + s / 2, ay, s / 2, d - 1);
          tri(ax + s / 4, ay - s * 0.433, s / 2, d - 1);
        };
        ctx.strokeStyle = 'rgba(232,150,70,0.55)';
        ctx.lineWidth = 1;
        const cx = (x0 + x1) / 2;
        tri(cx - 90, y1 - 40, 180, 4);
        ctx.strokeStyle = 'rgba(242,196,109,0.28)';
        tri(cx - 220, y0 + 200, 120, 3);
        tri(cx + 100, y0 + 160, 100, 3);
        // Copper edge.
        polyPath(ctx, o.polygon);
        ctx.strokeStyle = 'rgba(217,122,43,0.9)';
        ctx.lineWidth = 6;
        ctx.stroke();
        for (let i = 0; i < 60; i++) {
          ctx.fillStyle = `rgba(242,196,109,${0.25 + rng() * 0.5})`;
          ctx.beginPath();
          ctx.arc(x0 + rng() * (x1 - x0), y0 + rng() * (y1 - y0), 0.8 + rng() * 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'graph_scrap': {
        const g = ctx.createRadialGradient((x0 + x1) / 2, (y0 + y1) / 2, 60, (x0 + x1) / 2, (y0 + y1) / 2, Math.max(x1 - x0, y1 - y0) * 0.8);
        g.addColorStop(0, 'rgba(255,246,214,0.4)');
        g.addColorStop(1, 'rgba(160,120,50,0.35)');
        ctx.fillStyle = g;
        ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
        ctx.lineWidth = 1;
        for (let x = Math.floor(x0 / 14) * 14; x < x1; x += 14) {
          ctx.strokeStyle = 'rgba(70,110,200,0.22)';
          ctx.beginPath();
          ctx.moveTo(x + 0.5, y0);
          ctx.lineTo(x + 0.5, y1);
          ctx.stroke();
        }
        for (let y = Math.floor(y0 / 14) * 14; y < y1; y += 14) {
          ctx.strokeStyle = y % 70 === 0 ? 'rgba(70,110,200,0.34)' : 'rgba(70,110,200,0.22)';
          ctx.beginPath();
          ctx.moveTo(x0, y + 0.5);
          ctx.lineTo(x1, y + 0.5);
          ctx.stroke();
        }
        // Notebook margin following the leading edge.
        const n = o.polygon.length / 4;
        ctx.strokeStyle = 'rgba(205,70,70,0.42)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const x = o.polygon[i * 2]!;
          const y = o.polygon[i * 2 + 1]! - 30;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        // Coffee stains and crease shadows.
        const stains = 1 + Math.round(rng() * 2);
        for (let s = 0; s < stains; s++) {
          const cx = x0 + (0.2 + 0.6 * rng()) * (x1 - x0);
          const cy = y0 + (0.2 + 0.6 * rng()) * (y1 - y0);
          const r = 30 + rng() * 45;
          ctx.strokeStyle = 'rgba(120,80,30,0.16)';
          ctx.lineWidth = 4 + rng() * 4;
          ctx.beginPath();
          ctx.arc(cx, cy, r, rng() * 6, rng() * 6 + 5.4);
          ctx.stroke();
          ctx.fillStyle = 'rgba(140,100,40,0.06)';
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fill();
        }
        for (let c = 0; c < 7; c++) {
          const ax = x0 + rng() * (x1 - x0);
          const ay = y0 + rng() * (y1 - y0);
          const ang = rng() * Math.PI;
          const len = 120 + rng() * 260;
          const bx = ax + Math.cos(ang) * len;
          const by = ay + Math.sin(ang) * len;
          ctx.strokeStyle = 'rgba(90,60,20,0.16)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(255,250,230,0.35)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(ax + 2, ay + 2);
          ctx.lineTo(bx + 2, by + 2);
          ctx.stroke();
        }
        // Burnt / torn edge darkening.
        polyPath(ctx, o.polygon);
        ctx.strokeStyle = 'rgba(110,70,25,0.45)';
        ctx.lineWidth = 16;
        ctx.stroke();
        break;
      }
    }
    ctx.restore();
  }

  private filigree(o: AtlasOutline, gold: string, base: string): void {
    const { ctx } = this;
    const p = o.polygon;
    ctx.save();
    polyPath(ctx, p);
    ctx.lineJoin = 'round';
    // Double inset gold rule: stroke wide gold, cover with base, leaving fine lines.
    ctx.strokeStyle = gold;
    ctx.globalAlpha = 0.95;
    ctx.lineWidth = 30;
    ctx.stroke();
    ctx.strokeStyle = base;
    ctx.globalAlpha = 1;
    ctx.lineWidth = 26;
    ctx.stroke();
    ctx.strokeStyle = gold;
    ctx.lineWidth = 12;
    ctx.stroke();
    ctx.strokeStyle = base;
    ctx.lineWidth = 9;
    ctx.stroke();
    // Scroll ornaments along the leading edge.
    const n = p.length / 4;
    ctx.strokeStyle = gold;
    ctx.lineWidth = 1.3;
    ctx.globalAlpha = 0.9;
    for (let i = 8; i < n - 6; i += 14) {
      const x = p[i * 2]!;
      const y = p[i * 2 + 1]!;
      const nx = p[(i + 1) * 2]! - x;
      const ny = p[(i + 1) * 2 + 1]! - y;
      const a = Math.atan2(ny, nx);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      ctx.translate(0, -22);
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(s * 8, -6, s * 16, 4, s * 22, -2);
        ctx.bezierCurveTo(s * 26, -6, s * 22, -12, s * 18, -8);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, -1, 1.8, 0, Math.PI * 2);
      ctx.fillStyle = gold;
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private foldShadows(o: AtlasOutline, variant: PaperVariant): void {
    const { ctx } = this;
    const dark = variant === 'cobalt_blueprint' || variant === 'obsidian_copper';
    ctx.save();
    polyPath(ctx, o.polygon);
    ctx.clip();
    for (const [ax, ay, bx, by] of o.creases) {
      ctx.strokeStyle = dark ? 'rgba(0,0,0,0.35)' : 'rgba(90,60,25,0.22)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ax!, ay!);
      ctx.lineTo(bx!, by!);
      ctx.stroke();
      ctx.strokeStyle = dark ? 'rgba(150,200,255,0.12)' : 'rgba(255,252,240,0.5)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(ax! + 2, ay!);
      ctx.lineTo(bx! + 2, by!);
      ctx.stroke();
    }
    ctx.restore();
  }

  private printCode(lines: PrintLine[], wings: AtlasOutline[], pal: Palette): void {
    const { ctx } = this;
    const order = [...wings].sort((a) => (a.region === 'wingL' ? -1 : 1));
    type Slot = { region: AtlasRegionId; poly: number[]; x: number; w: number; baseline: number };
    let chosen: { f: number; lh: number; charW: number; slots: Slot[] } | null = null;
    for (let f = MAX_CODE_PX; f >= MIN_CODE_PX; f--) {
      ctx.font = `${f}px ${CODE_FONT}`;
      const charW = ctx.measureText('MMMMMMMMMM').width / 10;
      const lh = Math.round(f * 1.3);
      const slots: Slot[] = [];
      for (const o of order) {
        const [, y0, , y1] = bbox(o.polygon);
        for (let b = y0 + 18 + f; b < y1 - 14; b += lh) {
          const r = band(o.polygon, b - f, b + 3);
          if (!r) continue;
          const w = r[1] - r[0] - 28;
          if (w < 18 * charW) continue;
          slots.push({ region: o.region, poly: o.polygon, x: r[0] + 16, w, baseline: b });
        }
      }
      chosen = { f, lh, charW, slots };
      if (slots.length >= lines.length) break;
    }
    if (!chosen) return;
    this.fontPx = chosen.f;
    const { f, lh, charW, slots } = chosen;
    const fits = slots.length >= lines.length;
    const printable = fits ? lines : lines.slice(0, Math.max(0, slots.length - 1));
    this.truncated = fits ? 0 : lines.length - printable.length;
    this.lines = [];
    let lastRegion: AtlasRegionId | null = null;
    printable.forEach((pl, i) => {
      const s = slots[i]!;
      if (s.region !== lastRegion) {
        if (lastRegion) ctx.restore();
        ctx.save();
        polyPath(ctx, s.poly);
        ctx.clip();
        lastRegion = s.region;
      }
      let x = s.x;
      for (const seg of pl.segs) {
        ctx.font = `${BOLD.has(seg.kind) ? '600 ' : ''}${f}px ${CODE_FONT}`;
        ctx.fillStyle = pal[seg.kind];
        ctx.fillText(seg.text, x, s.baseline);
        x += seg.text.length * charW;
      }
      this.lines.push({ line: pl.no, region: s.region, x: s.x, y: s.baseline - f, w: s.w, h: lh, charW, baseline: s.baseline, endX: Math.min(x, s.x + s.w) });
    });
    if (this.truncated > 0 && slots.length > printable.length) {
      const s = slots[printable.length]!;
      ctx.font = `italic ${f}px ${CODE_FONT}`;
      ctx.fillStyle = pal.com;
      ctx.fillText(`… +${this.truncated} lines`, s.x, s.baseline);
    }
    if (lastRegion) ctx.restore();
  }

  private keelBand(input: AtlasInput, pal: Palette): void {
    const { ctx } = this;
    const [kx, ky, kw] = ATLAS_REGIONS.keel;
    const spec = input.spec;
    ctx.save();
    ctx.fillStyle = pal.accent;
    ctx.globalAlpha = 0.5;
    ctx.fillRect(kx + 8, ky + 126, kw - 16, 1.5);
    ctx.globalAlpha = 1;
    ctx.font = `600 11px ${CODE_FONT}`;
    ctx.fillStyle = pal.plain;
    const left = `✦ ${input.title} ✦ CodeGlider · grade ${spec.grade} · ${spec.total.toFixed(1)}`;
    ctx.fillText(left, kx + 40, ky + 118);
    ctx.font = `10px ${CODE_FONT}`;
    ctx.fillStyle = pal.com;
    ctx.fillText(`${spec.stats.loc.code} LOC · ${spec.stats.functions} fn · ${spec.stats.classes} cls · ${spec.paradigm.primary}`, kx + 40, ky + 104);
    // Right wall is unrolled upside down: print rotated 180 degrees so it reads from the right side.
    ctx.translate(kx + kw - 40, ky + 136);
    ctx.rotate(Math.PI);
    ctx.font = `600 11px ${CODE_FONT}`;
    ctx.fillStyle = pal.plain;
    ctx.fillText(`${spec.language} · seed ${spec.sourceHash} · ${spec.appearance.wings.variant}`, 0, 0);
    ctx.restore();
  }

  private tailArt(spec: OrigamiChimeraSpec, variant: PaperVariant, pal: Palette): void {
    const { ctx } = this;
    const [tx, ty] = ATLAS_REGIONS.tail;
    // Fin artwork lives at tx + 10 + (z + 0.58) * 900, ty + 236 - h * 900.
    const cx = tx + 10 + (-0.44 + 0.58) * 900;
    const cy = ty + 236 - 0.06 * 900;
    ctx.save();
    switch (variant) {
      case 'ivory_gold':
        crown(ctx, cx, cy, 30, pal.accent);
        break;
      case 'cobalt_blueprint':
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 3;
        ctx.strokeRect(cx - 26, cy - 26, 52, 52);
        ctx.font = `bold 30px ${CODE_FONT}`;
        ctx.fillStyle = pal.accent2;
        ctx.textAlign = 'center';
        ctx.fillText(spec.language === 'python' ? 'PY' : spec.language === 'typescript' ? 'TS' : 'JS', cx, cy + 11);
        break;
      case 'obsidian_copper': {
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 1.5;
        for (let i = 0; i < 4; i++) {
          const s = 60 - i * 14;
          ctx.beginPath();
          ctx.moveTo(cx - s / 2, cy + s * 0.29);
          ctx.lineTo(cx + s / 2, cy + s * 0.29);
          ctx.lineTo(cx, cy - s * 0.58);
          ctx.closePath();
          ctx.stroke();
        }
        break;
      }
      case 'graph_scrap':
        break;
    }
    ctx.restore();
    const red = spec.grade === 'F' || spec.grade === 'D' || variant === 'graph_scrap';
    const stampColor = red ? THEMES.atelier.redPen : pal.accent;
    gradeStamp(ctx, cx + 70, cy + 8, 22, spec.grade, stampColor, spec.seed ^ 0x51);
  }

  private redPen(input: AtlasInput, wings: AtlasOutline[]): void {
    const { ctx } = this;
    const spec = input.spec;
    const color = THEMES[input.theme].redPen;
    const byLine = new Map<number, InkLine>();
    for (const l of this.lines) if (!byLine.has(l.line)) byLine.set(l.line, l);
    const findings = new Map(spec.findings.map((f) => [f.key, f]));
    const marks = spec.appearance.paper.redInk.slice(0, MAX_RED_MARKS);
    const loud = spec.appearance.paper.variant === 'graph_scrap' || spec.grade === 'F' || spec.grade === 'D';
    let notes = 0;
    let drawn = 0;
    const usedNoteY: number[] = [];
    for (const m of marks) {
      const f = findings.get(m.findingKey);
      if (!f) continue;
      const l = byLine.get(f.line);
      if (!l) continue;
      const poly = wings.find((o) => o.region === l.region)?.polygon;
      const fs = this.fontPx;
      const x0 = l.x + (f.col - 1) * l.charW;
      const x1 = l.x + Math.max(f.col + 1, f.endCol - 1) * l.charW;
      const midY = l.baseline - fs * 0.35;
      const w = Math.max(2, fs * 0.26);
      ctx.save();
      if (poly) {
        polyPath(ctx, poly);
        ctx.clip();
      }
      const seed = (spec.seed ^ (drawn * 2654435761)) >>> 0;
      switch (m.style) {
        case 'circle':
          penCircle(ctx, (x0 + x1) / 2, midY, (x1 - x0) / 2 + 6, fs * 0.85, color, w, seed);
          break;
        case 'wave_underline':
          penWave(ctx, x0, x1, l.baseline + 3, color, w * 0.8);
          break;
        case 'strike':
          penStrike(ctx, x0, x1, midY, color, w);
          break;
        case 'caret':
          penCaret(ctx, (x0 + x1) / 2, l.baseline + 2, color, w * 0.8);
          break;
        case 'margin_bracket':
          penBracket(ctx, l.x - 9, l.y - 2, l.y + l.h + 2, color, w);
          break;
        case 'arrow_note':
          penWave(ctx, x0, x1, l.baseline + 3, color, w * 0.7);
          break;
      }
      const wantsNote = m.style === 'arrow_note' || m.style === 'margin_bracket' || (loud && m.severity === 'error');
      if (wantsNote && notes < 6) {
        const text = RULE_NOTES[m.ruleId] ?? '?';
        const size = Math.round(fs * (loud ? 2.0 : 1.6));
        let nx = Math.min(l.endX + 26, l.x + l.w - size * text.length * 0.55);
        let ny = l.baseline - fs * 1.4 - (notes % 2) * fs;
        if (usedNoteY.some((y) => Math.abs(y - ny) < size)) ny -= size * 1.2;
        nx = Math.max(l.x + 8, nx);
        usedNoteY.push(ny);
        const rot = -0.12 + 0.06 * (notes % 3);
        const nw = penNote(ctx, text, nx, ny, size, color, rot, loud);
        penArrow(ctx, nx + nw * 0.2, ny + size * 0.2, (x0 + x1) / 2, midY - fs * 0.6, color, w * 0.75);
        notes++;
      }
      ctx.restore();
      drawn++;
    }
    // Big teacher stamp for failing code.
    if (spec.grade === 'F' || spec.grade === 'D') {
      const right = wings.find((o) => o.region === 'wingR') ?? wings[0];
      if (right) {
        const p = right.polygon;
        const n = p.length / 4;
        const le = Math.round(n * 0.72);
        const te = 2 * n - le - 1;
        const cx = (p[le * 2]! + p[te * 2]!) / 2;
        const cy = (p[le * 2 + 1]! + p[te * 2 + 1]!) / 2 - 10;
        ctx.save();
        polyPath(ctx, p);
        ctx.clip();
        gradeStamp(ctx, cx, cy, 48, spec.grade, color, spec.seed ^ 0xf00d);
        penNote(ctx, spec.grade === 'F' ? 'See me!' : 'Redo', cx - 40, cy + 82, 24, color, -0.1, true);
        ctx.restore();
      }
    }
    ctx.font = `12px ${PEN_FONT}`;
    this.marks = drawn;
  }
}

function crown(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, color: string): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - s, cy + s * 0.5);
  ctx.lineTo(cx - s, cy - s * 0.2);
  ctx.lineTo(cx - s * 0.5, cy + s * 0.15);
  ctx.lineTo(cx, cy - s * 0.6);
  ctx.lineTo(cx + s * 0.5, cy + s * 0.15);
  ctx.lineTo(cx + s, cy - s * 0.2);
  ctx.lineTo(cx + s, cy + s * 0.5);
  ctx.closePath();
  ctx.globalAlpha = 0.85;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillRect(cx - s, cy + s * 0.6, s * 2, s * 0.18);
  for (const [x, y] of [
    [cx - s, cy - s * 0.3],
    [cx, cy - s * 0.72],
    [cx + s, cy - s * 0.3],
  ] as const) {
    ctx.beginPath();
    ctx.arc(x, y, s * 0.12, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
