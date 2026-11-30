// Floating HUD: telemetry pill, explode-view callout badges (with leader lines), hover tag,
// and Post-Flight Result Card supporting both Real Gameplay (`▶ 开始`) and Showroom Skin Trial (`🛸 试飞`).
import { t } from '../i18n/index';
import type { MissionEvaluation } from '../missions/index';
import type { DnaModule, ModuleLabel } from '../scene/assembler';
import type { FlightDiagnosis, OrigamiChimeraSpec } from '../spec/index';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fmtTip = (s: string): string => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');

export type LabelText = (m: DnaModule) => { title: string; variant: string; reason: string };

export class Hud {
  private mode = 'workbench';
  private trialMode = false;
  private audio: { muted: boolean; timbre: string } = { muted: false, timbre: 'musicbox' };
  private lastResult: Parameters<Hud['showResult']>[0] = null;
  private readonly labelBox: HTMLElement;
  private readonly svg: SVGSVGElement;
  private readonly tag: HTMLElement;
  private readonly eqBars: NodeListOf<HTMLElement>;
  private readonly badges = new Map<DnaModule, HTMLElement>();

  constructor(
    private readonly telemetry: HTMLElement,
    labels: HTMLElement,
    tag: HTMLElement,
  ) {
    this.labelBox = labels;
    this.tag = tag;
    this.eqBars = telemetry.querySelectorAll<HTMLElement>('#eq-btn i');
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.classList.add('leaders');
    labels.appendChild(this.svg);
  }

  setTelemetry(spec: OrigamiChimeraSpec, paperclips: number): void {
    const el0 = this.telemetry;
    const set = (k: string, v: string): void => {
      const el = el0.querySelector(`[data-k="${k}"]`);
      if (el) el.textContent = v;
    };
    set('grade', spec.grade);
    set('score', spec.total.toFixed(1));
    set('clips', String(paperclips));
    el0.dataset.grade = spec.grade;
    el0.title = `${t(`paradigm.${spec.paradigm.primary}`)} · ${t(`module.aeroFx.${spec.appearance.aeroFx.trailStyle}.name`)}`;
  }

  relabel(): void {
    this.setFlightMode(this.mode, this.trialMode);
    this.setAudio(this.audio.muted, this.audio.timbre);
    if (this.lastResult && !document.getElementById('result')?.hidden) this.showResult(this.lastResult);
  }

  private field(k: string): HTMLElement | null {
    return document.querySelector(`[data-k="${k}"]`);
  }

  /** Updates primary button (`▶ 开始` for own plane vs `🛸 试飞` for Showroom skin) + body flight state. */
  setFlightMode(mode: string, trial = false): void {
    this.mode = mode;
    this.trialMode = trial;
    const b = document.getElementById('launch-btn');
    if (b) {
      const launchLabel = trial ? `🛸 ${esc(t('game.trial'))}` : `▶ ${esc(t('game.start'))}`;
      const backLabel = trial ? `↩ ${esc(t('showroom.back'))}` : `↩ ${esc(t('ui.workbench'))}`;
      b.innerHTML = mode === 'workbench' ? `${launchLabel} <kbd>Space</kbd>` : `${backLabel} <kbd>Esc</kbd>`;
      b.classList.toggle('on', mode !== 'workbench');
      b.classList.toggle('trial', trial);
    }
    document.body.dataset.flight = mode;
    if (mode !== 'landed') this.showResult(null);
  }

  setDistance(m: number): void {
    const el = this.field('dist');
    if (el) el.textContent = m.toFixed(0);
  }

  setGhost(info: { grade: string; distanceM: number } | null): void {
    const badge = document.getElementById('ghost-badge');
    const btn = document.getElementById('ghost-btn');
    const sBtn = document.getElementById('studio-ghost-btn');
    if (!badge || !btn) return;
    badge.hidden = !info;
    btn.classList.toggle('on', !!info);
    sBtn?.classList.toggle('on', !!info);
    const el = this.field('ghost');
    if (el && info) el.textContent = `${info.grade} · ${info.distanceM.toFixed(0)} m`;
  }

  setAudio(muted: boolean, timbre: string): void {
    this.audio = { muted, timbre };
    const b = document.getElementById('audio-btn');
    if (b) {
      b.textContent = muted ? '🔇' : '🔊';
      b.setAttribute('aria-label', muted ? t('ui.unmute') : t('ui.mute'));
    }
    const eq = document.getElementById('eq-btn');
    eq?.classList.toggle('muted', muted);
    const el = this.field('timbre');
    if (el) el.textContent = t(`ui.timbre.${timbre}`);
  }

  setEq(energy: number[]): void {
    this.eqBars.forEach((bar, i) => {
      const scale = `scaleY(${Number((0.18 + 0.82 * Math.min(1, energy[i] ?? 0)).toFixed(3))})`;
      if (bar.style.transform !== scale) bar.style.transform = scale;
    });
  }

  restoreResult(): void {
    this.showResult(this.lastResult);
  }

  showResult(
    r: {
      grade: string;
      distanceM: number;
      gatesPassed: number;
      crashed: boolean;
      ghostDelta: number | null;
      diagnosis?: FlightDiagnosis;
      mission?: { step: number; titleKey: string; hintKey: string; eval: MissionEvaluation; hasNext: boolean; quizScore?: { points: number; first: number; total: number } };
      labEntryStep?: number;
      trialSkinNameKey?: string;
      prologue?: boolean;
      pilotName?: string;
      awakenedSkin?: { icon: string; nameKey: string; tierKey: string; descKey: string };
    } | null,
  ): void {
    const box = document.getElementById('result');
    if (!box) return;
    if (!r || this.mode !== 'landed') {
      box.hidden = true;
      return;
    }
    this.lastResult = r;
    box.classList.toggle('quiz-result', !!r.mission?.quizScore);
    const isPrologue = !!r.prologue;
    const isTrial = !!r.trialSkinNameKey && !isPrologue;
    const heading = box.querySelector<HTMLElement>('[data-k="r-heading"]')!;
    heading.hidden = !r.mission && !r.labEntryStep;
    heading.textContent = r.mission
      ? `${t('mission.ui.stageTag', { n: r.mission.step })} · ${t(r.mission.titleKey)}`
      : t('result.labFlight');
    const enterAcademy = box.querySelector<HTMLButtonElement>('#result-enter-academy')!;
    enterAcademy.hidden = !r.labEntryStep;
    if (r.labEntryStep) enterAcademy.textContent = t('result.enterAcademy', { n: r.labEntryStep });
    const set = (k: string, v: string): void => {
      const el = box.querySelector(`[data-k="${k}"]`);
      if (el) el.textContent = v;
    };
    set('r-grade', r.grade);
    set('r-dist', `${r.distanceM.toFixed(0)} m${r.crashed ? ` · ${t('ui.result.crash')}` : ''}`);
    set('r-gates', `${r.gatesPassed}/5`);
    const gw = box.querySelector<HTMLElement>('[data-k="r-ghost-wrap"]');
    if (gw) gw.hidden = r.ghostDelta === null;
    if (r.ghostDelta !== null) set('r-ghost', `${r.ghostDelta >= 0 ? '+' : '−'}${Math.abs(r.ghostDelta).toFixed(0)} m`);
    box.dataset.grade = r.grade;
    box.classList.toggle('better', (r.ghostDelta ?? 0) > 0);
    box.classList.toggle('crashed', r.crashed);

    const trialNote = document.getElementById('result-trial-note');
    const prologueStory = document.getElementById('result-prologue-story');
    const prologueBtn = document.getElementById('result-prologue-begin') as HTMLButtonElement | null;
    const craftBtn = document.getElementById('result-craft') as HTMLButtonElement | null;
    const backBtn = document.getElementById('result-back') as HTMLButtonElement | null;
    const replayBtn = document.getElementById('result-replay') as HTMLButtonElement | null;
    const nextBtn = document.getElementById('result-next') as HTMLButtonElement | null;

    const pname = r.pilotName?.trim() || t('story.defaultName');
    const isGrandFinaleWin = !isPrologue && !isTrial && r.mission?.step === 6 && r.mission.eval.stars >= 1;
    const isStage5Milestone = !isPrologue && !isTrial && !r.awakenedSkin && r.mission?.step === 5 && r.mission.eval.stars >= 1;
    if (prologueStory) {
      if (isPrologue) {
        prologueStory.innerHTML = `
          <div class="prologue-verdict">
            <b>📉 ${esc(t('prologue.landTitleNamed', { name: pname }))}</b>
            <p>${fmtTip(t('prologue.landBodyNamed', { name: pname }))}</p>
          </div>`;
        prologueStory.hidden = false;
      } else if (isGrandFinaleWin) {
        prologueStory.innerHTML = `
          <div class="prologue-verdict coronation">
            <b>🌌 ${esc(t('story.finale.title', { name: pname }))}</b>
            <p>${fmtTip(t('story.finale.body', { name: pname }))}</p>
            <button id="result-watch-ascension" type="button" class="pill on" style="margin-top:8px">🌌 ${esc(t('cutscene.ascend.replayBtn'))}</button>
          </div>`;
        prologueStory.hidden = false;
      } else if (r.awakenedSkin) {
        const sk = r.awakenedSkin;
        prologueStory.innerHTML = `
          <div class="prologue-verdict coronation">
            <b>${sk.icon} ${esc(t('result.skinAwakened', { name: t(sk.nameKey) }))}</b>
            <p>${esc(t(sk.tierKey))} · ${esc(t(sk.descKey))}</p>
          </div>`;
        prologueStory.hidden = false;
      } else if (isStage5Milestone) {
        prologueStory.innerHTML = `
          <div class="prologue-verdict coronation">
            <b>⚡ ${esc(t('result.stage5GateTitle'))}</b>
            <p>${esc(t('result.stage5GateBody'))}</p>
          </div>`;
        prologueStory.hidden = false;
      } else {
        prologueStory.hidden = true;
      }
    }
    if (prologueBtn) prologueBtn.hidden = !isPrologue;

    if (trialNote) {
      if (isTrial && r.trialSkinNameKey) {
        trialNote.innerHTML = `✨ ${esc(t('showroom.trialNote', { name: t(r.trialSkinNameKey) }))}`;
        trialNote.hidden = false;
      } else {
        trialNote.hidden = true;
      }
    }
    if (craftBtn) craftBtn.hidden = !isTrial;
    if (backBtn) {
      backBtn.hidden = isPrologue;
      backBtn.textContent = isTrial ? `↩ ${t('showroom.back')}` : t('ui.result.back');
    }
    if (replayBtn) {
      replayBtn.textContent = isPrologue ? `⟲ ${t('prologue.flyAgain')}` : isTrial ? `🛸 ${t('showroom.trialAgain')}` : `▶ ${t('game.startAgain')}`;
      if (isPrologue) replayBtn.classList.remove('on');
    }

    const missionEl = box.querySelector<HTMLElement>('[data-k="r-mission"]');
    if (missionEl) {
      const m = isTrial || isPrologue ? undefined : r.mission;
      if (!m) {
        missionEl.hidden = true;
        if (nextBtn) nextBtn.hidden = true;
        if (replayBtn) replayBtn.classList.toggle('on', !r.labEntryStep);
      } else {
        const ev = m.eval;
        const canNext = ev.stars >= 1 && m.hasNext;
        if (nextBtn) nextBtn.hidden = !canNext;
        if (replayBtn) replayBtn.classList.toggle('on', !canNext);
        if (ev.outputs) {
          const outputPass = ev.outputs.every(o => o.passed);
          const verdict = ev.stars === 3 ? 'school.cleared' : outputPass ? 'school.optimizeAgain' : 'school.tryAgain';
          const rows = ev.outputs.map(o => `<tr><td>${o.passed ? '✓' : '✗'}</td><td><code>${esc(o.input)}</code></td>
            <td><code>${esc(o.expected)}</code></td><td><code>${esc(o.error || o.actual || '—')}</code></td></tr>`).join('');
          missionEl.innerHTML = `<div class="ms-verdict ${canNext || ev.stars === 3 ? 'clear' : 'fail'}">
            <b>${r.crashed ? esc(t('ui.result.crash')) + ' · ' : ''}${esc(t(verdict))}</b>
            ${m.quizScore ? `<p class="quiz-score">${esc(t('school.score', m.quizScore))}</p>` : ''}
            ${ev.checks.map(c => `<p class="quiz-check">${c.passed ? '✓' : '✗'} ${esc(t(c.labelKey))}</p>`).join('')}
            ${ev.stars === 0 ? `<p>${fmtTip(t(m.hintKey))}</p>` : ''}
            <table class="school-results"><thead><tr><th>✓</th><th>${esc(t('school.input'))}</th><th>${esc(t('school.expected'))}</th><th>${esc(t('school.actual'))}</th></tr></thead><tbody>${rows}</tbody></table></div>`;
        } else if (!ev.contractPassed) {
          missionEl.innerHTML = `<div class="ms-verdict fail">
            <b>⚠️ ${esc(t('mission.ui.contractBlocked'))}</b>
            <p>${esc(t(ev.contractReasonKey))}</p>
          </div>`;
        } else {
          const starsHtml = [1, 2, 3]
            .map((k) => `<span class="ms-star${k <= ev.stars ? ' lit' : ''}">${k <= ev.stars ? '★' : '☆'}</span>`)
            .join('');
          const status =
            ev.stars === 3
              ? t('mission.ui.clear3', { step: m.step })
              : ev.stars >= 1
                ? t('mission.ui.clear', { step: m.step, stars: ev.stars })
                : r.gatesPassed === 5 && !r.crashed
                  ? t('mission.ui.notYetGates5', { step: m.step })
                  : t('mission.ui.notYet', { step: m.step, gates: r.gatesPassed });
          const goals = ev.starTargetsKey
            .map((k, idx) => `<li class="${idx + 1 <= ev.stars ? 'done' : ''}"><span>${'★'.repeat(idx + 1)}</span> ${fmtTip(t(k))}</li>`)
            .join('');
          missionEl.innerHTML = `<div class="ms-verdict${ev.stars >= 1 ? ' clear' : ''}">
            <div class="ms-verdict-head"><div class="ms-stars">${starsHtml}</div><b>${esc(status)}</b></div>
            <ul class="ms-goals">${goals}</ul>
          </div>`;
        }
        missionEl.hidden = false;
      }
    }

    const diagEl = box.querySelector<HTMLElement>('[data-k="r-diag"]');
    if (diagEl) {
      const d = isTrial || isPrologue ? undefined : r.diagnosis;
      if (!d) {
        diagEl.hidden = true;
      } else if (!d.crashed && d.fixes.length === 0 && d.causes.length === 0) {
        diagEl.innerHTML = `<div class="diag-perfect">✨ ${esc(t('flight.diag.perfect'))}</div>`;
        diagEl.hidden = false;
      } else {
        const heading = d.crashed ? t('flight.diag.crashTitle') : t('flight.diag.improveTitle');
        const causesHtml = d.causes.length
          ? `<div class="diag-causes">${d.causes
              .map((c) => {
                const text = t(`flight.cause.${c.key}`, { score: Math.round(c.score), count: c.count ?? 0 });
                return `<span class="diag-cause ${c.score < 50 || c.key === 'hardware' ? 'bad' : 'warn'}">${esc(text)}</span>`;
              })
              .join('')}</div>`
          : '';
        const fixesHtml = d.fixes.length
          ? `<div class="diag-sub">${esc(t('flight.diag.fixHeading'))}</div>
             <ol class="diag-fixes">${d.fixes
               .map((f) => {
                 const cnt = f.count > 1 ? `<span class="diag-cnt">×${f.count}</span>` : '';
                 const pts = f.points > 0 ? `<span class="diag-pts">−${f.points.toFixed(0)}</span>` : '';
                 return `<li class="diag-fix sev-${f.severity}">
                   <div class="diag-fix-top">
                     <span class="diag-fix-title"><b>${esc(t(f.titleKey))}</b>${cnt}${pts}</span>
                     <button type="button" class="diag-jump" data-fix-line="${f.line}">${esc(t('flight.diag.jumpFix', { line: f.line }))}</button>
                   </div>
                   <div class="diag-fix-tip">${fmtTip(t(f.tipKey))}</div>
                 </li>`;
               })
               .join('')}</ol>`
          : '';
        diagEl.innerHTML = `<div class="diag-head">${d.crashed ? '💥 ' : '🧭 '}${esc(heading)}</div>${causesHtml}${fixesHtml}`;
        diagEl.hidden = false;
      }
    }
    box.hidden = false;
  }

  showLabels(labels: ModuleLabel[], visible: boolean, minX: number, width: number, height: number, text?: LabelText): void {
    this.labelBox.classList.toggle('on', visible);
    if (!visible) return;
    const cx = (minX + width) / 2;
    const placed = labels
      .filter((l) => l.visible)
      .map((l) => {
        const right = l.x >= cx;
        return { l, right, x: right ? Math.min(width - 250, l.x + 70) : Math.max(minX + 16, l.x - 250), y: l.y - 22 };
      })
      .sort((a, b) => a.y - b.y);
    for (const side of [true, false]) {
      const col = placed.filter((p) => p.right === side);
      for (let i = 1; i < col.length; i++) col[i]!.y = Math.max(col[i]!.y, col[i - 1]!.y + 64);
      for (const p of col) p.y = Math.min(Math.max(70, p.y), height - 140);
    }
    let lines = '';
    for (const p of placed) {
      let el = this.badges.get(p.l.module);
      if (!el) {
        el = document.createElement('div');
        el.className = 'callout';
        this.labelBox.appendChild(el);
        this.badges.set(p.l.module, el);
      }
      const lt = text ? text(p.l.module) : { title: p.l.title, variant: p.l.variant, reason: p.l.reason };
      const html = `<div class="callout-title">${esc(lt.title)} <code>${esc(lt.variant)}</code></div><div class="callout-reason">${esc(lt.reason)}</div>`;
      if (el.dataset.html !== html) {
        el.innerHTML = html;
        el.dataset.html = html;
      }
      el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
      const ex = p.right ? p.x : p.x + 234;
      lines += `<line x1="${p.l.x.toFixed(1)}" y1="${p.l.y.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${(p.y + 22).toFixed(1)}"/><circle cx="${p.l.x.toFixed(1)}" cy="${p.l.y.toFixed(1)}" r="3"/>`;
    }
    this.svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    this.svg.setAttribute('width', String(width));
    this.svg.setAttribute('height', String(height));
    this.svg.innerHTML = lines;
  }

  showTag(title: string | null, x: number, y: number, because = '', hint = ''): void {
    if (!title) {
      this.tag.hidden = true;
      return;
    }
    this.tag.hidden = false;
    const html = `<b>${esc(title)}</b>${because ? `<span class="tag-why">${esc(because)}</span>` : ''}${hint ? `<span class="tag-hint">${esc(hint)}</span>` : ''}`;
    if (this.tag.dataset.html !== html) {
      this.tag.innerHTML = html;
      this.tag.dataset.html = html;
    }
    const w = this.tag.offsetWidth || 220;
    const h = this.tag.offsetHeight || 48;
    const px = x + 16 + w > window.innerWidth - 8 ? x - 16 - w : x + 16;
    const py = Math.min(window.innerHeight - h - 8, y + 14);
    this.tag.style.transform = `translate(${Math.round(px)}px, ${Math.round(py)}px)`;
  }
}
