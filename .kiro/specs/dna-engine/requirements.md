# Requirements: DNA engine (analysis + scoring + morphogenesis)

## Introduction
The DNA engine turns Python, JavaScript or TypeScript source into an `OrigamiChimeraSpec`: 6 dimension scores, a grade, findings with stable keys, and 6 independent glider modules (nose, wings, tail, paper, hardware, aeroFx) plus 5 gates.
It is pure TypeScript and runs unchanged in the browser, in Vitest and inside the `codeglider-dna` MCP server.
Scope: M1. Master plan chapters 〇, 二 and 七 (M1).

## Requirement 1: Language detection and lexing
**User story:** As a student, I want to paste Python, JavaScript or TypeScript without choosing a language, so that I can start immediately.
1. WHEN a filename with `.py`, `.js/.mjs/.cjs/.jsx` or `.ts/.mts/.cts/.tsx` is given THEN the engine SHALL use the language of the extension.
2. WHEN no filename is given THEN the engine SHALL detect the language from line heuristics (Python `def ...:`/`elif`/`except`; TypeScript `interface`, `: string`, return types; otherwise JavaScript).
3. WHEN the source contains strings with `#` or `//`, f-strings, triple-quoted strings, template literals with `${}` nesting, regex literals or block comments THEN the lexer SHALL classify them correctly without reporting errors.
4. IF brackets are unbalanced, a string is unterminated or Python indentation is inconsistent THEN the engine SHALL record a syntax error and SHALL NOT throw.

## Requirement 2: Structural facts
**User story:** As a teacher, I want the analyzer to see the structure students see (functions, classes, nesting, branches), so that feedback matches the code.
1. The engine SHALL report functions (name, kind, async, line range, body lines, parameters with annotations/defaults, docstring/JSDoc, max nesting, cyclomatic complexity, recursion, awaits) and classes (bases, method count, docs).
2. The engine SHALL compute max nesting (control blocks +1, nested functions +1, module level included) and McCabe complexity (1 + branches + boolean operators + ternaries).
3. The engine SHALL collect identifiers with kind and scope, imports with usage, top-level executable lines, exception handlers, assertions, async signals, typing slots, documentation coverage, paradigm counters and code smells.
4. WHEN a 300-line Python file is analyzed THEN analysis SHALL finish in ≤ 2 ms at p95 after warm-up.

## Requirement 3: Six-dimension scoring
**User story:** As a judge, I want one honest number per code-standards dimension, so that I can see why the glider looks the way it does.
1. The engine SHALL score structure, modularity, naming, readability, hygiene and guard in [0, 100] using the rubric in `.kiro/steering/code-standards-rubric.md`.
2. The engine SHALL compute `total` with weights 20/18/18/16/16/12 and map it to S/A/B/C/D/F, then apply the caps (syntax -> max D; any dimension < 40 -> max B; S needs all ≥ 75 and no errors).
3. WHEN the source contains a bare `except:` THEN the engine SHALL emit a G-1 error finding with `hardwareHint = paperclip` and a red-ink style.
4. Every finding SHALL carry `key`, `ruleId`, `dimension`, `severity`, `line`, `col`, `endCol`, `points`, `redInkStyle`, `hardwareHint`, `messageKey` and `tipKey`.
5. Finding keys SHALL NOT contain line numbers, so that WHEN lines are inserted above a finding THEN its key SHALL stay the same.

## Requirement 4: Morphogenesis into 6 modules
**User story:** As a judge, I want each module to react to one aspect of the code, so that the glider is a readable chimera.
1. The nose SHALL be `crushed | blunt | ogive | needle`, driven by structure, max nesting and max complexity.
2. The wings SHALL be `ragged_scrap | fractal_batwing | royal_glider | supersonic_dart`, driven by modularity, grade and paradigm, with one panel per function/class, `asymmetry`, `fractalDepth` and `tears`.
3. The tail SHALL be `torn_tail | vortex_canard | twin_fin | single_fin`, driven by naming, async signals and type coverage.
4. The paper SHALL be `graph_scrap | obsidian_copper | cobalt_blueprint | ivory_gold` with `crumple`, `foil`, `stain` and at most 12 `redInk` marks.
5. Hardware SHALL contain at most 6 items: up to 3 positives first (`hex_shield`, `gold_crest`, `fuel_pod`), then up to 4 negatives (`paperclip`, `sticky_note`, `lead_weight`, `patch_tape`) ordered by severity, mass and line; surplus findings aggregate onto an item of the same kind (`count`) or count as `overflow`.
6. AeroFX SHALL map the grade to a scale (S lydian, A ionian, B mixolydian, C dorian, D phrygian, F locrian), set `bpm`, `rootMidi` by language and a `trailStyle` (`gold_notes | tesla_vortex | math_halo | glitch_smoke`), and carry the 5 gates.
7. The paradigm SHALL be one of `oop | functional | async | recursive_math | spaghetti`.

## Requirement 5: Determinism
1. WHEN the same source is analyzed twice THEN the spec JSON SHALL be identical, and `specHash` SHALL be identical across 100 runs.
2. The `seed` SHALL be the FNV-1a 32 hash of the normalized source (BOM removed, CRLF -> LF) without directive lines.
3. All random choices SHALL use `mulberry32(seed ^ salt)`.

## Requirement 6: `@glider` directives and honesty
**User story:** As a student, I want to dress up my glider, but I must not be able to cheat the grade.
1. The engine SHALL parse whole-line `# @glider key=value ...` and `// @glider key=value ...` comments with keys `nose`, `wings`, `tail`, `paper`, `trail`, `timbre`, `tint`, `name`, `decal`.
2. WHEN a directive is valid THEN the engine SHALL change only `appearance`. `scores`, `grade`, `gates`, `seed` and `base` SHALL be identical to the same code without the directive.
3. IF a key is one of `grade`, `score`, `hardware`, `hide`, `shield`, `gate` (and similar) THEN the engine SHALL reject it with reason `honesty` and a `directive.honesty` warning.
4. IF a key is unknown, a value is invalid, a line is malformed or more than 8 directive lines exist THEN the engine SHALL emit a warning and SHALL NOT throw.

## Requirement 7: Presets
1. The engine SHALL ship 4 archetype presets that hit the concept-art forms and a 5-step classroom Python ladder graded F -> C -> B -> A -> S with strictly increasing totals, non-increasing paperclips ending at 0, and passed gates going from ≤ 1 to 5.

## Requirement 8: MCP server
1. The `codeglider-dna` stdio server SHALL expose `analyze_code`, `spec_from_code`, `diff_specs` and `explain_module`, built from the same `src/analysis` and `src/spec` modules.
