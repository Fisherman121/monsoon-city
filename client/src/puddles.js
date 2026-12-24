// Puddles: after a downpour the roads fill with puddles that dry out slowly.
// Drive through one fast and you send up a sheet of water, and anyone on the
// footpath beside it gets soaked and tells you so.
import * as THREE from 'three';
import { roadAt, groundHeight } from '../../shared/world.js';
import { hash01 } from '../../shared/noise.js';

const CELL = 9;
const RANGE = 7; // cells each way
const MAX = 90;

function bubble(text) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#f6efe1';
  g.strokeStyle = '#05060a';
  g.lineWidth = 4;
  g.beginPath();
  g.roundRect(6, 6, 116, 40, 12);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(54, 44);
  g.lineTo(50, 58);
  g.lineTo(66, 44);
  g.fill();
  g.stroke();
  g.fillRect(50, 40, 18, 5);
  g.fillStyle = '#05060a';
  g.font = '22px Bungee, Impact, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 28);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map: t, depthWrite: false });
}

export class Puddles {
  constructor(game) {
    this.game = game;
    this.level = 0; // 0 dry .. 1 full
    const geo = new THREE.CircleGeometry(1, 14);
    geo.rotateX(-Math.PI / 2);
    this.mat = new THREE.MeshBasicMaterial({ color: '#7b8fa3', transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, MAX);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    game.scene.add(this.mesh);
    this.list = [];
    this.key = '';
    this.splashCd = 0;
    this.shoutCd = 0;
    this.shout = bubble('ARRE!');
    this.bubbles = [];
  }

  rebuild(f) {
    const ci = Math.floor(f.x / CELL), cj = Math.floor(f.z / CELL);
    const key = ci + ',' + cj;
    if (key === this.key) return;
    this.key = key;
    this.list.length = 0;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    const p = new THREE.Vector3();
    for (let i = ci - RANGE; i <= ci + RANGE && this.list.length < MAX; i++)
      for (let j = cj - RANGE; j <= cj + RANGE && this.list.length < MAX; j++) {
        if (hash01(i, j, 77) > 0.2) continue;
        const x = (i + 0.2 + hash01(i, j, 78) * 0.6) * CELL;
        const z = (j + 0.2 + hash01(i, j, 79) * 0.6) * CELL;
        const r = roadAt(x, z);
        if (!r || r.kind !== 'road' || r.junction) continue;
        const rx = 1.2 + hash01(i, j, 80) * 2.2, rz = rx * (0.5 + hash01(i, j, 81) * 0.4);
        const y = groundHeight(x, z) + 0.04;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash01(i, j, 82) * Math.PI);
        sc.set(rx, 1, rz);
        p.set(x, y, z);
        m.compose(p, q, sc);
        this.mesh.setMatrixAt(this.list.length, m);
        this.list.push({ x, z, y, r: Math.max(rx, rz) });
      }
    this.mesh.count = this.list.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  update(dt, weather) {
    const g = this.game;
    // fill quickly in a downpour, dry out over several minutes
    if (weather.rain > 0.3) this.level = Math.min(1, this.level + dt * weather.rain / 25);
    else this.level = Math.max(0, this.level - dt / 420);
    const vis = this.level > 0.02;
    this.mesh.visible = vis;
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.t -= dt;
      b.s.position.set(b.ped.x, b.ped.y + 2.6, b.ped.z);
      if (b.t <= 0) {
        g.scene.remove(b.s);
        this.bubbles.splice(i, 1);
      }
    }
    if (!vis) return;
    this.mat.opacity = 0.45 * Math.min(1, this.level * 1.5);
    // the puddles mirror a grey sky in the rain, a bluer one when it clears
    this.mat.color.set(weather.rain > 0.3 ? '#8a98a6' : '#7d9bb8');
    if (g.env.night) this.mat.color.multiplyScalar(0.35);
    const f = g.focus;
    this.rebuild(f);
    this.splashCd -= dt;
    this.shoutCd -= dt;
    if (this.level < 0.25) return;
    const ent = g.driving;
    const v = ent && ent.veh;
    const speed = v ? Math.abs(v.speed) : (g.walker ? g.walker.speed : 0);
    if (v && (v.airborne || v.spec.boat)) return;
    for (const pd of this.list) {
      const d = Math.hypot(pd.x - f.x, pd.z - f.z);
      if (d > pd.r + (v ? v.spec.wid / 2 : 0.3)) continue;
      if (this.splashCd > 0) break;
      if (v && speed > 8) {
        this.splashCd = 0.6;
        const n = Math.min(18, Math.round(speed / 2));
        g.effects.splash(f.x + Math.cos(v.yaw) * 1.2, pd.y + 0.2, f.z - Math.sin(v.yaw) * 1.2, n);
        g.effects.splash(f.x - Math.cos(v.yaw) * 1.2, pd.y + 0.2, f.z + Math.sin(v.yaw) * 1.2, n);
        g.sound.play('splash');
        this.soak(f, speed);
      } else if (!v && g.walker && g.walker.onGround) {
        this.splashCd = 0.35;
        g.effects.splash(f.x, pd.y + 0.1, f.z, speed > 3 ? 3 : 1);
      }
      break;
    }
  }

  // people on the footpath next to a big splash get wet
  soak(f, speed) {
    const g = this.game;
    if (!g.traffic) return;
    let hit = 0;
    for (const p of g.traffic.peds) {
      const d = Math.hypot(p.x - f.x, p.z - f.z);
      if (d > 7 || p.down > 0) continue;
      p.flee = 1.4;
      hit++;
      if (this.shoutCd <= 0 && this.bubbles.length < 3) {
        const s = new THREE.Sprite(this.shout);
        s.scale.set(2.2, 1.1, 1);
        g.scene.add(s);
        this.bubbles.push({ s, ped: p, t: 2.2 });
      }
    }
    if (hit && this.shoutCd <= 0) {
      this.shoutCd = 8;
      g.ui.toast(hit > 1 ? `You soaked ${hit} people on the footpath. They are not pleased.` : 'You soaked someone on the footpath. They are not pleased.', '', 2600);
      if (g.activities) g.activities.bump('soak', hit);
    }
  }
}
