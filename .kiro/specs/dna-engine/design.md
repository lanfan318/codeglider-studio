# Design: DNA engine

References: master plan ch. 0.3 (architecture), ch. 2 (analysis + spec), ch. 6.6 (MCP), ch. 7 M1.
Vocabulary note: M1 uses the short variant ids below (`needle`, `ivory_gold`, `gold_crest`, `fuel_pod`, trail styles `gold_notes | tesla_vortex | math_halo | glitch_smoke`). They replace the longer names in the master plan draft and are the ids used everywhere (code, i18n keys, MCP).

## Pipeline
```mermaid
flowchart LR
  SRC["source"] --> N["normalize (BOM, CRLF)"] --> D["blank @glider lines"]
  D --> LEX["lexer.ts"] --> STR["python.ts / javascript.ts"] --> F["CodeFacts"]
  F --> SC["scorer.ts: 6 dimensions, findings, grade"]
  SC --> P["morphogen.ts: paradigm"]
  P --> M["morphogen.ts: base ModuleSet + 5 gates"]
  N --> DIR["directives.ts"] --> AP["appearance = base + cosmetic overrides"]
  M --> AP
  M --> SPEC["OrigamiChimeraSpec"]
  AP --> SPEC
```

## Modules
| File | Responsibility |
|---|---|
| `src/analysis/lexer.ts` | One linear pass. Tokens `{kind, text, line, col, depth}`; Python prefixes/triple quotes/f-strings/line continuation; JS template literals with nested `${}`, regex literals by previous-token rule, block comments. Records unbalanced brackets and unterminated strings. |
| `src/analysis/python.ts` | Logical lines (newline at bracket depth 0) + indentation stack. Frames: `def`, `class`, `control`, `main` (main guard). Inline bodies (`if x: return`) become virtual nested lines. |
| `src/analysis/javascript.ts` | Brace stack over significant tokens with bracket matching. A `{` is classified by look-back: `=>` arrow, `) {` / `): T {` control head, function, method (class body or object literal), `class`, `interface`/`enum`, else plain block. Expression-bodied arrows get a frame that ends at the end of the expression. |
| `src/analysis/common.ts` | Line classification, LOC, indentation style, long lines, trailing whitespace, duplicate-window detection, naming styles. |
| `src/analysis/hash.ts` | FNV-1a 32, `mulberry32`. |
| `src/spec/scorer.ts` | Rule table `RULES` (dimension, severity, red-ink style, hardware hint), deductions, guard bonuses, stable finding keys, total, grade and caps. |
| `src/spec/morphogen.ts` | Paradigm scores, 6 module builders, hardware selection, gates. |
| `src/spec/directives.ts` | `@glider` parser with honesty rejection. Never throws. |
| `src/spec/explain.ts` | `diffSpecs` and `explainModule` (used by MCP and later the report card). |
| `src/spec/index.ts` | `buildSpec`, `buildSpecWithFacts`, `stableStringify`, `specHash`. |
| `src/presets/index.ts` | 4 archetypes + 5-step ladder with declared expectations. |
| `tools/mcp-dna/server.ts` | MCP stdio server over the same engine. |

## Spec contract (summary of `src/spec/types.ts`)
```ts
interface OrigamiChimeraSpec {
  schema: 'codeglider.chimera/v1';
  language: 'python' | 'javascript' | 'typescript';
  seed: number;              // FNV-1a of normalized code without directive lines
  sourceHash: string;        // same, hex
  scores: Record<'structure'|'modularity'|'naming'|'readability'|'hygiene'|'guard', number>;
  dimensions: Record<DimensionId, DimensionScore>;   // with per-rule items
  total: number; grade: 'S'|'A'|'B'|'C'|'D'|'F'; caps: string[];
  paradigm: { primary: 'oop'|'functional'|'async'|'recursive_math'|'spaghetti'; scores: Record<Paradigm, number> };
  findings: Finding[];
  base: ModuleSet;           // truth: physics, gates, export
  appearance: ModuleSet;     // base + cosmetic overrides, rendering only
  gates: GateSpec[];         // exactly 5: structure, modularity, naming, readability, hygiene
  overrides: AppliedOverride[]; cosmetic: { name; decal }; warnings: SpecWarning[];
  stats: { loc; functions; classes; maxNesting; maxCyclomatic; typeCoverage; docCoverage };
}
interface ModuleSet { nose; wings; tail; paper; hardware; aeroFx }
```
`base` holds no line numbers. Red-ink marks and hardware reference findings by `key`; positions are resolved from `findings` at render time. This is what keeps `base` byte-identical when a directive line is inserted anywhere.

## Morphogenesis rules (first match wins)
**Nose (structure S, maxNesting, maxCC)**
| # | Condition | Variant | length | drag |
|---|---|---|---|---|
| 1 | S < 45 or nesting ≥ 7 or syntax error | `crushed` | 0.16 | 0.065 |
| 2 | S < 65 or nesting ≥ 5 or maxCC ≥ 15 | `blunt` | 0.18 | 0.042 |
| 3 | S < 85 or nesting = 4 or maxCC ≥ 8 | `ogive` | 0.24 | 0.026 |
| 4 | otherwise | `needle` | 0.28 | 0.018 |
`bluntness = 1 − S/100`, `crumple = clamp((nesting − 4)/4, 0, 1)`, `drag += 0.01 × bluntness`.

**Wings (modularity M, grade, paradigm)**
| # | Condition | Variant |
|---|---|---|
| 1 | M < 50, grade D/F, or primary = spaghetti | `ragged_scrap` |
| 2 | primary = recursive_math, or recursive functions ≥ 1 and rec ≥ max(oop, functional, async) | `fractal_batwing` |
| 3 | primary = oop, or classes ≥ 1 and oop ≥ 1.2 × max(functional, async) | `royal_glider` |
| 4 | otherwise | `supersonic_dart` |
Planform table (halfSpan, rootChord, tipChord, sweep, dihedral, CLmax, Oswald): royal 0.52/0.55/0.22/28°/+6°/1.15/0.92; dart 0.30/0.66/0.04/62°/+2°/0.75/0.78; batwing 0.60/0.50/0.10/40°/−4°/1.05/0.80; ragged 0.40/0.50/0.25/20°/±8° seeded/0.55/0.55.
Panels: one per function/method/class in source order, alternating L/R, weight √bodyLoc, max 12 (largest kept), at least 2 (filler). `asymmetry = clamp((ΣwL − ΣwR)/(ΣwL + ΣwR), ±0.35)`; long functions droop −4°. `fractalDepth = min(3, recursive + 1)` for batwing; `tears = clamp(round(hygieneFindings/2), 1, 5)` for ragged; `damage = (65 − M)/15` when 50 ≤ M < 65.

**Tail (naming N, async signals, type coverage)**
| # | Condition | Variant | stability coef | agility |
|---|---|---|---|---|
| 1 | N < 50 | `torn_tail` | 0.35 | 0.8 |
| 2 | asyncFns + awaits + thenChains ≥ 2 and N ≥ 65 | `vortex_canard` (V-tail ±35° + canards) | 0.90 | 1.25 |
| 3 | N ≥ 80 and type coverage ≥ 0.6 | `twin_fin` | 1.00 | 1.0 |
| 4 | otherwise | `single_fin` | 0.75 | 1.0 |
`stability = coef × (0.6 + 0.4 × N/100)`.

**Paper (readability R, language, paradigm)**
| # | Condition | Variant | mass factor |
|---|---|---|---|
| 1 | R < 55 or grade D/F | `graph_scrap` | 1.05 |
| 2 | wings = fractal_batwing or primary = recursive_math | `obsidian_copper` | 1.12 |
| 3 | TypeScript, or asyncFns ≥ 1 and type coverage ≥ 0.5 | `cobalt_blueprint` | 0.95 |
| 4 | otherwise | `ivory_gold` | 1.00 |
`crumple = clamp((70 − R)/50, 0, 1)`, `dragAdd = 0.02 × crumple`, `foil` S 1 / A 0.6 / else 0, `stain = clamp((55 − R)/40, 0, 1)`, `redInk` = top 12 findings by severity, points, key.

**Hardware (≤ 6)**
1. Positives first, in order: `hex_shield` (guard ≥ 75 and ≥ 1 sound handler), `gold_crest` (doc coverage ≥ 0.8 and type coverage ≥ 0.8), `fuel_pod` (≥ 3 real assertions).
2. Negative candidates: each finding with a `hardwareHint` (`paperclip`, `lead_weight`, `patch_tape`); all `sticky_note` findings form one candidate.
3. Sort by severity (error first), mass (lead 0.10 > paperclip 0.04 > patch 0.02 > sticky 0.01), line.
4. Fill `min(4, 6 − positives)` slots; when full, aggregate onto the first item of the same kind (`count`), else `overflow += n`.
5. Anchors: lead weights on the belly; others on the wing panel that owns the finding's function (side L/R), spaced along the chord.

**AeroFX + gates**
Scale S lydian, A ionian, B mixolydian, C dorian, D phrygian, F locrian. `rootMidi` Python 60, JS 62, TS 64. `bpm = round(60 + 0.6 × total)`.
Trail: grade D/F or spaghetti -> `glitch_smoke`; recursive_math or batwing -> `math_halo`; async or vortex tail -> `tesla_vortex`; otherwise `gold_notes`.
Gates (structure, modularity, naming, readability, hygiene) at the master-plan positions; ≥ 70 pass, 55–69 graze, < 55 miss; the shield saves the first miss. Chord degrees I, IV, vi, V, I.

## Directives
```ebnf
directive = ("#" | "//") , {ws} , "@glider" , ws , pair , { ws , pair } ;   (* whole line *)
pair      = key , "=" , ( ident | '"' , chars , '"' ) ;
key       = "nose" | "wings" | "tail" | "paper" | "trail" | "timbre" | "tint" | "name" | "decal" ;
```
Directive lines are blanked before analysis (line numbers stay true) and removed before hashing the seed. Honesty keys (`grade`, `score(s)`, `total`, `hardware`, `hide`, `shield`, `gate(s)`, `base`, `findings`, `paperclip`, `pass`, `stamp`) are rejected. Max 8 directive lines; last value wins; `name` ≤ 24 chars; `decal` ≤ 16 chars of `[A-Za-z0-9 汉字 -_.!]`.

## Error handling
The engine never throws for string input. Lexer/indent problems become `syntax.errors` -> S7 finding, grade cap D, warnings in the spec. Directive problems become warnings.

## Testing strategy
- `tests/dna.test.ts`: FNV vectors, determinism (JSON + 100× specHash), CRLF invariance, language detection, lexer edge cases, table-driven nesting/complexity, rule -> finding -> hardware, stable keys, fuzzing (200 garbage inputs × 3 languages), 300-line perf p95 < 2 ms, MCP tool parity, pure-TS isolation scan.
- `tests/directives.test.ts`: parsing, warnings, limit, last-wins, honesty rejection, appearance-only property test (500 random directive sets at random safe positions).
- `tests/presets.test.ts`: archetype forms, ladder F -> C -> B -> A -> S, strictly increasing totals, paperclips non-increasing to 0, passed gates ≤ 1 -> 5.
