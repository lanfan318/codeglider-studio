# Spec 5 Tasks: Game Edition, Pseudocode Bridge, Fused Diagnostics & Upgrade Ceremony

- [x] 5.1 Build 4-screen game architecture (`lobby`, `map`, `studio`, `showroom`) and standalone `🛸 Trial Fly` (`src/ui/screens.ts`, `src/spec/showroom.ts`).
- [x] 5.2 Implement pure-TS 1:1 bidirectional `pythonToPseudo` / `pseudoToPython` bridge (`src/analysis/pseudocode.ts`) and Chinese pseudocode syntax highlighting (`src/scene/materials/syntax.ts`).
- [x] 5.3 Expose `pseudocode_bridge` on the `codeglider-dna` MCP server (`tools/mcp-dna/server.ts`) and verify in `scripts/mcp-smoke.mjs`.
- [x] 5.4 Switch `Stage` widget mode to frameless alpha-transparent 3D glider rendering (`alpha: true`, hidden backdrop props & skybox in Studio).
- [x] 5.5 Add `Assembler.playUpgrade()` 360° barrel-roll + radial spark ceremony and `#upgrade-fx` floating emblem on genuine plane upgrades.
- [x] 5.6 Retire standalone `#fix-tray` and fuse specific findings + `[Lxx]` jumps into Red / Amber / Green color-coded `.chip-card` modules.
- [x] 5.7 Author 3 progressive `rescueSteps` per mission (`M1..M6`), track `missionAssistsUsed` (`3/3` limit), and wire `🪄 Assist` in Studio.
- [x] 5.8 Add comprehensive Vitest coverage (`tests/missions.test.ts`), pass `npm run demo:ready` + `npm run check:kiro`, and sync offline classroom singlefile HTML.
