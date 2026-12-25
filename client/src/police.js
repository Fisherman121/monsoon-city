// Traffic police on painted podiums at the big junctions of the busy parts
// of town, waving the traffic through and blowing the whistle.
import * as THREE from 'three';
import { NCH, chunkOf, chunkInfo, lineCoord, lineHasRoad, groundHeight, hash01 } from '../../shared/world.js';
import { makePerson } from './models.js';

const BUSY = { cbd: 1, market: 1, old: 1 };

// shared by every podium, so posts coming and going leave nothing behind
let PARTS = null;
function parts() {
  if (PARTS) return PARTS;
  const sh = (geo) => ((geo.userData.shared = true), geo);
  PARTS = {
    drum: [sh(new THREE.CylinderGeometry(0.85, 0.95, 0.5, 12)), new THREE.MeshLambertMaterial({ color: '#f6efe1' })],
    band: [sh(new THREE.CylinderGeometry(0.97, 0.97, 0.14, 12)), new THREE.MeshLambertMaterial({ color: '#d62828' })],
    pole: [sh(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 5)), new THREE.MeshLambertMaterial({ color: '#2b2f38' })],
    brolly: [sh(new THREE.ConeGeometry(1.5, 0.6, 8)), new THREE.MeshLambertMaterial({ color: '#f4f1e8', flatShading: true })],
  };
  return PARTS;
}

function podium() {
  const g = new THREE.Group();
  const P = parts();
  const drum = new THREE.Mesh(...P.drum);
  drum.position.y = 0.25;
  const band = new THREE.Mesh(...P.band);
  band.position.y = 0.3;
  // a striped umbrella over the post
  const pole = new THREE.Mesh(...P.pole);
  pole.position.set(0.55, 1.6, 0);
  const brolly = new THREE.Mesh(...P.brolly);
  brolly.position.set(0.55, 3.0, 0);
  g.add(drum, band, pole, brolly);
  return g;
}

export class Police {
  constructor(game) {
    this.game = game;
    this.posts = new Map(); // key -> {group, cop, x, z}
    this.t = 0;
    this.whistleT = 3;
  }

  // major junctions near the player in the busy districts
  find(f) {
    const out = [];
    const cx = chunkOf(f.x), cz = chunkOf(f.z);
    for (let i = -2; i <= 3; i++)
      for (let j = -2; j <= 3; j++) {
        const kx = cx + i, kz = cz + j;
        if (kx % 3 || kz % 3 || kx <= 0 || kz <= 0 || kx >= NCH || kz >= NCH) continue;
        if (!BUSY[chunkInfo(kx, kz).type] && !BUSY[chunkInfo(kx - 1, kz - 1).type]) continue;
        if (!lineHasRoad('v', kx, kz) || !lineHasRoad('h', kz, kx)) continue;
        if (hash01(kx, kz, 808) > 0.7) continue;
        out.push({ key: kx * 64 + kz, x: lineCoord(kx), z: lineCoord(kz) });
      }
    return out;
  }

  update(dt) {
    const g = this.game;
    const f = g.focus;
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 1.5;
      const want = this.find(f).filter((p) => Math.hypot(p.x - f.x, p.z - f.z) < 330);
      const keys = new Set(want.map((p) => p.key));
      for (const [k, p] of this.posts) if (!keys.has(k)) {
        g.scene.remove(p.group);
        this.posts.delete(k);
      }
      for (const p of want) {
        if (this.posts.has(p.key)) continue;
        const group = new THREE.Group();
        group.position.set(p.x, groundHeight(p.x, p.z), p.z);
        group.add(podium());
        const cop = makePerson({ shirt: '#c8b27a', pants: '#c8b27a', hair: '#f4f1e8', skin: '#8d5a3b' });
        cop.position.y = 0.5;
        group.add(cop);
        g.scene.add(group);
        this.posts.set(p.key, { group, cop, x: p.x, z: p.z, ph: Math.random() * 6 });
      }
    }
    const t = performance.now() / 1000;
    let near = Infinity;
    for (const p of this.posts.values()) {
      const d = Math.hypot(p.x - f.x, p.z - f.z);
      near = Math.min(near, d);
      if (d > 140) continue;
      // turn to face one road, then the other, waving the traffic on
      const u = p.cop.userData;
      const phase = Math.floor((t + p.ph) / 6) % 4;
      const want = (phase * Math.PI) / 2;
      p.cop.rotation.y += (want - p.cop.rotation.y + (phase === 0 && p.cop.rotation.y > 3 ? Math.PI * 2 : 0)) * Math.min(1, dt * 3);
      if (p.cop.rotation.y > Math.PI * 2) p.cop.rotation.y -= Math.PI * 2;
      const wave = Math.sin((t + p.ph) * 5);
      u.armR.rotation.z = 1.5 + wave * 0.45;
      u.armR.rotation.x = 0;
      u.armL.rotation.x = -1.5;
      u.armL.rotation.z = 0;
    }
    // the whistle when you're close
    this.whistleT -= dt;
    if (near < 45 && this.whistleT <= 0 && g.sound.ok) {
      this.whistleT = 2.5 + Math.random() * 4;
      const s = g.sound;
      const v = 0.05 * (1 - near / 45);
      s.tone(2900, 0.18, 'square', v * 0.5, 120);
      s.tone(2800, 0.35, 'sine', v, 200, 0.22);
    }
  }

  obstacles(list) {
    for (const p of this.posts.values()) list.push({ x: p.x, z: p.z, y: p.group.position.y, r: 1.0, solid: true });
  }
}
