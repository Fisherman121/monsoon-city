// All sound is synthesised with Web Audio: no audio files to download.
export class Sound {
  constructor(game) {
    this.game = game;
    this.ok = false;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = game.save.volume ?? 0.8;
      this.master.connect(this.ctx.destination);
      this.ok = true;
    } catch {
      this.ok = false;
    }
    if (!this.ok) return;
    this.noiseBuf = this.makeNoise();
    // rain bed
    this.rain = this.loopNoise(1800, 0.0);
    this.rainLow = this.loopNoise(300, 0.0);
    // city murmur
    this.city = this.loopNoise(500, 0.0, 'bandpass');
    this.engineNodes = null;
    this.thunderCd = 0;
  }

  unlock() {
    if (this.ok && this.ctx.state === 'suspended') this.ctx.resume();
    const resume = () => {
      if (this.ok && this.ctx.state === 'suspended') this.ctx.resume();
    };
    window.addEventListener('touchstart', resume, { passive: true });
    window.addEventListener('mousedown', resume);
    window.addEventListener('keydown', resume);
  }

  setVolume(v) {
    if (this.ok) this.master.gain.value = v;
  }

  makeNoise() {
    const len = this.ctx.sampleRate * 2;
    const b = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  loopNoise(freq, gain, type = 'lowpass') {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(f).connect(g).connect(this.master);
    src.start();
    return { src, f, g };
  }

  env(g, t, a, peak, d) {
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  tone(freq, dur, type = 'sine', vol = 0.2, slide = 0, delay = 0) {
    if (!this.ok) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    const g = this.ctx.createGain();
    o.connect(g).connect(this.master);
    this.env(g, t, 0.01, vol, dur);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  burst(freq, dur, vol = 0.3, type = 'lowpass', delay = 0) {
    if (!this.ok) return;
    const t = this.ctx.currentTime + delay;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    s.connect(f).connect(g).connect(this.master);
    this.env(g, t, 0.005, vol, dur);
    s.start(t, Math.random());
    s.stop(t + dur + 0.1);
  }

  play(name, amt = 1) {
    if (!this.ok) return;
    switch (name) {
      case 'cash':
        this.tone(988, 0.08, 'square', 0.07);
        this.tone(1319, 0.18, 'square', 0.07, 0, 0.07);
        break;
      case 'door':
        this.burst(900, 0.08, 0.25);
        this.tone(140, 0.08, 'triangle', 0.15);
        break;
      case 'jump':
        this.tone(320, 0.12, 'sine', 0.05, 160);
        break;
      case 'crash':
        this.burst(500, 0.35 * amt + 0.1, 0.5 * amt + 0.1);
        this.tone(70, 0.3, 'triangle', 0.3 * amt);
        break;
      case 'bump':
        this.burst(700, 0.12, 0.25);
        break;
      case 'summon':
        this.tone(523, 0.1, 'triangle', 0.1);
        this.tone(784, 0.15, 'triangle', 0.1, 0, 0.09);
        break;
      case 'pickup':
        this.tone(660, 0.08, 'square', 0.08);
        this.tone(880, 0.08, 'square', 0.08, 0, 0.08);
        this.tone(1175, 0.15, 'square', 0.08, 0, 0.16);
        break;
      case 'checkpoint':
        this.tone(880, 0.12, 'triangle', 0.15);
        this.tone(1320, 0.12, 'triangle', 0.12, 0, 0.06);
        break;
      case 'fail':
        this.tone(330, 0.25, 'sawtooth', 0.08, -150);
        break;
      case 'win':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.18, 'square', 0.08, 0, i * 0.11));
        break;
      case 'count':
        this.tone(660, 0.15, 'square', 0.1);
        break;
      case 'go':
        this.tone(1320, 0.35, 'square', 0.1);
        break;
      case 'shell':
        [1047, 1319, 1568, 2093].forEach((f, i) => this.tone(f, 0.12, 'sine', 0.08, 0, i * 0.06));
        break;
      case 'splash':
        this.burst(1200, 0.4, 0.35, 'bandpass');
        break;
      case 'level':
        [392, 523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.1, 0, i * 0.09));
        break;
      case 'tag':
        this.tone(220, 0.2, 'square', 0.12, 220);
        break;
      case 'chat':
        this.tone(1200, 0.05, 'sine', 0.05);
        break;
      case 'bell':
        this.tone(1568, 0.6, 'sine', 0.08);
        this.tone(2093, 0.5, 'sine', 0.05, 0, 0.02);
        break;
      default:
    }
  }

  // the level 3 unlock: a little tune instead of a plain horn
  tuneHorn() {
    if (!this.ok) return;
    const notes = [523, 659, 784, 659, 880];
    notes.forEach((f, i) => this.tone(f, 0.13, 'square', 0.05, 0, i * 0.12));
  }

  horn(type, x, z) {
    if (!this.ok) return;
    let vol = 0.12;
    if (x !== undefined) {
      const f = this.game.focus;
      const d = Math.hypot(x - f.x, z - f.z);
      vol *= Math.max(0, 1 - d / 120);
      if (vol < 0.005) return;
    }
    if (type === 'bicycle') {
      this.tone(2200, 0.08, 'sine', vol * 0.8);
      this.tone(2200, 0.08, 'sine', vol * 0.8, 0, 0.14);
    } else if (type === 'bus' || type === 'truck' || type === 'jeep') {
      this.tone(220, 0.5, 'sawtooth', vol * 0.5);
      this.tone(277, 0.5, 'sawtooth', vol * 0.5);
    } else if (type === 'auto') {
      this.tone(520, 0.12, 'square', vol * 0.5);
      this.tone(520, 0.12, 'square', vol * 0.5, 0, 0.17);
    } else if (type === 'foot') {
      this.tone(1600, 0.1, 'sine', vol * 0.5, 300);
    } else {
      this.tone(415, 0.35, 'square', vol * 0.45);
      this.tone(523, 0.35, 'square', vol * 0.35);
    }
  }

  engineOn(type) {
    if (!this.ok) return;
    this.engineOff();
    if (type === 'bicycle') return;
    const o = this.ctx.createOscillator();
    o.type = type === 'boat' ? 'sawtooth' : type === 'auto' || type === 'scooter' ? 'square' : 'sawtooth';
    const o2 = this.ctx.createOscillator();
    o2.type = 'triangle';
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 600;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    o.connect(f);
    o2.connect(f);
    f.connect(g).connect(this.master);
    o.start();
    o2.start();
    this.engineNodes = { o, o2, f, g, type };
  }

  engineOff() {
    if (this.engineNodes) {
      const n = this.engineNodes;
      n.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      setTimeout(() => {
        try {
          n.o.stop();
          n.o2.stop();
        } catch {
          /* already stopped */
        }
      }, 300);
      this.engineNodes = null;
    }
  }

  engine(v, dt) {
    const n = this.engineNodes;
    if (!n) return;
    const s = Math.abs(v.speed) / v.spec.max;
    const base = { scooter: 70, bike: 55, auto: 45, hatch: 38, sports: 42, jeep: 30, boat: 35 }[n.type] || 40;
    // fake gears
    const gear = Math.min(4, Math.floor(s * 5));
    const inGear = s * 5 - gear;
    const rpm = base * (1 + inGear * 1.6 + gear * 0.25) * (v.boosting ? 1.2 : 1);
    const t = this.ctx.currentTime;
    n.o.frequency.setTargetAtTime(rpm, t, 0.05);
    n.o2.frequency.setTargetAtTime(rpm * 0.5, t, 0.05);
    n.f.frequency.setTargetAtTime(300 + s * 1400, t, 0.05);
    n.g.gain.setTargetAtTime(v.stalled ? 0.01 : 0.05 + s * 0.06, t, 0.08);
    if (v.drift > 3 && !v.airborne && Math.random() < dt * 8) this.burst(2500, 0.12, 0.04, 'highpass');
    if (v.inWater > 0.2 && Math.abs(v.speed) > 4 && Math.random() < dt * 6) this.burst(1500, 0.2, 0.08, 'bandpass');
  }

  update(dt, weather, flash) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    this.rain.g.gain.setTargetAtTime(weather.rain * 0.22, t, 0.5);
    this.rainLow.g.gain.setTargetAtTime(weather.rain * 0.12, t, 0.5);
    const night = this.game.env ? this.game.env.night : 0;
    this.city.g.gain.setTargetAtTime(0.018 * (1 - night * 0.6) * (1 - weather.rain * 0.5), t, 1);
    this.thunderCd -= dt;
    if (flash > 0.9 && this.thunderCd <= 0) {
      this.thunderCd = 3;
      const delay = 0.4 + Math.random() * 1.6;
      this.burst(120, 2.8, 0.6, 'lowpass', delay);
      this.burst(60, 3.2, 0.5, 'lowpass', delay + 0.1);
    }
  }
}
