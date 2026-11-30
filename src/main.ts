// Game & Studio entry:
// 4-screen game architecture (`lobby` -> `map` -> `studio` [with top-right resizable 3D glider widget & `▶ 开始`]
// -> `showroom` [dedicated Legendary Skin Showcase & `🛸 试飞`]), backed by the pure-TS DNA engine,
// parametric 3D origami assembler, guided wind-tunnel flight sim, and Web Audio synth.
import './styles.css';
import { Vector2, Vector3 } from 'three';
import type { CodeFacts } from './analysis/types';
import { resolvePresetId, resolveRoute, type AppRoute } from './app/defaults';
import { defaults, MISSIONS } from './app/campaign';
import { runExamples } from './app/runExamples';
import { manualFixLine, nextLineRepair } from './missions/classroom';
import { FlightSynth } from './audio/flightSynth';
import { buildFoldSvg } from './export/foldSvg';
import { getLang, onLangChange, setLang, t, translate, type Lang } from './i18n/index';
import type { ImportedFile } from './import/github';
import { getMission, MAX_MISSION_ASSISTS, type ExampleOutput, type MissionDef, type MissionEvaluation } from './missions/index';
import { getPreset, PRESETS } from './presets/index';
import {
  activeSkinOf,
  ALL_COLLECTIBLES,
  applySkinAppearance,
  artifactRecoveryPct,
  emptyProgress,
  getArtifactSkin,
  highestUnlockedSkin,
  isArtifactSkinUnlocked,
  rankOf,
  recordEvent,
  sanitizePilotName,
  skinForStageStep,
  type ArtifactSkinId,
  type ProgressDelta,
  type ProgressState,
} from './progression/index';
import { Assembler, type DnaModule } from './scene/assembler';
import { FlightCourse, poseObject, type GhostInfo } from './scene/flightCourse';
import { buildGlider, validateGeometry } from './scene/geometry/index';
import { setRuleNotes } from './scene/materials/redPen';
import { Stage, type Quality } from './scene/stage';
import type { StageRealmId } from './scene/stageRealms';
import type { ThemeId } from './scene/themes';
import { COURSE_FLOOR_Y, METERS_PER_L, RAIL_END_Z, sampleAt, simulateFlight, type FlightTrack } from './sim/index';
import type { CodexExample } from './spec/codex';
import { buildSpec, buildSpecWithFacts, diagnoseFlight, explainModule, RULES, type Language, type OrigamiChimeraSpec } from './spec/index';
import { moduleLines, modulesAtLine } from './spec/ownership';
import { buildShowroomSpec, SHOWROOM_SKINS, type ShowroomSkin } from './spec/showroom';
import { SabotageCutscene } from './ui/cutscene';
import { Hud, type LabelText } from './ui/hud';
import { Inspector, variantLabel } from './ui/inspector';
import { ExportModal, GuideDrawer, HangarModal, ImportModal, NameModal } from './ui/modals';
import { ModulePopover } from './ui/modulePopover';
import { GameScreens, WidgetController, type GameScreen, type PrologueStep } from './ui/screens';

const FREEZE_T = 2.4;
const CHARGE_SEC = 0.45;
const LAND_HOLD = 0.5;
const LOBBY_INSET = 410;
const SHOWROOM_INSET = 390;

const params = new URLSearchParams(location.search);
const demoBuild = __BUILD_TARGET__ === 'demo';
let demoRunning = false;
const routeInit = resolveRoute(params, defaults.mode);
const freezeAtRaw = params.get('freezeAt') ?? params.get('freezeat');
const freezeAt = freezeAtRaw !== null && Number.isFinite(Number(freezeAtRaw)) ? Math.min(1, Math.max(0, Number(freezeAtRaw))) : null;
const freeze = params.get('freeze') === '1' || params.has('freeze') || freezeAt !== null;
const autoLaunch = params.get('launch') === '1' || freezeAt !== null;
const quality: Quality = params.get('quality') === 'low' || params.get('quality') === 'potato' ? 'low' : 'high';
const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
if (params.get('kiosk') === '1') document.body.classList.add('kiosk');
document.body.dataset.mode = defaults.mode;

const hasExplicitTarget =
  params.has('screen') ||
  params.has('mission') ||
  params.has('stage') ||
  params.has('preset') ||
  params.has('sample') ||
  params.get('explode') === '1' ||
  params.get('skipIntro') === '1' ||
  autoLaunch ||
  freeze;

function resolveInitialScreen(prog: ProgressState): GameScreen {
  if (demoBuild) return 'studio';
  const raw = params.get('screen')?.toLowerCase();
  if (raw === 'lobby' || raw === 'map' || raw === 'studio' || raw === 'showroom') return raw;
  if (params.has('mission') || params.has('stage') || params.has('preset') || params.has('sample')) return 'studio';
  if (params.get('explode') === '1' || autoLaunch || freeze) return 'lobby';
  return prog.prologueDone ? 'map' : 'lobby';
}

const PROGRESS_KEY = 'cg.progress.v1';
const DRAFTS_KEY = 'cg.missionDrafts.v1';

/**
 * Every fresh page load starts with a clean session (Stage 1 un-upgraded White Model, 3/3 assists,
 * original broken starter code) — never inheriting stale prior-visit progress, drafts, or assist counts.
 */
function loadProgress(): ProgressState {
  try {
    localStorage.removeItem(PROGRESS_KEY);
    localStorage.removeItem(DRAFTS_KEY);
  } catch {
    // Ignore storage restrictions.
  }
  return emptyProgress();
}

let progress: ProgressState = loadProgress();
let missionDrafts: Record<string, string> = {};
const firstQuizScores = new Map<string, Promise<number>>();
const usedQuizHints = new Map<string, number[]>();
const quizSubmissions = new Map<string, { code: string; result: MissionEvaluation }>();
let activeMission: MissionDef | null = null;
let booted = false;

function syncRedPen(lang: Lang): void {
  const notes: Record<string, string> = {};
  for (const id of Object.keys(RULES)) notes[id] = translate(lang, `finding.${id}.redpen`);
  setRuleNotes(notes);
}
setLang(defaults.lang);
syncRedPen(defaults.lang);

const state = {
  screen: resolveInitialScreen(progress) as GameScreen,
  prologueStep: (!demoBuild && !hasExplicitTarget && !progress.prologueDone ? 'name' : 'off') as PrologueStep,
  route: routeInit.route as AppRoute,
  presetId: defaults.preset as string | null,
  fileName: null as string | null,
  language: 'python' as Language,
  theme: defaults.theme as ThemeId,
  explode: params.get('explode') === '1',
  selectedModule: null as DnaModule | null,
  spec: null as OrigamiChimeraSpec | null,
  facts: null as CodeFacts | null,
  code: '',
  title: '',
  /** Spec currently displayed on the 3D stage (equals `spec` except inside Showroom / Opening Prologue). */
  stageSpec: null as OrigamiChimeraSpec | null,
};

const isPrologueActive = (): boolean => state.prologueStep !== 'off';

type FlightMode = 'workbench' | 'charging' | 'flying' | 'landed';
type SavedFlight = GhostInfo & { sourceHash: string };
const flight = {
  mode: 'workbench' as FlightMode,
  originScreen: 'studio' as GameScreen,
  trialSkin: null as ShowroomSkin | null,
  prologue: false,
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
const langBtn = $('lang-toggle');
const screenNav = $('screen-nav');
const routeToggle = $('route-toggle');
const hangarBtn = $('hangar-btn');
const unlockBanner = $('unlock-banner');
const trialBanner = $('trial-banner');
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
  console.warn('3D preview unavailable', err);
  stage = null;
  assembler = null;
  course = null;
  $('fallback').hidden = false;
}

const synth = new FlightSynth();
const hud = new Hud($('telemetry'), $('labels'), $('hover-tag'));

const widget = new WidgetController({
  onResize: () => stage?.resize(),
  onUpgrade: () => {
    assembler?.playUpgrade();
    synth.chime();
  },
  getPilotName: () => progress.pilotName,
});

let pendingAscensionResult: Parameters<Hud['showResult']>[0] = null;
let pendingSkinUpgradeCeremony = false;

const cutscene = new SabotageCutscene({
  onPreparePeak: () => {
    stage?.setRebirthSky(null);
    setExplode(false);
    previewShowroomSkin(SHOWROOM_SKINS[0]!);
    if (course) course.group.visible = false;
    stage?.setWidgetMode(false);
    stage?.setLeftInset(0);
    stage?.resize();
    if (!cutscene.isVideoAudioActive) synth.chime();
  },
  onPrepareAscension: () => {
    stage?.setRebirthSky(null);
    setExplode(false);
    const overdriveSkin = SHOWROOM_SKINS.find((s) => s.id === 'celestial-overdrive') ?? SHOWROOM_SKINS[0]!;
    previewShowroomSkin(overdriveSkin);
    if (course) course.group.visible = false;
    stage?.setWidgetMode(false);
    stage?.setLeftInset(0);
    stage?.resize();
    if (!cutscene.isVideoAudioActive) synth.chime();
  },
  onAscendAwaken: () => {
    setExplode(false);
    const overdriveSkin = SHOWROOM_SKINS.find((s) => s.id === 'celestial-overdrive') ?? SHOWROOM_SKINS[0]!;
    previewShowroomSkin(overdriveSkin);
    assembler?.playUpgrade();
    stage?.triggerShake(0.025, 0.6, false);
  },
  onPeakMotion: (sec) => {
    if (!stage) return;
    stage.anchor.position.set(
      Math.sin(sec * 1.9) * 0.11,
      0.03 + Math.sin(sec * 2.6) * 0.035,
      Math.sin(sec * 1.2) * 0.06,
    );
    stage.anchor.rotation.set(
      -0.04 * Math.cos(sec * 2.1),
      Math.sin(sec * 1.4) * 0.18,
      -Math.cos(sec * 1.9) * 0.2,
    );
  },
  onSabotageStrike: () => {
    if (stage) {
      stage.anchor.position.set(0, 0, 0);
      stage.anchor.rotation.set(0, 0, 0);
    }
    if (!cutscene.isVideoAudioActive) {
      synth.unlock();
      synth.sabotageImpact();
    }
    stage?.triggerShake(0.056, 1.35, true);
    setExplode(true);
  },
  onDegradeToWhiteModel: () => {
    stage?.setRebirthSky('film');
    if (stage) {
      stage.anchor.position.set(0, 0, 0);
      stage.anchor.rotation.set(0, 0, 0);
    }
    if (!cutscene.isVideoAudioActive) synth.shatterAndClink();
    setExplode(false);
    const starterMission = MISSIONS[0]!;
    const rawBroken = buildSpec(starterMission.starterCode, { language: starterMission.language });
    const whiteBroken = applySkinAppearance(rawBroken, 'white_model');
    state.stageSpec = whiteBroken;
    labelCache = new Map();
    assembler?.update(whiteBroken, starterMission.starterCode, starterMission.fileName, true, 'white_model');
    assembler?.settleAssembly();
    hud.setTelemetry(whiteBroken, whiteBroken.base.hardware.items.filter((i) => i.kind === 'paperclip').reduce((a, i) => a + i.count, 0));
    stage?.triggerShake(0.034, 0.7, false);
  },
  onRebornOath: () => {
    synth.rebornOath();
  },
  onComplete: (pilotName, goToMap) => {
    if (stage) {
      stage.anchor.position.set(0, 0, 0);
      stage.anchor.rotation.set(0, 0, 0);
    }
    setExplode(false);
    if (pilotName) setPilotName(pilotName, false);
    if (goToMap) {
      completePrologueAndStartGrowth(false);
      setScreen('map');
    } else {
      completePrologueAndStartGrowth(true);
    }
  },
  onAscensionComplete: () => {
    if (stage) {
      stage.anchor.position.set(0, 0, 0);
      stage.anchor.rotation.set(0, 0, 0);
    }
    setExplode(false);
    const res = pendingAscensionResult;
    pendingAscensionResult = null;
    if (isArtifactSkinUnlocked(progress, 'celestial_overdrive')) {
      progress.equippedSkin = 'celestial_overdrive';
    }
    if (state.code) rebuild(state.code, false);
    syncAllScreens();
    syncStageViewport();
    stage?.resize();
    if (res) hud.showResult(res);
    else if (flight.mode === 'landed') hud.restoreResult();
  },
});

function selectArtifactSkin(skinId: ArtifactSkinId): void {
  const def = getArtifactSkin(skinId);
  if (!isArtifactSkinUnlocked(progress, skinId)) {
    showToast(`🔒 ${t(def.unlockRuleKey)}`, 2800);
    return;
  }
  progress.equippedSkin = skinId;
  if (state.code) {
    rebuild(state.code, false);
    assembler?.playUpgrade();
    synth.chime();
  }
  syncAllScreens();
  showToast(`✨ ${t('skin.equippedToast', { name: t(def.nameKey) })}`, 2200);
}

function setPilotName(rawName: string, toastFeedback = false): void {
  const clean = sanitizePilotName(rawName) || t('story.defaultName');
  progress.pilotName = clean;
  syncHangarPill();
  if (state.spec && state.facts) {
    inspector.setRouteState(state.route, activeMission, editorEvaluation(), progress);
  }
  inspector.relabel();
  syncAllScreens();
  cutscene.relabel();
  if (hangarModal.isOpen) hangarModal.relabel();
  if (toastFeedback) showToast(t('story.renamedToast', { name: clean }), 2200);
}

function startSabotageCutscene(): void {
  synth.unlock();
  if (!progress.pilotName) {
    progress.pilotName = t('story.defaultName');
    syncHangarPill();
  }
  if (flight.mode !== 'workbench') returnToWorkbench(true);
  popover.close();
  selectModule(null);
  state.screen = 'lobby';
  syncScreenDom();
  cutscene.play(progress.pilotName, 'tribulation_fail');
  syncStageViewport();
}

function startAscensionCutscene(afterResult: Parameters<Hud['showResult']>[0] = null): void {
  synth.unlock();
  if (!progress.pilotName) {
    progress.pilotName = t('story.defaultName');
    syncHangarPill();
  }
  pendingAscensionResult = afterResult;
  hud.showResult(null);
  popover.close();
  selectModule(null);
  cutscene.play(progress.pilotName, 'ascension_win');
}

const screens = new GameScreens({
  onNavigate: (scr) => {
    state.prologueStep = 'off';
    setScreen(scr);
  },
  onStartCurrent: () => launchOwn(),
  onConfirmPilotName: (name) => {
    // Act 1 -> Act 2: Immediately play the Opening Story Animation right after confirming name!
    synth.unlock();
    setPilotName(name, false);
    state.prologueStep = 'off';
    startSabotageCutscene();
  },
  onEditPilotName: () => {
    if (state.screen === 'lobby' && isPrologueActive()) {
      syncAllScreens();
    } else {
      nameModal.open();
    }
  },
  onSelectArtifactSkin: (skinId) => selectArtifactSkin(skinId),
  onPlaySabotageAnim: () => startSabotageCutscene(),
  onPlayAscensionAnim: () => startAscensionCutscene(null),
  onSkipPrologue: () => completePrologueAndStartGrowth(true),
  onReplayPrologue: () => {
    state.prologueStep = 'name';
    setScreen('lobby');
  },
  onOpenLab: () => {
    state.prologueStep = 'off';
    setRoute('lab');
    setScreen('studio');
  },
  onSelectMission: (step) => {
    state.prologueStep = 'off';
    loadMission(step);
    setScreen('studio');
    if (step === 1 && !progress.tutorialDone) inspector.setTutorialStep(1);
  },
  onToggleUnlockAll: () => toggleTeacherUnlock(),
  onOpenHangar: () => hangarModal.open(),
  onSelectSkin: (skin) => previewShowroomSkin(skin),
  onTrialFlySkin: (skin) => launchTrial(skin),
  onGoCraftSkin: () => setScreen('studio'),
});

const inspector = new Inspector(
  $('inspector'),
  {
    onPreset: (id) => loadPreset(id),
    onDraft: (code) => {
      if (activeMission) missionDrafts[activeMission.id] = code;
    },
    onCode: () => syncCode(),
    onSelectModule: (m) => {
      if (flight.mode !== 'workbench') return;
      selectModule(m);
    },
    onOpenCodex: (m, rect) => {
      if (flight.mode !== 'workbench' || !state.spec) return;
      selectModule(m);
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
    onQuickLaunch: () => {
      if (flight.mode === 'workbench') launchOwn();
    },
    onOpenImport: () => importModal.open(),
    onOpenMap: () => setScreen('map'),
    onCaptureGhost: () => captureGhost(),
    onSelectMission: (step) => loadMission(step),
    onResetMission: () => {
      if (!activeMission) return;
      loadMission(activeMission.step, true);
      showToast(t('mission.ui.resetDone'), 1800);
    },
    onAssistMission: slot => applyMissionAssist(slot),
    usedQuizHints: id => usedQuizHints.get(id) ?? [],
    onToggleUnlockAll: () => toggleTeacherUnlock(),
    onDismissTutorial: () => {
      progress.tutorialDone = true;
      inspector.setTutorialStep(0);
    },
    onSelectArtifactSkin: (skinId) => selectArtifactSkin(skinId),
  },
  'code',
);

const popover = new ModulePopover({
  onLoadExample: (example, variantName) => {
    popover.close();
    selectModule(null);
    loadCodexExample(example, variantName);
  },
  onJump: (line) => {
    popover.close();
    if (state.screen !== 'studio') setScreen('studio');
    inspector.jumpTo(line);
  },
  onClose: () => {
    // Keep pinned code highlight unless user clears it explicitly.
  },
});

const importModal = new ImportModal((file) => importFile(file));
const exportModal = new ExportModal({
  svg: () => (state.spec ? buildFoldSvg({ spec: state.spec, code: inspector.code, lang: getLang(), title: state.title, pilotName: progress.pilotName }) : ''),
  fileName: () => `codeglider-${state.title.replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '_') || 'glider'}-${state.spec?.grade ?? 'X'}.svg`,
});
const guide = new GuideDrawer(defaults.mode === 'classroom' ? 'classroom' : 'judge');
const nameModal = new NameModal(
  () => progress.pilotName,
  (nextName) => setPilotName(nextName, true),
);
const hangarModal = new HangarModal(
  () => progress,
  () => resetProgress(),
  (step) => {
    loadMission(step);
    setScreen('studio');
  },
  () => nameModal.open(),
);
const overlays = [importModal, exportModal, guide, hangarModal, nameModal];

const escHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function syncAllScreens(): void {
  if (state.spec) {
    screens.sync(state.spec, state.title, progress, state.route, activeMission?.step ?? 1, state.prologueStep);
  }
}

function toggleTeacherUnlock(): void {
  const equipped = activeSkinOf(progress);
  progress.teacherUnlockAll = !progress.teacherUnlockAll;
  progress.equippedSkin = isArtifactSkinUnlocked(progress, equipped) ? equipped : highestUnlockedSkin(progress);
  if (!progress.teacherUnlockAll && activeMission && !isMissionUnlocked(activeMission.step)) loadMission(defaultAcademyStep());
  else if (state.spec) rebuild(inspector.code);
  showToast(t(progress.teacherUnlockAll ? 'mission.ui.unlockedToast' : 'mission.ui.lockedToast'), 2000);
}

function syncHangarPill(): void {
  const rank = rankOf(progress);
  const iconEl = hangarBtn.querySelector('[data-k="rank-icon"]');
  const countEl = hangarBtn.querySelector('[data-k="parts-count"]');
  if (iconEl) iconEl.textContent = rank.icon;
  const labelPrefix = progress.pilotName ? `${progress.pilotName} · ` : '';
  if (countEl) countEl.textContent = `${labelPrefix}${progress.parts.length}/${ALL_COLLECTIBLES.length}`;
  hangarBtn.title = `${progress.pilotName || t('story.defaultName')} · ${t(rank.titleKey)} · ${t('hangar.btn.title')}`;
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
  syncHangarPill();
  if (hangarModal.isOpen) hangarModal.relabel();
  syncAllScreens();
  if (celebrate) showUnlockBanner(delta);
}

function resetProgress(): void {
  if (flight.mode !== 'workbench') returnToWorkbench(true);
  progress = emptyProgress();
  missionDrafts = {};
  firstQuizScores.clear();
  usedQuizHints.clear();
  quizSubmissions.clear();
  flight.last = null;
  flight.pending = null;
  pendingSkinUpgradeCeremony = false;
  pendingAscensionResult = null;
  loadMission(1, true);
  setScreen('studio');
  inspector.setTutorialStep(1);
  unlockBanner.hidden = true;
  toast.hidden = true;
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

function syncScreenDom(): void {
  document.body.dataset.screen = state.screen;
  for (const b of screenNav.querySelectorAll<HTMLButtonElement>('[data-go-screen]')) {
    const on = b.dataset.goScreen === state.screen;
    b.classList.toggle('on', on);
  }
  $('lobby-screen').hidden = state.screen !== 'lobby';
  $('map-screen').hidden = state.screen !== 'map';
  $('inspector').hidden = state.screen !== 'studio';
  $('showroom-screen').hidden = state.screen !== 'showroom';
}

function syncStageRealm(): void {
  const inAcademyStage =
    state.route === 'academy' &&
    activeMission !== null &&
    state.screen !== 'showroom' &&
    !(state.screen === 'lobby' && isPrologueActive()) &&
    !cutscene.isOpen &&
    !flight.trialSkin;
  const realm: StageRealmId | null = inAcademyStage ? activeMission!.step : null;
  document.body.dataset.realm = realm ? String(realm) : '';
  stage?.setRealm(realm);
  course?.setRealm(realm);
  if (!cutscene.isOpen) {
    const firstPreview = defaults.mode === 'classroom' && realm === 1 && state.screen === 'studio' && flight.mode === 'workbench';
    stage?.setRebirthSky(firstPreview ? 'preview' : null);
  }
}

function syncStageViewport(): void {
  if (!stage) return;
  const shell = $('stage-shell');
  const compactPreview = state.screen === 'studio' && flight.mode === 'workbench' && !cutscene.isOpen &&
    !document.body.classList.contains('kiosk') && window.matchMedia('(max-width: 960px)').matches;
  if (compactPreview) {
    if (shell.parentElement !== $('compact-preview')) $('compact-preview').append(shell);
  } else if (shell.parentElement !== document.body) {
    document.body.prepend(shell);
  }
  syncStageRealm();
  if (cutscene.isOpen) {
    if (course) course.group.visible = false;
    stage.setWidgetMode(false);
    stage.setLeftInset(0);
    requestAnimationFrame(() => stage?.resize());
    return;
  }
  if (flight.mode !== 'workbench') {
    if (course) course.group.visible = true;
    stage.setWidgetMode(false);
    stage.setLeftInset(0);
    return;
  }
  if (state.screen === 'studio') {
    if (course) course.group.visible = false;
    stage.setLeftInset(0);
    stage.setWidgetMode(true);
  } else if (state.screen === 'lobby') {
    if (course) course.group.visible = !isPrologueActive();
    stage.setWidgetMode(false);
    stage.setLeftInset(isPrologueActive() ? 0 : LOBBY_INSET);
  } else if (state.screen === 'showroom') {
    if (course) course.group.visible = true;
    stage.setWidgetMode(false);
    stage.setLeftInset(SHOWROOM_INSET);
  } else {
    if (course) course.group.visible = false;
    stage.setWidgetMode(false);
    stage.setLeftInset(0);
  }
  requestAnimationFrame(() => stage?.resize());
}

/** Previews a Legendary Skin on the full-screen 3D stage without altering the player's own code or progression. */
function previewShowroomSkin(skin: ShowroomSkin): void {
  const spec = buildShowroomSpec(skin);
  state.stageSpec = spec;
  labelCache = new Map();
  assembler?.update(spec, skin.code, `${skin.id}.${skin.language === 'typescript' ? 'ts' : 'py'}`, true, skin.skinMode);
  hud.setTelemetry(spec, spec.base.hardware.items.filter((i) => i.kind === 'paperclip').reduce((a, i) => a + i.count, 0));
  if (!cutscene.isOpen) hud.setFlightMode('workbench', true);
  synth.rustle();
}

/** Restores the player's own glider onto the 3D stage when leaving Showroom. */
function restoreOwnGlider(): void {
  if (!state.spec) return;
  const curSkin = activeSkinOf(progress);
  state.stageSpec = state.spec;
  labelCache = new Map();
  assembler?.update(state.spec, state.code, state.title, true, curSkin);
  hud.setTelemetry(state.spec, assembler?.paperclips ?? state.spec.base.hardware.items.filter((i) => i.kind === 'paperclip').reduce((a, i) => a + i.count, 0));
  hud.setFlightMode('workbench', false);
}

function setScreen(next: GameScreen): void {
  if (cutscene.isOpen) cutscene.close();
  if (flight.mode !== 'workbench') returnToWorkbench(true);
  popover.close();
  const prev = state.screen;
  if (next !== 'lobby') state.prologueStep = 'off';
  state.screen = next;
  syncScreenDom();
  syncAllScreens();
  if (next === 'showroom') {
    selectModule(null);
    previewShowroomSkin(screens.activeSkin);
  } else if (next === 'lobby' && isPrologueActive()) {
    selectModule(null);
    previewShowroomSkin(SHOWROOM_SKINS[0]!);
    hud.setFlightMode('workbench', false);
  } else {
    if (prev === 'showroom' || state.stageSpec !== state.spec) restoreOwnGlider();
    hud.setFlightMode('workbench', false);
    if (next === 'studio' && state.spec) widget.resetBaseline(state.spec);
  }
  syncStageViewport();
}

function titleFor(): string {
  if (state.fileName) return state.fileName;
  const ext = state.language === 'python' ? 'py' : state.language === 'typescript' ? 'ts' : 'js';
  return `${state.presetId ?? 'scratch'}.${ext}`;
}

const MUTE_DIRECTIVE = /^\s*(#|\/\/)\s*@glider\b[^\n]*\bmute\b/im;
let labelCache = new Map<DnaModule, ReturnType<LabelText>>();

function applyMissionAssist(slot?: number): void {
  if (state.route !== 'academy' || !activeMission || flight.mode !== 'workbench') return;
  const m = activeMission;
  const used = progress.missionAssistsUsed[m.id] ?? 0;
  if (used >= MAX_MISSION_ASSISTS) {
    showToast(t('mission.ui.assistEmpty'), 2000);
    return;
  }
  const currentCode = inspector.code;
  if (currentCode === m.solutionCode) return;
  const usedSlots = usedQuizHints.get(m.id) ?? [];
  const stepIdx = m.lineRepairs ? slot ?? m.lineRepairs.findIndex((_, i) =>
    !usedSlots.includes(i) && nextLineRepair(m, currentCode, i) !== undefined) :
    Math.min(Math.max(used, m.rescueSteps.lastIndexOf(currentCode) + 1), m.rescueSteps.length - 1);
  if (stepIdx < 0 || stepIdx >= MAX_MISSION_ASSISTS || usedSlots.includes(stepIdx)) return;
  const nextCode = m.lineRepairs ? nextLineRepair(m, currentCode, stepIdx) : m.rescueSteps[stepIdx];
  if (nextCode === undefined || nextCode === currentCode) return;
  const nextUsed = used + 1;
  progress.missionAssistsUsed[m.id] = nextUsed;
  if (m.lineRepairs) usedQuizHints.set(m.id, [...usedSlots, stepIdx]);
  missionDrafts[m.id] = nextCode;
  inspector.setCode(nextCode, m.language);
  rebuild(nextCode, true, true);
  const left = Math.max(0, MAX_MISSION_ASSISTS - nextUsed);
  showToast(t('mission.ui.assistApplied', { step: stepIdx + 1, total: MAX_MISSION_ASSISTS, left }), 2800);
}

function editorEvaluation(): MissionEvaluation | null {
  if (!activeMission || !state.spec || !state.facts) return null;
  const submission = quizSubmissions.get(activeMission.id);
  if (submission?.code === state.code) return submission.result;
  return activeMission.evaluate(state.code, state.facts, state.spec, null);
}

function rebuild(code: string, fromUserEdit = false, forceCeremony = false): void {
  const prevHash = state.spec?.sourceHash;
  const prevTotal = state.spec?.total ?? 0;
  const curSkin = activeSkinOf(progress);
  const { spec: rawSpec, facts } = buildSpecWithFacts(code, { language: state.language });
  const spec: OrigamiChimeraSpec = applySkinAppearance(rawSpec, curSkin);
  state.spec = spec;
  state.facts = facts;
  state.code = code;
  state.title = titleFor();
  labelCache = new Map();
  inspector.setRouteState(state.route, activeMission, editorEvaluation(), progress);
  inspector.setSpec(spec, state.title);
  if (fromUserEdit && activeMission?.examples && inspector.currentTutorialStep > 0) {
    inspector.setTutorialStep(3);
  } else if (fromUserEdit && inspector.currentTutorialStep === 2 && (forceCeremony || spec.total > prevTotal + 0.5)) {
    inspector.setTutorialStep(3);
  }

  // Keep pinned 3D-part <-> code-line highlights synced live as lines shift!
  if (state.selectedModule) {
    const own = moduleLines(spec, state.selectedModule, facts);
    inspector.pinModuleHighlight(state.selectedModule, own.lines, own.primary, false);
    widget.setSelectedPart(state.selectedModule, spec);
  }

  if (state.screen !== 'showroom' && !(state.screen === 'lobby' && isPrologueActive())) {
    state.stageSpec = spec;
    assembler?.update(spec, code, state.title, !fromUserEdit, curSkin);
    hud.setTelemetry(spec, assembler?.paperclips ?? spec.base.hardware.items.filter((i) => i.kind === 'paperclip').reduce((a, i) => a + i.count, 0));
  }
  synth.setDirectiveMute(MUTE_DIRECTIVE.test(code));
  syncAudioHud();
  if (prevHash && prevHash !== spec.sourceHash) {
    synth.rustle();
    if (fromUserEdit) widget.notifyEdit(spec, forceCeremony);
    else widget.resetBaseline(spec);
  } else if (!prevHash) {
    widget.resetBaseline(spec);
  }
  if (flight.mode === 'workbench') hud.setDistance(0);
  popover.refresh(spec, popover.open ? moduleLines(spec, popover.open, facts).lines : undefined);
  applyProgressDelta(recordEvent(progress, { spec }));
  syncHangarPill();
  syncAllScreens();
}

function syncCode(): void {
  if (inspector.code !== state.code) {
    if (state.route === 'academy' && activeMission) {
      missionDrafts[activeMission.id] = inspector.code;
    } else {
      state.presetId = state.fileName ? null : PRESETS.find((p) => p.code === inspector.code)?.id ?? null;
      inspector.setPresetActive(state.presetId);
    }
    rebuild(inspector.code, true);
  }
}

function loadPreset(id: string): void {
  const p = getPreset(id) ?? PRESETS[0]!;
  if (flight.mode !== 'workbench') returnToWorkbench(true);
  popover.close();
  selectModule(null);
  state.route = 'lab';
  activeMission = null;
  syncRouteTabs();
  state.presetId = p.id;
  state.fileName = null;
  state.language = p.language;
  inspector.setPresetActive(p.id);
  inspector.setCode(p.code, p.language);
  rebuild(p.code, false);
  state.code = inspector.code;
  syncStageRealm();
}

function loadMission(step: number, resetToStarter = false): void {
  const target = isMissionUnlocked(step) ? step : defaultAcademyStep();
  const m = getMission(target, MISSIONS) ?? MISSIONS[0]!;
  if (flight.mode !== 'workbench') returnToWorkbench(true);
  popover.close();
  selectModule(null);
  state.route = 'academy';
  activeMission = m;
  syncRouteTabs();
  if (resetToStarter) {
    delete missionDrafts[m.id];
    usedQuizHints.delete(m.id);
    quizSubmissions.delete(m.id);
    delete progress.missionAssistsUsed[m.id];
  }
  const code = resetToStarter ? m.starterCode : (missionDrafts[m.id] ?? m.starterCode);
  state.presetId = null;
  state.fileName = m.fileName;
  state.language = m.language;
  inspector.setPresetActive(null);
  inspector.setCode(code, m.language);
  rebuild(code, false);
  state.code = inspector.code;
  const starterSpec = buildSpec(m.starterCode, { language: m.language });
  setGhost({ track: simulateFlight(starterSpec), grade: starterSpec.grade });
  flight.autoGhost = true;
  syncStageRealm();
  if (pendingSkinUpgradeCeremony) {
    pendingSkinUpgradeCeremony = false;
    assembler?.playUpgrade();
    synth.chime();
  }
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
  if (flight.mode !== 'workbench') returnToWorkbench(true);
  popover.close();
  selectModule(null);
  state.route = 'lab';
  activeMission = null;
  syncRouteTabs();
  state.presetId = null;
  state.fileName = file.name;
  state.language = file.language;
  inspector.setPresetActive(null);
  inspector.setCode(file.code, file.language);
  rebuild(file.code, false);
  if (state.screen !== 'studio') setScreen('studio');
  showToast(t('ui.toast.imported', { name: file.name }));
}

function loadCodexExample(example: CodexExample, variantName: string): void {
  if (example.kind === 'preset') {
    loadPreset(example.presetId);
  } else {
    if (flight.mode !== 'workbench') returnToWorkbench(true);
    popover.close();
    selectModule(null);
    state.route = 'lab';
    activeMission = null;
    syncRouteTabs();
    state.presetId = null;
    state.fileName = example.fileName;
    state.language = example.language;
    inspector.setPresetActive(null);
    inspector.setCode(example.code, example.language);
    rebuild(example.code, false);
    state.code = inspector.code;
  }
  if (state.screen !== 'studio') setScreen('studio');
  showToast(t('ui.toast.codexLoaded', { variant: variantName }), 2200);
}

// ------------------------------------------------------------------ 3D Part Click <-> Persistent Code Highlight

let hovered: DnaModule | null = null;
let hoverSource: '3d' | 'chip' | null = null;

function selectModule(m: DnaModule | null): void {
  state.selectedModule = m;
  assembler?.setSelected(m);
  if (m && inspector.currentTutorialStep === 1) {
    inspector.setTutorialStep(2);
  }
  if (m && state.spec) {
    const own = moduleLines(state.spec, m, state.facts);
    inspector.pinModuleHighlight(m, own.lines, own.primary, true);
    widget.setSelectedPart(m, state.spec);
  } else {
    inspector.pinModuleHighlight(null, [], null, false);
    widget.setSelectedPart(null, null);
  }
}

function tipFor(m: DnaModule, spec: OrigamiChimeraSpec, facts: CodeFacts | null): { title: string; because: string; hint: string } {
  const e = explainModule(spec, m);
  const own = moduleLines(spec, m, facts);
  const driver = e.driver === 'grade' ? `${t('dim.grade.name')} ${spec.grade}` : `${t(`dim.${e.driver}.name`)} ${Math.round(e.driverScore)}`;
  const lines = own.lines.length ? ` · ${t('ui.tip.lines', { lines: own.lines.slice(0, 4).join(', ') + (own.lines.length > 4 ? '…' : '') })}` : '';
  const f = e.relatedFindings[0];
  const finding = f ? ` · ${t(`finding.${f.ruleId}.title`)}` : '';
  return {
    title: `${t(`module.${m}.name`)} · ${variantLabel(m, e.variant, spec)}`,
    because: `${t('ui.because')} ${driver}${lines}${finding}`,
    hint: state.screen === 'studio' ? t('studio.clickToPin') : t('ui.tip.click'),
  };
}

function hoverModule(m: DnaModule | null, source: '3d' | 'chip', x = 0, y = 0): void {
  const activeSpec = state.stageSpec ?? state.spec;
  const changed = m !== hovered || source !== hoverSource;
  hovered = m;
  hoverSource = m ? source : null;
  if (changed) {
    assembler?.setHover(m);
    inspector.hoverChip(m);
    if (m && state.spec && state.screen === 'studio') {
      const own = moduleLines(state.spec, m, state.facts);
      inspector.highlightLines(own.lines, own.primary);
    } else {
      inspector.highlightLines([]);
    }
  }
  if (!m || !activeSpec || popover.open || (state.screen === 'studio' && source === 'chip' && m === state.selectedModule)) {
    hud.showTag(null, 0, 0);
    return;
  }
  const isShowcase = state.screen === 'showroom' || (state.screen === 'lobby' && isPrologueActive());
  const tip = tipFor(m, activeSpec, isShowcase ? null : state.facts);
  if (source === 'chip') {
    const chip = document.querySelector<HTMLElement>(`#chips [data-m="${m}"]`);
    const r = chip?.getBoundingClientRect();
    if (r) hud.showTag(tip.title, r.right + 8, r.top - 6, tip.because, tip.hint);
  } else {
    hud.showTag(tip.title, x, y, tip.because, tip.hint);
  }
}

// ------------------------------------------------------------------ theme / language / view

function setTheme(th: ThemeId): void {
  state.theme = th;
  document.body.dataset.theme = th;
  themeBtn.textContent = t(`ui.theme.${th}`);
  stage?.setTheme(th);
  course?.setTheme(th);
  const spec = state.stageSpec ?? state.spec;
  if (state.screen === 'showroom' || (state.screen === 'lobby' && isPrologueActive())) {
    const sk = state.screen === 'showroom' ? screens.activeSkin : SHOWROOM_SKINS[0]!;
    assembler?.setTheme(th, sk.code, `${sk.id}.py`);
  } else if (spec) {
    assembler?.setTheme(th, inspector.code, state.title);
  }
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
  labelCache = new Map();
  inspector.relabel();
  screens.relabel();
  cutscene.relabel();
  hud.relabel();
  if (state.selectedModule && state.spec) widget.setSelectedPart(state.selectedModule, state.spec);
  if (flight.trialSkin && !trialBanner.hidden) {
    trialBanner.textContent = `✨ ${t('showroom.trialBanner', { name: t(flight.trialSkin.nameKey) })}`;
  }
  syncCourseLabels();
  syncRedPen(lang);
  if (state.screen === 'showroom') {
    const sk = screens.activeSkin;
    assembler?.refreshInk(sk.code, `${sk.id}.py`);
  } else {
    assembler?.refreshInk(inspector.code, state.title);
  }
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
  document.querySelector('[data-wact="explode"]')?.classList.toggle('on', on);
  assembler?.setExplode(on);
  stage?.setExploded(on);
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

// ------------------------------------------------------------------ flight: `▶ 开始` (own plane) vs `🛸 试飞` (Showroom skin)

function setGhost(g: GhostInfo | null): void {
  flight.ghost = g;
  hud.setGhost(g ? { grade: g.grade, distanceM: g.track.distanceM } : null);
  course?.setGhost(g);
}

function captureGhost(): void {
  syncCode();
  const spec = state.spec;
  if (!spec) return;
  setGhost({ track: simulateFlight(spec), grade: spec.grade });
  flight.autoGhost = true;
  showToast(t('ui.toast.ghostSaved', { grade: spec.grade, dist: flight.ghost!.track.distanceM.toFixed(0) }), 2600);
}

function beginFlightWithSpec(spec: OrigamiChimeraSpec, trialSkin: ShowroomSkin | null, origin: GameScreen, isPrologue = false, track = simulateFlight(spec)): void {
  synth.unlock();
  flight.trialSkin = trialSkin;
  flight.prologue = isPrologue;
  flight.originScreen = origin;
  if (!trialSkin && !flight.ghost && flight.autoGhost && flight.last && flight.last.sourceHash !== spec.sourceHash) {
    setGhost(flight.last);
  }
  if (state.explode) setExplode(false);
  popover.close();
  hoverModule(null, '3d');
  flight.track = track;
  flight.grade = spec.grade;
  flight.pending = trialSkin ? null : { track, grade: spec.grade, sourceHash: spec.sourceHash };
  flight.mode = 'charging';
  if (!stage || !assembler || !course) {
    land();
    return;
  }
  course.setTrack(track);
  course.setGhost(trialSkin ? null : flight.ghost);
  assembler.flying = true;
  stage.anchor.position.set(0, 0, 0);
  stage.anchor.rotation.set(0, 0, 0);
  flight.chargeStart = performance.now();
  flight.t = -1;
  if (isPrologue) {
    trialBanner.textContent = `✨ ${t('prologue.flyBannerNamed', { name: progress.pilotName || t('story.defaultName') })}`;
    trialBanner.hidden = false;
  } else if (trialSkin) {
    trialBanner.textContent = `✨ ${t('showroom.trialBanner', { name: t(trialSkin.nameKey) })}`;
    trialBanner.hidden = false;
  } else {
    trialBanner.hidden = true;
  }
  hud.setFlightMode('charging', !!trialSkin && !isPrologue);
  syncStageViewport();
  stage.resize();
  stage.setBeat('charging', { snap: freezeAt !== null });
  hud.setDistance(0);
  synth.stopFlight();
  synth.crackle(CHARGE_SEC);
}

type QuizScore = { points: number; first: number; total: number };

async function scoreSubmission(mission: MissionDef, run: Promise<ExampleOutput[]>): Promise<QuizScore> {
  const points = run.then(outputs => {
    const passed = outputs.filter(output => output.passed).length;
    return mission.optimization && outputs.some(output => !output.optimizationMet) ? Math.min(2, passed) : passed;
  });
  // Reserve the first submission before grading. Edits, retries or leaving a flight cannot replace it.
  if (!firstQuizScores.has(mission.id)) firstQuizScores.set(mission.id, points);
  const first = firstQuizScores.get(mission.id)!;
  const scores = await Promise.all(firstQuizScores.values());
  return { points: await points, first: await first, total: scores.reduce((sum, n) => sum + n, 0) };
}

/** `▶ 开始`: launches the player's own current glider! */
let launchRequest = 0;
let exampleRun: { mission: MissionDef; code: string; outputs: ExampleOutput[]; quizScore?: QuizScore } | null = null;
async function launchOwn(): Promise<void> {
  syncCode();
  const mission = activeMission;
  let submittedTrack: FlightTrack | undefined;
  if (mission?.examples) {
    const request = ++launchRequest;
    const { code, screen, spec, facts } = state;
    if (!spec || !facts) return;
    const mode = flight.mode;
    const run = runExamples(code, mission.examples, mission.optimization);
    const [outputs, quizScore] = await Promise.all([run, mission.quizKind ? scoreSubmission(mission, run) : undefined]);
    if (request !== launchRequest || mission !== activeMission || inspector.code !== code ||
        state.spec !== spec || state.screen !== screen || flight.mode !== mode || cutscene.isOpen) return;
    exampleRun = { mission, code, outputs, quizScore };
    const verdict = mission.evaluate(code, facts, spec, null, outputs);
    submittedTrack = simulateFlight(spec, verdict.contractPassed ? 'pass' : 'fail');
  }
  if (inspector.currentTutorialStep === 3) {
    progress.tutorialDone = true;
    inspector.setTutorialStep(0);
  }
  if (state.screen === 'showroom' || (state.screen === 'lobby' && isPrologueActive())) restoreOwnGlider();
  const spec = state.spec;
  if (!spec) return;
  const origin: GameScreen = state.screen === 'lobby' ? 'lobby' : 'studio';
  beginFlightWithSpec(spec, null, origin, false, submittedTrack);
}

/** `🚀 开幕试飞`: launches `{name} · Pro-Max-Ultra` before triggering Lord Spaghetti's Sabotage Cutscene! */
function launchPrologue(): void {
  if (!progress.pilotName) {
    progress.pilotName = t('story.defaultName');
    syncHangarPill();
  }
  state.prologueStep = 'off';
  const royalSkin = SHOWROOM_SKINS[0]!;
  previewShowroomSkin(royalSkin);
  const spec = state.stageSpec;
  if (!spec) return;
  beginFlightWithSpec(spec, royalSkin, 'lobby', true);
}

/** Completes Prologue, downgrades glider to Stage 1 broken starter, and opens 3-step guided Studio (or Campaign Map). */
function completePrologueAndStartGrowth(enterStage1 = true): void {
  if (cutscene.isOpen) cutscene.close();
  if (!progress.pilotName) progress.pilotName = t('story.defaultName');
  progress.prologueDone = true;
  syncHangarPill();
  state.prologueStep = 'off';
  if (flight.mode !== 'workbench') returnToWorkbench(true);
  if (enterStage1) {
    if (Object.values(progress.missionStars).filter((s) => s >= 1).length === 0) {
      progress.equippedSkin = 'white_model';
    }
    loadMission(1, true);
    setScreen('studio');
    restoreOwnGlider();
    synth.clink();
    inspector.setTutorialStep(1);
    showToast(t('prologue.downgradedToastNamed', { name: progress.pilotName }), 3600);
  } else {
    setScreen('map');
  }
}

/** `🛸 试飞`: launches a Legendary Showroom skin in isolated Trial Mode! */
function launchTrial(skin: ShowroomSkin): void {
  previewShowroomSkin(skin);
  const spec = state.stageSpec;
  if (!spec) return;
  beginFlightWithSpec(spec, skin, 'showroom', false);
}

function launch(): void {
  if (state.screen === 'lobby' && isPrologueActive()) {
    const inp = document.querySelector<HTMLInputElement>('#pilot-name-input');
    setPilotName(inp?.value ?? progress.pilotName, false);
    state.prologueStep = 'off';
    startSabotageCutscene();
  } else if (flight.prologue) {
    launchPrologue();
  } else if (state.screen === 'showroom' || flight.trialSkin) launchTrial(flight.trialSkin ?? screens.activeSkin);
  else launchOwn();
}

function startFlying(now: number): void {
  const activeSpec = flight.trialSkin ? state.stageSpec : state.spec;
  if (!stage || !flight.track || !activeSpec) return;
  flight.mode = 'flying';
  flight.start = now;
  stage.setBeat('flying', { snap: freezeAt !== null });
  hud.setFlightMode('flying', !!flight.trialSkin && !flight.prologue);
  synth.startFlight(flight.track, activeSpec.grade, activeSpec.base.aeroFx.rootMidi, flight.trialSkin ? null : (flight.ghost?.track ?? null));
}

function land(): void {
  const tr = flight.track;
  if (!tr) return;
  flight.mode = 'landed';
  trialBanner.hidden = true;
  stage?.setBeat('landed', { crashed: tr.crashed });
  hud.setFlightMode('landed', !!flight.trialSkin && !flight.prologue);
  hud.setDistance(tr.distanceM);

  if (flight.prologue) {
    // Seamless transition from peak S-grade touchdown directly into Lord Spaghetti's Sabotage Cutscene!
    window.setTimeout(() => {
      if (flight.mode === 'landed' && flight.prologue) {
        startSabotageCutscene();
      }
    }, 320);
    return;
  }

  if (flight.trialSkin) {
    hud.showResult({
      grade: flight.grade,
      distanceM: tr.distanceM,
      gatesPassed: tr.gatesPassed,
      crashed: tr.crashed,
      ghostDelta: null,
      trialSkinNameKey: flight.trialSkin.nameKey,
    });
    return;
  }

  const ghostDelta = flight.ghost ? tr.distanceM - flight.ghost.track.distanceM : null;
  const missionEval =
    state.route === 'academy' && activeMission && state.spec && state.facts
      ? activeMission.evaluate(state.code, state.facts, state.spec, tr,
          exampleRun?.mission === activeMission && exampleRun.code === state.code ? exampleRun.outputs : undefined)
      : null;
  let awakenedSkinId: ArtifactSkinId | null = null;
  if (activeMission?.quizKind && missionEval?.outputs) {
    quizSubmissions.set(activeMission.id, { code: state.code, result: missionEval });
  }
  if (state.spec) {
    const prevSkin = highestUnlockedSkin(progress);
    const prevEquipped = activeSkinOf(progress);
    const delta = recordEvent(progress, {
      spec: state.spec,
      landedFlight: { crashed: tr.crashed, distanceM: tr.distanceM, ghostDelta },
      missionResult:
        missionEval && activeMission
          ? { missionId: activeMission.id, stars: missionEval.stars, totalMissions: MISSIONS.length }
          : undefined,
    });
    const nextSkin = highestUnlockedSkin(progress);
    // Normal progression: any newly unlocked tier auto-equips immediately!
    // Instructor/demo unlock mode: clearing Stage 1..4 or Stage 6 also steps the equipped skin 1:1 so every clear visibly evolves!
    const stageClearSkin: ArtifactSkinId | null =
      nextSkin !== prevSkin
        ? nextSkin
        : progress.teacherUnlockAll && missionEval && activeMission && missionEval.stars >= 1
          ? activeMission.step <= 4
            ? skinForStageStep((activeMission.step + 1) as 1 | 2 | 3 | 4 | 5 | 6).id
            : activeMission.step === 6
              ? 'celestial_overdrive'
              : null
          : null;
    if (missionEval && activeMission && missionEval.stars >= 1 && !progress.tutorialDone) {
      progress.tutorialDone = true;
      inspector.setTutorialStep(0);
    }
    if (stageClearSkin && isArtifactSkinUnlocked(progress, stageClearSkin) && (nextSkin !== prevSkin || prevEquipped !== stageClearSkin)) {
      progress.equippedSkin = stageClearSkin;
      rebuild(state.code, false);
      awakenedSkinId = stageClearSkin;
      pendingSkinUpgradeCeremony = true;
      showToast(`🌌 ${t('skin.awakenedToast', { name: t(getArtifactSkin(stageClearSkin).nameKey) })}`, 4200);
    }
    applyProgressDelta(delta, true);
    if (state.facts) inspector.setRouteState(state.route, activeMission, missionEval, progress);
    syncAllScreens();
  }
  const awakenedDef = awakenedSkinId ? getArtifactSkin(awakenedSkinId) : null;
  const quizScore = missionEval?.outputs ? exampleRun?.quizScore : undefined;
  const resultPayload: Parameters<Hud['showResult']>[0] = {
    labEntryStep: state.route === 'lab' ? defaultAcademyStep() : undefined,
    grade: flight.grade,
    distanceM: tr.distanceM,
    gatesPassed: tr.gatesPassed,
    crashed: tr.crashed,
    ghostDelta,
    pilotName: progress.pilotName,
    awakenedSkin: awakenedDef
      ? { icon: awakenedDef.icon, nameKey: awakenedDef.nameKey, tierKey: awakenedDef.tierKey, descKey: awakenedDef.descKey }
      : undefined,
    diagnosis: state.spec && !activeMission?.examples ? diagnoseFlight(state.spec, tr) : undefined,
    mission:
      missionEval && activeMission
        ? {
            step: activeMission.step,
            titleKey: activeMission.titleKey,
            hintKey: activeMission.hintKey,
            quizScore,
            eval: missionEval,
            hasNext: activeMission.step < MISSIONS.length,
          }
        : undefined,
  };
  flight.last = flight.pending;
  if (missionEval && activeMission?.step === 6 && missionEval.stars >= 1) {
    // Hidden Stage 6 Cleared! Launch the Heavenly Tribulation Ascension Victory cutscene!
    window.setTimeout(() => {
      if (flight.mode === 'landed') {
        startAscensionCutscene(resultPayload);
      }
    }, 360);
    return;
  }
  hud.showResult(resultPayload);
}

function returnToWorkbench(snapCamera = false): void {
  if (flight.mode === 'workbench') return;
  const wasPrologue = flight.prologue;
  const wasTrial = !!flight.trialSkin && !wasPrologue;
  flight.mode = 'workbench';
  flight.prologue = false;
  flight.t = -1;
  trialBanner.hidden = true;
  if (assembler) assembler.flying = false;
  stage?.anchor.position.set(0, 0, 0);
  stage?.anchor.rotation.set(0, 0, 0);
  course?.setTrack(null);
  stage?.setBeat('returning', { snap: snapCamera });
  if (wasPrologue) {
    flight.trialSkin = null;
    state.screen = 'lobby';
    syncScreenDom();
    previewShowroomSkin(SHOWROOM_SKINS[0]!);
  } else if (wasTrial) {
    flight.trialSkin = null;
    state.screen = 'showroom';
    syncScreenDom();
    previewShowroomSkin(screens.activeSkin);
  } else {
    state.screen = flight.originScreen === 'lobby' ? 'studio' : flight.originScreen;
    syncScreenDom();
    hud.setFlightMode('workbench', false);
  }
  syncStageViewport();
  syncAllScreens();
  stage?.resize();
  hud.setDistance(0);
  synth.stopFlight();
  if (pendingSkinUpgradeCeremony && !snapCamera) {
    pendingSkinUpgradeCeremony = false;
    assembler?.playUpgrade();
    synth.chime();
  }
}

// ------------------------------------------------------------------ controls

$('brand-home').addEventListener('click', () => setScreen('lobby'));
screenNav.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-go-screen]');
  if (!b) return;
  const target = b.dataset.goScreen as GameScreen;
  if (target) setScreen(target);
});

themeBtn.addEventListener('click', () => setTheme(state.theme === 'atelier' ? 'monument' : 'atelier'));
langBtn.addEventListener('click', () => toggleLang());
explodeBtn.addEventListener('click', () => setExplode(!state.explode));
explodePill.addEventListener('click', () => setExplode(!state.explode));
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
$('result-prologue-begin').addEventListener('click', () => completePrologueAndStartGrowth(true));
$('result-enter-academy').addEventListener('click', () => {
  loadMission(defaultAcademyStep());
  setScreen('studio');
});
$('result-next').addEventListener('click', () => {
  if (activeMission && activeMission.step < MISSIONS.length) {
    loadMission(activeMission.step + 1);
    setScreen('studio');
  }
});
$('result-craft').addEventListener('click', () => {
  flight.trialSkin = null;
  returnToWorkbench(true);
  setScreen('studio');
});
$('result-back').addEventListener('click', () => returnToWorkbench());
$('result-replay').addEventListener('click', () => launch());
$('result').addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  if (target.closest('#result-watch-ascension')) {
    startAscensionCutscene(null);
    return;
  }
  const btn = target.closest<HTMLButtonElement>('button[data-fix-line]');
  if (!btn) return;
  const line = Number(btn.dataset.fixLine);
  flight.originScreen = 'studio';
  returnToWorkbench(true);
  setScreen('studio');
  if (state.spec) {
    const mod = modulesAtLine(state.spec, line)[0] ?? 'hardware';
    selectModule(mod);
  }
  inspector.openFixWorkspace(line);
});
$('code-tab').addEventListener('click', () => returnToWorkbench());

for (const ev of ['pointerdown', 'keydown'] as const) window.addEventListener(ev, () => synth.unlock(), { capture: true });

window.addEventListener('keydown', (e) => {
  if (demoRunning) return;
  if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
  const target = e.target as HTMLElement | null;
  const typing = target?.closest('textarea, input, select');
  if (cutscene.isOpen) {
    if (target?.closest('#sabotage-cutscene button') && (e.key === 'Enter' || e.code === 'Space')) return;
    if (typing) {
      if (e.key === 'Enter' && cutscene.isOathReady) {
        e.preventDefault();
        cutscene.finish();
      } else if (e.key === 'Escape') {
        (target as HTMLElement).blur();
      }
      return;
    }
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      if (cutscene.isOathReady) cutscene.finish();
      else cutscene.skipToOath();
    }
    return;
  }
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    if (overlays.some((o) => o.isOpen)) return;
    e.preventDefault();
    launch();
    return;
  }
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
    else if (state.selectedModule) selectModule(null);
    else if (state.screen !== 'lobby') setScreen('lobby');
    return;
  }
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (overlays.some((o) => o.isOpen)) {
    if (guide.isOpen && (k === '?' || k === 't')) guide.close();
    return;
  }
  if (k === '?' || k === 't') {
    e.preventDefault();
    guide.toggle();
    return;
  }
  if (e.key === ' ' || e.code === 'Space') {
    if (target?.closest('button')) return;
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
    if (isMissionUnlocked(step)) {
      loadMission(step);
      if (state.screen === 'map') setScreen('studio');
    }
  } else if (/^[1-5]$/.test(k)) {
    loadPreset(`ladder-grade-stats-${k}`);
  }
});

window.addEventListener('resize', () => {
  syncStageViewport();
  stage?.resize();
});

window.addEventListener('hardware:detached', (e) => {
  const d = (e as CustomEvent<{ kind: string }>).detail;
  showToast(t('ui.toast.unclipped', { name: t(`hardware.${d.kind}.label`) }));
  if (d.kind === 'paperclip') synth.clink();
  if (state.spec && !flight.trialSkin) applyProgressDelta(recordEvent(progress, { spec: state.spec, detachedHardware: true }), true);
});
window.addEventListener('hardware:attached', (e) => {
  const d = (e as CustomEvent<{ kind: string }>).detail;
  if (d.kind === 'hex_shield') synth.chime();
});

// 3D Pointer hover & click -> highlight & scroll to owning code lines in Studio!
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
    const activeSpec = state.stageSpec ?? state.spec;
    if (flight.mode !== 'workbench' || !activeSpec) return;
    if (Math.hypot(e.clientX - pointer.downX, e.clientY - pointer.downY) > 6 || performance.now() - pointer.downT > 400) return;
    if (!hovered || hoverSource !== '3d') {
      popover.close();
      selectModule(null);
      return;
    }
    hud.showTag(null, 0, 0);
    if (state.screen === 'studio') {
      // In Code Studio: clicking Nose / Wings / Tail immediately pins & scrolls to its owning code lines!
      selectModule(state.selectedModule === hovered ? null : hovered);
    } else if (state.screen === 'lobby' && activeSpec) {
      selectModule(hovered);
      popover.show(hovered, activeSpec, { x: e.clientX, y: e.clientY }, isPrologueActive() ? [] : moduleLines(activeSpec, hovered, state.facts).lines);
    }
  });
}

const labelText: LabelText = (m) => {
  const hit = labelCache.get(m);
  if (hit) return hit;
  const spec = (state.stageSpec ?? state.spec)!;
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
syncLangPill();
syncCourseLabels();
if (routeInit.route === 'academy') {
  if (routeInit.missionStep > 1) {
    progress.teacherUnlockAll = true;
    const entrySkinStep = Math.min(routeInit.missionStep, 5) as MissionDef['step'];
    progress.equippedSkin = skinForStageStep(entrySkinStep).id;
  }
  loadMission(routeInit.missionStep);
} else {
  loadPreset(state.presetId ?? 'royal-oop');
}
booted = true;
syncHangarPill();
setScreen(state.screen);
setExplode(state.explode);
syncAudioHud();

const ghostParam = params.get('ghost');
if (ghostParam) {
  const gp = getPreset(resolvePresetId(ghostParam) ?? '');
  if (gp) {
    const gs = buildSpec(gp.code, { language: gp.language });
    setGhost({ track: simulateFlight(gs), grade: gs.grade });
  }
}
if (demoBuild) setupWalkthrough();
if (autoLaunch) launch();
else if (!hasExplicitTarget) {
  state.prologueStep = 'off';
  startSabotageCutscene();
}

function setupWalkthrough(): void {
  const bar = document.createElement('div');
  bar.className = 'demo-controls';
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'ide-start-btn';
  button.dataset.i18n = 'demo.start';
  button.textContent = t('demo.start');
  bar.append(status, button);
  document.body.append(bar);
  const delay = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms));
  const finishFilm = async () => {
    while (!cutscene.isOathReady) await delay(100);
    await delay(900);
    cutscene.finish();
  };

  button.addEventListener('click', async () => {
    if (demoRunning) {
      location.reload();
      return;
    }
    demoRunning = true;
    const background = [...document.body.children].filter((el): el is HTMLElement =>
      el instanceof HTMLElement && el !== bar && !el.inert);
    let step = 1;
    try {
      for (const overlay of overlays) if (overlay.isOpen) overlay.close();
      background.forEach(el => { el.inert = true; });
      button.dataset.i18n = 'demo.stop';
      button.textContent = t('demo.stop');
      button.focus();
      status.textContent = t('demo.opening');
      synth.unlock();
      if (!cutscene.isOpening || progress.prologueDone) {
        if (cutscene.isOpen) cutscene.close();
        resetProgress();
        startSabotageCutscene();
      }
      cutscene.resumeAutoplayAudio();
      await finishFilm();
      for (const mission of MISSIONS) {
        step = mission.step;
        if (step > 1) {
          loadMission(step);
          setScreen('studio');
        }
        status.textContent = t('demo.sample', { stage: step });
        inspector.showPublicSample();
        await delay(850);
        if (step === 1) {
          await inspector.runPublicSample();
          await delay(1200);
        }
        for (let slot = 0; slot < MAX_MISSION_ASSISTS; slot++) {
          const charge = slot + 1;
          if (mission.quizKind === 'fill') {
            status.textContent = t('demo.fill', { stage: step, charge });
            inspector.fillQuizBlank(slot);
          } else {
            status.textContent = t('demo.assist', { stage: step, charge });
            inspector.showQuizHint(slot);
            await delay(600);
            applyMissionAssist(slot);
          }
          await delay(550);
        }
        if (mission.manualLine) {
          status.textContent = t('demo.fix', { stage: step });
          const line = manualFixLine(mission, state.code);
          if (!line) throw new Error('The remaining correction is missing');
          inspector.setCodeView('code');
          inspector.jumpTo(line);
          await delay(850);
          const lines = state.code.split('\n');
          lines[line - 1] = mission.solutionCode.split('\n')[line - 1]!;
          inspector.setCode(lines.join('\n'), mission.language);
          syncCode();
          inspector.jumpTo(line);
          await delay(750);
        }
        status.textContent = t('demo.practice', { stage: step });
        await inspector.runPublicSample();
        await delay(1000);
        status.textContent = t('demo.flight', { stage: step });
        await launchOwn();
        if (flight.mode === 'workbench') throw new Error('Submission did not start a flight');
        while (flight.mode !== 'landed') await delay(100);
        if (progress.missionStars[mission.id] !== 3) throw new Error('Flight did not earn three stars');
        status.textContent = t('demo.result', { stage: step });
        await delay(950);
      }
      status.textContent = t('demo.finale');
      if (!cutscene.isOpen) throw new Error('Finale did not open');
      await finishFilm();
      status.textContent = t('demo.done');
    } catch (error) {
      console.error(error);
      status.textContent = t('demo.failed', { stage: step });
    } finally {
      demoRunning = false;
      background.forEach(el => { el.inert = false; });
      button.dataset.i18n = 'demo.again';
      button.textContent = t('demo.again');
    }
  });
}

(window as unknown as Record<string, unknown>).__cg = {
  get stats() {
    return { ...(assembler?.stats ?? {}), render: stage?.info, arcs: stage?.arcs.active };
  },
  validate: () => (state.spec ? validateGeometry(buildGlider(state.spec.appearance)) : null),
  spec: () => state.spec,
  flight: () => ({ mode: flight.mode, t: flight.t, track: flight.track, ghost: flight.ghost?.track ?? null, trial: !!flight.trialSkin }),
  defaults: () => defaults,
  screen: () => state.screen,
  setScreen,
  route: () => state.route,
  mission: () => activeMission?.quizKind ? { id: activeMission.id, step: activeMission.step, quizKind: activeMission.quizKind } : activeMission,
  progress: () => progress,
  setRoute,
  loadMission,
  applyMissionAssist,
  launchPrologue,
  playSabotage: () => startSabotageCutscene(),
  playAscension: () => startAscensionCutscene(null),
  skipCutsceneToOath: () => cutscene.skipToOath(),
  cutsceneOpen: () => cutscene.isOpen,
  cutsceneOathReady: () => cutscene.isOathReady,
  prologueStep: () => state.prologueStep,
  pilotName: () => progress.pilotName,
  setPilotName: (n: string) => setPilotName(n, false),
  activeSkin: () => activeSkinOf(progress),
  equipSkin: (id: ArtifactSkinId) => selectArtifactSkin(id),
  setRealm: (step: StageRealmId | null) => {
    document.body.dataset.realm = step ? String(step) : '';
    stage?.setRealm(step);
    course?.setRealm(step);
  },
  toggleTeacherUnlock,
  recoveryPct: () => artifactRecoveryPct(progress),
  completePrologue: () => completePrologueAndStartGrowth(true),
  tutorialStep: () => inspector.currentTutorialStep,
  setCodeView: (v: 'pseudo' | 'code') => inspector.setCodeView(v),
  codeView: () => inspector.activeCodeView,
  selectModule,
  openHangar: () => hangarModal.open(),
  setCode: (code: string) => {
    inspector.setCode(code, state.language);
    rebuild(code, true);
  },
  lang: () => getLang(),
  setLang: (l: Lang) => setLang(l),
  exportSvg: () => (state.spec ? buildFoldSvg({ spec: state.spec, code: inspector.code, lang: getLang(), title: state.title, pilotName: progress.pilotName }) : ''),
  launch,
  launchTrial: () => launchTrial(screens.activeSkin),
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
      const elapsed = (now - flight.start) / 1000;
      const ft = demoRunning ? elapsed * 5 : freezeAt !== null ? freezeAt * tr.durationSec : elapsed;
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
        if (pointer.x >= r.left && pointer.x <= r.right && pointer.y >= r.top && pointer.y <= r.bottom) {
          next = assembler.pick(new Vector2(((pointer.x - r.left) / width) * 2 - 1, -((pointer.y - r.top) / height) * 2 + 1), stage.camera);
        }
      }
      stage.renderer.domElement.style.cursor = next ? 'pointer' : '';
      hoverModule(next, '3d', pointer.x, pointer.y);
    }
    assembler.tick(time, freeze ? 1 / 60 : dt);
    stage.render(time, dt, reducedMotion);
    const { width, height } = stage.viewport;
    const showExplodeCallouts =
      assembler.exploding &&
      flight.mode === 'workbench' &&
      (state.screen !== 'studio' || width >= 580);
    const labelInset = state.screen === 'lobby' ? LOBBY_INSET : state.screen === 'showroom' ? SHOWROOM_INSET : 0;
    hud.showLabels(showExplodeCallouts ? assembler.labels(stage.camera, width, height) : [], showExplodeCallouts, labelInset, width, height, labelText);
    if (state.screen === 'lobby' || state.screen === 'showroom' || flight.mode !== 'workbench') hud.setEq(synth.getEnergy());
  }
  frames++;
  if (frames === 6) document.documentElement.dataset.ready = '1';
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
