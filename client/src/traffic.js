// Local street life: cars, autos, buses and people walking. Each player sees
// their own traffic (it isn't synced), which keeps the network light.
import * as THREE from 'three';
import {
  HALF, CHUNK, NCH, chunkOf, lineHasRoad, lineWidth, lineCoord, roadPos, bendSlope, segOf, segStart, groundHeight, isRailLine, chunkInfo, genChunk,
} from '../../shared/world.js';
import { makeVehicle, makePerson, animatePerson, PAINTS, SKIN_TONES, HAIR } from './models.js';
import { wrapAngle, support } from './physics.js';
import { Builder } from './geom.js';

// a hawker's hand cart: wooden bed on four small wheels, goods, an umbrella
const CART_GOODS = [['#f7a21b', '#2f9e44', '#e03131'], ['#ffd43b', '#f08c00', '#fab005'], ['#ffffff', '#ffe8cc', '#d9480f']];
const cartMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const cartGeos = [];
export function cartMesh(i) {
  if (!cartGeos[i]) {
    const b = new Builder(false);
    b.box(0, 0.78, 0, 0.95, 0.08, 1.4, '#8b5a2b');
    b.box(0, 0.86, 0.69, 0.95, 0.14, 0.04, '#6b4423');
    b.box(0, 0.86, -0.69, 0.95, 0.14, 0.04, '#6b4423');
    for (const [x, z] of [[-0.45, 0.5], [0.45, 0.5], [-0.45, -0.5], [0.45, -0.5]]) b.box(x, 0.18, z, 0.06, 0.36, 0.36, '#222');
    b.box(0, 0.5, 0, 0.06, 0.6, 0.06, '#6b4423');
    const g = CART_GOODS[i];
    for (let k = 0; k < 6; k++) b.box(-0.28 + (k % 3) * 0.28, 0.92, -0.35 + Math.floor(k / 3) * 0.6, 0.24, 0.14, 0.4, g[k % 3]);
    b.box(0, 1.6, 0, 0.04, 1.5, 0.04, '#333');
    b.cyl(0, 2.35, 0, 0.95, 0.3, ['#e03131', '#1971c2', '#2f9e44'][i], 8, 0);
    cartGeos[i] = b.build();
  }
  const m = new THREE.Mesh(cartGeos[i], cartMat);
  m.position.z = 1.05;
  return m;
}

const TYPES = ['hatch', 'hatch', 'auto', 'auto', 'scooter', 'hatch', 'bus', 'truck', 'scooter', 'taxi'];
const LEN = { hatch: 3.8, auto: 2.7, scooter: 1.9, bus: 10, truck: 7.5, taxi: 3.8 };

function laneOffset(w) {
  if (w === 28) return 8.2;
  if (w >= 18) return 4.6;
  return Math.min(2.8, w / 4);
}

export class Traffic {
  constructor(game) {
    this.game = game;
    this.cars = [];
    this.peds = [];
    this.maxCars = game.quality.traffic;
    this.maxPeds = game.quality.peds;
    this.spawnT = 0;
    this.tmp = [];
  }

  // pick a random road line segment around (x,z) at a distance band
  randomRoadSpot(x, z, minD, maxD) {
    for (let tries = 0; tries < 12; tries++) {
      const a = Math.random() * Math.PI * 2;
      const d = minD + Math.random() * (maxD - minD);
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (Math.abs(px) > HALF - 300 || Math.abs(pz) > HALF - 300) continue;
      const axis = Math.random() < 0.5 ? 'v' : 'h';
      const k = Math.round(((axis === 'v' ? px : pz) + HALF) / CHUNK);
      const c = segOf(axis, k, axis === 'v' ? pz : px);
      if (c < 0 || c >= NCH) continue;
      if (!lineHasRoad(axis, k, c)) continue;
      const w = lineWidth(axis, k, c);
      return { axis, k, w, along: axis === 'v' ? pz : px };
    }
    return null;
  }

  spawnCar(f) {
    const spot = this.randomRoadSpot(f.x, f.z, 110, 300);
    if (!spot) return;
    let type = TYPES[Math.floor(Math.random() * TYPES.length)];
    const info = chunkInfo(chunkOf(f.x), chunkOf(f.z));
    if (info.type === 'old' && (type === 'bus' || type === 'truck')) type = 'scooter';
    const dir = Math.random() < 0.5 ? 1 : -1;
    const paint = type === 'taxi' ? '#f1c40f' : PAINTS[Math.floor(Math.random() * PAINTS.length)];
    const mesh = makeVehicle(type === 'taxi' ? 'hatch' : type, paint, { flat: true });
    const driver = type === 'scooter' ? makePerson({ shirt: PAINTS[Math.floor(Math.random() * 10)], skin: SKIN_TONES[Math.floor(Math.random() * 6)], hair: HAIR[0] }) : null;
    if (driver) {
      const seat = mesh.userData.seats[0];
      driver.position.set(seat[0], seat[1] - 0.55, seat[2]);
      animatePerson(driver, 'ride', 0, 0.016);
      mesh.userData.root.add(driver);
    }
    this.game.scene.add(mesh);
    const lane = laneOffset(spot.w) * (spot.w >= 18 && Math.random() < 0.4 ? 0.5 : 1);
    const car = {
      type, mesh, axis: spot.axis, k: spot.k, dir, along: spot.along, lane, w: spot.w,
      speed: 6 + Math.random() * 4, target: type === 'bus' || type === 'truck' ? 9 : 10 + Math.random() * 5,
      yaw: 0, x: 0, z: 0, y: 0, turn: null, wait: 0, len: LEN[type] || 4, stunned: 0, honkT: 0,
    };
    this.placeOnLine(car);
    this.cars.push(car);
  }

  placeOnLine(car) {
    const at = roadPos(car.axis, car.k, car.along);
    // the street wanders, so the heading follows its slope
    const sl = bendSlope(car.axis, car.k, car.along);
    const n = Math.hypot(1, sl);
    const fx = (car.axis === 'v' ? sl * car.dir : car.dir) / n;
    const fz = (car.axis === 'v' ? car.dir : sl * car.dir) / n;
    // keep left: left of heading (fx,fz) is (fz,-fx)
    const lx = fz, lz = -fx;
    car.x = (car.axis === 'v' ? at : car.along) + lx * car.lane;
    car.z = (car.axis === 'v' ? car.along : at) + lz * car.lane;
    car.yaw = Math.atan2(fx, fz);
  }

  nextJunction(car) {
    // the next real junction ahead (the crossing street may wander, so the
    // junction is not exactly on the grid line)
    const a = car.along;
    let kk = Math.round((a + HALF) / CHUNK);
    let at = segStart(car.axis, car.k, kk);
    while ((at - a) * car.dir < -1) {
      kk += car.dir;
      at = segStart(car.axis, car.k, kk);
    }
    for (let i = 0; i < 2; i++) {
      const prev = segStart(car.axis, car.k, kk - car.dir);
      if ((prev - a) * car.dir >= -1) {
        kk -= car.dir;
        at = prev;
      } else break;
    }
    return { kk, at };
  }

  update(dt, t, weather) {
    const f = this.game.focus;
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 0.4;
      const rain = weather.rain;
      const want = Math.round(this.maxCars * (1 - rain * 0.35));
      if (this.cars.length < want) this.spawnCar(f);
      const wantP = Math.round(this.maxPeds * (1 - rain * 0.5));
      if (this.peds.length < wantP) this.spawnPed(f, rain);
    }
    const water = weather.water;
    const player = this.game.driving ? this.game.driving.veh.pos : this.game.walker.pos;
    const playerR = this.game.driving ? 2 : 0.6;

    for (let i = this.cars.length - 1; i >= 0; i--) {
      const c = this.cars[i];
      const d = Math.hypot(c.x - f.x, c.z - f.z);
      if (d > 380) {
        this.removeCar(i);
        continue;
      }
      if (c.stunned > 0) {
        c.stunned -= dt;
        c.speed *= 1 - Math.min(1, 3 * dt);
      } else {
        // look ahead for the player or another car
        let blocked = false;
        const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
        const check = (ox, oz, r) => {
          const dx = ox - c.x, dz = oz - c.z;
          const ahead = dx * fx + dz * fz;
          const side = Math.abs(dx * fz - dz * fx);
          return ahead > 0 && ahead < c.len / 2 + 9 + c.speed * 0.6 && side < 1.6 + r;
        };
        if (check(player.x, player.z, playerR) && Math.abs(player.y - c.y) < 3) blocked = true;
        // level crossings with their gates down
        if (!blocked && this.game.crossings)
          for (const cr of this.game.crossings.blockers()) {
            if ((cr.road === 'h') !== (Math.abs(fx) > 0.7)) continue;
            const dx = cr.x - c.x, dz = cr.z - c.z;
            const ahead = dx * fx + dz * fz;
            const side = Math.abs(dx * fz - dz * fx);
            if (ahead > 14 && ahead < 26 + c.len / 2 + c.speed * 0.5 && side < 7) {
              blocked = true;
              break;
            }
          }
        // and for other players walking or riding past
        if (!blocked && this.game.net)
          for (const o of this.game.net.players.values()) {
            if (Math.abs(o.x - c.x) > 25 || Math.abs(o.z - c.z) > 25 || Math.abs(o.y - c.y) > 3) continue;
            if (check(o.x, o.z, o.veh ? 1.5 : 0.6)) {
              blocked = true;
              break;
            }
          }
        if (!blocked && this.game.life)
          for (const cow of this.game.life.roadBlockers()) if (check(cow.x, cow.z, 0.9)) {
            blocked = true;
            break;
          }
        // buses wait at their stops
        if (c.type === 'bus') {
          c.stopCd = (c.stopCd || 0) - dt;
          if (c.stopT > 0) {
            c.stopT -= dt;
            blocked = true;
            c.wait = 0;
          } else if (c.stopCd <= 0) {
            c.stopCd = 0.5;
            const ch = genChunk(chunkOf(c.x), chunkOf(c.z));
            for (const pr of ch.props) if (pr.t === 'busstop' && Math.hypot(pr.x - c.x, pr.z - c.z) < 9) {
              c.stopT = 4 + Math.random() * 2;
              c.stopCd = 15;
            }
          }
        }
        if (!blocked)
          for (const o of this.cars) {
            if (o === c) continue;
            if (Math.abs(o.x - c.x) > 30 || Math.abs(o.z - c.z) > 30) continue;
            if (check(o.x, o.z, 0.8)) {
              blocked = true;
              break;
            }
          }
        const depth = water - groundHeight(c.x, c.z);
        let target = c.target * (1 - weather.rain * 0.25);
        if (depth > 0.3) target *= 0.3;
        if (blocked) {
          c.speed = Math.max(0, c.speed - 16 * dt);
          c.wait += dt;
          if (c.wait > 2.5 && c.honkT <= 0 && d < 90 && !(c.stopT > 0)) {
            this.game.sound.horn(c.type === 'bus' || c.type === 'truck' ? 'bus' : c.type, c.x, c.z);
            c.honkT = 3 + Math.random() * 3;
          }
        } else {
          c.wait = 0;
          c.speed += (target - c.speed) * Math.min(1, 1.2 * dt);
        }
        c.honkT -= dt;
      }
      // follow the lane, turning at junctions
      if (c.turn) {
        const tr = c.turn;
        tr.t += (c.speed * dt) / tr.len;
        const u = Math.min(1, tr.t);
        const iu = 1 - u;
        c.x = iu * iu * tr.p0.x + 2 * iu * u * tr.p1.x + u * u * tr.p2.x;
        c.z = iu * iu * tr.p0.z + 2 * iu * u * tr.p1.z + u * u * tr.p2.z;
        const tx = 2 * iu * (tr.p1.x - tr.p0.x) + 2 * u * (tr.p2.x - tr.p1.x);
        const tz = 2 * iu * (tr.p1.z - tr.p0.z) + 2 * u * (tr.p2.z - tr.p1.z);
        c.yaw = Math.atan2(tx, tz);
        if (u >= 1) {
          Object.assign(c, tr.after);
          c.turn = null;
          this.placeOnLine(c);
        }
      } else {
        const j = this.nextJunction(c);
        const distTo = (j.at - c.along) * c.dir;
        c.along += c.dir * c.speed * dt;
        if (distTo < c.lane + 3 && distTo > -1) this.decide(c, j);
        else this.placeOnLine(c);
      }
      c.y = support(c.x, c.z, c.y + 1, 1.0);
      if (!isFinite(c.y)) c.y = groundHeight(c.x, c.z);
      c.mesh.position.set(c.x, c.y, c.z);
      c.mesh.rotation.y = c.yaw;
      for (const w of c.mesh.userData.wheels) w.rotation.x += (c.speed * dt) / 0.35;
      const lights = c.mesh.getObjectByName('lights');
      if (lights) lights.visible = this.game.env.night > 0.3 || weather.rain > 0.5;
    }

    // people
    for (let i = this.peds.length - 1; i >= 0; i--) {
      const p = this.peds[i];
      const d = Math.hypot(p.x - f.x, p.z - f.z);
      if (d > 220) {
        this.game.scene.remove(p.mesh);
        this.peds.splice(i, 1);
        continue;
      }
      if (p.down > 0) {
        p.down -= dt;
        p.mesh.rotation.x = Math.min(Math.PI / 2, p.mesh.rotation.x + dt * 6);
        if (p.down <= 0) p.mesh.rotation.x = 0;
        continue;
      }
      // hit by the player's vehicle?
      if (this.game.driving) {
        const v = this.game.driving.veh;
        const dx = p.x - v.pos.x, dz = p.z - v.pos.z;
        if (dx * dx + dz * dz < 2.4 && Math.abs(v.speed) > 3) {
          p.down = 3;
          p.x += Math.sign(dx || 1) * 1.5;
          p.z += Math.sign(dz || 1) * 1.5;
          this.game.sound.play('bump');
          this.game.activities.onBumpPed();
          continue;
        }
        // jump out of the way
        if (dx * dx + dz * dz < 60 && Math.abs(v.speed) > 6) p.flee = 1.2;
      }
      // meeting someone coming the other way: stop for a chat, or wave
      p.meetCd = (p.meetCd || 0) - dt;
      if (!p.chat && !p.cart && p.meetCd <= 0 && d < 90) {
        for (const o of this.peds) {
          if (o === p || o.chat || o.cart || o.down > 0 || o.axis !== p.axis || o.k !== p.k || Math.sign(o.side) !== Math.sign(p.side)) continue;
          const gap = (o.along - p.along) * p.dir;
          if (gap > 0.6 && gap < 1.8 && o.dir !== p.dir) {
            p.meetCd = o.meetCd = 25;
            if (Math.random() < 0.45) {
              const tt = 4 + Math.random() * 5;
              p.chat = { t: tt, with: o, talk: true };
              o.chat = { t: tt, with: p, talk: false };
            } else {
              p.waveT = o.waveT = 1.2;
            }
            break;
          }
        }
      }
      if (p.chat) {
        p.chat.t -= dt;
        const o = p.chat.with;
        if (p.chat.t <= 0 || p.flee > 0 || !this.peds.includes(o)) {
          p.chat = null;
        } else {
          // take turns talking, facing each other
          if (Math.random() < dt * 0.6) p.chat.talk = !p.chat.talk;
          p.mesh.position.set(p.x, p.y, p.z);
          p.mesh.rotation.y = Math.atan2(o.x - p.x, o.z - p.z);
          const umb = p.mesh.userData.umbrella;
          if (umb) umb.visible = weather.rain > 0.15;
          if (d < 90) animatePerson(p.mesh, p.chat.talk ? 'talk' : 'idle', 0, dt);
          continue;
        }
      }
      let sp = p.flee > 0 ? 5.5 : p.speed * (weather.rain > 0.6 ? 1.6 : 1);
      if (p.cart) sp = p.stopT > 0 ? 0 : p.flee > 0 ? 2 : p.speed;
      if (p.stopT > 0) p.stopT -= dt;
      if (p.flee > 0) p.flee -= dt;
      p.along += p.dir * sp * dt;
      const at = roadPos(p.axis, p.k, p.along);
      const x = p.axis === 'v' ? at + p.side : p.along;
      const z = p.axis === 'v' ? p.along : at + p.side;
      // turn back at the end of the block
      const blockEdge = ((p.along + HALF) % CHUNK + CHUNK) % CHUNK;
      if ((p.dir > 0 && blockEdge > CHUNK - 14) || (p.dir < 0 && blockEdge < 14)) {
        if (p.turnCd <= 0) {
          p.dir *= -1;
          p.turnCd = 3;
        }
      }
      p.turnCd -= dt;
      p.x = x;
      p.z = z;
      p.y = support(x, z, p.y + 0.5);
      p.mesh.position.set(x, p.y, z);
      p.mesh.visible = d < 130;
      p.mesh.rotation.y = p.axis === 'v' ? (p.dir > 0 ? 0 : Math.PI) : p.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      const umb = p.mesh.userData.umbrella;
      if (umb) umb.visible = weather.rain > 0.15;
      if (p.waveT > 0) p.waveT -= dt;
      if (d < 60) {
        animatePerson(p.mesh, p.waveT > 0 && !p.cart ? 'wave' : sp === 0 ? 'idle' : sp > 2.4 ? 'run' : 'walk', sp, dt);
        if (p.cart) {
          // both hands on the cart's handle
          p.mesh.userData.armL.rotation.x = -1.25;
          p.mesh.userData.armR.rotation.x = -1.25;
        }
      }
    }
  }

  // buying from a hawker's cart
  interaction(pos) {
    if (this.game.driving) return null;
    for (const p of this.peds) {
      if (!p.cart || p.down > 0) continue;
      const fx = Math.sin(p.mesh.rotation.y), fz = Math.cos(p.mesh.rotation.y);
      const cx = p.x + fx * 1.05, cz = p.z + fz * 1.05;
      if (Math.hypot(cx - pos.x, cz - pos.z) < 2.6 || Math.hypot(p.x - pos.x, p.z - pos.z) < 1.8) {
        return { label: 'Buy from the hawker\'s cart', use: () => {
          p.stopT = 6;
          this.game.activities.snack('Hawker cart');
        } };
      }
    }
    return null;
  }

  decide(c, j) {
    // which ways can we go at this junction?
    const cross = c.axis === 'v' ? 'h' : 'v';
    const crossK = j.kk;
    const myK = c.k;
    const opts = [];
    const cNext = segOf(c.axis, myK, j.at + c.dir * 5);
    if (cNext >= 0 && cNext < NCH && lineHasRoad(c.axis, myK, cNext)) opts.push('straight', 'straight');
    for (const turnDir of [1, -1]) {
      // the crossing line runs along the other axis; the road leaving us to one side
      const cc = segOf(cross, crossK, roadPos(c.axis, myK, j.at) + turnDir * 5);
      if (cc >= 0 && cc < NCH && lineHasRoad(cross, crossK, cc)) opts.push(turnDir);
    }
    if (!opts.length) {
      // dead end: u-turn
      c.dir *= -1;
      this.placeOnLine(c);
      return;
    }
    const pick = opts[Math.floor(Math.random() * opts.length)];
    if (pick === 'straight') {
      c.along += c.dir * (c.lane * 2 + 4);
      this.placeOnLine(c);
      return;
    }
    const meet = roadPos(c.axis, myK, j.at);
    const w2 = lineWidth(cross, crossK, segOf(cross, crossK, meet + pick * 5));
    const after = { axis: cross, k: crossK, dir: pick, along: meet + pick * (laneOffset(w2) + 6), lane: laneOffset(w2), w: w2 };
    const p0 = { x: c.x, z: c.z };
    const tmp = { ...c, ...after };
    this.placeOnLine(tmp);
    const p2 = { x: tmp.x, z: tmp.z };
    // control point: where the two lane lines meet
    const p1 = c.axis === 'v' ? { x: p0.x, z: p2.z } : { x: p2.x, z: p0.z };
    const len = Math.hypot(p1.x - p0.x, p1.z - p0.z) + Math.hypot(p2.x - p1.x, p2.z - p1.z);
    c.turn = { p0, p1, p2, t: 0, len: Math.max(1, len * 0.85), after };
  }

  removeCar(i) {
    const c = this.cars[i];
    this.game.scene.remove(c.mesh);
    c.mesh.traverse((o) => o.geometry && !o.geometry.userData.shared && o.geometry.dispose());
    this.cars.splice(i, 1);
  }

  spawnPed(f, rain) {
    const spot = this.randomRoadSpot(f.x, f.z, 50, 180);
    if (!spot || spot.w === 28) return;
    const side = (spot.w / 2 + 1.4) * (Math.random() < 0.5 ? 1 : -1);
    const shirts = ['#e74c3c', '#3498db', '#f1c40f', '#ecf0f1', '#9b59b6', '#1abc9c', '#e67e22', '#c0392b', '#2c3e50', '#fd79a8'];
    const mesh = makePerson({
      shirt: shirts[Math.floor(Math.random() * shirts.length)],
      pants: Math.random() < 0.5 ? '#2d3436' : '#4b5d6e',
      skin: SKIN_TONES[Math.floor(Math.random() * SKIN_TONES.length)],
      hair: HAIR[Math.floor(Math.random() * HAIR.length)],
      umbrella: ['#1b1b1b', '#c0392b', '#2471a3', '#8e44ad'][Math.floor(Math.random() * 4)],
      simple: true,
    });
    // now and then, a hawker pushing a cart
    const cart = rain < 0.4 && Math.random() < 0.12;
    if (cart) mesh.add(cartMesh(Math.floor(Math.random() * 3)));
    this.game.scene.add(mesh);
    // start at the real spot (a ped at 0,0 would be culled as far away at once)
    const at = roadPos(spot.axis, spot.k, spot.along);
    const x = spot.axis === 'v' ? at + side : spot.along;
    const z = spot.axis === 'v' ? spot.along : at + side;
    mesh.position.set(x, groundHeight(x, z), z);
    this.peds.push({ mesh, axis: spot.axis, k: spot.k, side, along: spot.along, dir: Math.random() < 0.5 ? 1 : -1, speed: cart ? 0.7 : 1.1 + Math.random() * 0.6, x, y: groundHeight(x, z), z, down: 0, flee: 0, turnCd: 0, cart });
    void rain;
  }

  onPlayerWave(pos) {
    for (const p of this.peds) if (Math.hypot(p.x - pos.x, p.z - pos.z) < 14) p.waveT = 1.5;
  }

  scare(pos) {
    for (const p of this.peds) if (Math.hypot(p.x - pos.x, p.z - pos.z) < 15) p.flee = 1.5;
  }

  obstacles() {
    const out = this.tmp;
    out.length = 0;
    const f = this.game.focus;
    for (const c of this.cars) {
      if (Math.abs(c.x - f.x) > 40 || Math.abs(c.z - f.z) > 40) continue;
      const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
      const r = c.type === 'scooter' ? 0.6 : c.type === 'bus' || c.type === 'truck' ? 1.3 : 0.95;
      const n = c.len > 5 ? 3 : c.len > 3 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const k = n === 1 ? 0 : (i / (n - 1) - 0.5) * (c.len - r * 2);
        out.push({ x: c.x + fx * k, z: c.z + fz * k, y: c.y, r, onHit: (me) => {
          c.stunned = 2.5;
          c.speed = 0;
          if (Math.abs(me.speed) > 8) this.game.activities.onCrashTraffic();
        } });
      }
    }
    return [...out];
  }
}

export { THREE, wrapAngle };
