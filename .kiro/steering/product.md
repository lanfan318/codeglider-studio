---
inclusion: always
---
# Product: CodeGlider Studio

## One-line pitch
CodeGlider folds your source code into a 6-module 3D origami glider, flies it through a 5-gate wind tunnel, and synthesizes modal flight music — turning static coding standards into an interactive 3D engineering & refactoring game.

## Frankenstein pitch (Kiroween track)
Five unrelated disciplines stitched into one coherent creature, developed end-to-end with Kiro specs, steering, hooks, and the `codeglider-dna` MCP server:
1. **Static Code Analysis & Bidirectional Classroom Pseudocode (compilers)**: a pure-TS lexer + structural analyzer for Python, JavaScript, and TypeScript, paired with a 1:1 line-preserving Chinese Pseudocode ↔ Python bridge (`src/analysis/pseudocode.ts`).
2. **Parametric Origami Morphogenesis (computational geometry)**: 6 independent glider modules (`nose`, `wings`, `tail`, `paper`, `hardware`, `aeroFx`) on one spine, joined by glowing stitched seams, with a frameless floating 3D companion in the Studio and a dedicated 360° barrel-roll Upgrade Ceremony.
3. **Wind-Tunnel Aerodynamics (physics)**: a guided, deterministic flight simulation through 5 dimension gates (`Structure`, `Modularity`, `Naming`, `Readability`, `Hygiene`) plus Ghost Diff replays.
4. **Modal Music Synthesis (acoustics)**: the grade selects the musical scale (`Lydian` for S down to `Locrian` for F); every gate triggers a resonant chord and plane upgrades play celebratory chimes.
5. **The Teacher's Red Pen & 6-Stage Flight Academy (education & game design)**: bugs clip red paperclips onto the wings, module cards glow Red / Amber / Green with inline fix diagnostics, and a 6-stage campaign with 3-charge progressive Auto-Fix Assist guides novices from F-grade wrecks to S-grade Royal Gliders.

The 6 modules come from 4 "bloodlines": Royal OOP, Async TS Vortex, Recursive Math Fractal, and Spaghetti Script. Real code yields a stitched chimera — the Frankenstein story made playable.

## 4-Screen Game Architecture & Dual Vision
- **4 Screens**: `🏠 Lobby` (`lobby`) → `🗺 Campaign Map` (`map`) → `🛠 Code Studio` (`studio`, with frameless top-right floating 3D plane, Red/Amber/Green diagnostic module cards, `[📝 Pseudocode | 🐍 Python]` toggle, and `▶ Start`) → `✨ Legendary Skin Showroom` (`showroom`, isolated `🛸 Trial Fly`).

| | Kiroween Judge (`mode=judge`, Live URL) | Classroom (`mode=classroom`, single offline HTML) |
|---|---|---|
| Goal | Experience "good code flies, bad code crashes" in 10 s | Teach middle/high-school Python standards in one lesson, offline |
| Theme | A `atelier` (Prussian night brass wind tunnel) | B `monument` (Monument-Valley pastel twilight) |
| Language & Editor | English default, raw Python / TS code view | Chinese default, **1:1 Chinese Pseudocode default** (1-click toggle to Python) |
| Default Route | Open Lab (`royal-oop` S-grade glider ready to fly) | Flight Academy Stage 1 (`m1-iron-anchors` rescue campaign) |
| Scoring | **Identical in both modes. One pure-TS scorer.** | Identical |

## Honesty & 100% Code-Driven Principle (non-negotiable)
- `spec.base` is the single source of truth in Lobby, Campaign, and Studio (`▶ Start`): scores, grade, gates, physics, 3D geometry, paper, hardware, trail, and the A4 fold SVG are 100% earned from real code — never manual skin-swapping.
- Early previews of locked S-grade gliders live strictly inside the dedicated **Legendary Skin Showroom** (`🛸 Trial Fly`), which never alters player progression, stars, or Hangar unlocks.
- Each Academy stage offers a **3-charge progressive Auto-Fix Assist (`🪄 Assist 3/3`)** that genuinely rewrites code step-by-step in the editor so students can study concrete refactors when stuck.
- Clicking any 3D module or Red/Amber/Green module card highlights owning lines in the editor and expands inline fix guidance right inside that module card.

## Target users
- Kiroween judges: English, Chrome/Safari/Firefox/Edge, evaluating Frankenstein creativity + Kiro spec-driven workflow.
- IT teachers & secondary-school students: 1280×720 classroom projector or offline USB single-file HTML, Chinese Pseudocode ↔ Python toggle, printable A4 crease pattern.

## Non-goals
- Never execute user code (`eval` is flagged, never run). Analysis is 100% static and deterministic.
- No backend server, no accounts, no runtime AI API calls (AI assists at development time via Kiro specs, steering, hooks, and `codeglider-dna` MCP).
