// Level crossings where streets cross the railway: boom gates that drop
// with a bell and flashing lights when a train comes, and traffic that
// waits for them. Gates are built only near the player.
import * as THREE from 'three';
import { RAIL, lineCoord, roadPos, lineHasRoad, lineWidth, groundHeight, NCH } from '../../shared/world.js';

// every street that crosses the four straight runs of the loop
export const CROSSINGS = (() => {
  const out = [];
  const X1 = lineCoord(RAIL.kx1), X2 = lineCoord(RAIL.kx2), Z1 = lineCoord(RAIL.kz1), Z2 = lineCoord(RAIL.kz2);
  const m = RAIL.r + 20;
  for (let k = 1; k < NCH; k++) {
    const c = lineCoord(k);
    // west and east runs (x fixed): streets along x (axis 'h', z = c)
    if (c > Z1 + m && c < Z2 - m) {
      for (const [kx, X] of [[RAIL.kx1, X1], [RAIL.kx2, X2]]) {
        if (lineHasRoad('h', k, kx - 1) || lineHasRoad('h', k, kx)) out.push({ x: X, z: roadPos('h', k, X), road: 'h', w: Math.max(lineWidth('h', k, kx - 1), lineWidth('h', k, kx)) });
      }
    }
    // north and south runs (z fixed): streets along z (axis 'v', x = c)
    if (c > X1 + m && c < X2 - m) {
      for (const [kz, Z] of [[RAIL.kz1, Z1], [RAIL.kz2, Z2]]) {
        if (lineHasRoad('v', k, kz - 1) || lineHasRoad('v', k, kz)) out.push({ x: roadPos('v', k, Z), z: Z, road: 'v', w: Math.max(lineWidth('v', k, kz - 1), lineWidth('v', k, kz)) });
      }
    }
  }
  return out;
})();

const stripe = (() => {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 4;
  const g = c.getContext('2d');
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? '#f6efe1' : '#d62828';
    g.fillRect(i * 8, 0, 8, 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
const armMat = new THREE.MeshLambertMaterial({ map: stripe });
const postMat = new THREE.MeshLambertMaterial({ color: '#2b2f38' });
const lampOn = new THREE.MeshBasicMaterial({ color: '#ff2a2a' });
const lampOff = new THREE.MeshLambertMaterial({ color: '#4a1010' });

function buildGate(cr) {
  const g = new THREE.Group();
  const y = groundHeight(cr.x, cr.z);
  g.position.set(cr.x, y, cr.z);
  // along the road: +a; across the road: +b
  const along = cr.road === 'h' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
  const across = cr.road === 'h' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  const half = cr.w / 2;
  const arms = [];
  const lamps = [];
  // one gate each side of the tracks, each covering its side's lanes
  for (const side of [-1, 1]) {
    const base = along.clone().multiplyScalar(side * 17).add(across.clone().multiplyScalar(side * (half + 0.8)));
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.3, 0.35), postMat);
    post.position.set(base.x, 0.65, base.z);
    g.add(post);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), lampOff);
    lamp.position.set(base.x, 1.55, base.z);
    g.add(lamp);
    lamps.push(lamp);
    // the arm pivots at the post and reaches across to the middle of the road
    const pivot = new THREE.Group();
    pivot.position.set(base.x, 1.15, base.z);
    const len = half + 0.6;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, len), armMat);
    arm.position.z = len / 2;
    pivot.add(arm);
    // point the arm across the road, towards the centre line
    pivot.rotation.y = Math.atan2(-across.x * side, -across.z * side);
    g.add(pivot);
    arms.push(pivot);
  }
  return { group: g, arms, lamps, k: 0 };
}

export class Crossings {
  constructor(game) {
    this.game = game;
    this.gates = new Map();
    this.closed = new Set();
    this.bellT = 0;
  }

  // is a train near this crossing?
  trainNear(cr) {
    for (const tr of this.game.trains.trains) {
      const cars = tr.cars;
      for (const car of [cars[0], cars[cars.length - 1]]) if (Math.hypot(car.x - cr.x, car.z - cr.z) < 150) return true;
    }
    return false;
  }

  update(dt) {
    const g = this.game;
    const f = g.focus;
    const blink = Math.floor(performance.now() / 450) % 2;
    let bell = false;
    let built = 0;
    for (let i = 0; i < CROSSINGS.length; i++) {
      const cr = CROSSINGS[i];
      const d = Math.hypot(cr.x - f.x, cr.z - f.z);
      const closed = this.trainNear(cr);
      if (closed) this.closed.add(i);
      else this.closed.delete(i);
      let gate = this.gates.get(i);
      if (d < 420 && !gate && built < 1) {
        built++;
        gate = buildGate(cr);
        g.scene.add(gate.group);
        this.gates.set(i, gate);
      } else if (d > 500 && gate) {
        g.scene.remove(gate.group);
        gate.group.traverse((o) => o.geometry && o.geometry.dispose());
        this.gates.delete(i);
        gate = null;
      }
      if (!gate) continue;
      // arms swing down when closed, up when open
      const want = closed ? 1 : 0;
      gate.k += Math.sign(want - gate.k) * Math.min(Math.abs(want - gate.k), dt * 0.8);
      for (const a of gate.arms) a.rotation.x = -(1 - gate.k) * 1.45;
      for (const l of gate.lamps) l.material = closed && blink ? lampOn : lampOff;
      if (closed && d < 90) bell = true;
    }
    this.bellT -= dt;
    if (bell && this.bellT <= 0 && g.sound.ok) {
      this.bellT = 0.55;
      g.sound.tone(1180, 0.25, 'triangle', 0.05);
      g.sound.tone(1770, 0.2, 'sine', 0.02);
    }
  }

  // closed crossings, for traffic to wait at
  blockers() {
    const out = [];
    for (const i of this.closed) out.push(CROSSINGS[i]);
    return out;
  }
}
