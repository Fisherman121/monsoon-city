// Small businesses you can buy with your earnings. Each one makes money by
// the hour, even while you're away, up to a full day's takings (8 hours),
// and you collect it from the phone.
import * as THREE from 'three';
import { el } from './ui.js';
import { saveGame } from './save.js';
import { Builder } from './geom.js';
import { makePerson, animatePerson } from './models.js';
import { SPAWN, groundHeight } from '../../shared/world.js';
import { support } from './physics.js';
import { cartMesh } from './traffic.js';

export const BUSINESSES = [
  { id: 'chai', name: 'Chai tapri', price: 8000, rate: 600, desc: 'A corner tea stall. Steady trade from dawn till late.' },
  { id: 'vada', name: 'Vada pav cart', price: 18000, rate: 1200, desc: 'Fast food for the station crowd.' },
  { id: 'autos', name: 'Auto fleet', price: 45000, rate: 2600, desc: 'Three autos on daily rent to drivers.' },
  { id: 'kirana', name: 'Kirana store', price: 90000, rate: 4800, desc: 'The neighbourhood grocery. Everyone needs something.' },
  { id: 'cinema', name: 'Single-screen cinema', price: 200000, rate: 10000, desc: 'Three shows a day and a full house on Fridays.' },
];

const CAP_H = 8;
const d0 = (g) => (g.save.home ? 'Your tapri is set up beside your front door.' : 'Your tapri is set up in Taramandi Market, near where you started. Rent a room and it moves next to your door.');

export class Business {
  constructor(game) {
    this.game = game;
    game.save.biz = game.save.biz || {};
  }

  // your chai tapri, standing in the street with your name on it
  placeStall() {
    const g = this.game;
    if (this.stall) {
      g.scene.remove(this.stall);
      this.stall = null;
    }
    if (!g.save.biz.chai) return;
    // in the open circle round the market banyan, facing the tree
    const mx = Math.floor((SPAWN.x + 3072) / 128) * 128 - 3072 + 64, mz = Math.floor((SPAWN.z + 3072) / 128) * 128 - 3072 + 64;
    let x = mx + 5, z = mz - 9, yaw = Math.atan2(mx - x, mz - z);
    const d = g.activities && g.activities.homeDoor();
    if (d) {
      // beside your front door, facing the street
      x = d.x + Math.cos(d.yaw) * 3.2;
      z = d.z - Math.sin(d.yaw) * 3.2;
      yaw = d.yaw;
    }
    const y = support(x, z, groundHeight(x, z) + 1);
    const grp = new THREE.Group();
    const b = new Builder(false);
    b.box(0, 0, 0, 2.2, 0.95, 1.1, '#8a5a34');
    b.box(0, 0.95, 0, 2.3, 0.06, 1.2, '#6b4423');
    for (const [dx, dz] of [[-1.05, -0.5], [1.05, -0.5], [-1.05, 0.5], [1.05, 0.5]]) b.box(dx, 0, dz, 0.07, 2.3, 0.07, '#555');
    b.box(0, 2.3, 0, 2.6, 0.08, 1.6, '#f2b134');
    b.box(-0.6, 1.01, 0.1, 0.34, 0.4, 0.34, '#b0b0b0'); // the kettle
    b.box(-0.6, 1.41, 0.1, 0.1, 0.1, 0.1, '#333');
    for (let i = 0; i < 4; i++) b.box(0.15 + i * 0.22, 1.01, 0.25, 0.1, 0.16, 0.1, '#f4f1ea'); // glasses
    b.box(1.6, 0, 0.2, 0.9, 0.45, 0.35, '#4b2e1a'); // bench
    const m = new THREE.Mesh(b.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    grp.add(m);
    // the name board
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const cx = c.getContext('2d');
    cx.fillStyle = '#c0392b';
    cx.fillRect(0, 0, 256, 64);
    cx.fillStyle = '#ffd60a';
    cx.font = '28px Bungee, Impact, sans-serif';
    cx.textAlign = 'center';
    cx.textBaseline = 'middle';
    const name = (g.save.name || 'Your').slice(0, 12);
    cx.fillText(`${name}'s Chai`.toUpperCase(), 128, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.58), new THREE.MeshBasicMaterial({ map: tex }));
    board.position.set(0, 2.65, 0.6);
    grp.add(board);
    // a regular on the bench with a glass of chai
    const regular = makePerson({ shirt: '#5d8aa8', pants: '#3e2723' });
    regular.position.set(1.6, 0.05, 0.6);
    regular.rotation.y = Math.PI;
    animatePerson(regular, 'sit', 0, 1);
    grp.add(regular);
    const vendor = makePerson({ shirt: '#ecf0f1', pants: '#5d4037', still: true });
    vendor.position.set(0, 0, -0.95);
    grp.add(vendor);
    // a vada pav cart parked beside it once you own one
    if (g.save.biz.vada) {
      const cart = cartMesh(1);
      cart.position.set(-3.2, 0, 0.2);
      cart.rotation.y = Math.PI / 2;
      grp.add(cart);
      const cook = makePerson({ shirt: '#f1c40f', pants: '#2d3436', still: true });
      cook.position.set(-3.2, 0, -0.9);
      grp.add(cook);
    }
    grp.position.set(x, y, z);
    grp.rotation.y = yaw;
    g.scene.add(grp);
    this.stall = grp;
  }

  interaction(p) {
    if (!this.stall) return null;
    const s = this.stall.position;
    if (Math.hypot(p.x - s.x, p.z - s.z) > 3.4) return null;
    const t = this.total();
    return { label: t >= 1 ? `Your chai tapri: collect ₹${t.toLocaleString('en-IN')}` : 'Your chai tapri: have a cutting chai', use: () => {
      if (this.total() >= 1) this.collect();
      else {
        this.game.ui.toast('On the house, boss. A cutting chai: faster running and a full turbo for 90 seconds.', 'good', 3500);
        this.game.activities.buffT = 90;
      }
    } };
  }

  owned() {
    return BUSINESSES.filter((b) => this.game.save.biz[b.id]);
  }

  // money waiting at one business
  pending(b, now = Date.now()) {
    const st = this.game.save.biz[b.id];
    if (!st) return 0;
    const h = Math.min(CAP_H, Math.max(0, (now - st.last) / 3600e3));
    return Math.floor(b.rate * h);
  }

  total() {
    return this.owned().reduce((a, b) => a + this.pending(b), 0);
  }

  // on coming back: tell them what's waiting
  greet() {
    const t = this.total();
    if (t >= 100) this.game.ui.toast(`Your businesses took ₹${t.toLocaleString('en-IN')} while you were away. Collect it from the phone, Garage tab.`, 'money', 6000);
  }

  collect() {
    const g = this.game;
    const now = Date.now();
    let sum = 0;
    for (const b of this.owned()) {
      sum += this.pending(b, now);
      g.save.biz[b.id].last = now;
    }
    if (sum > 0) {
      g.addMoney(sum, 'from your businesses');
      g.activities.xp(Math.min(200, Math.round(sum / 50)), 'Business');
    }
    saveGame(g.save, true);
    g.ui.refreshPhone();
  }

  buy(b) {
    const g = this.game;
    if (g.save.money < b.price || g.save.biz[b.id]) return;
    g.addMoney(-b.price);
    g.save.biz[b.id] = { last: Date.now(), since: Date.now() };
    saveGame(g.save, true);
    g.sound.play('cash');
    g.ui.toast(`You bought the ${b.name}. It makes ₹${b.rate.toLocaleString('en-IN')} an hour, even while you're away.`, 'good', 5000);
    g.activities.xp(100, 'New business');
    if (b.id === 'vada') this.placeStall();
    if (b.id === 'chai') {
      this.placeStall();
      g.ui.toast(d0(g), 'good', 5000);
    }
    g.ui.refreshPhone();
  }

  page(body) {
    const g = this.game;
    const s = g.save;
    const card = el('div', { class: 'card' });
    const t = this.total();
    const head = el('div', { class: 'row' }, el('h3', {}, 'Businesses'));
    if (this.owned().length) head.append(el('button', { class: 'btn', disabled: t < 1, onclick: () => this.collect() }, t >= 1 ? `Collect ₹${t.toLocaleString('en-IN')}` : 'Nothing yet'));
    card.append(head, el('p', { class: 'small' }, `Each one earns by the hour, even when you're offline, and holds up to ${CAP_H} hours of takings until you collect.`));
    for (const b of BUSINESSES) {
      const own = !!s.biz[b.id];
      const row = el('div', { class: 'row', style: 'margin-top:8px' },
        el('span', {}, `${b.name} · ₹${b.rate.toLocaleString('en-IN')}/h`),
        own
          ? el('span', { class: 'small' }, `₹${this.pending(b).toLocaleString('en-IN')} waiting`)
          : el('button', { class: 'btn alt', disabled: s.money < b.price, onclick: () => this.buy(b) }, `Buy ₹${b.price.toLocaleString('en-IN')}`));
      card.append(row, el('p', { class: 'small', style: 'margin:2px 0 0' }, b.desc));
    }
    body.append(card);
  }
}
