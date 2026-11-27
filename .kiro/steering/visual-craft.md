---
inclusion: fileMatch
fileMatchPattern: "src/{scene,materials,geometry,ui}/**"
---
# Visual craft hard guardrails (anti-ugly rules)

Breaking any rule below is a defect, not a style choice. Reviewers and hooks check every scene, material, geometry and UI change against this list.

## Color
1. No pure white `#ffffff` and no pure black `#000000` in materials; keep luminance within [0.03, 0.95].
2. At most 3 high-saturation accent colors per theme.
   - Theme A `forge`: brass `#c9a227`, arc blue `#5fa8ff`, sealing-wax red `#c8102e`.
   - Theme B `blueprint`: jade `#1fb58f`, CAD blue `#2d6cdf`, coral `#f2a07b`.
3. Red is reserved for red-pen marks, negative hardware and missed-gate feedback. Never use it as decoration.
4. User recoloring only picks from the tint palette (`gold` / `rose` / `jade` / `ink` / `ash` / `sky`). Arbitrary hex values are never accepted.

## Paper
5. Every paper surface has a fiber normal map, darkened free edges and double-layer thickness. Flat, untextured paper is forbidden.
6. Code printed on paper is at least 7 px tall (measured on the 1024² ink atlas), with a horizontal/vertical stretch ratio of at most 1.3.
7. At most 12 red-pen marks are visible at the same time.

## Light effects
8. Bloom strength ≤ 1.0; paper materials never exceed emissive 0.25; only objects on layer 1 may glow.
9. A single electric arc lives ≤ 0.25 s; at most 6 arcs exist at once.
10. Tone mapping is fixed to ACES Filmic with sRGB output.

## Composition and camera
11. Camera distance to the fuselage center is never below 0.6 L; product shots use FOV 35–42°, chase shots FOV ≤ 50°.
12. The glider's projected bounding box stays fully inside the safe area (layout spec, ch. 5.1). Center it with `camera.setViewOffset`; never move the camera to dodge UI.
13. Hardware anchors are at least 0.06 L apart; at most 6 items.

## Motion
14. UI motion lasts 120–450 ms and never uses linear easing; 3D motion uses critically damped springs.
15. With `prefers-reduced-motion`: no camera shake, no slow motion, camera moves become hard cuts.

## Performance
16. Triangles: high ≤ 40k, low ≤ 15k; draw calls ≤ 40; particles (high) ≤ 2000.
17. Any new post-processing pass ships with a measured GPU time on the reference machine R1 and an updated degradation table in `quality.ts`.

## Regression
18. After touching `scene/` or `materials/`, run `npm run test:visual`: the 16 golden screenshots must differ by ≤ 1.5% (pixelmatch threshold 0.1).

## Theme reference (for quick checks)
| Item | A `forge` | B `blueprint` |
|---|---|---|
| Background | radial `#0b1a2e` -> `#050b14`, Da Vinci line drawings at 30% | sky `#3b3f8f` -> horizon `#f2a07b`, arch silhouettes |
| Key light | `#ffcf8a`, 2.2 | `#fff1e0`, 1.8 |
| Rim / fill | `#5fa8ff`, 1.2 | `#9db4ff`, 0.6 |
| Exposure / bloom | ACES 1.0 / 0.9 strength | ACES 1.15 / 0.5 strength |
| Stitches | brass `#e0a84a`, emissive, bloom layer | jade `#1fb58f`, emissive, bloom layer |
