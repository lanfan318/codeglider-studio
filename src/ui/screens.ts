// Multi-screen game UI controllers:
// 1. LobbyScreen (`lobby`): Game title hub with hovering current glider, Pilot Passport, `▶ 开始`, Campaign Map, Code Studio & Skin Showroom cards.
// 2. CampaignMapScreen (`map`): Visual 6-stage Flight Academy route map with star progress & stage cards.
// 3. ShowroomScreen (`showroom`): Dedicated Legendary Skin Showcase with `🛸 试飞` (isolated from player progression).
// 4. WidgetController: Resizable & draggable top-right floating 3D glider companion widget inside the Code Studio, plus real-time Morph Evolution pills.
import { getLang, t } from '../i18n/index';
import { MISSIONS } from '../app/campaign';
import {
   activeSkinOf,
  ALL_COLLECTIBLES,
  ARTIFACT_SKINS,
  artifactRecoveryPct,
  isArtifactSkinUnlocked,
  progressPointsOf,
  rankOf,
  sanitizePilotName,
  skinForStageStep,
  totalStarsOf,
  type ArtifactSkinId,
  type ProgressState,
} from '../progression/index';
import type { DnaModule } from '../scene/assembler';
import { STAGE_REALMS } from '../scene/stageRealms';
import { aeroFor } from '../sim/flight';
import {
  buildShowroomSpec,
  orderedShowroomSkins,
  SHOWROOM_SKINS,
  skinUnlockProgress,
  type ShowroomSkin,
} from '../spec/showroom';
import type { OrigamiChimeraSpec } from '../spec/types';
import { variantLabel } from './inspector';

export type GameScreen = 'lobby' | 'map' | 'studio' | 'showroom';
export type PrologueStep = 'off' | 'name';

const RANDOM_NAMES_ZH = ['凌云子', '零Bug剑仙', '代码星君', '太虚架构师', '御风大能', '玄机道君'] as const;
const RANDOM_NAMES_EN = ['Archmage Ada', 'ZeroBug Sage', 'Lord Turing', 'Aether Weaver', 'Grandmaster Lin', 'Rune Architect'] as const;

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmtTip = (s: string): string => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');

const STAGE_ICONS = ['📎', '⟁', '▲', '◢◣', '🛡', '👑'] as const;
const STAGE_GATE_KEYS = [
  'dim.hygiene.name',
  'dim.naming.name',
  'dim.structure.name',
  'dim.modularity.name',
  'dim.guard.name',
  'dim.grade.name',
] as const;

export interface ScreenEvents {
  onNavigate(screen: GameScreen): void;
  onStartCurrent(): void;
  onConfirmPilotName(name: string): void;
  onEditPilotName(): void;
  onSelectArtifactSkin(skinId: ArtifactSkinId): void;
  onPlaySabotageAnim(): void;
  onPlayAscensionAnim(): void;
  onSkipPrologue(): void;
  onReplayPrologue(): void;
  onOpenLab(): void;
  onSelectMission(step: number): void;
  onToggleUnlockAll(): void;
  onOpenHangar(): void;
  onSelectSkin(skin: ShowroomSkin): void;
  onTrialFlySkin(skin: ShowroomSkin): void;
  onGoCraftSkin(skin: ShowroomSkin): void;
}

export class GameScreens {
  private readonly lobbyEl: HTMLElement;
  private readonly mapEl: HTMLElement;
  private readonly showroomEl: HTMLElement;
  private activeSkinId: string = SHOWROOM_SKINS[0]!.id;
  private lastSpec: OrigamiChimeraSpec | null = null;
  private lastTitle = '';
  private lastProgress: ProgressState | null = null;
  private lastRoute: 'lab' | 'academy' = 'lab';
  private lastStep = 1;
  private prologueStep: PrologueStep = 'off';
  private draftName = '';
  private rndIdx = 0;

  constructor(private readonly ev: ScreenEvents) {
    this.lobbyEl = document.getElementById('lobby-screen')!;
    this.mapEl = document.getElementById('map-screen')!;
    this.showroomEl = document.getElementById('showroom-screen')!;

    this.lobbyEl.addEventListener('input', (e) => {
      const inp = e.target as HTMLInputElement;
      if (inp.id === 'pilot-name-input') {
        this.draftName = inp.value;
      }
    });

    this.lobbyEl.addEventListener('submit', (e) => {
      if ((e.target as HTMLElement).classList.contains('soul-name-form')) {
        e.preventDefault();
        this.submitPilotName();
      }
    });

    this.lobbyEl.addEventListener('click', (e) => {
      const presetChip = (e.target as HTMLElement).closest<HTMLElement>('[data-pick-name]');
      if (presetChip) {
        const picked = presetChip.dataset.pickName ?? '';
        this.draftName = picked;
        const inp = this.lobbyEl.querySelector<HTMLInputElement>('#pilot-name-input');
        if (inp) {
          inp.value = picked;
          inp.focus();
        }
        return;
      }
      const skinBtn = (e.target as HTMLElement).closest<HTMLElement>('[data-equip-skin]');
      if (skinBtn) {
        this.ev.onSelectArtifactSkin(skinBtn.dataset.equipSkin as ArtifactSkinId);
        return;
      }
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!b) return;
      const act = b.dataset.act;
      if (act === 'random-name') {
        const pool = getLang() === 'zh' ? RANDOM_NAMES_ZH : RANDOM_NAMES_EN;
        const next = pool[this.rndIdx % pool.length]!;
        this.rndIdx++;
        this.draftName = next;
        const inp = this.lobbyEl.querySelector<HTMLInputElement>('#pilot-name-input');
        if (inp) {
          inp.value = next;
          inp.focus();
        }
      } else if (act === 'confirm-name') this.submitPilotName();
      else if (act === 'edit-name') this.ev.onEditPilotName();
      else if (act === 'play-sabotage') this.ev.onPlaySabotageAnim();
      else if (act === 'skip-prologue') this.ev.onSkipPrologue();
      else if (act === 'replay-prologue') this.ev.onReplayPrologue();
      else if (act === 'start-fly') this.ev.onStartCurrent();
      else if (act === 'go-map') this.ev.onNavigate('map');
      else if (act === 'go-studio') this.ev.onNavigate('studio');
      else if (act === 'go-lab') this.ev.onOpenLab();
      else if (act === 'go-showroom') this.ev.onNavigate('showroom');
      else if (act === 'go-hangar') this.ev.onOpenHangar();
    });

    this.mapEl.addEventListener('click', (e) => {
      const skinBtn = (e.target as HTMLElement).closest<HTMLElement>('[data-equip-skin]');
      if (skinBtn) {
        this.ev.onSelectArtifactSkin(skinBtn.dataset.equipSkin as ArtifactSkinId);
        return;
      }
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!b || b.disabled) return;
      if (b.dataset.act === 'back-lobby') this.ev.onNavigate('lobby');
      else if (b.dataset.act === 'edit-name') this.ev.onEditPilotName();
      else if (b.dataset.act === 'replay-prologue') this.ev.onReplayPrologue();
      else if (b.dataset.act === 'play-sabotage') this.ev.onPlaySabotageAnim();
      else if (b.dataset.act === 'play-ascension') this.ev.onPlayAscensionAnim();
      else if (b.dataset.act === 'toggle-unlock') this.ev.onToggleUnlockAll();
      else if (b.dataset.act === 'open-hangar') this.ev.onOpenHangar();
      else if (b.dataset.stage) this.ev.onSelectMission(Number(b.dataset.stage));
    });

    this.showroomEl.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act], [data-skin]');
      if (!b) return;
      if (b.dataset.skin) {
        const skin = SHOWROOM_SKINS.find((s) => s.id === b.dataset.skin);
        if (skin) {
          this.activeSkinId = skin.id;
          this.ev.onSelectSkin(skin);
          this.renderShowroom();
        }
        return;
      }
      const cur = this.activeSkin;
      if (b.dataset.act === 'back-lobby') this.ev.onNavigate('lobby');
      else if (b.dataset.act === 'trial-fly') this.ev.onTrialFlySkin(cur);
      else if (b.dataset.act === 'craft-skin') this.ev.onGoCraftSkin(cur);
    });
  }

  private submitPilotName(): void {
    const inp = this.lobbyEl.querySelector<HTMLInputElement>('#pilot-name-input');
    const raw = inp ? inp.value : this.draftName;
    const clean = sanitizePilotName(raw) || sanitizePilotName(this.lastProgress?.pilotName) || t('story.defaultName');
    this.draftName = clean;
    this.ev.onConfirmPilotName(clean);
  }

  get activeSkin(): ShowroomSkin {
    return SHOWROOM_SKINS.find((s) => s.id === this.activeSkinId) ?? SHOWROOM_SKINS[0]!;
  }

  sync(
    spec: OrigamiChimeraSpec,
    title: string,
    progress: ProgressState,
    route: 'lab' | 'academy',
    missionStep: number,
    prologueStep: PrologueStep = 'off',
  ): void {
    const prevStep = this.prologueStep;
    this.lastSpec = spec;
    this.lastTitle = title;
    this.lastProgress = progress;
    this.lastRoute = route;
    this.lastStep = missionStep;
    this.prologueStep = prologueStep;
    if (prologueStep === 'name' && prevStep !== 'name') {
      this.draftName = progress.pilotName;
    }
    this.renderVisible();
    if (prologueStep === 'name' && prevStep !== 'name') {
      requestAnimationFrame(() => {
        this.lobbyEl.querySelector<HTMLInputElement>('#pilot-name-input')?.focus();
      });
    }
  }

  relabel(): void {
    this.renderVisible();
  }

  private renderVisible(): void {
    if (!this.lobbyEl.hidden) this.renderLobby();
    if (!this.mapEl.hidden) this.renderMap();
    if (!this.showroomEl.hidden) this.renderShowroom();
  }

  private renderSkinBadges(prog: ProgressState): string {
    const cur = activeSkinOf(prog);
    return ARTIFACT_SKINS.map((sk) => {
      const unlocked = isArtifactSkinUnlocked(prog, sk.id);
      const active = cur === sk.id;
      const hiddenLocked = sk.hidden && !unlocked;
      const label = hiddenLocked ? t('skin.overdrive.mysteryShort') : t(sk.shortKey);
      const icon = hiddenLocked ? '❓' : sk.icon;
      const cls = `sk-pill tier-${sk.order}${unlocked ? ' unlocked' : ' locked'}${active ? ' active' : ''}${sk.hidden ? ' hidden-tier' : ''}`;
      return `<button type="button" class="${cls}" data-equip-skin="${sk.id}" title="${esc(t(sk.unlockRuleKey))}">
        <span class="sk-num">${sk.order}</span>
        <span>${icon} ${esc(label)}</span>
        ${active ? `<i class="sk-on">✓</i>` : !unlocked ? `<i class="sk-lk">🔒</i>` : ''}
      </button>`;
    }).join('');
  }

  private renderLobby(): void {
    const spec = this.lastSpec;
    const prog = this.lastProgress;
    if (!spec || !prog) return;
    const pilotName = prog.pilotName || t('story.defaultName');
    const recovery = artifactRecoveryPct(prog);

    // Act 1: Dead-Center Name Prompt Box (`prologueStep === 'name'`) -> Confirming IMMEDIATELY plays the Opening Story Cutscene!
    if (this.prologueStep === 'name') {
      this.lobbyEl.classList.add('center-prompt-mode');
      const presets = (getLang() === 'zh' ? RANDOM_NAMES_ZH : RANDOM_NAMES_EN).slice(0, 3);
      const chips = presets
        .map((n) => `<button type="button" class="sn-chip" data-pick-name="${esc(n)}">${esc(n)}</button>`)
        .join('');
      this.lobbyEl.innerHTML = `
        <div class="center-name-card">
          <div class="prologue-pill">✨ ${esc(t('story.pact.kicker'))}</div>
          <div class="cn-head">
            <h1>${esc(t('story.pact.title'))}</h1>
            <p class="cn-lead">${fmtTip(t('story.pact.lead'))}</p>
          </div>
          <form class="soul-name-form" novalidate>
            <label class="sn-label" for="pilot-name-input">${esc(t('story.pact.inputLabel'))}</label>
            <div class="sn-row">
              <input
                id="pilot-name-input"
                class="sn-input center-input"
                type="text"
                maxlength="16"
                autocomplete="off"
                spellcheck="false"
                placeholder="${esc(t('story.pact.placeholder'))}"
                value="${esc(this.draftName)}"
              />
              <button type="button" class="sn-dice" data-act="random-name" title="${esc(t('story.pact.randomTip'))}">🎲 ${esc(t('story.pact.randomBtn'))}</button>
            </div>
            <div class="sn-presets center-presets">
              <small>${esc(t('story.pact.quickPick'))}</small>
              ${chips}
            </div>
            <button type="submit" class="game-cta start prologue-cta" data-act="confirm-name">
              <span class="cta-main">🎬 ${esc(t('story.pact.confirmBtn'))}</span>
              <small>${esc(t('story.pact.confirmSub'))}</small>
            </button>
          </form>
          <button type="button" class="prologue-skip" data-act="skip-prologue">${esc(t('prologue.skip'))}</button>
        </div>`;
      return;
    }

    this.lobbyEl.classList.remove('center-prompt-mode');
    const rank = rankOf(prog);
    const stars = totalStarsOf(prog);
    const maxStars = MISSIONS.length * 3;
    const cleared = Object.values(prog.missionStars).filter((s) => s >= 1).length;
    const curSkin = ARTIFACT_SKINS.find((s) => s.id === activeSkinOf(prog)) ?? ARTIFACT_SKINS[0]!;
    const modeLabel =
      this.lastRoute === 'academy'
        ? `${t('mission.ui.stageTag', { n: this.lastStep })} · ${t(MISSIONS[this.lastStep - 1]?.titleKey ?? 'mission.m1.title')}`
        : `${t('route.lab.tab')} · ${this.lastTitle}`;

    const partsSummary = (['nose', 'wings', 'tail', 'paper'] as DnaModule[])
      .map((m) => {
        const raw =
          m === 'nose'
            ? spec.base.nose.variant
            : m === 'wings'
              ? spec.base.wings.variant
              : m === 'tail'
                ? spec.base.tail.variant
                : spec.base.paper.variant;
        return `<span>${esc(variantLabel(m, raw, spec))}</span>`;
      })
      .join('<i>·</i>');

    this.lobbyEl.innerHTML = `
      <div class="lobby-left">
        <div class="lobby-passport-row">
          <button type="button" class="lobby-passport" data-act="go-hangar">
            <span class="lp-icon">${rank.icon}</span>
            <div class="lp-meta">
              <small>${esc(t('hangar.rank.label'))} · 🗡 ${recovery}%</small>
              <b>${esc(pilotName)} · ${esc(t(rank.titleKey))}</b>
            </div>
            <div class="lp-pills">
              <span>🧩 ${prog.parts.length}/${ALL_COLLECTIBLES.length}</span>
              <span>★ ${stars}/${maxStars}</span>
            </div>
          </button>
          <button type="button" class="sn-icon-btn" data-act="edit-name" title="${esc(t('story.renameTip'))}">✎</button>
        </div>

        <div class="lobby-hero">
          <div class="lobby-kicker">${esc(t('lobby.kickerNamed', { name: pilotName }))}</div>
          <h1>CodeGlider</h1>
          <p class="lobby-tag">${esc(t('lobby.taglineNamed', { name: pilotName, pct: recovery }))}</p>
        </div>

        <div class="skin-evo-box">
          <div class="seb-head">
            <span>🎨 ${esc(t('skin.strip.title'))}</span>
            <small>${curSkin.icon} ${esc(t(curSkin.nameKey))}</small>
          </div>
          <div class="skin-evo-pills">${this.renderSkinBadges(prog)}</div>
        </div>

        <div class="lobby-craft">
          <div class="lc-top">
            <div class="seal" data-grade="${spec.grade}">${spec.grade}</div>
            <div class="lc-info">
              <small>${esc(t('lobby.currentPlane'))} · ${esc(t(curSkin.nameKey))}</small>
              <b>${esc(modeLabel)}</b>
              <div class="lc-parts">${partsSummary}</div>
            </div>
          </div>
          <div class="lc-actions">
            <button type="button" class="game-cta start" data-act="go-map">
              <span class="cta-main">🗺 ${esc(t('lobby.card.map.title'))}</span>
              <small>${esc(t('lobby.card.map.desc', { done: cleared, total: MISSIONS.length }))}</small>
            </button>
            <button type="button" class="game-cta secondary" data-act="go-studio">
              <span class="cta-main">🛠 ${esc(t('lobby.editPlane'))}</span>
              <small>${esc(t('lobby.editSub'))}</small>
            </button>
          </div>
        </div>

        <div class="lobby-modes">
          <button type="button" class="mode-card" data-act="start-fly">
            <span class="mc-icon">▶</span>
            <div class="mc-body">
              <b>${esc(t('game.start'))} · ${esc(t('lobby.startSub'))}</b>
              <small>${esc(modeLabel)}</small>
            </div>
            <span class="mc-go">→</span>
          </button>
          <button type="button" class="mode-card" data-act="go-showroom">
            <span class="mc-icon">🌌</span>
            <div class="mc-body">
              <b>${esc(t('lobby.card.showroom.title'))}</b>
              <small>${esc(t('lobby.card.showroom.desc'))}</small>
            </div>
            <span class="mc-go">→</span>
          </button>
          <button type="button" class="mode-card accent" data-act="replay-prologue">
            <span class="mc-icon">🎬</span>
            <div class="mc-body">
              <b>${esc(t('prologue.replayTitle'))}</b>
              <small>${esc(t('prologue.replayDesc'))}</small>
            </div>
            <span class="mc-badge">Pro-Max</span>
          </button>
        </div>
      </div>
      <div class="lobby-hint">🖱 ${esc(t('lobby.dragHint'))}</div>`;
  }

  private renderMap(): void {
    const prog = this.lastProgress;
    if (!prog) return;
    const stars = totalStarsOf(prog);
    const maxStars = MISSIONS.length * 3;
    const pts = progressPointsOf(prog);
    const rank = rankOf(prog);
    const pilotName = prog.pilotName || t('story.defaultName');
    const recovery = artifactRecoveryPct(prog);

    const cards = MISSIONS.map((m, idx) => {
      const s = prog.missionStars[m.id] ?? 0;
      const unlocked = m.step === 1 || prog.teacherUnlockAll || (prog.missionStars[MISSIONS[m.step - 2]!.id] ?? 0) >= 1;
      const active = this.lastRoute === 'academy' && this.lastStep === m.step;
      const starRow = [1, 2, 3].map((k) => `<i class="${k <= s ? 'lit' : ''}">${k <= s ? '★' : '☆'}</i>`).join('');
      const gateLabel = t(m.quizKind ? 'school.' + m.quizKind : STAGE_GATE_KEYS[idx] ?? 'dim.grade.name');
      const curseSub = m.examples ? '' : t(`story.stage${m.step}.sub`);
      const realm = STAGE_REALMS[m.step];
      const pairedSkin = skinForStageStep(m.step);
      const skinUnlocked = isArtifactSkinUnlocked(prog, pairedSkin.id);
      const skinLabel = pairedSkin.hidden && !skinUnlocked ? t('skin.overdrive.mysteryShort') : t(pairedSkin.shortKey);
      const skinIcon = pairedSkin.hidden && !skinUnlocked ? '❓' : pairedSkin.icon;
      return `<article class="map-node${unlocked ? ' unlocked' : ' locked'}${s > 0 ? ' cleared' : ''}${active ? ' current' : ''}" data-realm="${m.step}" style="--realm-a:${realm.uiAccent};--realm-b:${realm.uiAccent2}">
        <div class="mn-head">
          <span class="mn-step">${esc(t('mission.ui.stageTag', { n: m.step }))}</span>
          <span class="mn-gate">${STAGE_ICONS[idx] ?? '✦'} ${esc(gateLabel)}</span>
          <span class="mn-stars">${unlocked ? starRow : '🔒'}</span>
        </div>
        <div class="mn-realm">
          <div class="mn-realm-top">
            <b>${realm.icon} ${esc(t(realm.nameKey))}</b>
            <span class="mn-skin-pair${skinUnlocked ? ' on' : ''}">${skinIcon} ${esc(skinLabel)}</span>
          </div>
          <small>${esc(t(realm.envTagKey))}</small>
        </div>
        <h3>${esc(t(m.titleKey))}</h3>
        ${curseSub ? `<div class="mn-lore">${esc(curseSub)}</div>` : ''}
        <p>${fmtTip(t(m.storyKey))}</p>
        <div class="mn-foot">
          <small>${fmtTip(t(m.starTargetsKey[0]))}</small>
          <button type="button" class="mn-btn" data-stage="${m.step}"${unlocked ? '' : ' disabled'}>
            ${unlocked ? `🛠 ${esc(t('map.enterStage'))}` : `🔒 ${esc(t('map.locked'))}`}
          </button>
        </div>
      </article>`;
    }).join('');

    const evoBar = MISSIONS.map((m, idx) => {
      const s = prog.missionStars[m.id] ?? 0;
      const unlocked = m.step === 1 || prog.teacherUnlockAll || (prog.missionStars[MISSIONS[m.step - 2]!.id] ?? 0) >= 1;
      return `<div class="evo-node${s > 0 ? ' done' : unlocked ? ' cur' : ''}">
        <span>${STAGE_ICONS[idx]}</span>
        <b>${m.step}. ${esc(t(m.titleKey))}</b>
      </div>`;
    }).join('<i class="evo-arr">➔</i>');

    this.mapEl.innerHTML = `
      <div class="map-wrap">
        <header class="map-head">
          <button type="button" class="pill" data-act="back-lobby">← ${esc(t('nav.lobby'))}</button>
          <div class="map-title">
            <h2>🗺 ${esc(t(MISSIONS[0]?.quizKind ? 'school.quizTitle' : 'map.titleNamed', { name: pilotName }))}</h2>
            <small>${esc(t(MISSIONS[0]?.quizKind ? 'school.rules' : 'map.subtitleNamed', { name: pilotName }))}</small>
          </div>
          <div class="map-tools">
            <button type="button" class="pill" data-act="edit-name">✎ ${esc(pilotName)}</button>
            <button type="button" class="pill" data-act="play-sabotage">⚡ ${esc(t('cutscene.watchShort'))}</button>
            ${(prog.missionStars['m6-royal-master'] ?? 0) >= 1 || prog.teacherUnlockAll ? `<button type="button" class="pill on" data-act="play-ascension">🌌 ${esc(t('cutscene.ascensionShort'))}</button>` : ''}
            <button type="button" class="pill" data-act="replay-prologue">🎬 ${esc(t('prologue.replayShort'))}</button>
            <button type="button" class="pill" data-act="open-hangar">${rank.icon} ★ ${stars}/${maxStars} · ${pts} XP</button>
            <button type="button" class="pill${prog.teacherUnlockAll ? ' on' : ''}" data-act="toggle-unlock" title="${esc(t('mission.ui.teacherUnlock'))}">
              ${prog.teacherUnlockAll ? '🔓' : '🔒'} ${esc(t('map.instructor'))}
            </button>
          </div>
        </header>
        <div class="map-recovery-bar">
          <div class="mrb-info">
            <span>🗡 <b>${esc(t('map.recoveryTitle', { name: pilotName }))}</b></span>
            <small>${esc(t('map.recoveryHint'))}</small>
          </div>
          <div class="mrb-track"><i style="width:${recovery}%"></i></div>
          <b class="mrb-pct">${recovery}%</b>
          <div class="mrb-skins">${this.renderSkinBadges(prog)}</div>
        </div>
        <div class="map-evo-track">${evoBar}</div>
        <div class="map-grid">${cards}</div>
      </div>`;
  }

  private renderShowroom(): void {
    const prog = this.lastProgress;
    if (!prog) return;
    const cur = this.activeSkin;
    const spec = buildShowroomSpec(cur);
    const aero = aeroFor(spec);
    const unlock = skinUnlockProgress(spec, prog, cur.skinMode);

    const tabs = orderedShowroomSkins().map((sk) => {
      const sp = buildShowroomSpec(sk);
      const u = skinUnlockProgress(sp, prog, sk.skinMode);
      const on = sk.id === cur.id;
      const mysteryTitle = sk.hidden && !u.full && !on ? `❓ ${t('skin.overdrive.mysteryName')}` : t(sk.nameKey);
      return `<button type="button" class="sr-card tier-${sk.tier}${on ? ' on' : ''}${sk.hidden ? ' hidden-card' : ''}" data-skin="${sk.id}">
        <span class="sr-tier">${esc(t(sk.tierKey))}</span>
        <b>${esc(mysteryTitle)}</b>
        <small>${u.full ? `✓ ${esc(t('showroom.owned'))}` : sk.hidden ? `🌌 ${esc(t('skin.overdrive.previewTag'))}` : `🔒 ${esc(t('showroom.previewOnly'))}`}</small>
      </button>`;
    }).join('');

    const modList = (['nose', 'wings', 'tail', 'paper', 'aeroFx'] as DnaModule[])
      .map((m) => {
        const raw =
          m === 'nose'
            ? spec.base.nose.variant
            : m === 'wings'
              ? spec.base.wings.variant
              : m === 'tail'
                ? spec.base.tail.variant
                : m === 'paper'
                  ? spec.base.paper.variant
                  : spec.base.aeroFx.trailStyle;
        return `<div class="sr-mod"><small>${esc(t(`module.${m}.name`))}</small><b>${esc(variantLabel(m, raw, spec))}</b></div>`;
      })
      .join('');

    const gearBadges = spec.base.hardware.items
      .map((i) => `<span class="sr-gear ${i.polarity > 0 ? 'pos' : 'neg'}">${esc(t(i.labelKey))}${i.count > 1 ? ` ×${i.count}` : ''}</span>`)
      .join('');

    this.showroomEl.innerHTML = `
      <aside class="sr-panel">
        <div class="sr-top">
          <button type="button" class="pill" data-act="back-lobby">← ${esc(t('nav.lobby'))}</button>
          <span class="sr-mode-tag">✨ ${esc(t('showroom.badge'))}</span>
        </div>
        <div class="sr-hero tier-${cur.tier}">
          <div class="sr-hero-head">
            <span class="sr-tier-pill">${esc(t(cur.tierKey))}</span>
            <span class="sr-own">${unlock.full ? `✓ ${esc(t('showroom.owned'))}` : `🔒 ${esc(t('showroom.previewOnly'))}`}</span>
          </div>
          <h2>${esc(t(cur.nameKey))}</h2>
          <p>${esc(t(cur.taglineKey))}</p>
          <div class="sr-aero">
            <div><small>${esc(t('showroom.stat.grade'))}</small><b>${spec.grade} (${spec.total.toFixed(0)})</b></div>
            <div><small>${esc(t('showroom.stat.ld'))}</small><b>${aero.ld.toFixed(1)}</b></div>
            <div><small>${esc(t('showroom.stat.scale'))}</small><b>${spec.base.aeroFx.scale}</b></div>
          </div>
          <div class="sr-mods">${modList}</div>
          ${gearBadges ? `<div class="sr-gears">${gearBadges}</div>` : ''}
          <div class="sr-recipe">
            <small>🧬 ${esc(t('showroom.howToUnlock'))}</small>
            <p>${fmtTip(t(cur.unlockWayKey))}</p>
          </div>
          <div class="sr-actions">
            <button type="button" class="game-cta trial" data-act="trial-fly">
              <span class="cta-main">🛸 ${esc(t('game.trial'))}</span>
              <small>${esc(t('showroom.trialSub'))}</small>
            </button>
            <button type="button" class="game-cta secondary" data-act="craft-skin">
              <span class="cta-main">🛠 ${esc(t('showroom.goCraft'))}</span>
            </button>
          </div>
        </div>
      </aside>
      <div class="sr-strip" role="tablist" aria-label="Legendary Skins">${tabs}</div>`;
  }
}

// ------------------------------------------------------------------ Top-right frameless floating 3D glider & Upgrade Ceremony controller

export interface WidgetEvents {
  onResize(): void;
  onUpgrade?(): void;
  getPilotName?(): string;
}

const GRADE_RANK: Record<string, number> = { F: 0, D: 1, C: 2, B: 3, A: 4, S: 5 };
const NOSE_RANK: Record<string, number> = { crushed: 0, blunt: 1, ogive: 2, needle: 3 };
const WING_RANK: Record<string, number> = { ragged_scrap: 0, fractal_batwing: 2, supersonic_dart: 2, royal_glider: 3 };
const TAIL_RANK: Record<string, number> = { torn_tail: 0, single_fin: 1, vortex_canard: 2, twin_fin: 3 };
const PAPER_RANK: Record<string, number> = { graph_scrap: 0, cobalt_blueprint: 2, obsidian_copper: 2, ivory_gold: 3 };

export class WidgetController {
  private readonly shell: HTMLElement;
  private readonly diffEl: HTMLElement;
  private width = 356;
  private height = 248;
  private offsetX = 0;
  private offsetY = 0;
  private diffTimer = 0;
  private prevSnapshot: {
    grade: string;
    total: number;
    nose: string;
    wings: string;
    tail: string;
    paper: string;
    clips: number;
    shield: boolean;
    crest: boolean;
    pod: boolean;
  } | null = null;

  constructor(private readonly ev: WidgetEvents) {
    this.shell = document.getElementById('stage-shell')!;
    this.diffEl = document.getElementById('widget-diff')!;
    this.applyGeometry();
    this.bindResizeAndDrag();
  }

  get size(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  applyGeometry(): void {
    this.shell.style.setProperty('--wg-w', `${Math.round(this.width)}px`);
    this.shell.style.setProperty('--wg-h', `${Math.round(this.height)}px`);
    this.shell.style.setProperty('--wg-dx', `${Math.round(this.offsetX)}px`);
    this.shell.style.setProperty('--wg-dy', `${Math.round(this.offsetY)}px`);
  }

  setSelectedPart(_m: DnaModule | null, _spec: OrigamiChimeraSpec | null): void {
    // Kept clean & frameless: selected module details live directly inside the sidebar's expanded module card and part-link bar.
  }

  /** Resets baseline snapshot when loading a brand-new file/stage so only real edits/assists trigger the Upgrade Ceremony. */
  resetBaseline(spec: OrigamiChimeraSpec): void {
    this.prevSnapshot = this.snapOf(spec);
    this.diffEl.hidden = true;
  }

  /** Detects genuine module/gear/grade upgrades, fires the 3D Barrel-Roll Ceremony, and displays a transient Upgrade Emblem. */
  notifyEdit(spec: OrigamiChimeraSpec, forceCeremony = false): void {
    const next = this.snapOf(spec);
    const prev = this.prevSnapshot;
    this.prevSnapshot = next;
    if (!prev) return;

    const upgrades: string[] = [];
    if ((NOSE_RANK[next.nose] ?? 0) > (NOSE_RANK[prev.nose] ?? 0)) {
      upgrades.push(`▲ ${t(`module.nose.${prev.nose}.name`)} ➔ ${t(`module.nose.${next.nose}.name`)}`);
    }
    if ((WING_RANK[next.wings] ?? 0) > (WING_RANK[prev.wings] ?? 0)) {
      upgrades.push(`◢◣ ${t(`module.wings.${prev.wings}.name`)} ➔ ${t(`module.wings.${next.wings}.name`)}`);
    }
    if ((TAIL_RANK[next.tail] ?? 0) > (TAIL_RANK[prev.tail] ?? 0)) {
      upgrades.push(`⟁ ${t(`module.tail.${prev.tail}.name`)} ➔ ${t(`module.tail.${next.tail}.name`)}`);
    }
    if ((PAPER_RANK[next.paper] ?? 0) > (PAPER_RANK[prev.paper] ?? 0)) {
      upgrades.push(`▤ ${t(`module.paper.${prev.paper}.name`)} ➔ ${t(`module.paper.${next.paper}.name`)}`);
    }
    if (next.clips < prev.clips) {
      upgrades.push(`📎 −${prev.clips - next.clips} ${t('hardware.paperclip.label')}`);
    }
    if (next.shield && !prev.shield) upgrades.push(`🛡 +${t('hardware.hex_shield.label')}`);
    if (next.crest && !prev.crest) upgrades.push(`👑 +${t('hardware.gold_crest.label')}`);
    if (next.pod && !prev.pod) upgrades.push(`🚀 +${t('hardware.fuel_pod.label')}`);
    if ((GRADE_RANK[next.grade] ?? 0) > (GRADE_RANK[prev.grade] ?? 0)) {
      upgrades.push(`🏆 ${prev.grade} ➔ ${next.grade}`);
    }
    if (!upgrades.length && forceCeremony && next.total > prev.total) {
      upgrades.push(`✨ +${Math.max(1, Math.round(next.total - prev.total))} pts`);
    }

    if (!upgrades.length) return;
    this.ev.onUpgrade?.();
    const pname = this.ev.getPilotName?.().trim() ?? '';
    const kicker = pname ? t('upgrade.bannerTitleNamed', { name: pname }) : t('upgrade.bannerTitle');
    this.diffEl.innerHTML = `
      <div class="up-badge">
        <span class="up-kicker">✨ ${esc(kicker)}</span>
        <div class="up-items">${upgrades.slice(0, 3).map((c) => `<span>${esc(c)}</span>`).join('')}</div>
      </div>`;
    this.diffEl.hidden = false;
    this.diffEl.classList.remove('pop');
    void this.diffEl.offsetWidth;
    this.diffEl.classList.add('pop');
    window.clearTimeout(this.diffTimer);
    this.diffTimer = window.setTimeout(() => {
      this.diffEl.hidden = true;
    }, 3400);
  }

  private snapOf(spec: OrigamiChimeraSpec) {
    const hw = spec.base.hardware.items;
    return {
      grade: spec.grade,
      total: spec.total,
      nose: spec.base.nose.variant,
      wings: spec.base.wings.variant,
      tail: spec.base.tail.variant,
      paper: spec.base.paper.variant,
      clips: hw.filter((i) => i.kind === 'paperclip').reduce((a, i) => a + i.count, 0),
      shield: hw.some((i) => i.kind === 'hex_shield'),
      crest: hw.some((i) => i.kind === 'gold_crest'),
      pod: hw.some((i) => i.kind === 'fuel_pod'),
    };
  }

  private bindResizeAndDrag(): void {
    const startDrag = (e: PointerEvent, mode: 'left' | 'bottom' | 'corner'): void => {
      if (document.body.dataset.screen !== 'studio' || document.body.dataset.flight !== 'workbench') return;
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const startY = e.clientY;
      const w0 = this.width;
      const h0 = this.height;
      this.shell.classList.add('resizing');

      const onMove = (ev: PointerEvent): void => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        const maxW = Math.max(300, window.innerWidth - 140);
        const maxH = Math.max(200, window.innerHeight - 120);
        if (mode === 'left' || mode === 'corner') {
          this.width = Math.min(maxW, Math.max(220, w0 - dx));
        }
        if (mode === 'bottom' || mode === 'corner') {
          this.height = Math.min(maxH, Math.max(160, h0 + dy));
        }
        this.applyGeometry();
        this.ev.onResize();
      };
      const onUp = (): void => {
        this.shell.classList.remove('resizing');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    };

    for (const handle of this.shell.querySelectorAll<HTMLElement>('[data-resize]')) {
      handle.addEventListener('pointerdown', (e) => {
        startDrag(e, handle.dataset.resize as 'left' | 'bottom' | 'corner');
      });
    }
  }
}
