import { executePython } from '../app/runExamples';
import { t } from '../i18n/index';
import type { MissionDef } from '../missions/index';

export class PythonConsole {
  private readonly input: HTMLTextAreaElement;
  private readonly output: HTMLElement;
  private readonly runButton: HTMLButtonElement;
  private mission: MissionDef | null = null;
  private request = 0;

  constructor(private readonly root: HTMLElement, private readonly code: () => string) {
    this.input = root.querySelector('#practice-input')!;
    this.output = root.querySelector('#practice-output')!;
    this.runButton = root.querySelector('#practice-run')!;
    this.runButton.addEventListener('click', () => void this.run());
    root.querySelector('#practice-sample')!.addEventListener('click', () => this.loadSample());
    this.input.addEventListener('input', () => this.clearOutput());
    this.input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        void this.run();
      }
    });
  }

  setMission(mission: MissionDef | null): void {
    if (mission === this.mission) return;
    this.mission = mission;
    this.root.hidden = !mission?.publicSample;
    this.loadSample();
  }

  focus(): void { this.input.focus(); }

  async runSample(): Promise<void> {
    this.loadSample();
    this.root.scrollIntoView({ block: 'nearest' });
    await this.run();
    this.output.scrollIntoView({ block: 'nearest' });
  }

  clearOutput(): void {
    this.request++;
    this.output.hidden = true;
    this.output.textContent = '';
    this.runButton.disabled = false;
  }

  private loadSample(): void {
    this.input.value = this.mission?.publicSample?.input ?? '';
    this.clearOutput();
  }

  private async run(): Promise<void> {
    if (!this.mission?.publicSample || this.runButton.disabled) return;
    const request = ++this.request;
    const code = this.code();
    this.runButton.disabled = true;
    this.output.hidden = false;
    this.output.textContent = t('school.running');
    const [result] = await executePython(code, [this.input.value]);
    if (request !== this.request) return;
    this.runButton.disabled = false;
    if (code !== this.code() || !result) { this.clearOutput(); return; }
    this.output.textContent = result.error ? [result.actual, result.syntaxHint, result.error].filter(Boolean).join('\n') :
      result.actual || t('school.emptyOutput');
  }
}
