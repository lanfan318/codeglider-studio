import { t } from '../i18n/index';
import { highlight } from '../scene/materials/syntax';

const blank = /___([1-3])___/;

function answersFor(template: string, code: string): string[] | null {
  const rows = template.trimEnd().split('\n');
  const actual = code.trimEnd().split('\n');
  if (actual.length !== rows.length) return null;
  const answers: string[] = [];
  for (const [i, row] of rows.entries()) {
    const current = actual[i]!;
    const match = blank.exec(row);
    if (!match) {
      if (current !== row) return null;
      continue;
    }
    const end = row.slice(match.index + match[0].length);
    if (!current.startsWith(row.slice(0, match.index)) || !current.endsWith(end)) return null;
    const value = current.slice(match.index, current.length - end.length);
    answers[Number(match[1]) - 1] = value === match[0] ? '' : value;
  }
  return answers;
}

function ink(parent: HTMLElement, text: string): void {
  for (const segment of highlight(text, 'python')[0] ?? []) {
    const span = document.createElement('span');
    span.className = 't-' + segment.kind;
    span.textContent = segment.text;
    parent.append(span);
  }
}

export class InlineBlanks {
  private template = '';
  private fields: HTMLInputElement[] = [];

  constructor(readonly root: HTMLElement, onChange: (code: string) => void) {
    root.addEventListener('input', () => {
      const code = this.template.replace(/___([1-3])___/g, (marker, n: string) => this.fields[Number(n) - 1]!.value || marker);
      onChange(code);
    });
  }

  fillFromSolution(slot: number, solution: string): void {
    const value = answersFor(this.template, solution)?.[slot];
    const field = this.fields[slot];
    if (!field || value === undefined) throw new Error('Solution does not match the inline blank');
    field.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }

  sync(template: string, code: string, step: number): boolean {
    const answers = answersFor(template, code);
    if (!answers) return false;
    if (this.template !== template) {
      this.template = template;
      this.fields = [];
      this.root.replaceChildren();
      for (const [i, text] of template.trimEnd().split('\n').entries()) {
        const row = document.createElement('div');
        row.className = 'inline-code-line';
        const lineNo = document.createElement('span');
        lineNo.className = 'inline-line-number';
        lineNo.textContent = String(i + 1);
        lineNo.setAttribute('aria-hidden', 'true');
        row.append(lineNo);
        const match = blank.exec(text);
        if (match) {
          ink(row, text.slice(0, match.index));
          const field = document.createElement('input');
          field.type = 'text';
          field.spellcheck = false;
          field.autocomplete = 'off';
          field.setAttribute('autocapitalize', 'off');
          field.dataset.answer = match[1]!;
          this.fields[Number(match[1]) - 1] = field;
          row.append(field);
          ink(row, text.slice(match.index + match[0].length));
        } else ink(row, text);
        this.root.append(row);
      }
    }
    for (const [i, field] of this.fields.entries()) {
      if (field.value !== answers[i]) field.value = answers[i]!;
      field.placeholder = t('school.m' + step + '.blank' + (i + 1));
      field.setAttribute('aria-label', t('school.blank', { n: i + 1 }) + ' · ' + field.placeholder);
      field.size = Math.max(9, Math.min(30, field.value.length + 2));
    }
    return true;
  }
}
