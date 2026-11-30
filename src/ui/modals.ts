// Frosted-glass overlays: GitHub / local-file importer, A4 fold-pattern export preview, presenter / judge guide drawer.
// Every string goes through t(); each overlay re-renders itself on a language switch.
import { getLang, t } from '../i18n/index';
import { importFromGithub, importLocalFile, ImportError, type ImportedFile } from '../import/github';
import { SNAPSHOTS } from '../import/snapshots';
import { MISSIONS } from '../app/campaign';
import {
  ACHIEVEMENTS,
  ALL_COLLECTIBLES,
  artifactRecoveryPct,
  progressPointsOf,
  rankOf,
  sanitizePilotName,
  totalStarsOf,
  type ProgressState,
} from '../progression/index';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Shared shell: backdrop, panel, close button, Esc / backdrop click to close. */
abstract class Overlay {
  readonly root: HTMLElement;
  protected readonly panel: HTMLElement;
  private opener: HTMLElement | null = null;

  constructor(cls: string) {
    this.root = document.createElement('div');
    this.root.className = `overlay ${cls}`;
    this.root.hidden = true;
    this.panel = document.createElement('div');
    this.panel.className = 'overlay-panel';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-modal', 'true');
    this.panel.tabIndex = -1;
    this.panel.setAttribute('aria-labelledby', `${cls}-heading`);
    this.root.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const active = document.activeElement;
      const controls = [...this.panel.querySelectorAll<HTMLElement>('button:enabled, input:enabled, select:enabled, textarea:enabled, a[href], [tabindex="0"]')]
        .filter(el => el.tabIndex >= 0 && el.getClientRects().length > 0);
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (!first || (e.shiftKey ? active === first || active === this.panel : active === last)) {
        e.preventDefault();
        (e.shiftKey ? last : first)?.focus();
      }
    });
    this.root.appendChild(this.panel);
    document.body.appendChild(this.root);
    this.root.addEventListener('pointerdown', (e) => {
      if (e.target === this.root) this.close();
    });
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(): void {
    if (!this.isOpen) this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.render();
    this.root.hidden = false;
    this.panel.focus({ preventScroll: true });
    document.body.classList.add('overlay-open');
    requestAnimationFrame(() => { if (this.isOpen) this.root.classList.add('in'); });
  }

  close(): void {
    this.root.classList.remove('in');
    this.root.hidden = true;
    if (!document.querySelector('.overlay:not([hidden])')) document.body.classList.remove('overlay-open');
    if (this.opener?.isConnected) this.opener.focus({ preventScroll: true });
    this.opener = null;
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  relabel(): void {
    if (this.isOpen) this.render();
  }

  protected head(titleKey: string): string {
    return `<div class="ov-head"><h2 id="${this.panel.getAttribute('aria-labelledby')}">${esc(t(titleKey))}</h2><button class="ov-x" data-act="close" aria-label="${esc(t('ui.close'))}" title="${esc(t('ui.close'))}">✕</button></div>`;
  }

  protected abstract render(): void;
}

// ------------------------------------------------------------------ import

const LIVE_GITHUB_DEMOS = [
  {
    id: 'fastapi',
    labelKey: 'import.live.fastapi',
    url: 'https://github.com/fastapi/fastapi/blob/master/fastapi/background.py',
    badge: 'Python · S',
  },
  {
    id: 'flask',
    labelKey: 'import.live.flask',
    url: 'https://github.com/pallets/flask/blob/main/src/flask/ctx.py',
    badge: 'Python · S',
  },
  {
    id: 'hono',
    labelKey: 'import.live.hono',
    url: 'https://github.com/honojs/hono/blob/main/src/utils/cookie.ts',
    badge: 'TS · A',
  },
  {
    id: 'self',
    labelKey: 'import.live.self',
    url: 'https://github.com/lanfan318/codeglider-studio/blob/main/src/spec/morphogen.ts',
    badge: 'Self · B',
  },
] as const;

export class ImportModal extends Overlay {
  private status: { kind: 'idle' | 'busy' | 'ok' | 'err'; key: string; params?: Record<string, string | number> } = { kind: 'idle', key: '' };
  private url = '';

  constructor(private readonly onImport: (file: ImportedFile) => void) {
    super('import-modal');
    this.panel.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
      if (!b) return;
      if (b.dataset.act === 'close') this.close();
      else if (b.dataset.act === 'file') this.panel.querySelector<HTMLInputElement>('input[type=file]')?.click();
      else if (b.dataset.liveUrl) {
        this.url = b.dataset.liveUrl;
        const input = this.panel.querySelector<HTMLInputElement>('input[name=gh]');
        if (input) input.value = this.url;
        void this.fetchUrl();
      } else if (b.dataset.snap) {
        const s = SNAPSHOTS.find((x) => x.id === b.dataset.snap);
        if (s) this.done({ name: s.name, code: s.code, language: s.language, source: s.source, bytes: s.code.length });
      }
    });
    this.panel.addEventListener('submit', (e) => {
      e.preventDefault();
      void this.fetchUrl();
    });
    this.panel.addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      if (input.type === 'file' && input.files?.[0]) void this.readFile(input.files[0]);
    });
    this.panel.addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement;
      if (input.name === 'gh') this.url = input.value;
    });
    // Drag a file anywhere on the panel.
    this.panel.addEventListener('dragover', (e) => e.preventDefault());
    this.panel.addEventListener('drop', (e) => {
      e.preventDefault();
      const f = e.dataTransfer?.files?.[0];
      if (f) void this.readFile(f);
    });
  }

  override open(): void {
    this.status = { kind: 'idle', key: '' };
    super.open();
    this.panel.querySelector<HTMLInputElement>('input[name=gh]')?.focus();
  }

  protected render(): void {
    const st = this.status;
    const msg = st.key ? `<div class="ov-status ${st.kind}" role="status">${esc(t(st.key, st.params))}</div>` : '';
    this.panel.innerHTML = `${this.head('import.title')}
      <form class="ov-form" novalidate>
        <label for="cg-gh">${esc(t('import.url.label'))}</label>
        <div class="ov-row"><input id="cg-gh" name="gh" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="${esc(t('import.url.placeholder'))}" value="${esc(this.url)}"/>
        <button type="submit" class="ov-btn primary"${st.kind === 'busy' ? ' disabled' : ''}>${esc(t('import.fetch'))}</button></div>
      </form>
      <div class="ov-row ov-file"><button type="button" class="ov-btn" data-act="file">${esc(t('import.file'))}</button><small>${esc(t('import.file.hint'))}</small>
        <input type="file" accept=".py,.js,.ts,.mjs,text/x-python,text/javascript,text/plain" hidden/></div>
      <div class="ov-sub">${esc(t('import.live'))}</div>
      <div class="ov-snaps ov-live">${LIVE_GITHUB_DEMOS.map((d) => `<button type="button" class="ov-btn snap" data-live-url="${esc(d.url)}"${st.kind === 'busy' ? ' disabled' : ''}><b>${esc(t(d.labelKey))}</b><code>${esc(d.badge)}</code></button>`).join('')}</div>
      <div class="ov-sub">${esc(t('import.snapshots'))}</div>
      <div class="ov-snaps">${SNAPSHOTS.map((s) => `<button type="button" class="ov-btn snap" data-snap="${s.id}"><b>${esc(t(s.labelKey))}</b><code>${esc(s.name)}</code></button>`).join('')}</div>
      ${msg}
      <p class="ov-note">🔒 ${esc(t('import.safety'))}</p>`;
  }

  private setStatus(kind: 'busy' | 'ok' | 'err', key: string, params?: Record<string, string | number>): void {
    this.status = { kind, key, params };
    if (this.isOpen) this.render();
  }

  private fail(err: unknown): void {
    const kind = err instanceof ImportError ? err.kind : 'network';
    this.setStatus('err', `import.err.${kind}`);
  }

  private done(file: ImportedFile): void {
    this.setStatus('ok', 'import.ok', { name: file.name, size: (file.bytes / 1024).toFixed(1) });
    this.onImport(file);
    window.setTimeout(() => {
      if (this.status.kind === 'ok') this.close();
    }, 700);
  }

  private async fetchUrl(): Promise<void> {
    const v = (this.panel.querySelector<HTMLInputElement>('input[name=gh]')?.value ?? this.url).trim();
    this.url = v;
    if (!v) return this.fail(new ImportError('badUrl'));
    this.setStatus('busy', 'import.loading', { name: v.split('/').slice(-1)[0] ?? v });
    try {
      this.done(await importFromGithub(v));
    } catch (err) {
      this.fail(err);
    }
  }

  private async readFile(f: File): Promise<void> {
    try {
      this.done(await importLocalFile(f));
    } catch (err) {
      this.fail(err);
    }
  }
}

// ------------------------------------------------------------------ export

export interface ExportSource {
  svg(): string;
  fileName(): string;
}

export class ExportModal extends Overlay {
  private svg = '';

  constructor(private readonly src: ExportSource) {
    super('export-modal');
    this.panel.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
      if (!b) return;
      if (b.dataset.act === 'close') this.close();
      else if (b.dataset.act === 'download') this.download();
      else if (b.dataset.act === 'print') this.print();
    });
  }

  protected render(): void {
    this.svg = this.src.svg();
    // The generator escapes every text node (including imported code), so the markup is safe to inline.
    const inline = this.svg.replace(/^<\?xml[^>]*>\s*/, '');
    this.panel.innerHTML = `${this.head('export.title')}
      <div class="ov-preview">${inline}</div>
      <div class="ov-actions"><small>${esc(t('export.hint'))}</small>
        <button type="button" class="ov-btn" data-act="print">${esc(t('export.print'))}</button>
        <button type="button" class="ov-btn primary" data-act="download">${esc(t('export.download'))}</button></div>`;
  }

  private download(): void {
    const blob = new Blob([this.svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = this.src.fileName();
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /** Prints the sheet alone at A4 / 100 % from a hidden iframe (works from file:// too). */
  private print(): void {
    const frame = document.createElement('iframe');
    frame.className = 'print-frame';
    frame.setAttribute('aria-hidden', 'true');
    const inline = this.svg.replace(/^<\?xml[^>]*>\s*/, '');
    frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(this.src.fileName())}</title><style>@page{size:A4;margin:0}html,body{margin:0;padding:0}svg{display:block;width:210mm;height:297mm}</style></head><body>${inline}</body></html>`;
    frame.onload = () => {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
      window.setTimeout(() => frame.remove(), 1500);
    };
    document.body.appendChild(frame);
  }
}

// ------------------------------------------------------------------ guide drawer

export class GuideDrawer extends Overlay {
  private tab: 'classroom' | 'judge';

  constructor(defaultTab: 'classroom' | 'judge') {
    super('guide-drawer');
    this.tab = defaultTab;
    this.panel.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
      if (!b) return;
      if (b.dataset.act === 'close') this.close();
      else if (b.dataset.tab) {
        this.tab = b.dataset.tab as 'classroom' | 'judge';
        this.render();
      }
    });
  }

  protected render(): void {
    const tabs = (['classroom', 'judge'] as const)
      .map((k) => `<button type="button" role="tab" class="g-tab${this.tab === k ? ' on' : ''}" aria-selected="${this.tab === k}" data-tab="${k}">${esc(t(`guide.tab.${k}`))}</button>`)
      .join('');
    this.panel.innerHTML = `${this.head('guide.title')}<div class="g-tabs" role="tablist">${tabs}</div><div class="g-body">${this.tab === 'classroom' ? this.classroom() : this.judge()}</div>`;
  }

  private classroom(): string {
    if (MISSIONS[0]?.examples) {
      return `<p class="g-intro">${esc(t('school.guide'))}</p><ol class="g-steps">${MISSIONS.map(m =>
        `<li><b>${esc(t(m.titleKey))}</b><div>${esc(t(m.storyKey))}</div></li>`).join('')}</ol>`;
    }
    const steps = [1, 2, 3, 4, 5, 6, 7]
      .map(
        (n) => `<li><div class="g-time">${esc(t(`guide.c.${n}.time`))}</div>
        <div class="g-say">“${esc(t(`guide.c.${n}.say`))}”</div>
        <div class="g-meta"><span><b>${esc(t('guide.c.do'))}</b> ${esc(t(`guide.c.${n}.do`))}</span><span><b>${esc(t('guide.c.see'))}</b> ${esc(t(`guide.c.${n}.see`))}</span></div></li>`,
      )
      .join('');
    return `<p class="g-intro">${esc(t('guide.c.intro'))}</p><ol class="g-steps">${steps}</ol><p class="g-note">${esc(t('guide.c.backup'))}</p>${this.keys()}`;
  }

  private keys(): string {
    const rows: [string, string][] = [
      ['Space', 'guide.key.space'],
      ['Ctrl+Enter', 'guide.key.ctrlEnter'],
      ['E', 'guide.key.e'],
      ['G', 'guide.key.g'],
      ['B', 'guide.key.b'],
      ['L', 'guide.key.l'],
      ['M', 'guide.key.m'],
      ['1–5', 'guide.key.ladder'],
      ['T / ?', 'guide.key.t'],
      ['Esc', 'guide.key.esc'],
    ];
    return `<h3>${esc(t('guide.keys'))}</h3><div class="g-keys">${rows.map(([k, v]) => `<kbd>${esc(k)}</kbd><span>${esc(t(v))}</span>`).join('')}</div>`;
  }

  private judge(): string {
    const mods = ['nose', 'wings', 'tail', 'paper', 'gear', 'fx'].map((m) => `<li>${esc(t(`guide.j.${m}`))}</li>`).join('');
    const kiro = ['specs', 'steering', 'hooks', 'mcp'].map((k) => `<li>${esc(t(`guide.j.${k}`))}</li>`).join('');
    const tryIt = [1, 2, 3, 4].map((n) => `<li>${esc(t(`guide.j.try.${n}`))}</li>`).join('');
    return `<p class="g-intro">${esc(t('guide.j.pitch'))}</p>
      <h3>${esc(t('guide.j.chimera'))}</h3><ul class="g-list">${mods}</ul>
      <p>${esc(t('guide.j.stack'))}</p>
      <p class="g-note">${esc(t('guide.j.honesty'))}</p>
      <h3>${esc(t('guide.j.kiro'))}</h3><ul class="g-list">${kiro}</ul>
      <h3>${esc(t('guide.j.try'))}</h3><ol class="g-list">${tryIt}</ol>${this.keys()}`;
  }
}

// ------------------------------------------------------------------ hangar & pilot passport

export class HangarModal extends Overlay {
  constructor(
    private readonly getState: () => ProgressState,
    private readonly onReset: () => void,
    private readonly onJumpMission: (step: number) => void,
    private readonly onEditName?: () => void,
  ) {
    super('hangar-modal');
    this.panel.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
      if (!b) return;
      if (b.dataset.act === 'close') this.close();
      else if (b.dataset.act === 'edit-name') {
        this.close();
        this.onEditName?.();
      } else if (b.dataset.act === 'reset-progress') {
        this.onReset();
        this.render();
      } else if (b.dataset.missionStep) {
        const step = Number(b.dataset.missionStep);
        this.close();
        this.onJumpMission(step);
      }
    });
  }

  protected render(): void {
    const st = this.getState();
    const rank = rankOf(st);
    const pts = progressPointsOf(st);
    const nextPts = rank.nextPoints;
    const pct = nextPts ? Math.min(100, Math.round(((pts - rank.minPoints) / Math.max(1, nextPts - rank.minPoints)) * 100)) : 100;
    const owned = new Set(st.parts);
    const starsTotal = totalStarsOf(st);
    const maxStars = MISSIONS.length * 3;
    const pilotName = st.pilotName || t('story.defaultName');
    const recovery = artifactRecoveryPct(st);

    const groups: { cat: (typeof ALL_COLLECTIBLES)[number]['category']; labelKey: string }[] = [
      { cat: 'nose', labelKey: 'module.nose.name' },
      { cat: 'wings', labelKey: 'module.wings.name' },
      { cat: 'tail', labelKey: 'module.tail.name' },
      { cat: 'paper', labelKey: 'module.paper.name' },
      { cat: 'aeroFx', labelKey: 'module.aeroFx.name' },
      { cat: 'gear', labelKey: 'hangar.group.gear' },
    ];

    const groupsHtml = groups
      .map((g) => {
        const items = ALL_COLLECTIBLES.filter((c) => c.category === g.cat);
        const unlockedInGroup = items.filter((c) => owned.has(c.id)).length;
        const cards = items
          .map((c) => {
            const on = owned.has(c.id);
            return `<div class="hg-item${on ? ' on' : ''}" title="${esc(t(c.unlockKey))}">
              <span class="hg-badge">${on ? '✓' : '🔒'}</span>
              <b>${esc(t(c.nameKey))}</b>
              <small>${esc(t(c.unlockKey))}</small>
            </div>`;
          })
          .join('');
        return `<div class="hg-group">
          <div class="hg-group-head"><span>${esc(t(g.labelKey))}</span><small>${unlockedInGroup}/${items.length}</small></div>
          <div class="hg-grid">${cards}</div>
        </div>`;
      })
      .join('');

    const achSet = new Set(st.achievements);
    const achHtml = ACHIEVEMENTS.map((a) => {
      const on = achSet.has(a.id);
      return `<div class="hg-ach${on ? ' on' : ''}">
        <span class="hg-ach-icon">${on ? a.icon : '🔒'}</span>
        <div><b>${esc(t(a.titleKey))}</b><small>${esc(t(a.descKey))}</small></div>
      </div>`;
    }).join('');

    const stagesHtml = MISSIONS.map((m) => {
      const s = st.missionStars[m.id] ?? 0;
      const prevCleared = m.step === 1 || st.teacherUnlockAll || (st.missionStars[MISSIONS[m.step - 2]!.id] ?? 0) >= 1;
      const starStr = [1, 2, 3].map((k) => (k <= s ? '★' : '☆')).join('');
      return `<button type="button" class="hg-stage${s > 0 ? ' cleared' : ''}" data-mission-step="${m.step}"${prevCleared ? '' : ' disabled'}>
        <span class="hg-stage-num">#${m.step}</span>
        <b>${esc(t(m.titleKey))}</b>
        <span class="hg-stage-stars">${prevCleared ? starStr : '🔒'}</span>
      </button>`;
    }).join('');

    this.panel.innerHTML = `${this.head('hangar.title')}
      <div class="hg-hero">
        <div class="hg-rank">
          <span class="hg-rank-icon">${rank.icon}</span>
          <div class="hg-rank-meta">
            <small>${esc(t('hangar.rank.label'))} · <button type="button" class="hg-rename-link" data-act="edit-name">✎ ${esc(t('story.renameShort'))}</button></small>
            <b>${esc(pilotName)} · ${esc(t(rank.titleKey))}</b>
            <div class="hg-bar"><i style="width:${pct}%"></i></div>
          </div>
        </div>
        <div class="hg-stats">
          <div><small>${esc(t('story.recoveryStat'))}</small><b>🗡 ${recovery}%</b></div>
          <div><small>${esc(t('hangar.stat.parts'))}</small><b>${st.parts.length}/${ALL_COLLECTIBLES.length}</b></div>
          <div><small>${esc(t('hangar.stat.stars'))}</small><b>★ ${starsTotal}/${maxStars}</b></div>
          <div><small>${esc(t('hangar.stat.best'))}</small><b>${st.bestDistanceM.toFixed(0)} m</b></div>
        </div>
      </div>
      <div class="ov-sub">${esc(t('hangar.sec.academy'))}</div>
      <div class="hg-stages">${stagesHtml}</div>
      <div class="ov-sub">${esc(t('hangar.sec.parts'))}</div>
      <div class="hg-groups">${groupsHtml}</div>
      <div class="ov-sub">${esc(t('hangar.sec.achievements'))} (${st.achievements.length}/${ACHIEVEMENTS.length})</div>
      <div class="hg-achs">${achHtml}</div>
      <div class="ov-actions">
        <small>${esc(t('hangar.footer'))}</small>
        <button type="button" class="ov-btn" data-act="reset-progress">↺ ${esc(t('hangar.reset'))}</button>
      </div>`;
  }
}

// ------------------------------------------------------------------ quick rename modal (anytime mid-game)

const RENAME_POOL_ZH = ['凌云子', '零Bug剑仙', '代码星君', '太虚架构师', '御风大能'] as const;
const RENAME_POOL_EN = ['Archmage Ada', 'ZeroBug Sage', 'Lord Turing', 'Aether Weaver', 'Grandmaster Lin'] as const;

export class NameModal extends Overlay {
  private draft = '';
  private rnd = 0;

  constructor(
    private readonly getCurrent: () => string,
    private readonly onSave: (name: string) => void,
  ) {
    super('name-modal');
    this.panel.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
      if (!b) return;
      if (b.dataset.act === 'close') this.close();
      else if (b.dataset.act === 'random') {
        const pool = getLang() === 'zh' ? RENAME_POOL_ZH : RENAME_POOL_EN;
        const pick = pool[this.rnd++ % pool.length]!;
        this.draft = pick;
        const inp = this.panel.querySelector<HTMLInputElement>('input[name="pname"]');
        if (inp) {
          inp.value = pick;
          inp.focus();
        }
      }
    });
    this.panel.addEventListener('input', (e) => {
      const inp = e.target as HTMLInputElement;
      if (inp.name === 'pname') this.draft = inp.value;
    });
    this.panel.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = this.panel.querySelector<HTMLInputElement>('input[name="pname"]');
      const clean = sanitizePilotName(inp ? inp.value : this.draft) || t('story.defaultName');
      this.onSave(clean);
      this.close();
    });
  }

  override open(): void {
    this.draft = this.getCurrent();
    super.open();
    requestAnimationFrame(() => {
      const inp = this.panel.querySelector<HTMLInputElement>('input[name="pname"]');
      inp?.focus();
      inp?.select();
    });
  }

  protected render(): void {
    this.panel.innerHTML = `${this.head('story.renameTitle')}
      <p class="ov-note" style="margin:0 0 12px">${esc(t('story.renameDesc'))}</p>
      <form class="ov-form" novalidate>
        <label for="cg-pname">${esc(t('story.pact.inputLabel'))}</label>
        <div class="ov-row">
          <input id="cg-pname" name="pname" type="text" maxlength="16" autocomplete="off" spellcheck="false" placeholder="${esc(t('story.pact.placeholder'))}" value="${esc(this.draft)}" />
          <button type="button" class="ov-btn" data-act="random">🎲 ${esc(t('story.pact.randomBtn'))}</button>
          <button type="submit" class="ov-btn primary">✓ ${esc(t('story.renameSave'))}</button>
        </div>
      </form>`;
  }
}
