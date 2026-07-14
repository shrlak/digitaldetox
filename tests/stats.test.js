import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dayKey,
  sessionsFromHistory,
  totalsByDay,
  unlockCountsByDay,
  computeStreak,
  topItems,
  lastNDays,
} from '../public/js/stats.js';

// Built from local Date components (not raw epoch literals) so these tests
// pass under any CI timezone, matching how dayKey reads the local calendar.
function at(y, m, d, h = 0, mi = 0) {
  return new Date(y, m - 1, d, h, mi).getTime();
}

test('dayKey formats using the local calendar date', () => {
  assert.equal(dayKey(at(2026, 7, 14, 23, 59)), '2026-07-14');
  assert.equal(dayKey(at(2026, 1, 5, 0, 0)), '2026-01-05');
});

test('sessionsFromHistory pairs each unlock with the following lock/expire', () => {
  const history = [
    { type: 'unlock', timestamp: at(2026, 7, 14, 9, 0), durationMinutes: 15, itemIds: ['a'] },
    { type: 'lock', timestamp: at(2026, 7, 14, 9, 10), itemIds: ['a'] },
    { type: 'unlock', timestamp: at(2026, 7, 14, 12, 0), durationMinutes: 30, itemIds: ['b'] },
    { type: 'expire', timestamp: at(2026, 7, 14, 12, 30), itemIds: ['b'] },
  ];
  const sessions = sessionsFromHistory(history);
  assert.equal(sessions.length, 2);
  assert.equal(sessions[0].minutes, 10);
  assert.equal(sessions[1].minutes, 30);
});

test('sessionsFromHistory ignores a dangling unlock with no closing event', () => {
  const history = [
    { type: 'unlock', timestamp: at(2026, 7, 14, 9, 0), durationMinutes: 15, itemIds: ['a'] },
  ];
  assert.deepEqual(sessionsFromHistory(history), []);
});

test('totalsByDay and unlockCountsByDay aggregate per local day', () => {
  const history = [
    { type: 'unlock', timestamp: at(2026, 7, 14, 9, 0), durationMinutes: 15, itemIds: ['a'] },
    { type: 'lock', timestamp: at(2026, 7, 14, 9, 15), itemIds: ['a'] },
    { type: 'unlock', timestamp: at(2026, 7, 14, 20, 0), durationMinutes: 10, itemIds: ['a'] },
    { type: 'expire', timestamp: at(2026, 7, 14, 20, 10), itemIds: ['a'] },
    { type: 'unlock', timestamp: at(2026, 7, 13, 9, 0), durationMinutes: 5, itemIds: ['a'] },
    { type: 'lock', timestamp: at(2026, 7, 13, 9, 5), itemIds: ['a'] },
  ];
  const totals = totalsByDay(history);
  assert.equal(totals['2026-07-14'], 25);
  assert.equal(totals['2026-07-13'], 5);
  const counts = unlockCountsByDay(history);
  assert.equal(counts['2026-07-14'], 2);
  assert.equal(counts['2026-07-13'], 1);
});

test('computeStreak counts consecutive days at/under budget, walking back from today', () => {
  const nowMs = at(2026, 7, 14, 18, 0);
  const history = [
    { type: 'unlock', timestamp: at(2026, 7, 14, 9, 0), durationMinutes: 10, itemIds: [] },
    { type: 'lock', timestamp: at(2026, 7, 14, 9, 10), itemIds: [] },
    { type: 'unlock', timestamp: at(2026, 7, 13, 9, 0), durationMinutes: 10, itemIds: [] },
    { type: 'lock', timestamp: at(2026, 7, 13, 9, 10), itemIds: [] },
    { type: 'unlock', timestamp: at(2026, 7, 12, 9, 0), durationMinutes: 60, itemIds: [] },
    { type: 'lock', timestamp: at(2026, 7, 12, 10, 0), itemIds: [] },
    { type: 'unlock', timestamp: at(2026, 7, 11, 9, 0), durationMinutes: 5, itemIds: [] },
    { type: 'lock', timestamp: at(2026, 7, 11, 9, 5), itemIds: [] },
  ];
  assert.equal(computeStreak(history, 30, nowMs), 2);
});

test('computeStreak hits its safety cap when nothing ever exceeds budget', () => {
  const streak = computeStreak([], 30, at(2026, 7, 14));
  assert.equal(streak, 3650);
});

test('topItems sums minutes/counts per item, sorted descending by minutes', () => {
  const sinBin = [
    { id: 'a', name: 'Instagram' },
    { id: 'b', name: 'TikTok' },
  ];
  const history = [
    { type: 'unlock', timestamp: at(2026, 7, 14, 9, 0), durationMinutes: 10, itemIds: ['a'] },
    { type: 'lock', timestamp: at(2026, 7, 14, 9, 5), itemIds: ['a'] },
    { type: 'unlock', timestamp: at(2026, 7, 14, 10, 0), durationMinutes: 30, itemIds: ['b'] },
    { type: 'lock', timestamp: at(2026, 7, 14, 10, 20), itemIds: ['b'] },
  ];
  const items = topItems(history, sinBin);
  assert.equal(items[0].name, 'TikTok');
  assert.equal(items[0].minutes, 20);
  assert.equal(items[1].name, 'Instagram');
  assert.equal(items[1].minutes, 5);
});

test('topItems labels a removed sin-bin item as "Deleted item"', () => {
  const history = [
    { type: 'unlock', timestamp: at(2026, 7, 14, 9, 0), durationMinutes: 10, itemIds: ['gone'] },
    { type: 'lock', timestamp: at(2026, 7, 14, 9, 5), itemIds: ['gone'] },
  ];
  const items = topItems(history, []);
  assert.equal(items[0].name, 'Deleted item');
});

test('lastNDays returns oldest-first entries covering today', () => {
  const nowMs = at(2026, 7, 14, 12, 0);
  const history = [
    { type: 'unlock', timestamp: at(2026, 7, 14, 9, 0), durationMinutes: 10, itemIds: [] },
    { type: 'lock', timestamp: at(2026, 7, 14, 9, 10), itemIds: [] },
  ];
  const days = lastNDays(history, nowMs, 7);
  assert.equal(days.length, 7);
  assert.equal(days[6].key, '2026-07-14');
  assert.equal(days[6].minutes, 10);
  assert.equal(days[6].unlocks, 1);
  assert.equal(days[0].key, '2026-07-08');
});
