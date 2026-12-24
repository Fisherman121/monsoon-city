// Shared clock for time of day, weather and floods.
// Everything is a pure function of the shared time, so every player sees the
// same rain at the same moment without the server sending weather updates.

import { hash01, smoothstep, clamp } from './noise.js';

export const DAY_SECONDS = 32 * 60; // one in-game day lasts 32 real minutes
export const CYCLE_SECONDS = 18 * 60; // one weather spell
export const MAX_FLOOD = 1.75;

// 0..1 through the day, 0.25 = 6 AM, 0.5 = noon
export function dayPhase(ms) {
  const s = ms / 1000;
  return (((s / DAY_SECONDS + 0.32) % 1) + 1) % 1;
}

export function clockText(ms) {
  const p = dayPhase(ms);
  const mins = Math.floor(p * 24 * 60);
  let h = Math.floor(mins / 60);
  const m = mins % 60;
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12;
  if (h === 0) h = 12;
  return `${h}:${String(m).padStart(2, '0')} ${ap}`;
}

// sun height: 1 at noon, -1 at midnight
export function sunHeight(ms) {
  return -Math.cos(dayPhase(ms) * Math.PI * 2);
}

const KINDS = ['clear', 'cloudy', 'drizzle', 'storm'];

export function weatherKind(cycle) {
  const r = hash01(cycle, 77, 5);
  if (r < 0.26) return 'clear';
  if (r < 0.48) return 'cloudy';
  if (r < 0.7) return 'drizzle';
  return 'storm';
}

// Full weather picture at a moment.
export function weatherAt(ms) {
  const s = ms / 1000;
  const cycle = Math.floor(s / CYCLE_SECONDS);
  const p = (s / CYCLE_SECONDS) - cycle;
  const kind = weatherKind(cycle);
  const next = weatherKind(cycle + 1);
  let rain = 0;
  let cloud = 0;
  let flood = 0;
  const env = smoothstep(0.06, 0.22, p) * (1 - smoothstep(0.72, 0.9, p));
  if (kind === 'clear') cloud = 0.12;
  else if (kind === 'cloudy') cloud = 0.25 + 0.45 * env;
  else if (kind === 'drizzle') {
    cloud = 0.35 + 0.4 * env;
    rain = 0.35 * env;
  } else {
    cloud = 0.45 + 0.55 * env;
    rain = env * (0.75 + 0.25 * Math.sin(p * 40) ** 2);
    flood = MAX_FLOOD * smoothstep(0.24, 0.55, p) * (1 - smoothstep(0.74, 0.97, p));
  }
  // blend toward the next spell's clouds at the end
  if (p > 0.9 && next !== 'clear') cloud = Math.max(cloud, 0.3 * smoothstep(0.9, 1, p));
  const tide = 0.25 * Math.sin((s / 600) * Math.PI * 2);
  const wind = hash01(cycle, 9, 9) * Math.PI * 2;
  return {
    kind,
    next,
    phase: p,
    rain: clamp(rain, 0, 1),
    cloud: clamp(cloud, 0, 1),
    flood,
    water: tide + flood,
    wind,
    windStrength: 0.2 + rain * 0.8,
    // seconds until the next spell starts
    nextIn: (1 - p) * CYCLE_SECONDS,
    storm: kind === 'storm' && env > 0.4,
  };
}

// Lightning flashes during a storm: returns 0..1 flash brightness.
export function lightningAt(ms) {
  const w = weatherAt(ms);
  if (w.kind !== 'storm' || w.rain < 0.6) return 0;
  const slot = Math.floor(ms / 7000);
  const r = hash01(slot, 31, 7);
  if (r > 0.45) return 0;
  const start = slot * 7000 + hash01(slot, 3, 1) * 5000;
  const dt = ms - start;
  if (dt < 0 || dt > 600) return 0;
  return dt < 90 ? 1 : dt < 180 ? 0.2 : dt < 260 ? 0.8 : Math.max(0, 1 - (dt - 260) / 340) * 0.5;
}

export { KINDS };
