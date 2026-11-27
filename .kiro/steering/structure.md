---
inclusion: always
---
# Repository structure and module boundaries

```
codeglider-studio/
├─ .kiro/                     Kiro assets (committed, never ignored)
│  ├─ steering/               product, tech, structure, code-standards-rubric, visual-craft, i18n
│  ├─ specs/                  dna-engine, origami-assembler, wind-tunnel-flight-synth, studio-ui-themes-i18n
│  ├─ hooks/                  golden-spec-sync, i18n-parity, demo-readiness (*.kiro.hook)
│  └─ settings/mcp.json       registers the codeglider-dna stdio server
├─ src/
│  ├─ analysis/   [PURE]      lexer.ts, python.ts, javascript.ts, common.ts, hash.ts, types.ts, index.ts
│  ├─ spec/       [PURE]      types.ts, directives.ts, scorer.ts, morphogen.ts, explain.ts, index.ts
│  ├─ presets/    [PURE]      index.ts (4 archetypes + 5-step classroom ladder)
│  ├─ geometry/   [PURE, M2]  spine, rings, nose, wings, tail, canard, shell, flutter, validate
│  ├─ sim/        [PURE, M3]  aero, integrator, guided, track, prng
│  ├─ export/fold [PURE, M4]  fold state machine for the A4 SVG
│  ├─ scene/      [three, M2] stage, lights, post, stitch, explode, hardware meshes, gates, trails, ghost, quality
│  ├─ materials/  [three, M2] paper material, fiber maps, ink atlas, red pen, themes
│  ├─ audio/      [WebAudio, M3] engine, scheduler, modes, timbres, foley
│  ├─ ui/         [DOM, M1/M4] code card, editor, DNA bar, capsule, report card, picker, tooltip, layout
│  ├─ i18n/       [PURE, M4]  en.ts (source of truth), zh.ts, index.ts
│  └─ main.ts                 browser entry
├─ tools/mcp-dna/server.ts    MCP server; imports src/analysis + src/spec directly
├─ tests/                     Vitest suites (dna, directives, presets, ...)
├─ scripts/                   check-kiro.mjs, mcp-smoke.mjs, dna-report.ts
├─ docs/media/                design assets (origami_dna_matrix.png)
├─ index.html  vite.config.ts  tsconfig.json  tsconfig.core.json  package.json  LICENSE  .gitignore
```

## Dependency direction
`analysis` <- `spec` <- (`presets`, `geometry`, `sim`, `export`) <- (`scene`, `materials`, `audio`, `ui`) <- `main.ts`.
- `analysis` knows nothing about gliders. It outputs `CodeFacts` only.
- `spec` turns facts into scores, findings and the `OrigamiChimeraSpec`. Renderers, physics, audio and export read only the spec.
- Nothing in a PURE folder may import from a non-pure folder.
- `tools/mcp-dna` may import PURE folders only.

## Conventions
- File names: kebab-case (`ink-atlas.ts`); types and classes: PascalCase; functions and variables: camelCase; constants: UPPER_CASE.
- One public entry per folder (`index.ts`); import other folders through it.
- Tests live in `tests/`, named after the area (`dna.test.ts`). Golden data lives next to tests (`tests/golden/`).
- Variant names are snake_case string literals and are shared verbatim by code, specs, i18n keys and MCP output.

## Clean-room rule (Kiroween compliance)
Do not copy code from the old prototype `kiroween-codeglider/`. Every source file in this repository is written fresh.
Only the approved concept image may be reused, as `docs/media/origami_dna_matrix.png`.
