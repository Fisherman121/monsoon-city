// Low-poly people and vehicles, built from boxes so they stay cheap.
import * as THREE from 'three';
import { Builder } from './geom.js';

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

export function makePerson(opts = {}) {
  const skin = opts.skin || SKIN_TONES[0];
  const shirt = opts.shirt || '#2e86de';
  const pants = opts.pants || '#2d3436';
  const hairC = opts.hair || HAIR[0];
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  body.add(personPart(`b${skin}${shirt}${pants}${hairC}`, (b) => {
    b.box(0, 0.84, 0, 0.42, 0.22, 0.26, pants);
    b.box(0, 1.05, 0, 0.5, 0.62, 0.28, shirt);
    b.box(0, 1.67, 0, 0.12, 0.05, 0.12, skin);
    b.box(0, 1.7, 0, 0.3, 0.32, 0.3, skin);
    b.box(0, 1.94, -0.01, 0.32, 0.12, 0.32, hairC);
    b.box(0, 1.8, 0.17, 0.06, 0.08, 0.06, skin);
  }));
  const limb = (key, fill, x, y) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    pivot.add(personPart(key, fill));
    body.add(pivot);
    return pivot;
  };
  const arm = (b) => {
    b.box(0, -0.6, 0, 0.14, 0.6, 0.14, shirt);
    b.box(0, -0.725, 0, 0.13, 0.13, 0.13, skin);
  };
  const leg = (b) => {
    b.box(0, -0.86, 0, 0.17, 0.86, 0.17, pants);
    b.box(0, -0.93, 0.05, 0.18, 0.1, 0.28, '#222');
  };
  const armL = limb(`a${shirt}${skin}`, arm, -0.33, 1.64);
  const armR = limb(`a${shirt}${skin}`, arm, 0.33, 1.64);
  const legL = limb(`l${pants}`, leg, -0.12, 0.9);
  const legR = limb(`l${pants}`, leg, 0.12, 0.9);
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
  u.phase += dt * (pose === 'run' ? 11 : pose === 'walk' ? 7 : pose === 'swim' ? 4 : pose === 'climb' ? 6 : 2);
  const s = Math.sin(u.phase);
  const k = pose === 'run' ? 1.0 : pose === 'walk' ? 0.55 : 0;
  u.body.position.y = 0;
  u.body.rotation.x = 0;
  if (pose === 'walk' || pose === 'run') {
    u.legL.rotation.x = s * k;
    u.legR.rotation.x = -s * k;
    u.armL.rotation.x = -s * k * 0.9;
    u.armR.rotation.x = s * k * 0.9;
    u.body.position.y = Math.abs(Math.cos(u.phase)) * 0.06 * k;
    u.body.rotation.x = pose === 'run' ? 0.12 : 0;
  } else if (pose === 'glide') {
    u.legL.rotation.x = 0.3 + s * 0.1;
    u.legR.rotation.x = -0.1 - s * 0.1;
    u.armR.rotation.x = -3.0;
    u.armL.rotation.x = -0.4;
  } else if (pose === 'jump') {
    u.legL.rotation.x = 0.6;
    u.legR.rotation.x = -0.3;
    u.armL.rotation.x = -2.4;
    u.armR.rotation.x = -2.4;
  } else if (pose === 'sit' || pose === 'ride') {
    u.legL.rotation.x = -1.45;
    u.legR.rotation.x = -1.45;
    u.armL.rotation.x = pose === 'ride' ? -1.2 : -0.3;
    u.armR.rotation.x = pose === 'ride' ? -1.2 : -0.3;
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
  } else if (pose === 'wave') {
    u.armR.rotation.z = 2.6 + Math.sin(u.phase * 3) * 0.3;
    u.armR.rotation.x = 0;
    u.legL.rotation.x = 0;
    u.legR.rotation.x = 0;
  } else {
    u.legL.rotation.x *= 0.8;
    u.legR.rotation.x *= 0.8;
    u.armL.rotation.x = Math.sin(u.phase * 0.5) * 0.04;
    u.armR.rotation.x = -Math.sin(u.phase * 0.5) * 0.04;
    u.armR.rotation.z = 0;
  }
  if (pose !== 'wave') u.armR.rotation.z = 0;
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

function wheel(r, w, x, y, z) {
  const g = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 10), lambert('#1d1d1d'));
  g.rotation.z = Math.PI / 2;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.5, r * 0.5, w + 0.02, 8), lambert('#b0b0b0'));
  hub.rotation.z = Math.PI / 2;
  // a spoke so you can see the wheel turn
  const spoke = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, r * 1.5, r * 0.18), lambert('#8a8a8a'));
  // the group sits at the axle, so spinning it turns the wheel in place
  const grp = new THREE.Group();
  grp.position.set(x, y, z);
  grp.rotation.order = 'YXZ';
  grp.add(g, hub, spoke);
  return grp;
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
      b.box(0, 0.55, 0, 0.06, 0.06, 1.0, c);
      b.box(0, 0.55, -0.15, 0.06, 0.4, 0.06, c);
      b.box(0, 0.95, -0.15, 0.25, 0.06, 0.3, '#222');
      b.box(0, 0.55, 0.45, 0.06, 0.5, 0.06, '#666');
      b.box(0, 1.05, 0.45, 0.6, 0.05, 0.05, '#333');
    }));
    wheels.push(wheel(0.35, 0.06, 0, 0.35, 0.55), wheel(0.35, 0.06, 0, 0.35, -0.55));
    seats = [[0, 0.55, -0.18]];
    rider = 'ride';
  } else if (type === 'scooter' || type === 'bike') {
    const bike = type === 'bike';
    root.add(merged((b, gl) => {
      b.box(0, 0.35, -0.1, 0.4, 0.35, 1.2, c);
      b.box(0, 0.7, -0.35, 0.36, 0.15, 0.7, '#1e1e1e');
      if (bike) {
        b.box(0, 0.62, 0.3, 0.42, 0.35, 0.6, c);
        b.box(0, 0.9, 0.62, 0.3, 0.2, 0.15, '#9fd3ff');
      } else {
        b.box(0, 0.35, 0.55, 0.42, 0.7, 0.2, c);
        b.box(0, 0.25, 0.25, 0.35, 0.1, 0.5, '#2b2b2b');
      }
      b.box(0, 1.05, 0.6, 0.62, 0.05, 0.05, '#333');
      gl.box(0, 0.85, 0.72, 0.18, 0.12, 0.05, '#fff7d6');
      gl.box(0, 0.55, -0.71, 0.2, 0.08, 0.04, '#ff2b2b');
    }));
    wheels.push(wheel(0.3, 0.14, 0, 0.3, 0.65), wheel(0.3, 0.14, 0, 0.3, -0.6));
    seats = [[0, 0.32, -0.25], [0, 0.4, -0.75]];
    rider = 'ride';
  } else if (type === 'auto') {
    root.add(merged((b, gl) => {
      b.box(0, 0.3, 0, 1.35, 0.25, 2.4, '#1f1f1f');
      b.box(0, 0.55, -0.35, 1.35, 0.75, 1.5, c === '#c0392b' ? '#2ecc40' : c);
      b.box(0, 0.55, 0.85, 0.95, 0.85, 0.55, '#f4d03f');
      b.box(0, 1.4, -0.1, 1.42, 0.75, 2.3, '#1b1b1b', { top: true });
      b.box(0, 2.15, -0.1, 1.42, 0.08, 2.3, '#1b1b1b');
      b.box(0, 1.35, 0.95, 0.9, 0.7, 0.05, '#a9cce3');
      b.box(0, 0.6, -0.4, 1.0, 0.45, 0.5, '#7b241c');
      gl.box(0, 0.95, 1.14, 0.25, 0.18, 0.05, '#fff7d6');
      gl.box(-0.55, 0.6, -1.11, 0.15, 0.12, 0.05, '#ff2b2b');
      gl.box(0.55, 0.6, -1.11, 0.15, 0.12, 0.05, '#ff2b2b');
    }));
    wheels.push(wheel(0.28, 0.16, 0, 0.28, 1.0), wheel(0.28, 0.16, -0.62, 0.28, -0.85), wheel(0.28, 0.16, 0.62, 0.28, -0.85));
    seats = [[0, 0.55, 0.35], [-0.35, 0.6, -0.5], [0.35, 0.6, -0.5]];
  } else if (type === 'hatch' || type === 'sports' || type === 'jeep') {
    const L = VEHICLES[type].len, W = VEHICLES[type].wid;
    const sports = type === 'sports';
    const jeep = type === 'jeep';
    const lift = jeep ? 0.35 : 0;
    root.add(merged((b, gl) => {
      const bodyH = sports ? 0.5 : 0.65;
      b.box(0, 0.3 + lift, 0, W, bodyH, L, c);
      // cabin
      const cl = sports ? L * 0.42 : jeep ? L * 0.55 : L * 0.55;
      const ch = sports ? 0.45 : 0.62;
      b.box(0, 0.3 + bodyH + lift, sports ? -0.2 : -0.15, W * 0.9, ch, cl, '#2c3e50', { topColor: c });
      b.box(0, 0.3 + bodyH + lift + 0.05, sports ? -0.2 + cl / 2 : -0.15 + cl / 2, W * 0.82, ch - 0.1, 0.04, '#a9cce3');
      b.box(0, 0.3 + bodyH + lift + 0.05, sports ? -0.2 - cl / 2 : -0.15 - cl / 2, W * 0.82, ch - 0.1, 0.04, '#7fa6c2');
      b.box(0, 0.25 + lift, L / 2 + 0.02, W * 0.95, 0.2, 0.08, '#555');
      b.box(0, 0.25 + lift, -L / 2 - 0.02, W * 0.95, 0.2, 0.08, '#555');
      if (jeep) {
        b.box(0, 0.3 + bodyH + lift + ch, -0.15, W * 0.95, 0.08, cl, '#333');
        b.box(0, 0.55 + lift, -L / 2 - 0.25, 0.6, 0.6, 0.3, '#222');
      }
      if (sports) b.box(0, 0.85, -L / 2 + 0.2, W * 0.9, 0.06, 0.35, '#222');
      gl.box(-W / 2 + 0.25, 0.6 + lift, L / 2 + 0.03, 0.32, 0.14, 0.04, '#fff7d6');
      gl.box(W / 2 - 0.25, 0.6 + lift, L / 2 + 0.03, 0.32, 0.14, 0.04, '#fff7d6');
      gl.box(-W / 2 + 0.22, 0.6 + lift, -L / 2 - 0.03, 0.3, 0.14, 0.04, '#ff2b2b');
      gl.box(W / 2 - 0.22, 0.6 + lift, -L / 2 - 0.03, 0.3, 0.14, 0.04, '#ff2b2b');
    }));
    const wr = jeep ? 0.45 : sports ? 0.34 : 0.32;
    const wx = W / 2 - 0.05, wz = L / 2 - 0.65;
    wheels.push(wheel(wr, 0.25, -wx, wr, wz), wheel(wr, 0.25, wx, wr, wz), wheel(wr, 0.25, -wx, wr, -wz), wheel(wr, 0.25, wx, wr, -wz));
    const sy = 0.35 + lift;
    seats = [[-W / 4, sy, 0.05], [W / 4, sy, 0.05], [-W / 4, sy, -0.9], [W / 4, sy, -0.9]];
    if (sports) seats = seats.slice(0, 2);
  } else if (type === 'boat') {
    root.add(merged((b) => {
      b.box(0, 0, -0.3, 2.0, 0.7, 4.0, c);
      b.pyramid(0, 0, 1.7, 2.0, 1.0, 0.0001, c);
      b.gable(0, 0, 2.2, 1.0, 2.0, 0.7, c, Math.PI / 2);
      b.box(0, 0.7, -0.3, 1.8, 0.05, 3.8, '#e8e1d0');
      b.box(0, 0.7, 0.6, 1.4, 0.7, 0.1, '#a9cce3');
      b.box(0, 0.7, -2.0, 0.5, 0.6, 0.4, '#333');
    }));
    seats = [[-0.4, 0.75, 0], [0.4, 0.75, 0], [-0.4, 0.75, -1.1], [0.4, 0.75, -1.1]];
  } else if (type === 'bus' || type === 'truck') {
    const L = type === 'bus' ? 10 : 7.5;
    const col = type === 'bus' ? '#c0392b' : c;
    root.add(merged((b, gl) => {
      if (type === 'bus') {
        b.box(0, 0.4, 0, 2.5, 2.6, L, col, { topColor: '#e8e8e8' });
        for (let i = -4; i <= 3; i++) {
          b.box(-1.26, 1.6, i * 1.1, 0.03, 0.9, 0.9, '#a9cce3');
          b.box(1.26, 1.6, i * 1.1, 0.03, 0.9, 0.9, '#a9cce3');
        }
        b.box(0, 1.5, L / 2 + 0.01, 2.2, 1.2, 0.03, '#a9cce3');
        b.box(0, 0.4, 0, 2.52, 0.4, L + 0.02, '#f2f2f2');
      } else {
        b.box(0, 0.4, 2.6, 2.4, 2.1, 2.0, '#f39c12');
        b.box(0, 0.6, -1.0, 2.5, 2.4, 5.2, col);
        b.box(0, 1.6, 3.61, 2.0, 0.8, 0.03, '#a9cce3');
      }
      gl.box(-0.9, 0.8, L / 2 + 0.02, 0.35, 0.2, 0.04, '#fff7d6');
      gl.box(0.9, 0.8, L / 2 + 0.02, 0.35, 0.2, 0.04, '#fff7d6');
    }));
    const wz = L / 2 - 1.4;
    wheels.push(wheel(0.5, 0.3, -1.15, 0.5, wz), wheel(0.5, 0.3, 1.15, 0.5, wz), wheel(0.5, 0.3, -1.15, 0.5, -wz), wheel(0.5, 0.3, 1.15, 0.5, -wz));
  }
  if (flat && wheels.length) {
    // replace the spinning wheels with boxes merged into one extra mesh
    const wb = new Builder(false);
    for (const w of wheels) {
      const m = w.children[0];
      const r = m.geometry.parameters.radiusTop;
      const wd = m.geometry.parameters.height;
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
export function makeTrainCar(first, last) {
  return merged((b, gl) => {
    const L = 18.6;
    b.box(0, 0.6, 0, 3.0, 3.2, L, '#1a8a7a', { topColor: '#c7ccd1' });
    b.box(0, 0.6, 0, 3.02, 0.6, L + 0.02, '#f2c12e');
    for (let i = -3; i <= 3; i++) {
      b.box(-1.51, 2.0, i * 2.4, 0.03, 1.0, 1.6, '#bcd9ea');
      b.box(1.51, 2.0, i * 2.4, 0.03, 1.0, 1.6, '#bcd9ea');
    }
    for (const z of [-L / 4, L / 4]) {
      b.box(-1.52, 0.7, z, 0.03, 2.6, 1.4, '#2d3436');
      b.box(1.52, 0.7, z, 0.03, 2.6, 1.4, '#2d3436');
    }
    if (first) {
      b.box(0, 2.0, L / 2 + 0.01, 2.4, 1.0, 0.03, '#bcd9ea');
      gl.box(-0.9, 1.1, L / 2 + 0.03, 0.4, 0.25, 0.04, '#fff7d6');
      gl.box(0.9, 1.1, L / 2 + 0.03, 0.4, 0.25, 0.04, '#fff7d6');
    }
    if (last) gl.box(0, 1.1, -L / 2 - 0.03, 0.4, 0.25, 0.04, '#ff2b2b');
    b.box(0, 3.8, 0, 0.6, 0.6, 2, '#555');
    b.box(0, 0.2, L / 2 - 2.5, 2.2, 0.5, 2.5, '#2d3436');
    b.box(0, 0.2, -L / 2 + 2.5, 2.2, 0.5, 2.5, '#2d3436');
  });
}
