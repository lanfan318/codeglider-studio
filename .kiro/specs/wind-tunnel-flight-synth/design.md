# Design: Wind tunnel, flight and synth

References: master plan 4.1–4.7.

## Data flow
`spec.base` (modules + gates) -> `sim/aero.ts` parameters -> `sim/guided.ts` (expected gate results) -> `FlightTrack { dt, samples, gateEvents, landing }` -> `scene/` (rail, gates, staff ribbons, trails) + `audio/` (scheduler reads `gateEvents.t`) + `scene/camera/acts.ts`.

## Units and constants
L and s; ρ = 1; g = 2.2 L/s²; launch rail 1.6 L, v0 = 6 L/s, exit angle 4°, tower top (0, 4.6, 0). Gates at z = 8, 16, 24, 32, 40; landing pad z = 46–54.

## Guidance
`τ_guide = w × (Kp·(y_target(z) − y) − Kd·v_y)`, targets: pass = gate center, graze = center − 0.9 r, miss = center − 1.6 r. Start w = 0.35; re-run with w + 0.1 when any actual result differs (≤ 5 runs, ≤ 0.5 ms each).

## Audio graph
Voice pool (≤ 24) + drone pad -> lowpass (speed-mapped 400–4000 Hz) -> WaveShaper (grade distortion) -> generated-IR convolver -> master -> compressor (−18 dB, 4:1) -> limiter (−1 dBFS).
Code melody: one note per function, scale degree = bodyLoc mod 7, one octave down for nesting ≥ 4.

## Determinism
Same browser + same spec -> bit-identical track. Across browsers only discrete results (gates, landing) must match.

## Testing
`tests/sim/calibration.test.ts` (L/D per grade), `tests/sim/gates.test.ts` (100% expected results incl. 200 fuzzed specs), OfflineAudioContext tests for peak/node count/drift, Playwright keyframes with `freeze`.
