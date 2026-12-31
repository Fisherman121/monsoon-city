// Streams the city in and out around the camera, one 128 m chunk at a time.
// Near chunks get full detail; far chunks get cheap block models so the
// skyline is still there on the horizon.

import * as THREE from 'three';
import { Builder, withContactShade } from './geom.js';
import {
  CHUNK, NCH, HALF, chunkMin, chunkInfo, genChunk, terrainHeight, lineHasRoad, lineWidth, lineCoord, roadPos, segStart,
  coastX, creekZ, creekWidth, deckHeight, isRailLine, COAST_ROAD_OFFSET, COAST_ROAD_W, STATIONS, chunkOf, rng,
  RAIL, LANDMARKS, FIELD,
} from '../../shared/world.js';
import { makeFacade, makeGlass, makeSigns, signUV, stationSignIndex } from './textures.js';
import { STUNTS, RAMP } from '../../shared/places.js';

const BAY = 3.2;

const GROUND_COLORS = {
  res: '#9a9b7c', old: '#b3a184', cbd: '#c4c0b6', market: '#bfae90', docks: '#8e908d', industrial: '#9a917f',
  park: '#6e9d48', hills: '#5e8c43', village: '#c9b386', beachfront: '#8fa15e', sea: '#c5b289',
};

// Walls take the building's paint colour; windows (marked by half alpha in
// the texture) keep their own colours so dark walls don't get black windows.
function facadeMaterial(facade) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, map: facade.map, emissiveMap: facade.emissive, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0 });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <color_fragment>',
      `float wallMask = step(0.75, sampledDiffuseColor.a);
      diffuseColor.a = 1.0;
      diffuseColor.rgb *= mix(vec3(1.0), vColor, wallMask);`,
    );
  };
  return m;
}

export class ChunkManager {
  constructor(scene, quality) {
    this.scene = scene;
    this.quality = quality;
    this.loaded = new Map(); // key -> { level, group }
    this.queue = [];
    this.texSize = quality.groundTex;
    const facade = makeFacade();
    const glass = makeGlass();
    const signs = makeSigns();
    this.mats = {
      ground: null,
      plain: withContactShade(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })),
      facade: withContactShade(facadeMaterial(facade)),
      glass: withContactShade(new THREE.MeshLambertMaterial({ vertexColors: true, map: glass.map, emissiveMap: glass.emissive, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0 }), 0.3),
      signs: new THREE.MeshLambertMaterial({ map: signs.map, emissiveMap: signs.emissive, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.15 }),
      glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
      far: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    };
    this.wetness = 0;
    this.dynamic = []; // animated landmark parts
  }

  key(cx, cz) {
    return cx * 64 + cz;
  }

  setNight(n, rain) {
    // windows and signs light up as the sun goes down
    const w = Math.max(0, Math.min(1, n));
    this.mats.facade.emissiveIntensity = w * 0.85;
    this.mats.glass.emissiveIntensity = w * 0.9;
    this.mats.signs.emissiveIntensity = 0.15 + w * 0.95;
    this.glowOn = w > 0.25;
    for (const v of this.loaded.values()) if (v.glow) v.glow.visible = this.glowOn;
    // wet streets look darker and slicker
    this.wetness += (rain - this.wetness) * 0.02;
  }

  update(px, pz) {
    const near = this.quality.near;
    const far = this.quality.far;
    const ccx = chunkOf(px);
    const ccz = chunkOf(pz);
    const want = new Map();
    for (let i = -far; i <= far; i++)
      for (let j = -far; j <= far; j++) {
        const cx = ccx + i, cz = ccz + j;
        if (cx < 0 || cz < 0 || cx >= NCH || cz >= NCH) continue;
        const d = Math.max(Math.abs(i), Math.abs(j));
        if (i * i + j * j > (far + 0.5) * (far + 0.5)) continue;
        want.set(this.key(cx, cz), { cx, cz, level: d <= near ? 2 : 1, dist: i * i + j * j });
      }
    // unload what is no longer wanted (with a little slack)
    for (const [k, v] of this.loaded) {
      const w = want.get(k);
      if (!w) {
        const dx = v.cx - ccx, dz = v.cz - ccz;
        if (dx * dx + dz * dz > (far + 1.5) * (far + 1.5)) this.unload(k);
      }
    }
    this.queue = [];
    for (const [k, w] of want) {
      const cur = this.loaded.get(k);
      if (!cur || cur.level !== w.level) this.queue.push({ k, ...w });
    }
    this.queue.sort((a, b) => a.dist - b.dist);
  }

  // Build a few queued chunks, within a time budget.
  pump(budgetMs = 6) {
    const t0 = performance.now();
    let built = 0;
    while (this.queue.length && performance.now() - t0 < budgetMs) {
      const q = this.queue.shift();
      const cur = this.loaded.get(q.k);
      if (cur && cur.level === q.level) continue;
      const entry = q.level === 2 ? this.buildNear(q.cx, q.cz) : this.buildFar(q.cx, q.cz);
      if (cur) this.unload(q.k);
      entry.cx = q.cx;
      entry.cz = q.cz;
      entry.level = q.level;
      this.scene.add(entry.group);
      this.loaded.set(q.k, entry);
      built++;
      if (q.level === 2 && built >= 2) break;
    }
    return this.queue.length;
  }

  unload(k) {
    const v = this.loaded.get(k);
    if (!v) return;
    this.scene.remove(v.group);
    v.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && o.material.userData.own) {
        if (o.material.map) o.material.map.dispose();
        o.material.dispose();
      }
    });
    if (v.dyn) this.dynamic = this.dynamic.filter((d) => !v.dyn.includes(d));
    this.loaded.delete(k);
  }

  // ------------------------------------------------------------ ground
  terrainMesh(cx, cz, n, material, colorFn) {
    const x0 = chunkMin(cx), z0 = chunkMin(cz);
    const g = new THREE.PlaneGeometry(CHUNK, CHUNK, n, n);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    const cols = colorFn ? new Float32Array(p.count * 3) : null;
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + x0 + CHUNK / 2;
      const z = p.getZ(i) + z0 + CHUNK / 2;
      const h = terrainHeight(x, z);
      p.setY(i, h);
      if (cols) {
        colorFn(x, z, h, c);
        cols[i * 3] = c.r;
        cols[i * 3 + 1] = c.g;
        cols[i * 3 + 2] = c.b;
      }
    }
    if (cols) g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, material);
    m.position.set(x0 + CHUNK / 2, 0, z0 + CHUNK / 2);
    m.userData.noCast = true;
    return m;
  }

  paintGround(cx, cz) {
    const S = this.texSize;
    const k = S / CHUNK; // pixels per metre
    const x0 = chunkMin(cx), z0 = chunkMin(cz);
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const info = chunkInfo(cx, cz);
    const r = rng(cx * 977 + cz * 131 + 5);
    const X = (x) => (x - x0) * k;
    const Z = (z) => (z - z0) * k;

    g.fillStyle = GROUND_COLORS[info.type] || '#999';
    g.fillRect(0, 0, S, S);
    // ground variation
    for (let i = 0; i < 26; i++) {
      const light = r() < 0.5;
      g.fillStyle = light ? 'rgba(255,255,240,0.06)' : 'rgba(40,40,20,0.07)';
      g.beginPath();
      g.ellipse(r() * S, r() * S, r.range(6, 30) * k, r.range(4, 20) * k, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
    if (info.type === 'hills' || info.type === 'park' || info.type === 'res') {
      for (let i = 0; i < 40; i++) {
        g.fillStyle = r() < 0.5 ? 'rgba(70,120,40,0.18)' : 'rgba(150,140,80,0.12)';
        g.fillRect(r() * S, r() * S, r.range(2, 8) * k, r.range(2, 8) * k);
      }
    }
    if (info.type === 'market' || info.type === 'old') {
      // worn stone paving in the squares and lanes
      const t = 3 * k;
      for (let y = 0; y < S; y += t)
        for (let x = (Math.floor(y / t) % 2) * t * 0.5; x < S; x += t) {
          const v = r();
          if (v < 0.35) continue;
          g.fillStyle = v < 0.7 ? 'rgba(255,240,215,0.07)' : 'rgba(60,45,30,0.08)';
          g.fillRect(x + 0.5, y + 0.5, t - 1, t - 1);
        }
      g.strokeStyle = 'rgba(60,45,30,0.10)';
      g.lineWidth = 1;
      for (let y = 0; y < S; y += t) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(S, y);
        g.stroke();
      }
      // puddles that shine after rain
      for (let i = 0; i < 6; i++) {
        g.fillStyle = 'rgba(70,90,110,0.18)';
        g.beginPath();
        g.ellipse(r() * S, r() * S, r.range(2, 6) * k, r.range(1, 3) * k, r() * 3, 0, Math.PI * 2);
        g.fill();
      }
    }
    if (genChunk(cx, cz).field) {
      // football pitch markings
      g.strokeStyle = 'rgba(245,245,235,0.9)';
      g.lineWidth = Math.max(1, 0.35 * k);
      const fx = X(FIELD.x), fz = Z(FIELD.z);
      g.fillStyle = 'rgba(80,140,50,0.35)';
      for (let i = -4; i < 4; i += 2) g.fillRect(fx + i * 10 * k, fz - 27 * k, 10 * k, 54 * k);
      g.strokeRect(fx - FIELD.half * k, fz - 27 * k, FIELD.half * 2 * k, 54 * k);
      g.beginPath();
      g.moveTo(fx, fz - 27 * k);
      g.lineTo(fx, fz + 27 * k);
      g.stroke();
      g.beginPath();
      g.arc(fx, fz, 8 * k, 0, Math.PI * 2);
      g.stroke();
      for (const sgn of [-1, 1]) g.strokeRect(fx + (sgn < 0 ? -FIELD.half : FIELD.half - 12) * k, fz - 14 * k, 12 * k, 28 * k);
    } else if (info.type === 'park') {
      // a cricket pitch and footpaths
      const mx = S / 2, mz = S / 2;
      g.fillStyle = '#c8b27a';
      g.fillRect(mx - 1.5 * k, mz - 10 * k, 3 * k, 20 * k);
      g.strokeStyle = 'rgba(220,205,170,0.8)';
      g.lineWidth = 2.5 * k;
      g.beginPath();
      g.arc(mx, mz, 40 * k, 0, Math.PI * 2);
      g.stroke();
    }

    // soft contact shade on the ground round every building's foot
    {
      const data = genChunk(cx, cz);
      for (const [pad, a] of [[2.4, 0.05], [1.4, 0.07], [0.6, 0.1]]) {
        g.fillStyle = `rgba(30,24,16,${a})`;
        for (const b of data.buildings) g.fillRect(X(b.x - b.w / 2 - pad), Z(b.z - b.d / 2 - pad), (b.w + pad * 2) * k, (b.d + pad * 2) * k);
      }
      for (const t of data.trees) {
        g.fillStyle = 'rgba(30,40,16,0.12)';
        g.beginPath();
        g.arc(X(t.x), Z(t.z), 2.2 * (t.s || 1) * k, 0, Math.PI * 2);
        g.fill();
      }
    }
    // paved chowks where old-town lanes meet
    for (const pl of genChunk(cx, cz).plazas || []) {
      g.fillStyle = '#b8ab95';
      g.beginPath();
      g.arc(X(pl.x), Z(pl.z), pl.r * k, 0, Math.PI * 2);
      g.fill();
      g.save();
      g.clip();
      g.strokeStyle = 'rgba(90,75,60,0.25)';
      g.lineWidth = Math.max(1, 0.12 * k);
      for (let q = -pl.r; q <= pl.r; q += 1.6) {
        g.beginPath();
        g.moveTo(X(pl.x + q), Z(pl.z - pl.r));
        g.lineTo(X(pl.x + q), Z(pl.z + pl.r));
        g.moveTo(X(pl.x - pl.r), Z(pl.z + q));
        g.lineTo(X(pl.x + pl.r), Z(pl.z + q));
        g.stroke();
      }
      g.restore();
      g.strokeStyle = '#8d806c';
      g.lineWidth = Math.max(1, 0.5 * k);
      g.beginPath();
      g.arc(X(pl.x), Z(pl.z), pl.r * k, 0, Math.PI * 2);
      g.stroke();
    }

    // beach and sea bed, row by row
    const step = Math.max(1, Math.round(1 / k * 2));
    for (let pz = 0; pz < S; pz += step) {
      const z = z0 + (pz + 0.5) / k;
      const cxz = coastX(z);
      const sandEnd = X(cxz + 90);
      if (sandEnd > 0) {
        g.fillStyle = '#e0cd9c';
        g.fillRect(0, pz, Math.min(S, sandEnd), step);
        const wet = X(cxz + 14);
        if (wet > 0) {
          g.fillStyle = '#c3ab7c';
          g.fillRect(0, pz, Math.min(S, wet), step);
        }
      }
    }
    // island edge sand
    const edgeSand = (x, z) => Math.min(HALF - 70 - Math.abs(z), HALF - 70 - x);
    if (x0 > HALF - 400 || Math.abs(z0) > HALF - 400 || Math.abs(z0 + CHUNK) > HALF - 400) {
      for (let pz = 0; pz < S; pz += 4)
        for (let px = 0; px < S; px += 4) {
          const e = edgeSand(x0 + px / k, z0 + pz / k);
          if (e < 190) {
            g.fillStyle = e < 165 ? '#c3ab7c' : '#ddc999';
            g.fillRect(px, pz, 4, 4);
          }
        }
    }

    // roads: footpaths first, then asphalt, then markings.
    // Streets wander, so every block-long piece of road near this chunk is
    // painted in one-metre slices along its curve, from one real junction
    // to the next; the canvas keeps only what falls inside the chunk.
    const lines = [];
    const addSeg = (axis, kk, c) => {
      if (c < 0 || c >= NCH || !lineHasRoad(axis, kk, c)) return;
      const w = lineWidth(axis, kk, c);
      // run a little past a junction where the road carries on, stop at
      // the middle of the crossing street where it doesn't
      const a = segStart(axis, kk, c) - (lineHasRoad(axis, kk, c - 1) ? 1 : 0);
      const b = segStart(axis, kk, c + 1) + (lineHasRoad(axis, kk, c + 1) ? 1 : 0);
      const lo = axis === 'v' ? z0 : x0;
      if (b < lo - 2 || a > lo + CHUNK + 2) return;
      lines.push({ axis, k: kk, c, w, a, b, pos: (t) => roadPos(axis, kk, t), rail: isRailLine(axis, kk) && w === 28 });
    };
    for (const kk of [cx, cx + 1]) for (const c of [cz - 1, cz, cz + 1]) addSeg('v', kk, c);
    for (const kk of [cz, cz + 1]) for (const c of [cx - 1, cx, cx + 1]) addSeg('h', kk, c);
    const lo = (L) => Math.max(L.a, (L.axis === 'v' ? z0 : x0) - 2);
    const hi = (L) => Math.min(L.b, (L.axis === 'v' ? z0 : x0) + CHUNK + 2);
    const band = (L, half) => {
      for (let t = lo(L); t < hi(L); t += 1) {
        const c = L.pos(t + 0.5);
        const len = Math.min(1, hi(L) - t);
        if (L.axis === 'v') g.fillRect(X(c - half), Z(t), half * 2 * k, len * k + 0.6);
        else g.fillRect(X(t), Z(c - half), len * k + 0.6, half * 2 * k);
      }
    };
    for (const L of lines) {
      g.fillStyle = '#aaa59b';
      band(L, L.w / 2 + 3);
      g.fillStyle = '#8c877e';
      band(L, L.w / 2 + 0.35);
    }
    for (const L of lines) {
      g.fillStyle = '#3f4146';
      band(L, L.w / 2);
    }
    // asphalt patches
    for (const L of lines) {
      for (let i = 0; i < 3; i++) {
        g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.05)';
        const t = lo(L) + r() * (hi(L) - lo(L));
        const across = L.pos(t) + r.range(-L.w / 2, L.w / 2);
        if (L.axis === 'v') g.fillRect(X(across), Z(t), r.range(1, 3) * k, r.range(2, 7) * k);
        else g.fillRect(X(t), Z(across), r.range(2, 7) * k, r.range(1, 3) * k);
      }
    }
    // centre markings, skipping junctions
    const inJunction = (L, t) => {
      const here = L.pos(t);
      const px = L.axis === 'v' ? here : t, pz = L.axis === 'v' ? t : here;
      for (const M of lines) {
        if (M.axis === L.axis) continue;
        const mt = M.axis === 'v' ? pz : px;
        if (mt < M.a - 1 || mt > M.b + 1) continue;
        const d = (M.axis === 'v' ? px : pz) - M.pos(mt);
        if (Math.abs(d) < M.w / 2 + 3) return true;
      }
      return false;
    };
    for (const L of lines) {
      const paint = (t, off, wdt, color) => {
        const c = L.pos(t + 0.5) + off;
        g.fillStyle = color;
        if (L.axis === 'v') g.fillRect(X(c - wdt / 2), Z(t), wdt * k, k + 0.5);
        else g.fillRect(X(t), Z(c - wdt / 2), k + 0.5, wdt * k);
      };
      for (let t = Math.ceil(lo(L)); t < hi(L); t += 1) {
        if (inJunction(L, t + 0.5)) continue;
        const s = ((t % 6) + 6) % 6;
        if (L.rail) {
          paint(t, 0, 9, '#6f655c');
          if (s % 2 === 0) paint(t, 0, 2.6, '#4a3b30'); // sleepers
          paint(t, -0.75, 0.18, '#c9c9c9');
          paint(t, 0.75, 0.18, '#c9c9c9');
          paint(t, -4.6, 0.4, '#e8e2d0');
          paint(t, 4.6, 0.4, '#e8e2d0');
        } else if (L.w >= 18) {
          paint(t, -0.3, 0.25, '#e9c23f');
          paint(t, 0.3, 0.25, '#e9c23f');
          if (s < 3) {
            paint(t, -L.w / 4, 0.2, '#ececec');
            paint(t, L.w / 4, 0.2, '#ececec');
          }
        } else if (s < 3) paint(t, 0, 0.22, '#ececec');
      }
      // zebra crossings just outside each junction this piece meets
      if (L.rail) continue;
      for (const [t0, dir] of [[L.a, 1], [L.b, -1]]) {
        let t = t0;
        let guard = 0;
        while (guard++ < 40 && inJunction(L, t)) t += dir;
        if (guard <= 1 || guard >= 40) continue;
        const c = L.pos(t);
        g.fillStyle = 'rgba(240,240,240,0.85)';
        for (let q = -L.w / 2 + 0.8; q < L.w / 2 - 0.5; q += 1.4) {
          const tt = t + (dir > 0 ? 0.5 : -3.5);
          if (L.axis === 'v') g.fillRect(X(c + q), Z(tt), 0.8 * k, 3 * k);
          else g.fillRect(X(tt), Z(c + q), 3 * k, 0.8 * k);
        }
      }
    }
    // old town and village lanes
    if (info.type === 'old' || info.type === 'village') {
      g.fillStyle = info.type === 'old' ? '#8e8475' : '#b9a57a';
      g.fillRect(X(x0 + 64 - 3), 0, 6 * k, S);
      g.fillRect(0, Z(z0 + 64 - 3), S, 6 * k);
      if (info.type === 'old') {
        g.fillStyle = 'rgba(0,0,0,0.12)';
        for (let s = 0; s < CHUNK; s += 1.5) {
          g.fillRect(X(x0 + 64 - 3), Z(z0 + s), 6 * k, 0.15 * k + 0.5);
          g.fillRect(X(x0 + s), Z(z0 + 64 - 3), 0.15 * k + 0.5, 6 * k);
        }
      }
    }
    // coastal road
    for (let pz = 0; pz < S; pz += step) {
      const z = z0 + (pz + 0.5) / k;
      if (Math.abs(z) > HALF - 260) continue;
      const cxr = coastX(z) + COAST_ROAD_OFFSET;
      const a = X(cxr - COAST_ROAD_W / 2 - 4), b = X(cxr + COAST_ROAD_W / 2 + 4);
      if (b < 0 || a > S) continue;
      g.fillStyle = '#d9cdb2';
      g.fillRect(a - 3 * k, pz, (COAST_ROAD_W + 11) * k, step);
      g.fillStyle = '#3f4146';
      g.fillRect(X(cxr - COAST_ROAD_W / 2), pz, COAST_ROAD_W * k, step);
      if (Math.floor(z / 3) % 2 === 0) {
        g.fillStyle = '#ececec';
        g.fillRect(X(cxr - 0.12), pz, Math.max(1, 0.24 * k), step);
      }
    }
    // creek bed over everything
    for (let px = 0; px < S; px += step) {
      const x = x0 + (px + 0.5) / k;
      const w = creekWidth(x);
      if (w <= 0) continue;
      const zc = creekZ(x);
      const a = Z(zc - w * 0.5 - 22), b = Z(zc + w * 0.5 + 22);
      if (b < 0 || a > S) continue;
      g.fillStyle = '#7d7257';
      g.fillRect(px, a, step, b - a);
      g.fillStyle = '#5d5747';
      g.fillRect(px, Z(zc - w * 0.5), step, w * k);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = this.quality.aniso;
    t.generateMipmaps = true;
    return t;
  }

  // ------------------------------------------------------------ near chunk
  buildNear(cx, cz) {
    const data = genChunk(cx, cz);
    const group = new THREE.Group();
    const tex = this.paintGround(cx, cz);
    const gm = new THREE.MeshLambertMaterial({ map: tex });
    gm.userData.own = true;
    const ground = this.terrainMesh(cx, cz, this.quality.terrainSeg, gm);
    group.add(ground);

    const B = {
      facade: new Builder(true),
      glass: new Builder(true),
      plain: new Builder(false),
      signs: new Builder(true),
      glow: new Builder(false),
    };
    for (const b of data.buildings) buildingDetail(B, b);
    for (const t of data.trees) treeModel(B.plain, t);
    for (const p of data.props) propModel(B, p, this);
    for (const st of STUNTS) if (chunkOf(st.x) === cx && chunkOf(st.z) === cz) rampModel(B.plain, st);
    if (chunkInfo(cx, cz).type === 'market') {
      // strings of festival lights between the lamps round the banyan
      const mx = chunkMin(cx) + 64, mz = chunkMin(cz) + 64;
      const corners = [[-14, -14], [14, -14], [14, 14], [-14, 14]];
      const cols = ['#ff4d4d', '#ffd23f', '#3ddc97', '#4dabff', '#ff7ae0'];
      for (let i = 0; i < 4; i++) {
        const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4];
        const y0 = terrainHeight(mx + ax, mz + az) + 5.2;
        for (let k = 1; k < 18; k++) {
          const u = k / 18;
          const sag = Math.sin(u * Math.PI) * 1.3;
          B.glow.box(mx + ax + (bx - ax) * u, y0 - sag, mz + az + (bz - az) * u, 0.18, 0.18, 0.18, cols[k % cols.length]);
          if (k % 2) B.plain.box(mx + ax + (bx - ax) * u, y0 - sag + 0.15, mz + az + (bz - az) * u, 0.03, 0.06, 0.03, '#333');
        }
      }
    }
    infrastructure(B, cx, cz);

    const dyn = [];
    if (data.landmark === 'wheel') dyn.push(makeWheel(LANDMARKS.wheel));
    if (data.landmark === 'lighthouse') dyn.push(makeBeam(LANDMARKS.lighthouse));
    if (data.landmark === 'radioTower') dyn.push(makeBlinker(LANDMARKS.radioTower));
    for (const d of dyn) group.add(d.obj);
    this.dynamic.push(...dyn);

    let glow = null;
    for (const [name, b] of Object.entries(B)) {
      const geo = b.build();
      if (!geo) continue;
      const m = new THREE.Mesh(geo, this.mats[name]);
      m.matrixAutoUpdate = false;
      group.add(m);
      if (name === 'glow') {
        glow = m;
        m.visible = !!this.glowOn;
      }
    }
    return { group, glow, dyn };
  }

  // ------------------------------------------------------------ far chunk
  buildFar(cx, cz) {
    const data = genChunk(cx, cz);
    const info = data.info;
    const group = new THREE.Group();
    const base = new THREE.Color(GROUND_COLORS[info.type] || '#999');
    const sand = new THREE.Color('#dcc795');
    const road = new THREE.Color('#5a5b5f');
    const ground = this.terrainMesh(cx, cz, 8, this.mats.far, (x, z, h, c) => {
      if (x - coastX(z) < 90 || h < 0.6) c.copy(sand);
      else c.copy(base);
      const lx = Math.abs(((x + HALF) % CHUNK + CHUNK) % CHUNK - 64);
      const lz = Math.abs(((z + HALF) % CHUNK + CHUNK) % CHUNK - 64);
      if ((lx > 58 || lz > 58) && info.roads) c.lerp(road, 0.6);
    });
    group.add(ground);
    const b = new Builder(false);
    for (const bl of data.buildings) {
      const col = bl.style === 'glass' ? '#8fa3b3' : bl.color;
      b.box(bl.x, bl.base, bl.z, bl.w, bl.top - bl.base, bl.d, col, { topColor: '#9a968e' });
    }
    for (const t of data.trees) {
      if (t.type === 'palm') continue;
      b.box(t.x, t.y + 2, t.z, 5 * t.s, 4 * t.s, 5 * t.s, t.type === 'gulmohar' ? '#c9542f' : '#4f7d36');
    }
    const geo = b.build();
    if (geo) {
      const m = new THREE.Mesh(geo, this.mats.far);
      m.userData.noCast = true;
      m.userData.noReceive = true;
      m.matrixAutoUpdate = false;
      group.add(m);
    }
    return { group };
  }
}

// ---------------------------------------------------------------- buildings

const roofGrey = '#8d8a84';
const dark = new THREE.Color();

function shade(color, k) {
  return '#' + dark.set(color).multiplyScalar(k).getHexString();
}

function facadeBox(B, which, b, x, y, z, w, h, d, color, u0 = 0) {
  const v0 = -(b.ground - y) / BAY;
  B[which].box(x, y, z, w, h, d, color, { uv: { bay: BAY, floor: BAY, u0: u0 + (b.seed % 16) / 4, v0 }, top: false });
}

function parapet(P, x, y, z, w, d, color, hgt = 1.0, t = 0.35) {
  P.box(x, y, z - d / 2 + t / 2, w, hgt, t, color);
  P.box(x, y, z + d / 2 - t / 2, w, hgt, t, color);
  P.box(x - w / 2 + t / 2, y, z, t, hgt, d - t * 2, color);
  P.box(x + w / 2 - t / 2, y, z, t, hgt, d - t * 2, color);
}

function waterTank(P, x, y, z, s = 1, color = '#2b2b2b') {
  P.box(x, y, z, 1.6 * s, 0.6, 1.6 * s, '#7c7c7c');
  P.cyl(x, y + 0.6, z, 0.9 * s, 1.7 * s, color, 8);
  P.cyl(x, y + 0.6 + 1.7 * s, z, 0.3 * s, 0.25, color, 6);
}

// Which side of the building faces a road? 0:+z 1:+x 2:-z 3:-x
function frontSide(b) {
  const lx = ((b.x + HALF) % CHUNK + CHUNK) % CHUNK;
  const lz = ((b.z + HALF) % CHUNK + CHUNK) % CHUNK;
  const opts = [
    [CHUNK - lz, 0],
    [CHUNK - lx, 1],
    [lz, 2],
    [lx, 3],
  ];
  // lanes in the middle count too
  opts.push([Math.abs(64 - lz) + 1, lz < 64 ? 0 : 2]);
  opts.push([Math.abs(64 - lx) + 1, lx < 64 ? 1 : 3]);
  opts.sort((a, c) => a[0] - c[0]);
  return opts[0][1];
}

function sidePoint(b, side, inset = 0) {
  // centre of a face, and its outward normal
  switch (side) {
    case 0: return { x: b.x, z: b.z + b.d / 2 + inset, nx: 0, nz: 1, len: b.w, rot: 0 };
    case 1: return { x: b.x + b.w / 2 + inset, z: b.z, nx: 1, nz: 0, len: b.d, rot: Math.PI / 2 };
    case 2: return { x: b.x, z: b.z - b.d / 2 - inset, nx: 0, nz: -1, len: b.w, rot: Math.PI };
    default: return { x: b.x - b.w / 2 - inset, z: b.z, nx: -1, nz: 0, len: b.d, rot: -Math.PI / 2 };
  }
}

function signQuad(B, b, side, idx, y, wSign = 4.2, hSign = 1.05, out = 0.08) {
  const s = sidePoint(b, side, out);
  const ux = -s.nz, uz = s.nx; // along the wall
  const hw = Math.min(wSign, s.len * 0.85) / 2;
  const a = [s.x - ux * hw, y, s.z - uz * hw];
  const c = [s.x + ux * hw, y, s.z + uz * hw];
  // build so that the front faces outward
  const p0 = [a[0], y, a[2]], p1 = [c[0], y, c[2]], p2 = [c[0], y + hSign, c[2]], p3 = [a[0], y + hSign, a[2]];
  // orientation check: normal = (p1-p0) x (p3-p0)
  const nx = (p1[1] - p0[1]) * (p3[2] - p0[2]) - (p1[2] - p0[2]) * (p3[1] - p0[1]);
  const nz = (p1[0] - p0[0]) * (p3[1] - p0[1]) - (p1[1] - p0[1]) * (p3[0] - p0[0]);
  const uv = signUV(idx);
  if (nx * s.nx + nz * s.nz < 0) B.signs.quad(p0, p1, p2, p3, '#fff', uv);
  else B.signs.quad(p1, p0, p3, p2, '#fff', [uv[2], uv[3], uv[0], uv[1], uv[6], uv[7], uv[4], uv[5]]);
}

// a paper sky lantern (kandil) hung out for the season, lit after dark
function kandil(B, x, y, z, color, rot) {
  const P = B.plain;
  P.box(x, y + 0.7, z, 0.03, 0.9, 0.03, '#333', { rot });
  P.box(x, y + 0.62, z, 0.5, 0.08, 0.5, '#7a4a1e', { rot });
  P.box(x, y, z, 0.62, 0.62, 0.62, color, { rot: rot + Math.PI / 4 });
  P.box(x, y - 0.06, z, 0.8, 0.12, 0.8, shade(color, 0.8), { rot });
  for (let k = -1; k <= 1; k++) {
    const ox = Math.cos(rot) * k * 0.18, oz = -Math.sin(rot) * k * 0.18;
    P.box(x + ox, y - 0.7, z + oz, 0.07, 0.7, 0.02, k ? '#f1c40f' : shade(color, 1.2), { rot });
  }
  B.glow.box(x, y - 0.02, z, 0.66, 0.66, 0.66, color, { rot: rot + Math.PI / 4 });
}

function buildingDetail(B, b) {
  const P = B.plain;
  const H = b.top - b.base;
  const r = rng(b.seed);
  switch (b.style) {
    case 'old': {
      facadeBox(B, 'facade', b, b.x, b.base, b.z, b.w, H, b.d, b.color);
      // a darker plinth and shutters at street level
      const side = frontSide(b);
      const s = sidePoint(b, side, 0.05);
      const along = s.rot;
      {
        // a metal shutter with a few ridges, and a door frame around it
        const sw = Math.min(s.len - 1, 6);
        P.box(s.x, b.ground, s.z, sw + 0.5, 2.85, 0.12, shade(b.color, 0.8), { rot: along });
        const sc = r.pick(['#9aa0a5', '#8fa39b', '#a39b88', '#8d9cae', '#a7a29a']);
        P.box(s.x + s.nx * 0.05, b.ground, s.z + s.nz * 0.05, sw, 2.6, 0.12, sc, { rot: along, noAO: true });
        for (let k = 1; k < 5; k++) P.box(s.x + s.nx * 0.1, b.ground + k * 0.52, s.z + s.nz * 0.1, sw, 0.05, 0.06, shade(sc, 0.8), { rot: along });
      }
      if (b.tiled) {
        P.gable(b.x, b.top, b.z, b.w + 0.6, b.d + 0.6, 2.2, '#b5532f', b.w > b.d ? 0 : Math.PI / 2, shade(b.color, 0.9));
      } else {
        P.box(b.x, b.top - 0.02, b.z, b.w - 0.1, 0.05, b.d - 0.1, '#a19a8e');
        parapet(P, b.x, b.top, b.z, b.w, b.d, shade(b.color, 0.85), 0.9, 0.3);
        if (b.tanks) waterTank(P, b.x + r.range(-1, 1), b.top, b.z + r.range(-1, 1), 0.8, r.chance(0.5) ? '#2b2b2b' : '#2f63a8');
        if (r.chance(0.35)) {
          // stair room on the roof
          P.box(b.x - b.w / 4, b.top, b.z - b.d / 4, 2.6, 2.4, 2.6, b.color);
        }
        if (r.chance(0.3)) {
          // washing line
          P.box(b.x, b.top + 1.6, b.z, b.w * 0.7, 0.05, 0.05, '#555');
          for (let i = 0; i < 4; i++) P.box(b.x - b.w * 0.3 + i * b.w * 0.2, b.top + 1.0, b.z, 0.7, 0.6, 0.04, r.pick(['#e74c3c', '#f1c40f', '#3498db', '#ecf0f1', '#9b59b6']));
        }
      }
      if (b.balconies) {
        for (let f = 1; f < b.floors; f++) {
          const y = b.ground + f * 3.2 - 0.2;
          P.box(s.x + s.nx * 0.5, y, s.z + s.nz * 0.5, Math.min(s.len * 0.6, 5), 0.18, 1.0, shade(b.color, 0.8), { rot: along });
          P.box(s.x + s.nx * 0.95, y + 0.18, s.z + s.nz * 0.95, Math.min(s.len * 0.6, 5), 0.8, 0.08, '#3c3c3c', { rot: along });
          if (r.chance(0.4)) {
            const tx = Math.cos(along), tz = -Math.sin(along);
            const o = r.range(-1.5, 1.5);
            P.box(s.x + s.nx * 1.02 + tx * o, y + 0.3, s.z + s.nz * 1.02 + tz * o, r.range(0.5, 1.0), r.range(0.6, 0.9), 0.05, r.pick(['#e74c3c', '#f1c40f', '#3498db', '#ecf0f1', '#9b59b6', '#e67e22', '#d81b60', '#2ecc71']), { rot: along });
          }
        }
      }
      if (b.shop >= 0) signQuad(B, b, side, b.shop, b.ground + 2.7, 4.4, 1.1);
      if (b.ladder !== undefined) ladder(P, b, b.ladder);
      if (r.chance(0.4) && b.floors > 1) {
        const tx = Math.cos(along), tz = -Math.sin(along);
        const o = r.range(-s.len / 3, s.len / 3);
        kandil(B, s.x + s.nx * 0.9 + tx * o, b.ground + 4.6, s.z + s.nz * 0.9 + tz * o, r.pick(['#ff7a1a', '#ffd23f', '#e8344e', '#3ddc97', '#ff4fb4']), along);
      }
      break;
    }
    case 'apartment': {
      facadeBox(B, 'facade', b, b.x, b.base, b.z, b.w, H, b.d, b.color);
      P.box(b.x, b.top - 0.02, b.z, b.w - 0.1, 0.05, b.d - 0.1, '#9c968b');
      parapet(P, b.x, b.top, b.z, b.w, b.d, shade(b.color, 0.9), 1.0, 0.3);
      // coloured band at the base
      P.box(b.x, b.base, b.z, b.w + 0.1, b.ground - b.base + 0.9, b.d + 0.1, shade(b.color, 0.7), { top: false });
      if (b.balconies) {
        const side = frontSide(b);
        const s = sidePoint(b, side, 0);
        for (let f = 1; f < b.floors; f++) {
          const y = b.ground + f * 3.1 - 0.15;
          P.box(s.x + s.nx * 0.45, y, s.z + s.nz * 0.45, s.len - 2, 0.16, 0.9, '#d8d2c6', { rot: s.rot });
          P.box(s.x + s.nx * 0.88, y + 0.16, s.z + s.nz * 0.88, s.len - 2, 0.95, 0.08, shade(b.color, 0.75), { rot: s.rot });
          // washing draped over the railing
          if (r.chance(0.45)) {
            const tx = Math.cos(s.rot), tz = -Math.sin(s.rot);
            for (let q = 0, n = 1 + Math.floor(r.range(0, 3)); q < n; q++) {
              const o = r.range(-(s.len - 3) / 2, (s.len - 3) / 2);
              P.box(s.x + s.nx * 0.95 + tx * o, y + 0.45, s.z + s.nz * 0.95 + tz * o, r.range(0.5, 1.1), r.range(0.6, 1.0), 0.05, r.pick(['#e74c3c', '#f1c40f', '#3498db', '#ecf0f1', '#9b59b6', '#e67e22', '#d81b60', '#2ecc71']), { rot: s.rot });
            }
          }
        }
      }
      for (let i = 0; i < (b.tanks || 1); i++) waterTank(P, b.x - b.w / 3 + i * 2.6, b.top, b.z + b.d / 4, 1, r.chance(0.6) ? '#2b2b2b' : '#2e6fb0');
      P.box(b.x + b.w / 4, b.top, b.z - b.d / 4, 3, 2.6, 3.4, shade(b.color, 0.95));
      if (b.tarp) P.box(b.x - b.w / 5, b.top + 0.2, b.z - b.d / 5, 4, 0.12, 3, '#2d7dd2');
      if (r.chance(0.4)) P.box(b.x, b.top + 2.6, b.z - b.d / 4, 0.08, 2.5, 0.08, '#666'); // antenna
      break;
    }
    case 'glass':
    case 'tower': {
      const which = b.style === 'glass' ? 'glass' : 'facade';
      let y = b.base;
      if (b.podium) {
        // the podium fills the building's footprint and the tower rises from
        // its middle, so what you see matches what you bump into
        facadeBox(B, 'facade', b, b.x, y, b.z, b.w, b.ground - y + b.podium, b.d, '#d6d0c4');
        P.box(b.x, b.ground + b.podium - 0.02, b.z, b.w, 0.1, b.d, '#9a958a');
        y = b.ground + b.podium;
        b = { ...b, w: Math.max(6, b.w - 6), d: Math.max(6, b.d - 6) };
      }
      const H1 = b.top - y;
      if (b.crown === 1 && H1 > 40) {
        // setback tower
        const h1 = H1 * 0.65;
        facadeBox(B, which, b, b.x, y, b.z, b.w, h1, b.d, b.color);
        P.box(b.x, y + h1 - 0.02, b.z, b.w, 0.1, b.d, roofGrey);
        facadeBox(B, which, b, b.x, y + h1, b.z, b.w * 0.7, H1 - h1, b.d * 0.7, b.color, 1);
        P.box(b.x, b.top - 0.02, b.z, b.w * 0.7, 0.1, b.d * 0.7, roofGrey);
      } else {
        facadeBox(B, which, b, b.x, y, b.z, b.w, H1, b.d, b.color);
        P.box(b.x, b.top - 0.02, b.z, b.w, 0.1, b.d, roofGrey);
      }
      parapet(P, b.x, b.top, b.z, b.crown === 1 && H1 > 40 ? b.w * 0.7 : b.w, b.crown === 1 && H1 > 40 ? b.d * 0.7 : b.d, '#5f6770', 1.2, 0.4);
      if (b.crown === 2) {
        P.box(b.x, b.top, b.z, 0.6, 14, 0.6, '#c0c4c8');
        B.glow.box(b.x, b.top + 14, b.z, 0.8, 0.8, 0.8, '#ff3b30');
      }
      if (b.helipad) {
        P.cyl(b.x, b.top + 0.1, b.z, Math.min(b.w, b.d) * 0.35, 0.1, '#3d4248', 12);
        P.box(b.x - 1.4, b.top + 0.22, b.z, 0.5, 0.02, 3.2, '#f2f2f2');
        P.box(b.x + 1.4, b.top + 0.22, b.z, 0.5, 0.02, 3.2, '#f2f2f2');
        P.box(b.x, b.top + 0.22, b.z, 2.4, 0.02, 0.5, '#f2f2f2');
      } else {
        for (let i = 0; i < 3; i++) P.box(b.x + r.range(-b.w / 4, b.w / 4), b.top, b.z + r.range(-b.d / 4, b.d / 4), 3, 1.6, 2, '#a9adb1');
      }
      B.glow.box(b.x + b.w / 2 - 1, b.top + 1.2, b.z + b.d / 2 - 1, 0.5, 0.5, 0.5, '#ff3b30');
      break;
    }
    case 'shop': {
      facadeBox(B, 'facade', b, b.x, b.base, b.z, b.w, H, b.d, b.color);
      P.box(b.x, b.top - 0.02, b.z, b.w, 0.05, b.d, '#9d978c');
      parapet(P, b.x, b.top, b.z, b.w, b.d, shade(b.color, 0.85), 0.7, 0.3);
      const side = frontSide(b);
      const s = sidePoint(b, side, 0);
      // open shop front with goods, an awning and a sign
      // lit shop interior with shelves, a wooden counter and a rolled-up shutter
      const fw = s.len - 1.2;
      const along = (k) => [s.x + s.nx * k, s.z + s.nz * k];
      let q = along(0.04);
      P.box(q[0], b.ground, q[1], fw, 2.6, 0.1, '#e2b877', { rot: s.rot });
      for (let k = 1; k <= 2; k++) {
        q = along(0.1);
        P.box(q[0], b.ground + 0.95 + k * 0.55, q[1], fw - 0.3, 0.07, 0.14, '#8a5a34', { rot: s.rot });
      }
      q = along(0.35);
      P.box(q[0], b.ground, q[1], fw, 0.95, 0.6, '#7a4b2a', { rot: s.rot });
      q = along(0.1);
      P.box(q[0], b.ground + 2.6, q[1], fw + 0.2, 0.4, 0.3, '#a4abb1', { rot: s.rot });
      for (let i = 0; i < 4; i++) {
        P.box(s.x + s.nx * 0.5 + (-s.nz) * (i - 1.5) * (s.len / 5), b.ground, s.z + s.nz * 0.5 + s.nx * (i - 1.5) * (s.len / 5), 1.0, 0.8, 0.8, r.pick(['#c0392b', '#e67e22', '#f1c40f', '#27ae60', '#8e5a2b']), { rot: s.rot });
      }
      const a0 = [s.x, b.ground + 3.2, s.z];
      const a1 = [s.x + s.nx * 2.2, b.ground + 2.5, s.z + s.nz * 2.2];
      P.plank(a0, a1, s.len - 0.4, b.awning || '#e85d3f');
      if (b.shop >= 0) signQuad(B, b, side, b.shop, b.ground + 3.35, 4.6, 1.15, 0.12);
      if (b.tanks) waterTank(P, b.x, b.top, b.z, 0.7);
      break;
    }
    case 'warehouse': {
      P.box(b.x, b.base, b.z, b.w, H, b.d, b.color);
      P.gable(b.x, b.top, b.z, b.w + 0.8, b.d + 0.8, 3.5, '#7a8790', 0, b.color);
      P.box(b.x, b.ground, b.z + b.d / 2 + 0.05, 8, 6, 0.1, '#5a5f63');
      P.box(b.x - b.w / 3, b.ground, b.z + b.d / 2 + 0.05, 6, 5, 0.1, '#5a5f63');
      break;
    }
    case 'container': {
      for (let i = 0; i < (b.stack || 1); i++) {
        const c = i === 0 ? b.color : rng(b.seed + i).pick(['#c0392b', '#2471a3', '#d4ac0d', '#1e8449', '#a04000', '#5d6d7e']);
        P.box(b.x, b.ground + i * 2.6, b.z, b.w, 2.58, b.d, c, { topColor: shade(c, 0.85) });
      }
      break;
    }
    case 'factory': {
      P.box(b.x, b.base, b.z, b.w, H, b.d, b.color);
      const n = Math.max(2, Math.floor(b.w / 10));
      for (let i = 0; i < n; i++) {
        const x = b.x - b.w / 2 + (i + 0.5) * (b.w / n);
        P.gable(x, b.top, b.z, b.w / n, b.d, 2.5, '#8e9aa3', Math.PI / 2, b.color);
      }
      if (b.chimney) {
        P.cyl(b.x + b.w / 2 - 4, b.ground, b.z - b.d / 2 + 4, 1.6, H + 18, '#a5553a', 10, 1.2);
        P.cyl(b.x + b.w / 2 - 4, b.ground + H + 15, b.z - b.d / 2 + 4, 1.35, 1.2, '#e8e8e8', 10, 1.3);
      }
      break;
    }
    case 'hut': {
      P.box(b.x, b.base, b.z, b.w, H, b.d, b.color);
      P.gable(b.x, b.top, b.z, b.w + 0.8, b.d + 0.8, 1.6, b.roofColor || '#8a8f94', b.w > b.d ? 0 : Math.PI / 2, shade(b.color, 0.9));
      const s = sidePoint(b, frontSide(b), 0.05);
      P.box(s.x, b.ground, s.z, 1.2, 2.1, 0.1, '#5b3a29', { rot: s.rot });
      break;
    }
    case 'bungalow': {
      facadeBox(B, 'facade', b, b.x, b.base, b.z, b.w, H, b.d, b.color);
      P.pyramid(b.x, b.top, b.z, b.w + 1.4, b.d + 1.4, 3, '#a8472b', 0, Math.abs(b.w - b.d) / 2);
      P.box(b.x, b.ground, b.z + b.d / 2 + 2, b.w * 0.6, 0.3, 3, '#c7bba5');
      break;
    }
    case 'clocktower': {
      P.box(b.x, b.base, b.z, b.w + 4, b.ground - b.base + 2, b.d + 4, '#bfa77d');
      P.box(b.x, b.ground + 2, b.z, b.w, b.h - 8, b.d, b.color);
      P.box(b.x, b.ground + b.h - 6, b.z, b.w + 1, 1, b.d + 1, '#a88f63');
      P.box(b.x, b.ground + b.h - 5, b.z, b.w - 1, 3, b.d - 1, b.color);
      P.pyramid(b.x, b.ground + b.h - 2, b.z, b.w + 1.5, b.d + 1.5, 7, '#6d8a5a');
      for (let side = 0; side < 4; side++) {
        const s = sidePoint(b, side, 0.06);
        const y = b.ground + b.h - 12;
        B.glow.box(s.x, y, s.z, side % 2 ? 0.1 : 4.2, 4.2, side % 2 ? 4.2 : 0.1, '#fff3c9');
        P.box(s.x + s.nx * 0.1, y + 2.0, s.z + s.nz * 0.1, side % 2 ? 0.08 : 0.25, 1.8, side % 2 ? 0.25 : 0.08, '#222');
      }
      break;
    }
    case 'lighthouse': {
      for (let i = 0; i < 6; i++) {
        const y0 = b.ground + i * 5;
        const r0 = 3.4 - i * 0.28;
        P.cyl(b.x, y0, b.z, r0, 5, i % 2 ? '#c0392b' : '#f4f1ea', 12, r0 - 0.28, false);
      }
      P.cyl(b.x, b.ground + 30, b.z, 2.6, 0.4, '#333', 12);
      B.glow.cyl(b.x, b.ground + 30.4, b.z, 1.4, 2.4, '#fff6c4', 10);
      P.cyl(b.x, b.ground + 32.8, b.z, 1.9, 1.6, '#333', 10, 0.2);
      break;
    }
    default:
      P.box(b.x, b.base, b.z, b.w, H, b.d, b.color);
  }
}

function ladder(P, b, side) {
  const s = sidePoint(b, side, 0.25);
  const ux = -s.nz, uz = s.nx;
  const off = (b.seed % 3 - 1) * Math.min(2, s.len / 4);
  const x = s.x + ux * off, z = s.z + uz * off;
  const H = b.top - b.ground + 1;
  P.box(x - ux * 0.35, b.ground, z - uz * 0.35, 0.08, H, 0.08, '#c9a227');
  P.box(x + ux * 0.35, b.ground, z + uz * 0.35, 0.08, H, 0.08, '#c9a227');
  for (let y = 0.4; y < H; y += 0.45) P.box(x, b.ground + y, z, 0.7, 0.05, 0.06, '#c9a227', { rot: s.rot });
}

// ---------------------------------------------------------------- trees

function treeModel(P, t) {
  const s = t.s;
  const seed = Math.floor(t.x * 7 + t.z * 13);
  if (t.type === 'palm') {
    let x = t.x, z = t.z, y = t.y;
    const lean = ((seed % 7) - 3) * 0.06;
    for (let i = 0; i < 5; i++) {
      P.cyl(x, y, z, 0.28 * s, 1.9 * s, '#8b6b45', 6, 0.24 * s, false);
      y += 1.9 * s;
      x += lean * s;
    }
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + seed;
      const tip = [x + Math.cos(a) * 4.2 * s, y - 1.6 * s, z + Math.sin(a) * 4.2 * s];
      P.plank([x, y + 0.2, z], tip, 1.1 * s, i % 2 ? '#3f8f3a' : '#4fa244', [0, 1, 0]);
    }
    P.blob(x, y, z, 0.7 * s, 0.5 * s, 0.7 * s, '#6f5a2f', seed);
    return;
  }
  if (t.type === 'banyan') {
    P.cyl(t.x, t.y, t.z, 0.9 * s, 4 * s, '#6b5a48', 7, 0.7 * s);
    // a wide, lumpy crown of many clumps, lighter where the sky reaches
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + seed;
      const rr = (i % 2 ? 4.2 : 2.6) * s;
      P.blob(t.x + Math.cos(a) * rr, t.y + (5.2 + (i % 3) * 0.5) * s, t.z + Math.sin(a) * rr, 2.8 * s, 1.9 * s, 2.8 * s, i % 3 ? '#3f6e2f' : '#4a7a35', seed + i);
      if (i < 5) P.box(t.x + Math.cos(a) * 4 * s, t.y, t.z + Math.sin(a) * 4 * s, 0.12, 5 * s, 0.12, '#7a6650');
    }
    P.blob(t.x, t.y + 7 * s, t.z, 3.2 * s, 1.6 * s, 3.2 * s, '#5b8a3f', seed + 9);
    return;
  }
  P.cyl(t.x, t.y, t.z, 0.3 * s, 2.8 * s, '#6e5641', 6, 0.22 * s);
  // a crown of overlapping clumps reads as a tree; one big ball reads as a sweet
  const gul = t.type === 'gulmohar';
  const dark = gul ? '#4f8a37' : seed % 2 ? '#4b8236' : '#55893c';
  const lit = gul ? (seed % 3 ? '#d9542c' : '#e8743a') : seed % 2 ? '#629a45' : '#6aa04a';
  const a0 = (seed % 10) * 0.6;
  P.blob(t.x, t.y + 3.7 * s, t.z, 2.3 * s, 1.7 * s, 2.3 * s, dark, seed);
  for (let i = 0; i < 3; i++) {
    const a = a0 + i * 2.1;
    P.blob(t.x + Math.cos(a) * 1.4 * s, t.y + (3.6 + i * 0.25) * s, t.z + Math.sin(a) * 1.4 * s, 1.6 * s, 1.3 * s, 1.6 * s, i === 1 ? lit : dark, seed + i + 1);
  }
  P.blob(t.x + 0.3 * s, t.y + 4.8 * s, t.z - 0.2 * s, 1.6 * s, 1.1 * s, 1.6 * s, lit, seed + 7);
}

// ---------------------------------------------------------------- props

// A stunt ramp: a striped wedge rising along its direction
function rampModel(P, st) {
  const fx = Math.sin(st.rot), fz = Math.cos(st.rot);
  const sx = fz, sz = -fx; // sideways
  const y0 = terrainHeight(st.x, st.z) - 0.3;
  const L = RAMP.len / 2, W = RAMP.w / 2, H = RAMP.h + 0.3;
  const pt = (a, s2, h) => [st.x + fx * a + sx * s2, y0 + h, st.z + fz * a + sz * s2];
  const c = [st.x, y0 + H / 3, st.z];
  const face = (q, color) => {
    const [a, b, , d] = q;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const m = q.reduce((acc, p) => [acc[0] + p[0] / q.length, acc[1] + p[1] / q.length, acc[2] + p[2] / q.length], [0, 0, 0]);
    const out = nx * (m[0] - c[0]) + ny * (m[1] - c[1]) + nz * (m[2] - c[2]) >= 0;
    if (q.length === 4) out ? P.quad(q[0], q[1], q[2], q[3], color) : P.quad(q[0], q[3], q[2], q[1], color);
    else out ? P.tri(q[0], q[1], q[2], color) : P.tri(q[0], q[2], q[1], color);
  };
  // the running surface in yellow and black bands
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a0 = -L + (i / n) * 2 * L, a1 = -L + ((i + 1) / n) * 2 * L;
    const h0 = 0.3 + (i / n) * (H - 0.3), h1 = 0.3 + ((i + 1) / n) * (H - 0.3);
    face([pt(a0, -W, h0), pt(a0, W, h0), pt(a1, W, h1), pt(a1, -W, h1)], i % 2 ? '#1b1b1b' : '#ffc928');
  }
  face([pt(L, -W, 0), pt(L, W, 0), pt(L, W, H), pt(L, -W, H)], '#6b6f75'); // back
  face([pt(-L, -W, 0), pt(L, -W, 0), pt(L, -W, H), pt(-L, -W, 0.3)], '#8a8f96');
  face([pt(-L, W, 0), pt(L, W, 0), pt(L, W, H), pt(-L, W, 0.3)], '#8a8f96');
  face([pt(-L, -W, 0), pt(-L, W, 0), pt(-L, W, 0.3), pt(-L, -W, 0.3)], '#ffc928');
}

function propModel(B, p) {
  const P = B.plain;
  const y = terrainHeight(p.x, p.z);
  switch (p.t) {
    case 'lamp': {
      const cs = Math.cos(p.rot), sn = Math.sin(p.rot);
      P.box(p.x, y, p.z, 0.16, 7.2, 0.16, '#3d4a52');
      // arm towards the road
      const ax = p.x - cs * 1.2, az = p.z + sn * 1.2;
      P.box((p.x + ax) / 2, y + 7.1, (p.z + az) / 2, Math.abs(cs) * 1.4 + 0.1, 0.12, Math.abs(sn) * 1.4 + 0.1, '#3d4a52');
      B.glow.box(ax, y + 6.8, az, 0.5, 0.25, 0.5, '#ffe6a8');
      P.box(ax, y + 7.05, az, 0.6, 0.12, 0.6, '#2c3338');
      break;
    }
    case 'stall': {
      const rot = p.rot;
      P.box(p.x, y, p.z, 3, 0.9, 1.6, '#8a5a34', { rot });
      // what's on sale: fruit, flowers, cloth, pots or vegetables
      const GOODS = [
        ['#e74c3c', '#f39c12', '#f1c40f'],
        ['#ff8c1a', '#ffffff', '#e84393'],
        ['#8e44ad', '#16a085', '#d35400'],
        ['#a0522d', '#c1693c', '#8b4513'],
        ['#27ae60', '#6ab04c', '#c0392b'],
      ];
      const gc = GOODS[(p.goods || 0) % GOODS.length];
      for (let i = 0; i < 3; i++) P.box(p.x + (i - 1) * 0.9 * Math.cos(rot), y + 0.9, p.z - (i - 1) * 0.9 * Math.sin(rot), 0.8, (p.goods || 0) === 2 ? 0.5 : 0.3, 1.2, gc[i], { rot });
      for (const [dx, dz] of [[-1.4, -0.7], [1.4, -0.7], [-1.4, 0.7], [1.4, 0.7]]) {
        const cs = Math.cos(rot), sn = Math.sin(rot);
        P.box(p.x + dx * cs + dz * sn, y, p.z - dx * sn + dz * cs, 0.08, 2.4, 0.08, '#555');
      }
      P.box(p.x, y + 2.4, p.z, 3.4, 0.12, 2.2, p.c, { rot });
      break;
    }
    case 'atm': {
      P.box(p.x, y, p.z, 1.4, 2.5, 1.2, '#e8e2d4', { rot: p.rot });
      P.box(p.x, y + 2.5, p.z, 1.6, 0.35, 1.4, '#1e6fb8', { rot: p.rot });
      const fx = Math.sin(p.rot), fz = Math.cos(p.rot);
      P.box(p.x + fx * 0.61, y + 1.1, p.z + fz * 0.61, 0.8, 0.6, 0.05, '#2b3a4a', { rot: p.rot });
      B.glow.box(p.x + fx * 0.62, y + 1.75, p.z + fz * 0.62, 0.7, 0.18, 0.04, '#7fd3ff');
      break;
    }
    case 'shrine': {
      const fx = Math.sin(p.rot), fz = Math.cos(p.rot);
      P.box(p.x, y, p.z, 2.6, 0.45, 2.6, '#d9d2c3', { rot: p.rot });
      P.box(p.x, y + 0.45, p.z, 1.7, 1.5, 1.7, '#f3eee4', { rot: p.rot });
      P.box(p.x + fx * 0.82, y + 0.55, p.z + fz * 0.82, 0.8, 1.05, 0.06, '#3a1f14', { rot: p.rot });
      P.box(p.x + fx * 0.86, y + 0.65, p.z + fz * 0.86, 0.36, 0.55, 0.05, '#e8742a', { rot: p.rot });
      // stepped spire
      P.box(p.x, y + 1.95, p.z, 1.9, 0.2, 1.9, '#e8742a', { rot: p.rot });
      P.box(p.x, y + 2.15, p.z, 1.3, 0.55, 1.3, '#f3eee4', { rot: p.rot });
      P.box(p.x, y + 2.7, p.z, 0.9, 0.5, 0.9, '#e8742a', { rot: p.rot });
      P.box(p.x, y + 3.2, p.z, 0.5, 0.4, 0.5, '#f3eee4', { rot: p.rot });
      P.box(p.x, y + 3.6, p.z, 0.2, 0.25, 0.2, '#d4a017', { rot: p.rot });
      // flag
      P.box(p.x - fx * 0.6, y + 2.15, p.z - fz * 0.6, 0.05, 3.2, 0.05, '#5a4630');
      P.box(p.x - fx * 0.6 + Math.cos(p.rot) * 0.45, y + 4.7, p.z - fz * 0.6 - Math.sin(p.rot) * 0.45, 0.9, 0.55, 0.03, '#f07b1d', { rot: p.rot + Math.PI / 2 });
      // marigolds along the top and the bell at the door
      for (let k = -3; k <= 3; k++) {
        const ox = Math.cos(p.rot) * k * 0.24, oz = -Math.sin(p.rot) * k * 0.24;
        P.box(p.x + fx * 0.9 + ox, y + 1.75 - Math.abs(k) * 0.03, p.z + fz * 0.9 + oz, 0.14, 0.14, 0.14, k % 2 ? '#f5b301' : '#f07b1d');
      }
      P.box(p.x + fx * 1.15, y + 1.95, p.z + fz * 1.15, 0.03, 0.35, 0.03, '#444');
      P.box(p.x + fx * 1.15, y + 1.55, p.z + fz * 1.15, 0.22, 0.28, 0.22, '#c9a227');
      // oil lamps lit after dark
      for (const k of [-1, 1]) B.glow.box(p.x + fx * 1.05 + Math.cos(p.rot) * k * 0.7, y + 0.46, p.z + fz * 1.05 - Math.sin(p.rot) * k * 0.7, 0.12, 0.1, 0.12, '#ffb347');
      break;
    }
    case 'busstop': {
      P.box(p.x, y, p.z, 5, 0.12, 2, '#9b9b9b');
      P.box(p.x, y + 2.6, p.z, 5.4, 0.15, 2.2, '#c0392b');
      P.box(p.x - 2.4, y, p.z, 0.1, 2.6, 0.1, '#555');
      P.box(p.x + 2.4, y, p.z, 0.1, 2.6, 0.1, '#555');
      P.box(p.x, y + 0.5, p.z - 0.5, 4, 0.12, 0.5, '#7f8c8d');
      break;
    }
    case 'crane': {
      const c = '#e3b505';
      for (const dx of [-5, 5]) for (const dz of [-6, 6]) P.box(p.x + dx, y, p.z + dz, 0.8, 26, 0.8, c);
      P.box(p.x, y + 26, p.z - 6, 11, 1.2, 1, c);
      P.box(p.x, y + 26, p.z + 6, 11, 1.2, 1, c);
      P.box(p.x - 20, y + 27, p.z, 50, 1.4, 2, c);
      P.box(p.x + 2, y + 28.4, p.z, 6, 3, 4, '#d35400');
      break;
    }
    case 'tank':
      P.cyl(p.x, y, p.z, 7, 10, '#cfd2d4', 14);
      P.cyl(p.x, y + 10, p.z, 7, 1.5, '#b9bcbe', 14, 4);
      break;
    case 'bandstand':
      P.cyl(p.x, y, p.z, 6, 0.9, '#d8cdb5', 8);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        P.box(p.x + Math.cos(a) * 5.4, y + 0.9, p.z + Math.sin(a) * 5.4, 0.3, 3.4, 0.3, '#f2f2f2');
      }
      P.cyl(p.x, y + 4.3, p.z, 6.6, 2.6, '#2e7d6b', 8, 0.4);
      break;
    case 'goal': {
      const dir = p.rot === 0 ? -1 : 1; // net goes outward
      const W = FIELD.goalW, Hh = FIELD.goalH;
      for (const sz of [-W / 2, W / 2]) {
        P.box(p.x, y, p.z + sz, 0.2, Hh, 0.2, '#f5f5f5');
        P.box(p.x + dir * 2.2, y, p.z + sz, 0.12, Hh * 0.6, 0.12, '#dddddd');
        P.plank([p.x, y + Hh, p.z + sz], [p.x + dir * 2.2, y + Hh * 0.6, p.z + sz], 0.08, '#dddddd', [0, 0, 1]);
      }
      P.box(p.x, y + Hh - 0.1, p.z, 0.2, 0.2, W + 0.2, '#f5f5f5');
      // net: thin translucent-looking panels
      P.quad([p.x + dir * 2.2, y, p.z - W / 2], [p.x + dir * 2.2, y, p.z + W / 2], [p.x + dir * 2.2, y + Hh * 0.6, p.z + W / 2], [p.x + dir * 2.2, y + Hh * 0.6, p.z - W / 2], '#e8e8e8');
      P.quad([p.x + dir * 2.2, y, p.z + W / 2], [p.x + dir * 2.2, y, p.z - W / 2], [p.x + dir * 2.2, y + Hh * 0.6, p.z - W / 2], [p.x + dir * 2.2, y + Hh * 0.6, p.z + W / 2], '#e8e8e8');
      break;
    }
    case 'radio': {
      const H = 80;
      for (let i = 0; i < 8; i++) {
        const y0 = y + i * (H / 8);
        const w0 = 6 - i * 0.65;
        for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P.box(p.x + (dx * w0) / 2, y0, p.z + (dz * w0) / 2, 0.35, H / 8, 0.35, i % 2 ? '#e8e8e8' : '#d0392b');
        P.box(p.x, y0 + H / 8 - 0.2, p.z, w0, 0.25, w0, '#c8c8c8');
      }
      break;
    }
    default:
  }
}

// ---------------------------------------------------------------- rails, bridges, platforms

function infrastructure(B, cx, cz) {
  const P = B.plain;
  const x0 = chunkMin(cx), z0 = chunkMin(cz);
  // lines owned by this chunk: its west (v, k=cx) and north (h, k=cz) edges
  for (const [axis, k, c] of [['v', cx, cz], ['h', cz, cx]]) {
    if (!lineHasRoad(axis, k, c)) continue;
    const w = lineWidth(axis, k, c);
    const rail = isRailLine(axis, k) && w === 28;
    const pt = (s, off) => (axis === 'v' ? [roadPos(axis, k, z0 + s) + off, z0 + s] : [x0 + s, roadPos(axis, k, x0 + s) + off]);
    // bridge decks over the creek
    let prev = null;
    for (let s = 0; s <= CHUNK; s += 4) {
      const [x, z] = pt(s, 0);
      const deck = deckHeight(x, z);
      const t = terrainHeight(x, z);
      const on = deck > t + 0.05;
      if (on && prev) {
        const [ax, az] = pt(s - 4, 0);
        const y0 = prev.deck, y1 = deck;
        const hw = w / 2 + 2.5;
        const A = axis === 'v' ? [[ax - hw, y0, az], [ax + hw, y0, az], [x + hw, y1, z], [x - hw, y1, z]] : [[ax, y0, az + hw], [ax, y0, az - hw], [x, y1, z - hw], [x, y1, z + hw]];
        // top (asphalt), underside, and railings
        P.quad(A[0], A[1], A[2], A[3], '#46484d');
        P.quad(A[3].map((v, i) => (i === 1 ? v - 0.8 : v)), A[2].map((v, i) => (i === 1 ? v - 0.8 : v)), A[1].map((v, i) => (i === 1 ? v - 0.8 : v)), A[0].map((v, i) => (i === 1 ? v - 0.8 : v)), '#8b8780');
        for (const sgn of [-1, 1]) {
          const ox = axis === 'v' ? sgn * hw : 0, oz = axis === 'v' ? 0 : sgn * hw;
          P.box((ax + x) / 2 + ox, (y0 + y1) / 2 - 0.8, (az + z) / 2 + oz, axis === 'v' ? 0.4 : 4.1, 1.9, axis === 'v' ? 4.1 : 0.4, '#bdb6a8');
        }
        if (s % 16 === 0 && deck - t > 1.5) {
          P.box(x, t - 1, z, axis === 'v' ? w * 0.6 : 1.6, deck - t + 0.2, axis === 'v' ? 1.6 : w * 0.6, '#9c968c');
        }
        if (rail) {
          for (const g of [-0.75, 0.75]) {
            const ox = axis === 'v' ? g : 0, oz = axis === 'v' ? 0 : g;
            P.box((ax + x) / 2 + ox, (y0 + y1) / 2 + 0.02, (az + z) / 2 + oz, axis === 'v' ? 0.12 : 4.05, 0.16, axis === 'v' ? 4.05 : 0.12, '#9aa0a6');
          }
        }
      }
      prev = on ? { deck } : null;
    }
    if (!rail) continue;
    // overhead line masts along the railway
    for (let s = 20; s < CHUNK; s += 42) {
      const [x, z] = pt(s, 4.2);
      const y = Math.max(terrainHeight(x, z), deckHeight(x, z));
      P.box(x, y, z, 0.25, 7, 0.25, '#7f8c8d');
      const [x2, z2] = pt(s, 0);
      P.box((x + x2) / 2, y + 6.6, (z + z2) / 2, axis === 'v' ? 4.4 : 0.15, 0.15, axis === 'v' ? 0.15 : 4.4, '#7f8c8d');
    }
    // rails as 3D bars (ground texture already shows the sleepers)
    for (let s = 0; s < CHUNK; s += 8) {
      const [x, z] = pt(s + 4, 0);
      if (deckHeight(x, z) > terrainHeight(x, z) + 0.05) continue;
      const y = terrainHeight(x, z);
      for (const g of [-0.75, 0.75]) {
        const [rx, rz] = pt(s + 4, g);
        P.box(rx, y + 0.02, rz, axis === 'v' ? 0.12 : 8.05, 0.16, axis === 'v' ? 8.05 : 0.12, '#9aa0a6');
      }
    }
  }
  // station platforms in this chunk
  for (let i = 0; i < STATIONS.length; i++) {
    const st = STATIONS[i];
    if (chunkOf(st.x) !== cx || chunkOf(st.z) !== cz) continue;
    const alongZ = Math.abs(Math.cos(st.yaw)) > 0.5;
    const y = terrainHeight(st.x, st.z);
    for (const sgn of [-1, 1]) {
      const ox = alongZ ? sgn * 3.2 : 0, oz = alongZ ? 0 : sgn * 3.2;
      P.box(st.x + ox, y, st.z + oz, alongZ ? 2.6 : 84, 0.95, alongZ ? 84 : 2.6, '#c9c2b4', { topColor: '#d8d1c2' });
      P.box(st.x + ox * 1.18, y + 0.95, st.z + oz * 1.18, alongZ ? 0.3 : 84, 0.02, alongZ ? 84 : 0.3, '#f1c40f');
      // shelters
      for (let q = -30; q <= 30; q += 15) {
        const px = st.x + ox + (alongZ ? 0 : q), pz = st.z + oz + (alongZ ? q : 0);
        P.box(px, y + 0.95, pz, 0.2, 3, 0.2, '#566573');
      }
      P.box(st.x + ox, y + 3.95, st.z + oz, alongZ ? 3.2 : 66, 0.2, alongZ ? 66 : 3.2, '#2e86c1');
      // name boards
      const sx = st.x + ox * 1.1, sz = st.z + oz * 1.1;
      const fake = { x: sx, z: sz, w: alongZ ? 0.01 : 5, d: alongZ ? 5 : 0.01 };
      const side = alongZ ? (sgn > 0 ? 3 : 1) : sgn > 0 ? 2 : 0;
      signQuad(B, fake, side, stationSignIndex(i), y + 2.4, 5, 1.2, 0.02);
      signQuad(B, fake, (side + 2) % 4, stationSignIndex(i), y + 2.4, 5, 1.2, 0.02);
    }
  }
  // sea wall along the coastal promenade
  for (let s = 0; s < CHUNK; s += 6) {
    const z = z0 + s + 3;
    const x = coastX(z) + COAST_ROAD_OFFSET - COAST_ROAD_W / 2 - 8.5;
    if (x < x0 || x >= x0 + CHUNK || Math.abs(z) > HALF - 260) continue;
    const y = terrainHeight(x, z);
    if (y < 0.3) continue;
    P.box(x, y - 0.5, z, 0.6, 1.4, 6.05, '#cfc6b3');
  }
  void RAIL;
}

// ---------------------------------------------------------------- animated landmarks

function makeWheel(L) {
  const g = new THREE.Group();
  const y = terrainHeight(L.x, L.z);
  const P = new Builder(false);
  P.box(0, 0, -2.2, 1, 22, 1, '#e8e8e8', { rot: 0 });
  P.box(0, 0, 2.2, 1, 22, 1, '#e8e8e8');
  const base = new THREE.Mesh(P.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
  base.userData.own = true;
  g.add(base);
  const wheel = new THREE.Group();
  const R = new Builder(false);
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const a2 = ((i + 1) / n) * Math.PI * 2;
    const p = [0, Math.sin(a) * 18, Math.cos(a) * 18];
    const q = [0, Math.sin(a2) * 18, Math.cos(a2) * 18];
    R.plank([-0.2, p[1], p[2]], [-0.2, q[1], q[2]], 0.6, '#e74c3c', [1, 0, 0]);
    R.plank([0, 0, 0], [0, p[1], p[2]], 0.25, '#f5f5f5', [1, 0, 0]);
  }
  const rim = new THREE.Mesh(R.build(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  wheel.add(rim);
  const cabins = [];
  const colors = ['#f1c40f', '#2ecc71', '#3498db', '#e67e22', '#9b59b6', '#1abc9c', '#e84393', '#fd7e14'];
  for (let i = 0; i < 8; i++) {
    const cb = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2, 2), new THREE.MeshLambertMaterial({ color: colors[i] }));
    wheel.add(cb);
    cabins.push(cb);
  }
  wheel.position.y = 22;
  g.add(wheel);
  g.position.set(L.x, y, L.z);
  return {
    obj: g,
    update(t) {
      const a = t * 0.00012;
      wheel.rotation.x = a;
      cabins.forEach((c, i) => {
        const b = a + (i / 8) * Math.PI * 2;
        c.position.set(0, Math.sin(b) * 18 - 1.5, Math.cos(b) * 18);
        c.rotation.x = -a;
      });
    },
  };
}

function makeBeam(L) {
  const y = terrainHeight(L.x, L.z);
  const geo = new THREE.ConeGeometry(9, 140, 16, 1, true);
  geo.translate(0, 70, 0);
  geo.rotateZ(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ color: '#fff3c4', transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(L.x, y + 31.6, L.z);
  return {
    obj: m,
    night: true,
    update(t, night) {
      m.rotation.y = t * 0.0011;
      m.visible = night > 0.3;
    },
  };
}

function makeBlinker(L) {
  const y = terrainHeight(L.x, L.z);
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff2d20' }));
  m.position.set(L.x, y + 81, L.z);
  return {
    obj: m,
    update(t) {
      m.visible = Math.floor(t / 700) % 2 === 0;
    },
  };
}
