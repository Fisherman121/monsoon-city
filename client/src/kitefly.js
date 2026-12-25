// Fly your own kite from a rooftop on a dry day and cut the other kites in
// the sky (the neighbours' kites from skylife). Steer with the move stick:
// left and right swing it across the wind, up and down let out or pull in
// string. Touch another kite and the strings cross: kaat diya!
import * as THREE from 'three';
import { groundHeight } from '../../shared/world.js';

const WIND = new THREE.Vector3(1, 0, 0.25).normalize();

export class KiteFly {
  constructor(game) {
    this.game = game;
    this.active = false;
    const kg = new THREE.BufferGeometry();
    const v = [0, 0.9, 0, -0.65, 0, 0, 0, -0.9, 0, 0, 0.9, 0, 0, -0.9, 0, 0.65, 0, 0, 0, -0.9, 0, -0.18, -1.5, 0, 0.18, -1.5, 0];
    kg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    this.kite = new THREE.Mesh(kg, new THREE.MeshBasicMaterial({ color: '#ffd60a', side: THREE.DoubleSide }));
    this.kite.scale.setScalar(2.4);
    this.kite.visible = false;
    this.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: '#ffffff' }));
    this.line.frustumCulled = false;
    this.line.visible = false;
    game.scene.add(this.kite, this.line);
    // rival kites from the neighbouring roofs
    this.rivals = [];
    const cols = ['#e63946', '#8338ec', '#fb5607', '#2a9d8f'];
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(kg, new THREE.MeshBasicMaterial({ color: cols[i], side: THREE.DoubleSide }));
      m.scale.setScalar(2.4);
      m.visible = false;
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: '#d8d2c4', transparent: true, opacity: 0.6 }));
      l.frustumCulled = false;
      l.visible = false;
      game.scene.add(m, l);
      this.rivals.push({ m, l, ang: 0, len: 30, ph: i * 2.1, down: 0 });
    }
  }

  placeRival(r) {
    r.ang = (Math.random() * 2 - 1) * 0.9;
    r.len = 22 + Math.random() * 28;
    r.down = 0;
    r.m.visible = r.l.visible = true;
  }

  // can you fly one here and now?
  canFly() {
    const g = this.game;
    if (this.active || g.driving || g.riding || !g.walker.onGround) return false;
    const p = g.walker.pos;
    if (p.y - groundHeight(p.x, p.z) < 5) return false;
    return g.env.night < 0.35 && g.env.state.rain < 0.15;
  }

  start() {
    const g = this.game;
    if (g.save.money < 20) return g.ui.toast('Not enough money.', 'warn');
    g.addMoney(-20);
    this.active = true;
    this.ang = 0; // across the wind
    this.len = 22; // string let out
    this.h = 14;
    this.cuts = 0;
    this.looked = false;
    this.at = { x: g.walker.pos.x, z: g.walker.pos.z };
    this.t = 0;
    this.kite.visible = this.line.visible = true;
    for (const r of this.rivals) this.placeRival(r);
    this.kite.material.color.set(['#ffd60a', '#ff006e', '#3a86ff', '#06d6a0'][Math.floor(Math.random() * 4)]);
    g.ui.toast('Steer your kite with the move stick: sideways across the wind, up and down to let out or pull in string. Touch another kite to cut it. Use or Jump to wind in.', '', 6500);
    g.sound.play('pickup');
  }

  stop(reason) {
    const g = this.game;
    this.active = false;
    this.kite.visible = this.line.visible = false;
    for (const r of this.rivals) r.m.visible = r.l.visible = false;
    if (reason === 'cut') g.ui.toast('Your string snapped on a rooftop wire. The kite drifts off over the city.', 'warn', 3000);
    else if (this.cuts) g.ui.toast(`You wound in your kite. ${this.cuts} kite${this.cuts > 1 ? 's' : ''} cut today.`, 'good', 3000);
  }

  objective() {
    if (!this.active) return null;
    return { title: `Kite flying · ${this.cuts} cut`, text: 'Touch another kite with yours to cut it. Use or Jump winds it in.' };
  }

  // move input steers; returns true while flying so walking is held still
  update(dt, inp, act) {
    if (!this.active) return false;
    const g = this.game;
    // off the roof (a teleport, a fall, a ride) ends it
    const wp = g.walker.pos;
    if (!this.canFlyWeather() || g.riding || Math.hypot(wp.x - this.at.x, wp.z - this.at.z) > 4 || wp.y - groundHeight(wp.x, wp.z) < 4) {
      this.stop();
      return false;
    }
    if (act.jump || act.enter) {
      this.stop();
      return false;
    }
    this.t += dt;
    this.ang = Math.max(-1.1, Math.min(1.1, this.ang + inp.move.x * dt * 1.3));
    this.len = Math.max(10, Math.min(55, this.len + inp.move.y * dt * 12));
    const p = g.walker.pos;
    const t = performance.now() / 1000;
    // out along the wind, swung across it by the angle, rising with string length
    const cs = Math.cos(this.ang), sn = Math.sin(this.ang);
    const dx = WIND.x * cs - WIND.z * sn, dz = WIND.z * cs + WIND.x * sn;
    const rise = this.len * (0.62 - Math.abs(this.ang) * 0.22);
    const kx = p.x + dx * this.len * 0.78 + Math.sin(t * 1.7) * 0.6;
    const kz = p.z + dz * this.len * 0.78;
    const ky = p.y + 2 + rise + Math.sin(t * 1.3) * 0.8;
    this.kite.position.set(kx, ky, kz);
    this.kite.rotation.set(Math.sin(t * 2.1) * 0.2, Math.atan2(dx, dz), this.ang * 0.6 + Math.sin(t * 1.6) * 0.25);
    // look up at it when it first goes up
    if (!this.looked) {
      this.looked = true;
      g.cam.yaw = Math.atan2(kx - p.x, kz - p.z);
      g.cam.pitch = -0.3;
    }
    const pos = this.line.geometry.attributes.position;
    pos.setXYZ(0, p.x, p.y + 1.3, p.z);
    pos.setXYZ(1, kx, ky - 1, kz);
    pos.needsUpdate = true;
    // face the kite
    g.walker.yaw = Math.atan2(kx - p.x, kz - p.z);
    // the neighbours' kites drift about in the same wind
    for (const r of this.rivals) {
      if (r.down > 0) {
        // a cut kite flutters down and away, then someone launches a new one
        r.down -= dt;
        r.m.position.addScaledVector(WIND, dt * 6);
        r.m.position.y -= dt * 4;
        r.m.rotation.z += dt * 3;
        if (r.down <= 0) this.placeRival(r);
        continue;
      }
      const ra = r.ang + Math.sin(t * 0.4 + r.ph) * 0.35;
      const c2 = Math.cos(ra), s2 = Math.sin(ra);
      const rx = WIND.x * c2 - WIND.z * s2, rz = WIND.z * c2 + WIND.x * s2;
      const L = r.len + Math.sin(t * 0.6 + r.ph) * 5;
      const x = p.x + rx * L * 0.8, z = p.z + rz * L * 0.8, y = p.y + 2 + L * 0.55 + Math.sin(t * 1.2 + r.ph) * 1.2;
      r.m.position.set(x, y, z);
      r.m.rotation.set(0, Math.atan2(rx, rz), Math.sin(t * 1.5 + r.ph) * 0.3);
      // their string runs back to a roof off to the side
      const lp = r.l.geometry.attributes.position;
      lp.setXYZ(0, p.x - rz * 35 * Math.sign(ra || 1), p.y, p.z + rx * 35 * Math.sign(ra || 1));
      lp.setXYZ(1, x, y - 1, z);
      lp.needsUpdate = true;
      if (Math.hypot(x - kx, y - ky, z - kz) < 3.2) {
        r.down = 4;
        r.l.visible = false;
        this.cutOne();
      }
    }
    // cutting other kites
    const sky = g.skylife;
    if (sky && sky.kitePos) {
      for (const k of sky.kitePos) {
        if (Math.hypot(k.x - kx, k.y - ky, k.z - kz) < 3.2) {
          sky.cut(k.spot);
          this.cutOne();
        }
      }
    }
    return true;
  }

  cutOne() {
    const g = this.game;
    this.cuts++;
    g.ui.center('KAAT DIYA!', 1200);
    g.sound.play('whoosh');
    g.addMoney(60, 'for cutting a kite');
    g.activities.xp(25, 'Kite cut');
    g.activities.bump('kite');
    g.save.stats.kitesCut = (g.save.stats.kitesCut || 0) + 1;
  }

  canFlyWeather() {
    const g = this.game;
    return g.env.night < 0.35 && g.env.state.rain < 0.15 && !g.driving;
  }
}
