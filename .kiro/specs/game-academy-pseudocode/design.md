# Spec 5 Design: Game Edition, Pseudocode Bridge, Fused Module Diagnostics & Upgrade Ceremony

## 1. Pure-TS 1:1 Pseudocode Bridge (`src/analysis/pseudocode.ts`)
- **Design Invariant**: Line `k` in Pseudocode MUST correspond to line `k` in Python so `CodeFacts` line spans, gutter dots, `moduleLines()` ownership highlights, and `jumpTo(line)` need zero offset translation.
- **Literal Masking**: A single-pass state machine (`maskLine`) masks `#` comments and single/triple-quoted strings (`"""..."""`, `'''...'''`, `f"..."`, `r'...'`) into `\uE000<idx>\uE001` tokens before rewriting statement headers or operators, preventing accidental keyword substitution inside docstrings or log messages.
- **Canonical State**: `state.code` in `main.ts` always stores canonical Python; `Inspector` projects `pythonToPseudo(code)` when `codeView === 'pseudo'` and converts `pseudoToPython(textarea.value)` on `input`. Mixed Python + Chinese pseudocode edits are accepted gracefully.
- **MCP Integration**: Exposed as `pseudocode_bridge` on `tools/mcp-dna/server.ts` so Kiro agents can verify 1:1 round-trip translation directly over MCP.

## 2. Frameless Alpha-Transparent 3D Glider (`src/scene/stage.ts` + `src/styles.css`)
- **WebGL Alpha Channel**: `new WebGLRenderer({ antialias: true, alpha: true, ... })`.
- **Environment Isolation (`syncEnvVisibility`)**:
  - Full-screen (`lobby`, `showroom`, `charging`, `flying`, `landed`): `sky`, `floor`, `grid`, `motes`, `shadow`, `atelierProps` / `monumentProps`, `scene.fog`, and `EffectComposer` selective bloom are active.
  - Studio Floating Companion (`widgetMode === true` in `studio` workbench): all environment backdrop meshes and `scene.fog` are hidden; `renderer.setClearColor(0x000000, 0)` renders ONLY `anchor` (the 6-module glider + trail FX), `debris` (detaching paperclips), and `arcs` (upgrade spark bursts) directly onto a transparent canvas!
- **Pointer Passthrough**: `#stage-shell` uses transparent background and zero border/chrome, keeping `OrbitControls` rotation, raycast part picking, and subtle hover-edge resize handles intact.

## 3. Dedicated 3D Upgrade Ceremony (`src/scene/assembler.ts` + `WidgetController`)
- **Upgrade Detection**: `WidgetController.notifyEdit(spec)` compares consecutive snapshots (`grade`, `nose`, `wings`, `tail`, `paper`, `clips`, `shield`, `crest`, `pod`) using explicit variant tier ranks (`crushed < blunt < ogive < needle`, `ragged_scrap < fractal_batwing/supersonic_dart < royal_glider`, `torn_tail < single_fin < twin_fin/vortex_canard`, `graph_scrap < ivory_gold/cobalt_blueprint/obsidian_copper`).
- **3D Choreography (`Assembler.playUpgrade`)**:
  - Runs a `0.95 s` smoothstep celebration curve: `root.rotation.z` performs a crisp `2π` aileron barrel-roll while `root.position.y` arcs `+0.085` upward.
  - Emits 10 radial gold & cyan electric arcs around the wings and nose via `Stage.arcs.spawn`.
  - Fires `#upgrade-fx` floating badge + `FlightSynth.chime()`.

## 4. Color-Coded Module Cards with Fused Diagnostics (`src/ui/inspector.ts`)
- **Dimension-to-Module Health Mapping**:
  - `nose` ← `structure` findings (`S1..S7`), gate `< 60` = error
  - `wings` ← `modularity` findings (`M1..M6`), gate `< 60` = error
  - `tail` ← `naming` findings (`N1..N6`), gate `< 60` = error
  - `paper` ← `readability` findings (`R1..R7`), gate `< 60` = error
  - `hardware` ← `hygiene` + `guard` findings (`H1..H9`, `G-1..G-4`), paperclips > 0 or hygiene `< 60` = error
  - `aeroFx` ← overall flight readiness (`grade` D/F = error, `< 5` gates passing = warn, `5/5` gates = ok)
- **Visual States**:
  - `.mod-err`: crimson border & soft red tint (`⚠️ N issues`)
  - `.mod-warn`: warm amber border & tint (`⚡ N tips`)
  - `.mod-ok`: emerald jade border & tint (`✓ Healthy`)
- **Inline Accordion**: Clicking any `.chip-card` (or clicking the 3D part on the glider) spans `grid-column: 1 / -1` and renders the module's specific findings, line jump pills (`Lxx`), and `fmtTip` guidance right inside the card.

## 5. 3-Step Progressive Auto-Fix Assist (`src/missions/index.ts` + `src/progression/index.ts`)
- Each of `M1..M6` carries `rescueSteps: [step1, step2, solutionCode]`:
  - Charge 1 (`3/3 → 2/3`): Eliminates fatal crash hazards / primary structural defect.
  - Charge 2 (`2/3 → 1/3`): Clears remaining gate blockers so the plane passes `5/5` wind-tunnel gates (`1–2★`).
  - Charge 3 (`1/3 → 0/3`): Completes docstrings, type hints, or `assert` tests for `3★` mastery.

## 6. Reborn Grandmaster Narrative & Hybrid 3D/2D/Video Cutscene (`src/ui/cutscene.ts`)
- **Protagonist Identity & Recovery (`src/progression/index.ts`)**:
  - `sanitizePilotName(raw)` strips control characters, normalizes whitespace, and caps length at 16 code points; all UI and SVG outputs escape HTML/XML entities.
  - `artifactRecoveryPct(state)` maps cleared stages (`0..6`), earned stars (`0..18`), and unlocked blueprints (`0..23`) monotonically onto `0..100%`.
- **4-Beat Hybrid Cutscene (`SabotageCutscene`)**:
  - `0.00–1.55 s` (**Zenith**): Widescreen `2.35:1` letterbox frames the live S-grade `Pro-Max-Ultra` glider inside a rotating golden formation halo while `Lord Spaghetti`'s silhouette approaches.
  - `1.55–3.45 s` (**Sabotage Strike**): `Stage.triggerShake()` applies a drift-free damped camera offset, spawns crimson lightning filaments, blasts the 6 golden modules apart via `setExplode(true)`, and streams 6 real Python anti-pattern curses (`while True:`, `eval()`, `except: pass`, etc.) with `FlightSynth.sabotageImpact()`.
  - `3.45–5.05 s` (**Artifact Shatter & Degrade**): Collapses and morphs the live 3D glider directly into `MISSIONS[0].starterCode` (crumpled homework sheet + 5 red paperclips) accompanied by 5 crimson seal stamps and `FlightSynth.shatterAndClink()`.
  - `5.05 s+` (**Reborn Oath**): Plays `FlightSynth.rebornOath()` and presents the personalized Oath CTA (`#cutscene-begin-btn`) plus an IndexedDB-backed custom `.mp4/.webm` video loader so teachers or creators can optionally drop in AI-generated animations from Google Flow or Seedance without bloating the self-contained single-file HTML bundle.
