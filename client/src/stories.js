// City stories: six neighbours, each with a short chain of errands that
// walks a new player round the island and through the things there are to
// do. Steps either send you somewhere, or wait for an activity counter
// (the same ids the daily challenges use), or bring you back to talk.
import * as THREE from 'three';
import { LANDMARKS, ISLAND, SPAWN, FIELD, groundHeight, roadAt, buildingsNear, terrainHeight } from '../../shared/world.js';
import { FALLS } from './waterfall.js';
import { makePerson, animatePerson } from './models.js';
import { saveGame } from './save.js';

const go = (place, r, label) => ({ type: 'go', place, r, label });
const act = (id, n, label) => ({ type: 'act', id, n, label });
const back = (label) => ({ type: 'back', label });

export const STORIES = [
  {
    id: 'anju', name: 'Anju Tai', title: 'Chai and errands', where: 'her chai stall in Taramandi Market',
    look: { shirt: '#d81b60', pants: '#f4511e', hair: '#bdbdbd', skin: '#a8764f' },
    spot: () => ({ x: SPAWN.x + 5, z: SPAWN.z + 13 }),
    reward: { money: 800, xp: 300 },
    steps: [
      { say: 'New in the city? Sit, sit. Before this rain gets worse, learn your way around. Go and see the Basti Clock Tower. Everyone meets there.', ...go('clock', 35, 'Go to the Basti Clock Tower') },
      { say: 'Now you won\'t get lost. But chai doesn\'t pay for itself. Do one delivery from the Jobs page on your phone.', ...act('deliver', 1, 'Finish a delivery') },
      { say: 'Good worker! Next, ride the local train for one stop. The whole city fits in its windows.', ...act('train', 1, 'Ride the local train one stop') },
      { say: 'Before you come back, buy something from one of the market stalls. Support small business, na?', ...act('snack', 1, 'Buy something from a street stall') },
      { say: 'Come back to my stall and tell me everything.', ...back('Go back to Anju Tai') },
    ],
    end: 'You already know this city better than my son-in-law. Take this, and come back for chai any time.',
  },
  {
    id: 'rafiq', name: 'Rafiq Bhai', title: 'Grease and glory', where: 'the Bandar Docks',
    look: { shirt: '#4b5d6e', pants: '#2d3436', hair: '#111111', skin: '#8d5a3b' },
    spot: () => ({ x: -2050, z: -2600 }),
    reward: { money: 1200, xp: 400 },
    steps: [
      { say: 'You call that driving? Show me something. Fly off one of the yellow stunt ramps and stay in the air for two seconds.', ...act('air', 2, 'Spend 2 seconds in the air in a vehicle') },
      { say: 'Not bad, not bad. Now drift. Let the back slide out and keep it going for 300 metres.', ...act('drift', 300, 'Drift for 300 metres') },
      { say: 'Last test. Win a street race against the clock. Pick one on the phone\'s Jobs page.', ...act('race', 1, 'Finish a street race') },
      { say: 'Come back to the docks. I have something for you.', ...back('Go back to Rafiq Bhai at the docks') },
    ],
    end: 'Okay, okay, you can drive. I put a little extra in your pocket. Don\'t tell my wife.',
  },
  {
    id: 'meera', name: 'Captain Meera', title: 'Lights on the coast', where: 'Deepa Lighthouse',
    look: { shirt: '#ecf0f1', pants: '#1f3a5f', hair: '#6d4c41', skin: '#c68a5a' },
    spot: () => ({ x: LANDMARKS.lighthouse.x - 14, z: LANDMARKS.lighthouse.z + 4 }),
    reward: { money: 1500, xp: 500 },
    steps: [
      { say: 'The sea tells you things if you listen. Catch a fish from the shore, a jetty or the creek.', ...act('fish', 1, 'Catch a fish') },
      { say: 'There are ruins on the island out at sea. Take a boat from any jetty and set foot there.', ...go('island', 45, 'Reach the island ruins by boat') },
      { say: 'Old sailors hid golden shells all over this coast. Find two of them.', ...act('shell', 2, 'Find 2 golden shells') },
      { say: 'Come and see me at the lighthouse when you\'re done.', ...back('Go back to Captain Meera') },
    ],
    end: 'You have salt in your hair now. That means you belong here.',
  },
  {
    id: 'pawar', name: 'Constable Pawar', title: 'On the beat', where: 'the Basti Clock Tower',
    look: { shirt: '#c8b27a', pants: '#c8b27a', hair: '#111111', skin: '#9c6644' },
    spot: () => ({ x: LANDMARKS.clockTower.x + 16, z: LANDMARKS.clockTower.z + 3 }),
    reward: { money: 1500, xp: 500 },
    steps: [
      { say: 'Chor Police, Treasure Drop, the whole tamasha. Play one live round when it starts. Your phone tells you when.', ...act('round', 1, 'Join a live round when it starts') },
      { say: 'From the top of the Dhundh Radio Mast you can see every street. Get up there.', ...go('mast', 30, 'Reach the Dhundh Radio Mast') },
      { say: 'Rooftop runners keep crossing my station roof. Show me how they do it. Finish a rooftop run.', ...act('roof', 1, 'Finish a rooftop run') },
      { say: 'Report back to me at the clock tower.', ...back('Go back to Constable Pawar') },
    ],
    end: 'Good work. If anyone asks, you are my informer. Here, chai money.',
  },
  {
    id: 'salim', name: 'Salim Chacha', title: 'Sunday league', where: 'the edge of Lal Maidan',
    look: { shirt: '#2e7d32', pants: '#eeeeee', hair: '#9e9e9e', skin: '#8d5a3b' },
    spot: () => ({ x: FIELD.x - FIELD.half - 8, z: FIELD.z + 6 }),
    reward: { money: 1500, xp: 500 },
    steps: [
      { say: 'Forty years I coached on this maidan. Let me see your feet. Kick the ball into a goal here on Lal Maidan.', ...act('goal', 1, 'Score a goal on Lal Maidan') },
      { say: 'Hmm, okay. Now your eye. Find a gully cricket game and score 12 runs with the bat.', ...act('cricket', 12, 'Score 12 runs at gully cricket') },
      { say: 'Every good team has a mascot. Make friends with one of the street dogs.', ...act('dog', 1, 'Make friends with a street dog') },
      { say: 'Come back to the maidan and tell me about the match.', ...back('Go back to Salim Chacha') },
    ],
    end: 'You play like I did at your age. Almost. Here, for new shoes.',
  },
  {
    id: 'tara', name: 'Tara', title: 'The postcard book', where: 'under the Kinara Big Wheel',
    look: { shirt: '#ffb300', pants: '#3949ab', hair: '#3e2723', skin: '#b07a50' },
    spot: () => ({ x: LANDMARKS.wheel.x - 14, z: LANDMARKS.wheel.z + 10 }),
    reward: { money: 1800, xp: 600 },
    steps: [
      { say: 'I\'m making a book of postcards of this city. Help me? First, ride the Big Wheel and look at it all from the top.', ...act('wheel', 1, 'Ride the Kinara Big Wheel') },
      { say: 'They say there is a waterfall in the eastern hills that pours into the sea. Find it for me.', ...go('falls', 40, 'Find Dhundh Falls in the hills') },
      { say: 'Beautiful. Now snap a postcard with the Camera app on your phone, anywhere you like.', ...act('photo', 1, 'Take a photo with the phone camera') },
      { say: 'And one last thing: ring the bell at a market shrine. For luck with the printer.', ...act('bell', 1, 'Ring the bell at a market shrine') },
      { say: 'Come back to the wheel and show me.', ...back('Go back to Tara at the Big Wheel') },
    ],
    end: 'These are perfect. Your name goes on the first page. And this is for the film rolls.',
  },
];

function placeOf(id) {
  if (id === 'clock') return LANDMARKS.clockTower;
  if (id === 'island') return ISLAND;
  if (id === 'mast') return LANDMARKS.radioTower;
  if (id === 'falls') return FALLS;
  return null;
}

// a dry spot off the road and clear of buildings, near (x, z)
function clearSpot(x0, z0) {
  const near = [];
  for (let r = 0; r < 60; r += 2) {
    for (let a = 0; a < 12; a++) {
      const x = x0 + Math.cos((a / 12) * Math.PI * 2) * r;
      const z = z0 + Math.sin((a / 12) * Math.PI * 2) * r;
      if (terrainHeight(x, z) < 0.4) continue;
      if (roadAt(x, z)) continue;
      buildingsNear(x, z, near);
      let hit = false;
      for (const b of near) if (Math.abs(x - b.x) < b.w / 2 + 1.5 && Math.abs(z - b.z) < b.d / 2 + 1.5) hit = true;
      if (!hit) return { x, z };
      if (r === 0) break;
    }
  }
  return { x: x0, z: z0 };
}

function markTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = '#ffc928';
  g.strokeStyle = '#05060a';
  g.lineWidth = 5;
  g.beginPath();
  g.roundRect(8, 6, 48, 64, 8);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(24, 68);
  g.lineTo(32, 88);
  g.lineTo(40, 68);
  g.fill();
  g.stroke();
  g.fillStyle = '#05060a';
  g.font = '48px Bungee, Impact, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('!', 32, 40);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Stories {
  constructor(game) {
    this.game = game;
    const s = game.save;
    s.stories = s.stories || { step: {}, done: [], active: null, prog: 0 };
    this.st = s.stories;
    this.npcs = [];
    this.dialogQueue = [];
    const mat = new THREE.SpriteMaterial({ map: markTexture(), depthTest: false, depthWrite: false });
    for (const def of STORIES) {
      const p0 = def.spot();
      const p = clearSpot(p0.x, p0.z);
      const mesh = makePerson({ ...def.look, umbrella: '#ffc928' });
      const y = groundHeight(p.x, p.z);
      mesh.position.set(p.x, y, p.z);
      mesh.visible = false;
      const mark = new THREE.Sprite(mat);
      mark.scale.set(0.9, 1.35, 1);
      mark.position.set(0, 2.9, 0);
      mark.renderOrder = 5;
      mesh.add(mark);
      game.scene.add(mesh);
      this.npcs.push({ def, x: p.x, z: p.z, y, mesh, mark, yaw: 0 });
    }
    const dlg = document.getElementById('dialog');
    this.dlg = dlg;
    if (dlg) dlg.addEventListener('click', () => this.nextDialog());
    // keyboard: E, Enter or Space moves the conversation on
    window.addEventListener('keydown', (e) => {
      if (!this.open() || e.repeat) return;
      if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space') {
        if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
        e.preventDefault();
        e.stopImmediatePropagation();
        this.nextDialog(true);
      }
    }, true);
    this.refreshMarkers();
  }

  def(id) {
    return STORIES.find((d) => d.id === id);
  }

  // the step the active story is waiting on
  current() {
    const id = this.st.active;
    if (!id) return null;
    const def = this.def(id);
    const i = this.st.step[id] || 0;
    return { def, i, step: def.steps[i] };
  }

  dialog(name, text, remote = false) {
    this.dialogQueue.push({ name: remote ? `${name} · on the phone` : name, text, remote });
    if (this.dialogQueue.length === 1) this.showDialog();
  }

  showDialog() {
    const d = this.dialogQueue[0];
    if (!this.dlg) {
      this.dialogQueue.length = 0;
      if (d) this.game.ui.toast(`${d.name}: "${d.text}"`, '', 6000);
      return;
    }
    if (!d) {
      this.dlg.classList.add('hidden');
      document.body.classList.remove('dlg');
      return;
    }
    document.body.classList.add('dlg');
    const p = this.game.focus;
    this.dlgAt = { x: p.x, z: p.z };
    document.getElementById('dlg-name').textContent = d.name;
    document.getElementById('dlg-text').textContent = d.text;
    document.getElementById('dlg-more').textContent = this.game.input.touch ? 'Tap to continue' : 'Press E to continue';
    this.dlg.classList.remove('hidden');
    this.dlgT = performance.now();
  }

  open() {
    return this.dialogQueue.length > 0;
  }

  nextDialog(force = false) {
    // ignore the tap that opened it
    if (!force && performance.now() - (this.dlgT || 0) < 250) return;
    this.dialogQueue.shift();
    this.showDialog();
  }

  // talk to a story person
  interaction(p) {
    if (this.game.driving) return null;
    for (const n of this.npcs) {
      if (Math.hypot(n.x - p.x, n.z - p.z) > 2.6 || Math.abs(p.y - n.y) > 3) continue;
      return { label: `Talk to ${n.def.name}`, use: () => this.talk(n) };
    }
    return null;
  }

  talk(n) {
    const g = this.game;
    const { def } = n;
    if (this.open()) return this.nextDialog(true);
    n.faceT = 8;
    if (this.st.done.includes(def.id)) {
      this.dialog(def.name, 'Arre, my favourite person! Nothing to do today. Go, enjoy the rain.');
      return;
    }
    const i = this.st.step[def.id] || 0;
    if (this.st.active === def.id) {
      const step = def.steps[i];
      if (step.type === 'back') return this.finish(def);
      this.dialog(def.name, step.say);
      return;
    }
    // start, or switch to, this person's story
    const was = this.st.active;
    this.st.active = def.id;
    this.st.prog = 0;
    this.st.step[def.id] = i;
    if (i === 0) g.ui.toast(`New story: ${def.title}`, 'good', 4000);
    else if (was) g.ui.toast(`Back to ${def.name}'s story.`, '', 3000);
    this.dialog(def.name, def.steps[i].say);
    g.sound.play('checkpoint');
    saveGame(g.save);
    this.refreshMarkers();
  }

  advance() {
    const g = this.game;
    const c = this.current();
    if (!c) return;
    this.st.step[c.def.id] = c.i + 1;
    this.st.prog = 0;
    g.activities.xp(60, c.def.title);
    g.sound.play('checkpoint');
    const next = c.def.steps[c.i + 1];
    if (next) this.dialog(c.def.name, next.say, true);
    saveGame(g.save);
    this.refreshMarkers();
  }

  finish(def) {
    const g = this.game;
    this.dialog(def.name, def.end);
    this.st.done.push(def.id);
    this.st.active = null;
    this.st.prog = 0;
    g.addMoney(def.reward.money, def.title);
    g.activities.xp(def.reward.xp, 'Story done');
    g.sound.play('win');
    g.ui.toast(`Story done: ${def.title}`, 'good', 5000);
    if (this.st.done.length === STORIES.length) g.ui.toast('You helped everyone. The whole city knows your name now.', 'good', 6000);
    saveGame(g.save);
    this.refreshMarkers();
  }

  // activity counters from activities.bump
  onBump(id, n) {
    const c = this.current();
    if (!c || c.step.type !== 'act' || c.step.id !== id) return;
    this.st.prog += n;
    if (this.st.prog >= c.step.n) this.advance();
  }

  refreshMarkers() {
    const g = this.game;
    g.ui.markers = g.ui.markers.filter((m) => m.kind !== 'story');
    const act = this.st.active;
    for (const n of this.npcs) {
      const done = this.st.done.includes(n.def.id);
      n.want = !done && (!act || act === n.def.id);
      if (!done) g.ui.markers.push({ x: n.x, z: n.z, color: '#ffc928', kind: 'story', label: n.def.name });
    }
    const c = this.current();
    g.activities.clearAllBeacons('story');
    if (c && c.step.type === 'go') {
      const pl = placeOf(c.step.place);
      g.activities.beacon('story', pl.x, pl.z, '#ffc928');
    } else if (c && c.step.type === 'back') {
      const n = this.npcs.find((q) => q.def.id === c.def.id);
      g.activities.beacon('story', n.x, n.z, '#ffc928', n.y);
    }
  }

  // what to show in the objective panel when nothing else is on
  objective() {
    const c = this.current();
    if (c) {
      const { def, i, step } = c;
      const extra = step.type === 'act' && step.n > 1 ? ` (${Math.floor(Math.min(step.n, this.st.prog))}/${step.n})` : '';
      return { title: `${def.title} ${i + 1}/${def.steps.length}`, text: step.label + extra };
    }
    // point to the nearest person who still needs a hand
    const p = this.game.focus;
    let best = null, bd = Infinity;
    for (const n of this.npcs) {
      if (this.st.done.includes(n.def.id)) continue;
      const d = Math.hypot(n.x - p.x, n.z - p.z);
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    if (!best) return null;
    return { title: 'Someone needs a hand', text: `${best.def.name} at ${best.def.where}. Look for the yellow ! on the map.` };
  }

  update(dt) {
    const g = this.game;
    const p = g.focus;
    const t = performance.now();
    for (const n of this.npcs) {
      const d = Math.hypot(n.x - p.x, n.z - p.z);
      n.mesh.visible = d < 220;
      if (!n.mesh.visible) continue;
      // turn to face the player when close
      if (d < 12) {
        const want = Math.atan2(p.x - n.x, p.z - n.z);
        let dy = want - n.yaw;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        n.yaw += dy * Math.min(1, dt * 4);
      }
      n.mesh.rotation.y = n.yaw;
      n.faceT = Math.max(0, (n.faceT || 0) - dt);
      animatePerson(n.mesh, n.faceT > 0 ? 'talk' : d < 6 && d > 2.5 ? 'wave' : 'idle', 0, dt);
      n.mark.visible = n.want && d > 4;
      n.mark.position.y = 2.9 + Math.sin(t / 300) * 0.12;
      const s = Math.max(0.9, d / 30);
      n.mark.scale.set(0.9 * s, 1.35 * s, 1);
    }
    // walking off ends the conversation
    const cur = this.dialogQueue[0];
    if (cur && (cur.remote ? t - this.dlgT > 11000 : this.dlgAt && Math.hypot(this.dlgAt.x - p.x, this.dlgAt.z - p.z) > 12)) {
      if (cur.remote) this.dialogQueue.shift();
      else this.dialogQueue.length = 0;
      this.showDialog();
    }
    // reaching a place
    const c = this.current();
    if (c && c.step.type === 'go') {
      const pl = placeOf(c.step.place);
      if (Math.hypot(pl.x - p.x, pl.z - p.z) < c.step.r) this.advance();
    }
  }
}
