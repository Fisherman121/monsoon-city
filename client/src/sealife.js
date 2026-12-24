// Dolphins: now and then a small pod breaks the surface out at sea, by day,
// when you're near the water. Pure decoration, a few meshes.
import * as THREE from 'three';
import { terrainHeight } from '../../shared/world.js';
import { Builder } from './geom.js';

let geo = null;
function dolphinGeo() {
  if (geo) return geo;
  const b = new Builder(false);
  // body along +z, belly paler
  b.box(0, 0, 0, 0.42, 0.42, 1.6, '#5f7482');
  b.box(0, -0.12, 0.05, 0.36, 0.2, 1.3, '#c9d3d8');
  b.box(0, -0.02, 0.95, 0.26, 0.24, 0.5, '#5f7482');
  b.box(0, -0.06, 1.3, 0.12, 0.1, 0.3, '#5f7482'); // beak
  b.box(0, 0.32, -0.05, 0.06, 0.38, 0.38, '#4f6371'); // dorsal fin
  b.box(0, 0, -0.95, 0.22, 0.22, 0.5, '#5f7482');
  b.box(0, 0, -1.3, 0.9, 0.06, 0.28, '#4f6371'); // tail flukes
  b.box(0.3, -0.15, 0.35, 0.36, 0.05, 0.22, '#4f6371');
  b.box(-0.3, -0.15, 0.35, 0.36, 0.05, 0.22, '#4f6371');
  geo = b.build();
  return geo;
}

export class SeaLife {
  constructor(game) {
    this.game = game;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this.pod = [];
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(dolphinGeo(), mat);
      m.visible = false;
      game.scene.add(m);
      this.pod.push({ mesh: m, t: -1 });
    }
    this.next = 6;
  }

  update(dt, weather) {
    const g = this.game;
    const f = g.focus;
    const day = g.env.night < 0.5;
    this.next -= dt;
    if (this.next <= 0) {
      this.next = 7 + Math.random() * 10;
      if (day && weather.rain < 0.6) {
        // pick deep water 50 to 220 m away
        for (let tries = 0; tries < 12; tries++) {
          const a = Math.random() * Math.PI * 2, d = 50 + Math.random() * 170;
          const x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d;
          if (terrainHeight(x, z) > -3) continue;
          const yaw = Math.random() * Math.PI * 2;
          const n = 1 + Math.floor(Math.random() * 3);
          for (let i = 0; i < n; i++) {
            const p = this.pod[i];
            p.x = x + Math.cos(yaw) * i * 2.2 + Math.sin(yaw) * i * 1.5;
            p.z = z - Math.sin(yaw) * i * 2.2 + Math.cos(yaw) * i * 1.5;
            p.yaw = yaw;
            p.t = -i * 0.35;
            p.jumps = 2 + Math.floor(Math.random() * 2);
          }
          break;
        }
      }
    }
    const water = g.env.state.water;
    for (const p of this.pod) {
      if (p.jumps === undefined || p.jumps <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.t += dt;
      if (p.t < 0) continue;
      const D = 1.3; // one leap
      const k = p.t / D;
      if (k >= 1) {
        p.x += Math.sin(p.yaw) * 6;
        p.z += Math.cos(p.yaw) * 6;
        p.jumps--;
        p.t = -0.6 - Math.random() * 0.4;
        p.mesh.visible = false;
        continue;
      }
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      const s = (k - 0.5) * 6;
      const x = p.x + fx * s, z = p.z + fz * s;
      const y = water + Math.sin(k * Math.PI) * 2.2 - 0.6;
      p.mesh.visible = true;
      p.mesh.position.set(x, y, z);
      p.mesh.rotation.set(-Math.cos(k * Math.PI) * 0.9, p.yaw, 0);
      if ((k < 0.08 || (k > 0.9 && k < 0.97)) && g.effects && Math.random() < 0.5) g.effects.splash(x, water + 0.1, z, 3);
    }
  }
}
