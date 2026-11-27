// Floating Code DNA Unlock Codex (click a DNA chip or a 3D module).
// 100% code-driven: explains why the current code shaped this module, jumps to the causing lines,
// and lists the exact coding conditions for all 4 variants with real example code buttons.
import { t } from '../i18n/index';
import type { DnaModule } from '../scene/assembler';
import { explainModule, type OrigamiChimeraSpec } from '../spec/index';
import { CODEX_RECIPES, POSITIVE_GEAR_RECIPES, type CodexExample } from '../spec/codex';
import { NOSE_VARIANTS, PAPER_VARIANTS, TAIL_VARIANTS, TRAIL_STYLES, WING_VARIANTS } from '../spec/types';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const VARIANTS: Record<Exclude<DnaModule, 'hardware'>, readonly string[]> = {
  nose: NOSE_VARIANTS,
  wings: WING_VARIANTS,
  tail: TAIL_VARIANTS,
  paper: PAPER_VARIANTS,
  aeroFx: TRAIL_STYLES,
};

export function baseVariant(spec: OrigamiChimeraSpec, m: Exclude<DnaModule, 'hardware'>): string {
  const b = spec.base;
  return m === 'nose' ? b.nose.variant : m === 'wings' ? b.wings.variant : m === 'tail' ? b.tail.variant : m === 'paper' ? b.paper.variant : b.aeroFx.trailStyle;
}

/** 40 px line-art thumbnails (currentColor). */
const THUMBS: Record<string, string> = {
  needle: '<path d="M4 20 L36 17 L36 23 Z"/>',
  ogive: '<path d="M6 20 Q10 9 30 12 L36 12 L36 28 L30 28 Q10 31 6 20 Z"/>',
  blunt: '<rect x="12" y="11" width="24" height="18" rx="2"/>',
  crushed: '<path d="M12 13 L19 9 L23 14 L30 10 L35 16 L31 21 L36 27 L27 30 L22 26 L15 31 L10 24 L13 19 Z"/>',
  royal_glider: '<path d="M20 6 L36 28 L28 32 L20 26 L12 32 L4 28 Z"/>',
  supersonic_dart: '<path d="M20 4 L32 34 L20 28 L8 34 Z"/>',
  fractal_batwing: '<path d="M20 6 L36 24 Q32 30 28 26 Q25 32 20 27 Q15 32 12 26 Q8 30 4 24 Z"/>',
  ragged_scrap: '<path d="M20 6 L34 26 L30 25 L32 31 L25 27 L20 30 L16 26 L10 31 L11 25 L5 27 Z"/>',
  twin_fin: '<path d="M8 32 L14 10 L18 32 Z M22 32 L26 10 L32 32 Z"/>',
  vortex_canard: '<path d="M6 26 L20 20 L34 26 L20 23 Z M14 18 L20 10 L26 18 Z"/>',
  single_fin: '<path d="M14 32 L22 8 L26 32 Z"/>',
  torn_tail: '<path d="M14 32 L18 18 L22 21 L24 12 L28 32 Z"/>',
  ivory_gold: '<rect x="7" y="7" width="26" height="26" rx="2" fill="#f4ecd8" stroke="#c9a227"/><path d="M11 14 H29 M11 19 H25 M11 24 H27" stroke="#c9a227"/>',
  cobalt_blueprint: '<rect x="7" y="7" width="26" height="26" rx="2" fill="#1d4ed8" stroke="#93c5fd"/><path d="M7 15 H33 M7 23 H33 M15 7 V33 M25 7 V33" stroke="#93c5fd" stroke-width="0.8"/>',
  obsidian_copper: '<rect x="7" y="7" width="26" height="26" rx="2" fill="#1b1d24" stroke="#b86a3a"/><path d="M11 14 H29 M11 19 H24 M11 24 H28" stroke="#d08a5a"/>',
  graph_scrap: '<path d="M7 9 L33 7 L32 33 L8 31 Z" fill="#f7f3e8" stroke="#7a8696"/><path d="M8 15 H32 M8 21 H32 M8 27 H32 M14 8 V32 M20 8 V32 M26 8 V32" stroke="#9fb3c8" stroke-width="0.6"/>',
  gold_notes: '<path d="M14 28 a4 3 0 1 1 0 -0.1 M18 28 V10 L28 8 V25 M28 25 a4 3 0 1 1 0 -0.1" fill="none" stroke-width="2"/>',
  tesla_vortex: '<path d="M6 20 L13 14 L17 22 L23 12 L27 22 L34 16" fill="none" stroke-width="2"/>',
  math_halo: '<ellipse cx="20" cy="20" rx="14" ry="6" fill="none" stroke-width="1.6"/><ellipse cx="20" cy="20" rx="6" ry="14" fill="none" stroke-width="1.6"/>',
  glitch_smoke: '<path d="M8 26 Q12 18 18 22 Q22 12 28 18 Q34 16 32 24 Q26 30 18 28 Q10 32 8 26 Z" opacity="0.8"/><rect x="24" y="9" width="6" height="3"/><rect x="12" y="12" width="4" height="2"/>',
};

export interface PopoverEvents {
  onLoadExample(example: CodexExample, variantLabel: string): void;
  onJump(line: number): void;
  onClose?(): void;
}

export class ModulePopover {
  readonly el: HTMLElement;
  private module: DnaModule | null = null;
  private spec: OrigamiChimeraSpec | null = null;
  private lines: number[] = [];
  private anchor: DOMRect | { x: number; y: number } | null = null;

  constructor(private readonly ev: PopoverEvents) {
    this.el = document.createElement('div');
    this.el.className = 'popover';
    this.el.setAttribute('role', 'dialog');
    this.el.hidden = true;
    document.body.appendChild(this.el);
    this.el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
      if (!b || b.disabled) return;
      if (b.dataset.act === 'close') this.close(true);
      else if (b.dataset.act === 'jump') this.ev.onJump(Number(b.dataset.line));
      else if (b.dataset.act === 'example' && b.dataset.v && this.module && this.module !== 'hardware') {
        const recipe = CODEX_RECIPES[this.module][b.dataset.v];
        if (recipe) this.ev.onLoadExample(recipe.example, t(`module.${this.module}.${b.dataset.v}.name`));
      } else if (b.dataset.act === 'gear-example' && b.dataset.kind) {
        const recipe = POSITIVE_GEAR_RECIPES.find((r) => r.kind === b.dataset.kind);
        if (recipe) this.ev.onLoadExample(recipe.example, t(`hardware.${recipe.kind}.label`));
      }
    });
    document.addEventListener('pointerdown', (e) => {
      if (this.el.hidden) return;
      const target = e.target as HTMLElement;
      if (this.el.contains(target) || target.closest('.chip') || target.closest('canvas')) return;
      this.close(true);
    });
  }

  get open(): DnaModule | null {
    return this.el.hidden ? null : this.module;
  }

  /** Opens next to a chip rect (above it) or a pointer position (beside the clicked part). */
  show(m: DnaModule, spec: OrigamiChimeraSpec, anchor: DOMRect | { x: number; y: number }, lines: number[] = []): void {
    this.module = m;
    this.spec = spec;
    this.anchor = anchor;
    this.lines = lines;
    this.render();
    this.el.hidden = false;
    this.place();
  }

  /** Re-renders in place after a spec or language change. */
  refresh(spec: OrigamiChimeraSpec | null, lines?: number[]): void {
    if (spec) this.spec = spec;
    if (lines) this.lines = lines;
    if (!this.el.hidden && this.module && this.spec) {
      this.render();
      this.place();
    }
  }

  close(notify = false): void {
    const wasOpen = !this.el.hidden;
    this.el.hidden = true;
    this.module = null;
    if (notify && wasOpen) this.ev.onClose?.();
  }

  private render(): void {
    const m = this.module!;
    const spec = this.spec!;
    const modName = t(`module.${m}.name`);
    const head = `<div class="pop-head"><b>${esc(t('popover.title', { module: modName }))}</b><button class="pop-x" data-act="close" aria-label="${esc(t('ui.close'))}">✕</button></div>`;
    if (m === 'hardware') {
      this.el.innerHTML = head + this.gearBody(spec);
      return;
    }
    const e = explainModule(spec, m);
    const driver = e.driver === 'grade' ? `${t('dim.grade.name')} ${spec.grade} (${spec.total.toFixed(1)})` : `${t(`dim.${e.driver}.name`)} ${Math.round(e.driverScore)}`;
    const lineBtns = this.lines
      .slice(0, 5)
      .map((l) => `<button class="pop-line" data-act="jump" data-line="${l}" title="${esc(t('popover.gear.jump', { line: l }))}">L${l}</button>`)
      .join('');
    const cause = `<div class="pop-cause">
      <div class="pop-cause-row"><span class="pop-driver">${esc(driver)}</span>${lineBtns ? `<span class="pop-lines">${lineBtns}</span>` : ''}</div>
      <div class="pop-why">${esc(t(`module.${m}.why`))}</div>
    </div>`;

    const active = baseVariant(spec, m);
    const opts = VARIANTS[m]
      .map((v) => {
        const isOn = v === active;
        const recipe = CODEX_RECIPES[m][v]!;
        const badge = isOn ? `<i class="tag dna">✓ ${esc(t('popover.dna'))}</i>` : `<i class="tag lock">🔒 ${esc(t('popover.locked'))}</i>`;
        const cta = isOn ? '' : `<span class="opt-cta">${esc(t('popover.tryExample'))}</span>`;
        return `<button class="opt${isOn ? ' on' : ' locked'}"${isOn ? ' disabled' : ` data-act="example" data-v="${v}"`} title="${esc(t(recipe.unlockKey))}">
          <svg viewBox="0 0 40 40" class="thumb" fill="currentColor" stroke="currentColor" stroke-width="1" aria-hidden="true">${THUMBS[v] ?? ''}</svg>
          <span class="opt-name">${esc(t(`module.${m}.${v}.name`))}</span>
          <span class="opt-rule">${esc(t(recipe.unlockKey))}</span>${cta}${badge}</button>`;
      })
      .join('');
    this.el.innerHTML = `${head}${cause}<div class="pop-grid">${opts}</div><div class="pop-foot"><span>🧬 ${esc(t('popover.footer'))}</span></div>`;
  }

  private gearBody(spec: OrigamiChimeraSpec): string {
    const byKey = new Map(spec.findings.map((f) => [f.key, f]));
    const items = spec.base.hardware.items
      .map((it) => {
        const lines = it.findingKeys.map((k) => byKey.get(k)?.line).filter((l): l is number => !!l);
        const jumps = lines.slice(0, 4).map((l) => `<button class="pop-line" data-act="jump" data-line="${l}" title="${esc(t('popover.gear.jump', { line: l }))}">L${l}</button>`).join('');
        const note = it.polarity < 0 ? t('popover.gear.negative') : t('popover.gear.positive');
        return `<li class="${it.polarity < 0 ? 'neg' : 'pos'}"><b>${esc(t(`hardware.${it.kind}.label`))}${it.count > 1 ? ` ×${it.count}` : ''}</b> <span>${esc(note)}</span> ${jumps}</li>`;
      })
      .join('');

    const ownedPos = new Set(spec.base.hardware.items.filter((i) => i.polarity > 0).map((i) => i.kind));
    const codex = POSITIVE_GEAR_RECIPES.map((r) => {
      const has = ownedPos.has(r.kind);
      const badge = has ? `<span class="gear-tag on">✓ ${esc(t('popover.gear.earned'))}</span>` : `<button class="pop-link" data-act="gear-example" data-kind="${r.kind}">${esc(t('popover.tryExample'))}</button>`;
      return `<li class="gear-recipe${has ? ' on' : ''}">
        <div class="gear-recipe-head"><b>${esc(t(`hardware.${r.kind}.label`))}</b>${badge}</div>
        <span class="gear-recipe-rule">${esc(t(r.unlockKey))}</span>
      </li>`;
    }).join('');

    return `<div class="pop-sub">${esc(t('popover.gear.title'))}</div>
      <ul class="gear-list">${items || `<li class="empty">${esc(t('popover.gear.empty'))}</li>`}</ul>
      <div class="pop-sub">${esc(t('popover.gear.codex'))}</div>
      <ul class="gear-list">${codex}</ul>
      <div class="pop-foot"><span>🧬 ${esc(t('popover.footer'))}</span></div>`;
  }

  /** Keeps the popover inside the viewport, on the side of the anchor with more room (24 px gap). */
  private place(): void {
    const a = this.anchor;
    if (!a) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const r = this.el.getBoundingClientRect();
    const w = r.width || 356;
    const h = r.height || 260;
    let x: number;
    let y: number;
    if ('width' in a) {
      x = a.left + a.width / 2 - w / 2;
      y = a.top - h - 12;
      if (y < 8) y = a.bottom + 12;
    } else {
      const right = W - a.x > a.x;
      x = right ? a.x + 24 : a.x - 24 - w;
      y = a.y - h / 2;
    }
    x = Math.min(Math.max(8, x), W - w - 8);
    y = Math.min(Math.max(8, y), H - h - 8);
    // left/top (not transform): the entry animation owns `transform`.
    this.el.style.left = `${Math.round(x)}px`;
    this.el.style.top = `${Math.round(y)}px`;
  }
}
