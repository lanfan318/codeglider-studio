# Design: Origami assembler

References: master plan 3.1–3.8; steering `visual-craft.md`, `tech.md`.

## Layers
| Folder | Pure? | Content |
|---|---|---|
| `src/geometry/` | yes | `spine.ts`, `rings.ts` (`SlotContract.requestSplits`), `nose.ts`, `wings.ts`, `tail.ts`, `canard.ts`, `shell.ts`, `flutter.ts` (CPU twin of the vertex shader), `validate.ts` |
| `src/materials/` | three | `paper-material.ts` (`MeshStandardMaterial` + `onBeforeCompile`), `fiber-maps.ts`, `ink-atlas.ts`, `red-pen.ts`, `themes.ts` |
| `src/scene/` | three | `stage.ts`, `lights.ts`, `post.ts` (SelectiveBloom + SMAA + vignette), `stitch.ts`, `explode.ts`, `hardware-meshes.ts`, `detach.ts`, `quality.ts` |

Geometry functions return plain typed arrays (`Float32Array` positions/normals/uvs, `Uint32Array` indices) so they can be unit-tested in Node; only `scene/` wraps them in `BufferGeometry`.

## Input
Only `spec.appearance` drives shapes and materials. `spec.base` is used for the hardware list and the explode-view labels ("scored as ragged_scrap" when cosmetic).

## Key algorithms
- Wing planform in local (s, c) space -> polygon clipping for scallops and tears -> ear-clipping triangulation -> dihedral rotation around the root line.
- Flutter `f(uv, t) = 0.004 × s² × sin(18t + 6c)`; zero at the root so seams never open. GLSL and TS share constants.
- Ink atlas regions: wing L [0,0,512,768], wing R [512,0,512,768], nose [0,768,256,256], tail [256,768,384,256], keel + canards [640,768,384,256].
- Highlight via `uHighlightRect` uniform, never by repainting the atlas.

## Budgets and quality tiers
high / mid / low / potato as in master plan 3.8. Initial tier from `WEBGL_debug_renderer_info`, corrected after a 2 s warm-up; downgrade when the 60-frame average > 20 ms for 2 s.

## Testing
- `tests/geometry.test.ts`: ring counts and precision, shell thickness, 64 combinations through `validate.ts`, flutter = 0 at the root, panel count = function count.
- Playwright screenshots: 4 archetypes × 2 themes × (assembled, exploded) = 16 goldens, ≤ 1.5% pixel diff.
