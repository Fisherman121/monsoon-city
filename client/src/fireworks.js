// Evening fireworks over Lal Maidan and the beach by the big wheel, on dry
// nights. Every player sees the same show: launches come from the shared
// clock. One Points object, so a single draw call.
import * as THREE from 'three';
import { DISTRICTS, LANDMARKS, terrainHeight, hash01 } from '../../shared/world.js';
import { dayPhase } from '../../shared/weather.js';

const MAXP = 1400;
const PALETTE = ['#ffc928', '#ff5d73', '#4cc9f0', '#80ed99', '#ffffff', '#f77f00', '#c77dff'];

export class Fireworks {
  constructor(game) {
    this.game = game;
    const m = DISTRICTS.find((d) => d.id === 'maidan');
    const w = LANDMARKS.wheel;
    this.sites = [
      { x: m.x, z: m.z, y: terrainHeight(m.x, m.z) },
      { x: w.x - 30, z: w.z + 40, y: Math.max(1, terrainHeight(w.x - 30, w.z + 40)) },
    ];
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAXP * 3);
    this.col = new Float32Array(MAXP * 3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setDrawRange(0, 0);
    // soft round spark
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const x = c.getContext('2d');
    const grd = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.35, 'rgba(255,255,255,0.8)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = grd;
    x.fillRect(0, 0, 32, 32);
    const tex = new THREE.CanvasTexture(c);
    this.points = new THREE.Points(this.geo, new THREE.PointsMaterial({ map: tex, size: 6, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: false }));
    this.points.frustumCulled = false;
    game.scene.add(this.points);
    this.parts = [];
    this.rockets = [];
    this.slot = -1;
    this.tmp = new THREE.Color();
  }

  // is a show on? 7 PM to 11 PM game time, not in heavy rain
  showOn(weather) {
    const p = dayPhase(this.game.now());
    return p > 19 / 24 && p < 23 / 24 && weather.rain < 0.3;
  }

  update(dt, weather) {
    const g = this.game;
    const f = g.focus;
    const on = this.showOn(weather);
    if (on && !this.wasOn) g.ui.toast('Fireworks tonight over Lal Maidan and the beach by the big wheel!', 'good', 5000);
    this.wasOn = on;
    // launches: one slot every 1.6 s of shared time, decided by a hash
    const s = Math.floor(g.now() / 1600);
    if (on && s !== this.slot) {
      this.slot = s;
      for (let i = 0; i < this.sites.length; i++) {
        const site = this.sites[i];
        const d = Math.hypot(site.x - f.x, site.z - f.z);
        if (d > 2600) continue;
        if (hash01(s, i, 91) < 0.55) {
          const n = 1 + Math.floor(hash01(s, i, 92) * 2.2);
          for (let k = 0; k < n; k++) this.launch(site, s * 7 + i * 3 + k, d);
        }
      }
    }
    // rockets climbing
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.t -= dt;
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.z += r.vz * dt;
      if (Math.random() < 0.8) this.part(r.x, r.y, r.z, 0, -2, 0, 0.5, '#ffd9a0');
      if (r.t <= 0) {
        this.burst(r);
        this.rockets.splice(i, 1);
      }
    }
    // sparks
    let n = 0;
    const P = this.pos, C = this.col;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const q = this.parts[i];
      q.life -= dt;
      if (q.life <= 0) {
        this.parts[i] = this.parts[this.parts.length - 1];
        this.parts.pop();
        continue;
      }
      q.vy -= 6 * dt;
      const drag = 1 - 1.4 * dt;
      q.vx *= drag;
      q.vy *= drag;
      q.vz *= drag;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.z += q.vz * dt;
      const k = Math.min(1, q.life / q.max) * (q.life < 0.4 && Math.random() < 0.3 ? 0.3 : 1);
      P[n * 3] = q.x;
      P[n * 3 + 1] = q.y;
      P[n * 3 + 2] = q.z;
      C[n * 3] = q.r * k;
      C[n * 3 + 1] = q.g * k;
      C[n * 3 + 2] = q.b * k;
      n++;
    }
    this.geo.setDrawRange(0, n);
    if (n) {
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.color.needsUpdate = true;
    }
    this.points.visible = n > 0;
  }

  part(x, y, z, vx, vy, vz, life, color) {
    if (this.parts.length >= MAXP) return;
    const c = this.tmp.set(color);
    this.parts.push({ x, y, z, vx, vy, vz, life, max: life, r: c.r, g: c.g, b: c.b });
  }

  launch(site, seed, dist) {
    const ox = (hash01(seed, 1, 3) - 0.5) * 40, oz = (hash01(seed, 2, 3) - 0.5) * 40;
    const h = 75 + hash01(seed, 3, 3) * 55;
    const t = 1.6 + hash01(seed, 4, 3) * 0.6;
    this.rockets.push({
      x: site.x + ox, y: site.y + 2, z: site.z + oz, vx: (hash01(seed, 5, 3) - 0.5) * 4, vy: h / t, vz: (hash01(seed, 6, 3) - 0.5) * 4, t,
      color: PALETTE[Math.floor(hash01(seed, 7, 3) * PALETTE.length)], color2: PALETTE[Math.floor(hash01(seed, 8, 3) * PALETTE.length)],
      kind: Math.floor(hash01(seed, 9, 3) * 3), dist,
    });
    const snd = this.game.sound;
    if (snd && snd.ok && dist < 900) snd.tone(300, 1.2, 'sine', 0.025 * (1 - dist / 900), 900, dist / 340);
  }

  burst(r) {
    const n = r.kind === 2 ? 70 : 110;
    const sp = 22 + Math.random() * 10;
    for (let i = 0; i < n; i++) {
      // even spread over a sphere
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      let v = sp * (r.kind === 1 ? 1 : 0.75 + Math.random() * 0.25);
      if (r.kind === 2) v *= 0.6;
      this.part(r.x, r.y, r.z, Math.cos(a) * s * v, u * v, Math.sin(a) * s * v, 1.8 + Math.random() * 0.8, i % 3 === 0 ? r.color2 : r.color);
    }
    const snd = this.game.sound;
    if (snd && snd.ok && r.dist < 2600) {
      const vol = 0.25 * Math.max(0.08, 1 - r.dist / 2600);
      const delay = r.dist / 340;
      snd.burst(160, 1.2, vol, 'lowpass', delay);
      snd.burst(2400, 0.5, vol * 0.25, 'highpass', delay + 0.25);
    }
  }
}
