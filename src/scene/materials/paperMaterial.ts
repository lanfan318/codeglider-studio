// Paper and hardware materials. Paper = MeshPhysicalMaterial + seeded 256² fiber normal / roughness maps +
// the 1024² ink atlas, with darkened edge strips, faint see-through ink underneath and a hover rim light
// injected through onBeforeCompile. Visual rules: .kiro/steering/visual-craft.md.
import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  DataTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NoColorSpace,
  RepeatWrapping,
  RGBAFormat,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  type Material,
  type Texture,
} from 'three';
import { mulberry32 } from '../../analysis/hash';
import type { PaperVariant, TintName } from '../../spec/types';
import type { PartMaterial } from '../geometry/types';

// ------------------------------------------------------------------ fiber maps

export interface FiberMaps {
  normal: Uint8Array;
  rough: Uint8Array;
  size: number;
}

/** Seeded paper-fiber height field -> tangent-space normal map (RGB) + roughness (G). Pure, CPU only. */
export function generateFiberMaps(seed: number, size = 256): FiberMaps {
  const rng = mulberry32(seed >>> 0);
  const h = new Float32Array(size * size);
  const wrap = (v: number): number => ((v % size) + size) % size;
  // Low-frequency mottling (value noise on an 8x8 lattice, tileable).
  const lat = 8;
  const grid = Array.from({ length: lat * lat }, () => rng());
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const gx = (x / size) * lat;
      const gy = (y / size) * lat;
      const x0 = Math.floor(gx);
      const y0 = Math.floor(gy);
      const fx = gx - x0;
      const fy = gy - y0;
      const s = (i: number, j: number): number => grid[((j % lat) * lat + (i % lat)) % (lat * lat)]!;
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const top = s(x0, y0) * (1 - sx) + s(x0 + 1, y0) * sx;
      const bot = s(x0, y0 + 1) * (1 - sx) + s(x0 + 1, y0 + 1) * sx;
      h[y * size + x] = 0.25 * (top * (1 - sy) + bot * sy);
    }
  // Short fibers along the grain (0 deg +- 25 deg).
  const fibers = Math.round(900 * (size / 256) * (size / 256));
  for (let f = 0; f < fibers; f++) {
    const x0 = rng() * size;
    const y0 = rng() * size;
    const len = 4 + rng() * 14;
    const ang = ((rng() * 2 - 1) * 25 * Math.PI) / 180;
    const amp = 0.35 + 0.65 * rng();
    const steps = Math.ceil(len * 2);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = wrap(Math.round(x0 + Math.cos(ang) * len * t));
      const py = wrap(Math.round(y0 + Math.sin(ang) * len * t));
      const k = py * size + px;
      h[k] = Math.min(1.6, h[k]! + amp * 0.5 * Math.sin(Math.PI * t));
    }
  }
  // 3x3 blur.
  const b = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += h[wrap(y + dy) * size + wrap(x + dx)]!;
      b[y * size + x] = s / 9;
    }
  // Sobel -> normals; height -> roughness.
  const normal = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const at = (x: number, y: number): number => b[wrap(y) * size + wrap(x)]!;
  const strength = 2.2;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
      const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
      let nx = -gx * strength;
      let ny = -gy * strength;
      let nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l;
      ny /= l;
      nz /= l;
      const k = (y * size + x) * 4;
      normal[k] = Math.round((nx * 0.5 + 0.5) * 255);
      normal[k + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normal[k + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normal[k + 3] = 255;
      const r = Math.min(1, 0.87 + 0.13 * Math.min(1, b[y * size + x]! / 0.8));
      rough[k] = rough[k + 1] = rough[k + 2] = Math.round(r * 255);
      rough[k + 3] = 255;
    }
  return { normal, rough, size };
}

export interface FiberTextures {
  normal: DataTexture;
  rough: DataTexture;
}

const fiberCache = new Map<string, FiberTextures>();

export function fiberTextures(seed: number, size = 256): FiberTextures {
  const key = `${seed}:${size}`;
  const hit = fiberCache.get(key);
  if (hit) return hit;
  const maps = generateFiberMaps(seed, size);
  const mk = (data: Uint8Array): DataTexture => {
    const t = new DataTexture(data, size, size, RGBAFormat);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(6, 6);
    t.colorSpace = NoColorSpace;
    t.generateMipmaps = true;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  const out = { normal: mk(maps.normal), rough: mk(maps.rough) };
  fiberCache.set(key, out);
  return out;
}

// ------------------------------------------------------------------ paper stocks

export interface PaperStock {
  base: string;
  roughness: number;
  sheen: number;
  sheenColor: string;
  sheenRoughness: number;
  clearcoat: number;
  emissive: string;
  emissiveIntensity: number;
  normalScale: number;
}

/** PBR parameters of the four paper stocks (emissive stays <= 0.25 per visual-craft rule 8). */
export const PAPER_STOCKS: Record<PaperVariant, PaperStock> = {
  ivory_gold: { base: '#f6efe0', roughness: 0.92, sheen: 0.35, sheenColor: '#fff2d6', sheenRoughness: 0.6, clearcoat: 0, emissive: '#000000', emissiveIntensity: 0, normalScale: 0.32 },
  cobalt_blueprint: { base: '#0c3470', roughness: 0.88, sheen: 0.25, sheenColor: '#9fd0ff', sheenRoughness: 0.5, clearcoat: 0, emissive: '#6fb7ff', emissiveIntensity: 0.22, normalScale: 0.28 },
  obsidian_copper: { base: '#1a1d28', roughness: 0.84, sheen: 0.85, sheenColor: '#d97a2b', sheenRoughness: 0.42, clearcoat: 0.28, emissive: '#d97a2b', emissiveIntensity: 0.12, normalScale: 0.4 },
  graph_scrap: { base: '#efe2bc', roughness: 0.94, sheen: 0.1, sheenColor: '#fff4d0', sheenRoughness: 0.8, clearcoat: 0, emissive: '#000000', emissiveIntensity: 0, normalScale: 0.45 },
};

/** Tint palette for `@glider tint=` (visual-craft rule 4: no arbitrary hex). */
export const TINT_COLORS: Record<TintName, string> = {
  gold: '#e8c36a',
  rose: '#e8a3a8',
  jade: '#7fcfb0',
  ink: '#3b4a6b',
  ash: '#a9a9a4',
  sky: '#8fc3ee',
};

export function stockBase(variant: PaperVariant, tint: TintName | null): string {
  const base = new Color(PAPER_STOCKS[variant].base);
  if (tint) base.lerp(new Color(TINT_COLORS[tint]), 0.22);
  return `#${base.getHexString()}`;
}

export interface PaperUniforms {
  uPaperBase: { value: Color };
  uRim: { value: number };
  uRimColor: { value: Color };
}

export type PaperMaterial = MeshPhysicalMaterial & { userData: { uniforms: PaperUniforms } };

export function createPaperMaterial(variant: PaperVariant, tint: TintName | null, atlas: Texture, fiber: FiberTextures, flatShading: boolean, rimColor: string): PaperMaterial {
  const s = PAPER_STOCKS[variant];
  const m = new MeshPhysicalMaterial({
    color: new Color('#f7f5f2'),
    map: atlas,
    roughness: s.roughness,
    roughnessMap: fiber.rough,
    normalMap: fiber.normal,
    normalScale: new Vector2(s.normalScale, s.normalScale),
    metalness: 0,
    sheen: s.sheen,
    sheenColor: new Color(s.sheenColor),
    sheenRoughness: s.sheenRoughness,
    clearcoat: s.clearcoat,
    clearcoatRoughness: 0.55,
    emissive: new Color(s.emissive),
    emissiveIntensity: s.emissiveIntensity,
    emissiveMap: s.emissiveIntensity > 0 ? atlas : null,
    flatShading,
    side: DoubleSide,
  }) as PaperMaterial;
  const uniforms: PaperUniforms = {
    uPaperBase: { value: new Color(stockBase(variant, tint)) },
    uRim: { value: 0 },
    uRimColor: { value: new Color(rimColor) },
  };
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 paperAttr;\nvarying vec2 vPaperAttr;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaperAttr = paperAttr;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPaperAttr;\nuniform vec3 uPaperBase;\nuniform float uRim;\nuniform vec3 uRimColor;')
      .replace(
        '#include <map_fragment>',
        '#include <map_fragment>\n  diffuseColor.rgb = mix(uPaperBase, diffuseColor.rgb, vPaperAttr.x) * vPaperAttr.y;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        [
          '#include <emissivemap_fragment>',
          '  totalEmissiveRadiance *= vPaperAttr.x;',
          '  float rimF = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.2);',
          '  totalEmissiveRadiance += uRimColor * uRim * (0.06 + 0.19 * rimF);',
        ].join('\n'),
      );
  };
  m.customProgramCacheKey = () => `cg-paper-${flatShading ? 'f' : 's'}-${s.emissiveIntensity > 0 ? 'e' : 'n'}`;
  return m;
}

// ------------------------------------------------------------------ hardware / trim materials

let stickyTexture: CanvasTexture | null = null;
function stickyTex(): CanvasTexture | null {
  if (stickyTexture) return stickyTexture;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#f4d35e';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = 'rgba(160,120,20,0.18)';
  g.fillRect(0, 0, 128, 16);
  g.fillStyle = '#3b3220';
  g.font = 'bold 34px "Segoe Print", "Ink Free", "Comic Sans MS", cursive';
  g.textAlign = 'center';
  g.fillText('TODO', 64, 74);
  g.strokeStyle = 'rgba(59,50,32,0.7)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(26, 90);
  g.quadraticCurveTo(64, 98, 104, 88);
  g.stroke();
  stickyTexture = new CanvasTexture(c);
  stickyTexture.colorSpace = SRGBColorSpace;
  return stickyTexture;
}

export function createShieldMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: new Color('#5fe0ff') }, uOpacity: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uColor; uniform float uOpacity;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      float hexDist(vec2 p) {
        p = abs(p);
        return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x);
      }
      void main() {
        vec2 p = (vUv - 0.5) * 14.0;
        vec2 r = vec2(1.0, 1.7320508);
        vec2 h = r * 0.5;
        vec2 a = mod(p, r) - h;
        vec2 b = mod(p - h, r) - h;
        vec2 g = dot(a, a) < dot(b, b) ? a : b;
        float edge = smoothstep(0.41, 0.5, hexDist(g));
        float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.9);
        float distR = length(vUv - 0.5);
        float wave = pow(0.5 + 0.5 * sin(uTime * 5.2 - distR * 22.0), 3.0);
        float alpha = (edge * (0.38 + 0.48 * wave) + fres * 0.62 + wave * 0.16) * uOpacity;
        vec3 col = mix(uColor, vec3(1.0), wave * 0.25);
        gl_FragColor = vec4(col * (0.72 + edge * 1.15), clamp(alpha, 0.0, 0.9));
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  });
}

/** Materials for non-paper parts, cached per kind. */
export function partMaterial(kind: Exclude<PartMaterial, 'paper'>, paperBase: string, fiber: FiberTextures): Material {
  switch (kind) {
    case 'goldFoil':
      return new MeshPhysicalMaterial({ color: '#d4a64a', metalness: 1, roughness: 0.3, anisotropy: 0.7, clearcoat: 0.35, clearcoatRoughness: 0.2, side: DoubleSide });
    case 'goldTrim':
      return new MeshPhysicalMaterial({ color: '#d8ad55', metalness: 1, roughness: 0.34, anisotropy: 0.5, side: DoubleSide });
    case 'crest':
      return new MeshPhysicalMaterial({ color: '#d9ad4f', metalness: 1, roughness: 0.26, clearcoat: 0.4, flatShading: true });
    case 'redLacquer':
      return new MeshPhysicalMaterial({ color: '#e11d48', metalness: 0.55, roughness: 0.26, clearcoat: 1, clearcoatRoughness: 0.08 });
    case 'shield':
      return createShieldMaterial();
    case 'pod':
      return new MeshStandardMaterial({ color: new Color(paperBase).multiplyScalar(0.92), roughness: 0.9, normalMap: fiber.normal, normalScale: new Vector2(0.3, 0.3), flatShading: true, side: DoubleSide });
    case 'sticky':
      return new MeshStandardMaterial({ color: '#f7f2e6', map: stickyTex(), roughness: 0.85, normalMap: fiber.normal, normalScale: new Vector2(0.2, 0.2), side: DoubleSide });
    case 'lead':
      return new MeshStandardMaterial({ color: '#50565f', metalness: 0.85, roughness: 0.42, flatShading: true });
    case 'tape':
      return new MeshPhysicalMaterial({ color: '#e6d9bd', roughness: 0.5, transparent: true, opacity: 0.74, side: DoubleSide, depthWrite: false });
  }
}

export function brassMaterial(): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({ color: '#b98a3c', metalness: 1, roughness: 0.32, clearcoat: 0.25, clearcoatRoughness: 0.3 });
}
