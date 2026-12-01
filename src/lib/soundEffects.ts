// Professional Audio & Sound Effects Engine for FinancialFree
// Zero UI touch/click sounds (touch sounds intentionally disabled).
// Custom Funny FX Mode (Default):
//   - Money Taken Out / Given -> Faaah Sound (/assets/aistudio/faaah_c8b03ff0.mp3)
//   - Money Taken Back / Returned -> Duck Toy Sound (/assets/aistudio/duck-toy-sound_bcbc2386.mp3)
// Classic Fintech Mode:
//   - Money Given -> Paytm / GPay Payment Chime (/sounds/paytm_payment_given.wav)
//   - Money Returned -> Mixkit Gold Coin (/sounds/mixkit_money_taken.wav)

export type SoundPackMode = 'custom-fx' | 'classic';

const SOUND_ENABLED_KEY = 'financialfree_sound_enabled';
const SOUND_VOLUME_KEY = 'financialfree_sound_volume';
const SOUND_PACK_KEY = 'financialfree_sound_pack';

export const CUSTOM_FAAAH_SOUND_URL = '/assets/aistudio/faaah_c8b03ff0.mp3';
export const CUSTOM_DUCK_TOY_SOUND_URL = '/assets/aistudio/duck-toy-sound_bcbc2386.mp3';
export const PAYTM_GIVEN_SOUND_URL = '/sounds/paytm_payment_given.wav';
export const MIXKIT_RETURN_SOUND_URL = '/sounds/mixkit_money_taken.wav';
export const WELCOME_PERSON_SOUND_URL = '/sounds/new_person_welcome.wav';

class SoundEffectsService {
  private ctx: AudioContext | null = null;
  private soundEnabled: boolean = true;
  private volume: number = 0.85;
  private soundPack: SoundPackMode = 'custom-fx';
  private audioCache: Map<string, HTMLAudioElement> = new Map();

  constructor() {
    try {
      const stored = localStorage.getItem(SOUND_ENABLED_KEY);
      this.soundEnabled = stored !== 'false';
      const storedVol = localStorage.getItem(SOUND_VOLUME_KEY);
      if (storedVol) {
        const parsed = parseFloat(storedVol);
        if (!isNaN(parsed) && parsed >= 0 && parsed <= 1) {
          this.volume = parsed;
        }
      }
      const storedPack = localStorage.getItem(SOUND_PACK_KEY);
      if (storedPack === 'classic' || storedPack === 'custom-fx') {
        this.soundPack = storedPack;
      }
    } catch {
      this.soundEnabled = true;
      this.volume = 0.85;
      this.soundPack = 'custom-fx';
    }

    if (typeof window !== 'undefined') {
      this.preloadAudio(CUSTOM_FAAAH_SOUND_URL);
      this.preloadAudio(CUSTOM_DUCK_TOY_SOUND_URL);
      this.preloadAudio(PAYTM_GIVEN_SOUND_URL);
      this.preloadAudio(MIXKIT_RETURN_SOUND_URL);
      this.preloadAudio(WELCOME_PERSON_SOUND_URL);
    }
  }

  private preloadAudio(url: string): void {
    try {
      const audio = new Audio(url);
      audio.preload = 'auto';
      audio.volume = this.volume;
      this.audioCache.set(url, audio);
    } catch {}
  }

  public isEnabled(): boolean {
    return this.soundEnabled;
  }

  public setEnabled(enabled: boolean): void {
    this.soundEnabled = enabled;
    try {
      localStorage.setItem(SOUND_ENABLED_KEY, enabled ? 'true' : 'false');
    } catch {}
  }

  public getSoundPack(): SoundPackMode {
    return this.soundPack;
  }

  public setSoundPack(pack: SoundPackMode): void {
    this.soundPack = pack;
    try {
      localStorage.setItem(SOUND_PACK_KEY, pack);
    } catch {}
  }

  public getVolume(): number {
    return this.volume;
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    try {
      localStorage.setItem(SOUND_VOLUME_KEY, this.volume.toString());
      this.audioCache.forEach(audio => {
        audio.volume = this.volume;
      });
    } catch {}
  }

  public toggleSound(): boolean {
    this.setEnabled(!this.soundEnabled);
    if (this.soundEnabled) {
      this.playNotificationSound();
    }
    return this.soundEnabled;
  }

  private getAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private getMasterBus(ctx: AudioContext): AudioNode {
    try {
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-22, ctx.currentTime);
      compressor.knee.setValueAtTime(25, ctx.currentTime);
      compressor.ratio.setValueAtTime(8, ctx.currentTime);
      compressor.attack.setValueAtTime(0.002, ctx.currentTime);
      compressor.release.setValueAtTime(0.2, ctx.currentTime);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(11000, ctx.currentTime);
      filter.Q.setValueAtTime(0.7, ctx.currentTime);

      filter.connect(compressor);
      compressor.connect(ctx.destination);
      return filter;
    } catch {
      return ctx.destination;
    }
  }

  private playSoundFile(url: string, fallbackFn: () => void): void {
    if (!this.soundEnabled) return;

    try {
      let audio = this.audioCache.get(url);
      if (!audio) {
        audio = new Audio(url);
        this.audioCache.set(url, audio);
      }
      audio.volume = this.volume;
      audio.currentTime = 0;
      const promise = audio.play();
      if (promise !== undefined) {
        promise.catch(() => {
          fallbackFn();
        });
      }
    } catch {
      fallbackFn();
    }
  }

  /**
   * 1. TOUCH / UI TICK SOUND — COMPLETELY DISABLED
   */
  public playTickSound(): void {
    // Intentionally silent: Zero UI touch sounds across the entire app.
  }

  /**
   * 2. REAL NOTIFICATION CHIME
   */
  public playNotificationSound(): void {
    if (!this.soundEnabled) return;
    const ctx = this.getAudioContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const masterBus = this.getMasterBus(ctx);
      const tones = [
        { freq: 880, time: 0.0, dur: 0.24, vol: 0.34 * this.volume },
        { freq: 1318.51, time: 0.1, dur: 0.42, vol: 0.38 * this.volume }
      ];

      tones.forEach(({ freq, time, dur, vol }) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + time);

        gain.gain.setValueAtTime(0.001, now + time);
        gain.gain.linearRampToValueAtTime(vol, now + time + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + time + dur);

        osc.connect(gain);
        gain.connect(masterBus);
        osc.start(now + time);
        osc.stop(now + time + dur + 0.02);
      });
    } catch {}
  }

  /**
   * Direct custom Faaah sound preview (Money Taken Out / Given)
   */
  public playFaaahSound(): void {
    if (!this.soundEnabled) return;
    this.playSoundFile(CUSTOM_FAAAH_SOUND_URL, () => this.playPaytmSynthFallback());
  }

  /**
   * Direct custom Duck Toy squeak preview (Money Taken Back / Returned)
   */
  public playDuckToySound(): void {
    if (!this.soundEnabled) return;
    this.playSoundFile(CUSTOM_DUCK_TOY_SOUND_URL, () => this.playCoinSynthFallback());
  }

  /**
   * Direct Classic Paytm & GPay payment chime preview
   */
  public playPaytmChime(): void {
    if (!this.soundEnabled) return;
    this.playSoundFile(PAYTM_GIVEN_SOUND_URL, () => this.playPaytmSynthFallback());
  }

  /**
   * Direct Classic Mixkit coin chime preview
   */
  public playMixkitCoinChime(): void {
    if (!this.soundEnabled) return;
    this.playSoundFile(MIXKIT_RETURN_SOUND_URL, () => this.playCoinSynthFallback());
  }

  private playPaytmSynthFallback(): void {
    const ctx = this.getAudioContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const masterBus = this.getMasterBus(ctx);
      const notes = [
        { time: 0.02, freq: 783.99, dur: 0.35, vol: 0.45 * this.volume },
        { time: 0.14, freq: 1046.5, dur: 0.4, vol: 0.52 * this.volume },
        { time: 0.28, freq: 1318.51, dur: 0.55, vol: 0.58 * this.volume },
        { time: 0.44, freq: 1567.98, dur: 1.2, vol: 0.65 * this.volume }
      ];

      notes.forEach(({ time, freq, dur, vol }) => {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();

        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(freq, now + time);
        osc2.type = 'triangle';
        osc2.frequency.setValueAtTime(freq * 2.01, now + time);

        gain.gain.setValueAtTime(0.001, now + time);
        gain.gain.linearRampToValueAtTime(vol, now + time + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + time + dur);

        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(masterBus);

        osc1.start(now + time);
        osc2.start(now + time);
        osc1.stop(now + time + dur + 0.02);
        osc2.stop(now + time + dur + 0.02);
      });
    } catch {}
  }

  private playCoinSynthFallback(): void {
    const ctx = this.getAudioContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const masterBus = this.getMasterBus(ctx);
      const createCoinClink = (startTime: number, volume: number, freq1: number, freq2: number) => {
        const oscA = ctx.createOscillator();
        const gainA = ctx.createGain();
        oscA.type = 'sine';
        oscA.frequency.setValueAtTime(freq1, startTime);

        gainA.gain.setValueAtTime(0.001, startTime);
        gainA.gain.linearRampToValueAtTime(volume * this.volume, startTime + 0.004);
        gainA.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.95);

        oscA.connect(gainA);
        gainA.connect(masterBus);
        oscA.start(startTime);
        oscA.stop(startTime + 1.0);

        const oscB = ctx.createOscillator();
        const gainB = ctx.createGain();
        oscB.type = 'sine';
        oscB.frequency.setValueAtTime(freq2, startTime);

        gainB.gain.setValueAtTime(0.001, startTime);
        gainB.gain.linearRampToValueAtTime(volume * 0.7 * this.volume, startTime + 0.004);
        gainB.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.7);

        oscB.connect(gainB);
        gainB.connect(masterBus);
        oscB.start(startTime);
        oscB.stop(startTime + 0.75);
      };

      createCoinClink(now, 0.45, 2637.02, 3135.96);
      createCoinClink(now + 0.12, 0.3, 2793.83, 3520.0);
    } catch {}
  }

  /**
   * 3. GIVEN MONEY / MONEY TAKEN OUT SOUND
   * Plays Faaah sound in custom-fx mode (default) or Paytm chime in classic mode.
   */
  public playGivenMoneySound(): void {
    if (!this.soundEnabled) return;
    if (this.soundPack === 'custom-fx') {
      this.playFaaahSound();
    } else {
      this.playPaytmChime();
    }
  }

  /**
   * 4. MONEY TAKEN BACK / RETURNED SOUND
   * Plays Duck Toy squeak in custom-fx mode (default) or Mixkit Gold Coin in classic mode.
   */
  public playReturnMoneySound(): void {
    if (!this.soundEnabled) return;
    if (this.soundPack === 'custom-fx') {
      this.playDuckToySound();
    } else {
      this.playMixkitCoinChime();
    }
  }

  /**
   * 5. NEW PERSON ADDED SOUND
   */
  public playNewPersonSound(): void {
    if (!this.soundEnabled) return;

    this.playSoundFile(WELCOME_PERSON_SOUND_URL, () => {
      const ctx = this.getAudioContext();
      if (!ctx) return;

      try {
        const now = ctx.currentTime;
        const masterBus = this.getMasterBus(ctx);
        const notes = [
          { freq: 523.25, time: 0.0, dur: 0.35, vol: 0.28 * this.volume },
          { freq: 659.25, time: 0.09, dur: 0.38, vol: 0.32 * this.volume },
          { freq: 783.99, time: 0.18, dur: 0.42, vol: 0.35 * this.volume },
          { freq: 1046.5, time: 0.28, dur: 0.75, vol: 0.42 * this.volume }
        ];

        notes.forEach(({ freq, time, dur, vol }) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();

          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + time);

          gain.gain.setValueAtTime(0.001, now + time);
          gain.gain.linearRampToValueAtTime(vol, now + time + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + time + dur);

          osc.connect(gain);
          gain.connect(masterBus);

          osc.start(now + time);
          osc.stop(now + time + dur + 0.02);
        });
      } catch {}
    });
  }
}

export const soundEffects = new SoundEffectsService();

export const playTickSound = () => soundEffects.playTickSound();
export const playNotificationSound = () => soundEffects.playNotificationSound();
export const playGivenMoneySound = () => soundEffects.playGivenMoneySound();
export const playReturnMoneySound = () => soundEffects.playReturnMoneySound();
export const playFaaahSound = () => soundEffects.playFaaahSound();
export const playDuckToySound = () => soundEffects.playDuckToySound();
export const playPaytmChime = () => soundEffects.playPaytmChime();
export const playMixkitCoinChime = () => soundEffects.playMixkitCoinChime();
export const playNewPersonSound = () => soundEffects.playNewPersonSound();
