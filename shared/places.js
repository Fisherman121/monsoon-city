// Fixed points of interest: hidden shells, viewpoints, races, rooftop runs,
// the relief camp, the offshore island. Built from the world seed.
import {
  NCH, CHUNK, HALF, genChunk, chunkInfo, chunkMin, terrainHeight, coastX, lineCoord, lineHasRoad, LANDMARKS,
  creekZ, creekWidth, rng, SEED, roadAt, STATIONS, DISTRICTS, chunkOf, ISLAND, islandHeight, buildingsNear,
} from './world.js';

const r = rng(SEED * 7 + 3);

function landChunks(filter) {
  const out = [];
  for (let i = 0; i < NCH; i++) for (let j = 0; j < NCH; j++) if (filter(chunkInfo(i, j))) out.push([i, j]);
  return out;
}

// ------------------------------------------------------------------ shells
export const SHELLS = (() => {
  const out = [];
  const add = (x, y, z, hint) => out.push({ id: out.length, x, y, z, hint });
  const pick = (arr) => arr.splice(Math.floor(r() * arr.length), 1)[0];
  // old town rooftops
  const old = landChunks((c) => c.type === 'old');
  for (let n = 0; n < 26 && old.length; n++) {
    const [cx, cz] = pick(old);
    const bl = genChunk(cx, cz).buildings.filter((b) => b.style === 'old');
    if (!bl.length) continue;
    const b = bl[Math.floor(r() * bl.length)];
    add(b.x, b.top + 0.8, b.z, 'a rooftop in the old town');
  }
  // containers at the docks
  const docks = landChunks((c) => c.type === 'docks');
  for (let n = 0; n < 8 && docks.length; n++) {
    const [cx, cz] = pick(docks);
    const bl = genChunk(cx, cz).buildings;
    if (!bl.length) continue;
    const b = bl[Math.floor(r() * bl.length)];
    add(b.x, b.top + 0.8, b.z, 'on top of something at the docks');
  }
  // the beach
  for (let n = 0; n < 14; n++) {
    const z = -HALF + 400 + r() * (HALF * 2 - 800);
    const x = coastX(z) + 15 + r() * 50;
    add(x, terrainHeight(x, z) + 0.8, z, 'on the sand');
  }
  // hills: high points
  const hills = landChunks((c) => c.type === 'hills');
  for (let n = 0; n < 12 && hills.length; n++) {
    const [cx, cz] = pick(hills);
    let best = { h: -1 };
    for (let a = 0; a < 6; a++)
      for (let b = 0; b < 6; b++) {
        const x = chunkMin(cx) + 10 + a * 21, z = chunkMin(cz) + 10 + b * 21;
        const h = terrainHeight(x, z);
        if (h > best.h) best = { h, x, z };
      }
    add(best.x, best.h + 0.8, best.z, 'up in the hills');
  }
  // under bridges along the creek bank
  for (let n = 0; n < 8; n++) {
    const k = 3 + Math.floor(r() * 30);
    const x = lineCoord(k);
    const w = creekWidth(x);
    if (w <= 0) continue;
    const z = creekZ(x) + (r() < 0.5 ? 1 : -1) * (w * 0.5 + 6);
    add(x + 2, terrainHeight(x + 2, z) + 0.8, z, 'down by the creek');
  }
  // parks, markets, stations
  const parks = landChunks((c) => c.type === 'park' || c.type === 'market');
  for (let n = 0; n < 10 && parks.length; n++) {
    const [cx, cz] = pick(parks);
    const x = chunkMin(cx) + 20 + r() * 88, z = chunkMin(cz) + 20 + r() * 88;
    const c = genChunk(cx, cz);
    const onRoof = c.buildings.find((b) => Math.abs(b.x - x) < b.w / 2 + 1 && Math.abs(b.z - z) < b.d / 2 + 1);
    add(x, (onRoof ? onRoof.top : terrainHeight(x, z)) + 0.8, z, 'around a market or park');
  }
  for (let n = 0; n < 6; n++) {
    const st = STATIONS[Math.floor(r() * STATIONS.length)];
    add(st.x + (r() < 0.5 ? 3.2 : -3.2) * Math.abs(Math.cos(st.yaw)), terrainHeight(st.x, st.z) + 4.9, st.z + (r() < 0.5 ? 3.2 : -3.2) * Math.abs(Math.sin(st.yaw)), 'on a station roof');
  }
  // the island ruins
  for (let n = 0; n < 6; n++) {
    const a = r() * Math.PI * 2;
    const x = ISLAND.x + Math.cos(a) * 30 * r(), z = ISLAND.z + Math.sin(a) * 30 * r();
    add(x, islandHeight(x, z) + 0.8, z, 'on the island out at sea');
  }
  // anything left: residential rooftops and alleys
  const res = landChunks((c) => c.type === 'res' || c.type === 'village' || c.type === 'industrial');
  while (out.length < 100 && res.length) {
    const [cx, cz] = pick(res);
    const bl = genChunk(cx, cz).buildings;
    if (bl.length && r() < 0.5) {
      const b = bl[Math.floor(r() * bl.length)];
      add(b.x, b.top + 0.8, b.z, 'on a roof somewhere');
    } else {
      const x = chunkMin(cx) + 64 + (r() - 0.5) * 30, z = chunkMin(cz) + 64 + (r() - 0.5) * 30;
      add(x, terrainHeight(x, z) + 0.8, z, 'tucked between buildings');
    }
  }
  return out.slice(0, 100);
})();


// ------------------------------------------------------------------ viewpoints
export const VIEWPOINTS = (() => {
  const L = LANDMARKS;
  const tallest = (() => {
    let best = null;
    for (let i = 0; i < NCH; i++)
      for (let j = 0; j < NCH; j++) {
        const c = chunkInfo(i, j);
        if (c.type !== 'cbd') continue;
        for (const b of genChunk(i, j).buildings) if (!best || b.top > best.top) best = b;
      }
    return best;
  })();
  const v = [
    { id: 'light', name: 'Deepa Lighthouse gallery', x: L.lighthouse.x, z: L.lighthouse.z, y: terrainHeight(L.lighthouse.x, L.lighthouse.z) + 30.4 },
    { id: 'clock', name: 'Clock tower balcony', x: L.clockTower.x, z: L.clockTower.z, y: terrainHeight(L.clockTower.x, L.clockTower.z) + 28.5 },
    { id: 'mast', name: 'Dhundh Radio Mast', x: L.radioTower.x + 6, z: L.radioTower.z, y: terrainHeight(L.radioTower.x + 6, L.radioTower.z) },
    { id: 'tower', name: 'Top of Meghpur', x: tallest.x, z: tallest.z, y: tallest.top },
    { id: 'wheel', name: 'Top of the Big Wheel', x: L.wheel.x, z: L.wheel.z, y: terrainHeight(L.wheel.x, L.wheel.z) + 40 },
    { id: 'island', name: 'The island ruins', x: ISLAND.x, z: ISLAND.z, y: islandHeight(ISLAND.x, ISLAND.z) },
  ];
  // a couple of hill peaks
  for (const [zx, zz] of [[2500, -2200], [2500, 2200]]) {
    let best = { h: -1 };
    for (let x = zx - 300; x < zx + 300; x += 20)
      for (let z = zz - 300; z < zz + 300; z += 20) {
        const h = terrainHeight(x, z);
        if (h > best.h) best = { h, x, z };
      }
    v.push({ id: 'peak' + zz, name: zz < 0 ? 'South peak' : 'North peak', x: best.x, z: best.z, y: best.h });
  }
  return v;
})();
export const TALLEST = VIEWPOINTS.find((v) => v.id === 'tower');

// ------------------------------------------------------------------ races
// Routes through road junctions (k indices), checkpoints at junction centres.
function junction(kx, kz) {
  return { x: lineCoord(kx), z: lineCoord(kz) };
}
export const RACES = [
  { id: 'loop', name: 'Rail Loop Sprint', pts: [[15, 30], [15, 24], [15, 18], [18, 12], [24, 9], [27, 6], [30, 9], [33, 15], [36, 21]] },
  { id: 'coast', name: 'Coast Road Run', coast: true },
  { id: 'bay', name: 'Meghpur Dash', pts: [[12, 15], [9, 18], [12, 21], [15, 18], [18, 15], [21, 18], [18, 21]] },
  { id: 'creek', name: 'Creek Crossings', pts: [[18, 30], [21, 27], [24, 30], [27, 27], [30, 30], [33, 27], [30, 24]] },
  { id: 'hill', name: 'Hill Climb', pts: [[33, 24], [36, 24], [39, 24], [42, 24], [42, 18], [42, 12], [42, 6]] },
  { id: 'north', name: 'Barsaat Circuit', pts: [[21, 36], [24, 39], [27, 36], [30, 39], [27, 42], [24, 42], [21, 39]] },
].map((race) => {
  let cps;
  if (race.coast) {
    cps = [];
    for (let z = -2000; z <= 2200; z += 600) {
      const x = coastX(z) + 112;
      cps.push({ x, z });
    }
  } else cps = race.pts.map(([a, b]) => junction(a, b));
  return { id: race.id, name: race.name, cps };
});

// ------------------------------------------------------------------ rooftop runs
export const ROOF_RUNS = (() => {
  const runs = [];
  const old = landChunks((c) => c.type === 'old');
  const rr = rng(99);
  for (let n = 0; n < 4 && old.length; n++) {
    const [cx, cz] = old[Math.floor(rr() * old.length)];
    const bl = genChunk(cx, cz).buildings.filter((b) => b.style === 'old');
    const start = bl.find((b) => b.ladder !== undefined);
    if (!start) continue;
    // hop to nearby roofs, each a few metres away
    const path = [start];
    let cur = start;
    for (let i = 0; i < 8; i++) {
      const next = bl
        .filter((b) => !path.includes(b) && Math.hypot(b.x - cur.x, b.z - cur.z) < 18 && Math.abs(b.top - cur.top) < 4)
        .sort((a, b) => Math.hypot(a.x - cur.x, a.z - cur.z) - Math.hypot(b.x - cur.x, b.z - cur.z))[0];
      if (!next) break;
      path.push(next);
      cur = next;
    }
    if (path.length < 5) continue;
    runs.push({ id: 'roof' + n, name: `Basti Rooftops ${runs.length + 1}`, cps: path.map((b) => ({ x: b.x, z: b.z, y: b.top })) });
  }
  return runs;
})();

// ------------------------------------------------------------------ flood relief
export const RELIEF_CAMP = (() => {
  const d = DISTRICTS.find((q) => q.id === 'maidan');
  return { x: chunkMin(chunkOf(d.x)) + 64, z: chunkMin(chunkOf(d.z)) + 64 };
})();

// low spots where people get stranded when it floods
export const FLOOD_SPOTS = (() => {
  const out = [];
  const rr = rng(1234);
  let guard = 0;
  while (out.length < 40 && guard++ < 20000) {
    const x = -2200 + rr() * 3800, z = -2600 + rr() * 5200;
    const h = terrainHeight(x, z);
    if (h < 0.5 || h > 1.5) continue;
    if (!roadAt(x, z)) continue;
    out.push({ x, z });
  }
  return out;
})();

export { HALF, CHUNK, ISLAND, islandHeight };

// ------------------------------------------------------------------ stunt ramps
// Yellow-and-black ramps in parks, on the beach, at the docks and in the
// hills. Each rises along (sin rot, cos rot) and ends in a drop.
export const RAMP = { len: 9, w: 5, h: 2.6 };
export const STUNTS = (() => {
  const rr = rng(SEED * 13 + 77);
  const out = [];
  const spots = landChunks((c) => ['park', 'beachfront', 'docks', 'hills', 'industrial'].includes(c.type));
  for (let tries = 0; tries < 400 && out.length < 30 && spots.length; tries++) {
    const [cx, cz] = spots.splice(Math.floor(rr() * spots.length), 1)[0];
    const c = genChunk(cx, cz);
    if (c.field || c.landmark) continue;
    const x = chunkMin(cx) + 64 + rr.range(-30, 30);
    const z = chunkMin(cz) + 64 + rr.range(-30, 30);
    const rot = rr.int(0, 3) * (Math.PI / 2);
    const fx = Math.sin(rot), fz = Math.cos(rot);
    // flat ground for the run-up and the landing, nothing in the way
    const h0 = terrainHeight(x, z);
    if (h0 < 1) continue;
    let ok = true;
    for (let d = -30; d <= 45 && ok; d += 5) {
      const px = x + fx * d, pz = z + fz * d;
      if (Math.abs(terrainHeight(px, pz) - h0) > 2.5 || terrainHeight(px, pz) < 0.6) ok = false;
      for (const b of buildingsNear(px, pz, [])) if (Math.abs(px - b.x) < b.w / 2 + 4 && Math.abs(pz - b.z) < b.d / 2 + 4) ok = false;
    }
    for (const t of c.trees) if (Math.hypot(t.x - x, t.z - z) < 8) ok = false;
    if (!ok || out.some((s) => Math.hypot(s.x - x, s.z - z) < 300)) continue;
    out.push({ id: out.length, x, z, rot });
  }
  return out;
})();

const rampIndex = new Map();
for (const s of STUNTS) {
  const k = chunkOf(s.x) * 64 + chunkOf(s.z);
  if (!rampIndex.has(k)) rampIndex.set(k, []);
  rampIndex.get(k).push(s);
}
// Height of a ramp surface above the ground at (x, z), or 0. `s` gets the ramp.
export function rampAt(x, z) {
  const list = rampIndex.get(chunkOf(x) * 64 + chunkOf(z));
  if (!list) return null;
  for (const s of list) {
    const fx = Math.sin(s.rot), fz = Math.cos(s.rot);
    const dx = x - s.x, dz = z - s.z;
    const along = dx * fx + dz * fz; // -len/2 .. len/2
    const side = dx * fz - dz * fx;
    if (Math.abs(side) > RAMP.w / 2 || Math.abs(along) > RAMP.len / 2) continue;
    return { s, h: ((along + RAMP.len / 2) / RAMP.len) * RAMP.h, base: terrainHeight(s.x, s.z) };
  }
  return null;
}
