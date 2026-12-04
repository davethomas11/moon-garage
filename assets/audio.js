export class GarageAudio {
  enabled = true;

  unlock() {
    if (!this.enabled) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    if (!this.context) {
      this.context = new Audio();
      this.output = this.context.createGain();
      this.output.gain.value = 0.38;
      this.output.connect(this.context.destination);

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
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (enabled) this.unlock();
    if (this.output) {
      this.output.gain.setTargetAtTime(enabled ? 0.38 : 0, this.context.currentTime, 0.04);
    }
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

  cue(name) {
    if (!this.enabled || this.context?.state !== 'running') return;
    if (name === 'flying') {
      this.tone(185, 430, 0, 0.22, 'sawtooth', 0.12);
      this.tone(520, 740, 0.14, 0.18);
    } else if (name === 'landed') {
      [392, 494, 587, 784].forEach((note, index) => this.tone(note, note, index * 0.105, 0.25));
    } else if (name === 'crashed') {
      const time = this.context.currentTime;
      const burst = this.context.createBufferSource();
      const filter = this.context.createBiquadFilter();
      const gain = this.context.createGain();
      burst.buffer = this.noise;
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1450, time);
      filter.frequency.exponentialRampToValueAtTime(90, time + 0.55);
      gain.gain.setValueAtTime(0.75, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.58);
      burst.connect(filter).connect(gain).connect(this.output);
      burst.start(time);
      burst.stop(time + 0.6);
      this.tone(150, 43, 0, 0.46, 'square', 0.16);
    } else if (name === 'gear') {
      this.tone(175, 84, 0, 0.16, 'square', 0.08);
    } else if (name === 'fuel') {
      this.tone(760, 760, 0, 0.12, 'square', 0.08);
      this.tone(760, 540, 0.19, 0.15, 'square', 0.08);
    }
  }
}
