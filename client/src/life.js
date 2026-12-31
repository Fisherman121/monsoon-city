// City life around the player: people chatting in groups, stall vendors and
// their customers, stray dogs and cows. Built per chunk from the chunk's
// seed, so the same corner of town always has the same regulars. Local to
// each player (not synced), like traffic.
import * as THREE from 'three';
import {
  CHUNK, NCH, HALF, chunkOf, chunkMin, chunkInfo, genChunk, groundHeight, roadAt, buildingsNear, lineHasRoad, lineCoord, roadPos, rng,
} from '../../shared/world.js';
import { makePerson, animatePerson, SKIN_TONES, HAIR } from './models.js';
import { Builder } from './geom.js';

const SHIRTS = ['#e74c3c', '#3498db', '#f1c40f', '#ecf0f1', '#9b59b6', '#1abc9c', '#e67e22', '#c0392b', '#2c3e50', '#fd79a8', '#7cb342', '#ff8a65'];
const SAREE = ['#d81b60', '#8e24aa', '#f4511e', '#00897b', '#fdd835', '#3949ab'];

// what people say when you talk to them: local colour and the odd tip
const LINES = [
  'Arre, this rain! My chappals are swimming.',
  'They say someone hid golden shells on the old town rooftops.',
  'Lal Maidan has a football game going most evenings. Go kick something.',
  'The lighthouse view is worth the climb. Look for the viewpoints.',
  'Deliveries pay extra in the rain. My cousin made a fortune last monsoon.',
  'Hold jump while you fall and your umbrella opens. Saved my life once.',
  'The ATM in the market gives you a little something every day.',
  'Buses stop at the red shelters. Thirty rupees to anywhere.',
  'When the storm floods the streets, the relief camp needs boats.',
  'Have you tried the chai at the corner? Best on the island.',
  'There are ramps out by the docks and the hills. People fly off them.',
  'The ruins on the island out at sea... nobody goes there. Except you, maybe.',
  'My son wants a sports bike. I told him: first, a bicycle.',
  'Mind the cows. They have right of way, everyone knows that.',
  'Live rounds start every few minutes. Chor Police is my favourite.',
  'The trains go all the way round. Hop on at any station.',
];
const VENDOR_LINES = ['Fresh, fresh! Only twenty rupees.', 'Best price for you, boss.', 'Take two, I give discount.', 'Rain or shine, I am here.'];

function bubbleTexture(text) {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#f6efe1';
  g.strokeStyle = '#05060a';
  g.lineWidth = 4;
  g.beginPath();
  g.roundRect(6, 6, 84, 40, 12);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(34, 44);
  g.lineTo(30, 58);
  g.lineTo(46, 44);
  g.fill();
  g.stroke();
  g.fillRect(30, 40, 18, 5);
  g.fillStyle = '#05060a';
  g.font = '24px Bungee, Impact, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 48, 28);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const BUBBLES = ['...', '!', '?', 'HA HA', '♪', '₹', 'NAMASTE'];
let bubbleMats = null;
function bubbleMat(i) {
  if (!bubbleMats) bubbleMats = BUBBLES.map((b) => new THREE.SpriteMaterial({ map: bubbleTexture(b), depthWrite: false }));
  return bubbleMats[i];
}

// ------------------------------------------------------------------ animals
const animalMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
function part(fill) {
  const b = new Builder(false);
  fill(b);
  return new THREE.Mesh(b.build(), animalMat);
}
const animalGeo = new Map();
function cachedPart(key, fill) {
  let m = animalGeo.get(key);
  if (!m) {
    m = part(fill).geometry;
    m.userData.shared = true;
    animalGeo.set(key, m);
  }
  return new THREE.Mesh(m, animalMat);
}

function makeDog(color) {
  const g = new THREE.Group();
  const body = cachedPart('dog' + color, (b) => {
    b.box(0, 0.38, 0, 0.32, 0.3, 0.75, color);
    b.box(0, 0.55, 0.42, 0.26, 0.26, 0.3, color);
    b.box(0, 0.5, 0.62, 0.14, 0.12, 0.14, '#3b2a20');
    b.box(-0.1, 0.78, 0.4, 0.07, 0.12, 0.06, color);
    b.box(0.1, 0.78, 0.4, 0.07, 0.12, 0.06, color);
  });
  g.add(body);
  const legs = [];
  for (const [x, z] of [[-0.1, 0.27], [0.1, 0.27], [-0.1, -0.27], [0.1, -0.27]]) {
    const p = new THREE.Group();
    p.position.set(x, 0.4, z);
    p.add(cachedPart('dogleg' + color, (b) => b.box(0, -0.4, 0, 0.08, 0.4, 0.08, color)));
    g.add(p);
    legs.push(p);
  }
  const tail = new THREE.Group();
  tail.position.set(0, 0.62, -0.37);
  tail.add(cachedPart('dogtail' + color, (b) => b.box(0, 0, -0.02, 0.06, 0.06, 0.3, color)));
  tail.rotation.x = -0.6;
  g.add(tail);
  g.userData = { legs, tail, phase: Math.random() * 6 };
  return g;
}

function makeCow(color) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  body.add(cachedPart('cow' + color, (b) => {
    b.box(0, 0.75, 0, 0.75, 0.7, 1.7, color);
    b.box(0, 1.35, 0.35, 0.45, 0.28, 0.4, color); // hump
    b.box(0, 0.62, -0.88, 0.06, 0.6, 0.06, color); // tail
    b.box(0, 0.6, 0.35, 0.5, 0.15, 0.4, '#e8e2d4');
  }));
  const head = new THREE.Group();
  head.position.set(0, 1.25, 0.85);
  head.add(cachedPart('cowhead' + color, (b) => {
    b.box(0, -0.3, 0.15, 0.36, 0.42, 0.5, color);
    b.box(0, -0.32, 0.38, 0.3, 0.2, 0.12, '#c9a28c');
    b.box(-0.2, 0.06, 0.05, 0.06, 0.25, 0.06, '#d8cfc0');
    b.box(0.2, 0.06, 0.05, 0.06, 0.25, 0.06, '#d8cfc0');
    b.box(-0.27, -0.12, 0.08, 0.16, 0.08, 0.1, color);
    b.box(0.27, -0.12, 0.08, 0.16, 0.08, 0.1, color);
  }));
  body.add(head);
  g.add(body);
  const legs = [];
  for (const [x, z] of [[-0.26, 0.6], [0.26, 0.6], [-0.26, -0.6], [0.26, -0.6]]) {
    const p = new THREE.Group();
    p.position.set(x, 0.78, z);
    p.add(cachedPart('cowleg' + color, (b) => b.box(0, -0.78, 0, 0.14, 0.78, 0.14, color)));
    g.add(p);
    legs.push(p);
  }
  g.userData = { legs, head, body, phase: Math.random() * 6 };
  return g;
}

// ------------------------------------------------------------------ the module
export class CityLife {
  constructor(game) {
    this.game = game;
    this.areas = new Map(); // chunk key -> { people, animals, groups }
    this.people = [];
    this.animals = [];
    this.groups = [];
    this.tmp = [];
    this.lastKey = -1;
  }

  key(cx, cz) {
    return cx * 64 + cz;
  }

  freeSpot(r, x0, z0, pad = 2) {
    for (let i = 0; i < 14; i++) {
      const x = x0 + 14 + r() * (CHUNK - 28);
      const z = z0 + 14 + r() * (CHUNK - 28);
      if (roadAt(x, z)) continue;
      if (groundHeight(x, z) < 0.6) continue;
      let ok = true;
      for (const b of buildingsNear(x, z, this.tmp)) if (Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad) ok = false;
      if (ok) return { x, z };
    }
    return null;
  }

  person(x, z, yaw, role, r, extra = {}) {
    const woman = r() < 0.45;
    const mesh = makePerson({
      shirt: woman ? SAREE[Math.floor(r() * SAREE.length)] : SHIRTS[Math.floor(r() * SHIRTS.length)],
      pants: woman ? SAREE[Math.floor(r() * SAREE.length)] : r() < 0.5 ? '#2d3436' : '#4b5d6e',
      skin: SKIN_TONES[Math.floor(r() * SKIN_TONES.length)],
      hair: HAIR[Math.floor(r() * HAIR.length)],
      umbrella: ['#1b1b1b', '#c0392b', '#2471a3', '#8e44ad'][Math.floor(r() * 4)],
      still: !['bowler', 'fielder'].includes(role),
    });
    const y = groundHeight(x, z);
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    this.game.scene.add(mesh);
    const p = { mesh, x, z, y, yaw, baseYaw: yaw, role, talkT: 0, waveT: 0, faceT: 0, down: 0, bubble: null, bubbleT: 0, ...extra };
    this.people.push(p);
    return p;
  }

  populate(cx, cz) {
    const area = { people: [], animals: [], groups: [] };
    const info = chunkInfo(cx, cz);
    if (!info.land) return area;
    const c = genChunk(cx, cz);
    const r = rng(cx * 7919 + cz * 104729 + 13);
    const x0 = chunkMin(cx), z0 = chunkMin(cz);
    const t = info.type;
    const budget = this.game.quality.peds * 2.2;
    const mk = (x, z, yaw, role, extra) => {
      if (this.people.length >= budget) return null;
      const p = this.person(x, z, yaw, role, r, extra);
      area.people.push(p);
      return p;
    };
    const group = (x, z, n) => {
      const g = { x, z, members: [], speaker: 0, t: 0, laughT: 0 };
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + r() * 0.4;
        const px = x + Math.cos(a) * 0.95, pz = z + Math.sin(a) * 0.95;
        const p = mk(px, pz, Math.atan2(x - px, z - pz), 'group', { group: g });
        if (p) g.members.push(p);
      }
      if (!g.members.length) return;
      area.groups.push(g);
      this.groups.push(g);
    };
    if (t === 'market') {
      let vendors = 0;
      for (const pr of c.props) {
        if (pr.t !== 'stall' || vendors >= 6 || r() > 0.5) continue;
        const fx = Math.sin(pr.rot), fz = Math.cos(pr.rot);
        if (!mk(pr.x - fx * 1.25, pr.z - fz * 1.25, pr.rot, 'vendor')) break;
        if (r() < 0.4) mk(pr.x + fx * 1.45, pr.z + fz * 1.45, pr.rot + Math.PI, 'customer', { leaveT: 8 + r() * 20 });
        vendors++;
      }
      const mx = x0 + 64, mz = z0 + 64;
      const a = r() * Math.PI * 2;
      group(mx + Math.cos(a) * 9, mz + Math.sin(a) * 9, 2 + Math.floor(r() * 2));
    } else if (['old', 'res', 'cbd', 'village', 'park', 'beachfront', 'hills'].includes(t)) {
      const n = t === 'park' ? 2 : t === 'hills' ? (r() < 0.4 ? 1 : 0) : 1;
      for (let i = 0; i < n; i++) {
        const s = this.freeSpot(r, x0, z0);
        if (s) group(s.x, s.z, 2 + Math.floor(r() * 2));
      }
    }
    // gully cricket on open ground
    if ((t === 'park' || t === 'res' || t === 'village') && !c.field && r() < (t === 'park' ? 0.7 : 0.3) && !this.cricket) {
      const s = this.freeSpot(r, x0, z0, 6);
      if (s) {
        const yaw = r() < 0.5 ? 0 : Math.PI / 2;
        const fx = Math.sin(yaw), fz = Math.cos(yaw);
        const L = 9; // pitch length, a little short like a street game
        const bat = mk(s.x + fx * L / 2, s.z + fz * L / 2, yaw + Math.PI, 'batter');
        const bowl = mk(s.x - fx * L / 2, s.z - fz * L / 2, yaw, 'bowler');
        const fielders = [];
        for (let i = 0; i < 3; i++) {
          const a = r() * Math.PI * 2;
          const f = mk(s.x + Math.cos(a) * 12, s.z + Math.sin(a) * 12, 0, 'fielder');
          if (f) fielders.push(f);
        }
        if (bat && bowl) {
          if (!this.cricketParts) {
            const ballG = new THREE.SphereGeometry(0.12, 6, 4);
            const stG = new THREE.BoxGeometry(0.35, 0.7, 0.06);
            ballG.userData.shared = stG.userData.shared = true;
            this.cricketParts = { ballG, stG, ballM: new THREE.MeshLambertMaterial({ color: '#c0392b' }), stM: new THREE.MeshLambertMaterial({ color: '#e8d9b0' }) };
          }
          const CP = this.cricketParts;
          const ball = new THREE.Mesh(CP.ballG, CP.ballM);
          this.game.scene.add(ball);
          // stumps
          const st = new THREE.Mesh(CP.stG, CP.stM);
          st.position.set(s.x + fx * (L / 2 + 0.7), groundHeight(s.x, s.z) + 0.35, s.z + fz * (L / 2 + 0.7));
          st.rotation.y = yaw;
          this.game.scene.add(st);
          area.extra = [ball, st];
          this.cricket = { bat, bowl, fielders, ball, s, yaw, L, phase: 'runup', t: 2, bx: 0, bz: 0, by: 0, vx: 0, vy: 0, vz: 0, chaser: null, area };
          for (const f of fielders) f.baseYaw = Math.atan2(s.x - f.x, s.z - f.z);
          for (const f of fielders) f.home = { x: f.x, z: f.z };
        }
      }
    }
    // animals
    const animalCap = this.animals.length < 7;
    if (animalCap && ['old', 'market', 'village', 'res'].includes(t) && r() < 0.5) {
      const s = this.freeSpot(r, x0, z0, 1);
      if (s) {
        const mesh = makeDog(['#b5835a', '#e3c9a0', '#3b2a20', '#d9d4c7'][Math.floor(r() * 4)]);
        this.game.scene.add(mesh);
        const a = { kind: 'dog', mesh, x: s.x, z: s.z, y: 0, yaw: r() * 6, home: { ...s }, target: null, wait: r() * 4, follow: 0, speed: 0, barkT: 0 };
        area.animals.push(a);
      }
    }
    if (animalCap && ['old', 'village', 'market'].includes(t) && r() < 0.3) {
      // cows like to stand in the road
      let s = null;
      if (r() < 0.6 && lineHasRoad('v', cx, cz)) { const zz = z0 + 30 + r() * 68; s = { x: roadPos('v', cx, zz) + (r() < 0.5 ? -2 : 2), z: zz }; }
      else s = this.freeSpot(r, x0, z0, 2);
      if (s && groundHeight(s.x, s.z) > 0.6) {
        const mesh = makeCow(['#e8e2d4', '#cfc6b8', '#8d7b68', '#f2efe8'][Math.floor(r() * 4)]);
        this.game.scene.add(mesh);
        area.animals.push({ kind: 'cow', mesh, x: s.x, z: s.z, y: 0, yaw: r() * 6, home: { ...s }, target: null, wait: 3 + r() * 6, speed: 0, mooT: 0, graze: r() < 0.5 });
      }
    }
    for (const a of area.animals) this.animals.push(a);
    return area;
  }

  release(area) {
    if (this.cricket && this.cricket.area === area) {
      if (this.batting) this.endBatting();
      this.cricket = null;
    }
    for (const m of area.extra || []) this.game.scene.remove(m);
    for (const p of area.people) {
      this.game.scene.remove(p.mesh);
      const i = this.people.indexOf(p);
      if (i >= 0) this.people.splice(i, 1);
    }
    for (const a of area.animals) {
      if (a.follow > 0) continue; // a dog following you keeps following
      this.game.scene.remove(a.mesh);
      const i = this.animals.indexOf(a);
      if (i >= 0) this.animals.splice(i, 1);
    }
    for (const g of area.groups) {
      const i = this.groups.indexOf(g);
      if (i >= 0) this.groups.splice(i, 1);
    }
  }

  update(dt, t, weather) {
    const g = this.game;
    const f = g.focus;
    const cx = chunkOf(f.x), cz = chunkOf(f.z);
    const k = this.key(cx, cz);
    if (k !== this.lastKey) {
      this.lastKey = k;
      // populate 3x3, drop anything beyond 5x5
      const order = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
      // drop far areas first so their people free up the budget
      for (const [kk, area] of this.areas) {
        const a = Math.floor(kk / 64), b = kk % 64;
        if (Math.abs(a - cx) > 2 || Math.abs(b - cz) > 2) {
          this.release(area);
          this.areas.delete(kk);
        }
      }
      // fill the nearest first, one area per frame so a new street never
      // costs a stutter
      this.pending = [];
      for (const [i, j] of order) {
        const a = cx + i, b = cz + j;
        if (a < 0 || b < 0 || a >= NCH || b >= NCH) continue;
        const kk = this.key(a, b);
        if (!this.areas.has(kk)) this.pending.push([a, b, kk]);
      }
    }
    if (this.pending && this.pending.length) {
      const [a, b, kk] = this.pending.shift();
      if (!this.areas.has(kk)) this.areas.set(kk, this.populate(a, b));
    }
    const rain = weather.rain;
    const me = g.driving ? g.driving.veh.pos : g.walker.pos;

    // groups take turns talking, sometimes all laugh
    for (const gr of this.groups) {
      gr.t -= dt;
      if (gr.t <= 0) {
        gr.t = 2 + Math.random() * 3.5;
        gr.speaker = Math.floor(Math.random() * gr.members.length);
        const sp = gr.members[gr.speaker];
        if (sp && !sp.down && Math.random() < 0.6) this.say(sp, Math.random() < 0.15 ? 3 : Math.random() < 0.5 ? 0 : Math.floor(Math.random() * 3), 2.2);
        if (Math.random() < 0.15) gr.laughT = 1.2;
      }
      gr.laughT -= dt;
    }

    for (const p of this.people) {
      const d = Math.hypot(p.x - f.x, p.z - f.z);
      if (p.down > 0) {
        p.down -= dt;
        p.mesh.rotation.x = Math.min(Math.PI / 2, p.mesh.rotation.x + dt * 6);
        if (p.down <= 0) p.mesh.rotation.x = 0;
        continue;
      }
      // knocked by the player's vehicle
      if (g.driving) {
        const v = g.driving.veh;
        if (Math.hypot(p.x - v.pos.x, p.z - v.pos.z) < 1.5 && Math.abs(v.speed) > 3) {
          p.down = 3;
          g.sound.play('bump');
          g.activities.onBumpPed();
          continue;
        }
      }
      if (d > 70 || (this.batting && this.cricket && p === this.cricket.bat)) {
        p.mesh.visible = false;
        continue;
      }
      p.mesh.visible = true;
      p.y = groundHeight(p.x, p.z);
      p.mesh.position.set(p.x, p.y + (p.group && p.group.laughT > 0 ? Math.abs(Math.sin(t / 90)) * 0.05 : 0), p.z);
      // face the player while you talk to them, otherwise their usual way
      let yaw = p.baseYaw;
      if (p.faceT > 0) {
        p.faceT -= dt;
        yaw = Math.atan2(me.x - p.x, me.z - p.z);
      }
      p.yaw += (((yaw - p.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 5);
      p.mesh.rotation.y = p.yaw;
      // customers move on after a while and someone new turns up
      if (p.role === 'customer') {
        p.leaveT -= dt;
        if (p.leaveT <= 0) {
          p.leaveT = 10 + Math.random() * 25;
          p.mesh.visible = false;
          p.hiddenT = 4 + Math.random() * 8;
        }
        if (p.hiddenT > 0) {
          p.hiddenT -= dt;
          p.mesh.visible = p.hiddenT <= 0;
          if (p.hiddenT > 0) continue;
        }
      }
      if (p.role === 'bowler' && this.cricket && this.cricket.bowl === p) continue; // the cricket code poses the bowler
      let pose = p.runT > 0 ? 'run' : 'idle';
      if (p.runT > 0) p.runT -= dt;
      const speaking = p.group ? p.group.members[p.group.speaker] === p : p.role === 'customer' ? Math.sin(t / 900 + p.x) > 0.3 : false;
      if (p.talkT > 0) {
        p.talkT -= dt;
        pose = 'talk';
      } else if (speaking) pose = 'talk';
      if (p.role === 'vendor' && d < 10 && !g.driving && Math.random() < dt * 0.15) this.say(p, 5, 1.8);
      if (p.waveT > 0) {
        p.waveT -= dt;
        pose = 'wave';
      }
      const umb = p.mesh.userData.umbrella;
      if (umb) umb.visible = rain > 0.25 && p.role !== 'vendor';
      animatePerson(p.mesh, pose, 0, dt);
      if (p.bubble) {
        p.bubbleT -= dt;
        p.bubble.visible = p.bubbleT > 0 && d < 40;
      }
    }

    this.updateAnimals(dt, t, me);
    this.updateCricket(dt, me);
  }

  // the player takes the bat for one over of six balls
  startBatting() {
    const c = this.cricket;
    const g = this.game;
    if (!c) return;
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    this.batting = { balls: 0, runs: 0, last: '', swung: false };
    c.bat.mesh.visible = false;
    c.phase = 'runup';
    c.t = 2.5;
    const w = g.walker;
    w.pos.x = c.s.x + fx * c.L / 2;
    w.pos.z = c.s.z + fz * c.L / 2;
    w.vel = { x: 0, y: 0, z: 0 };
    g.cam.yaw = c.yaw + Math.PI;
    g.ui.toast(g.input.touch ? 'Tap Jump just as the ball reaches you.' : 'Press Space just as the ball reaches you.', 'good', 4000);
  }

  endBatting() {
    const g = this.game;
    const b = this.batting;
    const c = this.cricket;
    this.batting = null;
    if (c) c.bat.mesh.visible = true;
    if (!b) return;
    g.ui.toast(`${b.runs} run${b.runs === 1 ? '' : 's'} off ${b.balls} ball${b.balls === 1 ? '' : 's'}.${b.runs >= 20 ? ' The street goes wild!' : ''}`, 'good', 5000);
    if (b.runs > 0) {
      g.addMoney(b.runs * 10, 'gully cricket');
      g.activities.xp(10 + b.runs * 3, 'Gully cricket');
    }
    g.activities.bump('cricket', b.runs);
  }

  // where the batter stands, facing the bowler
  crease() {
    const c = this.cricket;
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    return { x: c.s.x + fx * c.L / 2, z: c.s.z + fz * c.L / 2, yaw: c.yaw + Math.PI };
  }

  swing() {
    const c = this.cricket;
    const b = this.batting;
    if (!c || !b || b.swung) return;
    b.swingT = 0.35;
    if (c.phase !== 'ball') return;
    b.swung = true;
    const k = 1 - c.t / 0.7;
    const q = 1 - Math.abs(k - 0.95) / 0.22;
    if (q <= 0) return; // too early or too late: the ball goes past
    this.hitBall(Math.min(1, q));
  }

  hitBall(q) {
    const c = this.cricket;
    const a = c.yaw + Math.PI + (Math.random() - 0.5) * (0.4 + (1 - q) * 1.8);
    const sp = this.batting ? 8 + q * 20 : 9 + Math.random() * 10;
    c.vx = Math.sin(a) * sp;
    c.vz = Math.cos(a) * sp;
    c.vy = this.batting ? 2 + q * 10 : 3 + Math.random() * 7;
    c.bx = c.ball.position.x;
    c.by = c.ball.position.y;
    c.bz = c.ball.position.z;
    c.hitFrom = { x: c.bx, z: c.bz };
    c.firstBounce = null;
    c.phase = 'hit';
    c.t = this.batting ? 4 : 7;
    const s = this.game.sound;
    if (s && s.ok) s.tone(this.batting ? 700 + q * 500 : 900, 0.06, 'square', this.batting ? 0.12 : 0.05);
    // nearest fielder goes after it
    let best = null, bd = Infinity;
    for (const f of c.fielders) {
      const d = Math.hypot(f.x - (c.bx + c.vx), f.z - (c.bz + c.vz));
      if (d < bd) {
        bd = d;
        best = f;
      }
    }
    c.chaser = best;
  }

  // runs for the ball that has just finished
  scoreBall() {
    const c = this.cricket;
    const b = this.batting;
    if (!b) return;
    let runs = 0, word = 'Dot ball';
    if (c.hitFrom) {
      const far = Math.hypot(c.bx - c.hitFrom.x, c.bz - c.hitFrom.z);
      const fly = c.firstBounce ? Math.hypot(c.firstBounce.x - c.hitFrom.x, c.firstBounce.z - c.hitFrom.z) : far;
      if (fly > 30) [runs, word] = [6, 'SIX!'];
      else if (far > 28) [runs, word] = [4, 'FOUR!'];
      else if (far > 18) [runs, word] = [2, 'Two runs'];
      else if (far > 7) [runs, word] = [1, 'A single'];
      else word = 'Blocked';
    } else word = Math.random() < 0.3 ? 'Swing and a miss!' : 'Dot ball';
    b.runs += runs;
    b.balls++;
    b.last = word;
    const g = this.game;
    if (runs >= 4) {
      g.ui.center(word, 1400);
      g.sound.play('win');
      for (const f of c.fielders) this.say(f, 1, 1.5);
    } else g.ui.toast(word, runs ? 'good' : '', 1600);
    c.hitFrom = null;
    b.swung = false;
    if (b.balls >= 6) this.endBatting();
  }

  battingObjective() {
    const b = this.batting;
    if (!b) return null;
    return { title: `Gully cricket · ${b.runs} runs`, text: `Ball ${Math.min(6, b.balls + 1)} of 6. ${this.game.input.touch ? 'Tap Jump' : 'Press Space'} as the ball arrives. Walk away to stop.` };
  }

  // a little game of cricket: run-up, bowl, hit, someone fetches it
  updateCricket(dt, me) {
    const c = this.cricket;
    if (!c) return;
    const { bat, bowl, s, yaw, L } = c;
    if (Math.hypot(s.x - me.x, s.z - me.z) > 90) return;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const gy = groundHeight(s.x, s.z);
    c.t -= dt;
    const pose = (p, ps) => animatePerson(p.mesh, ps, 0, dt);
    if (c.phase === 'runup') {
      // bowler trots in from behind the far end
      const k = Math.max(0, c.t / 2);
      bowl.x = s.x - fx * (L / 2 + k * 5);
      bowl.z = s.z - fz * (L / 2 + k * 5);
      bowl.mesh.position.set(bowl.x, gy, bowl.z);
      bowl.mesh.rotation.y = yaw;
      pose(bowl, 'run');
      c.ball.position.set(bowl.x + fx * 0.3, gy + 1.6, bowl.z + fz * 0.3);
      if (c.t <= 0) {
        c.phase = 'ball';
        c.t = 0.7;
        c.bx = bowl.x;
        c.bz = bowl.z;
        c.by = gy + 2;
      }
    } else if (c.phase === 'ball' && this.batting) {
      // the ball comes on past the crease until you swing or it's gone
      const k = 1 - c.t / 0.7;
      c.ball.position.set(s.x - fx * L / 2 + fx * L * k, gy + 2 - Math.min(k, 1) * 1.4 + Math.sin(Math.min(k, 1) * Math.PI) * 0.3, s.z - fz * L / 2 + fz * L * k);
      pose(bowl, 'idle');
      if (k > 1.25) {
        c.hitFrom = null;
        this.scoreBall();
        c.phase = 'return';
        c.t = 2;
      }
    } else if (c.phase === 'ball') {
      const k = 1 - c.t / 0.7;
      c.ball.position.set(s.x - fx * L / 2 + fx * L * k, gy + 2 - k * 1.4 + Math.sin(k * Math.PI) * 0.3, s.z - fz * L / 2 + fz * L * k);
      pose(bowl, 'idle');
      if (c.t <= 0) {
        // swing!
        bat.talkT = 0.4;
        c.phase = 'hit';
        const a = yaw + Math.PI + (Math.random() - 0.5) * 2.4;
        const sp = 9 + Math.random() * 10;
        c.vx = Math.sin(a) * sp;
        c.vz = Math.cos(a) * sp;
        c.vy = 3 + Math.random() * 7;
        c.bx = c.ball.position.x;
        c.by = c.ball.position.y;
        c.bz = c.ball.position.z;
        this.game.sound && this.game.sound.ok && this.game.sound.tone(900, 0.05, 'square', 0.05);
        // nearest fielder goes after it
        let best = null, bd = Infinity;
        for (const f of c.fielders) {
          const d = Math.hypot(f.x - (c.bx + c.vx), f.z - (c.bz + c.vz));
          if (d < bd) {
            bd = d;
            best = f;
          }
        }
        c.chaser = best;
        c.t = 7;
      }
    } else if (c.phase === 'hit') {
      // ball flies and rolls
      c.vy -= 18 * dt;
      c.bx += c.vx * dt;
      c.bz += c.vz * dt;
      c.by += c.vy * dt;
      const g = groundHeight(c.bx, c.bz) + 0.12;
      if (c.by < g) {
        if (!c.firstBounce) c.firstBounce = { x: c.bx, z: c.bz };
        c.by = g;
        c.vy = Math.abs(c.vy) * 0.35;
        c.vx *= 0.8;
        c.vz *= 0.8;
      }
      c.ball.position.set(c.bx, c.by, c.bz);
      const f = c.chaser;
      if (f) {
        const dx = c.bx - f.x, dz = c.bz - f.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.6) {
          f.x += (dx / d) * 4.5 * dt;
          f.z += (dz / d) * 4.5 * dt;
          f.baseYaw = Math.atan2(dx, dz);
          f.runT = 0.2;
        } else c.t = Math.min(c.t, 0.3);
      }
      if (c.t <= 0) {
        if (Math.random() < 0.25) this.say(f || bat, 1, 1.5);
        if (this.batting) this.scoreBall();
        c.phase = 'return';
        c.t = 3;
      }
    } else if (c.phase === 'return') {
      // throw back to the bowler and everyone walks back
      const k = Math.min(1, 1 - c.t / 3);
      c.ball.position.lerp(new THREE.Vector3(bowl.x, gy + 1.5, bowl.z), Math.min(1, dt * 3));
      for (const f of c.fielders) {
        const dx = f.home.x - f.x, dz = f.home.z - f.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.3) {
          f.x += (dx / d) * 2 * dt;
          f.z += (dz / d) * 2 * dt;
          f.runT = 0.2;
        }
      }
      void k;
      if (c.t <= 0) {
        c.phase = 'runup';
        c.t = 2;
        for (const f of c.fielders) f.baseYaw = Math.atan2(s.x - f.x, s.z - f.z);
      }
    }
  }

  // show a speech bubble over someone's head
  say(p, kind, secs) {
    if (!p.bubble) {
      p.bubble = new THREE.Sprite(bubbleMat(kind));
      p.bubble.scale.set(0.9, 0.6, 1);
      p.bubble.position.set(0.25, 2.55, 0);
      p.mesh.add(p.bubble);
    }
    p.bubble.material = bubbleMat(kind);
    p.bubbleT = secs;
    p.talkT = Math.max(p.talkT, secs);
  }

  updateAnimals(dt, t, me) {
    const g = this.game;
    const onFoot = !g.driving;
    for (const a of this.animals) {
      const d = Math.hypot(a.x - me.x, a.z - me.z);
      if (d > 80 && a.follow <= 0) {
        a.mesh.visible = false;
        continue;
      }
      a.mesh.visible = true;
      let tx = null, tz = null, speed = 0;
      if (a.kind === 'dog') {
        a.barkT -= dt;
        if (a.follow > 0) {
          a.follow -= dt;
          // trot along behind you
          if (d > 3) {
            tx = me.x;
            tz = me.z;
            speed = Math.min(g.driving ? 9 : 6.5, d * 1.4);
          }
          if (a.follow <= 0) a.home = { x: a.x, z: a.z };
        } else if (!onFoot && d < 14 && Math.abs(g.driving.veh.speed) > 5) {
          // chase passing scooters and cars for a bit, barking
          tx = me.x;
          tz = me.z;
          speed = 7;
          if (a.barkT <= 0) {
            this.bark(a);
            a.barkT = 1.2 + Math.random();
          }
        } else if (onFoot && d < 5) {
          // come and sniff you
          if (d > 1.6) {
            tx = me.x;
            tz = me.z;
            speed = 1.6;
          }
        } else {
          a.wait -= dt;
          if (a.wait <= 0) {
            a.wait = 2 + Math.random() * 6;
            const ang = Math.random() * Math.PI * 2;
            a.target = Math.random() < 0.6 ? { x: a.home.x + Math.cos(ang) * 10, z: a.home.z + Math.sin(ang) * 10 } : null;
          }
          if (a.target) {
            tx = a.target.x;
            tz = a.target.z;
            speed = 1.8;
          }
        }
      } else {
        // cows wander slowly and graze
        a.mooT -= dt;
        a.wait -= dt;
        if (a.wait <= 0) {
          a.wait = 6 + Math.random() * 10;
          const ang = Math.random() * Math.PI * 2;
          a.target = Math.random() < 0.5 ? { x: a.home.x + Math.cos(ang) * 6, z: a.home.z + Math.sin(ang) * 6 } : null;
          a.graze = !a.target && Math.random() < 0.6;
        }
        if (a.target) {
          tx = a.target.x;
          tz = a.target.z;
          speed = 0.7;
        }
        if (a.fleeT > 0) {
          a.fleeT -= dt;
          speed = 2.2;
        }
      }
      if (tx !== null) {
        const dx = tx - a.x, dz = tz - a.z;
        const l = Math.hypot(dx, dz);
        if (l < 0.6) {
          if (a.kind === 'dog' || !a.fleeT) a.target = null;
          speed = 0;
        } else {
          const want = Math.atan2(dx, dz);
          a.yaw += (((want - a.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 4);
        }
      }
      a.speed += (speed - a.speed) * Math.min(1, dt * 4);
      if (a.speed > 0.05) {
        const nx = a.x + Math.sin(a.yaw) * a.speed * dt;
        const nz = a.z + Math.cos(a.yaw) * a.speed * dt;
        // stay out of buildings and water
        let ok = groundHeight(nx, nz) > 0.3;
        if (ok) for (const b of buildingsNear(nx, nz, this.tmp)) if (Math.abs(nx - b.x) < b.w / 2 + 0.4 && Math.abs(nz - b.z) < b.d / 2 + 0.4 && b.top > groundHeight(nx, nz) + 1) ok = false;
        if (ok) {
          a.x = nx;
          a.z = nz;
        } else {
          a.target = null;
          a.yaw += Math.PI * 0.6;
        }
      }
      a.y = groundHeight(a.x, a.z);
      a.mesh.position.set(a.x, a.y, a.z);
      a.mesh.rotation.y = a.yaw;
      // legs and tail
      const u = a.mesh.userData;
      u.phase += dt * (a.kind === 'dog' ? 4 + a.speed * 3 : 1 + a.speed * 2.5);
      const sw = Math.sin(u.phase) * Math.min(1, a.speed / (a.kind === 'dog' ? 2 : 0.7)) * 0.6;
      u.legs[0].rotation.x = sw;
      u.legs[3].rotation.x = sw;
      u.legs[1].rotation.x = -sw;
      u.legs[2].rotation.x = -sw;
      if (u.tail) u.tail.rotation.y = Math.sin(t / (a.follow > 0 || (onFoot && d < 5) ? 70 : 300)) * 0.7;
      if (u.head) u.head.rotation.x = a.graze ? 0.9 : Math.sin(u.phase * 0.3) * 0.08;
    }
  }

  bark(a) {
    const s = this.game.sound;
    if (!s || !s.ok) return;
    s.tone(420, 0.09, 'square', 0.05, -180);
    s.tone(380, 0.08, 'square', 0.04, -160, 0.16);
  }
  moo() {
    const s = this.game.sound;
    if (!s || !s.ok) return;
    s.tone(140, 0.9, 'sawtooth', 0.05, -40);
  }

  // things to do with the person or animal in front of you
  interaction(p) {
    const g = this.game;
    if (g.driving) return null;
    const c = this.cricket;
    if (c && !this.batting && Math.hypot(c.bat.x - p.x, c.bat.z - p.z) < 2.6) return { label: 'Ask to bat (one over)', use: () => this.startBatting() };
    let best = null, bd = 2.4;
    for (const q of this.people) {
      if (q.down > 0 || !q.mesh.visible) continue;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < bd) {
        bd = d;
        best = q;
      }
    }
    for (const a of this.animals) {
      const d = Math.hypot(a.x - p.x, a.z - p.z);
      if (d < bd + (a.kind === 'cow' ? 1 : 0)) {
        bd = d;
        best = a;
      }
    }
    if (!best) return null;
    if (best.kind === 'dog') return { label: best.follow > 0 ? 'Pat the dog' : 'Pat the dog (it might follow you)', use: () => this.patDog(best) };
    if (best.kind === 'cow') return { label: 'Feed the cow (₹10)', use: () => this.feedCow(best) };
    if (best.role === 'vendor') return { label: 'Buy from the stall (₹20)', use: () => this.buy(best) };
    return { label: 'Talk', use: () => this.talk(best) };
  }

  talk(q) {
    const g = this.game;
    q.faceT = 6;
    this.say(q, Math.random() < 0.4 ? 6 : 0, 3);
    g.ui.toast(`"${LINES[Math.floor(Math.random() * LINES.length)]}"`, '', 5000);
    g.activities.bump('talk');
    if (!this.talked) {
      this.talked = true;
      g.activities.xp(10, 'Met a local');
    }
  }

  buy(q) {
    const g = this.game;
    q.faceT = 4;
    this.say(q, 5, 2);
    g.ui.toast(`"${VENDOR_LINES[Math.floor(Math.random() * VENDOR_LINES.length)]}"`, '', 3000);
    g.activities.snack('Street stall');
  }

  patDog(a) {
    const g = this.game;
    a.follow = 120;
    this.bark(a);
    g.ui.toast('The dog wags its whole body. It will tag along with you for a while.', 'good', 4000);
    g.activities.bump('dog');
    if (!this.patted) {
      this.patted = true;
      g.activities.xp(15, 'New friend');
    }
  }

  feedCow(a) {
    const g = this.game;
    if (g.save.money < 10) {
      g.ui.toast('You need ₹10 for a bundle of grass.', 'warn');
      return;
    }
    g.addMoney(-10, 'grass');
    this.moo();
    a.graze = true;
    a.wait = 8;
    a.target = null;
    g.ui.toast('The cow munches happily. The street seems to approve.', 'good', 3500);
    g.activities.xp(8, 'Fed a cow');
  }

  // everyone nearby waves back when you wave
  onPlayerWave(pos) {
    for (const p of this.people) if (Math.hypot(p.x - pos.x, p.z - pos.z) < 14 && !p.down) {
      p.waveT = 1.6;
      p.faceT = 2.5;
    }
  }

  // dancing draws a little crowd reaction
  onPlayerDance(pos) {
    for (const p of this.people) if (Math.hypot(p.x - pos.x, p.z - pos.z) < 16 && !p.down) {
      p.faceT = 5;
      if (Math.random() < 0.5) this.say(p, Math.random() < 0.5 ? 4 : 3, 2.5);
    }
    for (const a of this.animals) if (a.kind === 'dog' && Math.hypot(a.x - pos.x, a.z - pos.z) < 14) this.bark(a);
  }

  // honking: dogs bark, cows shuffle off, people turn to look
  onHorn(pos) {
    for (const a of this.animals) {
      const d = Math.hypot(a.x - pos.x, a.z - pos.z);
      if (d > 25) continue;
      if (a.kind === 'dog') this.bark(a);
      else if (d < 15) {
        a.fleeT = 3;
        a.target = { x: a.x + (a.x - pos.x) * 2, z: a.z + (a.z - pos.z) * 2 };
        a.graze = false;
        if (a.mooT <= 0) {
          this.moo();
          a.mooT = 5;
        }
      }
    }
    for (const p of this.people) if (Math.hypot(p.x - pos.x, p.z - pos.z) < 20) {
      p.faceT = 1.5;
      if (Math.random() < 0.3) this.say(p, 1, 1.2);
    }
  }

  // solid things to walk or drive into
  obstacles(list) {
    const f = this.game.focus;
    for (const p of this.people) {
      if (!p.mesh.visible || p.down > 0 || Math.abs(p.x - f.x) > 30 || Math.abs(p.z - f.z) > 30) continue;
      list.push({ x: p.x, z: p.z, y: p.y, r: 0.35 });
    }
    for (const a of this.animals) {
      if (Math.abs(a.x - f.x) > 30 || Math.abs(a.z - f.z) > 30) continue;
      if (a.kind === 'cow')
        list.push({ x: a.x, z: a.z, y: a.y, r: 1.0, onHit: () => {
          this.moo();
          a.fleeT = 3;
          a.target = { x: a.x + (Math.random() - 0.5) * 12, z: a.z + (Math.random() - 0.5) * 12 };
        } });
    }
    return list;
  }

  // cows in the road hold up traffic
  roadBlockers() {
    return this.animals.filter((a) => a.kind === 'cow');
  }
}

export { HALF };
