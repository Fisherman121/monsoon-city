// Story chains only refer to activity counters and places that exist.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STORIES } from '../client/src/stories.js';

const src = ['activities.js', 'life.js', 'main.js', 'football.js'].map((f) => readFileSync(new URL(`../client/src/${f}`, import.meta.url), 'utf8')).join('\n');
const bumped = new Set([...src.matchAll(/bump\('([a-z]+)'/g)].map((m) => m[1]));

test('story steps use real counters and places', () => {
  for (const s of STORIES) {
    assert.ok(s.steps.length >= 3, s.id);
    assert.equal(s.steps.at(-1).type, 'back', `${s.id} ends by going back`);
    for (const st of s.steps) {
      assert.ok(st.say && st.label, `${s.id} step has words`);
      if (st.type === 'act') assert.ok(bumped.has(st.id), `${s.id}: nothing counts '${st.id}'`);
      if (st.type === 'go') assert.ok(['clock', 'island', 'mast', 'falls'].includes(st.place), st.place);
    }
    const p = s.spot();
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z), s.id);
  }
});
