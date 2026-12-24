// Pools of warm light under the street lamps after dark, brighter on a wet
// road. One instanced mesh of soft discs around wherever you are.
import * as THREE from 'three';
import { genChunk, chunkOf, groundHeight, NCH } from '../../shared/world.js';
import { support } from './physics.js';

const MAX = 240;
const RANGE = 2; // chunks each way

function poolTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,214,150,1)');
  gr.addColorStop(0.45, 'rgba(255,190,110,0.45)');
  gr.addColorStop(1, 'rgba(255,170,90,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class LampLight {
  constructor(game) {
    this.game = game;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    this.mat = new THREE.MeshBasicMaterial({ map: poolTexture(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, MAX);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
    game.scene.add(this.mesh);
    this.key = '';
  }

  rebuild(f) {
    const cx = chunkOf(f.x), cz = chunkOf(f.z);
    const key = cx + ',' + cz;
    if (key === this.key) return;
    this.key = key;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3(14, 1, 14);
    const p = new THREE.Vector3();
    let n = 0;
    for (let i = cx - RANGE; i <= cx + RANGE; i++)
      for (let j = cz - RANGE; j <= cz + RANGE; j++) {
        if (i < 0 || j < 0 || i >= NCH || j >= NCH) continue;
        for (const pr of genChunk(i, j).props) {
          if (pr.t !== 'lamp' || n >= MAX) continue;
          // the lamp head hangs 1.2 m out over the road
          const ax = pr.x - Math.cos(pr.rot) * 1.2, az = pr.z + Math.sin(pr.rot) * 1.2;
          const gy = groundHeight(ax, az);
          p.set(ax, Math.max(gy, support(ax, az, gy + 1.5)) + 0.18, az);
          m.compose(p, q, sc);
          this.mesh.setMatrixAt(n++, m);
        }
      }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  update(dt, weather) {
    const g = this.game;
    const night = g.env.night || 0;
    const on = night > 0.25;
    this.mesh.visible = on;
    if (!on) return;
    this.rebuild(g.focus);
    const wet = Math.max(weather.rain, g.puddles ? g.puddles.level * 0.6 : 0);
    this.mat.opacity = Math.min(1, (night - 0.25) * 2) * (0.75 + 0.25 * wet);
  }
}
