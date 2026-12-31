// Monsoon City: boot, game loop, player and vehicles.
import './compat.js';
import * as THREE from 'three';
import {
  SPAWN, HALF, NCH, chunkOf, chunkInfo, genChunk, groundHeight, nearestRoadPoint, roadAt, terrainHeight,
  DISTRICTS, LANDMARKS, lineCoord, roadPos, coastX, hash01, CHUNK, chunkMin, buildingsNear,
} from '../../shared/world.js';
import { weatherAt } from '../../shared/weather.js';
import { ChunkManager } from './chunks.js';
import { Environment } from './env.js';
import { FollowCam } from './camera.js';
import { Input } from './input.js';
import { UI, el } from './ui.js';
import { MapImage } from './mapdraw.js';
import { makePerson, animatePerson, makeVehicle, VEHICLES, VEHICLE_ORDER, PAINTS, SKIN_TONES, HAIR } from './models.js';
import { Walker, Vehicle, support, wrapAngle } from './physics.js';
import { loadSave, saveGame, exploredSet, exploredStore } from './save.js';
import { makeBlob } from './textures.js';
import { Trains } from './trains.js';
import { Traffic } from './traffic.js';
import { Net } from './net.js';
import { Sound } from './audio.js';
import { Activities } from './activities.js';
import { VIEWPOINTS, STUNTS } from '../../shared/places.js';
import { Football } from './football.js';
import { Effects } from './effects.js';
import { CityLife } from './life.js';
import { Stories } from './stories.js';
import { capturePhoto } from './photo.js';
import { Fireworks } from './fireworks.js';
import { Crossings } from './crossings.js';
import { SkyLife } from './skylife.js';
import { enterFullscreen, exitFullscreen, fsSupported, isFullscreen, keepFullscreen, standalone } from './fullscreen.js';
import { Pigeons } from './pigeons.js';
import { Badges } from './badges.js';
import { Police } from './police.js';
import { Waterfall, FALLS } from './waterfall.js';
import { SeaLife } from './sealife.js';
import { Puddles } from './puddles.js';
import { Business } from './business.js';
import { LampLight } from './lamplight.js';
import { Chase } from './chase.js';
import { KiteFly } from './kitefly.js';
import { Combat } from './combat.js';
import { setButton } from './icons.js';
import { startTitleScene } from './titlescene.js';

const $ = (id) => document.getElementById(id);

// ------------------------------------------------------------------ quality
function pickQuality(choice) {
  const touch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const mem = navigator.deviceMemory || 4;
  const cores = navigator.hardwareConcurrency || 4;
  let q = choice;
  if (q === 'auto') q = touch ? (mem >= 6 && cores >= 8 ? 'medium' : 'low') : 'high';
  const dpr = window.devicePixelRatio || 1;
  const P = {
    low: { name: 'low', near: 2, far: 4, groundTex: 128, terrainSeg: 12, maxPR: Math.min(dpr, 1), minPR: 0.55, rainDrops: 1400, aniso: 1, aa: false, traffic: 13, peds: 14, shadows: 0 },
    medium: { name: 'medium', near: 3, far: 5, groundTex: 256, terrainSeg: 16, maxPR: Math.min(dpr, 1.35), minPR: 0.65, rainDrops: 2600, aniso: 2, aa: false, traffic: 20, peds: 24, shadows: 1024 },
    high: { name: 'high', near: 3, far: 7, groundTex: 256, terrainSeg: 20, maxPR: Math.min(dpr, 2), minPR: 0.75, rainDrops: 4500, aniso: 4, aa: true, traffic: 30, peds: 38, shadows: 2048 },
  };
  return P[q];
}

// Solid, lit meshes cast sun shadows; glows, glass-like effects, water,
// sky and the ground itself don't.
function tagShadows(root) {
  root.traverse((o) => {
    if (!o.isMesh || o.userData.shadowTagged) return;
    o.userData.shadowTagged = true;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    const solid = m && !m.transparent && !m.isMeshBasicMaterial && !m.isShaderMaterial && !m.isPointsMaterial;
    o.castShadow = solid && !o.userData.noCast;
    o.receiveShadow = !!(m && (m.isMeshLambertMaterial || m.isMeshPhongMaterial || m.isMeshStandardMaterial)) && !o.userData.noReceive;
  });
}

// ------------------------------------------------------------------ game
class Game {
  constructor() {
    this.save = loadSave();
    this.canvas = $('game');
    this.input = new Input(this.canvas, $('touch'));
    if (this.input.touch) document.body.classList.add('touch');
    for (const [id, icon, label] of [['tb-jump', 'jump', 'Jump'], ['tb-enter', 'enter', 'Get in'], ['tb-sprint', 'run', 'Run'], ['tb-horn', 'horn', 'Horn'], ['tb-attack', 'fist', 'Hit'], ['tb-phone', 'phone', 'Phone'], ['tb-chat', 'chat', 'Chat'], ['tb-wave', 'wave', 'Emote'], ['tb-cam', 'cam', 'View']]) setButton($(id), icon, label);
    // emote picker under the top buttons
    const EMOTES = { wave: ['wave', 'Wave'], namaste: ['namaste', 'Namaste'], dance: ['dance', 'Dance'], sitg: ['sit', 'Sit'] };
    for (const b of document.querySelectorAll('#emotes [data-emote]')) {
      const k = b.dataset.emote;
      setButton(b, EMOTES[k][0], EMOTES[k][1]);
      const pick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        $('emotes').classList.add('hidden');
        this.doEmote(k);
      };
      b.addEventListener('touchstart', pick, { passive: false });
      b.addEventListener('mousedown', pick);
    }
    this.clock = new THREE.Clock();
    this.timeOffset = 0; // server time - local time
    this.vehicles = [];
    this.focus = { x: SPAWN.x, y: 0, z: SPAWN.z };
    this.playerFacing = 0;
    this.explored = exploredSet(this.save);
    this.mapLabels = [];
    this.mapPins = [];
    this.setupTitle();
  }

  now() {
    return Date.now() + this.timeOffset;
  }

  // ---------------------------------------------------------------- title
  setupTitle() {
    const s = this.save;
    const name = $('name');
    name.value = s.name || 'Rider' + Math.floor(100 + Math.random() * 900);
    const sw = $('shirts');
    const colors = ['#2e86de', '#e74c3c', '#27ae60', '#f39c12', '#8e44ad', '#16a085', '#e84393', '#f1c40f', '#ecf0f1', '#2d3436'];
    for (const c of colors) {
      const b = el('button', { class: 'swatch' + (c === s.shirt ? ' on' : ''), style: `background:${c}`, title: c });
      b.addEventListener('click', () => {
        s.shirt = c;
        sw.querySelectorAll('.swatch').forEach((x) => x.classList.toggle('on', x === b));
      });
      sw.appendChild(b);
    }
    $('quality').value = s.quality || 'auto';
    const seg = $('qseg');
    const markQ = () => seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.q === $('quality').value));
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      $('quality').value = b.dataset.q;
      markQ();
    });
    markQ();
    $('howbtn').addEventListener('click', () => $('howto').classList.remove('hidden'));
    // what's new: opens by itself once per update
    const NEW_ID = 'dec25';
    $('newbtn').addEventListener('click', () => $('whatsnew').classList.remove('hidden'));
    $('newclose').addEventListener('click', () => $('whatsnew').classList.add('hidden'));
    $('whatsnew').addEventListener('click', (e) => {
      if (e.target.id === 'whatsnew') $('whatsnew').classList.add('hidden');
    });
    try {
      if (localStorage.getItem('monsoon-city-new') !== NEW_ID && localStorage.getItem('monsoon-city-save-v1')) $('whatsnew').classList.remove('hidden');
      localStorage.setItem('monsoon-city-new', NEW_ID);
    } catch {
      /* private mode */
    }
    $('howclose').addEventListener('click', () => $('howto').classList.add('hidden'));
    $('howto').addEventListener('click', (e) => {
      if (e.target.id === 'howto') $('howto').classList.add('hidden');
    });
    try {
      this.stopTitle = startTitleScene($('titlebg'));
    } catch (e) {
      console.warn(e);
    }
    // start connecting early so the first round is quick
    this.net = new Net(this);
    this.net.connect();
    // phones go full screen from the Play tap (browsers only allow it from a tap)
    const wantFs = () => this.input.touch && this.save.fullscreen !== false;
    $('play').addEventListener('click', () => {
      if (wantFs()) enterFullscreen();
      this.start();
    });
    keepFullscreen(() => wantFs() && this.started);
    name.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.start();
    });
  }

  async start() {
    if (this.started) return;
    this.started = true;
    const s = this.save;
    s.name = ($('name').value || '').trim().slice(0, 16) || 'Rider';
    s.quality = $('quality').value;
    saveGame(s, true);
    $('title').classList.add('hidden');
    if (this.stopTitle) this.stopTitle();
    $('loading').classList.remove('hidden');
    // sound must start inside the tap that pressed Play
    this.sound = new Sound(this);
    this.sound.unlock();
    this.sound.setMusic(this.save.music !== false);
    // shop signs are painted with the display font, so wait for it briefly
    try {
      await Promise.race([document.fonts.load('28px Bungee'), new Promise((r) => setTimeout(r, 1500))]);
    } catch {
      /* signs fall back to Impact */
    }
    await new Promise((r) => setTimeout(r, 30));
    try {
      this.init();
      // greetings only once the city is actually running
      setTimeout(() => this.activities && this.activities.visitStreak(), 6000);
      setTimeout(() => this.business && this.business.greet(), 9000);
      setTimeout(() => this.business && this.business.placeStall(), 1200);
    } catch (e) {
      console.error(e);
      const webgl = /WebGL|context/i.test(String(e && e.message));
      $('loadtext').textContent = webgl
        ? 'Your browser could not start 3D graphics (WebGL). Try Chrome or Firefox, or turn on hardware acceleration in your browser settings.'
        : 'Something went wrong while building the city: ' + (e && e.message ? e.message : e);
      document.querySelector('#loading .loadbar').style.display = 'none';
    }
  }

  init() {
    const q = (this.quality = pickQuality(this.save.quality || 'auto'));
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: q.aa, powerPreference: 'high-performance' });
    this.pr = q.maxPR;
    this.renderer.setPixelRatio(this.pr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // filmic tone mapping keeps bright sun and lamp-lit nights from
    // clipping to flat colour
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    if (q.shadows) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.3, q.far * 128 + 2600);
    window.addEventListener('resize', () => this.resize());
    this.chunks = new ChunkManager(this.scene, q);
    this.env = new Environment(this.scene, q);
    this.cam = new FollowCam(this.camera);
    this.resize();
    this.ui = new UI(this);
    // tap the small map to open the big one
    const openFromMini = (x, y) => {
      const mm = $('minimap');
      if (!mm || this.ui.mapOpen || this.ui.phoneOpen) return false;
      const r = mm.getBoundingClientRect();
      if (Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2)) > r.width / 2 + 6) return false;
      this.ui.toggleMap(true);
      return true;
    };
    window.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0];
      if (t && openFromMini(t.clientX, t.clientY)) {
        e.stopPropagation();
        e.preventDefault();
      }
    }, { capture: true, passive: false });
    window.addEventListener('mousedown', (e) => {
      if (openFromMini(e.clientX, e.clientY)) e.stopPropagation();
    }, { capture: true });
    this.mapImg = new MapImage(q.name === 'low' ? 1024 : 2048);
    this.blobTex = makeBlob();
    this.viewpointCount = VIEWPOINTS.length;
    this.landChunks = 0;
    for (let i = 0; i < NCH; i++) for (let j = 0; j < NCH; j++) if (chunkInfo(i, j).land) this.landChunks++;
    for (const d of DISTRICTS) {
      if (!this.mapLabels.find((l) => l.name === d.name)) this.mapLabels.push({ name: d.name, x: d.x, z: d.z });
    }
    this.mapLabels.push({ name: 'Kinara Beach', x: coastX(-500) + 60, z: -500, color: '#ffe7b0' });
    for (const L of Object.values(LANDMARKS)) this.mapPins.push({ x: L.x, z: L.z, color: '#e5584f', label: L.name });
    for (const st of STUNTS) this.mapPins.push({ x: st.x, z: st.z, color: '#ffc928', label: 'Stunt ramp' });

    // player
    const s = this.save;
    const seed = Math.floor(hash01(s.playerId.length, s.playerId.charCodeAt(0) || 1) * 1000);
    this.person = makePerson({ shirt: s.shirt, skin: SKIN_TONES[seed % SKIN_TONES.length], hair: HAIR[seed % HAIR.length], umbrella: '#1b1b1b', hat: s.hat || 0 });
    this.scene.add(this.person);
    this.shadow = this.makeShadow(1.2);
    const start = this.findSpawn();
    this.walker = new Walker(start.x, groundHeight(start.x, start.z), start.z);
    this.cam.yaw = start.yaw || 0;
    this.focus = this.walker.pos;
    this.combat = new Combat(this);
    this.driving = null; // vehicle entity
    this.riding = null; // passenger of a remote player / train

    this.trains = new Trains(this);
    this.traffic = new Traffic(this);
    this.life = new CityLife(this);
    this.activities = new Activities(this);
    this.activities.homeMarker();
    this.stories = new Stories(this);
    this.football = new Football(this);
    this.effects = new Effects(this);
    this.fireworks = new Fireworks(this);
    this.crossings = new Crossings(this);
    this.skylife = new SkyLife(this);
    this.pigeons = new Pigeons(this);
    this.badges = new Badges(this);
    this.police = new Police(this);
    this.waterfall = new Waterfall(this);
    this.sealife = new SeaLife(this);
    this.puddles = new Puddles(this);
    this.business = new Business(this);
    this.lamplight = new LampLight(this);
    this.chase = new Chase(this);
    this.kitefly = new KiteFly(this);
    this.activities.rebuildPerson();
    this.ui.money(s.money);
    this.setupPhone();

    // pre-build the streets right around the spawn point; the rest streams in
    this.chunks.update(start.x, start.z);
    let guard = 0;
    while (this.chunks.queue.length && this.chunks.queue[0].level === 2 && guard++ < 30) this.chunks.pump(1000);
    this.mapImg.pump(40);

    $('loading').classList.add('hidden');
    $('hud').classList.remove('hidden');
    if (this.input.touch) $('touch').classList.remove('hidden');
    this.input.wantLock = !this.input.touch;
    this.net.join();
    this.ui.toast(`Welcome to Monsoon City, ${s.name}!`, 'good', 4500);
    if (!this.input.touch) this.ui.toast('Click the game to look around with the mouse. P opens your phone.', '', 6000);
    else this.ui.toast('Left thumb to move, swipe right side to look. Phone button for jobs and vehicles.', '', 6000);
    this.lastFrame = performance.now();
    this.frameTimes = [];
    this.renderer.setAnimationLoop(() => this.frame());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) saveGame(this.save, true);
    });
    window.addEventListener('beforeunload', () => saveGame(this.save, true));
  }

  findSpawn(market = false) {
    // your own front door, if you rent a room
    if (this.save.home && !market) {
      const d = Activities.prototype.homeDoor.call({ game: this });
      if (d) return d;
    }
    // start in the open market square, looking across it
    // (clear of stalls, so the first prompt isn't "Buy a snack")
    const props = genChunk(chunkOf(SPAWN.x), chunkOf(SPAWN.z)).props;
    const clear = (x, z) => !props.some((pr) => (pr.t === 'stall' || pr.t === 'busstop' || pr.t === 'atm' || pr.t === 'shrine') && Math.hypot(pr.x - x, pr.z - z) < 4.5);
    for (const strict of [true, false]) {
      for (let r = 0; r < 40; r += 3) {
        const x = SPAWN.x + r, z = SPAWN.z + 9;
        const hit = { x, y: groundHeight(x, z), z };
        if (support(x, z, hit.y + 0.5) - hit.y < 0.3 && (!strict || clear(x, z))) return { x, z, yaw: Math.PI };
      }
    }
    return { x: SPAWN.x, z: SPAWN.z, yaw: Math.PI };
  }

  makeShadow(size) {
    // one geometry and material for every blob shadow, scaled per object
    if (!this.shadowGeo) {
      this.shadowGeo = new THREE.PlaneGeometry(1, 1);
      this.shadowGeo.userData.shared = true;
      this.shadowMat = new THREE.MeshBasicMaterial({ map: this.blobTex, transparent: true, depthWrite: false });
    }
    const m = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    m.scale.set(size, size, 1);
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = 2;
    this.scene.add(m);
    return m;
  }

  doEmote(kind) {
    if (this.driving || this.riding) return;
    this.emoteKind = kind;
    this.emoteT = kind === 'wave' ? 2 : kind === 'namaste' ? 2.4 : 60;
    if (kind === 'wave') this.net.emote('wave');
    if (kind === 'wave' || kind === 'namaste') {
      this.life.onPlayerWave(this.focus);
      this.traffic.onPlayerWave(this.focus);
    } else if (kind === 'dance') this.life.onPlayerDance(this.focus);
    // answering another player who just greeted you nearby
    const f = this.focus;
    for (const p of this.net.players.values()) {
      if (p.veh || Math.hypot(p.x - f.x, p.z - f.z) > 7) continue;
      const theirs = p.emoteT > 0 ? 'wave' : p.anim;
      const recent = p.greetAt && performance.now() - p.greetAt < 6000;
      if (!recent && theirs !== kind) continue;
      this.greeted = this.greeted || new Map();
      if ((this.greeted.get(p.id) || 0) > performance.now()) continue;
      this.greeted.set(p.id, performance.now() + 60000);
      const what = kind === 'dance' ? `You and ${p.name} danced together` : kind === 'namaste' ? `You and ${p.name} exchanged a namaste` : `You and ${p.name} waved to each other`;
      this.ui.toast(what, 'good', 3500);
      this.activities.xp(25, 'Friendly');
      this.save.stats = this.save.stats || {};
      this.save.stats.greets = (this.save.stats.greets || 0) + 1;
      break;
    }
  }

  // another player started a wave, namaste or dance close by
  onRemoteGreet(p) {
    if (this.driving || this.riding) return;
    const f = this.focus;
    if (Math.hypot(p.x - f.x, p.z - f.z) > 7) return;
    p.greetAt = performance.now();
    if ((this.greeted && this.greeted.get(p.id)) > performance.now()) return;
    const word = p.anim === 'dance' ? 'is dancing next to you' : p.anim === 'namaste' ? 'greets you with a namaste' : 'waves at you';
    const how = matchMedia('(pointer: coarse)').matches ? 'tap Emote' : 'press 1 to 4';
    this.ui.toast(`${p.name} ${word}. ${how[0].toUpperCase() + how.slice(1)} to answer.`, '', 4000);
  }

  resize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    // upright phones see more around them with a wider vertical view
    if (this.cam) this.cam.baseFov = this.camera.aspect < 1 ? 62 + Math.min(22, (1 - this.camera.aspect) * 40) : 62;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  releasePointer() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  // ---------------------------------------------------------------- vehicles
  spawnVehicle(type, x, z, yaw, opts = {}) {
    const paint = opts.paint || this.save.paint[type] || PAINTS[Math.floor(hash01(Math.floor(x), Math.floor(z)) * PAINTS.length)];
    const v = new Vehicle(type, x, z, yaw);
    // your own vehicles carry the mechanic's upgrades
    const tune = (opts.kind === 'owned' && this.save.tune && this.save.tune[type]) || null;
    if (tune) {
      const b = VEHICLES[type];
      v.spec = { ...b, max: b.max * (1 + 0.06 * (tune.eng || 0)), accel: b.accel * (1 + 0.1 * (tune.eng || 0)), grip: b.grip * (1 + 0.08 * (tune.grip || 0)), turn: b.turn * (1 + 0.03 * (tune.grip || 0)) };
      v.turboDrain = 0.28 * (1 - 0.15 * (tune.turbo || 0));
    }
    const ground = support(x, z, groundHeight(x, z) + 1);
    v.pos.y = VEHICLES[type].boat ? Math.max(ground, this.env.state.water - 0.15) : ground;
    // parked vehicles are drawn cheaply (wheels baked in) until someone gets in
    const flat = (opts.kind || 'parked') === 'parked';
    const mesh = makeVehicle(type, paint, { flat });
    this.scene.add(mesh);
    const ent = { flat, veh: v, mesh, type, paint, kind: opts.kind || 'parked', id: opts.id || 'v' + Math.random().toString(36).slice(2, 8), key: opts.key, shadow: this.makeShadow(Math.max(2, VEHICLES[type].len * 1.2)) };
    this.vehicles.push(ent);
    this.syncVehicleMesh(ent, 0);
    return ent;
  }

  removeVehicle(ent) {
    this.scene.remove(ent.mesh);
    this.scene.remove(ent.shadow);
    ent.mesh.traverse((o) => o.geometry && !o.geometry.userData.shared && o.geometry.dispose());
    ent.shadow.geometry.dispose();
    this.vehicles = this.vehicles.filter((v) => v !== ent);
  }

  syncVehicleMesh(ent, dt) {
    const v = ent.veh;
    const m = ent.mesh;
    m.position.set(v.pos.x, v.pos.y, v.pos.z);
    m.rotation.set(v.pitch, v.yaw, v.roll + v.lean, 'YXZ');
    const u = m.userData;
    for (let i = 0; i < u.wheels.length; i++) u.wheels[i].rotation.x = v.wheelSpin;
    if (u.wheels.length && dt) {
      // front wheels steer
      const front = u.type === 'auto' ? [0] : u.wheels.length === 4 ? [0, 1] : [0];
      for (const i of front) u.wheels[i].rotation.y = v.steerVis * 0.45;
    }
    const lights = m.getObjectByName('lights');
    if (lights) lights.visible = this.env.night > 0.3 || ent === this.driving;
    const g = support(v.pos.x, v.pos.z, v.pos.y + 0.5, 1.2);
    ent.shadow.position.set(v.pos.x, Math.max(g, this.env.state.water) + 0.06, v.pos.z);
    ent.shadow.rotation.z = v.yaw;
    ent.shadow.visible = v.pos.y - g < 12;
  }

  // parked vehicles near the player, the same for everyone
  updateParked() {
    const cx = chunkOf(this.focus.x), cz = chunkOf(this.focus.z);
    const want = new Set();
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const a = cx + i, b = cz + j;
        if (a < 0 || b < 0 || a >= NCH || b >= NCH) continue;
        for (const spot of parkedSpots(a, b)) want.add(spot.key);
        for (const spot of parkedSpots(a, b)) {
          if (!this.vehicles.find((v) => v.key === spot.key) && !this.takenKeys?.has(spot.key)) {
            this.spawnVehicle(spot.type, spot.x, spot.z, spot.yaw, { key: spot.key });
          }
        }
      }
    for (const v of [...this.vehicles]) {
      if (v.kind !== 'parked' || v === this.driving) continue;
      const d = Math.hypot(v.veh.pos.x - this.focus.x, v.veh.pos.z - this.focus.z);
      if (d > 300 && (!v.key || !want.has(v.key))) this.removeVehicle(v);
    }
  }

  summon(type) {
    if (!this.save.owned.includes(type)) return;
    const p = this.focus;
    const spec = VEHICLES[type];
    let spot = null;
    if (spec.boat) {
      // find water close by
      const w = this.env.state.water;
      for (let r = 6; r < 260 && !spot; r += 8)
        for (let a = 0; a < 16 && !spot; a++) {
          const x = p.x + Math.cos((a / 16) * Math.PI * 2) * r;
          const z = p.z + Math.sin((a / 16) * Math.PI * 2) * r;
          if (w - terrainHeight(x, z) > 1.2) spot = { x, z, yaw: Math.atan2(x - p.x, z - p.z) };
        }
      if (!spot) {
        this.ui.toast('No water nearby for the boat. Try the beach, the creek or a flooded street.', 'warn');
        return;
      }
    } else {
      const rp = nearestRoadPoint(p.x, p.z);
      if (rp && Math.hypot(rp.x - p.x, rp.z - p.z) < 60) {
        const side = rp.axis === 'v' ? Math.sign(p.x - rp.x) || 1 : Math.sign(p.z - rp.z) || 1;
        spot = {
          x: rp.axis === 'v' ? rp.x + side * 3 : p.x,
          z: rp.axis === 'h' ? rp.z + side * 3 : p.z,
          yaw: rp.axis === 'v' ? (side > 0 ? 0 : Math.PI) : side > 0 ? -Math.PI / 2 : Math.PI / 2,
        };
      } else {
        const fx = Math.sin(this.cam.yaw), fz = Math.cos(this.cam.yaw);
        spot = { x: p.x + fx * 4, z: p.z + fz * 4, yaw: this.cam.yaw };
      }
    }
    // one summoned vehicle at a time
    for (const v of [...this.vehicles]) if (v.kind === 'owned' && v !== this.driving) this.removeVehicle(v);
    const ent = this.spawnVehicle(type, spot.x, spot.z, spot.yaw, { kind: 'owned', paint: this.save.paint[type] });
    this.sound.play('summon');
    this.ui.toast(`${spec.name} is here.`, 'good');
    this.ui.markers = this.ui.markers.filter((m) => m.kind !== 'myveh');
    void ent;
  }

  nearestVehicle(maxD = 3.6) {
    let best = null, bd = maxD;
    for (const v of this.vehicles) {
      if (v === this.driving) continue;
      const d = Math.hypot(v.veh.pos.x - this.focus.x, v.veh.pos.z - this.focus.z) - VEHICLES[v.type].len * 0.3;
      if (d < bd && Math.abs(v.veh.pos.y - this.focus.y) < 2.5) {
        bd = d;
        best = v;
      }
    }
    return best;
  }

  enterVehicle(ent) {
    this.emoteT = 0;
    $('emotes').classList.add('hidden');
    if (ent.flat) {
      // swap in the full model with turning wheels
      const full = makeVehicle(ent.type, ent.paint);
      this.scene.remove(ent.mesh);
      ent.mesh.traverse((o) => o.geometry && !o.geometry.userData.shared && o.geometry.dispose());
      ent.mesh = full;
      ent.flat = false;
      this.scene.add(full);
      this.syncVehicleMesh(ent, 0);
    }
    this.driving = ent;
    if (ent.kind === 'parked') {
      ent.kind = 'world';
      this.takenKeys = this.takenKeys || new Set();
      if (ent.key) this.takenKeys.add(ent.key);
    }
    this.focus = ent.veh.pos;
    this.sound.play('door');
    this.sound.engineOn(ent.type);
    const u = ent.mesh.userData;
    const seat = u.seats[0];
    ent.mesh.userData.root.add(this.person);
    this.person.position.set(seat[0], seat[1] - (u.rider === 'ride' ? 0.55 : 0.85), seat[2]);
    this.person.rotation.set(0, 0, 0);
    this.person.visible = ent.type !== 'boat' || true;
    if (ent.type === 'hatch' || ent.type === 'sports' || ent.type === 'jeep') this.person.scale.setScalar(0.92);
    this.activities.onEnter(ent);
  }

  exitVehicle(force = false) {
    const ent = this.driving;
    if (!ent) return;
    const v = ent.veh;
    if (!force && Math.abs(v.speed) > 9 && !VEHICLES[ent.type].boat) {
      // bail out at speed: tumble
      this.walker.stumble = 0.8;
    }
    ent.mesh.userData.root.remove(this.person);
    this.scene.add(this.person);
    this.person.scale.setScalar(1);
    const side = VEHICLES[ent.type].wid / 2 + 0.9;
    const lx = Math.cos(v.yaw) * side, lz = -Math.sin(v.yaw) * side;
    const x = v.pos.x + lx, z = v.pos.z + lz;
    this.walker.pos.x = x;
    this.walker.pos.z = z;
    this.walker.pos.y = Math.max(support(x, z, v.pos.y + 1), v.pos.y);
    this.walker.vel = { x: v.vx * 0.3, y: 2, z: v.vz * 0.3 };
    this.walker.yaw = v.yaw;
    this.focus = this.walker.pos;
    this.driving = null;
    this.sound.engineOff();
    this.sound.play('door');
    this.activities.onExit(ent);
  }

  // ---------------------------------------------------------------- frame
  frame() {
    const nowP = performance.now();
    let dt = (nowP - this.lastFrame) / 1000;
    this.lastFrame = nowP;
    if (dt > 0.1) dt = 0.1;
    this.adaptResolution(dt);
    const t = this.now();
    this.input.sprintToggles = !this.driving && !this.riding;
    const { look, zoom } = this.input.poll();
    if (this.save.invertY) look.dy = -look.dy;
    look.dx *= this.save.sens;
    look.dy *= this.save.sens;
    const act = this.input.act;
    const ui = this.ui;
    const menuOpen = ui.phoneOpen || ui.mapOpen;

    // menus
    if (act.phone) ui.togglePhone();
    if (act.map) ui.toggleMap();
    if (act.escape) {
      ui.togglePhone(false);
      ui.toggleMap(false);
    }
    if (act.chat && !menuOpen) ui.openChat();
    if (act.cam) this.cam.far = this.cam.far ? 0 : 1;

    const weather = this.env.update(t, this.camera.position, dt);
    const water = weather.water;
    const inp = menuOpen ? { move: { x: 0, y: 0 }, act: {}, sprint: false } : this.input;

    // --- player / vehicle simulation
    if (this.riding) {
      this.riding.update(dt, inp);
    } else if (this.driving) {
      const ent = this.driving;
      const ctl = {
        throttle: inp.move.y + (this.input.gas || 0) - (this.input.brake || 0),
        steer: inp.move.x,
        handbrake: !menuOpen && this.input.jumpHeld,
        boost: inp.sprint,
      };
      ctl.throttle = Math.max(-1, Math.min(1, ctl.throttle));
      ent.veh.update(dt, ctl, water, this.dynamicObstacles(ent));
      if (ent.veh.impact > 0.15) {
        this.cam.shake = ent.veh.impact * 0.6;
        this.sound.play('crash', ent.veh.impact);
        if (ent.veh.hitOther && ent.veh.hitOther.onHit) ent.veh.hitOther.onHit(ent.veh);
        const ob = ent.veh.hitObstacle;
        if (ob && ob.kind === 'stall' && ent.veh.hitSpeed > 5 && !(ob.cool > performance.now())) {
          ob.cool = performance.now() + 20000;
          this.activities.onKnockStall(ob.x, ob.z);
        }
        ent.veh.impact = 0;
      }
      // spray from puddles and flooded streets
      const v = ent.veh;
      if (!v.airborne && Math.abs(v.speed) > 7 && (weather.rain > 0.4 || v.inWater > 0.1) && Math.random() < dt * (v.inWater > 0.1 ? 14 : 5)) {
        const bx = v.pos.x - Math.sin(v.yaw) * v.spec.len * 0.45, bz = v.pos.z - Math.cos(v.yaw) * v.spec.len * 0.45;
        this.effects.splash(bx, v.pos.y + 0.2, bz, v.inWater > 0.1 ? 6 : 3);
      }
      if (ent.veh.landed > 0.5) {
        this.activities.onLand(ent.veh.landed);
        ent.veh.landed = 0;
      }
      if (act.horn) this.honk();
      if (act.reset) this.resetVehicle(ent);
      if (act.enter) this.exitVehicle();
      animatePerson(this.person, ent.mesh.userData.rider || 'sit', 0, dt);
      this.playerFacing = ent.veh.yaw;
      this.sound.engine(ent.veh, dt);
    } else {
      const w = this.walker;
      // batting at gully cricket: stand at the crease, Jump or Use swings
      const bat = this.life.batting;
      if (bat) {
        const mv = Math.hypot(inp.move.x, inp.move.y);
        if (mv > 0.6) bat.leaveT = (bat.leaveT || 0) + dt;
        else bat.leaveT = 0;
        if (bat.leaveT > 0.35) this.life.endBatting();
      }
      if (this.kitefly.update(dt, inp, act)) {
        w.vel.x = w.vel.z = 0;
        const ky = w.yaw;
        w.update(dt, { move: { x: 0, y: 0 }, act: {}, sprint: false }, this.cam.yaw, water, this.walkObstacles());
        w.yaw = ky;
      } else if (this.life.batting) {
        const cr = this.life.crease();
        w.pos.x = cr.x;
        w.pos.z = cr.z;
        w.vel.x = w.vel.z = 0;
        w.yaw = cr.yaw;
        if (act.jump || act.enter) this.life.swing();
        w.update(dt, { move: { x: 0, y: 0 }, act: {}, sprint: false }, this.cam.yaw, water, this.walkObstacles());
        w.yaw = cr.yaw;
      } else if (this.combat.down) {
        // knocked down: lie still until you get back up
        w.update(dt, { move: { x: 0, y: 0 }, act: {}, sprint: false }, this.cam.yaw, water, this.walkObstacles());
      } else w.update(dt, inp, this.cam.yaw, water, this.walkObstacles());
      this.person.position.set(w.pos.x, w.pos.y, w.pos.z);
      this.person.rotation.y = w.yaw;
      const umb = this.person.userData.umbrella;
      if (umb) {
        umb.visible = w.gliding || (weather.rain > 0.2 && w.mode === 'walk' && w.pose !== 'run' && !this.life.batting);
        umb.position.y = w.gliding ? 0.75 : 0;
        umb.scale.setScalar(w.gliding ? 1.8 : 1);
      }
      // moving ends a dance or getting up from the ground
      if (this.emoteT > 0 && this.emoteKind !== 'wave' && (w.speed > 0.6 || w.mode !== 'walk' || this.input.jumpHeld)) this.emoteT = 0;
      animatePerson(this.person, this.combat.pose() || (this.emoteT > 0 ? this.emoteKind : w.pose), w.speed, dt);
      if (this.emoteT > 0) this.emoteT -= dt;
      // footsteps, splashier on wet ground
      if (w.onGround && w.mode === 'walk' && w.speed > 0.8) {
        this.stepAcc = (this.stepAcc || 0) + w.speed * dt;
        const stride = w.speed > 4 ? 1.35 : 0.8;
        if (this.stepAcc > stride) {
          this.stepAcc = 0;
          const wet = weather.rain > 0.3 || this.puddles.level > 0.3;
          this.sound.step(w.speed > 4, wet);
        }
      } else this.stepAcc = 0;
      // a cricket bat in hand while batting
      const u0 = this.person.userData;
      if (this.life.batting && !this.batMesh) {
        const bm = new THREE.Group();
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.55, 0.05), new THREE.MeshLambertMaterial({ color: '#e3c58f' }));
        blade.position.y = -0.95;
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.25, 0.04), new THREE.MeshLambertMaterial({ color: '#2b2f38' }));
        handle.position.y = -0.58;
        bm.add(blade, handle);
        this.batMesh = bm;
      }
      if (this.batMesh) {
        const want = !!this.life.batting;
        if (want && this.batMesh.parent !== u0.armR) u0.armR.add(this.batMesh);
        if (!want && this.batMesh.parent) this.batMesh.parent.remove(this.batMesh);
      }
      if (this.life.batting) {
        // bat held ready, then a big swing
        const b = this.life.batting;
        const u = this.person.userData;
        b.swingT = Math.max(0, (b.swingT || 0) - dt);
        const k = b.swingT > 0 ? 1 - b.swingT / 0.35 : 0;
        u.armR.rotation.x = b.swingT > 0 ? -2.4 + k * 3.2 : -0.9;
        u.armL.rotation.x = u.armR.rotation.x;
        u.armR.rotation.z = u.armL.rotation.z = 0;
        u.body.rotation.y = b.swingT > 0 ? 0.8 - k * 1.8 : 0.5;
      }
      if (w.jumped && w.vel.y > 6) {
        this.sound.play('jump');
        w.jumped = false;
      }
      this.playerFacing = w.yaw;
      if (act.emote) {
        // on a phone the Wave button opens the emote picker
        if (this.input.touch) $('emotes').classList.toggle('hidden');
        else this.doEmote('wave');
      }
      if (act.pick) this.doEmote(act.pick);
      if (act.horn) this.honk();
      this.shadow.position.set(w.pos.x, support(w.pos.x, w.pos.z, w.pos.y + 0.2) + 0.05, w.pos.z);
      this.shadow.visible = w.mode !== 'swim';
      // interactions
      const near = this.life.batting ? null : this.nearestVehicle();
      const interact = this.life.batting ? null : this.activities.nearbyInteraction();
      let promptText = '';
      if (interact) promptText = interact.label;
      else if (near) promptText = `Get in ${VEHICLES[near.type].name}`;
      const remoteSeat = !interact && !near ? this.net.nearestSeat(this.focus) : null;
      if (remoteSeat) promptText = `Ride with ${remoteSeat.name}`;
      ui.prompt(promptText);
      const eb = $('tb-enter');
      if (interact) setButton(eb, 'use', 'Use');
      else if (near) setButton(eb, 'enter', 'Get in');
      else if (remoteSeat) setButton(eb, 'ride', 'Ride');
      else setButton(eb, 'enter', 'Get in');
      if (eb) eb.classList.toggle('idle', !interact && !near && !remoteSeat);
      if (act.enter && !this.life.batting) {
        if (interact) interact.use();
        else if (near) this.enterVehicle(near);
        else if (remoteSeat) this.net.requestSeat(remoteSeat);
        else {
          const tr = this.trains.boardable(this.focus);
          if (tr) this.trains.board(tr);
        }
      }
    }
    if (this.driving) {
      ui.prompt('');
      const eb = $('tb-enter');
      setButton(eb, 'exit', 'Get out');
      if (eb) eb.classList.remove('idle');
      setButton($('tb-jump'), 'drift', 'Drift');
      setButton($('tb-sprint'), 'turbo', 'Turbo');
      $('tb-sprint').classList.remove('on');
    } else {
      setButton($('tb-jump'), 'jump', 'Jump');
      setButton($('tb-sprint'), 'run', this.input.runOn ? 'Running' : 'Run');
      $('tb-sprint').classList.toggle('on', !!this.input.runOn);
    }

    // other vehicles (parked ones that were bumped, summoned, etc.)
    for (const v of this.vehicles) {
      if (v !== this.driving && (Math.abs(v.veh.speed) > 0.05 || v.veh.airborne || VEHICLES[v.type].boat)) {
        v.veh.update(dt, { throttle: 0, steer: 0, handbrake: true, boost: false }, water, null);
      }
      this.syncVehicleMesh(v, dt);
    }

    // world systems
    this.trains.update(t, dt);
    if (this.crossings) this.crossings.update(dt);
    this.traffic.update(dt, t, weather);
    this.life.update(dt, t, weather);
    this.stories.update(dt);
    this.combat.update(dt, act, !menuOpen && !this.driving && !this.riding && !this.life.batting && !(this.kitefly && this.kitefly.active));
    this.net.update(dt, t);
    this.activities.update(dt, t, weather);
    this.football.update(dt);
    this.effects.update(dt);
    this.fireworks.update(dt, weather);
    this.skylife.update(dt, weather);
    this.pigeons.update(dt);
    this.badges.update(dt);
    this.police.update(dt);
    this.waterfall.update(dt);
    this.sealife.update(dt, weather);
    this.puddles.update(dt, weather);
    this.lamplight.update(dt, weather);
    this.chase.update(dt);

    // camera
    const f = this.focus;
    const ent = this.driving;
    this.cam.update(dt, f, look, {
      vehicle: !!ent || (this.riding && this.riding.vehicleLike),
      vehYaw: ent ? ent.veh.yaw : this.riding ? this.riding.yaw : 0,
      speed: ent ? ent.veh.speed : this.riding ? this.riding.speed || 0 : 0,
      lastLook: this.input.lastLookTime,
      baseDist: ent ? 4 + VEHICLES[ent.type].len * 0.9 : this.riding ? this.riding.camDist || 7 : 5.2,
      height: ent ? 1.4 : 1.55,
      zoom,
      boost: ent && ent.veh.boosting,
      water,
    });

    if (this.debugView) {
      const d = this.debugView;
      this.camera.position.set(d.x, d.y, d.z);
      this.camera.lookAt(d.tx, d.ty, d.tz);
    }
    // streaming
    this.chunks.update(this.camera.position.x * 0.3 + f.x * 0.7, this.camera.position.z * 0.3 + f.z * 0.7);
    this.chunks.pump(this.quality.name === 'low' ? 4 : 6);
    this.chunks.setNight(this.env.night, weather.rain);
    for (const d of this.chunks.dynamic) d.update(t, this.env.night);
    if (!this.mapImg.done) this.mapImg.pump(3);
    if (!this.parkT || nowP - this.parkT > 700) {
      this.parkT = nowP;
      this.updateParked();
      this.markExplored();
    }

    ui.update(nowP, f, weather, t);
    ui.speedo(ent ? ent.veh : null);
    this.sound.update(dt, weather, this.env.flash);
    // open the exposure up at night, the way eyes adjust, so streets stay readable
    this.renderer.toneMappingExposure = 1 + this.env.night * 0.45;
    if (this.quality.shadows) {
      // tag what casts sun shadows now and then (new cars, people, chunks)
      if (!this.castT || nowP - this.castT > 1000) {
        this.castT = nowP;
        tagShadows(this.scene);
      }
      // medium quality redraws the shadow map every other frame
      this.shadowFrame = (this.shadowFrame || 0) + 1;
      if (this.quality.name === 'high' || this.shadowFrame % 2 === 0) this.renderer.shadowMap.needsUpdate = true;
    }
    this.renderer.render(this.scene, this.camera);
    if (this.photoReq) {
      this.photoReq = false;
      capturePhoto(this);
      this.activities.bump('photo');
    }
  }

  dynamicObstacles(ent) {
    const list = this.traffic.obstacles();
    this.life.obstacles(list);
    for (const v of this.vehicles) {
      if (v === ent) continue;
      list.push({ x: v.veh.pos.x, z: v.veh.pos.z, y: v.veh.pos.y, r: Math.max(0.6, VEHICLES[v.type].wid / 2), onHit: (me) => {
        // shove the parked vehicle
        v.veh.vx += me.vx * 0.6;
        v.veh.vz += me.vz * 0.6;
        v.veh.speed = Math.hypot(v.veh.vx, v.veh.vz);
      } });
    }
    for (const o of this.net.obstacles()) list.push(o);
    for (const o of this.trains.obstacles()) list.push(o);
    if (this.police) this.police.obstacles(list);
    if (this.chase && ent !== this.chase.ent) this.chase.obstacles(list);
    return list;
  }

  walkObstacles() {
    const list = this.traffic.obstacles();
    this.life.obstacles(list);
    for (const v of this.vehicles) list.push({ x: v.veh.pos.x, z: v.veh.pos.z, y: v.veh.pos.y, r: Math.max(0.5, VEHICLES[v.type].wid / 2) });
    for (const o of this.trains.obstacles()) list.push(o);
    return list;
  }

  resetVehicle(ent) {
    const v = ent.veh;
    const rp = nearestRoadPoint(v.pos.x, v.pos.z);
    if (rp && Math.hypot(rp.x - v.pos.x, rp.z - v.pos.z) < 40 && !VEHICLES[ent.type].boat) {
      v.pos.x = rp.x + (rp.axis === 'v' ? -2.8 : 0);
      v.pos.z = rp.z + (rp.axis === 'h' ? 2.8 : 0);
    }
    v.pos.y = support(v.pos.x, v.pos.z, v.pos.y + 50) + 0.3;
    v.vx = v.vz = v.vy = v.speed = 0;
    v.pitch = v.roll = 0;
    v.airborne = true;
  }

  honk() {
    const type = this.driving ? this.driving.type : 'foot';
    if (this.driving && this.activities.musicalHorn() && this.save.tuneHorn !== false) this.sound.tuneHorn();
    else this.sound.horn(type);
    this.net.horn();
    this.traffic.scare(this.focus);
    this.life.onHorn(this.focus);
  }

  sendChat(text) {
    this.ui.chat(this.save.name, text, this.save.shirt);
    this.net.chat(text);
  }

  // ---------------------------------------------------------------- money & progress
  addMoney(n, why) {
    this.save.money = Math.max(0, this.save.money + n);
    this.ui.money(this.save.money);
    if (n > 0 && why) this.ui.toast(`+₹${Math.round(n).toLocaleString('en-IN')} ${why}`, 'money');
    if (n > 0) this.sound.play('cash');
    saveGame(this.save);
    this.ui.refreshPhone();
  }

  markExplored() {
    const f = this.focus;
    const cx = chunkOf(f.x), cz = chunkOf(f.z);
    let changed = false;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const a = cx + i, b = cz + j;
        if (a < 0 || b < 0 || a >= NCH || b >= NCH) continue;
        const bit = b * 48 + a;
        if (!(this.explored[bit >> 3] & (1 << (bit & 7)))) {
          this.explored[bit >> 3] |= 1 << (bit & 7);
          changed = true;
        }
      }
    if (changed) {
      exploredStore(this.save, this.explored);
      saveGame(this.save);
      // first time in a district?
      const d = chunkInfo(cx, cz).district;
      this.seenDistricts = this.seenDistricts || new Set(JSON.parse(localStorage.getItem('mc-districts') || '[]'));
      if (chunkInfo(cx, cz).land && !this.seenDistricts.has(d.name)) {
        this.seenDistricts.add(d.name);
        localStorage.setItem('mc-districts', JSON.stringify([...this.seenDistricts]));
        if (this.seenDistricts.size > 1) {
          this.ui.center(d.name, 2200);
          this.activities.xp(40, 'New area');
          this.addMoney(150, 'for finding ' + d.name);
        }
      }
    }
  }

  // for tests: is this point inside a building's walls?
  insideBuilding(p) {
    for (const b of buildingsNear(p.x, p.z)) {
      if (Math.abs(p.x - b.x) < b.w / 2 - 0.2 && Math.abs(p.z - b.z) < b.d / 2 - 0.2 && p.y > b.ground + 0.3 && p.y < b.top - 0.3) return b.style;
    }
    return null;
  }

  exploredCount() {
    let n = 0;
    for (let i = 0; i < 48 * 48; i++) if (this.explored[i >> 3] & (1 << (i & 7)) && chunkInfo(i % 48, Math.floor(i / 48)).land) n++;
    return n;
  }

  adaptResolution(dt) {
    const ft = this.frameTimes;
    ft.push(dt);
    if (ft.length < 45) return;
    const avg = ft.reduce((a, b) => a + b, 0) / ft.length;
    ft.length = 0;
    const q = this.quality;
    let pr = this.pr;
    if (avg > 1 / 40 && pr > q.minPR) pr = Math.max(q.minPR, pr - 0.1);
    else if (avg < 1 / 57 && pr < q.maxPR) pr = Math.min(q.maxPR, pr + 0.05);
    if (pr !== this.pr) {
      this.pr = pr;
      this.renderer.setPixelRatio(pr);
    }
    this.fps = Math.round(1 / avg);
  }

  // ---------------------------------------------------------------- phone
  setupPhone() {
    this.phonePages = {
      jobs: (body) => this.activities.jobsPage(body),
      garage: (body) => this.garagePage(body),
      players: (body) => this.net.playersPage(body),
      progress: (body) => this.activities.progressPage(body),
      photo: (body) => {
        body.append(el('div', { class: 'card' }, el('h3', {}, 'Take a photo'),
          el('p', {}, 'Line up the view first (swipe or drag to turn, View to change the camera), then snap. You get a postcard with the place and time, ready to share.'),
          el('button', { class: 'btn', onclick: () => {
            this.ui.togglePhone(false);
            // wait a beat so the phone has closed, then grab the next frame
            setTimeout(() => (this.photoReq = true), 250);
          } }, 'Snap')));
      },
      settings: (body) => this.settingsPage(body),
    };
  }

  garagePage(body) {
    const s = this.save;
    if (s.home) {
      body.append(el('div', { class: 'card' }, el('div', { class: 'row' }, el('h3', {}, 'Home'), el('button', { class: 'btn', onclick: () => {
        this.ui.togglePhone(false);
        this.activities.goHome();
      } }, 'Go home'))));
    } else body.append(el('p', { class: 'small' }, 'Knock on a door in any colony or the old town to ask about a room. Your own room is where you start and can always go back to.'));
    this.business.page(body);
    body.append(el('p', { class: 'small' }, 'Buy vehicles with money from jobs and rounds. Call any vehicle you own and it turns up beside you. Parked vehicles around the city are free to borrow too.'));
    for (const type of VEHICLE_ORDER) {
      const spec = VEHICLES[type];
      const owned = s.owned.includes(type);
      const card = el('div', { class: 'card' });
      const row = el('div', { class: 'row' });
      const btn = owned
        ? el('button', { class: 'btn', onclick: () => { this.ui.togglePhone(false); this.summon(type); } }, 'Call')
        : el('button', { class: 'btn alt', disabled: s.money < spec.price, onclick: () => {
            if (s.money < spec.price) return;
            this.addMoney(-spec.price);
            s.owned.push(type);
            saveGame(s, true);
            this.sound.play('cash');
            this.ui.toast(`You bought a ${spec.name}!`, 'good');
            this.activities.xp(60, 'New vehicle');
            this.ui.refreshPhone();
          } }, `Buy ₹${spec.price.toLocaleString('en-IN')}`);
      row.append(el('h3', {}, spec.name), btn);
      card.append(row, el('p', {}, `${spec.desc} Top speed ${Math.round(spec.max * 3.6)} km/h.`));
      if (owned) {
        const paints = el('div', { class: 'swatches' });
        for (const c of [...PAINTS, ...this.activities.unlockedPaints()]) {
          const b = el('button', { class: 'swatch' + ((s.paint[type] || '') === c ? ' on' : ''), style: `background:${c};width:24px;height:24px`, onclick: () => {
            s.paint[type] = c;
            saveGame(s);
            this.ui.toast(`${spec.name} repainted. Call it again to see it.`, '');
            this.ui.refreshPhone();
          } });
          paints.append(b);
        }
        card.append(paints);
        // the mechanic's upgrades
        {
          s.tune = s.tune || {};
          const t = (s.tune[type] = s.tune[type] || { eng: 0, grip: 0, turbo: 0 });
          const base = Math.max(800, Math.round(spec.price * 0.12 / 100) * 100);
          for (const [key, label] of [['eng', 'Engine'], ['grip', 'Tyres'], ['turbo', 'Turbo']]) {
            const lvl = t[key] || 0;
            const cost = base * (lvl + 1);
            const dots = '●'.repeat(lvl) + '○'.repeat(3 - lvl);
            card.append(el('div', { class: 'row', style: 'margin-top:6px' }, el('span', {}, `${label} ${dots}`), lvl >= 3
              ? el('span', { class: 'small' }, 'Maxed')
              : el('button', { class: 'btn alt', disabled: s.money < cost, onclick: () => {
                if (s.money < cost) return;
                this.addMoney(-cost);
                t[key] = lvl + 1;
                saveGame(s, true);
                this.sound.play('cash');
                this.ui.toast(`${spec.name}: ${label.toLowerCase()} upgraded. Call it again to drive the new setup.`, 'good');
                this.ui.refreshPhone();
              } }, `Upgrade ₹${cost.toLocaleString('en-IN')}`)));
          }
        }
      }
      body.append(card);
    }
  }

  settingsPage(body) {
    const s = this.save;
    const mk = (label, input) => el('div', { class: 'card' }, el('div', { class: 'row' }, el('span', {}, label), input));
    const sens = el('input', { type: 'range', min: 0.3, max: 2.5, step: 0.1, value: s.sens });
    sens.addEventListener('input', () => { s.sens = +sens.value; saveGame(s); });
    const vol = el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s.volume });
    vol.addEventListener('input', () => { s.volume = +vol.value; this.sound.setVolume(s.volume); saveGame(s); });
    const mus = el('input', { type: 'checkbox', checked: s.music !== false });
    mus.addEventListener('change', () => { s.music = mus.checked; this.sound.setMusic(s.music); saveGame(s); });
    const inv = el('input', { type: 'checkbox', checked: s.invertY });
    inv.addEventListener('change', () => { s.invertY = inv.checked; saveGame(s); });
    const qsel = el('select');
    for (const q of ['auto', 'low', 'medium', 'high']) qsel.append(el('option', { value: q, selected: s.quality === q }, q[0].toUpperCase() + q.slice(1)));
    qsel.addEventListener('change', () => { s.quality = qsel.value; saveGame(s, true); this.ui.toast('Graphics change applies after you reload the page.'); });
    const fsRow = [];
    if (fsSupported() && !standalone()) {
      // on a phone it's a saved choice; on a computer it just toggles now
      const fs = el('input', { type: 'checkbox', checked: this.input.touch ? s.fullscreen !== false : isFullscreen() });
      fs.addEventListener('change', () => {
        if (this.input.touch) { s.fullscreen = fs.checked; saveGame(s); }
        if (fs.checked) enterFullscreen();
        else exitFullscreen();
      });
      fsRow.push(mk('Full screen', fs));
    } else if (this.input.touch && !standalone()) {
      fsRow.push(el('div', { class: 'card' }, el('p', { class: 'small' }, 'For full screen on this phone, use your browser’s Share or menu button and pick Add to Home Screen, then open Monsoon City from there.')));
    }
    body.append(
      ...fsRow,
      mk('Look speed', sens),
      mk('Volume', vol),
      mk('Music', mus),
      mk('Invert look up/down', inv),
      mk('Graphics', qsel),
      el('div', { class: 'card' }, el('p', {}, `Running at about ${this.fps || '…'} frames a second on ${this.quality.name} graphics.`)),
      el('div', { class: 'card' }, el('div', { class: 'row' }, el('span', {}, 'Stuck somewhere?'), el('button', { class: 'btn alt', onclick: () => { this.ui.togglePhone(false); this.teleportHome(); } }, 'Go to the market'))),
      this.transferCard(),
    );
  }

  // move progress between a phone and a computer with a code you copy across
  transferCard() {
    const s = this.save;
    const out = el('textarea', { rows: 3, style: 'width:100%;margin-top:8px;font:12px monospace;display:none', readonly: true });
    const inp = el('textarea', { rows: 3, placeholder: 'Paste a save code here', style: 'width:100%;margin-top:8px;font:12px monospace;display:none' });
    const load = el('button', { class: 'btn', style: 'display:none;margin-top:6px', onclick: () => {
      try {
        const txt = inp.value.trim().replace(/\s+/g, '');
        const data = JSON.parse(decodeURIComponent(escape(atob(txt.replace(/^MC1\./, '')))));
        if (typeof data !== 'object' || typeof data.money !== 'number' || !Array.isArray(data.owned)) throw new Error('bad');
        const keep = s.playerId;
        for (const k of Object.keys(s)) delete s[k];
        Object.assign(s, data, { playerId: keep });
        saveGame(s, true);
        this.ui.toast('Progress loaded. Reloading the city…', 'good');
        setTimeout(() => location.reload(), 1200);
      } catch {
        this.ui.toast('That code didn\'t work. Copy the whole code and try again.', 'warn');
      }
    } }, 'Load this progress');
    return el('div', { class: 'card' },
      el('h3', {}, 'Move your progress'),
      el('p', { class: 'small' }, 'Progress is kept on this device. To carry on somewhere else, copy the code here and load it on the other device. Loading replaces the progress there.'),
      el('div', { class: 'row', style: 'gap:8px;justify-content:flex-start' },
        el('button', { class: 'btn alt', onclick: async () => {
          const { playerId, ...rest } = s;
          void playerId;
          const code = 'MC1.' + btoa(unescape(encodeURIComponent(JSON.stringify(rest))));
          out.value = code;
          out.style.display = 'block';
          out.select();
          try {
            await navigator.clipboard.writeText(code);
            this.ui.toast('Save code copied.', 'good');
          } catch {
            this.ui.toast('Select the code and copy it.', '');
          }
        } }, 'Copy save code'),
        el('button', { class: 'btn alt', onclick: () => {
          inp.style.display = load.style.display = 'block';
          inp.focus();
        } }, 'Enter a code')),
      out, inp, load);
  }

  teleportHome() {
    if (this.driving) this.exitVehicle(true);
    if (this.riding) this.riding.leave();
    const s = this.findSpawn(true);
    this.walker.pos.x = s.x;
    this.walker.pos.z = s.z;
    this.walker.pos.y = groundHeight(s.x, s.z);
    this.walker.vel = { x: 0, y: 0, z: 0 };
  }
}

// deterministic parked vehicles along kerbs, a few per chunk
const parkedCache = new Map();
export function parkedSpots(cx, cz) {
  const key = cx * 64 + cz;
  let spots = parkedCache.get(key);
  if (spots) return spots;
  spots = [];
  const info = chunkInfo(cx, cz);
  const x0 = chunkMin(cx), z0 = chunkMin(cz);
  if (info.roads) {
    const n = info.type === 'cbd' || info.type === 'market' || info.type === 'old' ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const r = hash01(cx, cz, 900 + i);
      const r2 = hash01(cx, cz, 950 + i);
      const axis = r < 0.5 ? 'v' : 'h';
      const k = axis === 'v' ? cx : cz;
      const s = 20 + r2 * 88;
      const at = roadPos(axis, k, axis === 'v' ? z0 + s : x0 + s);
      const rd = roadAt(axis === 'v' ? at + 1 : x0 + s, axis === 'v' ? z0 + s : at + 1);
      if (!rd || rd.kind !== 'road') continue;
      const off = rd.w / 2 - 1.3;
      const x = axis === 'v' ? at + off : x0 + s;
      const z = axis === 'v' ? z0 + s : at - off;
      if (terrainHeight(x, z) < 0.4) continue;
      const pick = hash01(cx, cz, 990 + i);
      let type;
      if (info.type === 'hills') type = pick < 0.6 ? 'jeep' : 'scooter';
      else if (info.type === 'old' || info.type === 'village') type = pick < 0.5 ? 'scooter' : pick < 0.8 ? 'bicycle' : 'auto';
      else type = pick < 0.35 ? 'scooter' : pick < 0.6 ? 'auto' : pick < 0.85 ? 'hatch' : 'bicycle';
      spots.push({ key: `p${cx}_${cz}_${i}`, type, x, z, yaw: axis === 'v' ? 0 : Math.PI / 2 });
    }
  }
  // boats along the beach and docks
  if (info.type === 'beachfront' || info.type === 'docks' || info.type === 'village') {
    const z = z0 + 30 + hash01(cx, cz, 7) * 70;
    const x = coastX(z) - 12;
    if (chunkOf(x) === cx || chunkOf(x + 40) === cx) {
      if (hash01(cx, cz, 8) < 0.5) spots.push({ key: `b${cx}_${cz}`, type: 'boat', x, z, yaw: -Math.PI / 2 });
    }
  }
  parkedCache.set(key, spots);
  return spots;
}

export { CHUNK, wrapAngle };

window.addEventListener('DOMContentLoaded', () => {
  window.game = new Game();
});
