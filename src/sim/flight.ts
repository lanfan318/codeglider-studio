// Deterministic guided flight through the 5 dimension gates. Pure TypeScript: no three, no DOM, no audio.
// Aircraft physics use the base spec. Classroom submissions supply the landing outcome from grading.
//
// Model: a point mass integrated with semi-implicit Euler at 1/120 s. Aerodynamic parameters (lift slope,
// CLmax, drag polar, mass, static margin) come from `spec.base`; they set cruise speed, L/D, sink rate and
// turbulence response. A guidance acceleration steers the trajectory onto a spline that is decided by the
// rules first (pass = gate centre, miss = outside the ring), so physics stays believable and the verdict
// stays exact. If the measured result at a gate disagrees with the rule, guidance weight is raised and the
// flight re-run (max 5 runs).
import { mulberry32 } from '../analysis/hash';
import { WEIGHTS } from '../spec/scorer';
import type { DimensionId, GateDimension, GateResult, OrigamiChimeraSpec } from '../spec/types';

// ------------------------------------------------------------------ course constants (units: L, s)

export const SIM_DT = 1 / 120;
export const SAMPLE_DT = 1 / 60;
export const GRAVITY = 2.2;
/** Course length unit (fuselage length L = 1) to reported real-world metres. */
export const METERS_PER_L = 12;
export const COURSE_FLOOR_Y = -0.56;
/** Height of the glider centre above the floor when resting on its belly. */
export const CONTACT_CLEARANCE = 0.07;
export const RAIL_END_Z = 0.6;
export const RAIL_TIME = 0.45;
export const GATE_RADIUS = 0.7;
/** Gate verdict thresholds (milestone brief): a dimension score >= 60 flies through the gate. */
export const PASS_SCORE = 60;
/** Weighted flight score below which the glider stalls and crashes early. */
export const CRASH_SCORE = 50;
export const HOLD_AFTER_END = 1.0;

export interface CourseGate {
  z: number;
  y: number;
  x: number;
}

/** Gates 1-5 in order: structure, modularity, naming, readability, hygiene. */
export const COURSE_GATES: readonly CourseGate[] = [
  { z: 2.6, y: 0.55, x: -0.32 },
  { z: 5.4, y: 0.8, x: 0.32 },
  { z: 8.4, y: 0.86, x: -0.32 },
  { z: 11.6, y: 0.6, x: 0.32 },
  { z: 15.0, y: 0.2, x: 0 },
];

const GATE_ORDER: readonly GateDimension[] = ['structure', 'modularity', 'naming', 'readability', 'hygiene'];

const CONTACT_Y = COURSE_FLOOR_Y + CONTACT_CLEARANCE;

/** L/D calibration targets by flight-score band (master plan 4.1). */
const LD_TARGET: [number, number][] = [
  [90, 10],
  [80, 8.5],
  [70, 7],
  [60, 5.5],
  [45, 4],
  [0, 2.5],
];

/** Zero-lift drag of each wing family (before hardware). */
const CD_WING: Record<string, number> = { royal_glider: 0.012, supersonic_dart: 0.014, fractal_batwing: 0.02, ragged_scrap: 0.04 };

// ------------------------------------------------------------------ public types

export interface FlightSample {
  t: number;
  x: number;
  y: number;
  z: number;
  pitch: number;
  yaw: number;
  roll: number;
  speed: number;
}

export interface FlightGate {
  index: number;
  dimension: GateDimension;
  score: number;
  /** Rule verdict: score >= 60 (or saved by a hex shield). The trajectory is guided to honour it. */
  passed: boolean;
  /** Original spec gate result (pass / graze / miss) for chord colour. */
  result: GateResult;
  shieldSaved: boolean;
  /** False when the glider crashed before reaching this gate. */
  reached: boolean;
  x: number;
  y: number;
  z: number;
  radius: number;
  /** Flight time the glider crosses the gate plane (or the crash time + stagger when unreached). */
  triggerTime: number;
  /** Measured crossing point and radial distance from the gate centre (L). */
  hitX: number;
  hitY: number;
  rho: number;
}

export interface AeroParams {
  mass: number;
  area: number;
  aspect: number;
  clAlpha: number;
  clMax: number;
  cd0: number;
  oswald: number;
  /** Calibrated lift-to-drag ratio. */
  ld: number;
  /** Static margin after lead weights. */
  staticMargin: number;
  asymmetry: number;
  damage: number;
  /** Cruise speed (L/s). */
  cruise: number;
  /** 0..1 turbulence sensitivity. */
  gust: number;
}

export interface FlightTrack {
  dt: number;
  samples: FlightSample[];
  gates: FlightGate[];
  /** Ground distance from the rail exit to the resting point (m). */
  distanceM: number;
  /** Peak altitude above the floor (m). */
  peakAltM: number;
  durationSec: number;
  /** Time the glider touches the floor (landing or crash). */
  touchdownTime: number;
  crashed: boolean;
  impactPoint: { x: number; y: number; z: number };
  gatesPassed: number;
  flightScore: number;
  aero: AeroParams;
  /** Guidance runs needed to make the measured gate results agree with the rule (1..5). */
  runs: number;
  /** Measured gate results agree with the rule verdicts. */
  agrees: boolean;
}

// ------------------------------------------------------------------ helpers

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Weighted 0-100 score from the dimension scores (same weights as the scorer). */
export function flightScoreOf(scores: Record<DimensionId, number>): number {
  let sum = 0;
  let w = 0;
  for (const k of Object.keys(WEIGHTS) as DimensionId[]) {
    sum += (scores[k] ?? 0) * WEIGHTS[k];
    w += WEIGHTS[k];
  }
  return w > 0 ? sum / w : 0;
}

function ldTarget(score: number): number {
  for (const [min, ld] of LD_TARGET) if (score >= min) return ld;
  return 2.5;
}

/** Aerodynamics from `spec.base` only (master plan 4.1 formulas, calibrated to the L/D table). */
export function aeroFor(spec: Pick<OrigamiChimeraSpec, 'base' | 'scores'>): AeroParams {
  const b = spec.base;
  const w = b.wings;
  const area = Math.max(0.05, 2 * w.halfSpan * ((w.rootChord + w.tipChord) / 2));
  const aspect = (2 * w.halfSpan) ** 2 / area;
  const clAlpha = (2 * Math.PI * aspect) / (2 + Math.sqrt(aspect * aspect + 4));
  const clMax = w.clMax * (0.7 + (0.3 * spec.scores.modularity) / 100) * (1 - 0.4 * w.damage);
  let hwDrag = 0;
  let hwMass = 0;
  let lead = 0;
  for (const it of b.hardware.items) {
    hwDrag += it.drag * it.count;
    hwMass += it.mass * it.count;
    if (it.kind === 'lead_weight') lead += it.count;
  }
  const cd0 = Math.max(0.008, b.nose.drag + (CD_WING[w.variant] ?? 0.02) + hwDrag + b.paper.dragAdd + 0.004 * b.tail.fins.length);
  const mass = 1.0 * b.paper.massFactor + hwMass;
  const staticMargin = b.tail.stability - 0.08 * lead;
  // Natural best L/D of the drag polar, then calibrated to the grade table within +-10 %.
  const natural = 0.5 * Math.sqrt((Math.PI * w.oswald * aspect) / cd0);
  const target = ldTarget(flightScoreOf(spec.scores));
  const ld = target * (1 + 0.1 * Math.tanh((natural - 5) / 5));
  const cruise = 1.5 + 0.08 * ld;
  const gust = clamp(0.15 + 0.5 * (1 - clamp(staticMargin, 0, 1)) + 0.6 * Math.abs(w.asymmetry) + 2 * (mass - 1), 0.1, 1);
  return { mass, area, aspect, clAlpha, clMax, cd0, oswald: w.oswald, ld, staticMargin, asymmetry: w.asymmetry, damage: w.damage, cruise, gust };
}

// ------------------------------------------------------------------ spline of guidance targets

interface Key {
  z: number;
  y: number;
  x: number;
}

/** Cubic Hermite through keys (sorted by z) with Catmull-Rom tangents; fixed end slopes. */
class Path {
  private readonly my: number[];
  private readonly mx: number[];
  constructor(
    private readonly k: Key[],
    startSlopeY: number,
    endSlopeY: number,
  ) {
    const n = k.length;
    this.my = k.map((_, i) => (i === 0 ? startSlopeY : i === n - 1 ? endSlopeY : (k[i + 1]!.y - k[i - 1]!.y) / (k[i + 1]!.z - k[i - 1]!.z)));
    this.mx = k.map((_, i) => (i === 0 || i === n - 1 ? 0 : (k[i + 1]!.x - k[i - 1]!.x) / (k[i + 1]!.z - k[i - 1]!.z)));
  }
  /** Returns [y, dy/dz, d2y/dz2, x, dx/dz, d2x/dz2]. */
  at(z: number): [number, number, number, number, number, number] {
    const k = this.k;
    const last = k.length - 1;
    if (z <= k[0]!.z) return [k[0]!.y, this.my[0]!, 0, k[0]!.x, 0, 0];
    if (z >= k[last]!.z) return [k[last]!.y + this.my[last]! * (z - k[last]!.z), this.my[last]!, 0, k[last]!.x, 0, 0];
    let i = 0;
    while (i < last - 1 && z > k[i + 1]!.z) i++;
    const a = k[i]!;
    const b = k[i + 1]!;
    const h = b.z - a.z;
    const s = (z - a.z) / h;
    const herm = (p0: number, p1: number, m0: number, m1: number): [number, number, number] => {
      const s2 = s * s;
      const s3 = s2 * s;
      const v = (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * h * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * h * m1;
      const d = ((6 * s2 - 6 * s) * p0 + (3 * s2 - 4 * s + 1) * h * m0 + (-6 * s2 + 6 * s) * p1 + (3 * s2 - 2 * s) * h * m1) / h;
      const dd = ((12 * s - 6) * p0 + (6 * s - 4) * h * m0 + (-12 * s + 6) * p1 + (6 * s - 2) * h * m1) / (h * h);
      return [v, d, dd];
    };
    const [y, dy, ddy] = herm(a.y, b.y, this.my[i]!, this.my[i + 1]!);
    const [x, dx, ddx] = herm(a.x, b.x, this.mx[i]!, this.mx[i + 1]!);
    return [y, dy, ddy, x, dx, ddx];
  }
}

// ------------------------------------------------------------------ flight plan

interface GatePlan {
  index: number;
  dimension: GateDimension;
  score: number;
  passed: boolean;
  result: GateResult;
  shieldSaved: boolean;
  reached: boolean;
  aim: Key;
  gate: CourseGate;
}

interface Plan {
  crash: boolean;
  gates: GatePlan[];
  /** Guidance end point: touchdown (landing) or impact (crash). */
  end: Key;
  restTarget: number;
  quality: number;
}

type QuizOutcome = 'pass' | 'fail';

function planFlight(spec: Pick<OrigamiChimeraSpec, 'base' | 'scores' | 'gates' | 'seed'>, aero: AeroParams, rng: () => number, quizOutcome?: QuizOutcome): Plan {
  const fs = flightScoreOf(spec.scores);
  const crash = quizOutcome === undefined ? fs < CRASH_SCORE : quizOutcome === 'fail';
  const qa = clamp((aero.ld - 2.5) / 7.5, 0, 1);
  const quality = clamp(0.85 * clamp((fs - 50) / 50, 0, 1) + 0.15 * qa, 0, 1);
  const r = GATE_RADIUS;

  const gates: GatePlan[] = GATE_ORDER.map((dim, i) => {
    const g = COURSE_GATES[i]!;
    const sg = spec.gates.find((x) => x.dimension === dim) ?? spec.gates[i];
    const score = sg?.score ?? spec.scores[dim] ?? 0;
    const shieldSaved = sg?.shieldSaved ?? false;
    const passed = score >= PASS_SCORE || shieldSaved;
    const side = rng() < 0.5 ? -1 : 1;
    // Pass: through the centre (a little low and off-centre for marginal scores). Miss: deflected by a
    // downdraft past the outer edge of the ring (rho ~ 1.25 r).
    const marginal = passed ? clamp((75 - score) / 15, 0, 1) : 0;
    const missY = Math.max(CONTACT_Y + 0.14, g.y - 1.0 * r);
    const missX = Math.sqrt(Math.max(0, (1.25 * r) ** 2 - (g.y - missY) ** 2));
    const aim: Key = passed
      ? { z: g.z, y: g.y - 0.28 * r * marginal, x: g.x + side * 0.18 * r * marginal }
      : { z: g.z, y: missY, x: g.x + side * missX };
    return { index: i, dimension: dim, score, passed, result: sg?.result ?? (passed ? 'pass' : 'miss'), shieldSaved, reached: true, aim, gate: g };
  });

  let end: Key;
  let restTarget: number;
  if (crash) {
    // Stall and crash 14-32 m out.
    const d = 14 + 18 * clamp((fs - 30) / 20, 0, 1);
    let zImp = RAIL_END_Z + d / METERS_PER_L;
    for (const g of gates) g.reached = g.gate.z < zImp - 0.05;
    const lastReached = [...gates].reverse().find((g) => g.reached);
    if (lastReached) zImp = Math.max(zImp, lastReached.aim.z + 0.6 * (lastReached.aim.y - CONTACT_Y) + 0.15);
    zImp = Math.min(zImp, RAIL_END_Z + 31.5 / METERS_PER_L);
    for (const g of gates) g.reached = g.gate.z < zImp - 0.05;
    end = { z: zImp, y: CONTACT_Y, x: (lastReached?.aim.x ?? 0) * 0.6 + (rng() - 0.5) * 0.3 };
    restTarget = zImp + 0.08;
  } else {
    const d = 180 + 48 * quality;
    restTarget = RAIL_END_Z + d / METERS_PER_L;
    end = { z: restTarget - 0.8, y: CONTACT_Y, x: (rng() - 0.5) * 0.4 };
  }
  return { crash, gates, end, restTarget, quality };
}

// ------------------------------------------------------------------ integration

interface RunResult {
  samples: FlightSample[];
  gates: FlightGate[];
  touchdownTime: number;
  restZ: number;
  agrees: boolean;
}

function smoothNoise(rng: () => number): (t: number) => number {
  const comps = [0, 1, 2].map((i) => ({ w: (1.3 + rng() * 1.7) * (i + 1), p: rng() * Math.PI * 2, a: 1 / (i + 1) }));
  return (t) => comps.reduce((s, c) => s + c.a * Math.sin(c.w * t + c.p), 0) / 1.83;
}

function run(plan: Plan, aero: AeroParams, seed: number, weight: number): RunResult {
  const rng = mulberry32((seed ^ 0x5f3759df) >>> 0);
  const nY = smoothNoise(rng);
  const nX = smoothNoise(rng);
  const nP = smoothNoise(rng);
  const reached = plan.gates.filter((g) => g.reached);
  const keys: Key[] = [{ z: RAIL_END_Z, y: 0, x: 0 }, ...reached.map((g) => g.aim), plan.end];
  const endSlope = plan.crash ? -1.5 : -0.06;
  const path = new Path(keys, 0.02, endSlope);
  const turb = (plan.crash ? 1.4 : 0.25 + 1.1 * (1 - plan.quality)) * aero.gust;
  const kp = 40 * weight;
  const kd = 2 * Math.sqrt(kp);
  const stallZ = plan.crash ? plan.end.z - 0.9 : Infinity;

  let t = 0;
  let x = 0;
  let y = 0;
  let z = 0;
  let vx = 0;
  let vy = 0;
  let vz = 0;
  let pitch = 0;
  let roll = 0;
  let ax = 0;
  let phase: 'rail' | 'air' | 'ground' | 'rest' = 'rail';
  let touchdownTime = -1;
  let restTime = -1;
  let restZ = 0;
  let wobbleT = -10;
  let wobbleSide = 1;
  let stallT = -1;
  const crumple = { pitch: -0.55 - rng() * 0.2, roll: (rng() - 0.5) * 1.1 };
  const samples: FlightSample[] = [];
  const gates: FlightGate[] = plan.gates.map((g) => ({
    index: g.index,
    dimension: g.dimension,
    score: g.score,
    passed: g.passed,
    result: g.result,
    shieldSaved: g.shieldSaved,
    reached: g.reached,
    x: g.gate.x,
    y: g.gate.y,
    z: g.gate.z,
    radius: GATE_RADIUS,
    triggerTime: -1,
    hitX: g.aim.x,
    hitY: g.aim.y,
    rho: Math.hypot(g.aim.x - g.gate.x, g.aim.y - g.gate.y),
  }));
  let nextGate = 0;
  const stepsPerSample = Math.round(SAMPLE_DT / SIM_DT);
  const maxT = 30;
  for (let step = 0; t <= maxT; step++) {
    if (step % stepsPerSample === 0) {
      const sp = Math.hypot(vx, vy, vz);
      samples.push({ t, x, y, z, pitch, yaw: Math.atan2(vx, Math.max(0.05, vz)), roll, speed: sp });
      if (phase === 'rest' && t - restTime >= HOLD_AFTER_END) break;
    }
    const dt = SIM_DT;
    const pz = z;
    const px = x;
    const py = y;
    if (phase === 'rail') {
      const s = Math.min(1, (t + dt) / RAIL_TIME);
      z = RAIL_END_Z * s * s;
      vz = (2 * RAIL_END_Z * s) / RAIL_TIME;
      pitch = 0.02 * s;
      if (s >= 1) phase = 'air';
    } else if (phase === 'air') {
      const [yT, dyT, ddyT, xT, dxT, ddxT] = path.at(z);
      const stalled = z >= stallZ;
      if (stalled && stallT < 0) stallT = t;
      // Speed: relax to cruise; trade altitude for speed; drag from the calibrated polar.
      const cruise = stalled ? aero.cruise * 0.55 : aero.cruise;
      const az = 0.7 * (cruise - vz) - (GRAVITY / aero.ld) * 0.12 - 0.45 * GRAVITY * (vy / Math.max(0.4, vz));
      vz = Math.max(0.35, vz + az * dt);
      const since = t - wobbleT;
      const wob = since >= 0 && since < 1.6 ? Math.exp(-2.2 * since) * Math.sin(13 * since) : 0;
      const gy = turb * 0.9 * nY(t) - (since >= 0 && since < 0.6 ? 1.2 * Math.exp(-5 * since) : 0);
      const gx = turb * 0.9 * nX(t) + aero.asymmetry * 0.25 + wobbleSide * 2.4 * wob;
      const ffY = ddyT * vz * vz + dyT * az;
      const ffX = ddxT * vz * vz + dxT * az;
      const ay = ffY + kp * (yT - y) + kd * (dyT * vz - vy) + gy;
      ax = ffX + kp * (xT - x) + kd * (dxT * vz - vx) + gx;
      vy += ay * dt;
      vx += ax * dt;
      // Visual attitude: flight-path angle + trim AoA (CL / CLalpha) + gusts; stall pitches up then dives.
      const aoa = clamp(GRAVITY * aero.mass / Math.max(0.3, 0.5 * vz * vz * aero.area * 8) / aero.clAlpha, 0, 0.25);
      let pT = Math.atan2(vy, vz) + aoa * 0.4 + 0.05 * turb * nP(t);
      if (stallT >= 0) {
        const s = t - stallT;
        pT += s < 0.25 ? 0.45 * (s / 0.25) : 0.45 - 1.4 * Math.min(1, (s - 0.25) / 0.4);
      }
      pitch += (pT - pitch) * Math.min(1, 9 * dt);
      const rT = clamp(0.6 * Math.atan(ax / GRAVITY) + 0.5 * wobbleSide * wob + 0.08 * turb * nP(t * 1.7), -0.75, 0.75);
      roll += (rT - roll) * Math.min(1, 7 * dt);
    } else if (phase === 'ground') {
      const mu = plan.crash ? 9 : 1.4;
      vz = Math.max(0, vz - mu * GRAVITY * dt);
      vx *= Math.exp(-6 * dt);
      vy = 0;
      y = CONTACT_Y;
      const tp = plan.crash ? crumple.pitch : 0.02;
      const tr = plan.crash ? crumple.roll : 0;
      pitch += (tp - pitch) * Math.min(1, (plan.crash ? 14 : 6) * dt);
      roll += (tr - roll) * Math.min(1, (plan.crash ? 10 : 5) * dt);
      if (vz <= 1e-4) {
        phase = 'rest';
        restTime = t;
        restZ = z;
      }
    }
    if (phase === 'air' || phase === 'ground') {
      x += vx * dt;
      y += vy * dt;
      z += vz * dt;
    }
    if (phase === 'air' && y <= CONTACT_Y && z > RAIL_END_Z + 0.2) {
      y = CONTACT_Y;
      phase = 'ground';
      touchdownTime = t + dt;
      if (plan.crash) vz *= 0.35;
    }
    // Gate plane crossings (interpolated between steps).
    while (nextGate < gates.length && z >= gates[nextGate]!.z && pz < gates[nextGate]!.z) {
      const g = gates[nextGate]!;
      const f = (g.z - pz) / Math.max(1e-9, z - pz);
      g.hitX = lerp(px, x, f);
      g.hitY = lerp(py, y, f);
      g.rho = Math.hypot(g.hitX - g.x, g.hitY - g.y);
      g.triggerTime = t + f * dt;
      if (phase === 'air') {
        if (g.passed) vy += 0.32; // thermal lift through a clean gate
        else {
          wobbleT = t;
          wobbleSide = g.hitX >= g.x ? 1 : -1;
        }
      }
      nextGate++;
    }
    t += dt;
  }
  if (restTime < 0) {
    restTime = t;
    restZ = z;
  }
  // Gates the glider never reached are judged at the crash, one after another.
  let k = 0;
  for (const g of gates) {
    if (g.triggerTime < 0) {
      g.reached = false;
      g.passed = false;
      g.triggerTime = Math.max(0, touchdownTime) + 0.18 * ++k;
    }
  }
  const agrees = gates.every((g) => !g.reached || (g.passed ? g.rho <= 0.7 * g.radius : g.rho > g.radius));
  return { samples, gates, touchdownTime: Math.max(0, touchdownTime), restZ, agrees };
}

/** Deterministic for a given spec and classroom verdict. */
export function simulateFlight(spec: Pick<OrigamiChimeraSpec, 'base' | 'scores' | 'gates' | 'seed'>, quizOutcome?: QuizOutcome): FlightTrack {
  const aero = aeroFor(spec);
  const plan = planFlight(spec, aero, mulberry32(spec.seed >>> 0), quizOutcome);
  let weight = 1;
  let runs = 0;
  let res: RunResult;
  do {
    runs++;
    res = run(plan, aero, spec.seed >>> 0, weight);
    if (!plan.crash && runs === 1) {
      // One correction pass so the slide ends at the planned resting distance.
      plan.end = { ...plan.end, z: Math.max(COURSE_GATES[4]!.z + 0.35, plan.end.z + (plan.restTarget - res.restZ)) };
      res = run(plan, aero, spec.seed >>> 0, weight);
    }
    if (res.agrees) break;
    weight += 0.25;
  } while (runs < 5);

  const last = res.samples[res.samples.length - 1]!;
  let peak = 0;
  for (const s of res.samples) peak = Math.max(peak, s.y - COURSE_FLOOR_Y);
  return {
    dt: SAMPLE_DT,
    samples: res.samples,
    gates: res.gates,
    distanceM: Math.round(Math.max(0, res.restZ - RAIL_END_Z) * METERS_PER_L * 10) / 10,
    peakAltM: Math.round(peak * METERS_PER_L * 10) / 10,
    durationSec: last.t,
    touchdownTime: res.touchdownTime,
    crashed: plan.crash,
    impactPoint: { x: last.x, y: last.y, z: last.z },
    gatesPassed: res.gates.filter((g) => g.passed).length,
    flightScore: flightScoreOf(spec.scores),
    aero,
    runs,
    agrees: res.agrees,
  };
}

/** Interpolated sample at flight time t (clamped to the track). */
export function sampleAt(track: FlightTrack, t: number): FlightSample {
  const s = track.samples;
  if (t <= 0) return s[0]!;
  const f = t / track.dt;
  const i = Math.floor(f);
  if (i >= s.length - 1) return s[s.length - 1]!;
  const a = s[i]!;
  const b = s[i + 1]!;
  const u = f - i;
  return {
    t,
    x: lerp(a.x, b.x, u),
    y: lerp(a.y, b.y, u),
    z: lerp(a.z, b.z, u),
    pitch: lerp(a.pitch, b.pitch, u),
    yaw: lerp(a.yaw, b.yaw, u),
    roll: lerp(a.roll, b.roll, u),
    speed: lerp(a.speed, b.speed, u),
  };
}
