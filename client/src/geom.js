// A small geometry builder: pushes boxes, prisms, cylinders and blobs into
// flat arrays, then makes one BufferGeometry. Each chunk of the city is a
// handful of these merged meshes, which keeps draw calls low on phones.

import * as THREE from 'three';

const tmpColor = new THREE.Color();

export class Builder {
  constructor(withUV = false) {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.uv = withUV ? [] : null;
    this.idx = [];
  }

  get count() {
    return this.pos.length / 3;
  }

  setColor(c) {
    if (typeof c === 'string' || typeof c === 'number') tmpColor.set(c);
    else tmpColor.copy(c);
    return tmpColor;
  }

  // a quad from 4 corners (counter-clockwise seen from the front)
  quad(a, b, c, d, color, uvs) {
    const i = this.count;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const col = this.setColor(color);
    for (const p of [a, b, c, d]) {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(nx, ny, nz);
      this.col.push(col.r, col.g, col.b);
    }
    if (this.uv) {
      if (uvs) this.uv.push(...uvs);
      else this.uv.push(0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02);
    }
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  tri(a, b, c, color) {
    const i = this.count;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const col = this.setColor(color);
    for (const p of [a, b, c]) {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(nx, ny, nz);
      this.col.push(col.r, col.g, col.b);
    }
    if (this.uv) this.uv.push(0.02, 0.02, 0.02, 0.02, 0.02, 0.02);
    this.idx.push(i, i + 1, i + 2);
  }

  // Axis-aligned box (optionally rotated about Y around its centre).
  // opts: { rot, top, bottom (false to skip faces), sideColor, topColor, uv: {bay, floor, u0, v0} }
  box(cx, cy, cz, w, h, d, color, opts = {}) {
    const rot = opts.rot || 0;
    const cs = Math.cos(rot), sn = Math.sin(rot);
    const hw = w / 2, hd = d / 2;
    const P = (x, y, z) => [cx + x * cs + z * sn, cy + y, cz - x * sn + z * cs];
    const y0 = 0, y1 = h;
    const c = [P(-hw, y0, -hd), P(hw, y0, -hd), P(hw, y0, hd), P(-hw, y0, hd), P(-hw, y1, -hd), P(hw, y1, -hd), P(hw, y1, hd), P(-hw, y1, hd)];
    const side = opts.sideColor || color;
    const top = opts.topColor || color;
    const u = opts.uv;
    const fuv = (len) => {
      if (!u) return undefined;
      const a = u.u0 || 0, b = (u.u0 || 0) + len / u.bay;
      const v0 = u.v0 || 0, v1 = v0 + h / u.floor;
      return [a, v0, b, v0, b, v1, a, v1];
    };
    // front (+z), right (+x), back (-z), left (-x)
    if (opts.faces !== 'top') {
      this.quad(c[3], c[2], c[6], c[7], side, fuv(w));
      this.quad(c[2], c[1], c[5], c[6], side, fuv(d));
      this.quad(c[1], c[0], c[4], c[5], side, fuv(w));
      this.quad(c[0], c[3], c[7], c[4], side, fuv(d));
    }
    if (opts.top !== false) this.quad(c[7], c[6], c[5], c[4], top);
    if (opts.bottom) this.quad(c[0], c[1], c[2], c[3], side);
  }

  // Gabled roof along x (ridge along x axis), sitting on y.
  gable(cx, y, cz, w, d, rise, color, rot = 0, endColor) {
    const cs = Math.cos(rot), sn = Math.sin(rot);
    const P = (x, yy, z) => [cx + x * cs + z * sn, y + yy, cz - x * sn + z * cs];
    const hw = w / 2, hd = d / 2;
    const a = P(-hw, 0, hd), b = P(hw, 0, hd), r1 = P(hw, rise, 0), r0 = P(-hw, rise, 0);
    const a2 = P(hw, 0, -hd), b2 = P(-hw, 0, -hd);
    this.quad(a, b, r1, r0, color);
    this.quad(a2, b2, r0, r1, color);
    this.tri(b, a2, r1, endColor || color);
    this.tri(b2, a, r0, endColor || color);
  }

  // Four-sided pyramid / hip roof
  pyramid(cx, y, cz, w, d, rise, color, rot = 0, inset = 0) {
    const cs = Math.cos(rot), sn = Math.sin(rot);
    const P = (x, yy, z) => [cx + x * cs + z * sn, y + yy, cz - x * sn + z * cs];
    const hw = w / 2, hd = d / 2;
    const c0 = P(-hw, 0, -hd), c1 = P(hw, 0, -hd), c2 = P(hw, 0, hd), c3 = P(-hw, 0, hd);
    if (inset <= 0) {
      const t = P(0, rise, 0);
      this.tri(c3, c2, t, color);
      this.tri(c2, c1, t, color);
      this.tri(c1, c0, t, color);
      this.tri(c0, c3, t, color);
    } else {
      const t0 = P(-inset, rise, 0), t1 = P(inset, rise, 0);
      this.quad(c3, c2, t1, t0, color);
      this.quad(c1, c0, t0, t1, color);
      this.tri(c2, c1, t1, color);
      this.tri(c0, c3, t0, color);
    }
  }

  // Vertical cylinder (n sides), optional top radius for cones.
  cyl(cx, cy, cz, r, h, color, n = 8, rTop = r, caps = true) {
    const top = this.setColor(color).clone();
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      const p0 = [cx + Math.cos(a0) * r, cy, cz + Math.sin(a0) * r];
      const p1 = [cx + Math.cos(a1) * r, cy, cz + Math.sin(a1) * r];
      const q1 = [cx + Math.cos(a1) * rTop, cy + h, cz + Math.sin(a1) * rTop];
      const q0 = [cx + Math.cos(a0) * rTop, cy + h, cz + Math.sin(a0) * rTop];
      this.quad(p1, p0, q0, q1, top);
      if (caps && rTop > 0.001) this.tri([cx, cy + h, cz], q1, q0, top);
    }
  }

  // Faceted blob (for tree canopies, bushes, rocks).
  blob(cx, cy, cz, rx, ry, rz, color, seed = 1, jitter = 0.18) {
    const t = (1 + Math.sqrt(5)) / 2;
    const v = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t],
      [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
    ].map((p, i) => {
      const l = Math.hypot(...p);
      const j = 1 + (Math.sin(seed * 12.9898 + i * 78.233) * 0.5) * jitter;
      return [cx + (p[0] / l) * rx * j, cy + (p[1] / l) * ry * j, cz + (p[2] / l) * rz * j];
    });
    const f = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
    ];
    const base = this.setColor(color).clone();
    const shade = new THREE.Color();
    for (let i = 0; i < f.length; i++) {
      const k = 0.88 + ((i * 37) % 7) * 0.035;
      shade.copy(base).multiplyScalar(k);
      this.tri(v[f[i][0]], v[f[i][1]], v[f[i][2]], shade);
    }
  }

  // A thin slanted plank (awnings, palm fronds).
  plank(a, b, width, color, up = [0, 1, 0]) {
    // a, b: endpoints; width across, perpendicular to both (a->b) and up
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    let px = dy * up[2] - dz * up[1];
    let py = dz * up[0] - dx * up[2];
    let pz = dx * up[1] - dy * up[0];
    const l = Math.hypot(px, py, pz) || 1;
    px = (px / l) * width / 2; py = (py / l) * width / 2; pz = (pz / l) * width / 2;
    const q = [
      [a[0] - px, a[1] - py, a[2] - pz], [a[0] + px, a[1] + py, a[2] + pz],
      [b[0] + px, b[1] + py, b[2] + pz], [b[0] - px, b[1] - py, b[2] - pz],
    ];
    this.quad(q[0], q[1], q[2], q[3], color);
    this.quad(q[3], q[2], q[1], q[0], color);
  }

  build() {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    const n = this.count;
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    return g;
  }
}
