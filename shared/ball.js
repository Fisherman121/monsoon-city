// Football physics, shared by the server (authority) and clients (prediction
// and solo play). The pitch is on Lal Maidan.
import { FIELD, terrainHeight } from './world.js';

export const BALL_R = 0.8;
const G = 18;

export function newBall() {
  return { x: FIELD.x, y: terrainHeight(FIELD.x, FIELD.z) + BALL_R, z: FIELD.z, vx: 0, vy: 0, vz: 0, outT: 0 };
}

// Advances the ball. Returns 'left' or 'right' when a goal is scored, or
// 'out' when it has been out of the park long enough to reset.
export function stepBall(b, dt) {
  b.vy -= G * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
  const g = terrainHeight(b.x, b.z) + BALL_R;
  if (b.y < g) {
    b.y = g;
    if (b.vy < -2) b.vy = -b.vy * 0.55;
    else b.vy = 0;
    const f = Math.max(0, 1 - 0.9 * dt);
    b.vx *= f;
    b.vz *= f;
  } else {
    b.vx *= 1 - 0.05 * dt;
    b.vz *= 1 - 0.05 * dt;
  }
  const sp = Math.hypot(b.vx, b.vz);
  if (sp < 0.05) b.vx = b.vz = 0;
  // goals at each end
  const dz = Math.abs(b.z - FIELD.z);
  const ground = terrainHeight(FIELD.x, FIELD.z);
  if (dz < FIELD.goalW / 2 && b.y - ground < FIELD.goalH) {
    const gx = Math.abs(b.x - FIELD.x) - FIELD.half;
    if (gx > 0.5 && gx < 4) return b.x < FIELD.x ? 'left' : 'right';
  }
  // posts and back of the goals act as walls
  for (const side of [-1, 1]) {
    const gx = FIELD.x + side * FIELD.half;
    if (Math.abs(b.x - gx) < 3 && dz > FIELD.goalW / 2 - 0.3 && dz < FIELD.goalW / 2 + 0.6 && b.y - ground < FIELD.goalH + 0.5) {
      b.vz = -b.vz * 0.6;
      b.z = FIELD.z + Math.sign(b.z - FIELD.z) * (dz < FIELD.goalW / 2 ? FIELD.goalW / 2 - 0.35 : FIELD.goalW / 2 + 0.65);
    }
  }
  const far = Math.abs(b.x - FIELD.x) > 75 || Math.abs(b.z - FIELD.z) > 75;
  b.outT = far ? b.outT + dt : 0;
  if (b.outT > 6) return 'out';
  return null;
}

export function kickBall(b, vx, vy, vz) {
  const s = Math.hypot(vx, vy, vz);
  const k = s > 42 ? 42 / s : 1;
  b.vx = vx * k;
  b.vy = Math.max(b.vy, vy * k);
  b.vz = vz * k;
}
