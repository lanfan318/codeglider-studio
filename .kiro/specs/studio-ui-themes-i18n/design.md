# Design: Studio UI, themes and i18n

References: master plan 1.3–1.6 (modes, URL params, first screen, journeys), 5.1–5.6 (layout, highlighting, picker, SVG, import, i18n), 6.7 (dual build).

## Architecture
- Vanilla TS + a tiny signal store (`src/app/store.ts`): `source`, `spec`, `theme`, `lang`, `mode`, `quality`, `hover`, `flight`.
- `src/app/params.ts` parses URL parameters with typed fallbacks; priority URL > `localStorage` (`cg.v1.*`) > mode defaults > `__BUILD_TARGET__`.
- Editor: CodeMirror 6 with line decorations (`cg-hl`) and gutter markers; analysis debounced 150 ms.
- `src/ui/layout.ts` computes the safe area and calls `camera.setViewOffset`; overlays flip to stay inside it.

## Frosted cards
`backdrop-filter: blur(14px) saturate(1.2)`; A `rgba(12,22,38,.62)` with brass border, B `rgba(255,252,245,.72)` with jade border; opaque 0.9 fallback.

## i18n
`src/i18n/en.ts` `as const`; `zh.ts: Record<keyof typeof en, string>`; `t(key, params)` with `{name}` placeholders and `_one/_other` plurals. Glossary: `.kiro/steering/i18n.md`.

## Cosmetic writing
The picker builds one directive line `# @glider k=v ...` after the shebang, encoding line and module docstring; existing directive lines are updated in place; empty lines are removed. Development builds assert `score(source) === score(source without directive lines)` after every analysis.

## Export
`src/export/fold/` (pure): faces with affine transforms, line folds with reflection, crease parity for mountain/valley; families from `base.wings` and `base.nose`/`base.tail`.

## Testing
Playwright: anti-occlusion rectangles at two sizes; picker keeps the score and supports Ctrl+Z; mode parity; offline single file from `file://` with no console errors. Vitest: params fallbacks, i18n parity, SVG XML validity and size.
