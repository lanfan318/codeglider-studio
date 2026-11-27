// Pure TypeScript. No DOM, no three, no Web Audio in this folder (see .kiro/steering/tech.md).

export type Language = 'python' | 'javascript' | 'typescript';

export type DimensionId = 'structure' | 'modularity' | 'naming' | 'readability' | 'hygiene' | 'guard';

export type Severity = 'info' | 'warn' | 'error';

/** How the teacher's red pen marks the finding on the paper wing. */
export type RedInkStyle = 'circle' | 'wave_underline' | 'arrow_note' | 'margin_bracket' | 'strike' | 'caret';

/** Hardware clipped onto the glider. Negative items come from findings, positive ones from guard strengths. */
export type HardwareKind =
  | 'paperclip'
  | 'sticky_note'
  | 'lead_weight'
  | 'patch_tape'
  | 'hex_shield'
  | 'gold_crest'
  | 'fuel_pod';

export type NegativeHardware = 'paperclip' | 'sticky_note' | 'lead_weight' | 'patch_tape';

/** One piece of scoring evidence. `key` does not contain a line number, so it survives edits above it. */
export interface Finding {
  key: string;
  ruleId: string;
  dimension: DimensionId;
  severity: Severity;
  /** 1-based line. */
  line: number;
  /** 1-based column of the first character. */
  col: number;
  /** 1-based exclusive end column on the same line. */
  endCol: number;
  /** Points removed from (positive) or added to (negative) the dimension after caps. */
  points: number;
  redInkStyle: RedInkStyle;
  hardwareHint: NegativeHardware | null;
  /** i18n key, e.g. `finding.G-1.title`. */
  messageKey: string;
  /** i18n key, e.g. `finding.G-1.tip`. */
  tipKey: string;
  params?: Record<string, string | number>;
}

export interface Token {
  kind: 'ident' | 'number' | 'string' | 'comment' | 'op' | 'newline';
  text: string;
  line: number;
  col: number;
  /** Bracket depth ((, [, {) before this token. */
  depth: number;
}

export interface FunctionFact {
  id: string;
  name: string;
  kind: 'function' | 'method' | 'arrow';
  isAsync: boolean;
  startLine: number;
  endLine: number;
  /** Non-blank, non-comment lines in the body (header excluded). */
  bodyLoc: number;
  params: { name: string; annotated: boolean; anyTyped: boolean; mutableDefault: boolean; line: number; col: number }[];
  returnAnnotated: boolean;
  returnAny: boolean;
  doc: { present: boolean; chars: number; text: string };
  /** Deepest control nesting inside the function, relative to its body (0 = flat). */
  maxNesting: number;
  cyclomatic: number;
  isRecursive: boolean;
  awaitCount: number;
  printCalls: number;
  className?: string;
}

export interface ClassFact {
  id: string;
  name: string;
  startLine: number;
  endLine: number;
  bases: string[];
  methodCount: number;
  doc: { present: boolean; chars: number; text: string };
}

export type IdentifierKind = 'variable' | 'constant' | 'function' | 'class' | 'parameter' | 'loopVar' | 'catchVar';

export interface IdentifierFact {
  name: string;
  kind: IdentifierKind;
  line: number;
  col: number;
  scope: 'module' | 'function' | 'class';
}

export interface HandlerFact {
  line: number;
  col: number;
  types: string[];
  bare: boolean;
  broad: boolean;
  body: 'pass' | 'continue' | 'empty' | 'log' | 'raise' | 'return' | 'other';
}

export interface LineMark {
  line: number;
  col: number;
  endCol: number;
  text: string;
}

export interface CodeFacts {
  version: 1;
  language: Language;
  syntax: { ok: boolean; errors: { line: number; kind: 'unbalanced' | 'indent' | 'unterminated_string' }[] };
  loc: { total: number; code: number; comment: number; blank: number; directive: number };
  indent: { chars: 'space' | 'tab' | 'mixed' | 'none'; inconsistentStep: boolean };
  functions: FunctionFact[];
  classes: ClassFact[];
  identifiers: IdentifierFact[];
  imports: { name: string; module: string; line: number; col: number; wildcard: boolean; used: boolean }[];
  /** Lines holding top-level executable statements (not import/def/class/constant/main guard/docstring). */
  topLevelExecLines: number[];
  hasMainGuard: boolean;
  /** Deepest control nesting anywhere (module level included). */
  maxNesting: number;
  maxNestingLine: number;
  maxCyclomatic: number;
  whileTrueNoExit: LineMark[];
  branchChains: { line: number; arms: number }[];
  handlers: HandlerFact[];
  tests: { asserts: number; trivialAsserts: number };
  async: { asyncFns: number; awaits: number; thenChains: number; floatingCalls: LineMark[] };
  typing: { slots: number; annotated: number; anyCount: number; tsIgnore: LineMark[]; anyMarks: LineMark[] };
  docs: { publicDefs: number; documented: number; moduleDoc: boolean };
  paradigm: {
    classes: number;
    methods: number;
    inheritanceEdges: number;
    selfAccesses: number;
    lambdas: number;
    comprehensions: number;
    hofCalls: number;
    recursiveFunctions: number;
    mathOps: number;
    memoized: number;
    globalWrites: number;
  };
  smells: {
    printCalls: LineMark[];
    todos: LineMark[];
    evalCalls: LineMark[];
    looseEq: LineMark[];
    varDecls: LineMark[];
    magicNumbers: LineMark[];
    longLines: number[];
    trailingWs: number[];
    opSpacing: LineMark[];
    complexExpr: LineMark[];
    mutableDefaults: LineMark[];
    wildcardImports: LineMark[];
    deadCode: LineMark[];
    globalWrites: LineMark[];
    shadowedBuiltins: LineMark[];
    duplicateBlocks: { a: number; b: number; length: number }[];
  };
}
