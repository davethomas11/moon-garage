const TITLE = [
  [50, 57, 62, 65, 69, 64], [46, 53, 58, 62, 65, 60],
  [53, 60, 65, 69, 72, 67], [48, 55, 60, 62, 67, 64],
];
const FLIGHT = [
  [33, 45, 52, 56], [29, 41, 48, 52], [30, 42, 49, 53], [28, 40, 47, 50],
];

function frequency(note) {
  return 440 * 2 ** ((note - 69) / 12);
}

export class GarageMusic {
  constructor(context, output) {
    this.context = context;
    this.output = output;
    this.track = null;
  }

  setTrack(track) {
    if (track === this.track) return;
    clearInterval(this.timer);
    if (this.bus) {
      const previous = this.bus;
      this.bus = null;
      previous.gain.setTargetAtTime(0, this.context.currentTime, 0.12);
      setTimeout(() => previous.disconnect(), 750);
    }
    this.track = track;
    if (!track) return;

    this.bus = this.context.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(this.output);
    this.bus.gain.setTargetAtTime(0.42, this.context.currentTime, 0.18);
    this.step = 0;
    this.next = this.context.currentTime + 0.08;
    this.timer = setInterval(() => this.schedule(), 100);
    this.schedule();
  }

  note(note, at, duration, volume, shape, attack) {
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    oscillator.type = shape;
    oscillator.frequency.value = frequency(note);
    envelope.gain.setValueAtTime(0.001, at);
    envelope.gain.exponentialRampToValueAtTime(volume, at + attack);
    envelope.gain.exponentialRampToValueAtTime(0.001, at + duration);
    oscillator.connect(envelope).connect(this.bus);
    oscillator.start(at);
    oscillator.stop(at + duration + 0.025);
  }

  schedule() {
    const now = this.context.currentTime;
    if (this.next < now) this.next = now + 0.075;
    while (this.next < now + 0.24) {
      if (this.track === 'title') {
        const position = this.step % 6;
        const chord = TITLE[Math.floor(this.step / 6) % TITLE.length];
        this.note(chord[position], this.next, 0.9, 0.14, 'sine', 0.035);
        if (position === 0 || position === 3) {
          this.note(chord[0] - 12, this.next, 1.28, 0.11, 'triangle', 0.12);
        }
        this.next += 0.38;
      } else {
        const position = this.step % 8;
        const chord = FLIGHT[Math.floor(this.step / 8) % FLIGHT.length];
        if (position === 0 || position === 3 || position === 6) {
          this.note(chord[0], this.next, 0.46, 0.21, 'triangle', 0.027);
        }
        if (position === 0) {
          this.note(chord[1], this.next, 2.5, 0.12, 'sine', 0.46);
          this.note(chord[2], this.next, 2.1, 0.07, 'triangle', 0.42);
        }
        if (position === 4) this.note(chord[3], this.next, 1.05, 0.064, 'sine', 0.32);
        this.next += 0.36;
      }
      this.step++;
    }
  }
}
