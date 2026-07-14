import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, createMemoryStorage, defaultState, NAMESPACE } from '../public/js/storage.js';

test('load returns a defaultState-shaped object when storage is empty', () => {
  const store = createStore(createMemoryStorage());
  assert.deepEqual(store.load(), defaultState());
});

test('save/load round-trips state through the same backend', () => {
  const backend = createMemoryStorage();
  createStore(backend).save({ ...defaultState(), keyId: 'abc123' });
  const reloaded = createStore(backend).load();
  assert.equal(reloaded.keyId, 'abc123');
});

test('load recovers from corrupted JSON by returning defaults', () => {
  const backend = createMemoryStorage();
  backend.setItem(NAMESPACE, '{not valid json');
  assert.deepEqual(createStore(backend).load(), defaultState());
});

test('load merges missing settings keys onto a saved partial state', () => {
  const backend = createMemoryStorage();
  backend.setItem(NAMESPACE, JSON.stringify({ settings: { defaultDuration: 25 } }));
  const loaded = createStore(backend).load();
  assert.equal(loaded.settings.defaultDuration, 25);
  assert.equal(loaded.settings.maxDuration, defaultState().settings.maxDuration);
});
