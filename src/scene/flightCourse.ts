// Wind-tunnel flight course, built into the same viewport as the workbench: 5 dimension ring gates (brass
// tuning forks in atelier, emerald/gold portal arches in monument), a 5-line musical staff sky, distance
// markers, a tapering ribbon trail, and the same-clock ghost (translucent crimson plane + dashed path +
// wreck marker). Master plan 4.3 / 4.4. Reads FlightTrack only; never runs physics itself.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  BoxGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Euler,
  Group,
  IcosahedronGeometry,
  Line,
  LineDashedMaterial,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NormalBlending,
  OctahedronGeometry,
  PlaneGeometry,
  Points,
  PointsMaterial,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildGlider } from './geometry/index';
import { brassMaterial } from './materials/paperMaterial';
import { getStageRealm, type StageRealmId } from './stageRealms';
import { COURSE_FLOOR_Y, GATE_RADIUS, METERS_PER_L, RAIL_END_Z, sampleAt, type FlightGate, type FlightSample, type FlightTrack } from '../sim/index';
import type { ModuleSet } from '../spec/types';
import type { ThemeId } from './themes';
import { BLOOM_LAYER, type ArcPool } from './vfx';

const DIM_LABEL: Record<string, string> = { structure: 'Structure', modularity: 'Modularity', naming: 'Naming', readability: 'Readability', hygiene: 'Hygiene' };
/** "Before ✓ → Now ✗" template, `{before}` / `{now}` placeholders (localized by the studio). */
let GHOST_TEMPLATE = 'Before {before} → Now {now}';
const TRAIL_SECONDS = 0.7;
const TRAIL_N = 96;
const SPARKS = 36;

const glow = <T extends { layers: { enable(n: number): void } }>(o: T): T => {
  o.layers.enable(BLOOM_LAYER);
  return o;
};

/** Applies a flight sample to an object: position + YXZ attitude (+Z forward, pitch up positive). */
export function poseObject(o: { position: Vector3; rotation: Euler }, s: FlightSample): void {
  o.position.set(s.x, s.y, s.z);
  o.rotation.set(-s.pitch, s.yaw, -s.roll, 'YXZ');
}

function labelTexture(lines: { text: string; color: string; size: number; weight?: number }[], w = 512, h = 128, bg: string | null = null): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  if (bg) {
    g.fillStyle = bg;
    const r = h * 0.28;
    g.beginPath();
    g.roundRect(4, 4, w - 8, h - 8, r);
    g.fill();
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const total = lines.reduce((a, l) => a + l.size * 1.2, 0);
  let y = h / 2 - total / 2;
  for (const l of lines) {
    y += l.size * 0.6;
    g.font = `${l.weight ?? 600} ${l.size}px "Inter", "Segoe UI", system-ui, sans-serif`;
    g.fillStyle = l.color;
    g.fillText(l.text, w / 2, y);
    y += l.size * 0.6;
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

// ------------------------------------------------------------------ gates

interface GateView {
  root: Group;
  atelier: Group;
  monument: Group;
  inner: Mesh;
  ripple: Mesh;
  sparks: Points;
  sparkDirs: Float32Array;
  badge: Sprite;
  badgeKey: string;
  fork: Group;
}

let BOKEH_TEX: CanvasTexture | null = null;
function bokehTexture(): CanvasTexture {
  if (BOKEH_TEX) return BOKEH_TEX;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,248,228,0.75)');
  grad.addColorStop(1, 'rgba(255,248,228,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  BOKEH_TEX = new CanvasTexture(c);
  BOKEH_TEX.colorSpace = SRGBColorSpace;
  return BOKEH_TEX;
}

function buildGate(index: number): GateView {
  const r = GATE_RADIUS;
  const root = new Group();
  const brass = brassMaterial();
  // Atelier: brass ring + tuning-fork tines on top + handle down to the floor.
  const atelier = new Group();
  atelier.add(new Mesh(new TorusGeometry(r, 0.034, 16, 96), brass));
  const fork = new Group();
  const tines: BufferGeometry[] = [];
  for (const x of [-0.09, 0.09]) {
    const tine = new CylinderGeometry(0.018, 0.018, 0.42, 10);
    tine.translate(x, r + 0.26, 0);
    tines.push(tine);
  }
  const yoke = new BoxGeometry(0.22, 0.035, 0.035);
  yoke.translate(0, r + 0.05, 0);
  tines.push(yoke);
  fork.add(new Mesh(mergeGeometries(tines)!, brass));
  atelier.add(fork);
  // Monument: pastel portal arch standing on the floor.
  const monument = new Group();
  const pastel = ['#f0a58f', '#b59ad8', '#f5c98a', '#8fb4e6', '#ee9bb0'][index]!;
  const stone = new MeshStandardMaterial({ color: pastel, roughness: 0.9, flatShading: true });
  const capMat = new MeshStandardMaterial({ color: '#fbe6cf', roughness: 0.85, flatShading: true });
  const pw = 0.16;
  const arch: BufferGeometry[] = [];
  const top = new TorusGeometry(r + pw / 2, pw / 2, 6, 28, Math.PI);
  arch.push(top);
  monument.add(new Mesh(mergeGeometries(arch)!, stone));
  const cap = new Mesh(new BoxGeometry(2 * r + pw * 2.2, 0.07, pw * 1.5), capMat);
  cap.position.y = r + pw + 0.035;
  monument.add(cap);
  const inner = glow(new Mesh(new TorusGeometry(r - 0.05, 0.011, 8, 128), new MeshBasicMaterial({ color: '#ffcf7a', toneMapped: false, transparent: true })));
  const ripple = glow(new Mesh(new TorusGeometry(r, 0.02, 6, 96), new MeshBasicMaterial({ color: '#ffd98a', transparent: true, opacity: 0, toneMapped: false, depthWrite: false, blending: AdditiveBlending })));
  ripple.visible = false;
  const sparkGeo = new BufferGeometry();
  sparkGeo.setAttribute('position', new BufferAttribute(new Float32Array(SPARKS * 3), 3).setUsage(DynamicDrawUsage));
  const sparks = glow(new Points(sparkGeo, new PointsMaterial({ map: bokehTexture(), color: '#ffe3a0', size: 0.07, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending, toneMapped: false })));
  sparks.frustumCulled = false;
  sparks.visible = false;
  const sparkDirs = new Float32Array(SPARKS * 3);
  for (let i = 0; i < SPARKS; i++) {
    const a = (i / SPARKS) * Math.PI * 2 + Math.sin(i * 7.1 + index) * 0.2;
    const sp = 0.6 + ((i * 37) % 11) / 11;
    sparkDirs.set([Math.cos(a) * sp, Math.sin(a) * sp, (((i * 13) % 7) / 7 - 0.5) * 0.6], i * 3);
  }
  const badge = new Sprite(new SpriteMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
  badge.scale.set(1.15, 0.29, 1);
  badge.renderOrder = 8;
  root.add(atelier, monument, inner, ripple, sparks, badge);
  return { root, atelier, monument, inner, ripple, sparks, sparkDirs, badge, badgeKey: '', fork };
}

// ------------------------------------------------------------------ staff + trail shaders

const STAFF_VERT = /* glsl */ `
  attribute float aU;
  varying float vU;
  varying float vAcross;
  void main() {
    vU = aU;
    vAcross = uv.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const STAFF_FRAG = /* glsl */ `
  uniform vec3 uColor; uniform float uTime; uniform float uOpacity;
  varying float vU; varying float vAcross;
  void main() {
    float edge = smoothstep(0.0, 0.5, vAcross) * smoothstep(1.0, 0.5, vAcross);
    float ends = smoothstep(0.0, 0.06, vU) * smoothstep(1.0, 0.9, vU);
    float flow = 0.55 + 0.45 * pow(0.5 + 0.5 * sin(vU * 90.0 - uTime * 4.0), 6.0);
    gl_FragColor = vec4(uColor * flow, uOpacity * edge * ends);
  }`;

const TRAIL_VERT = /* glsl */ `
  attribute float aT;
  varying float vT;
  void main() { vT = aT; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const TRAIL_FRAG = /* glsl */ `
  uniform vec3 uColor; uniform vec3 uHead;
  varying float vT;
  void main() { gl_FragColor = vec4(mix(uColor, uHead, vT * vT), vT * vT * 0.55); }`;

const GHOST_VERT = /* glsl */ `
  varying vec3 vN; varying vec3 vV;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;
const GHOST_FRAG = /* glsl */ `
  uniform vec3 uColor; uniform float uOpacity;
  varying vec3 vN; varying vec3 vV;
  void main() {
    float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
    gl_FragColor = vec4(uColor * (0.55 + 1.3 * f), uOpacity * (0.32 + 0.68 * f));
  }`;

/** Translucent crimson snapshot of a glider (geometry rebuilt from its appearance; pure, no assembler state). */
export function ghostGlider(appearance: ModuleSet, color: string): Group {
  const geo = buildGlider(appearance);
  const parts: BufferGeometry[] = [];
  for (const mod of Object.values(geo.modules)) {
    for (const p of mod.parts) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(p.positions, 3));
      g.setAttribute('normal', new BufferAttribute(p.normals, 3));
      g.setIndex(new BufferAttribute(p.indices, 1));
      parts.push(g);
    }
  }
  const merged = mergeGeometries(parts) ?? new BufferGeometry();
  const mat = new ShaderMaterial({
    vertexShader: GHOST_VERT,
    fragmentShader: GHOST_FRAG,
    uniforms: { uColor: { value: new Color(color) }, uOpacity: { value: 0.42 } },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: NormalBlending,
  });
  const g = new Group();
  const mesh = new Mesh(merged, mat);
  mesh.renderOrder = 6;
  g.add(mesh);
  g.name = 'ghost';
  return g;
}

export interface GhostInfo {
  track: FlightTrack;
  appearance: ModuleSet;
  grade: string;
}

// ------------------------------------------------------------------ course

export class FlightCourse {
  readonly group = new Group();
  private readonly gates: GateView[] = [];
  private readonly staff: Mesh;
  private readonly staffMat: ShaderMaterial;
  private readonly notes: Points;
  private readonly notePos: Float32Array;
  private readonly floor: Mesh;
  private readonly markers = new Group();
  private readonly atelierSide = new Group();
  private readonly monumentSide = new Group();
  private readonly realmRoot = new Group();
  private readonly realmGroups = new Map<StageRealmId, Group>();
  private readonly realmAnimators: { realm: StageRealmId; fn: (t: number) => void }[] = [];
  private realm: StageRealmId | null = null;
  private lastStormArc = -1;
  private readonly trail: Mesh;
  private readonly trailPos: Float32Array;
  private readonly trailMat: ShaderMaterial;
  private readonly ghostRoot = new Group();
  private ghostPlane: Group | null = null;
  private ghostLine: Line | null = null;
  private readonly wreck: Group;
  private readonly wreckRing: Mesh;
  private readonly wreckLabel: Sprite;
  private readonly ghostTag: Sprite;
  private track: FlightTrack | null = null;
  private ghost: GhostInfo | null = null;
  private theme: ThemeId = 'atelier';
  private lastSpark = new Set<number>();
  active = false;

  constructor(private readonly arcs: ArcPool) {
    this.group.name = 'flight-course';
    for (let i = 0; i < 5; i++) {
      const g = buildGate(i);
      this.gates.push(g);
      this.group.add(g.root);
    }

    // Course floor strip so the far gates do not float past the round workbench floor.
    const fc = document.createElement('canvas');
    fc.width = 64;
    fc.height = 256;
    const fg = fc.getContext('2d')!;
    const gx = fg.createLinearGradient(0, 0, 64, 0);
    gx.addColorStop(0, 'rgba(255,255,255,0)');
    gx.addColorStop(0.3, 'rgba(255,255,255,1)');
    gx.addColorStop(0.7, 'rgba(255,255,255,1)');
    gx.addColorStop(1, 'rgba(255,255,255,0)');
    fg.fillStyle = gx;
    fg.fillRect(0, 0, 64, 256);
    const gy = fg.createLinearGradient(0, 0, 0, 256);
    gy.addColorStop(0, 'rgba(0,0,0,1)');
    gy.addColorStop(0.12, 'rgba(0,0,0,0)');
    gy.addColorStop(0.9, 'rgba(0,0,0,0)');
    gy.addColorStop(1, 'rgba(0,0,0,1)');
    fg.globalCompositeOperation = 'destination-out';
    fg.fillStyle = gy;
    fg.fillRect(0, 0, 64, 256);
    const ftex = new CanvasTexture(fc);
    this.floor = new Mesh(new PlaneGeometry(12, 34), new MeshStandardMaterial({ color: '#0d1626', roughness: 0.85, metalness: 0.1, transparent: true, alphaMap: ftex, depthWrite: false }));
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.set(0, COURSE_FLOOR_Y - 0.002, 13);
    this.floor.renderOrder = -2;
    this.group.add(this.floor);

    // Distance markers every 50 m.
    for (const m of [50, 100, 150, 200]) {
      const z = RAIL_END_Z + m / METERS_PER_L;
      const bar = new Mesh(new PlaneGeometry(2.6, 0.012), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, toneMapped: false, depthWrite: false }));
      bar.rotation.x = -Math.PI / 2;
      bar.position.set(0, COURSE_FLOOR_Y + 0.003, z);
      const tag = new Sprite(new SpriteMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
      tag.scale.set(0.36, 0.09, 1);
      tag.position.set(1.55, COURSE_FLOOR_Y + 0.09, z);
      tag.userData.m = m;
      this.markers.add(bar, tag);
    }
    this.group.add(this.markers);

    // Musical staff sky: 5 luminous lines weaving behind the course (altitude reads as pitch).
    const staffGeos: BufferGeometry[] = [];
    const N = 220;
    for (let l = 0; l < 5; l++) {
      const pos: number[] = [];
      const uv: number[] = [];
      const au: number[] = [];
      const idx: number[] = [];
      const yBase = -0.15 + l * 0.27;
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const z = -1.5 + u * 25;
        const x = -1.75 + 0.35 * Math.sin(z * 0.32 + 0.6) + 0.12 * Math.sin(z * 0.9);
        const y = yBase + 0.08 * Math.sin(z * 0.45 + l * 0.2);
        const w = 0.0055;
        pos.push(x, y - w, z, x, y + w, z);
        uv.push(u, 0, u, 1);
        au.push(u, u);
        if (i < N) {
          const v = i * 2;
          idx.push(v, v + 1, v + 3, v, v + 3, v + 2);
        }
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
      g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
      g.setAttribute('aU', new BufferAttribute(new Float32Array(au), 1));
      g.setIndex(idx);
      staffGeos.push(g);
    }
    this.staffMat = new ShaderMaterial({
      vertexShader: STAFF_VERT,
      fragmentShader: STAFF_FRAG,
      uniforms: { uColor: { value: new Color('#ffcf7a') }, uTime: { value: 0 }, uOpacity: { value: 0.16 } },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      toneMapped: false,
    });
    this.staff = glow(new Mesh(mergeGeometries(staffGeos)!, this.staffMat));
    this.staff.frustumCulled = false;
    this.group.add(this.staff);
    // Soft bokeh note orbs drifting along the staff lines.
    this.notePos = new Float32Array(40 * 3);
    const ng = new BufferGeometry();
    ng.setAttribute('position', new BufferAttribute(this.notePos, 3).setUsage(DynamicDrawUsage));
    this.notes = glow(new Points(ng, new PointsMaterial({ map: bokehTexture(), color: '#ffe0a0', size: 0.075, transparent: true, opacity: 0.6, depthWrite: false, blending: AdditiveBlending, toneMapped: false })));
    this.notes.frustumCulled = false;
    this.group.add(this.notes);

    this.buildSideProps();
    this.buildRealmWorlds();
    this.group.add(this.atelierSide, this.monumentSide, this.realmRoot);

    // Ribbon trail (camera-facing, tapering, rebuilt each frame from the track).
    this.trailPos = new Float32Array(TRAIL_N * 2 * 3);
    const tg = new BufferGeometry();
    tg.setAttribute('position', new BufferAttribute(this.trailPos, 3).setUsage(DynamicDrawUsage));
    const at = new Float32Array(TRAIL_N * 2);
    const tidx: number[] = [];
    for (let i = 0; i < TRAIL_N; i++) {
      at[i * 2] = at[i * 2 + 1] = i / (TRAIL_N - 1);
      if (i < TRAIL_N - 1) tidx.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
    }
    tg.setAttribute('aT', new BufferAttribute(at, 1));
    tg.setIndex(tidx);
    this.trailMat = new ShaderMaterial({
      vertexShader: TRAIL_VERT,
      fragmentShader: TRAIL_FRAG,
      uniforms: { uColor: { value: new Color('#5fa8ff') }, uHead: { value: new Color('#ffe3a0') } },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      toneMapped: false,
    });
    this.trail = glow(new Mesh(tg, this.trailMat));
    this.trail.frustumCulled = false;
    this.trail.visible = false;
    this.group.add(this.trail);

    // Ghost wreck marker + label.
    this.wreck = new Group();
    this.wreckRing = glow(new Mesh(new TorusGeometry(0.34, 0.012, 6, 64), new MeshBasicMaterial({ color: '#ff3b5c', transparent: true, toneMapped: false, depthWrite: false })));
    this.wreckRing.rotation.x = -Math.PI / 2;
    this.wreckLabel = new Sprite(new SpriteMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
    this.wreckLabel.scale.set(0.9, 0.225, 1);
    this.wreckLabel.position.y = 0.42;
    this.wreck.add(this.wreckRing, this.wreckLabel);
    this.wreck.visible = false;
    this.ghostTag = new Sprite(new SpriteMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
    this.ghostTag.scale.set(0.62, 0.155, 1);
    this.ghostRoot.add(this.wreck);
    this.group.add(this.ghostRoot);
    this.setTheme('atelier');
  }

  private buildSideProps(): void {
    // Atelier: distant brass Tesla pylons with glowing caps.
    const brass = brassMaterial();
    for (let i = 0; i < 8; i++) {
      const side = i % 2 ? 1 : -1;
      const z = 1.5 + i * 2.7;
      const x = side * (3.2 + (i % 3) * 0.7);
      const h = 1.6 + ((i * 5) % 4) * 0.35;
      const pylon = new Mesh(new CylinderGeometry(0.03, 0.06, h, 10), brass);
      pylon.position.set(x, COURSE_FLOOR_Y + h / 2, z);
      const cap = glow(new Mesh(new TorusGeometry(0.11, 0.035, 10, 32), new MeshBasicMaterial({ color: new Color('#6fd0ff').multiplyScalar(1.4), toneMapped: false })));
      cap.rotation.x = Math.PI / 2;
      cap.position.set(x, COURSE_FLOOR_Y + h, z);
      this.atelierSide.add(pylon, cap);
    }
    // Monument: richer pastel towers and arches flanking the course.
    const colors = ['#e98a7a', '#9b7fc9', '#f2b872', '#5f8fd0', '#e46f8e', '#5fc0b0'];
    for (let i = 0; i < 10; i++) {
      const side = i % 2 ? 1 : -1;
      const z = 0.5 + i * 2.3;
      const x = side * (3.4 + ((i * 7) % 5) * 0.5);
      const w = 0.4 + ((i * 3) % 4) * 0.15;
      const h = 1.2 + ((i * 11) % 5) * 0.55;
      const m = new Mesh(new BoxGeometry(w, h, w), new MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.92, flatShading: true }));
      m.position.set(x, COURSE_FLOOR_Y + h / 2, z);
      const top = new Mesh(new CylinderGeometry(0, w * 0.75, w * 0.8, 4), new MeshStandardMaterial({ color: colors[(i + 3) % colors.length], roughness: 0.9, flatShading: true }));
      top.position.set(x, COURSE_FLOOR_Y + h + w * 0.4, z);
      top.rotation.y = Math.PI / 4;
      this.monumentSide.add(m, top);
    }
  }

  /** Builds 6 unmistakably distinct 3D landmark architectures — one per Academy Stage Realm (Steps 1..6). */
  private buildRealmWorlds(): void {
    const zStops = [-4.2, -1.2, 2.0, 5.2, 8.6, 12.2, 15.8, 19.6];

    // ---- Stage 1: Rust-Forge Foundry (Industrial gantry towers, cantilevered crane booms, glowing molten forge rings)
    {
      const g = new Group();
      const iron = new MeshStandardMaterial({ color: '#4d3028', roughness: 0.72, metalness: 0.65, flatShading: true });
      const rust = new MeshStandardMaterial({ color: '#8f4428', roughness: 0.82, metalness: 0.4, flatShading: true });
      const magma = new MeshBasicMaterial({ color: new Color('#ff6a2b').multiplyScalar(1.35), toneMapped: false });
      const swinging: { obj: Group; ph: number }[] = [];
      zStops.forEach((z, i) => {
        for (const side of [-1, 1] as const) {
          const x = side * (3.15 + ((i + (side > 0 ? 1 : 0)) % 2) * 0.55);
          const h = 2.0 + (i % 3) * 0.45;
          const tower = new Group();
          tower.position.set(x, COURSE_FLOOR_Y, z);
          const mast = new Mesh(new BoxGeometry(0.24, h, 0.24), iron);
          mast.position.y = h * 0.5;
          tower.add(mast);
          const collar = new Mesh(new BoxGeometry(0.36, 0.14, 0.36), rust);
          collar.position.y = h * 0.75;
          tower.add(collar);
          // Cantilevered industrial crane boom reaching inward toward the runway
          const boom = new Mesh(new BoxGeometry(1.15, 0.11, 0.11), rust);
          boom.position.set(-side * 0.52, h - 0.12, 0);
          tower.add(boom);
          // Hanging forge chain & glowing molten crucible ring
          const rig = new Group();
          rig.position.set(-side * 0.98, h - 0.18, 0);
          const chain = new Mesh(new CylinderGeometry(0.018, 0.018, 0.46, 6), iron);
          chain.position.y = -0.23;
          rig.add(chain);
          const ring = glow(new Mesh(new TorusGeometry(0.22, 0.028, 8, 24), magma));
          ring.position.y = -0.56;
          rig.add(ring);
          tower.add(rig);
          swinging.push({ obj: rig, ph: i * 1.1 + side });
          // Floor molten forge vent beacon
          const vent = glow(new Mesh(new CylinderGeometry(0.28, 0.34, 0.05, 8), magma));
          vent.position.set(-side * 0.65, 0.025, 0);
          tower.add(vent);
          g.add(tower);
        }
      });
      this.realmAnimators.push({
        realm: 1,
        fn: (t) => {
          for (const s of swinging) s.obj.rotation.z = Math.sin(t * 1.6 + s.ph) * 0.14;
        },
      });
      g.visible = false;
      this.realmGroups.set(1, g);
      this.realmRoot.add(g);
    }

    // ---- Stage 2: Emerald Tempest Canyon (Tiered jade cliffs + spinning 3-blade wind-turbine anemometers)
    {
      const g = new Group();
      const cliff = new MeshStandardMaterial({ color: '#2b6e6a', roughness: 0.88, metalness: 0.08, flatShading: true });
      const cliffTop = new MeshStandardMaterial({ color: '#4ea89e', roughness: 0.8, metalness: 0.1, flatShading: true });
      const steel = new MeshStandardMaterial({ color: '#d8f3ee', roughness: 0.35, metalness: 0.7 });
      const cyanGlow = new MeshBasicMaterial({ color: new Color('#34f5d6').multiplyScalar(1.25), toneMapped: false });
      const rotors: { obj: Group; speed: number }[] = [];
      zStops.forEach((z, i) => {
        for (const side of [-1, 1] as const) {
          const x = side * (3.25 + (i % 3) * 0.48);
          const h = 1.6 + ((i * 3 + (side > 0 ? 1 : 0)) % 4) * 0.45;
          const unit = new Group();
          unit.position.set(x, COURSE_FLOOR_Y, z);
          // Stepped jade canyon monolith
          const base = new Mesh(new CylinderGeometry(0.45, 0.68, h * 0.6, 6), cliff);
          base.position.y = h * 0.3;
          unit.add(base);
          const upper = new Mesh(new CylinderGeometry(0.28, 0.46, h * 0.45, 6), cliffTop);
          upper.position.y = h * 0.78;
          unit.add(upper);
          // Sleek wind-turbine mast + spinning 3-blade rotor facing the wind tunnel!
          const mast = new Mesh(new CylinderGeometry(0.032, 0.055, 1.05, 8), steel);
          mast.position.y = h + 0.48;
          unit.add(mast);
          const hub = new Group();
          hub.position.set(0, h + 0.96, 0);
          hub.rotation.y = side * -0.32;
          const nacelle = glow(new Mesh(new SphereGeometry(0.07, 10, 8), cyanGlow));
          hub.add(nacelle);
          const bladeGeo = new BoxGeometry(0.065, 0.56, 0.016);
          for (let b = 0; b < 3; b++) {
            const holder = new Group();
            holder.rotation.z = (b / 3) * Math.PI * 2;
            const blade = new Mesh(bladeGeo, steel);
            blade.position.y = 0.28;
            holder.add(blade);
            hub.add(holder);
          }
          unit.add(hub);
          rotors.push({ obj: hub, speed: (3.2 + (i % 3) * 0.85) * side });
          g.add(unit);
        }
      });
      this.realmAnimators.push({
        realm: 2,
        fn: (t) => {
          for (const r of rotors) r.obj.rotation.z = t * r.speed;
        },
      });
      g.visible = false;
      this.realmGroups.set(2, g);
      this.realmRoot.add(g);
    }

    // ---- Stage 3: Glacial Mach Tunnel (Clustered hexagonal ice crystal obelisks + overhead frost Mach rings)
    {
      const g = new Group();
      const iceMain = new MeshPhysicalMaterial({
        color: '#6ec4f7',
        roughness: 0.16,
        metalness: 0.15,
        clearcoat: 0.9,
        transparent: true,
        opacity: 0.88,
        flatShading: true,
      });
      const iceCore = new MeshBasicMaterial({ color: new Color('#7fe3ff').multiplyScalar(1.25), toneMapped: false });
      const frostRings: { obj: Mesh; ph: number }[] = [];
      zStops.forEach((z, i) => {
        for (const side of [-1, 1] as const) {
          const x = side * (3.1 + (i % 2) * 0.55);
          const cluster = new Group();
          cluster.position.set(x, COURSE_FLOOR_Y, z);
          const h1 = 2.1 + (i % 3) * 0.55;
          const spire1 = new Mesh(new ConeGeometry(0.32, h1, 6), iceMain);
          spire1.position.y = h1 * 0.5;
          spire1.rotation.z = -side * 0.12;
          cluster.add(spire1);
          const spire2 = new Mesh(new ConeGeometry(0.22, h1 * 0.68, 6), iceMain);
          spire2.position.set(-side * 0.34, h1 * 0.32, 0.22);
          spire2.rotation.z = side * 0.22;
          cluster.add(spire2);
          const spire3 = new Mesh(new ConeGeometry(0.18, h1 * 0.5, 6), iceMain);
          spire3.position.set(side * 0.28, h1 * 0.24, -0.25);
          spire3.rotation.x = 0.2;
          cluster.add(spire3);
          // Hovering glacial crystal shard above cluster
          const shard = glow(new Mesh(new OctahedronGeometry(0.14, 0), iceCore));
          shard.position.set(-side * 0.15, h1 + 0.32, 0);
          cluster.add(shard);
          g.add(cluster);
        }
        // Overhead diamond Mach-test ice frame every other stop
        if (i % 2 === 1 && z > 0) {
          const arch = glow(new Mesh(new TorusGeometry(2.65, 0.028, 4, 6, Math.PI), iceCore));
          arch.position.set(0, COURSE_FLOOR_Y + 0.15, z);
          g.add(arch);
          frostRings.push({ obj: arch, ph: i });
        }
      });
      this.realmAnimators.push({
        realm: 3,
        fn: (t) => {
          for (const f of frostRings) {
            const s = 1 + 0.025 * Math.sin(t * 2.4 + f.ph);
            f.obj.scale.set(s, s, 1);
          }
        },
      });
      g.visible = false;
      this.realmGroups.set(3, g);
      this.realmRoot.add(g);
    }

    // ---- Stage 4: Sunlit Cloud Archipelago (Floating sculpted cloud islands + golden sundial shrines)
    {
      const g = new Group();
      const cloudMat = new MeshStandardMaterial({ color: '#fff4e0', roughness: 0.92, metalness: 0.0, flatShading: true });
      const goldMat = new MeshPhysicalMaterial({ color: '#eab308', metalness: 0.92, roughness: 0.22, clearcoat: 0.5 });
      const sunGlow = new MeshBasicMaterial({ color: new Color('#ffd666').multiplyScalar(1.28), toneMapped: false });
      const islands: { obj: Group; baseY: number; ph: number; dial: Mesh }[] = [];
      zStops.forEach((z, i) => {
        for (const side of [-1, 1] as const) {
          const x = side * (3.1 + (i % 3) * 0.55);
          const baseY = COURSE_FLOOR_Y + 0.85 + ((i + (side > 0 ? 1 : 0)) % 3) * 0.55;
          const isl = new Group();
          isl.position.set(x, baseY, z);
          // Puffy sculpted low-poly cloud cluster underside
          const puffs: [number, number, number, number][] = [
            [0, -0.08, 0, 0.52],
            [0.42, -0.14, 0.16, 0.36],
            [-0.4, -0.14, -0.12, 0.38],
            [0.12, -0.18, -0.34, 0.32],
          ];
          for (const [px, py, pz, r] of puffs) {
            const puff = new Mesh(new IcosahedronGeometry(r, 1), cloudMat);
            puff.scale.set(1.25, 0.65, 1.15);
            puff.position.set(px, py, pz);
            isl.add(puff);
          }
          // Stepped sunlit sanctuary disc + rotating golden sundial ring on top
          const deck = new Mesh(new CylinderGeometry(0.42, 0.52, 0.14, 8), goldMat);
          deck.position.y = 0.2;
          isl.add(deck);
          const dial = glow(new Mesh(new TorusGeometry(0.32, 0.02, 8, 32), sunGlow));
          dial.position.y = 0.64;
          isl.add(dial);
          const spire = new Mesh(new ConeGeometry(0.06, 0.58, 4), goldMat);
          spire.position.y = 0.58;
          isl.add(spire);
          g.add(isl);
          islands.push({ obj: isl, baseY, ph: i * 1.3 + side, dial });
        }
      });
      this.realmAnimators.push({
        realm: 4,
        fn: (t) => {
          for (const isl of islands) {
            isl.obj.position.y = isl.baseY + Math.sin(t * 1.1 + isl.ph) * 0.12;
            isl.dial.rotation.y = t * 0.55 + isl.ph;
          }
        },
      });
      g.visible = false;
      this.realmGroups.set(4, g);
      this.realmRoot.add(g);
    }

    // ---- Stage 5: Cyber Storm Matrix (High-voltage neon pylons + rotating holographic hex-shield monoliths)
    {
      const g = new Group();
      const darkObs = new MeshStandardMaterial({ color: '#1b1138', roughness: 0.38, metalness: 0.85 });
      const neonCyan = new MeshBasicMaterial({ color: new Color('#22d3ee').multiplyScalar(1.35), toneMapped: false });
      const neonViolet = new MeshBasicMaterial({ color: new Color('#c084fc').multiplyScalar(1.32), toneMapped: false });
      const hexes: { obj: Group; ph: number; side: number }[] = [];
      zStops.forEach((z, i) => {
        for (const side of [-1, 1] as const) {
          const x = side * (3.1 + (i % 2) * 0.48);
          const h = 2.0 + (i % 3) * 0.45;
          const pylon = new Group();
          pylon.position.set(x, COURSE_FLOOR_Y, z);
          const body = new Mesh(new CylinderGeometry(0.14, 0.22, h, 6), darkObs);
          body.position.y = h * 0.5;
          pylon.add(body);
          // Glowing vertical neon busbar facing runway
          const rail = glow(new Mesh(new BoxGeometry(0.035, h * 0.88, 0.035), i % 2 === 0 ? neonCyan : neonViolet));
          rail.position.set(-side * 0.19, h * 0.5, 0);
          pylon.add(rail);
          // Floating rotating neon hex-shield ring above each pylon
          const hexGrp = new Group();
          hexGrp.position.set(0, h + 0.44, 0);
          const outer = glow(new Mesh(new TorusGeometry(0.32, 0.02, 6, 6), neonCyan));
          const inner = glow(new Mesh(new TorusGeometry(0.2, 0.015, 6, 6), neonViolet));
          inner.rotation.z = Math.PI / 6;
          hexGrp.add(outer, inner);
          pylon.add(hexGrp);
          hexes.push({ obj: hexGrp, ph: i * 0.9, side });
          g.add(pylon);
        }
      });
      this.realmAnimators.push({
        realm: 5,
        fn: (t) => {
          for (const hx of hexes) {
            hx.obj.rotation.y = t * 0.85 * hx.side + hx.ph;
            hx.obj.rotation.z = Math.sin(t * 1.4 + hx.ph) * 0.25;
          }
          // Periodic distant high-voltage storm lightning arcs leaping across the Matrix canyon
          const slot = Math.floor(t * 3.5);
          if (slot !== this.lastStormArc) {
            this.lastStormArc = slot;
            const zPick = zStops[slot % zStops.length]!;
            const from = new Vector3(-3.1, COURSE_FLOOR_Y + 2.5, zPick);
            const to = new Vector3(3.1, COURSE_FLOOR_Y + 2.5, zPick);
            this.arcs.spawn(from, to, slot % 2 === 0 ? '#22d3ee' : '#c084fc', t, 7000 + slot, 0.008);
          }
        },
      });
      g.visible = false;
      this.realmGroups.set(5, g);
      this.realmRoot.add(g);
    }

    // ---- Stage 6: Celestial Zenith Sanctum (Grand colonnade pillars + giant spinning 24K gold celestial astrolabe spheres)
    {
      const g = new Group();
      const marble = new MeshPhysicalMaterial({ color: '#f3e8d2', roughness: 0.42, metalness: 0.14, clearcoat: 0.45 });
      const gold24 = new MeshPhysicalMaterial({ color: '#f5c249', metalness: 0.96, roughness: 0.18, clearcoat: 0.7 });
      const starGold = new MeshBasicMaterial({ color: new Color('#ffd86b').multiplyScalar(1.3), toneMapped: false });
      const starCyan = new MeshBasicMaterial({ color: new Color('#5ff5ff').multiplyScalar(1.28), toneMapped: false });
      const starViolet = new MeshBasicMaterial({ color: new Color('#e879f9').multiplyScalar(1.25), toneMapped: false });
      const spheres: { a: Mesh; b: Mesh; core: Mesh; ph: number }[] = [];
      zStops.forEach((z, i) => {
        for (const side of [-1, 1] as const) {
          const x = side * (3.3 + (i % 2) * 0.45);
          const h = 2.3 + (i % 3) * 0.4;
          const col = new Group();
          col.position.set(x, COURSE_FLOOR_Y, z);
          const plinth = new Mesh(new BoxGeometry(0.56, 0.24, 0.56), gold24);
          plinth.position.y = 0.12;
          col.add(plinth);
          const shaft = new Mesh(new CylinderGeometry(0.18, 0.22, h, 12), marble);
          shaft.position.y = 0.24 + h * 0.5;
          col.add(shaft);
          const capital = new Mesh(new BoxGeometry(0.5, 0.18, 0.5), gold24);
          capital.position.y = 0.24 + h;
          col.add(capital);
          // Spinning multi-ring Celestial Astrolabe Sphere hovering majestically above each temple pillar!
          const astro = new Group();
          astro.position.y = h + 0.85;
          const r1 = glow(new Mesh(new TorusGeometry(0.42, 0.018, 8, 40), starGold));
          const r2 = glow(new Mesh(new TorusGeometry(0.3, 0.014, 8, 36), i % 2 === 0 ? starCyan : starViolet));
          r2.rotation.x = Math.PI / 3;
          const core = glow(new Mesh(new OctahedronGeometry(0.12, 0), starGold));
          astro.add(r1, r2, core);
          col.add(astro);
          spheres.push({ a: r1, b: r2, core, ph: i * 0.85 + side });
          g.add(col);
        }
      });
      this.realmAnimators.push({
        realm: 6,
        fn: (t) => {
          for (const s of spheres) {
            s.a.rotation.y = t * 0.48 + s.ph;
            s.a.rotation.x = Math.sin(t * 0.35 + s.ph) * 0.35;
            s.b.rotation.y = -t * 0.72 + s.ph;
            s.b.rotation.z = t * 0.52;
            s.core.rotation.y = t * 1.4;
          }
        },
      });
      g.visible = false;
      this.realmGroups.set(6, g);
      this.realmRoot.add(g);
    }
  }

  /** Switches the active 3D course landmark world & gate/trail palette for Academy Stages 1..6 (null = Open Lab). */
  setRealm(step: StageRealmId | null): void {
    if (this.realm === step) return;
    this.realm = step;
    this.applyThemeAndRealm();
  }

  /** Localized gate titles (5 dimensions) and the ghost comparison line; badges redraw on the next frame. */
  setLabels(dims: Record<string, string>, ghostTemplate: string): void {
    Object.assign(DIM_LABEL, dims);
    GHOST_TEMPLATE = ghostTemplate;
    for (const g of this.gates) g.badgeKey = '';
  }

  setTheme(id: ThemeId): void {
    this.theme = id;
    this.applyThemeAndRealm();
  }

  private applyThemeAndRealm(): void {
    const id = this.theme;
    const mon = id === 'monument';
    const realmDef = getStageRealm(this.realm);
    const rp = realmDef ? realmDef.palettes[id] : null;
    const pastelFallback = ['#f0a58f', '#b59ad8', '#f5c98a', '#8fb4e6', '#ee9bb0'];
    this.gates.forEach((g, idx) => {
      g.atelier.visible = !mon;
      g.monument.visible = mon;
      // Tint Monument stone arches to harmonize with the active Stage Realm!
      const archMesh = g.monument.children[0] as Mesh | undefined;
      if (archMesh && archMesh.material instanceof MeshStandardMaterial) {
        archMesh.material.color.set(rp ? (idx % 2 === 0 ? rp.landmarkPrimary : rp.landmarkSecondary) : pastelFallback[idx]!);
      }
      g.badgeKey = '';
    });
    this.atelierSide.visible = !mon && !realmDef;
    this.monumentSide.visible = mon && !realmDef;
    for (const [stepId, grp] of this.realmGroups) {
      grp.visible = stepId === this.realm;
    }
    (this.floor.material as MeshStandardMaterial).color.set(rp ? rp.floorColor : mon ? '#7d6491' : '#0d1626');
    this.staffMat.uniforms.uColor!.value.set(rp ? rp.staffColor : mon ? '#fff0d8' : '#ffcf7a');
    this.staffMat.uniforms.uOpacity!.value = mon ? 0.2 : 0.16;
    (this.notes.material as PointsMaterial).color.set(rp ? rp.moteColor : mon ? '#fff4e0' : '#ffe0a0');
    this.trailMat.uniforms.uColor!.value.set(rp ? rp.trailColor : mon ? '#ff9a7a' : '#5fa8ff');
    this.trailMat.uniforms.uHead!.value.set(rp ? rp.trailHead : mon ? '#ffc2a8' : '#a8dcff');
    for (const o of this.markers.children) {
      if (o instanceof Sprite) {
        o.material.map?.dispose();
        o.material.map = labelTexture([{ text: `${o.userData.m} m`, color: mon ? '#fff6ea' : '#e9e2d2', size: 54 }], 256, 64);
        o.material.needsUpdate = true;
      }
    }
    this.layoutGates();
    if (this.ghost) this.setGhost(this.ghost);
  }

  private layoutGates(): void {
    const src = this.track?.gates;
    this.gates.forEach((g, i) => {
      const fg = src?.[i];
      const x = fg?.x ?? [-0.32, 0.32, -0.32, 0.32, 0][i]!;
      const y = fg?.y ?? [0.55, 0.8, 0.86, 0.6, 0.2][i]!;
      const z = fg?.z ?? [2.6, 5.4, 8.4, 11.6, 15.0][i]!;
      g.root.position.set(x, y, z);
      // Arch pillars and fork handle depend on the gate height above the floor.
      const h = y - COURSE_FLOOR_Y;
      for (const grp of [g.atelier, g.monument]) {
        const old = grp.getObjectByName('stand');
        if (old) grp.remove(old);
      }
      const brass = (g.atelier.children[0] as Mesh).material;
      const stand = new Mesh(new CylinderGeometry(0.022, 0.032, Math.max(0.01, h - GATE_RADIUS), 12), brass);
      stand.position.y = -GATE_RADIUS - (h - GATE_RADIUS) / 2;
      stand.name = 'stand';
      g.atelier.add(stand);
      const stone = (g.monument.children[0] as Mesh).material;
      const pillars = new Group();
      pillars.name = 'stand';
      for (const s of [-1, 1]) {
        const p = new Mesh(new BoxGeometry(0.16, h, 0.16), stone);
        p.position.set(s * (GATE_RADIUS + 0.08), -h / 2, 0);
        pillars.add(p);
      }
      g.monument.add(pillars);
      g.badge.position.set(0, GATE_RADIUS + (this.theme === 'monument' ? 0.32 : 0.62), 0);
    });
  }

  setTrack(track: FlightTrack | null): void {
    this.track = track;
    this.lastSpark.clear();
    this.layoutGates();
    for (const g of this.gates) g.badgeKey = '';
    this.trail.visible = !!track;
  }

  setGhost(ghost: GhostInfo | null): void {
    this.ghost = ghost;
    if (this.ghostPlane) {
      this.ghostRoot.remove(this.ghostPlane);
      this.ghostPlane.traverse((o) => {
        if (o instanceof Mesh) {
          o.geometry.dispose();
          (o.material as ShaderMaterial).dispose();
        }
      });
      this.ghostPlane = null;
    }
    if (this.ghostLine) {
      this.ghostRoot.remove(this.ghostLine);
      this.ghostLine.geometry.dispose();
      this.ghostLine = null;
    }
    this.wreck.visible = false;
    for (const g of this.gates) g.badgeKey = '';
    if (!ghost) return;
    const color = this.theme === 'monument' ? '#e0405a' : '#ff3b5c';
    this.ghostPlane = ghostGlider(ghost.appearance, color);
    this.ghostPlane.add(this.ghostTag);
    this.ghostTag.position.set(0, 0.34, 0);
    this.ghostTag.material.map?.dispose();
    this.ghostTag.material.map = labelTexture([{ text: `BEFORE · ${ghost.grade}`, color: '#fff', size: 46 }], 256, 64, 'rgba(200,16,46,0.78)');
    this.ghostTag.material.needsUpdate = true;
    this.ghostRoot.add(this.ghostPlane);
    const pts = ghost.track.samples.map((s) => new Vector3(s.x, s.y, s.z));
    const lg = new BufferGeometry().setFromPoints(pts);
    this.ghostLine = new Line(lg, new LineDashedMaterial({ color, dashSize: 0.09, gapSize: 0.06, transparent: true, opacity: 0.85, toneMapped: false }));
    this.ghostLine.computeLineDistances();
    this.ghostLine.frustumCulled = false;
    this.ghostRoot.add(this.ghostLine);
    const end = ghost.track.samples[ghost.track.samples.length - 1]!;
    this.wreck.position.set(end.x, COURSE_FLOOR_Y + 0.004, end.z);
    (this.wreckRing.material as MeshBasicMaterial).color.set(color);
    this.wreckLabel.material.map?.dispose();
    this.wreckLabel.material.map = labelTexture(
      [{ text: `${ghost.track.crashed ? '✗ BEFORE · CRASH' : 'BEFORE · LANDED'} ${ghost.track.distanceM.toFixed(0)} m`, color: '#fff', size: 40 }],
      512,
      80,
      'rgba(200,16,46,0.8)',
    );
    this.wreckLabel.material.needsUpdate = true;
  }

  get hasGhost(): boolean {
    return !!this.ghost;
  }

  /**
   * Per frame. `flightT` < 0 means not flying (gates idle). `t` is the global clock for idle shimmer.
   * `plane` is the current glider position (for arcs from passed gates).
   */
  update(flightT: number, t: number, camera: PerspectiveCamera, plane: Vector3 | null, reducedMotion: boolean): void {
    this.staffMat.uniforms.uTime!.value = t;
    // Whisper-soft staff threads on the workbench; lift gently to life during flight.
    const flying = flightT >= 0;
    this.staffMat.uniforms.uOpacity!.value = flying ? (this.theme === 'monument' ? 0.42 : 0.36) : this.theme === 'monument' ? 0.16 : 0.14;
    (this.notes.material as PointsMaterial).opacity = flying ? 0.72 : 0.38;
    // Notes drifting along the staff.
    for (let i = 0; i < 40; i++) {
      const l = i % 5;
      const u = (i * 0.137 + t * 0.018 * (1 + (i % 3) * 0.3)) % 1;
      const z = -1.5 + u * 25;
      this.notePos[i * 3] = -1.75 + 0.35 * Math.sin(z * 0.32 + 0.6) + 0.12 * Math.sin(z * 0.9);
      this.notePos[i * 3 + 1] = -0.15 + l * 0.27 + 0.08 * Math.sin(z * 0.45 + l * 0.2) + 0.03;
      this.notePos[i * 3 + 2] = z;
    }
    this.notes.geometry.attributes.position!.needsUpdate = true;

    // Animate active Stage Realm 3D landmarks (spinning wind turbines, floating cloud islands, cyber hexes, sanctum astrolabes)
    if (this.realm && !reducedMotion && this.group.visible) {
      for (const a of this.realmAnimators) {
        if (a.realm === this.realm) a.fn(t);
      }
    }

    const track = this.track;
    const mon = this.theme === 'monument';
    const rp = getStageRealm(this.realm)?.palettes[this.theme] ?? null;
    const idle = new Color(rp ? rp.gateIdle : mon ? '#3fe0b0' : '#ffcf7a');
    const pass = new Color(rp ? rp.gatePass : mon ? '#ffd66b' : '#7dffc8');
    const miss = new Color('#ff2a4a');
    // Atelier gates sit on a dark sky under strong bloom: ~20 % less emissive while flying keeps the rings crisp
    // and stops them washing out the paper plane.
    const glowK = !mon && flightT >= 0 ? 0.8 : 1;
    this.gates.forEach((g, i) => {
      const fg: FlightGate | undefined = track?.gates[i];
      const mat = g.inner.material as MeshBasicMaterial;
      const since = fg && flightT >= 0 ? flightT - fg.triggerTime : -1;
      const fired = since >= 0;
      if (!fired) {
        mat.color.copy(idle).multiplyScalar((0.85 + 0.2 * Math.sin(t * 2 + i)) * glowK);
      } else if (fg!.passed) {
        const flare = Math.exp(-since * 2.6);
        mat.color.copy(pass).multiplyScalar((1.05 + 1.6 * flare) * glowK);
      } else {
        const flick = 0.55 + 0.45 * Math.sin(t * 23 + i * 3) * Math.sin(t * 7.3);
        mat.color.copy(miss).multiplyScalar((0.9 + 1.0 * Math.max(0, flick) * (since < 2 ? 1 : 0.6)) * glowK);
      }
      // Fork tines hum after a pass.
      const hum = fired && fg!.passed && since < 0.6 && !reducedMotion ? Math.sin(since * 70) * 0.012 * (1 - since / 0.6) : 0;
      g.fork.position.x = hum;
      // Ring wobble after a miss (turbulence).
      const shake = fired && !fg!.passed && since < 1.2 && !reducedMotion ? Math.sin(since * 40) * 0.05 * (1 - since / 1.2) : 0;
      g.root.rotation.z = shake;
      // Ripple + sparks (faded with the gate when the camera is crossing it).
      const dz = g.root.position.z - camera.position.z;
      const near = Math.min(1, Math.max(0, (dz - 0.9) / 1.5));
      // Once the glider has crossed a gate, the chase camera (~1.9 L behind) is about to fly through it. Fade the
      // whole gate out before its ring outgrows the lens: otherwise only faint arcs of the ring / arch / ripple stay
      // at the left and right frame edges (the stray cream arcs in fly-monument.png, green rings in atelier).
      const crossed = fired ? Math.min(1, Math.max(0, (dz - 1.45) / 0.45)) : 1;
      const fade = flightT >= 0 ? Math.min(near * near, crossed * crossed * (3 - 2 * crossed)) : 1;
      const rip = fired && since < 0.9 && fade > 0.01;
      g.ripple.visible = rip;
      if (rip) {
        const k = since / 0.9;
        g.ripple.scale.setScalar(1 + k * 0.9);
        const rm = g.ripple.material as MeshBasicMaterial;
        rm.color.copy(fg!.passed ? pass : miss).multiplyScalar(1.2);
        rm.opacity = (1 - k) * fade;
      }
      const sp = fired && fg!.passed && since < 0.8 && fade > 0.01;
      g.sparks.visible = sp;
      if (sp) {
        const arr = g.sparks.geometry.attributes.position!.array as Float32Array;
        const r = GATE_RADIUS * (1 + since * 1.4);
        for (let k = 0; k < SPARKS; k++) {
          arr[k * 3] = g.sparkDirs[k * 3]! * r;
          arr[k * 3 + 1] = g.sparkDirs[k * 3 + 1]! * r - since * since * 0.6;
          arr[k * 3 + 2] = g.sparkDirs[k * 3 + 2]! * since;
        }
        g.sparks.geometry.attributes.position!.needsUpdate = true;
        const pm = g.sparks.material as PointsMaterial;
        pm.opacity = (1 - since / 0.8) * fade;
        pm.color.copy(pass).multiplyScalar(1.5);
      }
      // Brass / emerald arcs from the ring to the glider right after a pass.
      if (fired && fg!.passed && since < 0.3 && plane && !this.lastSpark.has(i)) {
        this.lastSpark.add(i);
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2 + i;
          const from = g.root.position.clone().add(new Vector3(Math.cos(a) * GATE_RADIUS, Math.sin(a) * GATE_RADIUS, 0));
          this.arcs.spawn(from, plane, mon ? '#3fe0b0' : '#ffcf7a', t, i * 31 + k, 0.006);
        }
      }
      if (!fired) this.lastSpark.delete(i);
      this.updateBadge(g, i, fg, fired);
      // Fade a gate while the chase camera flies through it (it would otherwise fill the lens).
      this.setGateOpacity(g, fade);
    });

    // Ribbon trail from the last 1.6 s of the track.
    if (track && flightT > 0.05) {
      this.trail.visible = true;
      const t0 = Math.max(0, flightT - TRAIL_SECONDS);
      const toCam = new Vector3();
      const dir = new Vector3();
      const side = new Vector3();
      const prev = new Vector3();
      const p = new Vector3();
      for (let i = 0; i < TRAIL_N; i++) {
        const u = i / (TRAIL_N - 1);
        const s = sampleAt(track, t0 + (flightT - t0) * u);
        p.set(s.x, s.y - 0.01, s.z - 0.35 * Math.cos(s.pitch));
        if (i === 0) {
          const s1 = sampleAt(track, t0 + (flightT - t0) * (1 / (TRAIL_N - 1)));
          prev.set(s1.x, s1.y, s1.z);
          dir.subVectors(prev, p);
        } else dir.subVectors(p, prev);
        if (dir.lengthSq() < 1e-10) dir.set(0, 0, 1);
        toCam.subVectors(camera.position, p);
        side.crossVectors(dir, toCam).normalize().multiplyScalar(0.028 * u);
        this.trailPos.set([p.x + side.x, p.y + side.y, p.z + side.z, p.x - side.x, p.y - side.y, p.z - side.z], i * 6);
        prev.copy(p);
      }
      this.trail.geometry.attributes.position!.needsUpdate = true;
    } else this.trail.visible = false;

    // Ghost on the same clock.
    const ghost = this.ghost;
    if (ghost && this.ghostPlane && this.ghostLine) {
      const show = flightT >= 0;
      this.ghostRoot.visible = show;
      if (show) {
        const gs = sampleAt(ghost.track, flightT);
        poseObject(this.ghostPlane, gs);
        const n = Math.max(2, Math.min(ghost.track.samples.length, Math.floor(flightT / ghost.track.dt) + 1));
        this.ghostLine.geometry.setDrawRange(0, n);
        const ended = flightT >= ghost.track.touchdownTime;
        this.wreck.visible = ended;
        if (ended) {
          const k = flightT - ghost.track.touchdownTime;
          this.wreckRing.scale.setScalar(1 + 0.12 * Math.sin(t * 4) + (reducedMotion ? 0 : Math.max(0, 1 - k * 2) * 0.8));
        }
      }
    }
  }

  private setGateOpacity(g: GateView, a: number): void {
    if (g.root.userData.fade === a) return;
    g.root.userData.fade = a;
    g.root.visible = a > 0.01;
    g.root.traverse((o) => {
      const m = (o as Mesh | Sprite).material as (MeshStandardMaterial & { userData: { baseOpacity?: number } }) | undefined;
      if (!m || o === g.ripple || o === g.sparks) return;
      if (m.userData.baseOpacity === undefined) m.userData.baseOpacity = m.opacity;
      const keepTransparent = o === g.inner || o === g.badge;
      const want = keepTransparent || a < 0.999;
      if (m.transparent !== want) {
        m.transparent = want;
        m.needsUpdate = true;
      }
      m.opacity = m.userData.baseOpacity * a;
      m.depthWrite = !want;
    });
  }

  private updateBadge(g: GateView, i: number, fg: FlightGate | undefined, fired: boolean): void {
    const ghostGate = this.ghost?.track.gates[i];
    const state = !fg || !fired ? 'idle' : fg.passed ? 'pass' : 'miss';
    const key = `${this.theme}|${fg?.score ?? '-'}|${state}|${ghostGate ? (ghostGate.passed ? 'p' : 'x') : ''}`;
    if (key === g.badgeKey) return;
    g.badgeKey = key;
    const mon = this.theme === 'monument';
    const name = `${i + 1} · ${DIM_LABEL[['structure', 'modularity', 'naming', 'readability', 'hygiene'][i]!]}`;
    const mark = state === 'pass' ? '  ✓' : state === 'miss' ? '  ✗' : '';
    const lines = [{ text: `${name}${fg ? `  ${Math.round(fg.score)}` : ''}${mark}`, color: state === 'miss' ? '#ffd0d6' : mon ? '#2b2440' : '#f7e7c6', size: 40 }];
    if (ghostGate && fg) lines.push({ text: GHOST_TEMPLATE.replace('{before}', ghostGate.passed ? '✓' : '✗').replace('{now}', fg.passed ? '✓' : '✗'), color: fg.passed && !ghostGate.passed ? (mon ? '#0f7f68' : '#7dffc8') : mon ? '#5a5470' : '#c9c0ad', size: 30 });
    const bg = state === 'miss' ? 'rgba(160,16,40,0.78)' : state === 'pass' ? (mon ? 'rgba(255,246,236,0.9)' : 'rgba(20,60,48,0.78)') : mon ? 'rgba(255,246,236,0.78)' : 'rgba(10,18,34,0.7)';
    g.badge.material.map?.dispose();
    g.badge.material.map = labelTexture(lines, 512, 128, bg);
    g.badge.material.needsUpdate = true;
  }
}
