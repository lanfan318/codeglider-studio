# Requirements: Wind tunnel, flight and synth

## Introduction
A guided, deterministic flight through 5 dimension gates. Physics makes the flight believable; the gate results decided by the spec make it honest. Each gate plays a chord in the grade's scale; the ghost replays the previous flight on the same timeline.
Scope: M3. Master plan chapter 四.

## Requirement 1: Aerodynamics (pure TS, `src/sim/`)
1. The simulator SHALL integrate position, velocity, pitch, pitch rate, lateral offset and roll with semi-implicit Euler at 1/120 s, using `mulberry32(seed)` for turbulence.
2. Lift SHALL use the Helmbold slope with stall above `CLmax'`; drag SHALL be `CD0 + CL²/(π·e·AR)`; mass, drag and static margin SHALL include hardware and paper factors from `spec.base`.
3. The calibrated lift-to-drag ratio SHALL be S 10 ± 1, A 8.5, B 7, C 5.5, D 4, F 2.5 (± 10%).

## Requirement 2: Guided gates
1. WHEN a gate dimension score is ≥ 70 THEN the gate SHALL be passed (ρ ≤ 0.7 r); 55–69 SHALL graze; < 55 SHALL miss.
2. The guidance torque SHALL steer the trajectory to the expected result, retrying with +0.1 weight up to 5 times; actual results SHALL match `spec.gates` 100% on the 9 presets and 200 fuzzed variants.
3. IF a `hex_shield` is mounted THEN the first miss SHALL become a graze with `shieldSaved = true`.
4. D/F gliders SHALL fly through all 5 gates before stalling or crashing.

## Requirement 3: Audio (Web Audio, `src/audio/`)
1. The engine SHALL schedule notes 100 ms ahead every 25 ms, with modes Lydian … Locrian and root C4/D4/E4 by language.
2. WHEN a gate is passed THEN the engine SHALL play its triad (I, IV, vi, V, I) arpeggiated at 30 ms; graze SHALL play a suspended chord; miss SHALL play a detuned cluster plus a noise gust.
3. The three timbres `musicbox`, `scifi`, `chip` and all foley SHALL be procedural (no samples).
4. The output SHALL peak ≤ −1 dBFS, use ≤ 120 nodes, and drift ≤ 5 ms (OfflineAudioContext test).

## Requirement 4: Camera acts and ghost
1. The flight SHALL use 4 acts: workbench orbit, Tesla launch, chase, landing/crash; camera distance SHALL never drop below 0.6 L.
2. WHILE ghost mode is on THE system SHALL replay the previous `FlightTrack` on the same t = 0 with a translucent wireframe and an echo chord.
3. WHEN `prefers-reduced-motion` is set THEN shakes and slow motion SHALL be disabled.
