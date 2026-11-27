// Public entry of the spec layer: source -> OrigamiChimeraSpec. Pure TypeScript, deterministic.
import { analyzeCode, normalizeSource, stripDirectiveLines, type AnalyzeOptions } from '../analysis/index';
import { fnv1a, fnv1aHex } from '../analysis/hash';
import type { CodeFacts } from '../analysis/types';
import { parseDirectives } from './directives';
import { morph, paradigmOf } from './morphogen';
import { scoreFacts } from './scorer';
import type { ModuleSet, OrigamiChimeraSpec, SpecWarning } from './types';

export * from './types';
export { parseDirectives } from './directives';
export { scoreFacts, gradeFor, WEIGHTS, RULES } from './scorer';
export { diffSpecs, explainModule } from './explain';
export { diagnoseFlight, type CauseKey, type FlightCause, type FlightDiagnosis, type FlightFix } from './flightReport';

export interface SpecResult {
  spec: OrigamiChimeraSpec;
  facts: CodeFacts;
}

function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

function applyAppearance(base: ModuleSet, accepted: ReturnType<typeof parseDirectives>['accepted']): ModuleSet {
  const a = clone(base);
  if (accepted.nose) a.nose.variant = accepted.nose as ModuleSet['nose']['variant'];
  if (accepted.wings) a.wings.variant = accepted.wings as ModuleSet['wings']['variant'];
  if (accepted.tail) a.tail.variant = accepted.tail as ModuleSet['tail']['variant'];
  if (accepted.paper) a.paper.variant = accepted.paper as ModuleSet['paper']['variant'];
  if (accepted.tint) a.paper.tint = accepted.tint as ModuleSet['paper']['tint'];
  if (accepted.trail) a.aeroFx.trailStyle = accepted.trail as ModuleSet['aeroFx']['trailStyle'];
  if (accepted.timbre) a.aeroFx.timbre = accepted.timbre as ModuleSet['aeroFx']['timbre'];
  return a;
}

/** Full pipeline. Never throws for string input. */
export function buildSpecWithFacts(source: string, opts: AnalyzeOptions = {}): SpecResult {
  const normalized = normalizeSource(typeof source === 'string' ? source : '');
  const facts = analyzeCode(normalized, opts);
  const code = stripDirectiveLines(normalized);
  const seed = fnv1a(code);
  const blankedLines = normalized.split('\n').map((l) => (/^\s*(?:#|\/\/)\s*@glider\b/.test(l) ? '' : l));
  const score = scoreFacts(facts, blankedLines);
  const paradigm = paradigmOf(facts, score);
  const { base, gates } = morph(facts, score, paradigm, seed);
  const directives = parseDirectives(normalized);
  const appearance = applyAppearance(base, directives.accepted);
  const warnings: SpecWarning[] = [...directives.warnings];
  if (!facts.syntax.ok) {
    for (const e of facts.syntax.errors.slice(0, 5)) warnings.push({ code: 'syntax', line: e.line, messageKey: `syntax.${e.kind}`, detail: e.kind });
  }
  const spec: OrigamiChimeraSpec = {
    schema: 'codeglider.chimera/v1',
    language: facts.language,
    seed,
    sourceHash: fnv1aHex(code),
    scores: score.scores,
    dimensions: score.dimensions,
    total: score.total,
    grade: score.grade,
    caps: score.caps,
    paradigm,
    findings: score.findings,
    base,
    appearance,
    gates,
    overrides: directives.overrides,
    cosmetic: { name: directives.accepted.name ?? null, decal: directives.accepted.decal ?? null },
    warnings,
    stats: {
      loc: facts.loc,
      functions: facts.functions.length,
      classes: facts.classes.length,
      maxNesting: facts.maxNesting,
      maxCyclomatic: facts.maxCyclomatic,
      typeCoverage: score.coverage.types,
      docCoverage: score.coverage.docs,
    },
  };
  return { spec, facts };
}

export function buildSpec(source: string, opts: AnalyzeOptions = {}): OrigamiChimeraSpec {
  return buildSpecWithFacts(source, opts).spec;
}

/** Stable JSON (sorted keys) for hashing and golden comparisons. */
export function stableStringify(x: unknown): string {
  if (x === null || typeof x !== 'object') return JSON.stringify(x);
  if (Array.isArray(x)) return `[${x.map(stableStringify).join(',')}]`;
  const o = x as Record<string, unknown>;
  return `{${Object.keys(o)
    .sort()
    .filter((k) => o[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`)
    .join(',')}}`;
}

export function specHash(spec: OrigamiChimeraSpec): string {
  return fnv1aHex(stableStringify(spec));
}
