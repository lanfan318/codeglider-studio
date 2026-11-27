# Tasks: Wind tunnel, flight and synth (M3)

M3a = the first slice (sim, course, gates, camera beats, ghost, synth). Unchecked sub-items are deferred to M3b/M4.

- [x] 1. Pure-TS guided flight sim with L/D calibration (`src/sim/flight.ts`, in `tsconfig.core.json`)
  - _Requirements: 1, 2.1–2.2, 2.4_
  - [x] Aero from `spec.base` only (Helmbold CLα, CLmax', CD0, mass, static margin); L/D within ±10 % of the grade table
  - [x] Semi-implicit Euler at 1/120 s, `mulberry32(seed)` turbulence, guidance retries (+weight, ≤ 5 runs)
  - [x] Gates at z = 2.6 / 5.4 / 8.4 / 11.6 / 15.0 L; pass = score ≥ 60 (or shield save); F-grade (< 50) stalls and crashes at 14–32 m
  - [ ] Split into `aero.ts` / `integrator.ts` / `guided.ts` / `track.ts`; Float32Array track encoding
- [x] 2. Shield save rule and gate event bus (`spec.gates[].shieldSaved` honoured; `FlightGate.triggerTime` drives VFX and audio)
  - _Requirements: 2.3_
- [x] 3. Wind-tunnel scene in the workbench viewport (`src/scene/flightCourse.ts`)
  - _Requirements: 2_
  - [x] Tesla rail charge arcs, 5 gates (A brass tuning forks / B pastel portal arches + emerald/gold rings), badges, pass flare + sparks + ripple, miss crimson turbulence
  - [x] 5-line musical staff sky, tapering ribbon trail, distance markers, course floor
  - [ ] Landing pad prop and all 6 endings (M3a ships clean landing + crash)
- [x] 4. Web Audio engine (`src/audio/flightSynth.ts`)
  - _Requirements: 3_
  - [x] Unlock on first gesture, grade modes (S Lydian … F Locrian), 3 timbres (musicbox / synth / retro), gate chords, miss cluster, altitude arpeggio, landing vs crash, foley (rustle, clink, chime, Tesla crackle), master chain, mute (M + `# @glider mute`), `getEnergy()` EQ
  - [ ] Drone pad, per-function code melody, OfflineAudioContext peak/node/drift tests
- [x] 5. Camera acts: workbench orbit (36°, explode pullback ×1.38), charging, chase (roll ≤ 5°, ≥ 0.6 L), landed; Esc/Space skip; reduced motion snaps
  - _Requirements: 4.1, 4.3_
  - [ ] Slow-motion side cuts, classroom pauses with captions
- [x] 6. Same-clock ghost replay: crimson Fresnel ghost, dashed path, wreck marker, "Before ✗ → Now ✓" badges, result toast with Ghost Δ
  - _Requirements: 4.2_
  - [ ] Timeline scrubbing (`,` `.`), report card and stamp
- [ ] 7. Gate: bit-identical tracks; 100% gate agreement; ≥ 50 fps on R1 mid; audio peak/nodes/drift; 8 keyframe goldens
  - [x] `tests/flight.test.ts`: layer isolation, determinism, directive honesty, gate agreement on all presets, ladder 1→5 monotonic, L/D calibration
  - [ ] 200 fuzzed variants, fps budget, audio offline tests, keyframe goldens
