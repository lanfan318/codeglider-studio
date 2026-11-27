// Browser entry: workbench + wind-tunnel flight + bilingual studio. Spec engine (pure) -> assembler (three.js) ->
// floating UI; flight sim (pure) -> flight course + 4-beat camera + Web Audio synth in the same viewport.
// URL: ?mode=classroom|judge  ?lang=en|zh  ?theme=atelier|monument  ?preset=royal-oop|vortex-async|fractal-recursion|
//      spaghetti-script|ladder-1..5  ?explode=1  ?freeze=1  ?quality=low  ?kiosk=1  ?launch=1  ?freezeAt=0.55  ?ghost=ladder-1
// Defaults: judge (web) = EN + Atelier + Royal OOP; classroom (?mode=classroom or the CLASSROOM_DEFAULT=1 build) =
// 中文 + Monument + Ladder 1. Explicit URL parameters win.
import './styles.css';
import { Vector2, Vector3 } from 'three';
import { resolveDefaults, resolvePresetId, resolveRoute, type AppRoute } from './app/defaults';
import { FlightSynth } from './audio/flightSynth';
import { buildFoldSvg } from './export/foldSvg';
import { getLang, onLangChange, setLang, t, translate, type Lang } from './i18n/index';
import type { ImportedFile } from './import/github';
import { getMission, MISSIONS, type MissionDef } from './missions/index';
import { getPreset, PRESETS } from './presets/index';
import {
  ALL_COLLECTIBLES,
  emptyProgress,
  parseProgress,
  rankOf,
  recordEvent,
  type ProgressDelta,
  type ProgressState,
} from './progression/index';
import { Assembler, type DnaModule } from './scene/assembler';
import { FlightCourse, poseObject, type GhostInfo } from './scene/flightCourse';
import { validateGeometry, buildGlider } from './scene/geometry/index';
import { setRuleNotes } from './scene/materials/redPen';
import { Stage, type Quality } from './scene/stage';
import type { ThemeId } from './scene/themes';
import { COURSE_FLOOR_Y, METERS_PER_L, RAIL_END_Z, sampleAt, simulateFlight, type FlightTrack } from './sim/index';
import { buildSpec, buildSpecWithFacts, diagnoseFlight, explainModule, RULES, type Language, type OrigamiChimeraSpec } from './spec/index';
import type { CodexExample } from './spec/codex';
import { moduleLines, modulesAtLine } from './spec/ownership';
import type { CodeFacts } from './analysis/types';
import { Hud, type LabelText } from './ui/hud';
import { Inspector, variantLabel } from './ui/inspector';
import { ExportModal, GuideDrawer, HangarModal, ImportModal } from './ui/modals';
import { ModulePopover } from './ui/modulePopover';

const FREEZE_T = 2.4;
const CARD_INSET = 408;
const CARD_WIDE_INSET = 640;
const CHARGE_SEC = 0.45;
const LAND_HOLD = 0.5;

const params = new URLSearchParams(location.search);
const defaults = resolveDefaults(params, __CLASSROOM_DEFAULT__);
const routeInit = resolveRoute(params, defaults.mode);
const freezeAtRaw = params.get('freezeAt') ?? params.get('freezeat');
const freezeAt = freezeAtRaw !== null && Number.isFinite(Number(freezeAtRaw)) ? Math.min(1, Math.max(0, Number(freezeAtRaw))) : null;
const freeze = params.get('freeze') === '1' || params.has('freeze') || freezeAt !== null;
const autoLaunch = params.get('launch') === '1' || freezeAt !== null;
const quality: Quality = params.get('quality') === 'low' || params.get('quality') === 'potato' ? 'low' : 'high';
const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
if (params.get('kiosk') === '1') document.body.classList.add('kiosk');
document.body.dataset.mode = defaults.mode;

const PROGRESS_KEY = 'cg.progress.v1';
const DRAFTS_KEY = 'cg.missionDrafts.v1';

function loadProgress(): ProgressState {
  try {
    return parseProgress(localStorage.getItem(PROGRESS_KEY));
  } catch {
    return emptyProgress();
  }
}

function saveProgress(): void {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota / sandbox restrictions.
  }
}

function loadDrafts(): Record<string, string> {
  try {
    const raw = localStorage.getItem(DRAFTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, string> = {};
    if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) if (typeof v === 'string') out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function saveDrafts(): void {
  try {
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(missionDrafts));
  } catch {
    // Ignore storage quota / sandbox restrictions.
  }
}

let progress: ProgressState = loadProgress();
let missionDrafts: Record<string, string> = loadDrafts();
let activeMission: MissionDef | null = null;
let booted = false;

/** Red-pen phrases on the ink atlas follow the UI language. */
function syncRedPen(lang: Lang): void {
  const notes: Record<string, string> = {};
  for (const id of Object.keys(RULES)) notes[id] = translate(lang, `finding.${id}.redpen`);
  setRuleNotes(notes);
}
setLang(defaults.lang);
syncRedPen(defaults.lang);

const state = {
  route: routeInit.route as AppRoute,
  presetId: defaults.preset as string | null,
  /** File name of imported code (overrides the preset-based title). */
  fileName: null as string | null,
  language: 'python' as Language,
  theme: defaults.theme as ThemeId,
  explode: params.get('explode') === '1',
  codeHidden: false,
  spec: null as OrigamiChimeraSpec | null,
  facts: null as CodeFacts | null,
  code: '',
  title: '',
};

type FlightMode = 'workbench' | 'charging' | 'flying' | 'landed';
type SavedFlight = GhostInfo & { sourceHash: string };
const flight = {
  mode: 'workbench' as FlightMode,
  track: null as FlightTrack | null,
  grade: 'S',
  ghost: null as GhostInfo | null,
  autoGhost: true,
  last: null as SavedFlight | null,
  pending: null as SavedFlight | null,
  chargeStart: 0,
  start: 0,
  t: -1,
};

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const themeBtn = $('theme-toggle');
const explodeBtn = $('explode-toggle');
const explodePill = $('explode-pill');
const codeBtn = $('code-toggle');
const langBtn = $('lang-toggle');
const routeToggle = $('route-toggle');
const hangarBtn = $('hangar-btn');
const unlockBanner = $('unlock-banner');
const toast = $('toast');

let stage: Stage | null = null;
let assembler: Assembler | null = null;
let course: FlightCourse | null = null;
try {
  stage = new Stage($('stage'), { quality, freeze });
  assembler = new Assembler(stage, { freeze, reducedMotion, anisotropy: stage.renderer.capabilities.getMaxAnisotropy() });
  course = new FlightCourse(stage.arcs);
  stage.scene.add(course.group);
} catch (err) {
  console.error(err);
  $('fallback').hidden = false;
}

const synth = new FlightSynth();
const hud = new Hud($('telemetry'), $('labels'), $('hover-tag'));
const inspector = new Inspector($('inspector'), {
  onPreset: (id) => loadPreset(id),
  onCode: (code) => {
    if (code === state.code) return; // directive edits are already applied
    if (state.route === 'academy' && activeMission) {
      missionDrafts[activeMission.id] = code;
      saveDrafts();
    } else {
      // Typing (or Ctrl+Z) back to an untouched preset keeps its pill and title.
      const same = PRESETS.find((p) => p.code === code);
      state.presetId = same && !state.fileName ? same.id : null;
      inspector.setPresetActive(state.presetId);
    }
    rebuild(code);
  },
  onChip: (m, rect) => {
    if (flight.mode !== 'workbench' || !state.spec) return;
    if (popover.open === m) {
      popover.close();
      select(null);
      return;
    }
    select(m);
    hud.showTag(null, 0, 0);
    popover.show(m, state.spec, rect, moduleLines(state.spec, m, state.facts).lines);
  },
  onChipHover: (m) => {
    if (flight.mode !== 'workbench') return;
    hoverModule(m, 'chip');
  },
  onCursorLine: (line) => {
    const spec = state.spec;
    if (!spec || flight.mode !== 'workbench') return;
    for (const m of modulesAtLine(spec, line)) assembler?.pulse(m);
  },
  onWideToggle: () => {
    syncStageInset();
  },
  onQuickLaunch: () => {
    if (flight.mode === 'workbench') launch();
  },
  onOpenImport: () => {
    importModal.open();
  },
  onSelectMission: (step) => {
    loadMission(step);
  },
  onResetMission: () => {
    if (!activeMission) return;
    loadMission(activeMission.step, true);
    showToast(t('mission.ui.resetDone'), 1800);
  },
  onToggleUnlockAll: () => {
    progress.teacherUnlockAll = !progress.teacherUnlockAll;
    saveProgress();
    if (state.spec && state.facts) {
      const mEval = state.route === 'academy' && activeMission ? activeMission.evaluate(state.code, state.facts, state.spec, null) : null;
      inspector.setRouteState(state.route, activeMission, mEval, progress);
    }
    showToast(t(progress.teacherUnlockAll ? 'mission.ui.unlockedToast' : 'mission.ui.lockedToast'), 2000);
  },
});
const popover = new ModulePopover({
  onLoadExample: (example, variantName) => {
    popover.close();
    select(null);
    loadCodexExample(example, variantName);
  },
  onJump: (line) => {
    popover.close();
    select(null);
    inspector.jumpTo(line);
  },
  onClose: () => {
    select(null);
  },
});
const importModal = new ImportModal((file) => importFile(file));
const exportModal = new ExportModal({
  svg: () => (state.spec ? buildFoldSvg({ spec: state.spec, code: inspector.code, lang: getLang(), title: state.title }) : ''),
  fileName: () => `codeglider-${state.title.replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '_') || 'glider'}-${state.spec?.grade ?? 'X'}.svg`,
});
const guide = new GuideDrawer(defaults.mode === 'classroom' ? 'classroom' : 'judge');
const hangarModal = new HangarModal(
  () => progress,
  () => resetProgress(),
  (step) => loadMission(step),
);
const overlays = [importModal, exportModal, guide, hangarModal];

const escHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function syncHangarPill(): void {
  const rank = rankOf(progress);
  const iconEl = hangarBtn.querySelector('[data-k="rank-icon"]');
  const countEl = hangarBtn.querySelector('[data-k="parts-count"]');
  if (iconEl) iconEl.textContent = rank.icon;
  if (countEl) countEl.textContent = `${progress.parts.length}/${ALL_COLLECTIBLES.length}`;
  hangarBtn.title = `${t(rank.titleKey)} · ${t('hangar.btn.title')}`;
}

let bannerTimer = 0;
function showUnlockBanner(delta: ProgressDelta): void {
  const chips: string[] = [];
  if (delta.rankUp) {
    chips.push(`<span class="ub-chip rank">${delta.rankUp.icon} ${escHtml(t('hangar.banner.rank', { rank: t(delta.rankUp.titleKey) }))}</span>`);
  }
  if (delta.newStars > 0) {
    chips.push(`<span class="ub-chip star">★ ${escHtml(t('hangar.banner.stars', { count: delta.newStars }))}</span>`);
  }
  for (const a of delta.newAchievements.slice(0, 2)) {
    chips.push(`<span class="ub-chip ach">${a.icon} ${escHtml(t('hangar.banner.ach', { name: t(a.titleKey) }))}</span>`);
  }
  for (const p of delta.newParts.slice(0, 2)) {
    chips.push(`<span class="ub-chip part">🧩 ${escHtml(t('hangar.banner.part', { name: t(p.nameKey) }))}</span>`);
  }
  if (delta.newParts.length > 2) {
    chips.push(`<span class="ub-chip more">+${delta.newParts.length - 2}</span>`);
  }
  if (!chips.length) return;
  unlockBanner.innerHTML = chips.join('');
  unlockBanner.hidden = false;
  window.clearTimeout(bannerTimer);
  bannerTimer = window.setTimeout(() => {
    unlockBanner.hidden = true;
  }, 6500);
  if (delta.rankUp || delta.newAchievements.length > 0 || delta.newStars > 0) synth.chime();
}

function applyProgressDelta(delta: ProgressDelta, celebrate = booted): void {
  if (!delta.newParts.length && !delta.newAchievements.length && delta.newStars === 0 && !delta.rankUp) return;
  saveProgress();
  syncHangarPill();
  if (hangarModal.isOpen) hangarModal.relabel();
  if (celebrate) showUnlockBanner(delta);
}

function resetProgress(): void {
  progress = emptyProgress();
  missionDrafts = {};
  saveProgress();
  saveDrafts();
  if (state.spec) recordEvent(progress, { spec: state.spec });
  saveProgress();
  syncHangarPill();
  if (state.spec && state.facts) {
    const mEval = state.route === 'academy' && activeMission ? activeMission.evaluate(state.code, state.facts, state.spec, null) : null;
    inspector.setRouteState(state.route, activeMission, mEval, progress);
  }
}

function isMissionUnlocked(step: number): boolean {
  if (step <= 1 || progress.teacherUnlockAll) return true;
  const prev = MISSIONS[step - 2];
  return prev ? (progress.missionStars[prev.id] ?? 0) >= 1 : true;
}

function defaultAcademyStep(): number {
  for (const m of MISSIONS) {
    if (!isMissionUnlocked(m.step)) break;
    if ((progress.missionStars[m.id] ?? 0) === 0) return m.step;
  }
  let highest = 1;
  for (const m of MISSIONS) if (isMissionUnlocked(m.step)) highest = m.step;
  return highest;
}

function syncRouteTabs(): void {
  document.body.dataset.route = state.route;
  for (const b of routeToggle.querySelectorAll<HTMLButtonElement>('[data-route]')) {
    const on = b.dataset.route === state.route;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  }
}

function titleFor(): string {
  if (state.fileName) return state.fileName;
  const ext = state.language === 'python' ? 'py' : state.language === 'typescript' ? 'ts' : 'js';
  return `${state.presetId ?? 'scratch'}.${ext}`;
}

const MUTE_DIRECTIVE = /^\s*(#|\/\/)\s*@glider\b[^\n]*\bmute\b/im;
let labelCache = new Map<DnaModule, ReturnType<LabelText>>();

function rebuild(code: string): void {
  const prevHash = state.spec?.sourceHash;
  const { spec: rawSpec, facts } = buildSpecWithFacts(code, { language: state.language });
  // 100% code-driven studio: visual modules always reflect true code DNA (`base`), never manual overrides.
  const spec: OrigamiChimeraSpec = { ...rawSpec, appearance: rawSpec.base };
  state.spec = spec;
  state.facts = facts;
  state.code = code;
  state.title = titleFor();
  labelCache = new Map();
  const missionEval = state.route === 'academy' && activeMission ? activeMission.evaluate(code, facts, spec, null) : null;
  inspector.setRouteState(state.route, activeMission, missionEval, progress);
  inspector.setSpec(spec, state.title);
  assembler?.update(spec, code, state.title);
  hud.setTelemetry(spec, assembler?.paperclips ?? spec.base.hardware.items.filter((i) => i.kind === 'paperclip').reduce((a, i) => a + i.count, 0));
  synth.setDirectiveMute(MUTE_DIRECTIVE.test(code));
  syncAudioHud();
  if (prevHash && prevHash !== spec.sourceHash) synth.rustle();
  if (flight.mode === 'workbench') hud.setDistance(0);
  popover.refresh(spec, popover.open ? moduleLines(spec, popover.open, facts).lines : undefined);
  applyProgressDelta(recordEvent(progress, { spec }));
  syncHangarPill();
}

/** Applies a pending (debounced) edit right away, e.g. before Ctrl+Enter launches. */
function syncCode(): void {
  if (inspector.code !== state.code) {
    if (state.route === 'academy' && activeMission) {
      missionDrafts[activeMission.id] = inspector.code;
      saveDrafts();
    } else {
      state.presetId = null;
      inspector.setPresetActive(null);
    }
    rebuild(inspector.code);
  }
}

function loadPreset(id: string): void {
  const p = getPreset(id) ?? PRESETS[0]!;
  if (flight.mode !== 'workbench') returnToWorkbench();
  popover.close();
  state.route = 'lab';
  activeMission = null;
  syncRouteTabs();
  state.presetId = p.id;
  state.fileName = null;
  state.language = p.language;
  inspector.setPresetActive(p.id);
  inspector.setCode(p.code, p.language);
  rebuild(p.code);
  state.code = inspector.code;
}

function loadMission(step: number, resetToStarter = false): void {
  const target = isMissionUnlocked(step) ? step : defaultAcademyStep();
  const m = getMission(target) ?? MISSIONS[0]!;
  if (flight.mode !== 'workbench') returnToWorkbench(true);
  popover.close();
  state.route = 'academy';
  activeMission = m;
  syncRouteTabs();
  if (resetToStarter) {
    delete missionDrafts[m.id];
    saveDrafts();
  }
  const code = resetToStarter ? m.starterCode : (missionDrafts[m.id] ?? m.starterCode);
  state.presetId = null;
  state.fileName = m.fileName;
  state.language = m.language;
  inspector.setPresetActive(null);
  inspector.setCode(code, m.language);
  rebuild(code);
  state.code = inspector.code;
  // Auto-ghost: race against the stage's broken starter plane so every refactor shows real +m improvement!
  const starterSpec = buildSpec(m.starterCode, { language: m.language });
  setGhost({ track: simulateFlight(starterSpec), appearance: starterSpec.base, grade: starterSpec.grade });
  flight.autoGhost = true;
}

function setRoute(route: AppRoute): void {
  if (route === state.route && (route === 'lab' || activeMission !== null)) return;
  if (route === 'academy') {
    loadMission(activeMission?.step ?? defaultAcademyStep());
  } else {
    setGhost(null);
    flight.autoGhost = true;
    loadPreset(state.presetId ?? defaults.preset);
  }
}

function importFile(file: ImportedFile): void {
  if (flight.mode !== 'workbench') returnToWorkbench();
  popover.close();
  state.route = 'lab';
  activeMission = null;
  syncRouteTabs();
  state.presetId = null;
  state.fileName = file.name;
  state.language = file.language;
  inspector.setPresetActive(null);
  inspector.setCode(file.code, file.language);
  rebuild(file.code);
  showToast(t('ui.toast.imported', { name: file.name }));
}

function loadCodexExample(example: CodexExample, variantName: string): void {
  if (example.kind === 'preset') {
    loadPreset(example.presetId);
  } else {
    if (flight.mode !== 'workbench') returnToWorkbench();
    popover.close();
    state.route = 'lab';
    activeMission = null;
    syncRouteTabs();
    state.presetId = null;
    state.fileName = example.fileName;
    state.language = example.language;
    inspector.setPresetActive(null);
    inspector.setCode(example.code, example.language);
    rebuild(example.code);
    state.code = inspector.code;
  }
  showToast(t('ui.toast.codexLoaded', { variant: variantName }), 2200);
}

// ------------------------------------------------------------------ hover <-> code

let hovered: DnaModule | null = null;
let hoverSource: '3d' | 'chip' | null = null;

function select(m: DnaModule | null): void {
  inspector.select(m);
  assembler?.setSelected(m);
}

function tipFor(m: DnaModule): { title: string; because: string; hint: string } {
  const spec = state.spec!;
  const e = explainModule(spec, m);
  const own = moduleLines(spec, m, state.facts);
  const driver = e.driver === 'grade' ? `${t('dim.grade.name')} ${spec.grade}` : `${t(`dim.${e.driver}.name`)} ${Math.round(e.driverScore)}`;
  const lines = own.lines.length ? ` · ${t('ui.tip.lines', { lines: own.lines.slice(0, 4).join(', ') + (own.lines.length > 4 ? '…' : '') })}` : '';
  const f = e.relatedFindings[0];
  const finding = f ? ` · ${t(`finding.${f.ruleId}.title`)}` : '';
  return {
    title: `${t(`module.${m}.name`)} · ${variantLabel(m, e.variant, spec)}`,
    because: `${t('ui.because')} ${driver}${lines}${finding}`,
    hint: t('ui.tip.click'),
  };
}

/** One entry point for 3D hover and DNA-chip hover/focus: 3D rim light, chip state, code lines, tooltip. */
function hoverModule(m: DnaModule | null, source: '3d' | 'chip', x = 0, y = 0): void {
  const changed = m !== hovered || source !== hoverSource;
  hovered = m;
  hoverSource = m ? source : null;
  if (changed) {
    assembler?.setHover(m);
    inspector.hoverChip(m);
    if (m && state.spec) {
      const own = moduleLines(state.spec, m, state.facts);
      inspector.highlightLines(own.lines, own.primary);
    } else inspector.highlightLines([]);
  }
  if (!m || !state.spec || popover.open) {
    hud.showTag(null, 0, 0);
    return;
  }
  const tip = tipFor(m);
  if (source === 'chip') {
    const chip = document.querySelector<HTMLElement>(`#chips button[data-m="${m}"]`);
    const r = chip?.getBoundingClientRect();
    if (r) hud.showTag(tip.title, r.left - 8, r.top - 86, tip.because, tip.hint);
  } else hud.showTag(tip.title, x, y, tip.because, tip.hint);
}

// ------------------------------------------------------------------ theme / language / view

function setTheme(th: ThemeId): void {
  state.theme = th;
  document.body.dataset.theme = th;
  themeBtn.textContent = t(`ui.theme.${th}`);
  stage?.setTheme(th);
  course?.setTheme(th);
  assembler?.setTheme(th, inspector.code, state.title);
}

function syncLangPill(): void {
  for (const b of langBtn.querySelectorAll<HTMLElement>('[data-l]')) b.classList.toggle('on', b.dataset.l === getLang());
}

function syncCourseLabels(): void {
  const dims: Record<string, string> = {};
  for (const d of ['structure', 'modularity', 'naming', 'readability', 'hygiene']) dims[d] = t(`dim.${d}.name`);
  course?.setLabels(dims, t('gate.before'));
}

onLangChange((lang) => {
  syncLangPill();
  syncHangarPill();
  themeBtn.textContent = t(`ui.theme.${state.theme}`);
  codeBtn.textContent = state.codeHidden ? t('ui.code.show') : t('ui.code.hide');
  labelCache = new Map();
  inspector.relabel();
  hud.relabel();
  syncCourseLabels();
  syncRedPen(lang);
  assembler?.refreshInk(inspector.code, state.title);
  popover.refresh(state.spec);
  for (const o of overlays) o.relabel();
  if (hovered && hoverSource) hoverModule(hovered, hoverSource, pointer.x, pointer.y);
});

function toggleLang(): void {
  setLang(getLang() === 'en' ? 'zh' : 'en');
  showToast(t('ui.toast.lang'), 1200);
}

function setExplode(on: boolean): void {
  if (on && flight.mode !== 'workbench') return;
  state.explode = on;
  explodeBtn.classList.toggle('on', on);
  explodePill.classList.toggle('on', on);
  assembler?.setExplode(on);
  stage?.setExploded(on);
}

function currentCardInset(): number {
  if (state.codeHidden || flight.mode !== 'workbench') return 0;
  return inspector.isWide ? Math.min(CARD_WIDE_INSET, Math.round(window.innerWidth * 0.52)) : CARD_INSET;
}

function syncStageInset(): void {
  stage?.setLeftInset(currentCardInset());
}

function setCodeHidden(hidden: boolean): void {
  state.codeHidden = hidden;
  document.body.classList.toggle('code-hidden', hidden);
  codeBtn.textContent = hidden ? t('ui.code.show') : t('ui.code.hide');
  codeBtn.classList.toggle('on', hidden);
  syncStageInset();
}

let toastTimer = 0;
function showToast(text: string, ms = 1800): void {
  toast.textContent = text;
  toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toast.hidden = true), ms);
}

function syncAudioHud(): void {
  hud.setAudio(synth.muted, synth.timbre);
}

// ------------------------------------------------------------------ flight

function setGhost(g: GhostInfo | null): void {
  flight.ghost = g;
  hud.setGhost(g ? { grade: g.grade, distanceM: g.track.distanceM } : null);
  course?.setGhost(g);
}

/** `⚡ Ghost Diff`: freezes the current code's flight as the "before" ghost. */
function captureGhost(): void {
  syncCode();
  const spec = state.spec;
  if (!spec) return;
  setGhost({ track: simulateFlight(spec), appearance: spec.appearance, grade: spec.grade });
  flight.autoGhost = true;
  showToast(t('ui.toast.ghostSaved', { grade: spec.grade, dist: flight.ghost!.track.distanceM.toFixed(0) }), 2600);
}

function launch(): void {
  if (!stage || !assembler || !course) return;
  syncCode();
  const spec = state.spec;
  if (!spec) return;
  synth.unlock();
  const track = simulateFlight(spec);
  // Auto-ghost: the last completed flight of different code races the new one.
  if (!flight.ghost && flight.autoGhost && flight.last && flight.last.sourceHash !== spec.sourceHash) setGhost(flight.last);
  if (state.explode) setExplode(false);
  popover.close();
  select(null);
  hoverModule(null, '3d');
  flight.track = track;
  flight.grade = spec.grade;
  flight.pending = { track, appearance: spec.appearance, grade: spec.grade, sourceHash: spec.sourceHash };
  course.setTrack(track);
  course.setGhost(flight.ghost);
  assembler.flying = true;
  stage.anchor.position.set(0, 0, 0);
  stage.anchor.rotation.set(0, 0, 0);
  flight.mode = 'charging';
  flight.chargeStart = performance.now();
  flight.t = -1;
  stage.setLeftInset(0);
  stage.setBeat('charging', { snap: freezeAt !== null });
  hud.setFlightMode('charging');
  hud.setDistance(0);
  synth.stopFlight();
  synth.crackle(CHARGE_SEC);
}

function startFlying(now: number): void {
  if (!stage || !flight.track || !state.spec) return;
  flight.mode = 'flying';
  flight.start = now;
  stage.setBeat('flying', { snap: freezeAt !== null });
  hud.setFlightMode('flying');
  synth.startFlight(flight.track, state.spec.grade, state.spec.base.aeroFx.rootMidi, flight.ghost?.track ?? null);
}

function land(): void {
  const tr = flight.track;
  if (!stage || !tr) return;
  flight.mode = 'landed';
  stage.setBeat('landed', { crashed: tr.crashed });
  hud.setFlightMode('landed');
  hud.setDistance(tr.distanceM);
  const ghostDelta = flight.ghost ? tr.distanceM - flight.ghost.track.distanceM : null;
  const missionEval =
    state.route === 'academy' && activeMission && state.spec && state.facts
      ? activeMission.evaluate(state.code, state.facts, state.spec, tr)
      : null;
  if (state.spec) {
    const delta = recordEvent(progress, {
      spec: state.spec,
      landedFlight: { crashed: tr.crashed, distanceM: tr.distanceM, ghostDelta },
      missionResult:
        missionEval && activeMission
          ? { missionId: activeMission.id, stars: missionEval.stars, totalMissions: MISSIONS.length }
          : undefined,
    });
    applyProgressDelta(delta, true);
    if (state.facts) inspector.setRouteState(state.route, activeMission, missionEval, progress);
  }
  hud.showResult({
    grade: flight.grade,
    distanceM: tr.distanceM,
    gatesPassed: tr.gatesPassed,
    crashed: tr.crashed,
    ghostDelta,
    diagnosis: state.spec ? diagnoseFlight(state.spec, tr) : undefined,
    mission:
      missionEval && activeMission
        ? {
            step: activeMission.step,
            titleKey: activeMission.titleKey,
            eval: missionEval,
            hasNext: activeMission.step < MISSIONS.length,
          }
        : undefined,
  });
  flight.last = flight.pending;
}

function returnToWorkbench(snapCamera = false): void {
  if (!stage || !assembler || !course || flight.mode === 'workbench') return;
  flight.mode = 'workbench';
  flight.t = -1;
  assembler.flying = false;
  stage.anchor.position.set(0, 0, 0);
  stage.anchor.rotation.set(0, 0, 0);
  course.setTrack(null);
  stage.setBeat('returning', { snap: snapCamera });
  syncStageInset();
  hud.setFlightMode('workbench');
  hud.setDistance(0);
  synth.stopFlight();
}

// ------------------------------------------------------------------ controls

themeBtn.addEventListener('click', () => setTheme(state.theme === 'atelier' ? 'monument' : 'atelier'));
langBtn.addEventListener('click', () => toggleLang());
explodeBtn.addEventListener('click', () => setExplode(!state.explode));
explodePill.addEventListener('click', () => setExplode(!state.explode));
codeBtn.addEventListener('click', () => setCodeHidden(!state.codeHidden));
routeToggle.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-route]');
  if (b && (b.dataset.route === 'lab' || b.dataset.route === 'academy')) setRoute(b.dataset.route);
});
hangarBtn.addEventListener('click', () => hangarModal.toggle());
unlockBanner.addEventListener('click', () => {
  unlockBanner.hidden = true;
  hangarModal.open();
});
$('github-btn').addEventListener('click', () => importModal.toggle());
$('export-btn').addEventListener('click', () => {
  syncCode();
  exportModal.toggle();
});
$('guide-btn').addEventListener('click', () => guide.toggle());
$('launch-btn').addEventListener('click', () => (flight.mode === 'workbench' ? launch() : returnToWorkbench()));
$('ghost-btn').addEventListener('click', () => captureGhost());
$('ghost-clear').addEventListener('click', (e) => {
  e.stopPropagation();
  setGhost(null);
  flight.autoGhost = false;
});
$('audio-btn').addEventListener('click', () => {
  synth.unlock();
  synth.toggleMute();
  syncAudioHud();
});
$('eq-btn').addEventListener('click', () => {
  synth.unlock();
  synth.cycleTimbre();
  syncAudioHud();
});
$('result-next').addEventListener('click', () => {
  if (activeMission && activeMission.step < MISSIONS.length) loadMission(activeMission.step + 1);
});
$('result-back').addEventListener('click', () => returnToWorkbench());
$('result-replay').addEventListener('click', () => launch());
$('result').addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-fix-line]');
  if (!btn) return;
  const line = Number(btn.dataset.fixLine);
  returnToWorkbench(true);
  if (state.codeHidden) setCodeHidden(false);
  inspector.openFixWorkspace(line);
});
$('code-tab').addEventListener('click', () => returnToWorkbench());

// Audio may only start inside a user gesture.
for (const ev of ['pointerdown', 'keydown'] as const) window.addEventListener(ev, () => synth.unlock(), { capture: true });

window.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    if (overlays.some((o) => o.isOpen)) return;
    e.preventDefault();
    launch();
    return;
  }
  const target = e.target as HTMLElement | null;
  const typing = target?.closest('textarea, input, select');
  if (e.key === 'Escape') {
    const open = overlays.find((o) => o.isOpen);
    if (open) {
      open.close();
      return;
    }
    if (popover.open) {
      popover.close(true);
      return;
    }
    if (typing) return;
    if (flight.mode !== 'workbench') returnToWorkbench();
    else select(null);
    return;
  }
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === '?' || k === 't') {
    e.preventDefault();
    guide.toggle();
    return;
  }
  if (overlays.some((o) => o.isOpen)) return;
  if (e.key === ' ' || e.code === 'Space') {
    if (target?.closest('button')) return; // let a focused button handle its own activation
    e.preventDefault();
    if (flight.mode === 'workbench') launch();
    else returnToWorkbench();
  } else if (k === 'm') {
    synth.toggleMute();
    syncAudioHud();
  } else if (k === 'e') setExplode(!state.explode);
  else if (k === 'b') setTheme(state.theme === 'atelier' ? 'monument' : 'atelier');
  else if (k === 'l') toggleLang();
  else if (k === 'h') hangarModal.toggle();
  else if (k === 'g' && flight.mode === 'workbench') captureGhost();
  else if (state.route === 'academy' && /^[1-6]$/.test(k)) {
    const step = Number(k);
    if (isMissionUnlocked(step)) loadMission(step);
  } else if (/^[1-5]$/.test(k)) loadPreset(`ladder-grade-stats-${k}`);
});
window.addEventListener('resize', () => {
  syncStageInset();
  stage?.resize();
});
window.addEventListener('hardware:detached', (e) => {
  const d = (e as CustomEvent<{ kind: string }>).detail;
  showToast(t('ui.toast.unclipped', { name: t(`hardware.${d.kind}.label`) }));
  if (d.kind === 'paperclip') synth.clink();
  if (state.spec) applyProgressDelta(recordEvent(progress, { spec: state.spec, detachedHardware: true }), true);
});
window.addEventListener('hardware:attached', (e) => {
  const d = (e as CustomEvent<{ kind: string }>).detail;
  if (d.kind === 'hex_shield') synth.chime();
});

// Pointer hover -> raycast -> nudge + rim + chip + code lines + tooltip (workbench only). Click -> variant popover.
const pointer = { x: 0, y: 0, dirty: false, inside: false, downX: 0, downY: 0, downT: 0 };
if (stage) {
  const el = stage.renderer.domElement;
  el.addEventListener('pointermove', (e) => {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.dirty = true;
    pointer.inside = true;
  });
  el.addEventListener('pointerleave', () => {
    pointer.inside = false;
    pointer.dirty = true;
  });
  el.addEventListener('pointerdown', (e) => {
    pointer.downX = e.clientX;
    pointer.downY = e.clientY;
    pointer.downT = performance.now();
  });
  el.addEventListener('click', (e) => {
    if (flight.mode !== 'workbench' || !state.spec) return;
    // Ignore orbit drags: a click moves < 6 px and lasts < 400 ms.
    if (Math.hypot(e.clientX - pointer.downX, e.clientY - pointer.downY) > 6 || performance.now() - pointer.downT > 400) return;
    if (!hovered || hoverSource !== '3d') {
      popover.close();
      select(null);
      return;
    }
    select(hovered);
    hud.showTag(null, 0, 0);
    popover.show(hovered, state.spec, { x: e.clientX, y: e.clientY }, moduleLines(state.spec, hovered, state.facts).lines);
  });
}

const labelText: LabelText = (m) => {
  const hit = labelCache.get(m);
  if (hit) return hit;
  const spec = state.spec!;
  const e = explainModule(spec, m);
  const driver = e.driver === 'grade' ? `${t('dim.grade.name')} ${spec.grade}` : `${t(`dim.${e.driver}.name`)} ${Math.round(e.driverScore)}`;
  const line = e.relatedFindings[0]?.line;
  const out = {
    title: t(`module.${m}.name`),
    variant: variantLabel(m, e.variant, spec),
    reason: `${driver}${getLang() === 'en' && m !== 'hardware' ? ` · ${e.rule}` : ''}${line ? ` · L${line}` : ''}`,
  };
  labelCache.set(m, out);
  return out;
};

setTheme(state.theme);
setCodeHidden(false);
syncLangPill();
syncCourseLabels();
if (routeInit.route === 'academy') {
  if (params.has('mission') || params.has('stage')) progress.teacherUnlockAll = true;
  loadMission(routeInit.missionStep);
} else {
  loadPreset(state.presetId ?? 'royal-oop');
}
booted = true;
syncHangarPill();
setExplode(state.explode);
syncAudioHud();
hud.setFlightMode('workbench');

// ?ghost=<preset>: race a preset's flight as the "before" ghost (screenshots / demo).
const ghostParam = params.get('ghost');
if (ghostParam) {
  const gp = getPreset(resolvePresetId(ghostParam) ?? '');
  if (gp) {
    const gs = buildSpec(gp.code, { language: gp.language });
    setGhost({ track: simulateFlight(gs), appearance: gs.appearance, grade: gs.grade });
  }
}
if (autoLaunch) launch();

// Debug / test handle (deterministic screenshot tooling reads it).
(window as unknown as Record<string, unknown>).__cg = {
  get stats() {
    return { ...(assembler?.stats ?? {}), render: stage?.info, arcs: stage?.arcs.active };
  },
  validate: () => (state.spec ? validateGeometry(buildGlider(state.spec.appearance)) : null),
  spec: () => state.spec,
  flight: () => ({ mode: flight.mode, t: flight.t, track: flight.track, ghost: flight.ghost?.track ?? null }),
  defaults: () => defaults,
  route: () => state.route,
  mission: () => activeMission,
  progress: () => progress,
  setRoute,
  loadMission,
  openHangar: () => hangarModal.open(),
  setCode: (code: string) => {
    inspector.setCode(code, state.language);
    rebuild(code);
  },
  lang: () => getLang(),
  setLang: (l: Lang) => setLang(l),
  exportSvg: () => (state.spec ? buildFoldSvg({ spec: state.spec, code: inspector.code, lang: getLang(), title: state.title }) : ''),
  launch,
  back: returnToWorkbench,
};

const planePos = new Vector3();
const planeVel = new Vector3();
let frames = 0;
const t0 = performance.now();
let last = t0;
function frame(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const time = freeze ? FREEZE_T : (now - t0) / 1000;
  if (stage && assembler && course) {
    if (flight.mode === 'charging') {
      stage.setFlightFocus(planePos.set(0, 0, 0), planeVel.set(0, 0, 1), 0, 0);
      if (freezeAt !== null || (now - flight.chargeStart) / 1000 >= CHARGE_SEC) startFlying(now);
    }
    let plane: Vector3 | null = null;
    if ((flight.mode === 'flying' || flight.mode === 'landed') && flight.track) {
      const tr = flight.track;
      const ft = freezeAt !== null ? freezeAt * tr.durationSec : (now - flight.start) / 1000;
      flight.t = ft;
      const s = sampleAt(tr, ft);
      poseObject(stage.anchor, s);
      const s2 = sampleAt(tr, ft + 0.05);
      planePos.set(s.x, s.y, s.z);
      planeVel.set(s2.x - s.x, s2.y - s.y, s2.z - s.z).multiplyScalar(20);
      plane = planePos;
      stage.setFlightFocus(planePos, planeVel, s.yaw, s.roll);
      const alt = Math.max(0, s.y - COURSE_FLOOR_Y - 0.07);
      stage.followShadow(s.x, s.z - 0.08, s.yaw, alt, Math.max(0.15, 1 - alt * 0.9));
      if (flight.mode === 'flying') hud.setDistance(Math.min(tr.distanceM, Math.max(0, s.z - RAIL_END_Z) * METERS_PER_L));
      synth.updateFlight(ft);
      if (flight.mode === 'flying' && ft >= tr.touchdownTime + LAND_HOLD) land();
    }
    course.update(flight.mode === 'flying' || flight.mode === 'landed' ? flight.t : -1, time, stage.camera, plane, reducedMotion);

    if (pointer.dirty && flight.mode === 'workbench' && hoverSource !== 'chip') {
      pointer.dirty = false;
      const { width, height } = stage.viewport;
      let next: DnaModule | null = null;
      if (pointer.inside && !document.body.classList.contains('overlay-open')) {
        const r = stage.renderer.domElement.getBoundingClientRect();
        next = assembler.pick(new Vector2(((pointer.x - r.left) / width) * 2 - 1, -((pointer.y - r.top) / height) * 2 + 1), stage.camera);
      }
      stage.renderer.domElement.style.cursor = next ? 'pointer' : '';
      hoverModule(next, '3d', pointer.x, pointer.y);
    }
    assembler.tick(time, freeze ? 1 / 60 : dt);
    stage.render(time, dt, reducedMotion);
    const { width, height } = stage.viewport;
    hud.showLabels(assembler.labels(stage.camera, width, height), assembler.exploding && flight.mode === 'workbench', currentCardInset(), width, height, labelText);
    hud.setEq(synth.getEnergy());
  }
  frames++;
  if (frames === 6) document.documentElement.dataset.ready = '1';
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
