# Spec 5: 4-Screen Game Edition, Classroom Pseudocode Bridge & Progressive Assist

## Overview
Created with Kiro spec-driven development to evolve CodeGlider Studio from a single-screen demo into a complete 4-screen indie educational game (`Lobby` → `Campaign Map` → `Code Studio` → `Skin Showroom`) tailored simultaneously for **Kiroween Frankenstein judges** and **secondary-school Python coding-standards classrooms**.

## User Stories & Acceptance Criteria

### US-5.1 Frameless Transparent Floating 3D Glider in Code Studio
**As a** player or student editing code in Code Studio (`data-screen="studio"`),
**I want** only the 3D origami glider itself hovering cleanly in the top-right corner without any rectangular skybox, floor, pedestal, or video-window chrome,
**so that** the plane feels like a living desk companion folded right above my editor rather than a recorded video feed.
- **AC-5.1.1**: `Stage` initializes `WebGLRenderer` with `alpha: true`. When `widgetMode === true`, sky dome, floor, CAD grid, dust motes, contact shadow, and launch plinth/rail props are hidden and `clearColor` alpha is `0`.
- **AC-5.1.2**: `#stage-shell` in `studio` workbench state has zero visible box background, border, header bar, or drop-shadow; clicking Nose / Wings / Tail on the floating 3D glider still raycasts and highlights owning code lines, and subtle edge handles still allow resizing.
- **AC-5.1.3**: Switching back to `lobby`, `showroom`, or wind-tunnel `flying` immediately restores the full-screen themed sky dome, lighting fog, plinth/rail props, and post-processing bloom.

### US-5.2 Dedicated 3D Glider Upgrade Ceremony
**As a** player refactoring broken code,
**I want** a celebratory 3D upgrade animation whenever my edits upgrade a module variant, unclip an error paperclip, forge positive hardware (`hex_shield`, `gold_crest`, `fuel_pod`), or raise my overall Grade (`F→D→C→B→A→S`),
**so that** every code improvement delivers visceral game feedback and a clear sense of progression.
- **AC-5.2.1**: `Assembler.playUpgrade()` triggers a smooth 360° celebratory barrel-roll + upward lift arc on the glider root and bursts radial golden/emerald spark filaments via `ArcPool`, accompanied by `FlightSynth.chime()`.
- **AC-5.2.2**: A sleek floating Upgrade Emblem (`#upgrade-fx`) briefly announces the exact module/grade evolution (`Old Variant ➔ New Variant`) below the hovering glider without cluttering the plane at rest.

### US-5.3 Classroom Default Pseudocode ↔ Python 1:1 Toggle
**As a** middle/high-school teacher or beginner student in `mode=classroom`,
**I want** Code Studio to display readable Chinese Pseudocode (`📝 伪代码`) by default while allowing a 1-click manual switch to `🐍 Python` at any time,
**so that** students grasp control flow, naming, modularity, and exception handling concepts immediately without getting intimidated by English Python keywords.
- **AC-5.3.1**: `pythonToPseudo` and `pseudoToPython` (`src/analysis/pseudocode.ts`) preserve exact 1-based line count (`split('\n').length`), leading 4-space indentation, string literals (including multi-line docstrings and f-strings), and `#` comments.
- **AC-5.3.2**: Round-tripping `pseudoToPython(pythonToPseudo(code))` across all 6 Academy missions and Python presets produces identical `OrigamiChimeraSpec` grades, dimension scores, and line-level findings.
- **AC-5.3.3**: In `mode=classroom`, `Inspector` defaults to `pseudo` view for Python files; in `mode=judge`, it defaults to `code` view. Clicking `[📝 伪代码 | 🐍 Python]` switches instantaneously while keeping line highlights and edits synchronized.

### US-5.4 Module-Fused Diagnostics with Red / Amber / Green Health Coding
**As a** player inspecting the 6 origami module cards in the Studio sidebar,
**I want** broken vs. healthy modules clearly color-coded and fix guidance embedded directly inside each module card upon click,
**so that** I immediately see which plane parts are damaged and how to repair them without hunting through a separate fix panel.
- **AC-5.4.1**: Standalone `#fix-tray` is retired from the sidebar; every finding maps into its owning module card (`nose` ← `structure`, `wings` ← `modularity`, `tail` ← `naming`, `paper` ← `readability`, `hardware` ← `hygiene` + `guard`, `aeroFx` ← flight readiness).
- **AC-5.4.2**: Each `.chip-card` renders `.mod-err` (red, error findings or gate score `< 60`), `.mod-warn` (amber, warning/info findings), or `.mod-ok` (emerald green, zero findings & gate passing) with a concise status pill.
- **AC-5.4.3**: Clicking a `.chip-card` (or its 3D counterpart on the glider) expands an inline diagnostic drawer inside that card listing specific findings, `[Lxx]` jump pills, and actionable fix tips while pinning owning lines in the editor.

### US-5.5 Per-Stage Quota-Limited Auto-Fix Assist (`🪄 求助改代码`)
**As a** student stuck on a Flight Academy mission,
**I want** a help button that automatically applies one progressive code-fix step per click up to 3 times per stage (`3/3`),
**so that** I can get unstuck incrementally while still having a meaningful gameplay limit.
- **AC-5.5.1**: Each `MissionDef` defines `rescueSteps: readonly [string, string, string]` progressing monotonically from starter wreck → primary bug fix → `1–2★` gate pass → `3★` reference polish.
- **AC-5.5.2**: `ProgressState.missionAssistsUsed` persists used charges per mission (`0..3`); clicking `🪄 Assist (remaining/3)` applies the next rescue step in the active view mode (Pseudocode or Python), triggers the 3D Upgrade Ceremony, and disables at `0/3`.

### US-5.6 Opening S-Grade Full-Form Prologue → Downgrade → 3-Step Growth Coach
**As a** first-time player or student opening CodeGlider,
**I want** to first test-fly the gleaming S-Grade Royal Gold Full-Form Glider, experience its downgrade to the Stage 1 broken starter plane upon landing, and follow a 3-step highlighted Studio tutorial (`1/3 Inspect Red Module` → `2/3 Refactor/Assist & Watch Upgrade` → `3/3 Launch & Clear`),
**so that** the core loop ("clean code grows the paper plane") is immediately clear and rewarding from the very first minute, while returning sessions open directly onto the 6-Stage Evolution Map.

### US-5.7 Reborn Coding Grandmaster Story, Protagonist Name Binding & Sabotage Cutscene
**As a** player or classroom student,
**I want** an opening Soul Pact card where I enter my own protagonist name (`{pilotName}`), test-fly my past-life ultimate artifact (`{pilotName} · 纸飞机 Pro-Max-Ultra`), watch an animated widescreen Sabotage & Shatter cutscene (with optional Google Flow / Seedance MP4 override) where `Lord Spaghetti` (`面条魔尊`) curses my code into a 5-paperclip starter wreck, and track my 0%→100% artifact recovery across all 6 stages,
**so that** refactoring bad code feels like an epic personal comeback story where every coding standard mastered reclaims a piece of my own legendary glider.
- **AC-5.7.1**: `ProgressState.pilotName` (`sanitizePilotName`, max 16 chars, HTML-escaped everywhere) persists in `localStorage` and dynamically personalizes the Soul Pact opening, Prologue peak showcase, Sabotage Cutscene subtitles, Lobby/Map/Hangar passport, 3D Upgrade Emblem, Stage 6 Coronation verdict, and printable A4 SVG fold sheet (`svg.owner`).
- **AC-5.7.2**: `SabotageCutscene` (`src/ui/cutscene.ts`) renders a 4-beat widescreen letterbox animation combining real-time Three.js 3D camera shake, crimson electric arcs, exploded-view module shatter, live morph into the Stage 1 5-paperclip starter plane, 2D Canvas curse-snippet VFX, procedural Web Audio stings (`sabotageImpact`, `shatterAndClink`, `rebornOath`), and optional local MP4/WebM custom video playback persisted via IndexedDB.
