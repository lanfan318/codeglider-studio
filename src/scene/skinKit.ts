// Bespoke 3D Airframe Kits, Sculpted Nose Shields, Multi-Nozzle Propulsion & Volumetric Afterburner Plumes
// per ArtifactSkinId. Lives inside Assembler.root so every tier transforms silhouette, armor, nozzles,
// hovering bit-wings, and engine exhaust in Showroom, Lobby, Studio Widget, AND live flight.
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NormalBlending,
  OctahedronGeometry,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
  TorusGeometry,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import type { ArtifactSkinId } from '../progression/skins';
import type { ThemeId } from './themes';
import { BLOOM_LAYER, type FxAnchors } from './vfx';

function enableBloom(o: Object3D): void {
  o.layers.enable(BLOOM_LAYER);
}

/** Custom sculpted swept polygon plate extruded with crisp chamfered thickness. */
function makeWingBladeGeometry(pts: [number, number][], thickness: number): BufferGeometry {
  // pts: closed convex-ish 2D silhouette in (x, z) plane, centered vertically around y = 0.
  const n = pts.length;
  const h = thickness * 0.5;
  const pos: number[] = [];
  const idx: number[] = [];

  // Centroid for clean top/bottom fan
  let cx = 0;
  let cz = 0;
  for (const [x, z] of pts) {
    cx += x;
    cz += z;
  }
  cx /= n;
  cz /= n;

  // Top face: center = 0, ring = 1..n
  pos.push(cx, h * 1.15, cz);
  for (const [x, z] of pts) pos.push(x, h * 0.5, z);
  for (let i = 0; i < n; i++) {
    const a = 1 + i;
    const b = 1 + ((i + 1) % n);
    idx.push(0, b, a);
  }

  // Bottom face: center = n+1, ring = n+2..2n+1
  const botCenter = n + 1;
  pos.push(cx, -h * 1.15, cz);
  for (const [x, z] of pts) pos.push(x, -h * 0.5, z);
  for (let i = 0; i < n; i++) {
    const a = botCenter + 1 + i;
    const b = botCenter + 1 + ((i + 1) % n);
    idx.push(botCenter, a, b);
  }

  // Side walls
  for (let i = 0; i < n; i++) {
    const t0 = 1 + i;
    const t1 = 1 + ((i + 1) % n);
    const b0 = botCenter + 1 + i;
    const b1 = botCenter + 1 + ((i + 1) % n);
    idx.push(t0, t1, b1, t0, b1, b0);
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Tapered open-ended volumetric plasma afterburner cone along -Z with animated Mach shock diamonds. */
interface PlumeHandle {
  group: Group;
  uniforms: { uTime: { value: number }; uPower: { value: number } }[];
}

function createAfterburnerPlume(opts: {
  radius: number;
  length: number;
  coreColor: string;
  midColor: string;
  outerColor: string;
  diamonds: number;
  theme: ThemeId;
  disposables: { dispose(): void }[];
}): PlumeHandle {
  const group = new Group();
  const uniforms: { uTime: { value: number }; uPower: { value: number } }[] = [];
  const isLight = opts.theme === 'monument';

  // Build tapered cone oriented along -Z (apex at z = -length, base at z = 0).
  const mkCone = (rad: number, len: number): CylinderGeometry => {
    const g = new CylinderGeometry(0.001, rad, len, 20, 20, true);
    // Cylinder default runs +Y (top=0.001) to -Y (bot=rad). Rotate -90 deg around X so +Y -> -Z!
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, -len * 0.5);
    return g;
  };

  const vertexShader = /* glsl */ `
    varying vec2 vUv;
    varying vec3 vN;
    varying vec3 vV;
    uniform float uTime;
    uniform float uPower;
    void main() {
      vUv = uv;
      // uv.y = 0 at nozzle exit (z=0), uv.y = 1 at far tip (z=-len)
      vec3 p = position;
      float flutter = sin(uTime * 34.0 - uv.y * 18.0) * 0.06 * uv.y * uPower;
      float pulse = 1.0 + 0.08 * sin(uTime * 22.0 + uv.y * 12.0);
      p.x *= pulse + flutter;
      p.y *= pulse - flutter * 0.8;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      vN = normalize(normalMatrix * normal);
      vV = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }`;

  // 1) Solid-core plasma jet (NormalBlending on light Monument theme so it NEVER fades into bright sky!)
  const coreUni = {
    uTime: { value: 0 },
    uPower: { value: 1 },
    uCore: { value: new Color(opts.coreColor) },
    uMid: { value: new Color(opts.midColor) },
    uOuter: { value: new Color(opts.outerColor) },
    uDiamonds: { value: opts.diamonds },
    uLightBg: { value: isLight ? 1 : 0 },
  };
  const coreMat = new ShaderMaterial({
    uniforms: coreUni,
    vertexShader,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uPower;
      uniform vec3 uCore;
      uniform vec3 uMid;
      uniform vec3 uOuter;
      uniform float uDiamonds;
      uniform float uLightBg;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float u = vUv.y; // 0 at nozzle -> 1 at tip
        float fadeOut = pow(max(0.0, 1.0 - u), 1.35) * smoothstep(0.0, 0.06, u);
        float rim = pow(clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 0.72);
        // Mach shock diamonds pulsing downstream
        float wave = 0.5 + 0.5 * sin(u * uDiamonds * 6.28318 - uTime * 26.0);
        float diamond = pow(wave, 3.2) * (1.0 - u * 0.7);
        float streak = 0.82 + 0.18 * sin(vUv.x * 25.13 + uTime * 16.0 - u * 14.0);
        vec3 col = mix(uCore, uMid, smoothstep(0.06, 0.42, u));
        col = mix(col, uOuter, smoothstep(0.38, 0.92, u));
        col = mix(col, uCore * 1.12, diamond * 0.55);
        float alpha = fadeOut * (0.42 + 0.58 * rim) * streak * mix(0.84, 0.94, uLightBg) * uPower;
        gl_FragColor = vec4(col * mix(0.96, 1.04, uLightBg), clamp(alpha, 0.0, 0.92));
      }`,
    transparent: true,
    depthWrite: false,
    blending: isLight ? NormalBlending : AdditiveBlending,
    side: DoubleSide,
    toneMapped: false,
  });
  const coreGeo = mkCone(opts.radius * 0.72, opts.length * 0.88);
  const coreMesh = new Mesh(coreGeo, coreMat);
  coreMesh.renderOrder = 6;
  group.add(coreMesh);
  uniforms.push(coreUni);
  opts.disposables.push(coreGeo, coreMat);

  // 2) Outer radiant plasma sheath (rich colored bloom halo without white-out blowout)
  const sheathUni = {
    uTime: { value: 0 },
    uPower: { value: 1 },
    uMid: { value: new Color(opts.midColor) },
    uOuter: { value: new Color(opts.outerColor) },
    uLightBg: { value: isLight ? 1 : 0 },
  };
  const sheathMat = new ShaderMaterial({
    uniforms: sheathUni,
    vertexShader,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uPower;
      uniform vec3 uMid;
      uniform vec3 uOuter;
      uniform float uLightBg;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float u = vUv.y;
        float fadeOut = pow(max(0.0, 1.0 - u), 1.55) * smoothstep(0.0, 0.05, u);
        float facing = pow(clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 1.15);
        float ripple = 0.78 + 0.22 * sin(u * 24.0 - uTime * 32.0 + vUv.x * 12.56);
        vec3 col = mix(uMid, uOuter, smoothstep(0.08, 0.88, u));
        float alpha = fadeOut * facing * ripple * mix(0.46, 0.36, uLightBg) * uPower;
        gl_FragColor = vec4(col * mix(1.05, 1.02, uLightBg), alpha);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    toneMapped: false,
  });
  const sheathGeo = mkCone(opts.radius * 1.14, opts.length);
  const sheathMesh = new Mesh(sheathGeo, sheathMat);
  sheathMesh.renderOrder = 7;
  enableBloom(sheathMesh);
  group.add(sheathMesh);
  uniforms.push(sheathUni);
  opts.disposables.push(sheathGeo, sheathMat);

  // 3) Incandescent throat choke disc right inside nozzle mouth
  const throatGeo = new RingGeometry(0.001, opts.radius * 0.72, 18);
  const throatMat = new MeshBasicMaterial({
    color: new Color(opts.midColor).lerp(new Color(opts.coreColor), 0.55).multiplyScalar(isLight ? 1.1 : 1.25),
    transparent: true,
    opacity: 0.92,
    side: DoubleSide,
    toneMapped: false,
  });
  const throat = new Mesh(throatGeo, throatMat);
  throat.position.z = -0.004;
  enableBloom(throat);
  group.add(throat);
  opts.disposables.push(throatGeo, throatMat);

  return { group, uniforms };
}

/** Curved parabolic aerodynamic bow-shock dome geometry wrapping forward around the nose (+Z). */
function createBowDomeGeometry(radius: number, length: number, radialSegs = 24, rings = 14): BufferGeometry {
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  // v = 0 at sharp rounded apex (z = +length*0.55), v = 1 at flared trailing edge (z = -length*0.45)
  for (let r = 0; r <= rings; r++) {
    const v = r / rings;
    // Parabolic aerodynamic shock profile: r(v) = radius * sin(v * PI/2)^0.78
    const rad = radius * Math.pow(Math.sin(v * Math.PI * 0.5), 0.78);
    const z = length * (0.52 - v);
    for (let s = 0; s <= radialSegs; s++) {
      const u = s / radialSegs;
      const ang = u * Math.PI * 2;
      pos.push(Math.cos(ang) * rad, Math.sin(ang) * rad * 0.86, z);
      uvs.push(u, v);
    }
  }
  const stride = radialSegs + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Curved aerodynamic wind-deflection slipstream ribbon peeling backward from the nose apex. */
function createSlipstreamArcGeometry(angle: number, spread: number, length: number, width: number, twist = 0): BufferGeometry {
  const segs = 22;
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  const perpX = -dirY;
  const perpY = dirX;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs; // 0 at apex -> 1 swept aft past wings
    const a = angle + twist * u * u;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    const px = -dy;
    const py = dx;
    const rad = 0.01 + spread * Math.pow(u, 0.72);
    const cx = dx * rad;
    const cy = dy * rad * 0.76;
    const cz = 0.05 - u * length;
    const w = width * Math.sin(Math.PI * Math.pow(u, 0.75)) * (1 - u * 0.35);
    pos.push(cx - px * w, cy - py * w, cz, cx + px * w, cy + py * w, cz);
    uvs.push(u, 0, u, 1);
    if (i < segs) {
      const v = i * 2;
      idx.push(v, v + 1, v + 3, v, v + 3, v + 2);
    }
  }
  void dirX;
  void dirY;
  void perpX;
  void perpY;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Next-gen aerodynamic hex-honeycomb + high-speed flowing wind-shock energy shield shader. */
function createAeroShieldShader(colorA: string, colorB: string, theme: ThemeId, hexDensity = 12): ShaderMaterial {
  const isLight = theme === 'monument';
  return new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSpeed: { value: 1 },
      uA: { value: new Color(colorA) },
      uB: { value: new Color(colorB) },
      uHex: { value: hexDensity },
      uLightBg: { value: isLight ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSpeed;
      uniform vec3 uA;
      uniform vec3 uB;
      uniform float uHex;
      uniform float uLightBg;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vV;

      float hexDist(vec2 p) {
        p = abs(p);
        return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x);
      }
      float hexGrid(vec2 uv) {
        vec2 r = vec2(1.0, 1.7320508);
        vec2 h = r * 0.5;
        vec2 a = mod(uv, r) - h;
        vec2 b = mod(uv - h, r) - h;
        vec2 g = dot(a, a) < dot(b, b) ? a : b;
        return smoothstep(0.41, 0.495, hexDist(g));
      }

      void main() {
        float v = vUv.y; // 0 = sharp bow apex -> 1 = trailing skirt
        float fres = pow(1.0 - clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 1.9);
        // Animated hexagonal energy lattice flowing aft
        vec2 hUv = vec2(vUv.x * uHex * 2.0, v * uHex - uTime * 1.15 * uSpeed);
        float hex = hexGrid(hUv);
        // High-speed aerodynamic Mach shock-waves rushing backward from the nose tip
        float shockWave = pow(0.5 + 0.5 * sin(v * 28.0 - uTime * 9.5 * uSpeed), 4.0);
        float apexHot = exp(-v * 7.5);
        float tailFade = smoothstep(1.0, 0.58, v) * smoothstep(0.0, 0.04, v);
        vec3 col = mix(uA, uB, clamp(v * 1.15, 0.0, 1.0));
        col = mix(col, vec3(1.0), (apexHot * 0.55 + shockWave * 0.35) * mix(0.65, 0.35, uLightBg));
        float alpha = (fres * 0.65 + hex * (0.28 + 0.32 * shockWave) + apexHot * 0.42 + shockWave * 0.22) * tailFade * mix(0.76, 0.84, uLightBg);
        gl_FragColor = vec4(col * mix(0.98, 1.02, uLightBg), clamp(alpha, 0.0, 0.86));
      }`,
    transparent: true,
    depthWrite: false,
    blending: isLight ? NormalBlending : AdditiveBlending,
    side: DoubleSide,
    toneMapped: false,
  });
}

/** Flowing wind-deflector slipstream streak shader for aerodynamic nose airflow ribbons. */
function createSlipstreamMat(colorA: string, colorB: string, theme: ThemeId, opacityScale = 1): ShaderMaterial {
  const isLight = theme === 'monument';
  return new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSpeed: { value: 1 },
      uA: { value: new Color(colorA) },
      uB: { value: new Color(colorB) },
      uOp: { value: opacityScale },
      uLightBg: { value: isLight ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSpeed;
      uniform vec3 uA;
      uniform vec3 uB;
      uniform float uOp;
      uniform float uLightBg;
      varying vec2 vUv;
      void main() {
        float u = vUv.x;
        float across = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
        float along = smoothstep(0.0, 0.08, u) * pow(max(0.0, 1.0 - u), 1.35);
        float pulse = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(u * 18.0 - uTime * 11.0 * uSpeed), 2.5);
        vec3 col = mix(uA, uB, u);
        float alpha = across * along * pulse * uOp * mix(0.68, 0.78, uLightBg);
        gl_FragColor = vec4(col * mix(0.98, 1.0, uLightBg), clamp(alpha, 0.0, 0.84));
      }`,
    transparent: true,
    depthWrite: false,
    blending: isLight ? NormalBlending : AdditiveBlending,
    side: DoubleSide,
    toneMapped: false,
  });
}

/** Luminous feather energy membrane shader for Tier 4 hovering seraphic bit-wings. */
function createBitWingMembraneMat(theme: ThemeId): ShaderMaterial {
  const isLight = theme === 'monument';
  return new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uA: { value: new Color('#5ff5ff') },
      uB: { value: new Color('#c084fc') },
      uC: { value: new Color('#ffd86b') },
      uLightBg: { value: isLight ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uA;
      uniform vec3 uB;
      uniform vec3 uC;
      uniform float uLightBg;
      varying vec2 vUv;
      void main() {
        float pulse = 0.5 + 0.5 * sin(uTime * 3.4 - vUv.y * 9.0 + vUv.x * 4.0);
        vec3 col = mix(uA, uB, clamp(vUv.y * 1.15, 0.0, 1.0));
        col = mix(col, uC, smoothstep(0.68, 1.0, vUv.x) * 0.65 + pulse * 0.2);
        float border = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x) * smoothstep(0.0, 0.1, vUv.y) * smoothstep(1.0, 0.75, vUv.y);
        float rimGlow = 1.0 - smoothstep(0.08, 0.3, min(vUv.x, 1.0 - vUv.x));
        float alpha = (0.36 + 0.42 * rimGlow + 0.16 * pulse) * border * mix(0.76, 0.88, uLightBg);
        gl_FragColor = vec4(col * mix(1.02, 1.08, uLightBg), clamp(alpha, 0.0, 0.9));
      }`,
    transparent: true,
    depthWrite: false,
    blending: isLight ? NormalBlending : AdditiveBlending,
    side: DoubleSide,
    toneMapped: false,
  });
}

interface BitWingEntry {
  group: Group;
  basePos: Vector3;
  baseRot: [number, number, number];
  phase: number;
  side: -1 | 1;
}

export class SkinKit {
  readonly group = new Group();
  private skinMode: ArtifactSkinId | null = null;
  private theme: ThemeId = 'atelier';
  private isWreck = false;
  private anchorKey = '';
  private disposables: { dispose(): void }[] = [];
  private plumes: PlumeHandle[] = [];
  private timeUniforms: { uTime: { value: number }; uSpeed?: { value: number } }[] = [];
  private spinners: { obj: Object3D; axis: 'x' | 'y' | 'z'; speed: number }[] = [];
  private bitWings: BitWingEntry[] = [];
  private warpRings: { mesh: Mesh; phase: number; baseZ: number }[] = [];
  private crownObj: Object3D | null = null;
  private crownBaseY = 0;

  /** Coordinates of Tier 4 floating bit-wing rear tips for TrailFx light wakes. */
  bitWingTips: Vector3[] = [];

  constructor() {
    this.group.name = 'skin-kit';
  }

  /** True when the active skin supplies its own bespoke sculpted aerodynamic nose shield (hiding the raw sphere). */
  get ownsNoseShield(): boolean {
    return (
      !this.isWreck &&
      (this.skinMode === 'emerald_tempest' ||
        this.skinMode === 'glacial_mach' ||
        this.skinMode === 'cyber_vanguard' ||
        this.skinMode === 'royal_zenith' ||
        this.skinMode === 'celestial_overdrive')
    );
  }

  sync(skinMode: ArtifactSkinId | null, theme: ThemeId, anchors: FxAnchors, isWreck: boolean): void {
    const aKey = `${anchors.wingL.x.toFixed(2)},${anchors.wingL.y.toFixed(2)},${anchors.wingL.z.toFixed(2)}|${anchors.nose.z.toFixed(2)}`;
    if (skinMode === this.skinMode && theme === this.theme && isWreck === this.isWreck && aKey === this.anchorKey) {
      return;
    }
    this.clear();
    this.skinMode = skinMode;
    this.theme = theme;
    this.isWreck = isWreck;
    this.anchorKey = aKey;

    if (!skinMode || isWreck) return;

    switch (skinMode) {
      case 'white_model':
        this.buildWhiteWindLines(anchors, theme);
        break;
      case 'emerald_tempest':
        this.buildEmeraldTempest(anchors, theme);
        break;
      case 'glacial_mach':
        this.buildGlacialMach(anchors, theme);
        break;
      case 'cyber_vanguard':
        this.buildCyberVanguard(anchors, theme);
        break;
      case 'royal_zenith':
        this.buildRoyalZenith(anchors, theme);
        break;
      case 'celestial_overdrive':
        this.buildCelestialOverdrive(anchors, theme);
        break;
    }
  }

  // ------------------------------------------------------------------ Tier 1: Subtle Laminar Wind-Cut Slipstream

  private buildWhiteWindLines(anchors: FxAnchors, theme: ThemeId): void {
    // Minimalist hand-folded white paper glider: ZERO glowing energy forcefield, ONLY 4 crisp translucent laminar wind-cut lines
    const mat = this.trackMat(
      createSlipstreamMat(theme === 'monument' ? '#64748b' : '#cbd5e1', theme === 'monument' ? '#94a3b8' : '#e2e8f0', theme, 0.36),
    );
    this.timeUniforms.push(mat.uniforms as { uTime: { value: number }; uSpeed?: { value: number } });
    const g = new Group();
    g.position.set(0, anchors.nose.y, anchors.nose.z - 0.01);
    for (const ang of [0.22, Math.PI - 0.22, -0.35, Math.PI + 0.35]) {
      const arc = new Mesh(this.trackGeo(createSlipstreamArcGeometry(ang, 0.075, 0.3, 0.0042, 0)), mat);
      arc.renderOrder = 4;
      g.add(arc);
    }
    this.group.add(g);
  }

  /** Helper: mounts a curved multi-layer aerodynamic wind-deflector energy barrier at the aircraft nose. */
  private addNoseEnergyBarrier(opts: {
    anchors: FxAnchors;
    theme: ThemeId;
    radius: number;
    length: number;
    colorA: string;
    colorB: string;
    hexDensity: number;
    streamCount: number;
    streamSpread: number;
    streamLength: number;
    streamTwist: number;
    doubleShell?: boolean;
    collarMat: Material;
    accentMat: Material;
    crystals?: boolean;
  }): void {
    const root = new Group();
    root.position.set(0, opts.anchors.nose.y, opts.anchors.nose.z - 0.055);

    // 1. Curved parabolic hex-lattice aerodynamic energy dome
    const domeMat = this.trackMat(createAeroShieldShader(opts.colorA, opts.colorB, opts.theme, opts.hexDensity));
    this.timeUniforms.push(domeMat.uniforms as { uTime: { value: number }; uSpeed?: { value: number } });
    const domeGeo = this.trackGeo(createBowDomeGeometry(opts.radius, opts.length, 28, 14));
    const dome = new Mesh(domeGeo, domeMat);
    dome.renderOrder = 6;
    root.add(dome);

    // Optional outer refracting corona bow-shock shell (Tier 4)
    if (opts.doubleShell) {
      const outerMat = this.trackMat(createAeroShieldShader(opts.colorB, '#ffd86b', opts.theme, opts.hexDensity * 0.7));
      this.timeUniforms.push(outerMat.uniforms as { uTime: { value: number }; uSpeed?: { value: number } });
      const outerDome = new Mesh(this.trackGeo(createBowDomeGeometry(opts.radius * 1.24, opts.length * 1.14, 24, 12)), outerMat);
      outerDome.position.z = 0.018;
      outerDome.renderOrder = 7;
      root.add(outerDome);
    }

    // 2. Swept high-speed wind-deflector slipstream ribbons peeling off the bow wave
    const streamMat = this.trackMat(createSlipstreamMat(opts.colorA, opts.colorB, opts.theme, 0.92));
    this.timeUniforms.push(streamMat.uniforms as { uTime: { value: number }; uSpeed?: { value: number } });
    for (let i = 0; i < opts.streamCount; i++) {
      const ang = (i / opts.streamCount) * Math.PI * 2 + 0.28;
      const twist = (i % 2 === 0 ? 1 : -1) * opts.streamTwist;
      const ribbon = new Mesh(
        this.trackGeo(createSlipstreamArcGeometry(ang, opts.streamSpread, opts.streamLength, 0.0085, twist)),
        streamMat,
      );
      ribbon.position.z = opts.length * 0.42;
      ribbon.renderOrder = 6;
      root.add(ribbon);
    }

    // 3. Sculpted holographic projector collar ring(s) around the nose cone base
    const collar = new Mesh(this.trackGeo(new TorusGeometry(opts.radius * 0.72, 0.0032, 8, opts.crystals ? 40 : 6)), opts.collarMat);
    collar.position.z = -opts.length * 0.22;
    root.add(collar);
    this.spinners.push({ obj: collar, axis: 'z', speed: 0.95 });

    const ring2 = new Mesh(this.trackGeo(new TorusGeometry(opts.radius * 0.94, 0.0024, 8, 40)), opts.accentMat);
    ring2.position.z = -opts.length * 0.06;
    ring2.rotation.set(0.28, 0.18, 0);
    enableBloom(ring2);
    root.add(ring2);
    this.spinners.push({ obj: ring2, axis: 'z', speed: -1.15 });

    if (opts.crystals) {
      const orbiter = new Group();
      orbiter.position.z = -opts.length * 0.08;
      const crystalGeo = this.trackGeo(new OctahedronGeometry(0.011, 0));
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const c = new Mesh(crystalGeo, opts.accentMat);
        c.position.set(Math.cos(a) * opts.radius * 1.16, Math.sin(a) * opts.radius * 1.16, 0);
        enableBloom(c);
        orbiter.add(c);
      }
      root.add(orbiter);
      this.spinners.push({ obj: orbiter, axis: 'z', speed: 1.4 });
    }

    this.group.add(root);
  }

  // ------------------------------------------------------------------ Skin 2: Emerald Tempest (翠风疾翼 · 双涵道涡扇竞速机)

  private buildEmeraldTempest(anchors: FxAnchors, theme: ThemeId): void {
    const jadeShell = this.trackMat(
      new MeshPhysicalMaterial({
        color: '#0f766e',
        metalness: 0.62,
        roughness: 0.28,
        clearcoat: 0.72,
        clearcoatRoughness: 0.16,
      }),
    );
    const pearlAero = this.trackMat(
      new MeshPhysicalMaterial({
        color: '#ecfdf5',
        metalness: 0.18,
        roughness: 0.32,
        clearcoat: 0.65,
      }),
    );
    const darkRotor = this.trackMat(
      new MeshStandardMaterial({
        color: '#0b3b38',
        metalness: 0.85,
        roughness: 0.3,
      }),
    );
    const mintGlow = this.trackMat(
      new MeshBasicMaterial({
        color: new Color(theme === 'monument' ? '#059669' : '#2dd4bf').multiplyScalar(theme === 'monument' ? 1.15 : 1.22),
        toneMapped: false,
      }),
    );

    // 1. Sleek Dorsal Aerodynamic Ram-Air Scoop & Spine Rail
    const scoopPts: [number, number][] = [
      [0, 0.22],
      [0.028, 0.08],
      [0.022, -0.34],
      [0, -0.44],
      [-0.022, -0.34],
      [-0.028, 0.08],
    ];
    const scoop = new Mesh(this.trackGeo(makeWingBladeGeometry(scoopPts, 0.028)), jadeShell);
    scoop.position.set(0, 0.024, -0.02);
    this.group.add(scoop);

    const spineGlow = new Mesh(this.trackGeo(new BoxGeometry(0.006, 0.006, 0.54)), mintGlow);
    spineGlow.position.set(0, 0.04, -0.14);
    enableBloom(spineGlow);
    this.group.add(spineGlow);

    // 2. Twin Wing-Mounted Circular Ducted-Fan Turbofan Pods WITH REAL SPINNING 6-BLADE FANS!
    const ductGeo = this.trackGeo(new CylinderGeometry(0.046, 0.042, 0.14, 18, 1, true));
    ductGeo.rotateX(Math.PI / 2);
    const lipGeo = this.trackGeo(new TorusGeometry(0.046, 0.0065, 8, 28));
    const rearRingGeo = this.trackGeo(new TorusGeometry(0.041, 0.0045, 8, 28));
    const hubGeo = this.trackGeo(new ConeGeometry(0.014, 0.048, 10));
    hubGeo.rotateX(Math.PI / 2);
    const bladeGeo = this.trackGeo(new BoxGeometry(0.009, 0.036, 0.004));
    const pylonGeo = this.trackGeo(new BoxGeometry(0.014, 0.036, 0.1));

    for (const sgn of [-1, 1] as const) {
      const px = sgn * 0.175;
      const py = 0.036;
      const pz = -0.24;

      const pod = new Group();
      pod.position.set(px, py, pz);

      const pylon = new Mesh(pylonGeo, jadeShell);
      pylon.position.set(0, -0.024, 0);
      pod.add(pylon);

      pod.add(new Mesh(ductGeo, pearlAero));

      const frontLip = new Mesh(lipGeo, jadeShell);
      frontLip.position.z = 0.07;
      pod.add(frontLip);

      const glowIntake = new Mesh(this.trackGeo(new TorusGeometry(0.044, 0.0032, 8, 28)), mintGlow);
      glowIntake.position.z = 0.074;
      enableBloom(glowIntake);
      pod.add(glowIntake);

      const rearRing = new Mesh(rearRingGeo, mintGlow);
      rearRing.position.z = -0.07;
      enableBloom(rearRing);
      pod.add(rearRing);

      // Spinning 6-blade turbofan rotor inside the duct!
      const rotor = new Group();
      rotor.position.z = 0.025;
      rotor.add(new Mesh(hubGeo, jadeShell));
      for (let b = 0; b < 6; b++) {
        const holder = new Group();
        holder.rotation.z = (b / 6) * Math.PI * 2;
        const blade = new Mesh(bladeGeo, darkRotor);
        blade.position.y = 0.021;
        blade.rotation.y = 0.42;
        holder.add(blade);
        rotor.add(holder);
      }
      pod.add(rotor);
      this.spinners.push({ obj: rotor, axis: 'z', speed: sgn * 7.5 });

      this.group.add(pod);

      // Twin Emerald-Mint Cyclone Jet Plumes firing cleanly from the twin ducted fans!
      const plume = createAfterburnerPlume({
        radius: 0.034,
        length: 0.68,
        coreColor: '#ecfdf5',
        midColor: '#10b981',
        outerColor: '#0d9488',
        diamonds: 3,
        theme,
        disposables: this.disposables,
      });
      plume.group.position.set(px, py, pz - 0.072);
      this.group.add(plume.group);
      this.plumes.push(plume);
    }

    // 3. Swept Swallowtail Emerald Wingtip Fins
    for (const [side, tip] of [
      [-1, anchors.wingL],
      [1, anchors.wingR],
    ] as const) {
      const finGrp = new Group();
      finGrp.position.set(tip.x, tip.y, tip.z);
      finGrp.rotation.z = side * 0.34;
      const fPts: [number, number][] = [
        [0, 0.08],
        [side * 0.14, -0.03],
        [side * 0.17, -0.14],
        [side * 0.05, -0.09],
        [0, -0.06],
      ];
      finGrp.add(new Mesh(this.trackGeo(makeWingBladeGeometry(fPts, 0.0055)), jadeShell));
      const leStart = new Vector3(0, 0.003, 0.08);
      const leEnd = new Vector3(side * 0.14, 0.003, -0.03);
      const d = new Vector3().subVectors(leEnd, leStart);
      const edge = new Mesh(this.trackGeo(new BoxGeometry(d.length(), 0.004, 0.005)), mintGlow);
      edge.position.addVectors(leStart, leEnd).multiplyScalar(0.5);
      edge.quaternion.setFromUnitVectors(new Vector3(1, 0, 0), d.clone().normalize());
      enableBloom(edge);
      finGrp.add(edge);
      this.group.add(finGrp);
    }

    // 4. Curved Emerald Cyclone Nose Energy Shield + 6 Twisting Jade Wind Ribbons
    this.addNoseEnergyBarrier({
      anchors,
      theme,
      radius: 0.082,
      length: 0.23,
      colorA: theme === 'monument' ? '#059669' : '#34d399',
      colorB: theme === 'monument' ? '#0d9488' : '#2dd4bf',
      hexDensity: 9,
      streamCount: 6,
      streamSpread: 0.14,
      streamLength: 0.4,
      streamTwist: 0.48,
      collarMat: jadeShell,
      accentMat: mintGlow,
    });
  }

  // ------------------------------------------------------------------ Skin 3: Glacial Mach (霜刃音爆 · 极寒棱晶超音速截击机)

  private buildGlacialMach(anchors: FxAnchors, theme: ThemeId): void {
    const frostCrystal = this.trackMat(
      new MeshPhysicalMaterial({
        color: '#bae6fd',
        metalness: 0.22,
        roughness: 0.12,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
        transparent: true,
        opacity: 0.86,
        emissive: new Color('#0284c7'),
        emissiveIntensity: 0.22,
      }),
    );
    const silverChrome = this.trackMat(
      new MeshPhysicalMaterial({
        color: '#e2ecf5',
        metalness: 0.94,
        roughness: 0.18,
        clearcoat: 0.7,
      }),
    );
    const cryoGlow = this.trackMat(
      new MeshBasicMaterial({
        color: new Color(theme === 'monument' ? '#0284c7' : '#7dd3fc').multiplyScalar(theme === 'monument' ? 1.15 : 1.24),
        toneMapped: false,
      }),
    );

    // 1. Tall Faceted Translucent Ice-Crystal Dorsal Shark-Fin Spine
    const crestPts: [number, number][] = [
      [0, 0.24],
      [0.014, 0.04],
      [0.012, -0.44],
      [0, -0.5],
      [-0.012, -0.44],
      [-0.014, 0.04],
    ];
    const crest = new Mesh(this.trackGeo(makeWingBladeGeometry(crestPts, 0.056)), frostCrystal);
    crest.position.set(0, 0.036, -0.06);
    this.group.add(crest);

    // 2. Sculpted Swept Translucent Ice-Crystal Upper Wing Strakes & Wingtip Frost Daggers
    for (const [side, tip] of [
      [-1, anchors.wingL],
      [1, anchors.wingR],
    ] as const) {
      // Swept crystalline over-wing frost rib
      const strakePts: [number, number][] = [
        [side * 0.025, 0.16],
        [side * 0.27, -0.18],
        [side * 0.22, -0.34],
        [side * 0.025, -0.26],
      ];
      const strake = new Mesh(this.trackGeo(makeWingBladeGeometry(strakePts, 0.012)), frostCrystal);
      strake.position.set(0, 0.022, 0);
      strake.rotation.z = side * 0.06;
      this.group.add(strake);

      // Forward-and-aft razor ice dagger mounted on each wingtip
      const dagPts: [number, number][] = [
        [0, 0.17],
        [side * 0.06, 0.02],
        [side * 0.095, -0.16],
        [0, -0.12],
        [-side * 0.02, 0.01],
      ];
      const dag = new Mesh(this.trackGeo(makeWingBladeGeometry(dagPts, 0.008)), frostCrystal);
      dag.position.set(tip.x, tip.y + 0.006, tip.z);
      dag.rotation.z = side * 0.18;
      this.group.add(dag);

      const iceTrim = new Mesh(this.trackGeo(new BoxGeometry(0.005, 0.005, 0.3)), cryoGlow);
      iceTrim.position.set(tip.x + side * 0.032, tip.y + 0.014, tip.z + 0.01);
      enableBloom(iceTrim);
      this.group.add(iceTrim);
    }

    // 3. Oversized Central Cryo-Mach Afterburner Nozzle with 6 Radial Crystal Exhaust Petals!
    const bellGeo = this.trackGeo(new CylinderGeometry(0.044, 0.036, 0.12, 6));
    bellGeo.rotateX(Math.PI / 2);
    const mainBell = new Mesh(bellGeo, silverChrome);
    mainBell.position.set(0, -0.012, -0.5);
    this.group.add(mainBell);

    const petalGeo = this.trackGeo(new ConeGeometry(0.016, 0.095, 4));
    petalGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const p = new Mesh(petalGeo, frostCrystal);
      p.position.set(Math.cos(a) * 0.044, -0.012 + Math.sin(a) * 0.044, -0.54);
      p.rotation.z = a;
      this.group.add(p);
    }

    const chokeRing = new Mesh(this.trackGeo(new TorusGeometry(0.038, 0.0045, 8, 24)), cryoGlow);
    chokeRing.position.set(0, -0.012, -0.558);
    enableBloom(chokeRing);
    this.group.add(chokeRing);

    // Intense Central Cryo-Mach White-Blue Afterburner Plume (5 crisp Mach shock diamonds!)
    const mainPlume = createAfterburnerPlume({
      radius: 0.04,
      length: 0.92,
      coreColor: '#ffffff',
      midColor: '#38bdf8',
      outerColor: '#1d4ed8',
      diamonds: 5,
      theme,
      disposables: this.disposables,
    });
    mainPlume.group.position.set(0, -0.012, -0.555);
    this.group.add(mainPlume.group);
    this.plumes.push(mainPlume);

    // 2 Pulsing Glacial Mach Shock Rings surging aft down the cryo-plume
    for (let i = 0; i < 2; i++) {
      const rMat = this.trackMat(
        new MeshBasicMaterial({
          color: new Color(theme === 'monument' ? '#0284c7' : '#bae6fd').multiplyScalar(theme === 'monument' ? 1.1 : 1.35),
          transparent: true,
          opacity: 0.72,
          blending: theme === 'monument' ? NormalBlending : AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      const rMesh = new Mesh(this.trackGeo(new TorusGeometry(0.068, 0.003, 6, 6)), rMat);
      rMesh.position.set(0, -0.012, -0.58);
      enableBloom(rMesh);
      this.group.add(rMesh);
      this.warpRings.push({ mesh: rMesh, phase: i * 0.5, baseZ: -0.58 });
    }

    // 4. Curved Glacial Crystal Hex-Barrier + 6 Diamond Frost Slipstreams
    this.addNoseEnergyBarrier({
      anchors,
      theme,
      radius: 0.088,
      length: 0.26,
      colorA: theme === 'monument' ? '#0284c7' : '#bae6fd',
      colorB: theme === 'monument' ? '#1d4ed8' : '#38bdf8',
      hexDensity: 11,
      streamCount: 6,
      streamSpread: 0.15,
      streamLength: 0.44,
      streamTwist: 0.16,
      collarMat: silverChrome,
      accentMat: cryoGlow,
    });
  }

  // ------------------------------------------------------------------ Tier 2: Cyber Vanguard (前掠鸭翼·双发离子战机)

  private buildCyberVanguard(anchors: FxAnchors, theme: ThemeId): void {
    const titanium = this.trackMat(
      new MeshPhysicalMaterial({
        color: '#1b2b48',
        metalness: 0.88,
        roughness: 0.28,
        clearcoat: 0.55,
        clearcoatRoughness: 0.2,
      }),
    );
    const darkAlloy = this.trackMat(
      new MeshStandardMaterial({
        color: '#0e172a',
        metalness: 0.92,
        roughness: 0.34,
      }),
    );
    const canopyGlass = this.trackMat(
      new MeshPhysicalMaterial({
        color: '#0b4f78',
        metalness: 0.2,
        roughness: 0.08,
        clearcoat: 1,
        clearcoatRoughness: 0.06,
        transparent: true,
        opacity: 0.84,
        emissive: new Color('#00c8ff'),
        emissiveIntensity: 0.25,
      }),
    );
    const neonCyan = this.trackMat(
      new MeshBasicMaterial({
        color: new Color(theme === 'monument' ? '#00b4d8' : '#22d3ee').multiplyScalar(theme === 'monument' ? 1.12 : 1.18),
        toneMapped: false,
      }),
    );
    const neonViolet = this.trackMat(
      new MeshBasicMaterial({
        color: new Color(theme === 'monument' ? '#6d28d9' : '#8b5cf6').multiplyScalar(theme === 'monument' ? 1.08 : 1.18),
        toneMapped: false,
      }),
    );

    // 1. Stealth Faceted Cockpit Canopy & Dorsal Mach Conduit Spine
    const canopyPts: [number, number][] = [
      [0, 0.27],
      [0.032, 0.14],
      [0.028, -0.08],
      [0, -0.18],
      [-0.028, -0.08],
      [-0.032, 0.14],
    ];
    const canopyGeo = this.trackGeo(makeWingBladeGeometry(canopyPts, 0.042));
    const canopy = new Mesh(canopyGeo, canopyGlass);
    canopy.position.set(0, 0.028, 0.02);
    this.group.add(canopy);

    // Armored dorsal spine rib + glowing cyan plasma conduit
    const spineGeo = this.trackGeo(new BoxGeometry(0.018, 0.014, 0.44));
    const spine = new Mesh(spineGeo, titanium);
    spine.position.set(0, 0.018, -0.26);
    this.group.add(spine);

    const conduitGeo = this.trackGeo(new BoxGeometry(0.006, 0.006, 0.62));
    const conduit = new Mesh(conduitGeo, neonCyan);
    conduit.position.set(0, 0.027, -0.18);
    enableBloom(conduit);
    this.group.add(conduit);

    // 2. Forward-Swept Armored Canard Blades (signature aggressive stealth silhouette)
    for (const sgn of [-1, 1] as const) {
      const canardGroup = new Group();
      canardGroup.position.set(sgn * 0.016, -0.004, 0.13);
      canardGroup.rotation.z = sgn * 0.14;

      const canardPts: [number, number][] = [
        [0, 0.06],
        [sgn * 0.19, 0.135],
        [sgn * 0.165, 0.065],
        [0, -0.045],
      ];
      const bladeGeo = this.trackGeo(makeWingBladeGeometry(canardPts, 0.0065));
      canardGroup.add(new Mesh(bladeGeo, titanium));

      // Glowing cyan leading-edge trim aligned strictly along blade edge [0, 0.06] -> [sgn * 0.19, 0.135]
      const leStart = new Vector3(0, 0.002, 0.06);
      const leEnd = new Vector3(sgn * 0.19, 0.002, 0.135);
      const leDir = new Vector3().subVectors(leEnd, leStart);
      const trimGeo = this.trackGeo(new BoxGeometry(leDir.length(), 0.0042, 0.0055));
      const trim = new Mesh(trimGeo, neonCyan);
      trim.position.addVectors(leStart, leEnd).multiplyScalar(0.5);
      trim.quaternion.setFromUnitVectors(new Vector3(1, 0, 0), leDir.clone().normalize());
      enableBloom(trim);
      canardGroup.add(trim);

      this.group.add(canardGroup);
    }

    // 3. Upward-Canted Stealth Wingtip Winglets (bolted directly onto wingL / wingR tips)
    for (const [side, tip] of [
      [-1, anchors.wingL],
      [1, anchors.wingR],
    ] as const) {
      const wingletGroup = new Group();
      wingletGroup.position.set(tip.x, tip.y, tip.z);
      // Positive `side * +0.68` tilts BOTH left (-X) and right (+X) winglets sharply UPWARD & OUTWARD!
      wingletGroup.rotation.z = side * 0.68;

      const wlPts: [number, number][] = [
        [0, 0.1],
        [side * 0.01, -0.085],
        [side * 0.135, -0.125],
        [side * 0.11, 0.015],
      ];
      const wlGeo = this.trackGeo(makeWingBladeGeometry(wlPts, 0.006));
      wingletGroup.add(new Mesh(wlGeo, titanium));

      const rStart = new Vector3(side * 0.11, 0.003, 0.015);
      const rEnd = new Vector3(side * 0.135, 0.003, -0.125);
      const rDir = new Vector3().subVectors(rEnd, rStart);
      const railGeo = this.trackGeo(new BoxGeometry(rDir.length(), 0.0045, 0.005));
      const rail = new Mesh(railGeo, neonCyan);
      rail.position.addVectors(rStart, rEnd).multiplyScalar(0.5);
      rail.quaternion.setFromUnitVectors(new Vector3(1, 0, 0), rDir.clone().normalize());
      enableBloom(rail);
      wingletGroup.add(rail);

      this.group.add(wingletGroup);
    }

    // 4. Twin Rear Vector Thruster Nozzles + Twin Blazing Plasma Afterburner Plumes
    const nozzleBellGeo = this.trackGeo(new CylinderGeometry(0.026, 0.021, 0.105, 8));
    nozzleBellGeo.rotateX(Math.PI / 2);
    const nozzleRingGeo = this.trackGeo(new TorusGeometry(0.022, 0.0032, 8, 24));
    const cowlingGeo = this.trackGeo(new CylinderGeometry(0.028, 0.031, 0.08, 8));
    cowlingGeo.rotateX(Math.PI / 2);

    for (const sgn of [-1, 1] as const) {
      const x = sgn * 0.044;
      const y = -0.015;
      const z = -0.49;

      const cowling = new Mesh(cowlingGeo, titanium);
      cowling.position.set(x, y, z + 0.05);
      this.group.add(cowling);

      const bell = new Mesh(nozzleBellGeo, darkAlloy);
      bell.position.set(x, y, z);
      this.group.add(bell);

      const glowRing = new Mesh(nozzleRingGeo, sgn < 0 ? neonCyan : neonViolet);
      glowRing.position.set(x, y, z - 0.052);
      enableBloom(glowRing);
      this.group.add(glowRing);

      const plume = createAfterburnerPlume({
        radius: 0.025,
        length: 0.72,
        coreColor: '#ebfcff',
        midColor: '#00c8ff',
        outerColor: '#6344ff',
        diamonds: 4,
        theme,
        disposables: this.disposables,
      });
      plume.group.position.set(x, y, z - 0.05);
      this.group.add(plume.group);
      this.plumes.push(plume);
    }

    // 5. Next-Gen Curved Plasma Hex-Barrier + 6 Wind-Deflector Slipstreams
    this.addNoseEnergyBarrier({
      anchors,
      theme,
      radius: 0.086,
      length: 0.25,
      colorA: theme === 'monument' ? '#0284c7' : '#22d3ee',
      colorB: theme === 'monument' ? '#6d28d9' : '#818cf8',
      hexDensity: 12,
      streamCount: 6,
      streamSpread: 0.145,
      streamLength: 0.42,
      streamTwist: 0.25,
      collarMat: titanium,
      accentMat: neonCyan,
    });
  }

  // ------------------------------------------------------------------ Tier 3: Royal Zenith (皇家鎏金 · 双层金翼礼装旗舰)

  private buildRoyalZenith(anchors: FxAnchors, theme: ThemeId): void {
    const gold24k = this.trackMat(
      new MeshPhysicalMaterial({
        color: '#f2c14e',
        metalness: 0.96,
        roughness: 0.2,
        clearcoat: 0.65,
        clearcoatRoughness: 0.14,
      }),
    );
    const burnishedBronze = this.trackMat(
      new MeshPhysicalMaterial({
        color: '#b8762e',
        metalness: 0.92,
        roughness: 0.3,
        clearcoat: 0.35,
      }),
    );
    const pearlIvory = this.trackMat(
      new MeshPhysicalMaterial({
        color: '#fff3d4',
        metalness: 0.24,
        roughness: 0.38,
        clearcoat: 0.6,
        sheen: 0.65,
        sheenColor: new Color('#ffe082'),
      }),
    );
    const solarGlow = this.trackMat(
      new MeshBasicMaterial({
        color: new Color(theme === 'monument' ? '#f59e0b' : '#f59e0b').multiplyScalar(theme === 'monument' ? 1.15 : 1.2),
        toneMapped: false,
      }),
    );

    // 1. Sculpted 24K Metallic Gold Leading-Edge Wing Armor Ribs + 6 Articulated Gold Pinion Feathers
    for (const [side, tip] of [
      [-1, anchors.wingL],
      [1, anchors.wingR],
    ] as const) {
      // Swept gold leading-edge armor bar hugging wing leading edge
      const rootLE = new Vector3(side * 0.02, 0.008, 0.155);
      const tipLE = new Vector3(tip.x * 0.98, tip.y + 0.006, tip.z + 0.11);
      const dir = new Vector3().subVectors(tipLE, rootLE);
      const len = dir.length();
      const mid = new Vector3().addVectors(rootLE, tipLE).multiplyScalar(0.5);
      const barGeo = this.trackGeo(new BoxGeometry(len, 0.011, 0.022));
      const bar = new Mesh(barGeo, gold24k);
      bar.position.copy(mid);
      bar.quaternion.setFromUnitVectors(new Vector3(1, 0, 0), dir.clone().normalize());
      this.group.add(bar);

      // Luminous gold trim inlay running right behind the armor rib
      const inlayGeo = this.trackGeo(new BoxGeometry(len * 0.94, 0.005, 0.006));
      const inlay = new Mesh(inlayGeo, solarGlow);
      inlay.position.copy(mid).add(new Vector3(0, 0.006, -0.018));
      inlay.quaternion.copy(bar.quaternion);
      enableBloom(inlay);
      this.group.add(inlay);

      // 3 Tiered Articulated 24K Gold Pinion Feathers fanning out from each wingtip!
      const featherDefs: [number, number, number, number][] = [
        [0.145, 0.012, 0.04, 0.18],
        [0.175, -0.055, -0.04, 0.36],
        [0.14, -0.115, -0.12, 0.56],
      ];
      featherDefs.forEach(([fLen, zOff, yOff, sweep], idx) => {
        const fPts: [number, number][] = [
          [0, 0.018],
          [side * fLen * 0.65, 0.014],
          [side * fLen, -0.018],
          [side * fLen * 0.55, -0.032],
          [0, -0.016],
        ];
        const fGeo = this.trackGeo(makeWingBladeGeometry(fPts, 0.006));
        const fMesh = new Mesh(fGeo, idx === 1 ? gold24k : burnishedBronze);
        fMesh.position.set(tip.x - side * 0.015, tip.y + 0.008 + yOff * 0.25, tip.z + zOff);
        fMesh.rotation.y = side * sweep;
        fMesh.rotation.z = side * (0.16 + idx * 0.06);
        this.group.add(fMesh);

        // Glowing golden feather quill spine
        const quillGeo = this.trackGeo(new BoxGeometry(fLen * 0.85, 0.0035, 0.0045));
        const quill = new Mesh(quillGeo, solarGlow);
        quill.position.set(side * fLen * 0.44, 0.004, -0.004);
        enableBloom(quill);
        fMesh.add(quill);
      });
    }

    // 2. Sculpted 24K Gold Dorsal Sovereign Spine + Hovering Royal Crown Diadem above the tail
    const dorsalGeo = this.trackGeo(new BoxGeometry(0.022, 0.018, 0.66));
    const dorsal = new Mesh(dorsalGeo, gold24k);
    dorsal.position.set(0, 0.018, -0.14);
    this.group.add(dorsal);

    const dorsalGlowGeo = this.trackGeo(new BoxGeometry(0.008, 0.006, 0.64));
    const dorsalGlow = new Mesh(dorsalGlowGeo, solarGlow);
    dorsalGlow.position.set(0, 0.029, -0.14);
    enableBloom(dorsalGlow);
    this.group.add(dorsalGlow);

    // Floating Royal Crown Diadem hovering above the tail deck
    const crownGroup = new Group();
    const crownBandGeo = this.trackGeo(new TorusGeometry(0.052, 0.007, 10, 32));
    crownBandGeo.rotateX(Math.PI / 2);
    crownGroup.add(new Mesh(crownBandGeo, gold24k));
    const spireGeo = this.trackGeo(new ConeGeometry(0.011, 0.044, 4));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spire = new Mesh(spireGeo, i % 2 === 0 ? gold24k : solarGlow);
      spire.position.set(Math.cos(a) * 0.052, 0.022, Math.sin(a) * 0.052);
      if (i % 2 === 1) enableBloom(spire);
      crownGroup.add(spire);
    }
    const crownHaloGeo = this.trackGeo(new TorusGeometry(0.082, 0.0026, 8, 48));
    crownHaloGeo.rotateX(Math.PI / 2);
    const crownHalo = new Mesh(crownHaloGeo, solarGlow);
    enableBloom(crownHalo);
    crownGroup.add(crownHalo);
    crownGroup.position.set(0, 0.175, -0.43);
    this.group.add(crownGroup);
    this.crownObj = crownGroup;
    this.crownBaseY = 0.175;
    this.spinners.push({ obj: crownGroup, axis: 'y', speed: 0.45 });

    // 3. TRI-ENGINE Imperial Gold Propulsion (Twin Under-Wing Gold Nacelles + Central Main Booster)
    const nacelleBodyGeo = this.trackGeo(new CylinderGeometry(0.028, 0.023, 0.26, 12));
    nacelleBodyGeo.rotateX(Math.PI / 2);
    const intakeConeGeo = this.trackGeo(new ConeGeometry(0.028, 0.075, 12));
    intakeConeGeo.rotateX(Math.PI / 2);
    const intakeRingGeo = this.trackGeo(new TorusGeometry(0.029, 0.0045, 8, 24));
    const rearBellGeo = this.trackGeo(new CylinderGeometry(0.023, 0.018, 0.06, 12));
    rearBellGeo.rotateX(Math.PI / 2);
    const pylonGeo = this.trackGeo(new BoxGeometry(0.012, 0.042, 0.12));

    for (const sgn of [-1, 1] as const) {
      const nx = sgn * 0.21;
      const ny = -0.018;
      const nz = -0.24;

      const pod = new Group();
      pod.position.set(nx, ny, nz);

      const pylon = new Mesh(pylonGeo, burnishedBronze);
      pylon.position.set(0, 0.025, 0.02);
      pod.add(pylon);

      const body = new Mesh(nacelleBodyGeo, pearlIvory);
      pod.add(body);

      const intake = new Mesh(intakeConeGeo, gold24k);
      intake.position.set(0, 0, 0.165);
      pod.add(intake);

      const collarF = new Mesh(intakeRingGeo, gold24k);
      collarF.position.set(0, 0, 0.09);
      pod.add(collarF);

      const collarR = new Mesh(intakeRingGeo, gold24k);
      collarR.position.set(0, 0, -0.09);
      pod.add(collarR);

      const bell = new Mesh(rearBellGeo, burnishedBronze);
      bell.position.set(0, 0, -0.155);
      pod.add(bell);

      const exhaustRing = new Mesh(this.trackGeo(new TorusGeometry(0.019, 0.0032, 8, 24)), solarGlow);
      exhaustRing.position.set(0, 0, -0.185);
      enableBloom(exhaustRing);
      pod.add(exhaustRing);

      this.group.add(pod);

      // Twin side golden flames
      const sidePlume = createAfterburnerPlume({
        radius: 0.023,
        length: 0.64,
        coreColor: '#fffbeb',
        midColor: '#fbbf24',
        outerColor: '#ea580c',
        diamonds: 3,
        theme,
        disposables: this.disposables,
      });
      sidePlume.group.position.set(nx, ny, nz - 0.185);
      this.group.add(sidePlume.group);
      this.plumes.push(sidePlume);
    }

    // Central Imperial Sovereign Main Thruster
    const mainBellGeo = this.trackGeo(new CylinderGeometry(0.036, 0.029, 0.11, 12));
    mainBellGeo.rotateX(Math.PI / 2);
    const mainBell = new Mesh(mainBellGeo, gold24k);
    mainBell.position.set(0, -0.016, -0.5);
    this.group.add(mainBell);

    const mainRimGeo = this.trackGeo(new TorusGeometry(0.031, 0.0045, 10, 28));
    const mainRim = new Mesh(mainRimGeo, solarGlow);
    mainRim.position.set(0, -0.016, -0.555);
    enableBloom(mainRim);
    this.group.add(mainRim);

    const mainPlume = createAfterburnerPlume({
      radius: 0.036,
      length: 0.94,
      coreColor: '#fffef2',
      midColor: '#f59e0b',
      outerColor: '#dc2626',
      diamonds: 5,
      theme,
      disposables: this.disposables,
    });
    mainPlume.group.position.set(0, -0.016, -0.55);
    this.group.add(mainPlume.group);
    this.plumes.push(mainPlume);

    // 4. Imperial Solar-Gold Curved Aegis Barrier + 8 Golden Slipstream Ribbons + Dual Gold Emitter Halos
    this.addNoseEnergyBarrier({
      anchors,
      theme,
      radius: 0.096,
      length: 0.27,
      colorA: theme === 'monument' ? '#d97706' : '#fde047',
      colorB: theme === 'monument' ? '#ea580c' : '#f97316',
      hexDensity: 10,
      streamCount: 8,
      streamSpread: 0.175,
      streamLength: 0.5,
      streamTwist: 0.35,
      collarMat: gold24k,
      accentMat: solarGlow,
    });
  }

  // ------------------------------------------------------------------ Tier 4: Celestial Overdrive (太虚星穹 · 浮游光翼星核神机 ∞)

  private buildCelestialOverdrive(anchors: FxAnchors, theme: ThemeId): void {
    const obsidian = this.trackMat(
      new MeshPhysicalMaterial({
        color: '#0e0726',
        metalness: 0.72,
        roughness: 0.3,
        clearcoat: 0.85,
        clearcoatRoughness: 0.15,
        emissive: new Color('#1c0d48'),
        emissiveIntensity: 0.42,
      }),
    );
    const celestialGold = this.trackMat(
      new MeshPhysicalMaterial({
        color: '#ffd666',
        metalness: 0.98,
        roughness: 0.16,
        clearcoat: 0.75,
      }),
    );
    const starCyan = this.trackMat(
      new MeshBasicMaterial({
        color: new Color(theme === 'monument' ? '#06b6d4' : '#38e8ff').multiplyScalar(theme === 'monument' ? 1.15 : 1.25),
        toneMapped: false,
      }),
    );
    const astralMagenta = this.trackMat(
      new MeshBasicMaterial({
        color: new Color(theme === 'monument' ? '#a21caf' : '#d946ef').multiplyScalar(theme === 'monument' ? 1.12 : 1.22),
        toneMapped: false,
      }),
    );
    const starGoldGlow = this.trackMat(
      new MeshBasicMaterial({
        color: new Color(theme === 'monument' ? '#d97706' : '#fbbf24').multiplyScalar(theme === 'monument' ? 1.15 : 1.22),
        toneMapped: false,
      }),
    );

    // 1. Dual-Tier Split-Delta Obsidian-Gold Over-Wing Scythes (gives Tier 4 an unmistakable sculpted multi-wing upper silhouette)
    for (const sgn of [-1, 1] as const) {
      const overPts: [number, number][] = [
        [sgn * 0.04, 0.12],
        [sgn * 0.44, -0.08],
        [sgn * 0.56, -0.28],
        [sgn * 0.34, -0.25],
        [sgn * 0.05, -0.32],
      ];
      const overGeo = this.trackGeo(makeWingBladeGeometry(overPts, 0.0085));
      const overMesh = new Mesh(overGeo, obsidian);
      overMesh.position.set(0, 0.036, 0.0);
      overMesh.rotation.z = sgn * 0.08;
      this.group.add(overMesh);

      // Luminous gold-cyan leading scythe rail atop each over-wing
      const railStart = new Vector3(sgn * 0.045, 0.044, 0.12);
      const railEnd = new Vector3(sgn * 0.45, 0.072, -0.085);
      const d = new Vector3().subVectors(railEnd, railStart);
      const railGeo = this.trackGeo(new BoxGeometry(d.length(), 0.007, 0.012));
      const rail = new Mesh(railGeo, celestialGold);
      rail.position.addVectors(railStart, railEnd).multiplyScalar(0.5);
      rail.quaternion.setFromUnitVectors(new Vector3(1, 0, 0), d.clone().normalize());
      this.group.add(rail);

      const cyanEdgeGeo = this.trackGeo(new BoxGeometry(d.length() * 0.92, 0.004, 0.0045));
      const cyanEdge = new Mesh(cyanEdgeGeo, starCyan);
      cyanEdge.position.copy(rail.position).add(new Vector3(0, 0.005, -0.009));
      cyanEdge.quaternion.copy(rail.quaternion);
      enableBloom(cyanEdge);
      this.group.add(cyanEdge);
    }

    // 2. SIX DETACHED HOVERING SERAPHIC BIT-WINGS (3 Left + 3 Right — the iconic signature of Tier 4!)
    const bitMembraneMat = this.trackMat(createBitWingMembraneMat(theme));
    this.timeUniforms.push(bitMembraneMat.uniforms as { uTime: { value: number } });

    const bitSpecs: { x: number; y: number; z: number; scale: number; yaw: number; roll: number; pitch: number }[] = [
      { x: 0.56, y: 0.095, z: -0.14, scale: 1.0, yaw: 0.24, roll: 0.24, pitch: 0.05 },
      { x: 0.66, y: 0.155, z: -0.34, scale: 1.12, yaw: 0.4, roll: 0.36, pitch: 0.08 },
      { x: 0.54, y: 0.205, z: -0.52, scale: 0.94, yaw: 0.54, roll: 0.48, pitch: 0.1 },
    ];
    const daggerPts: [number, number][] = [
      [0, 0.12],
      [0.022, 0.03],
      [0.014, -0.13],
      [0, -0.175],
      [-0.014, -0.13],
      [-0.022, 0.03],
    ];
    const daggerGeo = this.trackGeo(makeWingBladeGeometry(daggerPts, 0.009));
    const memGeo = this.trackGeo(new PlaneGeometry(0.115, 0.34, 4, 8));
    memGeo.rotateX(-Math.PI / 2);

    this.bitWingTips = [];
    for (const sgn of [-1, 1] as const) {
      bitSpecs.forEach((b, idx) => {
        const bg = new Group();
        const basePos = new Vector3(sgn * b.x, b.y, b.z);
        const baseRot: [number, number, number] = [b.pitch, -sgn * b.yaw, sgn * b.roll];
        bg.position.copy(basePos);
        bg.rotation.set(...baseRot);
        bg.scale.setScalar(b.scale);

        // Obsidian-gold crystalline dagger core
        const core = new Mesh(daggerGeo, obsidian);
        bg.add(core);

        const goldSpine = new Mesh(this.trackGeo(new BoxGeometry(0.0055, 0.012, 0.26)), celestialGold);
        goldSpine.position.set(0, 0.002, -0.02);
        bg.add(goldSpine);

        // Glowing prismatic energy feather membrane fanning behind the dagger
        const mem = new Mesh(memGeo, bitMembraneMat);
        mem.position.set(sgn * 0.022, 0, -0.07);
        mem.renderOrder = 6;
        enableBloom(mem);
        bg.add(mem);

        // Tiny glowing star-node crystal at bit-wing hilt
        const gem = new Mesh(this.trackGeo(new OctahedronGeometry(0.014, 0)), idx === 1 ? starGoldGlow : starCyan);
        gem.position.set(0, 0.008, 0.03);
        enableBloom(gem);
        bg.add(gem);

        // Miniature rear micro-thruster plume on each hovering bit-wing!
        const microPlume = createAfterburnerPlume({
          radius: 0.011,
          length: 0.28,
          coreColor: '#ffffff',
          midColor: idx === 1 ? '#ffd86b' : '#5ff5ff',
          outerColor: '#a855f7',
          diamonds: 2,
          theme,
          disposables: this.disposables,
        });
        microPlume.group.position.set(0, 0, -0.16);
        bg.add(microPlume.group);
        this.plumes.push(microPlume);

        this.group.add(bg);
        this.bitWings.push({ group: bg, basePos, baseRot, phase: idx * 1.15 + (sgn > 0 ? 0 : 0.4), side: sgn });
        // Store rear tip in glider local space for TrailFx light wakes
        this.bitWingTips.push(new Vector3(sgn * b.x, b.y, b.z - 0.16 * b.scale));
      });
    }

    // 3. Dorsal Astral Singularity Reactor Core (cradled in counter-rotating 24K gold gimbals)
    const reactor = new Group();
    reactor.position.set(0, 0.062, -0.17);
    const coreCrystal = new Mesh(this.trackGeo(new OctahedronGeometry(0.026, 0)), starCyan);
    enableBloom(coreCrystal);
    reactor.add(coreCrystal);
    this.spinners.push({ obj: coreCrystal, axis: 'y', speed: 1.8 });

    const gimbal1 = new Mesh(this.trackGeo(new TorusGeometry(0.042, 0.0038, 8, 36)), celestialGold);
    gimbal1.rotation.x = 0.7;
    reactor.add(gimbal1);
    this.spinners.push({ obj: gimbal1, axis: 'y', speed: 1.2 });

    const gimbal2 = new Mesh(this.trackGeo(new TorusGeometry(0.052, 0.0028, 8, 36)), astralMagenta);
    gimbal2.rotation.z = 0.9;
    enableBloom(gimbal2);
    reactor.add(gimbal2);
    this.spinners.push({ obj: gimbal2, axis: 'x', speed: -1.4 });
    this.group.add(reactor);

    // 4. Sculpted Rear Concentric Sacred-Geometry Astrolabe Thruster Gate (BEHIND tail at z = -0.56 — NEVER obscures plane body!)
    const gate = new Group();
    gate.position.set(0, 0.025, -0.56);

    // Outer 24K gold mechanical astrolabe ring with 8 radial star-prongs
    const outerWheel = new Group();
    outerWheel.add(new Mesh(this.trackGeo(new TorusGeometry(0.225, 0.0068, 10, 64)), celestialGold));
    const prongGeo = this.trackGeo(new ConeGeometry(0.009, 0.048, 4));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const p = new Mesh(prongGeo, i % 2 === 0 ? celestialGold : starGoldGlow);
      p.position.set(Math.cos(a) * 0.245, Math.sin(a) * 0.245, 0);
      p.rotation.z = a - Math.PI / 2;
      if (i % 2 === 1) enableBloom(p);
      outerWheel.add(p);
    }
    gate.add(outerWheel);
    this.spinners.push({ obj: outerWheel, axis: 'z', speed: 0.42 });

    // Middle luminous cyan rune halo
    const midWheel = new Group();
    const midRing = new Mesh(this.trackGeo(new TorusGeometry(0.162, 0.0042, 8, 64)), starCyan);
    enableBloom(midRing);
    midWheel.add(midRing);
    const nodeGeo = this.trackGeo(new IcosahedronGeometry(0.011, 0));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const node = new Mesh(nodeGeo, i % 2 === 0 ? starGoldGlow : astralMagenta);
      node.position.set(Math.cos(a) * 0.162, Math.sin(a) * 0.162, 0);
      enableBloom(node);
      midWheel.add(node);
    }
    gate.add(midWheel);
    this.spinners.push({ obj: midWheel, axis: 'z', speed: -0.68 });

    // Inner astral-violet focus ring
    const innerRing = new Mesh(this.trackGeo(new TorusGeometry(0.105, 0.0032, 8, 48)), astralMagenta);
    enableBloom(innerRing);
    gate.add(innerRing);
    this.group.add(gate);

    // Sculpted central obsidian-gold singularity nozzle + flanking twin accelerator pylons
    const nozzleGeo = this.trackGeo(new CylinderGeometry(0.042, 0.032, 0.12, 12));
    nozzleGeo.rotateX(Math.PI / 2);
    const mainNozzle = new Mesh(nozzleGeo, obsidian);
    mainNozzle.position.set(0, -0.012, -0.5);
    this.group.add(mainNozzle);

    const nozzleTrim = new Mesh(this.trackGeo(new TorusGeometry(0.036, 0.0048, 8, 28)), celestialGold);
    nozzleTrim.position.set(0, -0.012, -0.56);
    this.group.add(nozzleTrim);

    // 5. Prismatic Astral-Nova Main Plasma Plume + 3 Expanding Warp Ripple Rings!
    const mainPlume = createAfterburnerPlume({
      radius: 0.046,
      length: 1.18,
      coreColor: '#ffffff',
      midColor: '#5ff5ff',
      outerColor: '#a855f7',
      diamonds: 6,
      theme,
      disposables: this.disposables,
    });
    mainPlume.group.position.set(0, -0.012, -0.55);
    this.group.add(mainPlume.group);
    this.plumes.push(mainPlume);

    // Secondary golden twin booster plumes flanking main jet
    for (const sgn of [-1, 1] as const) {
      const subNozzle = new Mesh(this.trackGeo(new CylinderGeometry(0.019, 0.015, 0.09, 8)).rotateX(Math.PI / 2), obsidian);
      subNozzle.position.set(sgn * 0.068, -0.014, -0.49);
      this.group.add(subNozzle);

      const subPlume = createAfterburnerPlume({
        radius: 0.018,
        length: 0.68,
        coreColor: '#fffbeb',
        midColor: '#ffd86b',
        outerColor: '#e879f9',
        diamonds: 4,
        theme,
        disposables: this.disposables,
      });
      subPlume.group.position.set(sgn * 0.068, -0.014, -0.53);
      this.group.add(subPlume.group);
      this.plumes.push(subPlume);
    }

    // 3 Expanding Space-Warp Ripple Shock Rings surging downstream through the main plume
    for (let i = 0; i < 3; i++) {
      const wMat = this.trackMat(
        new MeshBasicMaterial({
          color: new Color(i % 2 === 0 ? '#5ff5ff' : '#ffd86b').multiplyScalar(theme === 'monument' ? 1.15 : 1.55),
          transparent: true,
          opacity: 0.75,
          blending: theme === 'monument' ? NormalBlending : AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      const wMesh = new Mesh(this.trackGeo(new TorusGeometry(0.085, 0.0032, 8, 40)), wMat);
      wMesh.position.set(0, -0.012, -0.62);
      enableBloom(wMesh);
      this.group.add(wMesh);
      this.warpRings.push({ mesh: wMesh, phase: i / 3, baseZ: -0.58 });
    }

    // 6. Double-Shell Prismatic Singularity Warp-Barrier + 10 Spiraling Wind-Vortex Arcs + Orbiting Prism Crystals
    this.addNoseEnergyBarrier({
      anchors,
      theme,
      radius: 0.102,
      length: 0.29,
      colorA: theme === 'monument' ? '#0891b2' : '#5ff5ff',
      colorB: theme === 'monument' ? '#9333ea' : '#e879f9',
      hexDensity: 14,
      streamCount: 10,
      streamSpread: 0.21,
      streamLength: 0.58,
      streamTwist: 0.55,
      doubleShell: true,
      collarMat: celestialGold,
      accentMat: starCyan,
      crystals: true,
    });
  }

  // ------------------------------------------------------------------ per-frame animation

  tick(t: number, flying: boolean, widgetMode: boolean): void {
    const power = flying ? 1.32 : widgetMode ? 0.78 : 1.0;
    const zScale = widgetMode ? 0.56 : flying ? 1.24 : 1.0;
    const shieldSpeed = flying ? 1.85 : widgetMode ? 0.85 : 1.0;

    for (const p of this.plumes) {
      p.group.scale.set(1, 1, zScale);
      for (const u of p.uniforms) {
        u.uTime.value = t;
        u.uPower.value = power;
      }
    }
    for (const u of this.timeUniforms) {
      u.uTime.value = t;
      if (u.uSpeed) u.uSpeed.value = shieldSpeed;
    }
    for (const s of this.spinners) s.obj.rotation[s.axis] = t * s.speed;

    if (this.crownObj) {
      this.crownObj.position.y = this.crownBaseY + 0.012 * Math.sin(t * 2.2);
    }

    // Gentle breathing formation oscillation on Tier 4's 6 hovering seraphic bit-wings
    for (const bw of this.bitWings) {
      const wave = Math.sin(t * 2.1 + bw.phase);
      const flare = Math.cos(t * 1.45 + bw.phase);
      bw.group.position.set(
        bw.basePos.x + bw.side * 0.016 * flare,
        bw.basePos.y + 0.018 * wave,
        bw.basePos.z + 0.01 * Math.sin(t * 1.7 + bw.phase),
      );
      bw.group.rotation.set(
        bw.baseRot[0] + 0.04 * wave,
        bw.baseRot[1] - bw.side * 0.045 * flare,
        bw.baseRot[2] + bw.side * 0.06 * wave,
      );
    }

    // Expanding Space-Warp Ripple Rings surging aft through Tier 4's Astral-Nova plume
    for (const wr of this.warpRings) {
      const u = (t * 0.85 + wr.phase) % 1;
      wr.mesh.visible = !widgetMode;
      wr.mesh.position.z = wr.baseZ - u * 0.92;
      const sc = 0.58 + u * 1.45;
      wr.mesh.scale.set(sc, sc, 1);
      (wr.mesh.material as MeshBasicMaterial).opacity = Math.min(1, u * 6) * (1 - u) * 0.82;
    }
  }

  private trackGeo<T extends BufferGeometry>(g: T): T {
    this.disposables.push(g);
    return g;
  }

  private trackMat<T extends Material>(m: T): T {
    this.disposables.push(m);
    return m;
  }

  clear(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
    this.plumes = [];
    this.timeUniforms = [];
    this.spinners = [];
    this.bitWings = [];
    this.warpRings = [];
    this.bitWingTips = [];
    this.crownObj = null;
    this.group.clear();
    this.skinMode = null;
  }
}
