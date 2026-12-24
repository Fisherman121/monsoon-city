// Dhundh Falls: a monsoon cascade down the steepest slope in the hills,
// with a pool, drifting spray and the roar of water when you get close.
import * as THREE from 'three';
import { terrainHeight, chunkInfo, chunkOf } from '../../shared/world.js';

// the steepest drop in the hills, found once
export const FALLS = (() => {
  let best = null;
  for (let x = 1800; x < 3000; x += 10)
    for (let z = -2800; z < 2800; z += 10) {
      if (chunkInfo(chunkOf(x), chunkOf(z)).type !== 'hills') continue;
      const h = terrainHeight(x, z);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const drop = h - terrainHeight(x + dx * 25, z + dz * 25);
        if (!best || drop > best.drop) best = { x, z, dx, dz, drop };
      }
    }
  return { ...best, name: 'Dhundh Falls' };
})();

function waterTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#9fd3e6';
  g.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = Math.random() < 0.6 ? 'rgba(255,255,255,0.75)' : 'rgba(60,140,180,0.5)';
    g.fillRect(Math.random() * 64, Math.random() * 256, 1 + Math.random() * 3, 10 + Math.random() * 40);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Waterfall {
  constructor(game) {
    this.game = game;
    const F = FALLS;
    this.group = new THREE.Group();
    this.group.visible = false;
    game.scene.add(this.group);
    // a ribbon of water following the ground from the lip to the bottom
    const N = 18, W = 6.5;
    const pos = [], uv = [], idx = [];
    const sx = -F.dz, sz = F.dx; // across the flow
    let len = 0, prev = null;
    this.bottom = null;
    for (let i = 0; i < N; i++) {
      const s = -6 + i * 3;
      const x = F.x + F.dx * s, z = F.z + F.dz * s;
      const th = terrainHeight(x, z);
      // stop where the water reaches the sand
      if (i > 3 && th < 1.6) break;
      const y = th + 0.3;
      if (prev) len += Math.hypot(s - prev.s, y - prev.y);
      prev = { s, y };
      for (const side of [-1, 1]) {
        pos.push(x + sx * side * W / 2, y, z + sz * side * W / 2);
        uv.push(side < 0 ? 0 : 1, len / 12);
      }
      if (i > 0) {
        const a = (i - 1) * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
      this.bottom = { x, y, z };
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    this.tex = waterTexture();
    const water = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false }));
    water.renderOrder = 1;
    this.group.add(water);
    // pool at the foot
    const pool = new THREE.Mesh(new THREE.CircleGeometry(7, 20), new THREE.MeshBasicMaterial({ color: '#5aa7c4', transparent: true, opacity: 0.85 }));
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(this.bottom.x + F.dx * 4, Math.max(this.bottom.y - 0.2, terrainHeight(this.bottom.x + F.dx * 4, this.bottom.z + F.dz * 4) + 0.12), this.bottom.z + F.dz * 4);
    this.group.add(pool);
    // rocks at the lip and the pool's edge
    const rockMat = new THREE.MeshLambertMaterial({ color: '#6f6a62', flatShading: true });
    for (let i = 0; i < 9; i++) {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.8 + Math.random() * 1.2, 0), rockMat);
      const a = (i / 9) * Math.PI * 2;
      const px = pool.position.x + Math.cos(a) * 7.5, pz = pool.position.z + Math.sin(a) * 7.5;
      r.position.set(px, terrainHeight(px, pz) + 0.2, pz);
      r.rotation.set(Math.random() * 3, Math.random() * 3, 0);
      this.group.add(r);
    }
    // spray
    const sc = document.createElement('canvas');
    sc.width = sc.height = 32;
    const sg = sc.getContext('2d');
    const grd = sg.createRadialGradient(16, 16, 0, 16, 16, 16);
    grd.addColorStop(0, 'rgba(255,255,255,0.7)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    sg.fillStyle = grd;
    sg.fillRect(0, 0, 32, 32);
    const smat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(sc), depthWrite: false, transparent: true });
    this.mist = [];
    for (let i = 0; i < 10; i++) {
      const sp = new THREE.Sprite(smat);
      sp.userData.ph = Math.random() * 6;
      this.group.add(sp);
      this.mist.push(sp);
    }
    this.pool = pool.position.clone();
    game.ui.markers.push({ x: FALLS.x, z: FALLS.z, color: '#4cc9f0', kind: 'falls', label: 'Dhundh Falls' });
  }

  update(dt) {
    const g = this.game;
    const f = g.focus;
    const d = Math.hypot(FALLS.x - f.x, FALLS.z - f.z);
    this.group.visible = d < 700;
    // roar
    if (g.sound.ok) {
      if (!this.roar && d < 200) this.roar = g.sound.loopNoise(900, 0, 'bandpass');
      if (this.roar) this.roar.g.gain.setTargetAtTime(Math.max(0, 1 - d / 160) * 0.12, g.sound.ctx.currentTime, 0.3);
    }
    if (!this.group.visible) return;
    this.tex.offset.y += dt * 2.4;
    const t = performance.now() / 1000;
    for (const sp of this.mist) {
      const k = (t * 0.35 + sp.userData.ph) % 1;
      sp.position.set(this.pool.x + Math.sin(sp.userData.ph * 3) * 4 * k, this.pool.y + 0.5 + k * 4, this.pool.z + Math.cos(sp.userData.ph * 5) * 4 * k);
      const s = 2 + k * 5;
      sp.scale.set(s, s, 1);
      sp.material.opacity = 0.6 * (1 - k);
    }
    // first visit
    if (d < 25 && !g.save.fallsSeen) {
      g.save.fallsSeen = true;
      g.ui.toast('You found Dhundh Falls!', 'good', 5000);
      g.activities.xp(150, 'Dhundh Falls');
      g.addMoney(500, 'for finding Dhundh Falls');
    }
  }
}
