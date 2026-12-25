// Life in the sky: kites flown from rooftops on dry days, and crows wheeling
// over the town. Two instanced meshes and one line set, so three draw calls.
import * as THREE from 'three';
import { CHUNK, NCH, chunkOf, chunkInfo, genChunk, hash01 } from '../../shared/world.js';

const MAXK = 24;
const MAXB = 30;
const KITE_COLORS = ['#e63946', '#ffb703', '#2a9d8f', '#8338ec', '#fb5607', '#3a86ff', '#ff006e', '#06d6a0'];

export class SkyLife {
  constructor(game) {
    this.game = game;
    // a kite: a diamond with a short tail
    const kg = new THREE.BufferGeometry();
    const v = [0, 0.9, 0, -0.65, 0, 0, 0, -0.9, 0, 0, 0.9, 0, 0, -0.9, 0, 0.65, 0, 0, 0, -0.9, 0, -0.18, -1.5, 0, 0.18, -1.5, 0];
    kg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    kg.computeVertexNormals();
    this.kites = new THREE.InstancedMesh(kg, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), MAXK);
    this.kites.frustumCulled = false;
    this.kites.count = 0;
    const c = new THREE.Color();
    for (let i = 0; i < MAXK; i++) this.kites.setColorAt(i, c.set(KITE_COLORS[i % KITE_COLORS.length]));
    game.scene.add(this.kites);
    this.strings = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#d8d2c4', transparent: true, opacity: 0.5 }));
    this.strPos = new Float32Array(MAXK * 6);
    this.strings.geometry.setAttribute('position', new THREE.BufferAttribute(this.strPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.strings.frustumCulled = false;
    game.scene.add(this.strings);
    // a crow: two flat wings in a shallow V
    const bg = new THREE.BufferGeometry();
    const bv = [0, 0, 0.25, -0.7, 0.18, -0.05, 0, 0, -0.2, 0, 0, 0.25, 0, 0, -0.2, 0.7, 0.18, -0.05];
    bg.setAttribute('position', new THREE.Float32BufferAttribute(bv, 3));
    this.birds = new THREE.InstancedMesh(bg, new THREE.MeshBasicMaterial({ color: '#15161b', side: THREE.DoubleSide }), MAXB);
    this.birds.frustumCulled = false;
    this.birds.count = 0;
    game.scene.add(this.birds);
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.s = new THREE.Vector3(1, 1, 1);
    this.p = new THREE.Vector3();
    this.listT = 0;
    this.spots = [];
  }

  // someone cut this one: it's gone for a while
  cut(spot) {
    this.cutUntil.set(spot.seed, performance.now() + 120000);
  }

  // rooftops with a kite flyer, from the chunks around the player
  findSpots(f) {
    const out = [];
    const cx = chunkOf(f.x), cz = chunkOf(f.z);
    for (let i = -3; i <= 3; i++)
      for (let j = -3; j <= 3; j++) {
        const a = cx + i, b = cz + j;
        if (a < 0 || b < 0 || a >= NCH || b >= NCH) continue;
        const type = chunkInfo(a, b).type;
        if (type !== 'res' && type !== 'old' && type !== 'village' && type !== 'market') continue;
        if (hash01(a, b, 515) > 0.45) continue;
        const bl = genChunk(a, b).buildings.filter((q) => q.top - q.ground < 20 && q.w > 6);
        if (!bl.length) continue;
        const q = bl[Math.floor(hash01(a, b, 516) * bl.length)];
        out.push({ x: q.x, y: q.top, z: q.z, seed: a * 64 + b, h: 16 + hash01(a, b, 517) * 16 });
      }
    out.sort((p1, p2) => Math.hypot(p1.x - f.x, p1.z - f.z) - Math.hypot(p2.x - f.x, p2.z - f.z));
    return out.slice(0, MAXK);
  }

  update(dt, weather) {
    const g = this.game;
    const f = g.focus;
    const t = performance.now() / 1000;
    const day = g.env.night < 0.35;
    // kites: dry days only
    this.listT -= dt;
    if (this.listT <= 0) {
      this.listT = 2;
      this.spots = this.findSpots(f);
    }
    const flying = day && weather.rain < 0.15;
    let n = 0;
    this.kitePos = this.kitePos || [];
    this.kitePos.length = 0;
    this.cutUntil = this.cutUntil || new Map();
    const nowT = performance.now();
    if (flying) {
      // wind from the sea, with gusts
      const wx = 1, wz = 0.25;
      for (const s of this.spots) {
        if ((this.cutUntil.get(s.seed) || 0) > nowT) continue;
        const ph = s.seed * 1.7;
        const sway = Math.sin(t * 0.7 + ph) * 4 + Math.sin(t * 1.9 + ph * 2) * 1.5;
        const kx = s.x + wx * (14 + Math.sin(t * 0.3 + ph) * 3) - wz * sway;
        const kz = s.z + wz * 14 + wx * sway;
        const ky = s.y + s.h + Math.sin(t * 1.1 + ph) * 2.5;
        this.p.set(kx, ky, kz);
        this.e.set(Math.sin(t * 2.3 + ph) * 0.25, Math.atan2(wx, wz), Math.sin(t * 1.7 + ph) * 0.5);
        this.q.setFromEuler(this.e);
        this.s.setScalar(2.6);
        this.m.compose(this.p, this.q, this.s);
        this.kites.setMatrixAt(n, this.m);
        this.kitePos.push({ x: kx, y: ky, z: kz, spot: s });
        const o = n * 6;
        this.strPos[o] = s.x;
        this.strPos[o + 1] = s.y + 1.2;
        this.strPos[o + 2] = s.z;
        this.strPos[o + 3] = kx;
        this.strPos[o + 4] = ky - 0.8;
        this.strPos[o + 5] = kz;
        n++;
      }
    }
    this.kites.count = n;
    this.kites.instanceMatrix.needsUpdate = true;
    this.strings.geometry.setDrawRange(0, n * 2);
    this.strings.geometry.attributes.position.needsUpdate = true;
    this.strings.visible = n > 0;
    // crows: three flocks circling above the town by day
    let b = 0;
    if (day && weather.rain < 0.5) {
      for (let k = 0; k < 3; k++) {
        const cxw = Math.floor(f.x / 300) * 300 + 150 + (k - 1) * 260;
        const czw = Math.floor(f.z / 300) * 300 + 150 + ((k * 7) % 3 - 1) * 200;
        for (let i = 0; i < 10; i++) {
          const a = t * (0.18 + (i % 3) * 0.03) * (k % 2 ? 1 : -1) + i * 0.63 + k;
          const r = 30 + (i % 4) * 9;
          const x = cxw + Math.cos(a) * r, z = czw + Math.sin(a) * r;
          const y = 45 + k * 12 + Math.sin(t * 0.8 + i) * 4;
          this.p.set(x, y, z);
          const flap = Math.sin(t * 9 + i * 1.3) * 0.5;
          this.e.set(0, -a + (k % 2 ? 0 : Math.PI), flap * 0.2);
          this.q.setFromEuler(this.e);
          this.s.set(1.8, 1.8 * (1 + flap), 1.8);
          this.m.compose(this.p, this.q, this.s);
          this.birds.setMatrixAt(b++, this.m);
        }
      }
    }
    this.birds.count = b;
    this.birds.instanceMatrix.needsUpdate = true;
  }
}
