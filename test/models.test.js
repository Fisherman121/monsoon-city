// Builds every vehicle, person and train car without a browser, so a broken
// model is caught before it stops the game from loading.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeVehicle, makePerson, makeTrainCar, animatePerson, VEHICLE_ORDER } from '../client/src/models.js';

test('every vehicle builds, full and flat', () => {
  for (const t of [...VEHICLE_ORDER, 'bus']) {
    for (const flat of [false, true]) {
      const m = makeVehicle(t, '#c0392b', { flat });
      assert.ok(m.userData.seats.length > 0, t);
      let verts = 0;
      m.traverse((o) => {
        if (o.geometry) {
          const p = o.geometry.attributes.position;
          for (let i = 0; i < p.array.length; i++) assert.ok(Number.isFinite(p.array[i]), `${t} has a bad vertex`);
          verts += p.count;
        }
      });
      assert.ok(verts > 50, t);
    }
  }
});

test('people build and animate in every pose', () => {
  for (const opts of [{}, { still: true }, { simple: true }, { umbrella: '#c0392b' }]) {
    const p = makePerson(opts);
    for (const pose of ['idle', 'walk', 'run', 'jump', 'sit', 'ride', 'swim', 'climb', 'wave', 'talk', 'glide']) animatePerson(p, pose, 3, 0.016);
  }
});

test('train cars build', () => {
  assert.ok(makeTrainCar(true, false));
  assert.ok(makeTrainCar(false, true));
});
