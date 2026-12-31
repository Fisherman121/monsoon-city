// Multiplayer: one WebSocket to the city server. Sends our position ten
// times a second and draws everyone else, smoothed between updates.
import * as THREE from 'three';
import { VEH_CODES, ANIMS, SEND_HZ, PROTOCOL, cleanName } from '../../shared/protocol.js';
import { makePerson, animatePerson, makeVehicle, VEHICLES, SKIN_TONES, HAIR } from './models.js';
import { makeNameTag } from './textures.js';
import { support } from './physics.js';

const GREET = new Set(['wave', 'namaste', 'dance']);
import { el } from './ui.js';

const DEFAULT_SERVER = import.meta.env.VITE_SERVER_URL || 'wss://monsoon-city-server.onrender.com';

function serverUrl() {
  const q = new URLSearchParams(location.search).get('server');
  if (q) return q;
  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') return `ws://${location.hostname}:8080`;
  return DEFAULT_SERVER;
}

export class Net {
  constructor(game) {
    this.game = game;
    this.ws = null;
    this.connected = false;
    this.tried = false;
    this.id = null;
    this.players = new Map(); // id -> remote
    this.sendT = 0;
    this.retry = 1000;
    this.worldName = '';
    this.handlers = {};
    this.online = 0;
  }

  on(type, fn) {
    this.handlers[type] = fn;
  }

  // how many people are in the city right now, for the opening screen
  async fetchOnline(status) {
    try {
      const http = serverUrl().replace(/^ws/, 'http').replace(/\/$/, '');
      const r = await fetch(http + '/ping');
      const j = await r.json();
      if (this.game.started || !status) return;
      const n = j.online || 0;
      status.textContent = n === 0 ? 'Online · city is empty, be the first' : n === 1 ? 'Online · 1 player in the city' : `Online · ${n} players in the city`;
    } catch {
      /* the count is a nice extra */
    }
  }

  connect() {
    let url;
    try {
      url = serverUrl();
      this.ws = new WebSocket(url);
    } catch {
      this.scheduleRetry();
      return;
    }
    const status = document.getElementById('netstatus');
    const wakeTimer = setTimeout(() => {
      if (!this.connected && status) {
        status.textContent = 'Waking the server, this can take a minute. You can play meanwhile.';
        status.dataset.state = 'wait';
      }
    }, 3500);
    this.ws.onopen = () => {
      clearTimeout(wakeTimer);
      this.connected = true;
      this.tried = true;
      this.retry = 1000;
      if (status) {
        status.dataset.state = 'on';
        status.textContent = 'Server online';
        this.fetchOnline(status);
      }
      if (this.game.started && this.game.walker) this.join();
    };
    this.ws.onmessage = (e) => {
      let m;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      this.onMessage(m);
    };
    this.ws.onclose = () => {
      clearTimeout(wakeTimer);
      const was = this.connected;
      this.connected = false;
      this.tried = true;
      this.joined = false;
      for (const p of this.players.values()) this.removePlayer(p);
      this.players.clear();
      if (was && this.game.ui) this.game.ui.toast('Lost the city server. Playing solo until it comes back.', 'warn');
      if (status && !this.game.started) status.textContent = 'City server asleep or unreachable. You can still play solo.';
      this.scheduleRetry();
    };
    this.ws.onerror = () => {};
  }

  scheduleRetry() {
    setTimeout(() => this.connect(), this.retry);
    this.retry = Math.min(15000, this.retry * 1.6);
  }

  send(m) {
    if (this.connected && this.ws.readyState === 1) this.ws.send(JSON.stringify(m));
  }

  join() {
    if (!this.connected || this.joined || !this.game.walker) return;
    const s = this.game.save;
    this.send({ t: 'hello', v: PROTOCOL, name: s.name, color: s.shirt, hat: s.hat || 0, pid: s.playerId, xp: this.game.activities ? this.game.activities.totalXp() : 0 });
    this.joined = true;
  }

  count() {
    return this.online || this.players.size + 1;
  }

  onMessage(m) {
    const g = this.game;
    switch (m.t) {
      case 'welcome':
        this.id = m.id;
        g.timeOffset = m.time - Date.now();
        this.worldName = m.world;
        this.online = m.online;
        if (g.ui) g.ui.toast(`Joined ${m.world}: ${m.online} online.`, 'good');
        for (const p of m.players || []) this.addPlayer(p);
        if (m.round && g.activities) g.activities.onRound(m.round);
        if (m.board && g.activities) g.activities.board = m.board;
        break;
      case 'join':
        this.addPlayer(m.p);
        if (g.ui) g.ui.chat('', `${m.p.name} joined the city.`, null, true);
        break;
      case 'leave': {
        const p = this.players.get(m.id);
        if (p) {
          if (g.ui) g.ui.chat('', `${p.name} left.`, null, true);
          this.removePlayer(p);
          this.players.delete(m.id);
        }
        if (g.passengerOf && g.passengerOf.id === m.id) g.riding && g.riding.leave();
        break;
      }
      case 'snap':
        this.online = m.n;
        for (const s of m.s) this.applySnap(s, m.time);
        if (m.b && g.football) g.football.onServer(m.b, m.sc);
        break;
      case 'chat': {
        const p = this.players.get(m.id);
        if (g.ui) g.ui.chat(m.name, m.m, p ? p.color : '#ffd9a8');
        g.sound && g.sound.play('chat');
        if (p) p.bubbleT = 5;
        break;
      }
      case 'horn': {
        const p = this.players.get(m.id);
        if (p && g.sound) g.sound.horn(p.veh || 'foot', p.x, p.z);
        break;
      }
      case 'emote': {
        const p = this.players.get(m.id);
        if (p) p.emoteT = 2.5;
        break;
      }
      case 'seat':
        if (m.ok) this.startRiding(m.driver, m.seat);
        else if (g.ui) g.ui.toast(m.why || 'No free seat.', 'warn');
        break;
      case 'seatoff':
        if (g.riding && g.riding.passenger) g.riding.leave(true);
        break;
      case 'info':
        if (g.ui) g.ui.toast(m.m, m.kind || '');
        break;
      default:
        if (this.handlers[m.t]) this.handlers[m.t](m);
        else if (g.activities) g.activities.onNet(m);
    }
  }

  addPlayer(p) {
    if (p.id === this.id || this.players.has(p.id)) return;
    const seed = (p.id.charCodeAt(0) || 1) + (p.id.charCodeAt(1) || 2);
    const mesh = makePerson({ shirt: p.color, skin: SKIN_TONES[seed % SKIN_TONES.length], hair: HAIR[seed % HAIR.length], hat: p.hat || 0 });
    const tagTex = makeNameTag(`${p.name}  ${p.lvl ? 'Lv ' + p.lvl : ''}`, p.color);
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTex, depthTest: false, transparent: true }));
    tag.scale.set(3.2, 0.8, 1);
    tag.renderOrder = 10;
    this.game.scene.add(mesh, tag);
    const r = {
      id: p.id, name: cleanName(p.name), color: p.color, lvl: p.lvl, mesh, tag, tagTex, buf: [], x: p.x || 0, y: p.y || 0, z: p.z || 0, yaw: 0,
      veh: '', vehMesh: null, speed: 0, anim: 'idle', on: '', seat: 0, emoteT: 0, flags: 0,
      invUntil: performance.now() + (p.inv || 0), attackT: 0, attackPose: '',
    };
    this.players.set(p.id, r);
    return r;
  }

  removePlayer(p) {
    this.game.scene.remove(p.mesh, p.tag);
    if (p.vehMesh) this.game.scene.remove(p.vehMesh);
    p.tagTex.dispose();
  }

  applySnap(s, time) {
    const [id, x, y, z, yaw, vc, sp, an, on, seat, flags, age] = s;
    if (id === this.id) return;
    const p = this.players.get(id);
    if (!p) return;
    // time the sample was taken (older servers send no age)
    const st = time - (age || 0);
    const last = p.buf[p.buf.length - 1];
    if (last && st <= last.time + 1) {
      // the same sample again (no new update arrived since the last snapshot)
      if (last.x !== x / 10 || last.z !== z / 10) Object.assign(last, { x: x / 10, y: y / 10, z: z / 10, yaw: yaw / 100 });
    } else {
      p.buf.push({ time: st, x: x / 10, y: y / 10, z: z / 10, yaw: yaw / 100, speed: sp / 10 });
      if (p.buf.length > 20) p.buf.shift();
    }
    p.veh = VEH_CODES[vc] || '';
    const was = p.anim;
    p.anim = ANIMS[an] || 'idle';
    if (p.anim !== was && GREET.has(p.anim)) this.game.onRemoteGreet && this.game.onRemoteGreet(p);
    p.on = on || '';
    p.seat = seat || 0;
    p.flags = flags || 0;
  }

  update(dt, t) {
    const g = this.game;
    // send our state
    this.sendT -= dt;
    if (this.connected && this.joined && this.sendT <= 0) {
      this.sendT = 1 / SEND_HZ;
      const f = g.focus;
      let veh = 0, anim = 0, sp = 0, yaw = g.playerFacing;
      if (g.driving) {
        veh = VEH_CODES.indexOf(g.driving.type);
        sp = g.driving.veh.speed;
        anim = g.driving.mesh.userData.rider === 'ride' ? 7 : 6;
      } else if (g.riding) {
        veh = g.riding.passenger ? 0 : 9;
        anim = 6;
      } else {
        const w = g.walker;
        const cp = g.combat && g.combat.pose();
        anim = Math.max(0, ANIMS.indexOf(cp || (g.emoteT > 0 ? g.emoteKind || 'wave' : w.pose)));
        sp = w.speed;
      }
      this.send({ t: 's', p: [Math.round(f.x * 10), Math.round(f.y * 10), Math.round(f.z * 10), Math.round(yaw * 100), veh, Math.round(sp * 10), anim] });
    }
    // draw everyone else a little in the past so there are always two
    // samples to blend between and motion stays smooth
    const renderT = t - 200;
    for (const p of this.players.values()) {
      const b = p.buf;
      if (!b.length) continue;
      let a = b[0], c = b[b.length - 1];
      for (let i = 0; i < b.length - 1; i++) {
        if (b[i].time <= renderT && b[i + 1].time >= renderT) {
          a = b[i];
          c = b[i + 1];
          break;
        }
      }
      let k = c.time === a.time ? 1 : (renderT - a.time) / (c.time - a.time);
      k = Math.max(0, Math.min(1.25, k));
      p.x = a.x + (c.x - a.x) * k;
      p.y = a.y + (c.y - a.y) * k;
      p.z = a.z + (c.z - a.z) * k;
      let dy = c.yaw - a.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      p.yaw = a.yaw + dy * Math.min(1, k);
      p.speed = c.speed;
      this.drawPlayer(p, dt);
    }
  }

  drawPlayer(p, dt) {
    // passengers ride along with their driver
    if (p.on) {
      const d = p.on === this.id ? { x: this.game.focus.x, y: this.game.focus.y, z: this.game.focus.z, yaw: this.game.playerFacing, vehMesh: this.game.driving ? this.game.driving.mesh : null } : this.players.get(p.on);
      if (d && d.vehMesh) {
        const seats = d.vehMesh.userData.seats;
        const st = seats[Math.min(p.seat, seats.length - 1)];
        if (p.mesh.parent !== d.vehMesh.userData.root) d.vehMesh.userData.root.add(p.mesh);
        p.mesh.position.set(st[0], st[1] - (d.vehMesh.userData.rider === 'ride' ? 0.55 : 0.85), st[2]);
        p.mesh.rotation.set(0, 0, 0);
        animatePerson(p.mesh, d.vehMesh.userData.rider === 'ride' ? 'ride' : 'sit', 0, dt);
        p.tag.position.set(p.x, p.y + 2.9, p.z);
        if (p.vehMesh) {
          this.game.scene.remove(p.vehMesh);
          p.vehMesh.traverse((o) => o.geometry && !o.geometry.userData.shared && o.geometry.dispose());
          p.vehMesh = null;
        }
        return;
      }
    }
    if (p.mesh.parent !== this.game.scene) this.game.scene.add(p.mesh);
    const wantVeh = p.veh && p.veh !== 'train' ? p.veh : '';
    if ((p.vehMesh ? p.vehMesh.userData.type : '') !== wantVeh) {
      if (p.vehMesh) {
        this.game.scene.remove(p.vehMesh);
        p.vehMesh.traverse((o) => o.geometry && !o.geometry.userData.shared && o.geometry.dispose());
      }
      p.vehMesh = null;
      if (wantVeh) {
        p.vehMesh = makeVehicle(wantVeh, p.color, { flat: true });
        this.game.scene.add(p.vehMesh);
      }
    }
    p.mesh.visible = p.veh !== 'train';
    if (p.vehMesh) {
      const vm = p.vehMesh;
      vm.position.set(p.x, p.y, p.z);
      vm.rotation.set(0, p.yaw, 0);
      for (const w of vm.userData.wheels) w.rotation.x += (p.speed * dt) / 0.33;
      const seat = vm.userData.seats[0];
      if (p.mesh.parent !== vm.userData.root) vm.userData.root.add(p.mesh);
      p.mesh.position.set(seat[0], seat[1] - (vm.userData.rider === 'ride' ? 0.55 : 0.85), seat[2]);
      p.mesh.rotation.set(0, 0, 0);
      animatePerson(p.mesh, vm.userData.rider === 'ride' ? 'ride' : 'sit', 0, dt);
      const lights = vm.getObjectByName('lights');
      if (lights) lights.visible = this.game.env.night > 0.3;
    } else {
      p.mesh.position.set(p.x, p.y, p.z);
      p.mesh.rotation.set(0, p.yaw, 0);
      if (p.emoteT > 0) p.emoteT -= dt;
      if (p.attackT > 0) p.attackT -= dt;
      const pose = p.anim === 'down' ? 'down' : p.attackT > 0 ? p.attackPose : p.emoteT > 0 ? 'wave' : p.anim;
      animatePerson(p.mesh, pose, p.speed, dt);
    }
    const flagLift = p.flags ? 0.4 : 0;
    p.tag.position.set(p.x, p.y + (p.vehMesh ? 3.0 : 2.6) + flagLift, p.z);
    const d = Math.hypot(p.x - this.game.camera.position.x, p.z - this.game.camera.position.z);
    const s = Math.max(1, d / 22);
    p.tag.scale.set(3.2 * s, 0.8 * s, 1);
    p.tag.visible = d < 400;
  }

  // ------------------------------------------------------------ actions
  chat(text) {
    this.send({ t: 'chat', m: text });
  }
  horn() {
    this.send({ t: 'horn' });
  }
  emote(e) {
    this.send({ t: 'emote', e });
  }

  obstacles() {
    const out = [];
    for (const p of this.players.values()) {
      if (p.on) continue;
      const f = this.game.focus;
      if (Math.abs(p.x - f.x) > 40 || Math.abs(p.z - f.z) > 40) continue;
      out.push({ x: p.x, y: p.y, z: p.z, r: p.vehMesh ? Math.max(0.6, (VEHICLES[p.veh]?.wid || 1) / 2) : 0.4, remote: p.id });
    }
    return out;
  }

  // a friend's vehicle with a free seat right next to us?
  nearestSeat(pos) {
    let best = null, bd = 3.6;
    for (const p of this.players.values()) {
      if (!p.vehMesh || p.on) continue;
      const spec = VEHICLES[p.veh];
      if (!spec || spec.seats < 2) continue;
      const d = Math.hypot(p.x - pos.x, p.z - pos.z) - spec.len * 0.3;
      if (d < bd && Math.abs(p.y - pos.y) < 2.5 && Math.abs(p.speed) < 4) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  requestSeat(p) {
    this.send({ t: 'seat', driver: p.id });
  }

  startRiding(driverId, seat) {
    const g = this.game;
    const d = this.players.get(driverId);
    if (!d) return;
    const self = this;
    g.person.visible = false;
    g.shadow.visible = false;
    const rider = {
      passenger: true,
      vehicleLike: true,
      camDist: 7,
      yaw: 0,
      speed: 0,
      pos: { x: d.x, y: d.y, z: d.z },
      update(dt, inp) {
        const dr = self.players.get(driverId);
        if (!dr || !dr.vehMesh) {
          this.leave();
          return;
        }
        this.pos.x = dr.x;
        this.pos.y = dr.y;
        this.pos.z = dr.z;
        this.yaw = dr.yaw;
        this.speed = dr.speed;
        g.focus = this.pos;
        g.playerFacing = dr.yaw;
        // show ourselves on the seat locally
        const seats = dr.vehMesh.userData.seats;
        const st = seats[Math.min(seat, seats.length - 1)];
        if (g.person.parent !== dr.vehMesh.userData.root) {
          dr.vehMesh.userData.root.add(g.person);
          g.person.visible = true;
        }
        g.person.position.set(st[0], st[1] - (dr.vehMesh.userData.rider === 'ride' ? 0.55 : 0.85), st[2]);
        g.person.rotation.set(0, 0, 0);
        animatePerson(g.person, dr.vehMesh.userData.rider === 'ride' ? 'ride' : 'sit', 0, dt);
        g.ui.prompt('Get off');
        if (inp.act && inp.act.enter) this.leave();
        if (inp.act && inp.act.horn) g.honk();
      },
      leave(fromServer) {
        if (!fromServer) self.send({ t: 'seatoff' });
        const w = g.walker;
        w.pos.x = this.pos.x + Math.cos(this.yaw) * 1.6;
        w.pos.z = this.pos.z - Math.sin(this.yaw) * 1.6;
        w.pos.y = support(w.pos.x, w.pos.z, this.pos.y + 1);
        w.vel = { x: 0, y: 0, z: 0 };
        if (g.person.parent) g.person.parent.remove(g.person);
        g.scene.add(g.person);
        g.person.visible = true;
        g.focus = w.pos;
        g.riding = null;
        g.passengerOf = null;
        g.ui.prompt('');
      },
    };
    g.riding = rider;
    g.passengerOf = d;
    g.sound.play('door');
    g.ui.toast(`Riding with ${d.name}. Press E (or Get off) to hop off.`, 'good');
  }

  // ------------------------------------------------------------ phone page
  playersPage(body) {
    const g = this.game;
    if (!this.connected) {
      body.append(el('div', { class: 'card' }, el('h3', {}, 'Playing solo'), el('p', {}, 'The city server is asleep or unreachable. It wakes up on its own within a minute, then you join the public world automatically.')));
      return;
    }
    body.append(el('p', { class: 'small' }, `${this.worldName}: ${this.count()} online. Walk up to a friend's scooter, auto or car and press Ride to hop on.`));
    const me = el('div', { class: 'card' }, el('div', { class: 'row' }, el('h3', {}, `${g.save.name} (you)`), el('span', { class: 'small' }, `Lv ${g.activities.level()}`)));
    body.append(me);
    // invite friends: the phone's share sheet, or copy the link
    const url = location.origin + location.pathname;
    body.append(el('div', { class: 'card' }, el('div', { class: 'row' }, el('span', {}, 'Play with friends'), el('button', { class: 'btn', onclick: async () => {
      try {
        if (navigator.share) await navigator.share({ title: 'Monsoon City', text: 'Come ride around Monsoon City with me', url });
        else {
          await navigator.clipboard.writeText(url);
          g.ui.toast('Link copied. Send it to a friend and they join the same city.', 'good');
        }
      } catch {
        /* closed the share sheet */
      }
    } }, 'Invite'))));
    for (const p of this.players.values()) {
      const d = Math.round(Math.hypot(p.x - g.focus.x, p.z - g.focus.z));
      const card = el('div', { class: 'card' });
      const row = el('div', { class: 'row' });
      const nm = el('h3', {}, p.name);
      nm.style.color = p.color;
      row.append(nm, el('button', { class: 'btn alt', onclick: () => {
        g.ui.waypoint = { x: p.x, z: p.z };
        g.ui.toast(`Waypoint set on ${p.name}.`);
        g.ui.togglePhone(false);
      } }, `${d > 999 ? (d / 1000).toFixed(1) + ' km' : d + ' m'} · Find`));
      card.append(row);
      if (d > 60) {
        // jump straight to a friend, so playing together is one tap away
        card.append(el('div', { class: 'row', style: 'margin-top:6px' }, el('span', { class: 'small' }, 'Too far to ride over?'), el('button', { class: 'btn', onclick: () => {
          if (g.driving) g.exitVehicle(true);
          if (g.riding) g.riding.leave();
          const a = Math.random() * Math.PI * 2;
          const x = p.x + Math.cos(a) * 3, z = p.z + Math.sin(a) * 3;
          g.activities.teleport(x, z, support(x, z, p.y + 1.5));
          g.ui.togglePhone(false);
          g.ui.toast(`You meet up with ${p.name}.`, 'good');
          this.send({ t: 'emote', e: 'wave' });
          setTimeout(() => g.doEmote('wave'), 400);
        } }, 'Meet up')));
      }
      body.append(card);
    }
    if (this.game.activities.board && this.game.activities.board.length) {
      body.append(el('h3', { style: 'margin:14px 0 6px' }, 'This week’s top players'));
      const card = el('div', { class: 'card' });
      this.game.activities.board.slice(0, 15).forEach((b, i) => card.append(el('div', { class: 'row' }, el('span', {}, `${i + 1}. ${b.name}`), el('span', { class: 'small' }, `${b.xp.toLocaleString('en-IN')} XP`))));
      body.append(card);
    }
  }
}
