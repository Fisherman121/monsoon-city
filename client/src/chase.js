// Police chase: knock someone down or smash into traffic in front of a
// constable and a police jeep comes after you, siren going. Shake it off for
// a reward, or pull over (or get boxed in) and pay the fine.
import * as THREE from 'three';
import { Vehicle, support } from './physics.js';
import { makeVehicle } from './models.js';
import { groundHeight } from '../../shared/world.js';

const LAST = 50; // seconds to stay ahead
const LOSE = 230; // metres away and they give up

function wrap(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class Chase {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.cool = 0;
    this.redM = new THREE.MeshBasicMaterial({ color: '#ff2a2a' });
    this.blueM = new THREE.MeshBasicMaterial({ color: '#2a6bff' });
    this.offM = new THREE.MeshLambertMaterial({ color: '#333a44' });
  }

  // something happened that a constable might not like
  offence(kind) {
    const g = this.game;
    if (this.active || this.cool > 0 || !g.driving) return;
    const r = g.activities.round;
    if (r && r.phase === 'live') return;
    const v = g.driving.veh;
    if (v.spec.boat || g.driving.type === 'bicycle') return;
    // only when a traffic constable is close enough to see, or now and then anyway
    let seen = Math.random() < (kind === 'ped' ? 0.35 : 0.15);
    if (g.police) for (const p of g.police.posts.values()) if (Math.hypot(p.x - v.pos.x, p.z - v.pos.z) < 140) seen = true;
    if (!seen) return;
    this.start();
  }

  start() {
    const g = this.game;
    const v = g.driving.veh;
    // the jeep comes from behind
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    let x = v.pos.x - fx * 40, z = v.pos.z - fz * 40;
    const y = support(x, z, groundHeight(x, z) + 30, 40);
    if (y - groundHeight(x, z) > 2) {
      x = v.pos.x - fx * 18;
      z = v.pos.z - fz * 18;
    }
    this.veh = new Vehicle('jeep', x, z, v.yaw);
    this.veh.pos.y = support(x, z, groundHeight(x, z) + 2);
    this.mesh = makeVehicle('jeep', '#f2f2f2');
    // a light bar on the roof
    const bar = new THREE.Group();
    this.red = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.3), this.redM);
    this.blue = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.3), this.blueM);
    this.red.position.x = -0.3;
    this.blue.position.x = 0.3;
    bar.add(this.red, this.blue);
    bar.position.y = 2.32;
    this.mesh.add(bar);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.25, 3.2), new THREE.MeshLambertMaterial({ color: '#1f3fa8' }));
    stripe.position.y = 1.0;
    this.mesh.add(stripe);
    g.scene.add(this.mesh);
    this.shadow = g.makeShadow(4.5);
    this.ent = { veh: this.veh, mesh: this.mesh, type: 'jeep', shadow: this.shadow };
    this.active = true;
    this.t = LAST;
    this.slow = 0;
    this.stuck = 0;
    this.rev = 0;
    g.ui.center('POLICE!', 1500);
    g.ui.toast('A constable saw that. Lose the police jeep, or stop and pay the fine.', 'warn', 4500);
    g.sound.siren(true);
  }

  end(result) {
    const g = this.game;
    this.active = false;
    this.cool = 40;
    g.scene.remove(this.mesh, this.shadow);
    this.mesh.traverse((o) => o.geometry && !o.geometry.userData.shared && o.geometry.dispose());
    g.sound.siren(false);
    if (result === 'escaped') {
      g.ui.center('GOT AWAY', 1500);
      g.addMoney(300, 'for shaking off the police');
      g.activities.xp(80, 'Escaped');
      g.save.stats.escapes = (g.save.stats.escapes || 0) + 1;
    } else if (result === 'quiet') {
      g.ui.toast('The police lost track of you.', '', 2500);
    } else if (result === 'caught') {
      const fine = Math.min(500, g.save.money);
      g.ui.center('CAUGHT', 1500);
      g.addMoney(-fine);
      g.ui.toast(fine ? `Constable: "Licence, please." You paid a ₹${fine} fine.` : 'Constable: "Next time, I won\'t be so kind." Let off with a warning.', 'warn', 4500);
    }
  }

  objective() {
    if (!this.active) return null;
    return { title: 'Wanted', text: 'A police jeep is after you. Get far away, or stay ahead until the timer runs out.', time: this.t };
  }

  update(dt) {
    const g = this.game;
    this.cool = Math.max(0, this.cool - dt);
    if (!this.active) return;
    const pl = g.driving ? g.driving.veh : null;
    const target = pl ? pl.pos : g.focus;
    const v = this.veh;
    this.t -= dt;
    const dx = target.x - v.pos.x, dz = target.z - v.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > LOSE || this.t <= 0) return this.end('escaped');
    // on foot and close, or pinned at a crawl next to the jeep: caught
    const sp = pl ? Math.abs(pl.speed) : g.walker.speed;
    if (d < 7 && sp < 4) this.slow += dt;
    else this.slow = Math.max(0, this.slow - dt * 2);
    if (this.slow > 1.3) return this.end('caught');
    // steer at where you'll be in a moment
    const lead = Math.min(1.2, d / 25);
    const tx = target.x + (pl ? pl.vx * lead : 0), tz = target.z + (pl ? pl.vz * lead : 0);
    const want = Math.atan2(tx - v.pos.x, tz - v.pos.z);
    const diff = wrap(want - v.yaw);
    let throttle = Math.abs(diff) > 1.3 ? 0.45 : 1;
    let steer = Math.max(-1, Math.min(1, -diff * 2.2));
    if (d < 9) throttle = Math.min(throttle, 0.4);
    if (d < 16 && v.speed > 8 && sp < 6) throttle = -0.7;
    // unstick: back up and turn
    if (Math.abs(v.speed) < 1.2 && d > 10) this.stuck += dt;
    else this.stuck = 0;
    if (this.stuck > 1.5) {
      this.rev = 1.1;
      this.stuck = 0;
    }
    if (this.rev > 0) {
      this.rev -= dt;
      throttle = -1;
      steer = -steer;
    }
    // it can't quite match a flat-out sports car, but it doesn't give up
    v.spec = this.spec || (this.spec = { ...v.spec, max: v.spec.max * 1.05 });
    v.update(dt, { throttle, steer, handbrake: false, boost: d > 60 }, g.env.state.water, g.dynamicObstacles(this.ent));
    g.syncVehicleMesh(this.ent, dt);
    const blink = Math.floor(performance.now() / 180) % 2;
    this.red.material = blink ? this.redM : this.offM;
    this.blue.material = blink ? this.offM : this.blueM;
    g.sound.sirenAt(d);
  }

  // the jeep is solid for you too
  obstacles(list) {
    if (!this.active) return;
    list.push({ x: this.veh.pos.x, z: this.veh.pos.z, y: this.veh.pos.y, r: 1.1 });
  }
}
