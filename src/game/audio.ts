// Synthesized retro 8-bit/16-bit Web Audio API sound effects & dynamic zone music (zero external audio files).

export type MusicMode = 'none' | 'nexus' | 'realm' | 'dungeon';

class RetroAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private musicMuted = false;
  private musicVolume = 0.7; // 0..1 user preference
  private musicMode: MusicMode = 'none';
  private musicTimer: number | null = null;
  private musicStep = 0;
  private lastShootTime = 0;
  private lastHitTime = 0;

  private ensureContext(): AudioContext | null {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
    this.ensureMusicLoop();
  }

  public setMuted(m: boolean) {
    this.muted = m;
    if (m) {
      this.stopMusicTimer();
    } else {
      this.ensureMusicLoop();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.muted) {
      this.stopMusicTimer();
    } else {
      this.ensureMusicLoop();
    }
    return this.muted;
  }

  public setMusicMuted(m: boolean) {
    this.musicMuted = m;
    if (m) {
      this.stopMusicTimer();
    } else {
      this.ensureMusicLoop();
    }
  }

  public isMusicMuted(): boolean {
    return this.musicMuted;
  }

  public setMusicVolume(percent: number) {
    this.musicVolume = Math.max(0, Math.min(1, percent / 100));
  }

  public setMusicMode(mode: MusicMode) {
    if (this.musicMode === mode) return;
    this.musicMode = mode;
    this.musicStep = 0;
    this.stopMusicTimer();
    this.ensureMusicLoop();
  }

  private stopMusicTimer() {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private ensureMusicLoop() {
    if (this.muted || this.musicMuted || this.musicMode === 'none') {
      this.stopMusicTimer();
      return;
    }
    if (this.musicTimer !== null) return;
    // Step duration varies by zone: chill Nexus (245ms), energetic Realm (170ms), eerie Dungeon (200ms)
    const stepMs =
      this.musicMode === 'nexus' ? 245 : this.musicMode === 'realm' ? 168 : 198;
    this.musicTimer = window.setInterval(() => this.tickMusic(), stepMs);
  }

  private playMusicNote(
    type: OscillatorType,
    freq: number,
    duration: number,
    gainPeak: number,
    detune = 0
  ) {
    if (this.muted || this.musicMuted || this.musicVolume <= 0.01) return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(24, freq), now);
    if (detune !== 0) osc.detune.setValueAtTime(detune, now);
    const vol = gainPeak * this.musicVolume;
    gain.gain.setValueAtTime(0.0005, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private tickMusic() {
    if (this.muted || this.musicMuted || this.musicMode === 'none') return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;

    const step = this.musicStep++;
    if (this.musicMode === 'nexus') {
      // Chill, happy, triumphant glory chime in C Lydian / Major (Nexus & Housing)
      const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];
      const leadIdx = [0, 2, 4, 5, 7, 5, 4, 3, 2, 4, 5, 6, 5, 4, 2, 1];
      const bassNotes = [130.81, 130.81, 164.81, 164.81, 174.61, 174.61, 196.0, 146.83];
      const l = scale[leadIdx[step % leadIdx.length]];
      if (step % 2 === 0) {
        this.playMusicNote('triangle', bassNotes[Math.floor(step / 2) % bassNotes.length], 0.32, 0.028);
      }
      if (step % 4 === 0 || step % 4 === 2 || step % 8 === 5) {
        this.playMusicNote('sine', l, 0.24, 0.024);
      }
      if (step % 8 === 7) {
        this.playMusicNote('triangle', l * 1.5, 0.16, 0.016);
      }
    } else if (this.musicMode === 'realm') {
      // Energetic combat & adventure theme with punchier fighting volume (Open World)
      const bass = [146.83, 146.83, 174.61, 146.83, 130.81, 130.81, 164.81, 196.0];
      const lead = [
        293.66, 0, 349.23, 392.0, 440.0, 0, 392.0, 349.23,
        329.63, 392.0, 440.0, 523.25, 587.33, 0, 523.25, 440.0,
      ];
      const b = bass[step % bass.length];
      this.playMusicNote('square', b * 0.75, 0.12, 0.032);
      const m = lead[step % lead.length];
      if (m > 0) {
        this.playMusicNote('sawtooth', m, 0.15, 0.026);
      }
      // Combat percussion pulse on every off-beat
      if (step % 2 === 1) {
        this.playMusicNote('triangle', 95, 0.05, 0.024);
      }
    } else if (this.musicMode === 'dungeon') {
      // Eerie, scary, suspenseful Phrygian/tritone theme ramping up intensity
      const pulsePhase = Math.floor(step / 16) % 4;
      const drone = [110.0, 116.54, 110.0, 103.83]; // A2 -> Bb2 -> A2 -> G#2
      const eerie = [220.0, 0, 233.08, 311.13, 0, 293.66, 233.08, 0, 207.65, 220.0, 0, 311.13, 277.18, 0, 233.08, 0];
      if (step % 4 === 0) {
        this.playMusicNote('sawtooth', drone[Math.floor(step / 4) % drone.length] * 0.75, 0.45, 0.026, -6);
      }
      const n = eerie[step % eerie.length];
      if (n > 0) {
        this.playMusicNote('triangle', n, 0.28, 0.025 + pulsePhase * 0.004, step % 3 === 0 ? 9 : -7);
      }
      // Heartbeat bass thump that tightens on alternate bars
      if (step % 4 === 0 || (pulsePhase >= 2 && step % 4 === 1)) {
        this.playMusicNote('sine', 64, 0.11, 0.036);
      }
    }
  }

  private playTone(
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    gainPeak: number,
    delay = 0
  ) {
    if (this.muted) return;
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

  public playGoldChaChing() {
    // Crisp metallic "cha-ching!" two-coin cash register chime
    this.playTone('triangle', 1174.66, 1318.51, 0.065, 0.1, 0); // D6 -> E6 "cha"
    this.playTone('sine', 1760.0, 2093.0, 0.18, 0.11, 0.065); // A6 -> C7 "ching!"
    this.playTone('triangle', 2637.02, 2637.02, 0.2, 0.06, 0.08); // sparkle overtone
  }

  public playGather() {
    this.playTone('triangle', 340, 520, 0.08, 0.07, 0);
    this.playTone('sine', 660, 880, 0.1, 0.06, 0.05);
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
