// Shared contracts for the parametric glider geometry. Pure TypeScript: no three, no DOM.
// Units: fuselage length L = 1. +Z forward (nose), +Y up, +X starboard (right wing).

export type Vec3 = [number, number, number];

/** Half thickness of every paper shell (total thickness 0.003 L). */
export const SHELL_T = 0.0015;
/** Free paper edges are drawn 25 % darker. */
export const EDGE_SHADE = 0.75;
/** How strongly the ink shows through on the underside of a sheet. */
export const UNDER_INK = 0.32;

export type SlotId = 'S1' | 'S2' | 'S3' | 'S4' | 'S5L' | 'S5R';

/**
 * Seam contract between the keel and a module.
 * `normals` are the shell offset directions on the seam; for smooth seams (`crease: false`) they are also
 * the shading normals both sides must use. `uvs` are ring-parametric (u along the ring, v = 0); each module
 * remaps them into its own ink-atlas region.
 */
export interface BoundaryRing {
  slot: SlotId;
  closed: boolean;
  points: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  crease: boolean;
}

/** Material families a mesh part asks for. The scene layer maps these to real three.js materials. */
export type PartMaterial =
  | 'paper'
  | 'goldFoil'
  | 'goldTrim'
  | 'redLacquer'
  | 'shield'
  | 'crest'
  | 'pod'
  | 'sticky'
  | 'lead'
  | 'tape';

/** One renderable mesh in plain typed arrays. `paper` = per-vertex (inkWeight, shade). */
export interface MeshData {
  name: string;
  material: PartMaterial;
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  paper: Float32Array;
  indices: Uint32Array;
  flatShading: boolean;
}

export type ModuleKey = 'keel' | 'nose' | 'wingL' | 'wingR' | 'tail' | 'canardL' | 'canardR';

/** Which ring samples a module consumes. Every listed sample must exist on both sides of the seam. */
export interface SeamUse {
  slot: SlotId;
  indices: number[];
}

export interface ModuleGeometry {
  key: ModuleKey;
  variant: string;
  parts: MeshData[];
  seams: SeamUse[];
  /** Explode-view direction (unit) and distance (L). */
  explodeDir: Vec3;
  explodeDist: number;
  /** Rough center, used for labels and hover nudges. */
  center: Vec3;
}

// ------------------------------------------------------------------ ink atlas layout (pixels, y down)

export const ATLAS_SIZE = 1024;
export type AtlasRegionId = 'wingL' | 'wingR' | 'nose' | 'tail' | 'keel';
export const ATLAS_REGIONS: Record<AtlasRegionId, readonly [number, number, number, number]> = {
  wingL: [0, 0, 512, 768],
  wingR: [512, 0, 512, 768],
  nose: [0, 768, 256, 256],
  tail: [256, 768, 384, 256],
  keel: [640, 768, 384, 256],
};

/** Atlas pixel -> texture uv (CanvasTexture uses flipY = true). */
export function pxToUv(px: number, py: number): [number, number] {
  return [px / ATLAS_SIZE, 1 - py / ATLAS_SIZE];
}

/** Planform outline of a printable surface, in atlas pixels. The ink atlas clips code to it. */
export interface AtlasOutline {
  region: AtlasRegionId;
  /** Flattened [x0, y0, x1, y1, ...] polygon in atlas pixels. */
  polygon: number[];
  /** Fold / panel crease lines in atlas pixels, [x0, y0, x1, y1] each. */
  creases: number[][];
  /** Pixels per L on this surface (uniform: no anisotropic stretch). */
  scale: number;
}

export type HardwareSlot = 'nose' | 'wingL' | 'wingR' | 'tail' | 'belly';

/** A surface frame a piece of hardware is mounted on. */
export interface SurfaceFrame {
  position: Vec3;
  normal: Vec3;
  /** Unit tangent pointing aft along the chord (or along the keel). */
  aft: Vec3;
}
