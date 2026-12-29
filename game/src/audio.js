// Frostline — all sound is synthesised with WebAudio: the rumble of a stone
// on pebbled ice, granite clacks, broom swishes and small UI chimes.
// No audio files, no network. The context starts on the first user gesture.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.slideGain = null;
    this.sweepGain = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    this.noiseBuffer = this.makeNoise();
    this.startLoops();
    return true;
  }

  makeNoise() {
    const len = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28; // soften into a rumble
      data[i] = last * 1.6;
    }
    return buffer;
  }

  loopSource(filterType, freq, q) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.master);
    src.start();
    return { gain, filter };
  }

  startLoops() {
    const slide = this.loopSource('lowpass', 420, 0.6);
    this.slideGain = slide.gain;
    this.slideFilter = slide.filter;
    const sweep = this.loopSource('bandpass', 2400, 0.8);
    this.sweepGain = sweep.gain;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.9;
  }

  // Called every frame while stones move: speed drives the ice rumble.
  updateSlide(speed, sweeping) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const level = Math.min(0.34, speed / 900);
    this.slideGain.gain.setTargetAtTime(level, t, 0.08);
    this.slideFilter.frequency.setTargetAtTime(300 + speed * 1.5, t, 0.1);
    this.sweepGain.gain.setTargetAtTime(sweeping ? 0.16 : 0, t, 0.05);
  }

  tone(freq, dur, type = 'sine', vol = 0.18, when = 0, slideTo = null) {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  noiseBurst(dur, freq, vol, type = 'bandpass') {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 1.7;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + dur + 0.02);
  }

  release() { this.noiseBurst(0.35, 900, 0.12, 'lowpass'); }
  clack(strength) {
    // Granite on granite: a short bright knock plus a body thock.
    this.noiseBurst(0.07, 3200, 0.1 + strength * 0.3);
    this.tone(210 + strength * 160, 0.09, 'triangle', 0.08 + strength * 0.2, 0, 120);
  }
  click() { this.tone(660, 0.06, 'triangle', 0.1); }
  chargeTick(power) { if (power % 25 < 2) this.tone(440 + power * 4, 0.04, 'sine', 0.05); }
  score(points) {
    [523, 659, 784].slice(0, 1 + Math.min(2, points)).forEach((f, i) =>
      this.tone(f, 0.28, 'triangle', 0.16, i * 0.11));
  }
  concede() { this.tone(392, 0.3, 'triangle', 0.14); this.tone(311, 0.4, 'triangle', 0.14, 0.14); }
  win() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.18, i * 0.14)); }
  lose() { [440, 392, 330, 262].forEach((f, i) => this.tone(f, 0.42, 'triangle', 0.15, i * 0.16)); }
}
