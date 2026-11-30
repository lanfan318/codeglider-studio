// Dual-theme workbench stage: renderer, camera, light rigs, sky dome, props, contact shadow and selective
// bloom. Theme A `atelier` (brass Tesla rail, tuning-fork gates, Da Vinci compass rings) and theme B
// `monument` (indigo-to-coral sky, pastel arches, ivory plinth). Rules: visual-craft.md 8-12, 16.
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DynamicDrawUsage,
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
  Points,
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
import { getStageRealm, type StageRealmId } from './stageRealms';
import { THEMES, type ThemeDef, type ThemeId } from './themes';
import { ArcPool, BLOOM_LAYER } from './vfx';
import './rebirthSky.css';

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
// Film framing fitted to the nose, tail and wing tips of the white glider in the 16:9 end frame.
const REBIRTH_CAMERA = new Vector3(1.66, 0.637, 2.214);
const REBIRTH_TARGET = new Vector3(0.29, 0.117, 0.194);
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
  grad.addColorStop(0.32, '#ffffff');
  grad.addColorStop(1, '#000000');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  return new CanvasTexture(c);
}

/** Subtle brass wind-tunnel compass inlay painted onto the Atelier floor. */
function atelierFloorTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  const cx = 512;
  const cy = 512;
  const bg = g.createRadialGradient(cx, cy, 20, cx, cy, 512);
  bg.addColorStop(0, '#13223b');
  bg.addColorStop(0.45, '#0c1629');
  bg.addColorStop(1, '#070e1c');
  g.fillStyle = bg;
  g.fillRect(0, 0, 1024, 1024);

  g.strokeStyle = 'rgba(208, 168, 78, 0.22)';
  g.lineWidth = 1.4;
  for (const r of [64, 128, 204, 290, 386]) {
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.stroke();
  }
  g.strokeStyle = 'rgba(130, 185, 255, 0.11)';
  g.lineWidth = 1;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r0 = i % 2 === 0 ? 64 : 128;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    g.lineTo(cx + Math.cos(a) * 386, cy + Math.sin(a) * 386);
    g.stroke();
  }
  // Fine degree ticks on the outer calibration ring.
  g.strokeStyle = 'rgba(230, 188, 96, 0.26)';
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const len = i % 6 === 0 ? 14 : 6;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * (290 - len), cy + Math.sin(a) * (290 - len));
    g.lineTo(cx + Math.cos(a) * 290, cy + Math.sin(a) * 290);
    g.stroke();
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/** Soft circular bokeh dot for atmospheric dust motes. */
function moteTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 1, 32, 32, 31);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,248,232,0.75)');
  grad.addColorStop(0.7, 'rgba(255,236,204,0.18)');
  grad.addColorStop(1, 'rgba(255,236,204,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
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
  uniform float uTime;
  uniform vec3 uA0; uniform vec3 uA1; uniform vec3 uA2;
  uniform vec3 uB0; uniform vec3 uB1; uniform vec3 uB2; uniform vec3 uB3;
  uniform vec3 uBrass; uniform vec3 uCenter;
  varying vec3 vDir;

  float ring(float x, float r, float w) { return smoothstep(w, 0.0, abs(x - r)); }
  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      s += a * vnoise(p);
      p = p * 2.03 + vec2(11.3, 7.1);
      a *= 0.5;
    }
    return s;
  }

  void main() {
    vec3 d = normalize(vDir);

    // ---- Theme A: Prussian observatory dome + soft nebula haze + subtle stars + Da Vinci astrolabe.
    vec3 c = normalize(uCenter);
    float th = acos(clamp(dot(d, c), -1.0, 1.0));
    vec3 u = normalize(cross(c, vec3(0.0, 1.0, 0.0)));
    vec3 v = cross(u, c);
    float ph = atan(dot(d, v), dot(d, u));
    vec3 a = mix(uA2, uA1, smoothstep(0.0, 0.72, th));
    a = mix(a, uA0, smoothstep(0.55, 1.55, th));
    // Subtle celestial mist & golden horizon glow.
    vec2 skyUv = vec2(atan(d.x, d.z) * 1.4, d.y * 3.2);
    float neb = fbm(skyUv + vec2(0.04 * sin(uTime * 0.08), 0.0));
    a += mix(vec3(0.05, 0.12, 0.25), vec3(0.18, 0.14, 0.08), smoothstep(0.45, 0.8, neb)) * smoothstep(-0.1, 0.55, d.y) * 0.28;
    float horizonWarm = exp(-abs(d.y + 0.04) * 11.0) * 0.14;
    a += vec3(0.45, 0.34, 0.18) * horizonWarm;
    // Delicate pinpoint stars in upper dome.
    vec2 starGrid = floor(vec2(atan(d.x, d.z) * 42.0, asin(clamp(d.y, -1.0, 1.0)) * 42.0));
    vec2 starLocal = fract(vec2(atan(d.x, d.z) * 42.0, asin(clamp(d.y, -1.0, 1.0)) * 42.0)) - 0.5;
    float starRnd = hash21(starGrid);
    float starMask = step(0.955, starRnd) * smoothstep(0.02, 0.28, d.y);
    float twinkle = 0.65 + 0.35 * sin(uTime * (1.2 + starRnd * 3.0) + starRnd * 31.4);
    float starDot = smoothstep(0.22, 0.02, length(starLocal)) * starMask * twinkle;
    a += mix(vec3(0.75, 0.88, 1.0), vec3(1.0, 0.9, 0.68), fract(starRnd * 17.3)) * starDot * 0.65;
    // Understated astrolabe hairlines.
    float lines = 0.0;
    lines += ring(th, 0.16, 0.0014) + ring(th, 0.29, 0.0012) + ring(th, 0.305, 0.0008);
    lines += ring(th, 0.46, 0.0013) + ring(th, 0.64, 0.0016) * 0.75 + ring(th, 0.88, 0.0014) * 0.5;
    float spokes = smoothstep(0.988, 1.0, cos(ph * 12.0)) * smoothstep(0.14, 0.22, th) * smoothstep(0.66, 0.48, th);
    float ticks = smoothstep(0.94, 1.0, cos(ph * 72.0)) * smoothstep(0.615, 0.635, th) * smoothstep(0.665, 0.645, th);
    float diag = smoothstep(0.002, 0.0, abs(dot(d, normalize(u + v)))) * smoothstep(0.88, 0.32, th);
    diag += smoothstep(0.002, 0.0, abs(dot(d, normalize(u - v)))) * smoothstep(0.88, 0.32, th);
    vec3 colA = a + uBrass * (lines * 0.15 + spokes * 0.08 + ticks * 0.12 + diag * 0.05);

    // ---- Theme B: Monument Valley twilight — pastel clouds, soft sunlit mist, distant mountain ridges.
    float h = d.y;
    vec3 below = mix(uB1, uB2, 0.46);
    vec3 b = mix(below, uB3, smoothstep(-0.32, -0.05, h));
    b = mix(b, uB2, smoothstep(-0.04, 0.04, h));
    b = mix(b, uB1, smoothstep(0.04, 0.24, h));
    b = mix(b, uB0, smoothstep(0.20, 0.65, h));
    // Layered dreamy clouds above the horizon.
    float az = atan(d.x, -d.z);
    vec2 cloudUv = vec2(az * 1.9 + uTime * 0.008, h * 9.0);
    float cl = fbm(cloudUv);
    float cloudBand = smoothstep(0.01, 0.12, h) * smoothstep(0.46, 0.18, h);
    float cloudShape = smoothstep(0.46, 0.78, cl) * cloudBand;
    vec3 cloudCol = mix(vec3(0.99, 0.85, 0.76), vec3(0.96, 0.91, 0.95), smoothstep(0.06, 0.28, h));
    b = mix(b, cloudCol, cloudShape * 0.36);
    // Soft sun halo & crescent disk.
    vec3 sunDir = normalize(vec3(0.52, 0.13, -1.0));
    float sDot = max(0.0, dot(d, sunDir));
    float sunDisk = smoothstep(0.9978, 0.9988, sDot) * 0.95;
    float sunGlow = pow(sDot, 28.0) * 0.35 + pow(sDot, 5.0) * 0.14;
    b += vec3(1.0, 0.9, 0.74) * (sunDisk + sunGlow);
    // Distant silhouetted mesa ridges along the horizon for depth.
    float ridge1 = 0.018 + 0.032 * fbm(vec2(az * 2.6 + 1.4, 0.5));
    float ridge2 = -0.005 + 0.022 * fbm(vec2(az * 4.4 + 6.2, 1.8));
    float m1 = smoothstep(ridge1 + 0.004, ridge1 - 0.003, h) * smoothstep(-0.14, -0.02, h);
    float m2 = smoothstep(ridge2 + 0.004, ridge2 - 0.003, h) * smoothstep(-0.16, -0.03, h);
    b = mix(b, mix(uB1, uB2, 0.32), m1 * 0.34);
    b = mix(b, mix(uB0, uB1, 0.55), m2 * 0.42);
    // Delicate upper-sky twilight stars.
    float monStar = starDot * smoothstep(0.24, 0.55, h) * 0.32;
    vec3 colB = b + vec3(1.0, 0.95, 0.88) * monStar;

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
  private readonly atelierFloorTex: CanvasTexture;
  private readonly grid: LineSegments;
  private readonly motes: Points;
  private readonly motePos: Float32Array;
  private readonly moteBase: { x: number; y: number; z: number; sp: number; ph: number }[] = [];
  private readonly atelierProps = new Group();
  private readonly monumentProps = new Group();
  private monumentBgMesh: Mesh | null = null;
  private realm: StageRealmId | null = null;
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
  private widgetMode = false;
  private rebirthSky: 'film' | 'preview' | null = null;
  private zoom = 1;
  private zoomTarget = 1;
  private zoomV = 0;
  private shakeLeft = 0;
  private shakeDur = 0.8;
  private shakeAmp = 0;
  private readonly shakeOffset = new Vector3();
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
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: opts.freeze });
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
          uTime: { value: 0 },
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

    // Floor + CAD grid (brass compass inlay in atelier; serene architectural lattice in monument).
    this.atelierFloorTex = atelierFloorTexture();
    this.floor = new Mesh(new CircleGeometry(14, 96), new MeshStandardMaterial({ color: '#ffffff', map: this.atelierFloorTex, roughness: 0.78, metalness: 0.18, transparent: true, alphaMap: radialAlpha() }));
    this.floor.renderOrder = -1;
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.y = FLOOR_Y;
    this.scene.add(this.floor);
    const gridPts: number[] = [];
    for (let i = -16; i <= 16; i++) {
      gridPts.push(i * 0.42, 0, -6.72, i * 0.42, 0, 6.72, -6.72, 0, i * 0.42, 6.72, 0, i * 0.42);
    }
    const gridGeo = new BufferGeometry();
    gridGeo.setAttribute('position', new BufferAttribute(new Float32Array(gridPts), 3));
    this.grid = new LineSegments(gridGeo, new LineBasicMaterial({ color: '#fbe1bc', transparent: true, opacity: 0.14 }));
    this.grid.position.y = FLOOR_Y + 0.001;
    this.scene.add(this.grid);

    // Atmospheric drifting wind-tunnel motes (soft bokeh dots, deterministic in time).
    const moteCount = 130;
    this.motePos = new Float32Array(moteCount * 3);
    const mrng = mulberry32(4242);
    for (let i = 0; i < moteCount; i++) {
      this.moteBase.push({
        x: (mrng() - 0.5) * 7.6,
        y: FLOOR_Y + 0.15 + mrng() * 2.5,
        z: -4.2 + mrng() * 7.2,
        sp: 0.18 + mrng() * 0.28,
        ph: mrng() * Math.PI * 2,
      });
    }
    const moteGeo = new BufferGeometry();
    moteGeo.setAttribute('position', new BufferAttribute(this.motePos, 3).setUsage(DynamicDrawUsage));
    this.motes = new Points(
      moteGeo,
      new PointsMaterial({
        map: moteTexture(),
        color: '#ffe0a8',
        size: 0.042,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
        blending: AdditiveBlending,
        sizeAttenuation: true,
      }),
    );
    this.motes.frustumCulled = false;
    this.scene.add(this.motes);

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
    // Two distant tuning-fork ring gates with delicate golden filaments.
    const gateDefs: [Vector3, number, number][] = [
      [new Vector3(-6.2, -0.02, -4.8), 0.68, 0.91],
      [new Vector3(-4.0, 0.08, -10.2), 0.78, 0.45],
    ];
    for (const [pos, r, yaw] of gateDefs) {
      const g = new Group();
      const ring = new Mesh(new TorusGeometry(r, 0.026, 16, 96), brass);
      const inner = new Mesh(new TorusGeometry(r - 0.038, 0.0045, 8, 128), new MeshBasicMaterial({ color: new Color('#ffcf7a').multiplyScalar(1.18), toneMapped: false }));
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
    const colors = ['#e99282', '#a084cc', '#f3bf7d', '#6d9ad6', '#e67d9a', '#6cc5b5'];
    const cream = '#f7e9d8';
    const colored = (g: BufferGeometry, hex: string): BufferGeometry => {
      const c = new Color(hex);
      const n = g.attributes.position!.count;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
      g.setAttribute('color', new BufferAttribute(col, 3));
      return g.index ? g.toNonIndexed() : g;
    };
    const arch = (x: number, z: number, w: number, h: number, yaw: number, hex: string): void => {
      const pillarW = w * 0.2;
      const geos: [BufferGeometry, string][] = [];
      for (const s of [-1, 1]) {
        const p = new BoxGeometry(pillarW, h, pillarW);
        p.translate((s * (w - pillarW)) / 2, FLOOR_Y + h / 2, 0);
        geos.push([p, hex]);
        // Stepped plinth base under each pillar.
        const base = new BoxGeometry(pillarW * 1.45, 0.14, pillarW * 1.45);
        base.translate((s * (w - pillarW)) / 2, FLOOR_Y + 0.07, 0);
        geos.push([base, cream]);
      }
      const top = new TorusGeometry((w - pillarW) / 2, pillarW / 2, 8, 28, Math.PI);
      top.translate(0, FLOOR_Y + h, 0);
      geos.push([top, hex]);
      const cap = new BoxGeometry(w * 1.14, pillarW * 0.42, pillarW * 1.25);
      cap.translate(0, FLOOR_Y + h + (w - pillarW) / 2 + pillarW * 0.44, 0);
      geos.push([cap, cream]);
      // Spire finial centered atop the arch.
      const finial = new CylinderGeometry(0, pillarW * 0.55, pillarW * 1.6, 4);
      finial.rotateY(Math.PI / 4);
      finial.translate(0, FLOOR_Y + h + (w - pillarW) / 2 + pillarW * 1.45, 0);
      geos.push([finial, hex]);
      const m = new Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
      for (const [g, colHex] of geos) {
        g.applyMatrix4(m);
        parts.push(colored(g, colHex));
      }
    };
    const defs: [number, number, number, number, number][] = [
      [2.6, -5.8, 1.25, 1.65, -0.38],
      [-2.9, -7.4, 1.6, 2.3, 0.3],
      [0.7, -9.8, 2.1, 3.1, 0.12],
      [4.9, -9.2, 1.45, 2.05, -0.55],
      [-5.3, -10.6, 1.95, 2.75, 0.48],
    ];
    defs.forEach(([x, z, w, h, yaw], i) => arch(x, z, w, h, yaw, colors[i % colors.length]!));
    // Sculpted stepped ziggurat towers & pyramid-capped obelisks.
    for (let i = 0; i < 8; i++) {
      const w = 0.34 + rng() * 0.44;
      const h = 1.0 + rng() * 2.8;
      const tx = -7.2 + rng() * 14.4;
      const tz = -7.6 - rng() * 6.5;
      const colHex = colors[(i + 2) % colors.length]!;
      const body = new BoxGeometry(w, h, w);
      body.translate(tx, FLOOR_Y + h / 2, tz);
      parts.push(colored(body, colHex));
      const collar = new BoxGeometry(w * 1.18, 0.1, w * 1.18);
      collar.translate(tx, FLOOR_Y + h * 0.72, tz);
      parts.push(colored(collar, cream));
      const spire = new CylinderGeometry(0, w * 0.68, w * 1.05, 4);
      spire.rotateY(Math.PI / 4);
      spire.translate(tx, FLOOR_Y + h + w * 0.52, tz);
      parts.push(colored(spire, colors[(i + 4) % colors.length]!));
    }
    const mesh = new Mesh(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))!, new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.02, flatShading: true }));
    this.monumentBgMesh = mesh;
    this.monumentProps.add(mesh);

    // Sculpted 3-tier Monument Valley ivory plinth with delicate jade inlay ring.
    const plinthH = RAIL_Y - FLOOR_Y - 0.06;
    const stoneIvory = new MeshStandardMaterial({ color: '#f3ebdd', roughness: 0.72, metalness: 0.04 });
    const stoneTrim = new MeshStandardMaterial({ color: '#e4d5be', roughness: 0.78, metalness: 0.04 });
    const tier1 = new Mesh(new CylinderGeometry(0.36, 0.41, plinthH * 0.28, 32), stoneTrim);
    tier1.position.set(0, FLOOR_Y + plinthH * 0.14, -0.08);
    const tier2 = new Mesh(new CylinderGeometry(0.28, 0.33, plinthH * 0.44, 32), stoneIvory);
    tier2.position.set(0, FLOOR_Y + plinthH * 0.5, -0.08);
    const tier3 = new Mesh(new CylinderGeometry(0.25, 0.27, plinthH * 0.28, 32), stoneTrim);
    tier3.position.set(0, FLOOR_Y + plinthH * 0.86, -0.08);
    const jadeBand = new Mesh(new TorusGeometry(0.268, 0.0045, 10, 96), new MeshBasicMaterial({ color: new Color('#1fb58f').multiplyScalar(1.25), toneMapped: false }));
    jadeBand.rotation.x = Math.PI / 2;
    jadeBand.position.set(0, FLOOR_Y + plinthH * 0.72, -0.08);
    const haloRing = new Mesh(new TorusGeometry(0.34, 0.0032, 8, 96), new MeshBasicMaterial({ color: new Color('#7ce8c8').multiplyScalar(1.1), transparent: true, opacity: 0.75, toneMapped: false }));
    haloRing.rotation.x = Math.PI / 2;
    haloRing.position.set(0, RAIL_Y - 0.055, -0.08);
    glow(jadeBand);
    glow(haloRing);
    this.monumentProps.add(tier1, tier2, tier3, jadeBand, haloRing);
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
    this.theme = THEMES[id];
    this.applyThemeAndRealm();
  }

  /** Switches the active Flight Academy Stage Realm (1..6), or null for Open Lab / Showroom default backdrop. */
  setRealm(step: StageRealmId | null): void {
    if (this.realm === step) return;
    this.realm = step;
    this.applyThemeAndRealm();
  }

  /** Use the clear-sky film plate behind the live model at the end of the prologue. */
  setRebirthSky(mode: 'film' | 'preview' | null): void {
    if (this.rebirthSky === mode) return;
    const leavingFilm = this.isRebirthFilm;
    this.rebirthSky = mode;
    if (mode) this.container.dataset.rebirthSky = mode;
    else delete this.container.dataset.rebirthSky;
    if (mode === 'film' || leavingFilm) {
      this.zoom = this.zoomTarget = 1;
      this.zoomV = 0;
      this.camera.position.copy(mode === 'film' ? REBIRTH_CAMERA : HERO_CAMERA);
      this.controls.target.copy(mode === 'film' ? REBIRTH_TARGET : HERO_TARGET);
      this.controls.update();
    }
    this.syncEnvVisibility();
    this.resize();
  }

  get isRebirthFilm(): boolean { return this.rebirthSky === 'film'; }

  private applyThemeAndRealm(): void {
    const t = this.theme;
    const id = t.id;
    const realmDef = getStageRealm(this.realm);
    const rp = realmDef ? realmDef.palettes[id] : null;
    const set = (l: DirectionalLight, d: ThemeDef['key'], colorOverride?: string): void => {
      l.color.set(colorOverride ?? d.color);
      l.intensity = d.intensity;
      l.position.set(...d.dir);
      l.target.position.set(0, 0, 0);
    };
    set(this.key, t.key, rp?.keyColor);
    set(this.rim, t.rim, rp?.rimColor);
    set(this.fill, t.fill);
    this.hemi.color.set(rp?.hemiSky ?? t.hemi.sky);
    this.hemi.groundColor.set(rp?.hemiGround ?? t.hemi.ground);
    this.hemi.intensity = t.hemi.intensity;
    this.scene.environmentIntensity = t.env;
    this.renderer.toneMappingExposure = t.exposure;
    const fogColor = rp?.fog.color ?? t.fog.color;
    const fogDensity = rp?.fog.density ?? t.fog.density;
    this.scene.fog = new FogExp2(fogColor, fogDensity);
    const u = (this.sky.material as ShaderMaterial).uniforms;
    u.uMode!.value = id === 'monument' ? 1 : 0;
    const [a0, a1, a2] = id === 'atelier' && rp ? rp.sky : THEMES.atelier.sky;
    u.uA0!.value.set(a0!);
    u.uA1!.value.set(a1!);
    u.uA2!.value.set(a2!);
    const [b0, b1, b2, b3] = id === 'monument' && rp ? rp.sky : THEMES.monument.sky;
    u.uB0!.value.set(b0!);
    u.uB1!.value.set(b1!);
    u.uB2!.value.set(b2!);
    u.uB3!.value.set(b3!);
    (this.sky.material as ShaderMaterial).fog = false;
    const floorMat = this.floor.material as MeshStandardMaterial;
    floorMat.map = id === 'monument' || rp ? null : this.atelierFloorTex;
    floorMat.color.set(rp ? rp.floorColor : id === 'monument' ? '#816896' : '#ffffff');
    floorMat.roughness = id === 'monument' ? 0.92 : 0.78;
    floorMat.needsUpdate = true;
    (this.grid.material as LineBasicMaterial).color.set(rp ? rp.gridColor : id === 'monument' ? '#fbe6c8' : '#2d6cdf');
    (this.grid.material as LineBasicMaterial).opacity = rp ? (id === 'monument' ? 0.2 : 0.24) : id === 'monument' ? 0.14 : 0.2;
    this.grid.visible = id === 'monument' || !!rp;
    const moteMat = this.motes.material as PointsMaterial;
    moteMat.color.set(rp ? rp.moteColor : id === 'monument' ? '#fff3dc' : '#ffdca2');
    moteMat.size = realmDef?.weather === 'snow' ? 0.052 : realmDef?.weather === 'embers' ? 0.056 : 0.044;
    moteMat.opacity = rp ? 0.65 : id === 'monument' ? 0.42 : 0.48;
    this.atelierProps.visible = id === 'atelier';
    this.monumentProps.visible = id === 'monument';
    if (this.monumentBgMesh) this.monumentBgMesh.visible = !rp;
    (this.shadow.material as MeshBasicMaterial).opacity = id === 'monument' ? 0.4 : 0.75;
    (this.shadow.material as MeshBasicMaterial).color.set(id === 'monument' ? '#4a3a5a' : '#05070c');
    this.syncEnvVisibility();
    this.applyBloom();
  }

  /** Hides skybox, floor, grid, motes, shadow, and launch plinth/rail when floating as a frameless 3D glider in Code Studio. */
  private syncEnvVisibility(): void {
    const w = this.widgetMode || this.rebirthSky !== null;
    const id = this.theme.id;
    const rp = getStageRealm(this.realm)?.palettes[id] ?? null;
    this.sky.visible = !w;
    this.floor.visible = !w;
    this.grid.visible = !w && (id === 'monument' || !!rp);
    this.motes.visible = !w;
    this.shadow.visible = !w;
    this.atelierProps.visible = !w && id === 'atelier';
    this.monumentProps.visible = !w && id === 'monument';
    if (this.monumentBgMesh) this.monumentBgMesh.visible = !w && id === 'monument' && !rp;
    this.scene.fog = w ? null : new FogExp2(rp?.fog.color ?? this.theme.fog.color, rp?.fog.density ?? this.theme.fog.density);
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

  get isWidgetMode(): boolean {
    return this.widgetMode;
  }

  /** Tightens framing and renders on a 100% transparent backdrop when floating in the top-right of Code Studio. */
  setWidgetMode(on: boolean): void {
    if (this.widgetMode !== on) this.arcs.clear();
    this.widgetMode = on;
    this.syncEnvVisibility();
    const baseZoom = on ? 0.64 : 1;
    this.zoomTarget = this.exploded ? baseZoom * EXPLODE_PULLBACK : baseZoom;
    this.resize();
  }

  setZoom(f: number): void {
    this.zoomTarget = f;
  }

  /** Exploded view framing: ~38 % camera pullback plus a slightly wider FOV (eased). */
  setExploded(on: boolean): void {
    this.exploded = on;
    const baseZoom = this.widgetMode ? 0.64 : 1;
    this.zoomTarget = on ? baseZoom * EXPLODE_PULLBACK : baseZoom;
  }

  /** Triggers a drift-free damped camera shake & optional crimson curse-lightning burst for story cutscenes. */
  triggerShake(amplitude = 0.05, duration = 1.0, crimsonBurst = false): void {
    if (this.frozen) return;
    this.shakeAmp = amplitude;
    this.shakeDur = Math.max(0.1, duration);
    this.shakeLeft = this.shakeDur;
    if (crimsonBurst) {
      const nowT = performance.now() / 1000;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const r = 0.55 + (i % 3) * 0.18;
        const from = new Vector3(Math.cos(a) * r, 0.52 + (i % 2) * 0.22, Math.sin(a) * r - 0.06);
        const to = new Vector3((Math.cos(a * 2.3) * 0.14), (i % 3 - 1) * 0.03, (Math.sin(a * 1.7) * 0.16) - 0.05);
        this.arcs.spawn(from, to, i % 3 === 0 ? '#ff9233' : '#ff2952', nowT, 19000 + i, 0.0068);
      }
    }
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
    // Match the film's 16:9 crop, including the contained frame on portrait phones.
    const aspectScale = this.camera.aspect / (16 / 9);
    this.camera.zoom = this.rebirthSky === 'film'
      ? 2.8 * (this.camera.aspect <= 0.75 ? aspectScale : Math.max(1, aspectScale))
      : 1;
    // Centre the glider in the free area right of the code card when full-screen; clear offset inside the floating widget.
    const shift = !this.widgetMode && w > 900 ? this.leftInset / 2 : 0;
    if (shift !== 0) this.camera.setViewOffset(w, h, -shift, 0, w, h);
    else this.camera.clearViewOffset();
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

    (this.sky.material as ShaderMaterial).uniforms.uTime!.value = reduceMotion ? 0 : t;
    // Per-realm atmospheric weather motion (embers rise, canyon wind races, glacier snow falls, thermals float, sparks jitter, stars orbit).
    const mt = reduceMotion ? 0 : t;
    const weather = getStageRealm(this.realm)?.weather ?? null;
    for (let i = 0; i < this.moteBase.length; i++) {
      const b = this.moteBase[i]!;
      let x = b.x + Math.cos(mt * 0.45 + b.ph) * 0.06;
      let y = b.y + Math.sin(mt * 0.7 + b.ph) * 0.08;
      let z = -4.2 + ((((b.z + 4.2 + mt * b.sp) % 7.2) + 7.2) % 7.2);
      if (weather === 'embers') {
        y = FLOOR_Y + 0.08 + ((((b.y - FLOOR_Y + mt * (0.45 + b.sp)) % 2.6) + 2.6) % 2.6);
        x = b.x + Math.sin(mt * 2.1 + b.ph) * 0.16;
      } else if (weather === 'wind') {
        z = -4.2 + ((((b.z + 4.2 - mt * (1.8 + b.sp * 3.0)) % 7.2) + 7.2) % 7.2);
        x = b.x + Math.sin(mt * 2.5 + b.ph) * 0.35;
      } else if (weather === 'snow') {
        y = FLOOR_Y + 0.08 + ((((b.y - FLOOR_Y - mt * (0.32 + b.sp * 0.6)) % 2.6) + 2.6) % 2.6);
        x = b.x + Math.sin(mt * 0.9 + b.ph) * 0.24;
      } else if (weather === 'clouds') {
        y = FLOOR_Y + 0.15 + ((((b.y - FLOOR_Y + mt * 0.22) % 2.6) + 2.6) % 2.6);
        x = b.x + Math.cos(mt * 0.5 + b.ph) * 0.18;
      } else if (weather === 'sparks') {
        x = b.x + Math.sin(mt * 9.5 + b.ph * 5) * 0.09;
        y = b.y + Math.cos(mt * 8.2 + b.ph * 3) * 0.1;
      } else if (weather === 'starlight') {
        const ang = mt * 0.14 + b.ph;
        const rad = Math.hypot(b.x, b.z) * 0.95;
        x = Math.cos(ang) * rad;
        z = Math.sin(ang) * rad;
        y = b.y + Math.sin(mt * 0.8 + b.ph) * 0.14;
      }
      this.motePos[i * 3] = x;
      this.motePos[i * 3 + 1] = y;
      this.motePos[i * 3 + 2] = z;
    }
    (this.motes.geometry.attributes.position as BufferAttribute).needsUpdate = true;

    if (this.atelierProps.visible) {
      const slot = Math.floor(t * 5);
      if (slot !== this.lastArc) {
        this.lastArc = slot;
        const r = mulberry32((slot * 7919) >>> 0);
        if (r() > 0.25) {
          const p = this.railPoints[Math.floor(r() * this.railPoints.length)]!;
          const from = this.coilTop.clone().add(new Vector3((r() - 0.5) * 0.08, 0.01, (r() - 0.5) * 0.08));
          this.arcs.spawn(from, p, '#6fd0ff', t, slot, 0.0026);
        }
      }
      for (const g of this.gateRings) (g.material as MeshBasicMaterial).color.setRGB(1.18, 0.92, 0.54).multiplyScalar(0.84 + 0.16 * Math.sin(t * 2.0));
    }
    this.arcs.update(t, this.camera);

    let shook = false;
    if (this.shakeLeft > 0 && !reduceMotion && !this.frozen) {
      this.shakeLeft = Math.max(0, this.shakeLeft - dt);
      const decay = Math.pow(this.shakeLeft / this.shakeDur, 1.5);
      const mag = this.shakeAmp * decay;
      this.shakeOffset.set(
        Math.sin(t * 53.1) * mag + Math.cos(t * 89.7) * mag * 0.45,
        Math.cos(t * 61.3) * mag * 0.85,
        Math.sin(t * 43.9) * mag * 0.5,
      );
      this.camera.position.add(this.shakeOffset);
      shook = true;
    }

    if (this.widgetMode || this.rebirthSky) {
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.render(this.scene, this.camera);
    } else if (this.bloomComposer && this.finalComposer) {
      this.renderer.setClearColor(0x000000, 1);
      this.renderBloom();
      this.finalComposer.render();
    } else {
      this.renderer.setClearColor(0x000000, 1);
      this.renderer.render(this.scene, this.camera);
    }

    if (shook) {
      this.camera.position.sub(this.shakeOffset);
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

