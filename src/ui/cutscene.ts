// Cinematic 4-Scene Opening Story Animation (`SabotageCutscene`):
// Triggered IMMEDIATELY after the player enters their name in the center prompt box!
// Scene 1 (0.0–2.2s): Past-Life Peak — `{name}` soaring on Tier 3 Royal Gold `Pro-Max-Ultra`
// Scene 2 (2.2–4.3s): Villain Ambush — Lord Spaghetti injects 6 bad-code curses; 3D glider explodes & shield shatters
// Scene 3 (4.3–6.0s): White-Model Rebirth — Morphs live into Tier 1 stark White-Model Paper Plane + 3+1 skin roadmap
// Scene 4 (6.0s+):    Interactive Oath CTA — Begin restoring the paper airplane (with custom MP4/WebM video support)
import { t } from '../i18n/index';
import { defaults } from '../app/campaign';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmtTip = (s: string): string => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');

const IDB_NAME = 'cg.cutsceneMedia.v1';
const IDB_STORE = 'videos';
const IDB_KEY = 'sabotage';
/** Offline builds embed both films so that a single HTML also contains the finale. */
const BUILTIN_FAIL_VIDEO_SRC = __OPENING_FILM__;
const BUILTIN_WIN_VIDEO_SRC = __FINALE_FILM__;

export type CutsceneMode = 'tribulation_fail' | 'ascension_win';

async function saveVideoBlob(blob: Blob): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
      };
      req.onsuccess = () => {
        const tx = req.result.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(blob, IDB_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function loadVideoBlob(): Promise<Blob | null> {
  if (typeof indexedDB === 'undefined') return null;
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
      };
      req.onsuccess = () => {
        const tx = req.result.transaction(IDB_STORE, 'readonly');
        const getReq = tx.objectStore(IDB_STORE).get(IDB_KEY);
        getReq.onsuccess = () => resolve(getReq.result instanceof Blob ? getReq.result : null);
        getReq.onerror = () => resolve(null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function clearVideoBlob(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onsuccess = () => {
        const tx = req.result.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(IDB_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export interface CutsceneCallbacks {
  /** Fired at 0.0s in Opening mode: displays Royal Gold `Pro-Max-Ultra` soaring into the Heavenly Tribulation. */
  onPreparePeak(): void;
  /** Fired at 0.0s in Ascension Finale mode: showcases transcendent `Celestial Overdrive ∞` for Stage 6 victory! */
  onPrepareAscension?(): void;
  /** Per-frame hook during Scene 1 so the 3D glider banks/glides dynamically like an anime aerial shot! */
  onPeakMotion?(sec: number): void;
  /** Fired at Scene 2: Heavenly Tribulation lightning strikes! Triggers 3D camera shake & burst. */
  onSabotageStrike(): void;
  /** Fired at Scene 3 (Opening mode): Collapses & morphs live on the 3D stage into Tier 1 Stark White-Model Paper Glider! */
  onDegradeToWhiteModel(): void;
  /** Fired at Scene 3 (Ascension mode): Awakens transcendent `Celestial Overdrive ∞` live on stage! */
  onAscendAwaken?(): void;
  /** Fired at Scene 4: Oath / Ascension chord plays & CTA unlocks. */
  onRebornOath(): void;
  /** Player clicks opening `🛠️ 开始重修纸飞机 →` (optionally updating pilotName & jumping straight to Map). */
  onComplete(pilotName?: string, goToMap?: boolean): void;
  /** Player clicks ascension finale `🌌 驾驭太虚星穹继续翱翔 →`. */
  onAscensionComplete?(): void;
}

interface Shard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  size: number;
  gold: boolean;
}

const CURSE_SNIPPETS = [
  'while True:',
  'eval(curse_payload)',
  'except: pass',
  'from chaos import *',
  'def doStuff(a, b, list):',
  'if x: if y: if z: if w:',
] as const;

export class SabotageCutscene {
  readonly root: HTMLElement;
  private readonly videoEl: HTMLVideoElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly topHud: HTMLElement;
  private readonly subBox: HTMLElement;
  private readonly oathCard: HTMLElement;
  private readonly fileInput: HTMLInputElement;

  private active = false;
  private autoplayMuted = false;
  private mode: CutsceneMode = 'tribulation_fail';
  private pilotName = '';
  private raf = 0;
  private startMs = 0;
  private elapsed = 0;
  private firedStrike = false;
  private firedMorph = false;
  private firedOath = false;
  private captionsOn = false;
  private customVideoUrl: string | null = null;
  private preferBuiltin3d = false;
  private builtinFailFailed = false;
  private builtinWinFailed = false;
  private activeVideoKind: 'none' | 'builtin' | 'custom' = 'none';
  private shards: Shard[] = [];
  private lastBeat = -1;

  private static readonly T_STRIKE = 2.2;
  private static readonly T_MORPH = 4.3;
  private static readonly T_OATH = 6.0;
  private static readonly V_FAIL_STRIKE = 2.8;
  private static readonly V_FAIL_MORPH = 6.6;
  private static readonly V_WIN_STRIKE = 2.9;
  private static readonly V_WIN_MORPH = 6.1;
  private static readonly V_OATH = 9.85;

  constructor(private readonly cb: CutsceneCallbacks) {
    this.root = document.createElement('section');
    this.root.id = 'sabotage-cutscene';
    this.root.className = 'sabotage-cutscene';
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Opening Story Cutscene');

    this.videoEl = document.createElement('video');
    this.videoEl.className = 'cs-video';
    this.videoEl.playsInline = true;
    this.videoEl.preload = 'auto';
    this.videoEl.hidden = true;

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'cs-canvas';
    this.ctx = this.canvas.getContext('2d')!;

    this.topHud = document.createElement('div');
    this.topHud.className = 'cs-top-bar';

    this.subBox = document.createElement('div');
    this.subBox.className = 'cs-subtitles';

    this.oathCard = document.createElement('div');
    this.oathCard.className = 'cs-oath-wrap';
    this.oathCard.hidden = true;

    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file';
    this.fileInput.accept = 'video/mp4,video/webm,video/*';
    this.fileInput.hidden = true;

    this.root.append(this.videoEl, this.canvas, this.topHud, this.subBox, this.oathCard, this.fileInput);
    document.body.appendChild(this.root);

    this.root.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const b = target.closest<HTMLButtonElement>('button[data-cact]');
      if (!b) {
        // Clicking anywhere on the muted autoplaying opening video unmutes full cinema audio immediately!
        if (this.isVideoMode && !this.firedOath && this.videoEl.muted && !target.closest('.cs-oath-card, .cs-sub-card')) {
          this.videoEl.muted = false;
          if (this.videoEl.paused) void this.videoEl.play().catch(() => {});
          this.renderTopHud();
        }
        return;
      }
      const act = b.dataset.cact;
      if (act === 'skip-anim') this.skipToOath();
      else if (act === 'begin') this.finish(false);
      else if (act === 'begin-map') this.finish(true);
      else if (act === 'replay') this.play(this.pilotName, this.mode);
      else if (act === 'load-video') this.fileInput.click();
      else if (act === 'captions') {
        this.captionsOn = !this.captionsOn;
        this.subBox.hidden = !this.captionsOn;
        b.setAttribute('aria-pressed', String(this.captionsOn));
      }
      else if (act === 'clear-video') void this.removeCustomVideo();
      else if (act === 'use-3d') {
        this.preferBuiltin3d = true;
        if (this.active) this.play(this.pilotName, this.mode);
      } else if (act === 'use-flow') {
        this.preferBuiltin3d = false;
        if (this.mode === 'ascension_win') this.builtinWinFailed = false;
        else this.builtinFailFailed = false;
        if (this.active) this.play(this.pilotName, this.mode);
      } else if (act === 'toggle-mute') {
        this.autoplayMuted = false;
        this.videoEl.muted = !this.videoEl.muted;
        if (!this.videoEl.muted && this.videoEl.paused && this.active && !this.firedOath) {
          void this.videoEl.play().catch(() => {});
        }
        this.renderTopHud();
      }
    });

    this.fileInput.addEventListener('change', () => {
      const f = this.fileInput.files?.[0];
      if (f) void this.attachCustomVideo(f);
      this.fileInput.value = '';
    });

    this.videoEl.addEventListener('ended', () => {
      if (this.active && !this.firedOath) this.skipToOath();
    });

    this.videoEl.addEventListener('error', () => {
      // Standalone offline single-file HTML without companion MP4: fall back cleanly to built-in 3D WebGL cutscene.
      if (this.activeVideoKind === 'builtin') {
        if (this.mode === 'ascension_win') this.builtinWinFailed = true;
        else this.builtinFailFailed = true;
        this.activeVideoKind = 'none';
        this.root.classList.remove('model-film');
        this.videoEl.pause();
        this.videoEl.hidden = true;
        this.videoEl.classList.remove('fading');
        if (this.active) {
          this.startMs = performance.now();
          this.subBox.hidden = this.firedOath;
          this.lastBeat = -1;
          this.renderTopHud();
        }
      }
    });

    window.addEventListener('resize', () => {
      if (this.active) this.resizeCanvas();
    });

    void this.restoreSavedVideo();
  }

  get isOpen(): boolean {
    return this.active;
  }

  get isOpening(): boolean {
    return this.active && this.mode === 'tribulation_fail';
  }

  resumeAutoplayAudio(): void {
    if (this.autoplayMuted && this.isVideoMode && !this.firedOath) {
      this.videoEl.muted = false;
      this.autoplayMuted = false;
      this.renderTopHud();
    }
  }

  get isOathReady(): boolean {
    return this.active && this.firedOath;
  }

  get isVideoMode(): boolean {
    return this.activeVideoKind !== 'none' && !this.videoEl.hidden;
  }

  get isVideoAudioActive(): boolean {
    return this.isVideoMode && !this.videoEl.muted;
  }

  private async restoreSavedVideo(): Promise<void> {
    const blob = await loadVideoBlob();
    if (blob) {
      this.customVideoUrl = URL.createObjectURL(blob);
    }
  }

  private async attachCustomVideo(file: File): Promise<void> {
    await saveVideoBlob(file);
    if (this.customVideoUrl) URL.revokeObjectURL(this.customVideoUrl);
    this.customVideoUrl = URL.createObjectURL(file);
    if (this.active) this.play(this.pilotName);
  }

  private async removeCustomVideo(): Promise<void> {
    await clearVideoBlob();
    if (this.customVideoUrl) {
      URL.revokeObjectURL(this.customVideoUrl);
      this.customVideoUrl = null;
    }
    this.videoEl.pause();
    this.videoEl.removeAttribute('src');
    this.videoEl.hidden = true;
    if (this.active) this.play(this.pilotName);
  }

  private displayName(): string {
    return this.pilotName.trim() || t('story.defaultName');
  }

  play(pilotName: string, mode: CutsceneMode = 'tribulation_fail'): void {
    this.pilotName = pilotName;
    this.mode = mode;
    this.active = true;
    this.autoplayMuted = false;
    this.firedStrike = false;
    this.firedMorph = false;
    this.firedOath = false;
    this.lastBeat = -1;
    this.elapsed = 0;
    this.shards = [];
    this.oathCard.hidden = true;
    this.subBox.hidden = false;
    this.root.hidden = false;
    this.root.classList.remove('clear-sky');
    document.body.dataset.cutscene = 'active';
    this.resizeCanvas();

    const isAscend = mode === 'ascension_win';
    const wantCustom = !!this.customVideoUrl && !isAscend;
    const builtinFailed = isAscend ? this.builtinWinFailed : this.builtinFailFailed;
    const wantBuiltin = !wantCustom && !this.preferBuiltin3d && !builtinFailed;
    const builtinSrc = isAscend ? BUILTIN_WIN_VIDEO_SRC : BUILTIN_FAIL_VIDEO_SRC;
    const videoSrc = wantCustom ? this.customVideoUrl : wantBuiltin ? builtinSrc : null;
    this.activeVideoKind = wantCustom ? 'custom' : wantBuiltin ? 'builtin' : 'none';
    this.root.classList.toggle('model-film', wantBuiltin && !isAscend);
    this.subBox.hidden = wantBuiltin && !isAscend && !this.captionsOn;

    if (videoSrc) {
      this.videoEl.classList.remove('fading');
      this.videoEl.hidden = false;
      this.videoEl.muted = false;
      if (this.videoEl.getAttribute('src') !== videoSrc) {
        this.videoEl.src = videoSrc;
      }
      this.videoEl.currentTime = 0;
      const p = this.videoEl.play();
      if (p) {
        void p.catch(() => {
          // If browser blocks unmuted autoplay, gracefully fall back to muted playback so the video never stalls.
          if (!this.active || this.firedOath || this.activeVideoKind === 'none' || this.videoEl.getAttribute('src') !== videoSrc) return;
          this.videoEl.muted = true;
          this.autoplayMuted = true;
          this.renderTopHud();
          void this.videoEl.play().catch(() => {});
        });
      }
    } else {
      this.videoEl.pause();
      this.videoEl.hidden = true;
      this.videoEl.classList.remove('fading');
    }

    if (isAscend) {
      if (this.cb.onPrepareAscension) this.cb.onPrepareAscension();
      else this.cb.onPreparePeak();
    } else {
      this.cb.onPreparePeak();
    }
    this.renderTopHud();

    cancelAnimationFrame(this.raf);
    this.startMs = performance.now();
    const tick = (now: number): void => {
      if (!this.active) return;
      const useVideoClock = this.isVideoMode && !this.videoEl.paused && this.videoEl.currentTime > 0.02;
      this.elapsed = useVideoClock ? this.videoEl.currentTime : (now - this.startMs) / 1000;
      this.stepTimeline(this.elapsed);
      if (!this.root.classList.contains('model-film')) this.drawVfx(this.elapsed);
      if (!this.firedOath) this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  skipToOath(): void {
    if (!this.active || this.firedOath) return;
    cancelAnimationFrame(this.raf);
    this.firedStrike = true;
    if (!this.firedMorph) {
      this.firedMorph = true;
      if (this.mode === 'ascension_win') this.cb.onAscendAwaken?.();
      else this.cb.onDegradeToWhiteModel();
    }
    this.firedOath = true;
    this.root.classList.add('clear-sky');
    if (this.isVideoMode) {
      this.videoEl.pause();
      const holdSky = this.root.classList.contains('model-film') && !document.querySelector('#stage canvas');
      this.videoEl.classList.toggle('fading', !holdSky);
      if (holdSky) {
        const seekEnd = () => {
          if (this.active && this.firedOath && Number.isFinite(this.videoEl.duration))
            this.videoEl.currentTime = Math.max(0, this.videoEl.duration - 0.05);
        };
        if (this.videoEl.readyState >= 1) seekEnd();
        else this.videoEl.addEventListener('loadedmetadata', seekEnd, { once: true });
      }
    }
    this.cb.onRebornOath();
    this.showOathCard();
    this.renderTopHud();
  }

  finish(goToMap = false): void {
    if (!this.active) return;
    const inp = this.oathCard.querySelector<HTMLInputElement>('#cutscene-pilot-input');
    const typed = inp?.value.trim();
    if (typed) this.pilotName = typed;
    const finishedMode = this.mode;
    const finalName = this.pilotName.trim() || undefined;
    this.close();
    if (finishedMode === 'ascension_win') {
      this.cb.onAscensionComplete?.();
    } else {
      this.cb.onComplete(finalName, goToMap);
    }
  }

  close(): void {
    this.active = false;
    cancelAnimationFrame(this.raf);
    this.videoEl.pause();
    this.root.hidden = true;
    delete document.body.dataset.cutscene;
  }

  relabel(): void {
    if (!this.active) return;
    this.lastBeat = -1;
    this.renderTopHud();
    if (this.firedOath) this.showOathCard();
    else this.updateSubtitles(this.elapsed);
  }

  private resizeCanvas(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private spawnShieldShards(): void {
    const cx = window.innerWidth * 0.5;
    const cy = window.innerHeight * 0.45;
    this.shards = [];
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2 + (i % 3) * 0.14;
      const sp = 145 + (i % 5) * 70;
      this.shards.push({
        x: cx + Math.cos(a) * 26,
        y: cy + Math.sin(a) * 18,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 48,
        rot: a,
        vr: (i % 2 === 0 ? 1 : -1) * (3 + (i % 4)),
        size: 7 + (i % 4) * 3.5,
        gold: i % 3 !== 0,
      });
    }
  }

  private beatThresholds(): { tStrike: number; tMorph: number } {
    if (!this.isVideoMode) {
      return { tStrike: SabotageCutscene.T_STRIKE, tMorph: SabotageCutscene.T_MORPH };
    }
    if (this.mode === 'ascension_win') {
      return { tStrike: SabotageCutscene.V_WIN_STRIKE, tMorph: SabotageCutscene.V_WIN_MORPH };
    }
    if (this.activeVideoKind === 'builtin') return { tStrike: 5.5, tMorph: 10.8 };
    return { tStrike: SabotageCutscene.V_FAIL_STRIKE, tMorph: SabotageCutscene.V_FAIL_MORPH };
  }

  private stepTimeline(sec: number): void {
    const hasVideo = this.isVideoMode;
    const isAscend = this.mode === 'ascension_win';
    const { tStrike, tMorph } = this.beatThresholds();
    if (sec < tStrike && !hasVideo) {
      this.cb.onPeakMotion?.(sec);
    }
    if (sec >= tStrike && !this.firedStrike) {
      this.firedStrike = true;
      if (!isAscend) {
        this.cb.onSabotageStrike();
        if (!hasVideo) this.spawnShieldShards();
      }
    }
    if (sec >= tMorph && !this.firedMorph) {
      this.firedMorph = true;
      this.root.classList.add('clear-sky');
      if (isAscend) this.cb.onAscendAwaken?.();
      else this.cb.onDegradeToWhiteModel();
    }
    const oathTrigger =
      hasVideo && Number.isFinite(this.videoEl.duration) && this.videoEl.duration > 2
        ? Math.min(20, Math.max(SabotageCutscene.T_OATH, this.videoEl.duration - 0.14))
        : hasVideo
          ? SabotageCutscene.V_OATH
          : SabotageCutscene.T_OATH;

    if (sec >= oathTrigger && !this.firedOath) this.skipToOath();
    if (!this.firedOath) {
      this.updateSubtitles(sec);
    }
  }

  private renderTopHud(): void {
    const name = this.displayName();
    const isAscend = this.mode === 'ascension_win';
    const modeTag =
      this.activeVideoKind === 'custom'
        ? `<span class="cs-mode-tag custom">🎞 ${esc(t('cutscene.customActive'))}</span>`
        : this.activeVideoKind === 'builtin'
          ? `<span class="cs-mode-tag custom">${isAscend ? `🌌 ${esc(t('cutscene.ascensionActive'))}` : esc(t('cutscene.filmTitle'))}</span>`
          : `<span class="cs-mode-tag">${isAscend ? `🌌 ${esc(t('cutscene.ascend.kicker', { name }))}` : `⚡ ${esc(t('cutscene.kicker', { name }))}`}</span>`;
    const muteBtn =
      this.isVideoMode && !this.firedOath
        ? `<button type="button" class="cs-skip-btn cs-mute-btn${this.videoEl.muted ? ' sound-cta' : ''}" data-cact="toggle-mute">${esc(t(this.videoEl.muted ? 'cutscene.unmute' : 'cutscene.mute'))}</button>`
        : '';
    const skipBtn = !this.firedOath
      ? `<button type="button" class="cs-skip-btn" data-cact="skip-anim">${esc(t('cutscene.skipAnim'))} ⏭</button>`
      : '';
    const captions = this.root.classList.contains('model-film') && !this.firedOath
      ? `<button type="button" class="cs-skip-btn" data-cact="captions" aria-pressed="${this.captionsOn}">${esc(t('cutscene.captions'))}</button>`
      : '';
    this.topHud.innerHTML = `${modeTag}<div class="cs-top-actions">${captions}${muteBtn}${skipBtn}</div>`;
  }

  private renderSkinRoadmap(extraClass = '', ascended = false): string {
    return `<div class="cs-skin-roadmap ${extraClass}">
      <span class="${ascended ? '' : 'cur'}">📄 ① ${esc(t('skin.white.short'))}</span><i>➔</i>
      <span>🌿 ② ${esc(t('skin.emerald.short'))}</span><i>➔</i>
      <span>❄️ ③ ${esc(t('skin.glacial.short'))}</span><i>➔</i>
      <span>⚡ ④ ${esc(t('skin.vanguard.short'))}</span><i>➔</i>
      <span>👑 ⑤ ${esc(t('skin.royal.short'))}</span><i>➔</i>
      <span class="${ascended ? 'cur mys' : 'mys'}">🌌 ⑥ ${esc(ascended ? t('skin.overdrive.short') : t('skin.overdrive.mysteryShort'))}</span>
    </div>`;
  }

  private updateSubtitles(sec: number): void {
    const { tStrike, tMorph } = this.beatThresholds();
    const beat = sec < tStrike ? 1 : sec < tMorph ? 2 : 3;
    if (beat === this.lastBeat && this.subBox.innerHTML) return;
    this.lastBeat = beat;
    const name = this.displayName();
    const isAscend = this.mode === 'ascension_win';
    if (!isAscend && this.activeVideoKind === 'builtin') {
      this.subBox.innerHTML = `<p class="model-film-caption">${esc(t(`cutscene.filmBeat${beat}`))}</p>`;
      return;
    }
    const prefix = isAscend ? 'cutscene.ascend.' : 'cutscene.';
    const chapKey = `${prefix}beat${beat}.tag`;
    const lineKey = defaults.mode === 'classroom' && !isAscend && beat === 2
      ? 'school.opening'
      : `${prefix}beat${beat}.line`;
    const skinRoadmap = isAscend && beat === 3 ? this.renderSkinRoadmap('', true) : '';
    this.subBox.innerHTML = `
      ${skinRoadmap}
      <div class="cs-sub-card beat-${beat}${isAscend ? ' ascend' : ''}">
        <span class="cs-chap">${esc(t(chapKey, { name }))}</span>
        <p>${fmtTip(t(lineKey, { name }))}</p>
      </div>`;
  }

  private showOathCard(): void {
    const name = this.displayName();
    const isAscend = this.mode === 'ascension_win';
    this.subBox.hidden = true;
    const builtinFailed = isAscend ? this.builtinWinFailed : this.builtinFailFailed;
    const modeSwitchBtn =
      this.customVideoUrl && !isAscend
        ? `<button type="button" class="cs-link-btn" data-cact="clear-video" title="${esc(t('cutscene.useBuiltin3d'))}">✨ 3D</button>`
        : this.activeVideoKind === 'builtin'
          ? `<button type="button" class="cs-link-btn" data-cact="use-3d" title="${esc(t('cutscene.useBuiltin3d'))}">✨ 3D</button>`
          : !builtinFailed
            ? `<button type="button" class="cs-link-btn" data-cact="use-flow" title="${esc(t('cutscene.useFlowVideo'))}">🎬 MP4</button>`
            : '';
    if (isAscend) {
      this.oathCard.innerHTML = `
        <div class="cs-oath-card ascend-card">
          <div class="cs-oath-kicker">🌌 ${esc(t('cutscene.ascend.cardKicker'))}</div>
          <h2>${esc(t('cutscene.ascend.cardTitle', { name }))}</h2>
          <p class="cs-story-lead">${fmtTip(t(defaults.mode === 'classroom' ? 'school.finale' : 'cutscene.ascend.cardBody', { name }))}</p>
          ${this.renderSkinRoadmap('oath-map', true)}
          <div class="cs-oath-actions">
            <button id="cutscene-begin-btn" type="button" class="game-cta start cs-begin-cta" data-cact="begin">
              <span class="cta-main">🌌 ${esc(t('cutscene.ascend.continueBtn', { name }))}</span>
              <small>${esc(t('cutscene.ascend.continueSub'))}</small>
            </button>
          </div>
          <div class="cs-oath-tools quiet">
            <button type="button" class="cs-link-btn" data-cact="replay">⟲ ${esc(t('cutscene.ascend.replayBtn'))}</button>
            ${modeSwitchBtn}
          </div>
        </div>`;
    } else {
      const savedInputVal = this.pilotName.trim();
      const modelFilm = this.activeVideoKind === 'builtin';
      this.oathCard.innerHTML = `
        <div class="cs-oath-card opening-card">
          ${modelFilm ? '' : `<div class="cs-oath-kicker subtle">${esc(t('cutscene.oath.kicker'))}</div>`}
          <h2>${esc(t(modelFilm ? 'cutscene.filmReady' : 'cutscene.oath.title', { name }))}</h2>
          ${modelFilm ? '' : `<p class="cs-story-lead">${fmtTip(t('cutscene.oath.body', { name }))}</p>`}
          <div class="cs-name-inline">
            <label for="cutscene-pilot-input">✎ ${esc(t('cutscene.oath.nameLabel'))}</label>
            <input id="cutscene-pilot-input" class="sn-input cs-inline-input" type="text" maxlength="16" autocomplete="off" spellcheck="false" placeholder="${esc(t('story.pact.placeholder'))}" value="${esc(savedInputVal)}" />
          </div>
          <div class="cs-oath-actions">
            <button id="cutscene-begin-btn" type="button" class="game-cta start cs-begin-cta" data-cact="begin">
              <span class="cta-main">${esc(t('cutscene.oath.beginBtn', { name }))}</span>
              <small>${esc(t('cutscene.oath.beginSub'))}</small>
            </button>
          </div>
          <div class="cs-oath-tools quiet">
            <button type="button" class="cs-link-btn" data-cact="replay">⟲ ${esc(t('cutscene.replayBtn'))}</button>
            <span class="cs-dot">·</span>
            <button type="button" class="cs-link-btn" data-cact="begin-map">🗺️ ${esc(t('cutscene.oath.goMapBtn'))}</button>
            <span class="cs-dot">·</span>
            <button type="button" class="cs-link-btn" data-cact="load-video" title="${esc(t('cutscene.loadVideoTip'))}">🎞 MP4</button>
            ${modeSwitchBtn ? `<span class="cs-dot">·</span>${modeSwitchBtn}` : ''}
          </div>
        </div>`;
    }
    this.oathCard.hidden = false;
  }

  private drawVfx(sec: number): void {
    const g = this.ctx;
    const w = window.innerWidth;
    const h = window.innerHeight;
    g.clearRect(0, 0, w, h);

    const hasCustomVideo = this.isVideoMode;
    const barTarget = Math.round(h * 0.09);
    const barH = Math.round(barTarget * Math.min(1, sec / 0.32));

    if (!hasCustomVideo) {
      const cx = w * 0.5;
      const cy = h * 0.44;

      // Scene 1: Past-Life Peak — Golden aerial wind-streams + rotating Sovereign Array around Tier 3 Pro-Max-Ultra!
      if (sec < SabotageCutscene.T_STRIKE) {
        const p = sec / SabotageCutscene.T_STRIKE;
        const halo = g.createRadialGradient(cx, cy, 20, cx, cy, Math.min(w, h) * 0.46);
        halo.addColorStop(0, `rgba(255, 222, 118, ${(0.26 * (1 - p * 0.25)).toFixed(3)})`);
        halo.addColorStop(0.55, 'rgba(255, 195, 70, 0.06)');
        halo.addColorStop(1, `rgba(14, 8, 28, ${(0.32 + p * 0.38).toFixed(3)})`);
        g.fillStyle = halo;
        g.fillRect(0, 0, w, h);

        // Golden high-altitude wind stream streaks (conveying high-speed soaring flight!)
        g.save();
        g.strokeStyle = 'rgba(255, 232, 152, 0.34)';
        g.lineWidth = 1.6;
        for (let i = 0; i < 22; i++) {
          const y = barH + 40 + ((i * 53) % Math.max(120, h - barH * 2 - 120));
          const xBase = ((w + 260) - (((sec * (520 + (i % 5) * 110) + i * 173) % (w + 360)))) - 180;
          const len = 75 + (i % 4) * 42;
          g.beginPath();
          g.moveTo(xBase, y);
          g.lineTo(xBase + len, y + 6);
          g.stroke();
        }
        g.restore();

        // Rotating golden sovereign array behind Pro-Max-Ultra
        g.save();
        g.translate(cx, cy);
        g.rotate(sec * 0.65);
        g.strokeStyle = 'rgba(255, 218, 110, 0.48)';
        g.lineWidth = 1.6;
        g.setLineDash([14, 8]);
        g.beginPath();
        g.arc(0, 0, Math.min(w, h) * 0.27, 0, Math.PI * 2);
        g.stroke();
        g.restore();

        if (p > 0.52) {
          const ep = (p - 0.52) / 0.48;
          this.drawVillainSigil(g, cx, barH + 56, ep * 0.92, sec);
        }
      }

      // Scene 2: Sabotage Strike — Crimson speedlines, 6 flanking Python curse chains, shattered shield!
      if (sec >= SabotageCutscene.T_STRIKE && sec < SabotageCutscene.T_MORPH) {
        const local = sec - SabotageCutscene.T_STRIKE;
        const p = local / (SabotageCutscene.T_MORPH - SabotageCutscene.T_STRIKE);

        if (local < 0.24) {
          const flash = 1 - local / 0.24;
          g.fillStyle = `rgba(255, 42, 85, ${(flash * 0.52).toFixed(3)})`;
          g.fillRect(0, 0, w, h);
        }

        const vig = g.createRadialGradient(cx, cy, Math.min(w, h) * 0.16, cx, cy, Math.max(w, h) * 0.65);
        vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
        vig.addColorStop(1, 'rgba(92, 6, 26, 0.7)');
        g.fillStyle = vig;
        g.fillRect(0, 0, w, h);

        g.save();
        g.translate(cx, cy);
        g.strokeStyle = 'rgba(255, 68, 104, 0.28)';
        g.lineWidth = 1.4;
        for (let i = 0; i < 36; i++) {
          const a = (i / 36) * Math.PI * 2 + Math.sin(sec * 12 + i) * 0.02;
          const r0 = Math.min(w, h) * (0.22 + (i % 3) * 0.05);
          const r1 = Math.max(w, h) * 0.72;
          g.beginPath();
          g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
          g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
          g.stroke();
        }
        g.restore();

        this.drawVillainSigil(g, cx, barH + 56, 1, sec);

        const flankAngles = [-2.68, 3.14, 2.68, -0.46, 0.0, 0.46];
        g.save();
        g.font = '700 13px "Cascadia Mono", Consolas, monospace';
        CURSE_SNIPPETS.forEach((txt, idx) => {
          const ang = flankAngles[idx % flankAngles.length]!;
          const progress = Math.min(1, Math.max(0, p * 1.25 - (idx % 3) * 0.1));
          const startR = Math.min(w * 0.42, 470);
          const endR = Math.min(w * 0.21, 235);
          const curR = startR + (endR - startR) * progress;
          const sx = cx + Math.cos(ang) * curR;
          const sy = cy + Math.sin(ang) * (curR * 0.56);

          if (progress > 0.15) {
            g.strokeStyle = `rgba(255, 58, 92, ${(0.64 * (1 - progress * 0.25)).toFixed(3)})`;
            g.lineWidth = 1.9;
            g.beginPath();
            g.moveTo(sx, sy);
            const mx = (sx + cx) * 0.5 + Math.sin(sec * 28 + idx * 3) * 14;
            const my = (sy + cy) * 0.5 + Math.cos(sec * 24 + idx * 5) * 12;
            g.lineTo(mx, my);
            g.lineTo(cx, cy);
            g.stroke();
          }

          const tw = g.measureText(txt).width + 20;
          g.fillStyle = 'rgba(20, 4, 12, 0.9)';
          g.strokeStyle = '#ff3860';
          g.lineWidth = 1.5;
          g.beginPath();
          g.roundRect(sx - tw / 2, sy - 13, tw, 26, 7);
          g.fill();
          g.stroke();
          g.fillStyle = '#ffb3c1';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(txt, sx, sy);
        });
        g.restore();
      }

      // Scene 3: White-Model Rebirth — Soft white/silver awakening pulse around the stark White-Model glider!
      if (sec >= SabotageCutscene.T_MORPH && sec < SabotageCutscene.T_OATH) {
        const local = sec - SabotageCutscene.T_MORPH;
        if (local < 0.28) {
          const f = 1 - local / 0.28;
          g.fillStyle = `rgba(248, 250, 255, ${(f * 0.48).toFixed(3)})`;
          g.fillRect(0, 0, w, h);
        }
        const vig = g.createRadialGradient(cx, cy, Math.min(w, h) * 0.18, cx, cy, Math.max(w, h) * 0.65);
        vig.addColorStop(0, 'rgba(255, 255, 255, 0.06)');
        vig.addColorStop(1, 'rgba(10, 15, 28, 0.62)');
        g.fillStyle = vig;
        g.fillRect(0, 0, w, h);
      }

      if (this.shards.length && sec >= SabotageCutscene.T_STRIKE && sec < SabotageCutscene.T_OATH) {
        const dtShard = 1 / 60;
        const fade = Math.max(0, 1 - (sec - SabotageCutscene.T_STRIKE) / 2.6);
        g.save();
        for (const s of this.shards) {
          s.x += s.vx * dtShard;
          s.y += s.vy * dtShard;
          s.vy += 210 * dtShard;
          s.rot += s.vr * dtShard;
          g.save();
          g.translate(s.x, s.y);
          g.rotate(s.rot);
          g.fillStyle = s.gold
            ? `rgba(255, 214, 98, ${(fade * 0.85).toFixed(3)})`
            : `rgba(110, 235, 255, ${(fade * 0.85).toFixed(3)})`;
          g.beginPath();
          g.moveTo(0, -s.size);
          g.lineTo(s.size * 0.75, s.size * 0.6);
          g.lineTo(-s.size * 0.75, s.size * 0.6);
          g.closePath();
          g.fill();
          g.restore();
        }
        g.restore();
      }
    }

    // Cinema 2.35:1 Top & Bottom Letterbox Bars
    g.fillStyle = 'rgba(4, 7, 15, 0.94)';
    g.fillRect(0, 0, w, barH);
    g.fillRect(0, h - barH, w, barH);
    g.strokeStyle = 'rgba(218, 175, 72, 0.38)';
    g.lineWidth = 1;
    if (barH > 4) {
      g.beginPath();
      g.moveTo(0, barH + 0.5);
      g.lineTo(w, barH + 0.5);
      g.moveTo(0, h - barH - 0.5);
      g.lineTo(w, h - barH - 0.5);
      g.stroke();
    }
  }

  private drawVillainSigil(g: CanvasRenderingContext2D, cx: number, cy: number, alpha: number, sec: number): void {
    g.save();
    g.globalAlpha = Math.max(0, Math.min(1, alpha));
    g.translate(cx, cy);

    g.strokeStyle = 'rgba(255, 46, 84, 0.55)';
    g.lineWidth = 2;
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      g.beginPath();
      g.moveTo(i * 18, 0);
      g.bezierCurveTo(
        i * 42 + Math.sin(sec * 4 + i) * 14,
        24,
        i * 26 - Math.cos(sec * 3 + i) * 16,
        52,
        i * 54,
        74,
      );
      g.stroke();
    }

    const label = `⚡ ${t('story.villainBadge')}`;
    g.font = '800 12.5px "Microsoft YaHei", "Segoe UI", sans-serif';
    const boxW = Math.max(248, g.measureText(label).width + 68);
    const halfW = boxW / 2;
    g.fillStyle = 'rgba(18, 4, 14, 0.92)';
    g.strokeStyle = '#ff3860';
    g.lineWidth = 1.6;
    g.beginPath();
    g.roundRect(-halfW, -21, boxW, 42, 999);
    g.fill();
    g.stroke();

    for (const s of [-1, 1]) {
      g.fillStyle = '#ff2952';
      g.beginPath();
      g.moveTo(s * (halfW - 22), -2);
      g.lineTo(s * (halfW - 10), -7);
      g.lineTo(s * (halfW - 15), 4);
      g.closePath();
      g.fill();
    }

    g.fillStyle = '#ffc2ce';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, 0, 1);
    g.restore();
  }
}
