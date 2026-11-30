// Dedicated Embedded Code Studio IDE (`#inspector`):
// - Resizable left sidebar (`#ide-sash` drag splitter) with Academy objectives + 3-charge Auto-Fix Assist (`🪄`),
//   Red / Amber / Green color-coded 6-module DNA cards with fused inline error drawers;
// - Classroom 1:1 Chinese Pseudocode <-> Python toggle (`#editor-bar`) defaulting to Pseudocode in `classroom` mode;
// - Persistent 3D-part <-> Code-line highlighting (`pinModuleHighlight` + `#part-link-bar`).
import { pseudoToPython, pythonToPseudo } from '../analysis/index';
import { t } from '../i18n/index';
import { MAX_MISSION_ASSISTS, type MissionDef, type MissionEvaluation } from '../missions/index';
import { MISSIONS } from '../app/campaign';
import { PythonConsole } from './pythonConsole';
import { InlineBlanks } from './inlineBlanks';
import { manualFixLine, nextLineRepair } from '../missions/classroom';
import {
  activeSkinOf,
  ARTIFACT_SKINS,
  isArtifactSkinUnlocked,
  type ArtifactSkinId,
  type ProgressState,
} from '../progression/index';
import type { DnaModule } from '../scene/assembler';
import { STAGE_REALMS } from '../scene/stageRealms';
import { highlight } from '../scene/materials/syntax';
import { explainModule, type DimensionId, type Finding, type Language, type OrigamiChimeraSpec } from '../spec/index';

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

const DIMS: readonly DimensionId[] = ['structure', 'modularity', 'naming', 'readability', 'hygiene', 'guard'];

const LINE_H = 20;
const PAD_TOP = 12;

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmtTip = (s: string): string => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');

export type CodeViewMode = 'pseudo' | 'code' | 'fill';

interface GroupedIssue {
  ruleId: string;
  severity: 'error' | 'warn' | 'info';
  line: number;
  count: number;
  points: number;
  titleKey: string;
  tipKey: string;
}

interface ModuleHealth {
  state: 'err' | 'warn' | 'ok';
  badge: string;
  issues: GroupedIssue[];
}

function groupFindings(findings: readonly Finding[]): GroupedIssue[] {
  const byRule = new Map<string, GroupedIssue>();
  for (const f of findings) {
    const cur = byRule.get(f.ruleId);
    if (!cur) {
      byRule.set(f.ruleId, {
        ruleId: f.ruleId,
        severity: f.severity,
        line: f.line,
        count: 1,
        points: Math.abs(f.points),
        titleKey: f.messageKey,
        tipKey: f.tipKey,
      });
    } else {
      cur.count += 1;
      cur.points += Math.abs(f.points);
      if (f.line < cur.line) cur.line = f.line;
      if (f.severity === 'error' || (f.severity === 'warn' && cur.severity === 'info')) cur.severity = f.severity;
    }
  }
  const sevRank = { error: 0, warn: 1, info: 2 } as const;
  return [...byRule.values()].sort((a, b) => sevRank[a.severity] - sevRank[b.severity] || b.points - a.points || a.line - b.line);
}

function moduleHealthOf(spec: OrigamiChimeraSpec, m: DnaModule): ModuleHealth {
  const failedGates = (['structure', 'modularity', 'naming', 'readability', 'hygiene'] as const).filter((d) => spec.scores[d] < 60).length;

  if (m === 'aeroFx') {
    const topIssues = groupFindings(spec.findings).slice(0, 3);
    if (spec.grade === 'D' || spec.grade === 'F' || spec.total < 50) {
      return { state: 'err', badge: t('module.status.crash'), issues: topIssues };
    }
    if (failedGates > 0) {
      return { state: 'warn', badge: t('module.status.gatesMiss', { n: failedGates }), issues: topIssues.slice(0, 2) };
    }
    return { state: 'ok', badge: t('module.status.ok'), issues: [] };
  }

  const dimMap: Record<Exclude<DnaModule, 'aeroFx'>, DimensionId> = {
    nose: 'structure',
    wings: 'modularity',
    tail: 'naming',
    paper: 'readability',
    hardware: 'hygiene',
  };
  const dim = dimMap[m];
  const issues = groupFindings(spec.findings.filter(f => f.dimension === dim || (m === 'hardware' && f.dimension === 'guard')));
  if (issues.some(issue => issue.severity === 'error')) {
    return { state: 'err', badge: t('module.status.issues', { n: issues.length }), issues };
  }
  if (issues.length > 0) {
    return { state: 'warn', badge: t('module.status.tips', { n: issues.length }), issues };
  }
  return { state: 'ok', badge: t('module.status.ok'), issues: [] };
}

export interface InspectorEvents {
  onPreset(id: string): void;
  onCode(code: string): void;
  onDraft(code: string): void;
  /** Module card clicked: pins persistent code-line highlight and selects/expands the 3D module. */
  onSelectModule(m: DnaModule | null): void;
  /** Codex book button clicked on a module card or the part-link bar. */
  onOpenCodex(m: DnaModule, rect: DOMRect): void;
  /** Module card hovered / focused (null on leave). */
  onChipHover(m: DnaModule | null): void;
  /** Editor caret moved to a line (60 ms debounce). */
  onCursorLine(line: number): void;
  /** Wide editor toggle changed. */
  onWideToggle?(wide: boolean): void;
  /** Primary `▶ 开始` button clicked inside Studio. */
  onQuickLaunch?(): void;
  /** Open Lab quick import button clicked. */
  onOpenImport?(): void;
  /** Open campaign stage map requested. */
  onOpenMap?(): void;
  /** Save Ghost requested from Studio header. */
  onCaptureGhost?(): void;
  /** Academy stage button clicked. */
  onSelectMission?(step: number): void;
  /** Academy reset starter code clicked. */
  onResetMission?(): void;
  /** Academy quota-limited Auto-Fix Assist clicked (`🪄`). */
  onAssistMission?(slot?: number): void;
  usedQuizHints?(id: string): readonly number[];
  /** Teacher unlock-all stages toggled. */
  onToggleUnlockAll?(): void;
  /** Dismiss 3-step onboarding coach. */
  onDismissTutorial?(): void;
  /** Player clicked one of the 3+1 Restoration Skins in Studio sidebar. */
  onSelectArtifactSkin?(skinId: ArtifactSkinId): void;
}

export class Inspector {
  private readonly labBar: HTMLElement;
  private readonly mapBtn: HTMLButtonElement;
  private readonly academyBar: HTMLElement;
  private readonly quizStatus: HTMLElement;
  private readonly pythonConsole: PythonConsole;
  private readonly blanks: InlineBlanks;
  private openQuizHint: number | null = null;
  private readonly skinStripBar: HTMLElement;
  private readonly sidebar: HTMLElement;
  private readonly sash: HTMLElement;
  private readonly sampleSelect: HTMLSelectElement;
  private readonly seal: HTMLElement;
  private readonly title: HTMLElement;
  private readonly subtitle: HTMLElement;
  private readonly dimStrip: HTMLElement;
  private readonly gradeNote: HTMLElement;
  private readonly tutorialBar: HTMLElement;
  private readonly editorBar: HTMLElement;
  private readonly compactQuestion: HTMLDetailsElement;
  private editorMarkup = '';
  private academyMarkup = '';
  private readonly startBtn: HTMLButtonElement;
  private readonly partBar: HTMLElement;
  private readonly gutter: HTMLElement;
  private readonly gutterInner: HTMLElement;
  private readonly textarea: HTMLTextAreaElement;
  private readonly pre: HTMLElement;
  private readonly marks: HTMLElement;
  private readonly fixTray: HTMLElement;
  private readonly because: HTMLElement;
  private readonly chips: HTMLElement;
  private language: Language = 'python';
  private codeView: CodeViewMode = 'code';
  private canonicalCode = '';
  private selected: DnaModule | null = null;
  private pinnedLines: number[] = [];
  private hoverLines: number[] = [];
  private spec: OrigamiChimeraSpec | null = null;
  private debounce = 0;
  private cursorTimer = 0;
  private lastCursor = -1;
  private lastGrade = '';
  private activePreset: string | null = null;
  private fileTitle = '';
  private wide = false;
  private sidebarWidth = 322;
  private route: 'lab' | 'academy' = 'lab';
  private activeMission: MissionDef | null = null;
  private activeMissionEval: MissionEvaluation | null = null;
  private progress: ProgressState | null = null;
  private hintOpen = false;
  private tutorialStep: 0 | 1 | 2 | 3 = 0;

  constructor(
    root: HTMLElement,
    private readonly ev: InspectorEvents,
    defaultCodeView: CodeViewMode = 'code',
  ) {
    this.codeView = defaultCodeView;
    const q = <T extends HTMLElement>(sel: string): T => root.querySelector(sel) as T;
    this.labBar = q('#lab-bar');
    this.mapBtn = q<HTMLButtonElement>('#studio-map-btn');
    this.academyBar = q('#academy-bar');
    this.quizStatus = q('#quiz-status');
    this.pythonConsole = new PythonConsole(q('#python-console'), () => this.canonicalCode);
    q('#quiz-next').addEventListener('click', () => {
      if (this.activeMission && this.activeMission.step < MISSIONS.length) this.ev.onSelectMission?.(this.activeMission.step + 1);
    });
    this.skinStripBar = q('#skin-strip-bar');
    this.sidebar = q('#ide-sidebar');
    this.sash = q('#ide-sash');
    this.sampleSelect = q<HTMLSelectElement>('#sample-select');
    this.seal = q('#seal');
    this.title = q('#title');
    this.subtitle = q('#subtitle');
    this.dimStrip = q('#dim-strip');
    this.gradeNote = q('#grade-note');
    this.tutorialBar = q('#tutorial-bar');
    this.editorBar = q('#editor-bar');
    this.compactQuestion = q<HTMLDetailsElement>('#compact-question');
    this.startBtn = q<HTMLButtonElement>('#studio-start-btn');
    this.partBar = q('#part-link-bar');
    this.gutter = q('#code-gutter');
    this.gutterInner = document.createElement('div');
    this.gutterInner.className = 'gutter-inner';
    this.gutter.appendChild(this.gutterInner);
    this.textarea = q<HTMLTextAreaElement>('#code');
    this.blanks = new InlineBlanks(q('#inline-blanks'), code => {
      this.textarea.value = code;
      this.textarea.dispatchEvent(new Event('input'));
    });
    this.pre = q('#code-hl');
    this.fixTray = q('#fix-tray');
    this.fixTray.hidden = true;
    this.because = q('#because');
    this.chips = q('#chips');
    this.marks = document.createElement('div');
    this.marks.className = 'code-marks';
    this.marks.setAttribute('aria-hidden', 'true');
    this.pre.parentElement!.insertBefore(this.marks, this.pre);

    this.renderSamples();
    this.renderEditorBar();
    this.sampleSelect.addEventListener('change', () => {
      const v = this.sampleSelect.value;
      if (v && v !== '__custom__') this.ev.onPreset(v);
    });

    q('#lab-import-btn').addEventListener('click', () => this.ev.onOpenImport?.());
    this.mapBtn.addEventListener('click', () => this.ev.onOpenMap?.());
    q('#studio-start-btn').addEventListener('click', () => this.ev.onQuickLaunch?.());
    q('#studio-ghost-btn').addEventListener('click', () => this.ev.onCaptureGhost?.());

    this.bindSidebarResize();
    for (const button of root.querySelectorAll<HTMLButtonElement>('button[data-pane]')) {
      button.addEventListener('click', () => this.setCompactPane(button.dataset.pane === 'editor' ? 'editor' : 'tools'));
    }

    this.editorBar.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-cview]');
      if (!b) return;
      const next = b.dataset.cview as CodeViewMode;
      if (next === 'pseudo' || next === 'code' || next === 'fill') this.setCodeView(next);
    });
    this.editorBar.addEventListener('keydown', e => {
      const tabs = Array.from(this.editorBar.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
      const current = tabs.indexOf(e.target as HTMLButtonElement);
      if (current < 0) return;
      const next = {
        ArrowLeft: (current + tabs.length - 1) % tabs.length,
        ArrowRight: (current + 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      tabs[next]!.click();
    });

    this.tutorialBar.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-tact]');
      if (!b) return;
      if (b.dataset.tact === 'dismiss') this.ev.onDismissTutorial?.();
    });

    this.partBar.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-pact]');
      if (!b) return;
      if (b.dataset.pact === 'clear') this.ev.onSelectModule(null);
      else if (b.dataset.pact === 'codex' && this.selected) this.ev.onOpenCodex(this.selected, b.getBoundingClientRect());
      else if (b.dataset.pact === 'jump' && b.dataset.ln) this.jumpTo(Number(b.dataset.ln));
    });

    this.academyBar.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
      if (!b || b.disabled) return;
      if (b.dataset.mstep) this.ev.onSelectMission?.(Number(b.dataset.mstep));
      else if (b.dataset.fixLine) this.jumpTo(Number(b.dataset.fixLine));
      else if (b.dataset.act === 'm-reset') this.ev.onResetMission?.();
      else if (b.dataset.quizHint !== undefined) {
        const slot = Number(b.dataset.quizHint);
        this.showQuizHint(this.openQuizHint === slot ? null : slot);
      } else if (b.dataset.act === 'm-assist') this.ev.onAssistMission?.(this.openQuizHint ?? undefined);
      else if (b.dataset.act === 'practice') {
        this.setCompactPane('editor');
        this.pythonConsole.focus();
      }
      else if (b.dataset.act === 'm-hint') {
        this.hintOpen = !this.hintOpen;
        this.renderAcademyBar();
      } else if (b.dataset.act === 'm-unlock') this.ev.onToggleUnlockAll?.();
    });

    this.skinStripBar.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-equip-skin]');
      if (!btn) return;
      this.ev.onSelectArtifactSkin?.(btn.dataset.equipSkin as ArtifactSkinId);
    });

    this.gutter.addEventListener('click', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('[data-ln]');
      if (row) this.jumpTo(Number(row.dataset.ln));
    });

    this.renderChips();
    this.chips.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const jumpBtn = target.closest<HTMLElement>('[data-mod-ln]');
      if (jumpBtn) {
        e.stopPropagation();
        this.jumpTo(Number(jumpBtn.dataset.modLn));
        return;
      }
      const codexBtn = target.closest<HTMLButtonElement>('button[data-codex]');
      if (codexBtn) {
        e.stopPropagation();
        const m = codexBtn.dataset.codex as DnaModule;
        this.ev.onOpenCodex(m, codexBtn.getBoundingClientRect());
        return;
      }
      const card = target.closest<HTMLElement>('[data-m]');
      if (!card) return;
      const m = card.dataset.m as DnaModule;
      this.ev.onSelectModule(this.selected === m ? null : m);
    });
    const hoverOf = (e: Event): DnaModule | null => ((e.target as HTMLElement).closest('[data-m]') as HTMLElement | null)?.dataset.m as DnaModule | null;
    this.chips.addEventListener('pointerover', (e) => this.ev.onChipHover(hoverOf(e)));
    this.chips.addEventListener('pointerleave', () => this.ev.onChipHover(null));
    this.chips.addEventListener('focusin', (e) => this.ev.onChipHover(hoverOf(e)));
    this.chips.addEventListener('focusout', () => this.ev.onChipHover(null));

    this.textarea.addEventListener('input', () => {
      this.pythonConsole.clearOutput();
      this.canonicalCode = this.isPseudoActive ? pseudoToPython(this.textarea.value) : this.textarea.value;
      this.ev.onDraft(this.canonicalCode);
      this.paint();
      window.clearTimeout(this.debounce);
      this.debounce = window.setTimeout(() => this.ev.onCode(this.canonicalCode), 140);
    });
    this.textarea.addEventListener('scroll', () => this.syncScroll());
    this.textarea.addEventListener('keydown', (e) => this.handleEditorKey(e));
    for (const evName of ['keyup', 'click', 'select'] as const) this.textarea.addEventListener(evName, () => this.trackCursor());
  }

  get isPseudoActive(): boolean {
    return this.language === 'python' && this.codeView === 'pseudo';
  }

  get activeCodeView(): CodeViewMode {
    return this.language === 'python' ? this.codeView : 'code';
  }

  get currentTutorialStep(): 0 | 1 | 2 | 3 {
    return this.tutorialStep;
  }

  setTutorialStep(step: 0 | 1 | 2 | 3): void {
    this.tutorialStep = step;
    this.renderTutorialBar();
    this.renderChips();
    if (this.route === 'academy') this.renderAcademyBar();
    this.startBtn.classList.toggle('tut-pulse', step === 3);
  }

  private renderTutorialBar(): void {
    const step = this.tutorialStep;
    if (step === 0) {
      this.tutorialBar.hidden = true;
      return;
    }
    const pname = this.progress?.pilotName || t('story.defaultName');
    const prefix = this.activeMission?.examples ? 'school.tutorial' : 'tutorial';
    const badgeKey = `${prefix}.step${step}.badge`;
    const bodyKey = `${prefix}.step${step}.body`;
    const dots = [1, 2, 3]
      .map((n) => `<i class="${n < step ? 'done' : n === step ? 'cur' : ''}">${n < step ? '✓' : n}</i>`)
      .join('');
    this.tutorialBar.innerHTML = `
      <div class="tb-steps">${dots}</div>
      <span class="tb-badge">${esc(t(badgeKey))}</span>
      <span class="tb-body">${fmtTip(t(bodyKey, { name: pname }))}</span>
      <button type="button" class="tb-close" data-tact="dismiss" title="${esc(t('ui.close'))}">✕</button>`;
    this.tutorialBar.hidden = false;
  }

  /** Switches between Classroom Chinese Pseudocode (`pseudo`) and standard Python (`code`) while keeping 1:1 line sync. */
  setCodeView(next: CodeViewMode): void {
    if (this.language !== 'python' || next === this.codeView) return;
    this.canonicalCode = this.isPseudoActive ? pseudoToPython(this.textarea.value) : this.textarea.value;
    const scrollTop = this.textarea.scrollTop;
    this.codeView = next;
    this.textarea.value = this.isPseudoActive ? pythonToPseudo(this.canonicalCode) : this.canonicalCode;
    this.textarea.scrollTop = scrollTop;
    this.renderEditorBar();
    this.paint();
    this.ev.onCode(this.canonicalCode);
  }

  private renderEditorBar(): void {
    const mission = this.activeMission;
    const canFill = mission?.quizKind === 'fill' && this.blanks.sync(mission.starterCode, this.canonicalCode, mission.step);
    if (this.codeView === 'fill' && !canFill) this.codeView = 'code';
    const inline = this.codeView === 'fill';
    this.blanks.root.hidden = !inline;
    const source = this.textarea.closest<HTMLElement>('.editor')!;
    source.hidden = inline;
    if (this.language !== 'python') {
      this.editorMarkup = '';
      source.removeAttribute('role');
      source.removeAttribute('aria-labelledby');
      this.editorBar.innerHTML = `<span class="eb-note">📘 ${esc(t(`language.${this.language}`))}</span>`;
      return;
    }
    const ps = this.isPseudoActive;
    source.setAttribute('role', 'tabpanel');
    source.setAttribute('aria-labelledby', ps ? 'cv-pseudo' : 'cv-code');
    const tab = (mode: CodeViewMode, label: string) => {
      const active = this.codeView === mode;
      return `<button type="button" role="tab" id="cv-${mode}" aria-controls="${mode === 'fill' ? 'inline-blanks' : 'source-panel'}" aria-selected="${active}" tabindex="${active ? 0 : -1}" class="cv-btn${active ? ' on' : ''}" data-cview="${mode}">${label}</button>`;
    };
    const markup = `
      <div class="cv-toggle" role="tablist" aria-label="${esc(t('editor.viewLabel'))}">
        ${canFill ? tab('fill', esc(t('school.inlineView'))) : ''}
        ${tab('pseudo', '📝 ' + esc(t('editor.view.pseudo')))}
        ${tab('code', '🐍 ' + esc(t('editor.view.python')))}
      </div>
      <span class="eb-note">${esc(t(inline ? 'school.inlineTip' : mission?.quizKind ? 'school.editorKeys' : ps ? 'editor.note.pseudo' : 'editor.note.python'))}</span>`;
    if (markup !== this.editorMarkup) {
      const refocus = this.editorBar.contains(document.activeElement);
      this.editorBar.innerHTML = this.editorMarkup = markup;
      if (refocus) this.editorBar.querySelector<HTMLButtonElement>('[aria-selected="true"]')!.focus({ preventScroll: true });
    }
  }

  private bindSidebarResize(): void {
    this.sidebar.style.width = `${this.sidebarWidth}px`;
    this.sash.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const startX = e.clientX;
      const w0 = this.sidebarWidth;
      this.sash.classList.add('dragging');
      const onMove = (mv: PointerEvent): void => {
        this.sidebarWidth = Math.min(Math.round(window.innerWidth * 0.48), Math.max(220, w0 + (mv.clientX - startX)));
        this.sidebar.style.width = `${this.sidebarWidth}px`;
      };
      const onUp = (): void => {
        this.sash.classList.remove('dragging');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
    this.sash.addEventListener('dblclick', () => {
      this.sidebarWidth = 322;
      this.sidebar.style.width = `${this.sidebarWidth}px`;
    });
  }

  // ------------------------------------------------------------------ IDE ergonomics

  private handleEditorKey(e: KeyboardEvent): void {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (this.activeMission?.publicSample) this.pythonConsole.focus();
      else (this.editorBar.querySelector<HTMLButtonElement>('[aria-selected="true"]') ?? this.startBtn).focus();
      return;
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) return;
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
      const extra =
        (this.language === 'python' && (trimmed.endsWith(':') || trimmed.endsWith('：'))) || (this.language !== 'python' && trimmed.endsWith('{'))
          ? unit
          : '';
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

  // ------------------------------------------------------------------ wide & fix workspace

  setWide(wide: boolean): void {
    this.wide = wide;
    this.ev.onWideToggle?.(wide);
  }

  get isWide(): boolean {
    return this.wide;
  }

  openFixWorkspace(line?: number): void {
    if (line && Number.isFinite(line) && line > 0) this.jumpTo(line);
  }

  private setCompactPane(pane: 'tools' | 'editor'): void {
    this.sidebar.parentElement!.dataset.pane = pane;
    for (const button of document.querySelectorAll<HTMLButtonElement>('.compact-views button')) {
      const active = button.dataset.pane === pane;
      button.classList.toggle('on', active);
      button.setAttribute('aria-pressed', String(active));
    }
  }

  showPublicSample(): void {
    this.setCompactPane('tools');
    this.academyBar.querySelector('.school-sample')?.scrollIntoView({ block: 'nearest' });
  }

  showQuizHint(slot: number | null): void {
    this.setCompactPane('tools');
    this.openQuizHint = slot;
    this.renderAcademyBar();
    if (slot !== null) this.academyBar.querySelector('.ac-hint')?.scrollIntoView({ block: 'nearest' });
  }

  fillQuizBlank(slot: number): void {
    const mission = this.activeMission;
    if (mission?.quizKind !== 'fill') throw new Error('Expected an inline fill question');
    this.setCompactPane('editor');
    this.setCodeView('fill');
    this.blanks.fillFromSolution(slot, mission.solutionCode);
  }

  async runPublicSample(): Promise<void> {
    this.setCompactPane('editor');
    await this.pythonConsole.runSample();
  }

  setRouteState(route: 'lab' | 'academy', mission: MissionDef | null, evalRes: MissionEvaluation | null, progress: ProgressState): void {
    if (!this.progress || route !== this.route || mission?.id !== this.activeMission?.id) {
      this.setCompactPane(mission && mission.quizKind !== 'fill' ? 'tools' : 'editor');
    }
    const changedMission = mission?.id !== this.activeMission?.id;
    if (changedMission) {
      this.hintOpen = false;
      this.openQuizHint = null;
      this.compactQuestion.open = mission?.quizKind === 'fill';
      if (mission?.quizKind === 'fill') {
        this.codeView = 'fill';
        this.textarea.value = this.canonicalCode;
        this.paint();
      }
    }
    this.pythonConsole.setMission(mission);
    this.route = route;
    this.activeMission = mission;
    if (changedMission) this.renderCompactQuestion();
    this.renderEditorBar();
    this.activeMissionEval = evalRes;
    this.progress = progress;
    this.quizStatus.hidden = !mission?.quizKind;
    const startLabel = this.startBtn.querySelector<HTMLElement>('[data-i18n]')!;
    startLabel.dataset.i18n = mission?.quizKind ? 'school.submit' : 'game.start';
    startLabel.textContent = t(startLabel.dataset.i18n);
    this.labBar.hidden = route !== 'lab';
    this.mapBtn.hidden = route !== 'academy';
    this.academyBar.hidden = route !== 'academy';
    if (route === 'academy') this.renderAcademyBar();
    this.renderSkinStrip();
  }

  private renderSkinStrip(): void {
    const prog = this.progress;
    if (!prog) {
      this.skinStripBar.hidden = true;
      return;
    }
    const cur = activeSkinOf(prog);
    const unlockedCount = ARTIFACT_SKINS.filter((s) => isArtifactSkinUnlocked(prog, s.id)).length;
    const pills = ARTIFACT_SKINS.map((sk) => {
      const unlocked = isArtifactSkinUnlocked(prog, sk.id);
      const active = cur === sk.id;
      const hiddenLocked = sk.hidden && !unlocked;
      const label = hiddenLocked ? t('skin.overdrive.mysteryShort') : t(sk.shortKey);
      const icon = hiddenLocked ? '❓' : sk.icon;
      return `<button type="button" class="sk-pill compact tier-${sk.order}${unlocked ? ' unlocked' : ' locked'}${active ? ' active' : ''}${sk.hidden ? ' hidden-tier' : ''}" data-equip-skin="${sk.id}" title="${esc(t(sk.unlockRuleKey))}">
        <span class="sk-num">${sk.order}</span>
        <span>${icon} ${esc(label)}</span>
      </button>`;
    }).join('');
    this.skinStripBar.innerHTML = `
      <div class="ssb-head">
        <span>🎨 ${esc(t('skin.strip.title'))}</span>
        <small>${unlockedCount}/${ARTIFACT_SKINS.length}</small>
      </div>
      <div class="ssb-grid">${pills}</div>`;
    this.skinStripBar.hidden = false;
  }

  private renderAcademyBar(): void {
    if (this.route !== 'academy' || !this.activeMission || !this.progress) return;
    const m = this.activeMission;
    const ev = this.activeMissionEval;
    this.renderQuizStatus(m, ev);
    const prog = this.progress;
    const stepsHtml = MISSIONS.map((st) => {
      const stars = prog.missionStars[st.id] ?? 0;
      const unlocked = st.step === 1 || prog.teacherUnlockAll || (prog.missionStars[MISSIONS[st.step - 2]!.id] ?? 0) >= 1;
      const isCur = st.id === m.id;
      const mark = !unlocked ? '🔒' : stars > 0 ? '★'.repeat(stars) : '';
      const r = STAGE_REALMS[st.step];
      return `<button type="button" class="ac-step${isCur ? ' active' : ''}${stars > 0 ? ' cleared' : ''}" data-mstep="${st.step}" data-realm="${st.step}" style="--realm-a:${r.uiAccent};--realm-b:${r.uiAccent2}"${unlocked ? '' : ' disabled'} title="${esc(t(r.nameKey))} · ${esc(t(st.titleKey))}">
        <b>${st.step}</b>${mark ? `<small>${mark}</small>` : ''}
      </button>`;
    }).join('');

    const checksHtml = ev
      ? ev.checks
          .map((c) => `<li class="${c.passed ? 'ok' : ''}"><span class="ac-chk">${c.passed ? '✓' : '○'}</span><span>${fmtTip(t(c.labelKey))}</span></li>`)
          .join('')
      : '';
    const hintHtml = this.hintOpen ? `<div class="ac-hint">💡 ${fmtTip(t(m.hintKey))}</div>` : '';
    const unlockLabel = prog.teacherUnlockAll ? '🔓' : '🔒';
    const used = prog.missionAssistsUsed[m.id] ?? 0;
    const left = Math.max(0, MAX_MISSION_ASSISTS - used);
    const alreadySolved = this.canonicalCode === m.solutionCode;
    const noRepairs = m.lineRepairs && !nextLineRepair(m, this.canonicalCode);
    const assistDisabled = left <= 0 || alreadySolved || noRepairs || this.canonicalCode === m.rescueSteps[2];
    const remaining = left === 0 && m.manualFixRule
      ? this.spec?.findings.find(f => f.ruleId === m.manualFixRule)
      : undefined;
    const realm = STAGE_REALMS[m.step];
    const fixLine = left === 0 ? manualFixLine(m, this.canonicalCode) ?? remaining?.line : undefined;
    const slot = this.openQuizHint;
    const usedSlots = this.ev.usedQuizHints?.(m.id) ?? [];
    const hintButtons = m.lineRepairs?.map((_, i) =>
      `<button type="button" class="ac-mini" data-quiz-hint="${i}" aria-expanded="${i === slot}">${usedSlots.includes(i) ? '✓ ' : ''}${esc(t('school.hintNumber', { n: i + 1 }))}</button>`).join(' ');

    const markup = `
      <div class="ac-top">
        <div class="ac-steps">${stepsHtml}</div>
        <button type="button" class="ac-tool${prog.teacherUnlockAll ? ' on' : ''}" data-act="m-unlock" title="${esc(t('mission.ui.teacherUnlock'))}">${unlockLabel}</button>
      </div>
      <div class="ac-brief" data-realm="${m.step}" style="--realm-a:${realm.uiAccent};--realm-b:${realm.uiAccent2}">
        <div class="ac-realm-pill">
          <span>${realm.icon} ${esc(t(realm.nameKey))}</span>
          <small>${esc(t(realm.envTagKey))}</small>
        </div>
        <div class="ac-brief-head">
          <b>${esc(t(m.quizKind ? 'school.question' : 'mission.ui.stageTag', { n: m.step }))} · ${m.quizKind ? esc(t('school.' + m.quizKind)) + ' · ' : ''}${esc(t(m.titleKey))}</b>
          <span class="ac-actions">
            ${!m.quizKind ? `<button type="button" class="ac-mini${this.hintOpen ? ' on' : ''}" data-act="m-hint">💡 ${esc(t('mission.ui.hint'))}</button>` : ''}
            <button type="button" class="ac-mini" data-act="m-reset">↺ ${esc(t('mission.ui.reset'))}</button>
          </span>
        </div>
        <p class="ac-story">${fmtTip(t(m.storyKey))}</p>
        ${m.step === 1 && m.quizKind ? `<p class="ac-story">${esc(t('school.rules'))}</p>` : ''}
        ${m.publicSample ? `<div class="school-sample"><b>${esc(t('school.sample'))}</b><span>${esc(t('school.input'))} <code>${esc(m.publicSample.input)}</code></span><span>${esc(t('school.expected'))} <code>${esc(m.publicSample.expected)}</code></span><button type="button" class="ac-mini" data-act="practice">${esc(t('school.openPractice'))}</button></div>` : `<ul class="ac-checks">${checksHtml}</ul>`}
        ${hintButtons ? `<div class="quiz-hints">${hintButtons} <span class="ac-quota">${left}/${MAX_MISSION_ASSISTS}</span></div>
          ${slot !== null ? `<div class="ac-hint"><p>${esc(t('school.m' + m.step + '.hint' + (slot + 1)))}</p>
            <button class="ac-mini" type="button" data-act="m-assist"${usedSlots.includes(slot) || !nextLineRepair(m, this.canonicalCode, slot) ? ' disabled' : ''}>${esc(t(usedSlots.includes(slot) ? 'school.hintUsed' : 'school.applyHint'))}</button></div>` : ''}` : `
        <div class="ac-assist-row">
          <button type="button" class="ac-assist-btn${left <= 0 ? ' empty' : ''}${this.tutorialStep === 2 && !assistDisabled ? ' tut-pulse' : ''}" data-act="m-assist"${assistDisabled ? ' disabled' : ''} title="${esc(t('mission.ui.assistTip'))}">
            <span>🪄 ${esc(t(left <= 0 ? 'mission.ui.assistEmpty' : alreadySolved ? 'mission.ui.assistSolved' : 'mission.ui.assistBtn'))}</span>
            <b class="ac-quota">${left}/${MAX_MISSION_ASSISTS}</b>
          </button>
        </div>`}
        ${fixLine ? `<button type="button" class="ac-hint" data-fix-line="${fixLine}">${esc(t(`${m.examples ? 'school' : 'mission'}.m${m.step}.manualFix`, { line: fixLine }))}</button>` : ''}
        ${hintHtml}
      </div>`;
    if (markup !== this.academyMarkup) {
      const active = document.activeElement;
      const key = active instanceof HTMLButtonElement && this.academyBar.contains(active)
        ? Array.from(active.attributes).find(a => ['data-quiz-hint', 'data-act', 'data-mstep', 'data-fix-line'].includes(a.name)) : undefined;
      this.academyBar.innerHTML = this.academyMarkup = markup;
      if (key) {
        const match = this.academyBar.querySelector<HTMLButtonElement>(`button[${key.name}="${CSS.escape(key.value)}"]:enabled`);
        (match ?? this.academyBar.querySelector<HTMLButtonElement>('[data-quiz-hint][aria-expanded="true"]'))?.focus({ preventScroll: true });
      }
    }
  }

  private renderCompactQuestion(): void {
    const mission = this.activeMission;
    this.compactQuestion.hidden = !mission?.quizKind;
    if (!mission?.quizKind) return;
    this.compactQuestion.querySelector('summary')!.textContent = t('school.question', { n: mission.step }) + ' · ' + t(mission.titleKey);
    this.compactQuestion.querySelector('p')!.textContent = t(mission.storyKey);
  }

  private renderQuizStatus(m: MissionDef, ev: MissionEvaluation | null): void {
    if (!m.quizKind) return;
    const outputs = ev?.outputs;
    let status = 'pending';
    let message = t(this.canonicalCode === m.starterCode ? 'school.notSubmitted' : 'school.edited');
    if (outputs) {
      const count = outputs.filter(o => o.passed).length;
      status = ev.contractPassed ? 'passed' : 'retry';
      if (ev.contractPassed) message = t('school.answerPassed');
      else if (count === outputs.length) message = t('school.optimizeAgain');
      else message = t('school.revise', { count, total: outputs.length });
    }
    this.quizStatus.dataset.status = status;
    const label = this.quizStatus.querySelector<HTMLElement>('[role="status"]')!;
    if (label.textContent !== message) label.textContent = message;
    this.quizStatus.querySelector<HTMLButtonElement>('button')!.hidden = status !== 'passed' || m.step === MISSIONS.length;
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

  /** Renders the 6 Red/Amber/Green color-coded Origami Module Cards, with an inline diagnostic drawer inside the selected card! */
  private renderChips(): void {
    const spec = this.spec;
    this.chips.innerHTML = CHIPS.map((c) => {
      const m = c.id;
      const active = this.selected === m;
      if (!spec) {
        return `<div class="chip-card${active ? ' active' : ''}" data-m="${m}" tabindex="0" role="button">
          <div class="cc-top">
            <span class="chip-icon">${c.icon}</span>
            <b class="chip-label">${esc(t(`module.${m}.name`))}</b>
            <button type="button" class="cc-book" data-codex="${m}" title="${esc(t('studio.openCodex'))}">📖</button>
          </div>
          <small class="cc-var" data-var="${m}">—</small>
        </div>`;
      }
      const e = explainModule(spec, m);
      const variant = variantLabel(m, e.variant, spec);
      const health = moduleHealthOf(spec, m);
      const tutPulse = this.tutorialStep === 1 && health.state === 'err' && !active ? ' tut-pulse' : '';
      const cls = `chip-card mod-${health.state}${active ? ' active' : ''}${tutPulse}`;
      const driver = e.driver === 'grade' ? `${t('dim.grade.name')} ${spec.grade}` : `${t(`dim.${e.driver}.name`)} ${Math.round(e.driverScore)}`;

      let drawer = '';
      if (active) {
        const rows = health.issues.length
          ? `<ul class="cc-issues">${health.issues
              .map(
                (iss) => `<li class="cc-issue sev-${iss.severity}" data-mod-ln="${iss.line}">
                  <div class="cc-issue-top">
                    <span class="cc-issue-title"><b>${esc(t(iss.titleKey))}</b>${iss.count > 1 ? ` <i>×${iss.count}</i>` : ''}</span>
                    <button type="button" class="cc-ln-btn" data-mod-ln="${iss.line}">L${iss.line}</button>
                  </div>
                  <div class="cc-issue-tip">${fmtTip(t(iss.tipKey))}</div>
                </li>`,
              )
              .join('')}</ul>`
          : health.state === 'ok'
            ? `<div class="cc-clean">✓ ${esc(t('module.drawer.clean'))}</div>`
            : `<div>${esc(t('module.drawer.flightScore'))}</div>`;

        drawer = `<div class="cc-drawer">
          <div class="cc-drawer-head">
            <span>${esc(driver)}</span>
            <small>${esc(t(`module.${m}.why`))}</small>
          </div>
          ${rows}
        </div>`;
      }

      return `<div class="${cls}" data-m="${m}" tabindex="0" role="button" aria-expanded="${active}" title="${esc(t('ui.chip.title', { module: t(`module.${m}.name`), variant }))}">
        <div class="cc-top">
          <span class="chip-icon">${c.icon}</span>
          <b class="chip-label">${esc(t(`module.${m}.name`))}</b>
          <span class="cc-status ${health.state}">${esc(health.badge)}</span>
          <button type="button" class="cc-book" data-codex="${m}" title="${esc(t('studio.openCodex'))}">📖</button>
        </div>
        <small class="cc-var" data-var="${m}">${esc(variant)}</small>
        ${drawer}
      </div>`;
    }).join('');
  }

  relabel(): void {
    this.renderSamples();
    this.renderCompactQuestion();
    this.renderTutorialBar();
    this.renderEditorBar();
    this.renderChips();
    if (this.route === 'academy') this.renderAcademyBar();
    this.renderSkinStrip();
    if (this.spec) this.setSpec(this.spec, this.fileTitle);
    this.renderPartLinkBar();
  }

  setPresetActive(id: string | null): void {
    this.activePreset = id;
    this.sampleSelect.value = id ?? '__custom__';
  }

  setCode(code: string, language: Language): void {
    this.pythonConsole.clearOutput();
    window.clearTimeout(this.debounce);
    window.clearTimeout(this.cursorTimer);
    this.language = language;
    this.canonicalCode = code;
    this.textarea.value = this.isPseudoActive ? pythonToPseudo(code) : code;
    this.textarea.scrollTop = 0;
    this.lastCursor = -1;
    this.renderEditorBar();
    this.paint();
  }

  get code(): string {
    return this.canonicalCode;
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
    const lines = highlight(this.textarea.value, this.language, this.isPseudoActive);
    this.pre.innerHTML = lines.map((segs) => segs.map((s) => (s.kind === 'plain' ? esc(s.text) : `<span class="t-${s.kind}">${esc(s.text)}</span>`)).join('')).join('\n') + '\n';
    this.renderGutter(lines.length);
    this.syncScroll();
  }

  private renderGutter(lineCount?: number): void {
    const n = lineCount ?? Math.max(1, this.textarea.value.split('\n').length);
    const sevByLine = new Map<number, 'error' | 'warn' | 'info'>();
    const pinnedSet = new Set(this.pinnedLines);
    if (this.spec) {
      for (const f of this.spec.findings) {
        const cur = sevByLine.get(f.line);
        if (!cur || f.severity === 'error' || (f.severity === 'warn' && cur === 'info')) sevByLine.set(f.line, f.severity);
      }
    }
    let html = '';
    for (let i = 1; i <= n; i++) {
      const sev = sevByLine.get(i);
      const pin = pinnedSet.has(i) ? ' pinned' : '';
      const cls = sev ? `gn sev-${sev}${pin}` : `gn${pin}`;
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

  // ------------------------------------------------------------------ Persistent 3D Part <-> Code Line Highlights

  private renderMarks(): void {
    const pinnedSet = new Set(this.pinnedLines);
    let html = '';
    for (const l of this.pinnedLines) {
      html += `<div class="mark pinned" style="top:${PAD_TOP + (l - 1) * LINE_H}px"></div>`;
    }
    for (const l of this.hoverLines) {
      if (pinnedSet.has(l)) continue;
      html += `<div class="mark" style="top:${PAD_TOP + (l - 1) * LINE_H}px"></div>`;
    }
    this.marks.innerHTML = html;
  }

  /** Pins persistent line highlights in the code editor and expands that module's inline diagnostic drawer! */
  pinModuleHighlight(m: DnaModule | null, lines: number[], primary: number | null, scroll = true): void {
    this.selected = m;
    this.pinnedLines = m ? lines : [];
    this.renderChips();
    this.renderMarks();
    this.renderGutter();
    this.renderPartLinkBar();
    if (m && scroll) {
      const card = this.chips.querySelector<HTMLElement>(`[data-m="${m}"]`);
      card?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      if (primary !== null) this.scrollToLine(primary);
    }
  }

  /** Transient hover highlight (never erases pinned click highlights!). */
  highlightLines(lines: number[], primary: number | null = null): void {
    this.hoverLines = lines;
    this.renderMarks();
    if (!this.selected && primary !== null) this.scrollToLine(primary);
  }

  private renderPartLinkBar(): void {
    const m = this.selected;
    const spec = this.spec;
    if (!m || !spec) {
      this.partBar.hidden = true;
      return;
    }
    const e = explainModule(spec, m);
    const vName = variantLabel(m, e.variant, spec);
    const driver = e.driver === 'grade' ? `${t('dim.grade.name')} ${spec.grade}` : `${t(`dim.${e.driver}.name`)} ${Math.round(e.driverScore)}`;
    const lineBtns = this.pinnedLines
      .slice(0, 8)
      .map((ln) => `<button type="button" class="pl-ln" data-pact="jump" data-ln="${ln}">L${ln}</button>`)
      .join('');
    const more = this.pinnedLines.length > 8 ? `<small>+${this.pinnedLines.length - 8}</small>` : '';
    const whyText = t(`module.${m}.why`);

    this.partBar.innerHTML = `
      <div class="pl-left">
        <span class="pl-badge">🎯 ${esc(t(`module.${m}.name`))} · <b>${esc(vName)}</b></span>
        <span class="pl-driver">${esc(driver)}</span>
        ${lineBtns ? `<span class="pl-lines">${esc(t('studio.linkedLines'))}: ${lineBtns}${more}</span>` : `<span class="pl-why">${esc(whyText)}</span>`}
        <button type="button" class="pl-btn" data-pact="codex">📖 ${esc(t('studio.openCodex'))}</button>
        <button type="button" class="pl-btn close" data-pact="clear" title="${esc(t('ui.close'))}">✕</button>
      </div>`;
    this.partBar.hidden = false;
  }

  scrollToLine(line: number, smooth = false): void {
    const top = PAD_TOP + (line - 1) * LINE_H;
    const view = this.textarea.clientHeight || 260;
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

  jumpTo(line: number): void {
    this.setCompactPane('editor');
    const lines = this.textarea.value.split('\n');
    const clamped = Math.max(1, Math.min(line, lines.length));
    let pos = 0;
    for (let i = 0; i < clamped - 1; i++) pos += lines[i]!.length + 1;
    const lineText = lines[clamped - 1] ?? '';
    const lead = /^[\t ]*/.exec(lineText)?.[0].length ?? 0;
    this.textarea.focus({ preventScroll: true });
    this.textarea.setSelectionRange(pos + lead, pos + lineText.length);
    this.scrollToLine(clamped, false);
    this.highlightLines([clamped]);
    requestAnimationFrame(() => this.scrollToLine(clamped, false));
  }

  // ------------------------------------------------------------------ spec

  setSpec(spec: OrigamiChimeraSpec, title: string): void {
    const langChanged = this.language !== spec.language;
    this.spec = spec;
    this.fileTitle = title;
    this.language = spec.language;
    if (langChanged) this.renderEditorBar();
    this.title.textContent = title;
    this.subtitle.textContent = this.activeMission?.quizKind ? t('school.' + this.activeMission.quizKind) :
      t('ui.subtitle', { paradigm: t(`paradigm.${spec.paradigm.primary}`), language: t(`language.${spec.language}`), loc: spec.stats.loc.code });
    this.gradeNote.textContent = t(this.activeMission?.examples ? 'school.scoreNote' : 'ui.grade.auto', { score: spec.total.toFixed(1) });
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
    this.renderDimStrip(spec);
    this.renderGutter();
    this.renderChips();
    if (this.route === 'academy') this.renderAcademyBar();
    this.renderPartLinkBar();
    this.because.hidden = true;
  }

  private renderDimStrip(spec: OrigamiChimeraSpec): void {
    this.dimStrip.innerHTML = DIMS.map((d) => {
      const s = Math.round(spec.scores[d]);
      const cls = s >= 75 ? 'hi' : s >= 60 ? 'mid' : 'low';
      return `<span class="dim-pill ${cls}"><i>${esc(t(`dim.${d}.name`))}</i><b>${s}</b></span>`;
    }).join('');
  }

  select(m: DnaModule | null): void {
    this.selected = m;
    this.renderChips();
  }

  hoverChip(m: DnaModule | null): void {
    for (const card of this.chips.querySelectorAll<HTMLElement>('[data-m]')) {
      card.classList.toggle('hover', card.dataset.m === m);
    }
  }
}

export function variantLabel(m: DnaModule, raw: string, spec: OrigamiChimeraSpec): string {
  if (m === 'hardware') {
    const clips = spec.base.hardware.items.filter((i) => i.kind === 'paperclip').reduce((s, i) => s + i.count, 0);
    const base = t('ui.tip.items', { count: spec.base.hardware.items.length });
    return clips > 0 ? `${base} · 📎${clips}` : base;
  }
  if (m === 'aeroFx') {
    const trail = spec.base.aeroFx.trailStyle;
    return `${t(`module.aeroFx.${trail}.name`)} · ${spec.base.aeroFx.scale}`;
  }
  return t(`module.${m}.${raw}.name`);
}
