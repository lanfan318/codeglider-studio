# Requirements: Studio UI, themes and i18n

## Introduction
The studio is the gallery around the glider: a code card with a CodeMirror editor and a DNA bar, a capsule bar, a report card, two themes (A `forge`, B `blueprint`), English/Chinese, two modes (`judge`, `classroom`), cosmetic `@glider` writing by clicking parts, A4 fold-pattern export and safe import.
Scope: M1 Task 5 (code card, DNA bar, capsule skeleton) and M4. Master plan chapters 一 and 五.

## Requirement 1: Layout and anti-occlusion
1. At 1280×720 and 1920×1080 the code card, capsule bar and report card SHALL follow the pixel tables of master plan 5.1.
2. The glider's projected bounding box SHALL NOT intersect any UI element rectangle (Playwright check at both sizes).
3. WHILE flying, the code card SHALL collapse to a 44 px strip and re-open on hover at the left edge or after landing.

## Requirement 2: Two-way highlighting
1. WHEN the pointer hovers a module THEN the editor SHALL highlight the owning lines and show "module · variant · score · lines · function".
2. WHEN the editor cursor rests on a line THEN the matching wing region SHALL glow via `uHighlightRect`; hardware on that line SHALL pulse.

## Requirement 3: Code DNA Unlock Codex (100% code-driven)
1. WHEN the user clicks any 3D module or DNA chip THEN the system SHALL open the floating Code DNA Unlock Codex showing the active variant, driving score, clickable line jumps, and the exact coding conditions for all 4 variants (or positive/negative hardware recipes for Gear).
2. The Studio UI SHALL NOT perform manual cosmetic skin-swapping; clicking a locked variant in the Codex SHALL load genuine example code that earns that variant through the real analyzer and morphogenesis engine.
3. Clicking negative hardware SHALL show its offending line numbers with one-click editor jump buttons ("fix the code to remove it").

## Requirement 4: Themes and modes
1. The system SHALL switch themes with B, languages with L (and the `EN / 中` pill), open the presenter / judge guide with T or ?, and SHALL read `mode`, `theme`, `lang`, `sample`, `quality`, `debug` URL parameters with fallback to defaults on invalid values.
2. Both modes SHALL produce identical `total`, `grade` and `specHash` for the same code.
3. The web build SHALL default to `lang=en`, `theme=atelier`, `preset=royal-oop`; `?mode=classroom` or the `CLASSROOM_DEFAULT=1` build SHALL default to `lang=zh`, `theme=monument`, `preset=ladder-1`. Explicit URL parameters SHALL win.

## Requirement 5: i18n
1. `en.json` SHALL be the single source; `zh.json` SHALL have the same keys (enforced by `tests/i18n.test.ts` and `check:kiro`); placeholder sets SHALL match; no empty strings.
2. WHEN the language changes THEN `<html lang>`, UI text, red-pen notes on the ink atlas and later SVG exports SHALL switch.

## Requirement 6: Export and import
1. The A4 SVG export SHALL derive the fold family from `spec.base` (never `appearance`), print code at 2.2 mm in 15% gray, red-pen marks in red, and stay ≤ 400 KB.
2. GitHub import SHALL accept only github.com / raw.githubusercontent.com / cdn.jsdelivr.net, time out at 8 s, abort above 200 KB, and handle offline, 404/403, rate-limit/5xx/CORS and invalid content with the fallbacks of master plan 5.5. Imported code SHALL be treated as text only.

## Requirement 7: Builds
1. `npm run build` SHALL produce the GitHub Pages build; `npm run build:singlefile` SHALL produce one offline HTML file with no external `src=`/`href=http` (anchors excepted); `npm run build:classroom` SHALL produce the same single file with classroom defaults in `dist-classroom/`.
