import { GarageMusic } from './music.js';

export class GarageAudio {
  enabled = true;
  track = 'title';

  unlock() {
    if (!this.enabled) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    if (!this.context) {
      this.context = new Audio();
      this.output = this.context.createGain();
      this.output.gain.value = 0.38;
      this.output.connect(this.context.destination);
      this.music = new GarageMusic(this.context, this.output);

      const buffer = this.context.createBuffer(1, this.context.sampleRate * 2, this.context.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1);
      this.noise = buffer;

      const exhaust = this.context.createBufferSource();
      exhaust.buffer = buffer;
      exhaust.loop = true;
      const filter = this.context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      this.exhaustGain = this.context.createGain();
      this.exhaustGain.gain.value = 0;
      exhaust.connect(filter).connect(this.exhaustGain).connect(this.output);
      exhaust.start();

      const motor = this.context.createOscillator();
      motor.type = 'triangle';
      motor.frequency.value = 75;
      this.motorGain = this.context.createGain();
      this.motorGain.gain.value = 0;
      motor.connect(this.motorGain).connect(this.output);
      motor.start();
    }
    this.context.resume().catch(() => {});
    this.music.setTrack(this.track);
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (enabled) this.unlock();
    else this.music?.setTrack(null);
    if (this.output) {
      this.output.gain.setTargetAtTime(enabled ? 0.38 : 0, this.context.currentTime, 0.04);
    }
  }

  setMusic(track) {
    this.track = track;
    if (this.enabled) this.music?.setTrack(track);
  }

  engines(active) {
    if (!this.context) return;
    const now = this.context.currentTime;
    const jets = (active.left ?? 0) + (active.right ?? 0);
    const movingPad = (active.pad ?? 0) + Math.abs((active.pad_left ?? 0) - (active.pad_right ?? 0));
    this.exhaustGain.gain.setTargetAtTime(jets * 0.17 + (active.brake ?? 0) * 0.09 + (active.boost ?? 0) * 0.30, now, 0.05);
    this.motorGain.gain.setTargetAtTime(movingPad * 0.08, now, 0.05);
  }

  tone(from, to, start, duration, shape = 'triangle', volume = 0.2) {
    const time = this.context.currentTime + start;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = shape;
    oscillator.frequency.setValueAtTime(from, time);
    oscillator.frequency.exponentialRampToValueAtTime(to, time + duration);
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    oscillator.connect(gain).connect(this.output);
    oscillator.start(time);
    oscillator.stop(time + duration);
  }

  burst(start, duration, cutoff, volume) {
    const time = this.context.currentTime + start;
    const noise = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    noise.buffer = this.noise;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, time);
    filter.frequency.exponentialRampToValueAtTime(80, time + duration);
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    noise.connect(filter).connect(gain).connect(this.output);
    noise.start(time);
    noise.stop(time + duration);
  }

  cue(name) {
    if (!this.enabled || this.context?.state !== 'running') return;
    if (name === 'countdown') {
      this.tone(460, 460, 0, 0.13, 'triangle', 0.24);
    } else if (name === 'flying') {
      this.tone(185, 430, 0, 0.22, 'sawtooth', 0.12);
      this.tone(520, 740, 0.14, 0.18);
    } else if (name === 'touchdown') {
      this.burst(0, 0.26, 4800, 0.48);
      this.tone(113, 58, 0, 0.23, 'triangle', 0.45);
      this.tone(890, 220, 0.025, 0.16, 'square', 0.11);
      this.burst(0.45, 0.13, 2700, 0.19);
      this.tone(565, 171, 0.45, 0.12, 'triangle', 0.17);
    } else if (name === 'landed') {
      [392, 494, 587, 784].forEach((note, index) => this.tone(note, note, index * 0.105, 0.25));
      for (const time of [0.42, 0.73, 1.03, 1.47, 1.82]) {
        this.burst(time, 0.28, 4250, 0.22);
      }
    } else if (name === 'crashed') {
      this.burst(0, 1.08, 2650, 0.82);
      this.burst(0.16, 0.67, 700, 0.53);
      this.tone(111, 28, 0, 0.82, 'triangle', 0.66);
      this.tone(252, 47, 0.035, 0.62, 'square', 0.21);
      for (const time of [0.30, 0.51, 0.76]) this.burst(time, 0.18, 3500, 0.25);
    } else if (name === 'gear') {
      this.tone(175, 84, 0, 0.16, 'square', 0.08);
    } else if (name === 'fuel') {
      this.tone(760, 760, 0, 0.12, 'square', 0.08);
      this.tone(760, 540, 0.19, 0.15, 'square', 0.08);
    }
  }
}
