// Small vector and noise helpers for the geometry builders. Pure TypeScript.
import { mulberry32 } from '../../analysis/hash';
import type { Vec3 } from './types';

export { mulberry32 };

export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
export const deg = (d: number): number => (d * Math.PI) / 180;

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a: Vec3): Vec3 => {
  const l = length(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
};
export const madd = (a: Vec3, b: Vec3, s: number): Vec3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];

/** Rotates v around a unit axis by angle (Rodrigues). */
export function rotateAxis(v: Vec3, axis: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = dot(axis, v) * (1 - c);
  const x = cross(axis, v);
  return [v[0] * c + x[0] * s + axis[0] * k, v[1] * c + x[1] * s + axis[1] * k, v[2] * c + x[2] * s + axis[2] * k];
}

/** Seeded 3D gradient noise in roughly [-1, 1]. */
export function makeNoise3(seed: number): (x: number, y: number, z: number) => number {
  const rng = mulberry32(seed >>> 0);
  const perm = new Uint8Array(512);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [p[i], p[j]] = [p[j]!, p[i]!];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255]!;
  const G: Vec3[] = [
    [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0], [1, 0, 1], [-1, 0, 1],
    [1, 0, -1], [-1, 0, -1], [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1],
  ];
  const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  const grad = (h: number, x: number, y: number, z: number): number => {
    const g = G[h % 12]!;
    return g[0] * x + g[1] * y + g[2] * z;
  };
  return (x, y, z) => {
    const X = Math.floor(x);
    const Y = Math.floor(y);
    const Z = Math.floor(z);
    const xf = x - X;
    const yf = y - Y;
    const zf = z - Z;
    const xi = X & 255;
    const yi = Y & 255;
    const zi = Z & 255;
    const u = fade(xf);
    const v = fade(yf);
    const w = fade(zf);
    const a = perm[xi]! + yi;
    const aa = perm[a]! + zi;
    const ab = perm[a + 1]! + zi;
    const b = perm[xi + 1]! + yi;
    const ba = perm[b]! + zi;
    const bb = perm[b + 1]! + zi;
    const x1 = lerp(grad(perm[aa]!, xf, yf, zf), grad(perm[ba]!, xf - 1, yf, zf), u);
    const x2 = lerp(grad(perm[ab]!, xf, yf - 1, zf), grad(perm[bb]!, xf - 1, yf - 1, zf), u);
    const x3 = lerp(grad(perm[aa + 1]!, xf, yf, zf - 1), grad(perm[ba + 1]!, xf - 1, yf, zf - 1), u);
    const x4 = lerp(grad(perm[ab + 1]!, xf, yf - 1, zf - 1), grad(perm[bb + 1]!, xf - 1, yf - 1, zf - 1), u);
    return lerp(lerp(x1, x2, v), lerp(x3, x4, v), w);
  };
}

/** Fractal sum of noise octaves. */
export function fbm3(noise: (x: number, y: number, z: number) => number, x: number, y: number, z: number, octaves = 3): number {
  let a = 0.5;
  let f = 1;
  let s = 0;
  for (let i = 0; i < octaves; i++) {
    s += a * noise(x * f, y * f, z * f);
    f *= 2.03;
    a *= 0.5;
  }
  return s;
}
