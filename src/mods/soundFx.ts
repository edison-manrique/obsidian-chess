// Physically modeled acoustic tournament chess audio engine (Web Audio API)
// Zero-latency stereo synthesis with wooden body resonance, felt transients, and room ambience.

class AcousticChessAudio {
  private ctx: AudioContext | null = null;
  private masterGain: AudioNode | null = null;
  private reverbSend: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.14;

      const master = ctx.createGain();
      master.gain.value = 0.85;
      compressor.connect(master);
      master.connect(ctx.destination);
      this.masterGain = compressor;

      // Subtle warm wooden study room reverb (short 0.38s stereo IR)
      const convolver = ctx.createConvolver();
      convolver.buffer = this.createRoomImpulse(ctx, 0.36, 3.8);
      const reverbGain = ctx.createGain();
      reverbGain.gain.value = 0.22;
      convolver.connect(reverbGain);
      reverbGain.connect(compressor);

      const reverbSend = ctx.createGain();
      reverbSend.gain.value = 1;
      reverbSend.connect(convolver);

      this.convolver = convolver;
      this.reverbSend = reverbSend;
      this.noiseBuffer = this.createNoiseBuffer(ctx, 0.25);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private createRoomImpulse(ctx: AudioContext, durationSec: number, decay: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const ir = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decay) * (i < 60 ? i / 60 : 1);
        const white = Math.random() * 2 - 1;
        // Soft low-pass smoothing so reflections feel warm and wooden, never metallic
        lp = lp * 0.62 + white * 0.38;
        data[i] = lp * env;
      }
    }
    return ir;
  }

  private createPanBus(ctx: AudioContext, fileIndex?: number, reverbAmt = 0.2): AudioNode {
    const dest = this.masterGain ?? ctx.destination;
    const bus = ctx.createGain();
    bus.gain.value = 1;

    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      const clamped =
        fileIndex !== undefined ? Math.max(-0.38, Math.min(0.38, ((fileIndex - 3.5) / 3.5) * 0.34)) : 0;
      panner.pan.value = clamped;
      bus.connect(panner);
      panner.connect(dest);
    } else {
      bus.connect(dest);
    }

    if (this.reverbSend && reverbAmt > 0) {
      const send = ctx.createGain();
      send.gain.value = reverbAmt;
      bus.connect(send);
      send.connect(this.reverbSend);
    }

    return bus;
  }

  private triggerWoodKnock(
    ctx: AudioContext,
    bus: AudioNode,
    startTime: number,
    options: {
      bodyFreq: number;
      bodyEndFreq: number;
      cavityFreq: number;
      clickFreq: number;
      clickQ: number;
      volume: number;
      duration: number;
    }
  ): void {
    // 1. Weighted hardwood body thump (fundamental mode)
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(options.bodyFreq, startTime);
    bodyOsc.frequency.exponentialRampToValueAtTime(
      Math.max(40, options.bodyEndFreq),
      startTime + options.duration * 0.85
    );
    bodyGain.gain.setValueAtTime(0.0001, startTime);
    bodyGain.gain.linearRampToValueAtTime(options.volume * 0.68, startTime + 0.0022);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, startTime + options.duration);
    bodyOsc.connect(bodyGain);
    bodyGain.connect(bus);
    bodyOsc.start(startTime);
    bodyOsc.stop(startTime + options.duration + 0.02);

    // 2. Hollow maple/walnut board cavity resonance
    const cavOsc = ctx.createOscillator();
    const cavGain = ctx.createGain();
    cavOsc.type = 'triangle';
    cavOsc.frequency.setValueAtTime(options.cavityFreq, startTime);
    cavOsc.frequency.exponentialRampToValueAtTime(
      Math.max(90, options.cavityFreq * 0.72),
      startTime + options.duration * 0.6
    );
    const cavFilter = ctx.createBiquadFilter();
    cavFilter.type = 'bandpass';
    cavFilter.frequency.value = options.cavityFreq * 1.05;
    cavFilter.Q.value = 3.2;

    cavGain.gain.setValueAtTime(0.0001, startTime);
    cavGain.gain.linearRampToValueAtTime(options.volume * 0.42, startTime + 0.0018);
    cavGain.gain.exponentialRampToValueAtTime(0.0001, startTime + options.duration * 0.62);
    cavOsc.connect(cavFilter);
    cavFilter.connect(cavGain);
    cavGain.connect(bus);
    cavOsc.start(startTime);
    cavOsc.stop(startTime + options.duration + 0.02);

    // 3. Crisp felt/wood contact transient burst
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(options.clickFreq, startTime);
      bp.frequency.exponentialRampToValueAtTime(
        Math.max(240, options.clickFreq * 0.55),
        startTime + 0.022
      );
      bp.Q.value = options.clickQ;

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, startTime);
      nGain.gain.linearRampToValueAtTime(options.volume * 0.58, startTime + 0.0012);
      nGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.024);

      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(bus);
      noise.start(startTime, Math.random() * 0.14, 0.045);
    }
  }

  private triggerSoftTone(
    ctx: AudioContext,
    bus: AudioNode,
    startTime: number,
    freq: number,
    volume: number,
    decaySec: number,
    overtoneRatio = 2.0,
    overtoneAmt = 0.24
  ): void {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, startTime);
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * overtoneRatio, startTime);

    const g2 = ctx.createGain();
    g2.gain.value = overtoneAmt;

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 4.5, startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(400, freq * 1.4), startTime + decaySec);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

    osc1.connect(filter);
    osc2.connect(g2);
    g2.connect(filter);
    filter.connect(gain);
    gain.connect(bus);

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + decaySec + 0.04);
    osc2.stop(startTime + decaySec + 0.04);
  }

  warmup(): void {
    this.ensureContext();
  }

  playMove(fileIndex?: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const jitter = 0.94 + Math.random() * 0.12;
    const bus = this.createPanBus(ctx, fileIndex, 0.22);
    this.triggerWoodKnock(ctx, bus, ctx.currentTime, {
      bodyFreq: 185 * jitter,
      bodyEndFreq: 86 * jitter,
      cavityFreq: 420 * jitter,
      clickFreq: 1650 * jitter,
      clickQ: 2.2,
      volume: 0.44,
      duration: 0.072,
    });
  }

  playPremove(fileIndex?: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bus = this.createPanBus(ctx, fileIndex, 0.12);
    this.triggerWoodKnock(ctx, bus, ctx.currentTime, {
      bodyFreq: 240,
      bodyEndFreq: 120,
      cavityFreq: 540,
      clickFreq: 1100,
      clickQ: 2.8,
      volume: 0.22,
      duration: 0.048,
    });
  }

  playCapture(fileIndex?: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const jitter = 0.95 + Math.random() * 0.1;
    const now = ctx.currentTime;
    const bus = this.createPanBus(ctx, fileIndex, 0.3);

    // Sharp wooden piece-on-piece clack first
    this.triggerWoodKnock(ctx, bus, now, {
      bodyFreq: 310 * jitter,
      bodyEndFreq: 145 * jitter,
      cavityFreq: 760 * jitter,
      clickFreq: 2750 * jitter,
      clickQ: 1.9,
      volume: 0.46,
      duration: 0.048,
    });

    // Heavy settled board thock immediately after
    this.triggerWoodKnock(ctx, bus, now + 0.022, {
      bodyFreq: 148 * jitter,
      bodyEndFreq: 66 * jitter,
      cavityFreq: 330 * jitter,
      clickFreq: 1420 * jitter,
      clickQ: 2.1,
      volume: 0.56,
      duration: 0.095,
    });
  }

  playCastle(fileIndex?: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const kingBus = this.createPanBus(ctx, fileIndex, 0.24);
    const rookBus = this.createPanBus(ctx, fileIndex !== undefined ? Math.max(0, Math.min(7, fileIndex - 1)) : 4, 0.26);

    // King thock
    this.triggerWoodKnock(ctx, kingBus, now, {
      bodyFreq: 175,
      bodyEndFreq: 80,
      cavityFreq: 390,
      clickFreq: 1580,
      clickQ: 2.2,
      volume: 0.44,
      duration: 0.075,
    });

    // Rook lighter thock
    this.triggerWoodKnock(ctx, rookBus, now + 0.105, {
      bodyFreq: 215,
      bodyEndFreq: 102,
      cavityFreq: 495,
      clickFreq: 1920,
      clickQ: 2.4,
      volume: 0.42,
      duration: 0.068,
    });
  }

  playCheck(fileIndex?: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const bus = this.createPanBus(ctx, fileIndex, 0.36);

    // Solid weighted capture/move thock
    this.triggerWoodKnock(ctx, bus, now, {
      bodyFreq: 172,
      bodyEndFreq: 78,
      cavityFreq: 405,
      clickFreq: 1850,
      clickQ: 2.1,
      volume: 0.46,
      duration: 0.078,
    });

    // Crisp dignified acoustic alert chime (fifth interval)
    this.triggerSoftTone(ctx, bus, now + 0.015, 587.33, 0.14, 0.38, 2.0, 0.18);
    this.triggerSoftTone(ctx, bus, now + 0.065, 880.0, 0.11, 0.46, 2.0, 0.14);
  }

  playPromote(fileIndex?: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const bus = this.createPanBus(ctx, fileIndex, 0.42);
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.triggerSoftTone(ctx, bus, now + idx * 0.055, n, 0.12, 0.45, 2.0, 0.16);
    });
  }

  playBrilliant(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const bus = this.createPanBus(ctx, 3.5, 0.48);
    this.triggerSoftTone(ctx, bus, now, 587.33, 0.09, 0.52, 3.0, 0.1);
    this.triggerSoftTone(ctx, bus, now + 0.05, 880.0, 0.1, 0.62, 2.0, 0.12);
    this.triggerSoftTone(ctx, bus, now + 0.11, 1174.66, 0.09, 0.72, 2.0, 0.08);
  }

  playGameOver(victory: boolean, isDraw: boolean = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const bus = this.createPanBus(ctx, 3.5, 0.56);

    if (isDraw) {
      this.triggerSoftTone(ctx, bus, now + 0.02, 293.66, 0.14, 0.9, 2.0, 0.14);
      this.triggerSoftTone(ctx, bus, now + 0.12, 440.0, 0.12, 0.95, 2.0, 0.12);
      return;
    }

    if (victory) {
      // Warm celebratory grand chord cadence
      const chord = [
        { f: 392.0, t: 0.0, v: 0.14, d: 0.95 },
        { f: 493.88, t: 0.08, v: 0.13, d: 0.98 },
        { f: 587.33, t: 0.16, v: 0.14, d: 1.05 },
        { f: 783.99, t: 0.26, v: 0.15, d: 1.25 },
      ];
      for (const n of chord) {
        this.triggerSoftTone(ctx, bus, now + n.t, n.f, n.v, n.d, 2.0, 0.16);
      }
    } else {
      // Dignified subdued minor resolution
      const chord = [
        { f: 329.63, t: 0.0, v: 0.13, d: 0.85 },
        { f: 261.63, t: 0.12, v: 0.13, d: 0.95 },
        { f: 220.0, t: 0.26, v: 0.15, d: 1.2 },
      ];
      for (const n of chord) {
        this.triggerSoftTone(ctx, bus, now + n.t, n.f, n.v, n.d, 2.0, 0.12);
      }
    }
  }
}

export const soundFx = new AcousticChessAudio();
