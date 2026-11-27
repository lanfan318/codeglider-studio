---
inclusion: fileMatch
fileMatchPattern: "src/{analysis,spec,presets}/**"
---
# Code-standards rubric (single source of truth for the scorer)

This table is implemented in `src/spec/scorer.ts` (`RULES`) on top of `CodeFacts` from `src/analysis/`.
Changing a rule means: update this file, `.kiro/specs/dna-engine/design.md`, and the tests in the same change, and write why.
Adjust samples to hit rules. Never bend rules to fit a sample.

## Scoring model
- Five dimensions start at 100 and lose points; **guard** starts at 40, gains bonuses, then loses penalties. All clamp to [0, 100].
- Deduction kinds:
  - density: `min(cap, unit × count × 100 / max(codeLoc, 30))` (style issues; long files are not punished for length)
  - absolute: `min(cap, unit × count)` (serious issues; never diluted)
  - ladder: fixed steps by threshold
  - once: fixed points when present
- `@glider` directive lines are blanked before analysis and never feed any metric.
- `total = Σ score_d × weight_d / 100`, weights: structure 20, modularity 18, naming 18, readability 16, hygiene 16, guard 12.

| Grade | S | A | B | C | D | F |
|---|---|---|---|---|---|---|
| total | ≥ 90 | ≥ 80 | ≥ 70 | ≥ 60 | ≥ 45 | < 45 |

Caps, applied in order (strictest wins): syntax error -> max D; any dimension < 40 -> max B; S needs every dimension ≥ 75 and zero error-level findings, else A.

## ① Structure (weight 20) -> nose, gate 1
| ID | Check | Kind | Points | Cap | Severity | Red ink | Hardware |
|---|---|---|---|---|---|---|---|
| S1 | Max nesting depth | ladder | ≤3:0 · 4:10 · 5:20 · 6:32 · ≥7:45 | 45 | warn (≥6 error) | margin bracket | `lead_weight` when ≥ 6 |
| S2 | Cyclomatic complexity > 10 per function | absolute | 3 per point over 10 | 25 | warn | arrow note | — |
| S3 | Long function body (Py > 40, JS/TS > 50 lines) | absolute | (lines − limit) / 4 | 20 | warn | arrow note | `lead_weight` when > 1.5× limit |
| S4 | More than 5 parameters (self/cls excluded) | absolute | 4 | 12 | info | circle | — |
| S5 | `while True` / `for(;;)` without break/return/raise | absolute | 10 | 20 | error | circle | `paperclip` |
| S6 | if/elif or else-if chain with ≥ 5 arms | absolute | 4 | 12 | info | margin bracket | — |
| S7 | Syntax: unbalanced brackets, unterminated strings, bad indentation | once | 25 | 25 | error (grade max D) | circle | `paperclip` |

## ② Modularity (weight 18) -> wings, gate 2
| ID | Check | Kind | Points | Cap | Severity | Hardware |
|---|---|---|---|---|---|---|
| M1 | Top-level executable lines / code lines (imports, constants, def/class, main guard, docstrings excluded; only when code ≥ 15 lines) | ladder | > 40%: 25 · 20–40%: 12 | 25 | warn | — |
| M2 | ≥ 20 code lines and no function: 20; average function body > 30 lines: 10 | once | — | 20 | warn | — |
| M3 | Duplicate 4-line windows (identifiers -> I, literals -> L, ≥ 20 tokens), non-overlapping pairs | absolute | 5 per pair | 20 | warn | `patch_tape` |
| M4 | Global writes (Py `global`; JS assigning module-level let/var inside a function) | absolute | 5 | 15 | warn | — |
| M5 | God class: > 12 methods or > 250 lines | absolute | 10 | 20 | warn | `lead_weight` |
| M6 | Python: functions plus top-level code, but no `if __name__ == "__main__":` | once | 6 | 6 | info | — |

## ③ Naming (weight 18) -> tail, gate 3
| ID | Check | Kind | Points | Cap | Severity | Hardware |
|---|---|---|---|---|---|---|
| N1 | Style mismatch. Py: snake_case for variables/functions/params, PascalCase classes, UPPER_CASE module constants. JS/TS: camelCase, PascalCase for classes/interfaces/types/enums, UPPER_CASE module consts | density | 4 | 30 | warn | — |
| N2 | Single-letter names (exempt: i j k n x y z _ e T K V, loop and catch variables, lambda/callback params) | density | 3 | 20 | warn | — |
| N3 | Meaningless names: data temp tmp foo bar baz stuff thing obj val res ret arr lst do_stuff/doStuff func, letter+digit (a1, x2) | absolute | 3 | 15 | warn | `sticky_note` when ≥ 3 |
| N4 | Shadowed builtins (Py: list dict str id input type sum max min len map filter object set int; JS: undefined NaN Object Array String Number Promise) | absolute | 5 | 15 | error | `paperclip` |
| N5 | snake_case and camelCase each used ≥ 2 times | once | 8 | 8 | warn | — |
| N6 | Names longer than 30 characters | absolute | 2 | 6 | info | — |

## ④ Readability (weight 16) -> paper condition, gate 4
| ID | Check | Kind | Points | Cap | Severity |
|---|---|---|---|---|---|
| R1 | Long lines: Py > 79, JS/TS > 100 | density | 1.5 | 15 | info |
| R2 | Missing spaces around `=`, comparison, `+`/`-` or after `,` (keyword-argument `=` exempt; one mark per line) | density | 1 | 10 | info |
| R3 | Mixed tabs and spaces: 15; inconsistent indent step (Py not 4; JS not a uniform 2 or 4): 6 | once | — | 15 | warn |
| R4 | ≥ 40 code lines with comment ratio < 3%: 8; comment ratio > 45%: 4 | once | — | 12 | info |
| R6 | Trailing whitespace | density | 0.5 | 5 | info |
| R7 | ≥ 4 boolean operators on one line, or nested ternaries | absolute | 3 | 12 | warn |

R5 (PEP 8 blank lines between top-level definitions) is planned for M3 calibration; it is not scored in M1.

## ⑤ Hygiene (weight 16) -> negative hardware, gate 5
| ID | Check | Kind | Points | Cap | Severity | Hardware |
|---|---|---|---|---|---|---|
| H1 | `print` / `console.log` outside `main` and the main guard (only when code ≥ 20 lines) | absolute | 2 | 12 | info | — |
| H2 | Magic numbers not in {0, 1, −1, 2, 10, 100, 0.5}, outside constants, defaults, subscripts and tests | absolute | 2 | 14 | info | `sticky_note` ("42?") when ≥ 3 |
| H3 | TODO / FIXME / XXX / HACK | absolute | 2 | 8 | info | `sticky_note` ("TODO") |
| H4 | Imported but never used | absolute | 3 | 12 | warn | — |
| H5 | `eval` / `exec` / `new Function` / `os.system` with concatenated input | absolute | 10 | 20 | error | `paperclip` |
| H6 | Python mutable default argument (`=[]`, `={}`, `list()`) | absolute | 6 | 12 | error | `paperclip` |
| H7 | JS `==` / `!=` (except against `null`) and `var` | absolute | 2 | 20 | warn | — |
| H8 | `from x import *` | absolute | 5 | 10 | warn | — |
| H9 | Dead code after return/raise/break/continue in the same block | absolute | 4 | 12 | error | `paperclip` |

## ⑥ Guard (weight 12) -> positive hardware; no gate (the shield can save one missed gate)
Start at 40.
| ID | Rule | Points | Anti-gaming |
|---|---|---|---|
| G+1 | Documentation coverage of public defs (names starting with `_` are private) | +25 × ratio | docstrings < 8 chars or duplicated do not count |
| G+2 | Type coverage of parameter + return slots (JSDoc counts 0.7) | +20 × ratio | `Any`/`any` counts 0.5 |
| G+3 | Real assertions (`assert`, `expect`, `self.assertX`) | +min(15, 3 × n) | `assert True`, `expect(1).toBe(1)` do not count |
| G+4 | Sound handlers: specific exception type that logs, re-raises or returns | +min(10, 5 × n) | — |
| G−1 | Bare `except:`, `except Exception: pass`, empty `catch {}` | −12 each, cap 36 | error, `paperclip` |
| G−2 | Handler whose body is just `continue` | −6 each, cap 18 | warn |
| G−3 | TS explicit `any` (−2, cap 10), `@ts-ignore` (−4, cap 12) | — | warn |
| G−4 | Async function called without await/then/return inside an async function | −4 each, cap 12 | warn |

## Paradigm discrimination (drives wings, paper and trail)
```
oop            = 3·classes + methods + 2·inheritanceEdges + selfAccesses/20
functional     = lambdas + 1.5·comprehensions + 1.5·hofCalls
async          = 3·asyncFns + awaits + 2·thenChains
recursive_math = 4·recursiveFunctions + 10·mathOps/codeLoc + 2·memoized
spaghetti      = 10·topLevelRatio + 2·globalWrites + 2·max(0, maxNesting − 3) + 0.5·errorFindings
```
`primary` is the maximum; ties resolve spaghetti > recursive_math > async > oop > functional. When every score is 0 (tiny files), `primary = functional`.

## Gates
Gate result per dimension score: ≥ 70 pass, 55–69 graze, < 55 miss. A `hex_shield` turns the first miss into a graze (`shieldSaved`).

## Teaching tone
Findings are written as a kind teacher's red pen: "Swallowed error!" / "吞掉错误了！". Never mock the student.
