import type { Example, MissionDef } from './index';

// Each pair is one editable line: starter text, followed by the corrected Python.
type Line = string | readonly [string, string];
function lesson(step: MissionDef['step'], id: string, lines: Line[], examples: Example[]): MissionDef {
  const repairs = lines.flatMap((line, i) => typeof line === 'string' ? [] : [i]);
  const snapshot = (repairsApplied: number) => lines.map((line, i) =>
    typeof line === 'string' ? line : repairs.slice(0, repairsApplied).includes(i) ? line[1] : line[0],
  ).join('\n') + '\n';
  const prefix = `school.m${step}`;
  const manual = lines[repairs[3] ?? -1];
  const lineRepairs = lines.filter((line): line is readonly [string, string] => typeof line !== 'string').slice(0, 3);
  return {
    step, id, language: 'python', fileName: `practice_0${step}.py`, examples,
    titleKey: prefix + '.title', storyKey: prefix + '.story', hintKey: prefix + '.hint',
    contractFailKey: 'school.tryAgain',
    starTargetsKey: ['school.allCases', 'school.allCases', 'school.allCases'],
    starterCode: snapshot(0), rescueSteps: [snapshot(1), snapshot(2), snapshot(3)],
    solutionCode: snapshot(repairs.length), lineRepairs, manualLine: typeof manual === 'object' ? manual[0] : undefined,
    evaluate(_code, _facts, _spec, track, outputs) {
      const correct = outputs?.length === examples.length && outputs.every(o => o.passed);
      return { missionId: id, contractPassed: !!correct, contractReasonKey: this.contractFailKey,
        checks: [], stars: track && correct ? 3 : 0, starTargetsKey: this.starTargetsKey, outputs };
    },
  };
}

export const CLASSROOM_MISSIONS: readonly MissionDef[] = [
  lesson(1, 'm1-iron-anchors', [
    'seconds = int(input())',
    ['minutes = seconds // 100', 'minutes = seconds // 60'],
    ['rest = seconds % 100', 'rest = seconds % 60'],
    ['print(rest, minutes)', 'print(minutes, rest)'],
  ], [{ input: '125', expected: '2 5' }, { input: '60', expected: '1 0' }, { input: '9', expected: '0 9' }]),
  lesson(2, 'm2-tail-rudder', [
    ['score = len(input())', 'score = int(input())'],
    ['if score > 90:', 'if score >= 90:'],
    '    print("A")',
    ['elif score > 60:', 'elif score >= 60:'],
    '    print("B")',
    'else:',
    '    print("C")',
  ], [{ input: '90', expected: 'A' }, { input: '60', expected: 'B' }, { input: '59', expected: 'C' }]),
  lesson(3, 'm3-needle-nose', [
    'n = int(input())',
    ['total = 1', 'total = 0'],
    ['for i in range(1, n):', 'for i in range(1, n + 1):'],
    ['    if i % 2 == 1:', '    if i % 2 == 0:'],
    '        total = total + i',
    'print(total)',
  ], [{ input: '6', expected: '12' }, { input: '5', expected: '6' }, { input: '1', expected: '0' }]),
  lesson(4, 'm4-spread-wings', [
    'n = int(input())',
    ['count = 1', 'count = 0'],
    ['for i in range(n - 1):', 'for i in range(n):'],
    '    score = int(input())',
    ['    if score > 60:', '    if score >= 60:'],
    '        count = count + 1',
    'print(count)',
  ], [{ input: '4\n80\n59\n60\n91', expected: '3' }, { input: '1\n60', expected: '1' }, { input: '2\n48\n52', expected: '0' }]),
  lesson(5, 'm5-hex-shield', [
    ['days = len(input())', 'days = int(input())'],
    ['highest = 0', 'highest = int(input())'],
    ['for i in range(days):', 'for i in range(days - 1):'],
    '    temp = int(input())',
    ['    if temp < highest:', '    if temp > highest:'],
    '        highest = temp',
    'print(highest)',
  ], [{ input: '3\n18\n24\n20', expected: '24' }, { input: '3\n-7\n-2\n-5', expected: '-2' }, { input: '1\n-4', expected: '-4' }]),
  lesson(6, 'm6-royal-master', [
    'names = input().split()',
    'target = input()',
    ['position = -1', 'position = 0'],
    ['for i in range(len(names) - 1):', 'for i in range(len(names)):'],
    '    if names[i] == target:',
    ['        position = i', '        position = i + 1'],
    ['        continue', '        break'],
    'print(position)',
  ], [{ input: 'Li Wu Li\nLi', expected: '1' }, { input: 'Li Wu Chen\nChen', expected: '3' }, { input: 'Li Wu\nLin', expected: '0' }]),
];

export function manualFixLine(mission: MissionDef, code: string): number | undefined {
  if (!mission.manualLine) return;
  const index = code.split('\n').findIndex(line => line.trim() === mission.manualLine!.trim());
  if (index >= 0) return index + 1;
}

export function nextLineRepair(mission: MissionDef, code: string): string | undefined {
  const lines = code.split('\n');
  for (const [before, after] of mission.lineRepairs ?? []) {
    const i = lines.findIndex(line => line.trim() === before.trim());
    if (i < 0) continue;
    lines[i] = lines[i]!.replace(before.trim(), after.trim());
    return lines.join('\n');
  }
}
