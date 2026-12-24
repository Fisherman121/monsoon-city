// Small particle effects: flying debris, splashes and turbo trails.
// One instanced mesh each, so they cost a single draw call.
import * as THREE from 'three';
import { groundHeight } from '../../shared/world.js';

const MAX = 160;
const dummy = new THREE.Object3D();
const COLORS = ['#e74c3c', '#f39c12', '#27ae60', '#f1c40f', '#8e5a2b', '#e67e22'];

export class Effects {
  constructor(game) {
    this.game = game;
    this.parts = [];
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    const c = new THREE.Color();
    for (let i = 0; i < MAX; i++) this.mesh.setColorAt(i, c.set('#ffffff'));
    game.scene.add(this.mesh);
    this.trail = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), 60);
    this.trail.frustumCulled = false;
    this.trail.count = 0;
    this.trailParts = [];
    game.scene.add(this.trail);
    this.trailT = 0;
  }

  spawn(x, y, z, vx, vy, vz, size, color, life = 1.6, kind = 'box') {
    if (this.parts.length >= MAX) this.parts.shift();
    this.parts.push({ x, y, z, vx, vy, vz, size, color, life, max: life, rx: Math.random() * 6, ry: Math.random() * 6, kind });
  }

  debris(x, y, z, n = 10) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 3 + Math.random() * 5;
      this.spawn(x, y, z, Math.cos(a) * s, 3 + Math.random() * 5, Math.sin(a) * s, 0.25 + Math.random() * 0.25, COLORS[i % COLORS.length], 2.2);
    }
  }

  splash(x, y, z, n = 8) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      this.spawn(x, y, z, Math.cos(a) * 2, 3 + Math.random() * 3, Math.sin(a) * 2, 0.15, '#cfe8f5', 0.7, 'drop');
    }
  }

  update(dt) {
    const c = new THREE.Color();
    let n = 0;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.parts.splice(i, 1);
        continue;
      }
      p.vy -= 18 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const g = groundHeight(p.x, p.z) + p.size / 2;
      if (p.y < g) {
        p.y = g;
        p.vy = Math.abs(p.vy) * 0.3;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      p.rx += p.vx * dt;
      p.ry += p.vz * dt;
      const s = p.size * Math.min(1, p.life / 0.4);
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.rx, p.ry, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(n, dummy.matrix);
      this.mesh.setColorAt(n, c.set(p.color));
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;

    // turbo trail behind the player's vehicle
    const g = this.game;
    const v = g.driving ? g.driving.veh : null;
    const trailColor = g.activities.trailColor();
    if (v && v.boosting && trailColor) {
      this.trailT -= dt;
      if (this.trailT <= 0) {
        this.trailT = 0.03;
        const bx = v.pos.x - Math.sin(v.yaw) * v.spec.len * 0.55;
        const bz = v.pos.z - Math.cos(v.yaw) * v.spec.len * 0.55;
        this.trailParts.push({ x: bx, y: v.pos.y + 0.5, z: bz, life: 0.6, yaw: v.yaw });
        if (this.trailParts.length > 60) this.trailParts.shift();
      }
      this.trail.material.color.set(trailColor);
    }
    let m = 0;
    for (let i = this.trailParts.length - 1; i >= 0; i--) {
      const t = this.trailParts[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.trailParts.splice(i, 1);
        continue;
      }
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.yaw, 0);
      dummy.scale.set(0.9 * (t.life / 0.6) + 0.1, 0.5, 1);
      dummy.updateMatrix();
      this.trail.setMatrixAt(m++, dummy.matrix);
    }
    this.trail.count = m;
    this.trail.instanceMatrix.needsUpdate = true;
  }
}
