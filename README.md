# CodeGlider Studio

**Your code, printed on paper, folded into a chimera glider and flown through a wind tunnel.**
Code standards shape six independent origami modules; the modules decide the flight; the flight plays music. Then you print the A4 fold pattern, fold your own code into a real paper plane and throw it.

Built for **Kiroween 2026 (Frankenstein category)** and for a **secondary-school IT lesson on Python coding standards**. One codebase, two audiences:

| | Judge / Live URL | Classroom |
|---|---|---|
| Open | `dist/` (GitHub Pages) | `?mode=classroom` or the offline `dist-classroom/index.html` |
| Defaults | English · Atelier theme · **Royal OOP** (S grade on the first frame) | 中文 · Monument Valley theme · **Ladder 1** (F grade, a comedy crash) |
| Switch | `EN / 中` pill, `B` theme, all without a reload | same |

![Origami DNA matrix](docs/media/origami_dna_matrix.png)

## The Frankenstein chimera: 6 modules on one spine

| Module | Driven by | Variants (ids never translated) |
|---|---|---|
| Nose | Structure (nesting, branches) | `needle` · `ogive` · `blunt` · `crushed` |
| Wings | Modularity + paradigm, one panel per function | `royal_glider` · `supersonic_dart` · `fractal_batwing` · `ragged_scrap` |
| Tail | Naming, type hints, async flow | `twin_fin` · `vortex_canard` · `single_fin` · `torn_tail` |
| Paper | Language + readability, your real code printed with red-pen marks | `ivory_gold` · `cobalt_blueprint` · `obsidian_copper` · `graph_scrap` |
| Gear | Hygiene + guard: paperclips for errors, shields / crests / fuel pods for good guards | up to 6 attachments |
| FX | Grade: musical scale, trail and Web Audio score | `gold_notes` · `tesla_vortex` · `math_halo` · `glitch_smoke` |

Six technologies stitched into one creature: a pure-TS static analyzer (Python / JS / TS), parametric origami geometry, procedural paper and ink, a deterministic flight sim through 5 dimension gates, a Web Audio synth and a printable fold-pattern generator.

**100% Code-Driven Truth.** Every nose cone, wing profile, tail fin, paper stock, paperclip, shield and flight trail in the Studio is earned strictly from your code—there is no manual skin-swapping. Clicking any 3D module (or its DNA chip) opens its **Code DNA Unlock Codex**, showing why your code produced that part, jumping directly to the causing lines, and displaying the exact coding rules for all 4 variants (with one-click real example code verified by `tests/studio.test.ts`).

## Studio features

- **3D ↔ code, both ways.** Hover a module or a DNA chip: the module lights up, a `because` tooltip names the driving dimension, and the exact lines that shaped it are highlighted and scrolled into view. Move the editor caret onto a finding line and its 3D module pulses.
- **Code DNA Unlock Codex.** Click any module or chip to inspect the active DNA variant, jump to causing lines, and browse the 4-variant unlock conditions (`needle` … `crushed`, `royal_glider` … `ragged_scrap`, etc.) plus the Gear Codex for positive rewards (`Hex Shield`, `Gold Crest`, `Fuel Pod`) and negative clips. Clicking a locked card loads real example code that genuinely earns that shape.
- **Bilingual EN / 中.** Every UI string, module and variant name, gate title, finding, red-pen note on the paper wings, modal, guide and SVG export. `src/i18n/en.json` is the source of truth; `zh.json` parity is enforced by `tests/i18n.test.ts` and `npm run check:kiro`.
- **🐙 Import.** GitHub blob links (rewritten to `raw.githubusercontent.com`, jsDelivr fallback), `owner/repo` shorthand (first `.py/.js/.ts` via the Contents API), or a local file. 200 KB cap, `.py/.js/.ts/.mjs` only, 8 s timeout, bilingual errors for 404, 403, 429, oversized, unsupported and offline. Three offline snapshots (Flask helpers, Express utils, Clean Route Matcher) keep demos alive without Wi-Fi. Imported code is read as text and never run.
- **📄 A4 fold pattern.** Print-ready SVG (210 × 297 mm): blue valley centre fold, coral mountain nose folds, violet dart creases, emerald wing folds, variant accents, your code on both wings with red circles and `📎 L{n}` weight callouts, grade seal, predicted distance and 4 folding steps in the active language. Download or print.
- **? Guide drawer (`T` or `?`).** 🎓 a 3-minute classroom stage script with shortcuts, and 🎃 a judge tour of the chimera and the Kiro workflow.

Shortcuts: `Space` launch / back · `Ctrl+Enter` launch while typing · `E` explode · `G` ghost · `B` theme · `L` language · `M` mute · `1–5` ladder steps · `T` / `?` guide · `Esc` close.

URL parameters: `mode=judge|classroom`, `lang=en|zh`, `theme=atelier|monument`, `preset=royal-oop|vortex-async|fractal-recursion|spaghetti-script|ladder-1…5`, `quality=low`, `explode=1`, `freeze=1`, `freezeAt=0..1`, `launch=1`, `ghost=<preset>`, `kiosk=1`. Invalid values fall back to the mode defaults.

## How we used Kiro

- **Specs** (`.kiro/specs/`): `dna-engine`, `origami-assembler`, `wind-tunnel-flight-synth`, `studio-ui-themes-i18n`, each with EARS requirements, a design and a task list that we checked off as milestones landed.
- **Steering** (`.kiro/steering/`): product goals and the two audiences, tech constraints (pure-TS core with no DOM, checked by `tsconfig.core.json`), structure, the scoring rubric, visual-craft guard rails and the EN / 中 glossary.
- **Hooks** (`.kiro/hooks/`): golden-spec sync when analysis or spec code changes, i18n parity when dictionaries or UI change, and a one-click demo-readiness gate (`npm run demo:ready`).
- **MCP** (`tools/mcp-dna/`, registered in `.kiro/settings/mcp.json`): our own `codeglider-dna` server runs the same engine as the browser and exposes `analyze_code`, `spec_from_code`, `diff_specs` and `explain_module`, so Kiro can grade code and design ladder lessons with the exact numbers students see.

## Develop and build

```bash
npm install
npm run dev               # Vite dev server
npm run build             # dist/            web build (relative base, GitHub Pages / Vercel)
npm run build:singlefile  # dist-single/     one offline HTML, EN + Atelier
npm run build:classroom   # dist-classroom/  one offline HTML, 中文 + Monument + Ladder 1 (double-click to open)
npm run build:mcp         # tools/mcp-dna/dist/server.js
npm test                  # Vitest suites (engine, geometry, flight, directives, i18n, export, studio)
npm run typecheck         # strict TS + DOM-free core check
npm run check:kiro        # LICENSE, .kiro/ committed, i18n parity, deploy workflow, self-contained single files
npm run smoke:mcp         # boots the compiled MCP server and calls all 4 tools
npm run demo:ready        # all of the above in one go
```

`CLASSROOM_DEFAULT=1 npm run build` switches any build to the classroom defaults. `.github/workflows/deploy.yml` runs the compliance check, typecheck, tests and builds, then deploys `dist/` to GitHub Pages together with `codeglider.html` and `codeglider-classroom.html` offline downloads.

## License

MIT © 2026 Chen Haodong. See [LICENSE](LICENSE).
