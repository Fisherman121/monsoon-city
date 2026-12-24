// Movement for the player on foot and for every drivable vehicle.
// Arcade rules: snappy, forgiving, with drifts, jumps and splashes.

import { rampAt } from '../../shared/places.js';
import {
  buildingsNear, roofFeatures, groundHeight, terrainHeight, genChunk, chunkOf, NCH, HALF, roadAt,
} from '../../shared/world.js';
import { VEHICLES } from './models.js';

const GRAV = 24;
const nearList = [];

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// trees and props you can bump into
function obstaclesNear(x, z) {
  const out = [];
  const cx = chunkOf(x), cz = chunkOf(z);
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const a = cx + i, b = cz + j;
      if (a < 0 || b < 0 || a >= NCH || b >= NCH) continue;
      const c = genChunk(a, b);
      if (!c.obs) {
        c.obs = [];
        for (const t of c.trees) c.obs.push({ x: t.x, z: t.z, r: t.type === 'banyan' ? 1.0 * t.s : 0.35 * t.s });
        for (const p of c.props) {
          const r = p.t === 'lamp' ? 0.2 : p.t === 'stall' ? 1.4 : p.t === 'tank' ? 7.2 : p.t === 'bandstand' ? 6.2 : p.t === 'busstop' ? 1.2 : p.t === 'radio' ? 4 : p.t === 'atm' ? 0.8 : p.t === 'shrine' ? 1.3 : 0;
          if (r) c.obs.push({ x: p.x, z: p.z, r, kind: p.t });
          if (p.t === 'goal') for (const s of [-1, 1]) c.obs.push({ x: p.x, z: p.z + s * 3.5, r: 0.15, kind: 'post' });
        }
      }
      for (const o of c.obs) if (Math.abs(o.x - x) < 12 && Math.abs(o.z - z) < 12) out.push(o);
    }
  return out;
}

// Push a circle at height range [y, y+h] out of buildings and obstacles.
// Returns the last contact normal (or null).
export function collide(pos, radius, h, step, extra) {
  let hit = null;
  const list = buildingsNear(pos.x, pos.z, nearList);
  for (const b of list) {
    if (pos.y >= b.top - step) continue; // standing above it
    if (pos.y + h < b.base) continue;
    const hw = b.w / 2, hd = b.d / 2;
    const cx = Math.max(b.x - hw, Math.min(pos.x, b.x + hw));
    const cz = Math.max(b.z - hd, Math.min(pos.z, b.z + hd));
    let dx = pos.x - cx, dz = pos.z - cz;
    let d2 = dx * dx + dz * dz;
    if (d2 >= radius * radius) continue;
    if (d2 < 1e-6) {
      // centre is inside: push out along the shortest axis
      const px = hw - Math.abs(pos.x - b.x), pz = hd - Math.abs(pos.z - b.z);
      if (px < pz) {
        dx = Math.sign(pos.x - b.x) || 1;
        dz = 0;
        pos.x = b.x + dx * (hw + radius);
      } else {
        dx = 0;
        dz = Math.sign(pos.z - b.z) || 1;
        pos.z = b.z + dz * (hd + radius);
      }
      hit = { nx: dx, nz: dz, b };
      continue;
    }
    const d = Math.sqrt(d2);
    const nx = dx / d, nz = dz / d;
    pos.x = cx + nx * radius;
    pos.z = cz + nz * radius;
    hit = { nx, nz, b };
  }
  // stair rooms and tanks on rooftops
  for (const b of list) {
    if (pos.y < b.top - 1 || pos.y > b.top + 3) continue;
    for (const f of roofFeatures(b)) {
      if (pos.y >= f.top - step || pos.y + h < f.base) continue;
      const hw = f.w / 2, hd = f.d / 2;
      const cx = Math.max(f.x - hw, Math.min(pos.x, f.x + hw));
      const cz = Math.max(f.z - hd, Math.min(pos.z, f.z + hd));
      const dx = pos.x - cx, dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= radius * radius || d2 < 1e-6) continue;
      const d = Math.sqrt(d2);
      pos.x = cx + (dx / d) * radius;
      pos.z = cz + (dz / d) * radius;
      hit = { nx: dx / d, nz: dz / d, b };
    }
  }
  for (const o of obstaclesNear(pos.x, pos.z)) {
    const dx = pos.x - o.x, dz = pos.z - o.z;
    const rr = radius + o.r;
    const d2 = dx * dx + dz * dz;
    if (d2 < rr * rr && d2 > 1e-6) {
      const d = Math.sqrt(d2);
      pos.x = o.x + (dx / d) * rr;
      pos.z = o.z + (dz / d) * rr;
      hit = { nx: dx / d, nz: dz / d, obstacle: o };
    }
  }
  if (extra) {
    for (const o of extra) {
      const dx = pos.x - o.x, dz = pos.z - o.z;
      const rr = radius + o.r;
      const d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && d2 > 1e-6 && Math.abs(pos.y - o.y) < 2.5) {
        const d = Math.sqrt(d2);
        pos.x = o.x + (dx / d) * rr;
        pos.z = o.z + (dz / d) * rr;
        hit = { nx: dx / d, nz: dz / d, other: o };
      }
    }
  }
  // island edge
  const lim = HALF - 40;
  if (pos.x < -lim) pos.x = -lim;
  if (pos.x > lim) pos.x = lim;
  if (pos.z < -lim) pos.z = -lim;
  if (pos.z > lim) pos.z = lim;
  return hit;
}

export function support(x, z, y, step = 0.7) {
  let g = groundHeight(x, z);
  const list = buildingsNear(x, z, nearList);
  for (const b of list) {
    if (Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.d / 2 && y >= b.top - step && b.top > g) g = b.top;
    if (y > b.top - 1 && y < b.top + 4)
      for (const f of roofFeatures(b)) if (Math.abs(x - f.x) <= f.w / 2 && Math.abs(z - f.z) <= f.d / 2 && y >= f.top - step && f.top > g) g = f.top;
  }
  const ramp = rampAt(x, z);
  if (ramp) {
    const top = ramp.base + ramp.h;
    if (y >= top - step && top > g) g = top;
  }
  return g;
}

// ---------------------------------------------------------------- on foot

export class Walker {
  constructor(x, y, z) {
    this.pos = { x, y, z };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = 0;
    this.onGround = true;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.mode = 'walk';
    this.pose = 'idle';
    this.speed = 0;
    this.fallStart = y;
    this.stumble = 0;
  }

  update(dt, inp, camYaw, water, extra) {
    const p = this.pos;
    const v = this.vel;
    // desired direction from the camera's point of view
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    const rx = -Math.cos(camYaw), rz = Math.sin(camYaw);
    let mx = fx * inp.move.y + rx * inp.move.x;
    let mz = fz * inp.move.y + rz * inp.move.x;
    const ml = Math.hypot(mx, mz);
    // running ignores how far the stick is pushed: any clear push is a full run
    if (ml > 1 || (inp.sprint && ml > 0.2)) {
      mx /= ml;
      mz /= ml;
    }
    const ground = support(p.x, p.z, p.y + 0.01);
    const depth = water - ground;
    const swimming = depth > 1.25 && p.y < water - 0.9;
    this.mode = this.climbing ? 'climb' : swimming ? 'swim' : 'walk';

    if (this.mode === 'climb') {
      const b = this.climbing;
      v.x = v.z = 0;
      v.y = 3.2;
      p.y += v.y * dt;
      this.pose = 'climb';
      if (p.y >= b.top - 0.3 || inp.move.y < -0.3) {
        if (p.y >= b.top - 0.3) {
          p.y = b.top + 0.05;
          // step onto the roof
          p.x += (b.x - p.x) * 0.15;
          p.z += (b.z - p.z) * 0.15;
          const dx = b.x - p.x, dz = b.z - p.z;
          const l = Math.hypot(dx, dz) || 1;
          p.x += (dx / l) * 0.9;
          p.z += (dz / l) * 0.9;
        }
        this.climbing = null;
        v.y = 0;
      }
      return;
    }

    let maxSpeed = swimming ? 2.6 : inp.sprint ? 8.4 : 4.6;
    if (this.buff && !swimming) maxSpeed *= 1.2;
    // umbrella glide: hold jump while falling
    this.gliding = !swimming && !this.onGround && inp.jumpHeld && v.y < -3 && !this.climbing;
    if (this.gliding) maxSpeed = 7.5;
    if (this.stumble > 0) {
      this.stumble -= dt;
      maxSpeed *= 0.2;
    }
    const tx = mx * maxSpeed, tz = mz * maxSpeed;
    const accel = this.onGround || swimming ? 14 : 4;
    v.x += (tx - v.x) * Math.min(1, accel * dt);
    v.z += (tz - v.z) * Math.min(1, accel * dt);
    const hs = Math.hypot(v.x, v.z);
    this.speed = hs;
    if (hs > 0.4) {
      const target = Math.atan2(v.x, v.z);
      this.yaw += wrapAngle(target - this.yaw) * Math.min(1, 12 * dt);
    }

    if (inp.act.jump) this.jumpBuffer = 0.15;
    else this.jumpBuffer -= dt;
    if (this.onGround) this.coyote = 0.12;
    else this.coyote -= dt;

    if (swimming) {
      const targetY = water - 1.05;
      p.y += (targetY - p.y) * Math.min(1, 5 * dt);
      v.y = 0;
      if (this.jumpBuffer > 0 && depth < 2.2) {
        v.y = 6;
        this.jumpBuffer = 0;
      }
    } else {
      if (this.jumpBuffer > 0 && this.coyote > 0) {
        v.y = 7.4;
        this.jumpBuffer = 0;
        this.coyote = 0;
        this.onGround = false;
        this.jumped = true;
      }
      v.y -= GRAV * dt;
      if (this.gliding && v.y < -2.4) v.y = -2.4;
    }
    p.x += v.x * dt;
    p.z += v.z * dt;
    p.y += v.y * dt;

    const hit = collide(p, 0.38, 1.8, 0.7, extra);
    if (hit && hit.b) {
      const b = hit.b;
      // ladders: walk into the ladder side to climb
      if (b.ladder !== undefined) {
        const side = b.ladder;
        const normals = [[0, 1], [1, 0], [0, -1], [-1, 0]];
        const n = normals[side];
        if (Math.abs(hit.nx - n[0]) < 0.3 && Math.abs(hit.nz - n[1]) < 0.3 && ml > 0.3) {
          this.climbing = b;
          this.yaw = Math.atan2(-n[0], -n[1]);
        }
      }
      // mantle onto low ledges (containers, walls, stalls)
      const ledge = b.top - p.y;
      if (!this.climbing && ledge > 0 && ledge < 2.4 && ml > 0.3 && (inp.jumpHeld || !this.onGround)) {
        p.y = b.top + 0.02;
        p.x -= hit.nx * 0.6;
        p.z -= hit.nz * 0.6;
        v.y = 0;
      }
    }
    const g2 = support(p.x, p.z, p.y);
    if (p.y <= g2) {
      if (!this.onGround) {
        const fall = this.fallStart - g2;
        if (fall > 9 && !this.gliding) this.stumble = 0.6;
      }
      p.y = g2;
      v.y = 0;
      this.onGround = true;
      this.fallStart = p.y;
      this.jumped = false;
    } else if (p.y - g2 > 0.25 && !swimming) {
      if (this.onGround) this.fallStart = p.y;
      this.onGround = false;
    } else if (!swimming && v.y <= 0) {
      // stick to gentle slopes and steps down
      p.y = g2;
      this.onGround = true;
    }
    if (swimming) this.onGround = false;
    if (this.gliding) this.fallStart = p.y;
    this.pose = swimming ? 'swim' : !this.onGround ? (this.gliding ? 'glide' : 'jump') : hs > 6 ? 'run' : hs > 0.6 ? 'walk' : 'idle';
  }
}

// ---------------------------------------------------------------- vehicles

export class Vehicle {
  constructor(type, x, z, yaw = 0) {
    this.type = type;
    this.spec = VEHICLES[type];
    this.pos = { x, y: groundHeight(x, z), z };
    this.yaw = yaw;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.speed = 0; // forward speed
    this.pitch = 0;
    this.roll = 0;
    this.lean = 0;
    this.airborne = false;
    this.air = 0;
    this.boost = 1; // turbo meter 0..1
    this.wheelSpin = 0;
    this.steerVis = 0;
    this.impact = 0;
    this.inWater = 0;
    this.drift = 0;
  }

  get radius() {
    return Math.max(this.spec.wid / 2 + 0.15, 0.55);
  }

  update(dt, ctl, water, extra) {
    const s = this.spec;
    const p = this.pos;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    let fwd = this.vx * fx + this.vz * fz;
    let lat = this.vx * fz - this.vz * fx;
    const ground = support(p.x, p.z, p.y + 0.5, 1.2);
    const depth = water - ground;
    this.inWater = depth;
    let maxSpeed = s.max;
    let accel = s.accel;
    let grip = s.grip;
    let throttle = ctl.throttle;
    let floating = false;

    if (s.boat) {
      floating = depth > 0.45;
      if (!floating) {
        maxSpeed = 2;
        accel = 2;
      }
    } else if (depth > 0.2) {
      const wade = s.wade || 0.6;
      const k = Math.min(1, (depth - 0.2) / wade);
      maxSpeed *= 1 - 0.75 * k;
      accel *= 1 - 0.6 * k;
      if (depth > wade + 0.6) {
        maxSpeed = 1.5;
        this.stalled = true;
      } else this.stalled = false;
    } else this.stalled = false;

    // offroad slows bikes and cars a little
    if (!s.boat && !this.airborne) {
      const r = roadAt(p.x, p.z);
      if (!r) maxSpeed *= 0.75 + 0.25 * (s.offroad || 0.5);
    }

    // turbo
    const boosting = ctl.boost && this.boost > 0.02 && throttle > 0 && !this.airborne;
    if (boosting) {
      maxSpeed *= 1.3;
      accel *= 1.6;
      this.boost = Math.max(0, this.boost - dt * (this.turboDrain || 0.28));
    } else this.boost = Math.min(1, this.boost + dt * 0.08);
    this.boosting = boosting;

    if (!this.airborne || floating) {
      if (throttle > 0) {
        if (fwd < -0.5) fwd += 22 * throttle * dt;
        else fwd += accel * throttle * dt * (1 - Math.max(0, fwd) / maxSpeed * 0.85);
      } else if (throttle < 0) {
        if (fwd > 0.5) fwd += 20 * throttle * dt;
        else fwd += accel * 0.6 * throttle * dt;
        fwd = Math.max(fwd, -maxSpeed * 0.35);
      } else {
        fwd *= 1 - Math.min(1, (s.boat ? 0.8 : 0.9) * dt);
        if (Math.abs(fwd) < 0.15) fwd = 0;
      }
      if (fwd > maxSpeed) fwd += (maxSpeed - fwd) * Math.min(1, 2 * dt);
      // handbrake drifts
      if (ctl.handbrake) {
        grip *= s.two ? 0.5 : 0.12;
        fwd *= 1 - Math.min(1, 1.1 * dt);
      }
      lat *= Math.max(0, 1 - grip * dt);
      this.drift = Math.abs(lat);
      // steering
      const spd = Math.abs(fwd);
      const steer = ctl.steer;
      const k = Math.min(1, spd / 5) * (1 - 0.45 * Math.min(1, spd / s.max));
      let rate = steer * s.turn * k * Math.sign(fwd || 1) * (ctl.handbrake ? 1.5 : 1);
      if (s.boat && floating) rate = steer * s.turn * Math.min(1, spd / 4 + 0.15);
      this.yaw -= rate * dt;
      this.steerVis += (steer - this.steerVis) * Math.min(1, 10 * dt);
    } else {
      this.air += dt;
    }
    // re-project velocity on the (maybe new) heading
    const nfx = Math.sin(this.yaw), nfz = Math.cos(this.yaw);
    this.vx = nfx * fwd + nfz * lat;
    this.vz = nfz * fwd - nfx * lat;
    this.speed = fwd;

    p.x += this.vx * dt;
    p.z += this.vz * dt;

    // vertical: boats float, wheels follow the ground and can fly
    if (s.boat && floating) {
      const bob = Math.sin(performance.now() / 600) * 0.06;
      p.y += (water - 0.15 + bob - p.y) * Math.min(1, 6 * dt);
      this.vy = 0;
      this.airborne = false;
      this.pitch += (-fwd * 0.004 - this.pitch) * Math.min(1, 3 * dt);
      this.roll += (this.steerVis * Math.min(1, Math.abs(fwd) / 10) * 0.15 - this.roll) * Math.min(1, 4 * dt);
    } else {
      const g = support(p.x, p.z, p.y + 0.5, 1.2);
      if (this.airborne) {
        this.vy -= GRAV * dt;
        p.y += this.vy * dt;
        if (p.y <= g) {
          if (this.vy < -14) this.impact = Math.min(1, -this.vy / 30);
          p.y = g;
          this.vy = 0;
          this.airborne = false;
          this.landed = this.air;
          this.air = 0;
        }
      } else {
        const dy = g - p.y;
        if (dy < -0.6 && Math.abs(fwd) > 6) {
          // drove off an edge or over a crest: launch
          this.airborne = true;
          this.vy = this.lastVy || 0;
          this.air = 0;
        } else {
          this.lastVy = dt > 0 ? dy / dt : 0;
          if (this.lastVy > 12) this.lastVy = 12;
          p.y = g;
        }
      }
      // tilt to the slope
      if (!this.airborne) {
        const L = s.len / 2;
        const hf = groundHeight(p.x + nfx * L, p.z + nfz * L);
        const hb = groundHeight(p.x - nfx * L, p.z - nfz * L);
        const W = Math.max(0.5, s.wid / 2);
        const hl = groundHeight(p.x + nfz * W, p.z - nfx * W);
        const hr = groundHeight(p.x - nfz * W, p.z + nfx * W);
        const tp = Math.atan2(hb - hf, s.len);
        const tr = s.two ? 0 : Math.atan2(hl - hr, s.wid);
        this.pitch += (tp - this.pitch) * Math.min(1, 10 * dt);
        this.roll += (tr - this.roll) * Math.min(1, 10 * dt);
      } else {
        this.pitch += (-this.vy * 0.015 - this.pitch) * Math.min(1, 2 * dt);
      }
    }
    if (s.two) {
      const targetLean = -this.steerVis * Math.min(1, Math.abs(fwd) / 8) * 0.45;
      this.lean += (targetLean - this.lean) * Math.min(1, 8 * dt);
    }

    // walls, trees, other cars
    const before = { x: this.vx, z: this.vz };
    let hit = null;
    const pts = s.len > 2.5 ? [s.len / 2 - this.radius, -(s.len / 2 - this.radius)] : [0];
    for (const off of pts) {
      const c = { x: p.x + nfx * off, y: p.y, z: p.z + nfz * off };
      const h = collide(c, this.radius, 1.6, 1.0, extra);
      if (h) {
        p.x = c.x - nfx * off;
        p.z = c.z - nfz * off;
        hit = h;
      }
    }
    if (hit) {
      const vn = this.vx * hit.nx + this.vz * hit.nz;
      if (vn < 0) {
        this.vx -= vn * hit.nx * 1.25;
        this.vz -= vn * hit.nz * 1.25;
        const hard = -vn;
        if (hard > 4) this.impact = Math.min(1, hard / 25);
        this.vx *= 0.8;
        this.vz *= 0.8;
        this.hitOther = hit.other || null;
        this.hitObstacle = hit.obstacle || null;
        this.hitSpeed = hard;
        if (hard > 1.5) this.hitAt = performance.now();
      }
      const f2 = this.vx * nfx + this.vz * nfz;
      this.speed = f2;
    }
    void before;
    this.wheelSpin += (this.speed * dt) / 0.32;
  }
}

export function terrainAt(x, z) {
  return terrainHeight(x, z);
}
