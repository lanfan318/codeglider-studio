// Cinematic 4-Beat "Sabotage & Reincarnation" Cutscene (`SabotageCutscene`):
// Combines real-time Three.js 3D glider shattering/downgrade on the live stage with a full-viewport 2D
// cyber-xianxia VFX canvas (Lord Spaghetti's silhouette, crimson code-curse chains, shattering golden hex shield,
// 5 iron-anchor seal stamps, cinema letterbox & dynamic `{name}` subtitles), PLUS native support for loading any
// custom MP4/WebM animation generated via Google Flow or Seedance (persisted locally in IndexedDB).
import { t } from '../i18n/index';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmtTip = (s: string): string => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');

const IDB_NAME = 'cg.cutsceneMedia.v1';
const IDB_STORE = 'videos';
const IDB_KEY = 'sabotage';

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
  /** Fired at 0.0s: resets the 3D stage to the gleaming S-grade Pro-Max-Ultra glider. */
  onPreparePeak(): void;
  /** Fired at 1.55s: Lord Spaghetti strikes! Triggers 3D camera shake, crimson arcs & exploded shatter. */
  onSabotageStrike(): void;
  /** Fired at 3.45s: Pro-Max-Ultra collapses & morphs live into the 5-paperclip broken Stage 1 starter plane! */
  onDegradeMorph(): void;
  /** Fired at 5.05s: Reborn Oath chord plays & interactive oath CTA unlocks. */
  onRebornOath(): void;
  /** Player clicks `⚔️ 拔除第一道封印 · 开启第 1 关重炼 →`. */
  onComplete(): void;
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

const SEAL_KEYS = [
  'cutscene.seal.1',
  'cutscene.seal.2',
  'cutscene.seal.3',
  'cutscene.seal.4',
  'cutscene.seal.5',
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
  private pilotName = '';
  private raf = 0;
  private startMs = 0;
  private elapsed = 0;
  private firedStrike = false;
  private firedMorph = false;
  private firedOath = false;
  private customVideoUrl: string | null = null;
  private shards: Shard[] = [];

  private static readonly T_STRIKE = 1.55;
  private static readonly T_MORPH = 3.45;
  private static readonly T_OATH = 5.05;

  constructor(private readonly cb: CutsceneCallbacks) {
    this.root = document.createElement('section');
    this.root.id = 'sabotage-cutscene';
    this.root.className = 'sabotage-cutscene';
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Story Cutscene');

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
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-cact]');
      if (!b) return;
      const act = b.dataset.cact;
      if (act === 'skip-anim') this.skipToOath();
      else if (act === 'begin') this.finish();
      else if (act === 'replay') this.play(this.pilotName);
      else if (act === 'load-video') this.fileInput.click();
      else if (act === 'clear-video') void this.removeCustomVideo();
    });

    this.fileInput.addEventListener('change', () => {
      const f = this.fileInput.files?.[0];
      if (f) void this.attachCustomVideo(f);
      this.fileInput.value = '';
    });

    this.videoEl.addEventListener('ended', () => {
      if (this.active && !this.firedOath) this.skipToOath();
    });

    window.addEventListener('resize', () => {
      if (this.active) this.resizeCanvas();
    });

    void this.restoreSavedVideo();
  }

  get isOpen(): boolean {
    return this.active;
  }

  get isOathReady(): boolean {
    return this.active && this.firedOath;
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

  play(pilotName: string): void {
    this.pilotName = pilotName;
    this.active = true;
    this.firedStrike = false;
    this.firedMorph = false;
    this.firedOath = false;
    this.elapsed = 0;
    this.shards = [];
    this.oathCard.hidden = true;
    this.subBox.hidden = false;
    this.root.hidden = false;
    document.body.dataset.cutscene = 'active';
    this.resizeCanvas();
    this.cb.onPreparePeak();
    this.renderTopHud();

    if (this.customVideoUrl) {
      this.videoEl.src = this.customVideoUrl;
      this.videoEl.hidden = false;
      this.videoEl.currentTime = 0;
      void this.videoEl.play().catch(() => {
        // Autoplay fallback if needed.
      });
    } else {
      this.videoEl.pause();
      this.videoEl.hidden = true;
    }

    cancelAnimationFrame(this.raf);
    this.startMs = performance.now();
    const tick = (now: number): void => {
      if (!this.active) return;
      this.elapsed = (now - this.startMs) / 1000;
      this.stepTimeline(this.elapsed);
      this.drawVfx(this.elapsed);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  skipToOath(): void {
    if (!this.active) return;
    if (!this.firedStrike) {
      this.firedStrike = true;
    }
    if (!this.firedMorph) {
      this.firedMorph = true;
      this.cb.onDegradeMorph();
    }
    if (!this.firedOath) {
      this.firedOath = true;
      this.cb.onRebornOath();
      this.showOathCard();
    }
    this.startMs = performance.now() - (SabotageCutscene.T_OATH + 0.2) * 1000;
    this.renderTopHud();
  }

  finish(): void {
    if (!this.active) return;
    this.close();
    this.cb.onComplete();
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
    const cy = window.innerHeight * 0.46;
    this.shards = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2 + (i % 3) * 0.14;
      const sp = 140 + (i % 5) * 68;
      this.shards.push({
        x: cx + Math.cos(a) * 26,
        y: cy + Math.sin(a) * 18,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 45,
        rot: a,
        vr: (i % 2 === 0 ? 1 : -1) * (3 + (i % 4)),
        size: 7 + (i % 4) * 3.5,
        gold: i % 3 !== 0,
      });
    }
  }

  private stepTimeline(sec: number): void {
    const hasCustomVideo = !!this.customVideoUrl && !this.videoEl.hidden;
    if (sec >= SabotageCutscene.T_STRIKE && !this.firedStrike) {
      this.firedStrike = true;
      this.cb.onSabotageStrike();
      this.spawnShieldShards();
    }
    if (sec >= SabotageCutscene.T_MORPH && !this.firedMorph) {
      this.firedMorph = true;
      this.cb.onDegradeMorph();
    }
    // If playing a custom Flow/Seedance MP4 longer than 5s, wait until video ends (up to 18s max) before auto-popping Oath card.
    const oathTrigger = hasCustomVideo && Number.isFinite(this.videoEl.duration) && this.videoEl.duration > 2
      ? Math.min(18, Math.max(SabotageCutscene.T_OATH, this.videoEl.duration - 0.15))
      : SabotageCutscene.T_OATH;

    if (sec >= oathTrigger && !this.firedOath) {
      this.firedOath = true;
      this.cb.onRebornOath();
      this.showOathCard();
      this.renderTopHud();
    }
    if (!this.firedOath) {
      this.updateSubtitles(sec);
    }
  }

  private renderTopHud(): void {
    const name = this.displayName();
    const customBadge = this.customVideoUrl
      ? `<span class="cs-mode-tag custom">🎞 ${esc(t('cutscene.customActive'))}</span>`
      : `<span class="cs-mode-tag">🎬 ${esc(t('cutscene.kicker', { name }))}</span>`;
    const skipBtn = !this.firedOath
      ? `<button type="button" class="cs-skip-btn" data-cact="skip-anim">${esc(t('cutscene.skipAnim'))} ⏭</button>`
      : '';
    this.topHud.innerHTML = `${customBadge}${skipBtn}`;
  }

  private lastBeat = -1;
  private updateSubtitles(sec: number): void {
    const beat = sec < SabotageCutscene.T_STRIKE ? 1 : sec < SabotageCutscene.T_MORPH ? 2 : 3;
    if (beat === this.lastBeat && this.subBox.innerHTML) return;
    this.lastBeat = beat;
    const name = this.displayName();
    const chapKey = `cutscene.beat${beat}.tag`;
    const lineKey = `cutscene.beat${beat}.line`;
    this.subBox.innerHTML = `
      <div class="cs-sub-card beat-${beat}">
        <span class="cs-chap">${esc(t(chapKey, { name }))}</span>
        <p>${fmtTip(t(lineKey, { name }))}</p>
      </div>`;
  }

  private showOathCard(): void {
    const name = this.displayName();
    this.subBox.hidden = true;
    const clearVideoBtn = this.customVideoUrl
      ? `<button type="button" class="cs-tool-btn" data-cact="clear-video">✨ ${esc(t('cutscene.useBuiltin3d'))}</button>`
      : '';
    this.oathCard.innerHTML = `
      <div class="cs-oath-card">
        <div class="cs-oath-kicker">🔥 ${esc(t('cutscene.oath.kicker'))}</div>
        <h2>${esc(t('cutscene.oath.title', { name }))}</h2>
        <p>${fmtTip(t('cutscene.oath.body', { name }))}</p>
        <div class="cs-oath-actions">
          <button id="cutscene-begin-btn" type="button" class="game-cta start cs-begin-cta" data-cact="begin">
            <span class="cta-main">⚔️ ${esc(t('cutscene.oath.beginBtn', { name }))}</span>
            <small>${esc(t('cutscene.oath.beginSub'))}</small>
          </button>
        </div>
        <div class="cs-oath-tools">
          <button type="button" class="cs-tool-btn" data-cact="replay">⟲ ${esc(t('cutscene.replayBtn'))}</button>
          <button type="button" class="cs-tool-btn" data-cact="load-video" title="${esc(t('cutscene.loadVideoTip'))}">🎞 ${esc(t('cutscene.loadVideoBtn'))}</button>
          ${clearVideoBtn}
        </div>
      </div>`;
    this.oathCard.hidden = false;
  }

  /** Renders real-time widescreen cinema letterbox, Lord Spaghetti curse tendrils, shattering shield shards & 5 seals. */
  private drawVfx(sec: number): void {
    const g = this.ctx;
    const w = window.innerWidth;
    const h = window.innerHeight;
    g.clearRect(0, 0, w, h);

    const hasCustomVideo = !!this.customVideoUrl && !this.videoEl.hidden;
    const barTarget = Math.round(h * 0.095);
    const barH = Math.round(barTarget * Math.min(1, sec / 0.35));

    if (!hasCustomVideo) {
      const cx = w * 0.5;
      const cy = h * 0.45;

      // Beat 1: Golden Sovereign Halo + encroaching dark miasma & Lord Spaghetti's crimson gaze
      if (sec < SabotageCutscene.T_STRIKE) {
        const p = sec / SabotageCutscene.T_STRIKE;
        const halo = g.createRadialGradient(cx, cy, 20, cx, cy, Math.min(w, h) * 0.44);
        halo.addColorStop(0, `rgba(255, 218, 108, ${(0.22 * (1 - p * 0.4)).toFixed(3)})`);
        halo.addColorStop(0.6, 'rgba(255, 190, 60, 0.04)');
        halo.addColorStop(1, `rgba(18, 4, 28, ${(0.35 + p * 0.42).toFixed(3)})`);
        g.fillStyle = halo;
        g.fillRect(0, 0, w, h);

        // Rotating golden formation circle around Pro-Max-Ultra
        g.save();
        g.translate(cx, cy);
        g.rotate(sec * 0.55);
        g.strokeStyle = `rgba(255, 215, 106, ${(0.46 * (1 - p * 0.3)).toFixed(3)})`;
        g.lineWidth = 1.6;
        g.setLineDash([12, 8]);
        g.beginPath();
        g.arc(0, 0, Math.min(w, h) * 0.27, 0, Math.PI * 2);
        g.stroke();
        g.restore();

        // Encroaching Lord Spaghetti shadow eyes at top
        if (p > 0.35) {
          const ep = (p - 0.35) / 0.65;
          this.drawVillainSigil(g, cx, barH + 58, ep * 0.9, sec);
        }
      }

      // Beat 2: Crimson Strike! Speedlines, flying cursed Python chains, shattering hex shield!
      if (sec >= SabotageCutscene.T_STRIKE && sec < SabotageCutscene.T_MORPH) {
        const local = sec - SabotageCutscene.T_STRIKE;
        const p = local / (SabotageCutscene.T_MORPH - SabotageCutscene.T_STRIKE);

        // Impact flash at 1.55s
        if (local < 0.24) {
          const flash = 1 - local / 0.24;
          g.fillStyle = `rgba(255, 42, 85, ${(flash * 0.52).toFixed(3)})`;
          g.fillRect(0, 0, w, h);
        }

        // Crimson vignette
        const vig = g.createRadialGradient(cx, cy, Math.min(w, h) * 0.16, cx, cy, Math.max(w, h) * 0.65);
        vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
        vig.addColorStop(1, 'rgba(92, 6, 26, 0.68)');
        g.fillStyle = vig;
        g.fillRect(0, 0, w, h);

        // Anime speedlines converging on the glider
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

        this.drawVillainSigil(g, cx, barH + 58, 1, sec);

        // Flying cursed Python snippets piercing symmetrically from left & right flanks (zero overlap with top villain badge!)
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

          // Crimson lightning tether piercing straight into the 3D glider center
          if (progress > 0.15) {
            g.strokeStyle = `rgba(255, 58, 92, ${(0.62 * (1 - progress * 0.25)).toFixed(3)})`;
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

      // Beat 3: Morph into broken draft plane + 5 crimson iron-anchor seals slamming down!
      if (sec >= SabotageCutscene.T_MORPH && sec < SabotageCutscene.T_OATH) {
        const local = sec - SabotageCutscene.T_MORPH;
        if (local < 0.22) {
          const f = 1 - local / 0.22;
          g.fillStyle = `rgba(255, 235, 190, ${(f * 0.38).toFixed(3)})`;
          g.fillRect(0, 0, w, h);
        }
        const vig = g.createRadialGradient(cx, cy, Math.min(w, h) * 0.18, cx, cy, Math.max(w, h) * 0.65);
        vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
        vig.addColorStop(1, 'rgba(12, 16, 30, 0.64)');
        g.fillStyle = vig;
        g.fillRect(0, 0, w, h);

        g.save();
        g.font = '700 12px "Microsoft YaHei", "Segoe UI", sans-serif';
        SEAL_KEYS.forEach((sealKey, i) => {
          const label = t(sealKey);
          const delay = i * 0.12;
          if (local < delay) return;
          const sp = Math.min(1, (local - delay) / 0.22);
          const scale = 1.65 - 0.65 * sp;
          const a = -Math.PI / 2 + (i / SEAL_KEYS.length) * Math.PI * 2;
          const rx = Math.min(w * 0.3, 250);
          const ry = Math.min(h * 0.22, 145);
          const x = cx + Math.cos(a) * rx;
          const y = cy + Math.sin(a) * ry;
          g.save();
          g.translate(x, y);
          g.scale(scale, scale);
          g.fillStyle = `rgba(180, 16, 42, ${(0.88 * sp).toFixed(3)})`;
          g.strokeStyle = '#ffd27d';
          g.lineWidth = 1.4;
          g.beginPath();
          g.roundRect(-66, -14, 132, 28, 999);
          g.fill();
          g.stroke();
          g.fillStyle = '#fff3ea';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(label, 0, 0);
          g.restore();
        });
        g.restore();
      }

      // Shattering shield shards physics across Beats 2 & 3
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

    // Tangled spaghetti-code tendrils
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

    // Dark emblem crest + glowing eyes of Lord Spaghetti
    const label = `☠ ${t('story.villainBadge')}`;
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

    // Sinister glowing eyes flanking the crest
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
