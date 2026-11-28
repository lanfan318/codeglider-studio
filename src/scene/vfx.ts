// Trail preview VFX per aeroFx.trailStyle, plus the shared electric-arc pool (<= 6 arcs, <= 0.25 s each).
// Everything is a pure function of time t, so ?freeze=1 renders the same frame every time.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Quaternion,
  ShaderMaterial,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector3,
  NormalBlending,
} from 'three';
import { mulberry32 } from '../analysis/hash';
import type { ArtifactSkinId } from '../progression/skins';
import type { TrailStyle } from '../spec/types';
import type { ThemeId } from './themes';

export const BLOOM_LAYER = 1;
export const MAX_ARCS = 6;
export const ARC_LIFE = 0.24;

const hash = (n: number): number => {
  const r = mulberry32((n * 2654435761) >>> 0);
  return r();
};

function glow(o: Object3D): void {
  o.layers.enable(BLOOM_LAYER);
}

// ------------------------------------------------------------------ arc pool

interface Arc {
  from: Vector3;
  to: Vector3;
  born: number;
  seed: number;
  color: Color;
  width: number;
  alive: boolean;
}

const ARC_PTS = 14;

/** Camera-facing jagged lightning strips. Capacity is the visual-craft limit (6). */
export class ArcPool {
  readonly mesh: Mesh;
  private readonly arcs: Arc[] = [];
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly geo: BufferGeometry;

  constructor() {
    const verts = MAX_ARCS * ARC_PTS * 2;
    this.pos = new Float32Array(verts * 3);
    this.col = new Float32Array(verts * 3);
    const idx: number[] = [];
    for (let a = 0; a < MAX_ARCS; a++)
      for (let i = 0; i + 1 < ARC_PTS; i++) {
        const v = (a * ARC_PTS + i) * 2;
        idx.push(v, v + 1, v + 3, v, v + 3, v + 2);
      }
    this.geo = new BufferGeometry();
    this.geo.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    this.geo.setAttribute('color', new BufferAttribute(this.col, 3).setUsage(DynamicDrawUsage));
    this.geo.setIndex(idx);
    this.mesh = new Mesh(this.geo, new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
    glow(this.mesh);
    for (let i = 0; i < MAX_ARCS; i++) this.arcs.push({ from: new Vector3(), to: new Vector3(), born: -9, seed: 0, color: new Color(), width: 0.004, alive: false });
  }

  get active(): number {
    return this.arcs.filter((a) => a.alive).length;
  }

  /** Clears all active and expired lightning arcs immediately (prevents alpha artifacts when switching stages). */
  clear(): void {
    for (const a of this.arcs) a.alive = false;
    this.pos.fill(0);
    this.col.fill(0);
    this.geo.attributes.position!.needsUpdate = true;
    this.geo.attributes.color!.needsUpdate = true;
    this.mesh.visible = false;
  }

  /** Returns false when all 6 slots are busy. */
  spawn(from: Vector3, to: Vector3, color: string, t: number, seed: number, width = 0.004): boolean {
    const slot = this.arcs.find((a) => !a.alive);
    if (!slot) return false;
    slot.from.copy(from);
    slot.to.copy(to);
    slot.born = t;
    slot.seed = seed;
    slot.color.set(color).multiplyScalar(2.2);
    slot.width = width;
    slot.alive = true;
    this.mesh.visible = true;
    return true;
  }

  update(t: number, camera: PerspectiveCamera): void {
    const dir = new Vector3();
    const side = new Vector3();
    const toCam = new Vector3();
    const p = new Vector3();
    let anyAlive = false;
    this.arcs.forEach((a, ai) => {
      const age = t - a.born;
      if (a.alive && (age > ARC_LIFE || age < 0)) a.alive = false;
      const base = ai * ARC_PTS * 2;
      if (!a.alive) {
        this.pos.fill(0, base * 3, (base + ARC_PTS * 2) * 3);
        this.col.fill(0, base * 3, (base + ARC_PTS * 2) * 3);
        return;
      }
      anyAlive = true;
      const flicker = (1 - age / ARC_LIFE) * (0.65 + 0.35 * hash(a.seed + Math.floor(t * 40)));
      dir.subVectors(a.to, a.from);
      const len = dir.length();
      const rng = mulberry32((a.seed + Math.floor(t * 30) * 977) >>> 0);
      for (let i = 0; i < ARC_PTS; i++) {
        const f = i / (ARC_PTS - 1);
        p.copy(a.from).addScaledVector(dir, f);
        const j = Math.sin(Math.PI * f) * len * 0.12;
        p.x += (rng() - 0.5) * j;
        p.y += (rng() - 0.5) * j;
        p.z += (rng() - 0.5) * j;
        toCam.subVectors(camera.position, p).normalize();
        side.crossVectors(dir, toCam).normalize().multiplyScalar(a.width * (0.6 + 0.4 * Math.sin(Math.PI * f)));
        const v = (base + i * 2) * 3;
        this.pos[v] = p.x + side.x;
        this.pos[v + 1] = p.y + side.y;
        this.pos[v + 2] = p.z + side.z;
        this.pos[v + 3] = p.x - side.x;
        this.pos[v + 4] = p.y - side.y;
        this.pos[v + 5] = p.z - side.z;
        for (let k = 0; k < 2; k++) {
          this.col[v + k * 3] = a.color.r * flicker;
          this.col[v + k * 3 + 1] = a.color.g * flicker;
          this.col[v + k * 3 + 2] = a.color.b * flicker;
        }
      }
    });
    this.mesh.visible = anyAlive;
    this.geo.attributes.position!.needsUpdate = true;
    this.geo.attributes.color!.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ ribbons

const RIBBON_SEG = 72;

class Ribbon {
  readonly mesh: Mesh;
  private readonly pos: Float32Array;
  readonly material: ShaderMaterial;

  constructor(
    readonly anchor: Vector3,
    readonly opts: { length: number; width: number; amp: number; phase: number; twist: number; colorA: string; colorB: string; lightBg?: boolean },
  ) {
    const n = (RIBBON_SEG + 1) * 2;
    this.pos = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2);
    const idx: number[] = [];
    for (let i = 0; i <= RIBBON_SEG; i++) {
      uv.set([i / RIBBON_SEG, 0, i / RIBBON_SEG, 1], i * 4);
      if (i < RIBBON_SEG) {
        const v = i * 2;
        idx.push(v, v + 1, v + 3, v, v + 3, v + 2);
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    geo.setAttribute('uv', new BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const isLight = Boolean(opts.lightBg);
    this.material = new ShaderMaterial({
      uniforms: {
        uA: { value: new Color(opts.colorA) },
        uB: { value: new Color(opts.colorB) },
        uStaff: { value: 0 },
        uLightBg: { value: isLight ? 1 : 0 },
        uTime: { value: 0 },
        uOpacity: { value: 1 },
      },
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uA; uniform vec3 uB; uniform float uStaff; uniform float uLightBg; uniform float uTime; uniform float uOpacity;
        varying vec2 vUv;
        void main(){
          float u = vUv.x; float v = vUv.y;
          float along = pow(max(0.0, 1.0 - u), 1.25) * smoothstep(0.0, 0.035, u);
          float edge = smoothstep(0.0, 0.3, v) * smoothstep(1.0, 0.7, v);
          float core = exp(-pow((v - 0.5) * 4.8, 2.0));
          float silk = 0.72 + 0.28 * sin(u * 38.0 - uTime * 8.5 + v * 3.0);
          float lines = smoothstep(0.42, 0.5, abs(fract(v * 5.0) - 0.5));
          float body = mix(edge * silk + core * 0.35, 0.16 * edge + 0.95 * lines, uStaff);
          vec3 col = mix(uA, uB, u);
          col = mix(col, vec3(1.0), core * mix(0.16, 0.18, uLightBg));
          float alpha = along * body * uOpacity * mix(0.56, 0.8, uLightBg);
          gl_FragColor = vec4(col * mix(0.92, 1.02, uLightBg), clamp(alpha, 0.0, 0.88));
        }`,
      transparent: true,
      depthWrite: false,
      blending: isLight ? NormalBlending : AdditiveBlending,
      side: DoubleSide,
      toneMapped: false,
    });
    this.mesh = new Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
  }

  update(t: number): void {
    const { length, width, amp, phase, twist } = this.opts;
    const a = this.anchor;
    for (let i = 0; i <= RIBBON_SEG; i++) {
      const u = i / RIBBON_SEG;
      const z = a.z - u * length;
      const wave = Math.sin(t * 1.6 - u * 5.5 + phase);
      const x = a.x + amp * u * Math.sin(t * 0.9 - u * 3.2 + phase * 1.7) * 0.8;
      const y = a.y + amp * u * wave;
      const w = width * (0.25 + 0.75 * Math.pow(1 - u, 0.5)) * (0.3 + 0.7 * Math.min(1, u * 8));
      const ang = twist * u + 0.4 * Math.sin(t * 0.7 + u * 4 + phase);
      const wx = Math.cos(ang) * w;
      const wy = Math.sin(ang) * w;
      this.pos.set([x - wx, y - wy, z, x + wx, y + wy, z], i * 6);
    }
    (this.mesh.geometry.attributes.position as BufferAttribute).needsUpdate = true;
    this.material.uniforms.uTime!.value = t;
  }
}

// ------------------------------------------------------------------ sprites / points helpers

function glyphTexture(glyphs: string[], color: string): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64 * glyphs.length;
  c.height = 64;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '52px "Segoe UI Symbol", "Noto Music", "Apple Symbols", serif';
  glyphs.forEach((ch, i) => g.fillText(ch, 32 + i * 64, 34));
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function blobTexture(inner: string, outer: string): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (!g) return null;
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function textSprite(text: string, color: string): Sprite | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = color;
  g.font = 'italic 46px "Cambria Math", "Times New Roman", serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 50);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  const s = new Sprite(new SpriteMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0.75 }));
  s.scale.set(0.62, 0.116, 1);
  return s;
}

/** Points with per-point size / alpha / glyph, sized in world units. */
function makePoints(count: number, texture: CanvasTexture | null, glyphs: number, additive: boolean): { points: Points; pos: Float32Array; size: Float32Array; alpha: Float32Array; glyph: Float32Array; mat: ShaderMaterial } {
  const pos = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const alpha = new Float32Array(count);
  const glyph = new Float32Array(count);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3).setUsage(DynamicDrawUsage));
  geo.setAttribute('aSize', new BufferAttribute(size, 1).setUsage(DynamicDrawUsage));
  geo.setAttribute('aAlpha', new BufferAttribute(alpha, 1).setUsage(DynamicDrawUsage));
  geo.setAttribute('aGlyph', new BufferAttribute(glyph, 1));
  const mat = new ShaderMaterial({
    uniforms: { uMap: { value: texture }, uGlyphs: { value: glyphs }, uScale: { value: 600 }, uTint: { value: new Color('#ffffff').multiplyScalar(0.94) } },
    vertexShader: /* glsl */ `
      attribute float aSize; attribute float aAlpha; attribute float aGlyph;
      uniform float uScale; varying float vAlpha; varying float vGlyph;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uScale / max(0.1, -mv.z);
        vAlpha = aAlpha; vGlyph = aGlyph;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform float uGlyphs; uniform vec3 uTint;
      varying float vAlpha; varying float vGlyph;
      void main(){
        vec2 uv = vec2((vGlyph + gl_PointCoord.x) / uGlyphs, 1.0 - gl_PointCoord.y);
        vec4 c = texture2D(uMap, uv);
        gl_FragColor = vec4(c.rgb * uTint, c.a * vAlpha);
      }`,
    transparent: true,
    depthWrite: false,
    blending: additive ? AdditiveBlending : NormalBlending,
  });
  const points = new Points(geo, mat);
  points.frustumCulled = false;
  return { points, pos, size, alpha, glyph, mat };
}

// ------------------------------------------------------------------ trail fx

export interface FxAnchors {
  wingL: Vector3;
  wingR: Vector3;
  tail: Vector3;
  nose: Vector3;
}

/** Builds and animates one trail style. Lives in the glider's local frame. */
export class TrailFx {
  readonly group = new Group();
  private ribbons: Ribbon[] = [];
  private updaters: ((t: number) => void)[] = [];
  private style: TrailStyle | null = null;
  private skinMode: ArtifactSkinId | null = null;
  private theme: ThemeId = 'atelier';
  private extraCount = 0;
  private disposables: { dispose(): void }[] = [];
  private lastArc = -1;

  constructor(private readonly arcs: ArcPool) {
    this.group.name = 'trail-fx';
  }

  set(style: TrailStyle, theme: ThemeId, next: FxAnchors, skinMode: ArtifactSkinId | null = null, extraTips: Vector3[] = []): void {
    if (
      style === this.style &&
      skinMode === this.skinMode &&
      theme === this.theme &&
      extraTips.length === this.extraCount &&
      this.group.children.length
    ) {
      this.retarget(next);
      return;
    }
    this.clear();
    // Owned copies: retarget() updates them in place so every updater follows new geometry.
    const anchors: FxAnchors = { wingL: next.wingL.clone(), wingR: next.wingR.clone(), tail: next.tail.clone(), nose: next.nose.clone() };
    this.anchors = anchors;
    this.style = style;
    this.skinMode = skinMode;
    this.theme = theme;
    this.extraCount = extraTips.length;
    if (skinMode === 'white_model') return;

    const isLight = theme === 'monument';
    const ribbon = (anchor: Vector3, o: Partial<Ribbon['opts']> & { colorA: string; colorB: string }): void => {
      const r = new Ribbon(anchor, { length: 2.35, width: 0.036, amp: 0.09, phase: 0, twist: 2.6, lightBg: isLight, ...o });
      this.ribbons.push(r);
      this.group.add(r.mesh);
      this.disposables.push(r.mesh.geometry, r.material);
    };

    // Tier 4 Hidden Transcendent Overdrive: 6 Bit-Wing Prismatic Light Wakes + Outer Nebula Ribbons + Meteoric Star Stream!
    if (skinMode === 'celestial_overdrive' && style !== 'glitch_smoke') {
      const cGold = isLight ? '#d97706' : '#ffd86b';
      const cCyan = isLight ? '#0891b2' : '#5ff5ff';
      const cViolet = isLight ? '#7e22ce' : '#e879f9';

      // 6 slender prismatic feather-wake ribbons streaming directly off the 6 hovering bit-wings
      extraTips.forEach((tip, i) => {
        const colA = i % 3 === 1 ? cGold : cCyan;
        const colB = i % 2 === 0 ? cViolet : cGold;
        ribbon(tip.clone(), { colorA: colA, colorB: colB, length: 2.05, width: 0.022, amp: 0.055, phase: i * 0.9, twist: 4.8 });
      });
      // Outer main wingtip nebula streamers + central prismatic warp beam
      ribbon(anchors.wingL, { colorA: cGold, colorB: cCyan, length: 2.75, width: 0.044, amp: 0.1, phase: 0.4, twist: 3.6 });
      ribbon(anchors.wingR, { colorA: cGold, colorB: cCyan, length: 2.75, width: 0.044, amp: 0.1, phase: 2.2, twist: 3.6 });
      ribbon(anchors.tail, { colorA: cCyan, colorB: cViolet, length: 2.85, width: 0.056, amp: 0.07, phase: 3.9, twist: 4.4 });
      this.sparkStream(anchors, {
        count: 72,
        inner: isLight ? 'rgba(126,34,206,1)' : 'rgba(255,255,255,1)',
        outer: isLight ? 'rgba(8,145,178,0)' : 'rgba(95,245,255,0)',
        tint: isLight ? '#0891b2' : '#ffd86b',
        spread: 0.44,
        length: 2.4,
        speed: 0.58,
        sizeBase: 0.028,
        additive: !isLight,
      });
      this.notes(anchors, isLight ? '#b45309' : '#ffe074', !isLight);
      this.vortexArcs(anchors);
      return;
    }

    // Tier 3 Royal Zenith: Lush Imperial 24K Gold Silk Streamers + Golden Ember Cascade + Floating Golden Musical Notes!
    if (skinMode === 'royal_zenith' && style !== 'glitch_smoke') {
      const g1 = isLight ? '#b45309' : '#ffe47a';
      const g2 = isLight ? '#f59e0b' : '#f97316';
      ribbon(anchors.wingL, { colorA: g1, colorB: g2, length: 2.55, width: 0.046, amp: 0.095, phase: 0.3, twist: 2.8 });
      ribbon(anchors.wingR, { colorA: g1, colorB: g2, length: 2.55, width: 0.046, amp: 0.095, phase: 2.1, twist: 2.8 });
      ribbon(anchors.tail, { colorA: isLight ? '#d97706' : '#fff3b0', colorB: g2, length: 2.65, width: 0.054, amp: 0.075, phase: 4.0, twist: 3.4 });
      this.sparkStream(anchors, {
        count: 54,
        inner: isLight ? 'rgba(217,119,6,1)' : 'rgba(255,245,180,1)',
        outer: isLight ? 'rgba(245,158,11,0)' : 'rgba(245,158,11,0)',
        tint: isLight ? '#d97706' : '#ffd166',
        spread: 0.32,
        length: 2.0,
        speed: 0.48,
        sizeBase: 0.025,
        additive: !isLight,
      });
      this.notes(anchors, isLight ? '#b45309' : '#ffd970', !isLight);
      return;
    }

    // Skin 2 · Emerald Tempest: Spiraling Jade-Mint Cyclone Ribbons + Whirling Emerald Wind Vortex Sparks!
    if (skinMode === 'emerald_tempest' && style !== 'glitch_smoke') {
      const e1 = isLight ? '#059669' : '#34d399';
      const e2 = isLight ? '#0d9488' : '#2dd4bf';
      ribbon(anchors.wingL, { colorA: e1, colorB: e2, length: 2.3, width: 0.036, amp: 0.085, phase: 0.5, twist: 5.5 });
      ribbon(anchors.wingR, { colorA: e1, colorB: e2, length: 2.3, width: 0.036, amp: 0.085, phase: 2.3, twist: 5.5 });
      this.sparkStream(anchors, {
        count: 42,
        inner: isLight ? 'rgba(5,150,105,1)' : 'rgba(209,250,229,1)',
        outer: isLight ? 'rgba(13,148,136,0)' : 'rgba(45,212,191,0)',
        tint: isLight ? '#059669' : '#5eead4',
        spread: 0.24,
        length: 1.85,
        speed: 0.65,
        sizeBase: 0.022,
        additive: !isLight,
      });
      return;
    }

    // Skin 3 · Glacial Mach: Crisp Ice-Blue Supersonic Contrails + Mach Shock Chevrons + Frost Crystal Sparks!
    if (skinMode === 'glacial_mach' && style !== 'glitch_smoke') {
      const i1 = isLight ? '#0284c7' : '#e0f2fe';
      const i2 = isLight ? '#1d4ed8' : '#38bdf8';
      ribbon(anchors.wingL, { colorA: i1, colorB: i2, length: 2.45, width: 0.03, amp: 0.04, phase: 0.2, twist: 2.2 });
      ribbon(anchors.wingR, { colorA: i1, colorB: i2, length: 2.45, width: 0.03, amp: 0.04, phase: 1.8, twist: 2.2 });
      this.chevrons(anchors, isLight ? '#0284c7' : '#bae6fd', !isLight);
      this.sparkStream(anchors, {
        count: 50,
        inner: isLight ? 'rgba(2,132,199,1)' : 'rgba(240,249,255,1)',
        outer: isLight ? 'rgba(56,189,248,0)' : 'rgba(56,189,248,0)',
        tint: isLight ? '#0284c7' : '#bae6fd',
        spread: 0.26,
        length: 1.95,
        speed: 0.56,
        sizeBase: 0.024,
        additive: !isLight,
      });
      return;
    }

    // Skin 4 · Cyber Vanguard: Vivid Cobalt-Cyan & Neon-Violet Vortex Ribbons + Mach Shock Chevrons + Ion Spark Stream + Arcs!
    if (skinMode === 'cyber_vanguard' && style !== 'glitch_smoke') {
      const c1 = isLight ? '#0284c7' : '#38f0ff';
      const c2 = isLight ? '#6d28d9' : '#9b6bff';
      ribbon(anchors.wingL, { colorA: c1, colorB: c2, length: 2.35, width: 0.036, amp: 0.06, phase: 1.0, twist: 6.2 });
      ribbon(anchors.wingR, { colorA: c1, colorB: c2, length: 2.35, width: 0.036, amp: 0.06, phase: 2.6, twist: 6.2 });
      this.chevrons(anchors, isLight ? '#0284c7' : '#4fd8ff', !isLight);
      this.sparkStream(anchors, {
        count: 44,
        inner: isLight ? 'rgba(2,132,199,1)' : 'rgba(210,250,255,1)',
        outer: isLight ? 'rgba(109,40,217,0)' : 'rgba(56,240,255,0)',
        tint: isLight ? '#0284c7' : '#5ff5ff',
        spread: 0.16,
        length: 1.75,
        speed: 0.72,
        sizeBase: 0.021,
        additive: !isLight,
      });
      this.vortexArcs(anchors);
      return;
    }

    switch (style) {
      case 'gold_notes': {
        ribbon(anchors.wingL, { colorA: isLight ? '#0d9488' : '#5fd8ff', colorB: isLight ? '#d97706' : '#e6b84f', phase: 0.3 });
        ribbon(anchors.wingR, { colorA: isLight ? '#0d9488' : '#5fd8ff', colorB: isLight ? '#d97706' : '#e6b84f', phase: 2.1 });
        ribbon(anchors.tail, { colorA: isLight ? '#d97706' : '#f2c46d', colorB: isLight ? '#0d9488' : '#5fd8ff', width: 0.038, amp: 0.08, phase: 4.0, twist: 3.4 });
        this.notes(anchors, isLight ? '#b45309' : '#f2c46d', !isLight);
        break;
      }
      case 'tesla_vortex': {
        ribbon(anchors.wingL, { colorA: isLight ? '#6d28d9' : '#8f6bff', colorB: isLight ? '#0284c7' : '#4fd8ff', width: 0.032, amp: 0.05, phase: 1, twist: 6 });
        ribbon(anchors.wingR, { colorA: isLight ? '#6d28d9' : '#8f6bff', colorB: isLight ? '#0284c7' : '#4fd8ff', width: 0.032, amp: 0.05, phase: 2.5, twist: 6 });
        this.chevrons(anchors, isLight ? '#0284c7' : '#4fd8ff', !isLight);
        this.vortexArcs(anchors);
        break;
      }
      case 'math_halo':
        this.halo(anchors);
        if (isLight) ribbon(anchors.tail, { colorA: '#0d9488', colorB: '#d97706', width: 0.04, amp: 0.06 });
        break;
      case 'glitch_smoke':
        ribbon(anchors.wingL, { colorA: '#f97316', colorB: '#f59e0b', length: 1.35, width: 0.02, amp: 0.11, phase: 0.6, twist: 4.2 });
        ribbon(anchors.wingR, { colorA: '#f97316', colorB: '#f59e0b', length: 1.35, width: 0.02, amp: 0.11, phase: 2.4, twist: 4.2 });
        this.glitch(anchors);
        break;
    }
  }

  /** Re-anchors ribbons when only the geometry changed. */
  private retarget(a: FxAnchors): void {
    if (!this.anchors) return;
    this.anchors.wingL.copy(a.wingL);
    this.anchors.wingR.copy(a.wingR);
    this.anchors.tail.copy(a.tail);
    this.anchors.nose.copy(a.nose);
  }

  private anchors: FxAnchors | null = null;

  private notes(a: FxAnchors, color = '#f2c46d', additive = true): void {
    const tex = glyphTexture(['♪', '♫', '♩', '♬'], color);
    const N = 26;
    const p = makePoints(N, tex, 4, additive);
    for (let i = 0; i < N; i++) p.glyph[i] = i % 4;
    glow(p.points);
    this.group.add(p.points);
    this.disposables.push(p.points.geometry, p.mat);
    if (tex) this.disposables.push(tex);
    this.updaters.push((t) => {
      const anc = a;
      for (let i = 0; i < N; i++) {
        const src = i % 3 === 0 ? anc.wingL : i % 3 === 1 ? anc.wingR : anc.tail;
        const u = (t * 0.16 + hash(i)) % 1;
        const z = src.z - 0.2 - u * 1.9;
        const x = src.x + Math.sin(i * 1.7 + t * 0.6) * 0.18 * u + (hash(i + 50) - 0.5) * 0.25;
        const y = src.y + 0.05 + u * 0.35 + Math.sin(t * 1.3 + i) * 0.04;
        p.pos.set([x, y, z], i * 3);
        p.size[i] = 0.075 + 0.05 * hash(i + 9);
        p.alpha[i] = Math.min(1, u * 6) * (1 - u) * (additive ? 1.25 : 0.95);
      }
      p.points.geometry.attributes.position!.needsUpdate = true;
      p.points.geometry.attributes.aSize!.needsUpdate = true;
      p.points.geometry.attributes.aAlpha!.needsUpdate = true;
    });
  }

  /** High-velocity luminous engine spark / ember / starlight stream behind the thrusters. */
  private sparkStream(
    a: FxAnchors,
    opts: { count: number; inner: string; outer: string; tint: string; spread: number; length: number; speed: number; sizeBase: number; additive: boolean },
  ): void {
    const tex = blobTexture(opts.inner, opts.outer);
    const p = makePoints(opts.count, tex, 1, opts.additive);
    p.mat.uniforms.uTint!.value.set(opts.tint);
    glow(p.points);
    this.group.add(p.points);
    this.disposables.push(p.points.geometry, p.mat);
    if (tex) this.disposables.push(tex);
    this.updaters.push((t) => {
      for (let i = 0; i < opts.count; i++) {
        const u = (t * opts.speed + hash(i * 13 + 7)) % 1;
        const swirl = hash(i * 29 + 3) * Math.PI * 2 + u * 5.0;
        const rad = (0.018 + hash(i * 17 + 11) * opts.spread) * (0.25 + 0.9 * u);
        const x = Math.cos(swirl) * rad;
        const y = a.tail.y - 0.02 + Math.sin(swirl) * rad * 0.65 + (hash(i * 7) - 0.5) * 0.06;
        const z = a.tail.z - 0.08 - u * opts.length;
        p.pos.set([x, y, z], i * 3);
        const twinkle = 0.65 + 0.35 * Math.sin(t * 14 + i * 2.3);
        p.size[i] = opts.sizeBase * (0.55 + 0.9 * hash(i + 41)) * (1.0 - u * 0.55) * twinkle;
        p.alpha[i] = Math.min(1, u * 7) * (1 - u) * (opts.additive ? 1.15 : 0.92);
      }
      p.points.geometry.attributes.position!.needsUpdate = true;
      p.points.geometry.attributes.aSize!.needsUpdate = true;
      p.points.geometry.attributes.aAlpha!.needsUpdate = true;
    });
  }

  private chevrons(a: FxAnchors, colorHex = '#4fd8ff', additive = true): void {
    const shape = new BufferGeometry();
    // A flat "V" chevron pointing forward (+Z), lying in the XY plane facing back.
    const w = 0.082;
    const th = 0.015;
    const v = new Float32Array([
      -w, -w * 0.6, 0, -w + th, -w * 0.6, 0, 0, th * 0.5, 0, 0, -th, 0,
      w, -w * 0.6, 0, w - th, -w * 0.6, 0,
    ]);
    shape.setAttribute('position', new BufferAttribute(v, 3));
    shape.setIndex([0, 1, 2, 0, 2, 3, 4, 3, 2, 4, 2, 5]);
    const mat = new MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: additive ? 0.95 : 0.85,
      blending: additive ? AdditiveBlending : NormalBlending,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
    });
    const N = 9;
    const inst = new InstancedMesh(shape, mat, N);
    inst.instanceMatrix.setUsage(DynamicDrawUsage);
    inst.frustumCulled = false;
    glow(inst);
    this.group.add(inst);
    this.disposables.push(shape, mat);
    const m = new Matrix4();
    const q = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
    const c = new Color();
    const s = new Vector3();
    this.updaters.push((t) => {
      for (let i = 0; i < N; i++) {
        const u = (t * 0.62 + i / N) % 1;
        const z = a.tail.z - 0.14 - u * 1.65;
        const k = 1.25 - u * 0.65;
        m.compose(new Vector3(0, a.tail.y - 0.03 + Math.sin(u * 6 + t) * 0.01, z), q, s.set(k, k, k));
        inst.setMatrixAt(i, m);
        const fade = Math.min(1, u * 5) * (1 - u);
        inst.setColorAt(i, c.set(colorHex).multiplyScalar((additive ? 2.2 : 1.15) * fade));
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    });
  }

  private vortexArcs(a: FxAnchors): void {
    this.updaters.push((t) => {
      const slot = Math.floor(t * 9);
      if (slot === this.lastArc) return;
      this.lastArc = slot;
      if (hash(slot) < 0.45) return;
      const src = hash(slot + 3) < 0.5 ? a.wingL : a.wingR;
      const world = this.group.localToWorld(src.clone());
      const to = this.group.localToWorld(src.clone().add(new Vector3((hash(slot + 5) - 0.5) * 0.3, (hash(slot + 6) - 0.5) * 0.2, -0.35 - hash(slot + 7) * 0.4)));
      this.arcs.spawn(world, to, hash(slot + 8) < 0.5 ? '#9a6bff' : '#6fd0ff', t, slot, 0.0035);
    });
  }

  private halo(a: FxAnchors): void {
    // Refined armillary-sphere orbital filaments (soft antique gold, never blinding white).
    const gold = new MeshBasicMaterial({ color: new Color('#e6b84f').multiplyScalar(0.88), transparent: true, opacity: 0.48, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
    this.disposables.push(gold);
    const rings: Mesh[] = [];
    const defs: [number, number, number][] = [
      [0.62, 1.25, 0.22],
      [0.74, 1.02, -0.48],
      [0.5, 1.48, 0.88],
    ];
    for (const [r, tx, tz] of defs) {
      const g = new TorusGeometry(r, 0.002, 6, 160);
      const m = new Mesh(g, gold);
      m.rotation.set(tx, 0, tz);
      m.position.set(0, 0.02, -0.12);
      glow(m);
      this.group.add(m);
      rings.push(m);
      this.disposables.push(g);
    }
    const orb = new IcosahedronGeometry(0.009, 1);
    const orbMat = new MeshBasicMaterial({ color: new Color('#ffd98a').multiplyScalar(1.65), toneMapped: false });
    const orbs = new InstancedMesh(orb, orbMat, 6);
    orbs.instanceMatrix.setUsage(DynamicDrawUsage);
    glow(orbs);
    this.group.add(orbs);
    this.disposables.push(orb, orbMat);
    // Delicate starlight dust.
    const N = 200;
    const star = makePoints(N, blobTexture('rgba(255,236,190,1)', 'rgba(255,236,190,0)'), 1, true);
    const rng = mulberry32(77);
    const base: [number, number, number, number][] = [];
    for (let i = 0; i < N; i++) {
      const th = rng() * Math.PI * 2;
      const ph = Math.acos(2 * rng() - 1);
      const r = 0.85 + rng() * 1.5;
      base.push([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) * 0.55, r * Math.sin(ph) * Math.sin(th) - 0.3, rng() * 10]);
    }
    glow(star.points);
    this.group.add(star.points);
    this.disposables.push(star.points.geometry, star.mat);
    // Floating formulas framed cleanly in negative space.
    const formulas = ['𝓕(n) = 2𝓕(n−1) + 1', 'D = log 3 / log 2 ≈ 1.585', 'lim Aₙ = A∞'];
    const fpos: [number, number, number][] = [
      [-0.75, 0.42, -0.55],
      [0.68, -0.18, -0.25],
      [0.48, 0.46, -0.85],
    ];
    formulas.forEach((f, i) => {
      const s = textSprite(f, '#e8ca88');
      if (!s) return;
      s.material.opacity = 0.62;
      s.scale.set(0.52, 0.098, 1);
      s.position.set(...fpos[i]!);
      this.group.add(s);
      this.disposables.push(s.material, s.material.map!);
    });
    const m4 = new Matrix4();
    const q = new Quaternion();
    const one = new Vector3(1, 1, 1);
    const v = new Vector3();
    this.updaters.push((t) => {
      rings.forEach((r, i) => (r.rotation.y = t * (0.12 + 0.05 * i) * (i % 2 ? -1 : 1)));
      for (let i = 0; i < 6; i++) {
        const ring = rings[i % 3]!;
        const r = defs[i % 3]![0];
        const ang = t * (0.5 + 0.1 * i) + i * 2.1;
        v.set(Math.cos(ang) * r, Math.sin(ang) * r, 0).applyEuler(ring.rotation).add(ring.position);
        m4.compose(v, q, one);
        orbs.setMatrixAt(i, m4);
      }
      orbs.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < N; i++) {
        const b = base[i]!;
        star.pos.set([b[0], b[1], b[2]], i * 3);
        star.size[i] = 0.013 + 0.012 * (0.5 + 0.5 * Math.sin(t * (1.5 + (i % 5) * 0.4) + b[3]));
        star.alpha[i] = 0.28 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.1 + b[3] * 3));
      }
      star.points.geometry.attributes.position!.needsUpdate = true;
      star.points.geometry.attributes.aSize!.needsUpdate = true;
      star.points.geometry.attributes.aAlpha!.needsUpdate = true;
    });
    void a;
  }

  private glitch(a: FxAnchors): void {
    // Subtle warm coral/amber flutter wind-streaks (no dark charcoal smoke blobs).
    const plane = new PlaneGeometry(1, 1);
    const mat = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false });
    const N = 12;
    const streaks = new InstancedMesh(plane, mat, N);
    streaks.instanceMatrix.setUsage(DynamicDrawUsage);
    streaks.frustumCulled = false;
    glow(streaks);
    this.group.add(streaks);
    this.disposables.push(plane, mat);
    const m4 = new Matrix4();
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
    const sc = new Vector3();
    const c = new Color();
    this.updaters.push((t) => {
      const frame = Math.floor(t * 8);
      for (let i = 0; i < N; i++) {
        const on = hash(frame * 31 + i) > 0.5;
        const len = 0.06 + hash(i * 7 + frame) * 0.16;
        const z = a.tail.z - 0.12 - hash(i * 3) * 0.85 - len / 2;
        const x = (hash(i * 5) - 0.5) * 0.42 + (hash(frame + i) - 0.5) * 0.02;
        const y = a.tail.y - 0.02 + (hash(i * 11) - 0.5) * 0.18;
        m4.compose(new Vector3(x, y, z), q, sc.set(len, 0.002 + 0.002 * hash(i + 2), 1));
        streaks.setMatrixAt(i, m4);
        streaks.setColorAt(i, c.set(i % 3 === 0 ? '#ffc46b' : '#ff7b6b').multiplyScalar(on ? 0.95 : 0));
      }
      streaks.instanceMatrix.needsUpdate = true;
      if (streaks.instanceColor) streaks.instanceColor.needsUpdate = true;
    });
  }

  update(t: number): void {
    for (const r of this.ribbons) r.update(t);
    for (const u of this.updaters) u(t);
  }

  clear(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
    this.ribbons = [];
    this.updaters = [];
    this.group.clear();
    this.style = null;
    this.skinMode = null;
    this.extraCount = 0;
  }
}
