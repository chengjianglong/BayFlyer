/**
 * Procedural flight audio (Web Audio API): no sound files, everything follows the simulation.
 *
 *  engine    4-cylinder piston drone: firing frequency = RPM / 60 * 2, saw + square + sine through
 *            a soft clipper and an RPM-tracking low-pass, with propeller throb (amplitude modulation)
 *  exhaust   band-passed noise that grows with throttle
 *  wind      band-passed noise whose pitch and level rise with airspeed, plus a high whistle in dives
 *  stall     pulsing two-tone warning horn
 *  crash     noise burst and low thump; the engine winds down with the propeller
 *  cabin     in the cockpit the mix is muffled (low-pass) and the engine is closer
 *
 * The graph can be built on any BaseAudioContext, so the same synth renders offline for tests.
 */

export interface AudioFrame {
  rpm: number;
  throttle: number; // 0..1
  speed: number; // m/s
  stalling: boolean;
  crashed: boolean;
  cockpit: boolean;
  paused: boolean;
  time: number; // seconds, for the horn's pulse
}

const MUTE_KEY = "bayflyer.muted";
const VOLUME = 0.7;

export class FlightSynth {
  readonly master: GainNode;
  private readonly cabin: BiquadFilterNode;
  private readonly oscA: OscillatorNode;
  private readonly oscB: OscillatorNode;
  private readonly oscC: OscillatorNode;
  private readonly lfo: OscillatorNode;
  private readonly engineLP: BiquadFilterNode;
  private readonly engineGain: GainNode;
  private readonly exhaustGain: GainNode;
  private readonly windBP: BiquadFilterNode;
  private readonly windGain: GainNode;
  private readonly whistleGain: GainNode;
  private readonly hornGain: GainNode;
  private readonly noise: AudioBuffer;
  private wasCrashed = false;
  muted = false;

  constructor(readonly ctx: BaseAudioContext) {
    const c = ctx;
    // Two seconds of white noise, shared by exhaust, wind and crash.
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    this.master = c.createGain();
    this.master.gain.value = 0;
    this.cabin = c.createBiquadFilter();
    this.cabin.type = "lowpass";
    this.cabin.frequency.value = 9000;
    this.cabin.connect(this.master).connect(c.destination);

    // --- Engine ---
    this.oscA = c.createOscillator();
    this.oscA.type = "sawtooth";
    this.oscB = c.createOscillator();
    this.oscB.type = "square";
    this.oscC = c.createOscillator();
    this.oscC.type = "sine";
    const mix = c.createGain();
    const gB = c.createGain();
    gB.gain.value = 0.35;
    const gC = c.createGain();
    gC.gain.value = 0.3;
    this.oscA.connect(mix);
    this.oscB.connect(gB).connect(mix);
    this.oscC.connect(gC).connect(mix);
    mix.gain.value = 0.5;

    // Soft clipping gives the drone some grit.
    const shaper = c.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.tanh(2.2 * x);
    }
    shaper.curve = curve;

    this.engineLP = c.createBiquadFilter();
    this.engineLP.type = "lowpass";
    this.engineLP.Q.value = 0.9;

    // Propeller throb: amplitude modulation around 0.75 +/- 0.25.
    const am = c.createGain();
    am.gain.value = 0.75;
    this.lfo = c.createOscillator();
    this.lfo.type = "sine";
    const lfoDepth = c.createGain();
    lfoDepth.gain.value = 0.25;
    this.lfo.connect(lfoDepth).connect(am.gain);

    this.engineGain = c.createGain();
    this.engineGain.gain.value = 0;
    mix.connect(shaper).connect(this.engineLP).connect(am).connect(this.engineGain).connect(this.cabin);

    // --- Exhaust rumble ---
    const exhaustSrc = this.loopNoise();
    const exhaustBP = c.createBiquadFilter();
    exhaustBP.type = "bandpass";
    exhaustBP.frequency.value = 180;
    exhaustBP.Q.value = 0.8;
    this.exhaustGain = c.createGain();
    this.exhaustGain.gain.value = 0;
    exhaustSrc.connect(exhaustBP).connect(this.exhaustGain).connect(this.cabin);

    // --- Wind ---
    const windSrc = this.loopNoise();
    this.windBP = c.createBiquadFilter();
    this.windBP.type = "bandpass";
    this.windBP.Q.value = 0.6;
    this.windGain = c.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(this.windBP).connect(this.windGain).connect(this.cabin);
    const whistleHP = c.createBiquadFilter();
    whistleHP.type = "bandpass";
    whistleHP.frequency.value = 3200;
    whistleHP.Q.value = 6;
    this.whistleGain = c.createGain();
    this.whistleGain.gain.value = 0;
    windSrc.connect(whistleHP).connect(this.whistleGain).connect(this.cabin);

    // --- Stall horn (two close tones) ---
    this.hornGain = c.createGain();
    this.hornGain.gain.value = 0;
    for (const f of [2550, 2870]) {
      const o = c.createOscillator();
      o.frequency.value = f;
      o.connect(this.hornGain);
      o.start();
    }
    this.hornGain.connect(this.master); // the horn is in the cockpit: not muffled

    for (const o of [this.oscA, this.oscB, this.oscC, this.lfo]) o.start();
  }

  private loopNoise(): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.loopStart = Math.random();
    src.start(0, Math.random() * 1.5);
    return src;
  }

  /** Impact: a decaying noise burst and a low thump. */
  crash() {
    const c = this.ctx;
    const t = c.currentTime;
    const burst = c.createBufferSource();
    burst.buffer = this.noise;
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(2400, t);
    lp.frequency.exponentialRampToValueAtTime(200, t + 1.4);
    const g = c.createGain();
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.6);
    burst.connect(lp).connect(g).connect(this.cabin);
    burst.start(t);
    burst.stop(t + 1.7);

    const thump = c.createOscillator();
    thump.frequency.setValueAtTime(90, t);
    thump.frequency.exponentialRampToValueAtTime(35, t + 0.6);
    const tg = c.createGain();
    tg.gain.setValueAtTime(0.8, t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
    thump.connect(tg).connect(this.cabin);
    thump.start(t);
    thump.stop(t + 0.9);
  }

  update(f: AudioFrame) {
    const t = this.ctx.currentTime;
    const ramp = (p: AudioParam, v: number, tc = 0.08) => p.setTargetAtTime(v, t, tc);

    if (f.crashed && !this.wasCrashed) this.crash();
    this.wasCrashed = f.crashed;

    // Engine: firing frequency of a 4-cylinder 4-stroke = 2 pulses per revolution.
    const rpm = Math.max(f.rpm, 0);
    const fire = Math.max((rpm / 60) * 2, 1);
    ramp(this.oscA.frequency, fire, 0.05);
    ramp(this.oscB.frequency, fire * 0.5 * 1.004, 0.05);
    ramp(this.oscC.frequency, fire * 2.01, 0.05);
    ramp(this.lfo.frequency, Math.max(fire * 0.25, 0.5), 0.05);
    ramp(this.engineLP.frequency, 260 + rpm * 0.55, 0.1);
    const running = Math.min(1, Math.max(0, (rpm - 150) / 400));
    const engine = running * (0.1 + 0.2 * f.throttle) * (f.cockpit ? 1.5 : 1);
    ramp(this.engineGain.gain, engine, 0.12);
    ramp(this.exhaustGain.gain, running * (0.05 + 0.25 * f.throttle) * (f.cockpit ? 1.2 : 1), 0.12);

    // Wind: louder and brighter with airspeed (quieter inside the cabin).
    const v = Math.max(f.speed, 0);
    ramp(this.windBP.frequency, 220 + v * 11, 0.2);
    ramp(this.windGain.gain, Math.min(0.55, (v / 95) ** 2 * 0.32) * (f.cockpit ? 0.55 : 1), 0.2);
    ramp(this.whistleGain.gain, Math.max(0, (v - 95) / 60) * 0.05, 0.3);

    // Stall horn: 0.35 s on, 0.2 s off.
    const hornOn = f.stalling && !f.crashed && f.time % 0.55 < 0.35;
    ramp(this.hornGain.gain, hornOn ? 0.05 : 0, 0.01);

    ramp(this.cabin.frequency, f.cockpit ? 2200 : 9000, 0.15);
    ramp(this.master.gain, this.muted || f.paused ? 0 : VOLUME, f.paused ? 0.08 : 0.25);
  }

  /** Current values, for tests. */
  debug() {
    return {
      engineHz: this.oscA.frequency.value,
      engineGain: this.engineGain.gain.value,
      windGain: this.windGain.gain.value,
      windHz: this.windBP.frequency.value,
      hornGain: this.hornGain.gain.value,
      cabinHz: this.cabin.frequency.value,
      master: this.master.gain.value,
    };
  }
}

/** The live game audio: one AudioContext, started from a user gesture (browser autoplay rules). */
export class FlightAudio {
  private ctx: AudioContext | undefined;
  synth: FlightSynth | undefined;
  private mutedPref: boolean;

  constructor() {
    try {
      this.mutedPref = localStorage.getItem(MUTE_KEY) === "1";
    } catch {
      this.mutedPref = false;
    }
    // Any tap or key press (re)starts audio: needed after a reload resumes a flight without a click.
    const kick = () => void this.start();
    window.addEventListener("pointerdown", kick);
    window.addEventListener("keydown", kick);
    document.addEventListener("visibilitychange", () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  /** Creates or resumes the AudioContext. Call from a user gesture. */
  async start() {
    try {
      // iOS/iPadOS: play like a game even with the silent switch on (Safari 16.4+ Audio Session API).
      const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = "playback";
      if (!this.ctx) {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new Ctx({ latencyHint: "interactive" });
        this.synth = new FlightSynth(this.ctx);
        this.synth.muted = this.mutedPref;
        const ctx = this.ctx;
        ctx.addEventListener("statechange", () => console.info(`Audio: ${ctx.state}`));
        console.info(`Audio: created (${ctx.state}, ${ctx.sampleRate} Hz, muted: ${this.mutedPref})`);
      }
      if (this.ctx.state !== "running") await this.ctx.resume();
    } catch (err) {
      console.warn("Audio unavailable:", err);
    }
  }

  get muted() {
    return this.mutedPref;
  }

  set muted(m: boolean) {
    this.mutedPref = m;
    if (this.synth) this.synth.muted = m;
    try {
      localStorage.setItem(MUTE_KEY, m ? "1" : "0");
    } catch {
      /* ignore */
    }
  }

  update(frame: AudioFrame) {
    this.synth?.update(frame);
  }

  /** Course sounds: a bright two-note chime per gate, a low buzz for a miss, a fanfare at the finish. */
  chime(kind: "ring" | "miss" | "finish") {
    const ctx = this.ctx;
    if (!ctx || this.mutedPref) return;
    const notes = kind === "ring" ? [880, 1320] : kind === "miss" ? [220, 185] : [660, 880, 1100, 1320];
    const t0 = ctx.currentTime;
    notes.forEach((f, i) => {
      const at = t0 + i * (kind === "finish" ? 0.12 : 0.08);
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = kind === "miss" ? "square" : "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(kind === "miss" ? 0.06 : 0.16, at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, at + (kind === "finish" ? 0.5 : 0.25));
      o.connect(g).connect(ctx.destination);
      o.start(at);
      o.stop(at + 0.6);
    });
  }

  get running() {
    return this.ctx?.state === "running";
  }
}
