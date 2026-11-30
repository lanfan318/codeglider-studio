import runtime from 'skulpt/dist/skulpt.min.js?raw';
import library from 'skulpt/dist/skulpt-stdlib.js?raw';
import license from 'skulpt/LICENSE?raw';
import bigintLicense from 'jsbi/LICENSE?raw';
import runner from './pythonWorker.js?raw';
import { t } from '../i18n/index';
import type { Example, ExampleOutput, MissionDef } from '../missions/index';

let workerUrl: string | undefined;
type Run = { actual: string; error?: string; reads?: number; sorted?: boolean };

export async function runExamples(code: string, examples: readonly Example[], optimization?: MissionDef['optimization']): Promise<ExampleOutput[]> {
  const fail = (error: string) => examples.map(example => ({ ...example, actual: '', error, passed: false }));
  try {
    workerUrl ??= URL.createObjectURL(new Blob([
      '/*', license, '\n', bigintLicense, '*/\n', runtime, '\n', library, '\n', runner,
    ], { type: 'application/javascript' }));
    const worker = new Worker(workerUrl);
    return await new Promise<ExampleOutput[]>(resolve => {
      const finish = (results: ExampleOutput[]) => {
        clearTimeout(timer);
        worker.terminate();
        resolve(results);
      };
      const timer = window.setTimeout(() => finish(fail(t('school.timeout'))), 4500);
      worker.onerror = () => finish(fail(t('school.runError')));
      worker.onmessage = ({ data }: MessageEvent<Run[]>) => finish(examples.map((example, i) => {
        const result = data[i]!;
        const missingBlank = result.error?.match(/NameError: name '___([123])___' is not defined/);
        const error = missingBlank ? t('school.missingBlank', { n: missingBlank[1]! }) : result.error;
        const optimizationMet = optimization === 'noSort' ? result.sorted === false :
          optimization === 'earlyStop' ? result.reads === example.readLimit : undefined;
        return { ...example, actual: result.actual, error, passed: !error && result.actual === example.expected, optimizationMet };
      }));
      worker.postMessage({ code, inputs: examples.map(example => example.input), optimization });
    });
  } catch {
    return fail(t('school.runError'));
  }
}
