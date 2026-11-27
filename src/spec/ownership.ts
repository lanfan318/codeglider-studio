// Line ownership for two-way 3D <-> code highlighting (pure).
// module -> the source lines that shaped it; line -> the modules a finding on that line drives.
import type { CodeFacts, DimensionId } from '../analysis/types';
import type { ModuleId, OrigamiChimeraSpec } from './types';

export const DIMENSION_MODULE: Record<DimensionId, ModuleId> = {
  structure: 'nose',
  modularity: 'wings',
  naming: 'tail',
  readability: 'paper',
  hygiene: 'hardware',
  guard: 'hardware',
};

const DIRECTIVE_KEY: Partial<Record<ModuleId, string>> = { nose: 'nose', wings: 'wings', tail: 'tail', paper: 'paper', aeroFx: 'trail' };

export interface ModuleLines {
  /** Sorted, unique 1-based lines. */
  lines: number[];
  /** The line to scroll to (the most important one), or null. */
  primary: number | null;
}

const uniq = (xs: number[]): number[] => [...new Set(xs.filter((x) => x > 0))].sort((a, b) => a - b);

/** Lines that explain why a module looks the way it does. */
export function moduleLines(spec: OrigamiChimeraSpec, module: ModuleId, facts?: CodeFacts | null): ModuleLines {
  const findingLines = spec.findings.filter((f) => DIMENSION_MODULE[f.dimension] === module && (module !== 'hardware' || f.severity !== 'info')).map((f) => f.line);
  let lines: number[] = [];
  let primary: number | null = null;
  switch (module) {
    case 'hardware': {
      const keyed = new Set(spec.base.hardware.items.flatMap((i) => i.findingKeys));
      const hwLines = spec.findings.filter((f) => keyed.has(f.key)).map((f) => f.line);
      lines = hwLines.length ? hwLines : findingLines;
      primary = lines[0] ?? null;
      break;
    }
    case 'nose': {
      lines = findingLines;
      primary = lines[0] ?? null;
      if (!lines.length && facts?.maxNestingLine) lines = [facts.maxNestingLine];
      break;
    }
    case 'wings': {
      lines = findingLines;
      primary = lines[0] ?? null;
      if (!lines.length && facts) lines = [...facts.functions.map((f) => f.startLine), ...facts.classes.map((c) => c.startLine)];
      break;
    }
    case 'tail': {
      lines = findingLines;
      primary = lines[0] ?? null;
      if (!lines.length && facts) lines = facts.functions.slice(0, 6).map((f) => f.startLine);
      break;
    }
    case 'paper':
      lines = findingLines;
      primary = lines[0] ?? null;
      break;
    case 'aeroFx':
      lines = [];
      break;
  }
  // A cosmetic directive for this module is part of the story too.
  const dk = DIRECTIVE_KEY[module];
  const dl = dk ? spec.overrides.filter((o) => o.accepted && o.key === dk).map((o) => o.line) : [];
  lines = uniq([...lines, ...dl]);
  if (primary === null) primary = lines[0] ?? null;
  return { lines, primary };
}

/** Modules driven by a finding on `line` (for the cursor -> 3D pulse). Errors also pulse the gear. */
export function modulesAtLine(spec: OrigamiChimeraSpec, line: number): ModuleId[] {
  const out = new Set<ModuleId>();
  const keyed = new Set(spec.base.hardware.items.flatMap((i) => i.findingKeys));
  for (const f of spec.findings) {
    if (f.line !== line) continue;
    if (keyed.has(f.key)) out.add('hardware');
    out.add(DIMENSION_MODULE[f.dimension]);
  }
  return [...out];
}
