// Pure-TS post-flight diagnosis: explains why a glider crashed or lost altitude
// and ranks the highest-impact code fixes with exact line numbers. Zero DOM dependencies.
import type { DimensionId, Severity } from '../analysis/types';
import type { FlightTrack } from '../sim/flight';
import type { OrigamiChimeraSpec } from './types';

export type CauseKey = 'nose' | 'wings' | 'tail' | 'paper' | 'hardware' | 'guard';

export interface FlightCause {
  key: CauseKey;
  dimension: DimensionId;
  score: number;
  count?: number;
}

export interface FlightFix {
  ruleId: string;
  dimension: DimensionId;
  severity: Severity;
  line: number;
  count: number;
  points: number;
  titleKey: string;
  tipKey: string;
}

export interface FlightDiagnosis {
  crashed: boolean;
  causes: FlightCause[];
  fixes: FlightFix[];
}

const SEV_RANK: Record<Severity, number> = { error: 0, warn: 1, info: 2 };

/** Produces aerodynamic crash/loss causes + top prioritized actionable code fixes. */
export function diagnoseFlight(
  spec: Pick<OrigamiChimeraSpec, 'base' | 'scores' | 'dimensions' | 'findings'>,
  track: Pick<FlightTrack, 'crashed' | 'gatesPassed'>,
): FlightDiagnosis {
  const causes: FlightCause[] = [];
  const negItems = spec.base.hardware.items.filter((i) => i.polarity < 0);
  const negCount = negItems.reduce((sum, i) => sum + i.count, 0);
  const hasHeavy = negItems.some((i) => i.kind === 'paperclip' || i.kind === 'lead_weight');

  if (hasHeavy || spec.scores.hygiene < 65) {
    causes.push({ key: 'hardware', dimension: 'hygiene', score: spec.scores.hygiene, count: Math.max(1, negCount) });
  }
  if (spec.scores.structure < 70 || spec.base.nose.variant === 'crushed' || spec.base.nose.variant === 'blunt') {
    causes.push({ key: 'nose', dimension: 'structure', score: spec.scores.structure });
  }
  if (spec.scores.modularity < 70 || spec.base.wings.variant === 'ragged_scrap') {
    causes.push({ key: 'wings', dimension: 'modularity', score: spec.scores.modularity });
  }
  if (spec.scores.naming < 70 || spec.base.tail.variant === 'torn_tail') {
    causes.push({ key: 'tail', dimension: 'naming', score: spec.scores.naming });
  }
  if (spec.scores.readability < 70 || spec.base.paper.variant === 'graph_scrap') {
    causes.push({ key: 'paper', dimension: 'readability', score: spec.scores.readability });
  }
  if (spec.scores.guard < 60) {
    causes.push({ key: 'guard', dimension: 'guard', score: spec.scores.guard });
  }

  // Worst aerodynamic/code bottlenecks first (hardware drag wins ties on crash).
  causes.sort((a, b) => {
    if (track.crashed && a.key === 'hardware' && b.key !== 'hardware' && a.score <= 65) return -1;
    if (track.crashed && b.key === 'hardware' && a.key !== 'hardware' && b.score <= 65) return 1;
    return a.score - b.score;
  });

  // Group findings by ruleId so users get distinct, non-repetitive fix directions.
  const grouped = new Map<string, FlightFix>();
  const rulePts = new Map<string, number>();
  for (const dim of Object.values(spec.dimensions)) {
    for (const item of dim.items) {
      if (item.points > 0) rulePts.set(item.ruleId, item.points);
    }
  }
  for (const f of spec.findings) {
    const existing = grouped.get(f.ruleId);
    if (!existing) {
      grouped.set(f.ruleId, {
        ruleId: f.ruleId,
        dimension: f.dimension,
        severity: f.severity,
        line: f.line,
        count: 1,
        points: Math.round((rulePts.get(f.ruleId) ?? f.points) * 10) / 10,
        titleKey: f.messageKey,
        tipKey: f.tipKey,
      });
    } else {
      existing.count += 1;
      if (SEV_RANK[f.severity] < SEV_RANK[existing.severity]) existing.severity = f.severity;
      if (f.line < existing.line) existing.line = f.line;
    }
  }

  const fixes = [...grouped.values()]
    .sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity] || b.points - a.points || a.line - b.line)
    .slice(0, track.crashed ? 4 : 3);

  return {
    crashed: track.crashed,
    causes: causes.slice(0, 3),
    fixes,
  };
}
