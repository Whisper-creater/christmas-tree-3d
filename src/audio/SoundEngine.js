/**
 * Generative Celestial Music Box Synthesizer & Custom Audio Upload Engine
 * - Plays a dreamy polyphonic Christmas celesta + warm ambient choir pad via Web Audio API
 * - Supports uploading custom MP3/WAV/OGG/M4A background music
 * - Exposes real-time smoothed FFT energy for subtle audio-reactive fairy light shimmer
 */

// Poetic arrangement inspired by Silent Night & winter starlight motifs (frequencies in Hz)
const MELODY_SEQUENCE = [
  // Measure 1-2: G4 - A4 - G4 - E4 (Silent night...)
  { note: 392.00, bass: 130.81, dur: 1.35 },
  { note: 440.00, bass: null,   dur: 0.45 },
  { note: 392.00, bass: 196.00, dur: 0.90 },
  { note: 329.63, bass: 164.81, dur: 1.80 },
  // Measure 3-4: G4 - A4 - G4 - E4 (Holy night...)
  { note: 392.00, bass: 130.81, dur: 1.35 },
  { note: 440.00, bass: null,   dur: 0.45 },
  { note: 392.00, bass: 196.00, dur: 0.90 },
  { note: 329.63, bass: 164.81, dur: 1.80 },
  // Measure 5-6: D5 - D5 - B4 | C5 - C5 - G4 (All is calm, all is bright...)
  { note: 587.33, bass: 146.83, dur: 1.50 },
  { note: 587.33, bass: 196.00, dur: 0.75 },
  { note: 493.88, bass: 246.94, dur: 1.80 },
  { note: 523.25, bass: 130.81, dur: 1.50 },
  { note: 523.25, bass: 196.00, dur: 0.75 },
  { note: 392.00, bass: 164.81, dur: 1.80 },
  // Measure 7-8: A4 - A4 - C5 - B4 - A4 - G4 - A4 - G4 - E4
  { note: 440.00, bass: 174.61, dur: 1.40 },
  { note: 440.00, bass: null,   dur: 0.65 },
  { note: 523.25, bass: 220.00, dur: 1.15 },
  { note: 493.88, bass: null,   dur: 0.55 },
  { note: 440.00, bass: 174.61, dur: 0.85 },
  { note: 392.00, bass: 130.81, dur: 1.35 },
  { note: 440.00, bass: null,   dur: 0.45 },
  { note: 392.00, bass: 196.00, dur: 0.90 },
  { note: 329.63, bass: 130.81, dur: 2.20 },
  // Gentle sparkling harp turnaround
  { note: 523.25, bass: 130.81, dur: 0.70 },
  { note: 659.25, bass: 196.00, dur: 0.70 },
  { note: 783.99, bass: 261.63, dur: 1.40 },
  { note: 659.25, bass: 196.00, dur: 1.60 }
];

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.analyser = null;
    this.reverbConvolver = null;
    this.freqData = null;

    this.isEnabled = false;
    this.usingCustomAudio = false;
    this.customAudioEl = null;
    this.customSourceNode = null;
    this.customUrl = null;

    this.stepIndex = 0;
    this.nextNoteTimer = null;
    this.smoothedPulse = 0;
  }

  async init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.62;

    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 128;
    this.analyser.smoothingTimeConstant = 0.84;
    this.freqData = new Uint8Array(this.analyser.frequencyBinCount);

    this.reverbConvolver = this._createCathedralImpulse(2.8, 2.4);
    const wetGain = this.ctx.createGain();
    wetGain.gain.value = 0.44;

    const dryGain = this.ctx.createGain();
    dryGain.gain.value = 0.72;

    this.busIn = this.ctx.createGain();
    this.busIn.connect(dryGain);
    this.busIn.connect(this.reverbConvolver);
    this.reverbConvolver.connect(wetGain);

    dryGain.connect(this.analyser);
    wetGain.connect(this.analyser);
    this.analyser.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);
  }

  _createCathedralImpulse(seconds, decay) {
    const rate = this.ctx.sampleRate;
    const length = Math.floor(rate * seconds);
    const impulse = this.ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const t = i / length;
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
      }
    }
    const convolver = this.ctx.createConvolver();
    convolver.buffer = impulse;
    return convolver;
  }

  async start() {
    await this.init();
    if (!this.ctx) return;
    this.isEnabled = true;
    this.masterGain.gain.setTargetAtTime(0.62, this.ctx.currentTime, 0.35);

    if (this.usingCustomAudio && this.customAudioEl) {
      this.customAudioEl.play().catch(() => {});
    } else {
      this._scheduleGenerativeLoop();
    }
  }

  toggleMute() {
    if (!this.ctx) {
      this.start();
      return true;
    }
    this.isEnabled = !this.isEnabled;
    if (this.isEnabled) {
      this.ctx.resume();
      this.masterGain.gain.setTargetAtTime(0.62, this.ctx.currentTime, 0.25);
      if (this.usingCustomAudio && this.customAudioEl) {
        this.customAudioEl.play().catch(() => {});
      } else if (!this.nextNoteTimer) {
        this._scheduleGenerativeLoop();
      }
    } else {
      this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.2);
      if (this.usingCustomAudio && this.customAudioEl) {
        this.customAudioEl.pause();
      }
    }
    return this.isEnabled;
  }

  _scheduleGenerativeLoop() {
    if (this.nextNoteTimer) clearTimeout(this.nextNoteTimer);
    if (!this.isEnabled || this.usingCustomAudio || !this.ctx) return;

    const item = MELODY_SEQUENCE[this.stepIndex % MELODY_SEQUENCE.length];
    this.stepIndex++;

    this._playCelestaVoice(item.note, 0.16, item.dur * 1.45);
    // Subtle upper octave bell harmonic
    this._playCelestaVoice(item.note * 2.0, 0.038, item.dur * 0.9);

    if (item.bass) {
      this._playWarmPadVoice(item.bass, 0.085, item.dur * 2.1);
    }

    this.nextNoteTimer = setTimeout(() => {
      this._scheduleGenerativeLoop();
    }, item.dur * 1000);
  }

  _playCelestaVoice(freq, peakGain, duration) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 3.0, now); // Delicate music-box tine overtone

    const overtoneGain = this.ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.12, now);
    overtoneGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peakGain, now + 0.018);
    env.gain.exponentialRampToValueAtTime(0.0005, now + duration);

    osc1.connect(env);
    osc2.connect(overtoneGain);
    overtoneGain.connect(env);
    env.connect(this.busIn);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + duration + 0.05);
    osc2.stop(now + duration + 0.05);
  }

  _playWarmPadVoice(freq, peakGain, duration) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peakGain, now + 0.35);
    env.gain.exponentialRampToValueAtTime(0.0005, now + duration);

    osc.connect(env);
    env.connect(this.busIn);

    osc.start(now);
    osc.stop(now + duration + 0.08);
  }

  /**
   * Subtle crystalline chime for gesture/UI transitions
   */
  playSparkleChime(ascending = true) {
    if (!this.ctx || !this.isEnabled) return;
    const notes = ascending ? [523.25, 659.25, 783.99, 1046.5] : [783.99, 659.25, 523.25, 392.0];
    notes.forEach((n, idx) => {
      setTimeout(() => {
        if (this.isEnabled) this._playCelestaVoice(n, 0.065, 0.9);
      }, idx * 65);
    });
  }

  /**
   * Connects a user-uploaded audio file as the background soundtrack
   */
  async loadCustomAudioFile(file) {
    if (!file) return false;
    await this.init();
    if (!this.ctx) return false;

    if (this.nextNoteTimer) {
      clearTimeout(this.nextNoteTimer);
      this.nextNoteTimer = null;
    }

    if (this.customAudioEl) {
      this.customAudioEl.pause();
    } else {
      this.customAudioEl = new Audio();
      this.customAudioEl.loop = true;
      this.customAudioEl.crossOrigin = 'anonymous';
      this.customSourceNode = this.ctx.createMediaElementSource(this.customAudioEl);
      const customGain = this.ctx.createGain();
      customGain.gain.value = 0.85;
      this.customSourceNode.connect(customGain);
      customGain.connect(this.analyser);
    }

    if (this.customUrl) {
      URL.revokeObjectURL(this.customUrl);
    }
    this.customUrl = URL.createObjectURL(file);
    this.customAudioEl.src = this.customUrl;

    this.usingCustomAudio = true;
    this.isEnabled = true;
    this.masterGain.gain.setTargetAtTime(0.75, this.ctx.currentTime, 0.2);
    await this.customAudioEl.play();
    return true;
  }

  getAudioPulse() {
    if (!this.analyser || !this.isEnabled || !this.freqData) {
      this.smoothedPulse *= 0.92;
      return this.smoothedPulse;
    }
    this.analyser.getByteFrequencyData(this.freqData);
    let sum = 0;
    const bins = Math.min(24, this.freqData.length);
    for (let i = 1; i < bins; i++) {
      sum += this.freqData[i];
    }
    const avg = sum / (bins * 255);
    this.smoothedPulse += (avg - this.smoothedPulse) * 0.16;
    return Math.min(1.0, this.smoothedPulse * 2.2);
  }
}
