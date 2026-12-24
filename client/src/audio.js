// All sound is synthesised with Web Audio: no audio files to download.
const VEH_QUIET = { boat: true, bicycle: true };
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

  // ---------------------------------------------------------------- engines
  // Each engine is a short recorded-style loop built from firing pulses:
  // one pulse per cylinder firing, shaped differently per vehicle, played
  // faster or slower with the revs.
  engineProfile(type) {
    return (
      {
        // cyl: pulses per loop cycle, f0: body resonance, noise: rattle,
        // idle/red: cycles per second at idle and redline, gears
        scooter: { cyl: 1, f0: 190, noise: 0.35, decay: 0.012, idle: 22, red: 95, gears: 1, cut: 2400, rough: 0.12 },
        auto: { cyl: 1, f0: 120, noise: 0.55, decay: 0.02, idle: 15, red: 55, gears: 4, cut: 1500, rough: 0.25 },
        bike: { cyl: 2, f0: 160, noise: 0.3, decay: 0.01, idle: 20, red: 140, gears: 5, cut: 3200, rough: 0.05 },
        hatch: { cyl: 4, f0: 110, noise: 0.18, decay: 0.012, idle: 13, red: 65, gears: 5, cut: 1600, rough: 0.04 },
        sports: { cyl: 8, f0: 85, noise: 0.22, decay: 0.009, idle: 11, red: 80, gears: 6, cut: 2600, rough: 0.06 },
        jeep: { cyl: 4, f0: 70, noise: 0.45, decay: 0.016, idle: 11, red: 45, gears: 5, cut: 1100, rough: 0.1 },
        boat: { cyl: 2, f0: 140, noise: 0.4, decay: 0.012, idle: 18, red: 85, gears: 1, cut: 2000, rough: 0.1 },
      }[type] || { cyl: 4, f0: 110, noise: 0.2, decay: 0.012, idle: 13, red: 65, gears: 5, cut: 1600, rough: 0.04 }
    );
  }

  engineBuffer(type) {
    this.engineBufs = this.engineBufs || {};
    if (this.engineBufs[type]) return this.engineBufs[type];
    const P = this.engineProfile(type);
    const sr = this.ctx.sampleRate;
    const cycles = 8; // a few cycles so roughness doesn't repeat every beat
    const len = Math.round((sr / P.idle) * cycles);
    const buf = this.ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let seed = 1234;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    const pulses = P.cyl * cycles;
    for (let k = 0; k < pulses; k++) {
      const jitter = 1 + rnd() * P.rough * 0.3;
      const start = Math.floor((k / pulses) * len + rnd() * P.rough * (len / pulses) * 0.25);
      const amp = (0.75 + rnd() * P.rough) * (P.cyl > 4 && k % 2 ? 0.8 : 1);
      const n = Math.floor(sr * P.decay * 6);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const env = Math.exp(-t / P.decay);
        lp += (rnd() - lp) * 0.25;
        const v = (Math.sin(2 * Math.PI * P.f0 * jitter * t) * 0.8 + Math.sin(2 * Math.PI * P.f0 * 2.03 * t) * 0.25 + lp * P.noise * 2) * env * amp;
        d[(start + i) % len] += v;
      }
    }
    // normalise
    let peak = 0;
    for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]));
    for (let i = 0; i < len; i++) d[i] /= peak || 1;
    this.engineBufs[type] = buf;
    return buf;
  }

  engineOn(type) {
    if (!this.ok) return;
    this.engineOff();
    if (type === 'bicycle') return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.engineBuffer(type);
    src.loop = true;
    const P = this.engineProfile(type);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = P.cut * 0.5;
    f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(this.master);
    // tyre squeal and turbo whoosh ride along on their own gains
    const sq = ctx.createOscillator();
    sq.type = 'triangle';
    sq.frequency.value = 900;
    const sqF = ctx.createBiquadFilter();
    sqF.type = 'bandpass';
    sqF.frequency.value = 1100;
    sqF.Q.value = 6;
    const sqG = ctx.createGain();
    sqG.gain.value = 0;
    sq.connect(sqF).connect(sqG).connect(this.master);
    const wh = ctx.createBufferSource();
    wh.buffer = this.noiseBuf;
    wh.loop = true;
    const whF = ctx.createBiquadFilter();
    whF.type = 'bandpass';
    whF.frequency.value = 2500;
    const whG = ctx.createGain();
    whG.gain.value = 0;
    wh.connect(whF).connect(whG).connect(this.master);
    src.start();
    sq.start();
    wh.start();
    // a short start-up rev
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.linearRampToValueAtTime(0.16, ctx.currentTime + 0.15);
    src.playbackRate.setValueAtTime(0.7, ctx.currentTime);
    src.playbackRate.linearRampToValueAtTime(1.6, ctx.currentTime + 0.25);
    src.playbackRate.linearRampToValueAtTime(1.0, ctx.currentTime + 0.7);
    this.engineNodes = { src, f, g, sq, sqG, wh, whF, whG, type, P, rpm: 1, gear: 0, lastSpeed: 0, load: 0, shiftT: 0 };
  }

  engineOff() {
    if (this.engineNodes) {
      const n = this.engineNodes;
      const t = this.ctx.currentTime;
      n.g.gain.setTargetAtTime(0, t, 0.08);
      n.sqG.gain.setTargetAtTime(0, t, 0.05);
      n.whG.gain.setTargetAtTime(0, t, 0.05);
      n.src.playbackRate.setTargetAtTime(0.5, t, 0.2);
      setTimeout(() => {
        try {
          n.src.stop();
          n.sq.stop();
          n.wh.stop();
        } catch {
          /* already stopped */
        }
      }, 600);
      this.engineNodes = null;
    }
  }

  engine(v, dt) {
    const n = this.engineNodes;
    if (!n || !dt) return;
    const P = n.P;
    const t = this.ctx.currentTime;
    const speed = Math.abs(v.speed);
    const s = Math.min(1.15, speed / v.spec.max);
    // load: are we pulling (speeding up) or coasting?
    const accel = (speed - n.lastSpeed) / dt;
    n.lastSpeed = speed;
    n.load += (Math.max(0, Math.min(1, accel / (v.spec.accel * 0.6))) - n.load) * Math.min(1, dt * 6);
    // gears: revs climb through each gear and drop on the shift
    const G = P.gears;
    let gear = Math.min(G - 1, Math.floor(s * G * 0.999));
    if (G === 1) gear = 0;
    if (gear !== n.gear) {
      if (gear > n.gear) {
        n.shiftT = 0.18;
        if ((n.type === 'sports' || n.type === 'bike') && n.load > 0.3) this.burst(180, 0.08, 0.12, 'lowpass');
      }
      n.gear = gear;
    }
    const inGear = G === 1 ? s : s * G - gear;
    let rev = 0.15 + inGear * 0.85; // 0..1 within the gear
    if (gear > 0) rev = 0.45 + inGear * 0.55;
    if (v.airborne || v.drift > 3) rev = Math.min(1, rev + 0.25); // wheels spin free
    if (speed < 0.5) rev = 0.02 + n.load * 0.3;
    if (n.shiftT > 0) {
      n.shiftT -= dt;
      rev *= 0.82;
    }
    const cps = P.idle + (P.red - P.idle) * rev * (v.boosting ? 1.08 : 1);
    const rate = cps / P.idle;
    n.src.playbackRate.setTargetAtTime(rate, t, 0.06);
    n.f.frequency.setTargetAtTime(P.cut * (0.35 + 0.65 * Math.max(n.load, rev * 0.6)), t, 0.08);
    const vol = v.stalled ? 0.02 : 0.09 + 0.07 * n.load + 0.05 * rev;
    n.g.gain.setTargetAtTime(vol, t, 0.08);
    // tyres
    const squeal = !v.airborne && !VEH_QUIET[n.type] && v.drift > 3 ? Math.min(1, (v.drift - 3) / 8) : 0;
    n.sqG.gain.setTargetAtTime(squeal * 0.05, t, 0.05);
    n.sq.frequency.setTargetAtTime(850 + Math.sin(t * 13) * 60 + speed * 3, t, 0.03);
    n.whG.gain.setTargetAtTime(v.boosting ? 0.035 : 0, t, 0.15);
    n.whF.frequency.setTargetAtTime(1800 + rev * 2500, t, 0.1);
    if (v.inWater > 0.2 && speed > 4 && Math.random() < dt * 6) this.burst(1500, 0.2, 0.08, 'bandpass');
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
