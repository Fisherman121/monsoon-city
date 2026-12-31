// Low-poly people and vehicles, built from boxes so they stay cheap.
import * as THREE from 'three';
import { Builder } from './geom.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const matCache = new Map();
function lambert(color) {
  let m = matCache.get(color);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color, flatShading: true });
    matCache.set(color, m);
  }
  return m;
}
const vcMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });

function boxMesh(w, h, d, color, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(color));
  m.position.set(x, y, z);
  return m;
}

export const SKIN_TONES = ['#8d5524', '#a8693f', '#c68642', '#e0ac69', '#6b3f22', '#b9784a'];
export const HAIR = ['#1b1b1b', '#2c1b10', '#3b2414', '#111111'];

// A person: one merged mesh for the body and one per limb, so a crowd stays
// cheap to draw. Returns a group with limbs to animate.
const personGeoCache = new Map();
function personPart(key, fill) {
  let g = personGeoCache.get(key);
  if (!g) {
    const b = new Builder(false);
    fill(b);
    g = b.build();
    g.userData.shared = true;
    personGeoCache.set(key, g);
  }
  return new THREE.Mesh(g, vcMat);
}

export const HATS = ['Bare head', 'Cricket cap', 'Gandhi topi', 'Pagdi', 'Straw hat', 'Woolly cap'];
function hatPart(b, n, c) {
  if (n === 1) {
    b.box(0, 1.97, 0, 0.34, 0.12, 0.34, c || '#1f4fa8');
    b.box(0, 1.97, 0.23, 0.3, 0.03, 0.18, c || '#1f4fa8');
  } else if (n === 2) {
    b.box(0, 1.97, 0, 0.22, 0.15, 0.36, '#f4f1ea');
  } else if (n === 3) {
    b.box(0, 1.95, 0, 0.38, 0.17, 0.38, c || '#f07b1d');
    b.box(0, 2.08, -0.02, 0.33, 0.11, 0.33, c || '#e8742a');
    b.box(0, 1.84, -0.21, 0.09, 0.26, 0.04, c || '#f07b1d');
  } else if (n === 4) {
    b.box(0, 1.99, 0, 0.66, 0.03, 0.66, '#d9b66a');
    b.box(0, 2.0, 0, 0.32, 0.15, 0.32, '#d9b66a');
    b.box(0, 2.02, 0, 0.335, 0.04, 0.335, '#7a3b1e');
  } else if (n === 5) {
    b.box(0, 1.96, 0, 0.35, 0.16, 0.35, c || '#b3202a');
    b.box(0, 2.13, 0, 0.1, 0.07, 0.1, '#f4f1ea');
  }
}

function shadeHex(hex, k) {
  return '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
}
// a rounded shoe with the toe out front
function shoe(b, x, y) {
  b.octo(x, y, 0.045, 0.13, 0.27, 0.12, 0.22, 0.11, '#2b2521', { oz: -0.02, bottom: true, cut: 0.4 });
}

export function makePerson(opts = {}) {
  const skin = opts.skin || SKIN_TONES[0];
  const shirt = opts.shirt || '#2e86de';
  const pants = opts.pants || '#2d3436';
  const hairC = opts.hair || HAIR[0];
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  // standing extras (vendors, people chatting) have their legs baked into
  // the body: three draw calls instead of seven
  const still = !!opts.still;
  body.add(personPart(`b${skin}${shirt}${pants}${hairC}${still ? 's' : ''}`, (b) => {
    if (still) {
      for (const x of [-0.11, 0.11]) {
        b.octo(x, 0.06, 0, 0.13, 0.14, 0.18, 0.19, 0.84, pants);
        shoe(b, x, -0.02);
      }
    }
    // pelvis, a torso that narrows to the waist, and rounded shoulders
    b.octo(0, 0.8, 0, 0.36, 0.23, 0.38, 0.24, 0.22, pants);
    b.octo(0, 0.99, 0, 0.36, 0.22, 0.47, 0.27, 0.5, shirt, { top: false });
    b.octo(0, 1.49, 0, 0.47, 0.27, 0.36, 0.22, 0.17, shirt);
    b.box(0, 0.98, 0, 0.39, 0.05, 0.25, '#3a2f28', { noAO: true }); // belt
    // neck and a head with a jaw, eyes, nose, ears and hair
    b.octo(0, 1.63, 0.0, 0.12, 0.12, 0.11, 0.11, 0.1, skin, { top: false });
    b.octo(0, 1.7, 0.005, 0.2, 0.21, 0.26, 0.27, 0.13, skin, { top: false });
    b.octo(0, 1.83, 0, 0.26, 0.27, 0.25, 0.26, 0.11, skin);
    b.box(-0.055, 1.82, 0.13, 0.04, 0.035, 0.02, '#1c1814');
    b.box(0.055, 1.82, 0.13, 0.04, 0.035, 0.02, '#1c1814');
    b.box(-0.055, 1.865, 0.132, 0.055, 0.018, 0.02, hairC);
    b.box(0.055, 1.865, 0.132, 0.055, 0.018, 0.02, hairC);
    b.box(0, 1.775, 0.135, 0.04, 0.055, 0.04, shadeHex(skin, 0.93));
    b.box(0, 1.735, 0.128, 0.07, 0.015, 0.02, shadeHex(skin, 0.7));
    b.box(-0.135, 1.79, 0, 0.03, 0.065, 0.05, skin);
    b.box(0.135, 1.79, 0, 0.03, 0.065, 0.05, skin);
    b.octo(0, 1.9, -0.01, 0.285, 0.3, 0.25, 0.26, 0.1, hairC);
    b.box(0, 1.73, -0.125, 0.25, 0.18, 0.05, hairC, { noAO: true });
  }));
  if (opts.hat > 0 && opts.hat < HATS.length) body.add(personPart(`hat${opts.hat}`, (b) => hatPart(b, opts.hat)));
  const limb = (key, fill, x, y) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    pivot.add(personPart(key, fill));
    body.add(pivot);
    return pivot;
  };
  // a short sleeve, a bare forearm and a hand
  const arm = (b) => {
    b.octo(0, -0.3, 0, 0.135, 0.135, 0.16, 0.16, 0.32, shirt);
    b.octo(0, -0.58, 0, 0.1, 0.1, 0.115, 0.115, 0.29, skin, { top: false });
    b.octo(0, -0.7, 0.005, 0.085, 0.06, 0.11, 0.085, 0.13, skin, { bottom: true });
  };
  // legs bend at the knee so running reads clearly from behind
  const thigh = (b) => b.octo(0, -0.46, 0, 0.15, 0.16, 0.19, 0.2, 0.47, pants);
  const shin = (b) => {
    b.octo(0, -0.4, 0, 0.12, 0.13, 0.155, 0.165, 0.42, pants);
    shoe(b, 0, -0.48);
  };
  const legPart = (x) => {
    const hip = limb(`t${pants}`, thigh, x, 0.9);
    const knee = new THREE.Group();
    knee.position.set(0, -0.45, 0);
    knee.add(personPart(`s${pants}`, shin));
    hip.add(knee);
    hip.userData.knee = knee;
    return hip;
  };
  const armL = limb(`a${shirt}${skin}`, arm, -0.3, 1.63);
  const armR = limb(`a${shirt}${skin}`, arm, 0.3, 1.63);
  const dummyLeg = () => {
    const hip = new THREE.Group();
    hip.userData.knee = new THREE.Group();
    return hip;
  };
  // background walkers: one mesh per leg, no knee (five draw calls)
  const simpleLeg = (x) => {
    const hip = limb(`L${pants}`, (b) => {
      b.octo(0, -0.86, 0, 0.13, 0.14, 0.18, 0.19, 0.87, pants);
      shoe(b, 0, -0.93);
    }, x, 0.9);
    hip.userData.knee = new THREE.Group();
    return hip;
  };
  const legL = still ? dummyLeg() : opts.simple ? simpleLeg(-0.12) : legPart(-0.12);
  const legR = still ? dummyLeg() : opts.simple ? simpleLeg(0.12) : legPart(0.12);
  const head = null;
  let umbrella = null;
  if (opts.umbrella) {
    umbrella = new THREE.Group();
    umbrella.add(personPart(`u${opts.umbrella}`, (b) => {
      b.cyl(0, 2.27, 0, 0.75, 0.35, opts.umbrella, 8, 0);
      b.box(0, 1.55, 0, 0.03, 0.9, 0.03, '#333');
    }));
    umbrella.position.set(0.2, 0, 0.05);
    umbrella.visible = false;
    body.add(umbrella);
  }
  g.userData = { body, armL, armR, legL, legR, head, umbrella, phase: Math.random() * 6, skin, hair: opts.hair };
  return g;
}

// pose: 'idle' | 'walk' | 'run' | 'jump' | 'sit' | 'ride' | 'swim' | 'climb'
export function animatePerson(g, pose, speed, dt) {
  const u = g.userData;
  u.phase += dt * (pose === 'run' ? 11 : pose === 'walk' ? 7 : pose === 'dance' ? 7.5 : pose === 'swim' ? 4 : pose === 'climb' ? 6 : 2);
  const s = Math.sin(u.phase);
  const k = pose === 'run' ? 1.0 : pose === 'walk' ? 0.55 : 0;
  u.body.position.y = 0;
  u.body.rotation.x = 0;
  const kneeL = u.legL.userData.knee, kneeR = u.legR.userData.knee;
  let bendL = 0, bendR = 0;
  if (pose === 'walk' || pose === 'run') {
    const run = pose === 'run';
    u.legL.rotation.x = s * k * (run ? 1.05 : 1);
    u.legR.rotation.x = -s * k * (run ? 1.05 : 1);
    // the knee folds as the leg swings back and lifts the foot
    const c = Math.cos(u.phase);
    bendL = Math.max(0, s * 0.6 + c * 0.8) * k * (run ? 1.6 : 0.9);
    bendR = Math.max(0, -s * 0.6 - c * 0.8) * k * (run ? 1.6 : 0.9);
    u.armL.rotation.x = -s * k * (run ? 1.2 : 0.9);
    u.armR.rotation.x = s * k * (run ? 1.2 : 0.9);
    u.body.position.y = Math.abs(c) * (run ? 0.11 : 0.05);
    u.body.rotation.x = run ? 0.2 : 0.03;
  } else if (pose === 'glide') {
    u.legL.rotation.x = 0.3 + s * 0.1;
    u.legR.rotation.x = -0.1 - s * 0.1;
    u.armR.rotation.x = -3.0;
    u.armL.rotation.x = -0.4;
  } else if (pose === 'jump') {
    u.legL.rotation.x = -0.7;
    u.legR.rotation.x = 0.2;
    bendL = 1.2;
    bendR = 0.7;
    u.armL.rotation.x = -2.4;
    u.armR.rotation.x = -2.4;
  } else if (pose === 'sit' || pose === 'ride') {
    u.legL.rotation.x = -1.45;
    u.legR.rotation.x = -1.45;
    bendL = bendR = 1.35;
    u.armL.rotation.x = pose === 'ride' ? -1.2 : -0.3;
    u.armR.rotation.x = pose === 'ride' ? -1.2 : -0.3;
  } else if (pose === 'down') {
    // knocked flat on your back
    u.body.rotation.x = -1.5;
    u.body.position.y = 0.16;
    u.armL.rotation.x = -2.6;
    u.armR.rotation.x = -0.4;
    u.armR.rotation.z = 0.6;
    u.legL.rotation.x = 0.15;
    u.legR.rotation.x = -0.25;
    bendR = 0.5;
  } else if (pose === 'punch') {
    // a straight right, the left fist up as a guard
    u.armR.rotation.x = -1.6;
    u.armL.rotation.x = -1.1;
    u.armL.rotation.z = 0.35;
    u.body.rotation.x = 0.1;
    u.legL.rotation.x = -0.35;
    u.legR.rotation.x = 0.3;
    bendL = 0.3;
  } else if (pose === 'aim') {
    // arm out straight, the other hand steadying it
    u.armR.rotation.x = -1.55;
    u.armL.rotation.x = -1.35;
    u.armL.rotation.z = -0.45;
    u.legL.rotation.x = -0.2;
    u.legR.rotation.x = 0.2;
  } else if (pose === 'swim') {
    u.body.rotation.x = 1.3;
    u.body.position.y = -0.9;
    u.armL.rotation.x = -2 + s;
    u.armR.rotation.x = -2 - s;
    u.legL.rotation.x = s * 0.4;
    u.legR.rotation.x = -s * 0.4;
  } else if (pose === 'climb') {
    u.armL.rotation.x = -2.6 + s * 0.4;
    u.armR.rotation.x = -2.6 - s * 0.4;
    u.legL.rotation.x = -0.5 + s * 0.5;
    u.legR.rotation.x = -0.5 - s * 0.5;
    bendL = 0.6 - s * 0.5;
    bendR = 0.6 + s * 0.5;
  } else if (pose === 'talk') {
    // hands moving while they speak
    u.armR.rotation.x = -0.7 + Math.sin(u.phase * 2.3) * 0.35;
    u.armR.rotation.z = 0;
    u.armL.rotation.x = -0.25 + Math.sin(u.phase * 1.7 + 1) * 0.2;
    u.legL.rotation.x *= 0.8;
    u.legR.rotation.x *= 0.8;
    u.body.rotation.x = Math.sin(u.phase * 1.3) * 0.04;
  } else if (pose === 'wave') {
    u.armR.rotation.z = 2.6 + Math.sin(u.phase * 3) * 0.3;
    u.armR.rotation.x = 0;
    u.legL.rotation.x = 0;
    u.legR.rotation.x = 0;
  } else if (pose === 'namaste') {
    // palms together at the chest, a small bow
    u.armR.rotation.x = -1.35;
    u.armL.rotation.x = -1.35;
    u.armR.rotation.z = -0.5;
    u.armL.rotation.z = 0.5;
    u.body.rotation.x = 0.16;
    u.legL.rotation.x = 0;
    u.legR.rotation.x = 0;
  } else if (pose === 'dance') {
    // arms up, shoulders and hips going, a bounce on every beat
    u.body.position.y = -Math.abs(Math.sin(u.phase)) * 0.09;
    u.body.rotation.y = Math.sin(u.phase) * 0.3;
    u.armR.rotation.z = 2.5 + Math.sin(u.phase * 2) * 0.35;
    u.armL.rotation.z = -2.5 + Math.sin(u.phase * 2 + Math.PI) * 0.35;
    u.armR.rotation.x = Math.sin(u.phase) * 0.3;
    u.armL.rotation.x = -Math.sin(u.phase) * 0.3;
    u.legL.rotation.x = Math.max(0, Math.sin(u.phase)) * -0.5;
    u.legR.rotation.x = Math.max(0, -Math.sin(u.phase)) * -0.5;
    bendL = Math.max(0, Math.sin(u.phase)) * 0.9 + 0.15;
    bendR = Math.max(0, -Math.sin(u.phase)) * 0.9 + 0.15;
  } else if (pose === 'sitg') {
    // sitting on the ground, legs out in front
    u.body.position.y = -0.78;
    u.legL.rotation.x = -1.5;
    u.legR.rotation.x = -1.5;
    bendL = bendR = 0.12;
    u.armL.rotation.x = 0.5;
    u.armR.rotation.x = 0.5;
    u.body.rotation.x = -0.1;
  } else {
    u.legL.rotation.x *= 0.8;
    u.legR.rotation.x *= 0.8;
    u.armL.rotation.x = Math.sin(u.phase * 0.5) * 0.04;
    u.armR.rotation.x = -Math.sin(u.phase * 0.5) * 0.04;
    u.armR.rotation.z = 0;
  }
  if (pose !== 'wave' && pose !== 'namaste' && pose !== 'dance' && pose !== 'down') u.armR.rotation.z = 0;
  if (pose !== 'namaste' && pose !== 'dance' && pose !== 'punch' && pose !== 'aim') u.armL.rotation.z = 0;
  if (pose !== 'dance') u.body.rotation.y = 0;
  if (kneeL) {
    const f = Math.min(1, dt * 18);
    kneeL.rotation.x += (bendL - kneeL.rotation.x) * f;
    kneeR.rotation.x += (bendR - kneeR.rotation.x) * f;
  }
}

// ------------------------------------------------------------------ vehicles

// Vehicle specs. speeds in m/s.
export const VEHICLES = {
  bicycle: { name: 'Bicycle', price: 0, max: 10, accel: 4, turn: 2.4, grip: 9, len: 1.8, wid: 0.6, two: true, seats: 1, offroad: 0.8, wade: 0.5, desc: 'Free and quiet. Fits down every lane.' },
  scooter: { name: 'Scooter', price: 2500, max: 24, accel: 7, turn: 2.3, grip: 8, len: 1.9, wid: 0.7, two: true, seats: 2, offroad: 0.6, wade: 0.55, desc: 'Nippy, seats a friend on the back.' },
  auto: { name: 'Auto Rickshaw', price: 6000, max: 19, accel: 5.5, turn: 1.9, grip: 6, len: 2.7, wid: 1.4, seats: 3, offroad: 0.6, wade: 0.7, taxi: true, desc: 'Three wheels, three seats, takes fares.' },
  hatch: { name: 'Hatchback', price: 15000, max: 33, accel: 8, turn: 1.6, grip: 7, len: 3.8, wid: 1.7, seats: 4, offroad: 0.6, wade: 0.8, taxi: true, desc: 'A small car for four.' },
  bike: { name: 'Sports Bike', price: 32000, max: 46, accel: 13, turn: 2.2, grip: 9, len: 2.1, wid: 0.7, two: true, seats: 2, offroad: 0.5, wade: 0.5, desc: 'Very fast, wheelies on boost.' },
  jeep: { name: 'Hill Jeep', price: 45000, max: 30, accel: 8.5, turn: 1.5, grip: 8, len: 4.0, wid: 1.9, seats: 4, offroad: 1, wade: 1.6, desc: 'Climbs hills, drives through floods.' },
  boat: { name: 'Speed Boat', price: 55000, max: 30, accel: 7, turn: 1.4, grip: 2.5, len: 5, wid: 2, seats: 4, boat: true, desc: 'For the sea, the creek and flooded streets.' },
  sports: { name: 'Sports Car', price: 90000, max: 56, accel: 15, turn: 1.6, grip: 8.5, len: 4.3, wid: 1.9, seats: 2, offroad: 0.4, wade: 0.6, desc: 'The fastest thing on the island.' },
};
export const VEHICLE_ORDER = ['bicycle', 'scooter', 'auto', 'hatch', 'bike', 'jeep', 'boat', 'sports'];

// One mesh per wheel (tyre, hub and a spoke so you can see it turn),
// built once per size and shared.
const wheelGeos = new Map();
function wheelGeo(r, w) {
  const key = r + ':' + w;
  let g = wheelGeos.get(key);
  if (g) return g;
  const paint = (geo, hex) => {
    const c = new THREE.Color(hex);
    const n = geo.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return geo;
  };
  const tyre = paint(new THREE.CylinderGeometry(r, r, w, 10).rotateZ(Math.PI / 2).toNonIndexed(), '#1d1d1d');
  const hub = paint(new THREE.CylinderGeometry(r * 0.5, r * 0.5, w + 0.02, 8).rotateZ(Math.PI / 2).toNonIndexed(), '#b0b0b0');
  const spoke = paint(new THREE.BoxGeometry(w + 0.03, r * 1.5, r * 0.18).toNonIndexed(), '#8a8a8a');
  g = mergeGeometries([tyre, hub, spoke]);
  g.userData.shared = true;
  wheelGeos.set(key, g);
  return g;
}

function wheel(r, w, x, y, z) {
  // the group sits at the axle, so spinning it turns the wheel in place
  const grp = new THREE.Group();
  grp.position.set(x, y, z);
  grp.rotation.order = 'YXZ';
  grp.add(new THREE.Mesh(wheelGeo(r, w), vcMat));
  grp.userData = { r, w };
  return grp;
}

// Extrude a convex side profile [[z, y], ...] across x = -hw..hw.
function prism(b, pts, hw, color) {
  const n = pts.length;
  let cz = 0, cy = 0;
  for (const [z, y] of pts) {
    cz += z / n;
    cy += y / n;
  }
  // outer faces
  for (let i = 0; i < n; i++) {
    const [z0, y0] = pts[i];
    const [z1, y1] = pts[(i + 1) % n];
    const a = [-hw, y0, z0], bb = [hw, y0, z0], c = [hw, y1, z1], d = [-hw, y1, z1];
    // outward if the edge normal points away from the centre
    const nz = y1 - y0, ny = -(z1 - z0);
    const mz = (z0 + z1) / 2 - cz, my = (y0 + y1) / 2 - cy;
    if (nz * mz + ny * my >= 0) b.quad(a, bb, c, d, color);
    else b.quad(a, d, c, bb, color);
  }
  // the two sides, as fans
  for (const sx of [-1, 1]) {
    const x = sx * hw;
    for (let i = 1; i < n - 1; i++) {
      const p0 = [x, pts[0][1], pts[0][0]], p1 = [x, pts[i][1], pts[i][0]], p2 = [x, pts[i + 1][1], pts[i + 1][0]];
      const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
      const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
      const nx = uy * vz - uz * vy;
      void ux;
      void vx;
      if (nx * sx >= 0) b.tri(p0, p1, p2, color);
      else b.tri(p0, p2, p1, color);
    }
  }
}

// the painted back of a lorry, as seen on every highway
let backMat = null;
function truckBackMat() {
  if (backMat) return backMat;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 144;
  const g = c.getContext('2d');
  g.fillStyle = '#f7c531';
  g.fillRect(0, 0, 256, 144);
  for (let i = 0; i < 16; i++) {
    g.fillStyle = i % 2 ? '#c0392b' : '#2471a3';
    g.fillRect(i * 16, 0, 16, 10);
    g.fillRect(i * 16 + 8, 134, 16, 10);
  }
  g.fillStyle = '#c0392b';
  g.font = '30px Bungee, Impact, sans-serif';
  g.textAlign = 'center';
  g.fillText('HORN', 128, 52);
  g.fillStyle = '#1e7a3a';
  g.font = '22px Bungee, Impact, sans-serif';
  g.fillText('OK', 128, 82);
  g.fillStyle = '#2471a3';
  g.font = '26px Bungee, Impact, sans-serif';
  g.fillText('PLEASE', 128, 114);
  for (const [x, y] of [[28, 72], [228, 72]]) {
    g.fillStyle = '#e84393';
    for (let a = 0; a < 6; a++) {
      g.beginPath();
      g.arc(x + Math.cos(a) * 10, y + Math.sin(a) * 10, 7, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#f1c40f';
    g.beginPath();
    g.arc(x, y, 6, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  backMat = new THREE.MeshLambertMaterial({ map: t });
  return backMat;
}

function merged(fill) {
  const b = new Builder(false);
  const glow = new Builder(false);
  fill(b, glow);
  const g = new THREE.Group();
  const geo = b.build();
  if (geo) g.add(new THREE.Mesh(geo, vcMat));
  const gg = glow.build();
  if (gg) {
    const m = new THREE.Mesh(gg, glowMat);
    m.name = 'lights';
    g.add(m);
  }
  return g;
}

// Every model faces +z. Returns { group, wheels, seat positions }.
export function makeVehicle(type, color, opts = {}) {
  const root = new THREE.Group();
  const wheels = [];
  const flat = !!opts.flat; // traffic: wheels baked into the body, fewer draw calls
  let seats = [[0, 0.9, 0]];
  let rider = 'sit';
  const c = color || '#c0392b';
  if (type === 'bicycle') {
    root.add(merged((b) => {
      // diamond frame: top tube, down tube, seat tube, stays, fork
      const tube = (z0, y0, z1, y1, t = 0.05, col = c) => {
        for (const sx of [-1, 1]) {
          const x = sx * t / 2;
          b.quad([x, y0 - t / 2, z0], [x, y0 + t / 2, z0], [x, y1 + t / 2, z1], [x, y1 - t / 2, z1], col);
          b.quad([x, y0 + t / 2, z0], [x, y0 - t / 2, z0], [x, y1 - t / 2, z1], [x, y1 + t / 2, z1], col);
        }
        b.quad([-t / 2, y0 + t / 2, z0], [t / 2, y0 + t / 2, z0], [t / 2, y1 + t / 2, z1], [-t / 2, y1 + t / 2, z1], col);
        b.quad([t / 2, y0 + t / 2, z0], [-t / 2, y0 + t / 2, z0], [-t / 2, y1 + t / 2, z1], [t / 2, y1 + t / 2, z1], col);
      };
      tube(-0.12, 0.92, 0.38, 0.9); // top tube
      tube(-0.05, 0.38, 0.38, 0.86); // down tube
      tube(-0.12, 0.95, -0.05, 0.38); // seat tube
      tube(-0.05, 0.38, -0.55, 0.35); // chain stay
      tube(-0.12, 0.92, -0.55, 0.35); // seat stay
      tube(0.38, 0.95, 0.55, 0.35, 0.045, '#777'); // fork
      b.box(0, 0.98, -0.14, 0.14, 0.06, 0.26, '#1e1e1e'); // saddle
      b.box(0, 0.95, -0.14, 0.03, 0.05, 0.03, '#555');
      b.box(0, 1.08, 0.4, 0.56, 0.04, 0.04, '#333'); // handlebar
      b.box(0, 0.95, 0.4, 0.04, 0.14, 0.04, '#555');
      b.box(0.05, 0.33, -0.05, 0.02, 0.1, 0.1, '#888'); // chainring
      b.box(0, 0.4, 0.55, 0.12, 0.04, 0.3, '#888'); // carrier rack
    }));
    wheels.push(wheel(0.35, 0.06, 0, 0.35, 0.55), wheel(0.35, 0.06, 0, 0.35, -0.55));
    seats = [[0, 0.55, -0.18]];
    rider = 'ride';
  } else if (type === 'scooter' || type === 'bike') {
    const bike = type === 'bike';
    root.add(merged((b, gl) => {
      if (bike) {
        // sports bike: fairing and tank, tail, engine, exhaust
        prism(b, [[-0.2, 0.52], [0.55, 0.45], [0.85, 0.62], [0.78, 1.02], [0.42, 0.96], [-0.2, 0.92]], 0.2, c);
        prism(b, [[-0.95, 0.76], [-0.2, 0.62], [-0.2, 0.86], [-0.95, 0.94]], 0.15, c);
        b.box(0, 0.3, 0.05, 0.32, 0.34, 0.6, '#2f2f2f');
        b.box(0.2, 0.34, -0.65, 0.1, 0.1, 0.6, '#9a9a9a');
        b.box(0, 0.86, -0.35, 0.28, 0.08, 0.55, '#1e1e1e');
        b.box(0, 1.0, 0.7, 0.28, 0.2, 0.04, '#9fd3ff');
        b.box(0, 0.58, 0.68, 0.06, 0.4, 0.06, '#666');
        b.box(0, 0.98, 0.48, 0.55, 0.05, 0.05, '#333');
        gl.box(0, 0.8, 0.84, 0.16, 0.12, 0.05, '#fff7d6');
        gl.box(0, 0.8, -0.96, 0.14, 0.07, 0.04, '#ff2b2b');
      } else {
        // step-through scooter: floorboard, front shield, rounded rear body
        b.box(0, 0.26, 0.15, 0.34, 0.08, 0.6, '#2b2b2b');
        prism(b, [[0.45, 0.28], [0.62, 0.3], [0.72, 0.9], [0.62, 1.06], [0.5, 1.0]], 0.22, c);
        prism(b, [[-0.85, 0.32], [-0.12, 0.3], [-0.04, 0.52], [-0.22, 0.74], [-0.82, 0.78], [-0.97, 0.58]], 0.21, c);
        b.box(0, 0.78, -0.48, 0.3, 0.12, 0.7, '#1e1e1e');
        b.box(0, 0.6, 0.68, 0.18, 0.06, 0.42, c);
        b.box(0, 1.0, 0.62, 0.22, 0.16, 0.2, c);
        b.box(0, 1.08, 0.6, 0.62, 0.05, 0.06, '#333');
        b.box(0, 0.6, -0.98, 0.3, 0.1, 0.06, '#f4f1ea');
        gl.box(0, 1.03, 0.73, 0.14, 0.1, 0.03, '#fff7d6');
        gl.box(0, 0.62, -1.0, 0.18, 0.07, 0.03, '#ff2b2b');
      }
    }));
    wheels.push(wheel(0.3, 0.14, 0, 0.3, bike ? 0.7 : 0.66), wheel(0.3, 0.14, 0, 0.3, -0.62));
    seats = bike ? [[0, 0.55, -0.25], [0, 0.6, -0.72]] : [[0, 0.55, -0.3], [0, 0.6, -0.72]];
    rider = 'ride';
  } else if (type === 'auto') {
    // a three-wheeler: narrow nose over one front wheel, open sides, a
    // passenger bench at the back and a black canvas hood over everything
    const AUTO = ['#ffc928', '#2e8b3e', '#1f7a4a', '#ffc928'];
    const body = AUTO.includes(c) ? c : AUTO[Math.abs([...c].reduce((h, ch) => h * 31 + ch.charCodeAt(0), 7)) % AUTO.length];
    const trim = body === '#ffc928' ? '#1b1b1b' : '#ffc928';
    const hood = '#1b1b1b';
    root.add(merged((b, gl) => {
      // chassis and floor
      b.box(0, 0.3, -0.15, 1.28, 0.14, 2.2, '#262626');
      // rear tub round the passengers
      b.box(0, 0.44, -0.65, 1.38, 0.5, 1.05, body);
      b.box(0, 0.94, -0.65, 1.4, 0.06, 1.07, trim);
      // engine cover and tail with number plate
      b.box(0, 0.34, -1.3, 1.22, 0.42, 0.28, body);
      b.box(0, 0.42, -1.45, 0.42, 0.2, 0.03, '#f4f1ea');
      // nose: steps in towards the front like the real thing
      b.box(0, 0.44, 0.05, 1.12, 0.62, 0.35, body);
      b.box(0, 0.42, 0.42, 0.9, 0.6, 0.4, body);
      b.box(0, 0.42, 0.78, 0.66, 0.56, 0.35, body);
      b.box(0, 0.4, 1.06, 0.42, 0.5, 0.22, body);
      b.box(0, 0.9, 1.0, 0.36, 0.06, 0.32, trim);
      // front mudguard and fork
      b.box(0, 0.6, 1.0, 0.24, 0.08, 0.55, '#262626');
      b.box(0, 0.3, 1.0, 0.06, 0.32, 0.06, '#555');
      // windscreen in a frame, handlebar
      b.box(-0.5, 0.95, 0.5, 0.05, 1.15, 0.05, '#2a2a2a');
      b.box(0.5, 0.95, 0.5, 0.05, 1.15, 0.05, '#2a2a2a');
      b.box(0, 1.05, 0.52, 0.95, 0.9, 0.03, '#9fc3d6');
      b.box(0, 1.02, 0.36, 0.72, 0.04, 0.04, '#222');
      // seats
      b.box(0, 0.62, 0.18, 0.55, 0.16, 0.45, '#3b2a20');
      b.box(0, 0.62, -0.72, 1.18, 0.16, 0.6, '#5a2d22');
      b.box(0, 0.78, -1.08, 1.18, 0.62, 0.12, '#5a2d22');
      // hood: posts, roof, rounded edges and the rear canvas
      for (const x of [-0.66, 0.66]) {
        b.box(x, 0.94, -0.12, 0.05, 1.2, 0.05, '#2a2a2a');
        b.box(x, 0.94, -1.12, 0.05, 1.2, 0.05, '#2a2a2a');
      }
      b.box(0, 2.1, -0.32, 1.42, 0.1, 1.95, hood);
      b.box(0, 2.2, -0.32, 1.2, 0.07, 1.8, hood);
      b.box(-0.7, 1.86, -0.32, 0.05, 0.24, 1.95, hood);
      b.box(0.7, 1.86, -0.32, 0.05, 0.24, 1.95, hood);
      b.box(0, 1.95, 0.62, 1.2, 0.18, 0.08, hood);
      b.box(0, 1.25, -1.2, 1.36, 0.85, 0.06, hood);
      b.box(0, 1.55, -1.23, 0.6, 0.25, 0.02, '#7f8c8d');
      // stripe along the side
      b.box(-0.7, 0.66, -0.65, 0.02, 0.07, 1.0, trim);
      b.box(0.7, 0.66, -0.65, 0.02, 0.07, 1.0, trim);
      // lights
      gl.box(0, 0.98, 1.12, 0.2, 0.16, 0.06, '#fff7d6');
      gl.box(-0.5, 0.5, -1.45, 0.14, 0.1, 0.04, '#ff2b2b');
      gl.box(0.5, 0.5, -1.45, 0.14, 0.1, 0.04, '#ff2b2b');
    }));
    wheels.push(wheel(0.26, 0.14, 0, 0.26, 1.0), wheel(0.26, 0.16, -0.6, 0.26, -0.95), wheel(0.26, 0.16, 0.6, 0.26, -0.95));
    seats = [[0, 0.8, 0.12], [-0.33, 0.8, -0.78], [0.33, 0.8, -0.78]];
  } else if (type === 'hatch' || type === 'sports' || type === 'jeep') {
    const L = VEHICLES[type].len, W = VEHICLES[type].wid;
    const sports = type === 'sports';
    const jeep = type === 'jeep';
    const lift = jeep ? 0.3 : 0;
    const glass = '#24323f';
    // side profiles (z forward, y up), extruded across the width
    const shapes = {
      hatch: {
        body: [[-1.9, 0.3], [1.9, 0.3], [1.93, 0.62], [1.8, 0.84], [0.95, 0.95], [-1.75, 0.97], [-1.9, 0.84]],
        cabin: [[0.9, 0.95], [0.15, 1.52], [-1.35, 1.54], [-1.72, 0.97]],
      },
      sports: {
        body: [[-2.15, 0.26], [2.15, 0.26], [2.2, 0.46], [1.95, 0.64], [0.55, 0.8], [-1.85, 0.84], [-2.15, 0.7]],
        cabin: [[0.55, 0.8], [-0.15, 1.2], [-0.95, 1.2], [-1.7, 0.84]],
      },
      jeep: {
        body: [[-2.0, 0.32], [2.0, 0.32], [2.02, 0.95], [1.9, 1.05], [-2.0, 1.05]],
        cabin: [[0.85, 1.05], [0.62, 1.9], [-1.95, 1.9], [-1.98, 1.05]],
      },
    }[type];
    root.add(merged((b, gl) => {
      prism(b, shapes.body.map(([z, y]) => [z, y + lift]), W / 2, c);
      prism(b, shapes.cabin.map(([z, y]) => [z, y + lift]), W / 2 - (jeep ? 0.06 : 0.14), glass);
      // roof panel and pillars in the body colour
      const cab = shapes.cabin;
      const roofY = cab[1][1] + lift;
      const rz0 = cab[2][0], rz1 = cab[1][0];
      b.box(0, roofY, (rz0 + rz1) / 2, W - (jeep ? 0.1 : 0.26), 0.05, rz1 - rz0 + 0.06, jeep ? '#2b2b2b' : c);
      const pillar = (z0, y0, z1, y1) => {
        for (const sx of [-1, 1]) {
          const x = sx * (W / 2 - (jeep ? 0.05 : 0.13));
          b.quad([x, y0, z0 - 0.06], [x, y0, z0 + 0.06], [x, y1, z1 + 0.06], [x, y1, z1 - 0.06], c);
          b.quad([x, y0, z0 + 0.06], [x, y0, z0 - 0.06], [x, y1, z1 - 0.06], [x, y1, z1 + 0.06], c);
        }
      };
      pillar(cab[0][0], cab[0][1] + lift, cab[1][0], cab[1][1] + lift);
      pillar((cab[0][0] + cab[3][0]) / 2 + 0.1, cab[0][1] + lift, (cab[1][0] + cab[2][0]) / 2 + 0.1, cab[1][1] + lift);
      pillar(cab[3][0], cab[3][1] + lift, cab[2][0], cab[2][1] + lift);
      // bumpers, grille, number plates, mirrors
      const fz = shapes.body[1][0], rz = shapes.body[0][0];
      b.box(0, 0.22 + lift, fz + 0.03, W * 0.98, 0.2, 0.14, '#3a3a3a');
      b.box(0, 0.22 + lift, rz - 0.03, W * 0.98, 0.2, 0.14, '#3a3a3a');
      b.box(0, 0.45 + lift, fz + 0.04, W * 0.45, 0.16, 0.05, '#1e1e1e');
      b.box(0, 0.32 + lift, fz + 0.1, 0.45, 0.12, 0.02, '#f4f1ea');
      b.box(0, 0.34 + lift, rz - 0.1, 0.45, 0.12, 0.02, '#f4f1ea');
      for (const sx of [-1, 1]) b.box(sx * (W / 2 + 0.06), cab[0][1] + lift + 0.05, cab[0][0] - 0.15, 0.14, 0.1, 0.18, c);
      // wheel arches
      const wzA = L / 2 - 0.65;
      for (const sx of [-1, 1]) for (const z of [wzA, -wzA]) b.box(sx * (W / 2 + 0.005), 0.28 + lift, z, 0.02, 0.5, 0.9, '#1b1b1b');
      if (jeep) {
        // spare wheel, roof rack, bull bar
        b.cyl(0, 0.55 + lift, rz - 0.15, 0.38, 0.22, '#1d1d1d', 10, 0.38);
        b.box(0, 1.95 + lift, -0.55, W * 0.9, 0.06, 2.4, '#3d3d3d');
        b.box(0, 0.25 + lift, fz + 0.12, W * 0.8, 0.5, 0.06, '#555');
      }
      if (sports) {
        b.box(0, 0.95, rz + 0.25, W * 0.92, 0.05, 0.35, '#1e1e1e');
        for (const sx of [-0.7, 0.7]) b.box(sx, 0.8, rz + 0.3, 0.06, 0.16, 0.06, '#1e1e1e');
        b.box(0, 0.65, 0.9, 0.5, 0.02, 1.2, '#1e1e1e');
      }
      const ly = (jeep ? 0.75 : sports ? 0.48 : 0.64) + lift;
      gl.box(-W / 2 + 0.28, ly, fz + 0.02, 0.32, 0.13, 0.04, '#fff7d6');
      gl.box(W / 2 - 0.28, ly, fz + 0.02, 0.32, 0.13, 0.04, '#fff7d6');
      gl.box(-W / 2 + 0.24, ly, rz - 0.02, 0.28, 0.13, 0.04, '#ff2b2b');
      gl.box(W / 2 - 0.24, ly, rz - 0.02, 0.28, 0.13, 0.04, '#ff2b2b');
    }));
    const wr = jeep ? 0.45 : sports ? 0.34 : 0.32;
    const wx = W / 2 - 0.05, wz = L / 2 - 0.65;
    wheels.push(wheel(wr, 0.25, -wx, wr, wz), wheel(wr, 0.25, wx, wr, wz), wheel(wr, 0.25, -wx, wr, -wz), wheel(wr, 0.25, wx, wr, -wz));
    const sy = (sports ? 0.42 : 0.5) + lift;
    seats = [[-W / 4, sy, 0.05], [W / 4, sy, 0.05], [-W / 4, sy, -0.9], [W / 4, sy, -0.9]];
    if (sports) seats = seats.slice(0, 2);
  } else if (type === 'boat') {
    root.add(merged((b) => {
      // a speedboat hull: pointed bow, flat stern, a deck and a windscreen
      prism(b, [[-2.3, 0.0], [1.2, -0.05], [2.45, 0.45], [2.4, 0.75], [-2.3, 0.75]], 1.0, c);
      b.box(0, 0.75, -0.6, 1.8, 0.06, 3.3, '#e8e1d0');
      prism(b, [[1.0, 0.75], [2.35, 0.75], [1.4, 0.95]], 0.85, '#e8e1d0');
      b.box(0, 0.2, 0, 2.02, 0.12, 4.0, '#f4f1ea');
      b.box(0, 0.78, 0.55, 1.5, 0.55, 0.06, '#a9cce3');
      b.box(0, 0.78, -0.25, 1.4, 0.45, 0.5, '#2c3e50'); // seats
      b.box(0, 0.78, -1.3, 1.4, 0.45, 0.5, '#2c3e50');
      b.box(0, 0.4, -2.45, 0.5, 0.8, 0.4, '#333'); // outboard
      b.box(0, -0.2, -2.55, 0.15, 0.5, 0.2, '#333');
    }));
    seats = [[-0.4, 0.75, 0], [0.4, 0.75, 0], [-0.4, 0.75, -1.1], [0.4, 0.75, -1.1]];
  } else if (type === 'bus' || type === 'truck') {
    const L = type === 'bus' ? 10 : 7.5;
    if (type === 'bus') {
      root.add(merged((b, gl) => {
        // red city bus with a cream band and a lit destination board
        prism(b, [[-5, 0.45], [5, 0.45], [5.05, 2.9], [4.85, 3.15], [-4.9, 3.15], [-5, 2.95]], 1.25, '#c0392b');
        b.box(0, 1.0, 0, 2.53, 0.35, 10.02, '#efe6d2');
        for (let i = -4; i <= 3; i++) {
          if (i === 3) continue;
          for (const x of [-1.27, 1.27]) b.box(x, 1.65, i * 1.1 + 0.2, 0.03, 0.95, 0.95, '#2b3a4a');
        }
        b.box(1.27, 0.5, 3.9, 0.04, 2.2, 1.0, '#3a3a3a'); // door
        b.box(0, 1.5, 5.03, 2.2, 1.25, 0.04, '#2b3a4a');
        b.box(0, 0.35, 5.05, 2.4, 0.3, 0.1, '#3a3a3a');
        b.box(0, 0.35, -5.05, 2.4, 0.3, 0.1, '#3a3a3a');
        gl.box(0, 2.82, 5.06, 1.6, 0.28, 0.03, '#ffb24a');
        gl.box(-0.9, 0.8, 5.04, 0.3, 0.2, 0.04, '#fff7d6');
        gl.box(0.9, 0.8, 5.04, 0.3, 0.2, 0.04, '#fff7d6');
      }));
    } else {
      const cab = ['#f39c12', '#2471a3', '#c0392b', '#16a085'][Math.abs([...c].reduce((h, ch) => h * 31 + ch.charCodeAt(0), 3)) % 4];
      root.add(merged((b, gl) => {
        // painted lorry: rounded cab, high wooden sides, a tarp over the load
        prism(b, [[1.75, 0.5], [3.7, 0.5], [3.75, 1.4], [3.55, 2.55], [1.75, 2.6]], 1.2, cab);
        b.box(0, 2.6, 2.75, 2.42, 0.35, 1.9, '#f1c40f');
        b.box(0, 1.55, 3.69, 1.9, 0.75, 0.04, '#2b3a4a');
        b.box(0, 0.45, 3.78, 2.3, 0.35, 0.12, '#bdc3c7');
        b.box(0, 0.5, -1.0, 2.45, 0.3, 5.3, '#3a2a1e'); // bed floor
        const bands = ['#c0392b', '#f1c40f', '#27ae60', '#2471a3'];
        for (let i = 0; i < 4; i++) {
          for (const x of [-1.2, 1.2]) b.box(x, 0.8 + i * 0.45, -1.0, 0.06, 0.45, 5.3, bands[i]);
          b.box(0, 0.8 + i * 0.45, -3.62, 2.46, 0.45, 0.06, bands[(i + 2) % 4]);
        }
        b.box(0, 2.6, -1.0, 2.2, 0.5, 4.8, '#2e6fb5'); // tarp
        b.box(0, 3.1, -1.0, 1.6, 0.25, 4.6, '#2e6fb5');
        for (const x of [-0.9, 0.9]) b.box(x, 0.25, -3.5, 0.5, 0.45, 0.04, '#1b1b1b'); // mud flaps
        gl.box(-0.9, 0.85, 3.8, 0.3, 0.2, 0.04, '#fff7d6');
        gl.box(0.9, 0.85, 3.8, 0.3, 0.2, 0.04, '#fff7d6');
        gl.box(-1.0, 0.75, -3.66, 0.2, 0.15, 0.03, '#ff2b2b');
        gl.box(1.0, 0.75, -3.66, 0.2, 0.15, 0.03, '#ff2b2b');
      }));
      // the painted board on the back
      const back = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.3), truckBackMat());
      back.position.set(0, 1.5, -3.66);
      back.rotation.y = Math.PI;
      root.add(back);
    }
    const wz = L / 2 - 1.4;
    wheels.push(wheel(0.5, 0.3, -1.15, 0.5, wz), wheel(0.5, 0.3, 1.15, 0.5, wz), wheel(0.5, 0.3, -1.15, 0.5, -wz), wheel(0.5, 0.3, 1.15, 0.5, -wz));
  }
  if (flat && wheels.length) {
    // replace the spinning wheels with boxes merged into one extra mesh
    const wb = new Builder(false);
    for (const w of wheels) {
      const r = w.userData.r;
      const wd = w.userData.w;
      wb.box(w.position.x, w.position.y - r, w.position.z, wd, r * 2, r * 2, "#1d1d1d");
    }
    root.add(new THREE.Mesh(wb.build(), vcMat));
    wheels.length = 0;
  }
  for (const w of wheels) root.add(w);
  const group = new THREE.Group();
  group.add(root);
  group.userData = { root, wheels, seats, rider, type };
  return group;
}

export const PAINTS = ['#c0392b', '#2471a3', '#f1c40f', '#27ae60', '#ecf0f1', '#2c3e50', '#e67e22', '#8e44ad', '#16a085', '#e84393'];

// Train car for the loop line.
// Extrude a convex cross-section [[x, y], ...] along z = -hz..hz.
function extrudeZ(b, pts, hz, color) {
  const n = pts.length;
  let cx = 0, cy = 0;
  for (const [x, y] of pts) {
    cx += x / n;
    cy += y / n;
  }
  const C = [cx, cy, 0];
  const out = (q, col) => {
    const a = q[0], bb = q[1], d = q[q.length - 1];
    const ux = bb[0] - a[0], uy = bb[1] - a[1], uz = bb[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    let mx = 0, my = 0, mz = 0;
    for (const p of q) {
      mx += p[0] / q.length;
      my += p[1] / q.length;
      mz += p[2] / q.length;
    }
    const ok = nx * (mx - C[0]) + ny * (my - C[1]) + nz * (mz - C[2]) >= 0;
    if (q.length === 4) ok ? b.quad(q[0], q[1], q[2], q[3], col) : b.quad(q[0], q[3], q[2], q[1], col);
    else ok ? b.tri(q[0], q[1], q[2], col) : b.tri(q[0], q[2], q[1], col);
  };
  for (let i = 0; i < n; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % n];
    out([[x0, y0, -hz], [x1, y1, -hz], [x1, y1, hz], [x0, y0, hz]], color);
  }
  for (const sz of [-1, 1]) for (let i = 1; i < n - 1; i++) out([[pts[0][0], pts[0][1], sz * hz], [pts[i][0], pts[i][1], sz * hz], [pts[i + 1][0], pts[i + 1][1], sz * hz]], color);
}

export function makeTrainCar(first, last) {
  return merged((b, gl) => {
    const L = 18.6;
    // suburban local: rounded roof, maroon and cream, open doorways
    extrudeZ(b, [[-1.5, 0.6], [1.5, 0.6], [1.5, 3.3], [1.2, 3.75], [0, 3.9], [-1.2, 3.75], [-1.5, 3.3]], L / 2, '#7a1f2b');
    b.box(0, 1.45, 0, 3.03, 1.5, L + 0.02, '#efe3c2');
    for (let i = -3; i <= 3; i++) {
      for (const x of [-1.52, 1.52]) {
        b.box(x, 1.75, i * 2.4, 0.03, 1.0, 1.5, '#2b3a4a');
        for (let k = 0; k < 3; k++) b.box(x * 1.002, 1.85 + k * 0.3, i * 2.4, 0.035, 0.03, 1.5, '#9aa0a5');
      }
    }
    for (const z of [-L / 4, L / 4]) {
      for (const x of [-1.53, 1.53]) {
        b.box(x, 0.65, z, 0.03, 2.55, 1.5, '#1b1b1b');
        b.box(x * 1.003, 0.65, z - 0.78, 0.04, 2.55, 0.06, '#c7ccd1');
        b.box(x * 1.003, 0.65, z + 0.78, 0.04, 2.55, 0.06, '#c7ccd1');
      }
    }
    if (first) {
      b.box(0, 0.6, L / 2 - 0.1, 3.0, 3.3, 0.3, '#f2c12e');
      b.box(0, 2.0, L / 2 + 0.06, 2.4, 1.0, 0.03, '#2b3a4a');
      gl.box(-0.9, 1.1, L / 2 + 0.08, 0.4, 0.25, 0.04, '#fff7d6');
      gl.box(0.9, 1.1, L / 2 + 0.08, 0.4, 0.25, 0.04, '#fff7d6');
      gl.box(0, 3.4, L / 2 + 0.06, 1.2, 0.25, 0.03, '#ffb24a');
      // pantograph
      b.box(0, 3.9, L / 2 - 4, 0.08, 0.9, 0.08, '#444');
      b.box(0, 4.8, L / 2 - 4, 1.4, 0.06, 0.12, '#444');
    }
    if (last) gl.box(0, 1.1, -L / 2 - 0.03, 0.4, 0.25, 0.04, '#ff2b2b');
    b.box(0, 0.15, L / 2 - 2.5, 2.2, 0.5, 2.5, '#2d3436');
    b.box(0, 0.15, -L / 2 + 2.5, 2.2, 0.5, 2.5, '#2d3436');
  });
}
