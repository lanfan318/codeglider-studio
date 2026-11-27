// Dual-theme workbench stage: renderer, camera, light rigs, sky dome, props, contact shadow and selective
// bloom. Theme A `atelier` (brass Tesla rail, tuning-fork gates, Da Vinci compass rings) and theme B
// `monument` (indigo-to-coral sky, pastel arches, ivory plinth). Rules: visual-craft.md 8-12, 16.
import {
  ACESFilmicToneMapping,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  FogExp2,
  Group,
  HalfFloatType,
  HemisphereLight,
  InstancedMesh,
  Layers,
  LineBasicMaterial,
  LineSegments,
  Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointsMaterial,
  Quaternion,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  BoxGeometry,
  Sprite,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../analysis/hash';
import { brassMaterial } from './materials/paperMaterial';
import { THEMES, type ThemeDef, type ThemeId } from './themes';
import { ArcPool, BLOOM_LAYER } from './vfx';

export type Quality = 'high' | 'low';
/** 4-beat cinematic camera: workbench orbit, Tesla charge, chase, landing; `returning` eases back. */
export type CameraBeat = 'workbench' | 'charging' | 'flying' | 'landed' | 'returning';

export const FLOOR_Y = -0.56;
const RAIL_Y = -0.3;
/** Workbench FOV (master plan 4.6: 35-36 deg). Hero offset scaled from the 40 deg framing. */
export const WORKBENCH_FOV = 36;
const HERO_SCALE = Math.tan((20 * Math.PI) / 180) / Math.tan((18 * Math.PI) / 180);
export const HERO_TARGET = new Vector3(0, -0.06, -0.1);
export const HERO_CAMERA = new Vector3(1.12, 0.52, 1.36).sub(HERO_TARGET).multiplyScalar(HERO_SCALE).add(HERO_TARGET);
/** Exploded view: camera eases ~38 % farther back and the FOV widens slightly so all 6 modules fit. */
export const EXPLODE_PULLBACK = 1.38;
const EXPLODE_FOV_ADD = 4;
const MIN_CAMERA_DIST = 0.6;
const ROLL_LIMIT = (5 * Math.PI) / 180;

/** Critically damped vector spring (exact step). */
class VSpring {
  readonly x = new Vector3();
  readonly v = new Vector3();
  step(target: Vector3, omega: number, dt: number): void {
    for (const k of ['x', 'y', 'z'] as const) {
      const x0 = this.x[k] - target[k];
      const e = Math.exp(-omega * dt);
      const nx = (x0 + (this.v[k] + omega * x0) * dt) * e;
      this.v[k] = (this.v[k] - omega * (this.v[k] + omega * x0) * dt) * e;
      this.x[k] = target[k] + nx;
    }
  }
  snap(p: Vector3): void {
    this.x.copy(p);
    this.v.set(0, 0, 0);
  }
}

function glow(o: Object3D): void {
  o.layers.enable(BLOOM_LAYER);
}

/** Floor fades into the sky dome instead of ending at a hard circle. */
function radialAlpha(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(128, 128, 8, 128, 128, 128);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.3, '#ffffff');
  grad.addColorStop(1, '#000000');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  return new CanvasTexture(c);
}

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
  }`;

const SKY_FRAG = /* glsl */ `
  uniform float uMode;
  uniform vec3 uA0; uniform vec3 uA1; uniform vec3 uA2;
  uniform vec3 uB0; uniform vec3 uB1; uniform vec3 uB2; uniform vec3 uB3;
  uniform vec3 uBrass; uniform vec3 uCenter;
  varying vec3 vDir;
  float ring(float x, float r, float w) { return smoothstep(w, 0.0, abs(x - r)); }
  void main() {
    vec3 d = normalize(vDir);
    // Theme A: Prussian blue dome, glow behind the glider, Da Vinci compass rings.
    vec3 c = normalize(uCenter);
    float th = acos(clamp(dot(d, c), -1.0, 1.0));
    vec3 u = normalize(cross(c, vec3(0.0, 1.0, 0.0)));
    vec3 v = cross(u, c);
    float ph = atan(dot(d, v), dot(d, u));
    vec3 a = mix(uA2, uA1, smoothstep(0.0, 0.75, th));
    a = mix(a, uA0, smoothstep(0.6, 1.6, th));
    float lines = 0.0;
    lines += ring(th, 0.16, 0.0016) + ring(th, 0.29, 0.0014) + ring(th, 0.3, 0.0009);
    lines += ring(th, 0.46, 0.0014) + ring(th, 0.64, 0.0018) * 0.8 + ring(th, 0.88, 0.0016) * 0.6;
    float spokes = smoothstep(0.985, 1.0, cos(ph * 12.0)) * smoothstep(0.12, 0.2, th) * smoothstep(0.66, 0.5, th);
    float ticks = smoothstep(0.93, 1.0, cos(ph * 72.0)) * smoothstep(0.61, 0.635, th) * smoothstep(0.67, 0.645, th);
    float diag = smoothstep(0.0025, 0.0, abs(dot(d, normalize(u + v)))) * smoothstep(0.9, 0.3, th);
    diag += smoothstep(0.0025, 0.0, abs(dot(d, normalize(u - v)))) * smoothstep(0.9, 0.3, th);
    float sq = smoothstep(0.003, 0.0, abs(max(abs(dot(d, u)), abs(dot(d, v))) - 0.33)) * step(th, 0.9);
    vec3 colA = a + uBrass * (lines * 0.22 + spokes * 0.12 + ticks * 0.18 + diag * 0.08 + sq * 0.1);
    // Theme B: Monument Valley twilight dome (indigo zenith -> mauve -> coral horizon -> peach glow), with a
    // dusky rose floor band below the glow so the ivory glider never sits on a pale cream wash.
    float h = d.y;
    vec3 below = mix(uB1, uB2, 0.42);
    vec3 b = mix(below, uB3, smoothstep(-0.32, -0.06, h));
    b = mix(b, uB2, smoothstep(-0.05, 0.03, h));
    b = mix(b, uB1, smoothstep(0.03, 0.22, h));
    b = mix(b, uB0, smoothstep(0.18, 0.62, h));
    vec3 sunDir = normalize(vec3(0.55, 0.1, -1.0));
    float sun = pow(max(0.0, dot(d, sunDir)), 220.0) * 1.2 + pow(max(0.0, dot(d, sunDir)), 8.0) * 0.18;
    vec3 colB = b + vec3(1.0, 0.86, 0.66) * sun;
    gl_FragColor = vec4(mix(colA, colB, uMode), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const MIX_FRAG = /* glsl */ `
  uniform sampler2D baseTexture; uniform sampler2D bloomTexture;
  varying vec2 vUv;
  void main() { gl_FragColor = texture2D(baseTexture, vUv) + vec4(1.0) * texture2D(bloomTexture, vUv); }`;

export interface StageOptions {
  quality: Quality;
  freeze: boolean;
}

export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(WORKBENCH_FOV, 1, 0.02, 200);
  readonly controls: OrbitControls;
  /** Glider root parent: the assembler hangs the glider here. */
  readonly anchor = new Group();
  readonly debris = new Group();
  readonly arcs = new ArcPool();
  readonly quality: Quality;
  theme: ThemeDef = THEMES.atelier;

  private readonly key = new DirectionalLight();
  private readonly rim = new DirectionalLight();
  private readonly fill = new DirectionalLight();
  private readonly hemi = new HemisphereLight();
  private readonly sky: Mesh;
  private readonly floor: Mesh;
  private readonly grid: LineSegments;
  private readonly atelierProps = new Group();
  private readonly monumentProps = new Group();
  private readonly shadow: Mesh;
  private readonly shadowCanvas: HTMLCanvasElement;
  private readonly shadowTex: CanvasTexture;
  private readonly coilTop = new Vector3(0, RAIL_Y + 0.22, -0.95);
  private readonly railPoints: Vector3[] = [];
  private bloomComposer: EffectComposer | null = null;
  private finalComposer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private readonly darkMat = new MeshBasicMaterial({ color: '#000000', fog: false });
  private readonly darkPoints = new PointsMaterial({ color: '#000000', size: 0, fog: false });
  private readonly darkLine = new LineBasicMaterial({ color: '#000000', fog: false });
  private readonly bloomLayers = new Layers();
  private readonly stash = new Map<Object3D, Material | Material[]>();
  private leftInset = 0;
  private zoom = 1;
  private zoomTarget = 1;
  private zoomV = 0;
  private lastArc = -1;
  private gateRings: Mesh[] = [];
  private width = 1;
  private height = 1;
  /** Current camera beat. Only `workbench` hands the camera to OrbitControls. */
  beat: CameraBeat = 'workbench';
  private readonly camPos = new VSpring();
  private readonly camLook = new VSpring();
  private fovTarget = WORKBENCH_FOV;
  private exploded = false;
  private readonly focus = new Vector3();
  private readonly focusVel = new Vector3(0, 0, 1);
  private focusYaw = 0;
  private focusRoll = 0;
  private landedCrash = false;
  private readonly savedPos = new Vector3();
  private readonly savedTarget = new Vector3();
  private snapNext = false;
  private lastCharge = -1;
  private readonly frozen: boolean;

  constructor(
    readonly container: HTMLElement,
    opts: StageOptions,
  ) {
    this.quality = opts.quality;
    this.frozen = opts.freeze;
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: opts.freeze });
    this.renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.info.autoReset = false;
    container.appendChild(this.renderer.domElement);
    this.bloomLayers.set(BLOOM_LAYER);

    const pmrem = new PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera.position.copy(HERO_CAMERA);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(HERO_TARGET);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 0.9;
    this.controls.maxDistance = 4.2;
    this.controls.minPolarAngle = 0.3;
    this.controls.maxPolarAngle = 1.72;
    this.controls.enabled = !opts.freeze;
    this.controls.update();

    for (const l of [this.key, this.rim, this.fill]) this.scene.add(l, l.target);
    this.scene.add(this.hemi, this.anchor, this.debris, this.arcs.mesh);

    // Sky dome.
    this.sky = new Mesh(
      new SphereGeometry(80, 64, 32),
      new ShaderMaterial({
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: BackSide,
        depthWrite: false,
        uniforms: {
          uMode: { value: 0 },
          uA0: { value: new Color() },
          uA1: { value: new Color() },
          uA2: { value: new Color() },
          uB0: { value: new Color() },
          uB1: { value: new Color() },
          uB2: { value: new Color() },
          uB3: { value: new Color() },
          uBrass: { value: new Color('#c9a227') },
          uCenter: { value: new Vector3(-0.62, 0.02, -0.79) },
        },
      }),
    );
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);

    // Floor + CAD grid (grid visible in monument only).
    this.floor = new Mesh(new CircleGeometry(14, 96), new MeshStandardMaterial({ color: '#0d1626', roughness: 0.82, metalness: 0.15, transparent: true, alphaMap: radialAlpha() }));
    this.floor.renderOrder = -1;
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.y = FLOOR_Y;
    this.scene.add(this.floor);
    const gridPts: number[] = [];
    for (let i = -24; i <= 24; i++) {
      gridPts.push(i * 0.25, 0, -6, i * 0.25, 0, 6, -6, 0, i * 0.25, 6, 0, i * 0.25);
    }
    const gridGeo = new BufferGeometry();
    gridGeo.setAttribute('position', new BufferAttribute(new Float32Array(gridPts), 3));
    this.grid = new LineSegments(gridGeo, new LineBasicMaterial({ color: '#2d6cdf', transparent: true, opacity: 0.25 }));
    this.grid.position.y = FLOOR_Y + 0.001;
    this.scene.add(this.grid);

    // Contact shadow (silhouette drawn by setShadowFromTriangles).
    this.shadowCanvas = document.createElement('canvas');
    this.shadowCanvas.width = this.shadowCanvas.height = 256;
    this.shadowTex = new CanvasTexture(this.shadowCanvas);
    this.shadow = new Mesh(new PlaneGeometry(2.4, 2.4), new MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false, color: '#05070c', opacity: 0.7 }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = FLOOR_Y + 0.003;
    this.shadow.renderOrder = 1;
    this.scene.add(this.shadow);

    this.buildAtelierProps();
    this.buildMonumentProps();
    this.scene.add(this.atelierProps, this.monumentProps);

    if (this.quality === 'high') this.setupPost();
    this.setTheme('atelier');
    this.resize();
  }

  // ------------------------------------------------------------------ props

  private buildAtelierProps(): void {
    const brass = brassMaterial();
    const copper = new MeshStandardMaterial({ color: '#b86a3a', metalness: 1, roughness: 0.36 });
    // Launch rail: two brass rods on posts.
    const parts: BufferGeometry[] = [];
    for (const x of [-0.055, 0.055]) {
      const rod = new CylinderGeometry(0.006, 0.006, 1.5, 12);
      rod.rotateX(Math.PI / 2);
      rod.translate(x, RAIL_Y, -0.18);
      parts.push(rod);
    }
    for (const z of [-0.78, 0.42]) {
      const post = new CylinderGeometry(0.012, 0.018, RAIL_Y - FLOOR_Y, 10);
      post.translate(0, (RAIL_Y + FLOOR_Y) / 2, z);
      parts.push(post);
      const bar = new BoxGeometry(0.16, 0.012, 0.03);
      bar.translate(0, RAIL_Y - 0.005, z);
      parts.push(bar);
      const foot = new CylinderGeometry(0.06, 0.07, 0.014, 20);
      foot.translate(0, FLOOR_Y + 0.007, z);
      parts.push(foot);
    }
    // Tesla coil tower at the rear of the rail.
    const base = new CylinderGeometry(0.05, 0.06, 0.05, 20);
    base.translate(0, RAIL_Y + 0.0, -0.95);
    parts.push(base);
    const stem = new CylinderGeometry(0.018, 0.022, 0.2, 14);
    stem.translate(0, RAIL_Y + 0.12, -0.95);
    parts.push(stem);
    const rail = new Mesh(mergeGeometries(parts)!, brass);
    this.atelierProps.add(rail);
    // Coil windings along the rail + on the tower.
    const torus = new TorusGeometry(0.05, 0.0035, 8, 40);
    const coils = new InstancedMesh(torus, copper, 11 + 9);
    const m = new Matrix4();
    let k = 0;
    for (let i = 0; i < 11; i++) {
      const z = -0.7 + i * 0.105;
      m.makeTranslation(0, RAIL_Y + 0.004, z);
      coils.setMatrixAt(k++, m);
      this.railPoints.push(new Vector3(0, RAIL_Y + 0.05, z), new Vector3((i % 2 ? 1 : -1) * 0.05, RAIL_Y, z));
    }
    const q = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
    for (let i = 0; i < 9; i++) {
      const s = 0.42 - i * 0.016;
      m.compose(new Vector3(0, RAIL_Y + 0.04 + i * 0.016, -0.95), q, new Vector3(s, s, 1.2));
      coils.setMatrixAt(k++, m);
    }
    this.atelierProps.add(coils);
    const toroid = new Mesh(new TorusGeometry(0.055, 0.022, 14, 40), brass);
    toroid.rotation.x = Math.PI / 2;
    toroid.position.copy(this.coilTop);
    this.atelierProps.add(toroid);
    // Two distant tuning-fork ring gates.
    const gateDefs: [Vector3, number, number][] = [
      [new Vector3(-6.0, -0.05, -4.3), 0.72, 0.91],
      [new Vector3(-4.1, 0.05, -9.6), 0.8, 0.45],
    ];
    for (const [pos, r, yaw] of gateDefs) {
      const g = new Group();
      const ring = new Mesh(new TorusGeometry(r, 0.032, 16, 96), brass);
      const inner = new Mesh(new TorusGeometry(r - 0.045, 0.006, 8, 128), new MeshBasicMaterial({ color: new Color('#ffcf7a').multiplyScalar(1.6), toneMapped: false }));
      glow(inner);
      this.gateRings.push(inner);
      const fork: BufferGeometry[] = [];
      for (const x of [-0.07, 0.07]) {
        const tine = new CylinderGeometry(0.018, 0.018, 0.5, 10);
        tine.translate(x, -r - 0.25, 0);
        fork.push(tine);
      }
      const yoke = new BoxGeometry(0.18, 0.04, 0.04);
      yoke.translate(0, -r - 0.5, 0);
      fork.push(yoke);
      const handle = new CylinderGeometry(0.022, 0.03, 1.4, 12);
      handle.translate(0, -r - 1.2, 0);
      fork.push(handle);
      g.add(ring, inner, new Mesh(mergeGeometries(fork)!, brass));
      g.position.copy(pos);
      g.rotation.y = yaw;
      this.atelierProps.add(g);
    }
  }

  private buildMonumentProps(): void {
    const parts: BufferGeometry[] = [];
    const rng = mulberry32(2024);
    const colors = ['#e98a7a', '#9b7fc9', '#f2b872', '#5f8fd0', '#e46f8e', '#5fc0b0'];
    const colored = (g: BufferGeometry, hex: string): BufferGeometry => {
      const c = new Color(hex);
      const n = g.attributes.position!.count;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
      g.setAttribute('color', new BufferAttribute(col, 3));
      return g.index ? g.toNonIndexed() : g;
    };
    const arch = (x: number, z: number, w: number, h: number, yaw: number, hex: string): void => {
      const pillarW = w * 0.22;
      const geos: BufferGeometry[] = [];
      for (const s of [-1, 1]) {
        const p = new BoxGeometry(pillarW, h, pillarW);
        p.translate((s * (w - pillarW)) / 2, FLOOR_Y + h / 2, 0);
        geos.push(p);
      }
      const top = new TorusGeometry((w - pillarW) / 2, pillarW / 2, 8, 24, Math.PI);
      top.translate(0, FLOOR_Y + h, 0);
      geos.push(top);
      const cap = new BoxGeometry(w * 1.1, pillarW * 0.5, pillarW * 1.2);
      cap.translate(0, FLOOR_Y + h + (w - pillarW) / 2 + pillarW * 0.5, 0);
      geos.push(cap);
      const m = new Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
      for (const g of geos) {
        g.applyMatrix4(m);
        parts.push(colored(g, hex));
      }
    };
    const defs: [number, number, number, number, number][] = [
      [2.4, -5.5, 1.2, 1.6, -0.4],
      [-2.8, -7.2, 1.6, 2.4, 0.3],
      [0.6, -9.5, 2.2, 3.2, 0.1],
      [4.6, -9.0, 1.4, 2.0, -0.6],
      [-5.2, -10.5, 2.0, 2.8, 0.5],
    ];
    defs.forEach(([x, z, w, h, yaw], i) => arch(x, z, w, h, yaw, colors[i % colors.length]!));
    // Towers and floating blocks.
    for (let i = 0; i < 7; i++) {
      const w = 0.3 + rng() * 0.5;
      const h = 0.8 + rng() * 3;
      const b = new BoxGeometry(w, h, w);
      b.translate(-7 + rng() * 14, FLOOR_Y + h / 2, -8 - rng() * 6);
      parts.push(colored(b, colors[(i + 2) % colors.length]!));
    }
    const mesh = new Mesh(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))!, new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, flatShading: true }));
    this.monumentProps.add(mesh);
    // Ivory plinth with a jade ring under the glider.
    const plinth = new Mesh(new CylinderGeometry(0.26, 0.32, RAIL_Y - FLOOR_Y - 0.06, 48), new MeshStandardMaterial({ color: '#efe6d6', roughness: 0.7 }));
    plinth.position.set(0, (RAIL_Y - 0.06 + FLOOR_Y) / 2, -0.08);
    const ring = new Mesh(new TorusGeometry(0.3, 0.006, 8, 96), new MeshBasicMaterial({ color: new Color('#1fb58f').multiplyScalar(1.8), toneMapped: false }));
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, RAIL_Y - 0.055, -0.08);
    glow(ring);
    this.monumentProps.add(plinth, ring);
  }

  // ------------------------------------------------------------------ post

  private setupPost(): void {
    const size = this.renderer.getDrawingBufferSize(new Vector2());
    const rt = new WebGLRenderTarget(size.x, size.y, { type: HalfFloatType, samples: 4 });
    this.bloomComposer = new EffectComposer(this.renderer);
    this.bloomComposer.renderToScreen = false;
    this.bloomComposer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new Vector2(size.x / 2, size.y / 2), 0.85, 0.4, 0);
    this.bloomComposer.addPass(this.bloomPass);
    this.finalComposer = new EffectComposer(this.renderer, rt);
    this.finalComposer.addPass(new RenderPass(this.scene, this.camera));
    const mix = new ShaderPass(
      new ShaderMaterial({
        uniforms: { baseTexture: { value: null }, bloomTexture: { value: this.bloomComposer.renderTarget2.texture } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: MIX_FRAG,
      }),
      'baseTexture',
    );
    mix.needsSwap = true;
    this.finalComposer.addPass(mix);
    this.finalComposer.addPass(new OutputPass());
  }

  // ------------------------------------------------------------------ public API

  setTheme(id: ThemeId): void {
    const t = THEMES[id];
    this.theme = t;
    const set = (l: DirectionalLight, d: ThemeDef['key']): void => {
      l.color.set(d.color);
      l.intensity = d.intensity;
      l.position.set(...d.dir);
      l.target.position.set(0, 0, 0);
    };
    set(this.key, t.key);
    set(this.rim, t.rim);
    set(this.fill, t.fill);
    this.hemi.color.set(t.hemi.sky);
    this.hemi.groundColor.set(t.hemi.ground);
    this.hemi.intensity = t.hemi.intensity;
    this.scene.environmentIntensity = t.env;
    this.renderer.toneMappingExposure = t.exposure;
    this.scene.fog = new FogExp2(t.fog.color, t.fog.density);
    const u = (this.sky.material as ShaderMaterial).uniforms;
    u.uMode!.value = id === 'monument' ? 1 : 0;
    const [a0, a1, a2] = THEMES.atelier.sky;
    u.uA0!.value.set(a0);
    u.uA1!.value.set(a1);
    u.uA2!.value.set(a2);
    const [b0, b1, b2, b3] = THEMES.monument.sky;
    u.uB0!.value.set(b0);
    u.uB1!.value.set(b1);
    u.uB2!.value.set(b2);
    u.uB3!.value.set(b3);
    (this.sky.material as ShaderMaterial).fog = false;
    const floorMat = this.floor.material as MeshStandardMaterial;
    floorMat.color.set(id === 'monument' ? '#7d6491' : '#0d1626');
    floorMat.roughness = id === 'monument' ? 0.92 : 0.8;
    (this.grid.material as LineBasicMaterial).color.set(id === 'monument' ? '#fbe1bc' : '#2d6cdf');
    (this.grid.material as LineBasicMaterial).opacity = id === 'monument' ? 0.2 : 0.25;
    this.grid.visible = id === 'monument';
    this.atelierProps.visible = id === 'atelier';
    this.monumentProps.visible = id === 'monument';
    (this.shadow.material as MeshBasicMaterial).opacity = id === 'monument' ? 0.4 : 0.75;
    (this.shadow.material as MeshBasicMaterial).color.set(id === 'monument' ? '#4a3a5a' : '#05070c');
    this.applyBloom();
  }

  /** Draws the glider silhouette (XZ projection of its triangles) into the contact-shadow texture. */
  setShadowFromTriangles(tris: Float32Array[]): void {
    const c = this.shadowCanvas;
    const g = c.getContext('2d');
    if (!g) return;
    const S = c.width;
    const span = 2.4;
    const toPx = (x: number, z: number): [number, number] => [(x / span + 0.5) * S, (-z / span + 0.5) * S];
    const tmp = document.createElement('canvas');
    tmp.width = tmp.height = S;
    const tg = tmp.getContext('2d')!;
    tg.fillStyle = '#ffffff';
    tg.beginPath();
    for (const pos of tris) {
      for (let i = 0; i + 8 < pos.length; i += 9) {
        const a = toPx(pos[i]!, pos[i + 2]!);
        const b = toPx(pos[i + 3]!, pos[i + 5]!);
        const d = toPx(pos[i + 6]!, pos[i + 8]!);
        tg.moveTo(a[0], a[1]);
        tg.lineTo(b[0], b[1]);
        tg.lineTo(d[0], d[1]);
        tg.closePath();
      }
    }
    tg.fill();
    g.clearRect(0, 0, S, S);
    // Soft blur via an off-canvas shadow (works without ctx.filter support).
    g.save();
    g.shadowColor = 'rgba(255,255,255,0.9)';
    g.shadowBlur = 10;
    g.shadowOffsetX = S;
    g.translate(-S, 0);
    g.drawImage(tmp, 0, 0);
    g.restore();
    g.save();
    g.globalAlpha = 0.35;
    g.shadowColor = 'rgba(255,255,255,0.6)';
    g.shadowBlur = 26;
    g.shadowOffsetX = S;
    g.translate(-S, 0);
    g.drawImage(tmp, 0, 0);
    g.restore();
    // Convert luminance to alpha.
    const img = g.getImageData(0, 0, S, S);
    for (let i = 0; i < img.data.length; i += 4) {
      const a = img.data[i + 3]! * (img.data[i]! / 255);
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = a;
    }
    g.putImageData(img, 0, 0);
    this.shadowTex.needsUpdate = true;
  }

  /** Keeps the contact shadow under the glider (yaw follows it; fades with altitude in flight). */
  followShadow(x: number, z: number, yaw: number, lift: number, alpha = 1): void {
    this.shadow.position.x = x;
    this.shadow.position.z = z;
    this.shadow.rotation.z = yaw;
    const s = 1 + lift * 0.6;
    this.shadow.scale.set(s, s, 1);
    const base = this.theme.id === 'monument' ? 0.4 : 0.75;
    (this.shadow.material as MeshBasicMaterial).opacity = base * alpha;
  }

  setLeftInset(px: number): void {
    this.leftInset = px;
    this.resize();
  }

  setZoom(f: number): void {
    this.zoomTarget = f;
  }

  /** Exploded view framing: ~38 % camera pullback plus a slightly wider FOV (eased). */
  setExploded(on: boolean): void {
    this.exploded = on;
    this.zoomTarget = on ? EXPLODE_PULLBACK : 1;
  }

  // ------------------------------------------------------------------ 4-beat camera

  /** Switches the camera beat. Entering a scripted beat from the workbench saves the orbit pose. */
  setBeat(beat: CameraBeat, opts: { crashed?: boolean; snap?: boolean } = {}): void {
    if (beat === this.beat) {
      if (opts.snap) this.snapNext = true;
      return;
    }
    if (this.beat === 'workbench') {
      this.savedPos.copy(this.camera.position);
      this.savedTarget.copy(this.controls.target);
      this.camPos.snap(this.camera.position);
      this.camLook.snap(this.controls.target);
    }
    this.beat = beat;
    this.landedCrash = !!opts.crashed;
    this.controls.enabled = beat === 'workbench' && !this.frozen;
    if (opts.snap) this.snapNext = true;
    this.applyBloom();
  }

  /** Theme bloom, ~20 % softer for the Atelier chase so gate rings stay crisp around the ivory plane. */
  private applyBloom(): void {
    if (!this.bloomPass) return;
    const t = this.theme;
    const chase = t.id === 'atelier' && (this.beat === 'charging' || this.beat === 'flying' || this.beat === 'landed');
    this.bloomPass.strength = t.bloom.strength * (chase ? 0.8 : 1);
    this.bloomPass.radius = t.bloom.radius;
    this.bloomPass.threshold = t.bloom.threshold;
  }

  /** Per-frame glider pose for the scripted beats. */
  setFlightFocus(pos: Vector3, vel: Vector3, yaw: number, roll: number): void {
    this.focus.copy(pos);
    if (vel.lengthSq() > 1e-6) this.focusVel.copy(vel);
    this.focusYaw = yaw;
    this.focusRoll = roll;
  }

  private directCamera(t: number, dt: number, reduceMotion: boolean): void {
    const f = this.focus;
    const pos = new Vector3();
    const look = new Vector3();
    let omega = 4;
    switch (this.beat) {
      case 'charging':
        pos.set(1.02, -0.06, 0.62);
        look.set(0, -0.1, 0.2);
        omega = 7;
        this.fovTarget = 40;
        break;
      case 'flying': {
        const c = Math.cos(this.focusYaw);
        const s = Math.sin(this.focusYaw);
        // High three-quarter chase, wide enough that the lens passes outside every gate ring and arch.
        const ox = 1.05;
        const oy = 0.55;
        const oz = -1.9;
        pos.set(f.x + ox * c + oz * s, f.y + oy, f.z - ox * s + oz * c);
        look.copy(f).addScaledVector(this.focusVel, 0.3);
        look.y += 0.04;
        omega = 4;
        this.fovTarget = 48;
        break;
      }
      case 'landed':
        if (this.landedCrash) pos.set(f.x + 1.7, f.y + 1.05, f.z - 1.5);
        else pos.set(f.x + 1.35, f.y + 0.42, f.z + 1.4);
        pos.y = Math.max(pos.y, FLOOR_Y + 0.25);
        look.copy(f);
        omega = 2.4;
        this.fovTarget = 38;
        break;
      case 'returning':
        pos.copy(this.savedPos);
        look.copy(this.savedTarget);
        omega = 4.5;
        this.fovTarget = WORKBENCH_FOV + (this.exploded ? EXPLODE_FOV_ADD : 0);
        break;
      case 'workbench':
        return;
    }
    if (this.snapNext || reduceMotion) {
      this.camPos.snap(pos);
      this.camLook.snap(look);
    } else {
      this.camPos.step(pos, omega, dt);
      this.camLook.step(look, omega, dt);
    }
    this.camera.position.copy(this.camPos.x);
    if (this.beat === 'flying' || this.beat === 'landed') {
      // Never closer than 0.6 L to the glider (AC-4.3).
      const d = this.camera.position.clone().sub(f);
      const len = d.length();
      if (len < MIN_CAMERA_DIST) this.camera.position.copy(f).addScaledVector(d.normalize(), MIN_CAMERA_DIST);
      this.camera.position.y = Math.max(this.camera.position.y, FLOOR_Y + 0.08);
    }
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.camLook.x);
    if (this.beat === 'flying') this.camera.rotateZ(Math.max(-ROLL_LIMIT, Math.min(ROLL_LIMIT, -0.3 * this.focusRoll)));
    if (this.beat === 'charging') this.crackle(t);
    if (this.beat === 'returning' && this.camPos.x.distanceTo(this.savedPos) < 0.01 && this.camLook.x.distanceTo(this.savedTarget) < 0.01) {
      this.camera.position.copy(this.savedPos);
      this.controls.target.copy(this.savedTarget);
      this.beat = 'workbench';
      this.controls.enabled = !this.frozen;
      this.controls.update();
    }
    this.snapNext = false;
  }

  /** Tesla rail crackle while charging: bright cyan arcs from the rail to the glider. */
  private crackle(t: number): void {
    const slot = Math.floor(t * 28);
    if (slot === this.lastCharge) return;
    this.lastCharge = slot;
    const r = mulberry32((slot * 104729) >>> 0);
    const mon = this.theme.id === 'monument';
    const to = this.focus.clone().add(new Vector3((r() - 0.5) * 0.3, -0.03, (r() - 0.5) * 0.4));
    let from: Vector3;
    if (mon) {
      const a = r() * Math.PI * 2;
      from = new Vector3(Math.cos(a) * 0.3, RAIL_Y - 0.05, -0.08 + Math.sin(a) * 0.3);
    } else from = this.railPoints[Math.floor(r() * this.railPoints.length)]!.clone();
    this.arcs.spawn(from, to, mon ? '#7dffd8' : '#8fe3ff', t, slot, 0.005);
  }

  resize(): void {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    // Centre the glider in the free area right of the code card (visual-craft rule 12).
    const shift = w > 900 ? this.leftInset / 2 : 0;
    this.camera.setViewOffset(w, h, -shift, 0, w, h);
    this.camera.updateProjectionMatrix();
    const size = this.renderer.getDrawingBufferSize(new Vector2());
    this.bloomComposer?.setSize(size.x / this.renderer.getPixelRatio(), size.y / this.renderer.getPixelRatio());
    this.finalComposer?.setSize(size.x / this.renderer.getPixelRatio(), size.y / this.renderer.getPixelRatio());
  }

  get viewport(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  /** Per-frame: camera (orbit + explode dolly, or the scripted beat), stage arcs, gate shimmer, then render. */
  render(t: number, dt: number, reduceMotion: boolean): void {
    this.renderer.info.reset();
    if (this.beat === 'workbench') {
      // Critically damped camera dolly for the explode view.
      const w = 7;
      const x0 = this.zoom - this.zoomTarget;
      const e = Math.exp(-w * dt);
      const nx = (x0 + (this.zoomV + w * x0) * dt) * e;
      this.zoomV = (this.zoomV - w * (this.zoomV + w * x0) * dt) * e;
      const prev = this.zoom;
      this.zoom = reduceMotion || this.frozen ? this.zoomTarget : this.zoomTarget + nx;
      if (Math.abs(this.zoom - prev) > 1e-6) {
        const off = this.camera.position.clone().sub(this.controls.target);
        off.multiplyScalar(this.zoom / prev);
        this.camera.position.copy(this.controls.target).add(off);
      }
      this.fovTarget = WORKBENCH_FOV + (this.exploded ? EXPLODE_FOV_ADD : 0);
      this.controls.update();
    } else {
      this.directCamera(t, dt, reduceMotion);
    }
    const fovK = reduceMotion || this.frozen ? 1 : 1 - Math.exp(-4 * dt);
    if (Math.abs(this.camera.fov - this.fovTarget) > 1e-3) {
      this.camera.fov += (this.fovTarget - this.camera.fov) * fovK;
      this.camera.updateProjectionMatrix();
    }

    if (this.atelierProps.visible) {
      const slot = Math.floor(t * 5);
      if (slot !== this.lastArc) {
        this.lastArc = slot;
        const r = mulberry32((slot * 7919) >>> 0);
        if (r() > 0.25) {
          const p = this.railPoints[Math.floor(r() * this.railPoints.length)]!;
          const from = this.coilTop.clone().add(new Vector3((r() - 0.5) * 0.08, 0.01, (r() - 0.5) * 0.08));
          this.arcs.spawn(from, p, '#6fd0ff', t, slot, 0.003);
        }
      }
      for (const g of this.gateRings) (g.material as MeshBasicMaterial).color.setRGB(1.6, 1.25, 0.7).multiplyScalar(0.8 + 0.2 * Math.sin(t * 2.0));
    }
    this.arcs.update(t, this.camera);

    if (this.bloomComposer && this.finalComposer) {
      this.renderBloom();
      this.finalComposer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private renderBloom(): void {
    const fog = this.scene.fog;
    this.scene.fog = null;
    this.scene.traverse((o) => {
      if (this.bloomLayers.test(o.layers)) return;
      const anyO = o as Object3D & { material?: Material | Material[]; isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
      if (!anyO.material) return;
      this.stash.set(o, anyO.material);
      if (anyO.isPoints) anyO.material = this.darkPoints;
      else if (anyO.isLine) anyO.material = this.darkLine;
      else if ((o as Sprite).isSprite) o.visible = false;
      else anyO.material = this.darkMat;
    });
    this.bloomComposer!.render();
    for (const [o, m] of this.stash) {
      (o as Object3D & { material: Material | Material[] }).material = m;
      if ((o as Sprite).isSprite) o.visible = true;
    }
    this.stash.clear();
    this.scene.fog = fog;
  }

  /** Renderer statistics (draw calls, triangles) of the last frame. */
  get info(): { calls: number; triangles: number } {
    return { calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles };
  }
}

