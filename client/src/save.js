// Progress kept on the device (localStorage).
const KEY = 'monsoon-city-save-v1';

const DEFAULTS = {
  name: '',
  shirt: '#2e86de',
  money: 1500,
  owned: ['bicycle'],
  paint: {},
  finds: [], // collectible ids
  views: [], // viewpoint ids
  jumps: {}, // stunt id -> best distance
  explored: '', // base64 bitset of 48x48 chunks
  stats: { deliveries: 0, fares: 0, races: 0, rescues: 0, runs: 0, distance: 0, trainRides: 0 },
  best: {}, // race id -> best time
  outfit: 0,
  quality: 'auto',
  sens: 1,
  volume: 0.8,
  invertY: false,
  playerId: '',
};

export function loadSave() {
  let s = {};
  try {
    s = JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    s = {};
  }
  const out = { ...structuredClone(DEFAULTS), ...s };
  out.stats = { ...DEFAULTS.stats, ...(s.stats || {}) };
  if (!out.playerId) out.playerId = Math.random().toString(36).slice(2, 10);
  return out;
}

let timer = null;
export function saveGame(s, now = false) {
  const write = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      /* storage full or blocked: play on without saving */
    }
  };
  if (now) {
    clearTimeout(timer);
    write();
    return;
  }
  clearTimeout(timer);
  timer = setTimeout(write, 800);
}

// explored-chunk bitset helpers
export function exploredSet(save) {
  const bits = new Uint8Array(48 * 48 / 8);
  if (save.explored) {
    try {
      const raw = atob(save.explored);
      for (let i = 0; i < raw.length && i < bits.length; i++) bits[i] = raw.charCodeAt(i);
    } catch {
      /* ignore */
    }
  }
  return bits;
}
export function exploredStore(save, bits) {
  let s = '';
  for (const b of bits) s += String.fromCharCode(b);
  save.explored = btoa(s);
}
