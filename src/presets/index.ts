// Curated presets: 4 concept-art archetypes + the 5-step classroom refactor ladder.
// Samples are written to hit the rules; rules are never tuned to fit samples.
// Pure TypeScript (plain strings, no file I/O).
import type { Language } from '../analysis/types';
import type { Grade, NoseVariant, PaperVariant, TailVariant, TrailStyle, WingVariant } from '../spec/types';

export interface PresetExpectation {
  grade?: Grade;
  nose?: NoseVariant;
  wings?: WingVariant;
  tail?: TailVariant;
  paper?: PaperVariant;
  trail?: TrailStyle;
  minPaperclips?: number;
}

export interface Preset {
  id: string;
  group: 'archetype' | 'ladder';
  language: Language;
  title: { en: string; zh: string };
  blurb: { en: string; zh: string };
  /** Ladder position 1..5 for ladder presets. */
  step?: number;
  code: string;
  expect: PresetExpectation;
}

const lines = (...l: string[]): string => l.join('\n') + '\n';

// ------------------------------------------------------------------ archetypes

const ROYAL_OOP = lines(
  '"""Royal flight log: a tidy, typed, object-oriented hangar."""',
  'from dataclasses import dataclass, field',
  'import logging',
  '',
  'LOGGER = logging.getLogger(__name__)',
  'MAX_ALTITUDE = 120',
  'MIN_SPEED = 3',
  '',
  '',
  '@dataclass',
  'class Flight:',
  '    """One recorded flight with its altitude samples."""',
  '',
  '    pilot: str',
  '    samples: list[int] = field(default_factory=list)',
  '',
  '    def record(self, altitude: int) -> None:',
  '        """Store one altitude sample after validating it."""',
  '        # Reject impossible readings early.',
  '        if altitude < 0 or altitude > MAX_ALTITUDE:',
  '            raise ValueError(f"altitude out of range: {altitude}")',
  '        self.samples.append(altitude)',
  '',
  '    def peak(self) -> int:',
  '        """Return the highest altitude reached so far."""',
  '        return max(self.samples, default=0)',
  '',
  '',
  'class Hangar:',
  '    """Keeps every flight and answers questions about them."""',
  '',
  '    def __init__(self, name: str) -> None:',
  '        """Create an empty hangar with a display name."""',
  '        self.name = name',
  '        self.flights: list[Flight] = []',
  '',
  '    def add(self, flight: Flight) -> None:',
  '        """Park a finished flight in the hangar."""',
  '        self.flights.append(flight)',
  '',
  '    def best_pilot(self) -> str:',
  '        """Name the pilot whose flight climbed highest."""',
  '        if not self.flights:',
  '            return "nobody"',
  '        best = max(self.flights, key=lambda item: item.peak())',
  '        return best.pilot',
  '',
  '    def load(self, raw_values: list[str], pilot: str) -> Flight:',
  '        """Parse text samples into a flight, skipping bad readings."""',
  '        flight = Flight(pilot)',
  '        for raw in raw_values:',
  '            try:',
  '                flight.record(int(raw))',
  '            except ValueError as error:',
  '                # Keep flying: log the bad sample and move on.',
  '                LOGGER.warning("skipped %s: %s", raw, error)',
  '        self.add(flight)',
  '        return flight',
  '',
  '',
  'def test_peak() -> None:',
  '    """Peak returns the highest stored sample."""',
  '    flight = Flight("ada")',
  '    flight.record(MIN_SPEED)',
  '    flight.record(MAX_ALTITUDE)',
  '    assert flight.peak() == MAX_ALTITUDE',
  '',
  '',
  'def test_best_pilot() -> None:',
  '    """The best pilot is the one with the highest peak."""',
  '    hangar = Hangar("north")',
  '    hangar.load(["10", "90"], "ada")',
  '    hangar.load(["5", "oops"], "linus")',
  '    assert hangar.best_pilot() == "ada"',
  '    assert len(hangar.flights) == 2',
  '',
  '',
  'if __name__ == "__main__":',
  '    test_peak()',
  '    test_best_pilot()',
  '    print("royal hangar ready")',
);

const VORTEX_ASYNC = `/** Weather relay: fetches station readings concurrently and summarizes them. */
export interface Reading {
  station: string;
  windSpeed: number;
}

const RETRY_LIMIT = 3;
const BASE_URL = 'https://example.invalid/api';

/** Wait for the given number of milliseconds. */
export async function pause(ms: number): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/** Fetch one station, retrying a few times before giving up. */
export async function fetchReading(station: string): Promise<Reading> {
  for (let attempt = 1; attempt <= RETRY_LIMIT; attempt++) {
    try {
      const response = await fetch(\`\${BASE_URL}/\${station}\`);
      return (await response.json()) as Reading;
    } catch (error) {
      console.warn(\`retry \${attempt} for \${station}\`, error);
      await pause(attempt * 100);
    }
  }
  throw new Error(\`station \${station} unavailable\`);
}

/** Fetch every station in parallel and keep the successful readings. */
export async function collect(stations: string[]): Promise<Reading[]> {
  const results = await Promise.allSettled(stations.map((name) => fetchReading(name)));
  return results
    .filter((r): r is PromiseFulfilledResult<Reading> => r.status === 'fulfilled')
    .map((r) => r.value);
}

/** Average wind speed across readings, or zero when empty. */
export function averageWind(readings: Reading[]): number {
  if (readings.length === 0) {
    return 0;
  }
  const total = readings.reduce((sum, reading) => sum + reading.windSpeed, 0);
  return total / readings.length;
}

/** Entry point: collect every station, then report the average. */
export async function main(): Promise<void> {
  const readings = await collect(['north', 'harbor', 'summit']);
  const wind = averageWind(readings);
  console.log(\`average wind \${wind.toFixed(1)} m/s\`);
}
`;

const FRACTAL_RECURSION = lines(
  '"""Recursive geometry helpers: fractals, factorials and memoized sequences."""',
  'from functools import lru_cache',
  'import math',
  '',
  'GOLDEN_RATIO = (1 + math.sqrt(5)) / 2',
  'KOCH_SEGMENTS = 4',
  'KOCH_SHRINK = 3',
  'DEMO_STEPS = 5',
  '',
  '',
  '@lru_cache(maxsize=None)',
  'def fibonacci(n: int) -> int:',
  '    """Return the n-th Fibonacci number using memoized recursion."""',
  '    if n < 2:',
  '        return n',
  '    return fibonacci(n - 1) + fibonacci(n - 2)',
  '',
  '',
  'def factorial(n: int) -> int:',
  '    """Return n! computed recursively."""',
  '    return 1 if n <= 1 else n * factorial(n - 1)',
  '',
  '',
  'def koch_length(depth: int, side: float = 1.0) -> float:',
  '    """Length of a Koch curve after the given number of refinements."""',
  '    if depth == 0:',
  '        return side',
  '    return KOCH_SEGMENTS * koch_length(depth - 1, side / KOCH_SHRINK)',
  '',
  '',
  'def gcd(left: int, right: int) -> int:',
  '    """Greatest common divisor by Euclid\'s recursive rule."""',
  '    return left if right == 0 else gcd(right, left % right)',
  '',
  '',
  'def spiral_radius(turn: int) -> float:',
  '    """Radius of a golden spiral after the given number of turns."""',
  '    return GOLDEN_RATIO ** turn',
  '',
  '',
  'if __name__ == "__main__":',
  '    for step in range(DEMO_STEPS):',
  '        print(step, fibonacci(step), factorial(step), koch_length(step))',
);

const SPAGHETTI_SCRIPT = lines(
  'import os, sys',
  'from math import *',
  '# TODO: clean this up later',
  'data = []',
  'list = [3, 7, 42, 13, 99, 105]',
  'sum = 0',
  'userName = "pilot"',
  'def doStuff(a, b=[]):',
  '    global sum',
  '    for i in list:',
  '        if i > 5 and i < 200 or i == 42 and i != 7 or i == 99:',
  '            if i < 150:',
  '                if i % 2 == 1:',
  '                    for j in range(3):',
  '                        if j != 1:',
  '                            while True:',
  '                                if i == 13:',
  '                                    try:',
  '                                        sum=sum+eval(str(i))',
  '                                    except:',
  '                                        pass',
  '                                print("loop", i,j, userName, a, b, data, sum)',
  '    b.append(a)',
  '    return b',
  '    print("done")',
  'temp = doStuff(1)',
  'try:',
  '    value = int(userName)',
  'except:',
  '    pass',
  'for k in temp:',
  '    if k:',
  '        data.append(k*42)',
  '        myResult=k*42+sum*3',
  'stuff = [d*2 for d in data if d>7 and d<500 or d==42 and d!=99]',
  'print(data, sum, myResult, stuff, "this line keeps going and going so nobody can read it")',
  'print("total of everything that happened in this very long script run was", sum, data)',
  'print("and the final answer after all the loops and the retries is", myResult, value)',
);

// ------------------------------------------------------------------ classroom ladder: grade statistics

const LADDER_1 = lines(
  'import os',
  'from math import *',
  's = [88, 92, 79, 65, 95, 70, 58]',
  'sum = 0',
  'myList = []',
  'max_val = 100',
  'min_val = 0',
  'def calcStuff(x, l=[]):',
  '    global sum',
  '    for i in x:',
  '        if i>min_val:',
  '            if i<=max_val:',
  '                if i>=60 and i!=99 or i==100 and i>0 or i==65:',
  '                    while True:',
  '                        try:',
  '                            if i!=0:',
  '                                sum=sum+eval(str(i))',
  '                                l.append(i)',
  '                        except:',
  '                            pass',
  '                        print("ok, this value was counted and the running sum is now",i,sum,l,myList,x)',
  '    return l',
  '    print("done")',
  'temp = calcStuff(s)',
  'data = temp',
  'res = [v for v in data if v>0 and v<=max_val or v==max_val and v!=min_val or myList]',
  'stuff = len(res)',
  'try:',
  '    resultValue=sum/len(temp)',
  'except:',
  '    resultValue=0',
  'if resultValue>90:',
  '    print("A grade for the whole class, because the average was",resultValue,res)',
  'elif resultValue>80:',
  '    print("B grade for the whole class, because the average was",resultValue,res)',
  'else:',
  '    print("C",resultValue)',
);

const LADDER_2 = lines(
  'import os',
  'from math import *',
  'scores = [88, 92, 79, 65, 95, 70, 58]',
  'passed_total = 0',
  'MAX_SCORE = 100',
  'MIN_SCORE = 0',
  'def collect_passing(all_scores, passing=[]):',
  '    global passed_total',
  '    for score in all_scores:',
  '        if score > MIN_SCORE:',
  '            if score <= MAX_SCORE:',
  '                if score >= 60 and score != 99 or score == 100 and score > 0 or score == 65:',
  '                    while True:',
  '                        try:',
  '                            if score != 0:',
  '                                passed_total = passed_total + eval(str(score))',
  '                                passing.append(score)',
  '                        except:',
  '                            pass',
  '                        print("ok", score, passed_total, passing)',
  '    return passing',
  '    print("done")',
  'passing_scores = collect_passing(scores)',
  'try:',
  '    average = passed_total / len(passing_scores)',
  'except:',
  '    average = 0',
  'if average > 90:',
  '    print("A", average)',
  'elif average > 80:',
  '    print("B", average)',
  'else:',
  '    print("C", average)',
);

const LADDER_3 = lines(
  'PASS_MARK = 60',
  'MAX_SCORE = 100',
  'A_LINE = 90',
  'B_LINE = 80',
  '',
  '',
  'def is_valid(score):',
  '    return 0 < score <= MAX_SCORE',
  '',
  '',
  'def collect_passing(all_scores):',
  '    passing = []',
  '    for score in all_scores:',
  '        if not is_valid(score):',
  '            continue',
  '        if score >= PASS_MARK:',
  '            passing.append(score)',
  '    return passing',
  '',
  '',
  'def average(values):',
  '    try:',
  '        return sum(values) / len(values)',
  '    except:',
  '        return 0',
  '',
  '',
  'def letter(mean):',
  '    if mean > A_LINE:',
  '        return "A"',
  '    if mean > B_LINE:',
  '        return "B"',
  '    return "C"',
  '',
  '',
  'scores = [88, 92, 79, 65, 95, 70, 58]',
  'mean = average(collect_passing(scores))',
  'print(letter(mean), mean)',
);

const LADDER_4 = lines(
  '"""Grade statistics for one class: passing scores, mean and letter."""',
  'PASS_MARK = 60',
  'MAX_SCORE = 100',
  'A_LINE = 90',
  'B_LINE = 80',
  '',
  '',
  'def is_valid(score):',
  '    """Return True when the score is inside the 1..100 range."""',
  '    return 0 < score <= MAX_SCORE',
  '',
  '',
  'def collect_passing(all_scores):',
  '    """Keep only valid scores that reach the pass mark."""',
  '    return [s for s in all_scores if is_valid(s) and s >= PASS_MARK]',
  '',
  '',
  'def average(values):',
  '    """Mean of the values; an empty list averages to zero."""',
  '    try:',
  '        return sum(values) / len(values)',
  '    except ZeroDivisionError:',
  '        return 0.0',
  '',
  '',
  'def letter(mean):',
  '    """Turn a mean score into a letter grade."""',
  '    if mean > A_LINE:',
  '        return "A"',
  '    if mean > B_LINE:',
  '        return "B"',
  '    return "C"',
  '',
  '',
  'def main():',
  '    """Print the letter and mean for the sample class."""',
  '    scores = [88, 92, 79, 65, 95, 70, 58]',
  '    mean = average(collect_passing(scores))',
  '    print(letter(mean), mean)',
  '',
  '',
  'if __name__ == "__main__":',
  '    main()',
);

const LADDER_5 = lines(
  '"""Grade statistics for one class, as a small typed and tested class."""',
  'PASS_MARK = 60',
  'MAX_SCORE = 100',
  'A_LINE = 90',
  'B_LINE = 80',
  '',
  '',
  'class GradeBook:',
  '    """Holds one class worth of scores and summarizes them."""',
  '',
  '    def __init__(self, scores: list[int]) -> None:',
  '        """Store only the scores inside the valid range."""',
  '        self.scores = [s for s in scores if 0 < s <= MAX_SCORE]',
  '',
  '    def passing(self) -> list[int]:',
  '        """Scores that reach the pass mark."""',
  '        return [s for s in self.scores if s >= PASS_MARK]',
  '',
  '    def average(self) -> float:',
  '        """Mean of the passing scores; zero when nobody passed."""',
  '        passed = self.passing()',
  '        try:',
  '            return sum(passed) / len(passed)',
  '        except ZeroDivisionError:',
  '            return 0.0',
  '',
  '    def letter(self) -> str:',
  '        """Letter grade for the passing average."""',
  '        mean = self.average()',
  '        if mean > A_LINE:',
  '            return "A"',
  '        if mean > B_LINE:',
  '            return "B"',
  '        return "C"',
  '',
  '',
  'def test_grade_book() -> None:',
  '    """The sample class passes six students with a B average."""',
  '    book = GradeBook([88, 92, 79, 65, 95, 70, 58])',
  '    assert len(book.passing()) == 6',
  '    assert book.letter() == "B"',
  '    assert GradeBook([]).average() == 0.0',
  '',
  '',
  'if __name__ == "__main__":',
  '    test_grade_book()',
  '    print(GradeBook([88, 92, 79]).letter())',
);

export const PRESETS: readonly Preset[] = [
  {
    id: 'royal-oop',
    group: 'archetype',
    language: 'python',
    title: { en: 'Royal OOP Glider', zh: '皇家 OOP 滑翔机' },
    blurb: { en: 'Clean, typed, documented Python classes.', zh: '整洁、有类型标注和文档的 Python 类。' },
    code: ROYAL_OOP,
    expect: { grade: 'S', nose: 'needle', wings: 'royal_glider', tail: 'twin_fin', paper: 'ivory_gold', trail: 'gold_notes' },
  },
  {
    id: 'vortex-async',
    group: 'archetype',
    language: 'typescript',
    title: { en: 'Async TS Vortex', zh: '异步 TS 涡流机' },
    blurb: { en: 'Typed async/await pipeline in TypeScript.', zh: '带类型的 TypeScript 异步流水线。' },
    code: VORTEX_ASYNC,
    expect: { tail: 'vortex_canard', paper: 'cobalt_blueprint', trail: 'tesla_vortex', wings: 'supersonic_dart' },
  },
  {
    id: 'fractal-recursion',
    group: 'archetype',
    language: 'python',
    title: { en: 'Recursive Math Fractal', zh: '递归数学分形机' },
    blurb: { en: 'Memoized recursion and number theory.', zh: '带缓存的递归与数论。' },
    code: FRACTAL_RECURSION,
    expect: { wings: 'fractal_batwing', paper: 'obsidian_copper', trail: 'math_halo' },
  },
  {
    id: 'spaghetti-script',
    group: 'archetype',
    language: 'python',
    title: { en: 'Spaghetti Script', zh: '意大利面脚本' },
    blurb: { en: 'Deep nesting, swallowed errors, eval and magic numbers.', zh: '深层嵌套、吞掉错误、eval 和魔法数字。' },
    code: SPAGHETTI_SCRIPT,
    expect: { grade: 'F', nose: 'crushed', wings: 'ragged_scrap', paper: 'graph_scrap', trail: 'glitch_smoke', minPaperclips: 3 },
  },
  {
    id: 'ladder-grade-stats-1',
    group: 'ladder',
    step: 1,
    language: 'python',
    title: { en: 'Ladder 1 · Spaghetti', zh: '阶梯 1 · 意大利面' },
    blurb: { en: 'Starting point: one-letter names, bare except, deep nesting.', zh: '起点：单字母命名、裸 except、深层嵌套。' },
    code: LADDER_1,
    expect: { grade: 'F' },
  },
  {
    id: 'ladder-grade-stats-2',
    group: 'ladder',
    step: 2,
    language: 'python',
    title: { en: 'Ladder 2 · Naming', zh: '阶梯 2 · 好好起名' },
    blurb: { en: 'Same logic, names that say what they hold.', zh: '逻辑不变，名字说清楚它装的是什么。' },
    code: LADDER_2,
    expect: { grade: 'C' },
  },
  {
    id: 'ladder-grade-stats-3',
    group: 'ladder',
    step: 3,
    language: 'python',
    title: { en: 'Ladder 3 · Flat Nesting', zh: '阶梯 3 · 拆平嵌套' },
    blurb: { en: 'Small functions and early returns flatten the pyramid.', zh: '小函数加提前返回，把金字塔拆平。' },
    code: LADDER_3,
    expect: { grade: 'B' },
  },
  {
    id: 'ladder-grade-stats-4',
    group: 'ladder',
    step: 4,
    language: 'python',
    title: { en: 'Ladder 4 · Clean Functions', zh: '阶梯 4 · 干净的函数' },
    blurb: { en: 'Specific exceptions, docstrings, no magic numbers, a main guard.', zh: '具体的异常、文档字符串、去掉魔法数字、加上 main 守卫。' },
    code: LADDER_4,
    expect: { grade: 'A' },
  },
  {
    id: 'ladder-grade-stats-5',
    group: 'ladder',
    step: 5,
    language: 'python',
    title: { en: 'Ladder 5 · Royal OOP', zh: '阶梯 5 · 皇家 OOP' },
    blurb: { en: 'A typed, tested class: every gate passes.', zh: '有类型标注、有测试的类：每道门都能通过。' },
    code: LADDER_5,
    expect: { grade: 'S', wings: 'royal_glider' },
  },
];

export const ARCHETYPES: readonly Preset[] = PRESETS.filter((p) => p.group === 'archetype');
export const LADDER: readonly Preset[] = PRESETS.filter((p) => p.group === 'ladder').sort((a, b) => (a.step ?? 0) - (b.step ?? 0));

export function getPreset(id: string): Preset | undefined {
  return PRESETS.find((p) => p.id === id);
}
