// The single contract between analysis and every consumer (3D, physics, audio, export, MCP).
// Pure TypeScript.
import type { DimensionId, Finding, HardwareKind, Language, RedInkStyle, Severity } from '../analysis/types';

export type { DimensionId, Finding, HardwareKind, Language, RedInkStyle, Severity };

export type Grade = 'S' | 'A' | 'B' | 'C' | 'D' | 'F';
export type Paradigm = 'oop' | 'functional' | 'async' | 'recursive_math' | 'spaghetti';
export type ModuleId = 'nose' | 'wings' | 'tail' | 'paper' | 'hardware' | 'aeroFx';

export type NoseVariant = 'needle' | 'ogive' | 'blunt' | 'crushed';
export type WingVariant = 'royal_glider' | 'supersonic_dart' | 'fractal_batwing' | 'ragged_scrap';
export type TailVariant = 'twin_fin' | 'vortex_canard' | 'single_fin' | 'torn_tail';
export type PaperVariant = 'ivory_gold' | 'cobalt_blueprint' | 'obsidian_copper' | 'graph_scrap';
export type TrailStyle = 'gold_notes' | 'tesla_vortex' | 'math_halo' | 'glitch_smoke';
export type MusicalScale = 'lydian' | 'ionian' | 'mixolydian' | 'dorian' | 'aeolian' | 'phrygian' | 'locrian';
export type Timbre = 'musicbox' | 'scifi' | 'chip';
export type TintName = 'gold' | 'rose' | 'jade' | 'ink' | 'ash' | 'sky';
export type GateDimension = Exclude<DimensionId, 'guard'>;
export type GateResult = 'pass' | 'graze' | 'miss';

export const NOSE_VARIANTS: readonly NoseVariant[] = ['needle', 'ogive', 'blunt', 'crushed'];
export const WING_VARIANTS: readonly WingVariant[] = ['royal_glider', 'supersonic_dart', 'fractal_batwing', 'ragged_scrap'];
export const TAIL_VARIANTS: readonly TailVariant[] = ['twin_fin', 'vortex_canard', 'single_fin', 'torn_tail'];
export const PAPER_VARIANTS: readonly PaperVariant[] = ['ivory_gold', 'cobalt_blueprint', 'obsidian_copper', 'graph_scrap'];
export const TRAIL_STYLES: readonly TrailStyle[] = ['gold_notes', 'tesla_vortex', 'math_halo', 'glitch_smoke'];
export const TIMBRES: readonly Timbre[] = ['musicbox', 'scifi', 'chip'];
export const TINTS: readonly TintName[] = ['gold', 'rose', 'jade', 'ink', 'ash', 'sky'];
export const DIMENSIONS: readonly DimensionId[] = ['structure', 'modularity', 'naming', 'readability', 'hygiene', 'guard'];
export const GATE_DIMENSIONS: readonly GateDimension[] = ['structure', 'modularity', 'naming', 'readability', 'hygiene'];

/** Module 1, driven by Structure. */
export interface NoseSpec {
  variant: NoseVariant;
  length: number;
  bluntness: number;
  crumple: number;
  drag: number;
  seed: number;
  rule: string;
}

export interface WingPanel {
  id: string;
  side: 'L' | 'R';
  index: number;
  owner: string;
  ownerKind: 'function' | 'class' | 'filler';
  weight: number;
  droopDeg: number;
}

/** Module 2, driven by Modularity + paradigm. */
export interface WingSpec {
  variant: WingVariant;
  halfSpan: number;
  rootChord: number;
  tipChord: number;
  sweepDeg: number;
  dihedralDeg: number;
  clMax: number;
  oswald: number;
  panels: WingPanel[];
  asymmetry: number;
  fractalDepth: 0 | 1 | 2 | 3;
  tears: { side: 'L' | 'R'; s: number; depth: number }[];
  damage: number;
  seed: number;
  rule: string;
}

/** Module 3, driven by Naming + typing + async. */
export interface TailSpec {
  variant: TailVariant;
  fins: { x: number; height: number; cantDeg: number; tear: number }[];
  canard: { span: number; sweepDeg: number; incidenceDeg: number } | null;
  stability: number;
  agility: number;
  seed: number;
  rule: string;
}

/** A red-pen mark. Positions live on the Finding (looked up by key) so `base` stays line-independent. */
export interface RedInkMark {
  findingKey: string;
  ruleId: string;
  style: RedInkStyle;
  severity: Severity;
}

/** Module 4: identity from language/paradigm, condition from Readability. */
export interface PaperSpec {
  variant: PaperVariant;
  crumple: number;
  foil: number;
  stain: number;
  massFactor: number;
  dragAdd: number;
  tint: TintName | null;
  redInk: RedInkMark[];
  fiberSeed: number;
  rule: string;
}

export interface HardwareItem {
  id: string;
  kind: HardwareKind;
  polarity: -1 | 1;
  findingKeys: string[];
  count: number;
  slot: 'nose' | 'wingL' | 'wingR' | 'tail' | 'belly';
  uv: [number, number];
  mass: number;
  drag: number;
  detachable: boolean;
  labelKey: string;
}

/** Module 5: at most 6 items. */
export interface HardwareSpec {
  items: HardwareItem[];
  overflow: number;
}

export interface GateSpec {
  index: 0 | 1 | 2 | 3 | 4;
  dimension: GateDimension;
  score: number;
  result: GateResult;
  shieldSaved: boolean;
  position: [number, number, number];
  radius: number;
  chordDegree: number;
}

/** Module 6: trail VFX + flight music. */
export interface AeroFxSpec {
  scale: MusicalScale;
  rootMidi: number;
  bpm: number;
  trailStyle: TrailStyle;
  arcIntensity: number;
  distortion: number;
  timbre: Timbre;
  gates: GateSpec[];
}

export interface ModuleSet {
  nose: NoseSpec;
  wings: WingSpec;
  tail: TailSpec;
  paper: PaperSpec;
  hardware: HardwareSpec;
  aeroFx: AeroFxSpec;
}

export interface DimensionScore {
  id: DimensionId;
  score: number;
  weight: number;
  items: { ruleId: string; count: number; points: number; capped: boolean }[];
}

export type OverrideKey = 'nose' | 'wings' | 'tail' | 'paper' | 'trail' | 'timbre' | 'tint' | 'decal' | 'name';

export interface AppliedOverride {
  key: string;
  value: string;
  line: number;
  accepted: boolean;
  reason?: 'unknown_key' | 'invalid_value' | 'honesty' | 'limit' | 'malformed';
  cosmetic: true;
}

export interface SpecWarning {
  code: 'unknown_key' | 'invalid_value' | 'honesty' | 'limit' | 'malformed' | 'syntax';
  line: number;
  messageKey: string;
  detail: string;
}

export interface OrigamiChimeraSpec {
  schema: 'codeglider.chimera/v1';
  language: 'python' | 'javascript' | 'typescript';
  /** FNV-1a 32 of the normalized source with directive lines removed. */
  seed: number;
  sourceHash: string;
  scores: Record<DimensionId, number>;
  dimensions: Record<DimensionId, DimensionScore>;
  total: number;
  grade: Grade;
  caps: string[];
  paradigm: { primary: Paradigm; scores: Record<Paradigm, number> };
  findings: Finding[];
  /** Physics / score truth. Only derived from code, never from directives. */
  base: ModuleSet;
  /** `base` + cosmetic `@glider` overrides. Rendering only. */
  appearance: ModuleSet;
  gates: GateSpec[];
  overrides: AppliedOverride[];
  cosmetic: { name: string | null; decal: string | null };
  warnings: SpecWarning[];
  stats: {
    loc: { total: number; code: number; comment: number; blank: number; directive: number };
    functions: number;
    classes: number;
    maxNesting: number;
    maxCyclomatic: number;
    typeCoverage: number;
    docCoverage: number;
  };
}
