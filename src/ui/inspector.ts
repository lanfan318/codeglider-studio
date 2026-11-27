// Floating Code Inspector card: labeled sample selector (never mistaken for a grade switch),
// read-only live grade seal, IDE-style syntax editor with line-number gutter & error dots,
// live-updating Fix Guide tray, Wide Edit toggle, and 6-module DNA chip strip.
import { t } from '../i18n/index';
import { MISSIONS, type MissionDef, type MissionEvaluation } from '../missions/index';
import type { ProgressState } from '../progression/index';
import type { DnaModule } from '../scene/assembler';
import { highlight } from '../scene/materials/syntax';
import { diagnoseFlight, explainModule, type Language, type OrigamiChimeraSpec } from '../spec/index';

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

const LINE_H = 19;
const PAD_TOP = 10;

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmtTip = (s: string): string => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');

export interface InspectorEvents {
  onPreset(id: string): void;
  onCode(code: string): void;
  /** Chip clicked: opens the Code DNA Unlock Codex popover. */
  onChip(m: DnaModule, rect: DOMRect): void;
  /** Chip hovered / focused (null on leave). */
  onChipHover(m: DnaModule | null): void;
  /** Editor caret moved to a line (60 ms debounce). */
  onCursorLine(line: number): void;
  /** Wide editor toggle changed. */
  onWideToggle?(wide: boolean): void;
  /** Quick launch requested from the Fix Guide tray once code is clean. */
  onQuickLaunch?(): void;
  /** Open Lab quick import button clicked. */
  onOpenImport?(): void;
  /** Academy stage button clicked. */
  onSelectMission?(step: number): void;
  /** Academy reset starter code clicked. */
  onResetMission?(): void;
  /** Teacher unlock-all stages toggled. */
  onToggleUnlockAll?(): void;
}

export class Inspector {
  private readonly labBar: HTMLElement;
  private readonly academyBar: HTMLElement;
  private readonly sampleSelect: HTMLSelectElement;
  private readonly wideBtn: HTMLButtonElement;
  private readonly seal: HTMLElement;
  private readonly title: HTMLElement;
  private readonly subtitle: HTMLElement;
  private readonly gradeNote: HTMLElement;
  private readonly gutter: HTMLElement;
  private readonly gutterInner: HTMLElement;
  private readonly textarea: HTMLTextAreaElement;
  private readonly pre: HTMLElement;
  private readonly marks: HTMLElement;
  private readonly fixTray: HTMLElement;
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
  private fixOpen = false;
  private wide = false;
  private route: 'lab' | 'academy' = 'lab';
  private activeMission: MissionDef | null = null;
  private activeMissionEval: MissionEvaluation | null = null;
  private progress: ProgressState | null = null;
  private hintOpen = false;

  constructor(
    root: HTMLElement,
    private readonly ev: InspectorEvents,
  ) {
    const q = <T extends HTMLElement>(sel: string): T => root.querySelector(sel) as T;
    this.labBar = q('#lab-bar');
    this.academyBar = q('#academy-bar');
    this.sampleSelect = q<HTMLSelectElement>('#sample-select');
    this.wideBtn = q<HTMLButtonElement>('#wide-toggle');
    this.seal = q('#seal');
    this.title = q('#title');
    this.subtitle = q('#subtitle');
    this.gradeNote = q('#grade-note');
    this.gutter = q('#code-gutter');
    this.gutterInner = document.createElement('div');
    this.gutterInner.className = 'gutter-inner';
    this.gutter.appendChild(this.gutterInner);
    this.textarea = q<HTMLTextAreaElement>('#code');
    this.pre = q('#code-hl');
    this.fixTray = q('#fix-tray');
    this.because = q('#because');
    this.chips = q('#chips');
    this.marks = document.createElement('div');
    this.marks.className = 'code-marks';
    this.marks.setAttribute('aria-hidden', 'true');
    this.pre.parentElement!.insertBefore(this.marks, this.pre);

    this.renderSamples();
    this.sampleSelect.addEventListener('change', () => {
      const v = this.sampleSelect.value;
      if (v && v !== '__custom__') this.ev.onPreset(v);
    });

    this.wideBtn.addEventListener('click', () => this.setWide(!this.wide));
    q('#lab-import-btn').addEventListener('click', () => this.ev.onOpenImport?.());

    this.academyBar.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
      if (!b || b.disabled) return;
      if (b.dataset.mstep) this.ev.onSelectMission?.(Number(b.dataset.mstep));
      else if (b.dataset.act === 'm-reset') this.ev.onResetMission?.();
      else if (b.dataset.act === 'm-hint') {
        this.hintOpen = !this.hintOpen;
        this.renderAcademyBar();
      } else if (b.dataset.act === 'm-wide') this.setWide(!this.wide);
      else if (b.dataset.act === 'm-unlock') this.ev.onToggleUnlockAll?.();
    });

    this.gutter.addEventListener('click', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('[data-ln]');
      if (row) this.jumpTo(Number(row.dataset.ln));
    });

    this.fixTray.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const launchBtn = target.closest<HTMLButtonElement>('button[data-act="quick-launch"]');
      if (launchBtn) {
        this.ev.onQuickLaunch?.();
        return;
      }
      const toggleBtn = target.closest<HTMLButtonElement>('button[data-act="toggle-fix"]');
      if (toggleBtn) {
        this.fixOpen = !this.fixOpen;
        this.renderFixTray();
        return;
      }
      const jumpBtn = target.closest<HTMLElement>('[data-fix-ln]');
      if (jumpBtn) {
        this.jumpTo(Number(jumpBtn.dataset.fixLn));
      }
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
    this.textarea.addEventListener('keydown', (e) => this.handleEditorKey(e));
    for (const ev of ['keyup', 'click', 'select'] as const) this.textarea.addEventListener(ev, () => this.trackCursor());
  }

  // ------------------------------------------------------------------ IDE ergonomics

  private handleEditorKey(e: KeyboardEvent): void {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) return; // Ctrl+Enter = launch (handled globally)
    const unit = this.language === 'python' ? '    ' : '  ';
    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) this.outdentLine(unit.length);
      else this.insertText(unit);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      const { selectionStart: st, value } = this.textarea;
      const lineStart = value.lastIndexOf('\n', st - 1) + 1;
      const beforeCaret = value.slice(lineStart, st);
      const indent = /^[\t ]*/.exec(beforeCaret)?.[0] ?? '';
      const trimmed = beforeCaret.trimEnd();
      const extra = (this.language === 'python' && trimmed.endsWith(':')) || (this.language !== 'python' && trimmed.endsWith('{')) ? unit : '';
      this.insertText('\n' + indent + extra);
      return;
    }
    if (e.key === '/' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      this.toggleComment();
    }
  }

  private outdentLine(spaces: number): void {
    const { selectionStart: st, selectionEnd: en, value } = this.textarea;
    const lineStart = value.lastIndexOf('\n', st - 1) + 1;
    const linePrefix = value.slice(lineStart, lineStart + spaces);
    let remove = 0;
    while (remove < linePrefix.length && linePrefix[remove] === ' ') remove++;
    if (remove === 0 && value[lineStart] === '\t') remove = 1;
    if (remove === 0) return;
    this.textarea.setSelectionRange(lineStart, lineStart + remove);
    this.insertText('');
    const nextSt = Math.max(lineStart, st - remove);
    const nextEn = Math.max(nextSt, en - remove);
    this.textarea.setSelectionRange(nextSt, nextEn);
  }

  private toggleComment(): void {
    const { selectionStart: st, value } = this.textarea;
    const lineStart = value.lastIndexOf('\n', st - 1) + 1;
    const lineEndRaw = value.indexOf('\n', st);
    const lineEnd = lineEndRaw < 0 ? value.length : lineEndRaw;
    const line = value.slice(lineStart, lineEnd);
    const prefix = this.language === 'python' ? '# ' : '// ';
    const bare = this.language === 'python' ? '#' : '//';
    const ws = /^[\t ]*/.exec(line)?.[0] ?? '';
    const rest = line.slice(ws.length);
    let replacement: string;
    if (rest.startsWith(prefix)) replacement = ws + rest.slice(prefix.length);
    else if (rest.startsWith(bare)) replacement = ws + rest.slice(bare.length);
    else replacement = ws + prefix + rest;
    this.textarea.setSelectionRange(lineStart, lineEnd);
    this.insertText(replacement);
  }

  // ------------------------------------------------------------------ wide mode & fix tray

  setWide(wide: boolean): void {
    this.wide = wide;
    document.body.classList.toggle('code-wide', wide);
    this.syncWideButton();
    this.ev.onWideToggle?.(wide);
  }

  get isWide(): boolean {
    return this.wide;
  }

  /** Opens the live Fix Guide tray + widens the editor for comfortable post-crash code fixing. */
  openFixWorkspace(line?: number): void {
    this.fixOpen = true;
    this.renderFixTray();
    this.setWide(true);
    if (line && Number.isFinite(line) && line > 0) this.jumpTo(line);
  }

  private syncWideButton(): void {
    this.wideBtn.classList.toggle('on', this.wide);
    this.wideBtn.innerHTML = this.wide ? `⤡ <span>${esc(t('ui.wide.compact'))}</span>` : `⤢ <span>${esc(t('ui.wide.expand'))}</span>`;
    this.wideBtn.title = t('ui.wide.title');
    if (this.route === 'academy') this.renderAcademyBar();
  }

  /** Switches Inspector chrome between Open Lab (samples + import) and Flight Academy (6-stage campaign). */
  setRouteState(route: 'lab' | 'academy', mission: MissionDef | null, evalRes: MissionEvaluation | null, progress: ProgressState): void {
    if (mission?.id !== this.activeMission?.id) this.hintOpen = false;
    this.route = route;
    this.activeMission = mission;
    this.activeMissionEval = evalRes;
    this.progress = progress;
    this.labBar.hidden = route !== 'lab';
    this.academyBar.hidden = route !== 'academy';
    if (route === 'academy') this.renderAcademyBar();
  }

  private renderAcademyBar(): void {
    if (this.route !== 'academy' || !this.activeMission || !this.progress) return;
    const m = this.activeMission;
    const ev = this.activeMissionEval;
    const prog = this.progress;
    const stepsHtml = MISSIONS.map((st) => {
      const stars = prog.missionStars[st.id] ?? 0;
      const unlocked = st.step === 1 || prog.teacherUnlockAll || (prog.missionStars[MISSIONS[st.step - 2]!.id] ?? 0) >= 1;
      const isCur = st.id === m.id;
      const mark = !unlocked ? '🔒' : stars > 0 ? '★'.repeat(stars) : '';
      return `<button type="button" class="ac-step${isCur ? ' active' : ''}${stars > 0 ? ' cleared' : ''}" data-mstep="${st.step}"${unlocked ? '' : ' disabled'} title="${esc(t(st.titleKey))}">
        <b>${st.step}</b>${mark ? `<small>${mark}</small>` : ''}
      </button>`;
    }).join('');

    const checksHtml = ev
      ? ev.checks
          .map((c) => `<li class="${c.passed ? 'ok' : ''}"><span class="ac-chk">${c.passed ? '✓' : '○'}</span><span>${fmtTip(t(c.labelKey))}</span></li>`)
          .join('')
      : '';
    const hintHtml = this.hintOpen ? `<div class="ac-hint">💡 ${fmtTip(t(m.hintKey))}</div>` : '';
    const wideLabel = this.wide ? `⤡ ${esc(t('ui.wide.compact'))}` : `⤢ ${esc(t('ui.wide.expand'))}`;
    const unlockLabel = prog.teacherUnlockAll ? '🔓' : '🔒';

    this.academyBar.innerHTML = `
      <div class="ac-top">
        <div class="ac-steps">${stepsHtml}</div>
        <button type="button" class="ac-tool${prog.teacherUnlockAll ? ' on' : ''}" data-act="m-unlock" title="${esc(t('mission.ui.teacherUnlock'))}">${unlockLabel}</button>
        <button type="button" class="ac-tool${this.wide ? ' on' : ''}" data-act="m-wide" title="${esc(t('ui.wide.title'))}">${wideLabel}</button>
      </div>
      <div class="ac-brief">
        <div class="ac-brief-head">
          <b>${esc(t('mission.ui.stageTag', { n: m.step }))} · ${esc(t(m.titleKey))}</b>
          <span class="ac-actions">
            <button type="button" class="ac-mini${this.hintOpen ? ' on' : ''}" data-act="m-hint">💡 ${esc(t('mission.ui.hint'))}</button>
            <button type="button" class="ac-mini" data-act="m-reset">↺ ${esc(t('mission.ui.reset'))}</button>
          </span>
        </div>
        <p class="ac-story">${esc(t(m.storyKey))}</p>
        <ul class="ac-checks">${checksHtml}</ul>
        ${hintHtml}
      </div>`;
  }

  // ------------------------------------------------------------------ rendering

  private renderSamples(): void {
    const arch = PRESET_PILLS.filter((p) => p.group === 'archetype');
    const ladder = PRESET_PILLS.filter((p) => p.group === 'ladder');
    this.sampleSelect.innerHTML = `
      <option value="__custom__" hidden>${esc(t('ui.samples.custom'))}</option>
      <optgroup label="${esc(t('ui.samples.archetypes'))}">
        ${arch.map((p) => `<option value="${p.id}">${esc(t(`preset.${p.id}`))}</option>`).join('')}
      </optgroup>
      <optgroup label="${esc(t('ui.samples.ladder'))}">
        ${ladder.map((p) => `<option value="${p.id}">${esc(t(`ui.ladder.step.${p.step!}`))}</option>`).join('')}
      </optgroup>`;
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
    this.renderSamples();
    this.syncWideButton();
    this.renderChips();
    if (this.route === 'academy') this.renderAcademyBar();
    if (this.spec) this.setSpec(this.spec, this.fileTitle);
  }

  setPresetActive(id: string | null): void {
    this.activePreset = id;
    this.sampleSelect.value = id ?? '__custom__';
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
    this.renderGutter(lines.length);
    this.syncScroll();
  }

  private renderGutter(lineCount?: number): void {
    const n = lineCount ?? Math.max(1, this.textarea.value.split('\n').length);
    const sevByLine = new Map<number, 'error' | 'warn' | 'info'>();
    if (this.spec) {
      for (const f of this.spec.findings) {
        const cur = sevByLine.get(f.line);
        if (!cur || f.severity === 'error' || (f.severity === 'warn' && cur === 'info')) sevByLine.set(f.line, f.severity);
      }
    }
    let html = '';
    for (let i = 1; i <= n; i++) {
      const sev = sevByLine.get(i);
      const cls = sev ? `gn sev-${sev}` : 'gn';
      const dot = sev === 'error' || sev === 'warn' ? '<i class="g-dot"></i>' : '';
      html += `<div class="${cls}" data-ln="${i}">${dot}<span>${i}</span></div>`;
    }
    this.gutterInner.innerHTML = html;
  }

  private syncScroll(): void {
    this.pre.scrollTop = this.textarea.scrollTop;
    this.pre.scrollLeft = this.textarea.scrollLeft;
    this.marks.style.transform = `translateY(${-this.textarea.scrollTop}px)`;
    this.gutterInner.style.transform = `translateY(${-this.textarea.scrollTop}px)`;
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
    if (this.hl.kind === 'flash' && this.flashTimer) return;
    this.hl = { lines, kind: 'hover' };
    this.renderMarks();
    if (primary !== null) this.scrollToLine(primary);
  }

  scrollToLine(line: number, smooth = false): void {
    const top = PAD_TOP + (line - 1) * LINE_H;
    const view = this.textarea.clientHeight || 220;
    const cur = this.textarea.scrollTop;
    if (top >= cur + 4 && top + LINE_H <= cur + view - 4) {
      this.syncScroll();
      return;
    }
    const target = Math.max(0, Math.round(top - view / 3));
    if (smooth && 'scrollTo' in this.textarea) this.textarea.scrollTo({ top: target, behavior: 'smooth' });
    else this.textarea.scrollTop = target;
    this.syncScroll();
  }

  /** Places the caret on a line and focuses the editor (jump to line from Codex, gutter, or Fix Guide). */
  jumpTo(line: number): void {
    const lines = this.textarea.value.split('\n');
    const clamped = Math.max(1, Math.min(line, lines.length));
    let pos = 0;
    for (let i = 0; i < clamped - 1; i++) pos += lines[i]!.length + 1;
    const lineText = lines[clamped - 1] ?? '';
    const lead = /^[\t ]*/.exec(lineText)?.[0].length ?? 0;
    this.textarea.focus({ preventScroll: true });
    this.textarea.setSelectionRange(pos + lead, pos + lineText.length);
    // Defer one frame if layout just expanded (e.g. Wide Edit + Fix Tray), and sync immediately too.
    this.scrollToLine(clamped, false);
    this.highlightLines([clamped]);
    requestAnimationFrame(() => this.scrollToLine(clamped, false));
  }

  // ------------------------------------------------------------------ spec

  setSpec(spec: OrigamiChimeraSpec, title: string): void {
    this.spec = spec;
    this.fileTitle = title;
    this.language = spec.language;
    this.title.textContent = title;
    this.subtitle.textContent = t('ui.subtitle', { paradigm: t(`paradigm.${spec.paradigm.primary}`), language: t(`language.${spec.language}`), loc: spec.stats.loc.code });
    this.gradeNote.textContent = t('ui.grade.auto', { score: spec.total.toFixed(1) });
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
    this.renderGutter();
    this.decorateChips();
    this.renderFixTray();
    this.renderBecause();
  }

  private renderFixTray(): void {
    const spec = this.spec;
    if (!spec) {
      this.fixTray.hidden = true;
      return;
    }
    const diag = diagnoseFlight(spec, { crashed: spec.total < 50, gatesPassed: 0 });
    const count = diag.fixes.length;
    if (count === 0) {
      if (!this.fixOpen) {
        this.fixTray.hidden = true;
        return;
      }
      this.fixTray.innerHTML = `<div class="fix-tray-head ok">
        <span>✨ ${esc(t('ui.fixTray.clean'))}</span>
        <button type="button" class="fix-launch-btn" data-act="quick-launch">🚀 ${esc(t('ui.fixTray.flyNow'))}</button>
      </div>`;
      this.fixTray.hidden = false;
      return;
    }
    const list = this.fixOpen
      ? `<ul class="fix-tray-list">${diag.fixes
          .map(
            (f) => `<li class="fix-row sev-${f.severity}" data-fix-ln="${f.line}">
              <div class="fix-row-top">
                <span class="fix-row-title"><b>${esc(t(f.titleKey))}</b>${f.count > 1 ? ` <i>×${f.count}</i>` : ''}</span>
                <span class="fix-row-ln">L${f.line}</span>
              </div>
              <div class="fix-row-tip">${fmtTip(t(f.tipKey))}</div>
            </li>`,
          )
          .join('')}</ul>`
      : '';
    this.fixTray.innerHTML = `<button type="button" class="fix-tray-head" data-act="toggle-fix" aria-expanded="${this.fixOpen}">
      <span>🔧 ${esc(t('ui.fixTray.title', { count }))}</span>
      <span class="fix-tray-score">${esc(t('ui.fixTray.score', { score: spec.total.toFixed(1) }))} <em>${this.fixOpen ? '▾' : '▸'}</em></span>
    </button>${list}`;
    this.fixTray.hidden = false;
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
