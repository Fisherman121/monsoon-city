// Pigeons pecking round the banyan in every market. Run, ride or drive
// through them and the whole flock bursts up and away, then drifts back
// down a little later. One instanced mesh, one draw call.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NCH, chunkOf, chunkInfo, chunkMin, groundHeight, hash01 } from '../../shared/world.js';

const PER = 12;
const MAXF = 4;

export class Pigeons {
  constructor(game) {
    this.game = game;
    const body = new THREE.BoxGeometry(0.22, 0.18, 0.36);
    body.translate(0, 0.14, 0);
    const head = new THREE.BoxGeometry(0.12, 0.12, 0.12);
    head.translate(0, 0.3, 0.17);
    const wings = new THREE.BoxGeometry(0.62, 0.03, 0.2);
    wings.translate(0, 0.2, -0.02);
    const geo = mergeGeometries([body, head, wings]);
    body.dispose();
    head.dispose();
    wings.dispose();
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: '#8f959e' }), PER * MAXF);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    game.scene.add(this.mesh);
    this.flocks = new Map(); // key -> { x, z, birds: [...], scared: time or 0 }
    this.listT = 0;
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.s = new THREE.Vector3(1, 1, 1);
    this.p = new THREE.Vector3();
  }

  // market squares near the player each get a flock
  refresh(f) {
    const want = new Map();
    const cx = chunkOf(f.x), cz = chunkOf(f.z);
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++) {
        const a = cx + i, b = cz + j;
        if (a < 0 || b < 0 || a >= NCH || b >= NCH) continue;
        if (chunkInfo(a, b).type !== 'market') continue;
        const x = chunkMin(a) + 64, z = chunkMin(b) + 64;
        want.set(a * 64 + b, { x, z, d: Math.hypot(x - f.x, z - f.z) });
      }
    const keys = [...want.entries()].sort((p1, p2) => p1[1].d - p2[1].d).slice(0, MAXF).map((e) => e[0]);
    for (const k of [...this.flocks.keys()]) if (!keys.includes(k)) this.flocks.delete(k);
    for (const k of keys) {
      if (this.flocks.has(k)) continue;
      const w = want.get(k);
      const birds = [];
      for (let n = 0; n < PER; n++) {
        const ang = hash01(k, n, 801) * Math.PI * 2;
        const r = 4.5 + hash01(k, n, 802) * 7;
        const bx = w.x + Math.cos(ang) * r, bz = w.z + Math.sin(ang) * r;
        birds.push({ hx: bx, hz: bz, x: bx, z: bz, y: groundHeight(bx, bz), yaw: hash01(k, n, 803) * 6.28, ph: hash01(k, n, 804) * 10, vx: 0, vz: 0, vy: 0 });
      }
      this.flocks.set(k, { x: w.x, z: w.z, birds, scared: 0 });
    }
  }

  update(dt) {
    const g = this.game;
    const f = g.focus;
    this.listT -= dt;
    if (this.listT <= 0) {
      this.listT = 2;
      this.refresh(f);
    }
    const now = performance.now();
    const t = now / 1000;
    // what scares them: moving fast nearby
    const v = g.driving ? Math.abs(g.driving.veh.speed) : g.walker.speed || 0;
    // running or riding scares them from 6 m; walking right up to them does too
    const reach = (g.driving ? v > 2 : v > 5.5) ? 6 : v > 0.8 ? 2.2 : 0;
    let n = 0;
    // they roost at night, shelter from heavy rain and keep off flooded ground
    const away = g.env.night > 0.5 || (g.env.state.rain || 0) > 0.6;
    const water = g.env.state.water;
    for (const fl of this.flocks.values()) {
      const near = Math.hypot(fl.x - f.x, fl.z - f.z);
      if (near > 160 || (away && !fl.scared)) continue;
      if (!fl.scared && water > groundHeight(fl.x, fl.z) - 0.05) continue;
      if (!fl.scared && reach && Math.abs(f.y - groundHeight(f.x, f.z)) < 3) {
        for (const b of fl.birds) {
          if (Math.hypot(b.x - f.x, b.z - f.z) < reach) {
            this.scatter(fl, f);
            break;
          }
        }
      }
      // back down after a while, if nobody is charging about
      if (fl.scared && now - fl.scared > 22000 && Math.hypot(fl.x - f.x, fl.z - f.z) > 14) {
        fl.scared = 0;
        for (const b of fl.birds) {
          b.x = b.hx;
          b.z = b.hz;
          b.y = groundHeight(b.x, b.z);
        }
      }
      for (const b of fl.birds) {
        let flap = 0;
        if (fl.scared) {
          const age = (now - fl.scared) / 1000;
          if (age > 6) continue; // gone over the rooftops
          b.vy = Math.max(1.5, b.vy - dt * 1.5);
          b.x += b.vx * dt;
          b.z += b.vz * dt;
          b.y += b.vy * dt;
          flap = Math.sin(t * 28 + b.ph) * 0.7;
        } else {
          // peck and shuffle
          const step = Math.sin(t * 0.7 + b.ph);
          if (step > 0.96) b.yaw += dt * 2;
          b.y = groundHeight(b.x, b.z) + (Math.sin(t * 3 + b.ph) > 0.9 ? 0.04 : 0);
        }
        this.p.set(b.x, b.y, b.z);
        const peck = fl.scared ? -0.3 : Math.max(0, Math.sin(t * 5 + b.ph * 3)) * 0.5;
        this.e.set(peck, b.yaw, 0);
        this.q.setFromEuler(this.e);
        // folded wings on the ground, flapping in the air
        this.s.set(fl.scared ? 1.2 : 0.42, fl.scared ? 1 + flap : 1, 1);
        this.m.compose(this.p, this.q, this.s);
        this.mesh.setMatrixAt(n++, this.m);
      }
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  scatter(fl, f) {
    const g = this.game;
    fl.scared = performance.now();
    for (const b of fl.birds) {
      const dx = b.x - f.x, dz = b.z - f.z;
      const d = Math.hypot(dx, dz) || 1;
      const sp = 5 + Math.random() * 4;
      b.vx = (dx / d) * sp + (Math.random() - 0.5) * 3;
      b.vz = (dz / d) * sp + (Math.random() - 0.5) * 3;
      b.vy = 4 + Math.random() * 3;
      b.yaw = Math.atan2(b.vx, b.vz);
    }
    if (g.sound && g.sound.play) g.sound.play('flutter');
    if (g.activities) g.activities.bump('pigeons');
  }
}
