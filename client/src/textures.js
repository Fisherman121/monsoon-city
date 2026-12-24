// Procedural textures, drawn once into canvases at start-up.
import * as THREE from 'three';
import { SHOP_NAMES, STATIONS, rng } from '../../shared/world.js';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function tex(c, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// Concrete facade: 4 x 4 window bays per tile (each bay 32 px = 3.2 m).
export function makeFacade() {
  const S = 128;
  const c = canvas(S, S);
  const g = c.getContext('2d');
  const e = canvas(S, S);
  const eg = e.getContext('2d');
  const r = rng(42);
  const wins = [];
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, S, S);
  eg.fillStyle = '#000';
  eg.fillRect(0, 0, S, S);
  // grime streaks
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(90,90,90,${r.range(0.02, 0.06)})`;
    g.fillRect(r.range(0, S), r.range(0, S), r.range(1, 3), r.range(8, 40));
  }
  for (let by = 0; by < 4; by++)
    for (let bx = 0; bx < 4; bx++) {
      const x = bx * 32, y = by * 32;
      // floor line
      g.fillStyle = 'rgba(0,0,0,0.10)';
      g.fillRect(x, y + 30, 32, 2);
      const kind = r();
      const wx = x + 7, wy = y + 7, ww = 18, wh = 16;
      if (kind < 0.1) {
        // blank wall / pipe
        g.fillStyle = 'rgba(0,0,0,0.12)';
        g.fillRect(x + 14, y, 3, 32);
        continue;
      }
      // windows keep their own colour whatever the wall is painted
      g.fillStyle = '#e9e4d8';
      g.fillRect(wx - 1, wy - 1, ww + 2, wh + 2);
      const glassGrad = g.createLinearGradient(0, wy, 0, wy + wh);
      const curtain = r();
      glassGrad.addColorStop(0, '#9fb6c8');
      glassGrad.addColorStop(1, curtain < 0.3 ? '#c9a46b' : curtain < 0.45 ? '#8fb08a' : '#56708a');
      g.fillStyle = glassGrad;
      g.fillRect(wx, wy, ww, wh);
      g.fillStyle = 'rgba(255,255,255,0.28)';
      g.fillRect(wx + 1, wy + 1, ww / 2 - 1, 3);
      g.fillStyle = '#e9e4d8';
      g.fillRect(wx + ww / 2 - 0.5, wy, 1, wh); // mullion
      wins.push([wx - 1, wy - 1, ww + 2, wh + 2]);
      g.fillStyle = 'rgba(0,0,0,0.2)';
      g.fillRect(wx - 2, wy + wh + 1, ww + 4, 2); // sill shadow
      if (kind > 0.82) {
        // AC unit
        g.fillStyle = '#e6e6e6';
        g.fillRect(wx + ww - 7, wy + wh + 3, 9, 6);
        g.fillStyle = '#9a9a9a';
        g.fillRect(wx + ww - 6, wy + wh + 4, 7, 1);
      }
      if (r() < 0.38) {
        const warm = r() < 0.8;
        eg.fillStyle = warm ? `rgb(255,${190 + r.int(0, 40)},${110 + r.int(0, 50)})` : 'rgb(170,220,255)';
        eg.fillRect(wx, wy, ww, wh);
      }
    }
  // alpha marks what is wall (tinted by the building's paint) and what is
  // window (left as drawn); see facadeMaterial in chunks.js
  const img = g.getImageData(0, 0, S, S);
  for (const [x0, y0, w0, h0] of wins)
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(S, Math.ceil(y0 + h0)); y++)
      for (let x = Math.max(0, Math.floor(x0)); x < Math.min(S, Math.ceil(x0 + w0)); x++) img.data[(y * S + x) * 4 + 3] = 128;
  g.putImageData(img, 0, 0);
  return { map: tex(c), emissive: tex(e) };
}

// Glass curtain wall for towers.
export function makeGlass() {
  const S = 128;
  const c = canvas(S, S);
  const g = c.getContext('2d');
  const e = canvas(S, S);
  const eg = e.getContext('2d');
  const r = rng(7);
  const grad = g.createLinearGradient(0, 0, S, S);
  grad.addColorStop(0, '#d9e6f0');
  grad.addColorStop(0.5, '#9fb7c9');
  grad.addColorStop(1, '#c8d8e4');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  eg.fillStyle = '#000';
  eg.fillRect(0, 0, S, S);
  for (let by = 0; by < 4; by++) {
    g.fillStyle = 'rgba(40,55,70,0.55)';
    g.fillRect(0, by * 32 + 26, S, 6); // spandrel
    for (let bx = 0; bx < 8; bx++) {
      g.fillStyle = 'rgba(255,255,255,0.5)';
      g.fillRect(bx * 16, by * 32, 1, 26);
      if (r() < 0.45) {
        eg.fillStyle = r() < 0.7 ? 'rgb(255,236,190)' : 'rgb(200,230,255)';
        eg.fillRect(bx * 16 + 1, by * 32 + 2, 15, 22);
      }
    }
  }
  return { map: tex(c), emissive: tex(e) };
}

// Shop signs and station boards in one atlas: 4 columns x 16 rows, 256x64 each.
export const SIGN_COLS = 4;
export const SIGN_ROWS = 16;
export function makeSigns() {
  const W = 1024, H = 1024;
  const c = canvas(W, H);
  const g = c.getContext('2d');
  const e = canvas(W, H);
  const eg = e.getContext('2d');
  const bgs = ['#c0392b', '#1f6f8b', '#f4c430', '#2e8b57', '#6c3483', '#d35400', '#212f3d', '#f5f0e1'];
  const names = [...SHOP_NAMES];
  for (let i = 0; i < SIGN_COLS * SIGN_ROWS; i++) {
    const x = (i % SIGN_COLS) * 256;
    const y = Math.floor(i / SIGN_COLS) * 64;
    let text;
    let bg;
    let fg;
    if (i < names.length) {
      text = names[i];
      bg = bgs[i % bgs.length];
      fg = bg === '#f4c430' || bg === '#f5f0e1' ? '#1b1b1b' : '#fffdf5';
    } else if (i - names.length < STATIONS.length) {
      text = STATIONS[i - names.length].name;
      bg = '#f2c12e';
      fg = '#1a1a1a';
    } else {
      const extra = ['MONSOON CITY', 'KINARA BEACH', 'PURANI BASTI', 'DEEPA POINT', 'LAL MAIDAN', 'BANDAR DOCKS', 'CHAI 10', 'RAINCOATS', 'COCONUT 40', 'EXIT', 'DHUNDH HILLS', 'WELCOME', 'NO HONKING', 'GO SLOW', 'BUS STOP', 'TAXI', 'RELIEF CAMP', 'FERRY', 'TICKETS', 'POLICE'];
      text = extra[(i - names.length - STATIONS.length) % extra.length];
      bg = i % 3 === 0 ? '#1e824c' : i % 3 === 1 ? '#22313f' : '#b03a2e';
      fg = '#ffffff';
    }
    g.fillStyle = bg;
    g.fillRect(x, y, 256, 64);
    g.strokeStyle = 'rgba(0,0,0,0.35)';
    g.lineWidth = 4;
    g.strokeRect(x + 2, y + 2, 252, 60);
    g.fillStyle = fg;
    // painted-board lettering
    g.font = '28px Bungee, Impact, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let size = 28;
    while (g.measureText(text).width > 236 && size > 12) {
      size -= 2;
      g.font = `${size}px Bungee, Impact, sans-serif`;
    }
    g.fillText(text, x + 128, y + 34);
    // lit letters at night
    eg.fillStyle = '#000';
    eg.fillRect(x, y, 256, 64);
    eg.fillStyle = fg === '#1b1b1b' || fg === '#1a1a1a' ? bg : fg;
    eg.font = g.font;
    eg.textAlign = 'center';
    eg.textBaseline = 'middle';
    eg.fillText(text, x + 128, y + 34);
  }
  const t = tex(c, false);
  const te = tex(e, false);
  return { map: t, emissive: te };
}

export function signUV(index) {
  const col = index % SIGN_COLS;
  const row = Math.floor(index / SIGN_COLS);
  const u0 = col / SIGN_COLS, u1 = (col + 1) / SIGN_COLS;
  // canvas y down, uv v up
  const v1 = 1 - row / SIGN_ROWS, v0 = 1 - (row + 1) / SIGN_ROWS;
  return [u0, v0, u1, v0, u1, v1, u0, v1];
}
export const stationSignIndex = (i) => SHOP_NAMES.length + i;
export const extraSignIndex = (name) => {
  const extra = ['MONSOON CITY', 'KINARA BEACH', 'PURANI BASTI', 'DEEPA POINT', 'LAL MAIDAN', 'BANDAR DOCKS', 'CHAI 10', 'RAINCOATS', 'COCONUT 40', 'EXIT', 'DHUNDH HILLS', 'WELCOME', 'NO HONKING', 'GO SLOW', 'BUS STOP', 'TAXI', 'RELIEF CAMP', 'FERRY', 'TICKETS', 'POLICE'];
  return SHOP_NAMES.length + STATIONS.length + Math.max(0, extra.indexOf(name));
};

// Ripply normal map for water.
export function makeWaterNormal() {
  const S = 128;
  const c = canvas(S, S);
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  const h = (x, y) =>
    Math.sin((x / S) * Math.PI * 2 * 3 + Math.sin((y / S) * Math.PI * 2 * 2) * 1.5) * 0.5 +
    Math.sin((y / S) * Math.PI * 2 * 5 + (x / S) * Math.PI * 2) * 0.35 +
    Math.sin(((x + y) / S) * Math.PI * 2 * 7) * 0.15;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const dx = h(x + 1, y) - h(x - 1, y);
      const dy = h(x, y + 1) - h(x, y - 1);
      const i = (y * S + x) * 4;
      img.data[i] = 128 + dx * 60;
      img.data[i + 1] = 128 + dy * 60;
      img.data[i + 2] = 255;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Soft round shadow blob.
export function makeBlob() {
  const c = canvas(64, 64);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// Name tag above other players.
export function makeNameTag(name, color) {
  const c = canvas(256, 64);
  const g = c.getContext('2d');
  g.font = 'bold 30px "Trebuchet MS", Verdana, sans-serif';
  const w = Math.min(250, g.measureText(name).width + 28);
  g.fillStyle = 'rgba(15,20,28,0.72)';
  const x = 128 - w / 2;
  g.beginPath();
  g.roundRect(x, 10, w, 44, 20);
  g.fill();
  g.fillStyle = color;
  g.beginPath();
  g.arc(x + 16, 32, 6, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name, 128 + 7, 33, 210);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
