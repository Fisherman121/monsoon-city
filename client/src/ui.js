// HUD: place name, clock, money, toasts, prompts, speedometer, minimap,
// big map, chat, and the phone menu.
import { HALF, placeName, STATIONS, LANDMARKS } from '../../shared/world.js';
import { clockText } from '../../shared/weather.js';

const $ = (id) => document.getElementById(id);

const WEATHER_TEXT = { clear: 'Clear', cloudy: 'Cloudy', drizzle: 'Drizzle', storm: 'Monsoon storm' };

export class UI {
  constructor(game) {
    this.game = game;
    this.toastsEl = $('toasts');
    this.mini = $('minimap');
    this.miniG = this.mini.getContext('2d');
    this.lastPlace = '';
    this.placeShownAt = 0;
    this.chatEl = $('chatlog');
    this.phoneOpen = false;
    this.mapOpen = false;
    this.mapView = { cx: 0, cz: 0, zoom: 1 };
    this.markers = []; // {x,z,color,label,kind}
    this.waypoint = null;
    this.lastHud = 0;
    this.setupChat();
    this.setupOverlays();
  }

  // ------------------------------------------------------------ basics
  toast(text, kind = '', ms = 3200) {
    // the same message twice in a row just refreshes the first one
    const lastEl = this.toastsEl.lastChild;
    if (lastEl && lastEl.textContent === text) lastEl.remove();
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.textContent = text;
    this.toastsEl.appendChild(el);
    const max = document.body.classList.contains('touch') ? 2 : 3;
    while (this.toastsEl.children.length > max) this.toastsEl.firstChild.remove();
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.4s';
      setTimeout(() => el.remove(), 400);
    }, ms);
  }

  center(text, ms = 1600) {
    const el = $('center-msg');
    el.textContent = text;
    clearTimeout(this.centerT);
    this.centerT = setTimeout(() => (el.textContent = ''), ms);
  }

  prompt(text) {
    const el = $('prompt');
    if (!text) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    if (el.dataset.t !== text) {
      el.dataset.t = text;
      el.innerHTML = '';
      if (!this.game.input.touch) {
        const k = document.createElement('kbd');
        k.textContent = 'E';
        el.append(k, ' ');
      }
      el.append(text);
    }
  }

  objective(o) {
    const el = $('objective');
    if (!o) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    $('obj-title').textContent = o.title;
    $('obj-text').textContent = o.text;
    const t = $('obj-timer');
    if (o.time !== undefined && o.time !== null) {
      const s = Math.max(0, o.time);
      t.textContent = `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
      t.classList.toggle('low', s < 10);
    } else t.textContent = o.extra || '';
    t.classList.toggle('note', o.time === undefined || o.time === null);
  }

  money(v) {
    $('money').textContent = '₹' + Math.floor(v).toLocaleString('en-IN');
  }

  // ------------------------------------------------------------ per frame
  update(now, player, weather, timeMs) {
    const g = this.game;
    if (now - this.lastHud > 250) {
      this.lastHud = now;
      $('time').textContent = clockText(timeMs);
      let wt = WEATHER_TEXT[weather.kind] || '';
      if (weather.kind === 'storm' && weather.flood > 0.6) wt = 'Flooding!';
      else if (weather.kind === 'storm' && weather.rain < 0.1) wt = 'Storm coming';
      $('weather').textContent = wt;
      const pn = placeName(player.x, player.z);
      if (pn !== this.lastPlace) {
        this.lastPlace = pn;
        $('place').textContent = pn;
      }
      const s = g.save;
      $('finds').textContent = `${s.finds.length}/100 shells · ${s.views.length}/${g.viewpointCount || 0} views`;
      const n = g.net ? g.net.count() : 0;
      $('online').textContent = g.net && g.net.connected ? `${n} online` : g.net && g.net.tried ? 'Offline: playing solo' : '';
    }
    this.drawMini(player);
    if (this.mapOpen) this.drawBig();
  }

  speedo(v) {
    const el = $('speedo');
    if (!v) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    $('kmh').textContent = Math.round(Math.abs(v.speed) * 3.6);
    $('turbo-fill').style.width = Math.round(v.boost * 100) + '%';
  }

  // ------------------------------------------------------------ minimap
  drawMini(player) {
    const g = this.miniG;
    const W = this.mini.width;
    const img = this.game.mapImg;
    const span = 520; // metres across
    g.save();
    g.clearRect(0, 0, W, W);
    g.beginPath();
    g.arc(W / 2, W / 2, W / 2, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = '#3c7ea6';
    g.fillRect(0, 0, W, W);
    g.translate(W / 2, W / 2);
    const rot = this.game.cam.yaw + Math.PI; // map turns with the camera
    g.rotate(rot);
    const k = img.k;
    const sx = (player.x + HALF) * k - (span * k) / 2;
    const sz = (player.z + HALF) * k - (span * k) / 2;
    g.drawImage(img.canvas, sx, sz, span * k, span * k, -W / 2, -W / 2, W, W);
    const m2p = W / span;
    // markers
    const drawDot = (x, z, color, r = 5, ring = false) => {
      let dx = (x - player.x) * m2p, dz = (z - player.z) * m2p;
      const d = Math.hypot(dx, dz);
      const lim = W / 2 - 8;
      if (d > lim) {
        dx = (dx / d) * lim;
        dz = (dz / d) * lim;
      }
      g.fillStyle = color;
      g.beginPath();
      g.arc(dx, dz, r, 0, Math.PI * 2);
      g.fill();
      if (ring) {
        g.strokeStyle = '#fff';
        g.lineWidth = 2;
        g.stroke();
      }
    };
    for (const m of this.markers) drawDot(m.x, m.z, m.color, m.r || 5, true);
    if (this.waypoint) drawDot(this.waypoint.x, this.waypoint.z, '#f4a259', 6, true);
    if (this.game.net) {
      for (const p of this.game.net.players.values()) drawDot(p.x, p.z, p.color, 4, true);
    }
    for (const t of this.game.trainDots || []) drawDot(t.x, t.z, '#8a4b3a', 3);
    const ch = this.game.chase;
    if (ch && ch.active) drawDot(ch.veh.pos.x, ch.veh.pos.z, Math.floor(performance.now() / 250) % 2 ? '#ff2a2a' : '#2a6bff', 6, true);
    g.restore();
    // player arrow (always points up = camera direction)
    g.save();
    g.translate(W / 2, W / 2);
    const fy = this.game.playerFacing - this.game.cam.yaw;
    g.rotate(-fy);
    g.fillStyle = '#fff';
    g.strokeStyle = '#11202b';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, -9);
    g.lineTo(6, 7);
    g.lineTo(0, 3);
    g.lineTo(-6, 7);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
    // north marker
    g.save();
    g.translate(W / 2, W / 2);
    g.rotate(rot);
    g.fillStyle = '#fff';
    g.font = 'bold 13px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('N', 0, -W / 2 + 14);
    g.restore();
  }

  // ------------------------------------------------------------ big map
  setupOverlays() {
    for (const b of document.querySelectorAll('[data-close]')) {
      b.addEventListener('click', () => {
        if (b.dataset.close === 'phone') this.togglePhone(false);
        else this.toggleMap(false);
      });
    }
    const mc = $('mapcanvas');
    let drag = null;
    const toWorld = (ev) => {
      const r = mc.getBoundingClientRect();
      const px = ((ev.clientX - r.left) / r.width) * mc.width;
      const pz = ((ev.clientY - r.top) / r.height) * mc.height;
      const v = this.mapView;
      const span = (HALF * 2) / v.zoom;
      return { x: v.cx + (px / mc.width - 0.5) * span, z: v.cz + (pz / mc.height - 0.5) * span };
    };
    mc.addEventListener('pointerdown', (e) => {
      drag = { x: e.clientX, y: e.clientY, moved: 0, cx: this.mapView.cx, cz: this.mapView.cz };
      mc.setPointerCapture(e.pointerId);
    });
    mc.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const r = mc.getBoundingClientRect();
      const span = (HALF * 2) / this.mapView.zoom;
      const dx = ((e.clientX - drag.x) / r.width) * span;
      const dz = ((e.clientY - drag.y) / r.height) * span;
      drag.moved += Math.abs(e.movementX) + Math.abs(e.movementY);
      this.mapView.cx = drag.cx - dx;
      this.mapView.cz = drag.cz - dz;
    });
    mc.addEventListener('pointerup', (e) => {
      if (drag && drag.moved < 8) {
        const w = toWorld(e);
        if (this.waypoint && Math.hypot(this.waypoint.x - w.x, this.waypoint.z - w.z) < 120 / this.mapView.zoom) this.waypoint = null;
        else this.waypoint = w;
      }
      drag = null;
    });
    mc.addEventListener('wheel', (e) => {
      this.mapView.zoom = Math.max(1, Math.min(8, this.mapView.zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
      e.preventDefault();
    }, { passive: false });
    // pinch zoom
    const pts = new Map();
    let pinch0 = 0;
    mc.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) pts.set(t.identifier, t);
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch0 = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / this.mapView.zoom;
        drag = null;
      }
    });
    mc.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) pts.set(t.identifier, t);
      if (pts.size === 2 && pinch0) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        this.mapView.zoom = Math.max(1, Math.min(8, d / pinch0));
      }
    });
    mc.addEventListener('touchend', (e) => {
      for (const t of e.changedTouches) pts.delete(t.identifier);
      if (pts.size < 2) pinch0 = 0;
    });
    document.querySelectorAll('#phone-tabs button').forEach((b) =>
      b.addEventListener('click', () => this.showTab(b.dataset.tab)),
    );
  }

  toggleMap(open = !this.mapOpen) {
    this.mapOpen = open;
    $('bigmap').classList.toggle('hidden', !open);
    if (open) {
      const p = this.game.focus;
      this.mapView = { cx: p.x, cz: p.z, zoom: 2.5 };
      this.game.releasePointer();
    }
  }

  drawBig() {
    const mc = $('mapcanvas');
    const g = mc.getContext('2d');
    const W = mc.width;
    const img = this.game.mapImg;
    const v = this.mapView;
    const span = (HALF * 2) / v.zoom;
    v.cx = Math.max(-HALF + span / 2, Math.min(HALF - span / 2, v.cx));
    v.cz = Math.max(-HALF + span / 2, Math.min(HALF - span / 2, v.cz));
    const k = img.k;
    // the canvas is drawn at 900 px and shown smaller on phones: scale text to stay readable
    const fs = Math.max(1, Math.min(3.5, W / (mc.clientWidth || W)));
    g.fillStyle = '#2f6f99';
    g.fillRect(0, 0, W, W);
    g.imageSmoothingEnabled = v.zoom < 3;
    g.drawImage(img.canvas, (v.cx - span / 2 + HALF) * k, (v.cz - span / 2 + HALF) * k, span * k, span * k, 0, 0, W, W);
    const P = (x, z) => [((x - v.cx) / span + 0.5) * W, ((z - v.cz) / span + 0.5) * W];
    // unexplored chunks under cloud
    const ex = this.game.explored;
    const cs = (128 / span) * W;
    g.fillStyle = 'rgba(16,20,34,0.62)'; // unexplored: dimmed, not hidden, so you can plan where to go
    for (let i = 0; i < 48; i++)
      for (let j = 0; j < 48; j++) {
        const bit = j * 48 + i;
        if (ex[bit >> 3] & (1 << (bit & 7))) continue;
        const [x, z] = P(i * 128 - HALF, j * 128 - HALF);
        if (x > W || z > W || x + cs < 0 || z + cs < 0) continue;
        g.fillRect(x - 0.5, z - 0.5, cs + 1, cs + 1);
      }
    // labels: districts and stations once explored
    g.textAlign = 'center';
    const seen = (x, z) => {
      const i = Math.floor((x + HALF) / 128), j = Math.floor((z + HALF) / 128);
      const bit = j * 48 + i;
      return i >= 0 && j >= 0 && i < 48 && j < 48 && ex[bit >> 3] & (1 << (bit & 7));
    };
    for (const l of this.game.mapLabels) {
      const known = seen(l.x, l.z);
      const [x, z] = P(l.x, l.z);
      g.font = `${Math.round((10 + v.zoom) * fs)}px Bungee, Impact, sans-serif`;
      g.lineWidth = 4;
      g.strokeStyle = 'rgba(5,6,10,0.85)';
      g.globalAlpha = known ? 1 : 0.55;
      g.strokeText(known ? l.name : l.name + ' ?', x, z);
      g.fillStyle = known ? l.color || '#f6efe1' : '#aeb2c2';
      g.fillText(known ? l.name : l.name + ' ?', x, z);
      g.globalAlpha = 1;
    }
    if (v.zoom > 2.2) {
      g.font = `bold ${Math.round((10 + v.zoom * 0.6) * fs)}px system-ui, sans-serif`;
      for (const st of STATIONS) {
        if (!seen(st.x, st.z)) continue;
        const [x, z] = P(st.x, st.z);
        g.fillStyle = '#ffd9a8';
        g.strokeText(st.name, x, z - 10);
        g.fillText(st.name, x, z - 10);
      }
    }
    const dot = (x, z, color, r, label) => {
      const [px, pz] = P(x, z);
      g.fillStyle = color;
      g.beginPath();
      g.arc(px, pz, r * fs, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.stroke();
      if (label) {
        g.font = `bold ${Math.round(12 * fs)}px system-ui, sans-serif`;
        g.fillStyle = '#fff';
        g.strokeStyle = 'rgba(0,0,0,0.7)';
        g.lineWidth = 3;
        g.strokeText(label, px, pz - (r + 5) * fs);
        g.fillText(label, px, pz - (r + 5) * fs);
      }
    };
    for (const m of this.markers) dot(m.x, m.z, m.color, 7, m.label);
    for (const m of this.game.mapPins || []) if (seen(m.x, m.z) || m.always) dot(m.x, m.z, m.color, 5, v.zoom > 3 ? m.label : '');
    if (this.game.net) for (const p of this.game.net.players.values()) dot(p.x, p.z, p.color, 6, p.name);
    if (this.waypoint) dot(this.waypoint.x, this.waypoint.z, '#ffc928', 8, 'Waypoint');
    const me = this.game.focus;
    const [mx, mz] = P(me.x, me.z);
    g.save();
    g.translate(mx, mz);
    g.scale(fs, fs);
    g.rotate(-this.game.playerFacing + Math.PI);
    g.fillStyle = '#fff';
    g.strokeStyle = '#000';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, -11);
    g.lineTo(8, 9);
    g.lineTo(0, 4);
    g.lineTo(-8, 9);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
    $('map-legend').textContent = `Explored ${this.game.exploredCount()} of ${this.game.landChunks} areas · ${this.game.save.finds.length}/100 shells found`;
  }

  // ------------------------------------------------------------ chat
  setupChat() {
    const form = $('chatform');
    const input = $('chatinput');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const t = input.value.trim();
      input.value = '';
      this.closeChat();
      if (t) this.game.sendChat(t);
    });
    input.addEventListener('blur', () => setTimeout(() => this.closeChat(), 100));
    // one-tap phrases, handy on a phone
    const QUICK = ['Namaste!', 'Race me?', 'Follow me', 'Need a ride?', 'Hop on', 'Nice one!', 'Wait for me', 'Bye!'];
    const qc = $('quickchat');
    for (const q of QUICK) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'qchip';
      b.textContent = q;
      const send = (e) => {
        e.preventDefault();
        input.value = '';
        this.closeChat();
        this.game.sendChat(q);
      };
      b.addEventListener('mousedown', send);
      b.addEventListener('touchstart', send, { passive: false });
      qc.append(b);
    }
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        input.value = '';
        this.closeChat();
      }
      e.stopPropagation();
    });
  }

  openChat() {
    const form = $('chatform');
    form.classList.remove('hidden');
    this.game.input.typing = true;
    this.game.input.keys.clear();
    this.game.releasePointer();
    setTimeout(() => $('chatinput').focus(), 30);
  }

  closeChat() {
    $('chatform').classList.add('hidden');
    this.game.input.typing = false;
    $('chatinput').blur();
  }

  chat(name, text, color, sys = false) {
    const el = document.createElement('div');
    el.className = 'chatline' + (sys ? ' sys' : '');
    if (name) {
      const b = document.createElement('b');
      b.textContent = name + ': ';
      if (color) b.style.color = color;
      el.appendChild(b);
    }
    el.appendChild(document.createTextNode(text));
    this.chatEl.appendChild(el);
    while (this.chatEl.children.length > 6) this.chatEl.firstChild.remove();
    setTimeout(() => (el.style.opacity = '0.0'), 14000);
    setTimeout(() => el.remove(), 15500);
  }

  // ------------------------------------------------------------ phone
  togglePhone(open = !this.phoneOpen) {
    this.phoneOpen = open;
    $('phone').classList.toggle('hidden', !open);
    if (open) {
      this.game.releasePointer();
      this.showTab(this.tab || 'jobs');
    }
  }

  showTab(tab) {
    this.tab = tab;
    document.querySelectorAll('#phone-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    const body = $('phone-body');
    body.innerHTML = '';
    const pages = this.game.phonePages || {};
    if (pages[tab]) pages[tab](body);
  }

  refreshPhone() {
    if (this.phoneOpen) this.showTab(this.tab);
  }
}

export function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'onclick') e.addEventListener('click', v);
    else if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else e[k] = v;
  }
  for (const k of kids) if (k !== null && k !== undefined) e.append(k);
  return e;
}

export { LANDMARKS };
