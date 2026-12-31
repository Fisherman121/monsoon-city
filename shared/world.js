// Monsoon City world generator.
// The whole island is built from pure functions of position and a fixed
// seed, so every player (and the server) sees the same streets, buildings,
// trains and weather without sending any map data over the network.

import { hashInt, hash01, rng, fbm, valueNoise, clamp, lerp, smoothstep } from './noise.js';

export const SEED = 1729;
export const HALF = 3072; // the island spans -3072..3072 on both axes (6.1 km)
export const CHUNK = 128;
export const NCH = (HALF * 2) / CHUNK; // 48 chunks per side
export const SEA_LEVEL = 0;

export const lineCoord = (k) => k * CHUNK - HALF;
export const chunkOf = (v) => Math.floor((v + HALF) / CHUNK);
export const chunkMin = (c) => c * CHUNK - HALF;

// ---------------------------------------------------------------- coast & creek

export function coastX(z) {
  return (
    -2350 +
    170 * Math.sin(z * 0.0011 + 0.6) +
    80 * Math.sin(z * 0.0037 + 2.0) -
    300 * Math.exp(-(((z + 150) / 170) ** 2)) // Deepa Point, the lighthouse headland
  );
}

const CREEK_END = 1750;
export function creekZ(x) {
  return 420 + 210 * Math.sin(x * 0.0012 + 1.1) + 55 * Math.sin(x * 0.0041);
}
export function creekWidth(x) {
  if (x > CREEK_END) return 0;
  const grow = 30 + 34 * smoothstep(1400, -2400, x);
  return grow * smoothstep(CREEK_END, CREEK_END - 260, x);
}
export function creekDist(x, z) {
  return Math.abs(z - creekZ(x));
}

// A small island with old ruins off the north-west coast.
export const ISLAND = { x: coastX(1650) - 330, z: 1650, r: 70 };
export function islandHeight(x, z) {
  const d = Math.hypot(x - ISLAND.x, z - ISLAND.z);
  if (d > ISLAND.r) return -10;
  return Math.max(-2, 6 * (1 - (d / ISLAND.r) ** 2) - 1);
}

// Natural ground before any creek carving.
function baseHeight(x, z) {
  const c = coastX(z);
  const dc = x - c;
  let h;
  if (dc < 0) {
    h = Math.max(-9, dc * 0.06);
  } else if (dc < 80) {
    h = (dc / 80) * 1.5;
  } else {
    const city = 0.7 + 3.2 * fbm(x / 620, z / 620, 3, SEED + 7);
    const shore = smoothstep(80, 260, dc);
    h = lerp(1.5, city, shore);
    const hillT = smoothstep(1650, 2650, x);
    if (hillT > 0) {
      const hill = 22 + 70 * fbm(x / 420, z / 420, 4, SEED + 11);
      h += hillT * hill;
    }
  }
  // the island edge: north, south and east coasts
  const edge = Math.min(HALF - 70 - Math.abs(z), HALF - 70 - x);
  if (edge < 160) {
    const t = smoothstep(0, 160, edge);
    h = lerp(Math.min(h, -6), h, t);
  }
  if (Math.abs(x - ISLAND.x) < ISLAND.r && Math.abs(z - ISLAND.z) < ISLAND.r) h = Math.max(h, islandHeight(x, z));
  return h;
}

export function terrainHeight(x, z) {
  let h = baseHeight(x, z);
  const w = creekWidth(x);
  if (w > 0) {
    const d = creekDist(x, z);
    const k = 1 - smoothstep(w * 0.35, w * 0.5 + 26, d);
    if (k > 0) h = lerp(h, -2.8, k);
  }
  return h;
}

// --------------------------------------------------------------------- districts

export const DISTRICTS = [
  { id: 'bay', name: 'Meghpur Business Bay', type: 'cbd', x: -1300, z: -1250, w: 0.8 },
  { id: 'basti', name: 'Purani Basti', type: 'old', x: -1500, z: 1300, w: 0.9 },
  { id: 'mandi', name: 'Taramandi Market', type: 'market', x: -750, z: 100, w: 0.55 },
  { id: 'gulmohar', name: 'Gulmohar Colony', type: 'res', x: 250, z: -550, w: 1.1 },
  { id: 'barsaat', name: 'Barsaat Nagar', type: 'res', x: 500, z: 1550, w: 1.1 },
  { id: 'pipal', name: 'Pipal Wadi', type: 'res', x: -250, z: -2300, w: 1.0 },
  { id: 'chandni', name: 'Chandni Heights', type: 'res', x: -500, z: 2550, w: 1.0 },
  { id: 'bandar', name: 'Bandar Docks', type: 'docks', x: -2050, z: -2600, w: 0.55 },
  { id: 'loha', name: 'Loha Yard', type: 'industrial', x: 1250, z: -1900, w: 0.75 },
  { id: 'maidan', name: 'Lal Maidan', type: 'park', x: 950, z: 250, w: 0.55 },
  { id: 'dhundh', name: 'Dhundh Hills', type: 'hills', x: 2550, z: 0, w: 1.25 },
  { id: 'dhundhS', name: 'Dhundh Hills', type: 'hills', x: 2550, z: -2200, w: 1.25 },
  { id: 'dhundhN', name: 'Dhundh Hills', type: 'hills', x: 2550, z: 2200, w: 1.25 },
  { id: 'machhli', name: 'Machhli Village', type: 'village', x: -2050, z: 2550, w: 0.8 },
  { id: 'old2', name: 'Purani Basti', type: 'old', x: -1950, z: 600, w: 0.7 },
  { id: 'res5', name: 'Nimbu Nagar', type: 'res', x: 1300, z: 2450, w: 0.9 },
  { id: 'res6', name: 'Jamun Park', type: 'res', x: 1400, z: -400, w: 0.9 },
  { id: 'mandi2', name: 'Kapda Bazaar', type: 'market', x: 300, z: 1000, w: 0.45 },
  { id: 'res7', name: 'Sagar Vihar', type: 'res', x: -1700, z: -700, w: 0.7 },
  { id: 'old3', name: 'Koyla Gali', type: 'old', x: -100, z: 700, w: 0.5 },
  { id: 'loha2', name: 'Loha Yard', type: 'industrial', x: 800, z: -2700, w: 0.5 },
  { id: 'bay2', name: 'Meghpur Business Bay', type: 'cbd', x: -650, z: -1500, w: 0.55 },
];

const chunkCache = new Map();
const infoCache = new Map();

export function districtAt(x, z) {
  const wx = x + (valueNoise(x / 300, z / 300, SEED + 3) - 0.5) * 260;
  const wz = z + (valueNoise(x / 300, z / 300, SEED + 4) - 0.5) * 260;
  let best = null;
  let bd = Infinity;
  for (const d of DISTRICTS) {
    const dist = Math.hypot(wx - d.x, wz - d.z) / d.w;
    if (dist < bd) {
      bd = dist;
      best = d;
    }
  }
  return best;
}

const URBAN = new Set(['cbd', 'old', 'market', 'res', 'docks', 'industrial', 'village']);

// Cached facts about one 128 m chunk.
export function chunkInfo(cx, cz) {
  if (cx < 0 || cz < 0 || cx >= NCH || cz >= NCH) return OUTSIDE;
  const key = cx * 64 + cz;
  let info = infoCache.get(key);
  if (info) return info;
  const x = chunkMin(cx) + CHUNK / 2;
  const z = chunkMin(cz) + CHUNK / 2;
  const h = terrainHeight(x, z);
  const d = districtAt(x, z);
  const land = h > 0.2;
  const coast = coastX(z);
  let type = land ? d.type : 'sea';
  // the strip right by the shore stays open beach
  if (land && x - coast < 150 && type !== 'docks' && type !== 'village') type = 'beachfront';
  info = {
    cx,
    cz,
    district: d,
    type,
    land,
    urban: land && URBAN.has(type),
    roads: land && (URBAN.has(type) || type === 'park' || type === 'beachfront'),
  };
  infoCache.set(key, info);
  return info;
}
const OUTSIDE = { type: 'sea', land: false, urban: false, roads: false, district: DISTRICTS[0] };

export function placeName(x, z) {
  const dc = x - coastX(z);
  if (dc > -40 && dc < 230 && z > -1500 && z < 1300 && Math.abs(z + 150) > 260) return 'Kinara Beach';
  if (Math.abs(z + 150) < 260 && dc < 300) return 'Deepa Point';
  if (creekWidth(x) > 0 && creekDist(x, z) < creekWidth(x) * 0.5) return 'Kali Creek';
  if (terrainHeight(x, z) < 0) return 'Arabian Gulf';
  return districtAt(x, z).name;
}

// ------------------------------------------------------------------------ railway
// A loop line along four big avenues, with rounded corners.

export const RAIL = { kx1: 15, kx2: 36, kz1: 6, kz2: 42, r: 60 };
const RX1 = lineCoord(RAIL.kx1);
const RX2 = lineCoord(RAIL.kx2);
const RZ1 = lineCoord(RAIL.kz1);
const RZ2 = lineCoord(RAIL.kz2);

const railSegs = (() => {
  const r = RAIL.r;
  const segs = [];
  // clockwise seen from above (+x east, +z south on screen): start at west side going north (-z)
  const pts = [
    // straight: west side going from south to north
    { type: 'line', ax: RX1, az: RZ2 - r, bx: RX1, bz: RZ1 + r },
    { type: 'arc', cx: RX1 + r, cz: RZ1 + r, a0: Math.PI, a1: Math.PI * 1.5 },
    { type: 'line', ax: RX1 + r, az: RZ1, bx: RX2 - r, bz: RZ1 },
    { type: 'arc', cx: RX2 - r, cz: RZ1 + r, a0: Math.PI * 1.5, a1: Math.PI * 2 },
    { type: 'line', ax: RX2, az: RZ1 + r, bx: RX2, bz: RZ2 - r },
    { type: 'arc', cx: RX2 - r, cz: RZ2 - r, a0: 0, a1: Math.PI * 0.5 },
    { type: 'line', ax: RX2 - r, az: RZ2, bx: RX1 + r, bz: RZ2 },
    { type: 'arc', cx: RX1 + r, cz: RZ2 - r, a0: Math.PI * 0.5, a1: Math.PI },
  ];
  let s = 0;
  for (const p of pts) {
    p.len = p.type === 'line' ? Math.hypot(p.bx - p.ax, p.bz - p.az) : (p.a1 - p.a0) * r;
    p.s0 = s;
    s += p.len;
    segs.push(p);
  }
  segs.total = s;
  return segs;
})();
export const RAIL_LENGTH = railSegs.total;

export function railPoint(s) {
  s = ((s % RAIL_LENGTH) + RAIL_LENGTH) % RAIL_LENGTH;
  for (const p of railSegs) {
    if (s <= p.s0 + p.len) {
      const t = (s - p.s0) / p.len;
      if (p.type === 'line') {
        const x = lerp(p.ax, p.bx, t);
        const z = lerp(p.az, p.bz, t);
        return { x, z, yaw: Math.atan2(p.bx - p.ax, p.bz - p.az) };
      }
      const a = lerp(p.a0, p.a1, t);
      const x = p.cx + Math.cos(a) * RAIL.r;
      const z = p.cz + Math.sin(a) * RAIL.r;
      // tangent direction of increasing angle
      return { x, z, yaw: Math.atan2(-Math.sin(a), Math.cos(a)) };
    }
  }
  return railPoint(0);
}

const STATION_NAMES = [
  'Basti Road', 'Kinara Lane', 'Mandi Gate', 'Megh Chowk', 'Bandar Halt',
  'Pipal Wadi', 'Loha Yard', 'Jamun Park', 'Maidan', 'Barsaat Nagar', 'Nimbu Nagar', 'Chandni',
];

// Stations sit at chunk middles so their platforms never cross a junction.
export const STATIONS = (() => {
  const out = [];
  const add = (s, name) => {
    const p = railPoint(s);
    out.push({ s, name, x: p.x, z: p.z, yaw: p.yaw });
  };
  // west side: going north, z from RZ2 to RZ1
  const zs = [1, 13, 25, 37].map((i) => i); // station chunk rows along the west side
  let n = 0;
  for (const cz of [38, 29, 20, 11]) {
    const z = chunkMin(cz) + 64;
    add(railSegs[0].s0 + (RZ2 - RAIL.r - z), STATION_NAMES[n++]);
  }
  for (const cx of [21, 29]) {
    const x = chunkMin(cx) + 64;
    add(railSegs[2].s0 + (x - (RX1 + RAIL.r)), STATION_NAMES[n++]);
  }
  for (const cz of [10, 19, 28, 37]) {
    const z = chunkMin(cz) + 64;
    add(railSegs[4].s0 + (z - (RZ1 + RAIL.r)), STATION_NAMES[n++]);
  }
  for (const cx of [28, 20]) {
    const x = chunkMin(cx) + 64;
    add(railSegs[6].s0 + (RX2 - RAIL.r - x), STATION_NAMES[n++]);
  }
  void zs;
  out.sort((a, b) => a.s - b.s);
  return out;
})();

// Where is each train right now? Trains run on the shared clock (ms).
export const TRAIN = { count: 3, cars: 4, carLen: 19, speed: 21, dwell: 18, accel: 1.2 };

const trainTimeline = (() => {
  // one lap: for each station, travel then dwell. precompute times.
  const legs = [];
  let t = 0;
  for (let i = 0; i < STATIONS.length; i++) {
    const a = STATIONS[i];
    const b = STATIONS[(i + 1) % STATIONS.length];
    let dist = b.s - a.s;
    if (dist <= 0) dist += RAIL_LENGTH;
    const v = TRAIN.speed;
    const tAcc = v / TRAIN.accel;
    const dAcc = 0.5 * TRAIN.accel * tAcc * tAcc;
    let travel;
    if (dist > 2 * dAcc) travel = 2 * tAcc + (dist - 2 * dAcc) / v;
    else travel = 2 * Math.sqrt(dist / TRAIN.accel);
    legs.push({ from: i, s0: a.s, dist, t0: t, travel, dwell: TRAIN.dwell });
    t += travel + TRAIN.dwell;
  }
  return { legs, lap: t };
})();
export const TRAIN_LAP = trainTimeline.lap;

function legPos(leg, tt) {
  const v = TRAIN.speed;
  const a = TRAIN.accel;
  const tAcc = v / a;
  const d = leg.dist;
  if (tt >= leg.travel) return { s: leg.s0 + d, v: 0 };
  if (d > (v * v) / a) {
    const cruise = leg.travel - 2 * tAcc;
    if (tt < tAcc) return { s: leg.s0 + 0.5 * a * tt * tt, v: a * tt };
    if (tt < tAcc + cruise) return { s: leg.s0 + 0.5 * a * tAcc * tAcc + v * (tt - tAcc), v };
    const r = leg.travel - tt;
    return { s: leg.s0 + d - 0.5 * a * r * r, v: a * r };
  }
  const half = leg.travel / 2;
  if (tt < half) return { s: leg.s0 + 0.5 * a * tt * tt, v: a * tt };
  const r = leg.travel - tt;
  return { s: leg.s0 + d - 0.5 * a * r * r, v: a * r };
}

// Returns head position along the loop, speed, and the station it waits at (or -1).
export function trainState(index, timeMs) {
  const lap = TRAIN_LAP;
  const t = ((timeMs / 1000 + (index * lap) / TRAIN.count) % lap + lap) % lap;
  const legs = trainTimeline.legs;
  for (const leg of legs) {
    if (t < leg.t0 + leg.travel + leg.dwell) {
      const tt = t - leg.t0;
      const p = legPos(leg, tt);
      const atStation = tt >= leg.travel ? (leg.from + 1) % STATIONS.length : -1;
      const dwellLeft = atStation >= 0 ? leg.travel + leg.dwell - tt : 0;
      return { s: p.s % RAIL_LENGTH, v: p.v, station: atStation, dwellLeft };
    }
  }
  return { s: 0, v: 0, station: 0, dwellLeft: 0 };
}

// ------------------------------------------------------------------------- roads

export function isRailLine(axis, k) {
  if (axis === 'v') return k === RAIL.kx1 || k === RAIL.kx2;
  return k === RAIL.kz1 || k === RAIL.kz2;
}

// Streets wander a little instead of running ruler-straight: each road line
// drifts sideways along its length by up to BEND_MAX metres, as a smooth sum
// of two slow waves seeded from the line. Rail lines stay straight.
export const BEND_MAX = 14;
// how much of a street's bulge the block gives up up front (the rest is
// trimmed building by building, so frontages step along the curve)
const BLOCK_SHRINK = 0.35;
const bendCache = new Map();
function bendParams(axis, k) {
  const key = (axis === 'v' ? 1 : 2) * 1000 + k;
  let p = bendCache.get(key);
  if (!p) {
    const s = axis === 'v' ? 11 : 13;
    const a = isRailLine(axis, k) ? 0 : (k % 6 === 0 ? 5 : 7) + hash01(k, s, 701) * (k % 6 === 0 ? 4 : 7);
    p = {
      a,
      f1: (Math.PI * 2) / (380 + hash01(k, s, 702) * 220),
      f2: (Math.PI * 2) / (150 + hash01(k, s, 703) * 90),
      p1: hash01(k, s, 704) * 6.283,
      p2: hash01(k, s, 705) * 6.283,
    };
    bendCache.set(key, p);
  }
  return p;
}
// sideways drift of line k at position t along it (z for 'v' lines, x for 'h')
export function bend(axis, k, t) {
  const p = bendParams(axis, k);
  if (!p.a) return 0;
  return p.a * (0.62 * Math.sin(t * p.f1 + p.p1) + 0.38 * Math.sin(t * p.f2 + p.p2));
}
export function bendSlope(axis, k, t) {
  const p = bendParams(axis, k);
  if (!p.a) return 0;
  return p.a * (0.62 * p.f1 * Math.cos(t * p.f1 + p.p1) + 0.38 * p.f2 * Math.cos(t * p.f2 + p.p2));
}
// where the middle of road line k sits, at position t along it
export const roadPos = (axis, k, t) => lineCoord(k) + bend(axis, k, t);
// the point where vertical line kx meets horizontal line kz
const junctionCache = new Map();
export function junctionPoint(kx, kz) {
  const key = kx * 4096 + kz;
  let j = junctionCache.get(key);
  if (!j) {
    let x = lineCoord(kx), z = lineCoord(kz);
    for (let i = 0; i < 4; i++) {
      x = roadPos('v', kx, z);
      z = roadPos('h', kz, x);
    }
    j = { x, z };
    junctionCache.set(key, j);
  }
  return { x: j.x, z: j.z };
}
// Which block-long piece (segment) of line k is position t along it on?
// Pieces run from one real junction to the next, not from grid line to grid line.
export function segStart(axis, k, c) {
  return axis === 'v' ? junctionPoint(k, c).z : junctionPoint(c, k).x;
}
export function segOf(axis, k, t) {
  let c = chunkOf(t);
  if (t < segStart(axis, k, c)) c--;
  else if (t >= segStart(axis, k, c + 1)) c++;
  return c;
}
// furthest the line drifts into (sign +1) or out of (-1) the span [a, b]
function bendExtent(axis, k, a, b, sign) {
  let m = -Infinity;
  for (let i = 0; i <= 8; i++) m = Math.max(m, sign * bend(axis, k, a + ((b - a) * i) / 8));
  return Math.max(0, m);
}

// Is there a road on line k (axis 'v' means x = const) beside chunk row/col c?
export function lineHasRoad(axis, k, c) {
  const a = axis === 'v' ? chunkInfo(k - 1, c) : chunkInfo(c, k - 1);
  const b = axis === 'v' ? chunkInfo(k, c) : chunkInfo(c, k);
  if (!a.land && !b.land) return false;
  if (a.roads || b.roads) return true;
  return k % 6 === 0 && (a.land || b.land);
}

export function lineWidth(axis, k, c) {
  if (isRailLine(axis, k) && railCovers(axis, c)) return 28;
  if (k % 3 === 0) return 18;
  const a = axis === 'v' ? chunkInfo(k - 1, c) : chunkInfo(c, k - 1);
  const b = axis === 'v' ? chunkInfo(k, c) : chunkInfo(c, k);
  if (a.type === 'village' || b.type === 'village') return 8;
  return 11;
}

function railCovers(axis, c) {
  const v = chunkMin(c) + 64;
  if (axis === 'v') return v > RZ1 && v < RZ2;
  return v > RX1 && v < RX2;
}

export const COAST_ROAD_OFFSET = 112;
export const COAST_ROAD_W = 14;

// What is painted at (x, z)? Used by the ground painter, traffic and the map.
// Returns null when off-road.
export function roadAt(x, z) {
  if (x < -HALF || x > HALF || z < -HALF || z > HALF) return null;
  let best = null;
  const cx = chunkOf(x);
  const cz = chunkOf(z);
  // vertical lines (x = const)
  const kx = Math.round((x + HALF) / CHUNK);
  const lx = roadPos('v', kx, z);
  const dx = Math.abs(x - lx);
  const sz = dx < 16 ? segOf('v', kx, z) : cz;
  if (dx < 16 && lineHasRoad('v', kx, sz)) {
    const w = lineWidth('v', kx, sz);
    if (dx < w / 2) best = { kind: w === 28 ? 'rail' : 'road', axis: 'v', k: kx, w, d: x - lx };
    else if (dx < w / 2 + 3) best = { kind: 'walk', axis: 'v', k: kx, w, d: x - lx };
  }
  const kz = Math.round((z + HALF) / CHUNK);
  const lz = roadPos('h', kz, x);
  const dz = Math.abs(z - lz);
  const sx = dz < 16 ? segOf('h', kz, x) : cx;
  if (dz < 16 && lineHasRoad('h', kz, sx)) {
    const w = lineWidth('h', kz, sx);
    let r = null;
    if (dz < w / 2) r = { kind: w === 28 ? 'rail' : 'road', axis: 'h', k: kz, w, d: z - lz };
    else if (dz < w / 2 + 3) r = { kind: 'walk', axis: 'h', k: kz, w, d: z - lz };
    if (r) {
      if (!best || best.kind === 'walk') {
        // junction: a road beats a footpath
        if (best && best.kind !== 'walk' && r.kind === 'walk') {
          /* keep */
        } else best = best && r.kind === 'walk' ? best : { ...r, junction: !!best };
      } else if (r.kind !== 'walk') {
        best.junction = true;
      }
    }
  }
  if (best && best.kind !== 'walk') return best;
  // old town lanes through the middle of each chunk
  const info = chunkInfo(cx, cz);
  if (info.type === 'old' || info.type === 'village') {
    const mx = chunkMin(cx) + 64;
    const mz = chunkMin(cz) + 64;
    if (Math.abs(x - mx) < 3) return { kind: 'lane', axis: 'v', w: 6, d: x - mx };
    if (Math.abs(z - mz) < 3) return { kind: 'lane', axis: 'h', w: 6, d: z - mz };
  }
  // coastal road
  const cr = x - (coastX(z) + COAST_ROAD_OFFSET);
  if (Math.abs(cr) < COAST_ROAD_W / 2 + 4 && Math.abs(z) < HALF - 260) {
    if (Math.abs(cr) < COAST_ROAD_W / 2) return { kind: 'road', axis: 'c', w: COAST_ROAD_W, d: cr };
    return best || { kind: 'walk', axis: 'c', w: COAST_ROAD_W, d: cr };
  }
  return best;
}

// Bridge decks lift roads over the creek.
export const BRIDGE_H = 3.4;
export function deckHeight(x, z) {
  const w = creekWidth(x);
  if (w <= 0) return -Infinity;
  const d = creekDist(x, z);
  const t = smoothstep(w * 0.5 + 10, w * 0.5 + 46, d);
  if (t >= 1) return -Infinity;
  return lerp(BRIDGE_H, baseHeight(x, z), t);
}

export function onBridge(x, z) {
  const deck = deckHeight(x, z);
  if (deck === -Infinity) return false;
  const r = roadAt(x, z);
  return !!r && r.kind !== 'lane' && deck > terrainHeight(x, z) + 0.05;
}

// Walkable ground: terrain, or a bridge deck where a road crosses the creek.
export function groundHeight(x, z) {
  const t = terrainHeight(x, z);
  const deck = deckHeight(x, z);
  if (deck > t + 0.05) {
    const r = roadAt(x, z);
    if (r && r.kind !== 'lane') return deck;
  }
  return t;
}

// ---------------------------------------------------------------------- buildings

// Lime-washed, sun-faded colours of an old coastal city: each district keeps
// to one family of hues so a street reads as one place, not a paint chart.
const PALETTES = {
  old: ['#d9b27c', '#9fc3bc', '#d69a8b', '#e8d4a2', '#b9c79c', '#a8bed3', '#c98f66', '#c9b6cc', '#ece3d1', '#93b8b2'],
  res: ['#efe7d7', '#e7dccb', '#f2eee6', '#d8e1dc', '#eedac8', '#e2e5d1', '#ded7e0', '#eee1bd'],
  cbd: ['#9fb1bf', '#8597a8', '#b7c3cd', '#7a8b9b', '#c8d1d8', '#93aab4'],
  market: ['#d48c5e', '#80afa3', '#d8b96a', '#c58180', '#8aa4c2', '#e7ddca'],
  village: ['#89b4c8', '#e2cf92', '#d8917a', '#9fbba8', '#ebd2a4', '#c9bdd8'],
  docks: ['#8b8f94', '#a48d6e', '#6f7f8c', '#9aa38f'],
  industrial: ['#9a8f82', '#7f8a87', '#b0a593', '#86796b'],
  hills: ['#f1e9da', '#e6d3b3', '#dfe8dc', '#f4e1d2'],
};

const SHOP_NAMES = [
  'Gupta Sweets', 'Chai Corner', 'Lakshmi Textiles', 'Monsoon Mobiles', 'Raju Tailors',
  'Fresh Fish Co', 'Hari Hardware', 'Noor Bakery', 'Sai Medicals', 'Kiran Stores',
  'Joshi Dosa', 'Patel Electricals', 'Rain Coat House', 'Vada Point', 'Star Cycles',
  'Mehta Books', 'Annapurna Thali', 'Coconut Hut', 'Kulfi King', 'Desai Watches',
  'Umbrella Mart', 'Bhel Junction', 'Sharma Paints', 'Lucky Laundry', 'Nayak Fruits',
  'Galaxy Cinema', 'Rao Spices', 'Pinky Beauty', 'Ocean Xerox', 'Bombil Fry',
  'Shetty Lunch Home', 'Iyer Coffee',
];
export { SHOP_NAMES };

function roadHalf(axis, k, c) {
  if (!lineHasRoad(axis, k, c)) return 1.5;
  return lineWidth(axis, k, c) / 2 + 3.2;
}

function lotFree(x, z, w, d, coastMargin = 140) {
  // keep lots off the beach, the creek and water
  const corners = [
    [x - w / 2, z - d / 2],
    [x + w / 2, z - d / 2],
    [x - w / 2, z + d / 2],
    [x + w / 2, z + d / 2],
  ];
  for (const [px, pz] of corners) {
    if (px - coastX(pz) < coastMargin) return false;
    const cw = creekWidth(px);
    if (cw > 0 && creekDist(px, pz) < cw * 0.5 + 34) return false;
    if (terrainHeight(px, pz) < 0.4) return false;
    if (Math.abs(px) > HALF - 230 || Math.abs(pz) > HALF - 230) return false;
  }
  const cr = x - (coastX(z) + COAST_ROAD_OFFSET);
  if (Math.abs(cr) < COAST_ROAD_W / 2 + 6 + w / 2) return false;
  return true;
}

function makeBuilding(r, style, x, z, w, d, h, color) {
  let base = Infinity;
  let top = -Infinity;
  for (const [px, pz] of [
    [x - w / 2, z - d / 2],
    [x + w / 2, z - d / 2],
    [x - w / 2, z + d / 2],
    [x + w / 2, z + d / 2],
    [x, z],
  ]) {
    const g = terrainHeight(px, pz);
    base = Math.min(base, g);
    top = Math.max(top, g);
  }
  return {
    style,
    x,
    z,
    w,
    d,
    base: base - 1.5,
    ground: top,
    top: top + h,
    h,
    color,
    seed: Math.floor(r() * 1e9),
    floors: Math.max(1, Math.round(h / 3.1)),
  };
}

// The football pitch on Lal Maidan, next to the relief camp.
export const FIELD = (() => {
  const d = DISTRICTS.find((q) => q.id === 'maidan');
  return { cx: chunkOf(d.x), cz: chunkOf(d.z) + 1, x: chunkMin(chunkOf(d.x)) + 64, z: chunkMin(chunkOf(d.z) + 1) + 64, half: 40, goalW: 7, goalH: 3.6 };
})();

export const LANDMARKS = {
  clockTower: { x: chunkMin(9) + 64, z: chunkMin(33) + 64, name: 'Basti Clock Tower' },
  lighthouse: null, // placed below once the headland is known
  wheel: null,
  radioTower: null,
};
{
  const z = -150;
  LANDMARKS.lighthouse = { x: coastX(z) + 40, z, name: 'Deepa Lighthouse' };
  const wz = -760;
  LANDMARKS.wheel = { x: coastX(wz) + 60, z: wz, name: 'Kinara Big Wheel' };
  // highest point in the middle hills
  let best = { h: -1 };
  for (let x = 2000; x < 2850; x += 25)
    for (let z2 = -700; z2 < 700; z2 += 25) {
      const h = terrainHeight(x, z2);
      if (h > best.h) best = { h, x, z: z2 };
    }
  LANDMARKS.radioTower = { x: best.x, z: best.z, name: 'Dhundh Radio Mast' };
}

// Generate everything static inside one chunk. Results are cached.
export function genChunk(cx, cz) {
  const key = cx * 64 + cz;
  const cached = chunkCache.get(key);
  if (cached) return cached;
  const info = chunkInfo(cx, cz);
  const r = rng(hashInt(cx, cz, SEED));
  const x0 = chunkMin(cx);
  const z0 = chunkMin(cz);
  const out = { cx, cz, info, buildings: [], trees: [], props: [], plazas: [] };

  // usable interior after the surrounding roads and footpaths
  // (pushed in where a wandering street bulges into the block)
  const left = x0 + roadHalf('v', cx, cz) + (lineHasRoad('v', cx, cz) ? bendExtent('v', cx, z0, z0 + CHUNK, 1) * BLOCK_SHRINK : 0);
  const right = x0 + CHUNK - roadHalf('v', cx + 1, cz) - (lineHasRoad('v', cx + 1, cz) ? bendExtent('v', cx + 1, z0, z0 + CHUNK, -1) * BLOCK_SHRINK : 0);
  const top = z0 + roadHalf('h', cz, cx) + (lineHasRoad('h', cz, cx) ? bendExtent('h', cz, x0, x0 + CHUNK, 1) * BLOCK_SHRINK : 0);
  const bottom = z0 + CHUNK - roadHalf('h', cz + 1, cx) - (lineHasRoad('h', cz + 1, cx) ? bendExtent('h', cz + 1, x0, x0 + CHUNK, -1) * BLOCK_SHRINK : 0);
  const W = right - left;
  const D = bottom - top;
  const pal = PALETTES[info.type] || PALETTES.res;

  // the nearest a building may come to a wandering street over the span [a, b]
  const streetLimit = (axis, k, c, a, b, sign) => {
    if (!lineHasRoad(axis, k, c)) return sign > 0 ? -Infinity : Infinity;
    const half = roadHalf(axis, k, c);
    let m = sign > 0 ? -Infinity : Infinity;
    for (let i = 0; i <= 6; i++) {
      const v = roadPos(axis, k, a + ((b - a) * i) / 6) + sign * half;
      m = sign > 0 ? Math.max(m, v) : Math.min(m, v);
    }
    return m;
  };
  // Keep a building off the street; shopfronts and old-town houses also
  // step forward to meet it, so the frontage follows the curve of the road.
  const fitStreets = (x, z, w, d, front) => {
    let x1 = x - w / 2, x2 = x + w / 2, z1 = z - d / 2, z2 = z + d / 2;
    const L = streetLimit('v', cx, cz, z1, z2, 1), R = streetLimit('v', cx + 1, cz, z1, z2, -1);
    if (x1 < L || (front && L > -Infinity && x1 - left < 1.5)) x1 = L;
    if (x2 > R || (front && R < Infinity && right - x2 < 1.5)) x2 = R;
    const T = streetLimit('h', cz, cx, x1, x2, 1), Bm = streetLimit('h', cz + 1, cx, x1, x2, -1);
    if (z1 < T || (front && T > -Infinity && z1 - top < 1.5)) z1 = T;
    if (z2 > Bm || (front && Bm < Infinity && bottom - z2 < 1.5)) z2 = Bm;
    // never past the chunk's own edge
    x1 = Math.max(x1, x0 + 0.3);
    x2 = Math.min(x2, x0 + CHUNK - 0.3);
    z1 = Math.max(z1, z0 + 0.3);
    z2 = Math.min(z2, z0 + CHUNK - 0.3);
    if (x2 - x1 < Math.max(3, w * 0.4) || z2 - z1 < Math.max(3, d * 0.4)) return null;
    return [(x1 + x2) / 2, (z1 + z2) / 2, x2 - x1, z2 - z1];
  };
  const addB = (style, x, z, w, d, h, extra = {}) => {
    const fit = fitStreets(x, z, w, d, style === 'old' || style === 'shop');
    if (!fit) return null;
    [x, z, w, d] = fit;
    if (!lotFree(x, z, w, d, info.type === 'docks' || info.type === 'village' ? 20 : 140)) return null;
    const b = makeBuilding(r, style, x, z, w, d, h, extra.color || r.pick(pal));
    Object.assign(b, extra);
    out.buildings.push(b);
    return b;
  };
  const addTree = (x, z, type, s = 1) => {
    if (terrainHeight(x, z) < 0.5) return;
    if (roadAt(x, z)) return;
    out.trees.push({ x, z, type, s, y: terrainHeight(x, z) });
  };

  const t = info.type;
  if (t === 'cbd') {
    const split = r.chance(0.35) ? 1 : 2;
    const cw = W / split;
    const cd = D / split;
    for (let i = 0; i < split; i++)
      for (let j = 0; j < split; j++) {
        const pad = split === 1 ? 10 : 6;
        const w = cw - pad * 2 - r.range(0, 8);
        const d = cd - pad * 2 - r.range(0, 8);
        const h = split === 1 ? r.range(70, 150) : r.range(30, 105);
        const bx = left + cw * (i + 0.5);
        const bz = top + cd * (j + 0.5);
        const glass = r.chance(0.7);
        const b = addB(glass ? 'glass' : 'tower', bx, bz, w, d, h, {
          podium: r.chance(0.6) ? r.range(5, 9) : 0,
          color: glass ? r.pick(PALETTES.cbd) : r.pick(['#d8d2c4', '#c9c2b5', '#e4dccf', '#b7b0a3']),
          crown: r.int(0, 3),
        });
        if (b && h > 120 && r.chance(0.5)) b.helipad = true;
      }
    for (let i = 0; i < 6; i++) addTree(r.range(left, right), r.range(top, bottom), 'round', 0.8);
  } else if (t === 'res') {
    const nx = W > 100 ? 3 : 2;
    const nz = 2;
    const cw = W / nx;
    const cd = D / nz;
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        if (r.chance(0.12)) {
          // small garden / play area
          for (let k = 0; k < 3; k++)
            addTree(left + cw * (i + r.range(0.2, 0.8)), top + cd * (j + r.range(0.2, 0.8)), r.chance(0.5) ? 'gulmohar' : 'round');
          continue;
        }
        const w = cw - r.range(6, 11);
        const d = cd - r.range(8, 13);
        const floors = r.int(3, 11);
        addB('apartment', left + cw * (i + 0.5), top + cd * (j + 0.5), w, d, floors * 3.1 + 0.8, {
          balconies: r.chance(0.75),
          tanks: r.int(1, 3),
          tarp: r.chance(0.3),
        });
      }
    for (let k = 0; k < 4; k++) addTree(r.range(left, right), r.range(top, bottom), r.chance(0.4) ? 'gulmohar' : 'round');
  } else if (t === 'old') {
    // four quadrants split by lanes, each packed with narrow buildings
    const mx = x0 + 64;
    const mz = z0 + 64;
    const quads = [
      [left, mx - 3.5, top, mz - 3.5],
      [mx + 3.5, right, top, mz - 3.5],
      [left, mx - 3.5, mz + 3.5, bottom],
      [mx + 3.5, right, mz + 3.5, bottom],
    ];
    const isTowerChunk = cx === chunkOf(LANDMARKS.clockTower.x) && cz === chunkOf(LANDMARKS.clockTower.z);
    // now and then the two lanes meet in a small paved chowk with a tree
    const chowk = !isTowerChunk && r.chance(0.45) ? { x: mx, z: mz, r: r.range(11, 17) } : null;
    if (chowk) {
      out.plazas.push(chowk);
      const d = chowk.r * 0.55;
      addTree(mx + d, mz + d, r.chance(0.5) ? 'banyan' : 'gulmohar', 1.05);
      out.props.push({ t: 'shrine', x: mx - d, z: mz + d, rot: Math.PI / 4 });
      out.props.push({ t: 'lamp', x: mx + d, z: mz - d, rot: 0 });
      if (r.chance(0.6)) out.props.push({ t: 'stall', x: mx - d, z: mz - d, rot: Math.PI / 4, c: r.pick(['#2f6fb5', '#e0503a', '#f0b429', '#2f9e6b']), goods: r.int(0, 4) });
    }
    for (let q = 0; q < 4; q++) {
      const [qa, qb, qc, qd] = quads[q];
      if (isTowerChunk) continue;
      const nx = Math.max(2, Math.round((qb - qa) / 13));
      const nz = Math.max(2, Math.round((qd - qc) / 13));
      const cw = (qb - qa) / nx;
      const cd = (qd - qc) / nz;
      // a shared height profile so rooftops are jumpable
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < nz; j++) {
          // narrow seams, not alleys: you cross them over the rooftops
          const gap = r.range(0.25, 0.55);
          const floors = r.int(2, 5);
          const h = floors * 3.2 + 0.6;
          const bx = qa + cw * (i + 0.5), bz = qc + cd * (j + 0.5);
          if (chowk && Math.hypot(bx - chowk.x, bz - chowk.z) < chowk.r + Math.max(cw, cd) * 0.5) continue;
          const edge = i === 0 || j === 0 || i === nx - 1 || j === nz - 1;
          const b = addB('old', qa + cw * (i + 0.5), qc + cd * (j + 0.5), cw - gap, cd - gap, h, {
            shop: edge && r.chance(0.55) ? r.int(0, SHOP_NAMES.length - 1) : -1,
            balconies: r.chance(0.6),
            tiled: r.chance(0.25),
            tanks: r.chance(0.6) ? 1 : 0,
          });
          if (b && r.chance(0.3)) b.ladder = r.int(0, 3);
        }
    }
    if (isTowerChunk) {
      const L = LANDMARKS.clockTower;
      out.landmark = 'clockTower';
      addB('clocktower', L.x, L.z, 9, 9, 34, { color: '#d9c7a0' });
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        addTree(L.x + Math.cos(ang) * 28, L.z + Math.sin(ang) * 28, 'gulmohar', 1.1);
      }
    }
  } else if (t === 'market') {
    // shops around the edge, stalls in the open middle
    const depth = 12;
    const cell = 12;
    const rows = [
      [left, right, top, top + depth, 'h'],
      [left, right, bottom - depth, bottom, 'h'],
      [left, left + depth, top + depth, bottom - depth, 'v'],
      [right - depth, right, top + depth, bottom - depth, 'v'],
    ];
    for (const [a, b, c, d, dir] of rows) {
      const len = dir === 'h' ? b - a : d - c;
      const n = Math.max(1, Math.round(len / cell));
      const step = len / n;
      // a wide gateway in the middle of every side, so you can always walk
      // or ride out of the market to the street
      const mid = (n - 1) / 2;
      for (let i = 0; i < n; i++) {
        if (Math.abs(i - mid) < 1) continue;
        const floors = r.int(1, 3);
        const bx = dir === 'h' ? a + step * (i + 0.5) : (a + b) / 2;
        const bz = dir === 'h' ? (c + d) / 2 : c + step * (i + 0.5);
        addB('shop', bx, bz, dir === 'h' ? step - 0.6 : depth - 0.6, dir === 'h' ? depth - 0.6 : step - 0.6, floors * 3.4 + 0.5, {
          shop: r.int(0, SHOP_NAMES.length - 1),
          awning: r.pick(['#e85d3f', '#2f9e8f', '#f2b134', '#3b6fb6', '#c94a6d', '#7cb342']),
          tanks: r.chance(0.4) ? 1 : 0,
        });
      }
    }
    // rows of stalls with walking lanes between them, an open circle
    // round the old banyan in the middle
    const mx = (left + right) / 2, mz = (top + bottom) / 2;
    const rowsVertical = r.chance(0.5);
    const canopies = ['#2f6fb5', '#e0503a', '#f0b429', '#2f9e6b', '#8e44ad', '#e67e22', '#c0392b'];
    for (let a = left + depth + 9; a < right - depth - 6; a += 11) {
      for (let b = top + depth + 6; b < bottom - depth - 4; b += 4.2) {
        const px = rowsVertical ? a : b - top + left;
        const pz = rowsVertical ? b : a - left + top;
        if (Math.hypot(px - mx, pz - mz) < 15) continue;
        if (r.chance(0.22)) continue;
        out.props.push({
          t: 'stall',
          x: px,
          z: pz,
          rot: rowsVertical ? Math.PI / 2 : 0,
          c: r.pick(canopies),
          goods: r.int(0, 4),
        });
      }
    }
    for (const [dx, dz] of [[-14, -14], [14, -14], [-14, 14], [14, 14]]) out.props.push({ t: 'lamp', x: mx + dx, z: mz + dz, rot: 0 });
    out.props.push({ t: 'atm', x: mx + 11, z: mz, rot: -Math.PI / 2 });
    // a small roadside shrine at the foot of the banyan
    out.props.push({ t: 'shrine', x: mx - 6.5, z: mz + 3, rot: Math.PI / 2 });
    addTree(mx, mz, 'banyan', 1.3);
  } else if (t === 'docks') {
    const dc = x0 + 64 - coastX(z0 + 64);
    for (let i = 0; i < 2; i++) {
      const bz = top + D * (i + 0.5) / 2;
      if (dc < 220 && i === 0) {
        // container stacks near the water
        for (let s = 0; s < 10; s++) {
          const sx = left + 8 + (s % 5) * 14;
          const sz = bz - 10 + Math.floor(s / 5) * 9;
          const stack = r.int(1, 4);
          addB('container', sx, sz, 12.2, 2.5, 2.6 * stack, { color: r.pick(['#c0392b', '#2471a3', '#d4ac0d', '#1e8449', '#a04000', '#5d6d7e']), stack });
        }
        if (r.chance(0.6)) out.props.push({ t: 'crane', x: right - 14, z: bz, rot: 0 });
      } else {
        addB('warehouse', (left + right) / 2, bz, W - 14, D / 2 - 12, r.range(9, 14), { color: r.pick(PALETTES.docks) });
      }
    }
  } else if (t === 'industrial') {
    const b = addB('factory', left + W * 0.4, top + D * 0.45, W * 0.62, D * 0.6, r.range(10, 16), {});
    if (b) b.chimney = r.chance(0.7);
    for (let i = 0; i < 3; i++) out.props.push({ t: 'tank', x: right - 14, z: top + 16 + i * 30, rot: 0 });
  } else if (t === 'village') {
    const n = r.int(7, 13);
    for (let i = 0; i < n; i++) {
      const w = r.range(6, 9);
      const d = r.range(6, 10);
      addB('hut', r.range(left + 6, right - 6), r.range(top + 6, bottom - 6), w, d, r.int(1, 2) * 3 + 0.5, {
        tin: true,
        roofColor: r.pick(['#8a8f94', '#b5651d', '#4f7f9f', '#9a3b3b']),
      });
    }
    for (let i = 0; i < 10; i++) addTree(r.range(x0, x0 + 128), r.range(z0, z0 + 128), 'palm', r.range(0.8, 1.2));
  } else if (t === 'park' && cx === FIELD.cx && cz === FIELD.cz) {
    out.field = true;
    out.props.push({ t: 'goal', x: FIELD.x - FIELD.half, z: FIELD.z, rot: 0 });
    out.props.push({ t: 'goal', x: FIELD.x + FIELD.half, z: FIELD.z, rot: Math.PI });
    for (let i = 0; i < 10; i++) addTree(left + 3 + i * (W - 6) / 9, top + 3, 'gulmohar', 1);
  } else if (t === 'park') {
    for (let i = 0; i < 24; i++) {
      const edge = r.int(0, 3);
      const u = r.range(0, 1);
      const px = edge < 2 ? lerp(left, right, u) : edge === 2 ? left + 4 : right - 4;
      const pz = edge >= 2 ? lerp(top, bottom, u) : edge === 0 ? top + 4 : bottom - 4;
      addTree(px, pz, r.chance(0.5) ? 'gulmohar' : 'banyan', r.range(0.9, 1.3));
    }
    if (r.chance(0.35)) out.props.push({ t: 'bandstand', x: (left + right) / 2, z: (top + bottom) / 2, rot: 0 });
  } else if (t === 'hills') {
    const n = r.int(0, 3);
    for (let i = 0; i < n; i++) {
      const bx = r.range(left + 15, right - 15);
      const bz = r.range(top + 15, bottom - 15);
      addB('bungalow', bx, bz, r.range(10, 15), r.range(9, 13), r.range(4, 7.5), { tiled: true, color: r.pick(PALETTES.hills) });
    }
    for (let i = 0; i < 26; i++) addTree(r.range(x0, x0 + 128), r.range(z0, z0 + 128), r.chance(0.7) ? 'round' : 'banyan', r.range(0.9, 1.6));
  } else if (t === 'beachfront') {
    // palms on the promenade, the odd snack stall
    for (let i = 0; i < 8; i++) {
      const pz = z0 + r.range(0, 128);
      const px = coastX(pz) + COAST_ROAD_OFFSET + (r.chance(0.5) ? -1 : 1) * (COAST_ROAD_W / 2 + 6);
      if (px > x0 && px < x0 + 128) addTree(px, pz, 'palm', r.range(0.9, 1.2));
    }
    for (let i = 0; i < 3; i++) {
      const pz = z0 + r.range(10, 118);
      const px = coastX(pz) + r.range(25, 70);
      if (px > x0 && px < x0 + 128 && terrainHeight(px, pz) > 0.6) out.props.push({ t: 'stall', x: px, z: pz, rot: Math.PI / 2, c: r.pick(['#e0503a', '#f0b429', '#2f9e6b']) });
    }
    // allow some low buildings further inland inside beachfront chunks
    if (x0 + 64 - coastX(z0 + 64) > 120) {
      for (let i = 0; i < 2; i++) {
        addB('apartment', left + W * (0.3 + i * 0.4), top + D / 2, W * 0.3, D * 0.6, r.int(2, 6) * 3.1, { color: r.pick(PALETTES.res), tanks: 1 });
      }
    }
  }

  // landmarks that sit in any chunk type
  for (const [name, L] of Object.entries(LANDMARKS)) {
    if (name === 'clockTower') continue;
    if (chunkOf(L.x) === cx && chunkOf(L.z) === cz) {
      out.landmark = name;
      if (name === 'lighthouse') {
        const b = makeBuilding(r, 'lighthouse', L.x, L.z, 7, 7, 30, '#f4f1ea');
        out.buildings.push(b);
      } else if (name === 'radioTower') {
        out.props.push({ t: 'radio', x: L.x, z: L.z, rot: 0 });
      } else if (name === 'wheel') {
        out.props.push({ t: 'wheel', x: L.x, z: L.z, rot: 0 });
      }
    }
  }

  // street furniture: lamps along the roads that border this chunk
  if (info.roads || info.urban) {
    const step = 32;
    for (let s = step / 2; s < CHUNK; s += step) {
      for (const [axis, k, c, off] of [
        ['v', cx, cz, +1],
        ['h', cz, cx, +1],
      ]) {
        if (!lineHasRoad(axis, k, c)) continue;
        const w = lineWidth(axis, k, c);
        const lc = roadPos(axis, k, axis === 'v' ? z0 + s : x0 + s) + off * (w / 2 + 1.2);
        const px = axis === 'v' ? lc : x0 + s;
        const pz = axis === 'v' ? z0 + s : lc;
        if (terrainHeight(px, pz) < 0.4) continue;
        if (onBridge(px, pz)) continue;
        out.props.push({ t: 'lamp', x: px, z: pz, rot: axis === 'v' ? 0 : Math.PI / 2 });
      }
    }
    if ((info.type === 'res' || info.type === 'cbd') && r.chance(0.25)) {
      out.props.push({ t: 'busstop', x: x0 + 64, z: roadPos('h', cz, x0 + 64) + roadHalf('h', cz, cx) - 1.5, rot: 0 });
    }
  }
  // coastal road palms and lamps
  for (let s = 8; s < CHUNK; s += 24) {
    const pz = z0 + s;
    const px = coastX(pz) + COAST_ROAD_OFFSET - COAST_ROAD_W / 2 - 2;
    if (px > x0 && px < x0 + CHUNK && terrainHeight(px, pz) > 0.4 && Math.abs(pz) < HALF - 260) {
      if ((s / 24) % 2 < 1) out.props.push({ t: 'lamp', x: px, z: pz, rot: 0 });
      else addTree(px, pz, 'palm', 1);
    }
  }

  chunkCache.set(key, out);
  if (chunkCache.size > 900) {
    const first = chunkCache.keys().next().value;
    chunkCache.delete(first);
  }
  return out;
}

// --------------------------------------------------------------------- queries

// Buildings near a point, for collision. Buildings never cross chunk edges.
export function buildingsNear(x, z, out = []) {
  out.length = 0;
  const cx = chunkOf(x);
  const cz = chunkOf(z);
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const a = cx + i;
      const b = cz + j;
      if (a < 0 || b < 0 || a >= NCH || b >= NCH) continue;
      const c = genChunk(a, b);
      for (const bl of c.buildings) {
        if (Math.abs(bl.x - x) < bl.w / 2 + 30 && Math.abs(bl.z - z) < bl.d / 2 + 30) out.push(bl);
      }
    }
  return out;
}

// Roof (or ground) height under a point for something standing at height y.
export function supportHeight(x, z, y, step = 0.7, list) {
  let g = groundHeight(x, z);
  const bl = list || buildingsNear(x, z);
  for (const b of bl) {
    if (Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.d / 2) {
      if (y >= b.top - step && b.top > g) g = b.top;
    }
  }
  return g;
}

// A road point near (x, z) for spawning vehicles: nearest junction-free spot.
export function nearestRoadPoint(x, z) {
  const kx = Math.round((x + HALF) / CHUNK);
  const kz = Math.round((z + HALF) / CHUNK);
  const cands = [];
  for (let dk = -1; dk <= 1; dk++) {
    const k = kx + dk;
    const cz = chunkOf(z);
    if (lineHasRoad('v', k, cz)) cands.push({ x: roadPos('v', k, z), z, axis: 'v', k });
    const k2 = kz + dk;
    const cx = chunkOf(x);
    if (lineHasRoad('h', k2, cx)) cands.push({ x, z: roadPos('h', k2, x), axis: 'h', k: k2 });
  }
  let best = null;
  let bd = Infinity;
  for (const c of cands) {
    const d = Math.hypot(c.x - x, c.z - z);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}

export const SPAWN = (() => {
  const d = DISTRICTS.find((q) => q.id === 'mandi');
  const cx = chunkOf(d.x);
  const cz = chunkOf(d.z);
  return { x: chunkMin(cx) + 64, z: chunkMin(cz) + 64 + 20 };
})();

export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export { hash01, rng, clamp, lerp, smoothstep, fbm, valueNoise, hashInt };

// Solid things on a building's roof (stair rooms, water tanks), so you bump
// into them on a rooftop run. Matches what chunks.js draws.
export function roofFeatures(b) {
  if (b._roof) return b._roof;
  const out = [];
  const box = (x, z, w, d, h) => out.push({ x, z, w, d, base: b.top, top: b.top + h });
  if (b.style === 'old' && !b.tiled) {
    const r = rng(b.seed);
    if (b.tanks) {
      const tx = b.x + r.range(-1, 1);
      const tz = b.z + r.range(-1, 1);
      r.chance(0.5);
      box(tx, tz, 1.5, 1.5, 0.6 + 1.7 * 0.8);
    }
    if (r.chance(0.35)) box(b.x - b.w / 4, b.z - b.d / 4, 2.6, 2.6, 2.4);
  } else if (b.style === 'apartment') {
    for (let i = 0; i < (b.tanks || 1); i++) box(b.x - b.w / 3 + i * 2.6, b.z + b.d / 4, 1.8, 1.8, 2.3);
    box(b.x + b.w / 4, b.z - b.d / 4, 3, 3.4, 2.6);
  }
  b._roof = out;
  return out;
}
