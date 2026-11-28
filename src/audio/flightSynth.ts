// Procedural Web Audio flight synth + foley. No sample files. The AudioContext is created only inside a user
// gesture (`unlock()`). Master plan 4.5.
// Graph: voices -> instrument bus -> drive (WaveShaper) -> dry + generated-IR reverb -> master
//        foley -> sfx bus -> master;  master -> compressor (-18 dB, 4:1) -> limiter (-1 dBFS) -> analyser -> out
import type { FlightTrack } from '../sim/index';
import type { Grade } from '../spec/types';

export type SynthTimbre = 'musicbox' | 'synth' | 'retro';
export const SYNTH_TIMBRES: readonly SynthTimbre[] = ['musicbox', 'synth', 'retro'];
export const TIMBRE_LABEL: Record<SynthTimbre, string> = { musicbox: 'Music Box', synth: 'Synth', retro: '8-bit' };

const MODES: Record<Grade, number[]> = {
  S: [0, 2, 4, 6, 7, 9, 11], // Lydian
  A: [0, 2, 4, 5, 7, 9, 11], // Ionian
  B: [0, 2, 4, 5, 7, 9, 10], // Mixolydian
  C: [0, 2, 3, 5, 7, 9, 10], // Dorian
  D: [0, 1, 3, 5, 7, 8, 10], // Phrygian
  F: [0, 1, 3, 5, 6, 8, 10], // Locrian
};
/** Gate chord degrees (I, IV, vi, V, I). */
const GATE_DEGREES = [0, 3, 5, 4, 0];
const LOOKAHEAD = 0.1;

const mtof = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);
const dbToGain = (db: number): number => Math.pow(10, db / 20);

type Ctx = AudioContext;

interface FlightEvent {
  t: number;
  fired: boolean;
  run(when: number): void;
}

export class FlightSynth {
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private bus: GainNode | null = null;
  private sfx: GainNode | null = null;
  private echoBus: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private freq: Uint8Array<ArrayBuffer> | null = null;
  private userMuted = false;
  private directiveMuted = false;
  private grade: Grade = 'S';
  private rootMidi = 60;
  timbre: SynthTimbre = 'musicbox';
  private events: FlightEvent[] = [];
  private lastFlightT = 0;
  private energy = [0, 0, 0, 0];
  private drive: WaveShaperNode | null = null;

  get unlocked(): boolean {
    return this.ctx !== null;
  }

  get muted(): boolean {
    return this.userMuted || this.directiveMuted;
  }

  /** Must be called from a user gesture (pointerdown / keydown). Idempotent. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) as typeof AudioContext | undefined;
    if (!AC) return;
    const ctx = new AC({ latencyHint: 'interactive' });
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 4;
    comp.knee.value = 6;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -1;
    lim.knee.value = 0;
    lim.ratio.value = 20;
    lim.attack.value = 0.001;
    lim.release.value = 0.08;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.72;
    master.connect(comp).connect(lim).connect(analyser).connect(ctx.destination);

    const bus = ctx.createGain();
    bus.gain.value = 0.9;
    const drive = ctx.createWaveShaper();
    drive.curve = this.driveCurve(0);
    drive.oversample = '2x';
    const reverb = ctx.createConvolver();
    reverb.buffer = this.impulse(ctx, 1.8);
    const wet = ctx.createGain();
    wet.gain.value = 0.28;
    bus.connect(drive);
    drive.connect(master);
    drive.connect(reverb).connect(wet).connect(master);

    const sfx = ctx.createGain();
    sfx.gain.value = 1;
    sfx.connect(master);

    // Ghost echo: -18 dB, 1200 Hz low-pass, panned -0.4.
    const echo = ctx.createGain();
    echo.gain.value = dbToGain(-18);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1200;
    const pan = ctx.createStereoPanner();
    pan.pan.value = -0.4;
    echo.connect(lp).connect(pan).connect(reverb);
    pan.connect(master);

    const n = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = n.getChannelData(0);
    let s = 0x2545f491;
    for (let i = 0; i < d.length; i++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      d[i] = ((s >>> 0) / 4294967296) * 2 - 1;
    }
    this.noiseBuf = n;
    this.master = master;
    this.bus = bus;
    this.sfx = sfx;
    this.echoBus = echo;
    this.analyser = analyser;
    this.freq = new Uint8Array(analyser.frequencyBinCount);
    this.drive = drive;
    this.applyGrade();
  }

  setMuted(m: boolean): void {
    this.userMuted = m;
    this.applyMute();
  }

  toggleMute(): boolean {
    this.setMuted(!this.userMuted);
    return this.muted;
  }

  /** `# @glider mute` directive (cosmetic, per source). */
  setDirectiveMute(m: boolean): void {
    this.directiveMuted = m;
    this.applyMute();
  }

  private applyMute(): void {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(this.muted ? 0 : 0.8, now, 0.03);
  }

  cycleTimbre(): SynthTimbre {
    const i = SYNTH_TIMBRES.indexOf(this.timbre);
    this.timbre = SYNTH_TIMBRES[(i + 1) % SYNTH_TIMBRES.length]!;
    this.note(this.rootMidi + 12, this.now() + 0.01, 0.5, 0.18);
    return this.timbre;
  }

  setGrade(grade: Grade, rootMidi = 60): void {
    this.grade = grade;
    this.rootMidi = Math.max(48, Math.min(72, Math.round(rootMidi)));
    this.applyGrade();
  }

  private applyGrade(): void {
    if (this.drive) this.drive.curve = this.driveCurve(this.grade === 'F' ? 0.55 : this.grade === 'D' ? 0.25 : 0);
  }

  // ------------------------------------------------------------------ energy for the HUD EQ bars

  /** 4 band energies in 0..1 (bass, low-mid, high-mid, air). */
  getEnergy(): number[] {
    if (this.analyser && this.freq && !this.muted) {
      this.analyser.getByteFrequencyData(this.freq);
      const f = this.freq;
      const bands: [number, number][] = [
        [1, 4],
        [4, 12],
        [12, 32],
        [32, 80],
      ];
      bands.forEach(([a, b], i) => {
        let sum = 0;
        for (let k = a; k < b; k++) sum += f[k]!;
        const v = Math.min(1, sum / (b - a) / 170);
        this.energy[i] = Math.max(v, this.energy[i]! * 0.86);
      });
    } else {
      for (let i = 0; i < 4; i++) this.energy[i] = this.energy[i]! * 0.88;
    }
    return this.energy;
  }

  // ------------------------------------------------------------------ flight scheduling

  /** Prepares gate chords, altitude arpeggio and the landing for a track (flight time t = 0 at release). */
  startFlight(track: FlightTrack, grade: Grade, rootMidi: number, ghost: FlightTrack | null): void {
    this.setGrade(grade, rootMidi);
    this.events = [];
    this.lastFlightT = -1;
    for (const g of track.gates) {
      this.events.push({ t: g.triggerTime, fired: false, run: (w) => (g.passed ? this.gateChord(g.index, w, g.result !== 'pass' && g.score < 70) : this.gateMiss(w)) });
    }
    // Glide arpeggio: one tick every 0.25 s while airborne, pitch follows altitude.
    const scale = MODES[grade];
    for (let t = 0.5; t < track.touchdownTime - 0.1; t += 0.25) {
      const i = Math.min(track.samples.length - 1, Math.round(t / track.dt));
      const alt = track.samples[i]!.y;
      const deg = Math.max(0, Math.min(13, Math.round((alt + 0.5) * 6)));
      const midi = this.rootMidi + 12 + scale[deg % 7]! + 12 * Math.floor(deg / 7);
      this.events.push({ t, fired: false, run: (w) => this.note(midi, w, 0.35, 0.07) });
    }
    this.events.push({ t: track.touchdownTime, fired: false, run: (w) => (track.crashed ? this.crash(w) : this.landing(w)) });
    if (ghost) {
      for (const g of ghost.gates) {
        this.events.push({ t: g.triggerTime, fired: false, run: (w) => this.gateChord(g.index, w, false, true) });
      }
    }
    this.events.sort((a, b) => a.t - b.t);
  }

  stopFlight(): void {
    this.events = [];
  }

  /** Called every frame with the flight clock; schedules everything due within the next 100 ms. */
  updateFlight(flightT: number): void {
    if (!this.ctx || flightT < this.lastFlightT - 0.05) {
      // Scrubbed backwards or not unlocked: re-arm future events.
      for (const e of this.events) if (e.t > flightT) e.fired = false;
    }
    this.lastFlightT = flightT;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const e of this.events) {
      if (e.fired || e.t > flightT + LOOKAHEAD) continue;
      e.fired = true;
      if (e.t < flightT - 0.15) continue; // stale (tab hidden / skipped)
      e.run(now + Math.max(0, e.t - flightT));
    }
  }

  // ------------------------------------------------------------------ musical events

  private now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  private degreeMidi(deg: number): number {
    const s = MODES[this.grade];
    return this.rootMidi + s[((deg % 7) + 7) % 7]! + 12 * Math.floor(deg / 7);
  }

  /** Passed gate: rising triad of the gate's degree, arpeggiated 30 ms, plus shimmer. */
  private gateChord(index: number, when: number, suspended: boolean, ghost = false): void {
    const d = GATE_DEGREES[index] ?? 0;
    const tones = suspended ? [d, d + 1, d + 4] : [d, d + 2, d + 4, d + 7];
    if (this.grade === 'S' && index === 4 && !suspended) tones.push(d + 3, d + 6); // Imaj7#11 colour
    tones.forEach((deg, i) => this.note(this.degreeMidi(deg) + 12, when + i * 0.03, 1.1, ghost ? 0.5 : 0.16, ghost));
    if (!ghost) this.shimmer(when + 0.05);
  }

  /** Missed gate: root + b2 + tritone cluster, detuned, plus a noise gust and buzz. */
  private gateMiss(when: number): void {
    const r = this.rootMidi + 12;
    for (const [k, semi] of [0, 1, 6].entries()) this.note(r + semi, when + k * 0.012, 0.7, 0.1, false, (k - 1) * 18);
    this.noise(when, 0.45, 'bandpass', 900, 300, 0.2, 1.4);
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(mtof(r - 24), when);
    o.frequency.linearRampToValueAtTime(mtof(r - 26), when + 0.3);
    const g = this.env(when, 0.005, 0.32, 0.06);
    o.connect(g).connect(this.bus!);
    o.start(when);
    o.stop(when + 0.4);
  }

  /** Clean landing: sparkling major-9th arpeggio. */
  private landing(when: number): void {
    const r = this.rootMidi + 12;
    [0, 4, 7, 11, 14, 19, 23, 26].forEach((s, i) => this.note(r + s, when + i * 0.07, 1.4, 0.13));
    this.shimmer(when + 0.5);
    this.thump(when, 0.12);
  }

  /** Crash: comical descending slide whistle + paper thump + crumple. */
  private crash(when: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(1500, when - 0.55);
    o.frequency.exponentialRampToValueAtTime(220, when);
    const vib = ctx.createOscillator();
    vib.frequency.value = 7;
    const vg = ctx.createGain();
    vg.gain.value = 18;
    vib.connect(vg).connect(o.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, Math.max(0, when - 0.55));
    g.gain.linearRampToValueAtTime(0.12, when - 0.45);
    g.gain.linearRampToValueAtTime(0.0001, when + 0.05);
    o.connect(g).connect(this.sfx!);
    const start = Math.max(this.now(), when - 0.55);
    o.start(start);
    vib.start(start);
    o.stop(when + 0.1);
    vib.stop(when + 0.1);
    this.thump(when, 0.5);
    this.noise(when + 0.02, 0.6, 'bandpass', 2600, 900, 0.18, 0.9);
  }

  // ------------------------------------------------------------------ foley (all procedural)

  /** Soft paper rustle on assembly / morph. */
  rustle(): void {
    if (!this.ok()) return;
    const w = this.now() + 0.01;
    this.noise(w, 0.12, 'bandpass', 4500, 3000, dbToGain(-12) * 0.6, 1.2);
    for (let i = 0; i < 3; i++) this.noise(w + 0.03 + i * 0.025, 0.012, 'highpass', 6000, 6000, 0.05, 0.7);
  }

  /** Metallic spring clink + floor bounces when a paperclip unclips. */
  clink(): void {
    if (!this.ok()) return;
    const ctx = this.ctx!;
    const w = this.now() + 0.01;
    for (const [f, a] of [
      [2400, 0.16],
      [5900, 0.08],
    ] as const) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      const mod = ctx.createOscillator();
      mod.frequency.value = f * 1.41;
      const mg = ctx.createGain();
      mg.gain.value = f * 0.35;
      mod.connect(mg).connect(o.frequency);
      const g = this.env(w, 0.002, 0.35, a);
      o.connect(g).connect(this.sfx!);
      o.start(w);
      mod.start(w);
      o.stop(w + 0.4);
      mod.stop(w + 0.4);
    }
    for (let i = 0; i < 2; i++) this.noise(w + 0.28 + i * 0.16, 0.015, 'highpass', 3000, 3000, dbToGain(-14) * Math.pow(0.5, i), 0.7);
  }

  /** Crystal chime when a hex shield snaps on. */
  chime(): void {
    if (!this.ok()) return;
    const w = this.now() + 0.01;
    [0, 7, 12, 19].forEach((s, i) => this.note(84 + s, w + i * 0.045, 1.6, 0.09, false, 0, 'musicbox'));
  }

  /** Dramatic sabotage sting when Lord Spaghetti injects the 6 bad-code curses! */
  sabotageImpact(): void {
    if (!this.ok()) return;
    const ctx = this.ctx!;
    const w = this.now() + 0.01;
    // Deep ominous sub-drop + tritone slash
    const sub = ctx.createOscillator();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(110, w);
    sub.frequency.exponentialRampToValueAtTime(34, w + 0.9);
    const sg = this.env(w, 0.008, 0.95, 0.24);
    sub.connect(sg).connect(this.sfx!);
    sub.start(w);
    sub.stop(w + 1.05);
    [48, 54, 61, 66].forEach((m, i) => this.note(m, w + i * 0.055, 0.85, 0.12, false, (i - 1.5) * 22, 'synth'));
    this.noise(w, 0.55, 'bandpass', 2400, 320, 0.26, 2.4);
    this.crackle(0.5);
  }

  /** Shattered shield + 5 iron paperclips slamming onto the broken draft plane. */
  shatterAndClink(): void {
    if (!this.ok()) return;
    const w = this.now() + 0.01;
    [96, 91, 87, 80, 73].forEach((m, i) => this.note(m, w + i * 0.035, 0.42, 0.09, false, i * 19, 'musicbox'));
    this.noise(w, 0.38, 'highpass', 5200, 1800, 0.16, 1.2);
    this.thump(w + 0.18, 0.34);
    for (let i = 0; i < 4; i++) {
      window.setTimeout(() => this.clink(), 90 + i * 110);
    }
  }

  /** Heroic rebirth oath chord when the Reborn Grandmaster vows to reclaim Pro-Max-Ultra! */
  rebornOath(): void {
    if (!this.ok()) return;
    const w = this.now() + 0.01;
    [62, 69, 74, 78, 86].forEach((m, i) => this.note(m, w + i * 0.065, 1.5, 0.12, false, 0, 'musicbox'));
    this.shimmer(w + 0.25);
  }

  /** Electric Tesla crackle: 60 -> 240 Hz charge hum, then a swept noise discharge. */
  crackle(duration = 0.45): void {
    if (!this.ok()) return;
    const ctx = this.ctx!;
    const w = this.now() + 0.01;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(60, w);
    o.frequency.exponentialRampToValueAtTime(240, w + duration);
    const g = this.env(w, duration * 0.8, 0.12, dbToGain(-10) * 0.35);
    o.connect(g).connect(this.sfx!);
    o.start(w);
    o.stop(w + duration + 0.2);
    for (let i = 0; i < 7; i++) this.noise(w + i * (duration / 7), 0.03, 'bandpass', 2000 + i * 600, 1500, 0.12, 3);
    this.noise(w + duration, 0.45, 'bandpass', 5000, 600, dbToGain(-10) * 0.6, 2);
  }

  // ------------------------------------------------------------------ primitives

  private ok(): boolean {
    return !!this.ctx && !this.muted && this.ctx.state === 'running';
  }

  private env(when: number, attack: number, decay: number, peak: number): GainNode {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), when + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, when + attack + decay);
    return g;
  }

  /** One voice in the current timbre. */
  note(midi: number, when: number, dur: number, gain: number, ghost = false, detuneCents = 0, timbre: SynthTimbre = this.timbre): void {
    const ctx = this.ctx;
    if (!ctx || !this.bus || this.muted) return;
    const out = ghost ? this.echoBus! : this.bus;
    const glitch = this.grade === 'F' ? (Math.sin(midi * 12.9898) * 43758.5453) % 1 : 0;
    const detune = detuneCents + glitch * 35;
    const f = mtof(midi);
    const stopAt = when + dur + 0.1;
    if (timbre === 'musicbox') {
      const g = this.env(when, 0.002, dur, gain);
      for (const [mul, amp] of [
        [1, 1],
        [2, 0.3],
        [5.4, 0.08],
      ] as const) {
        const o = ctx.createOscillator();
        o.frequency.value = f * mul;
        o.detune.value = detune;
        const a = ctx.createGain();
        a.gain.value = amp;
        o.connect(a).connect(g);
        o.start(when);
        o.stop(stopAt);
      }
      g.connect(out);
    } else if (timbre === 'synth') {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 8;
      lp.frequency.setValueAtTime(300, when);
      lp.frequency.exponentialRampToValueAtTime(3000, when + Math.min(0.3, dur * 0.5));
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(gain * 0.7, when + 0.01);
      g.gain.exponentialRampToValueAtTime(gain * 0.42, when + 0.1);
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      for (const c of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        o.detune.value = c + detune;
        o.connect(lp);
        o.start(when);
        o.stop(stopAt);
      }
      lp.connect(g).connect(out);
    } else {
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain * 0.55, when);
      g.gain.setValueAtTime(0, when + Math.min(dur, 0.16));
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = f;
      o.detune.value = detune;
      o.connect(g);
      o.start(when);
      o.stop(when + 0.2);
      const b = ctx.createOscillator();
      b.type = 'triangle';
      b.frequency.value = f / 2;
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(gain * 0.4, when);
      bg.gain.setValueAtTime(0, when + 0.12);
      b.connect(bg).connect(out);
      b.start(when);
      b.stop(when + 0.2);
      g.connect(out);
    }
  }

  private shimmer(when: number): void {
    this.noise(when, 0.5, 'highpass', 7000, 7000, 0.04, 0.6);
  }

  private thump(when: number, gain: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfx) return;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(120, when);
    o.frequency.exponentialRampToValueAtTime(48, when + 0.25);
    const g = this.env(when, 0.004, 0.4, gain);
    o.connect(g).connect(this.sfx);
    o.start(when);
    o.stop(when + 0.5);
  }

  private noise(when: number, dur: number, type: BiquadFilterType, f0: number, f1: number, gain: number, q: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuf || !this.sfx || this.muted) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = ctx.createBiquadFilter();
    flt.type = type;
    flt.Q.value = q;
    flt.frequency.setValueAtTime(f0, when);
    flt.frequency.exponentialRampToValueAtTime(Math.max(40, f1), when + dur);
    const g = this.env(when, Math.min(0.01, dur * 0.2), dur, gain);
    src.connect(flt).connect(g).connect(this.sfx);
    src.start(when, (when * 7.31) % 0.5);
    src.stop(when + dur + 0.05);
  }

  private driveCurve(amount: number): Float32Array<ArrayBuffer> {
    const n = 1024;
    const c = new Float32Array(n);
    const k = amount * 40;
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      c[i] = k > 0 ? ((1 + k) * x) / (1 + k * Math.abs(x)) : x;
    }
    return c;
  }

  private impulse(ctx: Ctx, seconds: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    let s = 0x1234567;
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        s = (Math.imul(s, 1103515245) + 12345) >>> 0;
        d[i] = ((s / 4294967296) * 2 - 1) * Math.pow(1 - i / len, 3.2);
      }
    }
    return buf;
  }
}
