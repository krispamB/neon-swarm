const ZONE_ROOTS = [46.25, 43.65, 41.2, 38.89, 36.71];
const SILENCE = 0.0001;

interface DroneVoice {
  oscillator: OscillatorNode;
  filter: BiquadFilterNode;
  gain: GainNode;
}

interface NoiseVoice {
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  gain: GainNode;
}

/** Synthesizes the ship, score, and radio in a single mix. */
export class EchoAudio {
  private context?: AudioContext;
  private master?: GainNode;
  private score?: GainNode;
  private effects?: GainNode;
  private radioEcho?: DelayNode;
  private noiseBuffer?: AudioBuffer;
  private drone: DroneVoice[] = [];
  private machinery?: NoiseVoice;
  private air?: NoiseVoice;
  private spiderPosition?: StereoPannerNode;
  private spiderBreath?: NoiseVoice;
  private paused = true;
  private muted = false;
  private disposed = false;
  private lastUpdate = -Infinity;
  private nextPulse = 0;
  private nextCreak = 9;
  private lastStalk = -Infinity;
  private nextFootfall = 0;
  private cueTimes = new Map<string, number>();

  resume(): void {
    if (this.disposed) return;
    if (!this.context) this.initialize();
    if (!this.context) return;
    this.paused = false;
    this.updateMaster();
    if (this.context.state !== "running") {
      void this.context.resume().catch(() => {});
    }
  }

  pause(): void {
    this.paused = true;
    this.updateMaster();
  }

  dispose(): void {
    this.disposed = true;
    this.paused = true;
    if (!this.context) return;
    void this.context.close().catch(() => {});
    this.context = undefined;
    this.master = undefined;
    this.score = undefined;
    this.effects = undefined;
    this.radioEcho = undefined;
    this.machinery = undefined;
    this.air = undefined;
    this.spiderPosition = undefined;
    this.spiderBreath = undefined;
    this.noiseBuffer = undefined;
    this.drone = [];
    this.cueTimes.clear();
  }

  setMuted(value: boolean): void {
    this.muted = value;
    this.updateMaster();
  }

  private updateMaster(): void {
    const context = this.context;
    if (!context || !this.master) return;
    this.master.gain.setTargetAtTime(this.paused || this.muted ? 0 : 0.68, context.currentTime, 0.045);
  }

  private initialize(): void {
    try {
      this.context = new AudioContext();
    } catch {
      return;
    }
    const context = this.context;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -15;
    limiter.knee.value = 12;
    limiter.ratio.value = 5;
    limiter.attack.value = 0.008;
    limiter.release.value = 0.28;
    this.master = context.createGain();
    this.master.gain.value = 0;
    limiter.connect(this.master).connect(context.destination);

    this.score = context.createGain();
    this.score.gain.value = 0.68;
    this.score.connect(limiter);
    this.effects = context.createGain();
    this.effects.connect(limiter);

    this.radioEcho = context.createDelay(0.6);
    this.radioEcho.delayTime.value = 0.24;
    const echoFilter = context.createBiquadFilter();
    echoFilter.type = "lowpass";
    echoFilter.frequency.value = 1750;
    const echoGain = context.createGain();
    echoGain.gain.value = 0.23;
    this.radioEcho.connect(echoFilter).connect(echoGain).connect(this.effects);
    echoGain.connect(this.radioEcho);

    const noiseLength = context.sampleRate * 3;
    const noise = context.createBuffer(1, noiseLength, context.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    this.noiseBuffer = noise;

    this.drone = [
      this.createDrone(context, "triangle", 46.25, 122, -0.12),
      this.createDrone(context, "sawtooth", 69.4, 160, 0.28),
      this.createDrone(context, "sine", 98, 270, -0.4),
    ];
    this.machinery = this.createNoise(context, noise, "lowpass", 104, 0.25);
    this.air = this.createNoise(context, noise, "bandpass", 470, 0.62);
    this.spiderPosition = context.createStereoPanner();
    this.spiderPosition.connect(this.effects);
    this.spiderBreath = this.createNoise(context, noise, "bandpass", 760, 1.82, this.spiderPosition);
    this.spiderBreath.filter.Q.value = 2.8;
  }

  private createDrone(
    context: AudioContext, type: OscillatorType, frequency: number, cutoff: number, pan: number,
  ): DroneVoice {
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    const gain = context.createGain();
    gain.gain.value = 0;
    const stereo = context.createStereoPanner();
    stereo.pan.value = pan;
    oscillator.connect(filter).connect(gain).connect(stereo).connect(this.score!);
    oscillator.start();
    return { oscillator, filter, gain };
  }

  private createNoise(
    context: AudioContext, buffer: AudioBuffer, type: BiquadFilterType, frequency: number, offset: number,
    output: AudioNode = this.score!,
  ): NoiseVoice {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = 0.68;
    const gain = context.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(output);
    source.start(0, offset);
    return { source, filter, gain };
  }

  update(time: number, level: number, thrust: number, danger: number): void {
    const context = this.context;
    const score = this.score;
    const machinery = this.machinery;
    const air = this.air;
    if (!context || !score || !machinery || !air || this.paused || this.muted) return;
    if (time < this.lastUpdate) {
      this.lastUpdate = -Infinity;
      this.nextPulse = time;
      this.nextCreak = time + 9;
    }
    if (time - this.lastUpdate < 0.075) return;
    this.lastUpdate = time;
    const now = context.currentTime;
    const root = ZONE_ROOTS[level] ?? ZONE_ROOTS[0]!;
    const sway = Math.sin(time * 0.31);
    const movement = Math.sin(time * 0.77 + level);
    const [floor, hull, overtone] = this.drone;
    floor!.oscillator.frequency.setTargetAtTime(root + 0.28 * sway, now, 0.46);
    floor!.gain.gain.setTargetAtTime(0.095 + 0.052 * danger, now, 0.36);
    hull!.oscillator.frequency.setTargetAtTime(root * (danger > 0.55 ? 1.414 : 1.498) + 0.9 * movement, now, 0.62);
    hull!.filter.frequency.setTargetAtTime(145 + 250 * danger + 26 * sway, now, 0.33);
    hull!.gain.gain.setTargetAtTime(0.031 + 0.034 * danger, now, 0.28);
    overtone!.oscillator.frequency.setTargetAtTime(root * 2.08 + 2 * sway, now, 0.68);
    overtone!.gain.gain.setTargetAtTime(0.018 + 0.012 * sway + danger * 0.018, now, 0.49);
    machinery.filter.frequency.setTargetAtTime(105 + thrust * 560, now, 0.16);
    machinery.source.playbackRate.setTargetAtTime(0.72 + thrust * 0.48, now, 0.21);
    machinery.gain.gain.setTargetAtTime(0.047 + 0.21 * thrust, now, 0.18);
    air.filter.frequency.setTargetAtTime(415 + level * 26 + 105 * sway + 125 * danger, now, 0.42);
    air.gain.gain.setTargetAtTime(0.041 + 0.025 * movement + 0.031 * danger, now, 0.34);

    if (time >= this.nextPulse) {
      this.nextPulse = time + 2.45 - danger * 1.48;
      this.tone(now, root * 1.65, root * 0.76, 0.42, 0.046 + danger * 0.075, "sine", score, 0.045);
      if (danger > 0.33) this.tone(now + 0.22, root * 1.4, root * 0.84, 0.3, danger * 0.062, "sine", score, 0.033);
    }
    if (time >= this.nextCreak) {
      this.nextCreak = time + 9 + Math.random() * 11;
      const frequency = 246 + Math.random() * 82 + level * 9;
      this.tone(now, frequency, frequency * 0.73, 2.6, 0.049, "triangle", score, 0.72);
      this.noise(now + 0.18, 385, 190, 2.1, 0.13, score, 0.46, 6.5);
    }
  }

  stalk(time: number, proximity: number, pan: number, hunting: boolean): void {
    const context = this.context;
    const position = this.spiderPosition;
    const breath = this.spiderBreath;
    if (!context || !position || !breath || this.paused || this.muted) return;
    if (time < this.lastStalk) {
      this.lastStalk = -Infinity;
      this.nextFootfall = time;
    }
    if (time - this.lastStalk < 0.068) return;
    this.lastStalk = time;
    const now = context.currentTime;
    const nearness = Math.max(0, Math.min(1, proximity));
    const lateral = Math.max(-1, Math.min(1, pan));
    const breathCycle = Math.max(0, Math.sin(time * (hunting ? 2.74 : 1.82)));
    const breathLevel = Math.max(0, (nearness - 0.44) / 0.56);
    position.pan.setTargetAtTime(lateral * 0.87, now, 0.086);
    breath.filter.frequency.setTargetAtTime(460 + nearness * 440 + 255 * breathCycle, now, 0.095);
    breath.source.playbackRate.setTargetAtTime(0.81 + 0.25 * breathCycle, now, 0.16);
    breath.gain.gain.setTargetAtTime(breathLevel * (0.055 + 0.49 * breathCycle ** 2), now, 0.13);

    if (nearness <= 0.045 || time < this.nextFootfall) return;
    this.nextFootfall = time + (hunting ? 1.35 : 2.55) + Math.random() * 1.45 - nearness * 0.7;
    const intensity = 0.17 + nearness ** 1.4 * 0.83;
    const edge = 570 + nearness * 1810;
    const clicks = 2 + Math.floor(Math.random() * 3);
    let footfall = now;
    for (let i = 0; i < clicks; i++) {
      const strike = edge + Math.random() * 390;
      this.noise(footfall, strike, strike * 0.52, 0.054, 0.54 * intensity, position, 0.005, 3.2);
      this.tone(footfall, 480 + Math.random() * 260, 180, 0.047, 0.105 * intensity, "triangle", position, 0.004);
      footfall += 0.047 + Math.random() * 0.074;
    }
    if (nearness > 0.34 && Math.random() < 0.72) {
      this.noise(footfall, edge * 0.62, edge * 1.09, 0.47, 0.54 * intensity, position, 0.115, 2.6);
      this.noise(footfall + 0.13, edge * 1.33, edge * 0.74, 0.35, 0.32 * intensity, position, 0.068, 5.1);
    }
  }

  cue(kind: string): void {
    const context = this.context;
    const effects = this.effects;
    if (!context || !effects || this.paused || this.muted) return;
    const now = context.currentTime;
    const cooldown = kind === "fire" ? 0.065 : kind === "hit" ? 0.085 : 0.22;
    if (now - (this.cueTimes.get(kind) ?? -Infinity) < cooldown) return;
    this.cueTimes.set(kind, now);

    switch (kind) {
      case "fire":
        this.tone(now, 385 + Math.random() * 65, 87, 0.14, 0.17, "triangle", effects);
        this.noise(now, 2730, 620, 0.115, 0.29, effects);
        break;
      case "hit":
        this.tone(now, 208, 69, 0.15, 0.084, "triangle", effects);
        this.noise(now, 1320, 470, 0.13, 0.24, effects);
        break;
      case "damage":
        this.tone(now, 116, 37, 0.56, 0.35, "triangle", effects, 0.022);
        this.noise(now, 2600, 160, 0.54, 0.49, effects, 0.018);
        break;
      case "collect":
        [427, 641, 856].forEach((frequency, index) => {
          this.tone(now + index * 0.081, frequency, frequency * 0.995, 0.32, 0.125, "sine", effects, 0.012);
        });
        break;
      case "destroy":
        this.tone(now, 118, 30, 0.58, 0.32, "triangle", effects);
        this.noise(now, 3400, 115, 0.65, 0.5, effects, 0.014, 0.45);
        break;
      case "win":
        [110, 164.81, 220, 277.18, 329.63].forEach((frequency, index) => {
          this.tone(now + index * 0.15, frequency, frequency, 1.7, 0.12, "triangle", effects, 0.08);
        });
        break;
      case "death":
        this.tone(now, 148, 25, 2.1, 0.36, "triangle", effects, 0.08);
        this.tone(now + 0.1, 239, 53, 1.9, 0.12, "sawtooth", effects, 0.14);
        this.noise(now, 1500, 220, 1.7, 0.46, effects, 0.06);
        break;
      case "radio":
        this.transmission(now, effects);
        break;
      case "boss":
        this.tone(now, 95, 38, 2.45, 0.37, "triangle", effects, 0.12);
        this.tone(now + 0.19, 106, 57, 1.72, 0.19, "sawtooth", effects, 0.22);
        this.noise(now + 0.03, 940, 140, 1.54, 0.55, effects, 0.12);
        break;
      case "pulse":
        this.tone(now, 57, 165, 0.42, 0.26, "sine", effects, 0.035);
        this.tone(now + 0.1, 572, 235, 0.49, 0.065, "triangle", effects, 0.03);
        this.noise(now, 610, 2200, 0.31, 0.24, effects, 0.055);
        break;
      case "snare":
        this.noise(now, 762, 2720, 0.33, 0.43, effects, 0.053, 2.4);
        this.tone(now + 0.075, 181, 102, 0.42, 0.14, "triangle", effects, 0.019);
        break;
      case "sever":
        this.noise(now, 2880, 610, 0.3, 0.45, effects, 0.006, 1.8);
        this.tone(now + 0.06, 190, 306, 0.23, 0.09, "triangle", effects, 0.014);
        break;
      case "rescue":
        this.tone(now, 392, 392, 0.47, 0.15, "sine", effects, 0.03);
        this.tone(now + 0.17, 587.33, 587.33, 0.72, 0.14, "sine", effects, 0.055);
        break;
      case "loss":
        this.tone(now, 220, 158, 0.71, 0.14, "triangle", effects, 0.072);
        this.tone(now + 0.23, 131, 92, 0.92, 0.16, "sine", effects, 0.09);
        this.noise(now, 1060, 430, 0.73, 0.16, effects, 0.12, 2.7);
        break;
      case "scan":
        this.tone(now, 1320, 670, 0.29, 0.123, "sine", effects, 0.018);
        this.tone(now + 0.24, 790, 640, 0.3, 0.053, "sine", effects, 0.027);
        this.tone(now + 0.46, 714, 590, 0.31, 0.027, "sine", effects, 0.039);
        break;
      case "silence":
        this.tone(now, 112, 41, 0.72, 0.18, "triangle", effects, 0.047);
        this.noise(now, 540, 96, 0.59, 0.3, effects, 0.075, 0.72);
        break;
      case "lunge": {
        const spider = this.spiderPosition ?? effects;
        this.noise(now, 730, 2560, 0.43, 0.56, spider, 0.048, 1.7);
        this.noise(now + 0.08, 1780, 510, 0.28, 0.4, spider, 0.022, 2.4);
        this.tone(now + 0.105, 138, 56, 0.41, 0.24, "triangle", effects, 0.024);
        break;
      }
      case "lure":
        this.tone(now, 610, 490, 0.19, 0.095, "triangle", effects, 0.012);
        this.tone(now + 0.15, 780, 410, 0.22, 0.086, "triangle", effects, 0.016);
        this.tone(now + 0.34, 610, 490, 0.31, 0.048, "triangle", effects, 0.018);
        break;
    }
  }

  private transmission(now: number, output: GainNode): void {
    const context = this.context!;
    const band = context.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 1160;
    band.Q.value = 0.75;
    band.connect(output);
    band.connect(this.radioEcho!);
    this.noise(now, 2450, 1200, 0.22, 0.39, band);
    this.tone(now + 0.03, 1490, 1360, 0.086, 0.15, "square", band);
    const syllables = [
      [0.21, 0.19, 141, 124, 825],
      [0.38, 0.24, 128, 160, 1475],
      [0.75, 0.2, 171, 131, 1090],
      [0.94, 0.26, 133, 117, 740],
      [1.28, 0.31, 147, 91, 1345],
    ];
    for (const [offset, length, from, to, formant] of syllables) {
      this.tone(now + offset!, from!, to!, length!, 0.31, "sawtooth", band, 0.033);
      this.noise(now + offset!, formant!, formant! * 0.76, length!, 0.44, band, 0.035, 5);
    }
    this.noise(now + 1.53, 2700, 1300, 0.28, 0.33, band, 0.01);
    const tail = context.createConstantSource();
    tail.onended = () => band.disconnect();
    tail.start(now);
    tail.stop(now + 1.9);
  }

  private tone(
    when: number, from: number, to: number, duration: number, volume: number,
    type: OscillatorType, output: AudioNode, attack = 0.008,
  ): void {
    const context = this.context!;
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, when);
    oscillator.frequency.exponentialRampToValueAtTime(to, when + duration);
    const envelope = this.envelope(when, duration, volume, attack, output);
    oscillator.connect(envelope);
    oscillator.onended = () => {
      oscillator.disconnect();
      envelope.disconnect();
    };
    oscillator.start(when);
    oscillator.stop(when + duration + 0.02);
  }

  private noise(
    when: number, from: number, to: number, duration: number, volume: number,
    output: AudioNode, attack = 0.007, resonance = 0.85,
  ): void {
    const context = this.context!;
    const source = context.createBufferSource();
    source.buffer = this.noiseBuffer!;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = resonance;
    filter.frequency.setValueAtTime(from, when);
    filter.frequency.exponentialRampToValueAtTime(to, when + duration);
    const envelope = this.envelope(when, duration, volume, attack, output);
    source.connect(filter).connect(envelope);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      envelope.disconnect();
    };
    source.start(when, Math.random() * 2);
    source.stop(when + duration + 0.02);
  }

  private envelope(when: number, duration: number, volume: number, attack: number, output: AudioNode): GainNode {
    const gain = this.context!.createGain();
    gain.gain.setValueAtTime(SILENCE, when);
    gain.gain.exponentialRampToValueAtTime(volume, when + attack);
    gain.gain.exponentialRampToValueAtTime(SILENCE, when + duration);
    gain.connect(output);
    return gain;
  }
}
