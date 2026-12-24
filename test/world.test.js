import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../shared/world.js';
import { weatherAt, dayPhase, clockText } from '../shared/weather.js';
import { SHELLS, VIEWPOINTS, RACES, ROOF_RUNS, FLOOD_SPOTS } from '../shared/places.js';
import { levelFromXp, cleanName, cleanText, weekId } from '../shared/protocol.js';

test('world generation is deterministic', () => {
  const a = W.genChunk(20, 20);
  const b = JSON.parse(JSON.stringify(a));
  assert.ok(a.buildings.length > 0);
  assert.deepEqual(W.genChunk(20, 20).buildings.map((x) => x.top), b.buildings.map((x) => x.top));
});

test('spawn is on land next to a road', () => {
  assert.ok(W.terrainHeight(W.SPAWN.x, W.SPAWN.z) > 0.5);
  assert.ok(W.nearestRoadPoint(W.SPAWN.x, W.SPAWN.z));
});

test('buildings never cross chunk edges', () => {
  for (let i = 0; i < W.NCH; i += 3)
    for (let j = 0; j < W.NCH; j += 3) {
      for (const b of W.genChunk(i, j).buildings) {
        assert.equal(W.chunkOf(b.x - b.w / 2 + 0.01), i, `chunk ${i},${j}`);
        assert.equal(W.chunkOf(b.z + b.d / 2 - 0.01), j);
      }
    }
});

test('trains stay on the loop and stop at stations', () => {
  let stops = 0;
  for (let t = 0; t < W.TRAIN_LAP * 1000; t += 5000) {
    const s = W.trainState(0, t);
    assert.ok(s.s >= 0 && s.s <= W.RAIL_LENGTH);
    if (s.station >= 0) stops++;
  }
  assert.ok(stops > 5);
  assert.equal(W.STATIONS.length, 12);
});

test('weather and clock behave', () => {
  const w = weatherAt(Date.UTC(2026, 11, 25, 3, 0));
  assert.ok(w.rain >= 0 && w.rain <= 1);
  assert.ok(dayPhase(0) >= 0 && dayPhase(0) < 1);
  assert.match(clockText(123456789), /^\d{1,2}:\d{2} (AM|PM)$/);
  let storms = 0;
  for (let c = 0; c < 200; c++) if (weatherAt(c * 18 * 60 * 1000 + 9 * 60 * 1000).flood > 0.5) storms++;
  assert.ok(storms > 20, 'floods happen regularly');
});

test('places are generated', () => {
  assert.equal(SHELLS.length, 100);
  assert.ok(VIEWPOINTS.length >= 6);
  assert.ok(RACES.every((r) => r.cps.length >= 5));
  assert.ok(ROOF_RUNS.length >= 2);
  assert.ok(FLOOD_SPOTS.length >= 16);
});

test('protocol helpers', () => {
  assert.equal(levelFromXp(0).level, 1);
  assert.ok(levelFromXp(5000).level > 5);
  assert.equal(cleanName('<b>Hi</b>'), 'bHi/b');
  assert.equal(cleanName(''), 'Rider');
  assert.equal(cleanText('x'.repeat(500)).length, 120);
  assert.equal(weekId(Date.UTC(2026, 11, 25)), '2026-12-21');
});
