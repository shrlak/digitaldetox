import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeUnlockUntil, remainingMs, isExpired, formatDuration } from '../public/js/timer.js';

test('computeUnlockUntil adds minutes in milliseconds', () => {
  assert.equal(computeUnlockUntil(0, 15), 15 * 60_000);
  assert.equal(computeUnlockUntil(1_000, 1), 1_000 + 60_000);
});

test('computeUnlockUntil rejects non-positive durations', () => {
  assert.throws(() => computeUnlockUntil(0, 0), RangeError);
  assert.throws(() => computeUnlockUntil(0, -5), RangeError);
});

test('remainingMs returns 0 when no session or already past', () => {
  assert.equal(remainingMs(1_000, null), 0);
  assert.equal(remainingMs(2_000, 1_000), 0);
});

test('remainingMs returns the difference while still active', () => {
  assert.equal(remainingMs(1_000, 5_000), 4_000);
});

test('isExpired treats null as expired and compares inclusively', () => {
  assert.equal(isExpired(1_000, null), true);
  assert.equal(isExpired(1_000, 1_000), true);
  assert.equal(isExpired(999, 1_000), false);
});

test('formatDuration renders MM:SS and clamps negative to zero', () => {
  assert.equal(formatDuration(0), '00:00');
  assert.equal(formatDuration(-500), '00:00');
  assert.equal(formatDuration(65_000), '01:05');
  assert.equal(formatDuration(3_600_000), '60:00');
});
