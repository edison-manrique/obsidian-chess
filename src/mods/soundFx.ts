// Acoustic wooden chess audio playback via Web Audio API using preloaded CC0 recordings

type SoundKey = 'move' | 'capture' | 'check' | 'checkmate';

class SoundController {
  private ctx: AudioContext | null = null;
  private muted = false;
  private buffers = new Map<SoundKey, AudioBuffer>();
  private loadingPromise: Promise<void> | null = null;

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.loadingPromise) {
      this.loadingPromise = this.preloadAll(this.ctx);
    }
    return this.ctx;
  }

  private async preloadAll(ctx: AudioContext): Promise<void> {
    const base =
      (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
    const keys: SoundKey[] = ['move', 'capture', 'check', 'checkmate'];
    await Promise.all(
      keys.map(async (key) => {
        try {
          const res = await fetch(`${base}sounds/${key}.mp3`);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arr);
          this.buffers.set(key, decoded);
        } catch {
          // Non-fatal fallback handled on playback
        }
      })
    );
  }

  private playSample(
    key: SoundKey,
    gainLevel: number,
    playbackRate: number = 1,
    delaySec: number = 0
  ): boolean {
    const ctx = this.getContext();
    if (!ctx) return false;
    const buf = this.buffers.get(key);
    if (!buf) return false;

    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buf;
    source.playbackRate.value = playbackRate;
    gain.gain.value = gainLevel;

    source.connect(gain);
    gain.connect(ctx.destination);
    source.start(ctx.currentTime + delaySec);
    return true;
  }

  private playWoodTapFallback(freqStart: number, freqEnd: number, durationSec: number, gainPeak: number, delaySec: number = 0): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + durationSec);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.01);
  }

  warmup(): void {
    this.getContext();
  }

  playMove(): void {
    const rate = 0.97 + Math.random() * 0.06;
    if (!this.playSample('move', 0.72, rate)) {
      this.playWoodTapFallback(210 * rate, 95 * rate, 0.055, 0.14);
    }
  }

  playCapture(): void {
    const rate = 0.96 + Math.random() * 0.07;
    if (!this.playSample('capture', 0.8, rate)) {
      this.playWoodTapFallback(165 * rate, 65 * rate, 0.09, 0.2);
    }
  }

  playCastle(): void {
    const ok1 = this.playSample('move', 0.66, 0.96, 0);
    const ok2 = this.playSample('move', 0.68, 1.05, 0.09);
    if (!ok1 || !ok2) {
      this.playWoodTapFallback(210, 95, 0.05, 0.12, 0);
      this.playWoodTapFallback(250, 110, 0.055, 0.12, 0.09);
    }
  }

  playCheck(): void {
    const ok = this.playSample('check', 0.72, 1.0);
    if (!ok) {
      this.playWoodTapFallback(480, 320, 0.13, 0.12);
    }
  }

  playGameOver(victory: boolean): void {
    if (this.playSample('checkmate', 0.72, 1.0)) {
      return;
    }
    const ctx = this.getContext();
    if (!ctx) return;
    if (victory) {
      this.playWoodTapFallback(392, 392, 0.16, 0.08, 0.04);
      this.playWoodTapFallback(587.33, 587.33, 0.28, 0.09, 0.16);
    } else {
      this.playWoodTapFallback(329.63, 293.66, 0.18, 0.08, 0.05);
      this.playWoodTapFallback(261.63, 220, 0.28, 0.09, 0.18);
    }
  }
}

export const soundFx = new SoundController();
