import { CONFIG } from './config.js';

// Dreamy celesta / music-box arrangement of "We Wish You a Merry Christmas" & "Silent Night" (Hz)
// Format: [freqHz, durationBeats, velocity]
const MELODY_SEQUENCE = [
  // We Wish You a Merry Christmas (ethereal waltz phrasing in G major)
  [392.0, 1.0, 0.72], // G4
  [523.25, 1.0, 0.85], // C5
  [523.25, 0.5, 0.68], // C5
  [587.33, 0.5, 0.72], // D5
  [523.25, 0.5, 0.74], // C5
  [493.88, 0.5, 0.70], // B4
  [440.0, 1.0, 0.82], // A4
  [440.0, 1.0, 0.65], // A4
  [440.0, 1.0, 0.72], // A4
  [587.33, 1.0, 0.86], // D5
  [587.33, 0.5, 0.68], // D5
  [659.25, 0.5, 0.78], // E5
  [587.33, 0.5, 0.74], // D5
  [523.25, 0.5, 0.72], // C5
  [493.88, 1.0, 0.84], // B4
  [392.0, 1.0, 0.68], // G4
  [392.0, 1.0, 0.72], // G4
  [659.25, 1.0, 0.90], // E5
  [659.25, 0.5, 0.72], // E5
  [698.46, 0.5, 0.78], // F5
  [659.25, 0.5, 0.76], // E5
  [587.33, 0.5, 0.72], // D5
  [523.25, 1.0, 0.85], // C5
  [440.0, 1.0, 0.72], // A4
  [392.0, 0.5, 0.66], // G4
  [392.0, 0.5, 0.68], // G4
  [440.0, 1.0, 0.78], // A4
  [587.33, 1.0, 0.82], // D5
  [493.88, 1.0, 0.84], // B4
  [523.25, 2.5, 0.92], // C5 (resolve & breathe)
  // Silent Night crystalline interlude
  [392.0, 1.5, 0.76], // G4
  [440.0, 0.5, 0.70], // A4
  [392.0, 1.0, 0.74], // G4
  [329.63, 2.5, 0.80], // E4
  [392.0, 1.5, 0.78], // G4
  [440.0, 0.5, 0.72], // A4
  [392.0, 1.0, 0.74], // G4
  [329.63, 2.5, 0.80], // E4
  [587.33, 2.0, 0.88], // D5
  [587.33, 1.0, 0.76], // D5
  [493.88, 2.5, 0.86], // B4
  [523.25, 2.0, 0.90], // C5
  [523.25, 1.0, 0.76], // C5
  [392.0, 3.0, 0.88], // G4
];

// Pentatonic crystalline chime pitches (C major / G major luminous upper register)
const CHIME_SCALE = [783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0];

export class StarlightSoundscape {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.reverbNode = null;
    this.reverbGain = null;
    this.dryGain = null;

    this.isPlaying = false;
    this.stepIndex = 0;
    this.nextNoteTime = 0;
    this.schedulerTimer = null;

    this.audioPulse = 0;
    this.lastChimeAt = 0;
    this.onBeatCallback = null;
  }

  setOnBeatCallback(cb) {
    this.onBeatCallback = cb;
  }

  #ensureContext() {
    if (this.ctx) return true;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = CONFIG.AUDIO.masterGain;

    this.dryGain = this.ctx.createGain();
    this.dryGain.gain.value = 0.62;

    this.reverbNode = this.ctx.createConvolver();
    this.reverbNode.buffer = this.#createCathedralImpulse(this.ctx, 2.8, 2.6);

    this.reverbGain = this.ctx.createGain();
    this.reverbGain.gain.value = 0.55;

    this.dryGain.connect(this.masterGain);
    this.reverbNode.connect(this.reverbGain);
    this.reverbGain.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);
    return true;
  }

  #createCathedralImpulse(ctx, duration, decay) {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * duration);
    const buffer = ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1.0 - t, decay);
        data[i] = (Math.random() * 2 - 1) * env * 0.45;
      }
    }
    return buffer;
  }

  async toggle() {
    if (this.isPlaying) {
      this.stop();
      return false;
    }
    return this.start();
  }

  async start() {
    if (!this.#ensureContext()) return false;
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        return false;
      }
    }
    if (this.isPlaying) return true;

    this.isPlaying = true;
    this.nextNoteTime = this.ctx.currentTime + 0.08;
    this.#scheduleLoop();
    this.schedulerTimer = window.setInterval(() => this.#scheduleLoop(), 60);
    return true;
  }

  stop() {
    this.isPlaying = false;
    if (this.schedulerTimer !== null) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  #scheduleLoop() {
    if (!this.isPlaying || !this.ctx || this.ctx.state !== 'running') return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const beatSec = 60 / CONFIG.AUDIO.tempoBpm;

    // Prevent note bursts after returning from a backgrounded browser tab
    if (this.nextNoteTime < this.ctx.currentTime - 0.15) {
      this.nextNoteTime = this.ctx.currentTime + 0.06;
    }

    let scheduledThisTick = 0;
    while (this.nextNoteTime < this.ctx.currentTime + 0.25 && scheduledThisTick < 4) {
      scheduledThisTick += 1;
      const [freq, beats, vel] = MELODY_SEQUENCE[this.stepIndex];
      this.#playCelestaNote(freq, this.nextNoteTime, beats * beatSec, vel);

      // Gentle warm harmony octave/fifth shimmer on accented notes
      if (vel >= 0.84) {
        this.#playCelestaNote(freq * 0.5, this.nextNoteTime + 0.015, beats * beatSec * 1.4, vel * 0.34);
        this.audioPulse = Math.min(1.0, this.audioPulse + 0.72);
        this.onBeatCallback?.(vel);
      } else {
        this.audioPulse = Math.min(1.0, this.audioPulse + 0.38);
      }

      this.nextNoteTime += beats * beatSec;
      this.stepIndex = (this.stepIndex + 1) % MELODY_SEQUENCE.length;
    }
  }

  #playCelestaNote(freq, startTime, duration, velocity = 0.7) {
    if (!this.ctx) return;
    const ctx = this.ctx;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.32, startTime + 0.012);
    env.gain.exponentialRampToValueAtTime(velocity * 0.08, startTime + Math.min(0.45, duration * 0.6));
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration + 1.15);

    const oscMain = ctx.createOscillator();
    oscMain.type = 'sine';
    oscMain.frequency.setValueAtTime(freq, startTime);

    const oscOvertone = ctx.createOscillator();
    oscOvertone.type = 'triangle';
    oscOvertone.frequency.setValueAtTime(freq * 2.0, startTime);

    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(velocity * 0.09, startTime);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.32);

    // Subtle bell-tine transient shimmer (3x harmonic)
    const oscBell = ctx.createOscillator();
    oscBell.type = 'sine';
    oscBell.frequency.setValueAtTime(freq * 3.004, startTime);

    const bellGain = ctx.createGain();
    bellGain.gain.setValueAtTime(velocity * 0.045, startTime);
    bellGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.14);

    oscMain.connect(env);
    oscOvertone.connect(overtoneGain);
    overtoneGain.connect(env);
    oscBell.connect(bellGain);
    bellGain.connect(env);

    env.connect(this.dryGain);
    env.connect(this.reverbNode);

    const stopTime = startTime + duration + 1.25;
    oscMain.start(startTime);
    oscOvertone.start(startTime);
    oscBell.start(startTime);
    oscMain.stop(stopTime);
    oscOvertone.stop(stopTime);
    oscBell.stop(stopTime);
  }

  playWishBloom() {
    if (!this.isPlaying || !this.ctx || this.ctx.state !== 'running') return;
    const now = performance.now();
    if (now - this.lastChimeAt < CONFIG.AUDIO.chimeCooldownMs) return;
    this.lastChimeAt = now;

    const t = this.ctx.currentTime + 0.01;
    // Ethereal ascending 3-note celestial arpeggio
    const baseIdx = Math.floor(Math.random() * (CHIME_SCALE.length - 2));
    this.#playCelestaNote(CHIME_SCALE[baseIdx], t, 0.6, 0.55);
    this.#playCelestaNote(CHIME_SCALE[baseIdx + 1], t + 0.065, 0.7, 0.48);
    this.#playCelestaNote(CHIME_SCALE[baseIdx + 2], t + 0.13, 0.9, 0.42);
    this.audioPulse = Math.min(1.0, this.audioPulse + 0.85);
  }

  update(dt) {
    const decay = Math.exp(-CONFIG.AUDIO.pulseDecay * dt);
    this.audioPulse *= decay;
    if (this.audioPulse < 0.001) this.audioPulse = 0;
    return this.audioPulse;
  }

  dispose() {
    this.stop();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
