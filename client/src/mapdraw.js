// Draws the whole island into one canvas, a few chunks per frame, then the
// minimap and the big map just crop and scale from it.
import {
  HALF, CHUNK, NCH, chunkInfo, chunkMin, coastX, creekZ, creekWidth, lineHasRoad, lineWidth, lineCoord, roadPos,
  genChunk, STATIONS, LANDMARKS, COAST_ROAD_OFFSET, terrainHeight, isRailLine,
} from '../../shared/world.js';

const FILL = {
  res: '#d9d2bf', old: '#d8b48a', cbd: '#b8c3cc', market: '#e3a77e', docks: '#a7a9ab', industrial: '#b4a796',
  park: '#9cc77c', hills: '#8fb46d', village: '#dccb93', beachfront: '#c9d39a', sea: '#3c7ea6',
};

export class MapImage {
  constructor(size) {
    this.size = size;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = size;
    this.g = this.canvas.getContext('2d');
    this.k = size / (HALF * 2);
    this.step = 0;
    this.done = false;
    this.g.fillStyle = FILL.sea;
    this.g.fillRect(0, 0, size, size);
  }

  X(x) {
    return (x + HALF) * this.k;
  }
  Z(z) {
    return (z + HALF) * this.k;
  }

  drawRoads() {
    const g = this.g;
    const k = this.k;
    // roads
    for (let kk = 0; kk <= NCH; kk++) {
      for (let c = 0; c < NCH; c++) {
        for (const axis of ['v', 'h']) {
          if (!lineHasRoad(axis, kk, c)) continue;
          const w = lineWidth(axis, kk, c);
          const rail = isRailLine(axis, kk) && w === 28;
          const a = chunkMin(c) - w / 2, len = CHUNK + w;
          // streets wander, so draw each block-long piece as a short polyline
          const path = () => {
            g.beginPath();
            for (let t = a; t <= a + len + 0.01; t += 16) {
              const tt = Math.min(t, a + len);
              const at = roadPos(axis, kk, tt);
              const px = axis === 'v' ? this.X(at) : this.X(tt);
              const pz = axis === 'v' ? this.Z(tt) : this.Z(at);
              if (t === a) g.moveTo(px, pz);
              else g.lineTo(px, pz);
            }
            g.stroke();
          };
          g.lineCap = 'butt';
          g.strokeStyle = w >= 18 ? '#f7f3ea' : '#ffffff';
          g.lineWidth = Math.max(1.5, w * k * 1.4);
          path();
          if (rail) {
            g.strokeStyle = '#8a4b3a';
            g.lineWidth = Math.max(1, 3 * k * 1.4);
            path();
          }
        }
      }
    }
    // coastal road
    g.strokeStyle = '#fff6dc';
    g.lineWidth = Math.max(1.5, 14 * k * 1.4);
    g.beginPath();
    for (let z = -HALF + 260; z <= HALF - 260; z += 12) {
      const x = coastX(z) + COAST_ROAD_OFFSET;
      if (z === -HALF + 260) g.moveTo(this.X(x), this.Z(z));
      else g.lineTo(this.X(x), this.Z(z));
    }
    g.stroke();
  }

  // do a slice of the drawing work; returns true when finished
  pump(budgetMs = 4) {
    if (this.done) return true;
    const t0 = performance.now();
    const g = this.g;
    const k = this.k;
    while (performance.now() - t0 < budgetMs) {
      const s = this.step;
      if (s < NCH) {
        // land, a column of chunks at a time, sampled at 16 m
        const cx = s;
        for (let cz = 0; cz < NCH; cz++) {
          const info = chunkInfo(cx, cz);
          for (let i = 0; i < 8; i++)
            for (let j = 0; j < 8; j++) {
              const x = chunkMin(cx) + i * 16 + 8, z = chunkMin(cz) + j * 16 + 8;
              const h = terrainHeight(x, z);
              let col;
              if (h < 0) col = h < -3 ? '#2f6f99' : '#4a8db3';
              else if (x - coastX(z) < 90 || h < 0.7) col = '#ecdcab';
              else col = FILL[info.type] || '#ccc';
              if (h > 12 && col === FILL.hills) col = h > 45 ? '#6f9653' : '#7fa55f';
              g.fillStyle = col;
              g.fillRect(this.X(x - 8), this.Z(z - 8), 16 * k + 0.6, 16 * k + 0.6);
            }
        }
      } else if (s === NCH) {
        // creek
        g.fillStyle = '#4a8db3';
        for (let x = -HALF; x < HALF; x += 6) {
          const w = creekWidth(x);
          if (w <= 0) continue;
          g.fillRect(this.X(x), this.Z(creekZ(x) - w / 2), 6 * k + 0.5, w * k);
        }
      } else if (s === NCH + 1 || s === NCH * 2 + 2) {
        // roads early so the minimap is useful at once, and again over the buildings
        this.drawRoads();
      } else if (s < NCH * 2 + 2) {
        // buildings for one column of chunks
        const cx = s - NCH - 2;
        for (let cz = 0; cz < NCH; cz++) {
          const c = genChunk(cx, cz);
          for (const b of c.buildings) {
            g.fillStyle = b.style === 'glass' || b.style === 'tower' ? '#8f9eab' : b.style === 'container' ? '#9b7e6a' : '#b8ab98';
            g.fillRect(this.X(b.x - b.w / 2), this.Z(b.z - b.d / 2), Math.max(1, b.w * k), Math.max(1, b.d * k));
          }
        }
      } else {
        // stations and landmarks
        for (const st of STATIONS) {
          g.fillStyle = '#8a4b3a';
          g.beginPath();
          g.arc(this.X(st.x), this.Z(st.z), Math.max(3, 14 * k), 0, Math.PI * 2);
          g.fill();
          g.fillStyle = '#fff';
          g.beginPath();
          g.arc(this.X(st.x), this.Z(st.z), Math.max(1.5, 7 * k), 0, Math.PI * 2);
          g.fill();
        }
        this.done = true;
        return true;
      }
      this.step++;
    }
    return false;
  }
}

export { LANDMARKS };
