// Monsoon City game server: public worlds, positions, chat, passenger seats,
// live rounds and the weekly leaderboard. Runs on Node with the `ws` package.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import {
  PROTOCOL, WORLD_CAP, VIEW_RADIUS, ROUND_TYPES, ROUND_TIMES, cleanName, cleanText, weekId, VEH_CODES,
} from '../shared/protocol.js';
import { weatherAt } from '../shared/weather.js';
import { RACES, RELIEF_CAMP, FLOOD_SPOTS } from '../shared/places.js';
import { nearestRoadPoint, terrainHeight, HALF, FIELD } from '../shared/world.js';
import { newBall, stepBall, kickBall } from '../shared/ball.js';
import { Store } from './store.js';

const PORT = Number(process.env.PORT || 8080);
// tests can shorten round times and pick the round type
const RT = Number(process.env.ROUND_SCALE || 1);
const FORCE_ROUND = process.env.ROUND_FORCE || '';
const TICK_MS = 100;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(__dirname, '..', 'dist');
const ALLOWED = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);

const store = new Store(process.env.DATABASE_URL);

// ------------------------------------------------------------------ http
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/health' || url.pathname === '/ping') {
    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
    res.end(JSON.stringify({ ok: true, online: totalOnline(), worlds: worlds.length, commit: (process.env.RENDER_GIT_COMMIT || 'local').slice(0, 7) }));
    return;
  }
  if (url.pathname === '/board') {
    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
    res.end(JSON.stringify(topBoard(25)));
    return;
  }
  // serve the built game too, so one service can host everything if wanted
  let file = path.join(DIST, path.normalize(url.pathname).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(DIST)) file = DIST;
  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) file = path.join(file, 'index.html');
    fs.readFile(file, (e2, data) => {
      if (e2) {
        res.writeHead(200, { 'content-type': 'text/plain' });
        res.end('Monsoon City game server is running.');
        return;
      }
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': file.endsWith('.html') ? 'no-cache' : 'public, max-age=86400' });
      res.end(data);
    });
  });
});

// ------------------------------------------------------------------ worlds
const worlds = [];
let nextId = 1;

function totalOnline() {
  return worlds.reduce((n, w) => n + w.players.size, 0);
}

function makeWorld() {
  const w = {
    name: worlds.length === 0 ? 'Monsoon City' : `Monsoon City ${worlds.length + 1}`,
    players: new Map(),
    round: { id: 0, phase: 'idle', next: Date.now() + 40_000 * RT },
    ball: newBall(),
    score: [0, 0],
    ballFreeze: 0,
  };
  worlds.push(w);
  return w;
}
makeWorld();

function pickWorld() {
  for (const w of worlds) if (w.players.size < WORLD_CAP) return w;
  return makeWorld();
}

function send(p, m) {
  if (p.ws.readyState === 1) p.ws.send(typeof m === 'string' ? m : JSON.stringify(m));
}
function broadcast(w, m, except) {
  const s = JSON.stringify(m);
  for (const p of w.players.values()) if (p !== except) send(p, s);
}

function publicInfo(p) {
  return { id: p.id, name: p.name, color: p.color, hat: p.hat || 0, lvl: p.lvl, x: p.x, y: p.y, z: p.z, inv: Math.max(0, (p.inv || 0) - Date.now()) };
}

// ------------------------------------------------------------------ leaderboard
let board = { week: weekId(Date.now()), xp: {} };
store.load('board').then((b) => {
  if (b && b.week === board.week) board = b;
});
function addBoardXp(p, n) {
  const wk = weekId(Date.now());
  if (board.week !== wk) board = { week: wk, xp: {} };
  const e = board.xp[p.pid] || { name: p.name, xp: 0 };
  e.name = p.name;
  e.xp += n;
  board.xp[p.pid] = e;
  boardDirty = true;
}
let boardDirty = false;
function topBoard(n) {
  return Object.values(board.xp).sort((a, b) => b.xp - a.xp).slice(0, n);
}
setInterval(() => {
  if (boardDirty) {
    boardDirty = false;
    store.save('board', board);
  }
  const top = topBoard(20);
  for (const w of worlds) broadcast(w, { t: 'board', board: top });
}, 60_000);

// ------------------------------------------------------------------ connections
const wss = new WebSocketServer({ server, maxPayload: 4096 });
wss.on('connection', (ws, req) => {
  const origin = req.headers.origin || '';
  if (ALLOWED.length && !ALLOWED.some((a) => origin === a)) {
    ws.close(1008, 'origin');
    return;
  }
  const p = {
    ws, id: (nextId++).toString(36), name: 'Rider', color: '#2e86de', pid: '', lvl: 1, world: null,
    x: 0, y: 0, z: 0, yaw: 0, veh: 0, sp: 0, an: 0, on: '', seat: 0, lastMsg: Date.now(), chatT: 0, xpWin: 0, xpWinT: Date.now(), last: null,
  };
  ws.on('message', (data) => {
    let m;
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    p.lastMsg = Date.now();
    handle(p, m);
  });
  ws.on('close', () => leave(p));
  ws.on('error', () => leave(p));
});

function leave(p) {
  const w = p.world;
  if (!w || !w.players.has(p.id)) return;
  w.players.delete(p.id);
  // passengers of this driver hop off
  for (const q of w.players.values()) {
    if (q.on === p.id) {
      q.on = '';
      send(q, { t: 'seatoff' });
    }
  }
  broadcast(w, { t: 'leave', id: p.id });
  const r = w.round;
  if (r.thief === p.id) r.thief = randomPlayer(w);
  if (r.holder === p.id) {
    r.holder = null;
    r.pos = { x: p.x, z: p.z };
  }
}

function handle(p, m) {
  const w = p.world;
  switch (m.t) {
    case 'hello': {
      if (w) return;
      if (m.v !== PROTOCOL) {
        send(p, { t: 'info', m: 'A new version of the game is out. Reload the page to update.', kind: 'warn' });
      }
      p.name = cleanName(m.name);
      p.color = /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : '#2e86de';
      p.hat = Number.isInteger(m.hat) && m.hat >= 0 && m.hat < 8 ? m.hat : 0;
      p.pid = String(m.pid || p.id).slice(0, 16);
      p.lvl = Math.max(1, Math.min(100, Number(m.lvl) || 1));
      const world = pickWorld();
      p.world = world;
      // a few seconds of protection when you arrive
      p.hp = 100;
      p.inv = Date.now() + INV_MS;
      p.down = 0;
      p.atkT = 0;
      world.players.set(p.id, p);
      send(p, {
        t: 'welcome', id: p.id, time: Date.now(), world: world.name, online: world.players.size,
        players: [...world.players.values()].filter((q) => q !== p).map(publicInfo), round: roundView(world), board: topBoard(20),
      });
      broadcast(world, { t: 'join', p: publicInfo(p) }, p);
      break;
    }
    case 's': {
      if (!w || !Array.isArray(m.p)) return;
      const [x, y, z, yaw, veh, sp, an] = m.p.map((v) => Number(v) || 0);
      p.st = Date.now();
      p.x = Math.max(-HALF, Math.min(HALF, x / 10));
      p.y = Math.max(-50, Math.min(400, y / 10));
      p.z = Math.max(-HALF, Math.min(HALF, z / 10));
      p.yaw = yaw / 100;
      p.veh = Math.max(0, Math.min(VEH_CODES.length - 1, veh | 0));
      p.sp = sp / 10;
      p.an = an | 0;
      // a passenger follows their driver
      if (p.on) {
        const d = w.players.get(p.on);
        if (!d) p.on = '';
        else {
          p.x = d.x;
          p.y = d.y;
          p.z = d.z;
        }
      }
      break;
    }
    case 'chat': {
      if (!w) return;
      const now = Date.now();
      if (now - p.chatT < 900) return;
      p.chatT = now;
      const text = cleanText(m.m);
      if (!text) return;
      broadcast(w, { t: 'chat', id: p.id, name: p.name, m: text }, p);
      break;
    }
    case 'horn':
    case 'emote':
      if (w) broadcast(w, { t: m.t, id: p.id, e: m.e === 'wave' ? 'wave' : undefined }, p);
      break;
    case 'seat': {
      if (!w) return;
      const d = w.players.get(String(m.driver));
      const code = d ? VEH_CODES[d.veh] : '';
      const seats = { scooter: 2, bike: 2, auto: 3, hatch: 4, jeep: 4, boat: 4, sports: 2 }[code] || 0;
      if (!d || !seats || d.on) return send(p, { t: 'seat', ok: false, why: 'That vehicle has no free seat.' });
      if (Math.hypot(d.x - p.x, d.z - p.z) > 9) return send(p, { t: 'seat', ok: false, why: 'Get closer to the vehicle.' });
      const taken = new Set([...w.players.values()].filter((q) => q.on === d.id).map((q) => q.seat));
      let seat = 1;
      while (taken.has(seat) && seat < seats) seat++;
      if (seat >= seats) return send(p, { t: 'seat', ok: false, why: 'All seats are taken.' });
      p.on = d.id;
      p.seat = seat;
      send(p, { t: 'seat', ok: true, driver: d.id, seat });
      send(d, { t: 'rmsg', m: `${p.name} hopped on!`, kind: 'good' });
      break;
    }
    case 'seatoff':
      p.on = '';
      break;
    case 'xp': {
      // job XP reported by the client, capped so the board stays fair
      const n = Math.max(0, Math.min(400, Number(m.n) || 0));
      const now = Date.now();
      if (now - p.xpWinT > 300_000) {
        p.xpWinT = now;
        p.xpWin = 0;
      }
      if (p.xpWin + n > 2500) return;
      p.xpWin += n;
      if (w && n) addBoardXp(p, n);
      break;
    }
    case 'lvl':
      p.lvl = Math.max(1, Math.min(100, Number(m.lvl) || 1));
      break;
    case 'kick': {
      if (!w) return;
      const b = w.ball;
      if (Date.now() < w.ballFreeze) return;
      if (Math.hypot(p.x - b.x, p.z - b.z) > 9) return;
      kickBall(b, Number(m.vx) || 0, Number(m.vy) || 0, Number(m.vz) || 0);
      w.lastKick = p.id;
      w.ballDirty = true;
      break;
    }
    case 'atk':
      if (w) attack(w, p, m);
      break;
    case 'rtag':
    case 'rclaim':
    case 'rcp':
    case 'rpick':
    case 'rdrop':
    case 'rgrab':
      if (w) roundAction(w, p, m);
      break;
    default:
  }
}

// ------------------------------------------------------------------ fights
// Punches and shots between players. Clients aim and say whom they hit;
// the server checks range, cooldown and protection, keeps health and
// decides when someone goes down.
const INV_MS = 5000; // protection after spawning or getting back up
const DOWN_MS = 3000; // time on the ground before getting back up
const WEAPONS = {
  p: { range: 4.5, cd: 380, dmg: 25 },
  s: { range: 75, cd: 280, dmg: 20 },
};
function attack(w, p, m) {
  const wp = WEAPONS[m.w];
  if (!wp) return;
  const now = Date.now();
  if (now - p.atkT < wp.cd || now < p.down) return;
  p.atkT = now;
  // swinging or firing gives up your own protection
  if (p.inv > now) {
    p.inv = 0;
    broadcast(w, { t: 'inv', id: p.id, ms: 0 });
  }
  const fx = { t: 'atk', by: p.id, w: m.w };
  for (const k of ['x', 'y', 'z']) if (Number.isFinite(m[k])) fx[k] = Math.round(m[k] * 10) / 10;
  const q = m.id && m.id !== p.id ? w.players.get(String(m.id)) : null;
  if (q && Math.hypot(q.x - p.x, q.z - p.z, (q.y - p.y) * 0.5) <= wp.range && now >= q.down && now >= q.inv) {
    q.hp -= wp.dmg;
    fx.id = q.id;
    if (q.hp <= 0) {
      q.hp = 100;
      q.down = now + DOWN_MS;
      q.inv = now + DOWN_MS + INV_MS;
      broadcast(w, fx, p);
      broadcast(w, { t: 'down', id: q.id, by: p.id, name: p.name, victim: q.name, back: DOWN_MS, inv: INV_MS });
      return;
    }
    fx.hp = q.hp;
  }
  broadcast(w, fx, p);
  if (fx.id) send(p, { t: 'hitok', id: q.id, hp: q.hp });
}

// ------------------------------------------------------------------ live rounds
function randomPlayer(w) {
  const arr = [...w.players.keys()];
  return arr.length ? arr[Math.floor(Math.random() * arr.length)] : null;
}

function centroid(w) {
  let x = 0, z = 0, n = 0;
  for (const p of w.players.values()) {
    x += p.x;
    z += p.z;
    n++;
  }
  return n ? { x: x / n, z: z / n } : { x: 0, z: 0 };
}

function landRoadPointNear(c, minD, maxD) {
  for (let i = 0; i < 60; i++) {
    const a = Math.random() * Math.PI * 2, d = minD + Math.random() * (maxD - minD);
    const rp = nearestRoadPoint(c.x + Math.cos(a) * d, c.z + Math.sin(a) * d);
    if (!rp) continue;
    if (Math.abs(rp.x) > HALF - 300 || Math.abs(rp.z) > HALF - 300) continue;
    if (terrainHeight(rp.x, rp.z) < 0.6) continue;
    return { x: rp.x, z: rp.z };
  }
  return { x: c.x, z: c.z };
}

function startRound(w) {
  const n = w.players.size;
  const now = Date.now();
  const wx = weatherAt(now);
  let types = Object.keys(ROUND_TYPES).filter((t) => t !== 'flood' && ROUND_TYPES[t].min <= n);
  if (wx.kind === 'storm' && wx.flood > 0.3) types = ['flood'];
  // avoid repeating the last type
  if (types.length > 1) types = types.filter((t) => t !== w.lastType);
  const type = ROUND_TYPES[FORCE_ROUND] ? FORCE_ROUND : types[Math.floor(Math.random() * types.length)];
  w.lastType = type;
  const c = centroid(w);
  const r = { id: (w.round.id || 0) + 1, type, phase: 'announce', ends: now + ROUND_TIMES.announce * 1000 * RT, scores: {}, names: {} };
  if (type === 'chor') r.thief = randomPlayer(w);
  if (type === 'parcel') r.pos = landRoadPointNear(c, 60, 250);
  if (type === 'treasure') {
    r.real = landRoadPointNear(c, 400, 900);
    r.pos = { x: r.real.x + (Math.random() - 0.5) * 200, z: r.real.z + (Math.random() - 0.5) * 200 };
    r.exact = false;
  }
  if (type === 'race') {
    // the route whose start is closest to the players
    let best = RACES[0], bd = Infinity;
    for (const race of RACES) {
      const d = Math.hypot(race.cps[0].x - c.x, race.cps[0].z - c.z);
      if (d < bd) {
        bd = d;
        best = race;
      }
    }
    r.cps = best.cps;
    r.raceName = best.name;
    r.prog = {};
    r.finish = [];
  }
  if (type === 'mango') {
    // scattered just off the streets around where everyone is
    r.items = [];
    for (let i = 0; i < 28; i++) {
      const q = landRoadPointNear(c, 25, 420);
      const x = q.x + (Math.random() - 0.5) * 6, z = q.z + (Math.random() - 0.5) * 6;
      r.items.push({ id: i, x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 });
    }
  }
  if (type === 'flood') {
    const spots = [...FLOOD_SPOTS].sort(() => Math.random() - 0.5).slice(0, 16);
    r.people = spots.map((s, i) => ({ id: i, x: s.x, z: s.z }));
    r.carry = {};
  }
  w.round = r;
  broadcast(w, { t: 'round', r: roundView(w) });
}

function roundView(w) {
  const r = w.round;
  const v = { id: r.id, type: r.type, phase: r.phase, ends: r.ends, next: r.next };
  if (r.phase === 'idle') return v;
  v.scores = {};
  for (const [id, s] of Object.entries(r.scores || {})) v.scores[id] = Math.round(s);
  if (r.type === 'chor') v.thief = r.thief;
  if (r.type === 'parcel') {
    v.holder = r.holder || null;
    v.pos = r.holder ? null : r.pos;
  }
  if (r.type === 'treasure') {
    v.pos = r.exact ? r.real : r.pos;
    v.exact = r.exact;
  }
  if (r.type === 'race') {
    v.cps = r.cps;
    v.prog = r.prog;
  }
  if (r.type === 'mango') v.items = r.items;
  if (r.type === 'flood') {
    v.people = r.people;
    v.carry = r.carry;
  }
  if (r.results) v.results = r.results;
  return v;
}

function roundAction(w, p, m) {
  const r = w.round;
  if (r.phase !== 'live') return;
  const now = Date.now();
  const near = (a, b, d) => Math.hypot(a.x - b.x, a.z - b.z) < d;
  r.names[p.id] = p.name;
  if (r.type === 'chor' && m.t === 'rtag') {
    const thief = w.players.get(r.thief);
    if (!thief || thief === p || m.target !== r.thief) return;
    if (now - (r.changed || 0) < 3000) return;
    if (!near(p, thief, 7.5)) return;
    r.thief = p.id;
    r.changed = now;
    broadcast(w, { t: 'rmsg', m: `${p.name} caught ${thief.name} and took the loot!`, kind: 'good' });
    broadcast(w, { t: 'round', r: roundView(w) });
  } else if (r.type === 'parcel' && m.t === 'rclaim') {
    if (r.holder) {
      const h = w.players.get(r.holder);
      if (!h || h === p || now - (r.changed || 0) < 2500 || !near(p, h, 7)) return;
      r.holder = p.id;
      r.changed = now;
      broadcast(w, { t: 'rmsg', m: `${p.name} stole the parcel from ${h.name}!`, kind: 'good' });
    } else {
      if (!near(p, r.pos, 9)) return;
      r.holder = p.id;
      r.changed = now;
      broadcast(w, { t: 'rmsg', m: `${p.name} grabbed the parcel!`, kind: 'good' });
    }
    broadcast(w, { t: 'round', r: roundView(w) });
  } else if (r.type === 'race' && m.t === 'rcp') {
    const i = r.prog[p.id] || 0;
    if (m.i !== i || !r.cps[i] || !near(p, r.cps[i], 30)) return;
    r.prog[p.id] = i + 1;
    r.scores[p.id] = i + 1;
    if (i + 1 >= r.cps.length) {
      r.finish.push(p.id);
      r.scores[p.id] = r.cps.length + (10 - r.finish.length);
      broadcast(w, { t: 'rmsg', m: `${p.name} finished ${ordinal(r.finish.length)}!`, kind: 'good' });
      if (r.finish.length >= w.players.size) r.ends = Math.min(r.ends, now + 3000);
    }
    broadcast(w, { t: 'round', r: roundView(w) });
  } else if (r.type === 'treasure' && m.t === 'rclaim') {
    if (!r.exact || r.winner || !near(p, r.real, 10)) return;
    r.winner = p.id;
    r.scores[p.id] = 1;
    broadcast(w, { t: 'rmsg', m: `${p.name} found the treasure!`, kind: 'good' });
    r.ends = now + 500;
  } else if (r.type === 'mango' && m.t === 'rgrab') {
    const idx = r.items.findIndex((q) => q.id === m.id);
    if (idx < 0 || !near(p, r.items[idx], 8)) return;
    r.items.splice(idx, 1);
    r.scores[p.id] = (r.scores[p.id] || 0) + 1;
    if (!r.items.length) {
      broadcast(w, { t: 'rmsg', m: 'Every mango has been picked!', kind: 'good' });
      r.ends = Math.min(r.ends, now + 2000);
    }
    broadcast(w, { t: 'round', r: roundView(w) });
  } else if (r.type === 'flood' && m.t === 'rpick') {
    if (r.carry[p.id] !== undefined) return;
    const idx = r.people.findIndex((q) => q.id === m.id);
    if (idx < 0 || !near(p, r.people[idx], 9)) return;
    r.carry[p.id] = r.people[idx].id;
    r.people.splice(idx, 1);
    send(p, { t: 'rmsg', m: 'Picked someone up. Get them to the relief camp!', kind: 'good' });
    broadcast(w, { t: 'round', r: roundView(w) });
  } else if (r.type === 'flood' && m.t === 'rdrop') {
    if (r.carry[p.id] === undefined || !near(p, RELIEF_CAMP, 40)) return;
    delete r.carry[p.id];
    r.scores[p.id] = (r.scores[p.id] || 0) + 1;
    send(p, { t: 'rmsg', m: 'Safe at the camp! Go back for more.', kind: 'good' });
    broadcast(w, { t: 'round', r: roundView(w) });
  }
}

function ordinal(n) {
  return n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');
}

function finishRound(w) {
  const r = w.round;
  const res = [];
  for (const p of w.players.values()) {
    const s = r.scores[p.id] || 0;
    res.push({ id: p.id, name: p.name, score: Math.round(s) });
  }
  res.sort((a, b) => b.score - a.score);
  r.results = res.filter((x) => x.score > 0).slice(0, 10);
  r.phase = 'results';
  r.ends = Date.now() + ROUND_TIMES.results * 1000 * RT;
  // rewards
  const rewards = [[220, 1500], [150, 1000], [100, 700]];
  res.forEach((x, i) => {
    const p = w.players.get(x.id);
    if (!p) return;
    const scored = x.score > 0;
    const [xp, money] = scored && i < 3 ? rewards[i] : scored ? [60, 300] : [25, 100];
    addBoardXp(p, xp);
    send(p, { t: 'rxp', xp, money, rank: scored ? i + 1 : 0, why: `${ROUND_TYPES[r.type].name}${scored ? `: ${ordinal(i + 1)} place` : ''}` });
  });
  broadcast(w, { t: 'round', r: roundView(w) });
}

function roundTick(w, dt) {
  const r = w.round;
  const now = Date.now();
  if (r.phase === 'idle') {
    if (w.players.size > 0 && now >= r.next) startRound(w);
    return;
  }
  if (r.phase === 'announce' && now >= r.ends) {
    r.phase = 'live';
    r.ends = now + ROUND_TIMES.live * 1000 * RT;
    if (r.type === 'chor' && (!r.thief || !w.players.has(r.thief))) r.thief = randomPlayer(w);
    broadcast(w, { t: 'round', r: roundView(w) });
    return;
  }
  if (r.phase === 'live') {
    if (r.type === 'chor' && r.thief) r.scores[r.thief] = (r.scores[r.thief] || 0) + dt;
    if (r.type === 'parcel' && r.holder) r.scores[r.holder] = (r.scores[r.holder] || 0) + dt;
    if (r.type === 'treasure' && !r.exact && now > r.ends - (ROUND_TIMES.live - 40) * 1000) {
      r.exact = true;
      broadcast(w, { t: 'round', r: roundView(w) });
    }
    if (r.type === 'chor' && (!r.thief || !w.players.has(r.thief))) r.thief = randomPlayer(w);
    // score refresh every second
    r.pushT = (r.pushT || 0) + dt;
    if (r.pushT >= 1 && (r.type === 'chor' || r.type === 'parcel')) {
      r.pushT = 0;
      broadcast(w, { t: 'round', r: roundView(w) });
    }
    if (now >= r.ends || w.players.size === 0) finishRound(w);
    return;
  }
  if (r.phase === 'results' && now >= r.ends) {
    w.round = { id: r.id, phase: 'idle', next: now + ROUND_TIMES.gap * 1000 * RT };
    broadcast(w, { t: 'round', r: roundView(w) });
  }
}

// ------------------------------------------------------------------ football
function ballTick(w, dt) {
  const now = Date.now();
  if (now < w.ballFreeze) return;
  if (w.ballFreeze && now >= w.ballFreeze) {
    w.ballFreeze = 0;
    w.ball = newBall();
    w.ballDirty = true;
  }
  for (let i = 0; i < 4; i++) {
    const r = stepBall(w.ball, dt / 4);
    if (r === 'out') {
      w.ball = newBall();
      w.ballDirty = true;
      break;
    }
    if (r === 'left' || r === 'right') {
      // a goal in the left net counts for the right-hand team and the other way round
      const team = r === 'left' ? 1 : 0;
      w.score[team]++;
      const scorer = w.players.get(w.lastKick);
      broadcast(w, { t: 'goal', team, score: w.score, by: scorer ? scorer.name : '' });
      if (scorer) {
        addBoardXp(scorer, 60);
        send(scorer, { t: 'rxp', xp: 60, money: 300, why: 'Goal!' });
      }
      w.ballFreeze = now + 2500;
      w.ballDirty = true;
      break;
    }
  }
}

// ------------------------------------------------------------------ tick
setInterval(() => {
  const now = Date.now();
  for (const w of worlds) {
    roundTick(w, TICK_MS / 1000);
    ballTick(w, TICK_MS / 1000);
    const b = w.ball;
    const ballArr = [Math.round(b.x * 100), Math.round(b.y * 100), Math.round(b.z * 100), Math.round(b.vx * 100), Math.round(b.vy * 100), Math.round(b.vz * 100)];
    if (!w.players.size) continue;
    const r = w.round;
    const live = r.phase === 'live';
    const all = [...w.players.values()];
    for (const p of all) {
      // drop silent connections
      if (now - p.lastMsg > 30_000) {
        p.ws.terminate();
        leave(p);
        continue;
      }
      const s = [];
      for (const q of all) {
        if (q === p) continue;
        let flags = 0;
        if (live && r.type === 'chor' && r.thief === q.id) flags |= 1;
        if (live && r.type === 'parcel' && r.holder === q.id) flags |= 2;
        if (!flags && (Math.abs(q.x - p.x) > VIEW_RADIUS || Math.abs(q.z - p.z) > VIEW_RADIUS) && !(p.on === q.id || q.on === p.id)) {
          // far away: send every 10th tick so the map still shows them
          if ((now / TICK_MS) % 10 > 1) continue;
        }
        // age: how long ago this player's position arrived, so clients can place
        // each sample at the right moment instead of when the snapshot left
        s.push([q.id, Math.round(q.x * 10), Math.round(q.y * 10), Math.round(q.z * 10), Math.round(q.yaw * 100), q.veh, Math.round(q.sp * 10), q.an, q.on, q.seat, flags, Math.min(5000, now - (q.st || now))]);
      }
      const nearField = Math.abs(p.x - FIELD.x) < 900 && Math.abs(p.z - FIELD.z) < 900;
      send(p, nearField ? { t: 'snap', time: now, n: w.players.size, s, b: ballArr, sc: w.score } : { t: 'snap', time: now, n: w.players.size, s });
    }
  }
  // remove empty extra worlds
  for (let i = worlds.length - 1; i > 0; i--) if (!worlds[i].players.size) worlds.splice(i, 1);
}, TICK_MS);

process.on('SIGTERM', async () => {
  await store.save('board', board);
  process.exit(0);
});

server.listen(PORT, () => console.log(`Monsoon City server on :${PORT}`));
