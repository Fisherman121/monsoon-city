// Shared network constants.
export const PROTOCOL = 3;
export const VEH_CODES = ['', 'bicycle', 'scooter', 'auto', 'hatch', 'bike', 'jeep', 'boat', 'sports', 'train'];
export const ANIMS = ['idle', 'walk', 'run', 'jump', 'swim', 'climb', 'sit', 'ride', 'wave', 'glide', 'namaste', 'dance', 'sitg', 'down', 'punch', 'aim'];
export const SEND_HZ = 10;
export const WORLD_CAP = 40;
export const VIEW_RADIUS = 650;

export const ROUND_TYPES = {
  chor: { name: 'Chor Police', min: 2, desc: 'One player is the thief. Tag them to take the loot. Hold it longest to win.' },
  parcel: { name: 'Parcel Grab', min: 2, desc: 'Grab the glowing parcel and keep it. Bump the holder to steal it.' },
  race: { name: 'Splash Race', min: 1, desc: 'Hit every checkpoint first. Any vehicle goes.' },
  treasure: { name: 'Treasure Drop', min: 1, desc: 'A chest has landed somewhere. First one there takes it.' },
  mango: { name: 'Mango Rush', min: 1, desc: 'Ripe mangoes have fallen all over the streets. Grab the most.' },
  flood: { name: 'Flood Rush', min: 1, desc: 'People are stranded by the flood. Carry the most to the relief camp.' },
};

export const ROUND_TIMES = { announce: 15, live: 180, results: 12, gap: 75 };

// XP needed to reach each level: grows gently
export function levelFromXp(xp) {
  let lvl = 1;
  let need = 150;
  let total = 0;
  while (xp >= total + need && lvl < 100) {
    total += need;
    lvl++;
    need = Math.round(150 + lvl * 60 + lvl * lvl * 4);
  }
  return { level: lvl, into: xp - total, need };
}

export const RANKS = [
  [1, 'Rookie'], [5, 'Rider'], [10, 'Street Pro'], [15, 'Courier Ace'], [20, 'Road King'],
  [30, 'Storm Chaser'], [40, 'City Hero'], [55, 'Monsoon Legend'],
];
export function rankName(level) {
  let r = RANKS[0][1];
  for (const [l, n] of RANKS) if (level >= l) r = n;
  return r;
}

export function cleanName(s) {
  return String(s || '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, 16) || 'Rider';
}

export function cleanText(s) {
  return String(s || '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 120);
}

// Monday 00:00 UTC of the current week, as a week id
export function weekId(ms) {
  const d = new Date(ms);
  const day = (d.getUTCDay() + 6) % 7;
  const monday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day);
  return new Date(monday).toISOString().slice(0, 10);
}
