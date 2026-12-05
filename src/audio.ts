import type { BrickKind, PowerKind } from './types';
import { clamp, rand } from './util';

/**
 * 全程序化 WebAudio：所有音效与氛围音乐都由振荡器/噪声实时合成。
 * 首次用户手势后才创建 AudioContext，避免浏览器自动播放拦截。
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private padGain: GainNode | null = null;
  private padOscA: OscillatorNode | null = null;
  private padOscB: OscillatorNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private muted: boolean;
  private musicActive = false;
  private paused = false;
  private world = 0;
  private musicTimer = 0;
  private step = 0;
  private intensity = 0;
  private danger = 0;
  private ready = false;

  constructor(muted: boolean) {
    this.muted = muted;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  get available(): boolean {
    return this.ctx !== null;
  }

  async ensure(): Promise<void> {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        try {
          await this.ctx.resume();
        } catch {
          // 下一次用户手势再试。
        }
      }
      return;
    }

    const Ctor = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;

    const ctx = new Ctor();
    this.ctx = ctx;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 22;
    compressor.ratio.value = 7;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.22;
    compressor.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.75;
    master.connect(compressor);
    this.master = master;

    const sfx = ctx.createGain();
    sfx.gain.value = 0.9;
    sfx.connect(master);
    this.sfxBus = sfx;

    const music = ctx.createGain();
    music.gain.value = this.paused ? 0.1 : 0.34;
    music.connect(master);
    this.musicBus = music;

    this.noise = this.makeNoise(ctx);
    this.ready = true;

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // 交给下一次手势。
      }
    }

    if (this.musicActive) this.buildPad();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(muted ? 0 : 0.75, now, 0.04);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ctx || !this.musicBus) return;
    const target = paused ? 0.08 : 0.34;
    this.musicBus.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12);
  }

  setIntensity(level: number): void {
    this.intensity = clamp(level, 0, 2);
  }

  setDanger(level: number): void {
    const next = clamp(level, 0, 1);
    if (Math.abs(next - this.danger) < 0.02) return;
    this.danger = next;
    if (!this.ctx || !this.padFilter) return;
    const root = this.padRoot();
    this.padFilter.frequency.setTargetAtTime(
      (240 + root * 3) * (1 - this.danger * 0.45),
      this.ctx.currentTime,
      0.25,
    );
  }

  setWorld(world: number): void {
    this.world = world;
    if (!this.ctx || !this.padFilter) return;
    const root = this.padRoot();
    const now = this.ctx.currentTime;
    this.padFilter.frequency.setTargetAtTime(240 + root * 3, now, 0.5);
    this.padOscA?.frequency.setTargetAtTime(root, now, 0.5);
    this.padOscB?.frequency.setTargetAtTime(root * 1.5, now, 0.5);
  }

  startMusic(world: number): void {
    this.world = world;
    this.musicActive = true;
    this.musicTimer = 0;
    this.step = 0;
    if (this.ctx) this.buildPad();
    if (!this.ctx) void this.ensure();
  }

  stopMusic(): void {
    this.musicActive = false;
    if (!this.ctx || !this.padGain) return;
    const now = this.ctx.currentTime;
    this.padGain.gain.setTargetAtTime(0.0001, now, 0.3);
    const oldA = this.padOscA;
    const oldB = this.padOscB;
    this.padOscA = null;
    this.padOscB = null;
    this.padGain = null;
    this.padFilter = null;
    window.setTimeout(() => {
      oldA?.stop();
      oldB?.stop();
    }, 900);
  }

  update(dt: number): void {
    if (!this.ctx || !this.musicActive || this.paused) return;
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    const base = this.intensity > 1 ? 0.19 : this.intensity > 0 ? 0.23 : 0.27;
    this.musicTimer = base * (1 + this.danger * 0.8);
    this.step += 1;

    const root = this.padRoot();
    const scale = [0, 3, 5, 7, 10, 12, 15, 19];
    const semitone = scale[(this.step * 3 + (this.step % 5)) % scale.length]!;
    const freq = root * 4 * 2 ** (semitone / 12);
    this.tone(freq, freq * 0.998, 0.22, 'triangle', 0.014, undefined, 'music');
    if (this.step % 4 === 0) {
      this.tone(freq * 0.5, freq * 0.5, 0.4, 'sine', 0.012, undefined, 'music');
    }
    if (this.step % 2 === 1) {
      this.noiseBurst(0.045, 0.0045, 'highpass', 5200, 3400, 1.4, undefined, 'music');
    }
    if (this.intensity > 0) {
      if (this.step % 2 === 0) {
        this.tone(110, 42, 0.16, 'sine', 0.05 + this.intensity * 0.02, undefined, 'music');
      }
      if (this.step % 4 === 2) {
        this.noiseBurst(0.1, 0.02 + this.intensity * 0.01, 'bandpass', 1900, 900, 0.8, undefined, 'music');
      }
    }
    if (this.intensity > 1 && this.step % 2 === 1) {
      this.noiseBurst(0.03, 0.012, 'highpass', 7000, 5200, 1.2, undefined, 'music');
    }
  }

  playUi(): void {
    this.tone(440, 620, 0.07, 'triangle', 0.045);
  }

  playPerfect(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.tone(880, 1320, 0.1, 'sine', 0.05, now);
    this.tone(1760, 2200, 0.07, 'triangle', 0.025, now + 0.02);
  }

  playPhase2(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.tone(160, 420, 0.5, 'sawtooth', 0.075, now);
    this.tone(240, 640, 0.35, 'triangle', 0.05, now + 0.08);
    this.noiseBurst(0.4, 0.09, 'bandpass', 400, 2400, 0.9, now);
  }

  playOverheat(active: boolean): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (active) {
      [392, 523.25, 659.25, 880].forEach((freq, index) => {
        this.tone(freq, freq * 1.02, 0.35, 'sawtooth', 0.045, now + index * 0.045);
      });
    } else {
      this.tone(440, 196, 0.35, 'triangle', 0.04, now);
    }
  }

  playLaunch(): void {
    this.tone(220, 620, 0.14, 'triangle', 0.09);
    this.tone(880, 1320, 0.08, 'sine', 0.025, undefined);
  }

  playPaddle(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.tone(180, 300, 0.09, 'triangle', 0.11, now);
    this.tone(620, 820, 0.06, 'sine', 0.035, now);
    this.noiseBurst(0.04, 0.03, 'lowpass', 900, 500, 0.7);
  }

  playWall(): void {
    this.tone(320, 240, 0.05, 'triangle', 0.035);
  }

  playBrick(combo: number, hp: number, kind: BrickKind): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const base = kind === 'gold' ? 180 : 340 + clamp(combo, 0, 12) * 22;
    this.tone(base, base * 0.6, 0.07, kind === 'gold' ? 'sine' : 'triangle', kind === 'gold' ? 0.075 : 0.08, now);
    if (hp > 0 && kind !== 'gold') {
      this.noiseBurst(0.05, 0.035, 'bandpass', 1800, 850, 1.3);
    }
  }

  playDestroy(kind: BrickKind, combo: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const base = 440 + clamp(combo, 0, 10) * 30;
    if (kind === 'bomb') {
      this.playExplosion();
      return;
    }
    this.tone(base, base * (kind === 'split' ? 1.9 : 1.2), 0.12, 'triangle', 0.085, now);
    this.tone(base * 2, base * 2.4, 0.08, 'sine', 0.03, now);
    this.noiseBurst(0.15, 0.06, 'bandpass', 2200, 650, 0.8, now);
  }

  playExplosion(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.tone(110, 32, 0.7, 'sine', 0.34, now);
    this.tone(70, 24, 0.9, 'triangle', 0.18, now);
    this.noiseBurst(0.65, 0.28, 'lowpass', 1500, 110, 0.6, now);
    this.noiseBurst(0.25, 0.14, 'highpass', 2600, 700, 0.8, now);
  }

  playPowerup(kind: PowerKind): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const base = kind === 'life' ? 523.25 : {
      expand: 392,
      laser: 659.25,
      magnet: 349.23,
      slow: 293.66,
      multi: 440,
      fire: 587.33,
      shield: 493.88,
      life: 523.25,
    }[kind];
    [0, 4, 7, 12].forEach((semi, index) => {
      const freq = base * 2 ** (semi / 12);
      this.tone(freq, freq, 0.3, 'triangle', 0.055, now + index * 0.06);
      this.tone(freq * 2, freq * 2, 0.16, 'sine', 0.018, now + index * 0.06);
    });
    if (kind === 'life') this.playExtraLife();
  }

  playDrop(): void {
    this.tone(880, 660, 0.1, 'sine', 0.025);
  }

  playLaser(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.tone(1400, 320, 0.12, 'sawtooth', 0.035, now);
    this.tone(900, 2400, 0.07, 'sine', 0.02, now);
  }

  playBossHit(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.tone(140, 70, 0.16, 'square', 0.07, now);
    this.noiseBurst(0.12, 0.08, 'bandpass', 900, 300, 1.1, now);
  }

  playBossPhase(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.tone(80, 180, 0.5, 'sawtooth', 0.12, now);
    this.tone(160, 320, 0.4, 'triangle', 0.06, now + 0.05);
    this.noiseBurst(0.3, 0.15, 'bandpass', 300, 1800, 1.1, now);
  }

  playBossDie(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.playExplosion();
    [0, 4, 7, 12, 16, 19].forEach((semi, index) => {
      const freq = 196 * 2 ** (semi / 12);
      this.tone(freq, freq, 0.6, 'triangle', 0.08, now + 0.25 + index * 0.08);
    });
  }

  playOrb(): void {
    this.tone(160, 90, 0.2, 'sawtooth', 0.045);
  }

  playShield(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.tone(240, 720, 0.25, 'sine', 0.08, now);
    this.noiseBurst(0.2, 0.06, 'highpass', 1200, 4200, 0.9, now);
  }

  playLoseLife(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [392, 329.63, 261.63, 196].forEach((freq, index) => {
      this.tone(freq, freq * 0.96, 0.32, 'triangle', 0.075, now + index * 0.11);
    });
    this.tone(180, 40, 0.5, 'sine', 0.12, now);
  }

  playExtraLife(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, index) => {
      this.tone(freq, freq, 0.28, 'triangle', 0.05, now + index * 0.07);
    });
  }

  playLevelClear(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [392, 523.25, 659.25, 783.99, 1046.5].forEach((freq, index) => {
      this.tone(freq, freq, 0.5, 'triangle', 0.075, now + index * 0.1);
      this.tone(freq * 2, freq * 2, 0.22, 'sine', 0.02, now + index * 0.1);
    });
    this.tone(98, 98, 0.7, 'sine', 0.09, now);
  }

  playGameOver(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [293.66, 261.63, 220, 196, 146.83].forEach((freq, index) => {
      this.tone(freq, freq * 0.98, 0.5, 'triangle', 0.07, now + index * 0.16);
    });
    this.tone(70, 40, 1.2, 'sine', 0.12, now);
  }

  playVictory(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [261.63, 329.63, 392, 523.25, 659.25, 783.99, 1046.5].forEach((freq, index) => {
      this.tone(freq, freq, 0.7, 'triangle', 0.07, now + index * 0.12);
      this.tone(freq * 1.5, freq * 1.5, 0.5, 'sine', 0.025, now + index * 0.12);
    });
    this.tone(98, 98, 1.5, 'sine', 0.1, now);
  }

  playCombo(combo: number): void {
    const freq = 440 * 2 ** (Math.min(combo, 12) / 12);
    this.tone(freq, freq * 1.05, 0.1, 'sine', 0.04);
  }

  private padRoot(): number {
    return [55, 65.41, 49][this.world] ?? 55;
  }

  private buildPad(): void {
    if (!this.ctx || !this.musicBus || this.padGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const root = this.padRoot();

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 240 + root * 3;
    filter.Q.value = 0.7;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.connect(filter).connect(this.musicBus);

    const oscA = ctx.createOscillator();
    oscA.type = 'sine';
    oscA.frequency.value = root;
    oscA.connect(gain);
    const oscB = ctx.createOscillator();
    oscB.type = 'triangle';
    oscB.frequency.value = root * 1.5;
    oscB.detune.value = 4;
    const gainB = ctx.createGain();
    gainB.gain.value = 0.5;
    oscB.connect(gainB).connect(gain);

    oscA.start(now);
    oscB.start(now);
    gain.gain.setTargetAtTime(0.024, now, 0.6);

    this.padFilter = filter;
    this.padGain = gain;
    this.padOscA = oscA;
    this.padOscB = oscB;
  }

  private makeNoise(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 1.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private tone(
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    gainValue: number,
    when?: number,
    bus: 'sfx' | 'music' = 'sfx',
  ): void {
    if (!this.ctx || !this.ready) return;
    const target = bus === 'music' ? this.musicBus : this.sfxBus;
    if (!target) return;
    const ctx = this.ctx;
    const start = when ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, startFreq), start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainValue), start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain).connect(target);
    osc.start(start);
    osc.stop(start + duration + 0.04);
  }

  private noiseBurst(
    duration: number,
    gainValue: number,
    filterType: BiquadFilterType,
    startFreq: number,
    endFreq: number,
    q: number,
    when?: number,
    bus: 'sfx' | 'music' = 'sfx',
  ): void {
    if (!this.ctx || !this.noise || !this.ready) return;
    const target = bus === 'music' ? this.musicBus : this.sfxBus;
    if (!target) return;
    const ctx = this.ctx;
    const start = when ?? ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    source.playbackRate.value = rand(0.9, 1.1);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(20, startFreq), start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainValue), start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter).connect(gain).connect(target);
    source.start(start);
    source.stop(start + duration + 0.04);
  }
}