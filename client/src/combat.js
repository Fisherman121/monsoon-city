// Fighting other players: punch up close, shoot from range. You aim; the
// server checks range and protection, keeps everyone's health and says
// who goes down. After going down you get back up nearby with a few
// seconds of protection (shown as blinking).
import * as THREE from 'three';
import { buildingsNear, groundHeight, nearestRoadPoint, roadAt } from '../../shared/world.js';

const PUNCH_R = 2.6;
const SHOT_R = 60;
const AIM_CONE = 0.3; // radians either side of where you look
const CD = { p: 0.45, s: 0.33 };
const tmp = new THREE.Vector3();

export class Combat {
  constructor(game) {
    this.g = game;
    this.hp = 100;
    this.invUntil = performance.now() + 5000;
    this.downUntil = 0;
    this.cd = 0;
    this.poseT = 0;
    this.poseKind = '';
    this.fx = [];
    this.near = [];
    this.hud = document.getElementById('hp');
    this.hudBar = this.hud && this.hud.querySelector('i');
    this.hudText = this.hud && this.hud.querySelector('span');
    this.hurtEl = document.getElementById('hurt');
    this.btn = document.getElementById('tb-attack');
    this.tracerMat = new THREE.LineBasicMaterial({ color: '#ffe9a8', transparent: true, opacity: 0.9, depthWrite: false });
    this.flashMat = new THREE.MeshBasicMaterial({ color: '#fff1b8', transparent: true, opacity: 0.95, depthWrite: false });
    this.sparkMat = new THREE.MeshBasicMaterial({ color: '#ff5a3c', transparent: true, depthWrite: false });
    this.ballGeo = new THREE.SphereGeometry(1, 6, 4);
    this.ballGeo.userData.shared = true;
    this.addGun(game.person);

    const net = game.net;
    net.on('atk', (m) => this.onAttack(m));
    net.on('down', (m) => this.onDown(m));
    net.on('inv', (m) => {
      const p = net.players.get(m.id);
      if (p) p.invUntil = performance.now() + (m.ms || 0);
    });
    net.on('hitok', (m) => {
      const p = net.players.get(m.id);
      if (p) this.spark(p.x, p.y + 1.3, p.z);
    });
  }

  // a small dark pistol in the right hand, shown while aiming
  addGun(person) {
    const arm = person && person.userData.armR;
    if (!arm || arm.userData.gun) return;
    const gun = new THREE.Group();
    const m = new THREE.MeshLambertMaterial({ color: '#26282c' });
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.07), m);
    barrel.position.set(0, -0.8, 0.02);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.06, 0.12), m);
    grip.position.set(0, -0.7, -0.03);
    gun.add(barrel, grip);
    gun.visible = false;
    arm.add(gun);
    arm.userData.gun = gun;
  }

  get down() {
    return this.downUntil > 0;
  }

  get downT() {
    return this.downUntil ? Math.max(0, (this.downUntil - performance.now()) / 1000) : 0;
  }

  invincible(now = performance.now()) {
    return now < this.invUntil;
  }

  // the pose to show and send, while a punch, shot or fall is playing
  pose() {
    if (this.down) return 'down';
    if (this.poseT > 0) return this.poseKind;
    return '';
  }

  update(dt, act, canAct) {
    const g = this.g;
    const now = performance.now();
    this.cd -= dt;
    if (this.poseT > 0) this.poseT -= dt;
    // down on the ground, then back up nearby
    if (this.down) {
      if (now >= this.downUntil) {
        this.downUntil = 0;
        this.respawn();
      }
    } else if (canAct && act.attack && this.cd <= 0) this.attack();
    // the gun shows only while aiming
    const gun = g.person.userData.armR.userData.gun;
    if (gun) gun.visible = this.poseT > 0 && this.poseKind === 'aim';
    // blink while protected, yours and everyone else's
    const blink = Math.floor(now / 110) % 2 === 0;
    g.person.visible = !(this.invincible(now) && !this.down) || blink || !!g.driving;
    for (const p of g.net.players.values()) {
      const on = !(p.invUntil > now) || blink;
      if (p.mesh.parent === g.scene) p.mesh.visible = on && p.veh !== 'train';
    }
    // the touch button only makes sense on foot
    if (this.btn) this.btn.style.display = g.driving || g.riding ? 'none' : '';
    this.updateHud(now);
    // tracers, flashes and sparks fade out
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.t -= dt;
      f.obj.material.opacity = Math.max(0, f.t / f.life) * (f.a || 1);
      if (f.grow) f.obj.scale.multiplyScalar(1 + dt * f.grow);
      if (f.t <= 0) {
        g.scene.remove(f.obj);
        if (f.dispose) f.obj.geometry.dispose();
        if (f.ownMat) f.obj.material.dispose();
        this.fx.splice(i, 1);
      }
    }
  }

  updateHud(now) {
    if (!this.hud) return;
    const inv = this.invincible(now) ? Math.ceil((this.invUntil - now) / 1000) : 0;
    const show = this.hp < 100 || inv > 0 || this.down;
    this.hud.classList.toggle('hidden', !show);
    if (!show) return;
    if (this.hudBar) this.hudBar.style.width = `${Math.max(0, this.hp)}%`;
    if (this.hudText) this.hudText.textContent = this.down ? `Getting up in ${Math.ceil(this.downT)}` : inv > 0 ? `Protected ${inv}s` : `${Math.max(0, Math.round(this.hp))}`;
    this.hud.classList.toggle('low', this.hp <= 40);
  }

  // where you're looking, flat on the ground
  aimDir() {
    const v = this.g.camera.getWorldDirection(tmp);
    v.y = 0;
    if (v.lengthSq() < 1e-6) v.set(Math.sin(this.g.walker.yaw), 0, Math.cos(this.g.walker.yaw));
    return v.normalize();
  }

  // is the straight line between two points clear of buildings?
  clear(ax, ay, az, bx, by, bz) {
    const d = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(d / 2));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const x = ax + (bx - ax) * t, y = ay + (by - ay) * t, z = az + (bz - az) * t;
      for (const b of buildingsNear(x, z, this.near)) {
        if (Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2 && y < b.top && y > b.base) return t;
      }
    }
    return 1;
  }

  attack() {
    const g = this.g;
    const w = g.walker;
    const me = { x: w.pos.x, y: w.pos.y + 1.35, z: w.pos.z };
    const aim = this.aimDir();
    // a punch if someone is right in front of you
    let best = null, bd = Infinity;
    for (const p of g.net.players.values()) {
      if (p.veh === 'train') continue;
      const dx = p.x - w.pos.x, dz = p.z - w.pos.z, dy = p.y - w.pos.y;
      const d = Math.hypot(dx, dz);
      if (d < PUNCH_R && Math.abs(dy) < 1.6) {
        const facing = (dx * aim.x + dz * aim.z) / (d || 1);
        if (facing > 0.2 && d < bd) {
          best = p;
          bd = d;
        }
      }
    }
    if (best) {
      w.yaw = Math.atan2(best.x - w.pos.x, best.z - w.pos.z);
      this.poseKind = 'punch';
      this.poseT = 0.32;
      this.cd = CD.p;
      g.net.send({ t: 'atk', w: 'p', id: best.id });
      g.sound.play('punch');
      g.cam.shake = Math.max(g.cam.shake || 0, 0.12);
      this.spark(best.x, best.y + 1.4, best.z, 0.6);
      return;
    }
    // otherwise a shot at whoever is nearest to where you look
    bd = Infinity;
    for (const p of g.net.players.values()) {
      if (p.veh === 'train') continue;
      const dx = p.x - me.x, dz = p.z - me.z;
      const d = Math.hypot(dx, dz);
      if (d > SHOT_R || d < 0.5) continue;
      const ang = Math.acos(Math.max(-1, Math.min(1, (dx * aim.x + dz * aim.z) / d)));
      if (ang > AIM_CONE) continue;
      const score = ang * 30 + d * 0.2;
      if (score < bd && this.clear(me.x, me.y, me.z, p.x, p.y + 1.2, p.z) >= 1) {
        bd = score;
        best = p;
      }
    }
    let end;
    if (best) end = { x: best.x, y: best.y + 1.2, z: best.z };
    else {
      const far = { x: me.x + aim.x * 45, y: me.y, z: me.z + aim.z * 45 };
      const t = this.clear(me.x, me.y, me.z, far.x, far.y, far.z);
      end = { x: me.x + (far.x - me.x) * t, y: me.y, z: me.z + (far.z - me.z) * t };
    }
    w.yaw = Math.atan2(end.x - w.pos.x, end.z - w.pos.z);
    this.poseKind = 'aim';
    this.poseT = 0.45;
    this.cd = CD.s;
    g.net.send({ t: 'atk', w: 's', id: best ? best.id : undefined, x: end.x, y: end.y, z: end.z });
    const muzzle = { x: w.pos.x + Math.sin(w.yaw) * 0.85 + Math.cos(w.yaw) * 0.3, y: w.pos.y + 1.55, z: w.pos.z + Math.cos(w.yaw) * 0.85 - Math.sin(w.yaw) * 0.3 };
    this.shotFx(muzzle, end);
    g.sound.play('shot');
    g.cam.shake = Math.max(g.cam.shake || 0, 0.08);
  }

  shotFx(a, b) {
    const g = this.g;
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a.x, a.y, a.z), new THREE.Vector3(b.x, b.y, b.z)]);
    const line = new THREE.Line(geo, this.tracerMat.clone());
    g.scene.add(line);
    this.fx.push({ obj: line, t: 0.12, life: 0.12, dispose: true, ownMat: true });
    const fl = new THREE.Mesh(this.ballGeo, this.flashMat.clone());
    fl.position.set(a.x, a.y, a.z);
    fl.scale.setScalar(0.14);
    g.scene.add(fl);
    this.fx.push({ obj: fl, t: 0.07, life: 0.07, ownMat: true, grow: 6 });
  }

  spark(x, y, z, size = 0.35) {
    const s = new THREE.Mesh(this.ballGeo, this.sparkMat.clone());
    s.position.set(x, y, z);
    s.scale.setScalar(size * 0.4);
    this.g.scene.add(s);
    this.fx.push({ obj: s, t: 0.25, life: 0.25, ownMat: true, grow: 7, a: 0.8 });
  }

  // someone else punched or fired; if it was at us, it hurts
  onAttack(m) {
    const g = this.g;
    const by = g.net.players.get(m.by);
    if (by) {
      by.attackPose = m.w === 'p' ? 'punch' : 'aim';
      by.attackT = m.w === 'p' ? 0.32 : 0.45;
      const near = Math.hypot(by.x - g.focus.x, by.z - g.focus.z);
      if (m.w === 's' && Number.isFinite(m.x)) {
        const yaw = Math.atan2(m.x - by.x, m.z - by.z);
        const a = { x: by.x + Math.sin(yaw) * 0.85, y: by.y + 1.55, z: by.z + Math.cos(yaw) * 0.85 };
        this.shotFx(a, { x: m.x, y: m.y, z: m.z });
      }
      if (near < 70) g.sound.play(m.w === 'p' ? 'punch' : 'shot', Math.max(0.2, 1 - near / 70));
    }
    if (m.id === g.net.id) this.hurt(m.hp, by);
    else if (m.id) {
      const p = g.net.players.get(m.id);
      if (p) this.spark(p.x, p.y + 1.3, p.z);
    }
  }

  hurt(hp, by) {
    const g = this.g;
    if (Number.isFinite(hp)) this.hp = hp;
    g.sound.play('hit');
    g.cam.shake = Math.max(g.cam.shake || 0, 0.35);
    if (this.hurtEl) {
      this.hurtEl.style.transition = 'none';
      this.hurtEl.style.opacity = '1';
      requestAnimationFrame(() => {
        this.hurtEl.style.transition = 'opacity 0.6s';
        this.hurtEl.style.opacity = '0';
      });
    }
    // a small shove away from whoever hit you
    if (by && !g.driving) {
      const w = g.walker;
      const dx = w.pos.x - by.x, dz = w.pos.z - by.z, d = Math.hypot(dx, dz) || 1;
      w.vel.x += (dx / d) * 3;
      w.vel.z += (dz / d) * 3;
    }
  }

  onDown(m) {
    const g = this.g;
    const now = performance.now();
    if (m.id === g.net.id) {
      this.hurt(0, g.net.players.get(m.by));
      this.hp = 0;
      this.downUntil = now + (m.back || 3000);
      this.invUntil = now + (m.back || 3000) + (m.inv || 5000);
      if (g.driving) g.exitVehicle(true);
      if (g.riding) g.riding.leave();
      g.emoteT = 0;
      g.ui.toast(`${m.name || 'Someone'} knocked you down.`, 'warn');
      g.sound.play('down');
    } else {
      const p = g.net.players.get(m.id);
      if (p) p.invUntil = now + (m.back || 3000) + (m.inv || 5000);
      if (m.by === g.net.id) {
        g.ui.toast(`You knocked down ${m.victim || 'a player'}!`, 'good');
        g.sound.play('tag');
      } else g.ui.chat('', `${m.name || 'Someone'} knocked down ${m.victim || 'someone'}.`, null, true);
    }
  }

  // back on your feet on a street close by, protected for a few seconds
  respawn() {
    const g = this.g;
    const w = g.walker;
    this.hp = 100;
    let spot = null;
    for (let i = 0; i < 6 && !spot; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = nearestRoadPoint(w.pos.x + Math.cos(a) * 40, w.pos.z + Math.sin(a) * 40);
      if (!r) continue;
      // step off the road onto the footpath
      for (let o = 6; o <= 12 && !spot; o += 1) {
        const side = r.axis === 'v' ? { x: r.x + o, z: r.z } : { x: r.x, z: r.z + o };
        const ra = roadAt(side.x, side.z);
        if (ra && ra.kind === 'walk' && groundHeight(side.x, side.z) > 0.6) spot = side;
      }
    }
    if (!spot) spot = g.findSpawn(true);
    g.activities.teleport(spot.x, spot.z, groundHeight(spot.x, spot.z) + 0.3);
  }
}
