// Everything to do: XP and levels, daily challenges, interactive places,
// jobs, races, rooftop runs, shells, viewpoints and the server's live rounds.
import * as THREE from 'three';
import {
  genChunk, chunkOf, NCH, SHOP_NAMES, STATIONS, LANDMARKS, groundHeight, nearestRoadPoint, roadAt, DISTRICTS,
  chunkInfo, terrainHeight, hash01, HALF, lineCoord, CHUNK,
} from '../../shared/world.js';
import { SHELLS, VIEWPOINTS, RACES, ROOF_RUNS, RELIEF_CAMP, ISLAND, TALLEST, STUNTS, RAMP } from '../../shared/places.js';
import { levelFromXp, rankName, ROUND_TYPES } from '../../shared/protocol.js';
import { VEHICLES, makePerson, animatePerson, SKIN_TONES, HAIR, HATS } from './models.js';
import { saveGame } from './save.js';
import { BADGES } from './badges.js';
import { el } from './ui.js';
import { support } from './physics.js';

const FOOD = /Sweets|Chai|Bakery|Dosa|Vada|Thali|Kulfi|Bhel|Lunch|Coffee|Coconut|Fry|Fish|Fruits|Spices/;
const CLOTHES = /Textiles|Tailors|Rain Coat|Umbrella|Laundry|Beauty/;
const PAINT = /Paints|Hardware|Electricals|Cycles/;

const DAILY_POOL = [
  { id: 'deliver', text: 'Finish 3 deliveries', goal: 3 },
  { id: 'fare', text: 'Drop off 2 passengers', goal: 2 },
  { id: 'shell', text: 'Find 2 shells', goal: 2 },
  { id: 'air', text: 'Spend 4 seconds in the air in a vehicle', goal: 4 },
  { id: 'train', text: 'Ride the train one stop', goal: 1 },
  { id: 'round', text: 'Play 2 live rounds', goal: 2 },
  { id: 'drift', text: 'Drift for 300 metres', goal: 300 },
  { id: 'race', text: 'Finish a street race', goal: 1 },
  { id: 'roof', text: 'Finish a rooftop run', goal: 1 },
  { id: 'snack', text: 'Buy a snack from a shop', goal: 1 },
  { id: 'explore', text: 'Discover 6 new areas', goal: 6 },
  { id: 'wave', text: 'Wave at another player', goal: 1 },
  { id: 'fish', text: 'Catch 3 fish', goal: 3 },
  { id: 'cricket', text: 'Score 12 runs at gully cricket', goal: 12 },
  { id: 'goal', text: 'Score a goal on Lal Maidan', goal: 1 },
  { id: 'talk', text: 'Chat with 3 people around town', goal: 3 },
  { id: 'dog', text: 'Make friends with a street dog', goal: 1 },
  { id: 'nearmiss', text: 'Pull off 8 near misses in traffic', goal: 8 },
  { id: 'kite', text: 'Cut 3 kites from a rooftop', goal: 3 },
];

export const UNLOCKS = [
  { lvl: 2, kind: 'umbrella', value: '#c0392b', name: 'Red umbrella' },
  { lvl: 3, kind: 'horn', value: 'tune', name: 'Musical horn' },
  { lvl: 4, kind: 'umbrella', value: '#f1c40f', name: 'Sunflower umbrella' },
  { lvl: 6, kind: 'paint', value: '#ff7eb6', name: 'Candy pink paint' },
  { lvl: 8, kind: 'trail', value: '#2ec4b6', name: 'Teal turbo trail' },
  { lvl: 10, kind: 'umbrella', value: '#8e44ad', name: 'Violet umbrella' },
  { lvl: 12, kind: 'paint', value: '#39ff88', name: 'Neon green paint' },
  { lvl: 15, kind: 'trail', value: '#f4a259', name: 'Marigold turbo trail' },
  { lvl: 20, kind: 'paint', value: '#d4af37', name: 'Gold paint' },
  { lvl: 25, kind: 'umbrella', value: '#d4af37', name: 'Golden umbrella' },
  { lvl: 30, kind: 'trail', value: '#ff3b3b', name: 'Monsoon red trail' },
];

function dayKey(ms) {
  return new Date(ms + 5.5 * 3600e3).toISOString().slice(0, 10); // days roll over at midnight IST
}

export class Activities {
  constructor(game) {
    this.game = game;
    const s = game.save;
    s.xp = s.xp || 0;
    s.daily = s.daily || {};
    this.job = null; // current job
    this.round = null; // live round from the server
    this.board = [];
    this.beacons = new Map();
    this.buffT = 0;
    this.shellMeshes = new Map();
    this.interactCache = null;
    this.ensureDaily();
    this.makeShellModel();
    this.airTotal = 0;
    this.driftAcc = 0;
    this.carryMesh = null;
  }

  // ------------------------------------------------------------ xp & levels
  totalXp() {
    return this.game.save.xp || 0;
  }
  level() {
    return levelFromXp(this.totalXp()).level;
  }
  // a quiet moment at a roadside shrine: a little extra XP for a while
  ringBell(pr) {
    const g = this.game;
    g.sound.play('temple');
    this.bump('bell');
    const now = performance.now();
    if ((this.blessUntil || 0) > now) {
      g.ui.toast('The bell rings out over the market.', '', 2200);
      return;
    }
    if ((this.blessCd || 0) > now) {
      g.ui.toast('The bell rings out over the market.', '', 2200);
      return;
    }
    this.blessUntil = now + 5 * 60e3;
    this.blessCd = now + 15 * 60e3;
    g.ui.toast('You feel lucky: 20% extra XP for the next 5 minutes.', 'good', 4500);
  }

  xp(n, why) {
    if ((this.blessUntil || 0) > performance.now()) n *= 1.2;
    const s = this.game.save;
    const before = this.level();
    s.xp = (s.xp || 0) + Math.round(n);
    const after = this.level();
    this.game.net.send({ t: 'xp', n: Math.round(n), why: why || '' });
    if (after > before) {
      this.game.sound.play('level');
      this.game.ui.center(`Level ${after}!`, 2500);
      const unlocked = UNLOCKS.filter((u) => u.lvl > before && u.lvl <= after);
      this.game.ui.toast(`You're now level ${after}: ${rankName(after)}.${unlocked.length ? ' Unlocked: ' + unlocked.map((u) => u.name).join(', ') + '.' : ''}`, 'good', 6000);
      this.game.net.send({ t: 'lvl', lvl: after });
      if (unlocked.some((u) => u.kind === 'umbrella')) this.rebuildPerson();
    }
    saveGame(s);
  }

  // ------------------------------------------------------------ daily challenges
  ensureDaily() {
    const s = this.game.save;
    const key = dayKey(Date.now());
    if (s.daily.key !== key) {
      const seed = Number(key.replace(/-/g, ''));
      const pool = [...DAILY_POOL];
      const picks = [];
      for (let i = 0; i < 3; i++) picks.push(pool.splice(Math.floor(hash01(seed, i) * pool.length), 1)[0].id);
      s.daily = { key, ids: picks, prog: {}, done: [] };
      saveGame(s);
    }
  }
  // coming back day after day pays a little more each day, up to a week
  visitStreak() {
    const g = this.game;
    const s = g.save;
    const today = dayKey(Date.now());
    const v = (s.visit = s.visit || { key: '', streak: 0, best: 0 });
    if (v.key === today) return;
    const first = !v.key;
    const yesterday = dayKey(Date.now() - 864e5);
    v.streak = v.key === yesterday ? v.streak + 1 : 1;
    v.best = Math.max(v.best || 0, v.streak);
    v.key = today;
    const day = Math.min(v.streak, 7);
    const cash = 150 * day;
    g.addMoney(cash, 'daily visit');
    this.xp(20 * day, 'Daily visit');
    g.ui.toast(v.streak > 1 ? `Day ${v.streak} in a row in Monsoon City: ₹${cash}` : first ? `Daily reward: ₹${cash}. Come back tomorrow for ₹${cash * 2}.` : `Welcome back: ₹${cash} for today’s visit. Come back tomorrow for more.`, 'good', 5000);
    saveGame(s, true);
  }
  bump(id, n = 1) {
    if (this.game.stories) this.game.stories.onBump(id, n);
    const tr = (this.game.save.tried = this.game.save.tried || {});
    if (!tr[id]) {
      tr[id] = 1;
      saveGame(this.game.save);
    }
    this.ensureDaily();
    const d = this.game.save.daily;
    if (!d.ids.includes(id) || d.done.includes(id)) return;
    d.prog[id] = (d.prog[id] || 0) + n;
    const def = DAILY_POOL.find((x) => x.id === id);
    if (d.prog[id] >= def.goal) {
      d.done.push(id);
      this.game.ui.toast(`Daily challenge done: ${def.text}!`, 'good', 5000);
      this.game.sound.play('win');
      this.xp(150, 'Daily challenge');
      this.game.addMoney(500, 'challenge bonus');
    }
    saveGame(this.game.save);
  }

  // ------------------------------------------------------------ 3D markers
  beacon(id, x, z, color = '#f4a259', y = null, h = 60) {
    let b = this.beacons.get(id);
    if (!b) {
      const geo = new THREE.CylinderGeometry(2.2, 2.2, h, 16, 1, true);
      geo.translate(0, h / 2, 0);
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
      b = new THREE.Mesh(geo, mat);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.25, 6, 24), new THREE.MeshBasicMaterial({ color }));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.4;
      b.add(ring);
      this.game.scene.add(b);
      this.beacons.set(id, b);
    }
    b.position.set(x, y !== null ? y : groundHeight(x, z), z);
    b.material.color.set(color);
    return b;
  }
  clearBeacon(id) {
    const b = this.beacons.get(id);
    if (b) {
      this.game.scene.remove(b);
      b.traverse((o) => o.geometry && o.geometry.dispose());
      this.beacons.delete(id);
    }
  }
  clearAllBeacons(prefix = '') {
    for (const id of [...this.beacons.keys()]) if (id.startsWith(prefix)) this.clearBeacon(id);
  }

  makeShellModel() {
    const g = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.9, 7, 1), new THREE.MeshLambertMaterial({ color: '#ffd27a', emissive: '#a06a10', emissiveIntensity: 0.6, flatShading: true }));
    shell.rotation.z = Math.PI / 2;
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 8), new THREE.MeshBasicMaterial({ color: '#fff1b8', transparent: true, opacity: 0.25, depthWrite: false }));
    g.add(shell, glow);
    this.shellProto = g;
  }

  // ------------------------------------------------------------ interactions
  nearbyInteraction() {
    const g = this.game;
    const p = g.focus;
    // live round claims are automatic, jobs first
    if (this.job && this.job.interact) {
      const it = this.job.interact(p);
      if (it) return it;
    }
    const tr = g.trains.interaction(p);
    if (tr) return tr;
    const sto = g.stories && g.stories.interaction(p);
    if (sto) return sto;
    const lf = g.life && g.life.interaction(p);
    if (lf) return lf;
    const hk = g.traffic && g.traffic.interaction(p);
    if (hk) return hk;
    const tap = g.business && g.business.interaction(p);
    if (tap) return tap;
    // buildings close by
    const cx = chunkOf(p.x), cz = chunkOf(p.z);
    let best = null, bd = 3.2;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const a = cx + i, b = cz + j;
        if (a < 0 || b < 0 || a >= NCH || b >= NCH) continue;
        const c = genChunk(a, b);
        for (const bl of c.buildings) {
          const dx = Math.max(Math.abs(p.x - bl.x) - bl.w / 2, 0);
          const dz = Math.max(Math.abs(p.z - bl.z) - bl.d / 2, 0);
          const d = Math.hypot(dx, dz);
          if (d < bd) {
            const onRoof = p.y > bl.top - 0.5 && d < 0.01;
            const atBase = Math.abs(p.y - bl.ground) < 2.5;
            if (onRoof && (bl.style === 'glass' || bl.style === 'tower' || bl.style === 'lighthouse' || bl.style === 'clocktower')) {
              best = { b: bl, kind: 'down' };
              bd = d;
            } else if (atBase && d > 0.01) {
              best = { b: bl, kind: 'base' };
              bd = d;
            }
          }
        }
        for (const pr of c.props) {
          if (pr.t !== 'busstop' && pr.t !== 'stall' && pr.t !== 'atm' && pr.t !== 'shrine') continue;
          const d = Math.hypot(p.x - pr.x, p.z - pr.z);
          if (d < 3.5 && d < bd + 1) {
            best = { prop: pr, kind: pr.t };
            bd = d;
          }
        }
      }
    // fishing from the shore, a jetty or the creek bank
    if (!g.driving && g.walker.onGround && g.walker.mode === 'walk' && !best) {
      const w = g.walker;
      const fx = Math.sin(w.yaw), fz = Math.cos(w.yaw);
      const water = g.env.state.water;
      const ax = p.x + fx * 2.5, az = p.z + fz * 2.5;
      if (water - terrainHeight(ax, az) > 0.8 && water - terrainHeight(p.x, p.z) < 0.3) {
        if (this.fishing) return this.fishing.prompt();
        return { label: 'Cast a fishing line', use: () => this.startFishing() };
      }
    }
    // flying a kite from a rooftop on a dry day
    if (!best && g.kitefly && g.kitefly.canFly()) return { label: 'Fly a kite (₹20)', use: () => g.kitefly.start() };
    // landmarks
    const wh = LANDMARKS.wheel;
    if (Math.hypot(p.x - wh.x, p.z - wh.z) < 9) return { label: 'Ride the Big Wheel (₹50)', use: () => this.rideWheel() };
    if (!best) return null;
    if (best.kind === 'down') return { label: 'Take the stairs down', use: () => this.teleport(best.b.x + best.b.w / 2 + 2, best.b.z, null) };
    if (best.kind === 'busstop') return { label: 'Take the bus (₹30)', use: () => this.busMenu() };
    if (best.kind === 'stall') return { label: 'Buy a snack (₹20)', use: () => this.snack('Street stall') };
    if (best.kind === 'atm') return { label: 'Use the ATM', use: () => this.atm() };
    if (best.kind === 'shrine') return { label: 'Ring the shrine bell', use: () => this.ringBell(best.prop) };
    const b = best.b;
    if (b.style === 'glass' || b.style === 'tower') return { label: 'Take the lift to the roof', use: () => this.lift(b) };
    if (b.style === 'lighthouse') return { label: 'Climb the lighthouse', use: () => this.teleport(b.x + 2.6, b.z, b.top + 0.05) };
    if (b.style === 'clocktower') return { label: 'Climb the clock tower', use: () => this.teleport(b.x + 4.2, b.z, b.top + 0.05) };
    if (b.shop !== undefined && b.shop >= 0) {
      const name = SHOP_NAMES[b.shop];
      if (FOOD.test(name)) return { label: `${name}: buy a snack (₹30)`, use: () => this.snack(name) };
      if (CLOTHES.test(name)) return { label: `${name}: change your look`, use: () => this.wardrobe(name) };
      if (PAINT.test(name)) return { label: `${name}: browse`, use: () => this.browse(name, b) };
      return { label: `${name}: browse`, use: () => this.browse(name, b) };
    }
    if (b.style === 'apartment' || b.style === 'old' || b.style === 'bungalow' || b.style === 'hut') {
      const h = g.save.home;
      if (h && Math.abs(h.x - b.x) < 0.5 && Math.abs(h.z - b.z) < 0.5) return { label: 'Your home', use: () => this.homeMenu(b) };
      return { label: h ? 'Knock on the door' : 'Knock, or ask about a room', use: () => (h ? this.knock(b) : this.homeMenu(b)) };
    }
    return null;
  }

  teleport(x, z, y, platform = false) {
    const g = this.game;
    g.emoteT = 0;
    // jumping across the map calls the chase off, with no reward for it
    if (g.chase && g.chase.active) g.chase.end('quiet');
    const fade = document.getElementById('fade');
    fade.style.opacity = '1';
    setTimeout(() => {
      const w = g.walker;
      w.pos.x = x;
      w.pos.z = z;
      w.pos.y = y !== null && y !== undefined ? y : support(x, z, 500);
      w.vel = { x: 0, y: 0, z: 0 };
      w.platformY = platform ? w.pos.y : null;
      fade.style.opacity = '0';
      this.checkViewpoints(true);
    }, 350);
  }

  lift(b) {
    this.game.sound.play('bell');
    this.teleport(b.x, b.z, b.top + 0.05);
    this.game.ui.toast('Top floor. Hold Jump while falling to open your umbrella and glide.', '', 5000);
  }

  snack(name) {
    const g = this.game;
    if (g.save.money < 30) {
      g.ui.toast('Not enough money.', 'warn');
      return;
    }
    g.addMoney(-30);
    // each kind of shop has its own speciality; street stalls sell whatever's hot
    const SPECIAL = [[/Sweets/, 'plate of jalebi'], [/Chai/, 'cutting chai'], [/Bakery/, 'bag of khari biscuits'], [/Dosa/, 'masala dosa'], [/Vada/, 'vada pav'], [/Thali/, 'full thali'], [/Kulfi/, 'malai kulfi'], [/Bhel/, 'bhel puri'], [/Lunch/, 'fish thali'], [/Coffee/, 'filter coffee'], [/Coconut/, 'coconut water'], [/Fry/, 'bombil fry'], [/Fish/, 'fried pomfret'], [/Fruits/, 'cut mango'], [/Spices/, 'paper cone of masala chana']];
    const street = ['samosa', 'plate of pav bhaji', 'roasted bhutta', 'plate of pani puri', 'glass of sugarcane juice'];
    const sp = SPECIAL.find(([re]) => re.test(name));
    const t = sp ? sp[1] : street[Math.floor(Math.random() * street.length)];
    const tastes = (g.save.tastes = g.save.tastes || []);
    const fresh = !tastes.includes(t);
    if (fresh) tastes.push(t);
    const all = SPECIAL.length + street.length;
    g.ui.toast(`${name}: ${/^[aeiou]/.test(t) ? 'an' : 'a'} ${t}.${fresh ? ` New taste (${tastes.length} of ${all})!` : ''} Faster running and a full turbo for 90 seconds.`, 'good', 5000);
    if (fresh) this.xp(20, 'New taste');
    this.buffT = 90;
    if (g.driving) g.driving.veh.boost = 1;
    this.bump('snack');
    g.sound.play('pickup');
  }

  // the clothes shop: a shirt colour and something for your head
  wardrobe(name) {
    const g = this.game;
    const colors = ['#2e86de', '#e74c3c', '#27ae60', '#f39c12', '#8e44ad', '#16a085', '#e84393', '#f1c40f', '#ecf0f1', '#2d3436', '#ff7eb6', '#00b894'];
    g.ui.togglePhone(true);
    g.ui.showTab('garage');
    const body = document.getElementById('phone-body');
    const draw = () => {
      body.innerHTML = '';
      body.append(el('p', { class: 'small' }, `${name}. Shirts are free to try, hats ₹150 each and yours to keep. Other players see your look the next time you join.`));
      const sw = el('div', { class: 'swatches' });
      for (const c of colors) sw.append(el('button', { class: 'swatch' + (g.save.shirt === c ? ' on' : ''), style: `background:${c};width:28px;height:28px`, onclick: () => {
        g.save.shirt = c;
        saveGame(g.save);
        this.rebuildPerson();
        draw();
      } }));
      body.append(el('div', { class: 'card' }, el('h3', {}, 'Shirt'), sw));
      const hats = el('div', { class: 'card' }, el('h3', {}, 'Headwear'));
      const owned = (g.save.hats = g.save.hats || [0]);
      HATS.forEach((h, i) => {
        const have = owned.includes(i);
        const on = (g.save.hat || 0) === i;
        hats.append(el('div', { class: 'row', style: 'margin-top:6px' }, el('span', {}, h), el('button', { class: on ? 'btn' : 'btn alt', disabled: on || (!have && g.save.money < 150), onclick: () => {
          if (!have) {
            if (g.save.money < 150) return;
            g.addMoney(-150);
            owned.push(i);
          }
          g.save.hat = i;
          saveGame(g.save, true);
          this.rebuildPerson();
          g.sound.play('pickup');
          draw();
        } }, on ? 'Wearing' : have ? 'Wear' : 'Buy ₹150')));
      });
      body.append(hats);
    };
    draw();
  }

  // rebuild the player's model (new shirt or umbrella colour)
  rebuildPerson() {
    const g = this.game;
    const old = g.person;
    if (!old || !old.parent) return;
    const parent = old.parent;
    const np = makePerson({ shirt: g.save.shirt, skin: old.userData.skin || SKIN_TONES[0], hair: old.userData.hair || HAIR[0], umbrella: this.umbrellaColor(), hat: g.save.hat || 0 });
    np.position.copy(old.position);
    np.rotation.copy(old.rotation);
    np.visible = old.visible;
    parent.remove(old);
    parent.add(np);
    g.person = np;
  }

  trailColor() {
    const lvl = this.level();
    const u = UNLOCKS.filter((x) => x.kind === 'trail' && x.lvl <= lvl).pop();
    return u ? u.value : null;
  }
  unlockedPaints() {
    const lvl = this.level();
    return UNLOCKS.filter((x) => x.kind === 'paint' && x.lvl <= lvl).map((x) => x.value);
  }
  musicalHorn() {
    return this.level() >= 3;
  }

  umbrellaColor() {
    const lvl = this.level();
    const u = UNLOCKS.filter((x) => x.kind === 'umbrella' && x.lvl <= lvl).pop();
    return u ? u.value : '#1b1b1b';
  }

  browse(name, b) {
    const g = this.game;
    const lines = [
      'The shopkeeper says the rain will stop "any minute now". It will not.',
      'A radio inside is playing cricket commentary. Someone is very unhappy about a dropped catch.',
      'The owner offers you a free sample and a long story about his nephew.',
      '"Card machine is not working, only cash," says the sign. It has said that since 2019.',
      'A cat is asleep on the counter and refuses to move.',
      'You get a discount for being "a regular". You have never been here before.',
    ];
    g.ui.toast(`${name}: ${lines[Math.floor(Math.random() * lines.length)]}`, '', 5500);
    // sometimes the shop has a parcel that needs delivering
    if (!this.job && Math.random() < 0.6) {
      g.ui.toast('They have a parcel that needs delivering. Open your phone (Jobs) or press E again to take it.', 'good', 5000);
      this.offer = { from: b, name };
    }
    if (this.offer && this.offer.from === b && this.offer.taken === false) this.startDelivery(b, name);
    if (this.offer) this.offer.taken = false;
  }

  knock(b) {
    const g = this.game;
    if (this.job && this.job.type === 'delivery' && this.job.stage === 'drop' && this.job.to === b) return;
    const replies = [
      'Nobody answers. A dog barks somewhere upstairs.',
      'An aunty opens the door, asks if you have eaten, and gives you a laddoo.',
      'A kid answers, stares at you, and closes the door again.',
      '"If it is about the water tank, talk to the society secretary."',
      'Someone shouts "Coming!" and never comes.',
    ];
    const i = Math.floor(Math.random() * replies.length);
    g.ui.toast(replies[i], '', 4500);
    if (i === 1) {
      this.buffT = Math.max(this.buffT, 30);
      g.sound.play('pickup');
    }
  }

  // renting a room: your own front door, where you start and can come back to
  homeMenu(b) {
    const g = this.game;
    const s = g.save;
    const mine = s.home && Math.abs(s.home.x - b.x) < 0.5 && Math.abs(s.home.z - b.z) < 0.5;
    g.ui.togglePhone(true);
    g.ui.showTab('jobs');
    const body = document.getElementById('phone-body');
    body.innerHTML = '';
    const close = () => g.ui.togglePhone(false);
    if (mine) {
      body.append(el('div', { class: 'card' }, el('h3', {}, 'Home'), el('p', {}, 'Your room. You start here when you come back to the city, and the phone can bring you home from anywhere.')));
      body.append(el('div', { class: 'card' }, el('div', { class: 'row' }, el('span', {}, 'Have some chai and rest a bit (a short speed boost)'), el('button', { class: 'btn', onclick: () => {
        close();
        this.buffT = Math.max(this.buffT || 0, 60);
        g.ui.toast('Fresh chai. You feel quick on your feet.', 'good');
        g.sound.play('pickup');
      } }, 'Rest'))));
      body.append(el('div', { class: 'card' }, el('div', { class: 'row' }, el('span', {}, 'Change your look'), el('button', { class: 'btn alt', onclick: () => {
        close();
        this.wardrobe('Home');
      } }, 'Wardrobe'))));
      return;
    }
    body.append(el('div', { class: 'card' }, el('div', { class: 'row' }, el('span', {}, 'Knock and see who answers'), el('button', { class: 'btn alt', onclick: () => {
      close();
      this.knock(b);
    } }, 'Knock'))));
    const price = b.style === 'bungalow' ? 12000 : b.style === 'hut' ? 3000 : 6000;
    body.append(el('div', { class: 'card' }, el('h3', {}, 'Room for rent'), el('p', {}, `The landlord shows you a room here for ₹${price.toLocaleString('en-IN')}, paid once. You start at this door when you come back, and the phone takes you home for free.${s.home ? ' It replaces your current home.' : ''}`),
      el('button', { class: 'btn', onclick: () => {
        if (s.money < price) return g.ui.toast('Not enough money yet. Jobs and rounds pay well.', 'warn');
        g.addMoney(-price, 'rent');
        s.home = { x: b.x, z: b.z, w: b.w, d: b.d, top: b.top };
        saveGame(s, true);
        close();
        this.homeMarker();
        if (g.business) g.business.placeStall();
        g.ui.toast('This is your home now. Welcome!', 'good', 5000);
        g.sound.play('win');
      } }, `Take it for ₹${price.toLocaleString('en-IN')}`)));
  }

  // where you step out of your front door
  homeDoor() {
    const h = this.game.save.home;
    if (!h) return null;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = h.x + dx * (h.w / 2 + 1.4), z = h.z + dz * (h.d / 2 + 1.4);
      const y = groundHeight(x, z);
      if (support(x, z, y + 1) - y < 0.4 && terrainHeight(x, z) > 0.2) return { x, z, y, yaw: Math.atan2(dx, dz) };
    }
    return { x: h.x + h.w / 2 + 1.4, z: h.z, y: groundHeight(h.x + h.w / 2 + 1.4, h.z), yaw: Math.PI / 2 };
  }

  goHome() {
    const g = this.game;
    const d = this.homeDoor();
    if (!d) return;
    if (g.driving) g.exitVehicle(true);
    if (g.riding) g.riding.leave();
    this.teleport(d.x, d.z, d.y + 0.05);
    g.ui.toast('Home sweet home.', 'good');
  }

  homeMarker() {
    const g = this.game;
    g.ui.markers = g.ui.markers.filter((m) => m.kind !== 'home');
    const h = g.save.home;
    if (h) g.ui.markers.push({ x: h.x, z: h.z, color: '#2ec4b6', kind: 'home', label: 'Home' });
  }

  busMenu() {
    const g = this.game;
    g.ui.togglePhone(true);
    g.ui.showTab('jobs');
    const body = document.getElementById('phone-body');
    body.innerHTML = '';
    body.append(el('p', { class: 'small' }, 'Where to? The bus drops you at a stop in that area for ₹30.'));
    const seen = new Set();
    for (const d of DISTRICTS) {
      if (seen.has(d.name)) continue;
      seen.add(d.name);
      body.append(el('div', { class: 'card' }, el('div', { class: 'row' }, el('h3', {}, d.name), el('button', { class: 'btn', onclick: () => {
        if (g.save.money < 30) return g.ui.toast('Not enough money.', 'warn');
        g.addMoney(-30);
        g.ui.togglePhone(false);
        const rp = nearestRoadPoint(d.x, d.z);
        const x = rp ? rp.x + (rp.axis === 'v' ? 9 : 0) : d.x;
        const z = rp ? rp.z + (rp.axis === 'h' ? 9 : 0) : d.z;
        this.teleport(x, z, null);
        g.ui.toast(`The bus drops you off in ${d.name}.`, 'good');
      } }, 'Go'))));
    }
  }

  rideWheel() {
    const g = this.game;
    if (g.save.money < 50) return g.ui.toast('Not enough money.', 'warn');
    g.addMoney(-50);
    this.bump('wheel');
    const L = LANDMARKS.wheel;
    g.person.visible = false;
    g.shadow.visible = false;
    let t = 0;
    const pos = { x: L.x, y: 0, z: L.z };
    const base = terrainHeight(L.x, L.z) + 22;
    g.riding = {
      vehicleLike: true,
      camDist: 20,
      yaw: Math.PI / 2,
      speed: 0,
      update(dt, inp) {
        t += dt;
        const a = t * 0.35;
        pos.y = base - Math.cos(a) * 18;
        pos.z = L.z + Math.sin(a) * 18;
        g.focus = pos;
        if (t > 18 || (inp.act && inp.act.enter && t > 2)) this.leave();
      },
      leave() {
        g.riding = null;
        g.person.visible = true;
        g.walker.pos.x = L.x + 6;
        g.walker.pos.z = L.z;
        g.walker.pos.y = groundHeight(L.x + 6, L.z);
        g.focus = g.walker.pos;
      },
    };
    g.ui.toast('Enjoy the view!', 'good');
  }

  // ------------------------------------------------------------ fishing
  startFishing() {
    const g = this.game;
    const self = this;
    const wait = 2.5 + Math.random() * 5;
    this.fishing = {
      t: 0, wait, bite: false,
      prompt() {
        return this.bite ? { label: 'Bite! Reel it in!', use: () => self.reel(true) } : { label: 'Waiting for a bite… (press to stop)', use: () => self.reel(false) };
      },
    };
    g.sound.play('splash');
    g.ui.toast('Line cast. Wait for a bite, then press E quickly.', '', 2500);
  }

  reel(tried) {
    const g = this.game;
    const f = this.fishing;
    this.fishing = null;
    if (!f) return;
    if (!tried) return g.ui.toast('You pack up your line.', '', 1500);
    if (!f.bite) return g.ui.toast('Too early, nothing on the hook.', 'warn', 1800);
    const rain = g.env.state.rain > 0.3;
    const r = Math.random();
    const catches = [
      [0.02, 'a golden mahseer!', 1500, 150],
      [0.1, 'a big surmai', 250, 40],
      [0.28, 'a silver pomfret', 120, 25],
      [0.5, 'a bunch of prawns', 90, 20],
      [0.8, 'a bombil', 60, 15],
      [1.0, 'an old chappal', 0, 5],
    ];
    const roll = rain ? r * 0.8 : r;
    const c = catches.find((x) => roll < x[0]);
    g.sound.play(c[2] > 200 ? 'win' : 'pickup');
    if (c[2] > 0) g.addMoney(c[2], `for ${c[1]}`);
    else g.ui.toast(`You caught ${c[1]}. Lovely.`, '', 3000);
    this.xp(c[3], 'Fishing');
    g.save.stats.fish = (g.save.stats.fish || 0) + 1;
    this.bump('fish');
  }

  updateFishing(dt) {
    const f = this.fishing;
    if (!f) return;
    const g = this.game;
    if (g.driving || g.walker.speed > 1.5) {
      this.fishing = null;
      return;
    }
    f.t += dt;
    if (!f.bite && f.t > f.wait) {
      f.bite = true;
      f.biteT = 0;
      g.sound.play('splash');
      g.ui.center('Bite!', 900);
    }
    if (f.bite) {
      f.biteT += dt;
      if (f.biteT > 1.1) {
        this.fishing = null;
        g.ui.toast('It got away!', 'warn', 1800);
      }
    }
  }

  // ------------------------------------------------------------ getting started
  tutorial() {
    const g = this.game;
    const s = g.save;
    s.tut = s.tut || 0;
    const steps = [
      { text: g.input.touch ? 'Move with the left thumbstick. Tap Run to run, tap it again to walk.' : 'Move with W A S D. Hold Shift to run.', done: () => (this.walked || 0) > 30 || !!g.driving },
      { text: g.input.touch ? 'Walk to the nearest ride, marked with a yellow ring, and tap Get in.' : 'Walk to the nearest ride, marked with a yellow ring, and press E to get in.', done: () => !!g.driving },
      { text: g.input.touch ? 'Tap Phone, then start a Delivery from Jobs.' : 'Press P for your phone, then start a Delivery from Jobs.', done: () => !!this.job || s.stats.deliveries > 0 },
      { text: 'Finish the delivery before the timer runs out.', done: () => s.stats.deliveries > 0 },
      { text: g.input.touch ? 'Tap the small map to open the big one, then find a golden shell. Try rooftops and the beach.' : 'Press M for the map, then find a golden shell. Try rooftops and the beach.', done: () => s.finds.length > 0 },
    ];
    this.tutGuide(s.tut === 1 && !g.driving);
    if (s.tut >= steps.length) return null;
    const st = steps[s.tut];
    if (st.done()) {
      s.tut++;
      g.addMoney(200, 'getting started');
      this.xp(40, 'Getting started');
      g.sound.play('checkpoint');
      saveGame(s);
      return this.tutorial();
    }
    return { title: `Getting started ${s.tut + 1}/${steps.length}`, text: st.text };
  }

  // marks the nearest parked ride while the guide says to get in one
  tutGuide(on) {
    const g = this.game;
    if (!on) {
      if (this.tutVeh !== undefined) {
        this.tutVeh = undefined;
        this.clearBeacon('tut');
        g.ui.markers = g.ui.markers.filter((m) => m.kind !== 'tut');
      }
      return;
    }
    const now = performance.now();
    if (!this.tutAt || now > this.tutAt) {
      this.tutAt = now + 1500;
      const p = g.focus;
      let best = null, bd = 1e9;
      for (const v of g.vehicles) {
        if ((v.kind !== 'parked' && v.kind !== 'owned') || v.type === 'boat') continue;
        const d = Math.hypot(v.veh.pos.x - p.x, v.veh.pos.z - p.z);
        if (d < bd) { bd = d; best = v; }
      }
      this.tutVeh = best;
    }
    g.ui.markers = g.ui.markers.filter((m) => m.kind !== 'tut');
    if (this.tutVeh) {
      const vp = this.tutVeh.veh.pos;
      this.beacon('tut', vp.x, vp.z, '#ffc928', vp.y - 0.6, 7);
      g.ui.markers.push({ x: vp.x, z: vp.z, color: '#ffc928', kind: 'tut' });
    } else this.clearBeacon('tut');
  }

  // ------------------------------------------------------------ jobs
  startDelivery(fromBuilding, fromName) {
    const g = this.game;
    const p = g.focus;
    // pick up point: given shop, or a shop near us
    let from = fromBuilding, name = fromName;
    if (!from) {
      const shops = this.findBuildings(p, 450, (b) => b.shop !== undefined && b.shop >= 0);
      if (!shops.length) return g.ui.toast('No shops nearby. Try the market or the old town.', 'warn');
      from = shops[Math.floor(Math.random() * shops.length)];
      name = SHOP_NAMES[from.shop];
    }
    // drop at a home 400 to 1400 m away
    const homes = this.findBuildings(from, 1400, (b) => (b.style === 'apartment' || b.style === 'old' || b.style === 'bungalow') && Math.hypot(b.x - from.x, b.z - from.z) > 380);
    if (!homes.length) return g.ui.toast('No addresses found nearby.', 'warn');
    const to = homes[Math.floor(Math.random() * homes.length)];
    const dist = Math.hypot(to.x - from.x, to.z - from.z);
    const items = ['a tiffin box', 'a box of mangoes', 'medicines', 'a phone charger', 'wedding sweets', 'a raincoat', 'school books', 'a pressure cooker'];
    const item = items[Math.floor(Math.random() * items.length)];
    this.endJob();
    const self = this;
    this.job = {
      type: 'delivery', stage: g.focus && Math.hypot(from.x - p.x, from.z - p.z) < 8 ? 'drop' : 'pick', from, to, name, item, dist,
      time: null, pay: Math.round(90 + dist * 0.3),
      interact(pp) {
        const tgt = this.stage === 'pick' ? this.from : this.to;
        const d = Math.hypot(Math.max(Math.abs(pp.x - tgt.x) - tgt.w / 2, 0), Math.max(Math.abs(pp.z - tgt.z) - tgt.d / 2, 0));
        if (d > 4) return null;
        if (this.stage === 'pick') return { label: `Collect ${this.item}`, use: () => self.deliveryStep() };
        return { label: `Hand over ${this.item}`, use: () => self.deliveryStep() };
      },
    };
    if (this.job.stage === 'drop') this.job.time = 35 + dist / 8;
    g.ui.toast(`Delivery: ${item} from ${name}.`, 'good');
    g.sound.play('pickup');
    this.updateJobMarkers();
  }

  deliveryStep() {
    const g = this.game;
    const j = this.job;
    if (!j) return;
    if (j.stage === 'pick') {
      j.stage = 'drop';
      j.time = 35 + j.dist / 8;
      g.sound.play('pickup');
      g.ui.toast(`Got ${j.item}. Get it there before the timer runs out!`, 'good');
      this.updateJobMarkers();
    } else {
      const rain = g.env.state.rain > 0.3;
      const pay = Math.round(j.pay * (rain ? 1.5 : 1) + Math.max(0, j.time) * 2);
      g.addMoney(pay, rain ? 'delivered in the rain' : 'delivered');
      this.xp(50 + Math.round(j.dist / 40), 'Delivery');
      g.save.stats.deliveries++;
      this.bump('deliver');
      g.sound.play('win');
      this.endJob();
    }
  }

  startFares() {
    const g = this.game;
    if (!g.driving || !VEHICLES[g.driving.type].taxi) return g.ui.toast('You need an auto or a car for fares.', 'warn');
    this.endJob();
    const self = this;
    this.job = { type: 'fare', stage: 'find', count: 0 };
    this.spawnFare();
    g.ui.toast('Look for someone waving by the road (the marker on your map).', 'good');
    void self;
  }

  spawnFare() {
    const g = this.game;
    const j = this.job;
    const p = g.focus;
    for (let tries = 0; tries < 30; tries++) {
      const a = Math.random() * Math.PI * 2, d = 120 + Math.random() * 250;
      const rp = nearestRoadPoint(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d);
      if (!rp) continue;
      const r = roadAt(rp.axis === 'v' ? rp.x + 1 : rp.x, rp.axis === 'h' ? rp.z + 1 : rp.z);
      if (!r || r.w === 28) continue;
      const off = r.w / 2 + 1.2;
      const x = rp.axis === 'v' ? rp.x + off : rp.x, z = rp.axis === 'h' ? rp.z - off : rp.z;
      if (terrainHeight(x, z) < 0.5) continue;
      if (j.npc) g.scene.remove(j.npc);
      const npc = makePerson({ shirt: ['#e74c3c', '#3498db', '#f39c12', '#9b59b6'][tries % 4], skin: SKIN_TONES[tries % 6], hair: HAIR[tries % 4] });
      npc.position.set(x, groundHeight(x, z), z);
      g.scene.add(npc);
      j.npc = npc;
      j.at = { x, z };
      j.stage = 'find';
      this.updateJobMarkers();
      return;
    }
  }

  updateFare(dt) {
    const g = this.game;
    const j = this.job;
    if (!g.driving || !VEHICLES[g.driving.type].taxi) {
      if (j.stage === 'ride') {
        g.ui.toast('Your passenger got out. Fares cancelled.', 'warn');
      }
      this.endJob();
      return;
    }
    const v = g.driving.veh;
    if (j.npc && j.stage === 'find') animatePerson(j.npc, 'wave', 0, dt);
    if (j.stage === 'find') {
      const d = Math.hypot(v.pos.x - j.at.x, v.pos.z - j.at.z);
      if (d < 7 && Math.abs(v.speed) < 2.5) {
        // the passenger climbs in and sits in the back
        const u = g.driving.mesh.userData;
        const st = u.seats[Math.min(1, u.seats.length - 1)];
        if (j.npc && u.root && u.seats.length > 1) {
          g.scene.remove(j.npc);
          u.root.add(j.npc);
          j.npc.position.set(st[0], st[1] - 0.85, st[2]);
          j.npc.rotation.set(0, 0, 0);
          j.rider = j.npc;
        } else if (j.npc) g.scene.remove(j.npc);
        j.npc = null;
        // destination: a junction 500-1500 m away
        for (let tries = 0; tries < 40; tries++) {
          const a = Math.random() * Math.PI * 2, dd = 500 + Math.random() * 1000;
          const rp = nearestRoadPoint(v.pos.x + Math.cos(a) * dd, v.pos.z + Math.sin(a) * dd);
          if (rp && terrainHeight(rp.x, rp.z) > 0.5 && Math.abs(rp.x) < HALF - 300 && Math.abs(rp.z) < HALF - 300) {
            j.dest = { x: rp.x, z: rp.z };
            break;
          }
        }
        if (!j.dest) return this.endJob();
        j.stage = 'ride';
        j.bumps = 0;
        j.lastHit = v.hitAt || 0;
        j.dist = Math.hypot(j.dest.x - v.pos.x, j.dest.z - v.pos.z);
        j.time = 30 + j.dist / 9;
        const lines = ['"Station, and quickly please, I am late."', '"Take the short cut, bhaiya."', '"Not the flyover, too much traffic."', '"Drive carefully, I have eggs."', '"Can you put on the meter?"'];
        g.ui.toast(`Passenger: ${lines[Math.floor(Math.random() * lines.length)]}`, '', 4500);
        g.sound.play('door');
        this.updateJobMarkers();
      }
    } else if (j.stage === 'ride') {
      j.time -= dt;
      if (j.rider) animatePerson(j.rider, 'sit', 0, dt);
      // the meter runs with the distance covered
      j.meter = (j.meter || 0) + Math.abs(v.speed) * dt * 0.22;
      // passengers notice every knock
      if (v.hitAt && v.hitAt !== j.lastHit) {
        j.lastHit = v.hitAt;
        j.bumps++;
        if (j.bumps === 1) g.ui.toast(`Passenger: ${['"Arre, careful!"', '"Bhaiya, slowly!"', '"My eggs!"', '"Are you trying to kill me?"'][Math.floor(Math.random() * 4)]}`, 'warn', 2200);
      }
      const d = Math.hypot(v.pos.x - j.dest.x, v.pos.z - j.dest.z);
      if (d < 12 && Math.abs(v.speed) < 3) {
        this.dropRider(j);
        const pay = Math.round(60 + j.dist * 0.22 + Math.max(0, j.time) * 2);
        g.addMoney(pay, 'fare');
        // a smooth ride earns a tip, a rough one doesn't
        if (!j.bumps && j.time > 0) {
          const tip = Math.round(pay * 0.25 / 5) * 5;
          if (tip > 0) {
            g.save.money += tip;
            g.ui.money(g.save.money);
            g.ui.toast(`Passenger: "${['Smooth ride! Keep the change.', 'Not a single bump. Here, for chai.', 'You drive like my grandfather. In a good way.'][Math.floor(Math.random() * 3)]}" +₹${tip} tip`, 'money', 3500);
          }
        }
        this.xp(40 + Math.round(j.dist / 50), 'Fare');
        g.save.stats.fares++;
        this.bump('fare');
        g.sound.play('cash');
        j.count++;
        j.dest = null;
        this.spawnFare();
      }
      if (j.time < -30) {
        this.dropRider(j);
        g.ui.toast('Your passenger gave up and walked off.', 'warn');
        j.dest = null;
        this.spawnFare();
      }
    }
  }

  // the passenger gets out beside the vehicle, waves and walks off
  dropRider(j) {
    const g = this.game;
    const m = j.rider;
    if (!m) return;
    j.rider = null;
    j.meter = 0;
    if (m.parent) m.parent.remove(m);
    const v = g.driving ? g.driving.veh : null;
    if (!v) return;
    const side = Math.cos(v.yaw) * 2.2, sidez = -Math.sin(v.yaw) * 2.2;
    m.position.set(v.pos.x + side, groundHeight(v.pos.x + side, v.pos.z + sidez), v.pos.z + sidez);
    m.rotation.y = v.yaw + Math.PI / 2;
    g.scene.add(m);
    let t = 0;
    const tick = () => {
      t += 1 / 30;
      animatePerson(m, t < 1.6 ? 'wave' : 'walk', 1.2, 1 / 30);
      if (t > 1.6) {
        m.position.x += Math.sin(m.rotation.y) * 0.04;
        m.position.z += Math.cos(m.rotation.y) * 0.04;
      }
      if (t < 5) setTimeout(tick, 33);
      else g.scene.remove(m);
    };
    tick();
  }

  startCourse(kind, course) {
    // street race or rooftop run: checkpoints in order, against the clock
    const g = this.game;
    this.endJob();
    this.job = { type: kind, course, i: 0, t: 0, started: false };
    const first = course.cps[0];
    g.ui.waypoint = { x: first.x, z: first.z };
    g.ui.toast(`${course.name}: go to the start marker.`, 'good');
    this.updateJobMarkers();
  }

  updateCourse(dt) {
    const g = this.game;
    const j = this.job;
    const p = g.focus;
    const cp = j.course.cps[j.i];
    const roof = j.type === 'roof';
    if (roof && g.driving) {
      g.ui.toast('Rooftop runs are on foot.', 'warn');
      this.endJob();
      return;
    }
    if (j.started) j.t += dt;
    const near = Math.hypot(p.x - cp.x, p.z - cp.z) < (roof ? 5 : 16) && (!roof || p.y > cp.y - 1);
    if (near) {
      if (!j.started) {
        j.started = true;
        j.t = 0;
        g.ui.center('GO!', 1000);
        g.sound.play('go');
      } else g.sound.play('checkpoint');
      j.i++;
      if (j.i >= j.course.cps.length) {
        const best = g.save.best[j.course.id];
        const tt = j.t;
        const record = !best || tt < best;
        if (record) g.save.best[j.course.id] = tt;
        const par = j.course.par || (roof ? 45 : j.course.cps.length * 16);
        const medal = tt < par * 0.8 ? 'Gold' : tt < par ? 'Silver' : 'Bronze';
        g.ui.center(`${medal}! ${tt.toFixed(1)} s`, 3000);
        g.sound.play('win');
        g.addMoney(medal === 'Gold' ? 900 : medal === 'Silver' ? 600 : 350, `${j.course.name} (${medal})${record ? ', new best' : ''}`);
        this.xp(medal === 'Gold' ? 160 : medal === 'Silver' ? 110 : 70, j.course.name);
        if (roof) {
          g.save.stats.runs++;
          this.bump('roof');
        } else {
          g.save.stats.races++;
          this.bump('race');
        }
        this.endJob();
        return;
      }
      const n = j.course.cps[j.i];
      g.ui.waypoint = { x: n.x, z: n.z };
      this.updateJobMarkers();
    }
  }

  endJob() {
    const j = this.job;
    if (j && j.npc) this.game.scene.remove(j.npc);
    if (j && j.rider && j.rider.parent) j.rider.parent.remove(j.rider);
    this.job = null;
    this.clearAllBeacons('job');
    this.game.ui.markers = this.game.ui.markers.filter((m) => !m.kind || !m.kind.startsWith('job'));
    if (!this.round || this.round.phase !== 'live') this.game.ui.objective(null);
    this.game.ui.waypoint = null;
  }

  updateJobMarkers() {
    const g = this.game;
    const j = this.job;
    this.clearAllBeacons('job');
    g.ui.markers = g.ui.markers.filter((m) => !m.kind || !m.kind.startsWith('job'));
    if (!j) return;
    let t = null;
    if (j.type === 'delivery') t = j.stage === 'pick' ? j.from : j.to;
    else if (j.type === 'fare') t = j.stage === 'find' ? j.at : j.dest;
    else if (j.type === 'race' || j.type === 'roof') t = j.course.cps[j.i];
    if (t) {
      const y = j.type === 'roof' ? t.y : null;
      this.beacon('job', t.x, t.z, '#f4a259', y);
      g.ui.markers.push({ x: t.x, z: t.z, color: '#f4a259', kind: 'job', label: 'Job' });
      if (j.type === 'race' || j.type === 'roof') {
        const n2 = j.course.cps[j.i + 1];
        if (n2) this.beacon('job2', n2.x, n2.z, '#ffffff', j.type === 'roof' ? n2.y : null, 30);
      }
    }
  }

  findBuildings(p, radius, test) {
    const out = [];
    const r = Math.ceil(radius / CHUNK);
    const cx = chunkOf(p.x), cz = chunkOf(p.z);
    for (let i = -r; i <= r; i++)
      for (let j = -r; j <= r; j++) {
        const a = cx + i, b = cz + j;
        if (a < 0 || b < 0 || a >= NCH || b >= NCH) continue;
        for (const bl of genChunk(a, b).buildings) if (test(bl) && Math.hypot(bl.x - p.x, bl.z - p.z) < radius) out.push(bl);
      }
    return out;
  }

  // ------------------------------------------------------------ events from the player
  onEnter(ent) {
    if (this.job && this.job.type === 'roof') this.endJob();
    void ent;
  }
  onExit() {}
  onLand(air) {
    const g = this.game;
    if (air > 1.2) {
      const pay = Math.round(air * 60);
      g.ui.toast(`Big air: ${air.toFixed(1)} seconds!`, 'good', 2200);
      g.addMoney(pay);
      this.xp(Math.round(air * 12), 'Stunt');
    }
    this.bump('air', air);
  }
  // once a day the ATM pays out a small allowance
  atm() {
    const g = this.game;
    const today = dayKey(Date.now());
    g.sound.play('cash');
    if (g.save.atmDay !== today) {
      g.save.atmDay = today;
      g.addMoney(250, 'Daily allowance');
      g.ui.toast('Daily allowance: ₹250. Come back tomorrow for more.', 'money', 4000);
      saveGame(g.save);
    } else {
      const s = g.save;
      g.ui.toast(`Balance ₹${Math.floor(s.money).toLocaleString('en-IN')}. You've already taken today's allowance.`, '', 4000);
    }
  }

  // stunt ramps: measure the jump from take-off to landing
  updateStunts() {
    const g = this.game;
    const d = g.driving;
    if (!d) {
      this.jump = null;
      return;
    }
    const v = d.veh;
    if (v.airborne && !this.jump) {
      const s = STUNTS.find((q) => Math.hypot(q.x + Math.sin(q.rot) * RAMP.len * 0.5 - v.pos.x, q.z + Math.cos(q.rot) * RAMP.len * 0.5 - v.pos.z) < 6);
      this.jump = s ? { s, x: v.pos.x, z: v.pos.z } : { s: null };
    } else if (!v.airborne && this.jump) {
      const j = this.jump;
      this.jump = null;
      if (!j.s) return;
      const dist = Math.hypot(v.pos.x - j.x, v.pos.z - j.z);
      if (dist < 6) return;
      const best = g.save.jumps[j.s.id] || 0;
      const m = Math.round(dist);
      if (dist > best) {
        g.save.jumps[j.s.id] = dist;
        saveGame(g.save);
      }
      g.addMoney(m * 4, 'Stunt jump');
      this.xp(m * 2, 'Stunt jump');
      g.ui.center(dist > best && best > 0 ? `New record! ${m} m` : `${m} m jump`, 1800);
      g.ui.toast(best > 0 ? `Stunt jump: ${m} m. Your best here: ${Math.round(Math.max(best, dist))} m.` : `Stunt jump: ${m} m. Ramps are marked on the map once you find them.`, 'good', 3500);
    }
  }

  onTrainRide() {
    this.bump('train');
    this.xp(25, 'Train ride');
  }
  onKnockStall(x, z) {
    const g = this.game;
    g.effects.debris(x, groundHeight(x, z) + 1, z, 10);
    const lines = ['The stall owner shouts something about your mother.', 'Mangoes everywhere!', 'That was somebody’s whole day of work.', '"Pay for that!" ₹50 gone.'];
    const i = Math.floor(Math.random() * lines.length);
    g.ui.toast(lines[i], 'warn', 2500);
    if (i === 3) g.addMoney(-50);
  }
  onBumpPed() {
    this.game.ui.toast('Watch where you are going!', 'warn', 1500);
    if (this.game.chase) this.game.chase.offence('ped');
  }
  onCrashTraffic() {
    if (this.game.chase) this.game.chase.offence('crash');
  }

  // ------------------------------------------------------------ shells & viewpoints
  updateShells() {
    const g = this.game;
    const p = g.focus;
    const found = new Set(g.save.finds);
    for (const s of SHELLS) {
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      const have = this.shellMeshes.get(s.id);
      if (d < 160 && !found.has(s.id)) {
        if (!have) {
          const m = this.shellProto.clone();
          m.position.set(s.x, s.y, s.z);
          g.scene.add(m);
          this.shellMeshes.set(s.id, m);
        }
        if (d < 2.2 && Math.abs(p.y + 0.8 - s.y) < 2.2) {
          g.save.finds.push(s.id);
          g.sound.play('shell');
          g.ui.center('Golden shell!', 1500);
          g.addMoney(400, `shell ${g.save.finds.length}/100`);
          this.xp(30, 'Shell');
          this.bump('shell');
          const m = this.shellMeshes.get(s.id);
          g.scene.remove(m);
          this.shellMeshes.delete(s.id);
          if (g.save.finds.length % 10 === 0) {
            g.addMoney(2000, `for every 10 shells`);
            this.xp(200, 'Shell set');
          }
        }
      } else if (have && (d > 200 || found.has(s.id))) {
        g.scene.remove(have);
        this.shellMeshes.delete(s.id);
      }
    }
    const tt = performance.now() / 1000;
    for (const m of this.shellMeshes.values()) {
      m.rotation.y = tt * 1.5;
      m.children[1].scale.setScalar(1 + Math.sin(tt * 3) * 0.12);
    }
  }

  checkViewpoints(force) {
    const g = this.game;
    const p = g.focus;
    for (const v of VIEWPOINTS) {
      if (g.save.views.includes(v.id)) continue;
      const near = Math.hypot(v.x - p.x, v.z - p.z) < (v.id === 'mast' || v.id.startsWith('peak') || v.id === 'island' ? 20 : 12);
      if (near && p.y > v.y - 3) {
        g.save.views.push(v.id);
        g.ui.center(v.name, 2500);
        g.ui.toast('Viewpoint found! Take a look around.', 'good');
        g.sound.play('win');
        g.addMoney(750, 'viewpoint');
        this.xp(120, 'Viewpoint');
        saveGame(g.save);
      }
    }
    void force;
  }

  // ------------------------------------------------------------ live rounds (server)
  onRound(r) {
    const g = this.game;
    const prev = this.round;
    this.round = r;
    const def = ROUND_TYPES[r.type];
    if (r.phase === 'announce' && (!prev || prev.id !== r.id || prev.phase !== 'announce')) {
      g.ui.center(def.name, 2200);
      g.sound.play('count');
    }
    if (r.phase === 'live' && (!prev || prev.phase !== 'live' || prev.id !== r.id)) {
      g.ui.center('GO!', 1200);
      g.sound.play('go');
      this.myCp = 0;
      this.bump('round');
      g.save.stats.rounds = (g.save.stats.rounds || 0) + 1;
    }
    if (r.phase === 'results') {
      this.clearAllBeacons('round');
      g.ui.markers = g.ui.markers.filter((m) => m.kind !== 'round');
      const top = (r.results || []).slice(0, 5).map((x, i) => `${i + 1}. ${x.name} (${x.score})`).join('   ');
      g.ui.toast(top ? `${def.name} results: ${top}` : `${def.name} is over.`, 'good', 8000);
      if (this.carryMesh) {
        g.scene.remove(this.carryMesh);
        this.carryMesh = null;
      }
    }
    if (r.phase === 'idle') {
      this.clearAllBeacons('round');
      g.ui.markers = g.ui.markers.filter((m) => m.kind !== 'round');
    }
  }

  onNet(m) {
    const g = this.game;
    if (m.t === 'round') this.onRound(m.r);
    else if (m.t === 'rxp') {
      if (m.money) g.addMoney(m.money, m.why);
      if (m.xp) this.xp(m.xp, m.why);
      if (m.rank === 1) g.sound.play('win');
      if (m.why === 'Goal!') this.bump('goal');
    } else if (m.t === 'board') this.board = m.board;
    else if (m.t === 'rmsg') g.ui.toast(m.m, m.kind || '', 3500);
  }

  // the fallen mangoes of a Mango Rush, kept in step with the server's list
  syncMangoes(items) {
    const g = this.game;
    if (!this.mangoes) this.mangoes = new Map();
    const keep = new Set();
    if (items) {
      if (!this.mangoProto) {
        const geo = new THREE.SphereGeometry(0.32, 10, 8);
        geo.scale(0.85, 1.12, 0.85);
        const fruit = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: '#f7a21b', emissive: '#7a3d00', emissiveIntensity: 0.35 }));
        const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.32), new THREE.MeshLambertMaterial({ color: '#3f8f3a' }));
        leaf.position.set(0.08, 0.36, 0.1);
        leaf.rotation.x = 0.5;
        const glow = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.75, 20), new THREE.MeshBasicMaterial({ color: '#ffc928', transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
        glow.rotation.x = -Math.PI / 2;
        glow.position.y = -0.55;
        const grp = new THREE.Group();
        grp.add(fruit, leaf, glow);
        this.mangoProto = grp;
      }
      for (const it of items) {
        if (this.grabbed && this.grabbed.has(it.id)) continue;
        keep.add(it.id);
        if (!this.mangoes.has(it.id)) {
          const m = this.mangoProto.clone();
          m.scale.setScalar(1.5);
          m.position.set(it.x, groundHeight(it.x, it.z) + 0.6, it.z);
          m.userData.y = m.position.y;
          g.scene.add(m);
          this.mangoes.set(it.id, m);
        }
      }
    }
    for (const [id, m] of this.mangoes) if (!keep.has(id)) {
      g.scene.remove(m);
      this.mangoes.delete(id);
    }
    const tt = performance.now() / 1000;
    for (const m of this.mangoes.values()) {
      m.rotation.y = tt * 1.6;
      m.position.y = m.userData.y + Math.sin(tt * 2.4 + m.position.x) * 0.12;
    }
  }

  updateRound(dt) {
    const g = this.game;
    const r = this.round;
    const mangoLive = r && r.type === 'mango' && r.phase === 'live';
    if (!mangoLive) this.grabbed = null;
    this.syncMangoes(mangoLive ? r.items || [] : null);
    if (!r || r.phase === 'idle') return;
    const now = g.now();
    const left = Math.max(0, (r.ends - now) / 1000);
    const def = ROUND_TYPES[r.type];
    const me = g.net.id;
    const p = g.focus;
    if (r.phase === 'announce') {
      if (!this.job && !(g.life && g.life.batting)) g.ui.objective({ title: `Next: ${def.name}`, text: def.desc, time: left });
      return;
    }
    if (r.phase !== 'live') return;
    const score = r.scores && r.scores[me] ? r.scores[me] : 0;
    let text = '';
    g.ui.markers = g.ui.markers.filter((m) => m.kind !== 'round');
    if (r.type === 'chor') {
      const thief = r.thief;
      if (thief === me) text = 'You have the loot! Keep away from everyone.';
      else {
        const t = g.net.players.get(thief);
        text = t ? `Catch ${t.name}! Get close to tag them.` : 'Find the thief!';
        if (t) {
          this.beacon('round', t.x, t.z, '#e5584f', t.y, 40);
          g.ui.markers.push({ x: t.x, z: t.z, color: '#e5584f', kind: 'round', label: 'Thief' });
          if (Math.hypot(t.x - p.x, t.z - p.z) < 4 && Math.abs(t.y - p.y) < 3 && (!this.tagCd || now > this.tagCd)) {
            g.net.send({ t: 'rtag', target: thief });
            this.tagCd = now + 1000;
          }
        }
      }
    } else if (r.type === 'parcel') {
      if (r.holder === me) text = 'You have the parcel! Keep it away from everyone.';
      else if (r.holder) {
        const h = g.net.players.get(r.holder);
        text = h ? `${h.name} has the parcel. Bump into them to steal it.` : 'Someone has the parcel.';
        if (h) {
          this.beacon('round', h.x, h.z, '#f4d35e', h.y, 40);
          g.ui.markers.push({ x: h.x, z: h.z, color: '#f4d35e', kind: 'round', label: 'Parcel' });
          if (Math.hypot(h.x - p.x, h.z - p.z) < 4 && Math.abs(h.y - p.y) < 3 && (!this.tagCd || now > this.tagCd)) {
            g.net.send({ t: 'rclaim' });
            this.tagCd = now + 800;
          }
        }
      } else if (r.pos) {
        text = 'The parcel has dropped! Grab it.';
        this.beacon('round', r.pos.x, r.pos.z, '#f4d35e', null, 80);
        g.ui.markers.push({ x: r.pos.x, z: r.pos.z, color: '#f4d35e', kind: 'round', label: 'Parcel' });
        if (Math.hypot(r.pos.x - p.x, r.pos.z - p.z) < 5 && (!this.tagCd || now > this.tagCd)) {
          g.net.send({ t: 'rclaim' });
          this.tagCd = now + 800;
        }
      }
    } else if (r.type === 'race') {
      const cps = r.cps || [];
      const i = (r.prog && r.prog[me]) || 0;
      if (i < cps.length) {
        const c = cps[i];
        text = `Checkpoint ${i + 1} of ${cps.length}`;
        this.beacon('round', c.x, c.z, '#2ec4b6', null, 80);
        g.ui.markers.push({ x: c.x, z: c.z, color: '#2ec4b6', kind: 'round', label: 'Checkpoint' });
        if (cps[i + 1]) this.beacon('round2', cps[i + 1].x, cps[i + 1].z, '#ffffff', null, 30);
        else this.clearBeacon('round2');
        if (Math.hypot(c.x - p.x, c.z - p.z) < 16 && this.myCp <= i) {
          this.myCp = i + 1;
          g.net.send({ t: 'rcp', i });
          g.sound.play('checkpoint');
        }
      } else {
        text = 'Finished! Waiting for the others.';
        this.clearAllBeacons('round');
      }
    } else if (r.type === 'treasure') {
      if (r.pos) {
        const exact = r.exact;
        text = exact ? 'The chest is marked. Get there first!' : 'The chest is somewhere inside the circle.';
        this.beacon('round', r.pos.x, r.pos.z, '#f4d35e', null, exact ? 120 : 20);
        g.ui.markers.push({ x: r.pos.x, z: r.pos.z, color: '#f4d35e', kind: 'round', label: exact ? 'Chest' : 'Search area' });
        if (exact && Math.hypot(r.pos.x - p.x, r.pos.z - p.z) < 6 && (!this.tagCd || now > this.tagCd)) {
          g.net.send({ t: 'rclaim' });
          this.tagCd = now + 800;
        }
      }
    } else if (r.type === 'mango') {
      const items = (r.items || []).filter((q) => !this.grabbed || !this.grabbed.has(q.id));
      text = items.length ? `${items.length} mangoes left. Run or ride over them to grab.` : 'All picked!';
      let nearest = null, nd = Infinity;
      for (const s of items) {
        const d = Math.hypot(s.x - p.x, s.z - p.z);
        if (d < nd) {
          nd = d;
          nearest = s;
        }
        g.ui.markers.push({ x: s.x, z: s.z, color: '#f7a21b', kind: 'round', r: 3.5 });
      }
      this.clearAllBeacons('round');
      if (nearest) {
        if (nd > 25) this.beacon('round', nearest.x, nearest.z, '#f7a21b', null, 40);
        const reach = g.driving ? 4.5 : 2.6;
        if (nd < reach) {
          g.net.send({ t: 'rgrab', id: nearest.id });
          if (!this.grabbed) this.grabbed = new Set();
          this.grabbed.add(nearest.id);
          g.sound.play('pickup');
          if (g.effects) g.effects.splash(nearest.x, support(nearest.x, nearest.z, 500) + 0.5, nearest.z, 6);
        }
      }
    } else if (r.type === 'flood') {
      const carrying = r.carry && r.carry[me];
      if (carrying) {
        text = 'Take them to the relief camp at Lal Maidan.';
        this.beacon('round', RELIEF_CAMP.x, RELIEF_CAMP.z, '#2ec4b6', null, 80);
        g.ui.markers.push({ x: RELIEF_CAMP.x, z: RELIEF_CAMP.z, color: '#2ec4b6', kind: 'round', label: 'Relief camp' });
        if (Math.hypot(RELIEF_CAMP.x - p.x, RELIEF_CAMP.z - p.z) < 25 && (!this.tagCd || now > this.tagCd)) {
          g.net.send({ t: 'rdrop' });
          this.tagCd = now + 800;
        }
      } else {
        text = 'Pick up people stranded by the flood.';
        let nearest = null, nd = Infinity;
        for (const s of r.people || []) {
          const d = Math.hypot(s.x - p.x, s.z - p.z);
          if (d < nd) {
            nd = d;
            nearest = s;
          }
        }
        this.clearAllBeacons('round');
        for (const s of (r.people || []).slice(0, 12)) {
          g.ui.markers.push({ x: s.x, z: s.z, color: '#ff9f1c', kind: 'round', r: 4 });
        }
        if (nearest) {
          this.beacon('round', nearest.x, nearest.z, '#ff9f1c', null, 50);
          if (nd < 6 && (!this.tagCd || now > this.tagCd)) {
            g.net.send({ t: 'rpick', id: nearest.id });
            this.tagCd = now + 800;
          }
        }
      }
    }
    if (!this.job && !(g.life && g.life.batting)) g.ui.objective({ title: `${def.name} · your score ${score}`, text, time: left });
  }

  // ------------------------------------------------------------ per frame
  update(dt, t, weather) {
    const g = this.game;
    this.updateStunts();
    if (this.buffT > 0) {
      this.buffT -= dt;
      g.walker.buff = true;
    } else g.walker.buff = false;
    const j = this.job;
    if (j) {
      if (j.type === 'delivery') {
        if (j.time !== null) {
          j.time -= dt;
          if (j.time <= 0) {
            g.ui.toast('Too late! The customer cancelled the order.', 'warn');
            g.sound.play('fail');
            this.endJob();
          }
        }
        if (this.job) g.ui.objective({ title: j.stage === 'pick' ? 'Delivery: pick up' : 'Delivery: drop off', text: j.stage === 'pick' ? `Collect ${j.item} from ${j.name}` : `Bring ${j.item} to the marked door`, time: j.time });
      } else if (j.type === 'fare') {
        this.updateFare(dt);
        if (this.job) g.ui.objective({ title: this.job.stage === 'ride' ? `Fares · meter ₹${Math.round(60 + (this.job.meter || 0))}` : 'Fares', text: this.job.stage === 'find' ? 'Pick up the waving passenger (stop next to them)' : 'Drive to the marker and stop', time: this.job.stage === 'ride' ? this.job.time : null, extra: `${this.job.count} dropped off` });
      } else if (j.type === 'race' || j.type === 'roof') {
        this.updateCourse(dt);
        if (this.job) g.ui.objective({ title: j.course.name, text: j.started ? `Checkpoint ${j.i} of ${j.course.cps.length - 1}` : 'Go to the start marker', time: j.started ? j.t : null });
      }
    }
    this.updateRound(dt);
    this.updateFishing(dt);
    if (!g.driving && !g.riding) this.walked = (this.walked || 0) + g.walker.speed * dt;
    else if (g.driving) g.save.stats.distance += Math.abs(g.driving.veh.speed) * dt;
    if (!this.job && (!this.round || this.round.phase === 'idle' || this.round.phase === 'results')) {
      const tut = this.tutorial();
      g.ui.objective((g.chase && g.chase.objective()) || (g.kitefly && g.kitefly.objective()) || (g.life && g.life.battingObjective()) || tut || (g.stories && g.stories.objective()));
    }
    // a brand-new player's first two steps (move, get in) stay on screen even while a live round runs
    const rr = this.round;
    if (!this.job && (g.save.tut || 0) < 2 && rr && (rr.phase === 'announce' || rr.phase === 'live') && !(rr.scores && rr.scores[g.net.id])) {
      const tut = this.tutorial();
      const def = ROUND_TYPES[rr.type];
      if (tut && def) g.ui.objective({ ...tut, extra: rr.phase === 'live' ? `Live now: ${def.name}` : `Soon: ${def.name}` });
    }
    // a police chase outranks everything else on the objective panel
    if (g.chase && g.chase.active) g.ui.objective(g.chase.objective());
    // drift and air for challenges
    if (g.driving) {
      const v = g.driving.veh;
      this.nearMisses(v, dt);
      if (v.drift > 3 && !v.airborne) {
        this.driftAcc += Math.abs(v.speed) * dt;
        if (this.driftAcc > 10) {
          this.bump('drift', this.driftAcc);
          this.driftAcc = 0;
        }
      }
    }
    if (!this.slowT || t - this.slowT > 400) {
      this.slowT = t;
      this.updateShells();
      this.checkViewpoints();
      this.updateJobMarkers2();
    }
    // spin shells every frame
    const tt = performance.now() / 1000;
    for (const m of this.shellMeshes.values()) m.rotation.y = tt * 1.5;
    for (const b of this.beacons.values()) b.children[0].rotation.z = tt;
    void weather;
  }

  // threading past traffic at speed without touching it
  nearMisses(v, dt) {
    const g = this.game;
    this.nmT = Math.max(0, (this.nmT || 0) - dt);
    if (this.nmT === 0) this.nmCombo = 0;
    const sp = Math.abs(v.speed);
    if (sp < 12 || v.airborne || v.spec.boat || !g.traffic) return;
    const now = performance.now();
    const p = v.pos;
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    for (const c of g.traffic.cars) {
      if (c.nm > now) continue;
      const dx = c.x - p.x, dz = c.z - p.z;
      const along = dx * fx + dz * fz;
      const side = Math.abs(dx * fz - dz * fx);
      // it went from ahead of us to behind us this frame, close but clear
      const prev = c.nmPrev;
      c.nmPrev = along;
      if (prev === undefined || !(prev > 0 && along <= 0) || prev > 12) continue;
      if (side > v.spec.wid / 2 + 2.6 || side < v.spec.wid / 2 + 0.6) continue;
      c.nm = now + 4000;
      // a scrape doesn't count, and a crash ends the chain
      if (v.hitAt && now - v.hitAt < 1500) {
        this.nmCombo = 0;
        continue;
      }
      this.nmCombo = (this.nmCombo || 0) + 1;
      this.nmT = 4;
      const k = Math.min(this.nmCombo, 6);
      g.ui.center(k > 1 ? `NEAR MISS ×${k}` : 'NEAR MISS', 900);
      g.sound.play('whoosh');
      g.save.money += 15 * k;
      g.ui.money(g.save.money);
      this.xp(6 * k, 'Near miss');
      this.bump('nearmiss');
      g.save.stats.nearMisses = (g.save.stats.nearMisses || 0) + 1;
    }
  }

  updateJobMarkers2() {
    // keep fare passenger marker fresh
    if (this.job && this.job.type === 'fare') this.updateJobMarkers();
  }

  // ------------------------------------------------------------ phone pages
  jobsPage(body) {
    const g = this.game;
    const r = this.round;
    // the forecast: everyone shares the same weather, so it can be told ahead
    const w = g.env.state;
    if (w && w.kind) {
      const NAME = { clear: 'Clear skies', cloudy: 'Cloudy', drizzle: 'Drizzle', storm: 'Monsoon storm' };
      const mins = Math.max(1, Math.round(w.nextIn / 60));
      const tip = w.next === 'storm' ? ' The streets flood in a storm, so boats and Flood Rush come into their own.' : w.kind === 'storm' ? ' Puddles and a rainbow may follow once it clears.' : '';
      body.append(el('div', { class: 'card' }, el('div', { class: 'row' }, el('h3', {}, `Weather: ${NAME[w.kind]}`), el('span', { class: 'small' }, w.next === w.kind ? `Same again after ${mins} min` : `${NAME[w.next]} in ${mins} min`)), tip ? el('p', { class: 'small' }, tip.trim()) : null));
    }
    if (r && r.phase !== 'idle') {
      const def = ROUND_TYPES[r.type];
      const left = Math.max(0, Math.round((r.ends - g.now()) / 1000));
      body.append(el('div', { class: 'card' }, el('h3', {}, `Live round: ${def.name}`), el('p', {}, `${def.desc} ${r.phase === 'announce' ? `Starts in ${left} s.` : r.phase === 'live' ? `${left} s left.` : 'Results are in.'}`)));
    } else if (r && r.next) {
      const left = Math.max(0, Math.round((r.next - g.now()) / 1000));
      body.append(el('div', { class: 'card' }, el('h3', {}, 'Next live round'), el('p', {}, `Starts in about ${left} s. Everyone online plays.`)));
    }
    if (this.job) {
      body.append(el('div', { class: 'card' }, el('div', { class: 'row' }, el('h3', {}, 'Current job'), el('button', { class: 'btn alt', onclick: () => { this.endJob(); g.ui.refreshPhone(); } }, 'Quit'))));
    }
    const card = (title, desc, btn, fn, disabled) => {
      const c = el('div', { class: 'card' });
      c.append(el('div', { class: 'row' }, el('h3', {}, title), el('button', { class: 'btn', disabled: !!disabled, onclick: () => { g.ui.togglePhone(false); fn(); } }, btn)), el('p', {}, desc));
      body.append(c);
    };
    card('Delivery', 'Collect a parcel from a shop and bring it to a door before time runs out. Pays 1.5x in the rain.', 'Start', () => this.startDelivery());
    const taxi = g.driving && VEHICLES[g.driving.type].taxi;
    card('Fares', 'Pick up people waving by the road and drive them where they need to go. Needs an auto or a car.', 'Start', () => this.startFares(), !taxi);
    body.append(el('h3', { style: 'margin:14px 0 6px' }, 'Street races'));
    for (const race of RACES) {
      const best = g.save.best[race.id];
      card(race.name, `${race.cps.length - 1} checkpoints.${best ? ` Your best: ${best.toFixed(1)} s.` : ''}`, 'Race', () => this.startCourse('race', race));
    }
    body.append(el('h3', { style: 'margin:14px 0 6px' }, 'Rooftop runs (on foot)'));
    for (const run of ROOF_RUNS) {
      const best = g.save.best[run.id];
      card(run.name, `Climb the ladder at the start and jump roof to roof.${best ? ` Your best: ${best.toFixed(1)} s.` : ''}`, 'Run', () => this.startCourse('roof', run));
    }
  }

  progressPage(body) {
    const g = this.game;
    const s = g.save;
    const L = levelFromXp(this.totalXp());
    body.append(el('div', { class: 'card' },
      el('div', { class: 'row' }, el('h3', {}, `Level ${L.level} · ${rankName(L.level)}`), el('span', { class: 'small' }, `${this.totalXp().toLocaleString('en-IN')} XP`)),
      el('div', { class: 'bar' }, el('div', { style: `width:${Math.round((L.into / L.need) * 100)}%` })),
      el('p', { style: 'margin-top:6px' }, `${L.need - L.into} XP to level ${L.level + 1}.`)));
    this.ensureDaily();
    if (s.visit && s.visit.streak) {
      const st = Math.min(s.visit.streak, 7);
      body.append(el('div', { class: 'card' },
        el('div', { class: 'row' }, el('h3', {}, `Visit streak: ${s.visit.streak} day${s.visit.streak > 1 ? 's' : ''}`), el('span', { class: 'small' }, `best ${s.visit.best}`)),
        el('p', { class: 'small' }, st < 7 ? `Tomorrow pays ₹${150 * (st + 1)}. The daily reward grows each day you come back, up to ₹1,050 on day 7.` : 'You’re on the full ₹1,050 a day. Keep it going.')));
    }
    // a checklist of things to try, so nothing in the city stays hidden
    const tr = s.tried || {};
    const TRY = [
      ['Do a delivery', tr.deliver], ['Drive a fare', tr.fare], ['Ride the local train', tr.train], ['Ride the Big Wheel', tr.wheel],
      ['Fly a kite from a rooftop', tr.kite || (s.stats.kitesCut || 0) > 0], ['Scatter the pigeons in a market', tr.pigeons], ['Bat at gully cricket', tr.cricket], ['Score a goal on Lal Maidan', tr.goal],
      ['Catch a fish', tr.fish], ['Ring a shrine bell', tr.bell], ['Try a street food', (s.tastes || []).length > 0], ['Pull off a near miss', tr.nearmiss],
      ['Shake off the police', (s.stats.escapes || 0) > 0], ['Find Dhundh Falls', !!s.fallsSeen], ['Rent a room', !!s.home],
      ['Buy a business', !!(s.biz && Object.keys(s.biz).length)], ['Wear a hat', (s.hat || 0) > 0], ['Snap a postcard', tr.photo], ['Play a live round', tr.round],
    ];
    const done = TRY.filter((t) => t[1]).length;
    const tc = el('div', { class: 'card' }, el('div', { class: 'row' }, el('h3', {}, 'Things to try'), el('span', { class: 'small' }, `${done}/${TRY.length}`)));
    const left = TRY.filter((t) => !t[1]).slice(0, 6);
    if (!left.length) tc.append(el('p', {}, 'You have tried everything the city has. Respect.'));
    for (const [label] of left) tc.append(el('div', { class: 'row', style: 'margin:4px 0' }, el('span', {}, '○ ' + label)));
    if (left.length && TRY.length - done > left.length) tc.append(el('p', { class: 'small' }, `and ${TRY.length - done - left.length} more`));
    body.append(tc);
    const dc = el('div', { class: 'card' }, el('h3', {}, 'Today’s challenges'));
    for (const id of s.daily.ids) {
      const def = DAILY_POOL.find((x) => x.id === id);
      const prog = Math.min(def.goal, Math.floor(s.daily.prog[id] || 0));
      const done = s.daily.done.includes(id);
      dc.append(el('div', { class: 'row', style: 'margin:6px 0' }, el('span', {}, (done ? '✔ ' : '') + def.text), el('span', { class: 'small' }, `${prog}/${def.goal}`)));
    }
    dc.append(el('p', { class: 'small', style: 'margin:6px 0 0' }, 'Each one pays 150 XP and ₹500. New ones at midnight.'));
    body.append(dc);
    body.append(el('div', { class: 'card' }, el('h3', {}, 'Exploring'),
      el('p', {}, `${s.finds.length}/100 golden shells · ${s.views.length}/${VIEWPOINTS.length} viewpoints · ${g.exploredCount()}/${g.landChunks} areas`),
      el('p', { class: 'small' }, 'Shells hide on rooftops, beaches, hilltops, station roofs, by the creek and on the island out at sea.')));
    const un = el('div', { class: 'card' }, el('h3', {}, 'Unlocks'));
    for (const u of UNLOCKS) un.append(el('div', { class: 'row', style: 'margin:4px 0' }, el('span', {}, (L.level >= u.lvl ? '✔ ' : '') + u.name), el('span', { class: 'small' }, `Level ${u.lvl}`)));
    body.append(un);
    const have = s.badges || [];
    const bc = el('div', { class: 'card' }, el('div', { class: 'row' }, el('h3', {}, 'Badges'), el('span', { class: 'small' }, `${have.length}/${BADGES.length}`)));
    for (const b of BADGES) {
      const got = have.includes(b.id);
      bc.append(el('div', { class: 'row', style: `margin:4px 0;${got ? '' : 'opacity:0.55'}` }, el('span', {}, (got ? '✔ ' : '') + b.name), el('span', { class: 'small' }, b.desc)));
    }
    body.append(bc);
    const st = s.stats;
    body.append(el('div', { class: 'card' }, el('h3', {}, 'Stats'), el('p', {}, `Deliveries ${st.deliveries} · Fares ${st.fares} · Races ${st.races} · Rooftop runs ${st.runs} · Train rides ${st.trainRides} · Driven ${(st.distance / 1000).toFixed(1)} km`)));
  }
}

export { ISLAND, TALLEST, lineCoord, chunkInfo };
