---
inclusion: always
---
# Repository structure and module boundaries

```
codeglider-studio/
├─ .kiro/                        Kiro spec-driven development assets (committed, never gitignored)
│  ├─ steering/                  product, tech, structure, code-standards-rubric, visual-craft, i18n
│  ├─ specs/                     dna-engine, origami-assembler, wind-tunnel-flight-synth,
│  │                             studio-ui-themes-i18n, game-academy-pseudocode
│  ├─ hooks/                     golden-spec-sync, i18n-parity, demo-readiness (*.kiro.hook)
│  └─ settings/mcp.json          registers the codeglider-dna stdio MCP server
├─ src/
│  ├─ analysis/      [PURE]      lexer.ts, python.ts, javascript.ts, pseudocode.ts, common.ts, hash.ts, types.ts, index.ts
│  ├─ spec/          [PURE]      types.ts, rules.ts, scorer.ts, morphogen.ts, diagnosis.ts, showroom.ts, codex.ts, ownership.ts, index.ts
│  ├─ missions/      [PURE]      index.ts (6-stage Flight Academy, anti-cheat contracts, 3-step progressive rescueSteps)
│  ├─ progression/   [PURE]      index.ts (23 collectible parts, 8 achievements, 5 pilot ranks, assist quota tracking)
│  ├─ presets/       [PURE]      index.ts (4 concept archetypes + 5-step classroom refactor ladder)
│  ├─ sim/           [PURE]      flight.ts, index.ts (aerodynamics, 5-gate wind tunnel, deterministic tracks)
│  ├─ export/        [PURE]      foldSvg.ts (printable A4 crease pattern SVG)
│  ├─ scene/         [Three.js]  stage.ts (alpha-transparent widget mode + full-screen themes), assembler.ts (springs + 360° upgrade ceremony),
│  │                             flightCourse.ts, vfx.ts, themes.ts, geometry/*, materials/*
│  ├─ audio/         [WebAudio]  flightSynth.ts (modal scales, gate chords, paper foley, upgrade chimes)
│  ├─ ui/            [DOM]       screens.ts (Lobby, Campaign Map, Showroom, frameless WidgetController),
│  │                             inspector.ts (Studio IDE, Pseudocode/Python toggle, Red/Amber/Green fused module cards, Auto-Fix Assist),
│  │                             hud.ts, modals.ts, modulePopover.ts
│  ├─ i18n/          [PURE]      en.json (source of truth), zh.json, dict.ts, index.ts
│  └─ main.ts                    4-screen game & studio entry
├─ tools/mcp-dna/server.ts       stdio MCP server exposing analyze_code, spec_from_code, diff_specs, explain_module, pseudocode_bridge
├─ tests/                        Vitest suites (dna, missions, geometry, sim, i18n, presets, import, defaults)
├─ scripts/                      check-kiro.mjs, mcp-smoke.mjs
└─ index.html  vite.config.ts  tsconfig.json  tsconfig.core.json  package.json  LICENSE  .gitignore
```

## Dependency direction
`analysis` <- `spec` <- (`missions`, `progression`, `presets`, `sim`, `export`) <- (`scene`, `audio`, `ui`) <- `main.ts`.
- `analysis` knows nothing about gliders; it outputs `CodeFacts` and 1:1 `pythonToPseudo` / `pseudoToPython` strings.
- `spec` turns facts into scores, findings, diagnostics, and `OrigamiChimeraSpec`.
- Nothing in a `[PURE]` folder may import DOM, Three.js, or Web Audio APIs (enforced by `tsconfig.core.json` and `tests/dna.test.ts`).
- `tools/mcp-dna` imports `[PURE]` modules directly so Kiro agents query the exact same deterministic engine the browser runs.

## Clean-room rule (Kiroween compliance)
Every source file in this repository is written fresh under MIT `LICENSE` (`Chen Haodong`), with `.kiro/` tracked in git and verified by `npm run check:kiro`.
