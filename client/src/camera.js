// Third-person camera: orbit with mouse/swipe, auto-follow behind vehicles,
// pulls in when a wall gets between it and the player.
import * as THREE from 'three';
import { buildingsNear, groundHeight, genChunk, chunkOf, NCH } from '../../shared/world.js';
import { wrapAngle } from './physics.js';

const list = [];

function segmentHitsBox(ax, ay, az, bx, by, bz, b) {
  // slab test of segment A->B against building AABB, returns t in [0,1] or 2
  const min = [b.x - b.w / 2, b.base, b.z - b.d / 2];
  const max = [b.x + b.w / 2, b.top, b.z + b.d / 2];
  const o = [ax, ay, az];
  const d = [bx - ax, by - ay, bz - az];
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-8) {
      if (o[i] < min[i] || o[i] > max[i]) return 2;
    } else {
      let ta = (min[i] - o[i]) / d[i];
      let tb = (max[i] - o[i]) / d[i];
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta);
      t1 = Math.min(t1, tb);
      if (t0 > t1) return 2;
    }
  }
  return t0;
}

export class FollowCam {
  constructor(camera) {
    this.camera = camera;
    this.yaw = 0;
    this.pitch = 0.32;
    this.dist = 6;
    this.zoomMul = 1;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.shake = 0;
    this.baseFov = camera.fov;
    this.first = true;
    this.sens = 0.0032;
    this.far = 0; // 0: normal, 1: far
  }

  update(dt, target, look, opts) {
    const now = performance.now();
    this.yaw -= look.dx * this.sens;
    this.pitch += look.dy * this.sens;
    this.pitch = Math.max(-0.4, Math.min(1.25, this.pitch));
    if (opts.zoom) this.zoomMul = Math.max(0.6, Math.min(2.2, this.zoomMul + opts.zoom * 0.1));

    // swing behind the vehicle when the player isn't steering the camera
    if (opts.vehicle && now - opts.lastLook > 1400 && Math.abs(opts.speed) > 2.5) {
      const behind = opts.speed < -1 ? opts.vehYaw + Math.PI : opts.vehYaw;
      this.yaw += wrapAngle(behind - this.yaw) * Math.min(1, 2.2 * dt);
      this.pitch += (0.22 - this.pitch) * Math.min(1, 1.5 * dt);
    }

    const speedZoom = opts.vehicle ? Math.min(3, Math.abs(opts.speed) * 0.06) : 0;
    const want = (opts.baseDist + speedZoom) * this.zoomMul * (this.far ? 1.6 : 1);
    this.dist += (want - this.dist) * Math.min(1, 3 * dt);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const fx = Math.sin(this.yaw) * cp, fy = -sp, fz = Math.cos(this.yaw) * cp;
    const tx = target.x, ty = target.y + opts.height, tz = target.z;
    let d = this.dist;
    let cx = tx - fx * d, cy = ty - fy * d + 0.4, cz = tz - fz * d;

    // pull in if a building is in the way
    buildingsNear(tx, tz, list);
    let tmin = 1;
    for (const b of list) {
      const t = segmentHitsBox(tx, ty, tz, cx, cy, cz, b);
      if (t < tmin) tmin = t;
    }
    // stall canopies and bus shelter roofs too
    const ccx = chunkOf(tx), ccz = chunkOf(tz);
    if (ccx >= 0 && ccz >= 0 && ccx < NCH && ccz < NCH) {
      for (const pr of genChunk(ccx, ccz).props) {
        if ((pr.t !== 'stall' && pr.t !== 'busstop') || Math.abs(pr.x - tx) > 14 || Math.abs(pr.z - tz) > 14) continue;
        const along = Math.abs(Math.sin(pr.rot || 0)) > 0.5;
        const w = pr.t === 'stall' ? 3.4 : 5.4, dd = pr.t === 'stall' ? 2.2 : 2.2;
        const gy = groundHeight(pr.x, pr.z);
        const top = gy + (pr.t === 'stall' ? 2.6 : 2.8);
        const box = { x: pr.x, z: pr.z, w: along ? dd : w, d: along ? w : dd, base: top - 0.35, top };
        const t = segmentHitsBox(tx, ty, tz, cx, cy, cz, box);
        if (t < tmin) tmin = t;
      }
    }
    if (tmin < 1) {
      d = Math.max(1.2, d * tmin - 0.4);
      cx = tx - fx * d;
      cy = ty - fy * d + 0.4;
      cz = tz - fz * d;
    }
    const g = groundHeight(cx, cz) + 0.4;
    if (cy < g) cy = g;
    if (opts.water !== undefined && cy < opts.water + 0.3 && !opts.underwaterOk) cy = Math.max(cy, opts.water + 0.3);

    if (this.first) {
      this.pos.set(cx, cy, cz);
      this.first = false;
    } else {
      const k = Math.min(1, (tmin < 1 ? 25 : 14) * dt);
      this.pos.x += (cx - this.pos.x) * k;
      this.pos.y += (cy - this.pos.y) * k;
      this.pos.z += (cz - this.pos.z) * k;
    }
    this.look.set(tx, ty, tz);
    this.camera.position.copy(this.pos);
    if (this.shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake;
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    this.camera.lookAt(this.look);
    const fov = this.baseFov + (opts.vehicle ? Math.min(14, Math.abs(opts.speed) * 0.22) : 0) + (opts.boost ? 6 : 0);
    this.camera.fov += (fov - this.camera.fov) * Math.min(1, 4 * dt);
    this.camera.updateProjectionMatrix();
  }

  // direction the camera faces on the ground plane
  get groundYaw() {
    return this.yaw;
  }
}
