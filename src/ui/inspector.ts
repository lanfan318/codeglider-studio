// Floating Code Inspector card: preset pills, grade seal, syntax-styled editor with line highlights,
// and the 6-module DNA chip strip (hover = 3D highlight + code lines, click = Code DNA Unlock Codex).
import { t } from '../i18n/index';
import type { DnaModule } from '../scene/assembler';
import { highlight } from '../scene/materials/syntax';
import { explainModule, type Language, type OrigamiChimeraSpec } from '../spec/index';

export interface PresetPill {
  id: string;
  group: 'archetype' | 'ladder';
  step?: number;
}

export const PRESET_PILLS: PresetPill[] = [
  { id: 'royal-oop', group: 'archetype' },
  { id: 'vortex-async', group: 'archetype' },
  { id: 'fractal-recursion', group: 'archetype' },
  { id: 'spaghetti-script', group: 'archetype' },
  ...[1, 2, 3, 4, 5].map((n) => ({ id: `ladder-grade-stats-${n}`, group: 'ladder' as const, step: n })),
];

export const CHIPS: { id: DnaModule; icon: string }[] = [
  { id: 'nose', icon: '▲' },
  { id: 'wings', icon: '◢◣' },
  { id: 'tail', icon: '⟁' },
  { id: 'paper', icon: '▤' },
  { id: 'hardware', icon: '⚙' },
  { id: 'aeroFx', icon: '✦' },
];

const LINE_H = 17;
const PAD_TOP = 10;

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface InspectorEvents {
  onPreset(id: string): void;
  onCode(code: string): void;
  /** Chip clicked: opens the variant popover. */
  onChip(m: DnaModule, rect: DOMRect): void;
  /** Chip hovered / focused (null on leave). */
  onChipHover(m: DnaModule | null): void;
  /** Editor caret moved to a line (60 ms debounce). */
  onCursorLine(line: number): void;
}

export class Inspector {
  private readonly presets: HTMLElement;
  private readonly seal: HTMLElement;
  private readonly title: HTMLElement;
  private readonly subtitle: HTMLElement;
  private readonly textarea: HTMLTextAreaElement;
  private readonly pre: HTMLElement;
  private readonly marks: HTMLElement;
  private readonly because: HTMLElement;
  private readonly chips: HTMLElement;
  private language: Language = 'python';
  private selected: DnaModule | null = null;
  private spec: OrigamiChimeraSpec | null = null;
  private debounce = 0;
  private cursorTimer = 0;
  private lastCursor = -1;
  private lastGrade = '';
  private activePreset: string | null = null;
  private hl: { lines: number[]; kind: 'hover' | 'flash' } = { lines: [], kind: 'hover' };
  private flashTimer = 0;
  private fileTitle = '';

  constructor(
    root: HTMLElement,
    private readonly ev: InspectorEvents,
  ) {
    const q = <T extends HTMLElement>(sel: string): T => root.querySelector(sel) as T;
    this.presets = q('#presets');
    this.seal = q('#seal');
    this.title = q('#title');
    this.subtitle = q('#subtitle');
    this.textarea = q<HTMLTextAreaElement>('#code');
    this.pre = q('#code-hl');
    this.because = q('#because');
    this.chips = q('#chips');
    this.marks = document.createElement('div');
    this.marks.className = 'code-marks';
    this.marks.setAttribute('aria-hidden', 'true');
    this.pre.parentElement!.insertBefore(this.marks, this.pre);

    this.renderPresets();
    this.presets.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button[data-id]') as HTMLButtonElement | null;
      if (b) this.ev.onPreset(b.dataset.id!);
    });

    this.renderChips();
    this.chips.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button[data-m]') as HTMLButtonElement | null;
      if (!b) return;
      const m = b.dataset.m as DnaModule;
      this.select(m);
      this.ev.onChip(m, b.getBoundingClientRect());
    });
    const hoverOf = (e: Event): DnaModule | null => ((e.target as HTMLElement).closest('button[data-m]') as HTMLButtonElement | null)?.dataset.m as DnaModule | null;
    this.chips.addEventListener('pointerover', (e) => this.ev.onChipHover(hoverOf(e)));
    this.chips.addEventListener('pointerleave', () => this.ev.onChipHover(null));
    this.chips.addEventListener('focusin', (e) => this.ev.onChipHover(hoverOf(e)));
    this.chips.addEventListener('focusout', () => this.ev.onChipHover(null));

    this.textarea.addEventListener('input', () => {
      this.paint();
      window.clearTimeout(this.debounce);
      this.debounce = window.setTimeout(() => this.ev.onCode(this.textarea.value), 150);
    });
    this.textarea.addEventListener('scroll', () => this.syncScroll());
    this.textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) return; // Ctrl+Enter = launch (handled globally)
      if (e.key === 'Tab') {
        e.preventDefault();
        this.insertText('    ');
      }
    });
    for (const ev of ['keyup', 'click', 'select'] as const) this.textarea.addEventListener(ev, () => this.trackCursor());
  }

  // ------------------------------------------------------------------ rendering

  private renderPresets(): void {
    const arch = PRESET_PILLS.filter((p) => p.group === 'archetype');
    const ladder = PRESET_PILLS.filter((p) => p.group === 'ladder');
    this.presets.innerHTML =
      arch.map((p) => `<button class="preset" data-id="${p.id}">${esc(t(`preset.${p.id}`))}</button>`).join('') +
      `<span class="ladder"><span class="ladder-label">${esc(t('ui.ladder'))}</span>${ladder.map((p) => `<button class="preset step" data-id="${p.id}" title="${esc(t('ui.ladder.step', { n: p.step! }))}">${p.step}</button>`).join('')}</span>`;
    this.setPresetActive(this.activePreset);
  }

  private renderChips(): void {
    this.chips.innerHTML = CHIPS.map((c) => `<button class="chip" data-m="${c.id}"><span class="chip-icon">${c.icon}</span><span class="chip-label">${esc(t(`module.${c.id}.name`))}</span></button>`).join('');
    this.decorateChips();
    this.hoverChip(null);
    this.select(this.selected);
  }

  /** Re-renders every translated string (language switch, no reload). */
  relabel(): void {
    this.renderPresets();
    this.renderChips();
    if (this.spec) this.setSpec(this.spec, this.fileTitle);
  }

  setPresetActive(id: string | null): void {
    this.activePreset = id;
    for (const b of this.presets.querySelectorAll<HTMLButtonElement>('button[data-id]')) b.classList.toggle('active', b.dataset.id === id);
  }

  setCode(code: string, language: Language): void {
    this.language = language;
    this.textarea.value = code;
    this.textarea.scrollTop = 0;
    this.lastCursor = -1;
    this.paint();
  }

  get code(): string {
    return this.textarea.value;
  }

  /**
   * Replaces the editor text with `next` as one native edit (so Ctrl+Z undoes it), touching only the changed span.
   * Returns false if the browser refused the edit (then the value is set directly).
   */
  applyEdit(next: string): void {
    const prev = this.textarea.value;
    if (prev === next) return;
    let a = 0;
    while (a < prev.length && a < next.length && prev[a] === next[a]) a++;
    let b = 0;
    while (b < prev.length - a && b < next.length - a && prev[prev.length - 1 - b] === next[next.length - 1 - b]) b++;
    const scroll = this.textarea.scrollTop;
    const active = document.activeElement as HTMLElement | null;
    this.textarea.focus({ preventScroll: true });
    this.textarea.setSelectionRange(a, prev.length - b);
    let ok = false;
    try {
      ok = document.execCommand('insertText', false, next.slice(a, next.length - b));
    } catch {
      ok = false;
    }
    if (!ok || this.textarea.value !== next) {
      this.textarea.value = next;
      this.textarea.dispatchEvent(new Event('input'));
    }
    this.textarea.scrollTop = scroll;
    if (active && active !== this.textarea) active.focus({ preventScroll: true });
    else this.textarea.blur();
  }

  private insertText(s: string): void {
    const { selectionStart: st, selectionEnd: en, value } = this.textarea;
    let ok = false;
    try {
      ok = document.execCommand('insertText', false, s);
    } catch {
      ok = false;
    }
    if (!ok) {
      this.textarea.value = value.slice(0, st) + s + value.slice(en);
      this.textarea.selectionStart = this.textarea.selectionEnd = st + s.length;
      this.textarea.dispatchEvent(new Event('input'));
    }
  }

  private paint(): void {
    const lines = highlight(this.textarea.value, this.language);
    this.pre.innerHTML = lines.map((segs) => segs.map((s) => (s.kind === 'plain' ? esc(s.text) : `<span class="t-${s.kind}">${esc(s.text)}</span>`)).join('')).join('\n') + '\n';
    this.syncScroll();
  }

  private syncScroll(): void {
    this.pre.scrollTop = this.textarea.scrollTop;
    this.pre.scrollLeft = this.textarea.scrollLeft;
    this.marks.style.transform = `translateY(${-this.textarea.scrollTop}px)`;
  }

  private trackCursor(): void {
    window.clearTimeout(this.cursorTimer);
    this.cursorTimer = window.setTimeout(() => {
      const pos = this.textarea.selectionStart;
      const line = this.textarea.value.slice(0, pos).split('\n').length;
      if (line === this.lastCursor) return;
      this.lastCursor = line;
      this.ev.onCursorLine(line);
    }, 60);
  }

  // ------------------------------------------------------------------ line highlights

  private renderMarks(): void {
    const cls = this.hl.kind === 'flash' ? 'mark flash' : 'mark';
    this.marks.innerHTML = this.hl.lines.map((l) => `<div class="${cls}" style="top:${PAD_TOP + (l - 1) * LINE_H}px"></div>`).join('');
  }

  /** Highlights the given 1-based lines (empty clears). Scrolls `primary` into view when it is off-screen. */
  highlightLines(lines: number[], primary: number | null = null): void {
    if (this.hl.kind === 'flash' && this.flashTimer) return; // let the directive flash finish
    this.hl = { lines, kind: 'hover' };
    this.renderMarks();
    if (primary !== null) this.scrollToLine(primary);
  }

  scrollToLine(line: number, smooth = true): void {
    const top = PAD_TOP + (line - 1) * LINE_H;
    const view = this.textarea.clientHeight;
    const cur = this.textarea.scrollTop;
    if (top >= cur + 4 && top + LINE_H <= cur + view - 4) return;
    const target = Math.max(0, top - view / 3);
    if (smooth && 'scrollTo' in this.textarea) this.textarea.scrollTo({ top: target, behavior: 'smooth' });
    else this.textarea.scrollTop = target;
  }

  /** Gold flash on a freshly written directive line. */
  flashLine(line: number): void {
    window.clearTimeout(this.flashTimer);
    this.hl = { lines: [line], kind: 'flash' };
    this.renderMarks();
    this.scrollToLine(line, false);
    this.flashTimer = window.setTimeout(() => {
      this.flashTimer = 0;
      this.hl = { lines: [], kind: 'hover' };
      this.renderMarks();
    }, 1300);
  }

  /** Places the caret on a line and focuses the editor (gear popover "jump to line"). */
  jumpTo(line: number): void {
    const lines = this.textarea.value.split('\n');
    let pos = 0;
    for (let i = 0; i < Math.min(line - 1, lines.length); i++) pos += lines[i]!.length + 1;
    this.textarea.focus({ preventScroll: true });
    this.textarea.setSelectionRange(pos, pos + (lines[line - 1]?.length ?? 0));
    this.scrollToLine(line);
    this.highlightLines([line]);
  }

  // ------------------------------------------------------------------ spec

  setSpec(spec: OrigamiChimeraSpec, title: string): void {
    this.spec = spec;
    this.fileTitle = title;
    this.language = spec.language;
    this.title.textContent = title;
    this.subtitle.textContent = t('ui.subtitle', { paradigm: t(`paradigm.${spec.paradigm.primary}`), language: t(`language.${spec.language}`), loc: spec.stats.loc.code });
    const g = spec.grade;
    this.seal.textContent = g;
    this.seal.dataset.grade = g;
    this.seal.title = t('ui.grade.title', { grade: g, score: spec.total.toFixed(1) });
    if (g !== this.lastGrade) {
      this.seal.classList.remove('stamp');
      void this.seal.offsetWidth;
      this.seal.classList.add('stamp');
      this.lastGrade = g;
    }
    this.decorateChips();
    this.renderBecause();
  }

  private decorateChips(): void {
    const spec = this.spec;
    if (!spec) return;
    for (const b of this.chips.querySelectorAll<HTMLButtonElement>('button[data-m]')) {
      const m = b.dataset.m as DnaModule;
      const e = explainModule(spec, m);
      const variant = variantLabel(m, e.variant, spec);
      b.title = t('ui.chip.title', { module: t(`module.${m}.name`), variant });
      b.setAttribute('aria-label', b.title);
    }
  }

  /** Highlights a chip (from a click or a 3D click); full cause + unlock rules live in the Codex popover. */
  select(m: DnaModule | null): void {
    this.selected = m;
    for (const b of this.chips.querySelectorAll<HTMLButtonElement>('button[data-m]')) b.classList.toggle('active', b.dataset.m === m);
    this.renderBecause();
  }

  hoverChip(m: DnaModule | null): void {
    for (const b of this.chips.querySelectorAll<HTMLButtonElement>('button[data-m]')) b.classList.toggle('hover', b.dataset.m === m);
  }

  private renderBecause(): void {
    // Module cause, line jumps and unlock rules live in the floating DNA Unlock Codex popover to avoid overlapping the code card.
    this.because.hidden = true;
  }
}

/** Human (translated) variant label for a module; ids stay untranslated in code but get display names here. */
export function variantLabel(m: DnaModule, raw: string, spec: OrigamiChimeraSpec): string {
  if (m === 'hardware') return t('ui.tip.items', { count: spec.base.hardware.items.length });
  if (m === 'aeroFx') {
    const trail = spec.base.aeroFx.trailStyle;
    return `${t(`module.aeroFx.${trail}.name`)} · ${spec.base.aeroFx.scale}`;
  }
  return t(`module.${m}.${raw}.name`);
}
