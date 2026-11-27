# Tasks: DNA engine (M1)

Each task lists its requirement links. `[x]` means implemented and verified by `npm run typecheck`, `npm test`, both builds, `npm run build:mcp`, `npm run smoke:mcp` and `npm run check:kiro`.

- [x] 1. Repository scaffold and compliance
  - [x] 1.1 MIT `LICENSE` (Copyright 2026 Chen Haodong), `.gitignore` that never ignores `.kiro/`
  - [x] 1.2 `package.json` (ESM) with `dev`, `build`, `build:singlefile`, `build:mcp`, `test`, `typecheck`, `check:kiro`
  - [x] 1.3 `vite.config.ts` dual build: `dist/` (web) and `dist-single/` (single HTML via `vite-plugin-singlefile`, `--mode single` or `SINGLEFILE=1`)
  - [x] 1.4 `tsconfig.json` (strict) and `tsconfig.core.json` (no DOM lib) for the pure-TS layer
  - [x] 1.5 `scripts/check-kiro.mjs`: LICENSE, required `.kiro/` files, steering front matter, hook/MCP JSON, `.gitignore` and `git check-ignore`
  - _Requirements: 8, compliance_

- [x] 2. Lexer and structural analysis
  - [x] 2.1 `src/analysis/types.ts`: `Language`, `Token`, `CodeFacts`, `Finding` (key, line, col, endCol, ruleId, dimension, severity, redInkStyle, hardwareHint, messageKey, tipKey)
  - [x] 2.2 `src/analysis/lexer.ts`: Python + JS/TS lexing with string/comment/regex/template edge cases and syntax error recording
  - [x] 2.3 `src/analysis/python.ts`: logical lines, indentation stack, functions/classes/params/docstrings, nesting, complexity, recursion, smells
  - [x] 2.4 `src/analysis/javascript.ts`: brace stack, functions/arrows/methods/classes/interfaces, JSDoc, nesting, complexity, async, smells
  - [x] 2.5 `src/analysis/index.ts`: language auto-detection, normalization, directive blanking, `analyzeCode`
  - [x] 2.6 300-line Python p95 < 2 ms (tested)
  - _Requirements: 1, 2_

- [x] 3. Six-dimension scorer
  - [x] 3.1 `RULES` table S1–S7, M1–M6, N1–N6, R1–R4/R6/R7, H1–H9, G±
  - [x] 3.2 Density / absolute / ladder / once deductions with caps; guard bonuses with anti-gaming
  - [x] 3.3 Weighted total, grade, caps (syntax D, < 40 B, S conditions)
  - [x] 3.4 Stable finding keys without line numbers
  - _Requirements: 3_

- [x] 4. Morphogenesis and spec
  - [x] 4.1 `src/spec/types.ts`: complete `OrigamiChimeraSpec` with `base` vs `appearance`
  - [x] 4.2 Paradigm discrimination (`oop`, `functional`, `async`, `recursive_math`, `spaghetti`)
  - [x] 4.3 Nose, wings (panels, asymmetry, fractal depth, tears), tail, paper (crumple, red ink), hardware (≤ 6, aggregation, overflow), aeroFx (scale, bpm, trail, gates)
  - [x] 4.4 FNV-1a `seed` of normalized, directive-free code; `mulberry32` per-module salts; `specHash`
  - _Requirements: 4, 5_

- [x] 5. `@glider` directives
  - [x] 5.1 `src/spec/directives.ts`: `#` and `//` forms, quoted values, warnings (unknown_key, invalid_value, malformed, limit), honesty rejection
  - [x] 5.2 `appearance` = `base` + accepted overrides; `scores`/`grade`/`gates`/`base`/`seed` untouched (property-tested)
  - _Requirements: 6_

- [x] 6. Presets
  - [x] 6.1 Archetypes: `royal-oop`, `vortex-async`, `fractal-recursion`, `spaghetti-script`
  - [x] 6.2 Ladder `ladder-grade-stats-1..5`: F -> C -> B -> A -> S, strictly increasing totals, paperclips -> 0, passed gates ≤ 1 -> 5
  - _Requirements: 7_

- [x] 7. `codeglider-dna` MCP server
  - [x] 7.1 `tools/mcp-dna/server.ts` with `analyze_code`, `spec_from_code`, `diff_specs`, `explain_module`
  - [x] 7.2 `npm run build:mcp` -> `tools/mcp-dna/dist/server.js`; `.kiro/settings/mcp.json` launches it with `node`
  - [x] 7.3 `npm run smoke:mcp`: boots the compiled server over stdio and calls all 4 tools
  - _Requirements: 8_

- [x] 8. Verification gate
  - [x] 8.1 `tests/dna.test.ts`, `tests/directives.test.ts`, `tests/presets.test.ts` green
  - [x] 8.2 typecheck, test, build, build:singlefile, build:mcp, smoke:mcp, check:kiro all green

- [ ] 9. Follow-ups (M1 Task 5 / later milestones)
  - [ ] 9.1 Golden JSON snapshots in `tests/golden/` for the 9 presets (field-by-field)
  - [ ] 9.2 R5 PEP 8 blank-line rule and `match/case` edge cases
  - [ ] 9.3 `validate_ladder_case` MCP tool for teacher-authored ladders
  - [ ] 9.4 Debug panel (`debug=1`) showing CodeFacts and spec JSON live
