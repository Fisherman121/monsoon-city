import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';

const PORT = 18080 + Math.floor(Math.random() * 1000);

function client() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://localhost:${PORT}`);
    const msgs = [];
    ws.on('message', (d) => msgs.push(JSON.parse(d)));
    ws.on('open', () => resolve({ ws, msgs, send: (m) => ws.send(JSON.stringify(m)) }));
    ws.on('error', reject);
  });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('two players see each other, chat and ride together', async (t) => {
  const srv = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'pipe' });
  t.after(() => srv.kill());
  await new Promise((r) => srv.stdout.on('data', (d) => String(d).includes('server on') && r()));
  const a = await client();
  const b = await client();
  a.send({ t: 'hello', v: 3, name: 'Asha', color: '#ff0000', pid: 'a1' });
  await wait(100);
  b.send({ t: 'hello', v: 3, name: 'Bilal', color: '#00ff00', pid: 'b1' });
  await wait(200);
  const wa = a.msgs.find((m) => m.t === 'welcome');
  const wb = b.msgs.find((m) => m.t === 'welcome');
  assert.ok(wa && wb);
  assert.equal(wb.players.length, 1);
  assert.ok(a.msgs.find((m) => m.t === 'join' && m.p.name === 'Bilal'));
  // a drives a scooter, b stands next to it
  a.send({ t: 's', p: [1000, 20, 1000, 0, 2, 0, 7] });
  b.send({ t: 's', p: [1020, 20, 1000, 0, 0, 0, 0] });
  await wait(250);
  const snap = b.msgs.filter((m) => m.t === 'snap').pop();
  assert.ok(snap.s.find((s) => s[0] === wa.id && s[1] === 1000));
  b.send({ t: 'chat', m: 'hello <there>' });
  await wait(150);
  assert.ok(a.msgs.find((m) => m.t === 'chat' && m.m === 'hello <there>'));
  b.send({ t: 'seat', driver: wa.id });
  await wait(150);
  const seat = b.msgs.find((m) => m.t === 'seat');
  assert.equal(seat.ok, true);
  a.ws.close();
  await wait(200);
  assert.ok(b.msgs.find((m) => m.t === 'seatoff'));
  assert.ok(b.msgs.find((m) => m.t === 'leave'));
  b.ws.close();
});

test('a kicked ball scores on Lal Maidan', async (t) => {
  const { FIELD } = await import('../shared/world.js');
  const port = PORT + 1;
  const srv = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: String(port) }, stdio: 'pipe' });
  t.after(() => srv.kill());
  await new Promise((r) => srv.stdout.on('data', (d) => String(d).includes('server on') && r()));
  const c = await new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://localhost:${port}`);
    const msgs = [];
    ws.on('message', (d) => msgs.push(JSON.parse(d)));
    ws.on('open', () => resolve({ ws, msgs, send: (m) => ws.send(JSON.stringify(m)) }));
    ws.on('error', reject);
  });
  c.send({ t: 'hello', v: 3, name: 'Kiran', color: '#0000ff', pid: 'k1' });
  await wait(100);
  c.send({ t: "s", p: [Math.round((FIELD.x + 1) * 10), 30, Math.round(FIELD.z * 10), 0, 0, 0, 0] });
  await wait(250);
  assert.ok(c.msgs.some((m) => m.t === 'snap' && m.b), 'snapshots carry the ball near the pitch');
  c.send({ t: 'kick', vx: -40, vy: 5, vz: 0 });
  await wait(4000);
  const goal = c.msgs.find((m) => m.t === 'goal');
  assert.ok(goal, 'goal broadcast');
  assert.equal(goal.by, 'Kiran');
  assert.deepEqual(goal.score, [0, 1]);
  assert.ok(c.msgs.find((m) => m.t === 'rxp' && m.why === 'Goal!'));
  c.ws.close();
});

test('mango rush: grabbing a mango scores', async (t) => {
  const port = PORT + 2;
  const srv = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: String(port), ROUND_SCALE: '0.01', ROUND_FORCE: 'mango' }, stdio: 'pipe' });
  t.after(() => srv.kill());
  await new Promise((r) => srv.stdout.on('data', (d) => String(d).includes('server on') && r()));
  const c = await new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://localhost:${port}`);
    const msgs = [];
    ws.on('message', (d) => msgs.push(JSON.parse(d)));
    ws.on('open', () => resolve({ ws, msgs, send: (m) => ws.send(JSON.stringify(m)) }));
    ws.on('error', reject);
  });
  c.send({ t: 'hello', v: 3, name: 'Asha', color: '#ff0000', pid: 'm1' });
  c.send({ t: 's', p: [-7040, 20, 1000, 0, 0, 0, 0] });
  let live = null;
  for (let i = 0; i < 40 && !live; i++) {
    await wait(100);
    live = c.msgs.filter((m) => m.t === 'round' && m.r.type === 'mango' && m.r.phase === 'live').pop();
  }
  assert.ok(live, 'a mango round went live');
  const item = live.r.items[0];
  assert.ok(live.r.items.length > 10);
  c.send({ t: 's', p: [Math.round(item.x * 10), 20, Math.round(item.z * 10), 0, 0, 0, 0] });
  await wait(150);
  c.send({ t: 'rgrab', id: item.id });
  await wait(200);
  const after = c.msgs.filter((m) => m.t === 'round' && m.r.type === 'mango').pop();
  const wel = c.msgs.find((m) => m.t === 'welcome');
  assert.equal(after.r.scores[wel.id], 1);
  assert.ok(!after.r.items.find((q) => q.id === item.id));
  c.ws.close();
});
