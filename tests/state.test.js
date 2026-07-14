import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../public/js/storage.js';
import {
  addSinBinItem,
  removeSinBinItem,
  pairKey,
  updateSettings,
  checkExpiry,
  applyUnlock,
  applyLock,
} from '../public/js/state.js';

test('addSinBinItem appends a trimmed item with a generated id', () => {
  const s = addSinBinItem(defaultState(), { name: '  Instagram  ', url: '  https://instagram.com  ', emoji: '📸' });
  assert.equal(s.sinBin.length, 1);
  assert.equal(s.sinBin[0].name, 'Instagram');
  assert.equal(s.sinBin[0].url, 'https://instagram.com');
  assert.equal(s.sinBin[0].emoji, '📸');
  assert.ok(s.sinBin[0].id);
});

test('addSinBinItem defaults emoji and rejects empty name/url', () => {
  const s = addSinBinItem(defaultState(), { name: 'X', url: 'https://x.com', emoji: '' });
  assert.equal(s.sinBin[0].emoji, '📱');
  assert.throws(() => addSinBinItem(defaultState(), { name: '  ', url: 'https://x.com' }), RangeError);
});

test('removeSinBinItem drops only the matching id', () => {
  let s = addSinBinItem(defaultState(), { name: 'A', url: 'https://a.com' });
  s = addSinBinItem(s, { name: 'B', url: 'https://b.com' });
  const idToRemove = s.sinBin[0].id;
  const next = removeSinBinItem(s, idToRemove);
  assert.equal(next.sinBin.length, 1);
  assert.equal(next.sinBin[0].name, 'B');
});

test('pairKey and updateSettings replace their slices immutably', () => {
  const base = defaultState();
  const paired = pairKey(base, 'serial-123');
  assert.equal(paired.keyId, 'serial-123');
  assert.equal(base.keyId, null);

  const withSettings = updateSettings(base, { defaultDuration: 20 });
  assert.equal(withSettings.settings.defaultDuration, 20);
  assert.equal(withSettings.settings.maxDuration, base.settings.maxDuration);
  assert.equal(base.settings.defaultDuration, 15);
});

test('applyUnlock opens a session and logs an unlock event', () => {
  let s = addSinBinItem(defaultState(), { name: 'A', url: 'https://a.com' });
  const nowMs = 1_000_000;
  s = applyUnlock(s, { minutes: 15, itemIds: null, nowMs });
  assert.ok(s.session);
  assert.equal(s.session.unlockedUntil, nowMs + 15 * 60_000);
  assert.deepEqual(s.session.itemIds, [s.sinBin[0].id]);
  assert.equal(s.history.length, 1);
  assert.equal(s.history[0].type, 'unlock');
  assert.equal(s.history[0].durationMinutes, 15);
});

test('applyUnlock throws if a session is already active and not expired', () => {
  let s = applyUnlock(defaultState(), { minutes: 15, itemIds: [], nowMs: 0 });
  assert.throws(() => applyUnlock(s, { minutes: 5, itemIds: [], nowMs: 1000 }), /already active/);
});

test('applyUnlock is allowed again once the prior session has expired', () => {
  let s = applyUnlock(defaultState(), { minutes: 15, itemIds: [], nowMs: 0 });
  const pastExpiry = 15 * 60_000 + 1;
  assert.doesNotThrow(() => applyUnlock(s, { minutes: 5, itemIds: [], nowMs: pastExpiry }));
});

test('applyLock ends the session early and logs a lock event', () => {
  let s = applyUnlock(defaultState(), { minutes: 15, itemIds: ['x'], nowMs: 0 });
  s = applyLock(s, { nowMs: 5_000 });
  assert.equal(s.session, null);
  assert.equal(s.history.length, 2);
  assert.equal(s.history[1].type, 'lock');
  assert.equal(s.history[1].timestamp, 5_000);
});

test('applyLock is a no-op when there is no active session', () => {
  const s = defaultState();
  const next = applyLock(s, { nowMs: 5_000 });
  assert.equal(next, s);
});

test('checkExpiry closes out a session once unlockedUntil has passed', () => {
  let s = applyUnlock(defaultState(), { minutes: 10, itemIds: ['a', 'b'], nowMs: 0 });
  const stillActive = checkExpiry(s, 5 * 60_000);
  assert.ok(stillActive.session);
  assert.equal(stillActive.history.length, 1);

  const expired = checkExpiry(s, 10 * 60_000);
  assert.equal(expired.session, null);
  assert.equal(expired.history.length, 2);
  assert.equal(expired.history[1].type, 'expire');
  assert.equal(expired.history[1].timestamp, 10 * 60_000);
});

test('checkExpiry is a no-op when there is nothing to expire', () => {
  const s = defaultState();
  assert.equal(checkExpiry(s, 0), s);
});
