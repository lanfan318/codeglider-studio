import runtime from 'skulpt/dist/skulpt.min.js?raw';
import library from 'skulpt/dist/skulpt-stdlib.js?raw';
import license from 'skulpt/LICENSE?raw';
import bigintLicense from 'jsbi/LICENSE?raw';
import runner from './pythonWorker.js?raw';
import { t } from '../i18n/index';
import { highlight } from '../scene/materials/syntax';
import type { Example, ExampleOutput, MissionDef } from '../missions/index';

let workerUrl: string | undefined;
type Run = { actual: string; error?: string; syntaxHint?: string; reads?: number; sorted?: boolean };

function comparisonHint(code: string, error?: string): string | undefined {
  const match = error?.match(/^SyntaxError:.*?on line (\d+)/s);
  if (!match) return;
  const line = Number(match[1]);
  const tokens = highlight(code, 'python')[line - 1] ?? [];
  const expression = tokens.map(s => s.kind === 'str' || s.kind === 'com' ? '#' : s.text).join('');
  const split = expression.match(/([<>!=])[ \t]+=/);
  if (split) return t('school.splitOperator', { line, op: split[1] + '=' });
}

export async function executePython(code: string, inputs: readonly string[], optimization?: MissionDef['optimization']): Promise<Run[]> {
  const fail = (error: string) => inputs.map(() => ({ actual: '', error }));
  try {
    workerUrl ??= URL.createObjectURL(new Blob([
      '/*', license, '\n', bigintLicense, '*/\n', runtime, '\n', library, '\n', runner,
    ], { type: 'application/javascript' }));
    const worker = new Worker(workerUrl);
    return await new Promise<Run[]>(resolve => {
      const finish = (results: Run[]) => {
        clearTimeout(timer);
        worker.terminate();
        resolve(results);
      };
      const timer = window.setTimeout(() => finish(fail(t('school.timeout'))), 4500);
      worker.onerror = () => finish(fail(t('school.runError')));
      worker.onmessage = ({ data }: MessageEvent<Run[]>) => finish(data.map(result => {
        const missingBlank = result.error?.match(/NameError: name '___([123])___' is not defined/);
        const error = missingBlank ? t('school.missingBlank', { n: missingBlank[1]! }) : result.error;
        return { ...result, error, syntaxHint: comparisonHint(code, error) };
      }));
      worker.postMessage({ code, inputs, optimization });
    });
  } catch {
    return fail(t('school.runError'));
  }
}

export async function runExamples(code: string, examples: readonly Example[], optimization?: MissionDef['optimization']): Promise<ExampleOutput[]> {
  const runs = await executePython(code, examples.map(e => e.input), optimization);
  return examples.map((example, i) => {
    const { actual, error, syntaxHint, sorted, reads } = runs[i]!;
    const optimizationMet = optimization === 'noSort' ? sorted === false :
      optimization === 'earlyStop' ? reads === example.readLimit : undefined;
    return { ...example, actual, error, syntaxHint, passed: !error && actual.trim() === example.expected, optimizationMet };
  });
}
