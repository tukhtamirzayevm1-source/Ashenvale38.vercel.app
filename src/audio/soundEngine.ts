import type { AudioSettings, BiomeType, WeatherType } from '../types/game';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private fireGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private settings: AudioSettings = {
    muted: false,
    musicVolume: 0.42,
    sfxVolume: 0.72,
    voiceOver: true,
  };

  private musicTimer: number | null = null;
  private musicStep = 0;
  private currentIntensity: 'calm' | 'combat' | 'boss' = 'calm';
  private initialized = false;

  public init(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.settings.muted ? 0 : 1;
    this.masterGain.connect(this.ctx.destination);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.settings.musicVolume;
    this.musicGain.connect(this.masterGain);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.settings.sfxVolume;
    this.sfxGain.connect(this.masterGain);

    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = 0.25;
    this.ambientGain.connect(this.sfxGain);

    this.createNoiseBuffer();
    this.startAmbientBeds();
    this.startMusicLoop();
    this.initialized = true;
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const length = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Pinkish smoothing for natural wind/rain
      data[i] = (lastOut + 0.04 * white) / 1.04;
      lastOut = data[i];
      data[i] *= 2.5;
    }
    this.noiseBuffer = buffer;
  }

  private startAmbientBeds(): void {
    if (!this.ctx || !this.noiseBuffer || !this.ambientGain) return;

    // Gentle wind bed
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = this.noiseBuffer;
    windSrc.loop = true;
    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 1.2;
    const windGain = this.ctx.createGain();
    windGain.gain.value = 0.12;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(this.ambientGain);
    windSrc.start();

    // Rain bed (modulated by weather)
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = this.noiseBuffer;
    rainSrc.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 1400;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.ambientGain);
    rainSrc.start();

    // Campfire crackle bed (modulated by proximity)
    const fireSrc = this.ctx.createBufferSource();
    fireSrc.buffer = this.noiseBuffer;
    fireSrc.loop = true;
    const fireFilter = this.ctx.createBiquadFilter();
    fireFilter.type = 'bandpass';
    fireFilter.frequency.value = 950;
    fireFilter.Q.value = 2.0;
    this.fireGain = this.ctx.createGain();
    this.fireGain.gain.value = 0;
    fireSrc.connect(fireFilter);
    fireFilter.connect(this.fireGain);
    this.fireGain.connect(this.ambientGain);
    fireSrc.start();
  }

  public updateEnvironment(weather: WeatherType, fireProximity: number, intensity: 'calm' | 'combat' | 'boss'): void {
    this.currentIntensity = intensity;
    if (!this.ctx || !this.rainGain || !this.fireGain) return;
    const now = this.ctx.currentTime;
    const targetRain = weather === 'rain' ? 0.35 : weather === 'mist' ? 0.05 : 0;
    this.rainGain.gain.setTargetAtTime(targetRain, now, 0.5);
    const targetFire = Math.max(0, Math.min(1, fireProximity)) * 0.25;
    this.fireGain.gain.setTargetAtTime(targetFire, now, 0.2);
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null) return;
    // Dorian/Aeolian atmospheric chord & pulse engine
    const calmScale = [220, 261.63, 293.66, 329.63, 392.0, 440, 523.25];
    const combatScale = [146.83, 174.61, 196.0, 220.0, 261.63, 293.66];
    const bossScale = [110.0, 130.81, 146.83, 164.81, 196.0, 220.0, 233.08];

    const stepTick = () => {
      if (this.ctx && this.ctx.state === 'running' && !this.settings.muted && this.musicGain) {
        const now = this.ctx.currentTime;
        const step = this.musicStep++;

        if (this.currentIntensity === 'calm') {
          if (step % 4 === 0) {
            const root = calmScale[(step / 4) % 4 | 0];
            this.playPadNote(root * 0.5, 2.2, 0.14);
            this.playPadNote(root * 0.75, 2.2, 0.08);
          }
          if (step % 2 === 0 && Math.random() < 0.7) {
            const note = calmScale[Math.floor(Math.random() * calmScale.length)];
            this.playPluckNote(note, 0.65, 0.09);
          }
        } else if (this.currentIntensity === 'combat') {
          const bass = combatScale[step % 4 === 0 ? 0 : step % 2 === 0 ? 2 : 3];
          this.playPluckNote(bass * 0.5, 0.35, 0.18, 'sawtooth');
          if (step % 2 === 1) {
            const hi = combatScale[(step * 3) % combatScale.length];
            this.playPluckNote(hi, 0.25, 0.08, 'triangle');
          }
          if (step % 4 === 0) {
            this.playDrumHit(0.14);
          }
        } else {
          // Boss phase dramatic low brass + war drums
          const bass = bossScale[step % 8 < 4 ? 0 : 1];
          if (step % 2 === 0) {
            this.playPadNote(bass * 0.5, 0.6, 0.22);
            this.playDrumHit(0.24);
          } else {
            this.playDrumHit(0.12);
          }
          const lead = bossScale[(step * 2 + 3) % bossScale.length];
          this.playPluckNote(lead, 0.3, 0.11, 'sawtooth');
        }
        void now;
      }
      const tempoMs = this.currentIntensity === 'calm' ? 520 : this.currentIntensity === 'combat' ? 280 : 240;
      this.musicTimer = window.setTimeout(stepTick, tempoMs);
    };

    this.musicTimer = window.setTimeout(stepTick, 400);
  }

  private playPadNote(freq: number, dur: number, vol: number): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + dur + 0.05);
  }

  private playPluckNote(freq: number, dur: number, vol: number, type: OscillatorType = 'sine'): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + dur);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + dur + 0.04);
  }

  private playDrumHit(vol: number): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.16);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public setSettings(partial: Partial<AudioSettings>): void {
    this.settings = { ...this.settings, ...partial };
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.settings.muted ? 0 : 1, this.ctx.currentTime, 0.05);
    }
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.settings.musicVolume, this.ctx.currentTime, 0.05);
    }
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.settings.sfxVolume, this.ctx.currentTime, 0.05);
    }
    if (this.settings.muted || !this.settings.voiceOver) {
      this.stopVoice();
    }
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  public playFootstep(biome: BiomeType, inWater: boolean): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    if (inWater) {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1100 + Math.random() * 400, now);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    } else if (biome === 'sanctuary' || biome === 'ruins' || biome === 'citadel') {
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(480 + Math.random() * 140, now);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    } else {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(680 + Math.random() * 180, now);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    }

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.16);
  }

  public playSwordSwing(heavy: boolean): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(heavy ? 450 : 850, now);
    filter.frequency.exponentialRampToValueAtTime(heavy ? 160 : 280, now + (heavy ? 0.28 : 0.16));

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(heavy ? 0.36 : 0.24, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.3 : 0.18));

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.32);
  }

  public playHitImpact(heavy: boolean, parry = false): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    if (parry) {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1480, now);
      osc.frequency.exponentialRampToValueAtTime(720, now + 0.22);
      gain.gain.setValueAtTime(0.32, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(heavy ? 180 : 260, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + (heavy ? 0.22 : 0.12));
      gain.gain.setValueAtTime(heavy ? 0.36 : 0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.24 : 0.14));
    }
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playDodge(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(700, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + 0.2);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.24);
  }

  public playBreakObject(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 600;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.24);
  }

  public playChime(kind: 'collect' | 'ignite' | 'levelup' | 'potion'): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const notes =
      kind === 'levelup'
        ? [392, 493.88, 587.33, 783.99]
        : kind === 'ignite'
          ? [293.66, 440, 587.33]
          : kind === 'potion'
            ? [523.25, 659.25]
            : [659.25, 880];

    notes.forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.08;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.2, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  public playBossRoar(): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.9);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.38, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 1.0);
  }

  public playThunder(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(180, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.4, now + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.6);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 1.7);
  }

  public speak(text: string, pitch = 1.0, rate = 0.96): void {
    if (this.settings.muted || !this.settings.voiceOver) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.pitch = pitch;
      utter.rate = rate;
      utter.volume = Math.min(1, this.settings.sfxVolume);
      window.speechSynthesis.speak(utter);
    } catch {
      // Speech synthesis optional
    }
  }

  public stopVoice(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  public dispose(): void {
    if (this.musicTimer !== null) {
      clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
    this.stopVoice();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}

export const soundEngine = new SoundEngine();
