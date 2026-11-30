import type { Example, MissionDef } from './index';

// Each pair is one editable line: starter text, followed by the corrected Python.
type Line = string | readonly [string, string];
function lesson(step: MissionDef['step'], id: string, quizKind: NonNullable<MissionDef['quizKind']>, lines: Line[], publicSample: Example, examples: Example[], optimization?: MissionDef['optimization']): MissionDef {
  const repairs = lines.flatMap((line, i) => typeof line === 'string' ? [] : [i]);
  const snapshot = (repairsApplied: number) => lines.map((line, i) =>
    typeof line === 'string' ? line : repairs.slice(0, repairsApplied).includes(i) ? line[1] : line[0],
  ).join('\n') + '\n';
  const prefix = `school.m${step}`;
  const manual = lines[repairs[3] ?? -1];
  const lineRepairs = lines.filter((line): line is readonly [string, string] => typeof line !== 'string').slice(0, 3);
  return {
    step, id, language: 'python', fileName: `quiz_0${step}.py`, publicSample, examples, quizKind, optimization,
    titleKey: prefix + '.title', storyKey: prefix + '.story', hintKey: prefix + '.hint',
    contractFailKey: 'school.tryAgain',
    starTargetsKey: [optimization ? 'school.optimizationGoal' : 'school.allCases', 'school.allCases', 'school.allCases'],
    starterCode: snapshot(0), rescueSteps: [snapshot(1), snapshot(2), snapshot(3)],
    solutionCode: snapshot(repairs.length), lineRepairs, manualLine: typeof manual === 'object' ? manual[0] : undefined,
    evaluate(_code, _facts, _spec, track, outputs) {
      const checks = optimization && outputs && outputs.every(o => !o.error)
        ? [{ key: optimization, labelKey: 'school.' + optimization, passed: outputs.every(o => o.optimizationMet === true) }]
        : [];
      const correct = outputs?.length === examples.length && outputs.every(o => o.passed) && checks.every(c => c.passed);
      return { missionId: id, contractPassed: !!correct, contractReasonKey: this.contractFailKey,
        checks, stars: track && correct ? 3 : 0, starTargetsKey: this.starTargetsKey, outputs };
    },
  };
}

export const CLASSROOM_MISSIONS: readonly MissionDef[] = [
  lesson(1, 'm1-iron-anchors', 'debug', [
    'seconds = int(input())',
    ['minutes = seconds // 100', 'minutes = seconds // 60'],
    ['rest = seconds % 100', 'rest = seconds % 60'],
    ['print(rest, minutes)', 'print(minutes, rest)'],
  ], { input: '125', expected: '2 5' }, [{ input: '3674', expected: '61 14' }, { input: '60', expected: '1 0' }, { input: '9', expected: '0 9' }]),
  lesson(2, 'm2-tail-rudder', 'debug', [
    ['score = len(input())', 'score = int(input())'],
    ['if score > 90:', 'if score >= 90:'],
    '    print("A")',
    ['elif score > 60:', 'elif score >= 60:'],
    '    print("B")',
    'else:',
    '    print("C")',
  ], { input: '75', expected: 'B' }, [{ input: '90', expected: 'A' }, { input: '60', expected: 'B' }, { input: '59', expected: 'C' }]),
  lesson(3, 'm3-needle-nose', 'fill', [
    'n = int(input())',
    ['total = ___1___', 'total = 0'],
    ['for i in range(1, ___2___):', 'for i in range(1, n + 1):'],
    ['    if ___3___:', '    if i % 2 == 0:'],
    '        total = total + i',
    'print(total)',
  ], { input: '6', expected: '12' }, [{ input: '10', expected: '30' }, { input: '5', expected: '6' }, { input: '1', expected: '0' }]),
  lesson(4, 'm4-spread-wings', 'fill', [
    'n = int(input())',
    ['count = ___1___', 'count = 0'],
    ['for i in range(___2___):', 'for i in range(n):'],
    '    score = int(input())',
    ['    if ___3___:', '    if score >= 60:'],
    '        count = count + 1',
    'print(count)',
  ], { input: '4\n80\n59\n60\n91', expected: '3' }, [{ input: '5\n61\n78\n44\n90\n100', expected: '4' }, { input: '1\n60', expected: '1' }, { input: '2\n48\n52', expected: '0' }]),
  lesson(5, 'm5-hex-shield', 'optimize', [
    'temps = list(map(int, input().split()))',
    ['highest = sorted(temps)[0]', 'highest = temps[0]'],
    ['for temp in sorted(temps):', 'for temp in temps:'],
    ['    if temp >= highest:', '    if temp > highest:'],
    ['        highest = sorted([highest, temp])[-1]', '        highest = temp'],
    'print(highest)',
  ], { input: '18 24 20', expected: '24' }, [{ input: '12 15 9 27', expected: '27' }, { input: '-7 -2 -5 -2', expected: '-2' }, { input: '-4', expected: '-4' }], 'noSort'),
  lesson(6, 'm6-royal-master', 'optimize', [
    'n = int(input())',
    'target = input()',
    'position = 0',
    ['for i in range(n):', 'for i in range(1, n + 1):'],
    '    name = input()',
    ['    if name == target and position == 0:', '    if name == target:'],
    ['        position = i + 1', '        position = i'],
    ['        continue', '        break'],
    'print(position)',
  ], { input: '3\nWu\nLi\nWu\nChen', expected: '2' }, [{ input: '3\nLi\nLi\nWu\nLi', expected: '1', readLimit: 3 }, { input: '3\nChen\nLi\nWu\nChen', expected: '3', readLimit: 5 }, { input: '2\nLin\nLi\nWu', expected: '0', readLimit: 4 }], 'earlyStop'),
];

export function manualFixLine(mission: MissionDef, code: string): number | undefined {
  if (!mission.manualLine) return;
  const index = code.split('\n').findIndex(line => line.trim() === mission.manualLine!.trim());
  if (index >= 0) return index + 1;
}

export function nextLineRepair(mission: MissionDef, code: string, slot?: number): string | undefined {
  const lines = code.split('\n');
  const repairs = mission.lineRepairs ?? [];
  for (const [index, [before, after]] of repairs.entries()) {
    if (slot !== undefined && index !== slot) continue;
    const normalized = (s: string) => s.trim().replace(/;$/, '').trimEnd();
    let i = lines.findIndex(line => normalized(line) === before.trim());
    if (i < 0 && mission.quizKind === 'fill') {
      const [prefix, suffix] = before.split(/___[123]___/);
      if (suffix === undefined) continue;
      // An inline field can already contain an attempted answer. Match its surrounding template.
      const matches = (line: string) => line.startsWith(prefix!) && line.trimEnd().endsWith(suffix);
      i = lines.findIndex(matches);
      if (i >= 0 && lines.slice(i + 1).some(matches)) continue;
    }
    if (i < 0 || normalized(lines[i]!) === after.trim()) continue;
    lines[i] = after;
    return lines.join('\n');
  }
}
