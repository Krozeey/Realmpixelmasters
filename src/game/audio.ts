// Synthesized retro 8-bit/16-bit Web Audio API sound effects (zero external audio files).

class RetroAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastShootTime = 0;
  private lastHitTime = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock() {
    this.ensureContext();
  }

  public setMuted(m: boolean) {
    this.muted = m;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private playTone(
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    gainPeak: number,
    delay = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + Math.min(0.015, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  public playShoot() {
    const nowMs = performance.now();
    if (nowMs - this.lastShootTime < 55) return;
    this.lastShootTime = nowMs;
    this.playTone('square', 680, 260, 0.07, 0.05);
  }

  public playSpellNova() {
    this.playTone('sawtooth', 260, 880, 0.14, 0.09, 0);
    this.playTone('square', 720, 180, 0.24, 0.08, 0.05);
    this.playTone('triangle', 1040, 320, 0.26, 0.08, 0.08);
  }

  public playEnemyHit() {
    const nowMs = performance.now();
    if (nowMs - this.lastHitTime < 35) return;
    this.lastHitTime = nowMs;
    this.playTone('triangle', 220, 95, 0.055, 0.06);
  }

  public playPlayerHurt() {
    this.playTone('sawtooth', 165, 58, 0.14, 0.13);
    this.playTone('square', 110, 48, 0.14, 0.08);
  }

  public playEnemyDie() {
    this.playTone('square', 300, 90, 0.12, 0.08);
    this.playTone('triangle', 480, 140, 0.15, 0.06, 0.04);
  }

  public playLevelUp() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this.playTone('square', f, f * 1.01, 0.14, 0.08, idx * 0.08);
      this.playTone('triangle', f * 0.5, f * 0.5, 0.16, 0.06, idx * 0.08);
    });
  }

  public playLootDrop(rare: boolean) {
    if (rare) {
      this.playTone('sine', 784, 784, 0.1, 0.1, 0);
      this.playTone('sine', 1046.5, 1046.5, 0.12, 0.1, 0.08);
      this.playTone('sine', 1318.5, 1318.5, 0.22, 0.11, 0.16);
    } else {
      this.playTone('triangle', 520, 740, 0.09, 0.06);
    }
  }

  public playPotion() {
    this.playTone('sine', 420, 860, 0.12, 0.08);
    this.playTone('triangle', 620, 1040, 0.12, 0.06, 0.05);
  }

  public playTeleport() {
    this.playTone('sine', 300, 1200, 0.2, 0.09);
    this.playTone('triangle', 600, 1600, 0.2, 0.06, 0.05);
  }

  public playDeath() {
    const notes = [392, 349.23, 311.13, 261.63];
    notes.forEach((f, idx) => {
      this.playTone('sawtooth', f, f * 0.94, 0.22, 0.09, idx * 0.15);
    });
  }
}

export const retroAudio = new RetroAudio();
