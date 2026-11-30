// Interactive assembler: spec.appearance -> live three.js glider. Critically damped springs for fly-in,
// morphs, explode view (E) and hover nudges; hardware detach physics; ink atlas; trail preview.
// Master plan 3.3 / 3.4. Rules: visual-craft.md 13-16.
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  ShaderMaterial,
  Vector2,
  Vector3,
  type Camera,
  type Material,
  type Object3D,
} from 'three';
import type { ArtifactSkinId } from '../progression/skins';
import type { HardwareKind, ModuleId, OrigamiChimeraSpec } from '../spec/types';
import { explainModule } from '../spec/index';
import {
  buildGlider,
  buildHardwareMesh,
  mountBasis,
  startDetach,
  stepDetach,
  type DetachState,
  type GliderGeometry,
  type HardwareAnchor,
  type MeshData,
  type ModuleGeometry,
  type ModuleKey,
  type Vec3,
} from './geometry/index';
import { InkAtlas } from './materials/inkAtlas';
import { createPaperMaterial, fiberTextures, partMaterial, stockBase, type FiberTextures, type PaperMaterial } from './materials/paperMaterial';
import { SkinKit } from './skinKit';
import { FLOOR_Y, type Stage } from './stage';
import { THEMES, type ThemeId } from './themes';
import { BLOOM_LAYER, TrailFx } from './vfx';

export type DnaModule = ModuleId;

const NODE_DNA: Record<ModuleKey, DnaModule> = {
  keel: 'paper',
  nose: 'nose',
  wingL: 'wings',
  wingR: 'wings',
  tail: 'tail',
  canardL: 'tail',
  canardR: 'tail',
};
const ORDER: ModuleKey[] = ['keel', 'wingL', 'wingR', 'nose', 'tail', 'canardL', 'canardR'];
const STAGGER = 0.12;
const OMEGA_ASSEMBLE = 14;
const OMEGA_EXPLODE = 10;
const HOVER_NUDGE = 0.03;
const HW_EXPLODE = 0.18;
const CLIP_SPACING = 0.024;
const MAX_CLIP_COPIES = 5;

// ------------------------------------------------------------------ springs

/** Exact critically damped step: x(t) = (x0 + (v0 + w x0) t) e^{-w t}. */
class Spring {
  v = 0;
  constructor(
    public x: number,
    public target: number,
    public omega: number,
  ) {}
  step(dt: number): void {
    const x0 = this.x - this.target;
    const e = Math.exp(-this.omega * dt);
    const nx = (x0 + (this.v + this.omega * x0) * dt) * e;
    this.v = (this.v - this.omega * (this.v + this.omega * x0) * dt) * e;
    this.x = this.target + nx;
  }
  snap(): void {
    this.x = this.target;
    this.v = 0;
  }
}

class Spring3 {
  readonly x = new Vector3();
  readonly target = new Vector3();
  private readonly s = [new Spring(0, 0, 14), new Spring(0, 0, 14), new Spring(0, 0, 14)];
  set omega(w: number) {
    for (const s of this.s) s.omega = w;
  }
  step(dt: number): void {
    const t = [this.target.x, this.target.y, this.target.z];
    const x = [this.x.x, this.x.y, this.x.z];
    this.s.forEach((s, i) => {
      s.x = x[i]!;
      s.target = t[i]!;
      s.step(dt);
    });
    this.x.set(this.s[0]!.x, this.s[1]!.x, this.s[2]!.x);
  }
  snap(): void {
    this.x.copy(this.target);
    for (const s of this.s) s.v = 0;
  }
}

// ------------------------------------------------------------------ nodes

interface HwNode {
  key: string;
  kind: HardwareKind;
  anchor: HardwareAnchor;
  mount: Group;
  pivot: Group;
  copies: Mesh[];
  lift: Spring;
  out: Spring;
  dying: boolean;
}

interface Node {
  key: ModuleKey;
  sig: string;
  geo: ModuleGeometry;
  group: Group;
  meshes: Mesh[];
  paper: PaperMaterial[];
  dir: Vector3;
  axis: Vector3;
  center: Vector3;
  dist: number;
  pos: Spring3;
  ang: Spring;
  scale: Spring;
  rim: Spring;
  delay: number;
  explodeAt: number;
  dying: boolean;
  hw: Map<string, HwNode>;
}

interface Debris {
  mesh: Mesh;
  state: DetachState;
  q0: Quaternion;
  mat: Material;
}

export interface ModuleLabel {
  module: DnaModule;
  x: number;
  y: number;
  title: string;
  variant: string;
  reason: string;
  visible: boolean;
}

export interface AssemblerStats {
  triangles: number;
  atlasMs: number;
  atlasFontPx: number;
  redMarks: number;
  hardware: number;
  buildMs: number;
}

const MODULE_TITLES: Record<DnaModule, string> = {
  nose: 'Nose',
  wings: 'Wings',
  tail: 'Tail',
  paper: 'Paper',
  hardware: 'Gear',
  aeroFx: 'FX',
};

function toGeometry(m: MeshData): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(m.positions, 3));
  g.setAttribute('normal', new BufferAttribute(m.normals, 3));
  g.setAttribute('uv', new BufferAttribute(m.uvs, 2));
  g.setAttribute('paperAttr', new BufferAttribute(m.paper, 2));
  g.setIndex(new BufferAttribute(m.indices, 1));
  g.computeBoundingSphere();
  return g;
}

const v3 = (a: Vec3): Vector3 => new Vector3(a[0], a[1], a[2]);

function moduleSig(key: ModuleKey, s: OrigamiChimeraSpec): string {
  const a = s.appearance;
  switch (key) {
    case 'keel':
      return `keel:${a.wings.variant}`;
    case 'nose':
      return JSON.stringify([a.nose.variant, a.nose.crumple, a.nose.seed]);
    case 'wingL':
    case 'wingR':
      return JSON.stringify([key, a.wings.variant, a.wings.panels.map((p) => [p.side, p.weight, p.droopDeg]), a.wings.asymmetry, a.wings.tears, a.wings.fractalDepth, a.wings.damage, a.wings.dihedralDeg, a.wings.seed]);
    case 'tail':
      return JSON.stringify([a.tail.variant, a.tail.seed]);
    case 'canardL':
    case 'canardR':
      return `${key}:${a.tail.variant === 'vortex_canard'}`;
  }
}

export interface AssemblerOptions {
  freeze: boolean;
  reducedMotion: boolean;
  anisotropy: number;
}

export class Assembler {
  /** Idle-motion root; everything glider-related hangs here. */
  readonly root = new Group();
  readonly fx: TrailFx;
  readonly skinKit: SkinKit;
  readonly atlas: InkAtlas;
  private readonly nodes = new Map<ModuleKey, Node>();
  private readonly dying: Node[] = [];
  private readonly debris: Debris[] = [];
  private readonly sheet: Mesh;
  private readonly sheetScale = new Spring(0, 0, OMEGA_EXPLODE);
  private stitches: InstancedMesh | null = null;
  private readonly stitchMat = new MeshBasicMaterial({ color: '#e0a84a', toneMapped: false });
  private readonly hwGeo = new Map<HardwareKind, BufferGeometry>();
  private readonly hwMat = new Map<HardwareKind, Material>();
  private spec: OrigamiChimeraSpec | null = null;
  private geo: GliderGeometry | null = null;
  private theme: ThemeId = 'atelier';
  private skinMode: ArtifactSkinId | null = null;
  private fiber: FiberTextures | null = null;
  private paperKey = '';
  private exploded = false;
  private hover: DnaModule | null = null;
  private selected: DnaModule | null = null;
  private first = true;
  private time = 0;
  /** True while the flight controller drives the glider (idle bob and workbench shadow off). */
  flying = false;
  private readonly ray = new Raycaster();
  stats: AssemblerStats = { triangles: 0, atlasMs: 0, atlasFontPx: 0, redMarks: 0, hardware: 0, buildMs: 0 };

  constructor(
    private readonly stage: Stage,
    private readonly opts: AssemblerOptions,
  ) {
    this.root.name = 'glider';
    stage.anchor.add(this.root);
    this.atlas = new InkAtlas(opts.anisotropy);
    this.fx = new TrailFx(stage.arcs);
    this.root.add(this.fx.group);
    this.skinKit = new SkinKit();
    this.root.add(this.skinKit.group);
    this.sheet = new Mesh(new PlaneGeometry(0.62, 0.62), new MeshStandardMaterial({ map: this.atlas.texture, roughness: 0.9, side: DoubleSide, transparent: true }));
    this.sheet.position.set(0, 0.56, -0.12);
    this.sheet.rotation.x = -0.42;
    this.sheet.visible = false;
    this.sheet.userData.dna = 'paper';
    this.root.add(this.sheet);
  }

  get exploding(): boolean {
    return this.exploded;
  }

  private upgradeElapsed = -1;
  private static readonly UPGRADE_DUR = 0.95;

  /** Celebratory 3D Upgrade Ceremony: 360° smoothstep barrel-roll + lift arc + radial golden spark burst! */
  playUpgrade(): void {
    if (this.opts.freeze || this.flying) return;
    this.upgradeElapsed = 0;
    const tNow = this.time;
    const primary = this.theme === 'monument' ? '#1fb58f' : '#ffd86b';
    const secondary = this.theme === 'monument' ? '#f6b94d' : '#7fe7ff';
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const from = new Vector3(Math.cos(a) * 0.07, 0.01, Math.sin(a) * 0.07 - 0.04);
      const to = new Vector3(Math.cos(a) * 0.42, 0.06 + (i % 2) * 0.05, Math.sin(a) * 0.42 - 0.04);
      this.stage.arcs.spawn(from, to, i % 2 === 0 ? primary : secondary, tNow, 9000 + i, 0.0055);
    }
  }

  // ------------------------------------------------------------------ update from spec

  update(spec: OrigamiChimeraSpec, code: string, title: string, silent = false, skinMode: ArtifactSkinId | null = this.skinMode): void {
    const t0 = performance.now();
    const prev = this.spec;
    this.spec = spec;
    this.skinMode = skinMode;
    const geo = buildGlider(spec.appearance);
    this.geo = geo;
    const paper = spec.appearance.paper;
    const paperKey = `${paper.variant}:${paper.tint}:${paper.fiberSeed}:${this.theme}:${skinMode ?? 'dna'}`;
    const paperChanged = paperKey !== this.paperKey;
    this.paperKey = paperKey;
    this.fiber = fiberTextures(paper.fiberSeed, 256);

    this.atlas.draw({ code, spec, outlines: geo.outlines, theme: this.theme, title, skinMode });

    const first = this.first;
    this.first = false;
    ORDER.forEach((key, i) => {
      const sig = moduleSig(key, spec);
      const old = this.nodes.get(key);
      const mod = geo.modules[key];
      if (old && old.sig === sig) {
        if (paperChanged) this.rematerial(old);
        return;
      }
      if (old && key === 'keel') {
        // Keel only changes its seam flags: swap geometry in place, no animation.
        this.replaceMeshes(old, mod);
        old.sig = sig;
        return;
      }
      if (old) this.kill(old, false);
      const node = this.makeNode(key, sig, mod, first ? i * STAGGER : 0.05);
      this.nodes.set(key, node);
      if (this.opts.freeze) this.snapNode(node);
    });

    this.rebuildStitches(geo);
    if (silent) this.stage.debris.clear();
    this.syncHardware(geo, silent ? null : prev, first || silent);
    const shieldMat = this.hwMat.get('hex_shield');
    if (shieldMat instanceof ShaderMaterial && shieldMat.uniforms.uColor) {
      shieldMat.uniforms.uColor.value.set(skinMode === 'celestial_overdrive' ? '#f0abfc' : '#5fe0ff');
    }
    const anchors = {
      wingL: v3(geo.wingTips.L),
      wingR: v3(geo.wingTips.R),
      tail: v3(geo.tailTip),
      nose: v3(geo.noseTip),
    };
    // Only suppress the 3D SkinKit for raw unskinned wrecks (Showroom Chaos Wreck / Free Lab broken code)
    // or Stage 1 broken starter plane — NEVER hide an earned Stage 2–6 Artifact Skin Kit!
    const isWreck =
      (!skinMode || skinMode === 'white_model') &&
      (spec.appearance.wings.variant === 'ragged_scrap' ||
        spec.appearance.nose.variant === 'crushed' ||
        spec.appearance.aeroFx.trailStyle === 'glitch_smoke');
    this.skinKit.sync(skinMode, this.theme, anchors, isWreck);
    this.fx.set(spec.appearance.aeroFx.trailStyle, this.theme, anchors, skinMode, this.skinKit.bitWingTips);
    this.stage.setShadowFromTriangles(this.soup(geo));
    this.applyHighlight();
    this.stats = {
      triangles: geo.triangles,
      atlasMs: this.atlas.lastMs,
      atlasFontPx: this.atlas.fontPx,
      redMarks: this.atlas.marks,
      hardware: geo.anchors.length,
      buildMs: performance.now() - t0,
    };
  }

  setTheme(theme: ThemeId, code: string, title: string): void {
    if (theme === this.theme) return;
    this.theme = theme;
    this.stitchMat.color.set(THEMES[theme].stitch).multiplyScalar(1.7);
    if (this.spec) {
      this.paperKey = '';
      this.update(this.spec, code, title);
    }
  }

  private soup(geo: GliderGeometry): Float32Array[] {
    const out: Float32Array[] = [];
    for (const mod of Object.values(geo.modules)) {
      for (const part of mod.parts) {
        const P = part.positions;
        const I = part.indices;
        const tri = new Float32Array(I.length * 3);
        for (let i = 0; i < I.length; i++) tri.set([P[I[i]! * 3]!, P[I[i]! * 3 + 1]!, P[I[i]! * 3 + 2]!], i * 3);
        out.push(tri);
      }
    }
    return out;
  }

  private paperMaterial(flat: boolean): PaperMaterial {
    const p = this.spec!.appearance.paper;
    const rimCol =
      this.skinMode === 'celestial_overdrive'
        ? '#5ff5ff'
        : this.skinMode === 'royal_zenith'
          ? '#ffd86b'
          : this.skinMode === 'cyber_vanguard'
            ? '#38f0ff'
            : this.skinMode === 'glacial_mach'
              ? '#7dd3fc'
              : this.skinMode === 'emerald_tempest'
                ? '#34d399'
                : THEMES[this.theme].accents[0];
    const mat = createPaperMaterial(p.variant, p.tint, this.atlas.texture, this.fiber!, flat, rimCol);
    if (this.skinMode === 'white_model') {
      mat.userData.uniforms.uPaperBase.value.set('#f7f8fa');
      mat.roughness = 0.96;
      mat.metalness = 0;
      mat.sheen = 0;
      mat.clearcoat = 0;
      mat.emissiveIntensity = 0;
    } else if (this.skinMode === 'emerald_tempest') {
      mat.userData.uniforms.uPaperBase.value.set('#6ee7b7');
      mat.roughness = 0.62;
      mat.metalness = 0.14;
      mat.sheen = 0.55;
      mat.sheenColor.set('#a7f3d0');
      mat.clearcoat = 0.36;
      mat.emissive.set('#10b981');
      mat.emissiveIntensity = 0.1;
    } else if (this.skinMode === 'glacial_mach') {
      mat.userData.uniforms.uPaperBase.value.set('#bae6fd');
      mat.roughness = 0.34;
      mat.metalness = 0.24;
      mat.sheen = 0.45;
      mat.sheenColor.set('#e0f2fe');
      mat.clearcoat = 0.85;
      mat.clearcoatRoughness = 0.12;
      mat.emissive.set('#0284c7');
      mat.emissiveIntensity = 0.18;
    } else if (this.skinMode === 'cyber_vanguard') {
      mat.userData.uniforms.uPaperBase.value.set('#0a2a5e');
      mat.roughness = 0.68;
      mat.metalness = 0.16;
      mat.sheen = 0.35;
      mat.sheenColor.set('#38f0ff');
      mat.clearcoat = 0.28;
      mat.emissive.set('#1e90ff');
      mat.emissiveIntensity = 0.24;
    } else if (this.skinMode === 'royal_zenith') {
      mat.userData.uniforms.uPaperBase.value.set('#e8c064');
      mat.roughness = 0.56;
      mat.metalness = 0.24;
      mat.sheen = 0.72;
      mat.sheenColor.set('#ffe494');
      mat.clearcoat = 0.38;
      mat.emissive.set('#d4941a');
      mat.emissiveIntensity = 0.08;
    } else if (this.skinMode === 'celestial_overdrive') {
      // Deep obsidian-cosmos lacquer that stays rich & jewel-dark even under bright Monument classroom lighting!
      mat.color.set('#dce4ff');
      mat.userData.uniforms.uPaperBase.value.set('#08051a');
      mat.roughness = 0.38;
      mat.metalness = 0.34;
      mat.sheen = 0.22;
      mat.sheenColor.set('#9333ea');
      mat.clearcoat = 0.72;
      mat.clearcoatRoughness = 0.18;
      mat.emissive.set('#6d28d9');
      mat.emissiveIntensity = 0.24;
    }
    return mat;
  }

  private materialFor(part: MeshData): Material {
    if (part.material === 'paper') return this.paperMaterial(part.flatShading);
    // Keep Tier 1 `white_model` 100% pure matte hand-folded paper (no metallic brass nose tip or gold trim)
    if (this.skinMode === 'white_model' && (part.material === 'goldFoil' || part.material === 'goldTrim')) {
      return new MeshStandardMaterial({ color: '#f3f5f8', roughness: 0.96, metalness: 0, side: DoubleSide });
    }
    if (this.skinMode === 'cyber_vanguard' && part.material === 'goldFoil') {
      return new MeshStandardMaterial({ color: '#1b3560', metalness: 0.85, roughness: 0.26, side: DoubleSide });
    }
    if (this.skinMode === 'glacial_mach' && part.material === 'goldFoil') {
      return new MeshStandardMaterial({ color: '#dbeafe', metalness: 0.94, roughness: 0.16, side: DoubleSide });
    }
    if (this.skinMode === 'emerald_tempest' && part.material === 'goldFoil') {
      return new MeshStandardMaterial({ color: '#0f766e', metalness: 0.78, roughness: 0.26, side: DoubleSide });
    }
    const base =
      this.skinMode === 'white_model'
        ? '#f5f6f8'
        : this.skinMode === 'emerald_tempest'
          ? '#6ee7b7'
          : this.skinMode === 'glacial_mach'
            ? '#bae6fd'
            : this.skinMode === 'royal_zenith'
              ? '#e8c064'
              : this.skinMode === 'celestial_overdrive'
                ? '#0c0724'
                : stockBase(this.spec!.appearance.paper.variant, this.spec!.appearance.paper.tint);
    return partMaterial(part.material, base, this.fiber!);
  }

  private makeNode(key: ModuleKey, sig: string, geo: ModuleGeometry, delay: number): Node {
    const group = new Group();
    group.name = key;
    const dir = key === 'keel' ? new Vector3(0, -1, 0) : v3(geo.explodeDir);
    let axis = new Vector3().crossVectors(dir, new Vector3(0, 1, 0));
    if (axis.lengthSq() < 1e-6) axis = new Vector3(1, 0, 0);
    axis.normalize();
    const node: Node = {
      key,
      sig,
      geo,
      group,
      meshes: [],
      paper: [],
      dir,
      axis,
      center: v3(geo.center),
      dist: geo.explodeDist,
      pos: new Spring3(),
      ang: new Spring((25 * Math.PI) / 180, 0, OMEGA_ASSEMBLE),
      scale: new Spring(0.55, 1, OMEGA_ASSEMBLE),
      rim: new Spring(0, 0, 12),
      delay,
      explodeAt: 0,
      dying: false,
      hw: new Map(),
    };
    node.pos.x.copy(dir).multiplyScalar(0.35);
    this.replaceMeshes(node, geo);
    group.visible = delay <= 0;
    this.root.add(group);
    if (this.exploded) node.pos.target.copy(dir).multiplyScalar(node.dist);
    return node;
  }

  private replaceMeshes(node: Node, geo: ModuleGeometry): void {
    for (const m of node.meshes) {
      node.group.remove(m);
      m.geometry.dispose();
      (m.material as Material).dispose();
    }
    node.meshes = [];
    node.paper = [];
    node.geo = geo;
    for (const part of geo.parts) {
      const mat = this.materialFor(part);
      const mesh = new Mesh(toGeometry(part), mat);
      mesh.name = part.name;
      mesh.userData.dna = NODE_DNA[node.key];
      mesh.userData.part = part.material;
      if (part.material === 'paper') node.paper.push(mat as PaperMaterial);
      node.meshes.push(mesh);
      node.group.add(mesh);
    }
  }

  private rematerial(node: Node): void {
    node.paper = [];
    node.meshes.forEach((mesh, i) => {
      const part = node.geo.parts[i]!;
      (mesh.material as Material).dispose();
      mesh.material = this.materialFor(part);
      if (part.material === 'paper') node.paper.push(mesh.material as PaperMaterial);
    });
  }

  private snapNode(node: Node): void {
    node.delay = 0;
    node.group.visible = true;
    node.pos.target.copy(node.dir).multiplyScalar(this.exploded ? node.dist : 0);
    node.pos.snap();
    node.ang.target = this.exploded ? (8 * Math.PI) / 180 : 0;
    node.ang.snap();
    node.scale.snap();
    for (const hw of node.hw.values()) {
      hw.lift.snap();
      hw.out.target = this.exploded ? HW_EXPLODE : 0;
      hw.out.snap();
    }
    this.applyNode(node);
  }

  /** A skipped prologue can cut straight from gold to white in a single frame. */
  settleAssembly(): void {
    for (const node of this.nodes.values()) this.snapNode(node);
    for (const node of this.dying) node.scale.snap();
    this.sheetScale.snap();
  }

  private kill(node: Node, instant: boolean): void {
    node.dying = true;
    node.scale.target = 0;
    node.pos.target.copy(node.dir).multiplyScalar(0.45);
    node.rim.target = 0;
    for (const m of node.meshes) m.userData.dna = null;
    if (instant) node.scale.snap();
    this.dying.push(node);
  }

  // ------------------------------------------------------------------ stitches

  private rebuildStitches(geo: GliderGeometry): void {
    const keel = this.nodes.get('keel');
    if (!keel) return;
    if (this.stitches) {
      this.stitches.parent?.remove(this.stitches);
      this.stitches.geometry.dispose();
    }
    const runs = geo.stitches;
    const count = runs.reduce((a, r) => a + r.centers.length, 0) * 2;
    const box = new BoxGeometry(0.012, 0.0011, 0.0011);
    const inst = new InstancedMesh(box, this.stitchMat, count);
    if (this.skinMode === 'white_model') {
      this.stitchMat.color.set('#cfd6e2');
    } else if (this.skinMode === 'emerald_tempest') {
      this.stitchMat.color.set('#34d399').multiplyScalar(1.65);
    } else if (this.skinMode === 'glacial_mach') {
      this.stitchMat.color.set('#7dd3fc').multiplyScalar(1.75);
    } else if (this.skinMode === 'cyber_vanguard') {
      this.stitchMat.color.set('#38f0ff').multiplyScalar(1.85);
    } else if (this.skinMode === 'royal_zenith') {
      this.stitchMat.color.set('#ffd666').multiplyScalar(1.9);
    } else if (this.skinMode === 'celestial_overdrive') {
      this.stitchMat.color.set('#ffd86b').multiplyScalar(2.1);
    } else {
      this.stitchMat.color.set(THEMES[this.theme].stitch).multiplyScalar(1.7);
    }
    const m = new Matrix4();
    const q = new Quaternion();
    const basis = new Matrix4();
    let k = 0;
    for (const run of runs) {
      run.centers.forEach((c, i) => {
        const n = v3(run.normals[i]!).normalize();
        const across = v3(run.across[i]!).normalize();
        const along = new Vector3().crossVectors(n, across).normalize();
        for (const sgn of [1, -1]) {
          const a = (sgn * 35 * Math.PI) / 180;
          const dirX = across.clone().multiplyScalar(Math.cos(a)).addScaledVector(along, Math.sin(a));
          const dirZ = new Vector3().crossVectors(dirX, n).normalize();
          basis.makeBasis(dirX, n, dirZ);
          q.setFromRotationMatrix(basis);
          m.compose(v3(c), q, new Vector3(1, 1, 1));
          inst.setMatrixAt(k++, m);
        }
      });
    }
    inst.layers.enable(BLOOM_LAYER);
    inst.userData.dna = 'paper';
    this.stitches = inst;
    keel.group.add(inst);
  }

  // ------------------------------------------------------------------ hardware

  private hwGeometry(kind: HardwareKind): BufferGeometry {
    let g = this.hwGeo.get(kind);
    if (!g) {
      g = toGeometry(buildHardwareMesh(kind, 7));
      this.hwGeo.set(kind, g);
    }
    return g;
  }

  private hwMaterial(kind: HardwareKind): Material {
    let m = this.hwMat.get(kind);
    if (!m) {
      const part = buildHardwareMesh(kind, 7).material;
      m = part === 'paper' ? this.paperMaterial(true) : partMaterial(part, stockBase(this.spec!.appearance.paper.variant, null), this.fiber!);
      this.hwMat.set(kind, m);
    }
    return m;
  }

  private parentFor(a: HardwareAnchor): ModuleKey {
    switch (a.item.slot) {
      case 'wingL':
        return 'wingL';
      case 'wingR':
        return 'wingR';
      case 'nose':
        return 'nose';
      case 'tail':
        return 'tail';
      case 'belly':
        return 'keel';
    }
  }

  private syncHardware(geo: GliderGeometry, prev: OrigamiChimeraSpec | null, first: boolean): void {
    const next = new Map(geo.anchors.map((a) => [a.key, a]));
    // Remove or trim existing items.
    for (const node of [...this.nodes.values(), ...this.dying]) {
      for (const [key, hw] of [...node.hw]) {
        const a = next.get(key);
        const parentKey = a ? this.parentFor(a) : null;
        const sameParent = a && parentKey === node.key && !node.dying;
        if (!a) {
          node.hw.delete(key);
          if (hw.anchor.item.detachable && prev) this.detach(hw, hw.copies);
          else this.shrink(hw);
          continue;
        }
        if (!sameParent) {
          node.hw.delete(key);
          if (!node.dying) this.shrink(hw);
          continue;
        }
        const copies = this.copiesFor(a);
        if (copies < hw.copies.length && hw.anchor.item.detachable) {
          const gone = hw.copies.splice(copies);
          this.detach(hw, gone);
        }
        const moved = a.frame.position.some((v, i) => Math.abs(v - hw.anchor.frame.position[i]!) > 1e-6);
        hw.anchor = a;
        if (moved) this.placeMount(hw);
        if (copies > hw.copies.length) this.addCopies(hw, copies);
      }
    }
    // Add new items.
    for (const a of geo.anchors) {
      const parent = this.nodes.get(this.parentFor(a));
      if (!parent || parent.hw.has(a.key)) continue;
      const hw = this.makeHw(a, first);
      parent.hw.set(a.key, hw);
      parent.group.add(hw.mount);
      if (!first) window.dispatchEvent(new CustomEvent('hardware:attached', { detail: { kind: a.item.kind, key: a.key } }));
    }
  }

  private copiesFor(a: HardwareAnchor): number {
    return a.item.kind === 'paperclip' ? Math.min(MAX_CLIP_COPIES, Math.max(1, a.item.count)) : 1;
  }

  private makeHw(a: HardwareAnchor, first: boolean): HwNode {
    const mount = new Group();
    const pivot = new Group();
    mount.add(pivot);
    const hw: HwNode = {
      key: a.key,
      kind: a.item.kind,
      anchor: a,
      mount,
      pivot,
      copies: [],
      lift: new Spring(0.14, 0, 9),
      out: new Spring(0, this.exploded ? HW_EXPLODE : 0, OMEGA_EXPLODE),
      dying: false,
    };
    if (this.opts.freeze) hw.lift.snap();
    hw.lift.v = first ? 0 : -0.2;
    if (first && !this.opts.freeze) hw.lift.x = 0.3;
    this.placeMount(hw);
    this.addCopies(hw, this.copiesFor(a));
    return hw;
  }

  private placeMount(hw: HwNode): void {
    const f = hw.anchor.frame;
    const [x, y, z] = mountBasis(f);
    const m = new Matrix4().makeBasis(v3(x), v3(y), v3(z));
    hw.mount.quaternion.setFromRotationMatrix(m);
    hw.mount.position.set(...f.position);
  }

  private addCopies(hw: HwNode, n: number): void {
    const geo = this.hwGeometry(hw.kind);
    const mat = this.hwMaterial(hw.kind);
    while (hw.copies.length < n) {
      const mesh = new Mesh(geo, mat);
      mesh.userData.dna = 'hardware';
      mesh.userData.hw = hw.key;
      if (hw.kind === 'hex_shield') mesh.layers.enable(BLOOM_LAYER);
      if (hw.kind === 'hex_shield') mesh.renderOrder = 4;
      hw.copies.push(mesh);
      hw.pivot.add(mesh);
    }
    hw.copies.forEach((c, i) => (c.position.x = (i - (hw.copies.length - 1) / 2) * CLIP_SPACING));
  }

  private shrink(hw: HwNode): void {
    hw.dying = true;
    hw.mount.parent?.remove(hw.mount);
  }

  /** Physically pops the given copies off: world-space ballistic flight, 2 bounces, fade. */
  private detach(hw: HwNode, copies: Mesh[]): void {
    const nWorld = new Vector3();
    const tWorld = new Vector3();
    hw.mount.updateWorldMatrix(true, true);
    const rot = new Quaternion();
    hw.mount.getWorldQuaternion(rot);
    nWorld.set(0, 1, 0).applyQuaternion(rot);
    tWorld.set(0, 0, -1).applyQuaternion(rot);
    copies.forEach((mesh, i) => {
      const mat = (mesh.material as Material).clone();
      mat.transparent = true;
      mesh.material = mat;
      mesh.userData.dna = null;
      this.stage.debris.attach(mesh);
      const p = mesh.position;
      const state = startDetach([p.x, p.y, p.z], [nWorld.x, nWorld.y, nWorld.z], [tWorld.x, tWorld.y, tWorld.z], (hw.key.length * 131 + i * 17) >>> 0);
      this.debris.push({ mesh, state, q0: mesh.quaternion.clone(), mat });
      window.dispatchEvent(new CustomEvent('hardware:detached', { detail: { kind: hw.kind, key: hw.key } }));
    });
  }

  // ------------------------------------------------------------------ interaction

  setExplode(on: boolean): void {
    if (on === this.exploded) return;
    this.exploded = on;
    let i = 0;
    for (const key of ORDER) {
      const n = this.nodes.get(key);
      if (!n) continue;
      n.explodeAt = this.time + (this.opts.freeze ? 0 : 0.06 * i++);
    }
    this.sheetScale.target = on ? 1 : 0;
    if (this.opts.freeze) {
      for (const n of this.nodes.values()) this.snapNode(n);
      this.sheetScale.snap();
    }
  }

  setHover(m: DnaModule | null): void {
    this.hover = m;
    this.applyHighlight();
  }

  setSelected(m: DnaModule | null): void {
    this.selected = m;
    this.applyHighlight();
  }

  private pulseModule: DnaModule | null = null;
  private pulseUntil = 0;

  /** Soft one-shot glow + nudge (editor caret on a finding line -> its 3D module). */
  pulse(m: DnaModule, seconds = 0.7): void {
    this.pulseModule = m;
    this.pulseUntil = performance.now() + seconds * 1000;
    this.applyHighlight();
  }

  /** Redraws the ink atlas (e.g. after the red-pen phrases switched language). */
  refreshInk(code: string, title: string): void {
    if (!this.spec) return;
    this.paperKey = '';
    this.update(this.spec, code, title);
  }

  private lit(m: DnaModule): boolean {
    return this.hover === m || this.selected === m || this.pulseModule === m;
  }

  private applyHighlight(): void {
    for (const n of this.nodes.values()) {
      const dna = NODE_DNA[n.key];
      n.rim.target = this.lit(dna) || this.lit('paper') ? 1 : 0;
    }
  }

  /** Raycasts module meshes; returns the DNA module under the pointer. */
  pick(ndc: Vector2, camera: Camera): DnaModule | null {
    this.ray.setFromCamera(ndc, camera);
    const targets: Object3D[] = [];
    for (const n of this.nodes.values()) {
      if (!n.group.visible) continue;
      targets.push(...n.meshes);
      for (const hw of n.hw.values()) targets.push(...hw.copies);
    }
    if (this.sheet.visible) targets.push(this.sheet);
    const hit = this.ray.intersectObjects(targets, false)[0];
    return (hit?.object.userData.dna as DnaModule | undefined) ?? null;
  }

  // ------------------------------------------------------------------ per frame

  tick(t: number, dt: number): void {
    this.time = t;
    if (this.pulseModule && performance.now() >= this.pulseUntil) {
      this.pulseModule = null;
      this.applyHighlight();
    }
    const still = this.opts.freeze;
    // Idle hover pose + optional 360° celebratory Upgrade Ceremony (the flight controller owns the anchor pose while flying).
    const motion = still || this.opts.reducedMotion || this.flying || this.stage.isRebirthFilm ? 0 : 1;
    let upLift = 0;
    let upRoll = 0;
    let upPitch = 0;
    if (this.upgradeElapsed >= 0) {
      this.upgradeElapsed += Math.min(dt, 1 / 20);
      const u = Math.min(1, this.upgradeElapsed / Assembler.UPGRADE_DUR);
      if (u >= 1 || this.flying || still) {
        this.upgradeElapsed = -1;
      } else if (!this.opts.reducedMotion) {
        const ease = u * u * (3 - 2 * u);
        upRoll = ease * Math.PI * 2;
        upLift = Math.sin(u * Math.PI) * 0.085;
        upPitch = Math.sin(u * Math.PI * 2) * 0.08;
      }
    }
    const bob = 0.012 * Math.sin(t * 1.1) * motion + upLift;
    this.root.position.set(0, bob, 0);
    this.root.rotation.set(
      0.02 * Math.sin(t * 0.6) * motion + upPitch,
      this.flying ? 0 : 0.1 + 0.16 * Math.sin(t * 0.22) * motion,
      0.03 * Math.sin(t * 0.7) * motion + upRoll,
    );
    if (!this.flying && !this.stage.isWidgetMode) this.stage.followShadow(0, -0.08, this.root.rotation.y, bob);
    // Tier 1 `white_model` stays a pure minimalist white paper plane (no ribbons); SkinKit provides sculpted armor & active thruster plumes across Showroom, Studio Widget, and Flight!
    this.fx.group.visible = !this.flying && !this.stage.isWidgetMode && this.skinMode !== 'white_model';
    this.skinKit.group.visible = !this.exploded;
    this.skinKit.tick(t, this.flying, this.stage.isWidgetMode);

    const step = Math.min(dt, 1 / 20);
    for (const n of this.nodes.values()) {
      if (n.delay > 0) {
        n.delay -= step;
        if (n.delay > 0) continue;
        n.group.visible = true;
      }
      const ex = this.exploded && t >= n.explodeAt;
      const nudge = this.lit(NODE_DNA[n.key]) && n.key !== 'keel' ? HOVER_NUDGE : 0;
      n.pos.omega = this.exploded ? OMEGA_EXPLODE : OMEGA_ASSEMBLE;
      n.pos.target.copy(n.dir).multiplyScalar((ex ? n.dist : 0) + nudge);
      n.ang.target = ex ? (8 * Math.PI) / 180 : 0;
      n.ang.omega = this.exploded ? OMEGA_EXPLODE : OMEGA_ASSEMBLE;
      if (!still) {
        n.pos.step(step);
        n.ang.step(step);
        n.scale.step(step);
      }
      n.rim.step(step);
      const baseRim =
        this.skinMode === 'celestial_overdrive'
          ? Math.max(n.rim.x, 0.62 + 0.22 * Math.sin(t * 2.4))
          : this.skinMode === 'royal_zenith'
            ? Math.max(n.rim.x, 0.34 + 0.1 * Math.sin(t * 1.8))
            : this.skinMode === 'cyber_vanguard'
              ? Math.max(n.rim.x, 0.4 + 0.12 * Math.sin(t * 2.8))
              : n.rim.x;
      for (const mat of n.paper) mat.userData.uniforms.uRim.value = baseRim;
      for (const hw of n.hw.values()) {
        // Hide the generic raw round hex_shield & tiny belly fuel_pod when the active SkinKit renders bespoke sculpted versions
        const hideGeneric =
          this.skinKit.ownsNoseShield &&
          !this.exploded &&
          (hw.kind === 'hex_shield' ||
            ((this.skinMode === 'royal_zenith' || this.skinMode === 'celestial_overdrive') && hw.kind === 'fuel_pod'));
        hw.mount.visible = !hideGeneric;
        hw.out.target = ex ? HW_EXPLODE : 0;
        if (!still) {
          hw.lift.step(step);
          hw.out.step(step);
        }
        hw.pivot.position.set(0, Math.max(0, hw.lift.x) + hw.out.x, 0);
        hw.pivot.rotation.y = hw.kind === 'hex_shield' ? t * 0.3 : 0;
      }
      this.applyNode(n);
    }
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const n = this.dying[i]!;
      n.pos.step(step);
      n.ang.step(step);
      n.scale.step(step);
      this.applyNode(n);
      if (n.scale.x < 0.02 || still) {
        this.root.remove(n.group);
        for (const m of n.meshes) {
          m.geometry.dispose();
          (m.material as Material).dispose();
        }
        this.dying.splice(i, 1);
      }
    }
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i]!;
      stepDetach(d.state, step, FLOOR_Y + 0.012);
      d.mesh.position.set(...d.state.p);
      d.mesh.quaternion.copy(d.q0).premultiply(new Quaternion().setFromAxisAngle(v3(d.state.axis), d.state.angle));
      (d.mat as Material & { opacity: number }).opacity = d.state.opacity;
      if (d.mat instanceof ShaderMaterial && d.mat.uniforms.uOpacity) d.mat.uniforms.uOpacity.value = d.state.opacity;
      if (d.state.done) {
        this.stage.debris.remove(d.mesh);
        d.mat.dispose();
        this.debris.splice(i, 1);
      }
    }
    // Shield shimmer.
    const shield = this.hwMat.get('hex_shield');
    if (shield instanceof ShaderMaterial) shield.uniforms.uTime!.value = t;
    // Flat A4 sheet in the explode view.
    if (!still) this.sheetScale.step(step);
    const s = Math.max(0.0001, this.sheetScale.x);
    this.sheet.scale.setScalar(s);
    this.sheet.visible = s > 0.02;
    (this.sheet.material as MeshStandardMaterial).opacity = Math.min(1, s * 1.4);
    this.fx.update(t);
  }

  private applyNode(n: Node): void {
    const q = new Quaternion().setFromAxisAngle(n.axis, n.ang.x);
    const s = Math.max(0.0001, n.scale.x);
    const sc = n.center.clone().multiplyScalar(s).applyQuaternion(q);
    n.group.quaternion.copy(q);
    n.group.scale.setScalar(s);
    n.group.position.copy(n.center).add(n.pos.x).sub(sc);
  }

  // ------------------------------------------------------------------ labels

  labels(camera: Camera, width: number, height: number): ModuleLabel[] {
    const spec = this.spec;
    if (!spec) return [];
    const world = (local: Vector3): Vector3 => this.root.localToWorld(local.clone());
    const nodeCenter = (k: ModuleKey): Vector3 => {
      const n = this.nodes.get(k);
      if (!n) return world(new Vector3());
      return n.group.localToWorld(n.center.clone());
    };
    const firstHw = (): Vector3 => {
      for (const n of this.nodes.values()) for (const hw of n.hw.values()) return hw.pivot.localToWorld(new Vector3());
      return nodeCenter('keel').add(new Vector3(0, -0.08, 0));
    };
    const tail = this.geo ? v3(this.geo.tailTip).add(new Vector3(0, 0.02, -0.45)) : new Vector3(0, 0, -0.8);
    const anchors: Record<DnaModule, Vector3> = {
      nose: nodeCenter('nose'),
      wings: nodeCenter('wingL'),
      tail: nodeCenter('tail'),
      paper: this.sheet.visible ? this.sheet.localToWorld(new Vector3(0.31, 0.2, 0)) : nodeCenter('keel'),
      hardware: firstHw(),
      aeroFx: world(tail),
    };
    const out: ModuleLabel[] = [];
    for (const m of ['nose', 'wings', 'tail', 'paper', 'hardware', 'aeroFx'] as DnaModule[]) {
      const p = anchors[m].clone().project(camera);
      const e = explainModule(spec, m);
      const reason = this.reasonFor(m, e.driver, e.driverScore, e.rule, e.relatedFindings[0]?.line);
      out.push({
        module: m,
        x: (p.x * 0.5 + 0.5) * width,
        y: (-p.y * 0.5 + 0.5) * height,
        title: MODULE_TITLES[m],
        variant: e.appearanceVariant + (e.cosmetic ? ' (cosmetic)' : ''),
        reason,
        visible: p.z < 1,
      });
    }
    return out;
  }

  private reasonFor(m: DnaModule, driver: string, score: number, rule: string, line?: number): string {
    const s = driver === 'grade' ? `grade ${this.spec!.grade}` : `${driver} ${Math.round(score)}`;
    const l = line ? ` · L${line}` : '';
    if (m === 'hardware') {
      const n = this.spec!.appearance.hardware.items.length;
      return `${s} · ${n} item${n === 1 ? '' : 's'}${l}`;
    }
    return `${s} · ${rule}${l}`;
  }

  /** Paperclip findings currently clipped on (counted per finding). */
  get paperclips(): number {
    return this.spec?.appearance.hardware.items.filter((i) => i.kind === 'paperclip').reduce((a, i) => a + i.count, 0) ?? 0;
  }

  get stitchColor(): Color {
    return this.stitchMat.color;
  }
}
