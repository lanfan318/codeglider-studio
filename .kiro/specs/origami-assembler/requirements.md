# Requirements: Origami assembler (geometry, paper, ink, hardware, stitching)

## Introduction
The assembler turns `spec.appearance` into a Three.js glider: a V-fold spine with 6 slots, 4 × 4 × 4 module variants stitched along boundary rings, double-layer paper with fiber normals, a 1024² ink atlas printing the user's real code with red-pen marks, and hardware anchored on surfaces.
Scope: M2. Master plan chapter 三. Every visual decision obeys `.kiro/steering/visual-craft.md`.

## Requirement 1: Spine and slot contract
1. The spine SHALL span z ∈ [−0.5, +0.22] with keel depth `h(z) = max(0.02, 0.02 + 0.055 × (1 − ((z + 0.1)/0.6)²))`.
2. The spine SHALL expose slots S1 NOSE, S2/S3 WING_L/R, S4 TAIL, S5 CANARD (L/R), S6 BELLY with `BoundaryRing { slot, closed, points, normals, uvs, crease }`.
3. WHEN any module attaches THEN its first vertex row SHALL copy the ring points, normals and uvs exactly.

## Requirement 2: Module geometry
1. The nose SHALL loft from S1 to the tip with the profile for `needle | ogive | blunt | crushed` (crushed adds seeded displacement scaled by `crumple`).
2. The wings SHALL build the planform from the spec table, split into one strip per `WingPanel`, apply dihedral, droop, fractal scallops and V-shaped tears before triangulation.
3. The tail SHALL build `twin_fin | vortex_canard | single_fin | torn_tail`; canards SHALL attach to S5 only for `vortex_canard`, otherwise S5 is capped flush.
4. WHEN any of the 64 nose × wings × tail combinations is generated THEN the seam gap SHALL be < 1e-5 L, smooth seams SHALL have normal angle < 2°, and there SHALL be no NaN and no degenerate triangle (area > 1e-9).
5. The whole glider SHALL stay within 40k triangles (high) / 15k (low) and 40 draw calls.

## Requirement 3: Paper and ink
1. Every paper surface SHALL be a double shell (±0.0015 L) with darkened free edges and a seeded 256² fiber normal map (128² on low).
2. The four papers SHALL use the PBR parameters of master plan 3.5 (`ivory_gold`, `cobalt_blueprint`, `obsidian_copper`, `graph_scrap`).
3. The 1024² ink atlas SHALL print each function's source on its own wing panel, top-level code on the keel, at ≥ 7 px, truncating with "…+N lines".
4. IF more than 12 red-pen marks exist THEN only the 12 most severe SHALL be drawn.
5. The atlas SHALL produce an `InkLine[]` map from line to UV rect for picking and highlighting.

## Requirement 4: Hardware
1. Hardware SHALL be low-poly instanced meshes (≤ 800 triangles each), anchored by UV and resolved to triangle + barycentric coordinates, ≥ 0.06 L apart.
2. WHEN a finding referenced by a negative item disappears THEN the item SHALL detach with the spring-and-bounce animation and a "clink" sound, and SHALL emit `hardware:detached`.

## Requirement 5: Stitching, morphing and explode view
1. First assembly SHALL run spine -> wings -> nose -> tail -> canards -> paper -> hardware, 120 ms apart, with critically damped springs (ω = 14).
2. WHEN a module variant changes THEN it SHALL dissolve-morph in 0.45 s; parameter-only changes SHALL interpolate vertices in 0.3 s.
3. WHEN the user presses E THEN modules SHALL explode along their direction vectors within 0.8 s and show labels "module · variant · driver score · lines".
