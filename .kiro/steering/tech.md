---
inclusion: always
---
# Tech stack and hard technical rules

## Stack
- Build: Vite 8 + TypeScript 5 (strict), ESM only (`"type": "module"`).
- 3D: Three.js (M2+). Post-processing via pmndrs `postprocessing` (M2+). BVH picking via `three-mesh-bvh` (M4).
- Audio: Web Audio API, procedural only (no samples) (M3).
- Editor: CodeMirror 6 (M1 Task 5 / M4).
- Tests: Vitest (Node). E2E and screenshot regression: Playwright (M2+).
- Two build targets from one codebase:
  - `npm run build` -> `dist/` (GitHub Pages, `base: '/codeglider-studio/'`).
  - `npm run build:singlefile` -> `dist-single/index.html` via `vite-plugin-singlefile` (`base: './'`, no external requests, works from `file://`).
- MCP: `@modelcontextprotocol/sdk` + `zod`, stdio transport, bundled by esbuild to `tools/mcp-dna/dist/server.js`.
- No Tree-sitter, no WASM parsers, no runtime AI calls.

## Pure-TS core separation rule (hard)
`src/analysis/**`, `src/spec/**`, `src/presets/**` (and later `src/sim/**`, `src/export/fold/**`) are pure TypeScript:
- No `import` from `three`, no DOM (`window`, `document`, `navigator`, `localStorage`, `HTMLElement`), no Web Audio (`AudioContext`).
- Only relative imports between core modules.
- Enforced twice: `tsconfig.core.json` compiles these folders with `lib: ["ES2022"]` and no `@types` (any DOM use fails `npm run typecheck`), and `tests/dna.test.ts` scans every core file.
- Reason: the browser, Vitest (Node) and the MCP server run the exact same engine. Same input, same output, everywhere.

## Determinism
- `seed = FNV-1a 32` of the normalized source (BOM stripped, CRLF/CR -> LF) with `@glider` directive lines removed.
- Every random choice uses `mulberry32(seed ^ MODULE_SALT)`. Never `Math.random()` in core code.
- `specHash = FNV-1a(stableStringify(spec))` (sorted keys). Same input must give the same `specHash` 100 times out of 100.
- Finding keys are `${ruleId}:${fnv(normalized line + token)}:${occurrence}`. No line numbers inside keys, so keys survive edits above them.
- `base` contains no line numbers. Line positions live on `Finding` and are looked up by key, so inserting a directive line never changes `base`.

## Performance budgets
| Stage | Budget |
|---|---|
| Lex + structural analysis, 300-line Python | p95 <= 2 ms (tested, after 200 warm-up runs) |
| Score + morphogen | <= 1 ms |
| Changed-module geometry rebuild | <= 8 ms (M2) |
| Ink atlas full redraw (1024²) | <= 12 ms (M2) |
| Flight pre-computation | <= 3 ms (M3) |
| Edit -> visible morph | <= 180 ms (150 ms debounce included) |
| Scene | high <= 40k triangles, low <= 15k; <= 40 draw calls; particles high <= 2000 |
| Bundle | web <= 500 KB gzip; single file <= 2.5 MB |

## Dependency whitelist
Runtime: `three`, `@modelcontextprotocol/sdk`, `zod`; planned: `postprocessing`, `three-mesh-bvh`, `@codemirror/*`.
Dev: `vite`, `vite-plugin-singlefile`, `typescript`, `vitest`, `esbuild`, `@types/*`.
Any new dependency must state its single-file size impact in the PR description.

## Single-file (`file://`) constraints
No Workers, no dynamic `import()`, no `fetch` of local files, clipboard fallback to `execCommand('copy')`.

## Windows note
Developers use Windows PowerShell 5.1: chain commands with `;` or `if ($LASTEXITCODE -eq 0) { ... }`, not `&&`. npm scripts themselves run under `cmd`, where `&&` works.
