import shootUrl from "./shoot.wav";

interface ToneOpts {
  type?: OscillatorType;
  from: number;
  to?: number;
  dur: number;
  gain?: number;
  when?: number;
}

interface NoiseOpts {
  dur: number;
  gain?: number;
  filterFrom?: number;
  filterTo?: number;
  when?: number;
}

/**
 * Synthesized live with WebAudio, except the player's shot (shoot.wav).
 * unlock() must be called from a user-gesture event handler.
 */
export class AudioSys {
  muted = false;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private musicTimer: number | null = null;
  private nextStep = 0;
  private step = 0;
  private lastShot = 0;
  private shotBuf: AudioBuffer | null = null;
  // Fetched up front so the sample is ready to decode on the first gesture.
  private readonly shotData = fetch(shootUrl)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.arrayBuffer();
    })
    .catch((err) => {
      console.warn("Shot sound failed to load, using synth fallback:", err);
      return null;
    });

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(ctx.destination);
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = 0.16;
    this.musicGain.connect(this.master);
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    void this.loadShot(ctx);
  }

  private async loadShot(ctx: AudioContext): Promise<void> {
    const data = await this.shotData;
    if (!data) return;
    try {
      this.shotBuf = await ctx.decodeAudioData(data);
    } catch (err) {
      console.warn("Shot sound failed to decode, using synth fallback:", err);
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }

  private tone(opts: ToneOpts): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = opts.when ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = opts.type ?? "square";
    osc.frequency.setValueAtTime(opts.from, t);
    if (opts.to !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, opts.to), t + opts.dur);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(opts.gain ?? 0.1, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + opts.dur + 0.02);
  }

  private noise(opts: NoiseOpts): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf) return;
    const t = opts.when ?? ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(opts.filterFrom ?? 4000, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, opts.filterTo ?? 100), t + opts.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(opts.gain ?? 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + opts.dur + 0.05);
  }

  shoot(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    if (ctx.currentTime - this.lastShot < 0.04) return;
    this.lastShot = ctx.currentTime;
    if (this.shotBuf) {
      const src = ctx.createBufferSource();
      src.buffer = this.shotBuf;
      src.playbackRate.value = 0.96 + Math.random() * 0.08;
      const g = ctx.createGain();
      // Rapid fire overlaps ~3 shots, so keep each one well under the mix.
      g.gain.value = 0.16;
      src.connect(g).connect(this.master);
      src.start();
      return;
    }
    this.tone({ type: "square", from: 660 + Math.random() * 120, to: 220, dur: 0.08, gain: 0.045 });
  }

  salvo(): void {
    this.tone({ type: "sawtooth", from: 320, to: 48, dur: 0.38, gain: 0.08 });
    this.noise({ dur: 0.22, gain: 0.15, filterFrom: 2000, filterTo: 200 });
  }

  kill(): void {
    this.noise({ dur: 0.22, gain: 0.16, filterFrom: 3200, filterTo: 200 });
    this.tone({ type: "sine", from: 200, to: 50, dur: 0.18, gain: 0.14 });
  }

  playerHit(): void {
    this.noise({ dur: 0.7, gain: 0.34, filterFrom: 6000, filterTo: 60 });
    this.tone({ type: "sawtooth", from: 320, to: 30, dur: 0.65, gain: 0.2 });
  }

  powerup(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    [523, 659, 784, 1047].forEach((f, i) =>
      this.tone({ type: "triangle", from: f, dur: 0.12, gain: 0.09, when: t + i * 0.06 }),
    );
  }

  wave(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tone({ type: "sawtooth", from: 110, to: 440, dur: 0.35, gain: 0.07, when: t });
    this.tone({ type: "sawtooth", from: 165, to: 660, dur: 0.35, gain: 0.05, when: t + 0.08 });
  }

  /** Short UI blip for letter selection on the name-entry screen. */
  tick(): void {
    this.tone({ type: "square", from: 880, to: 660, dur: 0.05, gain: 0.05 });
  }

  /** Rising arpeggio — you made the top 10. */
  fanfare(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    [523, 659, 784, 1047, 1319].forEach((f, i) =>
      this.tone({ type: "triangle", from: f, dur: 0.2, gain: 0.11, when: t + i * 0.09 }),
    );
    this.noise({ dur: 0.6, gain: 0.05, filterFrom: 7000, filterTo: 1500, when: t + 0.36 });
  }

  /** The full coronation — new #1 score. */
  champion(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [523, 659, 784, 1047, 784, 1047, 1319, 1568];
    notes.forEach((f, i) => {
      this.tone({ type: "square", from: f, dur: 0.24, gain: 0.08, when: t + i * 0.11 });
      this.tone({ type: "triangle", from: f * 2, dur: 0.24, gain: 0.05, when: t + i * 0.11 });
    });
    this.tone({ type: "triangle", from: 2093, dur: 0.9, gain: 0.07, when: t + notes.length * 0.11 });
    this.noise({ dur: 1.2, gain: 0.06, filterFrom: 8000, filterTo: 2000, when: t });
  }

  gameOver(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    [392, 311, 233, 155].forEach((f, i) =>
      this.tone({ type: "sawtooth", from: f, to: f * 0.9, dur: 0.4, gain: 0.1, when: t + i * 0.18 }),
    );
  }

  // ------------------------------------------------------------ music
  // A minimal dark synth loop: filtered saw bassline + sine kick,
  // scheduled ahead of time against the AudioContext clock.

  startMusic(): void {
    const ctx = this.ctx;
    if (!ctx || this.musicTimer !== null) return;
    this.nextStep = ctx.currentTime + 0.1;
    this.step = 0;
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 90);
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private scheduleMusic(): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicGain) return;
    const stepDur = 60 / 118 / 2; // 118 BPM, eighth notes
    const bass = [55, 55, 0, 55, 0, 65.4, 55, 49];
    while (this.nextStep < ctx.currentTime + 0.25) {
      const t = this.nextStep;
      const s = this.step % 8;
      const f = bass[s]!;
      if (f > 0) {
        const osc = ctx.createOscillator();
        osc.type = "sawtooth";
        osc.frequency.value = f;
        const flt = ctx.createBiquadFilter();
        flt.type = "lowpass";
        flt.frequency.setValueAtTime(900, t);
        flt.frequency.exponentialRampToValueAtTime(120, t + stepDur * 0.9);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.22, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 0.95);
        osc.connect(flt).connect(g).connect(this.musicGain);
        osc.start(t);
        osc.stop(t + stepDur);
      }
      if (s === 0 || s === 4) {
        const kick = ctx.createOscillator();
        kick.type = "sine";
        kick.frequency.setValueAtTime(120, t);
        kick.frequency.exponentialRampToValueAtTime(40, t + 0.12);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.5, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        kick.connect(g).connect(this.musicGain);
        kick.start(t);
        kick.stop(t + 0.16);
      }
      this.step++;
      this.nextStep += stepDur;
    }
  }
}
